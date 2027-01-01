/** City stroll encounters, wonders, ambient stories, city marks, and stroll choice resolution. */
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
import { HERO_NPCS, SUB_STAGE_NAMES, getSpiritRootTier } from '../character-data.js';
import { localNpcsForCity } from '../local-npcs.js';
import { isEquipped, storageCarryBonus } from '../equipment.js';
import { computeSocketBonuses } from '../talisman-socketing.js';
import { tryDiscoverCultivationMethod } from '../cultivation-methods.js';
import { rollRecipeScrollDrop } from '../recipe-scrolls.js';
import { constitutionEffects, constitutionExpMult, scaleFatigueGain, scaleHeartDemonGain, scalePillToxicity } from '../constitutions.js';
import { ITEMS, findItem } from '../economy-data.js';
import { buildCityBestTradeHintsMap, getCityItemPrice, tickEconomyDays } from '../economy.js';
import { awardGuildXp, getGuildRank } from '../guilds.js';
import { gateFit, gateGrade } from '../gates.js';
import { BIOMES, WILD_LAIRS, biomeOfCity, wildLairWorldPosition } from '../bestiary-data.js';
import { ELEMENT_LABELS_VI } from '../combat-skills.js';
import { getWildLairsMapData } from '../wilderness.js';
import { buildMapTravellers, getActiveRouteHazard, getCityOwnerFaction, recordKarmaAction } from '../world-sim.js';
import { GOAL_LABELS } from '../world-sim/npcs.js';
import { lifeEventTextVi } from '../companion/life-log.js';
import { adjustAffinity } from '../npc-interactions/shared.js';
import { getAtmosphereModifiers } from './regional-profiles.js';
import { linkUnlockedClueToChain } from './quest-chains.js';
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

import {
  addExp,
  addFame,
  addFatigue,
  addQi,
  addQty,
  addStamina,
  addStress,
  advanceClock,
  cityOf,
  commitRng,
  gainExperiencePoints,
  readWonderDay,
  rollRng,
  sink,
  source,
} from './shared.js';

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
    beats: Array.isArray(partial.beats) && partial.beats.length > 0 ? partial.beats : defaultBeats,
    ...(partial.atmosphere ? { atmosphere: partial.atmosphere } : {}),
    ...(partial.clueUnlocked ? { clueUnlocked: partial.clueUnlocked } : {})
  };
}

/** Compact, serializable view of the atmosphere modifiers attached to stroll outcomes. */
function atmosphereView(atmo) {
  return {
    expMult: atmo.expMult,
    rareLootChanceBonus: atmo.rareLootChanceBonus,
    ambushRiskMult: atmo.ambushRiskMult,
    encounterFlavor: atmo.encounterFlavor
  };
}

/** The outcome's default narrative beat followed by a "Thiên Thời" atmosphere flavor beat. */
function beatsWithFlavor(partial, atmo) {
  return [
    {
      step: 1,
      phaseVi: 'Diễn Biến',
      actorVi: partial.locationName || 'Phố Thị',
      tone: partial.ok === false ? 'danger' : 'positive',
      textVi: partial.narrative,
      deltaVi: partial.rewardSummary || ''
    },
    { step: 2, phaseVi: 'Thiên Thời', actorVi: partial.locationName || 'Phố Thị', tone: 'info', textVi: atmo.encounterFlavor.textVi, deltaVi: '' }
  ];
}

/** Persistent multi-act clue ledger (linked into quest-chains on record). Keyed by code, newest last, capped. */
export const QUEST_CLUE_CAP = 32;

/**
 * Records a clue unlocked by a stroll or a road encounter into `state.questClues.unlocked`.
 * Deduplicates by code; returns the stored (or existing) clue metadata, or null for bad input.
 * A new clue also activates (or keeps alive) its continent quest chain; `chainId` is set when linked.
 */
export function recordClueUnlocked(state, clue = {}) {
  const code = typeof clue.code === 'string' ? clue.code.slice(0, 80) : '';
  if (!state || !code) return null;
  if (!state.questClues || typeof state.questClues !== 'object' || Array.isArray(state.questClues)) state.questClues = { unlocked: [] };
  if (!Array.isArray(state.questClues.unlocked)) state.questClues.unlocked = [];
  const list = state.questClues.unlocked;
  const existing = list.find((entry) => entry?.code === code);
  if (existing) return { ...existing, isNew: false };
  const stored = {
    code,
    source: String(clue.source || 'stroll').slice(0, 24),
    kind: String(clue.kind || 'ruin').slice(0, 24),
    continent: String(clue.continent || '').slice(0, 32),
    cityId: Number.isInteger(Number(clue.cityId)) ? Number(clue.cityId) : 0,
    titleVi: String(clue.titleVi || '').slice(0, 80),
    dayIndex: Number(state.clock?.dayIndex) || 0,
    act: Math.max(1, Math.min(9, Math.trunc(Number(clue.act) || 1)))
  };
  const link = linkUnlockedClueToChain(state, stored);
  if (link) stored.chainId = link.chainId;
  list.push(stored);
  while (list.length > QUEST_CLUE_CAP) list.shift();
  return { ...stored, isNew: true };
}

