import test from 'node:test';
import assert from 'node:assert/strict';
import {
  InventoryBag,
  MAX_BAG_STACK,
  addBagItem,
  bagQty,
  hasBagItems,
  takeBagItem,
  takeBagItems,
} from '../src/core/inventory-bag.js';
import { rollInt, withRng } from '../src/core/rng-roll.js';
import { StationLadder, rankFor, realmNameVi } from '../src/core/rank-ladder.js';
import { MAX_CULTIVATION_EXP, addCultivationExp, realmTierOf } from '../src/core/player-stats.js';
import {
  COLOR_TO_ELEMENT,
  ELEMENT,
  ELEMENT_COUNTERS_EXT,
  LEGACY_ELEMENT_MAP,
  VALID_ELEMENT_CODES,
  elementLabel,
  elementMatchup,
  elementRelation,
  normalizeElement,
  toLegacyElement,
} from '../src/core/elements.js';
import { ELEMENT_COUNTERS as SKILL_ELEMENT_COUNTERS } from '../src/modules/skills/catalog.js';
import { CURRENT_SAVE_SCHEMA, migrateElementFields, migrateSaveCodes } from '../src/core/code-migrate.js';
import { SimError } from '../src/core/state.js';
import {
  ELEMENT_LABELS,
  earnLinhThach,
  earnSpiritStones,
  elementLabel as heroElementLabel,
  formatSpiritStones,
  linhThach,
  spendLinhThach,
  spendSpiritStones,
} from '../src/modules/character/shared.js';
import { SimEngine } from '../src/modules/engine.js';
import { computeBrewOdds, ensureAlchemyState, methodAlchemyResonance } from '../src/modules/alchemy-furnace.js';
import { ensureWorkshopState, getForgeRank, upgradeForge } from '../src/modules/crafting-workshop.js';
import { RECIPES } from '../src/modules/economy-data.js';
import { learnCultivationMethod } from '../src/modules/cultivation-methods.js';

function fresh(seed = 311, startCityId = 46) {
  return SimEngine.createNew({ campaignId: `core_generics_${seed}`, name: 'Hàn Lập', scenarioCode: '184', seed, startCityId });
}

test('InventoryBag normalizes ids, removes twin string keys, caps stacks, and throws SimError when short', () => {
  const state = { bag: { 3: { ' 7': 4 } } };
  assert.equal(bagQty(state, '3', ' 7'), 4);
  assert.equal(addBagItem(state, '3', ' 7', 2), 6);
  assert.deepEqual(Object.keys(state.bag[3]), ['7']);
  assert.equal(state.bag[3][7], 6);

  assert.equal(InventoryBag.add(state, 3, 9, MAX_BAG_STACK + 50), MAX_BAG_STACK);
  assert.equal(InventoryBag.add(state, 3, 9, 1), MAX_BAG_STACK);
  assert.equal(InventoryBag.MAX_STACK, 9999);

  assert.equal(takeBagItem(state, 3, 7, 6), 0);
  assert.equal(Object.hasOwn(state.bag[3], '7'), false, 'empty stacks are dropped');

  assert.throws(() => takeBagItem(state, 3, 7, 1), (error) => error instanceof SimError && error.code === 'bag.insufficient');
  assert.throws(
    () => InventoryBag.take(state, 3, 7, 1, { code: 'evo.item_insufficient', message: 'Thiếu.' }),
    (error) => error instanceof SimError && error.code === 'evo.item_insufficient' && error.message === 'Thiếu.'
  );
  assert.equal(InventoryBag.add(state, 3, 9, -9), MAX_BAG_STACK - 9, 'negative add takes');
  assert.equal(bagQty({}, 1, 1), 0);
});

