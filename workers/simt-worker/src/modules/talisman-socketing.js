/** Standalone talisman socket and Xuanhuan runeword rules. */
import { SimError } from '../core/state.js';
import { addBagItem, bagQty, takeBagItem } from '../core/inventory-bag.js';
import { addCultivationExp } from '../core/player-stats.js';
import { logChronicle } from '../core/state-utils.js';
import { awardGuildXp, getGuildRank } from './guilds.js';
import { computeArtifactBonuses } from './artifact-abode-wards.js';
import { recordGearDeed } from './gear-memory.js';
import { recordUpgradeLog } from './gear-provenance.js';

const SLOT_KEYS = ['sword', 'armor', 'mount', 'incense', 'pearl', 'ring', 'belt'];
const SLOT_LABELS = { sword: 'Binh khí', armor: 'Giáp', mount: 'Cước lực', incense: 'Hương', pearl: 'Châu kính', ring: 'Nhẫn', belt: 'Đai' };

export const SOCKET_GEMS = [
  { id: 39, code: 'rune_flame', nameVi: 'Ly Hỏa Phù Ấn', rarity: 'uncommon', allowedSlots: ['sword', 'armor', 'pearl'], bonuses: { combat: 5, delvePct: 5 } },
  { id: 40, code: 'rune_thunder', nameVi: 'Cửu Tiêu Lôi Phù', rarity: 'rare', allowedSlots: ['sword', 'pearl', 'armor'], bonuses: { combat: 7, delvePct: 10 } },
  { id: 41, code: 'rune_ward', nameVi: 'Huyền Vũ Hộ Linh Phù', rarity: 'uncommon', allowedSlots: ['armor', 'belt', 'mount', 'ring'], bonuses: { combat: 4, fatigueReductionPct: 12, daoHeart: 4 } },
  { id: 42, code: 'rune_wind', nameVi: 'Ngự Phong Độn Phù', rarity: 'uncommon', allowedSlots: ['mount', 'belt', 'ring', 'armor'], bonuses: { carry: 8, smuggleRiskReductionPct: 10 } },
  { id: 43, code: 'rune_qi', nameVi: 'Tụ Linh Trận Phù', rarity: 'rare', allowedSlots: ['incense', 'pearl', 'armor', 'ring'], bonuses: { qiRegen: 6, expBonusPct: 8 } },
  { id: 44, code: 'spirit_orb_core', nameVi: 'Ngũ Hành Linh Châu', rarity: 'epic', allowedSlots: SLOT_KEYS, bonuses: { combat: 9, expBonusPct: 8, delvePct: 8, carry: 5 } },
];

export const RUNEWORD_PATTERNS = [
  { code: 'crimson_thunder', nameVi: 'Xích Lôi Trảm Yêu Trận', slots: ['sword'], sequence: [39, 40], bonuses: { combat: 14, delvePct: 15 }, descVi: 'Xích hỏa dẫn lôi, tăng chiến lực và uy thế trừ yêu.' },
  { code: 'black_tortoise_ward', nameVi: 'Huyền Vũ Bất Hoại Trận', slots: ['armor'], sequence: [41, 43], bonuses: { combat: 10, fatigueReductionPct: 20, daoHeart: 6 }, descVi: 'Huyền Vũ thủ tâm, hộ thể và giảm mệt mỏi.' },
  { code: 'phantom_wind_veil', nameVi: 'Tật Phong Ẩn Ảnh Trận', slots: ['mount', 'belt', 'armor'], sequence: [42, 41], bonuses: { carry: 15, smuggleRiskReductionPct: 18 }, descVi: 'Phong ảnh che thân, tăng sức mang và giảm rủi ro vận chuyển.' },
  { code: 'dao_origin_pearl', nameVi: 'Tụ Nguyên Đạo Châu Trận', slots: ['pearl', 'incense'], sequence: [43, 44], bonuses: { expBonusPct: 15, delvePct: 12, qiRegen: 6 }, descVi: 'Tụ nguyên quy châu, nuôi linh khí và tăng thu hoạch bí cảnh.' },
  { code: 'three_realms_slayer', nameVi: 'Tam Tài Tru Tiên Đại Trận', slots: ['sword'], sequence: [39, 40, 44], bonuses: { combat: 26, delvePct: 20, expBonusPct: 10 }, descVi: 'Tam tài hợp nhất, kiếm trận uy chấn ba cõi.' },
  { code: 'eight_trigrams_aegis', nameVi: 'Bát Quái Hộ Đạo Đại Trận', slots: ['armor'], sequence: [41, 43, 44], bonuses: { combat: 18, fatigueReductionPct: 25, daoHeart: 12 }, descVi: 'Bát quái luân chuyển, hộ đạo tâm và thân thể.' },
];

