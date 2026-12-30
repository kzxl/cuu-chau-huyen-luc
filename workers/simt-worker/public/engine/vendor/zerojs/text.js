// @ts-check

/** @param {string} str */
export function stripDiacritics(str) {
  return str.replace(/[đĐ]/g, (value) => value === 'đ' ? 'd' : 'D').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** @param {string} str @param {{ separator?: string, maxLength?: number }} [options] */
export function slugify(str, { separator = '-', maxLength = 0 } = {}) {
  const sep = String(separator);
  let slug = stripDiacritics(str).toLowerCase().replace(/[^a-z0-9]+/g, sep).replace(new RegExp(`^(?:${escapeRegExp(sep)})+|(?:${escapeRegExp(sep)})+$`, 'g'), '');
  if (maxLength > 0 && slug.length > maxLength) {
    slug = slug.slice(0, maxLength);
    if (sep) slug = slug.replace(new RegExp(`${escapeRegExp(sep)}+$`), '');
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

/** @param {number} bytes @param {{ decimals?: number }} [options] */
export function formatBytes(bytes, { decimals = 1 } = {}) {
  if (!Number.isFinite(bytes) || bytes < 0) throw new RangeError('bytes must be a finite non-negative number');
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 100) throw new RangeError('decimals must be an integer from 0 to 100');
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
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