test('InventoryBag aggregates repeated item ids before checking or deducting', () => {
  const state = { bag: { 1: { 5: 3, 6: 1 } } };
  const needs = [{ itemId: 5, qty: 2 }, { itemId: 6, qty: 1 }, { itemId: 5, qty: 2 }];
  assert.equal(hasBagItems(state, 1, needs), false, 'two separate 2-unit needs exceed the 3 held');
  assert.deepEqual(InventoryBag.missing(state, 1, needs), [{ itemId: 5, need: 4, have: 3 }]);
  assert.throws(() => takeBagItems(state, 1, needs), (error) => error.code === 'bag.insufficient');
  assert.deepEqual(state.bag[1], { 5: 3, 6: 1 }, 'nothing is deducted when any need is short');

  state.bag[1][5] = 4;
  assert.equal(InventoryBag.hasAll(state, 1, needs), true);
  InventoryBag.takeAll(state, 1, needs);
  assert.deepEqual(state.bag[1], {});
});

test('withRng is deterministic and writes the advanced seed back', () => {
  const a = { rngState: 12345 };
  const b = { rngState: 12345 };
  const rollsA = withRng(a, (rng) => [rng.nextInt(1, 100), rng.nextInt(1, 100)]);
  const rollsB = withRng(b, (rng) => [rng.nextInt(1, 100), rng.nextInt(1, 100)]);
  assert.deepEqual(rollsA, rollsB);
  assert.equal(a.rngState, b.rngState);
  assert.notEqual(a.rngState, 12345);
  const roll = rollInt({ rngState: 0 }, 1, 6);
  assert.ok(roll >= 1 && roll <= 6, 'a zero seed falls back to 1');
});

test('rankFor and StationLadder keep the forge ladder exact', () => {
  const ranks = [{ rank: 1, minXp: 0 }, { rank: 2, minXp: 40 }, { rank: 3, minXp: 120 }];
  assert.deepEqual(rankFor(0, ranks), { current: ranks[0], next: ranks[1], index: 0, progressPct: 0 });
  assert.deepEqual(rankFor(80, ranks), { current: ranks[1], next: ranks[2], index: 1, progressPct: 50 });
  assert.deepEqual(rankFor(999, ranks), { current: ranks[2], next: null, index: 2, progressPct: 100 });
  assert.equal(realmNameVi(2), 'Trúc Cơ');
  assert.equal(realmNameVi(9), 'Bậc 9');

  const tiers = [
    { tier: 0, nameVi: 'A', upgradeCost: 0, minRealmTier: 0 },
    { tier: 1, nameVi: 'B', upgradeCost: 10, minRealmTier: 2 },
  ];
  const station = { tier: 0 };
  const base = {
    getTier: () => station.tier,
    setTier: (t) => { station.tier = t; },
    tiers,
    maxErrorCode: 'x.max',
    maxErrorVi: 'Đã tối đa.',
    realmErrorCode: 'x.realm',
    ledgerCode: 'X.UP',
  };
  assert.throws(() => StationLadder.upgrade({ cultivation: { realmTier: 1 } }, base),
    (error) => error.code === 'x.realm' && error.message === 'Cần cảnh giới Trúc Cơ để ngự B.');
  station.tier = 1;
  assert.throws(() => StationLadder.upgrade({}, base), (error) => error.code === 'x.max' && error.message === 'Đã tối đa.');

  const e = fresh(312);
  e.state.ledger.liquid = 5000;
  const before = e.state.ledger.liquid;
  const res = upgradeForge(e.state);
  assert.equal(res.forgeTier, 1);
  assert.equal(ensureWorkshopState(e.state).forgeTier, 1);
  assert.equal(before - e.state.ledger.liquid, 180);
  assert.equal(res.message, 'Đã nâng cấp lên Huyền Thiết Dung Lô!');
  assert.equal(getForgeRank(e.state).rank, 1);
  assert.equal(getForgeRank(e.state).nextMinXp, 40);
});

test('realmTierOf and addCultivationExp clamp cleanly', () => {
  assert.equal(realmTierOf({}), 0);
  assert.equal(realmTierOf({ cultivation: { realmTier: -3 } }), 0);
  assert.equal(realmTierOf({ cultivation: { realmTier: '2.7' } }), 2);
  const state = { cultivation: { cultivationExp: 2490 } };
  assert.equal(addCultivationExp(state, 50), MAX_CULTIVATION_EXP);
  assert.equal(MAX_CULTIVATION_EXP, 2500);
  assert.equal(addCultivationExp(state, -9999), 0);
  assert.equal(addCultivationExp({}, 10), 0);
});

