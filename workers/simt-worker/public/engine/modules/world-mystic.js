import { createRng } from '../core/rng.js';
import { addDays, formatDateLong, formatDateShort, getSeason, toDayIndex } from '../core/clock.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { SimError } from '../core/state.js';
import {
  CELESTIAL_PHENOMENA,
  CITIES,
  CULTIVATION_TIERS,
  FACTIONS,
  GATE_RANKS,
  LEY_LINES,
  MYSTIC_REALMS,
  ROUTES,
  WORLD_CANVAS,
  citiesNear,
  findCity,
  findFaction,
  findContinent,
  findMysticRealm,
  findRoute,
  findShortestPath,
  gateWorldPosition,
  getCelestialPhenomenon,
  getCityFactionForScenario,
  getConnectedCityIds,
  wonderOfCity
} from '../core/world-data.js';
import { ensureCultivationState, ensureWorldSimState, syncSubStage } from '../core/state.js';
import { clampFinite as clamp, logChronicle } from '../core/state-utils.js';
import { HERO_NPCS, SUB_STAGE_NAMES, getSpiritRootTier } from './character-data.js';
import { localNpcsForCity } from './local-npcs.js';
import { isEquipped, storageCarryBonus } from './equipment.js';
import { constitutionEffects, constitutionExpMult, scaleFatigueGain, scaleHeartDemonGain, scalePillToxicity } from './constitutions.js';
import { ITEMS, findItem } from './economy-data.js';
import { buildCityBestTradeHintsMap, getCityItemPrice, tickEconomyDays } from './economy.js';
import { awardGuildXp, getGuildRank } from './guilds.js';
import { gateFit, gateGrade } from './gates.js';
import { buildMapTravellers, getActiveRouteHazard, getCityOwnerFaction, recordKarmaAction } from './world-sim.js';
import {
  addLead,
  certainFind,
  checkChance,
  cityNameOf,
  continentProgress,
  countDiscoveries,
  ensureStrollLore,
  fillPlace,
  findRelic,
  findStory,
  isFound,
  leadSignals,
  loreRank,
  markFound,
  openChoices,
  pickAmbient,
  pickStory,
  storyPlace
} from './stroll-lore/index.js';

const EXP_CAP = 2500;
const FAME_CAP = 99999;
const EXPLORE_COOLDOWN = 5;
const DROP_POOLS = {
  0: [5, 13, 10, 17, 20, 8],
  1: [10, 11, 14, 15, 22, 16],
  2: [12, 14, 15, 16, 18, 21],
  3: [12, 18, 19, 24, 9, 16]
};

function dropPoolForTier(minRealmTier) {
  if (minRealmTier >= 3) return DROP_POOLS[3];
  if (minRealmTier === 2) return DROP_POOLS[2];
  if (minRealmTier === 1) return DROP_POOLS[1];
  return DROP_POOLS[0];
}

function cityOf(state) {
  const city = findCity(state.player?.currentCityId);
  if (!city) throw new SimError('world.city', 'Không rõ thành đang đứng.');
  return city;
}

function tierDef(state) {
  const tier = state.cultivation?.realmTier ?? 0;
  return CULTIVATION_TIERS.find((entry) => entry.tier === tier) ?? CULTIVATION_TIERS[0];
}

function qiCap(state) {
  const c = ensureCultivationState(state);
  return tierDef(state).maxQi + Math.max(0, Math.trunc(c.maxQiBonus || 0));
}

function addExp(state, amount) {
  const c = ensureCultivationState(state);
  c.cultivationExp = clamp(c.cultivationExp + Math.round(amount), 0, EXP_CAP);
  const gained = syncSubStage(state, CULTIVATION_TIERS);
  if (gained > 0) {
    const stageName = SUB_STAGE_NAMES[c.subStage] ?? 'Sơ Kỳ';
    logChronicle(state, 'Tiểu cảnh giới tinh tiến', `Đạt ${tierDef(state).nameVi} · ${stageName} (+${4 * gained} thể lực tối đa, +${gained} Ý chí/Thể chất).`);
  }
}

function addQi(state, amount) {
  const c = ensureCultivationState(state);
  c.spiritQi = clamp(c.spiritQi + Math.round(amount), 0, qiCap(state));
}

function recommendedBreakthroughPillId(targetTier) {
  if (targetTier === 1) return 10;
  if (targetTier === 2) return 12;
  if (targetTier === 3) return 26;
  if (targetTier === 4) return 27;
  return 24;
}

export function evaluateBreakthrough(state) {
  const c = ensureCultivationState(state);
  const current = tierDef(state);
  const next = CULTIVATION_TIERS.find((t) => t.tier === current.tier + 1) ?? current;
  const ready = current.tier < 5 && c.cultivationExp >= current.expMax;
  const attrs = state.player?.attributes || {};
  const cityId = state.player?.currentCityId ?? 1;
  const sim = ensureWorldSimState(state);
  const baseScore = Math.floor(((attrs.wil ?? 50) + (attrs.int ?? 50) + (attrs.con ?? 50)) / 3) + (constitutionEffects(state).breakthrough || 0);
  const foundationMod = Math.round(((c.foundation ?? 80) - 60) * 0.35);
  const qiMod = Math.floor((c.spiritQi ?? 0) / 12);
  const protectorMod = Math.min(12, (state.social?.retainers?.length ?? 0) * 4)
    + (sim.lineage?.spouseNpcId ? 8 : 0)
    + Math.min(12, (state.social?.learnedSkills?.length ?? 0) * 3);
  const celestial = getCelestialPhenomenon(state.clock?.dayIndex ?? 0);
  const atAnchor = MYSTIC_REALMS.some((r) => r.anchorCitadelId === cityId && Boolean(readVisit(state, r.id)));
  const locationMod = (atAnchor || celestial.code === 'nine_stars' || celestial.code === 'purple_qi') ? 8 : 0;
  const insightMod = Math.min(12, (c.daoInsights ?? 0) * 4);
  const pathMod = c.daoPath === 'formation' ? 12 : c.daoPath === 'body' ? 10 : 0;
  const abodeMod = state.abode?.founded ? Math.max(0, Math.trunc(state.abode.facilities?.spiritArray || 0)) * 4 : 0;
  const hiredMod = Math.max(0, Math.trunc(c.hiredProtectorBonus || 0));
  const guildMod = getGuildRank(state, 'formation_guild') * 3;
  const attemptMod = (c.breakthroughAttempts ?? 0) * 14;
  const demonPenalty = Math.floor((c.heartDemon ?? 0) * 0.4);
  const toxicityPenalty = Math.floor((c.pillToxicity ?? 0) * 0.3);
  const totalScore = baseScore + foundationMod + qiMod + protectorMod + locationMod + insightMod + pathMod + abodeMod + hiredMod + guildMod + attemptMod - demonPenalty - toxicityPenalty;
  const target = next.tribulationTarget || (48 + current.tier * 16);
  const pillId = recommendedBreakthroughPillId(next.tier);
  const pillItem = findItem(pillId);
  const hasRecommendedPill = qtyAt(state, cityId, pillId) > 0 || qtyAt(state, cityId, 24) > 0;
  const hasWardTalisman = qtyAt(state, cityId, 28) > 0;
  const margin = totalScore - target;
  const projectedQuality = (margin >= 20 && (c.foundation ?? 80) >= 85 && (c.heartDemon ?? 0) <= 20)
    ? 'Thiên Đạo Phẩm'
    : (margin >= 8 && (c.foundation ?? 80) >= 65)
      ? 'Địa Phẩm'
      : 'Phàm Phẩm';
  return {
    ready,
    currentTier: current.tier,
    nextTier: next.tier,
    nextNameVi: next.nameVi,
    target,
    baseScore,
    foundationMod,
    qiMod,
    protectorMod,
    locationMod,
    insightMod,
    pathMod,
    abodeMod,
    hiredMod,
    hiredProtectorLabel: c.hiredProtectorLabel || '',
    guildMod,
    attemptMod,
    demonPenalty,
    toxicityPenalty,
    totalScore,
    recommendedPillId: pillId,
    recommendedPillNameVi: pillItem?.nameVi ?? 'Phá Cảnh Đan',
    hasRecommendedPill,
    hasWardTalisman,
    projectedQuality,
    breakdownVi: `Đạo tâm ${totalScore}/${target} (Nền ${baseScore} · Căn cơ ${foundationMod >= 0 ? '+' : ''}${foundationMod} · Khí +${qiMod} · Hộ pháp +${protectorMod}${abodeMod ? ` · Động phủ +${abodeMod}` : ''}${hiredMod ? ` · Trợ thủ +${hiredMod}` : ''}${guildMod ? ` · Trận minh +${guildMod}` : ''} · Địa linh +${locationMod} · Ngộ đạo +${insightMod}${pathMod ? ` · Đạo +${pathMod}` : ''}${attemptMod ? ` · Thử +${attemptMod}` : ''}${demonPenalty ? ` · Tâm ma -${demonPenalty}` : ''}${toxicityPenalty ? ` · Đan độc -${toxicityPenalty}` : ''})`
  };
}

function addFame(state, amount) {
  state.player.fame = clamp((state.player.fame || 0) + amount, 0, FAME_CAP);
}

function addFatigue(state, delta) {
  state.player.fatigue = clamp((state.player.fatigue || 0) + scaleFatigueGain(state, delta), 0, 100);
}

function addStress(state, delta) {
  state.player.stress = clamp((state.player.stress || 0) + delta, 0, 100);
}

function addStamina(state, delta) {
  const max = state.player.maxStamina || 120;
  state.player.stamina = clamp((state.player.stamina || 0) + delta, 0, max);
}

function sink(state, amount, journalCode, description) {
  const n = Math.round(amount);
  if (n <= 0) return;
  try {
    chargeLiquid(state, n, journalCode, description, 'world');
  } catch (error) {
    throw new SimError(error.code || 'ledger.insufficient', error.message || 'Không đủ linh thạch.');
  }
}

function source(state, amount, journalCode, description) {
  const n = Math.round(amount);
  if (n <= 0) return;
  payLiquid(state, n, journalCode, description, 'world');
}

function advanceClock(state, days) {
  const span = Math.trunc(days);
  if (span <= 0) return 0;
  const next = addDays(state.clock, span);
  state.clock.year = next.year;
  state.clock.month = next.month;
  state.clock.day = next.day;
  state.clock.dayIndex = toDayIndex(next);
  state.clock.turn = (state.clock.turn || 1) + span;
  tickEconomyDays(state, span);
  return span;
}



function mixSeed(state, actorId, salt) {
  const day = state.clock?.dayIndex ?? 0;
  const turn = state.clock?.turn ?? 1;
  const base = Number(state.rngState) >>> 0;
  return (base ^ Math.imul(day + 1, 0x9e3779b1) ^ Math.imul((Number(actorId) || 1) + 3, 0x85ebca6b) ^ Math.imul(salt + turn, 0xc2b2ae35)) >>> 0 || 1;
}

function rollRng(state, actorId, salt) {
  const rng = createRng(mixSeed(state, actorId, salt));
  return rng;
}

function commitRng(state, rng) {
  state.rngState = rng.getSeed();
}

function qtyAt(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  const qty = bag[itemId] ?? bag[String(itemId)] ?? 0;
  return qty > 0 ? qty : 0;
}

function setQty(bag, itemId, qty) {
  if (qty <= 0) {
    delete bag[itemId];
    delete bag[String(itemId)];
    return;
  }
  bag[itemId] = qty;
}

function addQty(state, cityId, itemId, delta) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const next = qtyAt(state, cityId, itemId) + delta;
  if (next < 0) throw new SimError('bag.insufficient', 'Hành lý không đủ.');
  setQty(state.bag[cityId], itemId, next);
}

function bagEntries(state, cityId) {
  return ITEMS.map((item) => ({ itemId: item.id, nameVi: item.nameVi, quantity: qtyAt(state, cityId, item.id), basePrice: item.basePrice }))
    .filter((entry) => entry.quantity > 0);
}

function summaryVi(entries) {
  if (!entries.length) return '';
  return entries.map((entry) => `${entry.nameVi} ×${entry.quantity}`).join(', ');
}

function hazardFor(state, fromId, toId) {
  const warHazard = getActiveRouteHazard(state, fromId, toId);
  if (warHazard && (warHazard.dangerDelta > 0 || warHazard.blockedReasonVi)) {
    return {
      dangerDelta: warHazard.dangerDelta || 0,
      blocked: Boolean(warHazard.blockedReasonVi),
      reasonVi: warHazard.blockedReasonVi || ''
    };
  }
  const hazards = state.routeHazards;
  if (!hazards) return null;
  const hazard = hazards[`${fromId}-${toId}`] || hazards[`${toId}-${fromId}`] || null;
  if (!hazard) return null;
  if (hazard.untilDayIndex != null && hazard.untilDayIndex < state.clock.dayIndex) return null;
  return hazard;
}

function routeEdgeKey(a, b) {
  const na = Number(a);
  const nb = Number(b);
  return na < nb ? `${na}-${nb}` : `${nb}-${na}`;
}

