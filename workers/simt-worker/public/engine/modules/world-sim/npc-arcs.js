/**
 * NPC life arcs: archetypes, life stages, arc-weighted actions, pill boosts, and sparse
 * NPC-NPC bonds (mate / mentor / rival) on dynamic NPCs.
 *
 * - `arc` and `stage` are ZERO-BYTE: always derived, never stored on state.
 * - Bonds (`mateId`, `mateYear`, `mentorId`, `rivalId`) are sparse keys: present only when set.
 * - Every random draw uses an isolated RNG; this module NEVER touches `state.rngState`.
 * - Pure ES2022, browser-safe, deterministic.
 */
import { createRng } from '../../core/rng.js';
import { DAYS_PER_YEAR, REALM_LIFESPAN_MAX } from '../../core/time-balance.js';
import { HERO_NPCS } from '../character-data.js';
import { DEMONIC_FACTION_IDS } from '../craft-renown.js';
import { findItem } from '../economy-data.js';
import { MAX_NPC_TIER3_LEGENDS as MAX_TIER3_ARTIFACTS, QUALITY_TIERS } from '../gear-provenance.js';
import { fnv1a, heroAgeAtCampaignStart } from '../companion/life-log.js';
import { inferNpcDaoPath, parseNpcRealmTier } from './npcs.js';

export const NPC_ARCHETYPES = Object.freeze({
  sword_seeker: 'Kiếm Si Cầu Đạo',
  healer_alchemist: 'Y Sư Luyện Đan',
  forge_grandmaster: 'Đại Sư Luyện Khí',
  sect_pillar: 'Trụ Cột Tông Môn',
  rogue_treasure: 'Tán Tu Tầm Bảo',
  merchant_magnate: 'Thương Hào Đại Phú',
  heretic: 'Tà Tu Nghịch Đạo',
  wandering_hermit: 'Ẩn Sĩ Vân Du',
});

export const LIFE_STAGES = Object.freeze({
  youth: 'Thiếu Niên',
  rising: 'Quật Khởi',
  peak: 'Đỉnh Phong',
  twilight: 'Xế Chiều',
  passed: 'Đã Tọa Hóa',
});

const ARC_ACTIONS = Object.freeze(['hunt', 'gather', 'forge', 'brew', 'trade', 'mentor', 'seekBond', 'avenge']);

function w(hunt, gather, forge, brew, trade, mentor, seekBond, avenge) {
  return Object.freeze({ hunt, gather, forge, brew, trade, mentor, seekBond, avenge });
}

/** `ARC_WEIGHTS[arc][stage]` -> relative weights over ARC_ACTIONS (passed = all zero). */
export const ARC_WEIGHTS = Object.freeze({
  sword_seeker: Object.freeze({
    youth: w(6, 2, 1, 0, 0, 0, 1, 1), rising: w(6, 1, 1, 0, 0, 0, 2, 2), peak: w(5, 1, 1, 0, 0, 2, 1, 2),
    twilight: w(3, 1, 0, 0, 0, 4, 0, 2), passed: w(0, 0, 0, 0, 0, 0, 0, 0),
  }),
  healer_alchemist: Object.freeze({
    youth: w(1, 5, 0, 3, 0, 0, 1, 0), rising: w(1, 4, 0, 5, 1, 0, 2, 0), peak: w(0, 3, 0, 6, 1, 2, 1, 0),
    twilight: w(0, 2, 0, 5, 0, 4, 0, 0), passed: w(0, 0, 0, 0, 0, 0, 0, 0),
  }),
  forge_grandmaster: Object.freeze({
    youth: w(1, 4, 4, 0, 1, 0, 1, 0), rising: w(1, 3, 6, 0, 1, 0, 2, 0), peak: w(0, 2, 7, 0, 1, 2, 1, 0),
    twilight: w(0, 1, 5, 0, 0, 4, 0, 0), passed: w(0, 0, 0, 0, 0, 0, 0, 0),
  }),
  sect_pillar: Object.freeze({
    youth: w(4, 2, 1, 1, 0, 0, 1, 1), rising: w(4, 2, 1, 1, 1, 1, 2, 1), peak: w(3, 1, 1, 1, 1, 4, 1, 1),
    twilight: w(1, 1, 0, 1, 0, 6, 0, 1), passed: w(0, 0, 0, 0, 0, 0, 0, 0),
  }),
  rogue_treasure: Object.freeze({
    youth: w(3, 5, 0, 0, 1, 0, 1, 1), rising: w(3, 5, 0, 0, 2, 0, 2, 1), peak: w(3, 4, 1, 0, 2, 1, 1, 1),
    twilight: w(1, 3, 0, 0, 2, 2, 0, 1), passed: w(0, 0, 0, 0, 0, 0, 0, 0),
  }),
  merchant_magnate: Object.freeze({
    youth: w(1, 2, 0, 0, 6, 0, 1, 0), rising: w(1, 2, 0, 0, 7, 0, 2, 0), peak: w(0, 1, 1, 1, 7, 2, 1, 0),
    twilight: w(0, 1, 0, 0, 5, 4, 0, 0), passed: w(0, 0, 0, 0, 0, 0, 0, 0),
  }),
  heretic: Object.freeze({
    youth: w(5, 2, 0, 1, 0, 0, 1, 3), rising: w(5, 1, 0, 1, 1, 0, 1, 4), peak: w(4, 1, 1, 1, 1, 1, 1, 4),
    twilight: w(2, 1, 0, 1, 0, 2, 0, 4), passed: w(0, 0, 0, 0, 0, 0, 0, 0),
  }),
  wandering_hermit: Object.freeze({
    youth: w(2, 4, 1, 1, 1, 0, 1, 0), rising: w(2, 4, 1, 1, 1, 0, 1, 0), peak: w(1, 4, 1, 1, 1, 2, 1, 0),
    twilight: w(1, 3, 0, 1, 0, 3, 0, 0), passed: w(0, 0, 0, 0, 0, 0, 0, 0),
  }),
});

