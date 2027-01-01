/**
 * NPC legacies: what happens to an NPC-wielded artifact when its wielder dies.
 *
 * - Same-world inheritance: apprentice -> child -> strongest same-faction NPC.
 * - Notable relics (fame tier >= 2) may instead be entombed as a lost relic, which can seed the
 *   `npc_legacy_tomb` quest chain, be claimed by the player, or be raided by rogue/heretic NPCs.
 * - Idempotent per 360-day year via `worldSim.lastLegacyYear`.
 * - Every random draw uses an isolated RNG; this module NEVER touches `state.rngState`.
 * - Sparse state: `worldSim.npcLegacies` is created only when the first relic is entombed.
 * - Pure ES2022, browser-safe, deterministic.
 */
import { createRng } from '../../core/rng.js';
import { DAYS_PER_YEAR } from '../../core/time-balance.js';
import { findCity } from '../../core/world-data.js';
import { findHero } from '../character-data.js';
import { findItem } from '../economy-data.js';
import { QUALITY_TIERS, ensureProvenanceState, getLegendTier } from '../gear-provenance.js';
import { fnv1a, recordNpcLifeEvent } from '../companion/life-log.js';
import { unlockClue } from '../world/quest-chains.js';
import { listWorldActors } from './npc-arcs.js';
import { mixSeed } from './npc-population.js';

export const MAX_NPC_LEGACIES = 6;
export const MAX_ACTIVE_LEGACY_CHAINS = 1;
export const RAIDER_CLAIM_CHANCE = 0.15;
export const NOTABLE_RELIC_CHANCE = 0.4;

const LEGACY_SEED_SALT = 0x1e6a;
const LEGACY_CHAIN_ID = 'npc_legacy_tomb';
/** Fame at which a relic is "notable" (legend tier 2). */
const NOTABLE_FAME = 60;
const RAIDER_ARCS = new Set(['rogue_treasure', 'heretic']);

const int = (value, fallback = 0) => {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? n : fallback;
};

const num = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const isObj = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function campaignSeedOf(state, world) {
  if (world.populationSeed != null && Number.isFinite(Number(world.populationSeed))) return Number(world.populationSeed) >>> 0;
  const id = state?.meta?.campaignId;
  return id != null && id !== '' ? fnv1a(String(id)) >>> 0 : 1840502;
}

function dynamicById(world, id) {
  return Array.isArray(world.dynamicNpcs) ? world.dynamicNpcs.find((n) => n && int(n.id, 0) === id) ?? null : null;
}

/** True when the owner is dead, pruned, or otherwise unknown. */
function isOwnerDeceased(world, ownerId) {
  if (ownerId <= 0) return true;
  const hero = findHero(ownerId);
  if (hero) {
    if (world.npcStates?.[ownerId]?.alive === false || world.npcStates?.[String(ownerId)]?.alive === false) return true;
    const bonds = world.lineage?.bonds;
    return Array.isArray(bonds) && bonds.some((b) => int(b?.npcId, 0) === ownerId && b?.passedDay != null);
  }
  const npc = dynamicById(world, ownerId);
  return !npc || !npc.alive;
}

function ownerFactionId(world, ownerId) {
  const hero = findHero(ownerId);
  if (hero) return int(hero.factionId, 0);
  return int(dynamicById(world, ownerId)?.factionId, 0);
}

/** Heir order: living apprentice -> living child -> strongest living same-faction NPC. */
function findHeir(world, ownerId) {
  const living = Array.isArray(world.dynamicNpcs) ? world.dynamicNpcs.filter((n) => n && n.alive && int(n.id, 0) !== ownerId) : [];
  const apprentice = living.find((n) => n.mentorId != null && int(n.mentorId, 0) === ownerId);
  if (apprentice) return apprentice;
  const child = living.find((n) => Array.isArray(n.parentNpcIds) && n.parentNpcIds.some((p) => int(p, 0) === ownerId));
  if (child) return child;
  const factionId = ownerFactionId(world, ownerId);
  if (factionId <= 0) return null;
  let best = null;
  for (const n of living) {
    if (int(n.factionId, 0) !== factionId) continue;
    if (!best || num(n.powerScore, 0) > num(best.powerScore, 0)) best = n;
  }
  return best;
}

