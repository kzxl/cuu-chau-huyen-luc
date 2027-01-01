/** Shared world-mystic constants, player/vital/clock/RNG/bag helpers, and realm/fog primitives. */
import { createRng } from '../../core/rng.js';
import { addDays, formatDateLong, formatDateShort, getSeason, toDayIndex } from '../../core/clock.js';
import { chargeLiquid, payLiquid } from '../../core/ledger.js';
import { SimError } from '../../core/state.js';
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
import { DAYS_PER_YEAR, EXPLORE_COOLDOWN_DAYS, EXP_CAP } from '../../core/time-balance.js';
import { HERO_NPCS, SUB_STAGE_NAMES, getSpiritRootTier } from '../character-data.js';
import { localNpcsForCity } from '../local-npcs.js';
import { isEquipped, storageCarryBonus } from '../equipment.js';
import { computeSocketBonuses } from '../talisman-socketing.js';
import { treasureStat } from '../treasures.js';
import { constitutionEffects, constitutionExpMult, scaleFatigueGain, scaleHeartDemonGain, scalePillToxicity } from '../constitutions.js';
import { ITEMS, findItem } from '../economy-data.js';
import { buildCityBestTradeHintsMap, getCityItemPrice, tickEconomyDays } from '../economy.js';
import { awardGuildXp, getGuildRank } from '../guilds.js';
import { gateFit, gateGrade } from '../gates.js';
import { BIOMES, WILD_LAIRS, biomeOfCity, wildLairWorldPosition } from '../bestiary-data.js';
import { ELEMENT_LABELS_VI } from '../combat-skills.js';
import { getWildLairsMapData } from '../wilderness.js';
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


// EXP_CAP / DAYS_PER_YEAR / explore cooldown live in core/time-balance.js (single source of truth).
export { EXP_CAP, DAYS_PER_YEAR };
export const FAME_CAP = 99999;
/** Mystic realm re-seal window; identical value is used by adventures.js delves. */
export const EXPLORE_COOLDOWN = EXPLORE_COOLDOWN_DAYS;
export { EXPLORE_COOLDOWN_DAYS };
export const DROP_POOLS = {
  0: [5, 13, 10, 17, 20, 8],
  1: [10, 11, 14, 15, 22, 16],
  2: [12, 14, 15, 16, 18, 21],
  3: [12, 18, 19, 24, 9, 16]
};

export function dropPoolForTier(minRealmTier) {
  if (minRealmTier >= 3) return DROP_POOLS[3];
  if (minRealmTier === 2) return DROP_POOLS[2];
  if (minRealmTier === 1) return DROP_POOLS[1];
  return DROP_POOLS[0];
}

export function cityOf(state) {
  const city = findCity(state.player?.currentCityId);
  if (!city) throw new SimError('world.city', 'Không rõ thành đang đứng.');
  return city;
}

export function tierDef(state) {
  const tier = state.cultivation?.realmTier ?? 0;
  return CULTIVATION_TIERS.find((entry) => entry.tier === tier) ?? CULTIVATION_TIERS[0];
}

export function qiCap(state) {
  const c = ensureCultivationState(state);
  return tierDef(state).maxQi
    + Math.max(0, Math.trunc(c.maxQiBonus || 0))
    + Math.max(0, Math.trunc(c.methodQiBonus || 0))
    + Math.max(0, Math.trunc(c.workshopQiBonus || 0));
}

export function addExp(state, amount) {
  const c = ensureCultivationState(state);
  c.cultivationExp = clamp(c.cultivationExp + Math.round(amount), 0, EXP_CAP);
  const gained = syncSubStage(state, CULTIVATION_TIERS);
  if (gained > 0) {
    const stageName = SUB_STAGE_NAMES[c.subStage] ?? 'Sơ Kỳ';
    logChronicle(state, 'Tiểu cảnh giới tinh tiến', `Đạt ${tierDef(state).nameVi} · ${stageName} (+${4 * gained} thể lực tối đa, +${gained} Ý chí/Thể chất).`);
  }
}

export function addQi(state, amount) {
  const c = ensureCultivationState(state);
  c.spiritQi = clamp(c.spiritQi + Math.round(amount), 0, qiCap(state));
}

