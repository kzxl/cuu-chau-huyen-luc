import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignState } from '../src/core/state.js';
import { findCity } from '../src/core/world-data.js';
import { findItem } from '../src/modules/economy-data.js';
import { applyAbodeThreat, tickAbodeAndEventsDays, upgradeAbodeFacility } from '../src/modules/abode-events.js';

function makeState() {
  const state = createCampaignState({ campaignId: 'abode_depth_test', seed: 19, startCityId: 1 });
  state.ledger.liquid = 50000;
  state.abode.founded = true;
  state.abode.cityId = 1;
  state.abode.nameVi = 'Test Abode';
  state.abode.facilities = { spiritArray: 0, herbGarden: 0, pillRoom: 0, wardArray: 0, beastPen: 0 };
  state.bag = { 1: {} };
  return state;
}

function give(state, itemId, qty) {
  state.bag[1][itemId] = (state.bag[1][itemId] || 0) + qty;
}

test('facility upgrades preserve Lv 1-3 costs and charge escalating Lv 4-5 materials', () => {
  const state = makeState();
  give(state, 13, 13);
  for (const [nextLv, fee] of [[1, 200], [2, 400], [3, 600]]) {
    const beforeCash = state.ledger.liquid;
    const beforeOre = state.bag[1][13];
    upgradeAbodeFacility(state, 'spiritArray');
    assert.equal(beforeCash - state.ledger.liquid, fee);
    assert.equal(beforeOre - state.bag[1][13], 2);
    assert.equal(state.abode.facilities.spiritArray, nextLv);
  }

  give(state, 36, 3);
  let beforeCash = state.ledger.liquid;
  upgradeAbodeFacility(state, 'spiritArray');
  assert.equal(beforeCash - state.ledger.liquid, 1400);
  assert.equal(state.bag[1][13], 4);
  assert.equal(state.bag[1][36], 2);
  beforeCash = state.ledger.liquid;
  upgradeAbodeFacility(state, 'spiritArray');
  assert.equal(beforeCash - state.ledger.liquid, 2500);
  assert.equal(state.bag[1][13] ?? 0, 0);
  assert.equal(state.bag[1][36] ?? 0, 0);
  assert.equal(findItem(36)?.code, 'thunder_core');
});

test('Lv 4-5 upgrades fail without the rare catalyst and leave resources untouched', () => {
  const state = makeState();
  state.abode.facilities.spiritArray = 3;
  give(state, 13, 20);
  const beforeCash = state.ledger.liquid;
  assert.throws(() => upgradeAbodeFacility(state, 'spiritArray'), (err) => err.code === 'abode.catalyst');
  assert.equal(state.ledger.liquid, beforeCash);
  assert.equal(state.bag[1][13], 20);
  give(state, 36, 1);
  upgradeAbodeFacility(state, 'spiritArray');
  assert.equal(state.abode.facilities.spiritArray, 4);
  assert.throws(() => upgradeAbodeFacility(state, 'spiritArray'), (err) => err.code === 'abode.catalyst');
  assert.equal(state.abode.facilities.spiritArray, 4);
});

test('passive storage caps scale above the legacy Lv 1-3 limits', () => {
  const state = makeState();
  state.abode.facilities = { spiritArray: 5, herbGarden: 5, pillRoom: 0, wardArray: 0, beastPen: 5 };
  tickAbodeAndEventsDays(state, 1000);
  assert.equal(state.abode.storedExp, 1600);
  assert.equal(state.abode.storedQi, 600);
  assert.equal(state.abode.storedHerbs, 120);
  assert.equal(state.abode.storedBeastMats, 80);
});

test('ward levels reduce abode threat losses and Lv 4-5 repel moderate threats', () => {
  const exposed = makeState();
  Object.assign(exposed.abode, { storedExp: 1000, storedHerbs: 100, storedBeastMats: 100 });
  const exposedResult = applyAbodeThreat(exposed, { severity: 2 });

  const protectedState = makeState();
  protectedState.abode.facilities.wardArray = 4;
  Object.assign(protectedState.abode, { storedExp: 1000, storedHerbs: 100, storedBeastMats: 100 });
  const protectedResult = applyAbodeThreat(protectedState, { severity: 2 });
  assert.ok(exposedResult.lostExp > protectedResult.lostExp);
  assert.ok(exposedResult.lostHerbs > protectedResult.lostHerbs);
  assert.equal(protectedResult.defended, true);
  assert.equal(protectedResult.mitigationPct, 72);
  assert.equal(protectedResult.lostExp + protectedResult.lostHerbs + protectedResult.lostBeastMats, 0);
  assert.match(protectedState.chronicle.at(-1).title, /đẩy lui/iu);

  protectedState.abode.facilities.wardArray = 5;
  assert.equal(applyAbodeThreat(protectedState, { severity: 4 }).defended, true);
});

test('Grand Tournament rotation includes verified outer-continent cities', () => {
  const state = makeState();
  const expectedCities = [1, 15, 13, 12, 9, 90, 70, 65, 76, 81, 96, 61, 108, 103, 113];
  for (const cityId of expectedCities) assert.ok(findCity(cityId), `city ${cityId} must exist`);

  state.tournament.id = 4;
  state.clock.dayIndex = 100;
  const visited = [];
  for (let index = 0; index < expectedCities.length; index += 1) {
    state.tournament.active = false;
    state.tournament.nextDay = state.clock.dayIndex;
    tickAbodeAndEventsDays(state, 0);
    visited.push(state.tournament.cityId);
    state.clock.dayIndex += 50;
  }
  assert.deepEqual(visited, expectedCities.slice(4).concat(expectedCities.slice(0, 4)));
  assert.ok(visited.some((cityId) => cityId >= 61));
});
