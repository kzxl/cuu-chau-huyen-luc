// @ts-check

/** @param {string} str */
export function stripDiacritics(str) {
  return str.replace(/[đĐ]/g, (value) => value === 'đ' ? 'd' : 'D').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const NON_ALNUM_RE = /[^a-z0-9]+/g;
const DEFAULT_TRIM_RE = /^-+|-+$/g;
const DEFAULT_TRAILING_RE = /-+$/;

/** @param {string} str @param {{ separator?: string, maxLength?: number }} [options] */
export function slugify(str, { separator = '-', maxLength = 0 } = {}) {
  const sep = String(separator);
  const isDefault = sep === '-';
  let slug = stripDiacritics(str).toLowerCase().replace(NON_ALNUM_RE, () => sep);
  if (sep) {
    const trimRe = isDefault ? DEFAULT_TRIM_RE : new RegExp(`^(?:${escapeRegExp(sep)})+|(?:${escapeRegExp(sep)})+$`, 'g');
    slug = slug.replace(trimRe, '');
  }
  if (maxLength > 0 && slug.length > maxLength) {
    slug = slug.slice(0, maxLength);
    if (sep) {
      const trailRe = isDefault ? DEFAULT_TRAILING_RE : new RegExp(`(?:${escapeRegExp(sep)})+$`);
      slug = slug.replace(trailRe, '');
    }
  }
  return slug;
}

/** @param {string} value */
function escapeRegExp(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/** @param {number} value @param {{ sep?: string, sign?: boolean }} [options] */
export function formatInt(value, { sep = '.', sign = false } = {}) {
  if (!Number.isSafeInteger(value)) throw new RangeError('value must be a finite safe integer');
  const negative = value < 0;
  const prefix = negative ? '-' : sign && value > 0 ? '+' : '';
  const abs = negative ? -value : value;
  if (abs < 1000) return `${prefix}${abs}`;
  const digits = String(abs);
  let out = '';
  let end = digits.length;
  while (end > 3) {
    out = sep + digits.slice(end - 3, end) + out;
    end -= 3;
  }
  return prefix + digits.slice(0, end) + out;
}

/**
 * Coerces number | numeric string | bigint into a finite number, or null when unusable.
 * @param {unknown} value
 * @returns {number | null}
 */
function toFiniteOrNull(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'bigint') { const n = Number(value); return Number.isFinite(n) ? n : null; }
  if (typeof value === 'string') {
    if (value.trim() === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Lenient `formatInt`: rounds via Math.round and returns `fallback` for null/undefined/empty/NaN/
 * non-finite/non-numeric input or values outside the safe-integer range. Never throws on value input.
 * @param {unknown} value
 * @param {{ sep?: string, sign?: boolean, fallback?: string }} [options]
 * @returns {string}
 */
export function formatIntSafe(value, { sep = '.', sign = false, fallback = '0' } = {}) {
  const n = toFiniteOrNull(value);
  if (n === null) return fallback;
  const rounded = Math.round(n);
  if (!Number.isSafeInteger(rounded)) return fallback;
  return formatInt(rounded === 0 ? 0 : rounded, { sep, sign });
}

/**
 * Compact human number formatting (e.g. 12500 -> '12,5K'). Trailing fractional zeros are trimmed.
 * @param {unknown} value
 * @param {{ decimals?: number, sign?: boolean, decimalSep?: string, units?: readonly string[], fallback?: string }} [options]
 * @returns {string}
 */
export function formatCompact(value, { decimals = 1, sign = false, decimalSep = ',', units = ['', 'K', 'M', 'B', 'T'], fallback = '0' } = {}) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 20) throw new RangeError('decimals must be an integer from 0 to 20');
  if (!Array.isArray(units) || units.length === 0) throw new RangeError('units must be a non-empty array');
  const n = toFiniteOrNull(value);
  if (n === null) return fallback;
  let abs = Math.abs(n);
  let tier = 0;
  while (abs >= 1000 && tier < units.length - 1) { abs /= 1000; tier += 1; }
  const prefix = n < 0 ? '-' : sign ? '+' : '';
  // Values >= 1e21 produce exponential notation from toFixed(); format without appending a unit suffix twice.
  if (abs >= 1e21) return prefix + n.toExponential(decimals).replace(/^\-/, '').replace('.', decimalSep);
  let fixed = abs.toFixed(decimals);
  // Rounding may carry into the next tier (e.g. 999999 -> '1000.0K' -> '1M').
  if (Number(fixed) >= 1000 && tier < units.length - 1) { abs = Number(fixed) / 1000; tier += 1; fixed = abs.toFixed(decimals); }
  if (fixed.includes('.')) fixed = fixed.replace(/0+$/, '').replace(/\.$/, '');
  if (fixed === '0') return '0';
  return prefix + fixed.replace('.', decimalSep) + units[tier];
}

/** Search-key normalization: diacritics stripped, lowercased, trimmed, inner whitespace collapsed. @param {unknown} str @returns {string} */
export function normalizeSearch(str) {
  return stripDiacritics(String(str ?? '')).toLowerCase().trim().replace(/\s+/g, ' ');
}

/** @param {number} bytes @param {{ decimals?: number }} [options] */
export function formatBytes(bytes, { decimals = 1 } = {}) {
  if (!Number.isFinite(bytes) || bytes < 0) throw new RangeError('bytes must be a finite non-negative number');
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 100) throw new RangeError('decimals must be an integer from 0 to 100');
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.max(0, Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1));
  const value = bytes / (1024 ** index);
  return `${index === 0 ? String(value) : value.toFixed(decimals)} ${units[index]}`;
}

/** @param {string} query @param {string} target */
export function fuzzyScore(query, target) {
  const q = stripDiacritics(query).toLowerCase();
  const t = stripDiacritics(target).toLowerCase();
  if (!q) return 1;
  let qi = 0; let score = 0; let run = 0; let first = -1; let previous = -2;
  for (let i = 0; i < t.length && qi < q.length; i += 1) {
    if (t[i] !== q[qi]) { run = 0; continue; }
    if (first < 0) first = i;
    const boundary = i === 0 || /[\s_./-]/.test(t[i - 1]);
    run = i === previous + 1 ? run + 1 : 1;
    score += 10 + run * 10 + (boundary ? 8 : 0);
    previous = i; qi += 1;
  }
  return qi === q.length ? score + (first === 0 ? 30 : 0) : 0;
}

/** @param {string} str */
export function escapeHtml(str) { return str.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char); }

/** @param {string} str @param {number} maxLength @param {string} [ellipsis] */
export function truncate(str, maxLength, ellipsis = '…') {
  if (!Number.isInteger(maxLength) || maxLength < 0) throw new RangeError('maxLength must be a non-negative integer');
  const points = Array.from(str);
  if (points.length <= maxLength) return str;
  const suffix = Array.from(ellipsis).slice(0, maxLength);
  return points.slice(0, maxLength - suffix.length).join('') + suffix.join('');
}
