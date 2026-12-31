/** Endgame Constellation: Heavenly Board (9 Dao Fruit nodes across 3 branches). Pure ES2022. */
import { SimError } from '../core/state.js';
import { logChronicle } from '../core/state-utils.js';

export const BOARD_UNLOCK_REALM = 2;

export const HEAVENLY_NODES = [
  { id: 'slayer_1', branch: 'slayer', branchVi: 'Trảm Yêu Đạo', nameVi: 'Phá Yêu Ấn', prereq: null, bonuses: { combatBonus: 8, gateRewardPct: 12 }, descVi: 'Khắc ấn trừ yêu, khiến mỗi đòn xuất thủ thêm phần sắc bén.' },
  { id: 'slayer_2', branch: 'slayer', branchVi: 'Trảm Yêu Đạo', nameVi: 'Tàn Hồn Dẫn', prereq: 'slayer_1', bonuses: { puppetExtractBonusPct: 15, gateRewardPct: 10 }, descVi: 'Dẫn tàn hồn quy nguyên, nâng tỷ lệ luyện Hồn Khôi và thưởng Liệt Phùng.' },
  { id: 'slayer_3', branch: 'slayer', branchVi: 'Trảm Yêu Đạo', nameVi: 'Song Giới Phá Pháp', prereq: 'slayer_2', bonuses: { combatBonus: 18, gateRewardPct: 20, woundMitigationPct: 5 }, descVi: 'Phá chướng hai cõi, công thủ toàn diện và giảm tổn hại Đạo Thương.' },
  { id: 'commerce_1', branch: 'commerce', branchVi: 'Thương Đạo Quỷ Thị', nameVi: 'Quỷ Thị Thông Hành', prereq: null, bonuses: { smuggleRiskReductionPct: 10, smuggleProfitPct: 8 }, descVi: 'Thông hành Quỷ Thị, giảm rủi ro Chấp Pháp Đường và tăng lợi nhuận.' },
  { id: 'commerce_2', branch: 'commerce', branchVi: 'Thương Đạo Quỷ Thị', nameVi: 'Linh Mạch Sinh Kim', prereq: 'commerce_1', bonuses: { veinYieldPct: 15 }, descVi: 'Dẫn linh khí vào mạch khoáng, khiến Linh Mạch và Sạp hàng sinh lời mạnh hơn.' },
  { id: 'commerce_3', branch: 'commerce', branchVi: 'Thương Đạo Quỷ Thị', nameVi: 'Vạn Bảo Đạo Chủ', prereq: 'commerce_2', bonuses: { smuggleRiskReductionPct: 12, smuggleProfitPct: 15 }, descVi: 'Nắm giữ vạn bảo, đường giao thương và Quỷ Thị đều hanh thông.' },
  { id: 'talisman_1', branch: 'talisman_dao', branchVi: 'Phù Trận Thiên Cơ', nameVi: 'Linh Bút Như Thần', prereq: null, bonuses: { craftMasterworkPct: 15, craftFeeDiscountPct: 10 }, descVi: 'Linh bút điểm không, giảm phí luyện và tăng tỷ lệ tuyệt phẩm chế phù/đan.' },
  { id: 'talisman_2', branch: 'talisman_dao', branchVi: 'Phù Trận Thiên Cơ', nameVi: 'Thiên Cơ Hộ Đạo', prereq: 'talisman_1', bonuses: { daoHeartBonus: 10, expBonusPct: 10 }, descVi: 'Thấu tỏ thiên cơ, đạo tâm kiên định và tốc độ tu luyện tăng trưởng.' },
  { id: 'talisman_3', branch: 'talisman_dao', branchVi: 'Phù Trận Thiên Cơ', nameVi: 'Chưởng Khống Thiên Cơ', prereq: 'talisman_2', bonuses: { daoHeartBonus: 15, expBonusPct: 15, craftFeeDiscountPct: 10 }, descVi: 'Chưởng khống thiên cơ, phù trận và đạo tâm cùng đạt viên mãn.' }
];

const BONUS_LABELS = {
  combatBonus: (v) => `+${v} chiến lực`,
  gateRewardPct: (v) => `+${v}% thưởng Yêu Đài/Liệt Phùng`,
  puppetExtractBonusPct: (v) => `+${v}% luyện Hồn Khôi`,
  woundMitigationPct: (v) => `-${v}% hại Đạo Thương`,
  smuggleRiskReductionPct: (v) => `-${v}% rủi ro Quỷ Thị`,
  smuggleProfitPct: (v) => `+${v}% lợi nhuận Quỷ Thị`,
  veinYieldPct: (v) => `+${v}% sản lượng Linh Mạch`,
  craftMasterworkPct: (v) => `+${v}% tuyệt phẩm luyện chế`,
  craftFeeDiscountPct: (v) => `-${v}% phí luyện chế`,
  daoHeartBonus: (v) => `+${v} Đạo Tâm độ kiếp`,
  expBonusPct: (v) => `+${v}% tốc độ tu luyện`
};