export function findSocketGem(itemId) { return SOCKET_GEMS.find((gem) => gem.id === Number(itemId)) ?? null; }

export function ensureSockets(state) {
  if (!state.player) state.player = {};
  if (!state.player.sockets || typeof state.player.sockets !== 'object') state.player.sockets = {};
  for (const key of SLOT_KEYS) {
    const values = Array.isArray(state.player.sockets[key]) ? state.player.sockets[key] : [];
    state.player.sockets[key] = values.map(Number).filter((id) => Number.isInteger(id) && findSocketGem(id));
  }
  return state.player.sockets;
}

export function maxSocketsForSlot(state, slotKey) {
  let cap = { sword: 2, armor: 2, pearl: 2, mount: 1, incense: 1, ring: 1, belt: 1 }[slotKey] ?? 0;
  if ((slotKey === 'sword' || slotKey === 'armor') && (state.cultivation?.daoPath === 'talisman' || getGuildRank(state, 'forger_guild') >= 3)) cap = Math.max(cap, 3);
  if (['mount', 'belt', 'incense'].includes(slotKey) && state.cultivation?.daoPath === 'talisman') cap = Math.max(cap, 2);
  const extra = computeArtifactBonuses(state).extraSocketsBySlot?.[slotKey] || 0;
  return Math.min(3, cap + extra);
}

export function evaluateSlotRuneword(slotKey, socketedIds) {
  return RUNEWORD_PATTERNS.find((pattern) => pattern.slots.includes(slotKey) && pattern.sequence.length === socketedIds?.length && pattern.sequence.every((id, i) => Number(id) === Number(socketedIds[i]))) ?? null;
}

export function computeSocketBonuses(state) {
  const result = { combatBonus: 0, carryBonus: 0, fatigueReductionPct: 0, qiRegenBonus: 0, expBonusPct: 0, delveBonusPct: 0, smuggleRiskReductionPct: 0, daoHeartBonus: 0, activeRunewords: [], activeLabels: [] };
  const mult = state.cultivation?.daoPath === 'talisman' ? 1.25 : 1;
  const apply = (b) => {
    result.combatBonus += b.combat ?? 0; result.carryBonus += b.carry ?? 0;
    result.fatigueReductionPct += b.fatigueReductionPct ?? 0; result.qiRegenBonus += b.qiRegen ?? 0;
    result.expBonusPct += b.expBonusPct ?? 0; result.delveBonusPct += b.delvePct ?? 0;
    result.smuggleRiskReductionPct += b.smuggleRiskReductionPct ?? 0; result.daoHeartBonus += b.daoHeart ?? 0;
  };
  const sockets = ensureSockets(state);
  for (const slotKey of SLOT_KEYS) {
    if (state.player?.equipment?.[slotKey] == null) continue;
    for (const id of sockets[slotKey]) { const gem = findSocketGem(id); if (gem) apply(gem.bonuses); }
    const pattern = evaluateSlotRuneword(slotKey, sockets[slotKey]);
    if (pattern) { apply(pattern.bonuses); result.activeRunewords.push({ slotKey, code: pattern.code, nameVi: pattern.nameVi }); result.activeLabels.push(pattern.nameVi); }
  }
  for (const key of ['combatBonus', 'carryBonus', 'fatigueReductionPct', 'qiRegenBonus', 'expBonusPct', 'delveBonusPct', 'smuggleRiskReductionPct', 'daoHeartBonus']) result[key] = Math.round(result[key] * mult);
  result.fatigueReductionPct = Math.min(50, result.fatigueReductionPct);
  result.smuggleRiskReductionPct = Math.min(35, result.smuggleRiskReductionPct);
  const hasResonance = result.activeRunewords.length >= 2;
  result.hasResonance = hasResonance;
  result.resonanceNameVi = hasResonance ? 'Vạn Phù Quy Tông' : '';
  result.resonanceCombatBonus = hasResonance ? Math.max(6, Math.round(result.combatBonus * 0.1)) : 0;
  result.heartDemonRelief = hasResonance ? 6 : 0;
  if (hasResonance) result.activeLabels.push('Cộng hưởng: Vạn Phù Quy Tông');
  return result;
}

