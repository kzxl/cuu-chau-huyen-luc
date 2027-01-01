/**
 * Canonical element codes (English) plus readers for legacy Vietnamese codes and display labels.
 * Pure ES2022. Compare elements only after `normalizeElement`, never as raw Vietnamese text.
 */

export const ELEMENT = Object.freeze({
  METAL: 'metal',
  WOOD: 'wood',
  WATER: 'water',
  FIRE: 'fire',
  EARTH: 'earth',
  THUNDER: 'thunder',
  MOON: 'moon',
  VOID: 'void',
});

export const VALID_ELEMENT_CODES = Object.freeze(Object.values(ELEMENT));

/** Legacy accented Vietnamese save/data codes -> canonical codes. */
export const LEGACY_ELEMENT_MAP = Object.freeze({
  kim: 'metal',
  'mộc': 'wood',
  'thủy': 'water',
  'hỏa': 'fire',
  'thổ': 'earth',
  'lôi': 'thunder',
  'nguyệt': 'moon',
  'hư': 'void',
});

/** Canonical code -> legacy Vietnamese code (the form older saves and data tables store). */
export const ELEMENT_TO_LEGACY = Object.freeze(
  Object.fromEntries(Object.entries(LEGACY_ELEMENT_MAP).map(([legacy, code]) => [code, legacy]))
);

export const ELEMENT_LABELS = Object.freeze({
  vi: Object.freeze({ metal: 'Kim', wood: 'Mộc', water: 'Thủy', fire: 'Hỏa', earth: 'Thổ', thunder: 'Lôi', moon: 'Nguyệt', void: 'Hư' }),
  en: Object.freeze({ metal: 'Metal', wood: 'Wood', water: 'Water', fire: 'Fire', earth: 'Earth', thunder: 'Thunder', moon: 'Moon', void: 'Void' }),
  zh: Object.freeze({ metal: '金', wood: '木', water: '水', fire: '火', earth: '土', thunder: '雷', moon: '月', void: '虚' }),
});

const VALID_SET = new Set(VALID_ELEMENT_CODES);
const ALIASES = new Map();
for (const [legacy, code] of Object.entries(LEGACY_ELEMENT_MAP)) ALIASES.set(legacy, code);
// Older Vietnamese tone placement (thuỷ / hoả) and the Chinese labels read the same.
ALIASES.set('thuỷ', 'water');
ALIASES.set('hoả', 'fire');
for (const [code, label] of Object.entries(ELEMENT_LABELS.zh)) ALIASES.set(label, code);

/**
 * Canonical element code for an English code, a legacy Vietnamese code, or a display label
 * (`'Hỏa'`, `'hỏa'`, `'Fire'`, `'火'`). Unknown or non-string input returns null. Idempotent.
 */
export function normalizeElement(raw) {
  if (typeof raw !== 'string') return null;
  const key = raw.normalize('NFC').trim().toLowerCase();
  if (!key) return null;
  if (VALID_SET.has(key)) return key;
  return ALIASES.get(key) ?? null;
}

export function isValidElement(raw) {
  return normalizeElement(raw) !== null;
}

/** Legacy Vietnamese code (`'hỏa'`) for any accepted element input, or null. */
export function toLegacyElement(raw) {
  const code = normalizeElement(raw);
  return code ? ELEMENT_TO_LEGACY[code] : null;
}

/** Display label for an element in `vi` (default), `en`, or `zh`; empty string when unknown. */
export function elementLabel(code, locale = 'vi') {
  const canonical = normalizeElement(code);
  if (!canonical) return '';
  const table = ELEMENT_LABELS[locale] ?? ELEMENT_LABELS.vi;
  return table[canonical] ?? ELEMENT_LABELS.vi[canonical];
}

/** Generating cycle (Tương Sinh): metal -> water -> wood -> fire -> earth -> metal. */
export const ELEMENT_GENERATES = Object.freeze({
  metal: 'water',
  water: 'wood',
  wood: 'fire',
  fire: 'earth',
  earth: 'metal',
});

/** Countering cycle (Tương Khắc): metal -> wood -> earth -> water -> fire -> metal. */
export const ELEMENT_COUNTERS = Object.freeze({
  metal: 'wood',
  wood: 'earth',
  earth: 'water',
  water: 'fire',
  fire: 'metal',
});

/**
 * Relation of `from` acting on `to`: `'same'`, `'generate'` (from feeds to), `'counter'` (from suppresses to),
 * or `'neutral'`. Thunder, moon, and void sit outside the five-phase cycles and read neutral unless identical.
 * Unknown input reads neutral.
 */
export function elementRelation(from, to) {
  const a = normalizeElement(from);
  const b = normalizeElement(to);
  if (!a || !b) return 'neutral';
  if (a === b) return 'same';
  if (ELEMENT_GENERATES[a] === b) return 'generate';
  if (ELEMENT_COUNTERS[a] === b) return 'counter';
  return 'neutral';
}

/**
 * Combat counter table (multi-target): attacker element -> defender elements it beats.
 * Extends the five-phase cycle with thunder and moon; void counters nothing and is countered by nothing.
 * Single source of truth for combat matchups; `skills/catalog.js` derives its legacy table from it.
 * Meridian Qi-flow keeps using the five-phase `ELEMENT_COUNTERS` via `elementRelation`.
 */
export const ELEMENT_COUNTERS_EXT = Object.freeze({
  metal: Object.freeze(['wood']),
  wood: Object.freeze(['earth']),
  earth: Object.freeze(['water', 'thunder']),
  water: Object.freeze(['fire']),
  fire: Object.freeze(['metal']),
  thunder: Object.freeze(['water', 'wood']),
  moon: Object.freeze(['fire', 'earth']),
});

/**
 * Combat matchup of `attacker` against `defender` using `ELEMENT_COUNTERS_EXT`:
 * `'advantage'` (attacker counters defender), `'disadvantage'` (defender counters attacker), or `'neutral'`.
 * Unknown input reads neutral.
 */
export function elementMatchup(attacker, defender) {
  const a = normalizeElement(attacker);
  const b = normalizeElement(defender);
  if (!a || !b) return 'neutral';
  if (ELEMENT_COUNTERS_EXT[a]?.includes(b)) return 'advantage';
  if (ELEMENT_COUNTERS_EXT[b]?.includes(a)) return 'disadvantage';
  return 'neutral';
}

/** World-data color codes (ley lines, celestial phenomena, gates) -> canonical element codes. */
export const COLOR_TO_ELEMENT = Object.freeze({
  jade: 'wood',
  azure: 'water',
  crimson: 'fire',
  gold: 'metal',
  amber: 'earth',
  violet: 'thunder',
});
