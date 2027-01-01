import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { ITEMS, findItem } from '../src/modules/economy-data.js';
import { joinGuild } from '../src/modules/guilds.js';
import {
  FORMATION_BONUS_CAPS,
  FORMATION_CODES,
  FORMATION_DEFS,
  craftFormation,
  deployFormation,
  ensureFormationState,
  executeFormationCommand,
  getActiveFormationBonuses,
  getFormationCatalogView,
  previewFormationCommand,
  requireFormationOk,
} from '../src/modules/formations.js';
import { COMMAND_ROUTES, ENGINE_COMMAND_HANDLERS, resolveCommandRoute } from '../src/modules/engine/command-registry.js';

const EXPECTED = {
  tu_linh_tran: { nameVi: 'Tụ Linh Trận', talisman: 39, core: 3, reagent: 45, qiCost: 15, durationDays: 30, bonus: { expBonusPct: 18 }, minRealmTier: 0 },
  ho_son_tran: { nameVi: 'Hộ Sơn Trận', talisman: 40, core: 3, reagent: 48, qiCost: 20, durationDays: 30, bonus: { abodeDefensePct: 20 }, minRealmTier: 1 },
  tru_ta_tran: { nameVi: 'Trừ Tà Trận', talisman: 41, core: 4, reagent: 47, qiCost: 20, durationDays: 20, bonus: { heartDemonGuard: 12 }, minRealmTier: 1 },
  phong_ma_tran: { nameVi: 'Phong Ma Trận', talisman: 42, core: 36, reagent: 54, qiCost: 30, durationDays: 45, bonus: { combatPower: 8, abodeDefensePct: 15 }, minRealmTier: 2 },
};

function fresh(seed = 7301) {
  const engine = SimEngine.createNew({ campaignId: `formations_${seed}`, name: 'Hàn Lập', scenarioCode: '184', seed });
  const { state } = engine;
  state.cultivation.realmTier = 2;
  state.cultivation.spiritQi = 100;
  state.ledger.liquid = 5000;
  return engine;
}

const cityOf = (state) => state.player.currentCityId;
const qtyOf = (state, itemId) => Number(state.bag[cityOf(state)]?.[itemId] ?? 0);

function give(state, itemId, qty = 1) {
  const cityId = cityOf(state);
  state.bag[cityId] ??= {};
  state.bag[cityId][itemId] = (Number(state.bag[cityId][itemId]) || 0) + qty;
}

function giveInputs(state, code, qty = 1) {
  const f = FORMATION_DEFS[code];
  for (const id of [f.talisman, f.core, f.reagent]) give(state, id, qty);
}

const snapshot = (state) => JSON.stringify({ bag: state.bag, cultivation: state.cultivation, player: state.player, guilds: state.guilds, chronicle: state.chronicle });

test('catalog defines the four arrays with real item ids', () => {
  assert.deepEqual([...FORMATION_CODES], Object.keys(EXPECTED));
  assert.ok(Object.isFrozen(FORMATION_DEFS));
  const itemIds = new Set(ITEMS.map((i) => i.id));
  for (const [code, want] of Object.entries(EXPECTED)) {
    const f = FORMATION_DEFS[code];
    assert.ok(Object.isFrozen(f) && Object.isFrozen(f.bonus), `${code} frozen`);
    assert.equal(f.code, code);
    for (const key of Object.keys(want)) assert.deepEqual(f[key], want[key], `${code}.${key}`);
    for (const slot of ['talisman', 'core', 'reagent']) {
      assert.ok(itemIds.has(f[slot]), `${code}.${slot} item ${f[slot]} exists`);
      assert.ok(findItem(f[slot])?.nameVi, `${code}.${slot} has a name`);
    }
    assert.equal(findItem(f.talisman).category, 'talisman');
    assert.equal(findItem(f.reagent).category, 'beastpart');
    for (const [key, value] of Object.entries(f.bonus)) assert.ok(value <= FORMATION_BONUS_CAPS[key], `${code}.${key} within cap`);
  }
  for (const id of [3, 4, 36, 39, 40, 41, 42, 45, 47, 48, 54]) assert.ok(itemIds.has(id), `item ${id}`);
});

test('ensureFormationState initializes lazily and repairs corrupt data', () => {
  const { state } = fresh(7302);
  assert.equal(state.player.formations, undefined);
  assert.deepEqual(ensureFormationState(state), { stock: {}, active: null, craftedCount: 0, deployedCount: 0 });

  state.player.formations = { stock: { tu_linh_tran: '2', bogus: 5, ho_son_tran: -3 }, active: { code: 'nope' }, craftedCount: 'x', deployedCount: -1 };
  assert.deepEqual(ensureFormationState(state), { stock: { tu_linh_tran: 2 }, active: null, craftedCount: 0, deployedCount: 0 });

  state.player.formations = ['broken'];
  assert.deepEqual(ensureFormationState(state), { stock: {}, active: null, craftedCount: 0, deployedCount: 0 });

  state.player.formations = { stock: null, active: { code: 'tu_linh_tran', expiresDay: 40, bonus: { expBonusPct: 999 } } };
  const repaired = ensureFormationState(state);
  assert.equal(repaired.active.code, 'tu_linh_tran');
  assert.equal(repaired.active.bonus.expBonusPct, FORMATION_BONUS_CAPS.expBonusPct);
});

