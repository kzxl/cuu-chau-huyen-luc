/** What a day of rest gives back, wherever the bed is. */
import { ensureCultivationState } from '../core/state.js';
import { wornGearStat } from './equipment.js';
import { computeSocketBonuses } from './talisman-socketing.js';
import { qiCap } from './world/shared.js';

/** Spirit qi a rested day restores before sockets and gear add to it. */
const REST_QI_PER_DAY = 5;

export const MEDITATION_REST = { stamina: 46, fatigue: 26, stress: 20, days: 1 };

/** Applies the recovery only; the caller moves the clock. */
export function recoverByRest(state, { stamina, fatigue, stress, days }) {
  const player = state.player;
  player.stamina = Math.min(player.maxStamina ?? player.stamina ?? 0, (player.stamina ?? 0) + stamina);
  player.fatigue = Math.max(0, (player.fatigue ?? 0) - fatigue);
  player.stress = Math.max(0, (player.stress ?? 0) - stress);
  const c = ensureCultivationState(state);
  const sockets = computeSocketBonuses(state);
  const perDay = REST_QI_PER_DAY + (sockets.qiRegenBonus || 0) + wornGearStat(state, 'meditationQi');
  c.spiritQi = Math.max(c.spiritQi ?? 0, Math.min(qiCap(state), (c.spiritQi ?? 0) + perDay * days));
  if (sockets.heartDemonRelief > 0) c.heartDemon = Math.max(0, (c.heartDemon ?? 0) - sockets.heartDemonRelief * days);
}
