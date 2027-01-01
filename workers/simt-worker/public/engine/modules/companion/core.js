/**
 * Dao Companion (Đạo lữ) 2.0 core schema.
 *
 * Pure ES2022, browser-safe, zero Node APIs. Save shape lives under `worldSim.lineage`:
 *   bonds:       [{ npcId, nameVi, role: 'primary'|'secondary', bondedDay, lastSeenDay, graceYears,
 *                   lifespanBonus, pinned, tokenInstanceId, firstCityGuess?, passedDay }]
 *   keepsakes:   [{ npcId, nameVi, kind: 'weapon'|'skill'|'letter', ref, day }]   (cap MAX_KEEPSAKES)
 *   formerBonds: [{ npcId, nameVi, years, reason: 'passed'|'inheritance', endDay, passedDay }] (cap MAX_FORMER_BONDS)
 * Legacy `spouseNpcId`/`spouseNameVi`/`marriedDay` stay as a mirror of the primary bond (see `syncPrimary`).
 */
import { logChronicle, pushBounded } from '../../core/state-utils.js';
import { ensureCultivationState } from '../../core/state.js';
import { findCity } from '../../core/world-data.js';
import { DAYS_PER_YEAR, REALM_LIFESPAN_MAX, getLifespanPressure } from '../../core/time-balance.js';
import { findHero, getNpcPersona, getNpcRelations } from '../character-data.js';
import { ensureProvenanceState, setLegendStatus } from '../gear-provenance.js';
import { addBagItem, pushWorldFeed } from '../npc-interactions/shared.js';
import { fnv1a, getNpcLifeChronicle, heroAgeAtCampaignStart, heroRealmTier, recordNpcLifeEvent } from './life-log.js';

export { fnv1a, heroRealmTier };

export const MAX_COMPANIONS = 3;
export const MAX_KEEPSAKES = 6;
export const MAX_FORMER_BONDS = 3;
export const COMPANION_GRACE_YEARS = 30;

/** Unbonded hero NPCs never age past this share of their span (they cannot die of old age). */
export const UNBONDED_MIN_REMAINING_RATIO = 0.15;
export const PASSING_HEART_DEMON = 15;
export const PASSING_HEART_DEMON_UNSEEN = 25;
export const PASSING_HEART_DEMON_RECENT = 8;
export const UNSEEN_LONG_DAYS = 360;
export const MET_RECENT_DAYS = 30;

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const int = (v, fallback = 0) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? n : fallback;
};

/** Deterministic per-campaign seed; never touches `state.rngState`. */
export function campaignSeedOf(state) {
  const meta = state?.meta ?? {};
  return fnv1a(String(meta.seed ?? meta.campaignId ?? meta.createdUtc ?? 'simt'));
}

function dayNowOf(state) {
  return Math.max(0, int(state?.clock?.dayIndex, 0));
}

function lineageOf(state) {
  const lineage = state?.worldSim?.lineage;
  return isObj(lineage) ? lineage : null;
}

/**
 * Lazily initialize companion arrays on `worldSim.lineage`. Migrates a legacy `spouseNpcId` into
 * `bonds[0]` (flagged `firstCityGuess` because older saves never recorded where the bond formed).
 * Returns the lineage object, or null when the save has no lineage (e.g. mid-rebirth).
 */
export function ensureCompanionState(state) {
  const lineage = ensureCompanionArrays(state);
  if (!lineage) return null;
  // Legacy saves (and callers that still write `spouseNpcId` directly) get their spouse adopted as primary.
  const legacy = legacySpouseBond(state, lineage, lineage.bonds);
  if (legacy) {
    for (const b of lineage.bonds) if (b.passedDay == null) b.role = 'secondary';
    lineage.bonds.unshift(legacy);
  }
  return lineage;
}

