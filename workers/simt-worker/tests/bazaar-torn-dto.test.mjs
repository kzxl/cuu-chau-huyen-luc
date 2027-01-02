import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { marketVendor } from '../src/modules/haggling.js';

const game = () => SimEngine.createNew({ campaignId: 'torn_dto', name: 'Lâm Trần', scenarioCode: '184', seed: 481 });

test('market vendor has a localized quote for shock and relationship states', () => {
  const engine = game();
  assert.equal(typeof marketVendor(engine.state).quoteVi, 'string');
  engine.state.cityMarketShocks ??= {};
  engine.state.cityMarketShocks[engine.state.player.currentCityId] = { reasonVi: 'Linh triều dâng', expiresDay: engine.state.clock.dayIndex + 5 };
  assert.match(marketVendor(engine.state).quoteVi, /biến động/);
  engine.state.cityMarketShocks[engine.state.player.currentCityId] = { expiresDay: engine.state.clock.dayIndex - 1 };
  const vendor = marketVendor(engine.state);
  engine.state.haggle = { day: engine.state.clock.dayIndex, cityId: engine.state.player.currentCityId, patience: 0 };
  assert.match(marketVendor(engine.state).quoteVi, /không nói chuyện giá/);
  engine.state.haggle = null;
  engine.state.social.affinity[vendor.id] = 60;
  assert.match(marketVendor(engine.state).quoteVi, /Người nhà/);
  engine.state.social.affinity[vendor.id] = 25;
  assert.match(marketVendor(engine.state).quoteVi, /Khách quen/);
});

test('bazaar rows and screen expose additive shelf metadata and stable contracts', () => {
  const engine = game();
  const screen = engine.getScreen('trade.bazaar');
  assert.equal(screen.layout, 'trade-workspace');
  assert.equal(screen.filterChips.length, 4);
  const buy = screen.sections[0];
  const sell = screen.sections[1];
  assert.equal(buy.counter, 'buy');
  assert.equal(buy.viewMode, 'ItemGrid');
  assert.equal(sell.counter, 'sell');
  for (const row of [...buy.rows, ...sell.rows]) {
    for (const key of ['itemId', 'itemCode', 'category', 'categoryLabelVi', 'rarity', 'unitPrice', 'basePrice', 'priceDeltaPct', 'ownedQty', 'isSpecialty', 'canAfford']) assert.ok(Object.hasOwn(row, key), key);
    assert.ok(Number.isInteger(row.unitPrice) && Number.isInteger(row.basePrice) && Number.isInteger(row.ownedQty));
  }
  assert.ok(buy.rows.some((row) => row.isMore));
  assert.ok(buy.rows.every((row) => row.commands.every((command) => /^(buy|haggle):/.test(command.id))));
  assert.equal(screen.bazaarMeta.isStallOpen, false);
  assert.ok(sell.rows.every((row) => row.key.startsWith('own:') && row.commands.some((command) => command.id.startsWith('sell:')) && row.commands.every((command) => !command.id.startsWith('buy:') && !command.id.startsWith('list:'))));
  engine.executeCommand('trade.bazaar', 'open_stall', null);
  const openScreen = engine.getScreen('trade.bazaar');
  assert.equal(openScreen.bazaarMeta.isStallOpen, true);
  assert.ok(openScreen.sections[1].rows.every((row) => row.commands.some((command) => command.id.startsWith('list:'))));
  assert.deepEqual(screen.bazaarMeta.quickLinks.map((link) => link.screenId), ['self.inventory', 'trade.estate', 'trade.crafts']);
});

test('HUD exposes Torn fields with bounded badges and valid mission shape', () => {
  const hud = game().getHudState();
  const torn = hud.tornHud;
  assert.equal(typeof torn.vitalRates.expPerDay, 'number');
  assert.equal(torn.vitalRates.staminaRegen, 3);
  assert.equal(torn.vitalRates.fatigueDecay, 1);
  assert.ok(torn.statusBadges.length <= 6);
  assert.ok(torn.activeMission === null || (typeof torn.activeMission.labelVi === 'string' && typeof torn.activeMission.targetScreenId === 'string' && Number.isFinite(torn.activeMission.cityId)));
  const payload = JSON.stringify({ vendor: marketVendor(game().state), hud: torn });
  assert.ok(!payload.includes('undefined') && !payload.includes('NaN'));
});