function edgeDanger(state, fromId, toId, hazardMap = null) {
  const route = findRoute(fromId, toId);
  const hazard = hazardMap ? (hazardMap.get(routeEdgeKey(fromId, toId)) ?? null) : hazardFor(state, fromId, toId);
  return clamp((route?.danger ?? 1) + (hazard?.dangerDelta || 0), 1, 5);
}

function modeProfile(modeKey, baseDays) {
  if (modeKey === 'horse') {
    const actualDays = Math.max(1, Math.ceil(baseDays * 0.65));
    return { modeKey, nameVi: 'Dịch mã', noteVi: 'Nhanh nhất · Mang 20 đv', actualDays, fee: baseDays * 15, rations: actualDays, fatigue: actualDays * 4, carryCapacity: 20 };
  }
  if (modeKey === 'caravan') {
    return { modeKey, nameVi: 'Tiêu cục', noteVi: 'Không gặp cướp · Mang 120 đv', actualDays: baseDays, fee: baseDays * 25, rations: baseDays, fatigue: baseDays * 3, carryCapacity: 120 };
  }
  return { modeKey: 'walk', nameVi: 'Bộ hành', noteVi: 'Không tốn tiền · Mang 40 đv', actualDays: baseDays, fee: 0, rations: baseDays, fatigue: baseDays * 7, carryCapacity: 40 };
}

function evaluatePathHazards(state, path, hazardMap = null) {
  let blockedReasonVi = '';
  let danger = 0;
  if (path.pathNodeIds.length < 2 || path.baseDays <= 0) {
    blockedReasonVi = 'Không có đường bộ thông thương đến thành này.';
  } else {
    for (let index = 0; index < path.pathNodeIds.length - 1; index += 1) {
      const from = path.pathNodeIds[index];
      const to = path.pathNodeIds[index + 1];
      const hazard = hazardMap ? (hazardMap.get(routeEdgeKey(from, to)) ?? null) : hazardFor(state, from, to);
      if (!blockedReasonVi && (hazard?.blocked || hazard?.isBlocked)) {
        blockedReasonVi = hazard.reasonVi || hazard.blockedReasonVi || 'Con đường đang bị phong ấn.';
      }
      const d = edgeDanger(state, from, to, hazardMap);
      if (d > danger) danger = d;
    }
    if (!danger) danger = path.danger || 1;
  }
  return { danger, blockedReasonVi };
}

function buildQuoteFromPath(modeKey, path, danger, blockedReasonVi, hasWarhorse, storageBonus = 0) {
  const profile = modeProfile(modeKey, blockedReasonVi ? 0 : path.baseDays);
  if (!blockedReasonVi && hasWarhorse) {
    profile.actualDays = Math.max(1, Math.floor(profile.actualDays * 0.8));
    profile.carryCapacity += 15;
    profile.noteVi = `${profile.noteVi} · Chiến Mã (+15 đv, nhanh 20%)`;
  }
  if (!blockedReasonVi && storageBonus > 0) {
    profile.carryCapacity += storageBonus;
    profile.noteVi = `${profile.noteVi} · Trữ vật (+${storageBonus} đv)`;
  }
  if (blockedReasonVi) {
    profile.actualDays = 0;
    profile.fee = 0;
    profile.rations = 0;
    profile.fatigue = 0;
  }
  return {
    modeKey: profile.modeKey,
    nameVi: profile.nameVi,
    noteVi: profile.noteVi,
    baseDays: path.baseDays,
    actualDays: profile.actualDays,
    fee: profile.fee,
    rations: profile.rations,
    fatigue: profile.fatigue,
    pathNodeIds: path.pathNodeIds,
    carryCapacity: profile.carryCapacity,
    danger,
    blockedReasonVi
  };
}

function travelQuote(state, fromId, toId, modeKey, hazardMap = null) {
  const path = findShortestPath(fromId, toId);
  const { danger, blockedReasonVi } = evaluatePathHazards(state, path, hazardMap);
  const hasWarhorse = isEquipped(state, 7);
  const storageBonus = storageCarryBonus(state) - (hasWarhorse ? 15 : 0);
  return buildQuoteFromPath(modeKey, path, danger, blockedReasonVi, hasWarhorse, storageBonus);
}

function moveLuggage(state, fromId, toId, capacity) {
  const entries = bagEntries(state, fromId).sort((a, b) => b.basePrice - a.basePrice || a.itemId - b.itemId);
  let room = capacity;
  for (const entry of entries) {
    if (room <= 0) break;
    const moved = Math.min(room, entry.quantity);
    addQty(state, fromId, entry.itemId, -moved);
    addQty(state, toId, entry.itemId, moved);
    room -= moved;
  }
}

function resolveRealm(codeOrId) {
  const direct = findMysticRealm(codeOrId);
  if (direct) return direct;
  if (typeof codeOrId === 'string' && codeOrId.trim() !== '' && Number.isInteger(Number(codeOrId))) {
    return findMysticRealm(Number(codeOrId));
  }
  return null;
}

function readVisit(state, realmId) {
  const book = state.mysticVisits;
  if (!book) return null;
  return book[realmId] || book[String(realmId)] || null;
}

export function cooldownDays(state, realm) {
  const visit = readVisit(state, realm.id);
  if (!visit || visit.lastExploredDay == null) return 0;
  return Math.max(0, visit.lastExploredDay + EXPLORE_COOLDOWN - state.clock.dayIndex);
}

/** The lowest realm a mystic place admits. */
export function realmTierName(realm) {
  return CULTIVATION_TIERS.find((t) => t.tier === realm.minRealmTier)?.nameVi ?? CULTIVATION_TIERS[0].nameVi;
}

function celestialBoostVi(celestial, realm) {
  const known = CELESTIAL_PHENOMENA.find((phenomenon) => phenomenon.code === celestial.code);
  if (celestial.code === 'nine_stars') return 'Cửu tinh liên châu tăng Tu Vi khi tham ngộ và tĩnh tọa.';
  if (celestial.code === 'qi_tide') return 'Linh triều đang dâng: dịch chuyển rẻ hơn, linh khí dễ tụ.';
  if (known && known.element === realm.element) return 'Linh mạch cùng thuộc tính đang cộng hưởng với bí cảnh.';
  return celestial.bonusSummaryVi;
}

export function gainExperiencePoints(state, delta) {
  const c = ensureCultivationState(state);
  const next = clamp(Math.trunc((c.experiencePoints ?? 100) + Number(delta || 0)), 0, 100);
  c.experiencePoints = next;
  return next;
}

export function revealAroundCity(state, cityId, hops = 1) {
  const sim = ensureWorldSimState(state);
  const set = new Set(Array.isArray(sim.discoveredCityIds) ? sim.discoveredCityIds.map(Number) : []);
  const start = Number(cityId);
  if (Number.isInteger(start) && findCity(start)) {
    let frontier = [start];
    set.add(start);
    for (let h = 0; h < Math.max(0, Math.trunc(hops)); h += 1) {
      const nextFrontier = [];
      for (const cur of frontier) {
        for (const n of getConnectedCityIds(cur)) {
          if (!set.has(n)) {
            set.add(n);
            nextFrontier.push(n);
          }
        }
      }
      frontier = nextFrontier;
    }
  }
  sim.discoveredCityIds = [...set].sort((a, b) => a - b);
  return sim.discoveredCityIds;
}

function buildEffectiveDiscoveredSet(state) {
  const sim = ensureWorldSimState(state);
  const dayNow = state.clock?.dayIndex ?? 0;
  const set = new Set(Array.isArray(sim.discoveredCityIds) ? sim.discoveredCityIds.map(Number) : []);
  if (state.player?.currentCityId) set.add(Number(state.player.currentCityId));
  if (state.abode?.founded && state.abode.cityId) set.add(Number(state.abode.cityId));
  for (const [cid, spy] of Object.entries(sim.spies || {})) {
    if (spy && Number(spy.level || 0) > 0) set.add(Number(cid));
  }
  for (const r of sim.rumors || []) {
    if (r?.cityId && (r.expiresDay == null || r.expiresDay > dayNow)) set.add(Number(r.cityId));
  }
  for (const p of sim.npcProposals || []) {
    if (p?.cityId && (p.expiresDay == null || p.expiresDay >= dayNow)) set.add(Number(p.cityId));
  }
  return set;
}

function teleportOffer(state) {
  const c = ensureCultivationState(state);
  const tier = c.realmTier ?? 0;
  const celestial = getCelestialPhenomenon(state.clock.dayIndex);
  const tide = celestial.code === 'qi_tide';
  let qiCost = tide ? 10 : 20;
  if (c.daoPath === 'formation') qiCost = Math.max(4, Math.round(qiCost * 0.65));
  return {
    unlocked: tier >= 1,
    qiCost,
    feeCost: tier >= 4 ? 0 : tide ? 18 : 35,
    requirementVi: tier >= 1
      ? `Thần hành đã mở${c.daoPath === 'formation' ? ' (Trận Tu giảm 35% linh khí)' : ''}. Trên Linh Triều phí giảm; từ Nguyên Anh miễn linh thạch.`
      : 'Cần đột phá tới Luyện Khí mới có thể thần hành giữa các thành.'
  };
}

let STATIC_WORLD_ATLAS_CACHE = null;

export function getStaticWorldAtlas() {
  if (STATIC_WORLD_ATLAS_CACHE) return STATIC_WORLD_ATLAS_CACHE;
  STATIC_WORLD_ATLAS_CACHE = {
    canvasWidth: WORLD_CANVAS.width,
    canvasHeight: WORLD_CANVAS.height,
    originOffsetX: WORLD_CANVAS.offsetX,
    originOffsetY: WORLD_CANVAS.offsetY,
    cities: CITIES.map((entry) => ({
      id: entry.id,
      code: entry.code,
      nameVi: entry.nameVi,
      regionVi: entry.regionVi,
      art: entry.art,
      wonderVi: entry.wonderVi,
      x: entry.x,
      y: entry.y,
      priceFactorPermille: entry.priceFactorPermille,
      dangerLevel: entry.dangerLevel,
      biomeVi: entry.biomeVi,
      climateVi: entry.climateVi,
      topographyVi: entry.topographyVi,
      primarySpecialtyVi: entry.primarySpecialtyVi,
      secondarySpecialtyVi: entry.secondarySpecialtyVi,
      governorNameVi: entry.governorNameVi,
      tier: entry.tier || 'citadel',
      isStarterVillage: Boolean(entry.isStarterVillage),
      resourceNamesVi: (entry.resourceNodes || []).map((id) => findItem(id)?.nameVi).filter(Boolean)
    })),
    realms: MYSTIC_REALMS.map((realm) => ({
      id: realm.id,
      code: realm.code,
      nameVi: realm.nameVi,
      nameHan: realm.nameHan,
      kind: realm.kind,
      element: realm.element,
      regionVi: realm.regionVi,
      loreVi: realm.loreVi,
      specialtyVi: realm.specialtyVi,
      minRealmTier: realm.minRealmTier,
      dangerLevel: realm.dangerLevel,
      anchorCitadelId: realm.anchorCitadelId,
      anchorCityNameVi: findCity(realm.anchorCitadelId)?.nameVi ?? '',
      x: realm.x,
      y: realm.y
    })),
    leyLines: LEY_LINES.map((line) => ({
      code: line.code,
      nameVi: line.nameVi,
      element: line.element,
      points: line.points.map((point) => ({ x: point.x, y: point.y }))
    })),
    routes: ROUTES.map((route) => ({
      fromId: route.fromId,
      toId: route.toId,
      days: route.days,
      danger: route.danger,
      kind: route.kind || 'land'
    }))
  };
  return STATIC_WORLD_ATLAS_CACHE;
}

function presentPerson(person) {
  const row = { id: person.id, nameVi: person.nameVi };
  if (person.affinity) row.affinity = person.affinity;
  if (person.isNemesis) row.isNemesis = true;
  if (person.escortPending) row.escortPending = true;
  return row;
}

