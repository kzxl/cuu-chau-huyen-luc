import test from 'node:test';
import assert from 'node:assert/strict';
import { fromDayIndex } from '../src/core/clock.js';
import { createCampaignState } from '../src/core/state.js';
import { findCity, getCelestialPhenomenon } from '../src/core/world-data.js';
import { getCityItemPrice } from '../src/modules/economy.js';
import { findItem } from '../src/modules/economy-data.js';

function freshState() {
  return createCampaignState({ campaignId: 'market_pressure', scenarioCode: '184', seed: 7 });
}

function setClockDay(state, dayIndex) {
  const date = fromDayIndex(dayIndex);
  state.clock.year = date.year;
  state.clock.month = date.month;
  state.clock.day = date.day;
  state.clock.dayIndex = dayIndex;
}

test('an active war raises a local buy price', () => {
  const state = freshState();
  const cityId = 1;
  const city = findCity(cityId);
  const item = findItem(6);
  const before = getCityItemPrice(state, cityId, item).buyPrice;
  state.worldSim.wars = [{
    id: 1,
    attackerId: city.factionId,
    defenderId: city.factionId === 2 ? 3 : 2,
    fromCityId: cityId,
    targetCityId: 2,
    startDay: state.clock.dayIndex,
    resolveDay: state.clock.dayIndex + 10
  }];
  const after = getCityItemPrice(state, cityId, item).buyPrice;
  assert.ok(after > before, `war should raise local buy price (${after} vs ${before})`);
  assert.equal(getCityItemPrice(state, cityId, item).buyPrice, after);
});

test('blood_moon raises an epic buy price', () => {
  const state = freshState();
  const cityId = 2;
  const item = findItem(18);
  assert.equal(item.rarity, 'epic');

  // Same season, day-of-month, scarcity phase and jitter; only the sky differs.
  setClockDay(state, 66059);
  assert.notEqual(getCelestialPhenomenon(state.clock.dayIndex).code, 'blood_moon');
  const calm = getCityItemPrice(state, cityId, item).buyPrice;

  setClockDay(state, 66029);
  assert.equal(getCelestialPhenomenon(state.clock.dayIndex).code, 'blood_moon');
  const moon = getCityItemPrice(state, cityId, item).buyPrice;
  assert.ok(moon > calm, `blood_moon should raise epic buy price (${moon} vs ${calm})`);
});

test('a missing cityMarks field changes nothing', () => {
  const state = freshState();
  const cityId = 1;
  const item = findItem(1);
  const baseline = getCityItemPrice(state, cityId, item).buyPrice;

  delete state.cityMarks;
  assert.equal(getCityItemPrice(state, cityId, item).buyPrice, baseline);

  state.cityMarks = {};
  assert.equal(getCityItemPrice(state, cityId, item).buyPrice, baseline);

  state.cityMarks[cityId] = { noteVi: 'không có giá' };
  assert.equal(getCityItemPrice(state, cityId, item).buyPrice, baseline);
});