function strollLocation(state, city) {
  const names = city.sublocations?.length ? city.sublocations : ['phố thị'];
  const rng = rollRng(state, city.id, 4);
  const name = rng.pick(names);
  commitRng(state, rng);
  return name;
}

const WONDER_REWARD = { exp: 30, fame: 12, stress: 20 };


function visitWonder(state, city, wonder, atmo) {
  if (!state.wonders || typeof state.wonders !== 'object') state.wonders = {};
  state.wonders[wonder.code] = state.clock.dayIndex;
  addExp(state, WONDER_REWARD.exp);
  addFame(state, WONDER_REWARD.fame);
  addStress(state, -WONDER_REWARD.stress);
  state.pendingStroll = null;
  advanceClock(state, 1);
  logChronicle(state, `Kỳ quan: ${wonder.nameVi}`, `Lần đầu chiêm ngưỡng ${wonder.nameVi} tại ${city.nameVi}. ${wonder.loreVi}`);
  // Rewards stay fixed (the wonder contract); the atmosphere only adds a flavor beat.
  const partial = {
    ok: true,
    title: wonder.nameVi,
    locationName: `Kỳ quan · ${city.nameVi}`,
    narrative: wonder.loreVi,
    rewardSummary: `Lần đầu chiêm ngưỡng: +${WONDER_REWARD.exp} Tu Vi, +${WONDER_REWARD.fame} danh, tâm -${12 + WONDER_REWARD.stress}, mệt +5`,
    eventType: 'Wonder',
    fatigueDelta: 5,
    stressRelief: 12 + WONDER_REWARD.stress,
    art: wonder.code
  };
  return outcome({ ...partial, beats: beatsWithFlavor(partial, atmo), atmosphere: atmosphereView(atmo) });
}

/** Upper limits of the 0-99 roll for what a stroll meets; the rest goes to the teahouse. */
const STROLL_LIMITS = { peaceful: 18, story: 58, market: 71, npc: 81, beast: 89, epiphany: 95 };

/**
 * Stroll bands shifted by the day's atmosphere. Only the beast / epiphany / teahouse bands move, so the
 * quiet and story shares (and every existing RNG draw) stay exactly as before.
 */
function strollLimitsFor(atmo) {
  const beastShift = Math.max(-4, Math.min(4, atmo.strollWeights.beast + Math.round((atmo.ambushRiskMult - 1) * 5)));
  const epiphanyShift = Math.max(-3, Math.min(3, atmo.strollWeights.epiphany + Math.round((atmo.expMult - 1) * 10)));
  const beast = STROLL_LIMITS.beast + beastShift;
  const epiphany = Math.max(beast + 2, Math.min(99, STROLL_LIMITS.epiphany + beastShift + epiphanyShift));
  return { ...STROLL_LIMITS, beast, epiphany };
}

/** First part of the npc band that a roaming hero may claim when one is actually nearby. */
const ROAMING_HERO_BAND = 6;
const ROAMING_HERO_REWARD = { exp: 10, fame: 3, affinity: 3, treatCost: 30, treatAffinity: 6 };
const RARE_BEAST_DROP_BASE = 0.08;

function heroStateOf(sim, id) {
  const st = sim?.npcStates?.[id] ?? sim?.npcStates?.[String(id)];
  return st && typeof st === 'object' ? st : null;
}

/**
 * Hero NPCs whose live location is this city or a connected neighbour. Read-only: needs a running world
 * sim (`worldSim.npcLocations`), so fresh saves without a simulated roam never meet anyone here.
 */
function roamingHeroesNear(state, city) {
  const sim = state.worldSim;
  const locations = sim?.npcLocations;
  if (!locations || typeof locations !== 'object') return [];
  const near = new Set([city.id, ...getConnectedCityIds(city.id).map(Number)]);
  const out = [];
  for (const hero of HERO_NPCS) {
    const loc = Number(locations[hero.id] ?? locations[String(hero.id)]);
    if (!Number.isInteger(loc) || !near.has(loc)) continue;
    const st = heroStateOf(sim, hero.id);
    if (Array.isArray(st?.lifeLog) && st.lifeLog.some((e) => e?.tag === 'passing')) continue;
    out.push({ hero, st, locationCityId: loc });
  }
  return out;
}