export function buildMapScene(state, recommendation = null, options = {}) {
  const compact = Boolean(options?.compact);
  const sim = ensureWorldSimState(state);
  const city = cityOf(state);
  const celestial = getCelestialPhenomenon(state.clock.dayIndex);
  const tier = tierDef(state);
  const counts = new Map(FACTIONS.map((faction) => [faction.id, 0]));
  const besiegedCityIds = new Set((sim.wars || []).map((w) => Number(w.targetCityId)));
  const heroesByCity = new Map();
  const dayNow = state.clock?.dayIndex ?? 0;
  const GOAL_LABEL_MAP = {
    cultivate: 'Đang bế quan tu luyện',
    gather: 'Đang tìm linh dược/khoáng',
    trade: 'Đang đi buôn bán',
    hunt: 'Đang lịch luyện trừ yêu',
    breakthrough_prep: 'Sắp độ kiếp (mời hộ pháp)',
    war: 'Đang hành quân trợ chiến',
    auction: 'Đang dự Đấu Giá Hội'
  };
  for (const npc of HERO_NPCS) {
    const locId = Number(sim.npcLocations?.[npc.id] ?? sim.npcLocations?.[String(npc.id)] ?? npc.cityId ?? 0);
    if (!locId) continue;
    let bucket = heroesByCity.get(locId);
    if (!bucket) {
      bucket = [];
      heroesByCity.set(locId, bucket);
    }
    if (bucket.length < 8) {
      const st = sim.npcStates?.[npc.id] ?? sim.npcStates?.[String(npc.id)] ?? {};
      bucket.push(presentPerson({
        id: npc.id,
        nameVi: npc.nameVi,
        titleVi: npc.titleVi || '',
        affinity: Number(state.social?.affinity?.[npc.id] ?? state.social?.affinity?.[String(npc.id)] ?? 0),
        goalLabelVi: GOAL_LABEL_MAP[st.goal] || 'Tự do du hành',
        isNemesis: Number(st.grudge || 0) >= 50,
        escortPending: Number(st.escortExpiresDay || 0) >= dayNow
      }));
    }
  }
  for (const city of CITIES) {
    const bucket = heroesByCity.get(city.id) ?? [];
    for (const person of localNpcsForCity(city.id)) {
      if (bucket.length >= 8) break;
      bucket.push(presentPerson({
        id: person.id,
        nameVi: person.nameVi,
        titleVi: person.titleVi,
        affinity: Number(state.social?.affinity?.[person.id] ?? state.social?.affinity?.[String(person.id)] ?? 0),
        goalLabelVi: person.titleVi,
        isNemesis: false,
        escortPending: false,
      }));
    }
    if (bucket.length) heroesByCity.set(city.id, bucket);
  }
  const hazardMap = new Map();
  const routeHazards = [];
  let hazardSig = '';
  for (const route of ROUTES) {
    const h = hazardFor(state, route.fromId, route.toId);
    if (h) {
      const ek = routeEdgeKey(route.fromId, route.toId);
      hazardMap.set(ek, h);
      const blocked = Boolean(h.blocked || h.isBlocked);
      const effDanger = clamp((route.danger ?? 1) + (h.dangerDelta || 0), 1, 5);
      const blockedReasonVi = blocked ? (h.reasonVi || h.blockedReasonVi || 'Con đường đang bị phong ấn.') : '';
      if (effDanger !== route.danger || blockedReasonVi) {
        routeHazards.push({ fromId: route.fromId, toId: route.toId, danger: effDanger, blockedReasonVi });
        hazardSig += `${ek}:${effDanger}:${blocked ? 1 : 0},`;
      }
    }
  }
  const tradeHints = buildCityBestTradeHintsMap(state);
  const discoveredCitySet = buildEffectiveDiscoveredSet(state);
  const hasWarhorse = isEquipped(state, 7);
  const storageBonus = storageCarryBonus(state) - (hasWarhorse ? 15 : 0);
  const quotesKey = `${city.id}:${hasWarhorse ? 1 : 0}:${storageBonus}:${hazardSig}`;
  const quotesReused = compact && Boolean(options?.quotesKey) && options.quotesKey === quotesKey;
  const bagRoot = state.bag;
  const atlas = compact ? getStaticWorldAtlas() : null;
  const cities = CITIES.map((entry, idx) => {
    const faction = getCityOwnerFaction(state, entry.id) || getCityFactionForScenario(state.meta?.scenarioCode, entry.id) || findFaction(entry.factionId);
    if (faction) counts.set(faction.id, (counts.get(faction.id) || 0) + 1);
    const bagObj = bagRoot?.[entry.id];
    const stored = bagObj && Object.keys(bagObj).length > 0 ? bagEntries(state, entry.id) : [];
    let quotes;
    if (!quotesReused) {
      quotes = [];
      if (entry.id !== city.id) {
        const path = findShortestPath(city.id, entry.id);
        const { danger, blockedReasonVi } = evaluatePathHazards(state, path, hazardMap);
        quotes = [
          buildQuoteFromPath('walk', path, danger, blockedReasonVi, hasWarhorse, storageBonus),
          buildQuoteFromPath('horse', path, danger, blockedReasonVi, hasWarhorse, storageBonus),
          buildQuoteFromPath('caravan', path, danger, blockedReasonVi, hasWarhorse, storageBonus)
        ];
      }
    }
    const shock = state.cityMarketShocks?.[entry.id] ?? state.cityMarketShocks?.[String(entry.id)];
    const activeShock = shock && typeof shock === 'object' && (shock.expiresDay == null || shock.expiresDay > dayNow) ? shock : null;
    const spyEntry = sim.spies?.[entry.id] ?? sim.spies?.[String(entry.id)];
    const dyn = {
      id: entry.id,
      storedItemsSummaryVi: stored.length > 0 ? summaryVi(stored) : '',
      factionId: faction?.id ?? 0,
      factionNameVi: faction?.nameVi ?? '',
      factionColor: faction?.color ?? '',
      underSiege: besiegedCityIds.has(entry.id),
      presentHeroes: heroesByCity.get(entry.id) ?? [],
      marketShockVi: activeShock ? String(activeShock.reasonVi || '') : '',
      marketShockDelta: activeShock ? Number(activeShock.factorPermilleDelta || 0) : 0,
      spyLevel: spyEntry && typeof spyEntry === 'object' ? Math.max(0, Math.trunc(Number(spyEntry.level) || 0)) : 0,
      bestTradeHintVi: tradeHints.get(entry.id) ?? '',
      discovered: discoveredCitySet.has(entry.id)
    };
    if (!quotesReused) dyn.quotes = quotes;
    if (compact) return dyn;
    return {
      ...atlas?.cities?.[idx],
      id: entry.id,
      code: entry.code,
      nameVi: entry.nameVi,
      regionVi: entry.regionVi,
      art: entry.art,
      wonderVi: entry.wonderVi,
      x: entry.x,
      y: entry.y,
      priceFactorPermille: entry.priceFactorPermille,
      dangerLevel: entry.dangerLevel,
      biomeVi: entry.biomeVi,
      climateVi: entry.climateVi,
      topographyVi: entry.topographyVi,
      primarySpecialtyVi: entry.primarySpecialtyVi,
      secondarySpecialtyVi: entry.secondarySpecialtyVi,
      governorNameVi: entry.governorNameVi,
      tier: entry.tier || 'citadel',
      isStarterVillage: Boolean(entry.isStarterVillage),
      resourceNamesVi: (entry.resourceNodes || []).map((id) => findItem(id)?.nameVi).filter(Boolean),
      ...dyn
    };
  });
  const discoveredCount = MYSTIC_REALMS.filter((realm) => readVisit(state, realm.id)).length;
  const teleport = teleportOffer(state);
  const cultivationDto = (() => {
    const c = ensureCultivationState(state);
    const root = getSpiritRootTier(c.rootGrade);
    const forecast = evaluateBreakthrough(state);
    return {
      realmTier: tier.tier,
      subStage: c.subStage,
      subStageNameVi: SUB_STAGE_NAMES[c.subStage] ?? 'Sơ Kỳ',
      realmNameVi: tier.nameVi,
      realmHan: tier.nameHan,
      cultivationExp: c.cultivationExp,
      nextTierExp: tier.expMax,
      spiritQi: c.spiritQi,
      maxSpiritQi: qiCap(state),
      experiencePoints: Math.max(0, Math.min(100, Math.trunc(c.experiencePoints ?? 100))),
      maxExperiencePoints: 100,
      canBreakthrough: forecast.ready,
      foundation: c.foundation,
      heartDemon: c.heartDemon,
      pillToxicity: c.pillToxicity,
      daoPath: c.daoPath,
      rootGrade: c.rootGrade,
      rootGradeNameVi: root.nameVi,
      daoInsights: c.daoInsights,
      realmQualities: [...(c.realmQualities || [])],
      breakthroughForecast: forecast,
      discoveredCount,
      totalRealms: MYSTIC_REALMS.length
    };
  })();
  const celestialDto = {
    code: celestial.code,
    nameVi: celestial.nameVi,
    element: celestial.element,
    summaryVi: celestial.summaryVi,
    bonusSummaryVi: celestial.bonusSummaryVi,
    daysRemaining: celestial.daysRemaining
  };
  const basePayload = {
    currentCityId: city.id,
    currentCityName: city.nameVi,
    dateText: formatDateShort(state.clock),
    cash: state.ledger?.liquid ?? 0,
    fatigue: state.player?.fatigue ?? 0,
    exploration: { discoveredCount: discoveredCitySet.size, totalCities: CITIES.length },
    mapImagePath: null,
    playerPortraitPath: '',
    recommendation: recommendation ?? `Từ ${city.nameVi}, chọn một thành để xem lộ trình, phí và sản vật trước khi lên đường.`,
    cities,
    currentBag: bagEntries(state, city.id).sort((a, b) => b.basePrice - a.basePrice || a.itemId - b.itemId),
    season: getSeason(state.clock.month).key,
    factions: FACTIONS.filter((faction) => (counts.get(faction.id) || 0) > 0).map((faction) => ({
      id: faction.id,
      nameVi: faction.nameVi,
      color: faction.color,
      cityCount: counts.get(faction.id) || 0
    })),
    travellers: buildMapTravellers(state),
    gates: (sim.gates || []).map((g) => {
      const meta = GATE_RANKS[g.rank] ?? GATE_RANKS.E;
      const grade = gateGrade(g.rank);
      const daysRemaining = Math.max(0, (g.expiresDay ?? dayNow) - dayNow);
      return {
        ...g,
        ...gateWorldPosition(g.anchorCityId, g.id),
        daysRemaining,
        isRecommended: (tier.tier ?? 0) >= (g.minRealmTier ?? 0),
        coreNameVi: findItem(meta.coreItemId)?.nameVi || 'Yêu Hạch',
        rankVi: grade.rankVi,
        realmVi: grade.realmVi,
        rankTitleVi: grade.titleVi,
        fit: gateFit(g.rank, tier.tier ?? 0),
        colorKey: g.isRedGate ? 'crimson' : meta.colorKey
      };
    }),
    signals: (() => {
      const escortCityIds = [];
      const npcStates = sim.npcStates || {};
      for (const npc of HERO_NPCS) {
        const st = npcStates[npc.id] ?? npcStates[String(npc.id)];
        if (st && Number(st.escortExpiresDay || 0) >= dayNow) {
          const cid = Number(sim.npcLocations?.[npc.id] ?? sim.npcLocations?.[String(npc.id)] ?? npc.cityId ?? 1);
          escortCityIds.push({ npcId: npc.id, npcNameVi: npc.nameVi, cityId: cid });
        }
      }
      const auction = sim.auction?.active
        ? {
          cityId: sim.auction.cityId,
          endDay: sim.auction.endDay,
          titleVi: 'Hội Đấu Giá Cửu Châu'
        }
        : null;
      const tournament = state.tournament?.active
        ? {
          cityId: state.tournament.cityId,
          kind: state.tournament.kind,
          endDay: state.tournament.endDay,
          titleVi: state.tournament.kind === 'alchemy' ? 'Đại Hội Đấu Đan' : 'Cửu Châu Luận Kiếm'
        }
        : null;
      const calamity = (sim.grandCalamity && !sim.grandCalamity.resolved)
        ? {
          cityId: sim.grandCalamity.cityId,
          kind: sim.grandCalamity.kind,
          titleVi: sim.grandCalamity.titleVi,
          severity: sim.grandCalamity.severity,
          progress: sim.grandCalamity.playerContribution || 0,
          endDay: sim.grandCalamity.endDay
        }
        : null;
      const abode = state.abode?.founded
        ? {
          cityId: state.abode.cityId,
          level: state.abode.level || 1,
          nameVi: state.abode.nameVi || 'Động Phủ Tư Gia',
          hasLoot: (state.abode.storedExp || 0) > 0 || (state.abode.storedHerbs || 0) > 0
        }
        : null;
      const urgentGateRaw = (sim.gates || []).find((g) => g.isRedGate || ((g.expiresDay ?? dayNow) - dayNow) <= 3);
      const urgentGate = urgentGateRaw
        ? {
          id: urgentGateRaw.id,
          rank: urgentGateRaw.rank,
          rankVi: gateGrade(urgentGateRaw.rank).rankVi,
          titleVi: urgentGateRaw.titleVi,
          cityId: urgentGateRaw.anchorCityId,
          isRedGate: Boolean(urgentGateRaw.isRedGate),
          daysRemaining: Math.max(0, (urgentGateRaw.expiresDay ?? dayNow) - dayNow)
        }
        : null;
      // Letters that name a place: a call for help or a challenge. Trade offers and gate invitations need no marker of their own.
      const letters = (sim.npcProposals || [])
        .filter((p) => (p.kind === 'rescue_sos' || p.kind === 'spar_challenge') && (p.expiresDay ?? dayNow) >= dayNow)
        .map((p) => ({ id: p.id, titleVi: p.titleVi, cityId: p.cityId, daysRemaining: (p.expiresDay ?? dayNow) - dayNow }));
      return { auction, tournament, calamity, abode, escortCityIds, urgentGate, letters, leads: leadSignals(state), proposalCount: (sim.npcProposals || []).length };
    })(),
    worldFeed: Array.isArray(sim.worldFeed) ? [...sim.worldFeed].slice(-6).reverse() : []
  };

  if (compact) {
    return {
      kind: 'map_compact',
      ...basePayload,
      quotesKey,
      quotesReused,
      routeHazards,
      mystic: {
        cultivation: cultivationDto,
        celestial: celestialDto,
        teleport,
        realms: MYSTIC_REALMS.map((realm) => ({
          id: realm.id,
          isDiscovered: Boolean(readVisit(state, realm.id)),
          cooldownDays: cooldownDays(state, realm),
          isUnlocked: (state.cultivation?.realmTier ?? 0) >= realm.minRealmTier,
          celestialBoostVi: celestialBoostVi(celestial, realm)
        }))
      }
    };
  }

  return {
    kind: 'map',
    ...basePayload,
    routes: ROUTES.map((route) => {
      const hazard = hazardMap.get(routeEdgeKey(route.fromId, route.toId)) ?? null;
      const blocked = Boolean(hazard?.blocked || hazard?.isBlocked);
      return {
        fromId: route.fromId,
        toId: route.toId,
        days: route.days,
        danger: clamp((route.danger ?? 1) + (hazard?.dangerDelta || 0), 1, 5),
        kind: route.kind || 'land',
        blockedReasonVi: blocked ? (hazard.reasonVi || hazard.blockedReasonVi || 'Con đường đang bị phong ấn.') : ''
      };
    }),
    mystic: {
      canvasWidth: WORLD_CANVAS.width,
      canvasHeight: WORLD_CANVAS.height,
      originOffsetX: WORLD_CANVAS.offsetX,
      originOffsetY: WORLD_CANVAS.offsetY,
      cultivation: cultivationDto,
      celestial: celestialDto,
      realms: MYSTIC_REALMS.map((realm) => {
        const anchor = findCity(realm.anchorCitadelId);
        return {
          id: realm.id,
          code: realm.code,
          nameVi: realm.nameVi,
          nameHan: realm.nameHan,
          kind: realm.kind,
          element: realm.element,
          regionVi: realm.regionVi,
          loreVi: realm.loreVi,
          specialtyVi: realm.specialtyVi,
          minRealmTier: realm.minRealmTier,
          dangerLevel: realm.dangerLevel,
          anchorCitadelId: realm.anchorCitadelId,
          anchorCityNameVi: anchor?.nameVi ?? '',
          x: realm.x,
          y: realm.y,
          isDiscovered: Boolean(readVisit(state, realm.id)),
          cooldownDays: cooldownDays(state, realm),
          isUnlocked: (state.cultivation?.realmTier ?? 0) >= realm.minRealmTier,
          celestialBoostVi: celestialBoostVi(celestial, realm)
        };
      }),
      leyLines: LEY_LINES.map((line) => ({
        code: line.code,
        nameVi: line.nameVi,
        element: line.element,
        points: line.points.map((point) => ({ x: point.x, y: point.y }))
      })),
      teleport
    }
  };
}

