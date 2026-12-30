import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_UNLOCK_REALM, HEAVENLY_NODES, findBoardNode, ensureHeavenlyBoardState,
  computeBoardPoints, allocateBoardNode, refundBoardNode, computeHeavenlyBoardBonuses,
  previewBoardCommand, executeBoardCommand, renderHeavenlyBoardSection
} from '../src/modules/heavenly-board.js';

const state = (overrides = {}) => ({
  cultivation: { realmTier: 2 }, arena: { wins: 0 }, worldSim: { gates: [] },
  wonderVisits: {}, chronicle: [], clock: { dayIndex: 0 }, ...overrides
});

test('exports nine canonical nodes and initializes board state', () => {
  assert.equal(BOARD_UNLOCK_REALM, 2);
  assert.equal(HEAVENLY_NODES.length, 9);
  assert.equal(findBoardNode('slayer_1').nameVi, 'Phá Yêu Ấn');
  assert.equal(findBoardNode('missing'), null);
  const s = { cultivation: {} };
  assert.deepEqual(ensureHeavenlyBoardState(s), { allocated: [], bonusPoints: 0 });
});

test('computes points with the cap, unlock, and every earning source', () => {
  const s = state({
    cultivation: { realmTier: 3, heavenlyBoard: { allocated: [], bonusPoints: 2 } },
    arena: { wins: 5 },
    worldSim: { gates: [{ cleared: true }, { cleared: false }] },
    wonderVisits: { a: true, b: true }
  });
  assert.deepEqual(computeBoardPoints(s), { earned: 9, spent: 0, available: 9, unlocked: true });
  assert.equal(computeBoardPoints(state({ cultivation: { realmTier: 1 } })).unlocked, false);
});

test('enforces unlock, prerequisites, duplicates, and available points', () => {
  assert.throws(() => allocateBoardNode(state({ cultivation: { realmTier: 1 } }), 'slayer_1'), { code: 'board.locked' });
  const s = state(); // realmTier 2 gives 1 earned point
  assert.throws(() => allocateBoardNode(s, 'slayer_2'), { code: 'board.prereq' });
  allocateBoardNode(s, 'slayer_1');
  assert.throws(() => allocateBoardNode(s, 'slayer_1'), { code: 'board.allocated' });
  assert.throws(() => allocateBoardNode(s, 'commerce_1'), { code: 'board.points' });
});

test('blocks dependent refunds and aggregates active bonuses', () => {
  const s = state({ cultivation: { realmTier: 10 } });
  for (const id of ['slayer_1', 'slayer_2', 'slayer_3', 'commerce_1', 'talisman_1', 'talisman_2', 'talisman_3']) {
    allocateBoardNode(s, id);
  }
  assert.throws(() => refundBoardNode(s, 'slayer_1'), { code: 'board.dependent' });
  assert.deepEqual(computeHeavenlyBoardBonuses(s), {
    combatBonus: 26, gateRewardPct: 42, puppetExtractBonusPct: 15, woundMitigationPct: 5,
    smuggleRiskReductionPct: 10, smuggleProfitPct: 8, veinYieldPct: 0,
    craftMasterworkPct: 15, craftFeeDiscountPct: 20, daoHeartBonus: 25, expBonusPct: 25,
    activeCount: 7,
    activeLabels: ['Phá Yêu Ấn', 'Tàn Hồn Dẫn', 'Song Giới Phá Pháp', 'Quỷ Thị Thông Hành', 'Linh Bút Như Thần', 'Thiên Cơ Hộ Đạo', 'Chưởng Khống Thiên Cơ']
  });
});

test('previews and executes allocation and refund commands and renders canonical table DTO', () => {
  const s = state();
  assert.match(previewBoardCommand(s, 'board:alloc:slayer_1'), /Phá Yêu Ấn/);
  assert.equal(executeBoardCommand(s, 'board:alloc:slayer_1').node.id, 'slayer_1');
  assert.equal(executeBoardCommand(s, 'board:refund:slayer_1').node.id, 'slayer_1');
  const section = renderHeavenlyBoardSection(s);
  assert.match(section.heading, /Thiên Cơ Bàn · Đạo Quả/);
  assert.deepEqual(section.columns, ['Nhánh', 'Đạo Quả', 'Hiệu lực', 'Trạng thái']);
  assert.equal(section.rows.length, 3);
  assert.ok(section.rows.every((row) => Array.isArray(row.tags) && row.tags.includes('destiny')));
  assert.ok(section.rows.some((row) => row.commands.some((c) => c.id === 'board:alloc:slayer_1')));
});
