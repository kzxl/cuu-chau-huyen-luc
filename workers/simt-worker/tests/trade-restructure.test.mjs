import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { ITEMS, SEEDS, findItem, isSoldAt } from '../src/modules/economy-data.js';
import { getBestExportHint } from '../src/modules/economy.js';
import { readSpiritVein } from '../src/modules/spirit-vein.js';
import { CITIES } from '../src/core/world-data.js';

const TRADE_SCREENS = ['trade.estate', 'trade.crafts', 'trade.bazaar', 'trade.treasury'];
const OLD_WORDS = /tiền trang|ngân trang|ngân hiệu|cổ tức|vốn điều lệ|chi nhánh|mật khố|thuê kho|kho bãi|làm thuê|nhân công|thương đoàn|Muối Biển|Long Tỉnh|\bundefined\b|\bNaN\b/i;

function newGame(id, cash = 2000) {
  const e = SimEngine.createNew({ campaignId: id, scenarioCode: '184', seed: 7 });
  e.state.ledger.liquid = cash;
  return e;
}

function run(e, screenId, commandId, quantity) {
  const res = e.executeCommand(screenId, commandId, quantity);
  assert.equal(res.ok, true, `${commandId}: ${res.message}`);
  return res;
}

/** A game far enough along that every section has something to show. */
function lateGame(id) {
  const e = newGame(id, 60_000);
  e.state.cultivation.realmTier = 3;
  e.state.cultivation.cultivationExp = 800;
  run(e, 'trade.estate', 'abode:found');
  run(e, 'trade.estate', 'found_bank');
  run(e, 'trade.estate', 'branch:2');
  run(e, 'trade.bazaar', 'open_stall');
  run(e, 'trade.bazaar', 'borrow', 200);
  return e;
}

test('Trade group is Động Phủ, Bách Nghệ, Phường Thị and every screen speaks the world\'s language', () => {
  const e = newGame('trade_nav');
  const group = e.getHudState().navGroups.find((g) => g.id === 'group.trade');
  assert.equal(group.title, 'Cơ Nghiệp');
  assert.deepEqual(group.screens.map((s) => s.id), ['trade.estate', 'trade.crafts', 'trade.bazaar']);

  for (const game of [e, lateGame('trade_words')]) {
    for (const id of [...TRADE_SCREENS, 'market.stall', 'market.warehouse', 'market.bank', 'market.player_bank', 'market.player_stall', 'caravan.routes', 'cultivation.farm', 'professions.trades']) {
      const found = JSON.stringify(game.getScreen(id)).match(OLD_WORDS);
      assert.equal(found, null, `${id} still says "${found?.[0]}"`);
    }
  }
});

test('Every command shown on a trade screen can be previewed there', () => {
  const e = lateGame('trade_cmds');
  for (const id of TRADE_SCREENS) {
    const screen = e.getScreen(id);
    const commands = [...screen.commands, ...screen.sections.flatMap((s) => s.rows.flatMap((r) => r.commands))];
    assert.ok(commands.length > 0, id);
    for (const c of commands) {
      const res = e.previewCommand(id, c.id, 1);
      assert.ok(!/không hợp|không tồn tại/i.test(JSON.stringify(res)), `${id} ${c.id}: ${JSON.stringify(res)}`);
    }
  }
});

test('Commands still work on the screens that offered them before the regrouping', () => {
  const e = newGame('trade_alias', 20_000);
  run(e, 'trade.treasury', 'deposit', 500);
  run(e, 'trade.treasury', 'withdraw', 100);
  assert.equal(e.state.ledger.safe, 400);
  run(e, 'trade.treasury', 'found_bank');
  run(e, 'trade.treasury', 'invest', 2);
  run(e, 'trade.bazaar', 'rent');
  run(e, 'trade.bazaar', 'store:1', 2);
  run(e, 'trade.estate', 'take:1', 1);
  run(e, 'trade.estate', 'work_labor');
  run(e, 'trade.estate', 'dispatch:2');
  assert.equal(e.state.caravans.length, 1);
});

test('Earth and heaven grade goods are sold only where they come from, and hints agree', () => {
  const e = newGame('trade_origin', 90_000);
  const cityId = e.state.player.currentCityId;
  const foreign = ITEMS.find((i) => i.rarity === 'epic' && !i.originCityIds.includes(cityId));
  const refused = e.executeCommand('trade.bazaar', `buy:${foreign.id}`, 1);
  assert.equal(refused.ok, false);
  assert.equal(refused.errorCode, 'market.not_sold');

  // What the player already carries can still be sold anywhere.
  e.state.bag[cityId][foreign.id] = 1;
  const row = e.getScreen('trade.bazaar').sections[1].rows.find((r) => r.key === `own:${foreign.id}`);
  assert.ok(row.commands.some((c) => c.id === `sell:${foreign.id}`));
  assert.ok(!row.commands.some((c) => c.id === `buy:${foreign.id}`));
  run(e, 'trade.bazaar', `sell:${foreign.id}`, 1);

  for (const item of ITEMS) {
    assert.equal(CITIES.some((c) => isSoldAt(item, c.id)), item.source !== 'cooked', `${item.nameVi}: only cooked dishes are never on sale`);
  }
  assert.ok(getBestExportHint(e.state, cityId, findItem(1)) === null || getBestExportHint(e.state, cityId, findItem(1)).marginPct > 0);
});

