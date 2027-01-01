/**
 * NPC masterworks: yearly NPC forging, high-tier NPC alchemy, pill self-consumption, a pill
 * consignment queue, and fame drift for NPC-wielded artifacts.
 *
 * - Idempotent per 360-day year via `worldSim.lastCraftYear`.
 * - Every random draw uses an isolated RNG; this module NEVER touches `state.rngState`.
 * - Sparse state: `npc.pills = { [itemId]: count }` exists only while non-empty, and
 *   `worldSim.npcConsignments` is created only when the first consignment is pushed.
 * - Pure ES2022, browser-safe, deterministic.
 */
import { createRng } from '../../core/rng.js';
import { DAYS_PER_YEAR } from '../../core/time-balance.js';
import { RECIPES, findItem } from '../economy-data.js';
import * as gearProvenance from '../gear-provenance.js';
import { fnv1a, recordNpcLifeEvent } from '../companion/life-log.js';
import { applyPillBoost, listWorldActors } from './npc-arcs.js';
import { mixSeed } from './npc-population.js';
import { cityName, dateShort, pushChronicle } from './shared.js';

export const MAX_NPC_FORGES_PER_YEAR = 2;
export const MAX_GLOBAL_NPC_PILLS = 12;
export const MAX_PILLS_PER_NPC_TYPE = 2;
export const MAX_NPC_CONSIGNMENTS = 12;

const CRAFT_SEED_SALT = 0xca7f;
const WORLD_FEED_CAP = 24;
const FORGE_CHANCE = 0.2;
const FORGE_PEAK_BONUS = 0.1;
const BREW_CHANCE = 0.35;
/** Epic/legendary weapon bases from ITEMS (economy-data.js). */
const FORGE_WEAPON_IDS = Object.freeze([64, 71, 73, 75, 76]);
/** Highest-tier bases reserved for legendary results. */
const LEGENDARY_WEAPON_IDS = Object.freeze([73, 76]);
const BREAKTHROUGH_PILL_IDS = Object.freeze([26, 27]);
const LONGEVITY_PILL_IDS = Object.freeze([112, 113, 114]);
const NPC_PILL_IDS = Object.freeze([...BREAKTHROUGH_PILL_IDS, ...LONGEVITY_PILL_IDS]);
const HERO_BREAKTHROUGH_READY_EXP = 90;
const MAX_LONGEVITY_PILLS = 3;

const int = (value, fallback = 0) => {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? n : fallback;
};

const num = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const isObj = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Lowest recipe `minRealmTier` producing each NPC pill (derived once from RECIPES). */
const PILL_MIN_REALM = Object.freeze(Object.fromEntries(NPC_PILL_IDS.map((id) => {
  const tiers = RECIPES.filter((r) => int(r.outputItemId, 0) === id).map((r) => int(r.minRealmTier, 0));
  return [id, tiers.length ? Math.min(...tiers) : 5];
})));

// ---------------------------------------------------------------------------
// Sparse pill helpers
// ---------------------------------------------------------------------------

function pillCountOf(record, itemId) {
  return isObj(record?.pills) ? Math.max(0, int(record.pills[itemId] ?? record.pills[String(itemId)], 0)) : 0;
}

function sumPills(record) {
  if (!isObj(record?.pills)) return 0;
  let total = 0;
  for (const v of Object.values(record.pills)) total += Math.max(0, int(v, 0));
  return total;
}

function adjustPills(record, itemId, delta) {
  const next = pillCountOf(record, itemId) + delta;
  if (next > 0) {
    if (!isObj(record.pills)) record.pills = {};
    record.pills[itemId] = next;
    return;
  }
  if (!isObj(record.pills)) return;
  delete record.pills[itemId];
  delete record.pills[String(itemId)];
  if (!Object.keys(record.pills).length) delete record.pills;
}

/** Read-only total of NPC-held pills across dynamic NPCs and hero npcStates. */
export function countGlobalNpcPills(state) {
  const world = state?.worldSim;
  if (!isObj(world)) return 0;
  let total = 0;
  if (Array.isArray(world.dynamicNpcs)) for (const npc of world.dynamicNpcs) total += sumPills(npc);
  if (isObj(world.npcStates)) for (const st of Object.values(world.npcStates)) total += sumPills(st);
  return total;
}