function roadEncounter(state, modeKey, danger, destId) {
  const rng = rollRng(state, destId, modeKey === 'horse' ? 2 : modeKey === 'caravan' ? 3 : 1);
  const roll = rng.nextInt(1, 100);
  commitRng(state, rng);
  const lck = state.player?.attributes?.lck ?? 50;
  const spyDest = state.worldSim?.spies?.[destId]?.level ?? 0;
  let ambushChance = clamp(Math.min(40, danger * 7) - Math.floor(Math.max(0, lck - 50) / 5) - spyDest * 5, 5, 40);
  if (state.cultivation?.daoPath === 'beast') ambushChance = Math.max(3, Math.round(ambushChance * 0.6));
  if (modeKey !== 'caravan' && roll <= ambushChance) {
    const loss = Math.min(state.ledger?.liquid ?? 0, danger * 12);
    if (loss > 0) sink(state, loss, 'travel.bandit', 'Sát khí trên đường cướp mất linh thạch');
    addFatigue(state, 4);
    return loss > 0 ? `Gặp dư đảng yêu khấu, mất ${loss} linh thạch.` : 'Yêu khấu chặn đường nhưng túi đã rỗng.';
  }
  if (roll >= 88) {
    const before = state.cultivation?.spiritQi ?? 0;
    addQi(state, 8);
    const gained = (state.cultivation?.spiritQi ?? 0) - before;
    return gained > 0 ? `Linh quang vụt hiện bên đường, thu ${gained} linh khí.` : 'Đường vắng, linh cơ lướt qua không vào được khí hải.';
  }
  return 'Lộ trình bình an, gió núi không nổi sát khí.';
}

function assertTravelReady(state) {
  if ((state.player?.fatigue ?? 0) >= 95) throw new SimError('travel.fatigue', 'Mệt từ 95 trở lên, hãy nghỉ trước khi lên đường.');
  if ((state.player?.stamina ?? 0) < 5) throw new SimError('travel.stamina', 'Thể lực quá yếu. Dùng hồi nguyên đan hoặc nghỉ ngơi.');
}

function doTravel(state, cityId, modeKey) {
  const origin = cityOf(state);
  const dest = findCity(Number(cityId));
  if (!dest) throw new SimError('world.city', 'Không có thành này trên bản đồ.');
  if (dest.id === origin.id) throw new SimError('travel.same_city', 'Ngươi đang đứng ở thành ấy.');
  if (!['walk', 'horse', 'caravan'].includes(modeKey)) throw new SimError('travel.mode', 'Chỉ đi bộ, dịch mã hoặc theo tiêu cục.');
  assertTravelReady(state);
  const quote = travelQuote(state, origin.id, dest.id, modeKey);
  if (quote.blockedReasonVi) throw new SimError('travel.blocked', quote.blockedReasonVi);
  if ((state.ledger?.liquid ?? 0) < quote.fee) throw new SimError('ledger.insufficient', `Cần ${quote.fee} linh thạch lộ phí.`);
  sink(state, quote.fee, 'travel.fee', `Lộ phí ${quote.nameVi} tới ${dest.nameVi}`);
  const eaten = Math.min(qtyAt(state, origin.id, 1), quote.rations);
  if (eaten > 0) addQty(state, origin.id, 1, -eaten);
  const missing = quote.rations - eaten;
  moveLuggage(state, origin.id, dest.id, quote.carryCapacity);
  state.player.currentCityId = dest.id;
  revealAroundCity(state, dest.id, 1);
  const expPoolAfter = gainExperiencePoints(state, Math.min(25, Math.max(8, quote.actualDays * 4)));
  addFatigue(state, quote.fatigue + Math.min(20, missing * 2));
  addStamina(state, -4 * quote.actualDays);
  advanceClock(state, quote.actualDays);
  const encounter = roadEncounter(state, modeKey, quote.danger, dest.id);
  const rationNote = missing > 0 ? ` Thiếu ${missing} phần gạo linh, mệt thêm.` : eaten > 0 ? ` Đã dùng ${eaten} gạo linh.` : '';
  logChronicle(state, 'Lên đường', `${quote.nameVi} từ ${origin.nameVi} tới ${dest.nameVi}. ${encounter}`);
  return { message: `Đến ${dest.nameVi} vào ${formatDateLong(state.clock)} bằng ${quote.nameVi}.${rationNote} (Lịch luyện ${expPoolAfter}/100) ${encounter}`, daysAdvanced: quote.actualDays };
}

function ensureVisit(state, realm, finishDay) {
  if (!state.mysticVisits) state.mysticVisits = {};
  if (!state.mysticVisits[realm.id]) {
    state.mysticVisits[realm.id] = { discoveredDay: finishDay, lastExploredDay: null, exploreCount: 0 };
  }
  return state.mysticVisits[realm.id];
}

function doExplore(state, codeOrId) {
  const realm = resolveRealm(codeOrId);
  if (!realm) throw new SimError('mystic.realm', 'Không có bí cảnh này.');
  const tier = state.cultivation?.realmTier ?? 0;
  if (tier < realm.minRealmTier) throw new SimError('mystic.tier', `${realm.nameVi} chỉ mở với tu sĩ ${realmTierName(realm)} trở lên.`);
  if ((state.player?.fatigue ?? 0) >= 92) throw new SimError('mystic.fatigue', 'Mệt từ 92 trở lên, chưa đủ sức vào bí cảnh.');
  if ((state.player?.stamina ?? 0) < 8) throw new SimError('mystic.stamina', 'Thể lực không đủ để tham ngộ.');
  if (cooldownDays(state, realm) > 0) throw new SimError('mystic.cooldown', `${realm.nameVi} còn ${cooldownDays(state, realm)} ngày phong ấn sau lần khai mở trước.`);
  const days = Math.max(1, Math.ceil(realm.dangerLevel / 2));
  const finish = state.clock.dayIndex + days;
  const celestial = getCelestialPhenomenon(state.clock.dayIndex);
  const attrs = state.player?.attributes || {};
  let exp = Math.min(80, 12 + realm.dangerLevel * 8);
  let qi = Math.min(40, 8 + realm.dangerLevel * 3);
  let cash = Math.min(200, 20 + realm.dangerLevel * 15);
  let fame = 2 + Math.min(3, realm.dangerLevel);
  const bonusNotes = [];
  if (celestial.code === 'nine_stars') {
    exp = Math.min(100, Math.floor(exp * 5 / 4));
    bonusNotes.push('Cửu Tinh +25% Tu Vi');
  }
  if (celestial.code === 'qi_tide') {
    exp = Math.min(100, Math.floor(exp * 5 / 4));
    qi = Math.min(50, Math.floor(qi * 5 / 4));
    bonusNotes.push('Linh Triều +25% Tu Vi & Linh khí');
  }
  if (celestial.code === 'blood_moon') {
    cash *= 2;
    bonusNotes.push('Huyết Nguyệt x2 linh thạch');
  }
  if (celestial.code === 'azure_dragon') {
    if (realm.code === 'eastern_sea_dragon_palace' || realm.code === 'immortal_mist_isle') {
      fame += 40;
      bonusNotes.push('Thanh Long +40 danh vọng');
    } else {
      fame += 6;
    }
  }
  if (celestial.code === 'heavenly_thunder') {
    if (realm.code === 'starfall_desert' || realm.code === 'jade_sword_pavilion') {
      attrs.war = Math.min(150, (attrs.war ?? 50) + 2);
      attrs.wil = Math.min(150, (attrs.wil ?? 50) + 2);
      state.player.attributes = attrs;
      bonusNotes.push('Thiên Lôi tôi luyện: Võ +2, Ý chí +2');
    } else {
      exp = Math.min(100, exp + 10);
    }
  }
  if (celestial.code === 'purple_qi') {
    if (realm.code === 'southern_ridge_grotto' || realm.code === 'eastern_peak_altar') {
      state.player.stress = 0;
      attrs.int = Math.min(150, (attrs.int ?? 50) + 2);
      state.player.attributes = attrs;
      bonusNotes.push('Tử Khí Đông Lai: hết căng thẳng, Trí +2');
    } else {
      qi = Math.min(50, qi + 8);
    }
  }
  if (isEquipped(state, 9)) {
    cash = Math.round(cash * 1.2);
    bonusNotes.push('Dạ Minh Châu +20% linh thạch');
  }
  if ((attrs.lck ?? 50) >= 60) {
    cash = Math.round(cash * 1.15);
    bonusNotes.push('Khí vận +15% linh thạch');
  }
  const pool = dropPoolForTier(realm.minRealmTier);
  const rng = rollRng(state, realm.id, 11);
  const drop = findItem(pool[rng.nextInt(0, pool.length - 1)]);
  commitRng(state, rng);
  const c = ensureCultivationState(state);
  const rootMult = getSpiritRootTier(c.rootGrade).expMult * constitutionExpMult(state);
  exp = Math.round(exp * rootMult);
  c.foundation = clamp((c.foundation ?? 80) + 4, 0, 100);
  c.daoInsights = clamp((c.daoInsights ?? 0) + 1, 0, 99);
  addExp(state, exp);
  addQi(state, qi);
  addFame(state, fame);
  source(state, cash, 'mystic.explore', `Cơ duyên tại ${realm.nameVi}`);
  if (drop) addQty(state, state.player.currentCityId, drop.id, 1);
  const exploreFatigue = c.daoPath === 'body' ? Math.max(2, Math.round(6 * days * 0.65)) : 6 * days;
  addFatigue(state, exploreFatigue);
  addStamina(state, -6);
  const visit = ensureVisit(state, realm, finish);
  visit.discoveredDay = visit.discoveredDay ?? finish;
  visit.lastExploredDay = finish;
  visit.exploreCount = (visit.exploreCount || 0) + 1;
  advanceClock(state, days);
  const dropText = drop ? ` Nhặt được ${drop.nameVi}.` : '';
  const extraText = bonusNotes.length ? ` (${bonusNotes.join(' · ')})` : '';
  logChronicle(state, 'Khai mở bí cảnh', `${realm.nameVi}: +${exp} Tu Vi, +${qi} linh khí, +4 căn cơ, +1 ngộ đạo, ${cash} linh thạch.`);
  return { message: `Từ ${realm.nameVi} trở về với ${exp} Tu Vi, ${qi} linh khí, +4 căn cơ, +1 ngộ đạo và ${cash} linh thạch.${dropText}${extraText} Phong ấn ${EXPLORE_COOLDOWN} ngày.`, daysAdvanced: days };
}