test('The spirit vein keeps old bank savings, pays monthly and speeds up the abode', () => {
  const e = newGame('trade_vein');
  e.state.worldSim.playerBank = { founded: true, capital: 5000, depositRatePct: 2, loanRatePct: 5, branches: [1, 2], deposits: [], loans: [] };
  const vein = readSpiritVein(e.state);
  assert.equal(vein.gradeNameVi, 'Trung phẩm');
  assert.equal(vein.abodeBonusPct, 20);
  // 3% + 0.4% for each of two flags, less 15 upkeep each: the same sum the bank paid.
  assert.equal(vein.monthlyYield, Math.round(5000 * 0.038) - 30);

  const gain = (capital) => {
    const g = newGame('trade_vein_abode', 5000);
    g.state.cultivation.realmTier = 1;
    g.state.cultivation.cultivationExp = 100;
    run(g, 'trade.estate', 'abode:found');
    if (capital > 0) Object.assign(g.state.worldSim.playerBank, { founded: true, capital, branches: [] });
    g.state.abode.facilities = Object.fromEntries(Object.keys(g.state.abode.facilities).map((k) => [k, 3]));
    g.advanceDays(5);
    return g.state.abode.storedExp;
  };
  assert.ok(gain(50_000) > gain(0));
});

test('The vault is free in the city of the abode and old rented ones stay open', () => {
  const e = lateGame('trade_vault');
  const cityId = e.state.player.currentCityId;
  assert.ok(!e.getScreen('trade.estate').commands.some((c) => c.id === 'rent'));
  const have = e.state.bag[cityId][1];
  run(e, 'trade.estate', 'store:1', 1);
  assert.equal(e.state.bag[cityId][1] ?? 0, have - 1);

  const old = newGame('trade_vault_old');
  const oldCity = old.state.player.currentCityId;
  old.state.warehouses[oldCity] = { rented: true, capacity: 200, items: { 3: 4 } };
  run(old, 'trade.bazaar', 'take:3', 4);
  assert.equal(old.state.bag[oldCity][3], 4);
});

test('Seeds point at real items', () => {
  for (const seed of SEEDS) assert.ok(findItem(seed.outputItemId), seed.code);
});

test('Bazaar keeps the goods on sale and the goods carried on two counters', () => {
  const e = lateGame('trade_list');
  const [goods, own, ...rest] = e.getScreen('trade.bazaar').sections;
  assert.deepEqual([goods.counter, own.counter], ['buy', 'sell']);
  assert.equal(new Set(goods.rows.map((r) => r.key)).size, goods.rows.length);
  assert.ok(goods.rows.every((r) => r.commands.every((c) => /^(buy|haggle):/.test(c.id))));
  const bag = e.state.bag[e.state.player.currentCityId];
  assert.deepEqual(own.rows.map((r) => Number(r.key.slice(4))).sort((a, b) => a - b), Object.keys(bag).map(Number).filter((id) => bag[id] > 0).sort((a, b) => a - b));
  assert.ok(own.rows.every((r) => r.commands.some((c) => c.id.startsWith('sell:')) && !r.commands.some((c) => c.id.startsWith('buy:'))));
  assert.ok(own.rows[0].commands.some((c) => c.id.startsWith('list:')));
  assert.ok(rest.filter((s) => !s.counter).every((s) => s.rows.every((r) => r.commands.every((c) => !c.id.startsWith('npc_stall:sell:')))));
  assert.ok(goods.rows.filter((r) => !r.isMore).length < goods.rows.length);
  assert.ok(!rest.some((s) => s.rows.some((r) => r.commands.some((c) => c.id.startsWith('list:')))));
});

test('Spirit rice and tea can be used raw, at the price of their side effects', () => {
  const e = newGame('trade_use');
  const cityId = e.state.player.currentCityId;
  e.state.player.stamina = 50;
  e.state.player.fatigue = 20;
  e.state.bag[cityId][2] = 1;
  run(e, 'trade.bazaar', 'use:1', 1);
  run(e, 'trade.bazaar', 'use:2', 1);
  assert.equal(e.state.player.stamina, 56, '+10 from rice, -4 from chewing dry leaves');
  assert.equal(e.state.player.fatigue, 14, '+4 from raw rice, -10 from tea');
});