export function getSlotSocketView(state, slotKey) {
  ensureSockets(state);
  const gems = state.player.sockets[slotKey] ?? [];
  const runeword = evaluateSlotRuneword(slotKey, gems);
  return { maxSockets: maxSocketsForSlot(state, slotKey), gems: gems.map((itemId, index) => { const gem = findSocketGem(itemId); return { index, itemId, nameVi: gem.nameVi, rarity: gem.rarity, command: { id: `unsocket:${slotKey}:${index}`, label: 'Tháo phù' } }; }), runeword: runeword ? { code: runeword.code, nameVi: runeword.nameVi, descVi: runeword.descVi } : null, summaryVi: runeword ? `Đang kích hoạt ${runeword.nameVi}.` : `Đã khảm ${gems.length}/${maxSocketsForSlot(state, slotKey)} phù.` };
}

export function compatibleEquippedSlotsForGem(state, itemId) {
  const gem = findSocketGem(itemId); if (!gem) return [];
  ensureSockets(state);
  return SLOT_KEYS.filter((key) => state.player?.equipment?.[key] != null && gem.allowedSlots.includes(key) && state.player.sockets[key].length < maxSocketsForSlot(state, key)).map((slotKey) => ({ slotKey, labelVi: SLOT_LABELS[slotKey], freeSockets: maxSocketsForSlot(state, slotKey) - state.player.sockets[slotKey].length }));
}

const bagCount = (state, cityId, id) => bagQty(state, cityId, id);
function changeBag(state, cityId, id, delta) {
  // Removing more than is held empties the stack (legacy behaviour) instead of throwing.
  if (delta < 0) takeBagItem(state, cityId, id, Math.min(-delta, bagQty(state, cityId, id)));
  else addBagItem(state, cityId, id, delta);
}
function requireSlot(state, slotKey) { if (!SLOT_KEYS.includes(slotKey)) throw new SimError('socket.slot', 'Ô khảm phù không hợp lệ.'); if (state.player?.equipment?.[slotKey] == null) throw new SimError('socket.slot_empty', `Ô ${SLOT_LABELS[slotKey]} chưa được trang bị.`); }

/** Binh Lịch: a runeword opened on the worn sword is a deed (Trận Khai). Never blocks socketing. */
function recordRunewordDeed(state, runeword) {
  try {
    recordGearDeed(state, 'sword', {
      kind: 'runeword',
      type: 'runeword',
      titleVi: `Khai trận ${runeword.nameVi}`,
      summary: `Khai trận ${runeword.nameVi}`,
      fame: 0,
    });
  } catch {
    // A broken weapon record must never undo a socketed gem.
  }
}