/** Array initialization only (no legacy adoption), so `syncPrimary` can clear a departed spouse. */
function ensureCompanionArrays(state) {
  const lineage = lineageOf(state);
  if (!lineage) return null;
  lineage.bonds = normalizeBondList(lineage.bonds, state);
  if (!Array.isArray(lineage.keepsakes)) lineage.keepsakes = [];
  if (!Array.isArray(lineage.formerBonds)) lineage.formerBonds = [];
  if (!Array.isArray(lineage.heirs)) lineage.heirs = [];
  return lineage;
}

export function makeBond({ npcId, nameVi = '', role = 'secondary', bondedDay = 0, firstCityGuess = false } = {}) {
  const bond = {
    npcId: int(npcId, 0),
    nameVi: String(nameVi || ''),
    role: role === 'primary' ? 'primary' : 'secondary',
    bondedDay: int(bondedDay, 0),
    lastSeenDay: int(bondedDay, 0),
    graceYears: COMPANION_GRACE_YEARS,
    lifespanBonus: 0,
    pinned: false,
    tokenInstanceId: null,
    passedDay: null,
  };
  if (firstCityGuess) bond.firstCityGuess = true;
  return bond;
}

/**
 * Non-mutating view of the bond lists (synthesizes the legacy spouse when `bonds` is absent).
 * Read paths (profile, lifespan, letters) use this so they never touch the save.
 */
export function readCompanionView(state) {
  const lineage = lineageOf(state);
  if (!lineage) return { bonds: [], keepsakes: [], formerBonds: [] };
  let bonds = normalizeBondList(lineage.bonds, state);
  const legacy = legacySpouseBond(state, lineage, bonds);
  if (legacy) bonds = [legacy, ...bonds.map((b) => (b.passedDay == null ? { ...b, role: 'secondary' } : b))];
  return {
    bonds,
    keepsakes: Array.isArray(lineage.keepsakes) ? lineage.keepsakes.filter(isObj) : [],
    formerBonds: Array.isArray(lineage.formerBonds) ? lineage.formerBonds.filter(isObj) : [],
  };
}

/**
 * Canonical bond list is an array. A keyed-object map (`{ [npcId]: {...} }`) is converted without data
 * loss: each entry keeps its fields, gains `npcId` from its key, and missing defaults from `makeBond`.
 */
function normalizeBondList(raw, state) {
  if (Array.isArray(raw)) return raw.filter(isObj);
  if (!isObj(raw)) return [];
  return Object.entries(raw)
    .filter(([key, v]) => isObj(v) && int(v.npcId ?? key, 0) > 0)
    .map(([key, v]) => {
      const npcId = int(v.npcId ?? key, 0);
      const base = makeBond({ npcId, nameVi: findHero(npcId)?.nameVi || '', bondedDay: v.bondedDay ?? dayNowOf(state) });
      return { ...base, ...v, npcId, role: v.role === 'primary' || v.primary === true ? 'primary' : 'secondary' };
    });
}

/** A bond synthesized from legacy `spouseNpcId` when no live bond matches it yet, else null. Pure. */
function legacySpouseBond(state, lineage, bonds) {
  const legacyId = int(lineage?.spouseNpcId, 0);
  if (legacyId <= 0) return null;
  if (bonds.some((b) => int(b.npcId) === legacyId && b.passedDay == null)) return null;
  return makeBond({
    npcId: legacyId,
    nameVi: findHero(legacyId)?.nameVi || lineage.spouseNameVi || '',
    role: 'primary',
    bondedDay: lineage.marriedDay == null ? dayNowOf(state) : int(lineage.marriedDay, 0),
    firstCityGuess: true,
  });
}

/** Bonds still alive, primary first. Non-mutating. */
export function activeBonds(state) {
  return readCompanionView(state).bonds
    .filter((b) => b.passedDay == null)
    .sort((a, b) => Number(b.role === 'primary') - Number(a.role === 'primary'));
}

export function findBond(state, npcId) {
  const id = int(npcId, 0);
  return activeBonds(state).find((b) => int(b.npcId) === id) ?? null;
}

export function findFormerBond(state, npcId) {
  const id = int(npcId, 0);
  const list = readCompanionView(state).formerBonds;
  for (let i = list.length - 1; i >= 0; i -= 1) if (int(list[i].npcId) === id) return list[i];
  return null;
}