/** Pills may live only on living NPCs: drop stashes left on the dead. */
function purgeDeadPills(world, livingIds) {
  if (Array.isArray(world.dynamicNpcs)) {
    for (const npc of world.dynamicNpcs) if (npc && !npc.alive && npc.pills !== undefined) delete npc.pills;
  }
  if (isObj(world.npcStates)) {
    for (const [key, st] of Object.entries(world.npcStates)) {
      if (isObj(st) && st.pills !== undefined && !livingIds.has(int(key, 0))) delete st.pills;
    }
  }
}

/** Pill-holding record: the living dynamic NPC, or `world.npcStates[hero.id]` (stub created on demand). */
function pillRecordOf(world, actor, create) {
  if (!actor.isHero) return actor.ref ?? null;
  const existing = world.npcStates?.[actor.id] ?? world.npcStates?.[String(actor.id)] ?? null;
  if (existing || !create) return existing;
  if (!isObj(world.npcStates)) world.npcStates = {};
  world.npcStates[actor.id] = {};
  return world.npcStates[actor.id];
}

// ---------------------------------------------------------------------------
// Feed / chronicle
// ---------------------------------------------------------------------------

function pushCraftFeed(state, world, day, { cityId = 0, npcId = 0, titleVi = '', bodyVi = '', tone = 'info' }) {
  if (!Array.isArray(world.worldFeed)) world.worldFeed = [];
  const id = Math.max(1, int(world.nextFeedId, 1));
  world.nextFeedId = id + 1;
  world.worldFeed.push({
    id,
    dayIndex: day,
    dateShort: dateShort(day),
    kind: 'npc_artifact',
    cityId: int(cityId, 0),
    npcId: int(npcId, 0),
    titleVi: String(titleVi).slice(0, 80),
    bodyVi: String(bodyVi).slice(0, 180),
    tone,
  });
  if (world.worldFeed.length > WORLD_FEED_CAP) world.worldFeed.splice(0, world.worldFeed.length - WORLD_FEED_CAP);
}

function pushCraftChronicle(state, day, { title, narrative, cityId }) {
  if (!Array.isArray(state.chronicle)) state.chronicle = [];
  pushChronicle(state, { dayIndex: day, dateShort: dateShort(day), title, narrative, cityId: int(cityId, 0), nameVi: cityName(cityId) });
}

// ---------------------------------------------------------------------------
// A. Artifact fame drift
// ---------------------------------------------------------------------------

const TIER_NAMES_VI = Object.freeze({ 2: 'Lưu Danh Châu Lục', 3: 'Thiên Hạ Thần Binh' });

function driftArtifactFame(state, world, rng, day, livingById) {
  if (typeof gearProvenance.getNpcArtifacts !== 'function' || typeof gearProvenance.recordNpcArtifactDeed !== 'function') return;
  // Snapshot so deed bookkeeping cannot disturb iteration.
  const artifacts = [...gearProvenance.getNpcArtifacts(state)];
  for (const art of artifacts) {
    if (!art || art.st !== 'wielded') continue;
    const wielder = livingById.get(int(art.w, 0));
    if (!wielder) continue;
    const res = gearProvenance.recordNpcArtifactDeed(state, art.i, {
      fameDelta: rng.nextInt(3, 8),
      wielderNpcId: wielder.id,
      wielderNameVi: wielder.nameVi,
      dayIndex: day,
    });
    if (!res) continue;
    const before = int(res.beforeTier, 0);
    const after = int(res.afterTier, 0);
    if (!(after > before && after >= 2)) continue;
    const entry = res.entry ?? art;
    const label = entry.l || findItem(int(entry.t, 0))?.nameVi || 'Danh khí';
    const cityId = int(wielder.cityId, int(entry.c, 0));
    const tierVi = TIER_NAMES_VI[after] ?? `bậc ${after}`;
    const bodyVi = `${label} trong tay ${wielder.nameVi} vang danh thành ${tierVi}.`;
    pushCraftChronicle(state, day, { title: `${label} thành ${tierVi}`, narrative: bodyVi, cityId });
    pushCraftFeed(state, world, day, { cityId, npcId: wielder.id, titleVi: `Danh khí: ${label}`, bodyVi, tone: after >= 3 ? 'warning' : 'info' });
  }
}

// ---------------------------------------------------------------------------
// B. NPC forging
// ---------------------------------------------------------------------------

