import { addDays360, fromDayIndex360, toDayIndex360 } from '@kzxl/zerojs/math';

export { DAYS_PER_YEAR, DAYS_PER_MONTH } from './time-balance.js';

const SOLAR_TERMS = [
  'Tiểu Hàn', 'Đại Hàn', 'Lập Xuân', 'Vũ Thủy', 'Kinh Trập', 'Xuân Phân',
  'Thanh Minh', 'Cốc Vũ', 'Lập Hạ', 'Tiểu Mãn', 'Mang Chủng', 'Hạ Chí',
  'Tiểu Thử', 'Đại Thử', 'Lập Thu', 'Xử Thử', 'Bạch Lộ', 'Thu Phân',
  'Hàn Lộ', 'Sương Giáng', 'Lập Đông', 'Tiểu Tuyết', 'Đại Tuyết', 'Đông Chí'
];

export function createDate(year, month, day) {
  return { year, month, day };
}

export function toDayIndex(date) {
  return toDayIndex360(date.year, date.month, date.day);
}

export function fromDayIndex(dayIndex) {
  return fromDayIndex360(dayIndex);
}

export function addDays(date, days) {
  return addDays360(date, days);
}

export function formatDateShort(date) {
  return `${String(date.day).padStart(2, '0')}/${String(date.month).padStart(2, '0')}/${date.year}`;
}

export function formatDateLong(date) {
  return `Ngày ${date.day} Tháng ${date.month} Năm ${date.year}`;
}

export function getSeason(month) {
  const keys = [
    ['spring', 'Xuân'],
    ['summer', 'Hạ'],
    ['autumn', 'Thu'],
    ['winter', 'Đông']
  ];
  const idx = Math.floor((((month - 1) % 12) + 12) % 12 / 3);
  return { key: keys[idx][0], label: keys[idx][1] };
}

export function getSolarTerm(date) {
  const idx = Math.floor(((date.month - 1) * 2 + Math.floor((date.day - 1) / 15)) % 24);
  return SOLAR_TERMS[idx];
}

/**
 * Canonical element of each solar term: the last term of every season (Cốc Vũ / Đại Thử / Sương Giáng /
 * Đại Hàn) is a Tứ Quý pivot ruled by earth; the rest follow their season (spring wood, summer fire,
 * autumn metal, winter water).
 */
const SOLAR_TERM_ELEMENTS = Object.freeze({
  'Lập Xuân': 'wood', 'Vũ Thủy': 'wood', 'Kinh Trập': 'wood', 'Xuân Phân': 'wood', 'Thanh Minh': 'wood', 'Cốc Vũ': 'earth',
  'Lập Hạ': 'fire', 'Tiểu Mãn': 'fire', 'Mang Chủng': 'fire', 'Hạ Chí': 'fire', 'Tiểu Thử': 'fire', 'Đại Thử': 'earth',
  'Lập Thu': 'metal', 'Xử Thử': 'metal', 'Bạch Lộ': 'metal', 'Thu Phân': 'metal', 'Hàn Lộ': 'metal', 'Sương Giáng': 'earth',
  'Lập Đông': 'water', 'Tiểu Tuyết': 'water', 'Đại Tuyết': 'water', 'Đông Chí': 'water', 'Tiểu Hàn': 'water', 'Đại Hàn': 'earth'
});

/** Canonical element of the solar term on `dayIndex` (a `{ year, month, day }` date is accepted too). */
export function getSolarTermElement(dayIndex) {
  const date = dayIndex && typeof dayIndex === 'object' ? dayIndex : fromDayIndex(Math.max(0, Math.trunc(Number(dayIndex) || 0)));
  return SOLAR_TERM_ELEMENTS[getSolarTerm(date)] ?? 'earth';
}

export function getEraTitle(year) {
  if (year < 190) return 'Linh Triều Sơ Khởi';
  if (year < 208) return 'Cửu Châu Đạo Kiếp';
  if (year < 220) return 'Xích Viêm Long Đấu';
  return 'Tiên Môn Đại Khai';
}