export function socketItemIntoSlot(state, slotKey, itemId) {
  requireSlot(state, slotKey);
  const gem = findSocketGem(itemId);
  if (!gem) throw new SimError('socket.gem', 'Phù ấn này không tồn tại.');
  if (!gem.allowedSlots.includes(slotKey)) throw new SimError('socket.incompatible', `${gem.nameVi} không hợp với ô ${SLOT_LABELS[slotKey]}.`);
  const sockets = ensureSockets(state);
  if (sockets[slotKey].length >= maxSocketsForSlot(state, slotKey)) throw new SimError('socket.full', 'Ô khảm phù đã đầy.');
  const cityId = state.player.currentCityId ?? 1;
  if (bagCount(state, cityId, gem.id) < 1) throw new SimError('bag.insufficient', `Trong túi không có ${gem.nameVi}.`);
  changeBag(state, cityId, gem.id, -1);
  sockets[slotKey].push(gem.id);
  awardGuildXp(state, 'forger_guild', 10);
  awardGuildXp(state, 'formation_guild', 8);
  const qiNeed = consecrateQiCost(gem.id);
  let consecrateNote = '';
  if (state.cultivation && (Number(state.cultivation.spiritQi) || 0) >= qiNeed) {
    state.cultivation.spiritQi = Math.max(0, state.cultivation.spiritQi - qiNeed);
    addCultivationExp(state, 8);
    state.cultivation.foundation = Math.min(100, (Number(state.cultivation.foundation) || 80) + 1);
    consecrateNote = ` (Dẫn ${qiNeed} linh khí khai quang: +8 Tu Vi, +1 Căn cơ)`;
  }
  const runeword = evaluateSlotRuneword(slotKey, sockets[slotKey]);
  if (runeword) {
    awardGuildXp(state, 'forger_guild', 15);
    awardGuildXp(state, 'formation_guild', 15);
    logChronicle(state, `Khai trận ${runeword.nameVi}`, `Khảm phù thành công, ${runeword.nameVi} đã khai mở.`, cityId);
    if (slotKey === 'sword') recordRunewordDeed(state, runeword);
  }
  try { recordUpgradeLog(state, slotKey, { kind: 'socket', text: `Khảm phù: ${gem.nameVi}` }); } catch {}
  return {
    message: runeword
      ? `Đã khảm ${gem.nameVi}, khai mở ${runeword.nameVi}${consecrateNote}.`
      : `Đã khảm ${gem.nameVi} vào ô ${SLOT_LABELS[slotKey]}${consecrateNote}.`,
    activatedRuneword: runeword,
    daysAdvanced: 0
  };
}

/** Qi spent to consecrate a gem on socketing (only taken when the player has enough). */
function consecrateQiCost(gemId) { return Number(gemId) === 44 ? 10 : 5; }

/**
 * What removing the talisman at `index` would cost: the slot's Trận Đồ it breaks,
 * the Vạn Phù Quy Tông resonance it ends, and whether later talismans shift forward.
 */
function unsocketImpact(state, slotKey, index) {
  const sockets = ensureSockets(state);
  const before = sockets[slotKey];
  const after = before.filter((_, i) => i !== index);
  const brokenRuneword = evaluateSlotRuneword(slotKey, before);
  const newRuneword = evaluateSlotRuneword(slotKey, after);
  const resonanceBefore = computeSocketBonuses(state).hasResonance;
  sockets[slotKey] = after;
  const resonanceAfter = computeSocketBonuses(state).hasResonance;
  sockets[slotKey] = before;
  return {
    gem: findSocketGem(before[index]),
    brokenRuneword: brokenRuneword && brokenRuneword.code !== newRuneword?.code ? brokenRuneword : null,
    breaksResonance: resonanceBefore && !resonanceAfter,
    shifted: after.slice(index).map((id) => findSocketGem(id)?.nameVi).filter(Boolean),
  };
}

