import test from 'node:test';
import assert from 'node:assert/strict';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { executeCraftRequestCommand } from '../src/modules/craft-renown.js';

const makeState = (overrides = {}) => {
  const request = { id: 'cr_balance', npcId: HERO_NPCS[0].id, npcNameVi: HERO_NPCS[0].nameVi, discipline: 'forging', status: 'active', itemId: 36, qty: 2, rewardCash: 100, rewardFame: 5, rewardGuildXp: 1 };
  return { player: { currentCityId: 7, fame: 10, craftRenown: { requests: [request], rep: { forging: 0 } } }, bag: { 36: 2 }, ledger: { cash: 20 }, social: { affinity: {} }, rngState: 123, ...overrides };
};
const run = (state, action) => executeCraftRequestCommand(state, `craft_req:${action}:cr_balance`);

test('completed delivery cannot pay cash, fame, or reputation twice', () => {
  const state = makeState();
  assert.equal(run(state, 'deliver').ok, true);
  const snapshot = { cash: state.ledger.cash, fame: state.player.fame, rep: state.player.craftRenown.rep.forging };
  assert.equal(run(state, 'deliver').ok, false);
  assert.deepEqual({ cash: state.ledger.cash, fame: state.player.fame, rep: state.player.craftRenown.rep.forging }, snapshot);
});

test('delivery needs the requested quantity and leaves request and ledger untouched', () => {
  const state = makeState({ bag: { 36: 1 } });
  assert.equal(run(state, 'deliver').ok, false);
  assert.equal(state.player.craftRenown.requests[0].status, 'active');
  assert.deepEqual(state.ledger, { cash: 20 });
});

test('delivery supports city bags and rejects insufficient city quantity', () => {
  const enough = makeState({ bag: { 7: { 36: 2 } } });
  assert.equal(run(enough, 'deliver').ok, true);
  assert.equal(enough.bag[7][36], 0);
  const short = makeState({ bag: { 7: { 36: 1 } } });
  assert.equal(run(short, 'deliver').ok, false);
  assert.equal(short.player.craftRenown.requests[0].status, 'active');
});

test('haggle and accept are one time actions', () => {
  const state = makeState({ player: { currentCityId: 7, fame: 10, attributes: { cha: 80 }, craftRenown: { requests: [{ id: 'cr_balance', npcId: HERO_NPCS[0].id, discipline: 'forging', status: 'pending', rewardCash: 100, rewardFame: 5, rewardGuildXp: 1 }], rep: {} } } });
  assert.equal(run(state, 'accept').ok, true);
  const affinity = state.social.affinity[HERO_NPCS[0].id];
  assert.equal(run(state, 'accept').ok, false);
  assert.equal(state.social.affinity[HERO_NPCS[0].id], affinity);
  assert.equal(run(state, 'haggle').ok, true);
  const rewardCash = state.player.craftRenown.requests[0].rewardCash;
  assert.equal(run(state, 'haggle').ok, false);
  assert.equal(state.player.craftRenown.requests[0].rewardCash, rewardCash);
});

test('invalid status transitions and unknown actions fail closed', () => {
  const state = makeState();
  state.player.craftRenown.requests[0].status = 'completed';
  assert.equal(run(state, 'decline').ok, false);
  state.player.craftRenown.requests[0].status = 'failed';
  assert.equal(run(state, 'abandon').ok, false);
  assert.equal(run(state, 'mystery').ok, false);
});