const DYNAMIC_ID_BASE = 10001;
const ADULT_AGE = 18;
const LIFE_LOG_CAP = 8;
const BREAKTHROUGH_PILL_IDS = Object.freeze([26, 27]);
const LONGEVITY_PILL_IDS = Object.freeze([112, 113, 114]);
const MAX_LONGEVITY_PILLS = 3;
const MATE_CHANCE = 0.03;
const HEIR_CHANCE = 0.1;
const HEIR_MIN_YEARS = 2;
const MAX_HEIRS_PER_PAIR = 2;
const RIVAL_CHANCE = 0.02;
const DUEL_CHANCE = 0.1;
const DUEL_POWER_BUMP = 5;
/** Cap on persistent duel-earned `npc.bonusPower` (mirrored by computePowerScore in npc-population). */
export const MAX_BONUS_POWER = 250;
/** Power gap (pre-bump powerScore) at which a duel may turn lethal, and the chance it does. */
const SLAY_POWER_GAP = 45;
const SLAY_CHANCE = 0.2;
/** Fame a plundered artifact gains when it changes hands; Tier-3 (divine) starts at TIER3_FAME. */
const SLAY_ARTIFACT_FAME = 5;
const TIER3_FAME = 100;

const int = (value, fallback = 0) => {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? n : fallback;
};

const num = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

// ---------------------------------------------------------------------------
// Derivations (zero-byte)
// ---------------------------------------------------------------------------

/** Archetype code from `(daoPath, factionId, sectRole, talent, fnv1a(id))`. Never stored. */
export function deriveNpcArchetype(actor) {
  const daoPath = String(actor?.daoPath ?? '');
  const factionId = int(actor?.factionId, 0);
  const sectRole = actor?.sectRole ?? null;
  const talent = int(actor?.talent, 50);
  // The current rule table is fully decided by the fields above; fnv1a(id) is reserved as a
  // deterministic tie-breaker for future archetypes and is intentionally not consulted yet.
  if (DEMONIC_FACTION_IDS.includes(factionId)) return 'heretic';
  if (daoPath === 'forging' || daoPath === 'talisman') return 'forge_grandmaster';
  if (daoPath === 'alchemy') return 'healer_alchemist';
  if (daoPath === 'sword' || daoPath === 'body') return 'sword_seeker';
  if (factionId > 0 && (sectRole === 'leader' || sectRole === 'elder')) return 'sect_pillar';
  if (daoPath === 'merchant' || (daoPath === 'formation' && talent >= 65)) return 'merchant_magnate';
  if (factionId === 0) return 'rogue_treasure';
  return 'wandering_hermit';
}