function unsocketWarningVi(impact) {
  const parts = [];
  if (impact.brokenRuneword) parts.push(`Cảnh báo: phá vỡ Trận Đồ ${impact.brokenRuneword.nameVi}.`);
  if (impact.breaksResonance) parts.push('Cảnh báo: mất cộng hưởng Vạn Phù Quy Tông.');
  if (impact.shifted.length > 0) parts.push(`Phù phía sau dồn lên: ${impact.shifted.join(', ')}.`);
  return parts.join(' ');
}

export function unsocketFromSlot(state, slotKey, socketIndex) {
  requireSlot(state, slotKey);
  const sockets = ensureSockets(state);
  if (!Number.isInteger(Number(socketIndex)) || Number(socketIndex) < 0 || Number(socketIndex) >= sockets[slotKey].length) throw new SimError('socket.index', 'Vị trí phù ấn không hợp lệ.');
  const impact = unsocketImpact(state, slotKey, Number(socketIndex));
  const [itemId] = sockets[slotKey].splice(Number(socketIndex), 1);
  const gemName = findSocketGem(itemId)?.nameVi ?? 'phù';
  changeBag(state, state.player.currentCityId ?? 1, itemId, 1);
  try { recordUpgradeLog(state, slotKey, { kind: 'unsocket', text: `Tháo phù: ${gemName}` }); } catch {}
  const warnings = [
    impact.brokenRuneword && `Trận Đồ ${impact.brokenRuneword.nameVi} đã tan.`,
    impact.breaksResonance && 'Cộng hưởng Vạn Phù Quy Tông đã đứt.',
  ].filter(Boolean).join(' ');
  return {
    message: `Đã tháo ${findSocketGem(itemId).nameVi} về túi.${warnings ? ` ${warnings}` : ''}`,
    brokenRuneword: impact.brokenRuneword,
    brokeResonance: impact.breaksResonance,
    daysAdvanced: 0,
  };
}

function parseCommand(commandId) { return String(commandId ?? '').split(':'); }
export function previewSocketCommand(state, commandId) {
  const [verb, slotKey, raw] = parseCommand(commandId);
  if (verb === 'socket') {
    const gem = findSocketGem(raw);
    if (!SLOT_KEYS.includes(slotKey) || !gem) throw new SimError('socket.command', 'Lệnh khảm phù không hợp lệ.');
    const qiNeed = consecrateQiCost(gem.id);
    const qi = Number(state.cultivation?.spiritQi) || 0;
    const qiVi = state.cultivation && qi >= qiNeed
      ? ` Tiêu hao ${qiNeed} linh khí khai quang (+8 Tu Vi, +1 Căn cơ).`
      : ` Chưa đủ ${qiNeed} linh khí để khai quang, chỉ khảm thường.`;
    return `Khảm ${gem.nameVi} vào ô ${SLOT_LABELS[slotKey]}.${qiVi}`;
  }
  if (verb === 'unsocket' && SLOT_KEYS.includes(slotKey)) {
    const index = Number(raw);
    const list = state.player?.equipment?.[slotKey] != null ? ensureSockets(state)[slotKey] : [];
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return `Tháo phù ấn tại ô ${SLOT_LABELS[slotKey]}, trả về túi.`;
    const impact = unsocketImpact(state, slotKey, index);
    const warning = unsocketWarningVi(impact);
    return `Tháo ${impact.gem?.nameVi ?? 'phù ấn'} tại ô ${SLOT_LABELS[slotKey]}, trả về túi.${warning ? ` ${warning}` : ''}`;
  }
  throw new SimError('socket.command', 'Lệnh khảm phù không hợp lệ.');
}
export function executeSocketCommand(state, commandId) {
  const [verb, slotKey, raw] = parseCommand(commandId);
  if (verb === 'socket') return socketItemIntoSlot(state, slotKey, Number(raw));
  if (verb === 'unsocket') return unsocketFromSlot(state, slotKey, Number(raw));
  throw new SimError('socket.command', 'Lệnh khảm phù không hợp lệ.');
}

