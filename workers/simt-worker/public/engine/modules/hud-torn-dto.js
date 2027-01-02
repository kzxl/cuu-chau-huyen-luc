/** Pure helper building compact Torn-style HUD telemetry (vital rates, status pills, active mission pin). */
import { ensureCultivationState } from '../core/state.js';
import { CULTIVATION_TIERS } from '../core/world-data.js';
import { baseExpPerDayForTier } from '../core/time-balance.js';

export function buildTornHud(state) {
  const hudCultivation = ensureCultivationState(state);
  const hudTier = CULTIVATION_TIERS.find((t) => t.tier === (hudCultivation.realmTier ?? 0)) ?? CULTIVATION_TIERS[0];
  const dayIndex = state.clock?.dayIndex ?? 0;
  const expPool = Math.trunc(hudCultivation.experiencePoints ?? 100);
  const canBreakthrough = hudTier.tier < 5 && (hudCultivation.cultivationExp ?? 0) >= (hudTier.expMax ?? 100);
  const activeJob = (state.jobs?.active ?? []).find((job) => job && job.status !== 'completed');
  const guideComplete = Boolean(state.starterRewardClaimed);
  const urgentGate = (state.worldSim?.gates ?? []).find((gate) => gate.isRedGate || ((gate.expiresDay ?? dayIndex) - dayIndex) <= 3);
  const calamity = state.worldSim?.grandCalamity;
  const auction = state.worldSim?.auction;
  const currentCityId = state.player.currentCityId;

  return {
    vitalRates: {
      expPerDay: baseExpPerDayForTier(hudTier.tier),
      staminaRegen: 3,
      fatigueDecay: 1,
      expFull: canBreakthrough,
      poolFull: expPool >= 100,
    },
    statusBadges: [
      ...(state.cooking?.activeMeal && (state.cooking.activeMeal.expiresDayIndex ?? -1) >= dayIndex ? [{ code: 'meal', labelVi: 'Dưỡng thực', tone: 'good', tipVi: 'Dược thiện đang phát huy hiệu lực.' }] : []),
      ...(Array.isArray(state.wounds) && state.wounds.length > 0 ? [{ code: 'wounds', labelVi: 'Đạo thương', tone: 'danger', tipVi: 'Đạo thương chưa khỏi, cần điều dưỡng.' }] : []),
      ...((state.player?.fatigue ?? 0) >= 70 ? [{ code: 'fatigue', labelVi: 'Mệt mỏi', tone: 'warn', tipVi: 'Nên nghỉ ngơi để hồi phục.' }] : []),
      ...((hudCultivation.heartDemon ?? 0) >= 20 ? [{ code: 'heart_demon', labelVi: 'Tâm ma', tone: 'danger', tipVi: 'Tâm ma đang quấy nhiễu đạo tâm.' }] : []),
      ...(auction?.active && auction.cityId === currentCityId ? [{ code: 'auction', labelVi: 'Đấu giá', tone: 'good', tipVi: 'Hội đấu giá đang mở tại thành này.' }] : []),
      ...(state.tournament?.active && state.tournament.cityId === currentCityId ? [{ code: 'tournament', labelVi: 'Đại hội', tone: 'good', tipVi: 'Đại hội đang diễn ra tại thành này.' }] : []),
      ...(calamity && !calamity.resolved && calamity.cityId === currentCityId ? [{ code: 'grand_calamity', labelVi: 'Đại kiếp', tone: 'danger', tipVi: 'Đại kiếp đang giáng xuống thành này.' }] : []),
      ...(state.abode?.founded && state.abode?.ward ? [{ code: 'abode_ward', labelVi: 'Hộ trận', tone: 'good', tipVi: 'Hộ trận động phủ đang hoạt động.' }] : []),
    ].slice(0, 6),
    activeMission: activeJob ? { labelVi: activeJob.titleVi ?? activeJob.nameVi ?? 'Ủy thác trong thành', targetScreenId: 'town.jobs', cityId: activeJob.cityId ?? currentCityId }
      : !guideComplete ? { labelVi: 'Tiếp tục Đạo Lộ Tân Thủ', targetScreenId: 'world.chronicle', cityId: currentCityId }
        : urgentGate ? { labelVi: urgentGate.titleVi ?? 'Liệt Phùng khẩn cấp', targetScreenId: 'world.map', cityId: urgentGate.cityId ?? currentCityId }
          : calamity && !calamity.resolved ? { labelVi: calamity.titleVi ?? 'Đại Kiếp', targetScreenId: 'society.espionage', cityId: calamity.cityId ?? currentCityId }
            : null,
  };
}
