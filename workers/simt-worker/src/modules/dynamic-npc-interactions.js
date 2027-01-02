import { clampAffinity } from '../core/anti-spam.js';
import { chargeLiquid } from '../core/ledger.js';
import { SimError, ensureCultivationState, syncSubStage } from '../core/state.js';
import { clampFinite, logChronicle } from '../core/state-utils.js';
import { CULTIVATION_TIERS, findCity } from '../core/world-data.js';
import { createRng } from '../core/rng.js';
import { computeCombatBreakdown } from './character-power.js';
import { PORTRAIT_ARCHETYPES, portraitVariant } from './local-npcs.js';
import { DYNAMIC_ID_BASE, pushLife } from './world-sim/npc-population.js';

const ACTIONS = new Set(['chat', 'gift', 'spar', 'recruit']);
const DAO_ARCHETYPES = Object.freeze({ sword: 'swordsman', alchemy: 'alchemist', merchant: 'merchant', beast: 'beast_lord', body: 'warrior', scholar: 'scholar', monk: 'monk' });
const ROLE_LABELS = Object.freeze({ leader: 'Tông chủ', elder: 'Trưởng lão', inner: 'Đệ tử nội môn', outer: 'Đệ tử ngoại môn' });

function parseCommand(commandId) {
  const match = /^dyn_npc:(chat|gift|spar|recruit):(\d+)$/.exec(String(commandId ?? ''));
  if (!match) return null;
  const id = Number(match[2]);
  return Number.isSafeInteger(id) && id >= DYNAMIC_ID_BASE ? { action: match[1], id } : null;
}

function dayIndex(state) {
  return Number(state?.clock?.dayIndex ?? state?.dayIndex ?? state?.day ?? 0) || 0;
}

function actionText(action, npc) {
  const name = npc.nameVi ?? 'tu sĩ';
  return ({
    chat: `Trò chuyện cùng ${name}: tốn 5 thể lực, tăng 5 giao tình và 8 tu vi.`,
    gift: `Tặng lễ cho ${name}: tốn 60 linh thạch, tăng 12 giao tình.`,
    spar: `Luận bàn cùng ${name}: tốn 12 thể lực; thắng nhận thêm tu vi, giao tình và danh vọng.`,
    recruit: `Mời ${name} làm tùy tùng; cần giao tình 35 và đủ linh thạch.`,
  })[action];
}

export function findDynamicNpc(state, npcId) {
  if (!Array.isArray(state?.worldSim?.dynamicNpcs)) return null;
  const id = Number(npcId);
  return state.worldSim.dynamicNpcs.find((npc) => Number(npc?.id) === id && Number(npc?.id) >= DYNAMIC_ID_BASE) ?? null;
}

export function livingDynamicNpcsAtCity(state, cityId) {
  if (!Array.isArray(state?.worldSim?.dynamicNpcs)) return [];
  return state.worldSim.dynamicNpcs.filter((npc) => npc?.alive && Number(npc.cityId) === Number(cityId) && Number(npc.id) >= DYNAMIC_ID_BASE);
}

export function dynamicNpcPortrait(npc) {
  const path = String(npc?.daoPath ?? '').toLowerCase();
  let archetype = DAO_ARCHETYPES[path] ?? (PORTRAIT_ARCHETYPES.includes(path) ? path : null);
  if (!archetype) archetype = npc?.gender === 'female' ? 'lady' : 'youth_male';
  if (npc?.sectRole === 'elder' && npc?.gender !== 'female') archetype = 'elder_male';
  return portraitVariant(archetype, npc?.id);
}

export function dynamicNpcPower(npc) {
  const realmTier = Number(npc?.realmTier) || 0;
  const subStage = Number(npc?.subStage) || 0;
  const talent = Number(npc?.talent ?? 50) || 0;
  const bonusPower = Number(npc?.bonusPower ?? 0) || 0;
  return Math.max(12, realmTier * 32 + subStage * 9 + Math.round(talent / 4) + Math.round(bonusPower / 3));
}

