import test from 'node:test';
import assert from 'node:assert/strict';
import { CITIES, findShortestPath } from '../src/core/world-data.js';
import { SimEngine } from '../src/modules/engine.js';
import { executeHuntCommand, huntSignals, renderHuntsSection, tickHunts } from '../src/modules/hunts.js';
import { governorOf } from '../src/modules/local-npcs.js';

const newGame = (seed = 7, startCityId = 1) => SimEngine.createNew({ campaignId: 'h', name: 'Lâm Trần', scenarioCode: '184', seed, startCityId });
const here = (engine) => engine.state.player.currentCityId;
const homeHunt = (engine) => engine.state.hunts.list.find((hunt) => hunt.cityId === here(engine));
/** Strong enough to win any notice of its own realm. */
function makeStrong(engine) {
  engine.state.player.attributes.war = 400;
  engine.state.player.stamina = 100;
}

test('every city opens with five notices: one at home, the rest close enough to reach in time', () => {
  for (const city of CITIES) {
    const { state } = newGame(city.id, city.id);
    const { list } = state.hunts;
    assert.equal(list.length, 5, city.nameVi);
    assert.equal(list.filter((hunt) => hunt.cityId === city.id).length, 1);
    assert.equal(new Set(list.map((hunt) => hunt.cityId)).size, 5);
    assert.equal(new Set(list.map((hunt) => hunt.nameVi)).size, 5);
    assert.deepEqual(list.map((hunt) => hunt.grade).sort(), ['easy', 'easy', 'fair', 'fair', 'hard']);
    for (const hunt of list) {
      const days = hunt.cityId === city.id ? 0 : findShortestPath(city.id, hunt.cityId).baseDays;
      assert.ok(hunt.expiresDay - state.clock.dayIndex >= days + 4);
    }
  }
});

test('ticking twice on one day changes nothing, and never touches the shared luck', () => {
  const { state } = newGame();
  const before = JSON.stringify(state);
  tickHunts(state);
  assert.equal(JSON.stringify(state), before);
  state.hunts.list.length = 2;
  const { rngState } = state;
  tickHunts(state);
  assert.equal(state.hunts.list.length, 5);
  assert.equal(state.rngState, rngState);
});

test('notices run out and are replaced as days pass', () => {
  const engine = newGame();
  const first = new Set(engine.state.hunts.list.map((hunt) => hunt.id));
  engine.advanceDays(25);
  const today = engine.state.clock.dayIndex;
  assert.equal(engine.state.hunts.list.length, 5);
  assert.ok(engine.state.hunts.list.every((hunt) => hunt.expiresDay >= today && !first.has(hunt.id)));
  assert.ok(engine.state.worldSim.worldFeed.some((entry) => entry.titleVi === 'Lệnh truy nã hết hạn'));
});

test('a won bounty pays once, pleases the governor, and the city posts nothing new for a while', () => {
  const engine = newGame();
  makeStrong(engine);
  const { state } = engine;
  const hunt = homeHunt(engine);
  const cityId = here(engine);
  const cash = state.ledger.liquid;
  const items = state.bag[cityId]?.[hunt.reward.itemId] ?? 0;
  const governor = governorOf(cityId);
  const affinity = state.social.affinity[governor.id] ?? 0;

  const won = engine.executeCommand('military.arena', `hunt:${hunt.id}:steady`);
  assert.equal(won.ok, true, won.message);
  assert.match(won.message, new RegExp(`Hạ ${hunt.nameVi}`));
  assert.ok(won.clash);
  assert.ok(state.ledger.liquid >= cash + hunt.reward.cash - 60, 'the day may cost upkeep');
  assert.equal(state.bag[cityId][hunt.reward.itemId], items + 1);
  assert.ok((state.social.affinity[governor.id] ?? 0) >= affinity + 4);
  assert.equal(engine.executeCommand('military.arena', `hunt:${hunt.id}:steady`).errorCode, 'hunt.gone');

  assert.equal(homeHunt(engine), undefined);
  assert.equal(state.hunts.list.length, 5);
  engine.advanceDays(16);
  assert.ok(homeHunt(engine));
});

test('a hunt is fought in its own city, and a beast that got away hides for a day', () => {
  const engine = newGame();
  const { state } = engine;
  const far = state.hunts.list.find((hunt) => hunt.cityId !== here(engine));
  assert.equal(engine.executeCommand('military.arena', `hunt:${far.id}:steady`).errorCode, 'hunt.away');

  const hunt = homeHunt(engine);
  hunt.recommendedWar = 900;
  const lost = executeHuntCommand(state, `hunt:${hunt.id}:steady`);
  assert.match(lost.message, /áp đảo/);
  assert.throws(() => executeHuntCommand(state, `hunt:${hunt.id}:steady`), { code: 'hunt.resting' });
  const row = renderHuntsSection(state).rows.find((r) => r.key === `hunt:${hunt.id}`);
  assert.deepEqual(row.commands.map((c) => c.label), ['Treo thưởng']);
  assert.match(row.flag.text, /lẩn trốn/);
  state.clock.dayIndex += 2;
  assert.ok(renderHuntsSection(state).rows.find((r) => r.key === `hunt:${hunt.id}`).commands.length >= 3);
});

test('reading the board changes nothing, and notices show on the map', () => {
  const engine = newGame();
  const before = JSON.stringify(engine.state);
  const section = renderHuntsSection(engine.state);
  assert.equal(section.rows.length, 5);
  assert.equal(section.rows[0].commands.filter((c) => c.isQuick).length, 1);
  assert.ok(section.rows.slice(1).every((row) => row.commands.length === 0 && row.focusCityId));
  assert.equal(JSON.stringify(engine.state), before);
  assert.deepEqual(engine.getMapScene().signals.hunts, huntSignals(engine.state));
});

test('saves keep the board; older saves get one the next day; a weaker new life drops hard notices', () => {
  const engine = newGame();
  assert.deepEqual(SimEngine.fromJson(engine.toJson()).state.hunts, engine.state.hunts);

  const old = JSON.parse(engine.toJson());
  delete old.hunts;
  const loaded = SimEngine.fromJson(JSON.stringify(old));
  assert.match(loaded.getScreen('military.arena').sections.find((s) => s.heading === 'Lệnh truy nã').emptyText, /Chưa thành nào/);
  loaded.advanceDays(1);
  assert.equal(loaded.state.hunts.list.length, 5);

  for (const hunt of engine.state.hunts.list) hunt.realmTier = 4;
  tickHunts(engine.state);
  assert.ok(engine.state.hunts.list.length === 5 && engine.state.hunts.list.every((hunt) => hunt.realmTier === 0));
});
