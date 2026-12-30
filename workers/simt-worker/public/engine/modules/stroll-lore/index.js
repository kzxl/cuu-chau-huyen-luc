/**
 * Strange tales of the eleven continents: which story a stroll meets, what the player has already found, and
 * where the leads point. The stories are data, one file per continent; world-mystic.js pays rewards and costs.
 *
 * Codes are save data: add new ones, never rename or remove. A code that no longer exists is skipped.
 * File names, continent codes, story codes, stage keys, and flags are English. Player-facing text stays Vietnamese.
 */
import { findCity } from '../../core/world-data.js';
import { pushBounded } from '../../core/state-utils.js';
import centralEarth from './central-earth.js';
import farNorth from './far-north.js';
import sacredChant from './sacred-chant.js';
import myriadIsles from './myriad-isles.js';
import starSands from './star-sands.js';
import mistHidden from './mist-hidden.js';
import crimsonSun from './crimson-sun.js';
import thunderPlain from './thunder-plain.js';
import featheredSerpent from './feathered-serpent.js';
import primordialWilds from './primordial-wilds.js';
import endlessNight from './endless-night.js';

export const STROLL_LORE = [centralEarth, farNorth, sacredChant, myriadIsles, starSands, mistHidden, crimsonSun, thunderPlain, featheredSerpent, primordialWilds, endlessNight];

/** Tales to hear on a continent before its first and second secret place can be found. */
export const HIDDEN_NEEDS = [4, 8];

const RECENT_CAP = 6;
const MYSTERY_CHANCE = 30;
const CHECK_BASE = { easy: 75, normal: 60, hard: 42 };

export const LORE_RANKS = [
  { min: 0, titleVi: 'Lữ Khách' },
  { min: 10, titleVi: 'Tầm Kỳ Khách' },
  { min: 30, titleVi: 'Thám U Sĩ' },
  { min: 60, titleVi: 'Dị Văn Học Sĩ' },
  { min: 100, titleVi: 'Bác Vật Chân Nhân' },
  { min: 150, titleVi: 'Cửu Châu Hành Giả' }
];

const byContinent = new Map(STROLL_LORE.map((lore) => [lore.continent, lore]));
const indexBy = (key) => new Map(STROLL_LORE.flatMap((lore) => lore[key].map((entry) => [entry.code, { ...entry, continent: lore.continent }])));
const tales = indexBy('tales');
const mysteries = indexBy('mysteries');
const traces = indexBy('traces');
const hiddenPlaces = indexBy('hidden');
const relics = indexBy('relics');

export const LORE_TOTAL = tales.size + mysteries.size + traces.size + hiddenPlaces.size;
export const RELIC_TOTAL = relics.size;

export const loreOf = (continent) => byContinent.get(continent) ?? null;
export const findTrace = (code) => traces.get(code) ?? null;
export const findRelic = (code) => relics.get(code) ?? null;

/** Story of a pending stroll with its current stage, or null when it no longer exists. */
export function findStory(kind, code, stageKey) {
  if (kind === 'Tale') return stageOf(tales.get(code), tales.get(code));
  if (kind === 'Mystery') return stageOf(mysteries.get(code), mysteries.get(code)?.stages[stageKey]);
  return null;
}

function stageOf(story, stage) {
  return story && stage ? { story, stage } : null;
}

/** found: code -> day first found, for all four kinds. leads: traces not followed to the end yet, oldest first. */
export function ensureStrollLore(state) {
  const raw = state.strollLore;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) state.strollLore = {};
  const lore = state.strollLore;
  if (!lore.found || typeof lore.found !== 'object' || Array.isArray(lore.found)) lore.found = {};
  if (!Array.isArray(lore.leads)) lore.leads = [];
  if (!Array.isArray(lore.recent)) lore.recent = [];
  return lore;
}

export const isFound = (state, code) => Boolean(state.strollLore?.found?.[code]);

const countFound = (state, entries) => entries.reduce((sum, entry) => sum + (isFound(state, entry.code) ? 1 : 0), 0);

export function countDiscoveries(state) {
  return [tales, mysteries, traces, hiddenPlaces].reduce((sum, index) => sum + countFound(state, [...index.values()]), 0);
}

export function loreRank(count) {
  return LORE_RANKS.filter((rank) => count >= rank.min).at(-1);
}

export function openLeads(state) {
  const codes = state.strollLore?.leads;
  if (!Array.isArray(codes)) return [];
  return codes.map(findTrace).filter((trace) => trace && !isFound(state, trace.code));
}