export function previewDynamicNpcCommand(state, commandId) {
  const parsed = parseCommand(commandId);
  const npc = parsed && findDynamicNpc(state, parsed.id);
  if (!npc?.alive) throw new SimError('dyn_npc.not_found', 'Không tìm thấy tu sĩ lưu lạc còn sống.');
  if (Number(npc.cityId) !== Number(state?.player?.currentCityId)) throw new SimError('dyn_npc.not_here', `${npc.nameVi ?? 'Tu sĩ'} không ở thành này.`);
  return actionText(parsed.action, npc);
}

export function executeDynamicNpcCommand(state, commandId) {
  const parsed = parseCommand(commandId);
  const npc = parsed && findDynamicNpc(state, parsed.id);
  if (!parsed) throw new SimError('dyn_npc.unknown_command', `Lệnh không hợp lệ: ${commandId}`);
  if (!npc?.alive) throw new SimError('dyn_npc.not_found', 'Không tìm thấy tu sĩ lưu lạc còn sống.');
  if (Number(npc.cityId) !== Number(state?.player?.currentCityId)) throw new SimError('dyn_npc.not_here', `${npc.nameVi ?? 'Tu sĩ'} không ở thành này.`);
  const today = dayIndex(state);
  const cult = ensureCultivationState(state);
  const name = npc.nameVi ?? 'tu sĩ';
  const affinity = Number(npc.affinity) || 0;

  if (parsed.action === 'chat') {
    if (npc.lastPlayerChatDay === today) throw new SimError('dyn_npc.chat_limit', `Hôm nay đã trò chuyện cùng ${name}.`);
    npc.lastPlayerChatDay = today;
    state.player.stamina = Math.max(0, Number(state.player.stamina ?? 0) - 5);
    state.player.fatigue = clampFinite((Number(state.player.fatigue) || 0) + 5, 0, 100);
    npc.affinity = clampAffinity(affinity + 5);
    cult.cultivationExp = (Number(cult.cultivationExp) || 0) + 8;
    syncSubStage(state, CULTIVATION_TIERS);
    pushLife(npc, { dayIndex: today, code: 'npc.life.player_chat', cityId: npc.cityId, tag: 'player_chat', params: {} });
    return { ok: true, message: `Ngươi trò chuyện cùng ${name}; giao tình và tu vi đều tăng.`, daysAdvanced: 0 };
  }

  if (parsed.action === 'gift') {
    chargeLiquid(state, 60, 'dyn_npc.gift', `Tặng lễ cho ${name}`, 'world');
    npc.affinity = clampAffinity(affinity + 12);
    pushLife(npc, { dayIndex: today, code: 'npc.life.player_gift', cityId: npc.cityId, tag: 'player_gift', params: {} });
    logChronicle(state, `Tặng lễ ${name}`, `Ngươi tặng lễ cho ${name}, giao tình tăng lên.`, npc.cityId);
    return { ok: true, message: `Đã tặng lễ cho ${name}.`, daysAdvanced: 0 };
  }

  if (parsed.action === 'spar') {
    if (Number(state.player?.stamina ?? 0) < 15) throw new SimError('dyn_npc.stamina', 'Cần ít nhất 15 thể lực để luận bàn.');
    const seed = (today * 31 + npc.id * 17) >>> 0 || 1;
    const jitter = 0.9 + createRng(seed).next() * 0.2;
    const won = computeCombatBreakdown(state).total >= dynamicNpcPower(npc) * jitter;
    state.player.stamina = Math.max(0, Number(state.player.stamina) - 12);
    state.player.fatigue = clampFinite((Number(state.player.fatigue) || 0) + 10, 0, 100);
    cult.cultivationExp = (Number(cult.cultivationExp) || 0) + (won ? 18 : 9);
    syncSubStage(state, CULTIVATION_TIERS);
    npc.affinity = clampAffinity(affinity + (won ? 6 : 3));
    if (won) state.player.fame = (Number(state.player.fame) || 0) + 2;
    pushLife(npc, { dayIndex: today, code: 'npc.life.player_spar', cityId: npc.cityId, tag: 'player_spar', params: { result: won ? 'win' : 'draw_or_loss' } });
    return { ok: true, message: won ? `Ngươi chiếm ưu thế trước ${name}, danh vọng cũng tăng.` : `Luận bàn cùng ${name} kết thúc chưa phân thắng bại.`, daysAdvanced: 0 };
  }

  const retainers = Array.isArray(state.social?.retainers) ? state.social.retainers : [];
  if (affinity < 35) throw new SimError('dyn_npc.affinity', `Giao tình với ${name} chưa đạt 35.`);
  if (retainers.some((retainer) => Number(retainer?.npcId) === npc.id)) throw new SimError('dyn_npc.recruited', `${name} đã là tùy tùng.`);
  if (retainers.length >= 8) throw new SimError('dyn_npc.party_full', 'Đã đủ 8 tùy tùng.');
  chargeLiquid(state, 150 + (npc.realmTier ?? 1) * 120, 'dyn_npc.recruit', `Mời ${name} làm tùy tùng`, 'world');
  if (!state.social || typeof state.social !== 'object') state.social = {};
  state.social.retainers = retainers;
  const sectRoleLabel = ROLE_LABELS[npc.sectRole] ?? 'Tán tu';
  retainers.push({ npcId: npc.id, nameVi: npc.nameVi, titleVi: sectRoleLabel, loyalty: 75, recruitedDay: today, isDynamic: true });
  pushLife(npc, { dayIndex: today, code: 'npc.life.recruited', cityId: npc.cityId, tag: 'recruited', params: {} });
  logChronicle(state, `Thu nhận ${name}`, `${name} (${sectRoleLabel}) trở thành tùy tùng.`, npc.cityId);
  return { ok: true, message: `${name} đã gia nhập đội ngũ tùy tùng.`, daysAdvanced: 0 };
}

