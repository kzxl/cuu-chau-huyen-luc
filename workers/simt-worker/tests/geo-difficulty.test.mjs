import test from 'node:test';
import assert from 'node:assert/strict';
import { CITIES, MYSTIC_REALMS } from '../src/core/world-data.js';
import { SimEngine } from '../src/modules/engine.js';
import { tickGateDays } from '../src/modules/gates.js';

const newGame = (seed, startCityId) => SimEngine.createNew({
  campaignId: 'geo-difficulty',
  name: 'Lữ Khách',
  scenarioCode: '184',
  seed,
  startCityId
});

test('mystic realm catalog appends two valid Tier-5 regional realms', () => {
  assert.equal(MYSTIC_REALMS.length, 64);
  assert.deepEqual(MYSTIC_REALMS.map((realm) => realm.id), Array.from({ length: 64 }, (_, i) => i + 1));
  assert.equal(new Set(MYSTIC_REALMS.map((realm) => realm.code)).size, 64);
  assert.ok(MYSTIC_REALMS.every((realm) => CITIES.some((city) => city.id === realm.anchorCitadelId)));
  const eternalNight = MYSTIC_REALMS.find((realm) => realm.id === 52);
  const featheredSun = MYSTIC_REALMS.find((realm) => realm.id === 53);
  assert.equal(eternalNight.anchorCitadelId, 113);
  assert.equal(CITIES.find((city) => city.id === eternalNight.anchorCitadelId).code, 'endless_night_platform');
  assert.equal(featheredSun.anchorCitadelId, 107);
  assert.equal(CITIES.find((city) => city.id === featheredSun.anchorCitadelId).code, 'world_end_fire');
  assert.ok([eternalNight, featheredSun].every((realm) => realm.minRealmTier === 5 && realm.dangerLevel === 6));
});

test('gate refill ranks skew harder in danger-5 regions and retain an E/D safety gate', () => {
  const sampleRanks = (cityId) => {
    const ranks = { E: 0, D: 1, C: 2, B: 3, A: 4, S: 5 };
    const observed = [];
    for (let seed = 1; seed <= 40; seed += 1) {
      const { state } = newGame(seed, cityId);
      state.worldSim.gates = [{ id: 1, rank: 'E', anchorCityId: cityId, expiresDay: 99, cleared: true }];
      state.worldSim.nextGateId = 2;
      tickGateDays(state, 1);
      const spawned = state.worldSim.gates;
      assert.ok(spawned.some((gate) => gate.rank === 'E' || gate.rank === 'D'));
      for (const gate of spawned) observed.push(ranks[gate.rank]);
    }
    return observed.reduce((sum, rank) => sum + rank, 0) / observed.length;
  };

  assert.ok(sampleRanks(105) > sampleRanks(45));
});

test('danger-5 city hunts have higher danger and rewards than danger-1 city hunts', () => {
  const homeHunt = (cityId) => {
    const { state } = newGame(184, cityId);
    return state.hunts.list.find((hunt) => hunt.cityId === cityId);
  };
  const safe = homeHunt(45);
  const dangerous = homeHunt(105);
  assert.equal(safe.huntTier, 0);
  assert.ok(dangerous.huntTier > safe.huntTier);
  assert.ok(dangerous.dangerLevel > safe.dangerLevel);
  assert.ok(dangerous.reward.cash > safe.reward.cash);
  assert.ok(dangerous.reward.exp > safe.reward.exp);
});