/** Relics have no record of their own: owning one means that its story, trail or secret place was finished. */
export function relicHolders(continent) {
  const lore = loreOf(continent);
  const holder = (kindVi) => (entry) => ({ code: entry.code, relic: relics.get(entry.relic), kindVi, entry });
  return [
    ...lore.mysteries.map(holder('Kỳ án')),
    ...lore.traces.map(holder('Dấu vết')),
    ...lore.hidden.map(holder('Ẩn cảnh'))
  ];
}

export function continentProgress(state, continent) {
  const lore = loreOf(continent);
  const holders = relicHolders(continent);
  const part = (entries) => ({ found: countFound(state, entries), total: entries.length });
  return { tales: part(lore.tales), mysteries: part(lore.mysteries), traces: part(lore.traces), hidden: part(lore.hidden), relics: part(holders) };
}

/** What this very city holds for a stroll right now, before any luck is involved. */
export function certainFind(state, city) {
  const trace = openLeads(state).find((entry) => entry.toCityId === city.id);
  if (trace) return { kind: 'Trace', entry: trace };
  const lore = loreOf(city.continent);
  if (!lore) return null;
  const heard = countFound(state, lore.tales);
  const index = lore.hidden.findIndex((entry, i) => entry.cityId === city.id && heard >= HIDDEN_NEEDS[i] && !isFound(state, entry.code));
  return index < 0 ? null : { kind: 'Hidden', entry: hiddenPlaces.get(lore.hidden[index].code) };
}

/**
 * Next story for a stroll from this city: new ones first, never one of the last few. A tale tied to another city
 * of the continent comes only when nothing new is left here; storyPlace tells where it happens.
 */
export function pickStory(state, city, rng) {
  const lore = loreOf(city.continent);
  if (!lore) return null;
  const { recent } = ensureStrollLore(state);
  const isFresh = (entry) => !recent.includes(entry.code);
  const isHere = (entry) => entry.cityId == null || entry.cityId === city.id;
  const openMysteries = lore.mysteries.filter((entry) => !isFound(state, entry.code) && isFresh(entry));
  const isMystery = rng.nextInt(0, 99) < MYSTERY_CHANCE && openMysteries.length > 0;
  let pool = openMysteries;
  if (!isMystery) {
    const fresh = lore.tales.filter(isFresh);
    const unheard = fresh.filter((entry) => !isFound(state, entry.code));
    pool = [unheard.filter(isHere), unheard, fresh].find((entries) => entries.length > 0) ?? [];
  }
  if (pool.length === 0) return null;
  const entry = rng.pick(pool);
  pushBounded(recent, entry.code, RECENT_CAP);
  return { kind: isMystery ? 'Mystery' : 'Tale', code: entry.code };
}

/** Where a story happens: its own city if it has one, in the district that its first text names. */
export function storyPlace(kind, code, city, spot) {
  const { story, stage } = findStory(kind, code, 'start');
  const home = findCity(story.cityId) ?? city;
  const named = home.sublocations.find((name) => stage.textVi.includes(name));
  return { home, spot: named ?? (home.id === city.id ? spot : home.sublocations[0]) };
}

export function pickAmbient(continent, place, rng) {
  const lines = loreOf(continent)?.ambient;
  return lines?.length ? fillPlace(rng.pick(lines), place) : null;
}

export const fillPlace = (text, place) => text.replaceAll('{place}', place);

/** Choices open to a player who holds these flags; index is the position in the data and the key of the choice. */
export function openChoices(stage, flags = []) {
  return stage.choices.map((entry, index) => ({ entry, index })).filter(({ entry }) => !entry.needs || flags.includes(entry.needs));
}

export function checkChance(state, check) {
  const value = Number(state.player?.attributes?.[check.attr] ?? 50);
  return Math.max(10, Math.min(95, Math.round(CHECK_BASE[check.level] + (value - 50) * 0.8)));
}

/** Marks a find. Returns true only the first time. */
export function markFound(state, code) {
  const lore = ensureStrollLore(state);
  if (lore.found[code]) return false;
  lore.found[code] = Math.max(1, state.clock?.dayIndex ?? 1);
  lore.leads = lore.leads.filter((lead) => lead !== code);
  return true;
}

/** Adds a lead. Returns the trace, or null when it is already followed or finished. */
export function addLead(state, code) {
  const trace = findTrace(code);
  const lore = ensureStrollLore(state);
  if (!trace || lore.found[code] || lore.leads.includes(code)) return null;
  lore.leads.push(code);
  return trace;
}

/** Leads for the map: newest first, few enough to leave room for urgent events. */
export function leadSignals(state, limit = 3) {
  return openLeads(state).slice(-limit).reverse().map((trace) => ({ code: trace.code, titleVi: trace.titleVi, cityId: trace.toCityId }));
}

export const cityNameOf = (cityId) => findCity(cityId)?.nameVi ?? '';
