/** Shared world-sim constants, clock/graph helpers, collections initializer, and chronicle/karma primitives. */
import { CITIES, FACTIONS, ROUTES, citiesNear, findCity, findFaction, realmsNear } from '../../core/world-data.js';
import { createRng } from '../../core/rng.js';
import { formatDateShort } from '../../core/clock.js';
import { chargeLiquid, payLiquid } from '../../core/ledger.js';
import { SimError, ensureGuildAndFavorState, ensureWorldSimState } from '../../core/state.js';
import { DAO_PATHS, HERO_NPCS, SUB_STAGE_NAMES, findHero } from '../character-data.js';
import { awardGuildXp } from '../guilds.js';
import { scaleFatigueGain } from '../constitutions.js';
import { propagateGrudgeRipple } from '../social-dynamics.js';
import { enrichRumorIntel, previewVerifyIntel, verifyIntelRumor } from '../black-market-intel.js';
import { biomeOfCity, buildWildPack } from '../bestiary-data.js';
import { findItem } from '../economy-data.js';
import {
  applySupportSkillEffect,
  buildCombatClash,
  computeElementalMatchup,
  computeElementalThresholdCut,
  computeTacticalThresholdCut,
  recordSkillUse,
  selectCombatSkill,
} from '../combat-skills.js';


export const MAX_TICK_DAYS = 366;
export const MAX_WARS = 3;
export const MAX_RUMORS = 12;
export const MAX_LETTERS = 20;
export const MAX_TRAVELLERS = 48;
export const MAX_ROAMING_HEROES = 12;
export const MAX_ROAMING_DYNAMIC = 20;
export const RIVAL_STEP_MILLI = 220;
export const CITY_MIN = 1;
export const CITY_MAX = CITIES.length;
export const TROOP_MIN = 800;
export const TROOP_MAX = 52000;
export const TREASURY_MAX = 30000;
export const RIVAL_CASH_MAX = 36000;
export const RIVAL_FAME_MAX = 2500;
export const MORALE_MIN = 15;
export const MORALE_MAX = 100;
export const SHOCK_MIN = -180;
export const SHOCK_MAX = 180;
export const SPY_MAX_LEVEL = 3;
export const LETTER_GIFT_MIN = 40;
export const LETTER_GIFT_MAX = 120;
export const RUMOR_COST = 40;
export const SPY_COST = 180;
export const SABOTAGE_COST = 120;
export const AID_COST = 150;
export const WAR_START_CHANCE = 0.3;
export const BLOCK_STRENGTH = 95;

export const NEIGHBORS = new Map();
for (const city of CITIES) NEIGHBORS.set(city.id, []);
for (const route of ROUTES) {
  const left = NEIGHBORS.get(route.fromId);
  const right = NEIGHBORS.get(route.toId);
  if (left && !left.includes(route.toId)) left.push(route.toId);
  if (right && !right.includes(route.fromId)) right.push(route.fromId);
}
for (const list of NEIGHBORS.values()) list.sort((a, b) => a - b);

export const RUMOR_KIND_LABEL = {
  war: 'Tranh linh mạch',
  price: 'Giá chợ',
  mystic: 'Dị tượng'
};