test('ELEMENT enum, normalizeElement, and elementLabel', () => {
  assert.deepEqual([...VALID_ELEMENT_CODES], ['metal', 'wood', 'water', 'fire', 'earth', 'thunder', 'moon', 'void']);
  assert.ok(Object.isFrozen(ELEMENT));
  for (const [legacy, code] of Object.entries(LEGACY_ELEMENT_MAP)) {
    assert.equal(normalizeElement(legacy), code);
    assert.equal(normalizeElement(normalizeElement(legacy)), code, 'idempotent');
    assert.equal(toLegacyElement(code), legacy);
  }
  assert.equal(normalizeElement('Hỏa'), ELEMENT.FIRE);
  assert.equal(normalizeElement(' hỏa '), ELEMENT.FIRE);
  assert.equal(normalizeElement('ho\u0309a'), ELEMENT.FIRE, 'decomposed Unicode normalizes');
  assert.equal(normalizeElement('Fire'), ELEMENT.FIRE);
  assert.equal(normalizeElement('火'), ELEMENT.FIRE);
  assert.equal(normalizeElement('plasma'), null);
  assert.equal(normalizeElement(null), null);
  assert.equal(elementLabel('fire'), 'Hỏa');
  assert.equal(elementLabel('thủy', 'en'), 'Water');
  assert.equal(elementLabel(ELEMENT.THUNDER, 'zh'), '雷');
  assert.equal(elementLabel('unknown'), '');
});

test('hero element labels accept canonical, legacy, and banner codes', () => {
  assert.equal(ELEMENT_LABELS.fire, 'Hỏa');
  assert.equal(ELEMENT_LABELS['hỏa'], 'Hỏa');
  assert.equal(ELEMENT_LABELS.gold, 'Kim');
  assert.equal(heroElementLabel('void'), 'Hư');
  assert.equal(heroElementLabel('Mộc'), 'Mộc');
  assert.equal(heroElementLabel('azure'), 'Thủy');
});

test('migrateElementFields repairs only the natal spirit element and keeps schema 2', () => {
  assert.equal(CURRENT_SAVE_SCHEMA, 2);
  const save = { meta: { saveSchema: 2 }, player: { workshop: { natalSpiritElement: 'Fire' }, note: 'fire' } };
  migrateSaveCodes(save);
  assert.equal(save.player.workshop.natalSpiritElement, 'hỏa');
  assert.equal(save.player.note, 'fire', 'unrelated fields untouched');
  const bad = { player: { workshop: { natalSpiritElement: 'plasma' } } };
  migrateElementFields(bad);
  assert.equal(bad.player.workshop.natalSpiritElement, null);
  const none = { player: {} };
  migrateElementFields(none);
  assert.equal(Object.hasOwn(none.player, 'workshop'), false);
});

test('alchemy resonance compares normalized elements', () => {
  const e = fresh(313);
  learnCultivationMethod(e.state, 'crimson_flame_alchemy', 'test');
  const res = methodAlchemyResonance(e.state);
  assert.equal(res.active, true);
  assert.equal(res.element, ELEMENT.FIRE);
  assert.equal(res.elementVi, 'Hỏa');
  ensureAlchemyState(e.state);
  const recipe = RECIPES.find((r) => r.category === 'alchemy' && r.outputItemId && (r.minRealmTier ?? 0) === 0);
  if (recipe) assert.equal(computeBrewOdds(e.state, recipe, 'gentle').methodResonance.successBonus, 6);
});