function doMeditate(state, codeOrId) {
  const realm = resolveRealm(codeOrId);
  if (!realm) throw new SimError('mystic.realm', 'Không có bí cảnh này để tĩnh tọa.');
  const c = ensureCultivationState(state);
  const tier = c.realmTier ?? 0;
  if (tier < realm.minRealmTier) throw new SimError('mystic.tier', `Tĩnh tọa ${realm.nameVi} cần cảnh giới ${realmTierName(realm)}.`);
  const isAtAnchor = realm.anchorCitadelId === state.player.currentCityId;
  const celestial = getCelestialPhenomenon(state.clock.dayIndex);
  let exp = isAtAnchor ? 38 : 26;
  if (celestial.code === 'nine_stars') exp = Math.floor(exp * 3 / 2);
  exp = Math.round(exp * getSpiritRootTier(c.rootGrade).expMult * constitutionExpMult(state));
  let qi = isAtAnchor ? 25 : 16;
  const hasIncense = isEquipped(state, 8);
  if (hasIncense) qi += 4;
  const finish = state.clock.dayIndex + 1;
  if (!readVisit(state, realm.id)) ensureVisit(state, realm, finish);
  c.foundation = clamp((c.foundation ?? 80) + 3, 0, 100);
  c.heartDemon = clamp((c.heartDemon ?? 0) - 6, 0, 100);
  c.pillToxicity = clamp((c.pillToxicity ?? 0) - 5, 0, 100);
  addExp(state, exp);
  addQi(state, qi);
  addFatigue(state, -15);
  addStress(state, -22);
  advanceClock(state, 1);
  const modeNote = isAtAnchor ? 'trực tiếp tại long mạch' : 'cảm ứng từ xa';
  const incenseNote = hasIncense ? ' · Trầm Hương +4 linh khí' : '';
  return { message: `Tĩnh tọa (${modeNote}) tại ${realm.nameVi}, Tu Vi +${exp}, linh khí +${qi}, căn cơ +3, giảm tâm ma/đan độc${incenseNote}.`, daysAdvanced: 1 };
}

function doPurify(state) {
  const c = ensureCultivationState(state);
  if ((state.player?.fatigue ?? 0) >= 90) throw new SimError('mystic.fatigue', 'Mệt mỏi quá nặng để tẩy tủy. Hãy nghỉ trước.');
  if ((state.player?.stamina ?? 0) < 10) throw new SimError('mystic.stamina', 'Cần tối thiểu 10 thể lực để tẩy tủy củng cố căn cơ.');
  c.pillToxicity = clamp((c.pillToxicity ?? 0) - 25, 0, 100);
  c.heartDemon = clamp((c.heartDemon ?? 0) - 20, 0, 100);
  c.foundation = clamp((c.foundation ?? 80) + 12, 0, 100);
  addQi(state, 12);
  addExp(state, 10);
  addStamina(state, -10);
  addStress(state, -25);
  advanceClock(state, 2);
  logChronicle(state, 'Tẩy tủy củng cố', `Căn cơ đạt ${c.foundation}%, tâm ma ${c.heartDemon}, đan độc ${c.pillToxicity}.`);
  return {
    message: `Tẩy tủy 2 ngày: -25 đan độc, -20 tâm ma, +12 căn cơ (${c.foundation}%), +12 linh khí, +10 Tu Vi.`,
    daysAdvanced: 2
  };
}

function doBreakthrough(state, modeRaw = 'steady') {
  const mode = ['steady', 'pill', 'dao', 'force'].includes(modeRaw) ? modeRaw : 'steady';
  const c = ensureCultivationState(state);
  const f = evaluateBreakthrough(state);
  if (f.currentTier >= 5) throw new SimError('mystic.breakthrough', 'Hóa Thần đã là đỉnh cảnh hiện tại.');
  if (!f.ready) {
    throw new SimError('mystic.breakthrough', `Tu Vi còn thiếu. Cần ${tierDef(state).expMax}, đang có ${c.cultivationExp}.`);
  }
  const cityId = state.player.currentCityId;
  let score = f.totalScore;
  let usedNote = '';
  let wardUsed = false;

  if (mode === 'pill') {
    const pillId = qtyAt(state, cityId, f.recommendedPillId) > 0
      ? f.recommendedPillId
      : (qtyAt(state, cityId, 24) > 0 ? 24 : 0);
    if (!pillId) {
      throw new SimError('mystic.pill_missing', `Cần ${f.recommendedPillNameVi} hoặc Phá Cảnh Đan tại thành hiện tại để Phục Đan Độ Kiếp.`);
    }
    const pillItem = findItem(pillId);
    addQty(state, cityId, pillId, -1);
    score += 24;
    c.foundation = clamp((c.foundation ?? 80) + 10, 0, 100);
    const toxGain = scalePillToxicity(state, c.daoPath === 'alchemy' ? 3 : 6);
    c.pillToxicity = clamp((c.pillToxicity ?? 0) + toxGain, 0, 100);
    usedNote = ` · Phục ${pillItem?.nameVi ?? 'đan dược'} (+24 đạo tâm, +10 căn cơ, +${toxGain} đan độc)`;
  } else if (mode === 'dao') {
    if ((c.foundation ?? 80) < 80 || (c.heartDemon ?? 0) > 25 || (c.daoInsights ?? 0) < 2) {
      throw new SimError('mystic.dao_requirements', `Ngộ Đạo Hợp Thiên cần Căn cơ ≥ 80 (${c.foundation}), Tâm ma ≤ 25 (${c.heartDemon}) và Ngộ đạo ≥ 2 (${c.daoInsights}).`);
    }
    c.daoInsights -= 2;
    score += 16;
    usedNote = ' · Ngộ Đạo Hợp Thiên (+16 đạo tâm, chắc chắn Thiên Đạo Phẩm nếu thành)';
  } else if (mode === 'force') {
    score += 10;
    c.lifespanPenalty = (c.lifespanPenalty || 0) + 10;
    usedNote = ' · Cưỡng Hành Độ Kiếp (+10 đạo tâm, -10 năm thọ nguyên, rủi ro Tẩu Hỏa Nhập Ma cao)';
  } else if (f.hasWardTalisman) {
    addQty(state, cityId, 28, -1);
    score += 10;
    wardUsed = true;
    usedNote = ' · Tự kích hoạt Hộ Mạch Độ Kiếp Phù (+10 đạo tâm, giảm 50% phản phệ)';
    if (c.daoPath === 'talisman') {
      score += 10;
      usedNote += ' · Phù Tu gia trì (+10 đạo tâm)';
    }
  }

  // Consume one-shot hired/favor protector after attempting tribulation
  if (c.hiredProtectorBonus > 0) {
    usedNote += ` · ${c.hiredProtectorLabel || 'Hộ pháp'} ra tay (+${c.hiredProtectorBonus})`;
    c.hiredProtectorBonus = 0;
    c.hiredProtectorLabel = '';
  }

  advanceClock(state, 1);

  if (score < f.target) {
    c.breakthroughAttempts = (c.breakthroughAttempts || 0) + 1;
    let backlashMult = 1.0;
    if (wardUsed) backlashMult *= 0.5;
    if (c.daoPath === 'formation') backlashMult *= 0.65;

    if (mode === 'force') {
      const expLoss = Math.round(c.cultivationExp * 0.15 * backlashMult);
      c.cultivationExp = Math.max(tierDef(state).minExp, c.cultivationExp - expLoss);
      c.spiritQi = Math.max(0, c.spiritQi - Math.round(20 * backlashMult));
      c.heartDemon = clamp(c.heartDemon + scaleHeartDemonGain(state, Math.round(18 * backlashMult)), 0, 100);
      c.foundation = clamp(c.foundation - Math.round(8 * backlashMult), 20, 100);
      addFatigue(state, Math.round(24 * backlashMult));
      return {
        message: `Tẩu Hỏa Nhập Ma! (${score}/${f.target})${usedNote} Mất ${expLoss} Tu Vi, tăng tâm ma, tổn hại căn cơ. Hãy tẩy tủy trước khi thử lại!`,
        daysAdvanced: 1
      };
    }

    const qiLoss = Math.round(10 * backlashMult);
    const fatGain = scaleFatigueGain(state, Math.round(12 * backlashMult));
    const demonGain = scaleHeartDemonGain(state, Math.round(10 * backlashMult));
    c.spiritQi = Math.max(0, c.spiritQi - qiLoss);
    c.heartDemon = clamp(c.heartDemon + demonGain, 0, 100);
    addFatigue(state, Math.round(12 * backlashMult));
    addStress(state, demonGain);
    return {
      message: `Độ kiếp chưa thành (${score}/${f.target})${usedNote}. Hao ${qiLoss} linh khí, mệt +${fatGain}, tâm ma +${demonGain}; lần sau +14 đạo tâm.`,
      daysAdvanced: 1
    };
  }

  const margin = score - f.target;
  const quality = (mode === 'dao' || (margin >= 20 && c.foundation >= 85 && c.heartDemon <= 20))
    ? 'Thiên Đạo Phẩm'
    : (margin >= 8 && c.foundation >= 65)
      ? 'Địa Phẩm'
      : 'Phàm Phẩm';
  const statGain = quality === 'Thiên Đạo Phẩm' ? 4 : quality === 'Địa Phẩm' ? 2 : 1;
  const qiBonusGain = quality === 'Thiên Đạo Phẩm' ? 25 : quality === 'Địa Phẩm' ? 10 : 0;
  const dpGain = quality === 'Thiên Đạo Phẩm' ? 2 : 1;

  c.realmTier = f.nextTier;
  c.subStage = 0;
  c.breakthroughAttempts = 0;
  c.maxQiBonus = (c.maxQiBonus || 0) + qiBonusGain;
  c.heartDemon = clamp(c.heartDemon - 15, 0, 100);
  const next = tierDef(state);
  c.spiritQi = qiCap(state);
  c.realmQualities.push({ tier: next.tier, nameVi: next.nameVi, quality });

  if (state.player?.attributes) {
    for (const k of ['war', 'int', 'wil', 'con']) {
      state.player.attributes[k] = Math.min(150, (state.player.attributes[k] ?? 50) + statGain);
    }
  }
  state.player.destinyPoints = Math.trunc((state.player?.destinyPoints ?? 0) + dpGain);
  addFame(state, 20 * next.tier + (quality === 'Thiên Đạo Phẩm' ? 40 : 0));
  logChronicle(state, `Đột phá ${quality}`, `Ngưng thành ${next.nameVi} (${quality}) · Đạo tâm ${score}/${f.target}. +${dpGain} điểm mệnh.`);
  return {
    message: `Thiên kiếp tiêu tan! Phá cảnh lên ${next.nameVi} [${quality}] (${score}/${f.target})${usedNote}. +${statGain} tứ duy, linh khí đầy ${c.spiritQi}, +${dpGain} điểm mệnh!`,
    daysAdvanced: 1
  };
}

function doTeleport(state, cityId) {
  const offer = teleportOffer(state);
  if (!offer.unlocked) throw new SimError('mystic.teleport', offer.requirementVi);
  const dest = findCity(Number(cityId));
  if (!dest) throw new SimError('world.city', 'Không có thành để thần hành tới.');
  if (dest.id === state.player.currentCityId) throw new SimError('travel.same_city', 'Ngươi đang ở thành ấy.');
  if ((state.cultivation?.spiritQi ?? 0) < offer.qiCost) throw new SimError('mystic.qi', `Cần ${offer.qiCost} linh khí để xé không.`);
  if ((state.ledger?.liquid ?? 0) < offer.feeCost) throw new SimError('ledger.insufficient', `Cần ${offer.feeCost} linh thạch cống phù.`);
  sink(state, offer.feeCost, 'mystic.teleport', `Phù phí thần hành tới ${dest.nameVi}`);
  state.cultivation.spiritQi = clamp((state.cultivation.spiritQi || 0) - offer.qiCost, 0, qiCap(state));
  state.player.currentCityId = dest.id;
  revealAroundCity(state, dest.id, 1);
  gainExperiencePoints(state, 10);
  addFatigue(state, 2);
  awardGuildXp(state, 'formation_guild', 10);
  advanceClock(state, 1);
  logChronicle(state, 'Thần hành', `Xé không tới ${dest.nameVi}, tốn ${offer.qiCost} linh khí.`);
  return { message: `Thần hành tới ${dest.nameVi}. Tốn ${offer.qiCost} linh khí${offer.feeCost ? ` và ${offer.feeCost} linh thạch` : ''}. Hành lý để lại kho thành cũ.`, daysAdvanced: 1 };
}