function formatNodeBonusesVi(bonuses) {
  return Object.entries(bonuses || {})
    .map(([k, v]) => (BONUS_LABELS[k] ? BONUS_LABELS[k](v) : `+${v}`))
    .join(' · ');
}

export function findBoardNode(nodeId) {
  return HEAVENLY_NODES.find((node) => node.id === String(nodeId ?? '').trim()) ?? null;
}

export function ensureHeavenlyBoardState(state) {
  if (!state.cultivation || typeof state.cultivation !== 'object') state.cultivation = {};
  const board = state.cultivation.heavenlyBoard;
  if (!board || typeof board !== 'object') {
    state.cultivation.heavenlyBoard = { allocated: [], bonusPoints: 0 };
  } else {
    if (!Array.isArray(board.allocated)) board.allocated = [];
    board.allocated = board.allocated.filter((id) => Boolean(findBoardNode(id)));
    if (board.bonusPoints === undefined) board.bonusPoints = 0;
  }
  return state.cultivation.heavenlyBoard;
}

export function computeBoardPoints(state) {
  const board = ensureHeavenlyBoardState(state);
  const tier = Math.max(0, Math.trunc(Number(state.cultivation?.realmTier) || 0));
  const arenaPoints = Math.floor((Number(state.arena?.wins) || 0) / 2);
  const gatePoints = Math.max(
    Number(state.cultivation?.titleStats?.gatesCleared) || 0,
    Array.isArray(state.worldSim?.gates)
      ? state.worldSim.gates.filter((gate) => gate?.cleared).length
      : 0
  );
  const wonderPoints = Math.max(
    Object.keys(state.wonders || {}).length,
    Object.keys(state.wonderVisits || {}).length
  );
  const earned = Math.min(9,
    Math.max(0, tier - 1)
    + arenaPoints
    + gatePoints
    + wonderPoints
    + Math.max(0, Math.trunc(Number(board.bonusPoints) || 0))
  );
  const spent = board.allocated.length;
  return {
    earned,
    spent,
    available: Math.max(0, earned - spent),
    unlocked: tier >= BOARD_UNLOCK_REALM
  };
}

function requireNode(nodeId) {
  const node = findBoardNode(nodeId);
  if (!node) throw new SimError('board.node', 'Đạo quả này không tồn tại trên Thiên Cơ Bàn.');
  return node;
}

export function allocateBoardNode(state, nodeId) {
  const node = requireNode(nodeId);
  const board = ensureHeavenlyBoardState(state);
  const points = computeBoardPoints(state);
  if (!points.unlocked) throw new SimError('board.locked', 'Thiên Cơ Bàn chỉ mở khi đạt Trúc Cơ (cảnh giới bậc 2).');
  if (board.allocated.includes(node.id)) throw new SimError('board.allocated', 'Đạo quả này đã được điểm hóa.');
  if (node.prereq && !board.allocated.includes(node.prereq)) {
    const pre = findBoardNode(node.prereq);
    throw new SimError('board.prereq', `Hãy điểm hóa đạo quả tiên quyết ${pre?.nameVi ?? node.prereq} trước.`);
  }
  if (points.available < 1) throw new SimError('board.points', 'Đạo hữu chưa đủ điểm Đạo Quả khả dụng.');
  board.allocated.push(node.id);
  logChronicle(state, `Điểm hóa ${node.nameVi}`, `Thiên Cơ Bàn khai mở đạo quả ${node.nameVi} (${node.branchVi}): ${formatNodeBonusesVi(node.bonuses)}.`);
  return { message: `Đã điểm hóa ${node.nameVi} (${formatNodeBonusesVi(node.bonuses)}).`, node, daysAdvanced: 0 };
}

export function refundBoardNode(state, nodeId) {
  const node = requireNode(nodeId);
  const board = ensureHeavenlyBoardState(state);
  const index = board.allocated.indexOf(node.id);
  if (index < 0) throw new SimError('board.not_allocated', 'Đạo quả này chưa được điểm hóa.');
  if (board.allocated.some((id) => findBoardNode(id)?.prereq === node.id)) {
    throw new SimError('board.dependent', 'Hãy hoàn nguyên các đạo quả bậc sau trước.');
  }
  board.allocated.splice(index, 1);
  logChronicle(state, `Hoàn nguyên ${node.nameVi}`, `Thu hồi 1 điểm Đạo Quả từ ${node.nameVi}.`);
  return { message: `Đã hoàn nguyên ${node.nameVi}, thu lại 1 điểm Đạo Quả.`, node, daysAdvanced: 0 };
}

