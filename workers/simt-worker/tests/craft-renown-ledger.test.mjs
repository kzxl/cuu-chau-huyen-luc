import test from 'node:test';
import assert from 'node:assert/strict';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { executeCraftRequestCommand, tickCraftGravity } from '../src/modules/craft-renown.js';

const request = (overrides = {}) => ({
  id: 'cr_test', npcId: HERO_NPCS[0].id, npcNameVi: HERO_NPCS[0].nameVi,
  discipline: 'forging', status: 'active', itemId: 36, qty: 1,
  rewardCash: 125, rewardFame: 0, escrowMaterial: { refValue: 40 },
  ...overrides,
});
const stateWithRequest = (ledger, req = request()) => ({
  player: { currentCityId: 7, fame: 0, craftRenown: { requests: [req], rep: {} } },
  ledger, clock: { dayIndex: 40, year: 184, month: 2, day: 10 },
  bag: { [req.itemId]: req.qty },
});

test('deliver and compensate use the campaign ledger journal without changing cash', () => {
  const delivered = stateWithRequest({ cash: 900, liquid: 50, safe: 0, nextId: 1, entries: [] });
  executeCraftRequestCommand(delivered, 'craft_req:deliver:cr_test');
  assert.equal(delivered.ledger.liquid, 175);
  assert.equal(delivered.ledger.cash, 900);
  assert.deepEqual(delivered.ledger.entries.map(({ direction, amount, journalCode, moduleId }) => ({ direction, amount, journalCode, moduleId })), [
    { direction: 'In', amount: 125, journalCode: 'CRAFT.REWARD', moduleId: 'craft_renown' },
  ]);

  const compensated = stateWithRequest({ cash: 900, liquid: 100, safe: 0, nextId: 1, entries: [] });
  executeCraftRequestCommand(compensated, 'craft_req:compensate:cr_test');
  assert.equal(compensated.ledger.liquid, 40);
  assert.equal(compensated.ledger.cash, 900);
  assert.deepEqual(compensated.ledger.entries.map(({ direction, amount, journalCode, moduleId }) => ({ direction, amount, journalCode, moduleId })), [
    { direction: 'Out', amount: 60, journalCode: 'CRAFT.COMPENSATE', moduleId: 'craft_renown' },
  ]);
});

test('legacy cash-only ledger remains compatible for deliver and compensate', () => {
  const delivered = stateWithRequest({ cash: 30 });
  executeCraftRequestCommand(delivered, 'craft_req:deliver:cr_test');
  assert.equal(delivered.ledger.cash, 155);
  assert.equal(delivered.ledger.liquid, undefined);

  const compensated = stateWithRequest({ cash: 30 });
  executeCraftRequestCommand(compensated, 'craft_req:compensate:cr_test');
  assert.equal(compensated.ledger.cash, -30);
  assert.equal(compensated.ledger.liquid, undefined);
});

test('deliver deducts the item from a city-keyed bag when no flat item exists', () => {
  const req = request();
  const state = stateWithRequest({ cash: 30 }, req);
  state.bag = { 7: { [req.itemId]: 2 } };
  executeCraftRequestCommand(state, 'craft_req:deliver:cr_test');
  assert.equal(state.bag[7][req.itemId], 1);
});

function gravityState(overrides = {}) {
  const npcStates = Object.fromEntries(HERO_NPCS.map(npc => [npc.id, { alive: true }]));
  return {
    clock: { dayIndex: 40 }, player: { currentCityId: 7, fame: 0, workshop: { tier: 5 } },
    worldSim: { npcStates }, ...overrides,
  };
}

test('tickCraftGravity skips dead heroes', () => {
  const state = gravityState();
  const dead = HERO_NPCS[0];
  state.worldSim.npcStates[dead.id].alive = false;
  state.player.craftRenown = { npcCooldowns: {}, requests: [], rep: {} };
  tickCraftGravity(state);
  assert.equal(state.worldSim.npcStates[dead.id].goal, undefined);
});

test('tickCraftGravity treats null cooldown as ready and respects an active cooldown', () => {
  const state = gravityState();
  const cooled = HERO_NPCS[0], ready = HERO_NPCS[1];
  state.player.craftRenown = { npcCooldowns: { [cooled.id]: 20, [ready.id]: null }, requests: [], rep: {} };
  tickCraftGravity(state);
  assert.equal(state.worldSim.npcStates[cooled.id].goal, undefined);
  assert.equal(state.worldSim.npcStates[ready.id].goal, 'seek_craft');
});
