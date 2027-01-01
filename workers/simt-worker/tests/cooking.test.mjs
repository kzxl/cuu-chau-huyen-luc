import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { COOKING_COST, COOKING_LEVEL_XP, COOKING_XP, DISHES, activeMeal, cookingLevel } from '../src/modules/cooking-data.js';
import { cookingChance } from '../src/modules/cooking.js';
import { confirmReincarnation, triggerLifeEnd } from '../src/modules/reincarnation.js';

const RICE = 'cook:57';
const TEA = 'cook:61';

function game({ xp = null, seed = 5 } = {}) {
  const engine = SimEngine.createNew({ campaignId: 'cooking', name: 'Thử', scenarioCode: '184', seed, startCityId: 45 });
  Object.assign(engine.state.bag[45], { 1: 90, 2: 20, 4: 20, 5: 20, 22: 20, 29: 20, 33: 20, 56: 20 });
  engine.state.player.stamina = 120;
  if (xp !== null) engine.state.player.cooking = { xp, xpDay: -1, xpBatches: 0 };
  return engine;
}
const cook = (engine, command, quantity = 1) => engine.executeCommand('trade.crafts', command, quantity);
const section = (engine) => engine.getScreen('trade.crafts').sections.find((item) => item.heading === 'Nấu Nướng');
const nextDay = (engine) => { engine.state.clock.dayIndex += 1; engine.state.player.stamina = 120; };

test('nobody starts as a cook: only plain rice can be tried', () => {
  const engine = game();
  assert.equal(cookingLevel(engine.state), 0);
  for (const dish of DISHES.filter((item) => item.level > 0)) {
    assert.equal(cook(engine, `cook:${dish.itemId}`).errorCode, 'cooking.level_low');
  }
  assert.equal(cook(engine, RICE).ok, true);
  assert.equal(cook(engine, 'cook:1').errorCode, 'cooking.no_dish');
});

test('a batch always costs ingredients, fuel, and stamina; only success yields food', () => {
  const outcomes = new Set();
  for (let seed = 1; seed <= 12; seed += 1) {
    const engine = game({ seed });
    const { liquid } = engine.state.ledger;
    const day = engine.state.clock.dayIndex;
    const result = cook(engine, RICE);
    const made = engine.state.bag[45][57] ?? 0;
    assert.equal(engine.state.bag[45][1], 89);
    assert.equal(engine.state.ledger.liquid, liquid - COOKING_COST.fuel);
    assert.equal(engine.state.player.stamina, 120 - COOKING_COST.stamina);
    assert.equal(engine.state.clock.dayIndex, day);
    assert.equal(engine.state.player.cooking.xp, made ? COOKING_XP.success : COOKING_XP.failure);
    assert.match(result.message, made ? /Nấu được 1 phần/ : /đã mất/);
    outcomes.add(made);
  }
  assert.deepEqual([...outcomes].sort(), [0, 1], 'a novice both succeeds and fails');
});

test('a refused attempt changes nothing', () => {
  const setups = [
    [(e) => { e.state.bag[45][1] = 0; }, 'cooking.ingredients', 1],
    [(e) => { e.state.ledger.liquid = 1; }, 'cooking.cash_low', 1],
    [(e) => { e.state.player.stamina = 2; }, 'cooking.stamina_low', 1],
    [() => {}, 'cooking.bad_quantity', COOKING_COST.maxBatch + 1],
  ];
  for (const [setup, code, quantity] of setups) {
    const engine = game();
    setup(engine);
    cook(engine, RICE, quantity);
    const before = JSON.stringify([engine.state.bag, engine.state.ledger, engine.state.player, engine.state.rngState]);
    assert.equal(cook(engine, RICE, quantity).errorCode, code);
    assert.equal(JSON.stringify([engine.state.bag, engine.state.ledger, engine.state.player, engine.state.rngState]), before);
  }
});

test('practice counts only a few batches a day, so mastery takes months', () => {
  const engine = game();
  cook(engine, RICE, 5);
  const { xp } = engine.state.player.cooking;
  assert.ok(xp <= COOKING_XP.success * COOKING_XP.batchesPerDay);
  assert.match(cook(engine, RICE).message, /không học được gì/);
  assert.equal(engine.state.player.cooking.xp, xp);
  nextDay(engine);
  cook(engine, RICE);
  assert.ok(engine.state.player.cooking.xp > xp);
  assert.ok(COOKING_LEVEL_XP.at(-1) / (COOKING_XP.success * COOKING_XP.batchesPerDay) >= 60);
});

test('levels raise the odds and open dishes', () => {
  const [rice] = DISHES;
  assert.deepEqual([0, 1, 2, 3, 4].map((level) => cookingChance(level, rice)), [55, 75, 95, 100, 100]);
  COOKING_LEVEL_XP.forEach((xp, index) => {
    assert.equal(cookingLevel(game({ xp: xp - 1 }).state), index);
    assert.equal(cookingLevel(game({ xp }).state), index + 1);
  });
  const master = game({ xp: COOKING_LEVEL_XP.at(-1) });
  for (const dish of DISHES) assert.equal(cook(master, `cook:${dish.itemId}`).ok, true);
});

test('looking and previewing use no luck and start no skill', () => {
  const engine = game();
  const { rngState } = engine.state;
  assert.match(engine.previewCommand('trade.crafts', RICE, 2), /55%/);
  assert.ok(section(engine));
  assert.equal(engine.state.rngState, rngState);
  assert.equal('cooking' in engine.state.player, false);
});

test('the kitchen offers a dish only when it can be made', () => {
  const rowOf = (engine, id) => section(engine).rows.find((row) => row.key === `dish:${id}`);
  const engine = game();
  assert.equal(rowOf(engine, 57).commands[0].id, RICE);
  assert.deepEqual(rowOf(engine, 61).commands, []);
  assert.equal(rowOf(engine, 61).isMore, true);
  assert.equal(rowOf(game({ xp: 12 }), 61).commands[0].label, 'Pha');
  engine.state.player.stamina = 0;
  assert.deepEqual(rowOf(engine, 57).commands, []);
});

test('cooking then eating beats eating raw, and the skill survives a save', () => {
  const engine = game({ xp: COOKING_LEVEL_XP.at(-1) });
  assert.equal(cook(engine, TEA).ok, true);
  const reloaded = SimEngine.fromJson(engine.toJson());
  assert.equal(cookingLevel(reloaded.state), 4);
  reloaded.state.player.fatigue = 50;
  const { stamina } = reloaded.state.player;
  assert.equal(reloaded.executeCommand('self.inventory', 'use:61', 1).ok, true);
  assert.equal(reloaded.state.player.fatigue, 26);
  assert.equal(reloaded.state.player.stamina, stamina, 'brewed leaves no longer hurt');
  assert.equal(activeMeal(reloaded.state).demon, 0.8);
});

test('there is no kitchen inside a rift', () => {
  const engine = game();
  const gate = engine.state.worldSim.gates.find((item) => item.anchorCityId === 45) ?? engine.state.worldSim.gates[0];
  assert.equal(engine.executeCommand('world.realms', `gate:enter:${gate.id}`).ok, true);
  assert.equal(cook(engine, RICE).errorCode, 'session.active');
});

test('a new life has to learn cooking again', () => {
  const engine = game({ xp: 400 });
  engine.state.player.meal = { dishId: 61, untilDay: engine.state.clock.dayIndex + 90_000 };
  triggerLifeEnd(engine.state);
  confirmReincarnation(engine.state);
  assert.equal(cookingLevel(engine.state), 0);
  assert.equal(activeMeal(engine.state), null);
  assert.ok(section(engine));
});