function doSeclude(state, daysRaw) {
  const days = Math.max(1, Math.min(30, Math.trunc(Number(daysRaw) || 7)));
  if ((state.player?.fatigue ?? 0) >= 95) {
    throw new SimError('mystic.fatigue', 'Kinh mạch đang quá mệt mỏi (≥95%), hãy tĩnh tọa nghỉ ngắn trước.');
  }
  const c = ensureCultivationState(state);
  const rootMult = getSpiritRootTier(c.rootGrade).expMult * constitutionExpMult(state);
  const abodeBonus = state.abode?.founded ? 1 + (state.abode.facilities?.spiritArray || 1) * 0.12 : 1;
  let pool = Math.max(0, Math.min(100, Math.trunc(c.experiencePoints ?? 100)));
  let totalExp = 0;
  let totalQi = 0;
  let lowDays = 0;

  for (let d = 0; d < days; d += 1) {
    let eff = 0.35;
    if (pool >= 20) eff = 1.0;
    else if (pool > 0) eff = 0.65;
    else lowDays += 1;
    totalExp += 3.2 * rootMult * abodeBonus * eff;
    totalQi += 2.2 * abodeBonus * eff;
    pool = Math.max(0, pool - 3);
  }

  const gainedExp = Math.max(1, Math.round(totalExp));
  const gainedQi = Math.max(1, Math.round(totalQi));
  c.experiencePoints = pool;
  c.cultivationExp = clamp((c.cultivationExp || 0) + gainedExp, 0, EXP_CAP);
  c.spiritQi = clamp((c.spiritQi || 0) + gainedQi, 0, qiCap(state));
  c.heartDemon = clamp((c.heartDemon || 0) - Math.floor(days / 5), 0, 100);
  syncSubStage(state, CULTIVATION_TIERS);
  addStamina(state, 4 * days);
  addFatigue(state, -3 * days);
  advanceClock(state, days);

  const city = cityOf(state);
  const warnNote = lowDays > 0
    ? ` (Cạn lịch luyện ${lowDays} ngày nên tu chậm — hãy du hành, buôn bán hoặc phong ấn Liệt Phùng để làm đầy!)`
    : '';
  logChronicle(state, `Bế quan ${days} ngày`, `Bế quan tại ${city.nameVi}: +${gainedExp} Tu Vi, +${gainedQi} linh khí. Lịch luyện còn ${pool}/100.`);
  return {
    message: `Bế quan ${days} ngày tại ${city.nameVi}: +${gainedExp} Tu Vi, +${gainedQi} linh khí, Lịch luyện còn ${pool}/100.${warnNote}`,
    daysAdvanced: days
  };
}

export function executeWorldCommand(state, commandId) {
  const parts = String(commandId || '').split(':');
  if (parts[0] === 'travel') return doTravel(state, parts[1], parts[2]);
  if (parts[0] === 'mystic' && parts[1] === 'explore') return doExplore(state, parts[2]);
  if (parts[0] === 'mystic' && parts[1] === 'meditate') return doMeditate(state, parts[2]);
  if (parts[0] === 'mystic' && parts[1] === 'seclude') return doSeclude(state, parts[2]);
  if (parts[0] === 'mystic' && parts[1] === 'breakthrough') return doBreakthrough(state, parts[2] || 'steady');
  if (parts[0] === 'mystic' && parts[1] === 'purify') return doPurify(state);
  if (parts[0] === 'mystic' && parts[1] === 'teleport') return doTeleport(state, parts[2]);
  throw new SimError('world.unknown_command', 'Lệnh thiên hạ không hợp.');
}

function choice(key, label, description, costSummary, isRecommended) {
  return { key, label, description, costSummary, isRecommended };
}

function outcome(partial) {
  const defaultBeats = [];
  if (partial.narrative) {
    defaultBeats.push({
      step: 1,
      phaseVi: partial.requiresChoice ? 'Khởi Duyên' : 'Diễn Biến',
      actorVi: partial.locationName || 'Phố Thị',
      tone: partial.ok === false ? 'danger' : partial.requiresChoice ? 'info' : 'positive',
      textVi: partial.narrative,
      deltaVi: partial.rewardSummary || ''
    });
  }
  return {
    ok: partial.ok,
    title: partial.title,
    locationName: partial.locationName,
    narrative: partial.narrative,
    rewardSummary: partial.rewardSummary,
    eventType: partial.eventType,
    fatigueDelta: partial.fatigueDelta ?? 0,
    stressRelief: partial.stressRelief ?? 0,
    requiresChoice: partial.requiresChoice ?? false,
    choices: partial.choices ?? [],
    merchantOffers: partial.merchantOffers ?? [],
    art: partial.art ?? '',
    beats: Array.isArray(partial.beats) && partial.beats.length > 0 ? partial.beats : defaultBeats
  };
}

function strollLocation(state, city) {
  const names = city.sublocations?.length ? city.sublocations : ['phố thị'];
  const rng = rollRng(state, city.id, 4);
  const name = rng.pick(names);
  commitRng(state, rng);
  return name;
}

const WONDER_REWARD = { exp: 30, fame: 12, stress: 20 };

export function readWonderDay(state, code) {
  return Number(state.wonders?.[code]) || 0;
}

/** First stroll in a city that owns a wonder: a one-off sight instead of a random street event. */
function visitWonder(state, city, wonder) {
  if (!state.wonders || typeof state.wonders !== 'object') state.wonders = {};
  state.wonders[wonder.code] = state.clock.dayIndex;
  addExp(state, WONDER_REWARD.exp);
  addFame(state, WONDER_REWARD.fame);
  addStress(state, -WONDER_REWARD.stress);
  state.pendingStroll = null;
  advanceClock(state, 1);
  logChronicle(state, `Kỳ quan: ${wonder.nameVi}`, `Lần đầu chiêm ngưỡng ${wonder.nameVi} tại ${city.nameVi}. ${wonder.loreVi}`);
  return outcome({
    ok: true,
    title: wonder.nameVi,
    locationName: `Kỳ quan · ${city.nameVi}`,
    narrative: wonder.loreVi,
    rewardSummary: `Lần đầu chiêm ngưỡng: +${WONDER_REWARD.exp} Tu Vi, +${WONDER_REWARD.fame} danh, tâm -${12 + WONDER_REWARD.stress}, mệt +5`,
    eventType: 'Wonder',
    fatigueDelta: 5,
    stressRelief: 12 + WONDER_REWARD.stress,
    art: wonder.code
  });
}

/** Upper limits of the 0-99 roll for what a stroll meets; the rest goes to the teahouse. */
const STROLL_LIMITS = { peaceful: 18, story: 58, market: 71, npc: 81, beast: 89, epiphany: 95 };

const STORY_REWARD = { exp: 8, qi: 12, fame: 4, virtue: 5, sin: 6, greedCash: 45, cash: 28, stress: 8 };
/** Reward factors: a mystery pays at every act, a heard tale pays less, a passed check pays more. */
const STORY_FACTOR = { mystery: 0.6, repeat: 0.5, check: 1.5 };
const STORY_COST = { cash: 25, fatigue: 6 };
const FIRST_TIME_EXP = 5;
const GOOD_END = { exp: 24, fame: 10 };
const PLACE_REWARD = { exp: 28, fame: 12, stress: 10 };
const CONTINENT_REWARD = { exp: 60, fame: 40 };
const RANK_FAME = 20;
const STORY_KIND_VI = { Tale: 'Chuyện lạ', Mystery: 'Kỳ án', Trace: 'Dấu vết', Hidden: 'Ẩn cảnh' };
const ATTR_VI = { war: 'Chiến', ldr: 'Thống lĩnh', int: 'Trí tuệ', pol: 'Chính sự', com: 'Mị lực', wil: 'Ý chí', con: 'Căn cốt', lck: 'Khí vận' };
const CITY_MARK_CAP = 24;
const CITY_MARK_PRICE = { min: 940, mid: 1000, max: 1060, cheaper: 960, dearer: 1040 };

/** Price tilt left on a city after a finished tale: mercy or rest eases the market, greed tightens it. */
function cityMarkPricePermille(gains = []) {
  const set = new Set(Array.isArray(gains) ? gains : []);
  if (set.has('greed')) return CITY_MARK_PRICE.dearer;
  if (set.has('mercy') || set.has('rest')) return CITY_MARK_PRICE.cheaper;
  return CITY_MARK_PRICE.mid;
}

function cityMarkNoteVi(titleVi, cityNameVi, pricePermille) {
  if (pricePermille < CITY_MARK_PRICE.mid) {
    return `Người ${cityNameVi} còn kể lại ${titleVi}: sau việc ấy, chợ phố dễ thở hơn một chút.`;
  }
  if (pricePermille > CITY_MARK_PRICE.mid) {
    return `Người ${cityNameVi} còn kể lại ${titleVi}: sau chuyện tham ấy, giá cả hơi đắt lên.`;
  }
  return `Người ${cityNameVi} còn kể lại ${titleVi}, chuyện vừa khép trên phố.`;
}

/** One mark per city, at most CITY_MARK_CAP cities; a later mark replaces the older one, then the oldest day drops. */
function writeCityMark(state, cityId, { code, titleVi, gains = [] }) {
  const id = Number(cityId);
  if (!Number.isInteger(id) || id <= 0 || !code) return;
  if (!state.cityMarks || typeof state.cityMarks !== 'object' || Array.isArray(state.cityMarks)) state.cityMarks = {};
  const marks = state.cityMarks;
  const pricePermille = clamp(cityMarkPricePermille(gains), CITY_MARK_PRICE.min, CITY_MARK_PRICE.max);
  const cityNameVi = findCity(id)?.nameVi ?? 'thành này';
  marks[id] = {
    code: String(code),
    day: Number(state.clock?.dayIndex) || 0,
    pricePermille,
    noteVi: cityMarkNoteVi(titleVi || STORY_KIND_VI.Tale, cityNameVi, pricePermille)
  };
  const keys = Object.keys(marks);
  if (keys.length <= CITY_MARK_CAP) return;
  keys.sort((a, b) => {
    const dayA = Number(marks[a]?.day) || 0;
    const dayB = Number(marks[b]?.day) || 0;
    if (dayA !== dayB) return dayA - dayB;
    return Number(a) - Number(b);
  });
  for (let i = 0; i < keys.length - CITY_MARK_CAP; i += 1) delete marks[keys[i]];
}

/** Records a find with everything that follows from it. Returns reward lines, none when it was found before. */
function recordFind(state, continent, kind, code, name, relicCode = null) {
  const rankBefore = loreRank(countDiscoveries(state));
  if (!markFound(state, code)) return [];
  const lines = [];
  if (relicCode) {
    const relic = findRelic(relicCode);
    lines.push(`Dị vật: ${relic.nameVi}`);
    logChronicle(state, `${STORY_KIND_VI[kind]}: ${name}`, `Giữ lại ${relic.nameVi}. ${relic.loreVi}`);
    const { relics } = continentProgress(state, continent);
    if (relics.found === relics.total) {
      const c = ensureCultivationState(state);
      addExp(state, CONTINENT_REWARD.exp);
      addFame(state, CONTINENT_REWARD.fame);
      c.daoInsights = clamp((c.daoInsights ?? 0) + 1, 0, 99);
      const landVi = findContinent(continent).nameVi;
      lines.push(`Đủ bộ dị vật ${landVi}: +${CONTINENT_REWARD.exp} Tu Vi, +${CONTINENT_REWARD.fame} danh, +1 ngộ đạo`);
      logChronicle(state, `Thông hiểu ${landVi}`, `Gom đủ ${relics.total} dị vật của ${landVi}, lòng sáng thêm một tầng.`);
    }
  }
  const rank = loreRank(countDiscoveries(state));
  if (rank.min > rankBefore.min) {
    addFame(state, RANK_FAME);
    lines.push(`Danh xưng mới: ${rank.titleVi}, +${RANK_FAME} danh`);
    logChronicle(state, `Danh xưng: ${rank.titleVi}`, `Dị Văn Lục đã ghi ${countDiscoveries(state)} điều, người đời gọi ngươi là ${rank.titleVi}.`);
  }
  return lines;
}

/** A secret place or the end of a trail: it always succeeds and always leaves a relic. */
function visitFind(state, city, { kind, entry }) {
  const name = entry.titleVi ?? entry.nameVi;
  const locationName = `${STORY_KIND_VI[kind]} · ${city.nameVi}`;
  state.pendingStroll = null;
  addExp(state, PLACE_REWARD.exp);
  addFame(state, PLACE_REWARD.fame);
  addStress(state, -PLACE_REWARD.stress);
  advanceClock(state, 1);
  const lines = recordFind(state, entry.continent, kind, entry.code, name, entry.relic);
  writeCityMark(state, city.id, { code: entry.code, titleVi: name });
  const relic = findRelic(entry.relic);
  const rewardSummary = [`+${PLACE_REWARD.exp} Tu Vi, +${PLACE_REWARD.fame} danh, tâm -${12 + PLACE_REWARD.stress}, mệt +5`, ...lines].join(' · ');
  return outcome({
    ok: true,
    title: name,
    locationName,
    narrative: entry.arriveVi ?? entry.textVi,
    rewardSummary,
    eventType: kind,
    fatigueDelta: 5,
    stressRelief: 12 + PLACE_REWARD.stress,
    art: city.art ?? '',
    beats: [
      { step: 1, phaseVi: STORY_KIND_VI[kind], actorVi: city.nameVi, tone: 'epic', textVi: entry.arriveVi ?? entry.textVi, deltaVi: '' },
      { step: 2, phaseVi: 'Dị Vật', actorVi: relic.nameVi, tone: 'positive', textVi: relic.loreVi, deltaVi: '' }
    ]
  });
}

