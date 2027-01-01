import { SimError } from './state.js';
import { findCity } from './world-data.js';

export function playerCityIdOf(state) {
  return Number(state?.player?.currentCityId ?? 1) || 1;
}

export function npcCityIdOf(state, npcId, fallback = 1) {
  const locations = state?.worldSim?.npcLocations;
  const location = locations?.[npcId] ?? locations?.[String(npcId)];
  return Number(location ?? fallback) || Number(fallback) || 1;
}

export function assertNoActiveSession(state) {
  if (state?.activeSession) {
    throw new SimError('session.active', 'Không thể thực hiện hành động khi phiên hoạt động đang diễn ra.');
  }
}

export function assertInCity(state, actionLabelVi = 'Hành động này') {
  if (state?.player?.wildSiteCityId != null) {
    throw new SimError('location.in_wilds', `${actionLabelVi} chỉ có thể thực hiện trong thành.`);
  }
}

export function assertSameCity(state, targetCityId, labelVi = 'mục tiêu') {
  if (playerCityIdOf(state) !== Number(targetCityId)) {
    const cityName = findCity(targetCityId)?.nameVi || `thành ${targetCityId}`;
    throw new SimError('location.different_city', `${labelVi} đang ở ${cityName}; cần cùng thành để thực hiện hành động.`);
  }
}

export function assertCanActAtCity(state, targetCityId, labelVi, actionLabelVi) {
  assertNoActiveSession(state);
  assertInCity(state, actionLabelVi);
  assertSameCity(state, targetCityId, labelVi);
}
