// @ts-check

/** @param {number} value @param {number} min @param {number} max */
export function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
/** @param {number} value @param {number} min @param {number} max */
export function clampInt(value, min, max) {
  const lo = Math.trunc(min);
  const hi = Math.trunc(max);
  return clamp(Math.trunc(value), lo, hi);
}
/** @param {number} value @param {string} [label] */
export function assertSafeInt(value, label = 'value') { if (!Number.isSafeInteger(value)) throw new RangeError(`${label} must be a safe integer`); return value; }
/** @param {number} a @param {number} b */
export function addSafe(a, b) { assertSafeInt(a, 'a'); assertSafeInt(b, 'b'); return assertSafeInt(a + b, 'result'); }
/** @param {number} a @param {number} b */
export function subSafe(a, b) { assertSafeInt(a, 'a'); assertSafeInt(b, 'b'); return assertSafeInt(a - b, 'result'); }
/** @param {number} a @param {number} b */
export function mulSafe(a, b) { assertSafeInt(a, 'a'); assertSafeInt(b, 'b'); return assertSafeInt(a * b, 'result'); }
/** @param {number} a @param {number} b */
export function divFloor(a, b) { assertSafeInt(a, 'a'); assertSafeInt(b, 'b'); if (b === 0) throw new RangeError('b must not be zero'); return Math.floor(a / b); }

/** @param {number} value @param {number} permille @param {'round'|'floor'|'ceil'|'trunc'} [mode] */
export function scalePermille(value, permille, mode = 'round') {
  assertSafeInt(value, 'value'); assertSafeInt(permille, 'permille');
  if (mode !== 'round' && mode !== 'floor' && mode !== 'ceil' && mode !== 'trunc') throw new RangeError('unknown rounding mode');
  const product = value * permille;
  let result;
  if (Number.isSafeInteger(product) && Math.abs(product) <= Number.MAX_SAFE_INTEGER - 1000) {
    if (mode === 'round') result = Math.sign(product) * Math.floor((Math.abs(product) + 500) / 1000);
    else if (mode === 'floor') result = Math.floor(product / 1000);
    else if (mode === 'ceil') result = Math.ceil(product / 1000);
    else result = Math.trunc(product / 1000);
  } else {
    const p = BigInt(value) * BigInt(permille);
    const divisor = 1000n;
    let q = p / divisor;
    const rem = p % divisor;
    if (mode === 'round' && (rem < 0n ? -rem : rem) >= 500n) q += p < 0n ? -1n : 1n;
    else if (mode === 'floor' && rem < 0n) q -= 1n;
    else if (mode === 'ceil' && rem > 0n) q += 1n;
    result = Number(q);
  }
  return assertSafeInt(result, 'result');
}

/** @param {number} year @param {number} month @param {number} day */
export function toDayIndex360(year, month, day) { return (year - 1) * 360 + (month - 1) * 30 + (day - 1); }
/** @param {number} dayIndex */
export function fromDayIndex360(dayIndex) { const idx = Math.max(0, Math.trunc(dayIndex)); return { year: Math.floor(idx / 360) + 1, month: Math.floor((idx % 360) / 30) + 1, day: (idx % 30) + 1 }; }
/** @param {{ year: number, month: number, day: number }} date @param {number} days */
export function addDays360(date, days) { return fromDayIndex360(toDayIndex360(date.year, date.month, date.day) + Math.trunc(days)); }