function logLegacy(state, npcId, day, artifact, cityId) {
  if (!(npcId > 0)) return;
  recordNpcLifeEvent(state, npcId, {
    code: 'npc.life.legacy',
    dayIndex: day,
    cityId,
    params: { itemId: int(artifact.t, 0), weapon: artifact.l || findItem(int(artifact.t, 0))?.nameVi || '', city: findCity(cityId)?.nameVi ?? '' },
    tag: 'legacy',
  });
}

function artifactOf(world, instanceId) {
  return Array.isArray(world.npcArtifacts) ? world.npcArtifacts.find((a) => a && a.i === instanceId) ?? null : null;
}

/** Rival raiders: each relic from a previous year may be looted by a living rogue/heretic. */
function raidRelics(state, world, rng, day, year, result) {
  if (!Array.isArray(world.npcLegacies) || !world.npcLegacies.length) return;
  const raiders = listWorldActors(state, day).filter((a) => a.alive && RAIDER_ARCS.has(a.arc));
  for (const relic of [...world.npcLegacies]) {
    if (int(relic?.createdYear, year) >= year) continue;
    if (rng.next() >= RAIDER_CLAIM_CHANCE || !raiders.length) continue;
    const artifact = artifactOf(world, relic.instanceId);
    if (!artifact || artifact.st !== 'lost') continue;
    const raider = raiders[rng.nextInt(0, raiders.length - 1)];
    world.npcLegacies.splice(world.npcLegacies.indexOf(relic), 1);
    artifact.st = 'wielded';
    artifact.w = raider.id;
    artifact.wn = raider.nameVi;
    logLegacy(state, raider.id, day, artifact, int(relic.cityId, 1));
    result.raided += 1;
  }
}

function entombArtifact(world, artifact, year) {
  artifact.st = 'lost';
  if (!Array.isArray(world.npcLegacies)) world.npcLegacies = [];
  world.npcLegacies.push({
    instanceId: artifact.i,
    itemId: artifact.t,
    makerNpcId: artifact.m,
    makerNameVi: artifact.mn,
    cityId: int(artifact.c, 0) || 1,
    kind: 'tomb',
    createdYear: year,
  });
  if (world.npcLegacies.length > MAX_NPC_LEGACIES) world.npcLegacies.splice(0, world.npcLegacies.length - MAX_NPC_LEGACIES);
}

function resolveDeceasedOwners(state, world, rng, day, year, result) {
  if (!Array.isArray(world.npcArtifacts)) return;
  for (const artifact of world.npcArtifacts) {
    if (!artifact || artifact.st !== 'wielded') continue;
    const ownerId = int(artifact.w, 0);
    if (!isOwnerDeceased(world, ownerId)) continue;
    const heir = findHeir(world, ownerId);
    const cityId = int(artifact.c, 0) || 1;
    if (heir && (num(artifact.f, 0) < NOTABLE_FAME || rng.next() >= NOTABLE_RELIC_CHANCE)) {
      artifact.w = int(heir.id, 0);
      artifact.wn = String(heir.nameVi || '');
      logLegacy(state, ownerId, day, artifact, cityId);
      logLegacy(state, artifact.w, day, artifact, cityId);
      result.inherited += 1;
      continue;
    }
    entombArtifact(world, artifact, year);
    logLegacy(state, ownerId, day, artifact, cityId);
    result.entombed += 1;
  }
}

/** Drop relics whose artifact was trimmed from `npcArtifacts` or is no longer lost. */
function pruneStaleRelics(world) {
  if (!Array.isArray(world.npcLegacies)) return;
  world.npcLegacies = world.npcLegacies.filter((r) => artifactOf(world, r?.instanceId)?.st === 'lost');
}

function maybeSpawnChain(state, world, result) {
  if (!Array.isArray(world.npcLegacies) || !world.npcLegacies.length) return;
  const active = Array.isArray(world.questChains?.active) ? world.questChains.active : [];
  if (active.filter((run) => run?.chainId === LEGACY_CHAIN_ID).length >= MAX_ACTIVE_LEGACY_CHAINS) return;
  const relic = world.npcLegacies.at(-1);
  const clue = unlockClue(state, { chainId: LEGACY_CHAIN_ID, cityId: relic.cityId, titleVi: 'Cổ mộ ' + (relic.makerNameVi || 'Danh sư') });
  if (clue) result.spawnedChain = true;
}

/**
 * Yearly legacy pass (no-op when `worldSim.lastLegacyYear === year`): raids old relics, then
 * resolves artifacts of deceased wielders (inherit or entomb), then seeds the tomb quest chain.
 * Returns `{ year, reconciled, inherited, entombed, raided, spawnedChain }`.
 */