/**
 * Mirror the primary bond into the legacy single-spouse fields and recompute `legacyBonus`
 * (+3 primary, +1 per secondary, +1 per heir as before). Promotes the oldest secondary when
 * the primary seat is empty.
 */
export function syncPrimary(state) {
  const lineage = ensureCompanionArrays(state);
  if (!lineage) return null;
  const alive = lineage.bonds.filter((b) => b.passedDay == null);
  let primary = alive.find((b) => b.role === 'primary') ?? null;
  if (!primary && alive.length > 0) {
    primary = [...alive].sort((a, b) => int(a.bondedDay) - int(b.bondedDay))[0];
    primary.role = 'primary';
  }
  for (const b of alive) if (b !== primary) b.role = 'secondary';
  lineage.spouseNpcId = primary ? primary.npcId : null;
  lineage.spouseNameVi = primary ? (findHero(primary.npcId)?.nameVi || primary.nameVi || '') : '';
  lineage.marriedDay = primary ? primary.bondedDay : null;
  const secondaries = alive.length - (primary ? 1 : 0);
  lineage.legacyBonus = (primary ? 3 : 0) + secondaries + lineage.heirs.length;
  // Idempotent: the life log dedups on (code, dayIndex), so every sync safely re-asserts the bond milestone.
  for (const b of alive) recordBondMilestone(state, b);
  return primary;
}

function playerNameOf(state) {
  return String(state?.player?.name || 'Đạo hữu');
}

/** Stamp the `kết duyên` milestone onto the companion's life chronicle. */
function recordBondMilestone(state, bond) {
  const hero = findHero(bond?.npcId);
  if (!hero) return;
  recordNpcLifeEvent(state, hero.id, {
    dayIndex: int(bond.bondedDay, dayNowOf(state)),
    code: 'npc.life.bond',
    params: { player: playerNameOf(state) },
    cityId: npcCityId(state, hero),
    tag: 'bond',
  });
}

/**
 * Deterministic NPC lifespan. No mutation. Age = seeded share of the base span + years elapsed since
 * the campaign start. Unbonded NPCs are soft-clamped to keep >= 15% remaining.
 */
export function npcLifespan(state, npcId) {
  const hero = findHero(npcId);
  const id = int(hero?.id ?? npcId, 0);
  const tier = heroRealmTier(hero);
  const baseMax = REALM_LIFESPAN_MAX[tier] ?? REALM_LIFESPAN_MAX[0];
  const bond = findBond(state, id);
  const former = bond ? null : findFormerBond(state, id);
  const st = state?.worldSim?.npcStates?.[id] ?? state?.worldSim?.npcStates?.[String(id)] ?? null;
  const hasPassed = former?.passedDay != null || st?.alive === false;
  const isBonded = Boolean(bond);
  const lifespanBonus = Math.max(0, int(bond?.lifespanBonus, 0)) + Math.max(0, int(st?.lifespanBonus, 0));
  const graceYears = isBonded ? Math.max(0, int(bond?.graceYears, COMPANION_GRACE_YEARS))
    : hasPassed ? COMPANION_GRACE_YEARS : 0;
  const maxYears = baseMax + lifespanBonus + graceYears;
  const dayIndex = dayNowOf(state);
  const startDay = int(state?.clock?.startDayIndex, dayIndex);
  const elapsedYears = Math.max(0, dayIndex - startDay) / DAYS_PER_YEAR;
  let ageYears = hasPassed ? maxYears : heroAgeAtCampaignStart(hero ?? { id }) + elapsedYears;
  let clamped = false;
  if (!isBonded && !hasPassed) {
    const ceiling = maxYears * (1 - UNBONDED_MIN_REMAINING_RATIO);
    if (ageYears > ceiling) { ageYears = ceiling; clamped = true; }
  }
  const pressure = getLifespanPressure({ maxYears, ageYears: Math.floor(ageYears) });
  return { ...pressure, npcId: id, tier, baseMaxYears: baseMax, graceYears, lifespanBonus, isBonded, clamped };
}

