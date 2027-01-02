/**
 * Next-generation dynamic NPC population and 4-tier sect rosters.
 *
 * - Static `HERO_NPCS` keep their ids (< DYNAMIC_ID_BASE) and only pass of old age (sparse
 *   `npcStates[id].alive = false`, see reconcileHeroLifespans); dynamic NPCs
 *   (ids >= DYNAMIC_ID_BASE) are born, cultivate at Option B pace, age, and die.
 * - Every random draw uses an isolated RNG seeded from (campaignSeed, id/salt, year), so this
 *   module never advances `state.rngState` or the shared world-sim RNG.
 * - Pure ES2022, browser-safe, deterministic.
 */
import { CITIES, CONTINENTS, FACTIONS, continentOfCityId, getConnectedCityIds } from '../../core/world-data.js';
import { createRng } from '../../core/rng.js';
import { DAYS_PER_YEAR, REALM_EXP_PER_YEAR, REALM_LIFESPAN_MAX } from '../../core/time-balance.js';
import { DAO_PATHS, HERO_NPCS, findHero } from '../character-data.js';
import { cityName, currentDay, dateShort, ensureCollections, int, isCityId, pushChronicle } from './shared.js';
import { MAX_BONUS_POWER, deriveLifeStage, reconcileNpcArcs, trimLifeLog } from './npc-arcs.js';
import { heroAgeAtCampaignStart, recordNpcLifeEvent } from '../companion/life-log.js';

export const MAX_DYNAMIC_NPCS = 260;
export const MAX_SPAWNS_PER_YEAR = 18;
export const SECT_ROLE_TARGETS = Object.freeze({ leader: 1, elder: 3, inner: 4, outer: 6 });
export const SECT_ROLES = Object.freeze(['leader', 'elder', 'inner', 'outer']);
export const DYNAMIC_ID_BASE = 10001;
/** Deceased dynamic NPCs kept for lineage history; older ones are pruned. */
export const DECEASED_ARCHIVE_CAP = 24;
/** Roaming rogue cultivators (no sect) seeded at start and the soft cap kept by yearly replenishment. */
export const INITIAL_ROGUES = 44;
export const ROGUE_TARGET = 72;
/** Life-log entries kept per dynamic NPC. */
export const DYNAMIC_LIFE_LOG_CAP = 8;
export const HEIR_GRADUATION_AGE = 18;
/** Cap on missed years cultivated in one reconcile pass after a large clock jump. */
const MAX_CATCHUP_YEARS = 10;

/** Realm span (EXP between tiers) mirrors CULTIVATION_TIERS so NPCs share the Option B pace. */
const REALM_SPAN = Object.freeze([100, 200, 400, 700, 1100]);
/** Chance an NPC that filled its realm span breaks through that year (else it stalls and retries). */
const BREAKTHROUGH_CHANCE = 0.6;
/** Chance a failed breakthrough from realm tier N (index) is fatal (Thiên Kiếp); tiers < 3 never die. */
export const TRIBULATION_DEATH_CHANCE = Object.freeze([0, 0, 0, 0.08, 0.14, 0.20]);
/** Typical realm per sect role (leader Nguyên Anh … outer Luyện Khí). */
const ROLE_BASE_TIER = Object.freeze({ leader: 4, elder: 3, inner: 2, outer: 1, rogue: 1, heir: 1 });

export const NPC_NAME_POOLS = Object.freeze({
  surnames: Object.freeze([
    'Lâm', 'Tạ', 'Tiêu', 'Diệp', 'Hàn', 'Lục', 'Tô', 'Bạch', 'Vân', 'Lý', 'Triệu', 'Cố', 'Tần', 'Hoa',
    'Liễu', 'Đường', 'Sở', 'Mạc', 'Thẩm', 'Tống', 'Phương', 'Kỷ', 'Ôn', 'Nhạc',
    'Mộ Dung', 'Âu Dương', 'Thượng Quan', 'Nam Cung', 'Tư Mã', 'Công Tôn', 'Đoan Mộc', 'Hạ Hầu',
  ]),
  middle: Object.freeze({
    male: Object.freeze(['Thiên', 'Vũ', 'Chí', 'Hạo', 'Kiếm', 'Huyền', 'Minh', 'Quân', 'Trường', 'Thế', 'Khải', 'Văn']),
    female: Object.freeze(['Nguyệt', 'Tuyết', 'Ngọc', 'Thanh', 'Linh', 'Vân', 'Uyển', 'Tịnh', 'Mộng', 'Băng', 'Thủy', 'Hương']),
  }),
  given: Object.freeze({
    male: Object.freeze(['Phong', 'Hàn', 'Dật', 'Trần', 'Long', 'Khiêm', 'Trạch', 'Viễn', 'Tiêu', 'Hiên', 'Thần', 'Kỳ', 'Nhạc', 'Lăng', 'Cương', 'Duệ']),
    female: Object.freeze(['Dao', 'Nhi', 'Yên', 'Tâm', 'Hà', 'Lan', 'Sương', 'Điệp', 'Ly', 'Cầm', 'Vy', 'Hoa', 'Dung', 'Nghi', 'Thư', 'Diên']),
  }),
});

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function yearOf(dayIndex) {
  return Math.floor(Math.max(0, int(dayIndex, 0)) / DAYS_PER_YEAR);
}

