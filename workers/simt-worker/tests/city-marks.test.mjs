import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { CITIES, wonderOfCity } from '../src/core/world-data.js';
import { HIDDEN_NEEDS, loreOf } from '../src/modules/stroll-lore/index.js';
import { chatWithLocal, localNpcsForCity } from '../src/modules/local-npcs.js';

const LIGHT = { includeMap: false };

function newGame(cityId, seed = 11) {
  const engine = SimEngine.createNew({ campaignId: `marks_${cityId}_${seed}`, name: 'Lữ Khách', scenarioCode: '184', seed, startCityId: 1 });
  engine.state.player.currentCityId = cityId;
  const wonder = wonderOfCity(cityId);
  if (wonder) engine.state.wonders = { [wonder.code]: 1 };
  engine.state.ledger.liquid = 100_000;
  engine.state.player.stamina = 120;
  return engine;
}

const plainCity = (continent) => CITIES.find((c) => c.continent === continent && !loreOf(continent).hidden.some((h) => h.cityId === c.id)).id;

const pend = (engine, eventType, code, extra = {}) => {
  engine.state.pendingStroll = {
    eventType,
    locationName: 'Bến Thử · Thành Thử',
    cityId: engine.state.player.currentCityId,
    code,
    stage: eventType === 'Mystery' ? 'start' : null,
    act: 1,
    flags: [],
    ...extra
  };
};

const markOf = (state, cityId) => state.cityMarks?.[cityId] ?? state.cityMarks?.[String(cityId)] ?? null;

function assertMark(mark, { code, day }) {
  assert.ok(mark, 'expected a city mark');
  assert.equal(mark.code, code);
  assert.equal(mark.day, day);
  assert.ok(Number.isInteger(mark.pricePermille));
  assert.ok(mark.pricePermille >= 940 && mark.pricePermille <= 1060, mark.pricePermille);
  assert.equal(typeof mark.noteVi, 'string');
  assert.ok(mark.noteVi.trim().length > 0);
}

test('Finishing a tale writes a bounded city mark', () => {
  const tale = loreOf('central_earth').tales.find((t) => t.code === 'central_earth_painter_in_mogao_cave');
  const cityId = plainCity('central_earth');
  const engine = newGame(cityId);
  pend(engine, 'Tale', tale.code);
  const result = engine.resolveStrollChoice('c0', null, LIGHT);
  assert.equal(result.ok, true);
  assert.equal(engine.state.pendingStroll, null);
  const mark = markOf(engine.state, cityId);
  assertMark(mark, { code: tale.code, day: engine.state.clock.dayIndex });
  assert.ok(mark.pricePermille < 1000, 'rest should make the city slightly cheaper');
});

test('Greed on a finished tale makes the city slightly dearer, and a later mark replaces it', () => {
  const tale = loreOf('central_earth').tales.find((t) => t.code === 'central_earth_painter_in_mogao_cave');
  const cityId = plainCity('central_earth');
  const engine = newGame(cityId);
  pend(engine, 'Tale', tale.code);
  engine.resolveStrollChoice('c2', null, LIGHT);
  const greedy = markOf(engine.state, cityId);
  assertMark(greedy, { code: tale.code, day: engine.state.clock.dayIndex });
  assert.ok(greedy.pricePermille > 1000, 'greed should make the city slightly dearer');

  const other = loreOf('central_earth').tales.find((t) => t.code === 'central_earth_tea_waiting_for_thunder');
  engine.state.clock.dayIndex += 3;
  pend(engine, 'Tale', other.code);
  engine.resolveStrollChoice('c2', null, LIGHT);
  const later = markOf(engine.state, cityId);
  assert.equal(Object.keys(engine.state.cityMarks).length, 1);
  assertMark(later, { code: other.code, day: engine.state.clock.dayIndex });
  assert.ok(later.pricePermille < 1000, 'mercy should make the city slightly cheaper');
});

