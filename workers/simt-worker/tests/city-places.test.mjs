import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { CITIES } from '../src/core/world-data.js';
import { CITY_PLACES, listPlaces, placeView } from '../src/modules/city-places.js';
import { findLocalNpc, keeperOfPlace, localNpcsForCity } from '../src/modules/local-npcs.js';
import { inflictDaoWound } from '../src/modules/soul-puppets-wounds.js';

function newGame() {
  return SimEngine.createNew({ campaignId: 'city-places', name: 'Lâm Trần', scenarioCode: '184', seed: 77 });
}

function go(engine, commandId) {
  return engine.executeCommand('world.map', commandId);
}

test('Every city, town, and village has the same three places, each with its own keeper', () => {
  const engine = newGame();
  for (const city of CITIES) {
    engine.state.player.currentCityId = city.id;
    const places = listPlaces(engine.state);
    assert.deepEqual(places.map((p) => p.kind), ['inn', 'clinic', 'shop'], city.nameVi);
    assert.equal(new Set(places.map((p) => p.nameVi)).size, 3, `${city.nameVi} uses one name twice`);
    const keepers = CITY_PLACES.map((p) => keeperOfPlace(city.id, p.kind));
    assert.equal(new Set(keepers.map((k) => k.id)).size, 3);
    for (const keeper of keepers) assert.equal(findLocalNpc(keeper.id), keeper);
    assert.equal(new Set(localNpcsForCity(city.id).map((p) => p.portrait)).size, localNpcsForCity(city.id).length, city.nameVi);
  }
});

test('A place opens with its keeper, and the keeper can be talked to', () => {
  const engine = newGame();
  const res = go(engine, 'place:open:inn');
  assert.equal(res.ok, true);
  assert.equal(res.daysAdvanced, 0);
  assert.equal(res.place.kind, 'inn');
  const chat = engine.executeCommand('social.heroes', `local_chat:${res.place.keeper.id}`);
  assert.equal(chat.ok, true);
  assert.equal(chat.dialogue.npcName, res.place.keeper.nameVi);
  assert.match(chat.dialogue.sceneVi, /khách điếm/);
  assert.ok(engine.getScreen('social.heroes').sections[0].rows.some((r) => r.key === `local:${res.place.keeper.id}`));
});

test('A room costs money and one day, and rests better than free meditation', () => {
  const paid = newGame();
  const free = newGame();
  for (const e of [paid, free]) Object.assign(e.state.player, { stamina: 10, fatigue: 90, stress: 80 });
  const cost = placeView(paid.state, 'inn').choices[0].cost;
  const cash = paid.state.ledger.liquid;
  const day = paid.state.clock.dayIndex;
  const entry = go(paid, 'place:do:inn:room');
  free.rest();
  assert.equal(entry.ok, true, entry.message);
  assert.equal(paid.state.clock.dayIndex, day + 1);
  assert.ok(cash - paid.state.ledger.liquid >= cost);
  for (const [key, better] of [['stamina', 1], ['fatigue', -1], ['stress', -1]]) {
    assert.ok((paid.state.player[key] - free.state.player[key]) * better > 0, key);
  }
  assert.ok(paid.state.cultivation.spiritQi >= free.state.cultivation.spiritQi);
});

test('Healing needs a wound, and detox needs toxicity', () => {
  const engine = newGame();
  const cash = engine.state.ledger.liquid;
  for (const id of ['clinic:heal', 'clinic:heal_all', 'clinic:detox', 'inn:suite']) {
    assert.equal(go(engine, `place:do:${id}`).ok, false, id);
  }
  assert.equal(engine.state.ledger.liquid, cash);
  inflictDaoWound(engine.state, 'minor');
  inflictDaoWound(engine.state, 'major');
  assert.equal(engine.state.player.wounds.length, 2);
  assert.equal(go(engine, 'place:do:clinic:heal').ok, true);
  assert.deepEqual(engine.state.player.wounds.map((w) => w.severity), ['minor'], 'the worst wound goes first');
  engine.state.cultivation.pillToxicity = 30;
  const res = go(engine, 'place:do:clinic:detox');
  assert.equal(res.ok, true);
  assert.equal(engine.state.cultivation.pillToxicity, 5);
  assert.equal(res.place.choices.find((c) => c.label.includes('vết thương')).blockedVi, null);
});

test('No money, an unfinished event, or the wilds all refuse without charging or passing days', () => {
  const poor = newGame();
  poor.state.ledger.liquid = 0;
  assert.match(go(poor, 'place:do:inn:room').message, /linh thạch/);

  const busy = newGame();
  busy.state.activeSession = { kind: 'tournament', titleVi: 'Luận Kiếm', step: 1, totalSteps: 2, choices: [] };
  const day = busy.state.clock.dayIndex;
  assert.equal(go(busy, 'place:do:inn:room').ok, false);
  assert.equal(busy.state.clock.dayIndex, day);

  const outside = newGame();
  outside.state.player.wildSiteCityId = outside.state.player.currentCityId;
  assert.deepEqual(outside.getMapScene().places, []);
  assert.equal(go(outside, 'place:open:inn').ok, false);

  for (const bad of ['place:open:palace', 'place:do:inn:nope', 'place:do:shop:trade', 'place:zzz']) {
    assert.equal(go(newGame(), bad).ok, false, bad);
  }
});

test('Meditation gear adds its qi on an ordinary rest day', () => {
  const plain = newGame();
  const carried = newGame();
  for (const e of [plain, carried]) e.state.cultivation.spiritQi = 0;
  carried.state.player.treasures = [99];
  plain.rest();
  carried.rest();
  assert.equal(carried.state.cultivation.spiritQi - plain.state.cultivation.spiritQi, 4);
});