function heroGuildRank(actor) {
  return int(actor.ref?.guildRank, Math.min(5, Math.max(1, int(actor.realmTier, 1))));
}

function isForgeEligible(actor) {
  if (actor.daoPath !== 'forging' && actor.daoPath !== 'talisman') return false;
  if (actor.stage === 'youth' || actor.stage === 'passed') return false;
  return actor.isHero ? heroGuildRank(actor) >= 4 : int(actor.realmTier, 0) >= 3 && int(actor.talent, 0) >= 70;
}

/** Quality roll: fail / legendary / masterwork / fine partition of [0, 1). */
function rollForgeQuality(rng, q) {
  const pFail = Math.max(0, 0.25 - 0.1 * q);
  const pLegendary = Math.max(0, 0.05 + 0.05 * q);
  const pMasterwork = Math.max(0, 0.25 + 0.05 * q);
  const r = rng.next();
  if (r < pFail) return 'fail';
  if (r < pFail + pLegendary) return 'legendary';
  if (r < pFail + pLegendary + pMasterwork) return 'masterwork';
  return 'fine';
}

function forgeArtifacts(state, world, rng, day, actors, result) {
  const register = typeof gearProvenance.registerNpcForgedArtifact === 'function' ? gearProvenance.registerNpcForgedArtifact : null;
  const smiths = actors.filter(isForgeEligible);
  let attempts = 0;
  for (const actor of smiths) {
    if (attempts >= MAX_NPC_FORGES_PER_YEAR) break;
    const chance = FORGE_CHANCE + (actor.stage === 'peak' ? FORGE_PEAK_BONUS : 0);
    if (rng.next() >= chance) continue;
    attempts += 1;
    const rank = actor.isHero ? heroGuildRank(actor) : 0;
    // Sparse `craftBonus` (hero npcState, +5 per master-ore find) tilts quality by 0.05 per find, then is spent.
    const holder = actor.isHero ? actor.ref : null;
    const bonusUnits = holder && holder.craftBonus !== undefined ? Math.max(0, num(holder.craftBonus, 0)) / 5 : 0;
    if (holder && holder.craftBonus !== undefined) delete holder.craftBonus;
    const q = Math.max(0, int(actor.talent, 60) / 100 + 0.05 * ((rank || int(actor.realmTier, 1)) - 4) + 0.05 * bonusUnits);
    const quality = rollForgeQuality(rng, q);
    if (quality === 'fail' || !register) continue;
    const pool = quality === 'legendary' ? LEGENDARY_WEAPON_IDS : FORGE_WEAPON_IDS;
    const itemId = pool[rng.nextInt(0, pool.length - 1)];
    const masterSeal = rank >= 5 || (quality === 'masterwork' && int(actor.realmTier, 0) >= 4);
    const artifact = register(state, {
      npcId: actor.id,
      npcNameVi: actor.nameVi,
      itemId,
      qualityCode: quality,
      masterSeal,
      cityId: actor.cityId,
      dayIndex: day,
    });
    if (!artifact) continue;
    result.forged += 1;
    if (quality === 'masterwork' || quality === 'legendary') {
      recordNpcLifeEvent(state, actor.id, {
        code: 'npc.life.forge_masterwork',
        dayIndex: day,
        cityId: actor.cityId,
        params: { itemId, item: findItem(itemId)?.nameVi ?? '', quality, seal: masterSeal ? 1 : 0 },
        tag: 'craft',
      });
    }
  }
}

// ---------------------------------------------------------------------------
// C. High-tier NPC alchemy
// ---------------------------------------------------------------------------

function isBreakthroughReady(actor, record) {
  const tier = int(actor.realmTier, 0);
  if (tier >= 5) return false;
  if (actor.isHero) return int(record?.exp, 0) >= HERO_BREAKTHROUGH_READY_EXP;
  return int(actor.ref?.subStage, 0) >= 3;
}

/** Breakthrough pill that matches the next realm (26 -> tier 3, 27 -> tier 4). */
function breakthroughPillFor(actor) {
  const next = int(actor.realmTier, 0) + 1;
  return BREAKTHROUGH_PILL_IDS.find((id) => int(findItem(id)?.breakthroughTier, 0) === next) ?? null;
}

