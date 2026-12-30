import { clamp } from '@kzxl/zerojs/math';
import { formatDateShort } from './clock.js';
import { findCity } from './world-data.js';

export function clampFinite(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return clamp(value, min, max);
}

export function pushBounded(arr, item, maxLen) {
  arr.push(item);
  if (arr.length > maxLen) {
    arr.splice(0, arr.length - maxLen);
  }
  return arr;
}

export function logChronicle(state, title, narrative, cityId = null, cap = 120) {
  if (!Array.isArray(state.chronicle)) state.chronicle = [];
  const cid = cityId ?? state.player?.currentCityId ?? 1;
  pushBounded(state.chronicle, {
    dayIndex: state.clock?.dayIndex ?? 0,
    dateShort: formatDateShort(state.clock),
    title,
    narrative,
    cityId: cid,
    nameVi: findCity(cid)?.nameVi ?? ''
  }, cap);
}
