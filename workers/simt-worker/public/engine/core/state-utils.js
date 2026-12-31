import { clamp } from '@kzxl/zerojs/math';
import { formatDateShort } from './clock.js';
import { findCity } from './world-data.js';

/** Current vital energy (the player's hit points) as every screen shows it. */
export function bloodOf(state) {
  const max = Math.max(1, Math.trunc(Number(state.player?.maxStamina) || 1));
  const value = Math.max(0, Math.min(max, Math.trunc(Number(state.player?.stamina) || 0)));
  return { value, max, isLow: value < max * 0.35 };
}

/** The "Khí huyết" figure for an expedition panel, so nobody pushes deeper without seeing it. */
export function bloodMetric(state) {
  const blood = bloodOf(state);
  return { label: 'Khí huyết', value: `${blood.value}/${blood.max}`, tone: blood.isLow ? 'Danger' : 'Positive' };
}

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