test('spirit stone helpers keep their legacy aliases', () => {
  assert.equal(formatSpiritStones(1200), linhThach(1200));
  assert.match(formatSpiritStones(1200), /linh thạch$/);
  assert.equal(formatSpiritStones('abc'), '0 linh thạch');
  assert.equal(spendLinhThach, spendSpiritStones);
  assert.equal(earnLinhThach, earnSpiritStones);

  const e = fresh(314);
  e.state.ledger.liquid = 1000;
  earnSpiritStones(e.state, 200, 'TEST.EARN', 'Thưởng thử');
  assert.equal(e.state.ledger.liquid, 1200);
  spendSpiritStones(e.state, 300, 'TEST.SPEND', 'Chi thử');
  assert.equal(e.state.ledger.liquid, 900);
  assert.throws(() => spendSpiritStones(e.state, 99999, 'TEST.SPEND', 'Chi quá'), (error) => error instanceof SimError);
});

test('skills ELEMENT_COUNTERS derived from ELEMENT_COUNTERS_EXT equals the legacy combat table', () => {
  assert.deepEqual(SKILL_ELEMENT_COUNTERS, {
    kim: ['mộc'],
    'mộc': ['thổ'],
    'thổ': ['thủy', 'lôi'],
    'thủy': ['hỏa'],
    'hỏa': ['kim'],
    'lôi': ['thủy', 'mộc'],
    'nguyệt': ['hỏa', 'thổ'],
  });
  assert.deepEqual(Object.keys(SKILL_ELEMENT_COUNTERS), ['kim', 'mộc', 'thổ', 'thủy', 'hỏa', 'lôi', 'nguyệt']);
  assert.equal(Object.hasOwn(SKILL_ELEMENT_COUNTERS, 'hư'), false, 'void counters nothing');
  assert.ok(Object.isFrozen(ELEMENT_COUNTERS_EXT));
});

test('elementMatchup follows the combat table including thunder and moon', () => {
  assert.equal(elementMatchup('metal', 'wood'), 'advantage');
  assert.equal(elementMatchup('wood', 'metal'), 'disadvantage');
  assert.equal(elementMatchup('thunder', 'water'), 'advantage');
  assert.equal(elementMatchup('lôi', 'mộc'), 'advantage');
  assert.equal(elementMatchup('earth', 'thunder'), 'advantage');
  assert.equal(elementMatchup('thunder', 'earth'), 'disadvantage');
  assert.equal(elementMatchup('Nguyệt', 'hỏa'), 'advantage');
  assert.equal(elementMatchup('moon', 'earth'), 'advantage');
  assert.equal(elementMatchup('fire', 'moon'), 'disadvantage');
  assert.equal(elementMatchup('void', 'fire'), 'neutral');
  assert.equal(elementMatchup('fire', 'fire'), 'neutral');
  assert.equal(elementMatchup('plasma', 'fire'), 'neutral');
  for (const [attacker, targets] of Object.entries(ELEMENT_COUNTERS_EXT)) {
    for (const target of targets) assert.equal(elementMatchup(attacker, target), 'advantage');
  }
});

test('elementRelation keeps thunder, moon, and void neutral in meridian Qi-flow', () => {
  assert.equal(elementRelation('metal', 'wood'), 'counter');
  assert.equal(elementRelation('metal', 'water'), 'generate');
  assert.equal(elementRelation('thunder', 'water'), 'neutral');
  assert.equal(elementRelation('thunder', 'wood'), 'neutral');
  assert.equal(elementRelation('earth', 'thunder'), 'neutral');
  assert.equal(elementRelation('moon', 'fire'), 'neutral');
  assert.equal(elementRelation('moon', 'earth'), 'neutral');
  assert.equal(elementRelation('void', 'metal'), 'neutral');
  assert.equal(elementRelation('thunder', 'lôi'), 'same');
});

test('COLOR_TO_ELEMENT resolves all six world-data colors to canonical elements', () => {
  assert.ok(Object.isFrozen(COLOR_TO_ELEMENT));
  assert.deepEqual(COLOR_TO_ELEMENT, {
    jade: 'wood',
    azure: 'water',
    crimson: 'fire',
    gold: 'metal',
    amber: 'earth',
    violet: 'thunder',
  });
  for (const code of Object.values(COLOR_TO_ELEMENT)) assert.ok(VALID_ELEMENT_CODES.includes(code));
});