function latestLifeLineVi(st) {
  const log = Array.isArray(st?.lifeLog) ? st.lifeLog.filter((e) => e && typeof e === 'object' && e.code) : [];
  if (!log.length) return '';
  const last = log.reduce((a, b) => ((Number(b.dayIndex) || 0) >= (Number(a.dayIndex) || 0) ? b : a));
  const cityVi = findCity(Number(last.cityId))?.nameVi ?? 'phương xa';
  return lifeEventTextVi(last.code, { city: cityVi, ...(last.params || {}) }, last.textVi || '');
}

function startRoamingHero(state, city, locationName, pick, atmo) {
  const { hero, st, locationCityId } = pick;
  const goal = st?.goal || 'cultivate';
  const goalVi = GOAL_LABELS[goal] || 'Tự do du hành';
  const lifeLine = latestLifeLineVi(st);
  const whereVi = locationCityId === city.id ? `ngay tại ${city.nameVi}` : `trên đường từ ${findCity(locationCityId)?.nameVi ?? 'phương xa'} ghé qua`;
  const narrative = `Giữa ${locationName}, ngươi nhận ra ${hero.nameVi} (${hero.titleVi || hero.aliasVi || 'tu sĩ'}) ${whereVi}. ${goalVi}.${lifeLine ? ` Người đời còn kể: ${lifeLine}` : ''}`;
  const choices = [
    choice('discuss', 'Luận đạo đôi câu', 'Nghe chuyện hành trình, Tu Vi và giao tình đều lên.', '0 linh thạch', true),
    choice('treat', `Mời ${ROAMING_HERO_REWARD.treatCost} linh thạch rượu trà`, 'Đãi người lữ hành một chén, kết thêm thân tình.', `${ROAMING_HERO_REWARD.treatCost} linh thạch`, false),
    choice('decline', 'Chắp tay chào rồi đi', 'Không quấy rầy hành trình của người ta.', '0 linh thạch', false)
  ];
  state.pendingStroll = { eventType: 'RoamingHero', locationName, cityId: city.id, npcId: hero.id, goal, expMult: atmo.expMult, choices };
  const partial = {
    ok: true,
    title: `Tao ngộ ${hero.nameVi}`,
    locationName,
    narrative,
    rewardSummary: 'Chờ cách đối đáp.',
    eventType: 'RoamingHero',
    fatigueDelta: 5,
    stressRelief: 12,
    requiresChoice: true,
    choices
  };
  return outcome({ ...partial, atmosphere: atmosphereView(atmo) });
}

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
  const wasFound = isFound(state, entry.code);
  const lines = recordFind(state, entry.continent, kind, entry.code, name, entry.relic);
  // A secret place or trail end is an ancient ruin/map: leave a clue for multi-act quest chains.
  const clue = wasFound ? null : recordClueUnlocked(state, {
    code: `stroll.${entry.code}`,
    source: 'stroll',
    kind: kind === 'Trace' ? 'map' : 'ruin',
    continent: entry.continent,
    cityId: city.id,
    titleVi: name,
    act: kind === 'Trace' ? 2 : 1
  });
  const discoveredMethod = tryDiscoverCultivationMethod(state, { source: 'stroll', sourceLabelVi: `Kỳ ngộ ${name}` });
  if (discoveredMethod?.learned) {
    lines.push(`Đốn ngộ tâm pháp: ${discoveredMethod.method.nameVi}`);
  }
  const realmTier = Math.max(0, Math.trunc(Number(state.cultivation?.realmTier) || 0));
  const recipeDrop = rollRecipeScrollDrop(state, {
    source: 'stroll_find',
    sourceKey: entry.code,
    sourceTier: Math.max(0, realmTier),
  });
  if (recipeDrop.noteVi) lines.push(recipeDrop.noteVi);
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
    ],
    clueUnlocked: clue?.isNew ? clue : null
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
  let clueUnlocked = null;
  const isSolved =eventType === 'Mystery' && isSuccess && entry.end === 'good';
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
      const clue = recordClueUnlocked(state, {
        code: `trace.${trace.code ?? entry.trace}`,
        source: 'stroll',
        kind: 'map',
        continent: story.continent,
        cityId: trace.toCityId,
        titleVi: trace.titleVi
      });
      if (clue?.isNew) clueUnlocked = clue;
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
    beats,
    clueUnlocked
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
  const atmo = getAtmosphereModifiers(state, city);
  const wonder = wonderOfCity(city.id);
  if (wonder && !readWonderDay(state, wonder.code)) return visitWonder(state, city, wonder, atmo);
  ensureStrollLore(state);
  const find = certainFind(state, city);
  if (find) return visitFind(state, city, find);
  const limits = strollLimitsFor(atmo);
  const rng = rollRng(state, city.id, 9);
  const roll = rng.nextInt(0, 99);
  const isStoryDay = roll >= limits.peaceful && roll < limits.story;
  const story = isStoryDay ? pickStory(state, city, rng) : null;
  const ambient = pickAmbient(city.continent, spot, rng);
  commitRng(state, rng);
  advanceClock(state, 1);
  if (story) return startStory(state, city, spot, story);
  if (roll < limits.story) {
    state.pendingStroll = null;
    const partial = {
      ok: true,
      title: 'Phố thị thanh bình',
      locationName,
      narrative: ambient ?? `Dạo qua ${locationName}, tiếng rao hàng và chuông đạo quán hòa vào gió. Không có biến, chỉ có một ngày thảnh thơi.`,
      rewardSummary: 'Mệt +5, tâm -12',
      eventType: 'Peaceful',
      fatigueDelta: 5,
      stressRelief: 12
    };
    return outcome({ ...partial, beats: beatsWithFlavor(partial, atmo), atmosphere: atmosphereView(atmo) });
  }
  if (roll >= limits.market && roll < limits.market + ROAMING_HERO_BAND) {
    const nearby = roamingHeroesNear(state, city);
    if (nearby.length > 0) {
      // Separate, uncommitted stream: meeting a hero never shifts the shared RNG sequence.
      const pick = nearby[rollRng(state, city.id, 13).nextInt(0, nearby.length - 1)];
      return startRoamingHero(state, city, locationName, pick, atmo);
    }
  }
  if (roll < limits.market) {
    const offerRng = rollRng(state, city.id, 21);
    const count = offerRng.nextInt(2, 3);
    const offers = [];
    const used = new Set();
    while (offers.length < count) {
      const item = ITEMS[offerRng.nextInt(0, ITEMS.length - 1)];
      if (item.source === 'cooked' || used.has(item.id)) continue;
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
  if (roll < limits.npc) {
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
  if (roll < limits.beast) {
    const choices = [
      choice('subdue', 'Ra tay trấn yêu', 'Lấy võ và tu vi áp chế yêu thú ngoài thành.', 'Mệt thêm', (state.player?.attributes?.war ?? 50) >= 45),
      choice('appease', 'Bỏ 30 linh thạch hóa giải', 'Mua một đường lui cho bá tánh.', '30 linh thạch', false),
      choice('retreat', 'Rút lui', 'Giữ mình, bỏ mặc náo động.', '0 linh thạch', false)
    ];
    const rareDropChance = Math.round((RARE_BEAST_DROP_BASE + atmo.rareLootChanceBonus) * 1000) / 1000;
    state.pendingStroll = { eventType: 'BeastRaid', locationName, cityId: city.id, rareDropChance, choices };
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
      choices,
      atmosphere: atmosphereView(atmo)
    });
  }
  if (roll < limits.epiphany) {
    const choices = [
      choice('comprehend', 'Ngộ kiếm ý', 'Đứng yên giữa phố, bắt lấy một đường kiếm trong gió.', '0 linh thạch', true),
      choice('circulate', 'Vận khí hộ thân', 'Không đuổi kiếm ý, chỉ gom linh khí.', '0 linh thạch', false)
    ];
    state.pendingStroll = { eventType: 'Epiphany', locationName, cityId: city.id, expMult: atmo.expMult, choices };
    const partial = {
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
    };
    const beats = beatsWithFlavor(partial, atmo);
    beats[0] = { ...beats[0], phaseVi: 'Khởi Duyên', tone: 'info' };
    return outcome({ ...partial, beats, atmosphere: atmosphereView(atmo) });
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

/** Capped atmosphere exp multiplier stored on a pending stroll (1 for old saves / damaged values). */
function atmosphereExpMult(pending) {
  const value = Number(pending?.expMult);
  return Number.isFinite(value) ? Math.max(0.85, Math.min(1.25, value)) : 1;
}

const BEAST_PARTS = ITEMS.filter((item) => item.category === 'beastpart');

/** Deterministic rare beast-part drop for a subdued raid; uses an uncommitted RNG stream. */
function rollRareBeastDrop(state, pending) {
  const chance = Number(pending?.rareDropChance);
  if (!Number.isFinite(chance) || chance <= 0 || BEAST_PARTS.length === 0) return null;
  const rng = rollRng(state, pending.cityId, 61);
  if (rng.nextInt(0, 999) >= Math.round(Math.min(0.25, chance) * 1000)) return null;
  const item = BEAST_PARTS[rng.nextInt(0, BEAST_PARTS.length - 1)];
  addQty(state, pending.cityId, item.id, 1);
  return item;
}

function resolveRoamingHero(state, pending, key) {
  const { locationName } = pending;
  const hero = HERO_NPCS.find((h) => h.id === Number(pending.npcId));
  if (!hero) {
    return finishChoice(state, { ok: true, title: 'Người đã đi xa', locationName, narrative: 'Bóng người lữ hành đã khuất cuối phố.', rewardSummary: '', eventType: 'RoamingHero' });
  }
  const goalVi = GOAL_LABELS[pending.goal] || 'Tự do du hành';
  if (key === 'discuss') {
    const exp = Math.round(ROAMING_HERO_REWARD.exp * atmosphereExpMult(pending));
    addExp(state, exp);
    adjustAffinity(state, hero.id, ROAMING_HERO_REWARD.affinity);
    return finishChoice(state, {
      ok: true,
      title: `Luận đạo cùng ${hero.nameVi}`,
      locationName,
      narrative: `${hero.nameVi} kể về hành trình (${goalVi.toLowerCase()}), rồi điểm cho ngươi một chỗ bế tắc trong tâm pháp.`,
      rewardSummary: `+${exp} Tu Vi, +${ROAMING_HERO_REWARD.affinity} giao tình`,
      eventType: 'RoamingHero'
    });
  }
  sink(state, ROAMING_HERO_REWARD.treatCost, 'stroll.treat', `Mời ${hero.nameVi} rượu trà`);
  addFame(state, ROAMING_HERO_REWARD.fame);
  adjustAffinity(state, hero.id, ROAMING_HERO_REWARD.treatAffinity);
  return finishChoice(state, {
    ok: true,
    title: `Chén trà cùng ${hero.nameVi}`,
    locationName,
    narrative: `${hero.nameVi} nâng chén cảm tạ. Chuyện ngươi đãi người lữ hành lan khắp quán.`,
    rewardSummary: `-${ROAMING_HERO_REWARD.treatCost} linh thạch, +${ROAMING_HERO_REWARD.fame} danh, +${ROAMING_HERO_REWARD.treatAffinity} giao tình`,
    eventType: 'RoamingHero'
  });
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
    const drop = rollRareBeastDrop(state, pending);
    const dropLine = drop ? `, +1 ${drop.nameVi}` : '';
    const dropText = drop ? ` Trong xác yêu thú còn sót lại ${drop.nameVi}.` : '';
    return finishChoice(state, { ok: true, title: 'Trấn xong yêu thú', locationName, narrative: `Yêu thú bị áp xuống, dân chợ gom một ít linh thạch tạ ơn.${dropText}`, rewardSummary: `+25 linh thạch, +6 Tu Vi, +4 danh, mệt +10, +6 thiện duyên${dropLine}`, eventType: 'BeastRaid', fatigueDelta: 10 });
  }
  if (pending.eventType === 'RoamingHero' && (key === 'discuss' || key === 'treat')) {
    return resolveRoamingHero(state, pending, key);
  }
  if (pending.eventType === 'BeastRaid' && key === 'appease') {
    sink(state, 30, 'stroll.appease', 'Hóa giải yêu thú');
    addStress(state, -8);
    recordKarmaAction(state, { virtueDelta: 4, sinDelta: 0, delayDays: 8, reasonVi: `Hóa giải yêu thú ôn hòa tại ${locationName}` });
    return finishChoice(state, { ok: true, title: 'Hóa giải êm', locationName, narrative: 'Ngươi bỏ linh thạch và một nắm lương, yêu thú ngậm mồi bỏ đi.', rewardSummary: '-30 linh thạch, tâm -8, +4 thiện duyên', eventType: 'BeastRaid', stressRelief: 8 });
  }
  if (pending.eventType === 'Epiphany' && key === 'comprehend') {
    const exp = Math.round(22 * atmosphereExpMult(pending));
    addExp(state, exp);
    addStress(state, -8);
    return finishChoice(state, { ok: true, title: 'Kiếm ý nhập tâm', locationName, narrative: 'Đường kiếm trong gió ghim vào thức hải một khắc rồi tan.', rewardSummary: `+${exp} Tu Vi, tâm -8`, eventType: 'Epiphany', stressRelief: 8 });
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
        impactHint: 'Kiểm chứng tại Phường Thị hoặc mục Thiên Cơ.',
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