export function renderDynamicNpcsSection(state) {
  const rows = livingDynamicNpcsAtCity(state, state?.player?.currentCityId).slice(0, 8).map((npc) => {
    const affinity = clampAffinity(Number(npc.affinity) || 0);
    const roleLabel = ROLE_LABELS[npc.sectRole] ?? 'Tán tu';
    const realmLabel = CULTIVATION_TIERS.find((tier) => tier.tier === Number(npc.realmTier))?.nameVi ?? `Bậc ${npc.realmTier ?? 0}`;
    return {
      key: `dyn:${npc.id}`,
      portrait: dynamicNpcPortrait(npc),
      cells: [npc.nameVi, roleLabel, realmLabel, `${affinity}/100`],
      title: npc.nameVi,
      subtitle: `${roleLabel} · ${realmLabel}`,
      isHere: true,
      progress: { value: affinity, max: 100, label: 'Giao tình' },
      details: [
        { label: 'Thân phận', value: roleLabel },
        { label: 'Cảnh giới', value: realmLabel },
        { label: 'Giao tình', value: `${affinity}/100` },
      ],
      tags: ['dyn_npc'],
      commands: ['chat', 'gift', 'spar', 'recruit'].map((action) => ({
        id: `dyn_npc:${action}:${npc.id}`,
        label: ({ chat: 'Trò chuyện', gift: 'Tặng lễ', spar: 'Luận bàn', recruit: 'Mời làm tùy tùng' })[action],
        kind: action === 'chat' ? 'Primary' : 'Secondary',
        requiresQuantity: false,
        hasPreview: true,
      })),
    };
  });
  return {
    heading: 'Tu Sĩ Lưu Lạc & Đệ Tử Tại Thành',
    columns: ['Tu sĩ', 'Thân phận', 'Cảnh giới', 'Giao tình'],
    viewMode: 'PortraitGrid',
    isHiddenWhenEmpty: true,
    rows,
  };
}
