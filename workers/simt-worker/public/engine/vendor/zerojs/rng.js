// @ts-check

const MASK64 = 0xffffffffffffffffn;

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
  if (!(total > 0)) {
    throw new RangeError('pickWeighted requires positive total weight');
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
  return { nextUint32, next, nextInt, pick, chance, pickWeighted, shuffleInPlace, getState: () => state >>> 0, setState: (s) => { state = Number(s) >>> 0; } };
}

/** @param {number | bigint | string} seed */
export function createSplitMix64(seed) {
  let state;
  try { state = (typeof seed === 'string' ? BigInt(seed.startsWith('0x') ? seed : `0x${seed}`) : BigInt(seed)) & MASK64; }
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
  return {
    nextUint64,
    nextUint32: () => Number(nextUint64() >> 32n) >>> 0,
    next,
    nextInt, pick, chance, pickWeighted, shuffleInPlace,
    getState: () => state.toString(16).padStart(16, '0'),
    setState: (value) => { try { state = (typeof value === 'bigint' ? value : BigInt(value.startsWith('0x') ? value : `0x${value}`)) & MASK64; } catch { throw new RangeError('state must be hexadecimal or bigint'); } },
  };
}