test('craftFormation refuses missing inputs, low realm, and low qi with zero mutation', () => {
  const { state } = fresh(7303);
  let before = snapshot(state);
  let res = craftFormation(state, 'tu_linh_tran');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'formation.missing_inputs');
  assert.equal(snapshot(state), before);

  giveInputs(state, 'phong_ma_tran');
  state.cultivation.realmTier = 1;
  before = snapshot(state);
  res = craftFormation(state, 'phong_ma_tran');
  assert.equal(res.code, 'formation.realm_low');
  assert.equal(snapshot(state), before);

  state.cultivation.realmTier = 2;
  state.cultivation.spiritQi = 29;
  before = snapshot(state);
  res = craftFormation(state, 'phong_ma_tran');
  assert.equal(res.code, 'formation.qi_low');
  assert.equal(snapshot(state), before);

  before = snapshot(state);
  res = craftFormation(state, 'no_such_tran');
  assert.equal(res.code, 'formation.unknown');
  assert.equal(snapshot(state), before);
  assert.throws(() => requireFormationOk(res), (e) => e.code === 'formation.unknown');
});

test('craftFormation consumes exact inputs and qi, stocks one, and awards formation guild xp', () => {
  const { state } = fresh(7304);
  giveInputs(state, 'ho_son_tran', 2);
  state.cultivation.spiritQi = 50;

  const res = craftFormation(state, 'ho_son_tran');
  assert.equal(res.ok, true);
  assert.equal(res.guildXp, 0, 'no xp without membership');
  assert.equal(qtyOf(state, 40), 1);
  assert.equal(qtyOf(state, 3), 1);
  assert.equal(qtyOf(state, 48), 1);
  assert.equal(state.cultivation.spiritQi, 30);
  assert.equal(state.player.formations.stock.ho_son_tran, 1);
  assert.equal(state.player.formations.craftedCount, 1);
  assert.match(state.chronicle.at(-1).title, /Hộ Sơn Trận/);

  joinGuild(state, 'formation_guild');
  const xpBefore = state.guilds.memberships.formation_guild.xp;
  const res2 = craftFormation(state, 'ho_son_tran');
  assert.equal(res2.ok, true);
  assert.ok(res2.guildXp >= 20);
  assert.equal(state.guilds.memberships.formation_guild.xp, xpBefore + res2.guildXp);
  assert.equal(qtyOf(state, 40), 0);
  assert.equal(state.cultivation.spiritQi, 10);
  assert.equal(state.player.formations.stock.ho_son_tran, 2);
  assert.equal(state.player.formations.craftedCount, 2);
});

test('deployFormation consumes stock, sets expiry, and bonuses end after expiresDay', () => {
  const { state } = fresh(7305);
  assert.equal(deployFormation(state, 'tu_linh_tran').code, 'formation.no_stock');

  giveInputs(state, 'tu_linh_tran');
  craftFormation(state, 'tu_linh_tran');
  const today = state.clock.dayIndex;
  const res = deployFormation(state, 'tu_linh_tran');
  assert.equal(res.ok, true);
  const store = state.player.formations;
  assert.equal(store.stock.tu_linh_tran ?? 0, 0);
  assert.equal(store.deployedCount, 1);
  assert.equal(store.active.code, 'tu_linh_tran');
  assert.equal(store.active.nameVi, 'Tụ Linh Trận');
  assert.equal(store.active.cityId, cityOf(state));
  assert.equal(store.active.deployedDay, today);
  assert.equal(store.active.expiresDay, today + 30);
  assert.deepEqual(store.active.bonus, { expBonusPct: 18, abodeDefensePct: 0, heartDemonGuard: 0, combatPower: 0 });

  state.clock.dayIndex = store.active.expiresDay;
  let before = snapshot(state);
  assert.deepEqual(getActiveFormationBonuses(state), {
    active: true, code: 'tu_linh_tran', expBonusPct: 18, abodeDefensePct: 0, heartDemonGuard: 0, combatPower: 0, daysLeft: 0,
  });
  assert.equal(snapshot(state), before, 'bonus read is pure');

  state.clock.dayIndex = store.active.expiresDay + 1;
  before = snapshot(state);
  assert.deepEqual(getActiveFormationBonuses(state), {
    active: false, code: null, expBonusPct: 0, abodeDefensePct: 0, heartDemonGuard: 0, combatPower: 0, daysLeft: 0,
  });
  assert.equal(snapshot(state), before);
});