test('A mystery ending, a trail, and a secret place each leave a mark', () => {
  const mystery = loreOf('central_earth').mysteries.find((m) => m.code === 'central_earth_unfinished_go_game');
  const cityId = plainCity('central_earth');
  const engine = newGame(cityId);
  pend(engine, 'Mystery', mystery.code);
  assert.equal(engine.resolveStrollChoice('c2', null, LIGHT).ok, true);
  assertMark(markOf(engine.state, cityId), { code: mystery.code, day: engine.state.clock.dayIndex });

  const lore = loreOf('star_sands');
  const [trace] = lore.traces;
  const tale = lore.tales.find((t) => t.choices.some((c) => c.trace === trace.code));
  const trailEngine = newGame(plainCity('star_sands'), 21);
  for (const attr of Object.keys(trailEngine.state.player.attributes)) trailEngine.state.player.attributes[attr] = 150;
  const index = tale.choices.findIndex((c) => c.trace === trace.code);
  for (let i = 0; i < 20 && !trailEngine.state.strollLore?.leads?.length; i += 1) {
    pend(trailEngine, 'Tale', tale.code);
    trailEngine.resolveStrollChoice(`c${index}`, null, LIGHT);
  }
  trailEngine.state.player.currentCityId = trace.toCityId;
  const wonder = wonderOfCity(trace.toCityId);
  if (wonder) trailEngine.state.wonders = { [wonder.code]: 1 };
  const found = trailEngine.stroll(LIGHT);
  assert.equal(found.eventType, 'Trace');
  assertMark(markOf(trailEngine.state, trace.toCityId), { code: trace.code, day: trailEngine.state.clock.dayIndex });

  const hiddenLore = loreOf('feathered_serpent');
  const place = hiddenLore.hidden[0];
  const hiddenEngine = newGame(place.cityId, 33);
  hiddenEngine.state.strollLore = {
    found: Object.fromEntries(hiddenLore.tales.slice(0, HIDDEN_NEEDS[0]).map((t) => [t.code, 1])),
    leads: [],
    recent: []
  };
  const hidden = hiddenEngine.stroll(LIGHT);
  assert.equal(hidden.eventType, 'Hidden');
  assertMark(markOf(hiddenEngine.state, place.cityId), { code: place.code, day: hiddenEngine.state.clock.dayIndex });
});

test('Chat mentions the current city mark in Vietnamese', () => {
  const tale = loreOf('central_earth').tales.find((t) => t.code === 'central_earth_painter_in_mogao_cave');
  const cityId = plainCity('central_earth');
  const engine = newGame(cityId);
  const person = localNpcsForCity(cityId)[0];
  const before = chatWithLocal(engine.state, person.id);
  assert.doesNotMatch(before.message, /dấu/i);

  pend(engine, 'Tale', tale.code);
  engine.resolveStrollChoice('c0', null, LIGHT);
  const mark = markOf(engine.state, cityId);
  engine.state.clock.dayIndex += 1;
  engine.state.player.stamina = 120;
  const after = chatWithLocal(engine.state, person.id);
  assert.ok(after.message.includes(mark.noteVi), after.message);
});

test('The mark list stays at most 24 and drops the oldest day first', () => {
  assert.ok(CITIES.length >= 26);
  const engine = newGame(CITIES[25].id, 44);
  engine.state.cityMarks = {};
  for (let i = 0; i < 24; i += 1) {
    engine.state.cityMarks[CITIES[i].id] = {
      code: `seed_${i}`,
      day: i + 1,
      pricePermille: 1000,
      noteVi: 'Dấu cũ trên phố.'
    };
  }
  const tale = loreOf('central_earth').tales.find((t) => t.code === 'central_earth_painter_in_mogao_cave');
  engine.state.clock.dayIndex = 40;
  pend(engine, 'Tale', tale.code);
  engine.resolveStrollChoice('c0', null, LIGHT);
  const keys = Object.keys(engine.state.cityMarks);
  assert.equal(keys.length, 24);
  assert.equal(markOf(engine.state, CITIES[0].id), null);
  assert.ok(markOf(engine.state, CITIES[1].id));
  assertMark(markOf(engine.state, CITIES[25].id), { code: tale.code, day: engine.state.clock.dayIndex });
});
