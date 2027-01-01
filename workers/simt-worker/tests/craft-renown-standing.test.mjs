import test from 'node:test';
import assert from 'node:assert/strict';
import { CRAFT_DISCIPLINES, CRAFT_STANDING_TIERS, getCraftStanding, ensureCraftRenownState, spawnCraftRequest, executeCraftRequestCommand } from '../src/modules/craft-renown.js';

test('getCraftStanding is read-only for a fresh state', () => {
  const state = { player: { fame: 0 }, bag: {} };
  const before = structuredClone(state);
  const standing = getCraftStanding(state);
  assert.deepEqual(state, before);
  assert.equal(standing.completedOrders, 0);
  assert.equal(standing.titleVi, 'Vô Danh');
});

test('standing tiers advance at their exact thresholds', () => {
  const cases = [
    { score: 0, player: {} },
    { score: 20, player: { craftRenown: { rep: { forging: 20 } } } },
    { score: 45, player: { workshop: { tier: 5 }, guild: {}, craftRenown: { rep: { forging: 10 } } } },
    { score: 70, player: { workshop: { tier: 5 }, guild: {}, professions: { forging: { rank: 5 } }, craftRenown: { rep: { forging: 15 } } } },
    { score: 90, player: { fame: 900, workshop: { tier: 5 }, guild: {}, professions: { forging: { rank: 5 } }, craftRenown: { rep: { forging: 20 } } } },
  ];
  for (let i = 0; i < cases.length; i++) {
    const state = { player: cases[i].player };
    const standing = getCraftStanding(state);
    assert.equal(standing.score, cases[i].score);
    assert.equal(standing.tierIndex, i);
    assert.equal(standing.titleVi, CRAFT_STANDING_TIERS[i].titleVi);
    assert.equal(standing.vipAuctionAccess, i >= 3);
  }
});

test('higher standing scales patron contract rewards upward', () => {
  const makeState = completedCount => ({ clock: { dayIndex: 50 }, player: { fame: 0, craftRenown: { rep: { forging: 20 }, completedCount } }, worldSim: {} });
  const low = spawnCraftRequest(makeState(0), 1, 'forging');
  const high = spawnCraftRequest(makeState(70), 1, 'forging');
  assert.ok(low && high);
  assert.ok(high.rewardCash > low.rewardCash);
  assert.ok(high.rewardFame > low.rewardFame);
});

test('successful delivery increments completedCount once and preserves completion effects', () => {
  const state = { clock: { dayIndex: 12 }, bag: { 60: 1 }, ledger: { cash: 30 }, player: { fame: 4 } };
  const c = ensureCraftRenownState(state);
  c.requests.push({ id: 'standing_delivery', npcId: 1, npcNameVi: 'Khách', discipline: 'cooking', itemId: 60, qty: 1, status: 'active', rewardCash: 25, rewardFame: 3 });
  const result = executeCraftRequestCommand(state, 'craft_req:deliver:standing_delivery');
  assert.equal(result.ok, true);
  assert.equal(c.completedCount, 1);
  assert.equal(c.requests[0].status, 'completed');
  assert.equal(c.requests[0].completedDay, 12);
  assert.equal(state.bag[60], 0);
  assert.equal(state.ledger.cash, 55);
  assert.equal(state.player.fame, 7);
});