function isHeroActor(actor) {
  if (actor?.isHero != null) return Boolean(actor.isHero);
  const id = int(actor?.id, 0);
  return id > 0 && id < DYNAMIC_ID_BASE;
}

function ageAndMaxOf(actor, year) {
  if (Number.isFinite(Number(actor?.ageYears)) && Number.isFinite(Number(actor?.maxLifespanYears))) {
    return { age: Number(actor.ageYears), max: Number(actor.maxLifespanYears) };
  }
  if (isHeroActor(actor) && actor?.birthYear == null) {
    const tier = Math.max(0, Math.min(5, int(actor?.realmTier, parseNpcRealmTier(actor?.realmNameVi))));
    const elapsed = Math.max(0, num(actor?.elapsedYears, 0));
    return {
      age: heroAgeAtCampaignStart(actor) + elapsed,
      max: (REALM_LIFESPAN_MAX[tier] ?? REALM_LIFESPAN_MAX[0]) + Math.max(0, num(actor?.lifespanBonus, 0)),
    };
  }
  const y = int(year, 0);
  return { age: y - int(actor?.birthYear, y), max: num(actor?.maxLifespanYears, 0) };
}

/**
 * Life stage from `ratio = age / maxLifespanYears`. Heroes use
 * `heroAgeAtCampaignStart(hero) + elapsedYears` over `REALM_LIFESPAN_MAX[realmTier] + lifespanBonus`
 * (pass `actor.elapsedYears`); dynamic NPCs use `year - birthYear`. Never stored.
 */
export function deriveLifeStage(actor, year) {
  if (!actor || actor.alive === false) return 'passed';
  const { age, max } = ageAndMaxOf(actor, year);
  if (!(max > 0)) return 'peak';
  const ratio = age / max;
  if (ratio < 0.15) return 'youth';
  if (ratio < 0.45) return 'rising';
  if (ratio < 0.8) return 'peak';
  return 'twilight';
}

// ---------------------------------------------------------------------------
// Unified read-only actor adapter
// ---------------------------------------------------------------------------

function heroAlive(state, heroId) {
  const npcStates = state?.worldSim?.npcStates;
  if (npcStates?.[heroId]?.alive === false || npcStates?.[String(heroId)]?.alive === false) return false;
  const bonds = state?.worldSim?.lineage?.bonds;
  if (!Array.isArray(bonds)) return true;
  return !bonds.some((b) => int(b?.npcId, 0) === heroId && b?.passedDay != null);
}

function rosterRoleOf(world, factionId, id) {
  const roster = world?.sectRosters?.[String(factionId)];
  if (!roster || typeof roster !== 'object') return null;
  for (const role of ['leader', 'elder', 'inner', 'outer']) {
    if (Array.isArray(roster[role]) && roster[role].some((x) => int(x, 0) === id)) return role;
  }
  return null;
}

function heroTalent(hero) {
  if (hero?.talent != null) return int(hero.talent, 60);
  const vals = Object.values(hero?.stats || {}).map((v) => num(v, NaN)).filter(Number.isFinite);
  return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 60;
}

/**
 * Normalized read-only actor for a static hero. Reads `worldSim.npcStates` without creating
 * missing entries. `dayIndex` drives elapsed years since `state.clock.startDayIndex`.
 */
export function toHeroActor(state, hero, dayIndex, alive = true) {
  const world = state?.worldSim ?? {};
  const st = world.npcStates?.[hero.id] ?? world.npcStates?.[String(hero.id)] ?? null;
  const day = int(dayIndex, int(state?.clock?.dayIndex, 0));
  const startDay = int(state?.clock?.startDayIndex, day);
  const elapsedYears = Math.max(0, day - startDay) / DAYS_PER_YEAR;
  const realmTier = Math.max(0, Math.min(5, st?.realmTier != null ? int(st.realmTier, 1) : parseNpcRealmTier(hero.realmNameVi)));
  const factionId = int(hero.factionId, 0);
  const ageYears = heroAgeAtCampaignStart(hero) + elapsedYears;
  const maxLifespanYears = (REALM_LIFESPAN_MAX[realmTier] ?? REALM_LIFESPAN_MAX[0]) + Math.max(0, num(st?.lifespanBonus, 0));
  const actor = {
    id: hero.id,
    nameVi: hero.nameVi,
    isHero: true,
    daoPath: st?.daoPath ?? inferNpcDaoPath(hero),
    factionId,
    sectRole: factionId > 0 ? rosterRoleOf(world, factionId, hero.id) : null,
    realmTier,
    subStage: st?.subStage != null ? int(st.subStage, 0) : hero.id % 3,
    talent: heroTalent(hero),
    cityId: int(world.npcLocations?.[hero.id], int(hero.cityId, 1)),
    ageYears,
    maxLifespanYears,
    alive: Boolean(alive) && st?.alive !== false,
    arc: '',
    stage: '',
    ref: st,
  };
  actor.arc = deriveNpcArchetype(actor);
  actor.stage = deriveLifeStage(actor, Math.floor(day / DAYS_PER_YEAR));
  return actor;
}