function formatBonusesVi(bonuses) {
  const parts = [];
  if (bonuses.combat) parts.push(`+${bonuses.combat} chiến lực`);
  if (bonuses.delvePct) parts.push(`+${bonuses.delvePct}% thưởng bí cảnh/liệt phùng`);
  if (bonuses.fatigueReductionPct) parts.push(`-${bonuses.fatigueReductionPct}% mệt`);
  if (bonuses.daoHeart) parts.push(`+${bonuses.daoHeart} đạo tâm`);
  if (bonuses.carry) parts.push(`+${bonuses.carry} sức mang`);
  if (bonuses.smuggleRiskReductionPct) parts.push(`-${bonuses.smuggleRiskReductionPct}% rủi ro hắc thị`);
  if (bonuses.expBonusPct) parts.push(`+${bonuses.expBonusPct}% tốc tu`);
  if (bonuses.qiRegen) parts.push(`+${bonuses.qiRegen} linh khí tĩnh tọa`);
  return parts.join(' · ') || '—';
}

export function renderRunewordCodexSection(state) {
  const sockets = ensureSockets(state);
  const cityId = Number(state.player?.currentCityId ?? 1);
  const bag = state.bag?.[cityId] ?? {};
  const hasAnyGem = SOCKET_GEMS.some((g) => (Number(bag[g.id] ?? bag[String(g.id)] ?? 0) > 0))
    || Object.values(sockets).some((list) => Array.isArray(list) && list.length > 0);
  const isTalismanDao = state.cultivation?.daoPath === 'talisman';

  const entries = RUNEWORD_PATTERNS.map((pattern) => {
    const requiredSequence = pattern.sequence.map((id) => findSocketGem(id).nameVi);
    const targetSlots = pattern.slots.map((key) => ({ slotKey: key, labelVi: SLOT_LABELS[key] }));
    const active = pattern.slots.some((slotKey) => state.player?.equipment?.[slotKey] != null && evaluateSlotRuneword(slotKey, sockets[slotKey])?.code === pattern.code);
    return { code: pattern.code, nameVi: pattern.nameVi, requiredSequence, targetSlots, effects: { ...pattern.bonuses }, descVi: pattern.descVi, active };
  });
  const rows = (!hasAnyGem && !isTalismanDao)
    ? []
    : entries.map((entry) => ({
      cells: [
        entry.nameVi,
        entry.targetSlots.map((s) => s.labelVi).join(' / '),
        entry.requiredSequence.join(' → '),
        entry.active ? 'Đang kích hoạt' : `${entry.requiredSequence.length} lỗ khảm`
      ],
      commands: [],
      title: entry.nameVi,
      details: [
        { label: 'Thứ tự khảm', value: entry.requiredSequence.join(' → ') },
        { label: 'Hiệu lực bộ', value: formatBonusesVi(entry.effects) },
        { label: 'Mô tả', value: entry.descVi },
        { label: 'Mẹo Phù Tu', value: 'Phù Lục Đạo hoặc Thần Binh Hội bậc ≥3 mở lỗ thứ 3 (Kiếm/Giáp) và tăng +25% hiệu lực phù khảm.' }
      ],
      rarityHint: entry.requiredSequence.length >= 3 ? 'legendary' : 'epic',
      tags: ['craft'],
      isMuted: !entry.active,
      isMore: !entry.active && entries.some((e) => e.active)
    }));
  return {
    code: 'talisman_runewords',
    titleVi: 'Phù Văn Trận Đồ',
    heading: 'Phù Văn Trận Đồ (Khảm Pháp Bảo)',
    columns: ['Trận đồ', 'Ô trang bị', 'Thứ tự phù ấn', 'Trạng thái'],
    rows,
    entries,
    isHiddenWhenEmpty: true,
    moreLabel: 'Trận đồ chưa kích hoạt',
    viewMode: 'DefaultTable'
  };
}
