/** Route hazard checks, travel quotes, luggage transfer, teleport offer, and road encounters. */
import { createRng } from '../../core/rng.js';
import { addDays, formatDateLong, formatDateShort, getSeason, toDayIndex } from '../../core/clock.js';
import { chargeLiquid, payLiquid } from '../../core/ledger.js';
import { SimError } from '../../core/state.js';
import { carryRecipeScrolls } from '../recipe-scroll-catalog.js';
import { getShipProfile, rollSeaVoyageEvent } from '../maritime-trade.js';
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
} from '../../core/world-data.js';
import { ensureCultivationState, ensureWorldSimState, syncSubStage } from '../../core/state.js';
import { clampFinite as clamp, logChronicle } from '../../core/state-utils.js';
import { HERO_NPCS, SUB_STAGE_NAMES, getSpiritRootTier } from '../character-data.js';
import { localNpcsForCity } from '../local-npcs.js';
import { hasSwiftMount, storageCarryBonus } from '../equipment.js';
import { computeSocketBonuses } from '../talisman-socketing.js';
import { constitutionEffects, constitutionExpMult, scaleFatigueGain, scaleHeartDemonGain, scalePillToxicity } from '../constitutions.js';
import { ITEMS, findItem } from '../economy-data.js';
import { buildCityBestTradeHintsMap, getCityItemPrice, tickEconomyDays } from '../economy.js';
import { awardGuildXp, getGuildRank } from '../guilds.js';
import { gateFit, gateGrade } from '../gates.js';
import { BIOMES, WILD_LAIRS, biomeOfCity, wildLairWorldPosition } from '../bestiary-data.js';
import { ELEMENT_LABELS_VI } from '../combat-skills.js';
import { getWildLairsMapData, leaveWildSite } from '../wilderness.js';
import { computeBeastCombatBonus } from '../spirit-beasts.js';
import { buildMapTravellers, getActiveRouteHazard, getCityOwnerFaction, recordKarmaAction } from '../world-sim.js';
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
} from '../stroll-lore/index.js';

import { getAtmosphereModifiers } from './regional-profiles.js';
import { recordClueUnlocked } from './stroll.js';

import {
  addFame,
  addFatigue,
  addQi,
  addQty,
  addStamina,
  addStress,
  advanceClock,
  bagEntries,
  cityOf,
  commitRng,
  gainExperiencePoints,
  qtyAt,
  revealAroundCity,
  rollRng,
  setQty,
  sink,
  summaryVi,
  tierDef,
} from './shared.js';

