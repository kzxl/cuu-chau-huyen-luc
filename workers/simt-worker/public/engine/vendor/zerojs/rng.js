// @ts-check

const MASK64 = 0xffffffffffffffffn;
const FNV64_OFFSET = 0xcbf29ce484222325n;
const FNV64_PRIME = 0x100000001b3n;

/**
 * Normalizes a fork salt into an unsigned 64-bit bigint (pure, deterministic).
 * Strings use FNV-1a 64 over UTF-16 code units; safe integers and bigints map two's-complement;
 * other numbers (fractions, NaN, Infinity) hash their canonical string form.
 * @param {string | number | bigint} salt
 * @returns {bigint}
 */
function saltToUint64(salt) {
  if (typeof salt === 'bigint') return salt & MASK64;
  if (typeof salt === 'number' && Number.isSafeInteger(salt)) return BigInt(salt) & MASK64;
  if (typeof salt !== 'string' && typeof salt !== 'number') throw new TypeError('salt must be a string, number, or bigint');
  const str = typeof salt === 'string' ? salt : `n:${String(salt)}`;
  let h = FNV64_OFFSET;
  for (let i = 0; i < str.length; i += 1) h = ((h ^ BigInt(str.charCodeAt(i))) * FNV64_PRIME) & MASK64;
  return h;
}

/** SplitMix64 finalizer. @param {bigint} z @returns {bigint} */
function mix64(z) {
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK64;
  return (z ^ (z >> 31n)) & MASK64;
}

/** MurmurHash3 fmix32 finalizer. @param {number} h @returns {number} */
function mix32(h) {
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Shared weighted selection helper over a deterministic next() float in [0, 1).
 * @param {() => number} next
 * @param {readonly any[]} entries
 * @param {((entry: any) => number) | null} [weightOf]
 */
function pickWeightedWith(next, entries, weightOf = null) {
  if (!entries || entries.length === 0) {
    throw new RangeError('pickWeighted requires a non-empty array');
  }
  let total = 0;
  for (let i = 0; i < entries.length; i += 1) {
    const w = weightOf ? weightOf(entries[i]) : entries[i]?.weight;
    if (Number.isFinite(w) && w > 0) total += w;
  }
  if (!(total > 0) || !Number.isFinite(total)) {
    throw new RangeError('pickWeighted requires a finite positive total weight');
  }
  let r = next() * total;
  let lastValidIdx = -1;
  for (let i = 0; i < entries.length; i += 1) {
    const w = weightOf ? weightOf(entries[i]) : entries[i]?.weight;
    if (!(Number.isFinite(w) && w > 0)) continue;
    lastValidIdx = i;
    if (r < w) return weightOf ? entries[i] : entries[i].value;
    r -= w;
  }
  const chosen = entries[lastValidIdx];
  return weightOf ? chosen : chosen.value;
}

/** @param {number} seed */
export function createMulberry32(seed) {
  let state = Number(seed) >>> 0;
  /** @returns {number} */
  function nextUint32() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
  /** @returns {number} */
  function next() { return nextUint32() / 4294967296; }
  /** @param {number} min @param {number} max */
  function nextInt(min, max) { if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) throw new RangeError('min and max must be ordered integers'); return min + Math.floor(next() * (max - min + 1)); }
  /** @template T @param {readonly T[] | null | undefined} arr @returns {T | null} */
  function pick(arr) { return arr?.length ? arr[nextInt(0, arr.length - 1)] : null; }
  /** @param {number} probability */
  function chance(probability) { return probability <= 0 ? false : probability >= 1 ? true : next() < probability; }
  /** @param {readonly any[]} entries @param {((entry: any) => number) | null} [weightOf] */
  function pickWeighted(entries, weightOf = null) { return pickWeightedWith(next, entries, weightOf); }
  /** @template T @param {T[]} arr @returns {T[]} */
  function shuffleInPlace(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = nextInt(0, i); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }
  /** Independent copy at the identical state; the parent is not advanced. */
  function clone() { return createMulberry32(state >>> 0); }
  /**
   * Deterministic independent child derived from current state + salt; the parent is not advanced.
   * @param {string | number | bigint} [salt]
   */
  function fork(salt = 0) {
    const s64 = saltToUint64(salt);
    const salt32 = (Number(s64 & 0xffffffffn) ^ mix32((Number(s64 >> 32n) ^ 0x7f4a7c15) >>> 0)) >>> 0;
    return createMulberry32(mix32((state ^ mix32((salt32 + 0x9e3779b9) >>> 0)) >>> 0));
  }
  return { nextUint32, next, nextInt, pick, chance, pickWeighted, shuffleInPlace, clone, fork, getState: () => state >>> 0, setState: (s) => { state = Number(s) >>> 0; } };
}

/** @param {number | bigint | string} seed */
export function createSplitMix64(seed) {
  /** @param {number | bigint | string} raw */
  const parseState = (raw) => {
    if (typeof raw === 'bigint') return raw & MASK64;
    if (typeof raw === 'number') return BigInt(raw) & MASK64;
    const s = raw.trim();
    return BigInt(s.startsWith('0x') || s.startsWith('0X') ? s : `0x${s}`) & MASK64;
  };
  let state;
  try { state = parseState(seed); }
  catch { throw new RangeError('seed must be a number, bigint, or hexadecimal string'); }
  /** @returns {bigint} */
  function nextUint64() {
    state = (state + 0x9e3779b97f4a7c15n) & MASK64;
    let z = state;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK64;
    return (z ^ (z >> 31n)) & MASK64;
  }
  /** @returns {number} */
  function next() { return Number(nextUint64() >> 11n) / 9007199254740992; }
  /** @param {number} min @param {number} max */
  function nextInt(min, max) { if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) throw new RangeError('min and max must be ordered integers'); return min + Math.floor(next() * (max - min + 1)); }
  /** @template T @param {readonly T[] | null | undefined} arr @returns {T | null} */
  function pick(arr) { return arr?.length ? arr[nextInt(0, arr.length - 1)] : null; }
  /** @param {number} probability */
  function chance(probability) { return probability <= 0 ? false : probability >= 1 ? true : next() < probability; }
  /** @param {readonly any[]} entries @param {((entry: any) => number) | null} [weightOf] */
  function pickWeighted(entries, weightOf = null) { return pickWeightedWith(next, entries, weightOf); }
  /** @template T @param {T[]} arr @returns {T[]} */
  function shuffleInPlace(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = nextInt(0, i); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }
  /** Independent copy at the identical state; the parent is not advanced. */
  function clone() { return createSplitMix64(state); }
  /**
   * Deterministic independent child derived from current state + salt; the parent is not advanced.
   * @param {string | number | bigint} [salt]
   */
  function fork(salt = 0) {
    return createSplitMix64(mix64(state ^ mix64((saltToUint64(salt) + 0x632be59bd9b4e019n) & MASK64)));
  }
  return {
    nextUint64,
    clone, fork,
    nextUint32: () => Number(nextUint64() >> 32n) >>> 0,
    next,
    nextInt, pick, chance, pickWeighted, shuffleInPlace,
    getState: () => state.toString(16).padStart(16, '0'),
    setState: (value) => { try { state = parseState(value); } catch { throw new RangeError('state must be a number, bigint, or hexadecimal string'); } },
  };
}