test('bonus and catalog reads stay read-only on fresh saves and cap tampered bonuses', () => {
  const { state } = fresh(7306);
  const before = snapshot(state);
  assert.equal(getActiveFormationBonuses(state).active, false);
  const view = getFormationCatalogView(state);
  assert.equal(view.entries.length, 4);
  assert.equal(view.active.active, false);
  assert.ok(view.entries.every((e) => e.owned === 0 && e.canCraft === false && e.canDeploy === false));
  previewFormationCommand(state, 'formation:craft:tu_linh_tran');
  previewFormationCommand(state, 'formation:status');
  assert.equal(snapshot(state), before);
  assert.equal(state.player.formations, undefined);

  giveInputs(state, 'tu_linh_tran');
  assert.equal(getFormationCatalogView(state).entries.find((e) => e.code === 'tu_linh_tran').canCraft, true);

  state.player.formations = {
    stock: {}, craftedCount: 0, deployedCount: 1,
    active: { code: 'phong_ma_tran', expiresDay: state.clock.dayIndex + 5, bonus: { expBonusPct: 90, abodeDefensePct: 90, heartDemonGuard: 90, combatPower: 90 } },
  };
  const b = getActiveFormationBonuses(state);
  assert.deepEqual(
    { expBonusPct: b.expBonusPct, abodeDefensePct: b.abodeDefensePct, heartDemonGuard: b.heartDemonGuard, combatPower: b.combatPower },
    { ...FORMATION_BONUS_CAPS },
  );
  assert.equal(b.daysLeft, 5);
});

test('engine routes formation:craft / deploy / status', () => {
  assert.equal(COMMAND_ROUTES[0].verbs[0], 'craft_req');
  assert.deepEqual(COMMAND_ROUTES.at(-1), { verbs: ['formation'], handler: 'formation' });
  assert.equal(resolveCommandRoute(COMMAND_ROUTES, 'formation:status').handler, 'formation');
  assert.equal(typeof ENGINE_COMMAND_HANDLERS.formation.preview, 'function');
  assert.equal(typeof ENGINE_COMMAND_HANDLERS.formation.execute, 'function');

  const engine = fresh(7307);
  const { state } = engine;
  giveInputs(state, 'tru_ta_tran');
  assert.match(engine.previewCommand('trade.bazaar', 'formation:craft:tru_ta_tran'), /Trừ Tà Trận/);

  const crafted = engine.executeCommand('trade.bazaar', 'formation:craft:tru_ta_tran');
  assert.equal(crafted.ok, true, crafted.message);
  assert.match(crafted.message, /Trừ Tà Trận/);
  assert.equal(state.player.formations.stock.tru_ta_tran, 1);

  const deployed = engine.executeCommand('trade.bazaar', 'formation:deploy:tru_ta_tran');
  assert.equal(deployed.ok, true, deployed.message);
  assert.equal(state.player.formations.active.code, 'tru_ta_tran');
  assert.equal(getActiveFormationBonuses(state).heartDemonGuard, 12);

  const status = engine.executeCommand('trade.bazaar', 'formation:status');
  assert.equal(status.ok, true, status.message);
  assert.match(status.message, /Trừ Tà Trận đang vận hành/);

  const refused = engine.executeCommand('trade.bazaar', 'formation:deploy:tru_ta_tran');
  assert.equal(refused.ok, false);
  assert.throws(() => ENGINE_COMMAND_HANDLERS.formation.execute('formation:deploy:tru_ta_tran', { state }), (e) => e.code === 'formation.no_stock');
  assert.equal(executeFormationCommand(state, 'formation:bogus').ok, false);
});

test('module is pure ES2022 browser-safe with no banned currency wording', async () => {
  const src = await readFile(new URL('../src/modules/formations.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /from\s+['"](node:|fs|path|crypto|os|url|buffer|process)['"]/);
  assert.doesNotMatch(src, /\brequire\(|\bprocess\.|\bBuffer\b|__dirname/);
  const stripped = src.toLowerCase().replace(/quan trọng|quan hệ|bế quan/g, '');
  assert.doesNotMatch(stripped, new RegExp(`(^|[^\\p{L}])${'qu' + 'an'}([^\\p{L}]|$)`, 'u'));
  assert.doesNotMatch(stripped, /đồng vàng/);
  const { state } = fresh(7308);
  const texts = [
    JSON.stringify(getFormationCatalogView(state)),
    ...FORMATION_CODES.flatMap((c) => [previewFormationCommand(state, `formation:craft:${c}`), previewFormationCommand(state, `formation:deploy:${c}`)]),
    previewFormationCommand(state, 'formation:status'),
  ].join(' ').toLowerCase().replace(/quan trọng|quan hệ|bế quan/g, '');
  assert.doesNotMatch(texts, new RegExp(`(^|[^\\p{L}])${'qu' + 'an'}([^\\p{L}]|$)|đồng vàng|\\bnan\\b|\\bundefined\\b`, 'u'));
});