function toDynamicActor(npc, year) {
  const actor = {
    id: npc.id,
    nameVi: npc.nameVi,
    isHero: false,
    daoPath: npc.daoPath,
    factionId: int(npc.factionId, 0),
    sectRole: npc.sectRole ?? null,
    realmTier: int(npc.realmTier, 1),
    subStage: int(npc.subStage, 0),
    talent: int(npc.talent, 60),
    cityId: int(npc.cityId, 0),
    ageYears: year - int(npc.birthYear, year),
    maxLifespanYears: num(npc.maxLifespanYears, 0),
    alive: Boolean(npc.alive),
    arc: '',
    stage: '',
    ref: npc,
  };
  actor.arc = deriveNpcArchetype(actor);
  actor.stage = deriveLifeStage(actor, year);
  return actor;
}

/** Living heroes + living dynamic NPCs as normalized actors. Never mutates state. */
export function listWorldActors(state, dayIndex) {
  const world = state?.worldSim;
  if (!world || typeof world !== 'object') return [];
  const day = int(dayIndex, int(state?.clock?.dayIndex, 0));
  const year = Math.floor(Math.max(0, day) / DAYS_PER_YEAR);
  const out = [];
  for (const hero of HERO_NPCS) {
    if (!heroAlive(state, hero.id)) continue;
    out.push(toHeroActor(state, hero, day, true));
  }
  if (Array.isArray(world.dynamicNpcs)) {
    for (const npc of world.dynamicNpcs) if (npc?.alive) out.push(toDynamicActor(npc, year));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pills & actions
// ---------------------------------------------------------------------------

/**
 * Applies a pill to an NPC record (dynamic NPC or hero npcState).
 * - Breakthrough pills (26/27): sparse `npc.breakthroughBoost = max(existing, 0.2)`, consumed by
 *   the next breakthrough roll.
 * - Longevity pills (112/113/114): mirrors `giveLifespanElixir` diminishing returns and cap.
 * Returns `{ applied, kind, delta }`.
 */
export function applyPillBoost(npc, pill, year) {
  void year;
  const none = (kind = null) => ({ applied: false, kind, delta: 0 });
  if (!npc || typeof npc !== 'object' || npc.alive === false || !pill) return none();
  const itemId = int(typeof pill === 'object' ? (pill.itemId ?? pill.id) : pill, 0);
  if (BREAKTHROUGH_PILL_IDS.includes(itemId)) {
    const before = num(npc.breakthroughBoost, 0);
    const after = Math.max(before, 0.2);
    if (after <= before) return none('breakthrough');
    npc.breakthroughBoost = after;
    return { applied: true, kind: 'breakthrough', delta: after - before };
  }
  if (LONGEVITY_PILL_IDS.includes(itemId)) {
    const years = num(typeof pill === 'object' ? pill.lifespanYears : 0, 0);
    if (!(years > 0)) return none('longevity');
    const taken = Math.max(0, int(npc.pillsTaken, 0));
    if (taken >= MAX_LONGEVITY_PILLS) return none('longevity');
    const tier = Math.max(0, Math.min(5, int(npc.realmTier, 0)));
    const baseMax = REALM_LIFESPAN_MAX[tier] ?? REALM_LIFESPAN_MAX[0];
    const bonus = Math.max(0, num(npc.lifespanBonus, 0));
    const delta = Math.min(years * Math.pow(0.5, taken), baseMax * 0.5 - bonus);
    if (!(delta > 0)) return none('longevity');
    npc.lifespanBonus = bonus + delta;
    if (Number.isFinite(Number(npc.maxLifespanYears))) npc.maxLifespanYears = Number(npc.maxLifespanYears) + delta;
    const nextTaken = Math.min(MAX_LONGEVITY_PILLS, taken + 1);
    if (nextTaken > 0) npc.pillsTaken = nextTaken;
    return { applied: true, kind: 'longevity', delta };
  }
  return none();
}

/** Weighted pick from `ARC_WEIGHTS[actor.arc][actor.stage]`; null when no weight is available. */
export function rollNpcArcAction(actor, rng) {
  const arc = actor?.arc && ARC_WEIGHTS[actor.arc] ? actor.arc : deriveNpcArchetype(actor);
  const stage = actor?.stage && LIFE_STAGES[actor.stage] ? actor.stage : 'peak';
  const weights = ARC_WEIGHTS[arc]?.[stage];
  if (!weights) return null;
  let total = 0;
  for (const a of ARC_ACTIONS) total += Math.max(0, num(weights[a], 0));
  if (total <= 0) return null;
  let roll = (rng && typeof rng.next === 'function' ? rng.next() : 0) * total;
  for (const a of ARC_ACTIONS) {
    roll -= Math.max(0, num(weights[a], 0));
    if (roll < 0) return a;
  }
  return ARC_ACTIONS[ARC_ACTIONS.length - 1];
}

// ---------------------------------------------------------------------------
// Yearly NPC-NPC bonds
// ---------------------------------------------------------------------------

function fallbackMixSeed(...parts) {
  return fnv1a(parts.map((p) => String(int(p, 0))).join(':'));
}

/** Life-log tags that survive trimming ahead of routine entries (duel / promotion / cultivate …). */
export const LIFE_PRIORITY_TAGS = Object.freeze(['passing', 'heir', 'mate', 'mentor', 'slain', 'ascend', 'sect_succession']);
const LIFE_PRIORITY_SET = new Set(LIFE_PRIORITY_TAGS);

/**
 * Trims `lifeLog` in place to `cap` entries, always keeping index 0 (origin). Drops the oldest
 * routine entry first; only when every later entry is a priority tag does the oldest priority
 * entry go. Relative order is preserved.
 */
export function trimLifeLog(lifeLog, cap = LIFE_LOG_CAP) {
  if (!Array.isArray(lifeLog)) return lifeLog;
  const limit = Math.max(1, int(cap, LIFE_LOG_CAP));
  while (lifeLog.length > limit) {
    let drop = 1;
    for (let i = 1; i < lifeLog.length; i += 1) {
      if (!LIFE_PRIORITY_SET.has(String(lifeLog[i]?.tag || ''))) { drop = i; break; }
    }
    lifeLog.splice(drop, 1);
  }
  return lifeLog;
}

function fallbackPushLife(npc, entry) {
  if (!Array.isArray(npc.lifeLog)) npc.lifeLog = [];
  npc.lifeLog.push({
    dayIndex: int(entry.dayIndex, 0),
    code: String(entry.code || ''),
    params: { ...(entry.params || {}) },
    cityId: int(entry.cityId, 0),
    tag: String(entry.tag || ''),
  });
  trimLifeLog(npc.lifeLog, LIFE_LOG_CAP);
}

/**
 * Yearly sparse bond pass over living dynamic NPCs (mate / clan heir / mentor / rival duel).
 * helpers: `{ mixSeed?, seed?, pushLife?, recordNpcLifeEvent?, spawnFn?, spawnBudget? }`.
 * Uses an isolated RNG; never touches `state.rngState`. Returns per-kind counts.
 */
export function reconcileNpcArcs(state, year, dayIndex, helpers = {}) {
  const result = { year: int(year, 0), mates: 0, heirs: 0, mentors: 0, rivals: 0, duels: 0, slain: 0 };
  const world = state?.worldSim;
  if (!world || !Array.isArray(world.dynamicNpcs)) return result;
  const y = int(year, 0);
  const day = int(dayIndex, y * DAYS_PER_YEAR);
  const mix = typeof helpers.mixSeed === 'function' ? helpers.mixSeed : fallbackMixSeed;
  const seed = int(helpers.seed ?? world.populationSeed, 0) >>> 0;
  const rng = createRng(mix(seed, 0xa4c5, y));
  const log = (npc, entry) => {
    const full = { dayIndex: day, cityId: int(npc.cityId, 0), params: {}, ...entry };
    if (typeof helpers.pushLife === 'function') helpers.pushLife(npc, full);
    else if (npc.id < DYNAMIC_ID_BASE && typeof helpers.recordNpcLifeEvent === 'function') helpers.recordNpcLifeEvent(state, npc.id, full);
    else fallbackPushLife(npc, full);
  };

  const living = world.dynamicNpcs.filter((n) => n && n.alive);
  const byId = new Map(living.map((n) => [n.id, n]));
  const actors = new Map(living.map((n) => [n.id, toDynamicActor(n, y)]));
  const age = (n) => y - int(n.birthYear, y);

  // Drop stale bonds (partner dead/missing, apprentice outgrew youth) so keys stay meaningful.
  for (const npc of living) {
    if (npc.mateId != null && !byId.has(int(npc.mateId, 0))) { delete npc.mateId; delete npc.mateYear; }
    if (npc.mateId == null && npc.mateYear != null) delete npc.mateYear;
    if (npc.mentorId != null && (!byId.has(int(npc.mentorId, 0)) || actors.get(npc.id).stage !== 'youth')) delete npc.mentorId;
    if (npc.rivalId != null && !byId.has(int(npc.rivalId, 0))) delete npc.rivalId;
  }

  // Mates: rising-stage NPCs pair with an unpaired adult in the same city or sect.
  for (const npc of living) {
    if (npc.mateId != null || age(npc) < ADULT_AGE || actors.get(npc.id).stage !== 'rising') continue;
    if (rng.next() >= MATE_CHANCE) continue;
    const pool = living.filter((o) => o.id !== npc.id && o.mateId == null && age(o) >= ADULT_AGE
      && (int(o.cityId, 0) === int(npc.cityId, 0) || (int(npc.factionId, 0) > 0 && int(o.factionId, 0) === int(npc.factionId, 0))));
    if (!pool.length) continue;
    const opposite = pool.filter((o) => o.gender && npc.gender && o.gender !== npc.gender);
    const list = opposite.length ? opposite : pool;
    const mate = list[rng.nextInt(0, list.length - 1)];
    npc.mateId = mate.id;
    mate.mateId = npc.id;
    npc.mateYear = y;
    mate.mateYear = y;
    log(npc, { code: 'npc.life.mate', params: { mateId: mate.id, mate: mate.nameVi }, tag: 'mate' });
    log(mate, { code: 'npc.life.mate', params: { mateId: npc.id, mate: npc.nameVi }, tag: 'mate' });
    result.mates += 1;
  }

  // Clan heirs: established pairs may have a child, bounded by the caller's spawn budget.
  const spawnFn = typeof helpers.spawnFn === 'function' ? helpers.spawnFn : null;
  const budget = Math.max(0, int(helpers.spawnBudget, spawnFn ? Infinity : 0));
  if (spawnFn) {
    for (const a of living) {
      if (result.heirs >= budget) break;
      const b = a.mateId != null ? byId.get(int(a.mateId, 0)) : null;
      if (!b || a.id > b.id || int(b.mateId, 0) !== a.id) continue;
      if (y - int(a.mateYear, y) < HEIR_MIN_YEARS) continue;
      const kids = world.dynamicNpcs.filter((n) => Array.isArray(n?.parentNpcIds) && n.parentNpcIds.includes(a.id) && n.parentNpcIds.includes(b.id)).length;
      if (kids >= MAX_HEIRS_PER_PAIR) continue;
      if (rng.next() >= HEIR_CHANCE) continue;
      const heir = spawnFn({ parentNpcIds: [a.id, b.id], origin: 'born_to_clan', factionId: int(a.factionId, 0), dayIndex: day });
      if (!heir) break;
      result.heirs += 1;
      log(a, { code: 'npc.life.heir_born', params: { heirId: heir.id, heir: heir.nameVi }, tag: 'heir' });
      log(b, { code: 'npc.life.heir_born', params: { heirId: heir.id, heir: heir.nameVi }, tag: 'heir' });
    }
  }

  // Mentors: peak grandmasters (tier >= 3) take one same-sect youth apprentice.
  const activeApprentices = new Map();
  for (const npc of living) {
    if (npc.mentorId != null) activeApprentices.set(int(npc.mentorId, 0), (activeApprentices.get(int(npc.mentorId, 0)) ?? 0) + 1);
  }
  const mentors = living
    .filter((n) => int(n.factionId, 0) > 0 && int(n.realmTier, 0) >= 3 && actors.get(n.id).stage === 'peak')
    .sort((a, b) => int(b.powerScore, 0) - int(a.powerScore, 0) || a.id - b.id);
  for (const youth of living) {
    if (youth.mentorId != null || int(youth.factionId, 0) <= 0 || actors.get(youth.id).stage !== 'youth') continue;
    const mentor = mentors.find((m) => m.id !== youth.id && int(m.factionId, 0) === int(youth.factionId, 0) && !activeApprentices.get(m.id));
    if (!mentor) continue;
    youth.mentorId = mentor.id;
    activeApprentices.set(mentor.id, 1);
    log(youth, { code: 'npc.life.apprenticed', params: { mentorId: mentor.id, mentor: mentor.nameVi }, tag: 'mentor' });
    log(mentor, { code: 'npc.life.took_apprentice', params: { apprenticeId: youth.id, apprentice: youth.nameVi }, tag: 'mentor' });
    result.mentors += 1;
  }

  // Rivals: heretics and sword seekers may form grudges with someone of another sect nearby.
  for (const npc of living) {
    if (npc.rivalId != null) continue;
    const arc = actors.get(npc.id).arc;
    if (arc !== 'heretic' && arc !== 'sword_seeker') continue;
    if (rng.next() >= RIVAL_CHANCE) continue;
    const pool = living.filter((o) => o.id !== npc.id && o.rivalId == null && o.id !== int(npc.mateId, 0)
      && int(o.cityId, 0) === int(npc.cityId, 0) && int(o.factionId, 0) !== int(npc.factionId, 0));
    if (!pool.length) continue;
    const rival = pool[rng.nextInt(0, pool.length - 1)];
    npc.rivalId = rival.id;
    rival.rivalId = npc.id;
    log(npc, { code: 'npc.life.rivalry', params: { rivalId: rival.id, rival: rival.nameVi }, tag: 'rival' });
    log(rival, { code: 'npc.life.rivalry', params: { rivalId: npc.id, rival: npc.nameVi }, tag: 'rival' });
    result.rivals += 1;
  }

  // Duels between mutual living rivals.
  for (const a of living) {
    const b = a.rivalId != null ? byId.get(int(a.rivalId, 0)) : null;
    if (!b || !a.alive || !b.alive || a.id > b.id || int(b.rivalId, 0) !== a.id) continue;
    if (rng.next() >= DUEL_CHANCE) continue;
    const pa = int(a.powerScore, 0) + rng.nextInt(0, 60);
    const pb = int(b.powerScore, 0) + rng.nextInt(0, 60);
    const [winner, loser] = pa >= pb ? [a, b] : [b, a];
    const gap = Math.abs(int(winner.powerScore, 0) - int(loser.powerScore, 0));
    // Persistent growth: `bonusPower` feeds the yearly computePowerScore so the gain survives.
    const prevBonus = Math.max(0, int(winner.bonusPower, 0));
    winner.bonusPower = Math.min(MAX_BONUS_POWER, prevBonus + DUEL_POWER_BUMP);
    winner.powerScore = int(winner.powerScore, 0) + Math.max(0, winner.bonusPower - prevBonus);
    log(winner, { code: 'npc.life.duel_win', params: { rivalId: loser.id, rival: loser.nameVi }, tag: 'duel' });
    result.duels += 1;
    if (gap >= SLAY_POWER_GAP && rng.next() < SLAY_CHANCE) {
      slayRival(world, winner, loser, y, log);
      result.slain += 1;
    }
  }

  return result;
}

/**
 * A lopsided duel turns lethal: the loser dies, the winner plunders the loser's wielded NPC
 * artifacts, and the loser's apprentices / mate / children swear vengeance on the winner.
 */
function slayRival(world, winner, loser, y, log) {
  loser.alive = false;
  loser.deathYear = y;
  loser.deathCause = 'slain';
  log(loser, { code: 'npc.life.slain_by', params: { rivalId: winner.id, rival: winner.nameVi }, tag: 'passing' });
  log(winner, { code: 'npc.life.slew_rival', params: { rivalId: loser.id, rival: loser.nameVi }, tag: 'duel' });
  if (int(winner.rivalId, 0) === loser.id) delete winner.rivalId;

  // Artifact plunder: wielded artifacts change hands; fame bump respects the Tier-3 cap.
  const artifacts = Array.isArray(world.npcArtifacts) ? world.npcArtifacts : [];
  for (const art of artifacts) {
    if (art?.st !== 'wielded' || int(art.w, 0) !== loser.id) continue;
    const before = num(art.f, 0);
    let fame = before + SLAY_ARTIFACT_FAME;
    if (fame >= TIER3_FAME && before < TIER3_FAME
      && artifacts.filter((x) => x && x !== art && x.st !== 'lost' && num(x.f, 0) >= TIER3_FAME).length >= MAX_TIER3_ARTIFACTS) {
      fame = TIER3_FAME - 1;
    }
    art.w = winner.id;
    art.wn = winner.nameVi;
    art.f = fame;
  }

  // Generational vengeance: kin bound to the fallen swear a rivalry against the slayer.
  for (const kin of world.dynamicNpcs) {
    if (!kin || !kin.alive || kin.id === winner.id || kin.id === loser.id) continue;
    const isApprentice = int(kin.mentorId, 0) === loser.id;
    const isMate = int(kin.mateId, 0) === loser.id;
    const isChild = Array.isArray(kin.parentNpcIds) && kin.parentNpcIds.includes(loser.id);
    if (!isApprentice && !isMate && !isChild) continue;
    if (isApprentice) delete kin.mentorId;
    if (isMate) { delete kin.mateId; delete kin.mateYear; }
    kin.rivalId = winner.id;
    log(kin, { code: 'npc.life.sworn_vengeance', params: { rivalId: winner.id, rival: winner.nameVi, victim: loser.nameVi }, tag: 'rival' });
  }
}

// ---------------------------------------------------------------------------
// Read-only profile projection
// ---------------------------------------------------------------------------

function findHeroById(id) {
  return HERO_NPCS.find((h) => h.id === id) ?? null;
}

/**
 * Read-only profile projection for a hero or dynamic NPC: archetype, life stage, Dao wound,
 * death cause, and works (forged NPC artifacts + held pills). Returns null for unknown ids.
 * Never mutates state.
 */
export function getNpcProfileProjection(state, npcId) {
  const id = int(npcId, 0);
  if (id <= 0) return null;
  const world = state?.worldSim ?? {};
  const day = int(state?.clock?.dayIndex, 0);
  const year = Math.floor(Math.max(0, day) / DAYS_PER_YEAR);
  let actor = null;
  if (id >= DYNAMIC_ID_BASE) {
    const npc = Array.isArray(world.dynamicNpcs) ? world.dynamicNpcs.find((n) => n && n.id === id) : null;
    if (!npc) return null;
    actor = toDynamicActor(npc, year);
  } else {
    const hero = findHeroById(id);
    if (!hero) return null;
    actor = toHeroActor(state, hero, day, heroAlive(state, id));
  }
  const ref = actor.ref ?? null;
  const works = [];
  if (Array.isArray(world.npcArtifacts)) {
    for (const art of world.npcArtifacts) {
      if (!art || int(art.m, 0) !== id) continue;
      works.push({
        nameVi: findItem(int(art.t, 0))?.nameVi ?? 'Vô danh khí',
        kind: 'weapon',
        qualityNameVi: (QUALITY_TIERS[art.q] ?? QUALITY_TIERS.standard).nameVi,
        lotCode: art.l ?? null,
        status: art.st ?? null,
      });
    }
  }
  if (ref?.pills && typeof ref.pills === 'object' && !Array.isArray(ref.pills)) {
    for (const [itemId, count] of Object.entries(ref.pills)) {
      const n = int(count, 0);
      if (n <= 0) continue;
      works.push({ nameVi: findItem(int(itemId, 0))?.nameVi ?? `Đan #${itemId}`, kind: 'pill', qualityNameVi: `x${n}` });
    }
  }
  const stage = actor.stage;
  return {
    id,
    isHero: actor.isHero,
    arc: actor.arc,
    arcLabel: NPC_ARCHETYPES[actor.arc] ?? null,
    stage,
    stageLabel: LIFE_STAGES[stage] ?? null,
    daoWoundYears: int(ref?.daoWoundYears, 0),
    deathCause: ref?.deathCause ?? null,
    works,
  };
}