function npcCityId(state, hero) {
  const stored = int(state?.worldSim?.npcLocations?.[hero?.id], 0);
  if (stored > 0 && findCity(stored)) return stored;
  return int(hero?.cityId, 1) || 1;
}

/** Last day the player and this companion were together (bond bookkeeping or a chat). */
export function lastSeenDayOf(state, bond) {
  const chat = int(state?.social?.lastChatDay?.[bond?.npcId], -1);
  return Math.max(int(bond?.lastSeenDay, int(bond?.bondedDay, 0)), chat);
}

/** Structured DTO for the companion profile UI. Read-only. */
export function getCompanionProfile(state, npcId) {
  const hero = findHero(npcId);
  if (!hero) return null;
  const bond = findBond(state, hero.id);
  const former = bond ? null : findFormerBond(state, hero.id);
  const persona = getNpcPersona(hero.id);
  const rel = getNpcRelations(hero.id);
  const lifespan = npcLifespan(state, hero.id);
  const dayIndex = dayNowOf(state);
  const cityId = npcCityId(state, hero);
  const together = cityId === int(state?.player?.currentCityId, 0);
  const lastSeen = bond ? lastSeenDayOf(state, bond) : null;
  const daysApart = lastSeen == null ? null : Math.max(0, dayIndex - lastSeen);
  const gp = state?.player?.gearProvenance;
  const wielded = Array.isArray(gp?.npcWielded) ? gp.npcWielded.find((x) => int(x?.npcId) === hero.id) : null;
  const wieldedLegend = wielded && Array.isArray(gp?.legends) ? gp.legends.find((x) => x.instanceId === wielded.instanceId) : null;
  const affinity = int(state?.social?.affinity?.[hero.id], 0);
  const favor = int(state?.social?.favors?.[hero.id], 0);
  const bondsCount = activeBonds(state).length;
  const passed = former?.passedDay != null;
  const presenceStatus = passed ? 'passed' : together ? 'together' : (daysApart != null && daysApart >= UNSEEN_LONG_DAYS ? 'long_apart' : 'apart');
  const quickActions = [];
  if (!passed) {
    quickActions.push({ id: `chat:${hero.id}`, labelKey: 'companion.action.chat' });
    quickActions.push({ id: `gift:${hero.id}`, labelKey: 'companion.action.gift' });
    if (bond) quickActions.push({ id: `companion_letter:${hero.id}`, labelKey: 'companion.action.letter' });
    if (!bond && bondsCount < MAX_COMPANIONS) quickActions.push({ id: `marry:${hero.id}`, labelKey: 'companion.action.bond' });
  }
  if (bond) {
    if (bond.role !== 'primary') quickActions.push({ id: `companion:set_primary:${hero.id}`, labelKey: 'companion.action.set_primary' });
    quickActions.push({ id: `companion:pin:${hero.id}`, labelKey: bond.pinned ? 'companion.action.unpin' : 'companion.action.pin' });
    if (together) quickActions.push({ id: `companion:dual_cultivate:${hero.id}`, labelKey: 'companion.action.dual_cultivate' });
    quickActions.push({ id: `companion:remote_letter:${hero.id}`, labelKey: 'companion.action.remote_letter' });
  } else if (passed) {
    quickActions.push({ id: `companion:memorial:${hero.id}`, labelKey: 'companion.action.memorial' });
  }
  return {
    header: {
      npcId: hero.id,
      code: hero.code,
      nameVi: hero.nameVi,
      aliasVi: hero.aliasVi,
      titleVi: hero.titleVi,
      gender: hero.gender ?? null,
      role: bond?.role ?? null,
    },
    profile: {
      realmNameVi: hero.realmNameVi,
      tier: lifespan.tier,
      element: hero.element,
      persona: persona.code,
      personaLabelVi: persona.labelVi,
      bioVi: hero.bioVi,
      cityId,
      cityNameVi: findCity(cityId)?.nameVi ?? '',
      bondedDay: bond?.bondedDay ?? null,
      bondYears: bond ? Math.floor(Math.max(0, dayIndex - int(bond.bondedDay)) / DAYS_PER_YEAR) : (former?.years ?? null),
      passedDay: former?.passedDay ?? null,
    },
    relations: { affinity, favor, allyIds: rel.allyIds, rivalIds: rel.rivalIds },
    inventory: {
      wieldedInstanceId: wielded?.instanceId ?? null,
      wieldedNameVi: wieldedLegend ? (wieldedLegend.customName || wieldedLegend.itemNameVi) : null,
      tokenInstanceId: bond?.tokenInstanceId ?? null,
      signatureSkillCode: hero.skillCode ?? null,
      signatureSkillNameVi: hero.skillNameVi ?? null,
    },
    quickActions,
    presenceStatus,
    lifespan,
    lifeChronicle: getNpcLifeChronicle(state, hero.id),
    bondsCount,
    isBonded: Boolean(bond),
    isPrimary: bond?.role === 'primary',
    pinned: Boolean(bond?.pinned),
  };
}