export function computeHeavenlyBoardBonuses(state) {
  const board = ensureHeavenlyBoardState(state);
  const totals = {
    combatBonus: 0,
    gateRewardPct: 0,
    puppetExtractBonusPct: 0,
    woundMitigationPct: 0,
    smuggleRiskReductionPct: 0,
    smuggleProfitPct: 0,
    veinYieldPct: 0,
    craftMasterworkPct: 0,
    craftFeeDiscountPct: 0,
    daoHeartBonus: 0,
    expBonusPct: 0
  };
  const active = board.allocated.map(findBoardNode).filter(Boolean);
  for (const node of active) {
    for (const [key, value] of Object.entries(node.bonuses)) {
      if (Object.prototype.hasOwnProperty.call(totals, key)) totals[key] += value;
    }
  }
  return { ...totals, activeCount: active.length, activeLabels: active.map((node) => node.nameVi) };
}

export function previewBoardCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':');
  const [, verb, nodeId] = parts;
  const node = findBoardNode(nodeId);
  if (!node) return 'Đạo quả không hợp lệ trên Thiên Cơ Bàn.';
  if (verb === 'alloc') {
    return `Điểm hóa ${node.nameVi} (${node.branchVi}, tốn 1 điểm Đạo Quả): ${formatNodeBonusesVi(node.bonuses)}.`;
  }
  if (verb === 'refund') {
    return `Hoàn nguyên ${node.nameVi}, thu lại 1 điểm Đạo Quả để phân bổ nhánh khác.`;
  }
  return 'Lệnh Thiên Cơ Bàn không hợp lệ.';
}

export function executeBoardCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':');
  if (parts[0] !== 'board' || parts.length !== 3) throw new SimError('board.command', 'Lệnh Thiên Cơ Bàn không hợp lệ.');
  if (parts[1] === 'alloc') return allocateBoardNode(state, parts[2]);
  if (parts[1] === 'refund') return refundBoardNode(state, parts[2]);
  throw new SimError('board.command', 'Lệnh Thiên Cơ Bàn không hợp lệ.');
}

export function renderHeavenlyBoardSection(state) {
  const board = ensureHeavenlyBoardState(state);
  const points = computeBoardPoints(state);
  const rows = !points.unlocked
    ? []
    : HEAVENLY_NODES.filter((node) => {
      const allocated = board.allocated.includes(node.id);
      const prereqOk = !node.prereq || board.allocated.includes(node.prereq);
      return allocated || prereqOk;
    }).map((node) => {
      const allocated = board.allocated.includes(node.id);
      const prereqOk = !node.prereq || board.allocated.includes(node.prereq);
      const dependent = board.allocated.some((id) => findBoardNode(id)?.prereq === node.id);
      const canAlloc = points.unlocked && !allocated && prereqOk && points.available > 0;
      const commands = allocated
        ? (dependent ? [] : [{ id: `board:refund:${node.id}`, label: 'Hoàn nguyên', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '+1 điểm' }])
        : (canAlloc ? [{ id: `board:alloc:${node.id}`, label: 'Điểm hóa', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '1 Đạo Quả' }] : []);
      const statusVi = allocated
        ? 'Đã điểm hóa'
        : points.available > 0
          ? `Sẵn sàng (${points.available} điểm)`
          : 'Chưa đủ điểm';
      return {
        key: `board:${node.id}`,
        cells: [node.branchVi, node.nameVi, formatNodeBonusesVi(node.bonuses), statusVi],
        commands,
        title: `${node.nameVi} · ${node.branchVi}`,
        details: [
          { label: 'Hiệu lực', value: formatNodeBonusesVi(node.bonuses) },
          { label: 'Đạo nghĩa', value: node.descVi },
          { label: 'Điểm Đạo Quả', value: `${points.available} khả dụng / ${points.earned} tổng (tích từ đột phá, thắng Yêu Đài, phá Liệt Phùng, du ngoạn Kỳ Quan)` }
        ],
        rarityHint: allocated ? 'legendary' : node.prereq ? 'epic' : 'rare',
        tags: ['destiny'],
        isMuted: !allocated && !canAlloc
      };
    });
  return {
    heading: `Thiên Cơ Bàn · Đạo Quả (${points.available}/${points.earned} điểm)`,
    columns: ['Nhánh', 'Đạo Quả', 'Hiệu lực', 'Trạng thái'],
    rows,
    isHiddenWhenEmpty: true,
    viewMode: 'DefaultTable'
  };
}