export function hazardFor(state, fromId, toId) {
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

export function routeEdgeKey(a, b) {
  const na = Number(a);
  const nb = Number(b);
  return na < nb ? `${na}-${nb}` : `${nb}-${na}`;
}

export function edgeDanger(state, fromId, toId, hazardMap = null) {
  const route = findRoute(fromId, toId);
  const hazard = hazardMap ? (hazardMap.get(routeEdgeKey(fromId, toId)) ?? null) : hazardFor(state, fromId, toId);
  return clamp((route?.danger ?? 1) + (hazard?.dangerDelta || 0), 1, 5);
}

/**
 * Every accepted travel mode id. `walk` / `horse` / `caravan` are the original ids (map quotes, saves,
 * tests); `foot` is the canonical Bộ hành id (same profile as `walk`); `boat` / `sword` / `talisman`
 * are the Travel 2.0 modes.
 */
export const TRAVEL_MODES = Object.freeze(['foot', 'walk', 'horse', 'caravan', 'boat', 'sword', 'talisman']);

/** Ground modes benefit from a swift mount; flying or teleporting never does. */
const MOUNT_MODES = new Set(['foot', 'walk', 'horse', 'caravan']);
const EXTENDED_MODES = new Set(['boat', 'sword', 'talisman']);

/** Fixed per-mode salts of the road-encounter RNG (original ids keep their original salts). */
const MODE_SALT = { walk: 1, foot: 1, horse: 2, caravan: 3, boat: 5, sword: 6, talisman: 7 };

/** Realm tier needed to fly a sword (Luyện Khí / Qi Refining). */
export const SWORD_MIN_REALM_TIER = 1;

/**
 * Cost and speed profile of one mode. `route.seaDays` is the part of `baseDays` spent on sea legs
 * (only the boat uses it). Extra fields: `qiCost` (spirit qi drained at departure), `ambushMult`
 * (0 = never ambushed), `minRealmTier` (cultivation gate).
 */
export function modeProfile(modeKey, baseDays, route = {}) {
  const extra = { qiCost: 0, ambushMult: 1, minRealmTier: 0 };
  if (modeKey === 'horse') {
    const actualDays = Math.max(1, Math.ceil(baseDays * 0.65));
    return { modeKey, nameVi: 'Dịch mã', noteVi: 'Nhanh nhất · Mang 20 đv', actualDays, fee: baseDays * 15, rations: actualDays, fatigue: actualDays * 4, carryCapacity: 20, ...extra };
  }
  if (modeKey === 'caravan') {
    return { modeKey, nameVi: 'Tiêu cục', noteVi: 'Không gặp cướp · Mang 120 đv', actualDays: baseDays, fee: baseDays * 25, rations: baseDays, fatigue: baseDays * 3, carryCapacity: 120, ...extra, ambushMult: 0 };
  }
  if (modeKey === 'boat') {
    const seaDays = Math.max(0, Math.min(baseDays, Math.trunc(Number(route.seaDays) || 0)));
    const actualDays = baseDays <= 0 ? 0 : Math.max(1, baseDays - seaDays + Math.ceil(seaDays * 0.55));
    const noteVi = seaDays > 0 ? 'Nhanh trên hải lộ · Ít mệt · Mang 80 đv' : 'Thuyền sông, không nhanh hơn · Ít mệt · Mang 80 đv';
    return { modeKey, nameVi: 'Linh chu', noteVi, actualDays, fee: baseDays * 12 + seaDays * 6, rations: actualDays, fatigue: actualDays * 3, carryCapacity: 80, ...extra, ambushMult: 0.85 };
  }
  if (modeKey === 'sword') {
    const actualDays = baseDays <= 0 ? 0 : Math.max(1, Math.ceil(baseDays * 0.45));
    const qiCost = baseDays <= 0 ? 0 : Math.min(90, 6 + baseDays * 3);
    return { modeKey, nameVi: 'Ngự kiếm', noteVi: `Nhanh · Tốn ${qiCost} linh khí · Ít gặp cướp · Mang 15 đv`, actualDays, fee: 0, rations: actualDays, fatigue: actualDays * 4, carryCapacity: 15, ...extra, qiCost, ambushMult: 0.35, minRealmTier: SWORD_MIN_REALM_TIER };
  }
  if (modeKey === 'talisman') {
    const actualDays = baseDays <= 0 ? 0 : 1;
    const fee = baseDays <= 0 ? 0 : 80 + baseDays * 12;
    return { modeKey, nameVi: 'Truyền tống phù', noteVi: 'Gần như tức thì (1 ngày) · Phí phù cao · Mang 5 đv', actualDays, fee, rations: actualDays, fatigue: actualDays * 2, carryCapacity: 5, ...extra, ambushMult: 0 };
  }
  return { modeKey: modeKey === 'foot' ? 'foot' : 'walk', nameVi: 'Bộ hành', noteVi: 'Không tốn tiền · Mang 40 đv', actualDays: baseDays, fee: 0, rations: baseDays, fatigue: baseDays * 7, carryCapacity: 40, ...extra };
}

/** Days of a path spent on sea legs (routes with kind `sea`). */
export function pathSeaDays(path) {
  const ids = Array.isArray(path?.pathNodeIds) ? path.pathNodeIds : [];
  let seaDays = 0;
  for (let index = 0; index < ids.length - 1; index += 1) {
    const route = findRoute(ids[index], ids[index + 1]);
    if (route?.kind === 'sea') seaDays += Number(route.days) || 0;
  }
  return Math.min(seaDays, Math.max(0, Number(path?.baseDays) || 0));
}

export function evaluatePathHazards(state, path, hazardMap = null) {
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

export function buildQuoteFromPath(modeKey, path, danger, blockedReasonVi, hasWarhorse, storageBonus = 0, beastTravelCutPct = 0, shipProfile = null) {
  const seaDays = blockedReasonVi ? 0 : pathSeaDays(path);
  const profile = modeProfile(modeKey, blockedReasonVi ? 0 : path.baseDays, { seaDays });
  const isInstant = profile.modeKey === 'talisman';
  if (!blockedReasonVi && profile.modeKey === 'boat' && shipProfile && shipProfile.level > 0) {
    if (seaDays > 0) {
      const landDays = Math.max(0, path.baseDays - seaDays);
      profile.actualDays = Math.max(1, landDays + Math.ceil(seaDays * 0.55 * shipProfile.seaSpeedMult));
    }
    profile.carryCapacity += shipProfile.carryBonus || 0;
    if (shipProfile.feeDiscountPct > 0) {
      profile.fee = Math.max(0, Math.round(profile.fee * (1 - shipProfile.feeDiscountPct / 100)));
    }
    profile.ambushMult = Number((profile.ambushMult * (shipProfile.ambushMult ?? 1)).toFixed(3));
    profile.rations = profile.actualDays;
    profile.fatigue = profile.actualDays * 3;
    profile.noteVi = `${profile.noteVi} · ${shipProfile.nameVi}`;
  }
  if (!blockedReasonVi && hasWarhorse && MOUNT_MODES.has(profile.modeKey)) {
    profile.actualDays = Math.max(1, Math.floor(profile.actualDays * 0.8));
    profile.noteVi = `${profile.noteVi} · Cước lực (nhanh 20%)`;
  }
  if (!blockedReasonVi && beastTravelCutPct > 0 && !isInstant) {
    profile.actualDays = Math.max(1, Math.floor(profile.actualDays * (1 - beastTravelCutPct / 100)));
    profile.noteVi = `${profile.noteVi} · Linh thú dẫn đường (nhanh ${beastTravelCutPct}%)`;
  }
  if (!blockedReasonVi && storageBonus > 0) {
    profile.carryCapacity += storageBonus;
    profile.noteVi = `${profile.noteVi} · Trang bị (+${storageBonus} đv)`;
  }
  if (blockedReasonVi) {
    profile.actualDays = 0;
    profile.fee = 0;
    profile.rations = 0;
    profile.fatigue = 0;
    profile.qiCost = 0;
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
    blockedReasonVi,
    // Travel 2.0 extras only on the new modes, so the map payload of the original three quotes stays unchanged.
    ...(EXTENDED_MODES.has(profile.modeKey)
      ? { qiCost: profile.qiCost, ambushMult: profile.ambushMult, minRealmTier: profile.minRealmTier, seaDays }
      : {})
  };
}

export function travelQuote(state, fromId, toId, modeKey, hazardMap = null) {
  const path = findShortestPath(fromId, toId);
  const { danger, blockedReasonVi } = evaluatePathHazards(state, path, hazardMap);
  const hasWarhorse = hasSwiftMount(state);
  const storageBonus = storageCarryBonus(state);
  // Read-only: skip saves that never kept beasts so quoting never lazily creates beast state.
  const beastTravelCutPct = state?.player?.beasts ? (computeBeastCombatBonus(state).travelCutPct || 0) : 0;
  const shipProfile = state?.maritime ? getShipProfile(state) : null;
  return buildQuoteFromPath(modeKey, path, danger, blockedReasonVi, hasWarhorse, storageBonus, beastTravelCutPct, shipProfile);
}

export function moveLuggage(state, fromId, toId, capacity) {
  carryRecipeScrolls(state, fromId, toId);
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


export function teleportOffer(state) {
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


export function roadEncounter(state, modeKey, danger, destId) {
  const rng = rollRng(state, destId, MODE_SALT[modeKey] ?? 1);
  const roll = rng.nextInt(1, 100);
  commitRng(state, rng);
  const lck = state.player?.attributes?.lck ?? 50;
  const spyDest = state.worldSim?.spies?.[destId]?.level ?? 0;
  let ambushChance = clamp(Math.min(40, danger * 7) - Math.floor(Math.max(0, lck - 50) / 5) - spyDest * 5, 5, 40);
  if (state.cultivation?.daoPath === 'beast') ambushChance = Math.max(3, Math.round(ambushChance * 0.6));
  // Mode and destination atmosphere scale the ambush risk (deterministic, capped).
  const modeAmbush = modeProfile(modeKey, 1).ambushMult;
  const destCity = findCity(Number(destId));
  const atmoAmbush = destCity ? getAtmosphereModifiers(state, destCity).ambushRiskMult : 1;
  ambushChance = modeAmbush > 0 ? clamp(Math.round(ambushChance * modeAmbush * atmoAmbush), 2, 40) : 0;
  if (roll <= ambushChance) {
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

export function assertTravelReady(state) {
  if ((state.player?.fatigue ?? 0) >= 95) throw new SimError('travel.fatigue', 'Mệt từ 95 trở lên, hãy nghỉ trước khi lên đường.');
  if ((state.player?.stamina ?? 0) < 5) throw new SimError('travel.stamina', 'Thể lực quá yếu. Dùng hồi nguyên đan hoặc nghỉ ngơi.');
}

const HERB_ITEMS = ITEMS.filter((item) => item.category === 'herb');
const MID_JOURNEY_REWARD = { virtue: 3, fame: 1, qi: 4 };
/** Road-phrased goal labels for a hero spotted mid-journey (keys match world-sim `npcStates[id].goal`). */
const ROAD_GOAL_VI = {
  cultivate: 'đang tìm chỗ bế quan',
  gather: 'đang tìm linh dược, khoáng thạch',
  trade: 'đang áp hàng đi buôn',
  hunt: 'đang lịch luyện trừ yêu',
  breakthrough_prep: 'đang tìm nơi độ kiếp',
  war: 'đang lên đường trợ trận',
  auction: 'đang tới Đấu Giá Hội',
  seek_craft: 'đang tìm danh sư chế tác / giám định'
};

function heroesOnPath(state, pathNodeIds, originId) {
  const locations = state.worldSim?.npcLocations;
  if (!locations || typeof locations !== 'object') return [];
  const nodes = new Set(pathNodeIds.map(Number).filter((id) => id !== Number(originId)));
  const out = [];
  for (const hero of HERO_NPCS) {
    const loc = Number(locations[hero.id] ?? locations[String(hero.id)]);
    if (!nodes.has(loc)) continue;
    const st = state.worldSim?.npcStates?.[hero.id] ?? state.worldSim?.npcStates?.[String(hero.id)];
    if (Array.isArray(st?.lifeLog) && st.lifeLog.some((e) => e?.tag === 'passing')) continue;
    out.push({ hero, goal: st?.goal || 'cultivate', cityId: loc });
  }
  return out;
}

/**
 * Deterministic mid-journey road event for multi-day trips (never on 1-day or talisman trips). Uses an
 * uncommitted RNG stream, so it never shifts the shared sequence nor stalls or reroutes the trip.
 * Returns `{ kind, noteVi, clueUnlocked }` or null when the road stays quiet.
 */
export function midJourneyEncounter(state, quote, origin, dest) {
  if (!quote || quote.actualDays < 2 || quote.modeKey === 'talisman') return null;
  const nodes = Array.isArray(quote.pathNodeIds) && quote.pathNodeIds.length ? quote.pathNodeIds : [origin.id, dest.id];
  const midCity = findCity(Number(nodes[Math.floor(nodes.length / 2)])) ?? dest;
  const atmo = getAtmosphereModifiers(state, midCity);
  const rng = rollRng(state, dest.id, 70 + (MODE_SALT[quote.modeKey] ?? 1));
  const roll = rng.nextInt(0, 99);
  const lootBonus = Math.round(atmo.rareLootChanceBonus * 100);
  const rescueTop = 14 + Math.round((atmo.ambushRiskMult - 1) * 10);
  const npcTop = rescueTop + 14;
  const herbTop = npcTop + 12 + lootBonus;
  const clueTop = herbTop + 4 + Math.round(lootBonus / 2);
  const omenTop = clueTop + 10;
  const archetype = (kind) => atmo.roadEvents.find((event) => event.kind === kind) ?? null;
  const where = midCity.nameVi;

  if (roll < rescueTop) {
    const event = archetype('rescue');
    recordKarmaAction(state, { virtueDelta: MID_JOURNEY_REWARD.virtue, sinDelta: 0, delayDays: 6, reasonVi: `Cứu người lữ hành gần ${where}` });
    addFame(state, MID_JOURNEY_REWARD.fame);
    return { kind: 'rescue', noteVi: `${event?.textVi ?? `Ngươi cứu một người lữ hành gần ${where}.`} (+${MID_JOURNEY_REWARD.virtue} thiện duyên, +${MID_JOURNEY_REWARD.fame} danh)`, clueUnlocked: null };
  }
  if (roll < npcTop) {
    const seen = heroesOnPath(state, nodes, origin.id);
    if (seen.length > 0) {
      const pick = seen[rng.nextInt(0, seen.length - 1)];
      const goalVi = ROAD_GOAL_VI[pick.goal] ?? 'đang du hành';
      const cityVi = findCity(pick.cityId)?.nameVi ?? where;
      return { kind: 'npc', noteVi: `Thấy ${pick.hero.nameVi} gần ${cityVi}, ${goalVi}.`, clueUnlocked: null, npcId: pick.hero.id };
    }
    const event = archetype('npc');
    return event ? { kind: 'npc', noteVi: event.textVi, clueUnlocked: null } : null;
  }
  if (roll < herbTop) {
    if (HERB_ITEMS.length === 0) return null;
    const herb = HERB_ITEMS[rng.nextInt(0, HERB_ITEMS.length - 1)];
    addQty(state, dest.id, herb.id, 1);
    const event = archetype('herb');
    return { kind: 'herb', noteVi: `${event?.textVi ?? `Hái được dược thảo gần ${where}.`} (+1 ${herb.nameVi})`, clueUnlocked: null };
  }
  if (roll < clueTop) {
    const event = archetype('clue');
    if (event) {
      const clue = recordClueUnlocked(state, { code: `road.${event.code}`, source: 'travel', kind: 'map', continent: atmo.continent, cityId: midCity.id, titleVi: event.textVi });
      if (clue?.isNew) return { kind: 'clue', noteVi: `${event.textVi} (Manh mối mới)`, clueUnlocked: clue };
    }
  }
  if (roll < omenTop) {
    const before = state.cultivation?.spiritQi ?? 0;
    addQi(state, MID_JOURNEY_REWARD.qi);
    const gained = (state.cultivation?.spiritQi ?? 0) - before;
    const event = archetype('omen');
    return { kind: 'omen', noteVi: `${event?.textVi ?? atmo.encounterFlavor.textVi}${gained > 0 ? ` (+${gained} linh khí)` : ''}`, clueUnlocked: null };
  }
  return null;
}

export function doTravel(state, cityId, modeKey = 'foot') {
  const origin = cityOf(state);
  const dest = findCity(Number(cityId));
  if (!dest) throw new SimError('world.city', 'Không có thành này trên bản đồ.');
  if (dest.id === origin.id) throw new SimError('travel.same_city', 'Ngươi đang đứng ở thành ấy.');
  if (!TRAVEL_MODES.includes(modeKey)) throw new SimError('travel.mode', 'Chỉ bộ hành, dịch mã, tiêu cục, linh chu, ngự kiếm hoặc truyền tống phù.');
  assertTravelReady(state);
  const quote = travelQuote(state, origin.id, dest.id, modeKey);
  if (quote.blockedReasonVi) throw new SimError('travel.blocked', quote.blockedReasonVi);
  if (quote.minRealmTier > 0 && (ensureCultivationState(state).realmTier ?? 0) < quote.minRealmTier) throw new SimError('travel.realm', 'Cần đột phá tới Luyện Khí mới có thể ngự kiếm.');
  if (quote.qiCost > 0 && (state.cultivation?.spiritQi ?? 0) < quote.qiCost) throw new SimError('travel.qi', `Cần ${quote.qiCost} linh khí để ngự kiếm tới ${dest.nameVi}.`);
  if ((state.ledger?.liquid ?? 0) < quote.fee) throw new SimError('ledger.insufficient', `Cần ${quote.fee} linh thạch lộ phí.`);
  sink(state, quote.fee, 'travel.fee', `Lộ phí ${quote.nameVi} tới ${dest.nameVi}`);
  if (quote.qiCost > 0) addQi(state, -quote.qiCost);
  const eaten = Math.min(qtyAt(state, origin.id, 1), quote.rations);
  if (eaten > 0) addQty(state, origin.id, 1, -eaten);
  const missing = quote.rations - eaten;
  moveLuggage(state, origin.id, dest.id, quote.carryCapacity);
  state.player.currentCityId = dest.id;
  leaveWildSite(state);
  revealAroundCity(state, dest.id, 1);
  const expPoolAfter = gainExperiencePoints(state, Math.min(25, Math.max(8, quote.actualDays * 4)));
  addFatigue(state, quote.fatigue + Math.min(20, missing * 2));
  addStamina(state, -4 * quote.actualDays);
  // Option B: the clock advances exactly once here; callers read the span back from `daysAdvanced`.
  const daysAdvanced = advanceClock(state, quote.actualDays);
  const encounter = roadEncounter(state, modeKey, quote.danger, dest.id);
  const midJourney = midJourneyEncounter(state, quote, origin, dest);
  const midNote = midJourney ? ` Giữa đường: ${midJourney.noteVi}` : '';
  const seaDays = quote.seaDays ?? pathSeaDays(quote);
  const seaEvent = quote.modeKey === 'boat' || seaDays >= 3 || (origin.continent !== dest.continent && pathSeaDays(quote) > 0)
    ? (typeof rollSeaVoyageEvent === 'function' ? rollSeaVoyageEvent(state, origin, dest, quote) : null)
    : null;
  const seaNote = seaEvent ? ` Hải trình: ${seaEvent.titleVi} — ${seaEvent.noteVi}` : '';
  const rationNote = missing > 0 ? ` Thiếu ${missing} phần gạo linh, mệt thêm.` : eaten > 0 ? ` Đã dùng ${eaten} gạo linh.` : '';
  const qiNote = quote.qiCost > 0 ? ` Tốn ${quote.qiCost} linh khí.` : '';
  logChronicle(state, 'Lên đường', `${quote.nameVi} từ ${origin.nameVi} tới ${dest.nameVi}. ${encounter}${midNote}${seaNote}`);
  return {
    message: `Đến ${dest.nameVi} vào ${formatDateLong(state.clock)} bằng ${quote.nameVi}.${rationNote}${qiNote} (Lịch luyện ${expPoolAfter}/100) ${encounter}${midNote}${seaNote}`,
    daysAdvanced,
    modeKey: quote.modeKey,
    midJourney,
    ...(midJourney?.clueUnlocked ? { clueUnlocked: midJourney.clueUnlocked } : {}),
    ...(seaEvent ? { seaEvent } : {})
  };
}

