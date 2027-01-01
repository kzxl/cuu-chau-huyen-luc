import test from 'node:test';
import assert from 'node:assert/strict';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { CITIES } from '../src/core/world-data.js';
import { listWorldActors, getActorsAtCity, countActorsByKind } from '../src/modules/world-sim/actors.js';
import { tickCityEconomyDay, getCityEconomyView } from '../src/modules/world-sim/city-economy.js';

test('actor facade unifies heroes and dynamic NPCs without mutating saves', () => {
  const state = { worldSim: { npcStates: {}, npcLocations: {}, dynamicNpcs: [
    { id: 10001, nameVi: 'Dynamic A', cityId: 2, alive: true },
    { id: 10002, nameVi: 'Dynamic B', cityId: 3, alive: true },
  ] } };
  const before = JSON.stringify(state);
  const actors = listWorldActors(state);
  assert.equal(actors.length, HERO_NPCS.length + 2);
  assert.equal(new Set(actors.map((actor) => actor.id)).size, actors.length);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), JSON.parse(before));
  assert.equal(countActorsByKind(state).dynamicAlive, 2);
});

test('dead heroes and dynamic NPCs follow the includeDead option', () => {
  const state = { worldSim: { npcStates: { 1: { alive: false } }, dynamicNpcs: [
    { id: 10001, nameVi: 'Dead', alive: false },
  ] } };
  assert.equal(listWorldActors(state).some((actor) => actor.id === 1), false);
  assert.equal(listWorldActors(state).some((actor) => actor.id === 10001), false);
  assert.equal(listWorldActors(state, { includeDead: true }).some((actor) => actor.id === 1), true);
  assert.equal(listWorldActors(state, { includeDead: true }).some((actor) => actor.id === 10001), true);
});

test('city lookup honors hero location overrides', () => {
  const hero = HERO_NPCS[0];
  const state = { worldSim: { npcLocations: { [hero.id]: 20 } } };
  assert.ok(getActorsAtCity(state, 20).some((actor) => actor.id === hero.id));
  assert.equal(getActorsAtCity(state, hero.cityId).some((actor) => actor.id === hero.id), false);
});

test('city economy tick is deterministic, bounded, and leaves rngState untouched', () => {
  const make = () => ({ rngState: 987654, clock: { dayIndex: 17 }, player: { currentCityId: 1 }, worldSim: {} });
  const left = make(); const right = make();
  const ids = CITIES.slice(0, 30).map((city) => city.id);
  tickCityEconomyDay(left, { activeCityIds: ids });
  tickCityEconomyDay(right, { activeCityIds: ids });
  assert.deepEqual(left.worldSim.cityEconomy, right.worldSim.cityEconomy);
  assert.equal(left.rngState, 987654);
  assert.equal(Object.keys(left.worldSim.cityEconomy.cities).length, 24);
  for (const record of Object.values(left.worldSim.cityEconomy.cities)) {
    assert.ok(record.supplyIndex >= 40 && record.supplyIndex <= 160);
    assert.ok(record.demandIndex >= 40 && record.demandIndex <= 160);
  }
});

test('untracked economy view is read-only and returns a deterministic baseline', () => {
  const state = { worldSim: {} };
  const before = JSON.stringify(state);
  assert.deepEqual(getCityEconomyView(state, 3), {
    cityId: 3, supplyIndex: 100, demandIndex: 100, scarcityTag: 'balanced',
    priceHintPct: 0, lastTickDay: null, tracked: false,
  });
  assert.equal(JSON.stringify(state), before);
});
