/** Wilderness camp command with a deterministic, save-stable ambush check. */
import { SimError } from '../../core/state.js';
import { advanceClock } from './shared.js';
import { computeExtendedAffixBonuses } from '../crafting-affixes.js';

export const CAMP_COMMAND_PREFIX = 'camp:';

function hash32(text) {
  let hash = 2166136261;
  for (const char of String(text)) { hash ^= char.charCodeAt(0); hash = Math.imul(hash, 16777619); }
  return hash >>> 0;
}

function campContext(state) {
  const player = state.player ?? {};
  const danger = Math.max(1, Math.min(5, Number(player.wildSiteDanger ?? state.world?.regionDanger ?? 1) || 1));
  const retainers = Math.min(3, state.social?.retainers?.length ?? 0);
  const beast = Boolean(player.beasts?.deployed || state.player?.activeBeast || state.beasts?.active);
  const ward = Boolean(state.player?.abode?.ward || state.abode?.activeWard || state.player?.talismanWard);
  const wounded = Number(player.hp ?? 0) <= Number(player.maxHp ?? 1) * 0.4;
  const affixes = computeExtendedAffixBonuses(state);
  const chance = Math.max(5, Math.min(75, 15 + danger * 10 + (wounded ? 15 : 0) - retainers * 8 - (beast ? 10 : 0) - (ward ? 10 : 0) - affixes.campAmbushReduction));
  return { danger, retainers, beast, ward, wounded, chance, affixes };
}

export function previewCampCommand(state, commandId = 'camp:rest') {
  const player = state.player ?? {};
  if (player.wildSiteCityId == null && !player.isTravelling && !player.inWilderness) return 'Hạ trại ngoài thành: nghỉ 1 ngày, hồi sức vừa phải; có nguy cơ bị tập kích. Trong thành, hãy tìm Khách Điếm hoặc Y Quán.';
  const { chance } = campContext(state);
  return `Hạ trại nghỉ 1 ngày: hồi 25% Sinh Lực tối đa, giảm 20 mệt và 12 tâm, +8 linh khí. Nguy cơ bị tập kích khoảng ${chance}%.`;
}

export function executeCampCommand(state, commandId = 'camp:rest') {
  if (!String(commandId).startsWith(CAMP_COMMAND_PREFIX) || String(commandId) !== 'camp:rest') throw new SimError('camp.command', 'Lệnh hạ trại không hợp lệ.');
  if (state.busy || state.session?.active || state.activeSession || state.player?.activeSession) throw new SimError('camp.busy', 'Đang có phiên hoạt động; hãy kết thúc trước khi hạ trại.');
  const player = state.player ?? {};
  if (player.wildSiteCityId == null && !player.isTravelling && !player.inWilderness) throw new SimError('camp.in_city', 'Trong thành hãy nghỉ tại Khách Điếm hoặc tìm Y Quán chữa thương.');
  const { danger, chance, affixes } = campContext(state);
  const maxHp = Math.max(1, Number(player.maxHp) || 100);
  const heal = Math.min(maxHp - (Number(player.hp) || 0), Math.round(maxHp * 0.25));
  player.hp = Math.min(maxHp, Math.max(1, Number(player.hp) || 1) + Math.max(0, heal));
  const fatigueRecovery = Math.round(20 * (1 + affixes.fatigueReliefPct / 100 + affixes.recoveryBonusPct / 100));
  player.fatigue = Math.max(0, (Number(player.fatigue) || 0) - fatigueRecovery);
  player.stress = Math.max(0, (Number(player.stress) || 0) - 12);
  player.qi = Math.min(Number(player.maxQi) || Infinity, (Number(player.qi) || 0) + 8);
  const day = Number(state.clock?.dayIndex ?? 0);
  const ambushed = hash32(`${state.meta?.saveId ?? state.saveId ?? player.name ?? 'simt'}|${day}|${player.wildSiteCityId ?? 'road'}|camp`) % 100 < chance;
  let message = `Ngươi dựng lều nép bên sườn núi, nhóm lửa nhỏ rồi điều tức qua một ngày. Sinh lực +${Math.max(0, player.hp - (Number(player.hp) - heal))}, mệt -${fatigueRecovery}, tâm -12, linh khí +8.`;
  if (ambushed) {
    const raw = 1 + (hash32(`${day}|${player.wildSiteCityId ?? 'road'}|camp-damage`) % Math.max(1, Math.floor(maxHp * 0.25)));
    const damage = Math.min(Math.floor(maxHp * 0.25), Math.max(0, player.hp - 1), raw);
    player.hp = Math.max(1, player.hp - damage);
    message += ` Đêm khuya, yêu vật xé màn sương lao tới! Ngươi chống trả, chỉ bị thương ${damage} Sinh Lực rồi buộc nó rút lui.`;
    state.chronicle ??= [];
    state.chronicle.push({ dayIndex: day, type: 'camp_ambush', messageVi: message });
    if (hash32(`${day}|${player.wildSiteCityId ?? 'road'}|camp-loot`) % 3 === 0) {
      state.ledger ??= {}; state.ledger.liquid = (Number(state.ledger.liquid) || 0) + 1;
      message += ' Trong bụi cỏ còn sót lại một linh thạch.';
    }
  }
  const daysAdvanced = advanceClock(state, 1);
  return { ok: true, message, daysAdvanced, ambushed, ambushChance: chance };
}