function storyChoices(state, stage, flags) {
  const open = openChoices(stage, flags).map(({ entry, index }) => {
    const notes = [];
    if (entry.cost === 'coin') notes.push(`${STORY_COST.cash} linh thạch`);
    if (entry.cost === 'effort') notes.push(`Mệt +${STORY_COST.fatigue}`);
    if (entry.check) notes.push(`${ATTR_VI[entry.check.attr]} ${checkChance(state, entry.check)}%`);
    return choice(`c${index}`, entry.label, entry.hintVi, notes.join(' · '), false);
  });
  open.push(choice('leave', 'Cáo từ', 'Để chuyện này lại, khi khác có duyên sẽ gặp.', '', false));
  return open;
}

/** Shows the current stage of the pending story; before holds the beats that led to it. */
function showStory(state, before = [], extra = {}) {
  const pending = state.pendingStroll;
  const { story, stage } = findStory(pending.eventType, pending.code, pending.stage);
  const place = pending.locationName.split(' · ')[0];
  const phaseVi = pending.eventType === 'Mystery' ? `${STORY_KIND_VI.Mystery} · Hồi ${pending.act}` : STORY_KIND_VI.Tale;
  return outcome({
    ok: true,
    title: story.titleVi,
    locationName: pending.locationName,
    narrative: fillPlace(stage.textVi, place),
    rewardSummary: '',
    eventType: pending.eventType,
    requiresChoice: true,
    choices: storyChoices(state, stage, pending.flags),
    beats: [...before, { step: before.length + 1, phaseVi, actorVi: pending.locationName, tone: 'info', textVi: fillPlace(stage.textVi, place), deltaVi: '' }],
    ...extra
  });
}

function startStory(state, city, strollSpot, { kind, code }) {
  const { home, spot } = storyPlace(kind, code, city, strollSpot);
  const locationName = `${spot} · ${home.nameVi}`;
  state.pendingStroll = { eventType: kind, locationName, cityId: city.id, code, stage: kind === 'Mystery' ? 'start' : null, act: 1, flags: [] };
  const trip = home.id === city.id
    ? []
    : [{ step: 1, phaseVi: 'Lên Đường', actorVi: city.nameVi, tone: 'info', textVi: `Theo một chuyến phi chu trong ngày, ngươi ghé ${home.nameVi}.`, deltaVi: '' }];
  return showStory(state, trip, { fatigueDelta: 5, stressRelief: 12, art: home.art ?? '' });
}

/** A story left open in this city, e.g. by closing the window or reloading, goes on where it stopped. */
function canResumeStory(state, city) {
  const pending = state.pendingStroll;
  return pending?.cityId === city.id && Boolean(findStory(pending.eventType, pending.code, pending.stage));
}

function payStoryGains(state, entry, factor, locationName) {
  const amount = (value) => Math.max(1, Math.round(value * factor));
  const lines = [];
  for (const gain of entry.gains) {
    if (gain === 'insight') {
      addExp(state, amount(STORY_REWARD.exp));
      lines.push(`+${amount(STORY_REWARD.exp)} Tu Vi`);
    } else if (gain === 'qi') {
      addQi(state, amount(STORY_REWARD.qi));
      lines.push(`+${amount(STORY_REWARD.qi)} linh khí`);
    } else if (gain === 'renown') {
      addFame(state, amount(STORY_REWARD.fame));
      lines.push(`+${amount(STORY_REWARD.fame)} danh`);
    } else if (gain === 'mercy') {
      recordKarmaAction(state, { virtueDelta: amount(STORY_REWARD.virtue), sinDelta: 0, delayDays: 8, reasonVi: `Việc thiện khi du ngoạn ${locationName}` });
      lines.push(`+${amount(STORY_REWARD.virtue)} thiện duyên`);
    } else if (gain === 'greed') {
      source(state, amount(STORY_REWARD.greedCash), 'stroll.story', 'Lợi riêng khi du ngoạn');
      recordKarmaAction(state, { virtueDelta: 0, sinDelta: amount(STORY_REWARD.sin), delayDays: 8, reasonVi: `Tham lợi khi du ngoạn ${locationName}` });
      lines.push(`+${amount(STORY_REWARD.greedCash)} linh thạch`, `+${amount(STORY_REWARD.sin)} nghiệp`);
    } else if (gain === 'coin') {
      source(state, amount(STORY_REWARD.cash), 'stroll.story', 'Thù lao khi du ngoạn');
      lines.push(`+${amount(STORY_REWARD.cash)} linh thạch`);
    } else if (gain === 'rest') {
      addStress(state, -amount(STORY_REWARD.stress));
      lines.push(`tâm -${amount(STORY_REWARD.stress)}`);
    } else if (gain === 'goods') {
      addQty(state, state.player.currentCityId, entry.itemId, 1);
      lines.push(`+1 ${findItem(entry.itemId).nameVi}`);
    }
  }
  return lines;
}

/** One choice of a tale or mystery: cost, luck, reward, then the next act or the end. */
function resolveStory(state, key) {
  const pending = state.pendingStroll;
  const { eventType, locationName, code } = pending;
  const current = findStory(eventType, code, pending.stage);
  if (!current) {
    return finishChoice(state, { ok: true, title: 'Chuyện đã tan', locationName, narrative: 'Người trong chuyện đã đi từ lúc nào, chỉ còn gió qua chỗ cũ.', rewardSummary: '', eventType: 'Peaceful' });
  }
  const { story, stage } = current;
  const picked = openChoices(stage, pending.flags).find(({ index }) => `c${index}` === key);
  if (!picked) return showStory(state, [], { ok: false });
  const { entry, index } = picked;
  const lines = [];
  if (entry.cost === 'coin') {
    sink(state, STORY_COST.cash, 'stroll.story', `Chi tiêu khi du ngoạn: ${story.titleVi}`);
    lines.push(`-${STORY_COST.cash} linh thạch`);
  }
  if (entry.cost === 'effort') {
    addFatigue(state, STORY_COST.fatigue);
    lines.push(`mệt +${STORY_COST.fatigue}`);
  }
  let isSuccess = true;
  if (entry.check) {
    const rng = rollRng(state, pending.cityId, 40 + pending.act * 4 + index);
    isSuccess = rng.nextInt(0, 99) < checkChance(state, entry.check);
    commitRng(state, rng);
  }
  const wasFound = isFound(state, code);
  if (isSuccess) {
    const factor = (eventType === 'Mystery' ? STORY_FACTOR.mystery : 1) * (wasFound ? STORY_FACTOR.repeat : 1) * (entry.check ? STORY_FACTOR.check : 1);
    lines.push(...payStoryGains(state, entry, factor, locationName));
  }
  if (isSuccess && entry.flag && !pending.flags.includes(entry.flag)) pending.flags.push(entry.flag);

  const nextStage = isSuccess ? entry.next : entry.failNext ?? entry.next;
  const resultBeat = {
    step: 1,
    phaseVi: isSuccess ? 'Kết Quả' : 'Không Thành',
    actorVi: entry.label,
    tone: isSuccess ? 'positive' : 'warn',
    textVi: isSuccess ? entry.okVi : entry.failVi,
    deltaVi: lines.join(', ')
  };
  if (nextStage) {
    pending.stage = nextStage;
    pending.act += 1;
    return showStory(state, [resultBeat]);
  }

  const beats = [resultBeat];
  const isSolved = eventType === 'Mystery' && isSuccess && entry.end === 'good';
  if (isSolved && !wasFound) {
    addExp(state, GOOD_END.exp);
    addFame(state, GOOD_END.fame);
    lines.push(`phá án +${GOOD_END.exp} Tu Vi, +${GOOD_END.fame} danh`);
    const relic = findRelic(story.relic);
    beats.push({ step: 2, phaseVi: 'Dị Vật', actorVi: relic.nameVi, tone: 'epic', textVi: relic.loreVi, deltaVi: '' });
    lines.push(...recordFind(state, story.continent, eventType, code, story.titleVi, story.relic));
  }
  if (eventType === 'Tale') {
    if (!wasFound) {
      addExp(state, FIRST_TIME_EXP);
      lines.push(`chuyện mới +${FIRST_TIME_EXP} Tu Vi`);
      lines.push(...recordFind(state, story.continent, eventType, code, story.titleVi));
    }
    const trace = isSuccess && entry.trace ? addLead(state, entry.trace) : null;
    if (trace) {
      beats.push({ step: beats.length + 1, phaseVi: 'Dấu Vết', actorVi: cityNameOf(trace.toCityId), tone: 'epic', textVi: trace.clueVi, deltaVi: '' });
      lines.push(`Dấu vết mới: ${cityNameOf(trace.toCityId)}`);
      logChronicle(state, `Dấu vết: ${trace.titleVi}`, trace.clueVi);
    }
  }
  if (eventType === 'Mystery' && !isSolved) lines.push('Kỳ án còn bỏ ngỏ, có dịp sẽ gặp lại');
  writeCityMark(state, pending.cityId, {
    code,
    titleVi: story.titleVi,
    gains: isSuccess ? entry.gains : []
  });
  return finishChoice(state, {
    ok: true,
    title: story.titleVi,
    locationName,
    narrative: resultBeat.textVi,
    rewardSummary: lines.join(' · '),
    eventType,
    beats
  });
}