function pushKeepsake(lineage, entry) {
  pushBounded(lineage.keepsakes, entry, MAX_KEEPSAKES);
}

/** Return an NPC-wielded legend weapon to the player's bag, keeping its provenance record. */
function reclaimWieldedWeapon(state, npcId) {
  const gp = ensureProvenanceState(state);
  const held = gp.npcWielded.find((x) => int(x?.npcId) === int(npcId));
  if (!held) return null;
  const legend = gp.legends.find((x) => x.instanceId === held.instanceId);
  if (!legend || !Number.isFinite(Number(legend.itemId))) return null;
  gp.npcWielded = gp.npcWielded.filter((x) => x !== held);
  const record = {
    ...legend,
    status: 'bag',
    wielderNpcId: null,
    wielderNameVi: null,
    history: [...(Array.isArray(legend.history) ? legend.history : []),
      { dayIndex: dayNowOf(state), kind: 'keepsake', summary: `Di vật của ${held.npcNameVi || 'đạo lữ'} trở về` }].slice(-12),
  };
  delete record.slotKey;
  const key = String(Number(record.itemId));
  if (!Array.isArray(gp.bagQueue[key])) gp.bagQueue[key] = [];
  gp.bagQueue[key].push(record);
  setLegendStatus(state, held.instanceId, 'bag');
  addBagItem(state, int(state?.player?.currentCityId, 1) || 1, Number(record.itemId), 1);
  return { instanceId: held.instanceId, itemId: Number(record.itemId), nameVi: record.customName || record.itemNameVi };
}

function unlockSignatureSkill(state, hero) {
  if (!hero?.skillCode) return false;
  if (!isObj(state.social)) return false;
  if (!Array.isArray(state.social.learnedSkills)) state.social.learnedSkills = [];
  if (state.social.learnedSkills.some((s) => s?.code === hero.skillCode)) return false;
  state.social.learnedSkills.push({
    code: hero.skillCode,
    nameVi: hero.skillNameVi,
    descVi: hero.skillDescVi,
    teacherId: hero.id,
    teacherNameVi: hero.nameVi,
    learnedDay: dayNowOf(state),
  });
  return true;
}

/**
 * A bonded companion reaches the end of their span. Sets `passedDay`, moves the bond to
 * `formerBonds`, records keepsakes, raises heart demon and logs an epic chronicle/world-feed entry.
 */