export function int(value, fallback = 0) {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

export function clampInt(value, min, max) {
  const number = int(value, min);
  if (number < min) return min;
  if (number > max) return max;
  return number;
}

export function dateFromDayIndex(dayIndex) {
  const index = Math.max(0, int(dayIndex, 0));
  return {
    year: Math.floor(index / 360) + 1,
    month: Math.floor((index % 360) / 30) + 1,
    day: (index % 30) + 1
  };
}

export function dateShort(dayIndex) {
  return formatDateShort(dateFromDayIndex(dayIndex));
}

export function isCityId(cityId) {
  const id = int(cityId, 0);
  return id >= CITY_MIN && id <= CITY_MAX && Boolean(findCity(id));
}

export function neighborIds(cityId) {
  return NEIGHBORS.get(int(cityId, 0)) ?? [];
}

export function isNeighbor(fromId, toId) {
  return neighborIds(fromId).includes(int(toId, 0));
}

export function currentDay(state) {
  return int(state.clock?.dayIndex, int(state.worldSim?.lastSimDay, 0));
}

export function playerCityId(state) {
  const id = int(state.player?.currentCityId, 1);
  return isCityId(id) ? id : 1;
}

export function openRng(state) {
  const raw = Number(state?.rngState);
  const seed = Number.isFinite(raw) ? (raw >>> 0) : 0x6d2b79f5;
  return createRng(seed);
}

export function ownerId(world, cityId) {
  const id = int(cityId, 0);
  const stored = world.cityOwners?.[id] ?? world.cityOwners?.[String(id)];
  if (stored != null && stored !== '') return int(stored, 0);
  return findCity(id)?.factionId ?? 0;
}

export function cityName(cityId) {
  return findCity(cityId)?.nameVi ?? 'thành vô danh';
}

export function factionName(factionId) {
  return findFaction(factionId)?.nameVi ?? 'thế lực vô danh';
}

export function ensureCollections(state) {
  const world = ensureWorldSimState(state);
  if (!world.cityOwners || typeof world.cityOwners !== 'object') world.cityOwners = {};
  if (!world.factionStats || typeof world.factionStats !== 'object') world.factionStats = {};
  if (!Array.isArray(world.wars)) world.wars = [];
  if (!Array.isArray(world.rivals)) world.rivals = [];
  if (!world.npcLocations || typeof world.npcLocations !== 'object') world.npcLocations = {};
  if (!Array.isArray(world.rumors)) world.rumors = [];
  if (!world.spies || typeof world.spies !== 'object') world.spies = {};
  if (!world.karma || typeof world.karma !== 'object') world.karma = { virtue: 0, sin: 0, seeds: [] };
  if (!Array.isArray(world.karma.seeds)) world.karma.seeds = [];
  if (!Array.isArray(world.letters)) world.letters = [];
  world.karma.virtue = clampInt(world.karma.virtue, 0, 100000);
  world.karma.sin = clampInt(world.karma.sin, 0, 100000);
  world.nextWarId = Math.max(1, int(world.nextWarId, 1));
  world.nextRumorId = Math.max(1, int(world.nextRumorId, 1));
  world.nextLetterId = Math.max(1, int(world.nextLetterId, 1));
  world.lastSimDay = int(world.lastSimDay, currentDay(state));
  if (!state.marketShocks || typeof state.marketShocks !== 'object' || Array.isArray(state.marketShocks)) {
    state.marketShocks = {};
  }
  if (!state.cityMarketShocks || typeof state.cityMarketShocks !== 'object' || Array.isArray(state.cityMarketShocks)) {
    state.cityMarketShocks = {};
  }
  for (const [key, val] of Object.entries(state.marketShocks)) {
    if (val && typeof val === 'object') {
      if (state.cityMarketShocks[key] === undefined) state.cityMarketShocks[key] = val;
      delete state.marketShocks[key];
    }
  }
  if (!Array.isArray(state.chronicle)) state.chronicle = [];
  return world;
}

export function statsOf(world, factionId) {
  const key = int(factionId, 0);
  let stats = world.factionStats[key] ?? world.factionStats[String(key)];
  if (!stats || typeof stats !== 'object') {
    stats = { troops: 12000, treasury: 8000, morale: 75 };
    world.factionStats[key] = stats;
  }
  stats.troops = clampInt(stats.troops, TROOP_MIN, TROOP_MAX);
  stats.treasury = clampInt(stats.treasury, 0, TREASURY_MAX);
  stats.morale = clampInt(stats.morale, MORALE_MIN, MORALE_MAX);
  return stats;
}

export function pushChronicle(state, entry) {
  state.chronicle.push({
    dayIndex: int(entry.dayIndex, 0),
    dateShort: entry.dateShort || dateShort(entry.dayIndex),
    title: String(entry.title || 'Biến cố'),
    narrative: String(entry.narrative || ''),
    cityId: int(entry.cityId, 0),
    nameVi: String(entry.nameVi || cityName(entry.cityId))
  });
  if (state.chronicle.length > 120) state.chronicle.splice(0, state.chronicle.length - 120);
}

export function setMarketShock(state, cityId, delta, reasonVi, expiresDay) {
  if (!isCityId(cityId)) return;
  if (!state.cityMarketShocks || typeof state.cityMarketShocks !== 'object' || Array.isArray(state.cityMarketShocks)) {
    state.cityMarketShocks = {};
  }
  state.cityMarketShocks[int(cityId, 0)] = {
    factorPermilleDelta: clampInt(delta, SHOCK_MIN, SHOCK_MAX),
    reasonVi: String(reasonVi || 'Khí giá chợ đổi chiều.'),
    expiresDay: int(expiresDay, 0)
  };
}

export function allocId(world, key, used) {
  let id = Math.max(1, int(world[key], 1));
  while (used.has(id)) id += 1;
  world[key] = id + 1;
  return id;
}

export function pushRumor(world, rumor) {
  if (world.rumors.length >= MAX_RUMORS) return null;
  const used = new Set(world.rumors.map((item) => int(item.id, 0)));
  const id = allocId(world, 'nextRumorId', used);
  const entry = {
    id,
    dayIndex: int(rumor.dayIndex, 0),
    cityId: int(rumor.cityId, 1),
    kind: rumor.kind || 'price',
    titleVi: String(rumor.titleVi || 'Thiên cơ'),
    bodyVi: String(rumor.bodyVi || ''),
    impactHint: String(rumor.impactHint || ''),
    expiresDay: int(rumor.expiresDay, int(rumor.dayIndex, 0) + 8)
  };
  world.rumors.push(entry);
  return entry;
}

export function expireStale(state, world, dayIndex) {
  world.rumors = world.rumors.filter((rumor) => int(rumor.expiresDay, dayIndex + 1) > dayIndex);
  if (world.rumors.length > MAX_RUMORS) world.rumors.splice(0, world.rumors.length - MAX_RUMORS);
  if (state.cityMarketShocks && typeof state.cityMarketShocks === 'object') {
    for (const key of Object.keys(state.cityMarketShocks)) {
      const shock = state.cityMarketShocks[key];
      if (!shock || typeof shock !== 'object' || shock.expiresDay == null) continue;
      if (int(shock.expiresDay, 0) <= dayIndex) delete state.cityMarketShocks[key];
    }
  }
}


export function recordKarmaAction(state, action = {}) {
  const world = ensureCollections(state);
  const source = action && typeof action === 'object' ? action : {};
  const virtueDelta = int(source.virtueDelta, 0);
  const sinDelta = int(source.sinDelta, 0);
  const delayDays = source.delayDays == null ? 10 : Math.max(0, int(source.delayDays, 10));
  const reasonVi = String(source.reasonVi ?? '').slice(0, 180);
  world.karma.virtue = clampInt(int(world.karma.virtue, 0) + virtueDelta, 0, 100000);
  world.karma.sin = clampInt(int(world.karma.sin, 0) + sinDelta, 0, 100000);
  const dayIndex = currentDay(state);
  const rewardCash = clampInt(virtueDelta * 12 - sinDelta * 8, -160, 160);
  world.karma.seeds.push({
    id: `karma-${dayIndex}-${world.karma.seeds.length + 1}-${virtueDelta}-${sinDelta}`,
    resolveDay: dayIndex + delayDays,
    kind: sinDelta > virtueDelta || virtueDelta < 0 ? 'sin' : 'virtue',
    reasonVi,
    rewardCash,
    virtueDelta: clampInt(virtueDelta - sinDelta, -6, 8)
  });
  return world.karma;
}

