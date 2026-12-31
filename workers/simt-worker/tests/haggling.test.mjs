import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { ITEMS, isSoldAt } from '../src/modules/economy-data.js';
import { getCityItemPrice } from '../src/modules/economy.js';
import { cityItemQty } from '../src/modules/economy/shared.js';
import { marketVendor } from '../src/modules/haggling.js';

const newGame = (seed = 5) => {
  const engine = SimEngine.createNew({ campaignId: 'haggle', name: 'Lâm Trần', scenarioCode: '184', seed });
  engine.state.ledger.liquid = 50000;
  return engine;
};
const run = (engine, commandId) => engine.executeCommand('trade.bazaar', commandId, null, { includeMap: false });
const goodsHere = (engine) => ITEMS.filter((item) => isSoldAt(item, engine.state.player.currentCityId));
const dearest = (engine) => goodsHere(engine).sort((a, b) => b.basePrice - a.basePrice)[0];

test('the market shows its keeper, and every item on sale can be bargained over', () => {
  const engine = newGame();
  const screen = engine.getScreen('trade.bazaar');
  assert.equal(screen.vendor.id, marketVendor(engine.state).id);
  for (const row of screen.sections[0].rows) {
    const ids = row.commands.map((c) => c.id.split(':')[0]);
    assert.equal(ids.includes('haggle'), ids.includes('buy'), row.title);
  }
});

test('no offer goes down to what the same counter pays', () => {
  const engine = newGame();
  for (const com of [50, 100]) {
    engine.state.player.attributes.com = com;
    for (const item of goodsHere(engine)) {
      const price = getCityItemPrice(engine.state, engine.state.player.currentCityId, item);
      const { haggle } = run(engine, `haggle:open:${item.id}:1`);
      for (const choice of haggle.choices) {
        if (!choice.blockedVi) assert.ok(choice.total > price.sellPrice || choice.total === price.buyPrice, `${item.nameVi} ${choice.label}`);
      }
    }
  }
});

test('an accepted offer buys at the lower price and takes two days', () => {
  for (let seed = 1; seed < 40; seed += 1) {
    const engine = newGame(seed);
    const item = dearest(engine);
    const cityId = engine.state.player.currentCityId;
    const { haggle } = run(engine, `haggle:open:${item.id}:3`);
    const soft = haggle.choices.find((c) => c.commandId.startsWith('haggle:soft'));
    const owned = cityItemQty(engine.state, cityId, item.id);
    const res = run(engine, soft.commandId);
    if (res.haggle) continue;
    assert.equal(res.ok, true);
    assert.equal(res.daysAdvanced, 2);
    assert.ok(soft.total < haggle.listUnit * 3);
    assert.equal(cityItemQty(engine.state, cityId, item.id), owned + 3);
    return;
  }
  assert.fail('no soft offer was accepted in 40 games');
});

test('pressing too hard wears out the keeper for the day and costs goodwill', () => {
  let refusals = 0;
  for (let seed = 1; seed < 40; seed += 1) {
    const engine = newGame(seed);
    const { id } = marketVendor(engine.state);
    engine.state.social.affinity[id] = 10;
    const item = dearest(engine);
    const cash = engine.state.ledger.liquid;
    const res = run(engine, `haggle:hard:${item.id}:1`);
    if (!res.haggle) continue;
    assert.equal(engine.state.ledger.liquid, cash);
    assert.equal(res.haggle.vendor.patience, 1);
    const hasCounter = res.haggle.choices[0].commandId.startsWith('haggle:counter');
    assert.equal(res.haggle.vendor.affinity, hasCounter ? 10 : 8);
    assert.equal(run(engine, `haggle:hard:${item.id}:1`).ok, false, 'one patience left is not enough');
    const restored = SimEngine.fromJson(JSON.stringify(engine.state));
    assert.equal(marketVendor(restored.state).patience, 1, 'reloading does not reset the keeper');
    if (hasCounter) assert.equal(run(engine, `haggle:counter:${item.id}:1`).haggle, null);
    refusals += 1;
  }
  assert.ok(refusals > 20);
});

test('a counter-offer cannot be claimed before the keeper makes it', () => {
  const engine = newGame();
  assert.equal(run(engine, `haggle:counter:${dearest(engine).id}:1`).ok, false);
});

test('paying over the price earns goodwill, up to a limit however much is spent', () => {
  const engine = newGame();
  engine.state.ledger.liquid = 1e7;
  const { id } = marketVendor(engine.state);
  const item = dearest(engine);
  const { haggle } = run(engine, `haggle:open:${item.id}:999`);
  assert.equal(haggle.qty, haggle.maxQty);
  const tip = haggle.choices.find((c) => c.commandId.startsWith('haggle:tip'));
  const cash = engine.state.ledger.liquid;
  const res = run(engine, tip.commandId);
  assert.equal(res.ok, true);
  assert.equal(engine.state.social.affinity[id], 4);
  assert.ok(cash - engine.state.ledger.liquid > haggle.listUnit * haggle.qty);
});