/** Units of `itemId` the holder keeps for itself; anything above is surplus for consignment. */
function selfNeed(actor, record, itemId) {
  if (BREAKTHROUGH_PILL_IDS.includes(itemId)) return breakthroughPillFor(actor) === itemId ? 1 : 0;
  if (int(record?.pillsTaken, 0) >= MAX_LONGEVITY_PILLS) return 0;
  const best = [...LONGEVITY_PILL_IDS].reverse().find((id) => pillCountOf(record, id) > 0);
  return best === itemId ? 1 : 0;
}

function brewFor(state, world, rng, day, actor, result) {
  if (actor.stage === 'youth' || actor.stage === 'passed') return;
  if (countGlobalNpcPills(state) >= MAX_GLOBAL_NPC_PILLS) return;
  if (rng.next() >= BREW_CHANCE) return;
  const existing = pillRecordOf(world, actor, false);
  const tier = int(actor.realmTier, 0);
  const options = NPC_PILL_IDS.filter((id) => tier >= PILL_MIN_REALM[id] + 1 && pillCountOf(existing, id) < MAX_PILLS_PER_NPC_TYPE);
  if (!options.length) return;
  const itemId = options[rng.nextInt(0, options.length - 1)];
  const record = pillRecordOf(world, actor, true);
  if (!record) return;
  adjustPills(record, itemId, 1);
  result.brewed += 1;
  recordNpcLifeEvent(state, actor.id, {
    code: 'npc.life.elixir',
    dayIndex: day,
    cityId: actor.cityId,
    params: { itemId, item: findItem(itemId)?.nameVi ?? '' },
    tag: 'craft',
  });
}

function consumeFor(actor, record, year, result) {
  if (!record || !isObj(record.pills)) return;
  if (actor.stage === 'twilight') {
    const id = [...LONGEVITY_PILL_IDS].reverse().find((pid) => pillCountOf(record, pid) > 0);
    if (id != null && applyPillBoost(record, findItem(id), year).applied) {
      adjustPills(record, id, -1);
      result.consumed += 1;
    }
  }
  if (isBreakthroughReady(actor, record)) {
    const id = breakthroughPillFor(actor);
    if (id != null && pillCountOf(record, id) > 0 && applyPillBoost(record, id, year).applied) {
      adjustPills(record, id, -1);
      result.consumed += 1;
    }
  }
}

function aidAlliesFor(state, world, day, year, actor, record, actors, result) {
  if (!record || !isObj(record.pills)) return;
  const factionAllies = actors.filter((ally) => ally.id !== actor.id && ally.alive
    && int(ally.factionId, 0) === int(actor.factionId, 0));
  const byId = new Map(factionAllies.map((ally) => [ally.id, ally]));
  const ordered = [];
  const add = (id) => { const ally = byId.get(int(id, 0)); if (ally && !ordered.includes(ally)) ordered.push(ally); };
  add(actor.ref?.mateId);
  add(actor.ref?.mentorId);
  const roster = world.sectRosters?.[String(int(actor.factionId, 0))];
  add(Array.isArray(roster?.leader) ? roster.leader[0] : roster?.leader);
  add(Array.isArray(roster?.elder) ? roster.elder[0] : roster?.elder);
  for (const ally of factionAllies) add(ally.id);

  for (const ally of ordered) {
    const allyRef = ally.ref;
    if (!allyRef) continue;
    if (int(allyRef.daoWoundYears, 0) > 0) {
      const id = NPC_PILL_IDS.find((pid) => pillCountOf(record, pid) > 0);
      if (id != null) {
        delete allyRef.daoWoundYears;
        adjustPills(record, id, -1);
        result.healed += 1;
        recordNpcLifeEvent(state, ally.id, { code: 'npc.life.healed_by', dayIndex: day,
          cityId: ally.cityId, params: { healer: actor.nameVi }, tag: 'healed_by' });
      }
    }

    for (const id of LONGEVITY_PILL_IDS) {
      if (ally.stage !== 'twilight' || pillCountOf(record, id) - selfNeed(actor, record, id) <= 0) continue;
      if (!applyPillBoost(allyRef, findItem(id), year).applied) continue;
      adjustPills(record, id, -1);
      result.gifted += 1;
      recordNpcLifeEvent(state, ally.id, { code: 'npc.life.gifted_pill', dayIndex: day,
        cityId: ally.cityId, params: { healer: actor.nameVi, item: findItem(id)?.nameVi ?? '' }, tag: 'gifted_pill' });
      break;
    }

    if (isBreakthroughReady(ally, allyRef)) {
      const id = breakthroughPillFor(ally);
      if (id != null && pillCountOf(record, id) - selfNeed(actor, record, id) > 0
        && applyPillBoost(allyRef, id, year).applied) {
        adjustPills(record, id, -1);
        result.gifted += 1;
        recordNpcLifeEvent(state, ally.id, { code: 'npc.life.gifted_pill', dayIndex: day,
          cityId: ally.cityId, params: { healer: actor.nameVi, item: findItem(id)?.nameVi ?? '' }, tag: 'gifted_pill' });
      }
    }
  }
}