export function companionPassing(state, npcId) {
  const lineage = ensureCompanionState(state);
  if (!lineage) return null;
  const bond = lineage.bonds.find((b) => int(b.npcId) === int(npcId) && b.passedDay == null);
  if (!bond) return null;
  const hero = findHero(bond.npcId);
  const nameVi = hero?.nameVi || bond.nameVi || 'Đạo lữ';
  const dayIndex = dayNowOf(state);
  const lastSeen = lastSeenDayOf(state, bond);
  const daysApart = Math.max(0, dayIndex - lastSeen);
  bond.passedDay = dayIndex;

  const keepsakes = [];
  const weapon = reclaimWieldedWeapon(state, bond.npcId);
  if (weapon) {
    const k = { npcId: bond.npcId, nameVi, kind: 'weapon', ref: weapon.instanceId, day: dayIndex };
    pushKeepsake(lineage, k);
    keepsakes.push(k);
  }
  if (unlockSignatureSkill(state, hero)) {
    const k = { npcId: bond.npcId, nameVi, kind: 'skill', ref: hero.skillCode, day: dayIndex };
    pushKeepsake(lineage, k);
    keepsakes.push(k);
  }
  const letter = { npcId: bond.npcId, nameVi, kind: 'letter', ref: `posthumous:${bond.npcId}`, day: dayIndex };
  pushKeepsake(lineage, letter);
  keepsakes.push(letter);

  const c = ensureCultivationState(state);
  const demonGain = daysApart >= UNSEEN_LONG_DAYS ? PASSING_HEART_DEMON_UNSEEN
    : daysApart <= MET_RECENT_DAYS ? PASSING_HEART_DEMON_RECENT
      : PASSING_HEART_DEMON;
  c.heartDemon = Math.max(0, Math.min(100, int(c.heartDemon, 0) + demonGain));

  const years = Math.floor(Math.max(0, dayIndex - int(bond.bondedDay)) / DAYS_PER_YEAR);
  lineage.bonds = lineage.bonds.filter((b) => b !== bond);
  pushBounded(lineage.formerBonds, {
    npcId: bond.npcId, nameVi, years, reason: 'passed', endDay: dayIndex, passedDay: dayIndex,
    bondedDay: bond.bondedDay, tokenInstanceId: bond.tokenInstanceId ?? null,
  }, MAX_FORMER_BONDS);
  syncPrimary(state);

  const passCityId = npcCityId(state, hero);
  if (hero) {
    for (const k of keepsakes) {
      const ref = k.kind === 'weapon' ? (weapon?.nameVi ?? '') : k.kind === 'skill' ? (hero.skillNameVi ?? '') : '';
      recordNpcLifeEvent(state, hero.id, { dayIndex, code: `npc.life.keepsake.${k.kind}`, params: { ref }, cityId: passCityId, tag: 'keepsake' });
    }
    recordNpcLifeEvent(state, hero.id, {
      dayIndex, code: 'npc.life.passing', params: { years, player: playerNameOf(state) }, cityId: passCityId, tag: 'passing',
    });
  }

  const title = `Đạo lữ ${nameVi} tọa hóa`;
  const narrative = `${nameVi} thọ nguyên đã tận, nhắm mắt sau ${years} năm kết duyên. Để lại ${keepsakes.length} di vật và một phong thư cuối. Tâm ma +${demonGain}.`;
  logChronicle(state, title, narrative);
  pushWorldFeed(state, {
    kind: 'companion_passing',
    cityId: passCityId,
    npcId: bond.npcId,
    titleVi: title,
    bodyVi: narrative,
    tone: 'epic',
  });
  return { npcId: bond.npcId, nameVi, years, demonGain, keepsakes };
}

/**
 * Day-advance hook. Refreshes `lastSeenDay` for co-located companions, then triggers passing for
 * any bonded companion whose age reached the (grace-extended) span. Safe on saves without lineage.
 */
export function tickCompanionLifespans(state, dayIndex = dayNowOf(state)) {
  const lineage = ensureCompanionState(state);
  if (!lineage || lineage.bonds.length === 0) return [];
  const today = int(dayIndex, dayNowOf(state));
  const playerCity = int(state?.player?.currentCityId, 0);
  const passed = [];
  for (const bond of [...lineage.bonds]) {
    if (bond.passedDay != null) continue;
    const hero = findHero(bond.npcId);
    if (hero && npcCityId(state, hero) === playerCity) bond.lastSeenDay = Math.max(int(bond.lastSeenDay), today);
    const life = npcLifespan(state, bond.npcId);
    if (life.ageYears >= life.maxYears) {
      const res = companionPassing(state, bond.npcId);
      if (res) passed.push(res);
    }
  }
  return passed;
}