export function triggerStroll(state) {
  const city = cityOf(state);
  if (canResumeStory(state, city)) return showStory(state);
  if ((state.player?.fatigue ?? 0) >= 95) {
    const locationName = city.nameVi;
    return outcome({
      ok: false,
      title: 'Kiệt sức',
      locationName,
      narrative: 'Chân đã nặng như đeo đá, mắt hoa. Hãy nghỉ trước khi dạo phố.',
      rewardSummary: '',
      eventType: 'Peaceful',
      fatigueDelta: 0,
      stressRelief: 0
    });
  }
  const spot = strollLocation(state, city);
  const locationName = `${spot} · ${city.nameVi}`;
  addFatigue(state, 5);
  addStress(state, -12);
  gainExperiencePoints(state, 10);
  const wonder = wonderOfCity(city.id);
  if (wonder && !readWonderDay(state, wonder.code)) return visitWonder(state, city, wonder);
  ensureStrollLore(state);
  const find = certainFind(state, city);
  if (find) return visitFind(state, city, find);
  const rng = rollRng(state, city.id, 9);
  const roll = rng.nextInt(0, 99);
  const isStoryDay = roll >= STROLL_LIMITS.peaceful && roll < STROLL_LIMITS.story;
  const story = isStoryDay ? pickStory(state, city, rng) : null;
  const ambient = pickAmbient(city.continent, spot, rng);
  commitRng(state, rng);
  advanceClock(state, 1);
  if (story) return startStory(state, city, spot, story);
  if (roll < STROLL_LIMITS.story) {
    state.pendingStroll = null;
    return outcome({
      ok: true,
      title: 'Phố thị thanh bình',
      locationName,
      narrative: ambient ?? `Dạo qua ${locationName}, tiếng rao hàng và chuông đạo quán hòa vào gió. Không có biến, chỉ có một ngày thảnh thơi.`,
      rewardSummary: 'Mệt +5, tâm -12',
      eventType: 'Peaceful',
      fatigueDelta: 5,
      stressRelief: 12
    });
  }
  if (roll < STROLL_LIMITS.market) {
    const offerRng = rollRng(state, city.id, 21);
    const count = offerRng.nextInt(2, 3);
    const offers = [];
    const used = new Set();
    while (offers.length < count) {
      const item = ITEMS[offerRng.nextInt(0, ITEMS.length - 1)];
      if (used.has(item.id)) continue;
      used.add(item.id);
      const quantity = offerRng.nextInt(1, 3);
      const unitPrice = Math.max(1, Math.floor(getCityItemPrice(state, city.id, item).buyPrice * 9 / 10));
      offers.push({
        itemId: item.id,
        itemName: item.nameVi,
        category: item.category,
        unitPrice,
        quantity,
        description: item.descVi
      });
    }
    commitRng(state, offerRng);
    const choices = offers.map((offer, index) => choice(
      `offer:${offer.itemId}`,
      `Mua ${offer.itemName}`,
      offer.description,
      `${offer.unitPrice * offer.quantity} linh thạch`,
      index === 0
    ));
    choices.push(choice('leave', 'Bỏ qua', 'Không mua, chỉ chào một tiếng.', '0 linh thạch', false));
    state.pendingStroll = { eventType: 'MarketBargain', locationName, cityId: city.id, offers, choices };
    return outcome({
      ok: true,
      title: 'Kỳ thương linh bảo',
      locationName,
      narrative: `Tại ${locationName}, một khách buôn trải thảm, linh bảo lấp lánh. Y mời ngươi chọn một món giá hữu nghị.`,
      rewardSummary: 'Chờ chọn món.',
      eventType: 'MarketBargain',
      fatigueDelta: 5,
      stressRelief: 12,
      requiresChoice: true,
      choices,
      merchantOffers: offers
    });
  }
  if (roll < STROLL_LIMITS.npc) {
    const choices = [
      choice('consult', 'Xin một câu chỉ điểm', 'Nghe đạo ngôn, Tu Vi khẽ động.', '0 linh thạch', true),
      choice('gift', 'Tặng 40 linh thạch trà phí', 'Lấy lòng danh sĩ, danh và tu đều lên.', '40 linh thạch', false),
      choice('decline', 'Chắp tay cáo từ', 'Không quấy quả nhân.', '0 linh thạch', false)
    ];
    state.pendingStroll = { eventType: 'NpcEncounter', locationName, cityId: city.id, choices };
    return outcome({
      ok: true,
      title: 'Tao ngộ danh sĩ tiên đạo',
      locationName,
      narrative: `Giữa ${locationName} có một đạo nhân áo thô, mắt sáng như sao. Người ấy nhìn ngươi như đã chờ từ kiếp trước.`,
      rewardSummary: 'Chờ cách đối đáp.',
      eventType: 'NpcEncounter',
      fatigueDelta: 5,
      stressRelief: 12,
      requiresChoice: true,
      choices
    });
  }
  if (roll < STROLL_LIMITS.beast) {
    const choices = [
      choice('subdue', 'Ra tay trấn yêu', 'Lấy võ và tu vi áp chế yêu thú ngoài thành.', 'Mệt thêm', (state.player?.attributes?.war ?? 50) >= 45),
      choice('appease', 'Bỏ 30 linh thạch hóa giải', 'Mua một đường lui cho bá tánh.', '30 linh thạch', false),
      choice('retreat', 'Rút lui', 'Giữ mình, bỏ mặc náo động.', '0 linh thạch', false)
    ];
    state.pendingStroll = { eventType: 'BeastRaid', locationName, cityId: city.id, choices };
    return outcome({
      ok: true,
      title: 'Yêu thú quấy phá thành ngoại',
      locationName,
      narrative: `Ngoài ${locationName}, một yêu thú nhỏ xé rào chợ. Dân kéo nhau chạy, bụi linh khí bốc lên mùi tanh.`,
      rewardSummary: 'Chờ cách xử trí.',
      eventType: 'BeastRaid',
      fatigueDelta: 5,
      stressRelief: 12,
      requiresChoice: true,
      choices
    });
  }
  if (roll < STROLL_LIMITS.epiphany) {
    const choices = [
      choice('comprehend', 'Ngộ kiếm ý', 'Đứng yên giữa phố, bắt lấy một đường kiếm trong gió.', '0 linh thạch', true),
      choice('circulate', 'Vận khí hộ thân', 'Không đuổi kiếm ý, chỉ gom linh khí.', '0 linh thạch', false)
    ];
    state.pendingStroll = { eventType: 'Epiphany', locationName, cityId: city.id, choices };
    return outcome({
      ok: true,
      title: 'Đốn ngộ kiếm ý',
      locationName,
      narrative: `Một tiếng gió qua mái ${locationName} vẽ thành đường kiếm. Trong đầu ngươi loé lên tàn ảnh Thục Sơn.`,
      rewardSummary: 'Chờ cách lĩnh ngộ.',
      eventType: 'Epiphany',
      fatigueDelta: 5,
      stressRelief: 12,
      requiresChoice: true,
      choices
    });
  }
  const choices = [
    choice('sip', 'Gọi một ấm trà', 'Trả 12 linh thạch, nghe chuyện và nhuận tu.', '12 linh thạch', true),
    choice('overhear', 'Ngồi nghe ké', 'Không gọi trà, chỉ nhặt vài câu.', '0 linh thạch', false)
  ];
  state.pendingStroll = { eventType: 'TeahouseRumor', locationName, cityId: city.id, choices };
  return outcome({
    ok: true,
    title: 'Trà quán đàm huyền',
    locationName,
    narrative: `Trong trà quán ở ${locationName}, vài khách nói nhỏ về linh mạch và giá châu. Hơi trà làm lòng người dịu lại.`,
    rewardSummary: 'Chờ có gọi trà hay chỉ nghe.',
    eventType: 'TeahouseRumor',
    fatigueDelta: 5,
    stressRelief: 12,
    requiresChoice: true,
    choices
  });
}

function finishChoice(state, partial) {
  state.pendingStroll = null;
  return outcome(partial);
}

export function resolveStrollChoice(state, choiceKey, param = null) {
  const pending = state.pendingStroll;
  const key = String(choiceKey || '');
  if (!pending) {
    return outcome({
      ok: false,
      title: 'Không có duyên đang chờ',
      locationName: cityOf(state).nameVi,
      narrative: 'Phố đã khép lại câu chuyện ấy. Hãy dạo một vòng mới.',
      rewardSummary: '',
      eventType: 'Peaceful'
    });
  }
  const locationName = pending.locationName;
  if (key === 'leave' || key === 'decline' || key === 'retreat') {
    if (key === 'retreat') addFatigue(state, 2);
    return finishChoice(state, {
      ok: true,
      title: 'Bỏ qua duyên này',
      locationName,
      narrative: key === 'retreat' ? 'Ngươi rút khỏi đám đông. Yêu thú gầm một tiếng rồi mất vào sương.' : 'Ngươi chắp tay, không níu duyên. Phố lại ồn ào như cũ.',
      rewardSummary: key === 'retreat' ? 'Mệt +2' : 'Không mất thêm gì',
      eventType: pending.eventType,
      fatigueDelta: key === 'retreat' ? 2 : 0,
      stressRelief: 0
    });
  }
  if (pending.eventType === 'Tale' || pending.eventType === 'Mystery') return resolveStory(state, key);
  if (pending.eventType === 'MarketBargain' && (key.startsWith('offer:') || key === 'offer')) {
    const itemId = Number(key.startsWith('offer:') ? key.slice(6) : param);
    const offer = (pending.offers || []).find((entry) => entry.itemId === itemId);
    if (!offer) {
      return outcome({ ok: false, title: 'Không có món ấy', locationName, narrative: 'Khách buôn lắc đầu, món này không nằm trên thảm.', rewardSummary: '', eventType: 'MarketBargain', requiresChoice: true, choices: pending.choices || [], merchantOffers: pending.offers || [] });
    }
    const total = offer.unitPrice * offer.quantity;
    sink(state, total, 'stroll.buy', `Mua ${offer.itemName} của kỳ thương`);
    addQty(state, pending.cityId, offer.itemId, offer.quantity);
    return finishChoice(state, {
      ok: true,
      title: 'Mua được linh bảo',
      locationName,
      narrative: `Ngươi mua ${offer.quantity} ${offer.itemName}. Khách buôn cuốn thảm, cười rồi lẫn vào phố.`,
      rewardSummary: `-${total} linh thạch, +${offer.quantity} ${offer.itemName}`,
      eventType: 'MarketBargain'
    });
  }
  if (pending.eventType === 'NpcEncounter' && key === 'consult') {
    addExp(state, 12);
    addFame(state, 2);
    return finishChoice(state, { ok: true, title: 'Một câu đạo ngôn', locationName, narrative: 'Đạo nhân để lại một câu rồi đi. Kinh mạch ngươi ấm lên.', rewardSummary: '+12 Tu Vi, +2 danh', eventType: 'NpcEncounter' });
  }
  if (pending.eventType === 'NpcEncounter' && key === 'gift') {
    sink(state, 40, 'stroll.gift', 'Trà phí tặng danh sĩ');
    addExp(state, 8);
    addFame(state, 6);
    recordKarmaAction(state, { virtueDelta: 6, sinDelta: 0, delayDays: 8, reasonVi: `Tặng trà phí kết thiện duyên tại ${locationName}` });
    return finishChoice(state, { ok: true, title: 'Kết một phần thiện duyên', locationName, narrative: 'Đạo nhân nhận trà phí, gật đầu. Tên ngươi được nhắc khẽ trong quán.', rewardSummary: '-40 linh thạch, +8 Tu Vi, +6 danh, +6 thiện duyên', eventType: 'NpcEncounter' });
  }
  if (pending.eventType === 'BeastRaid' && key === 'subdue') {
    addFatigue(state, 10);
    addExp(state, 6);
    addFame(state, 4);
    source(state, 25, 'stroll.bounty', 'Thưởng trấn yêu ngoài thành');
    recordKarmaAction(state, { virtueDelta: 6, sinDelta: 0, delayDays: 8, reasonVi: `Trấn yêu hộ dân tại ${locationName}` });
    return finishChoice(state, { ok: true, title: 'Trấn xong yêu thú', locationName, narrative: 'Yêu thú bị áp xuống, dân chợ gom một ít linh thạch tạ ơn.', rewardSummary: '+25 linh thạch, +6 Tu Vi, +4 danh, mệt +10, +6 thiện duyên', eventType: 'BeastRaid', fatigueDelta: 10 });
  }
  if (pending.eventType === 'BeastRaid' && key === 'appease') {
    sink(state, 30, 'stroll.appease', 'Hóa giải yêu thú');
    addStress(state, -8);
    recordKarmaAction(state, { virtueDelta: 4, sinDelta: 0, delayDays: 8, reasonVi: `Hóa giải yêu thú ôn hòa tại ${locationName}` });
    return finishChoice(state, { ok: true, title: 'Hóa giải êm', locationName, narrative: 'Ngươi bỏ linh thạch và một nắm lương, yêu thú ngậm mồi bỏ đi.', rewardSummary: '-30 linh thạch, tâm -8, +4 thiện duyên', eventType: 'BeastRaid', stressRelief: 8 });
  }
  if (pending.eventType === 'Epiphany' && key === 'comprehend') {
    addExp(state, 22);
    addStress(state, -8);
    return finishChoice(state, { ok: true, title: 'Kiếm ý nhập tâm', locationName, narrative: 'Đường kiếm trong gió ghim vào thức hải một khắc rồi tan.', rewardSummary: '+22 Tu Vi, tâm -8', eventType: 'Epiphany', stressRelief: 8 });
  }
  if (pending.eventType === 'Epiphany' && key === 'circulate') {
    addQi(state, 18);
    return finishChoice(state, { ok: true, title: 'Gom linh khí', locationName, narrative: 'Ngươi không đuổi kiếm ý, chỉ kéo linh khí đang xao động vào đan điền.', rewardSummary: '+18 linh khí', eventType: 'Epiphany' });
  }
  if (pending.eventType === 'TeahouseRumor' && key === 'sip') {
    sink(state, 12, 'stroll.tea', 'Ấm trà quán đàm huyền');
    addExp(state, 6);
    addStress(state, -10);
    const sim = ensureWorldSimState(state);
    if (Array.isArray(sim.rumors) && sim.rumors.length < 12) {
      const nearby = citiesNear(pending.cityId);
      const targetCity = nearby[(pending.cityId + state.clock.dayIndex) % nearby.length];
      sim.rumors.unshift({
        id: sim.nextRumorId++,
        dayIndex: state.clock.dayIndex,
        cityId: targetCity.id,
        kind: 'price',
        titleVi: `Tin trà quán: ${targetCity.primarySpecialtyVi}`,
        bodyVi: `Khách trà nhắc tới biến động giá ${targetCity.primarySpecialtyVi} quanh ${targetCity.nameVi}.`,
        impactHint: 'Kiểm chứng tại Phường Thị hoặc Sổ tình báo.',
        expiresDay: state.clock.dayIndex + 9
      });
    }
    return finishChoice(state, { ok: true, title: 'Một ấm trà, vài câu huyền', locationName, narrative: 'Trà nóng, chuyện linh mạch cũng nóng. Ngươi ghi lại một tin đồn vào sổ thiên cơ.', rewardSummary: '-12 linh thạch, +6 Tu Vi, tâm -10, +1 tin đồn', eventType: 'TeahouseRumor', stressRelief: 10 });
  }
  if (pending.eventType === 'TeahouseRumor' && key === 'overhear') {
    addExp(state, 4);
    addStress(state, -6);
    return finishChoice(state, { ok: true, title: 'Nghe ké một góc quán', locationName, narrative: 'Không ai mời trà. Ngươi vẫn nhặt được một câu về bí cảnh đang thức.', rewardSummary: '+4 Tu Vi, tâm -6', eventType: 'TeahouseRumor', stressRelief: 6 });
  }
  return outcome({
    ok: false,
    title: 'Không ứng được lựa chọn',
    locationName,
    narrative: 'Duyên đang mở không nhận cách ấy.',
    rewardSummary: '',
    eventType: pending.eventType,
    requiresChoice: true,
    choices: pending.choices || [],
    merchantOffers: pending.offers || []
  });
}