function consignFor(world, day, actor, record, result) {
  if (!record || !isObj(record.pills)) return;
  for (const itemId of NPC_PILL_IDS) {
    const queued = Array.isArray(world.npcConsignments) ? world.npcConsignments.length : 0;
    if (queued >= MAX_NPC_CONSIGNMENTS) return;
    if (pillCountOf(record, itemId) - selfNeed(actor, record, itemId) <= 0) continue;
    const item = findItem(itemId);
    const basePrice = Math.max(1, int(item?.basePrice ?? item?.price, 1));
    if (!Array.isArray(world.npcConsignments)) world.npcConsignments = [];
    world.npcConsignments.push({
      id: `npcc-${day}-${actor.id}-${itemId}-${queued}`,
      kind: 'pill',
      itemId,
      qty: 1,
      sellerId: actor.id,
      sellerNameVi: actor.nameVi,
      sellerIsHero: Boolean(actor.isHero),
      makerNpcId: actor.id,
      makerNameVi: actor.nameVi,
      cityId: int(actor.cityId, 0),
      basePrice,
      reservePrice: Math.ceil(basePrice * 1.3),
      dayIndex: day,
    });
    adjustPills(record, itemId, -1);
    result.consigned += 1;
  }
}

function runAlchemy(state, world, rng, day, year, actors, result) {
  for (const actor of actors) if (actor.daoPath === 'alchemy') brewFor(state, world, rng, day, actor, result);
  // Self-consumption and consignment apply to every living holder (e.g. pills kept after a path change).
  for (const actor of actors) {
    const record = pillRecordOf(world, actor, false);
    if (!record || !isObj(record.pills)) continue;
    consumeFor(actor, record, year, result);
    if (actor.daoPath === 'alchemy' || sumPills(record) > 0) aidAlliesFor(state, world, day, year, actor, record, actors, result);
    consignFor(world, day, actor, record, result);
  }
}

// ---------------------------------------------------------------------------
// Public yearly pass
// ---------------------------------------------------------------------------

function campaignSeedOf(state, world) {
  if (world.populationSeed != null && Number.isFinite(Number(world.populationSeed))) return Number(world.populationSeed) >>> 0;
  const id = state?.meta?.campaignId;
  return id != null && id !== '' ? fnv1a(String(id)) >>> 0 : 1840502;
}

/**
 * Yearly NPC craft pass (no-op when `worldSim.lastCraftYear === year`): artifact fame drift,
 * NPC forging, high-tier alchemy, pill self-consumption, and surplus consignment.
 * Returns `{ year, reconciled, forged, brewed, consumed, consigned }`.
 */
export function reconcileNpcCrafting(state, dayIndex) {
  const day = Math.max(0, int(dayIndex, int(state?.clock?.dayIndex, 0)));
  const year = Math.floor(day / DAYS_PER_YEAR);
  const result = { year, reconciled: false, forged: 0, brewed: 0, consumed: 0, consigned: 0, healed: 0, gifted: 0 };
  const world = state?.worldSim;
  if (!isObj(world) || world.lastCraftYear === year) return result;
  world.lastCraftYear = year;
  result.reconciled = true;

  const rng = createRng(mixSeed(campaignSeedOf(state, world), CRAFT_SEED_SALT, year));
  const actors = listWorldActors(state, day).filter((a) => a.alive);
  const livingById = new Map(actors.map((a) => [a.id, a]));
  purgeDeadPills(world, new Set(livingById.keys()));

  driftArtifactFame(state, world, rng, day, livingById);
  forgeArtifacts(state, world, rng, day, actors, result);
  runAlchemy(state, world, rng, day, year, actors, result);
  return result;
}