export function reconcileNpcLegacies(state, dayIndex) {
  const day = Math.max(0, int(dayIndex, int(state?.clock?.dayIndex, 0)));
  const year = Math.floor(day / DAYS_PER_YEAR);
  const result = { year, reconciled: false, inherited: 0, entombed: 0, raided: 0, spawnedChain: false };
  const world = state?.worldSim;
  if (!isObj(world) || world.lastLegacyYear === year) return result;
  world.lastLegacyYear = year;
  result.reconciled = true;

  const rng = createRng(mixSeed(campaignSeedOf(state, world), LEGACY_SEED_SALT, year));
  pruneStaleRelics(world);
  raidRelics(state, world, rng, day, year, result);
  resolveDeceasedOwners(state, world, rng, day, year, result);
  maybeSpawnChain(state, world, result);
  if (Array.isArray(world.npcLegacies) && !world.npcLegacies.length) delete world.npcLegacies;
  return result;
}

/**
 * Queues an acquired provenance record for an NPC-made artifact in the player's bag queue.
 * `creatorId: 'npc:<id>'` + `acquired: true` keep it out of the player's craft renown.
 */
export function queueAcquiredArtifactProvenance(state, artifact) {
  if (!artifact) return null;
  const gp = ensureProvenanceState(state);
  const itemId = int(artifact.t, 0);
  const quality = QUALITY_TIERS[artifact.q] ?? QUALITY_TIERS.standard;
  const maker = String(artifact.mn || 'Danh sư');
  const fameScore = Math.max(0, num(artifact.f, 0));
  const cityId = artifact.c ?? null;
  const itemNameVi = findItem(itemId)?.nameVi ?? `Vật phẩm #${itemId}`;
  const record = {
    instanceId: artifact.i,
    itemId,
    lotCode: artifact.l,
    creatorId: `npc:${artifact.m}`,
    creatorName: maker,
    masterSeal: Boolean(artifact.s),
    masterSealLabel: artifact.s ? `「${maker} · Tông Sư Ấn」` : null,
    qualityCode: quality.code,
    qualityNameVi: quality.nameVi,
    forgedCityId: cityId,
    forgedCityName: cityId != null ? findCity(cityId)?.nameVi ?? null : null,
    forgedDayIndex: int(artifact.d, 0),
    flameNameVi: null,
    customName: null,
    fameScore,
    killCount: 0,
    battleCount: 0,
    legendTier: getLegendTier(fameScore).tier,
    initialGrade: 0,
    acquired: true,
    history: [{ day: int(state?.clock?.dayIndex, 0), kind: 'acquired', text: `Thu được ${itemNameVi} do ${maker} rèn.` }],
  };
  const key = String(itemId);
  if (!Array.isArray(gp.bagQueue[key])) gp.bagQueue[key] = [];
  gp.bagQueue[key].push(record);
  gp.bagQueue[key].sort((a, b) => num(b.fameScore) - num(a.fameScore));
  return record;
}

/** Player claims an entombed relic: artifact moves to the bag with acquired provenance. */
export function claimLegacyArtifact(state, instanceId) {
  const world = state?.worldSim;
  if (!isObj(world) || !Array.isArray(world.npcLegacies)) return { ok: false };
  const idx = world.npcLegacies.findIndex((r) => r?.instanceId === instanceId);
  if (idx < 0) return { ok: false };
  const relic = world.npcLegacies[idx];
  const artifact = artifactOf(world, instanceId);
  if (!artifact || artifact.st !== 'lost') return { ok: false };
  const itemId = int(relic.itemId ?? artifact.t, 0);
  if (!(itemId > 0)) return { ok: false };

  world.npcLegacies.splice(idx, 1);
  if (!world.npcLegacies.length) delete world.npcLegacies;
  artifact.st = 'bag';
  const cityId = int(state.player?.currentCityId, 0) || int(relic.cityId, 1);
  if (!isObj(state.bag)) state.bag = {};
  if (!isObj(state.bag[cityId])) state.bag[cityId] = {};
  const bag = state.bag[cityId];
  const have = Math.max(0, int(bag[itemId] ?? bag[String(itemId)], 0));
  bag[itemId] = have + 1;
  queueAcquiredArtifactProvenance(state, artifact);
  return { ok: true, artifact };
}