/** 32-bit FNV-1a of a string. */
function hashString(text) {
  let h = 0x811c9dc5;
  const s = String(text ?? '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mixes integers into a 32-bit seed (murmur3 finalizer per part). */
export function mixSeed(...parts) {
  let h = 0x9e3779b9;
  for (const part of parts) {
    let k = (int(part, 0) >>> 0);
    k = Math.imul(k ^ (k >>> 16), 0x85ebca6b);
    k = Math.imul(k ^ (k >>> 13), 0xc2b2ae35);
    k ^= k >>> 16;
    h = Math.imul(h ^ k, 0x27d4eb2d) + 0x165667b1;
    h ^= h >>> 15;
  }
  return h >>> 0;
}

/** Stable per-campaign seed: derived once from the campaign id and stored on the world. */
function campaignSeedOf(state, world) {
  if (world.populationSeed != null && Number.isFinite(Number(world.populationSeed))) return Number(world.populationSeed) >>> 0;
  const id = state?.meta?.campaignId;
  const seed = id != null && id !== '' ? hashString(id) : 1840502;
  world.populationSeed = seed;
  return seed;
}

function pick(rng, list) {
  return list[rng.nextInt(0, list.length - 1)];
}

function pickLeastPopulatedCity(rng, candidates, world) {
  const counts = new Map();
  for (const npc of world.dynamicNpcs) {
    if (!npc.alive) continue;
    const cityId = int(npc.cityId, 0);
    counts.set(cityId, (counts.get(cityId) || 0) + 1);
  }
  let minCount = Infinity;
  for (const city of candidates) minCount = Math.min(minCount, counts.get(city.id) || 0);
  const least = candidates.filter((city) => (counts.get(city.id) || 0) === minCount);
  return least.length ? pick(rng, least) : null;
}

function pickUnderpopulatedContinentCode(world) {
  const livingCounts = new Map();
  const cityCounts = new Map();
  for (const city of CITIES) {
    const code = continentOfCityId(city.id);
    cityCounts.set(code, (cityCounts.get(code) || 0) + 1);
  }
  for (const npc of world.dynamicNpcs) {
    if (!npc.alive) continue;
    const code = continentOfCityId(int(npc.cityId, 0));
    livingCounts.set(code, (livingCounts.get(code) || 0) + 1);
  }
  let selected = CONTINENTS[0]?.code;
  let lowestRatio = Infinity;
  for (const continent of CONTINENTS) {
    const code = continent.code;
    const cityCount = cityCounts.get(code) || 0;
    const ratio = cityCount ? (livingCounts.get(code) || 0) / cityCount : Infinity;
    if (ratio < lowestRatio) {
      lowestRatio = ratio;
      selected = code;
    }
  }
  return selected;
}

function citiesForContinent(code) {
  return CITIES.filter((city) => continentOfCityId(city.id) === code);
}

function heroAlive(state, heroId) {
  const npcStates = state?.worldSim?.npcStates;
  if (npcStates?.[heroId]?.alive === false || npcStates?.[String(heroId)]?.alive === false) return false;
  const bonds = state?.worldSim?.lineage?.bonds;
  if (!Array.isArray(bonds)) return true;
  return !bonds.some((b) => int(b?.npcId, 0) === heroId && b?.passedDay != null);
}

function heroRealmTier(world, hero) {
  const st = world.npcStates?.[hero.id] ?? world.npcStates?.[String(hero.id)];
  if (st && st.realmTier != null) return int(st.realmTier, 1);
  const txt = String(hero.realmNameVi || '');
  if (txt.includes('Hóa Thần')) return 5;
  if (txt.includes('Nguyên Anh')) return 4;
  if (txt.includes('Kim Đan')) return 3;
  if (txt.includes('Trúc Cơ')) return 2;
  return 1;
}

/** Realm/talent base plus persistent duel-earned `bonusPower` (capped) so yearly recompute keeps it. */
function computePowerScore(npc) {
  const bonus = Math.min(MAX_BONUS_POWER, Math.max(0, int(npc.bonusPower, 0)));
  return int(npc.realmTier, 0) * 100 + int(npc.subStage, 0) * 20 + Math.round(int(npc.talent, 50) / 5) + bonus;
}

function emptyRoster() {
  return { leader: [], elder: [], inner: [], outer: [] };
}

function normalizeRoster(raw) {
  const roster = emptyRoster();
  if (raw && typeof raw === 'object') {
    for (const role of SECT_ROLES) {
      if (Array.isArray(raw[role])) roster[role] = raw[role].map((id) => int(id, 0)).filter((id) => id > 0);
    }
  }
  return roster;
}

function dynamicById(world, id) {
  return world.dynamicNpcs.find((n) => n.id === id) ?? null;
}

function memberAlive(state, world, id) {
  if (id >= DYNAMIC_ID_BASE) return Boolean(dynamicById(world, id)?.alive);
  return Boolean(findHero(id)) && heroAlive(state, id);
}

function memberPower(world, id) {
  if (id >= DYNAMIC_ID_BASE) return int(dynamicById(world, id)?.powerScore, 0);
  const hero = findHero(id);
  return hero ? heroRealmTier(world, hero) * 100 + 60 : 0;
}

export function pushLife(npc, entry) {
  if (!Array.isArray(npc.lifeLog)) npc.lifeLog = [];
  npc.lifeLog.push({
    dayIndex: int(entry.dayIndex, 0),
    code: String(entry.code || ''),
    params: { ...(entry.params || {}) },
    cityId: int(entry.cityId, 0),
    tag: String(entry.tag || ''),
  });
  // Keeps origin (index 0) and priority milestones (passing / heir / mate / mentor …) over routine spam.
  trimLifeLog(npc.lifeLog, DYNAMIC_LIFE_LOG_CAP);
}

/** Cities held by a faction: live `world.cityOwners` when present, else the static seat table. */
function factionCities(factionId, world = null) {
  const owners = world?.cityOwners;
  if (owners && typeof owners === 'object') {
    return CITIES.filter((c) => int(owners[c.id] ?? c.factionId, 0) === factionId);
  }
  return CITIES.filter((c) => int(c.factionId, 0) === factionId);
}

function livingNames(world) {
  const names = new Set(HERO_NPCS.map((h) => h.nameVi));
  for (const n of world.dynamicNpcs) if (n.alive) names.add(n.nameVi);
  return names;
}

function rollName(rng, gender, taken) {
  let name = '';
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const sur = pick(rng, NPC_NAME_POOLS.surnames);
    const mid = pick(rng, NPC_NAME_POOLS.middle[gender]);
    const giv = pick(rng, NPC_NAME_POOLS.given[gender]);
    // Two-syllable surnames read naturally with a single given name.
    name = sur.includes(' ') ? `${sur} ${giv}` : `${sur} ${mid} ${giv}`;
    if (!taken.has(name)) return name;
  }
  return name;
}

function livingDynamicCount(world) {
  let n = 0;
  for (const npc of world.dynamicNpcs) if (npc.alive) n += 1;
  return n;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Spawns one dynamic NPC (pushed onto `world.dynamicNpcs`). Returns the NPC, or null at the cap. */
export function spawnNextGenNpc(state, opts = {}) {
  const world = ensureCollections(state);
  ensurePopulationShape(world);
  if (livingDynamicCount(world) >= MAX_DYNAMIC_NPCS) return null;
  const dayIndex = opts.dayIndex != null ? int(opts.dayIndex, 0) : currentDay(state);
  const year = yearOf(dayIndex);
  const id = Math.max(DYNAMIC_ID_BASE, int(world.nextDynamicNpcId, DYNAMIC_ID_BASE));
  world.nextDynamicNpcId = id + 1;
  const rng = createRng(mixSeed(campaignSeedOf(state, world), id, year));

  const factionId = Math.max(0, int(opts.factionId, 0));
  const sectRole = factionId > 0 && SECT_ROLES.includes(opts.sectRole) ? opts.sectRole : null;
  const origin = opts.origin || (sectRole ? 'joined_sect' : 'origin');
  const gender = opts.gender === 'male' || opts.gender === 'female' ? opts.gender : (rng.next() < 0.5 ? 'male' : 'female');
  const nameVi = opts.nameVi ? String(opts.nameVi) : rollName(rng, gender, livingNames(world));

  const baseTier = ROLE_BASE_TIER[sectRole || (origin === 'born_to_clan' ? 'heir' : 'rogue')] ?? 1;
  const tierJitter = rng.next();
  const realmTier = opts.realmTier != null
    ? Math.max(0, Math.min(5, int(opts.realmTier, baseTier)))
    : Math.max(1, Math.min(5, baseTier + (tierJitter < 0.15 ? -1 : tierJitter > 0.9 ? 1 : 0)));
  const subStage = opts.subStage != null ? Math.max(0, Math.min(3, int(opts.subStage, 0))) : rng.nextInt(0, 3);
  const lifeFactor = 0.85 + rng.next() * 0.15;
  const maxLifespanYears = Math.round(REALM_LIFESPAN_MAX[realmTier] * lifeFactor);
  // Seniority drives age: leaders have lived long, outer disciples are young.
  const ageShare = { leader: [0.45, 0.75], elder: [0.35, 0.65], inner: [0.2, 0.45], outer: [0.1, 0.3] }[sectRole] ?? [0.12, 0.5];
  const ageYears = opts.ageYears != null
    ? Math.max(0, int(opts.ageYears, 18))
    : Math.max(16, Math.round(maxLifespanYears * (ageShare[0] + rng.next() * (ageShare[1] - ageShare[0]))));

  let homeCityId = isCityId(opts.homeCityId) ? int(opts.homeCityId, 1) : 0;
  if (!homeCityId) {
    const seats = factionId > 0 ? factionCities(factionId, world) : [];
    homeCityId = pickLeastPopulatedCity(rng, factionId > 0 && seats.length ? seats : CITIES, world)?.id ?? CITIES[0].id;
  }
  const daoPath = opts.daoPath && DAO_PATHS.some((p) => p.code === opts.daoPath) ? opts.daoPath : pick(rng, DAO_PATHS).code;
  const talent = opts.talent != null ? Math.max(1, Math.min(100, int(opts.talent, 60))) : 40 + rng.nextInt(0, 55);

  const npc = {
    id,
    code: `dyn_${id}`,
    nameVi,
    gender,
    daoPath,
    realmTier,
    subStage,
    exp: rng.nextInt(0, Math.max(0, (REALM_SPAN[Math.min(4, realmTier)] ?? 0) - 1)),
    talent,
    lifeFactor: Math.round(lifeFactor * 1000) / 1000,
    birthYear: year - ageYears,
    maxLifespanYears,
    homeCityId,
    cityId: homeCityId,
    factionId,
    sectRole,
    parentNpcIds: Array.isArray(opts.parentNpcIds) ? opts.parentNpcIds.map((x) => int(x, 0)).filter((x) => x > 0) : [],
    alive: true,
    deathYear: null,
    powerScore: 0,
    origin,
    lifeLog: [],
  };
  if (opts.heirId != null) npc.heirId = int(opts.heirId, 0);
  npc.powerScore = computePowerScore(npc);
  const tag = origin === 'born_to_clan' ? 'born_to_clan' : sectRole ? 'joined_sect' : 'origin';
  pushLife(npc, {
    dayIndex,
    code: `npc.life.${tag}`,
    params: sectRole ? { factionId, role: sectRole } : {},
    cityId: homeCityId,
    tag,
  });
  world.dynamicNpcs.push(npc);
  return npc;
}

function ensurePopulationShape(world) {
  if (!Array.isArray(world.dynamicNpcs)) world.dynamicNpcs = [];
  world.nextDynamicNpcId = Math.max(DYNAMIC_ID_BASE, int(world.nextDynamicNpcId, DYNAMIC_ID_BASE));
  if (!world.sectRosters || typeof world.sectRosters !== 'object' || Array.isArray(world.sectRosters)) world.sectRosters = {};
  if (world.lastPopulationYear === undefined) world.lastPopulationYear = null;
}

/** Fills every empty slot of one faction roster with freshly spawned disciples (no spawn cap). */
function fillRosterSlots(state, world, factionId, roster, dayIndex, budget = Infinity) {
  let spawned = 0;
  for (const role of SECT_ROLES) {
    while (roster[role].length < SECT_ROLE_TARGETS[role] && spawned < budget) {
      const npc = spawnNextGenNpc(state, { factionId, sectRole: role, dayIndex });
      if (!npc) return spawned;
      roster[role].push(npc.id);
      spawned += 1;
    }
  }
  return spawned;
}

/**
 * Lazily initializes population fields and seeds the 4-tier rosters of every faction
 * (existing heroes first, then dynamic NPCs). Idempotent: seeded factions are left untouched.
 */
export function ensureNpcPopulationState(state, dayIndexOpt = null) {
  const world = ensureCollections(state);
  ensurePopulationShape(world);
  const dayIndex = dayIndexOpt != null ? int(dayIndexOpt, 0) : currentDay(state);
  let seededAny = false;
  for (const faction of FACTIONS) {
    const key = String(faction.id);
    if (world.sectRosters[key]) {
      world.sectRosters[key] = normalizeRoster(world.sectRosters[key]);
      continue;
    }
    const roster = emptyRoster();
    const heroes = HERO_NPCS
      .filter((h) => int(h.factionId, 0) === faction.id && heroAlive(state, h.id))
      .sort((a, b) => heroRealmTier(world, b) - heroRealmTier(world, a) || a.id - b.id);
    for (const hero of heroes) {
      const role = SECT_ROLES.find((r) => roster[r].length < SECT_ROLE_TARGETS[r]) ?? 'outer';
      roster[role].push(hero.id);
    }
    fillRosterSlots(state, world, faction.id, roster, dayIndex);
    world.sectRosters[key] = roster;
    seededAny = true;
  }
  if (seededAny && !world.dynamicNpcs.some((n) => !n.factionId)) {
    let seeded = 0;
    let seedFailed = false;
    for (let continentIdx = 0; continentIdx < CONTINENTS.length; continentIdx += 1) {
      const continent = CONTINENTS[continentIdx];
      const contCities = citiesForContinent(continent.code);
      for (let k = 0; k < 3; k += 1) {
        if (seeded >= INITIAL_ROGUES) break;
        const rRng = createRng(mixSeed(campaignSeedOf(state, world), 0x7067, continentIdx * 10 + k));
        const homeCityId = pickLeastPopulatedCity(rRng, contCities, world)?.id;
        if (!homeCityId || !spawnNextGenNpc(state, { dayIndex, homeCityId })) {
          seedFailed = true;
          break;
        }
        seeded += 1;
      }
      if (seedFailed || seeded >= INITIAL_ROGUES) break;
    }
    while (seeded < INITIAL_ROGUES) {
      const contCode = pickUnderpopulatedContinentCode(world);
      const contCities = citiesForContinent(contCode);
      const rRng = createRng(mixSeed(campaignSeedOf(state, world), 0x7068, seeded));
      const homeCityId = pickLeastPopulatedCity(rRng, contCities, world)?.id;
      if (!homeCityId || !spawnNextGenNpc(state, { dayIndex, homeCityId })) break;
      seeded += 1;
    }
  }
  return world;
}

function npcAge(npc, year) {
  return year - int(npc.birthYear, year);
}

function markDeceased(npc, year, dayIndex, cause = 'old_age') {
  npc.alive = false;
  npc.deathYear = year;
  npc.deathCause = cause;
  pushLife(npc, {
    dayIndex,
    code: cause === 'tribulation' ? 'npc.life.tribulation_death' : 'npc.life.passing',
    params: { age: npcAge(npc, year), tier: int(npc.realmTier, 1) },
    cityId: npc.cityId,
    tag: 'passing',
  });
}

/** EXP multiplier for youthful NPCs (derived stage, never stored). */
const YOUTH_EXP_MULT = 1.2;
/** EXP multiplier for NPCs with an active mentor (`npc.mentorId`). */
const MENTOR_EXP_MULT = 1.1;

/**
 * One year of Option B cultivation: EXP toward the realm span, breakthrough extends lifespan.
 * `opts.stage` overrides the derived life stage. A sparse `npc.breakthroughBoost` adds to the
 * breakthrough chance and is consumed (key deleted) by the next breakthrough roll.
 * A sparse `npc.daoWoundYears` halves EXP gain and heals one year per call. A failed breakthrough
 * at tier >= 3 may be fatal (Thiên Kiếp, `TRIBULATION_DEATH_CHANCE`; halved by a pill boost,
 * -0.03 with `opts.hasDivineWeapon`) and otherwise, at tier >= 2, leaves a Dao wound.
 */
function advanceRealm(npc, rng, year, dayIndex, opts = {}) {
  const tier = int(npc.realmTier, 1);
  if (tier >= 5) return;
  const talentMult = 0.7 + int(npc.talent, 60) / 100 * 0.6;
  const stage = opts.stage ?? deriveLifeStage(npc, year);
  const arcMult = (stage === 'youth' ? YOUTH_EXP_MULT : 1) * (npc.mentorId != null ? MENTOR_EXP_MULT : 1);
  const woundYears = int(npc.daoWoundYears, 0);
  const woundMult = woundYears > 0 ? 0.5 : 1;
  if (woundYears > 0) {
    if (woundYears - 1 <= 0) delete npc.daoWoundYears;
    else npc.daoWoundYears = woundYears - 1;
  } else if (npc.daoWoundYears !== undefined) {
    delete npc.daoWoundYears;
  }
  npc.exp = int(npc.exp, 0) + Math.max(1, Math.round(REALM_EXP_PER_YEAR[tier] * talentMult * arcMult * woundMult * (0.8 + rng.next() * 0.4)));
  const span = REALM_SPAN[tier];
  npc.subStage = Math.max(0, Math.min(3, Math.floor((Math.min(npc.exp, span - 1) / span) * 4)));
  if (npc.exp < span) return;
  const boost = Math.max(0, Number(npc.breakthroughBoost) || 0);
  const roll = rng.next();
  if (npc.breakthroughBoost !== undefined) delete npc.breakthroughBoost;
  if (roll >= BREAKTHROUGH_CHANCE + boost) {
    npc.exp = span - 1;
    if (tier >= 3) {
      const fatalChance = (TRIBULATION_DEATH_CHANCE[tier] ?? 0) * (boost > 0 ? 0.5 : 1) - (opts.hasDivineWeapon ? 0.03 : 0);
      if (fatalChance > 0 && rng.next() < fatalChance) {
        markDeceased(npc, year, dayIndex, 'tribulation');
        return;
      }
    }
    if (tier >= 2) {
      npc.daoWoundYears = tier >= 4 ? 2 : 1;
      pushLife(npc, { dayIndex, code: 'npc.life.dao_wound', params: { tier, years: npc.daoWoundYears }, cityId: npc.cityId, tag: 'dao_wound' });
    }
    return;
  }
  npc.realmTier = tier + 1;
  npc.subStage = 0;
  npc.exp = 0;
  const lifespanBonus = Math.max(0, Number(npc.lifespanBonus) || 0);
  npc.maxLifespanYears = Math.max(
    Number(npc.maxLifespanYears) || 0,
    Math.round(REALM_LIFESPAN_MAX[npc.realmTier] * (Number(npc.lifeFactor) || 0.9)) + lifespanBonus,
  );
  pushLife(npc, { dayIndex, code: 'npc.life.breakthrough', params: { tier: npc.realmTier }, cityId: npc.cityId, tag: 'breakthrough' });
}

/**
 * Promotes from lower tiers into vacancies (elder -> leader, inner -> elder, outer -> inner).
 * A promoted leader also gets a `sect_succession` life entry naming the fallen predecessor
 * (`prevLeaderId`, 0 when unknown) so leader deaths leave observable history.
 */
function promoteRoster(state, world, roster, dayIndex, prevLeaderId = 0) {
  for (let r = 0; r < SECT_ROLES.length - 1; r += 1) {
    const role = SECT_ROLES[r];
    while (roster[role].length < SECT_ROLE_TARGETS[role]) {
      const from = SECT_ROLES.slice(r + 1).find((lower) => roster[lower].length > 0);
      if (!from) break;
      const pool = roster[from];
      let bestIdx = 0;
      for (let i = 1; i < pool.length; i += 1) {
        if (memberPower(world, pool[i]) > memberPower(world, pool[bestIdx])) bestIdx = i;
      }
      const [id] = pool.splice(bestIdx, 1);
      roster[role].push(id);
      const npc = id >= DYNAMIC_ID_BASE ? dynamicById(world, id) : null;
      if (npc) {
        npc.sectRole = role;
        pushLife(npc, { dayIndex, code: 'npc.life.promoted', params: { factionId: npc.factionId, role }, cityId: npc.cityId, tag: 'promotion' });
      }
      if (role === 'leader') {
        const params = { factionId: npc ? int(npc.factionId, 0) : int(findHero(id)?.factionId, 0) };
        if (prevLeaderId > 0 && prevLeaderId !== id) params.predecessorId = prevLeaderId;
        const entry = { dayIndex, code: 'npc.life.sect_succession', params, tag: 'sect_succession' };
        if (npc) pushLife(npc, { ...entry, cityId: npc.cityId });
        else if (findHero(id)) {
          const hero = findHero(id);
          const stay = isCityId(world.npcLocations?.[id]) ? int(world.npcLocations[id], 1) : (isCityId(hero.cityId) ? int(hero.cityId, 1) : 0);
          recordNpcLifeEvent(state, id, { ...entry, cityId: stay });
        }
      }
    }
  }
}

/**
 * Natural old-age passing for static heroes. Active Dao Companions are skipped (their mortality
 * and farewell letters stay owned by companion/core.js). Living heroes get no `alive` field.
 */
function reconcileHeroLifespans(state, world, year, day) {
  if (!world.npcStates || typeof world.npcStates !== 'object') world.npcStates = {};
  const bonds = Array.isArray(world.lineage?.bonds) ? world.lineage.bonds : [];
  const startDay = int(state?.clock?.startDayIndex, 0);
  const elapsedYears = Math.max(0, day - startDay) / DAYS_PER_YEAR;
  let deaths = 0;
  for (const hero of HERO_NPCS) {
    let st = world.npcStates[hero.id] ?? world.npcStates[String(hero.id)];
    if (st?.alive === false) continue;
    if (bonds.some((b) => int(b?.npcId, 0) === hero.id)) {
      // Passed bonds are already dead; active bonds belong to the companion module.
      continue;
    }
    const age = heroAgeAtCampaignStart(hero) + elapsedYears;
    const tier = heroRealmTier(world, hero);
    const bonus = Math.max(0, Number(st?.lifespanBonus) || 0);
    const maxYears = (REALM_LIFESPAN_MAX[tier] ?? REALM_LIFESPAN_MAX[0]) + bonus;
    if (age < maxYears) continue;
    if (!st || typeof st !== 'object') {
      st = {};
      world.npcStates[hero.id] = st;
    }
    st.alive = false;
    st.deathYear = year;
    st.deathDay = day;
    st.deathCause = 'old_age';
    st.goal = 'passed';
    const stay = isCityId(world.npcLocations?.[hero.id]) ? int(world.npcLocations[hero.id], 1) : (isCityId(hero.cityId) ? int(hero.cityId, 1) : 1);
    const years = Math.floor(age);
    recordNpcLifeEvent(state, hero.id, {
      dayIndex: day,
      code: 'npc.life.passing_hero',
      params: { age: years },
      cityId: stay,
      tag: 'passing',
    });
    pushChronicle(state, {
      dayIndex: day,
      dateShort: dateShort(day),
      title: `${hero.nameVi} tọa hóa`,
      narrative: `${hero.nameVi} thọ nguyên đã tận, tọa hóa tại ${cityName(stay)} hưởng thọ ${years} tuổi.`,
      cityId: stay,
      nameVi: cityName(stay),
    });
    if (!Array.isArray(world.worldFeed)) world.worldFeed = [];
    const fid = Math.max(1, int(world.nextFeedId, 1));
    world.nextFeedId = fid + 1;
    world.worldFeed.push({
      id: fid,
      dayIndex: day,
      dateShort: dateShort(day),
      kind: 'passing',
      cityId: stay,
      npcId: hero.id,
      titleVi: `${hero.nameVi} tọa hóa`,
      bodyVi: `Thọ nguyên đã tận, hưởng thọ ${years} tuổi tại ${cityName(stay)}.`,
      tone: 'info',
    });
    if (world.worldFeed.length > 24) world.worldFeed.splice(0, world.worldFeed.length - 24);
    deaths += 1;
  }
  return deaths;
}

function pruneDeceased(world) {
  const dead = world.dynamicNpcs.filter((n) => !n.alive);
  if (dead.length <= DECEASED_ARCHIVE_CAP) return;
  const drop = new Set(
    dead
      .sort((a, b) => int(a.deathYear, 0) - int(b.deathYear, 0) || a.id - b.id)
      .slice(0, dead.length - DECEASED_ARCHIVE_CAP)
      .map((n) => n.id),
  );
  world.dynamicNpcs = world.dynamicNpcs.filter((n) => !drop.has(n.id));
}

/**
 * Yearly population pass (no-op when the year was already reconciled): ages and cultivates
 * dynamic NPCs, retires the dead, promotes sect hierarchies, and replenishes vacancies.
 */
export function reconcileWorldPopulation(state, dayIndex) {
  const day = dayIndex != null ? int(dayIndex, 0) : currentDay(state);
  const world = ensureNpcPopulationState(state, day);
  const year = yearOf(day);
  if (world.lastPopulationYear === year) return { year, reconciled: false, deaths: 0, spawned: 0 };
  const firstPass = world.lastPopulationYear == null;
  // A clock jump may skip years; cultivate each missed year (bounded) but age from birthYear.
  const yearsElapsed = firstPass ? 0 : Math.max(1, Math.min(MAX_CATCHUP_YEARS, year - int(world.lastPopulationYear, year - 1)));
  world.lastPopulationYear = year;

  let deaths = 0;
  const rng = firstPass ? null : createRng(mixSeed(campaignSeedOf(state, world), 0xa11ce, year));
  if (!firstPass) {
    const artifacts = Array.isArray(world.npcArtifacts) ? world.npcArtifacts : [];
    for (const npc of world.dynamicNpcs) {
      if (!npc.alive) continue;
      const hasDivineWeapon = artifacts.some((a) => a?.st === 'wielded' && a.w === npc.id);
      for (let y = 0; y < yearsElapsed && npc.alive; y += 1) advanceRealm(npc, rng, year, day, { hasDivineWeapon });
      npc.powerScore = computePowerScore(npc);
      if (!npc.alive) {
        deaths += 1;
        continue;
      }
      if (npcAge(npc, year) >= int(npc.maxLifespanYears, 0)) {
        markDeceased(npc, year, day);
        deaths += 1;
      }
    }
    for (const npc of world.dynamicNpcs) {
      if (!npc.alive || (npc.factionId && npc.sectRole !== 'outer') || rng.next() >= 0.25) continue;
      const cont = continentOfCityId(npc.cityId);
      const sameContNeighbors = getConnectedCityIds(npc.cityId).filter((cid) => continentOfCityId(cid) === cont);
      if (sameContNeighbors.length > 0) npc.cityId = pick(rng, sameContNeighbors);
    }
  }

  // Life arcs (mate / clan heir / mentor / rival) on an isolated RNG; heirs share the spawn cap.
  let spawned = 0;
  if (!firstPass) {
    const arcs = reconcileNpcArcs(state, year, day, {
      mixSeed,
      seed: campaignSeedOf(state, world),
      pushLife,
      spawnFn: (opts) => spawnNextGenNpc(state, opts),
      spawnBudget: MAX_SPAWNS_PER_YEAR,
    });
    spawned += arcs.heirs;
    // Hero old-age passings land before the roster sweep so succession and refill happen this pass.
    deaths += reconcileHeroLifespans(state, world, year, day);
  }

  // Drop dead or missing members from rosters, then promote and refill.
  for (const faction of FACTIONS) {
    const key = String(faction.id);
    const roster = normalizeRoster(world.sectRosters[key]);
    const prevLeaderId = int(roster.leader[0], 0);
    for (const role of SECT_ROLES) roster[role] = roster[role].filter((id) => memberAlive(state, world, id));
    promoteRoster(state, world, roster, day, prevLeaderId);
    world.sectRosters[key] = roster;
  }
  for (const faction of FACTIONS) {
    if (spawned >= MAX_SPAWNS_PER_YEAR) break;
    const roster = world.sectRosters[String(faction.id)];
    spawned += fillRosterSlots(state, world, faction.id, roster, day, MAX_SPAWNS_PER_YEAR - spawned);
  }
  let rogues = world.dynamicNpcs.filter((n) => n.alive && !n.factionId).length;
  while (rogues < ROGUE_TARGET && spawned < MAX_SPAWNS_PER_YEAR && !firstPass) {
    const contCode = pickUnderpopulatedContinentCode(world);
    const contCities = citiesForContinent(contCode);
    const homeCityId = pickLeastPopulatedCity(rng, contCities, world)?.id;
    if (!homeCityId || !spawnNextGenNpc(state, { dayIndex: day, homeCityId })) break;
    rogues += 1;
    spawned += 1;
  }
  pruneDeceased(world);
  return { year, reconciled: true, deaths, spawned };
}

/** Turns a lineage heir aged >= 18 into a living dynamic NPC (idempotent via `heir.worldNpcId`). */
export function graduateHeirToWorldNpc(state, heir) {
  if (!heir || typeof heir !== 'object') return null;
  if (int(heir.age, 0) < HEIR_GRADUATION_AGE) return null;
  const world = ensureCollections(state);
  ensurePopulationShape(world);
  if (heir.worldNpcId != null) return dynamicById(world, int(heir.worldNpcId, 0));
  const lineage = state.worldSim?.lineage ?? {};
  const parents = [];
  const spouse = int(lineage.spouseNpcId, 0);
  if (spouse > 0) parents.push(spouse);
  const tier = Math.max(1, Math.min(3, 1 + Math.floor(int(heir.realmExp, 0) / 200)));
  const npc = spawnNextGenNpc(state, {
    origin: 'born_to_clan',
    nameVi: heir.nameVi,
    realmTier: tier,
    subStage: 0,
    ageYears: int(heir.age, HEIR_GRADUATION_AGE),
    talent: heir.talent,
    homeCityId: state.player?.currentCityId,
    parentNpcIds: parents,
    heirId: heir.id,
  });
  if (!npc) return null;
  heir.worldNpcId = npc.id;
  return npc;
}

function heroView(world, hero) {
  return {
    id: hero.id,
    code: hero.code,
    nameVi: hero.nameVi,
    gender: hero.gender,
    realmTier: heroRealmTier(world, hero),
    factionId: hero.factionId,
    cityId: int(world.npcLocations?.[hero.id], hero.cityId || 1),
    isHero: true,
  };
}

function memberView(world, id) {
  if (id >= DYNAMIC_ID_BASE) {
    const npc = dynamicById(world, id);
    return npc ? { ...npc, lifeLog: npc.lifeLog.map((e) => ({ ...e, params: { ...e.params } })), isHero: false } : null;
  }
  const hero = findHero(id);
  return hero ? heroView(world, hero) : null;
}

export function getSectRosterView(state, factionId) {
  const world = ensureNpcPopulationState(state);
  const fid = int(factionId, 0);
  const roster = normalizeRoster(world.sectRosters[String(fid)]);
  const map = (role) => roster[role].filter((id) => memberAlive(state, world, id)).map((id) => memberView(world, id)).filter(Boolean);
  const leader = map('leader')[0] ?? null;
  const elders = map('elder');
  const inner = map('inner');
  const outer = map('outer');
  return { factionId: fid, leader, elders, inner, outer, totalLiving: (leader ? 1 : 0) + elders.length + inner.length + outer.length };
}

export function getDynamicNpcsAtCity(state, cityId) {
  const world = ensureNpcPopulationState(state);
  const cid = int(cityId, 0);
  return world.dynamicNpcs.filter((n) => n.alive && int(n.cityId, 0) === cid).map((n) => memberView(world, n.id));
}

export function getPopulationSummary(state) {
  const world = ensureNpcPopulationState(state);
  const heroCount = HERO_NPCS.filter((h) => heroAlive(state, h.id)).length;
  let dynamicLiving = 0;
  let dynamicDeceased = 0;
  const byFaction = {};
  for (const npc of world.dynamicNpcs) {
    if (npc.alive) dynamicLiving += 1;
    else dynamicDeceased += 1;
  }
  const byRole = { leader: 0, elder: 0, inner: 0, outer: 0, rogue: 0 };
  for (const faction of FACTIONS) {
    const roster = normalizeRoster(world.sectRosters[String(faction.id)]);
    let count = 0;
    for (const role of SECT_ROLES) {
      const living = roster[role].filter((id) => memberAlive(state, world, id)).length;
      byRole[role] += living;
      count += living;
    }
    byFaction[faction.id] = count;
  }
  byRole.rogue = world.dynamicNpcs.filter((n) => n.alive && !n.factionId).length;
  return { heroCount, dynamicLiving, dynamicDeceased, totalLiving: heroCount + dynamicLiving, byFaction, byRole };
}