function bondSnapshot(state, bond) {
  const hero = findHero(bond?.npcId);
  const years = Math.floor(Math.max(0, dayNowOf(state) - int(bond?.bondedDay)) / DAYS_PER_YEAR);
  return { npcId: int(bond?.npcId), nameVi: hero?.nameVi || bond?.nameVi || '', years };
}

/** Before `lineage` is wiped on rebirth: stamp the primary bond onto the newest past-life record. */
export function recordBondOnRebirth(state) {
  const bonds = activeBonds(state);
  const lineage = lineageOf(state);
  const chosen = bonds[0] ?? (lineage?.formerBonds?.length ? lineage.formerBonds[lineage.formerBonds.length - 1] : null);
  if (!chosen) return null;
  // Active bonds carry no `reason`; archived ones already froze their `years`.
  const snap = chosen.reason == null
    ? bondSnapshot(state, chosen)
    : { npcId: int(chosen.npcId), nameVi: chosen.nameVi || '', years: int(chosen.years) };
  const lives = state?.reincarnation?.pastLives;
  if (Array.isArray(lives) && lives.length > 0 && isObj(lives[lives.length - 1])) {
    lives[lives.length - 1].bond = snap;
  }
  return snap;
}

/** Before the spouse is cleared on inheritance: move every active bond into `formerBonds`. */
export function archiveBondsOnInheritance(state) {
  const lineage = ensureCompanionState(state);
  if (!lineage) return [];
  const dayIndex = dayNowOf(state);
  const archived = [];
  for (const bond of lineage.bonds.filter((b) => b.passedDay == null)) {
    const snap = bondSnapshot(state, bond);
    const entry = { ...snap, reason: 'inheritance', endDay: dayIndex, passedDay: null, bondedDay: bond.bondedDay };
    pushBounded(lineage.formerBonds, entry, MAX_FORMER_BONDS);
    archived.push(entry);
  }
  lineage.bonds = [];
  syncPrimary(state);
  return archived;
}

/** Longest active bond in whole years (used by the `bach_dau` life achievement). */
export function longestBondYears(state) {
  const dayIndex = dayNowOf(state);
  const lineage = lineageOf(state);
  let best = 0;
  for (const b of Array.isArray(lineage?.bonds) ? lineage.bonds : []) {
    if (!isObj(b)) continue;
    const end = b.passedDay == null ? dayIndex : int(b.passedDay);
    best = Math.max(best, Math.floor(Math.max(0, end - int(b.bondedDay)) / DAYS_PER_YEAR));
  }
  for (const b of Array.isArray(lineage?.formerBonds) ? lineage.formerBonds : []) best = Math.max(best, int(b?.years));
  if (!Array.isArray(lineage?.bonds) && int(lineage?.spouseNpcId) > 0 && lineage?.marriedDay != null) {
    best = Math.max(best, Math.floor(Math.max(0, dayIndex - int(lineage.marriedDay)) / DAYS_PER_YEAR));
  }
  return best;
}

/**
 * Non-mutating player lifespan estimate (mirrors `getEffectiveLifespan` without its lazy-init side
 * effects) so letters stay pure.
 */
export function readPlayerLifespan(state) {
  const c = isObj(state?.cultivation) ? state.cultivation : {};
  const tier = Math.max(0, Math.min(REALM_LIFESPAN_MAX.length - 1, int(c.realmTier, 0)));
  const maxYears = Math.max(40, (REALM_LIFESPAN_MAX[tier] ?? 80)
    - Math.max(0, int(c.lifespanPenalty, 0))
    + int(state?.player?.constitutionLifespanBonus, 0)
    + Math.max(0, int(c.methodLifespanBonus, 0))
    + Math.max(0, int(c.reincarnationLifespanBonus, 0)));
  const ageYears = Math.max(12, int(c.ageYears, 22));
  return getLifespanPressure({ maxYears, ageYears });
}