export function recommendedBreakthroughPillId(targetTier) {
  if (targetTier === 1) return 10;
  if (targetTier === 2) return 12;
  if (targetTier === 3) return 26;
  if (targetTier === 4) return 27;
  return 24;
}


export function addFame(state, amount) {
  state.player.fame = clamp((state.player.fame || 0) + amount, 0, FAME_CAP);
}

export function addFatigue(state, delta) {
  let scaled = scaleFatigueGain(state, delta);
  if (scaled > 0) {
    const red = Math.min(60, computeSocketBonuses(state).fatigueReductionPct + treasureStat(state, 'fatigueCutPct'));
    if (red > 0) scaled = Math.max(1, Math.round(scaled * (1 - red / 100)));
  }
  state.player.fatigue = clamp((state.player.fatigue || 0) + scaled, 0, 100);
}

export function addStress(state, delta) {
  state.player.stress = clamp((state.player.stress || 0) + delta, 0, 100);
}

export function addStamina(state, delta) {
  // Lifespan pressure (<10% remaining) shrinks usable stamina; multiplier cached by tickLifespanDays.
  const staminaMult = Number(state.cultivation?.lifespanStaminaMult);
  const max = Math.max(1, Math.round((state.player.maxStamina || 120) * (Number.isFinite(staminaMult) && staminaMult > 0 ? Math.min(1, staminaMult) : 1)));
  state.player.stamina = clamp((state.player.stamina || 0) + delta, 0, max);
}

export function sink(state, amount, journalCode, description) {
  const n = Math.round(amount);
  if (n <= 0) return;
  try {
    chargeLiquid(state, n, journalCode, description, 'world');
  } catch (error) {
    throw new SimError(error.code || 'ledger.insufficient', error.message || 'Không đủ linh thạch.');
  }
}

export function source(state, amount, journalCode, description) {
  const n = Math.round(amount);
  if (n <= 0) return;
  payLiquid(state, n, journalCode, description, 'world');
}

export function advanceClock(state, days) {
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



export function mixSeed(state, actorId, salt) {
  const day = state.clock?.dayIndex ?? 0;
  const turn = state.clock?.turn ?? 1;
  const base = Number(state.rngState) >>> 0;
  return (base ^ Math.imul(day + 1, 0x9e3779b1) ^ Math.imul((Number(actorId) || 1) + 3, 0x85ebca6b) ^ Math.imul(salt + turn, 0xc2b2ae35)) >>> 0 || 1;
}

export function rollRng(state, actorId, salt) {
  const rng = createRng(mixSeed(state, actorId, salt));
  return rng;
}

export function commitRng(state, rng) {
  state.rngState = rng.getSeed();
}

export function qtyAt(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  const qty = bag[itemId] ?? bag[String(itemId)] ?? 0;
  return qty > 0 ? qty : 0;
}

export function setQty(bag, itemId, qty) {
  if (qty <= 0) {
    delete bag[itemId];
    delete bag[String(itemId)];
    return;
  }
  bag[itemId] = qty;
}

export function addQty(state, cityId, itemId, delta) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const next = qtyAt(state, cityId, itemId) + delta;
  if (next < 0) throw new SimError('bag.insufficient', 'Hành lý không đủ.');
  setQty(state.bag[cityId], itemId, next);
}

export function bagEntries(state, cityId) {
  return ITEMS.map((item) => ({ itemId: item.id, nameVi: item.nameVi, quantity: qtyAt(state, cityId, item.id), basePrice: item.basePrice }))
    .filter((entry) => entry.quantity > 0);
}

export function summaryVi(entries) {
  if (!entries.length) return '';
  return entries.map((entry) => `${entry.nameVi} ×${entry.quantity}`).join(', ');
}


export function resolveRealm(codeOrId) {
  const direct = findMysticRealm(codeOrId);
  if (direct) return direct;
  if (typeof codeOrId === 'string' && codeOrId.trim() !== '' && Number.isInteger(Number(codeOrId))) {
    return findMysticRealm(Number(codeOrId));
  }
  return null;
}

export function readVisit(state, realmId) {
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

export function celestialBoostVi(celestial, realm) {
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

export function buildEffectiveDiscoveredSet(state) {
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


export function readWonderDay(state, code) {
  return Number(state.wonders?.[code]) || 0;
}

/** First stroll in a city that owns a wonder: a one-off sight instead of a random street event. */
