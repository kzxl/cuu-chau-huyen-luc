import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { executeEconomyCommand, previewEconomyCommand } from '../src/modules/economy.js';
import { constitutionEffects, scaleFatigueGain, scaleHeartDemonGain, scalePillToxicity } from '../src/modules/constitutions.js';
import { activeMeal, mealMultiplier } from '../src/modules/cooking-data.js';
import { effectHint, itemDetails } from '../src/modules/economy/shared.js';
import { effectLabel } from '../src/modules/hubs/shared.js';
import { renderInventoryHub, renderCultivationHub } from '../src/modules/hubs/self-hubs.js';
import { ITEMS } from '../src/modules/economy-data.js';
import { WILD_LAIRS } from '../src/modules/bestiary-data.js';

function game(id = 'raw_ingredients') {
  const engine = SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed: 317, startCityId: 45 });
  engine.state.player.stamina = 50;
  engine.state.player.maxStamina = 120;
  engine.state.player.fatigue = 10;
  engine.state.cultivation.heartDemon = 10;
  engine.state.cultivation.pillToxicity = 10;
  engine.state.player.constitutionCode = 'balanced_body';
  engine.state.bag[45] ??= {};
  return engine;
}

function use(state, itemId, qty = 1) {
  state.bag[45][itemId] = qty;
  return executeEconomyCommand(state, 'content.item_hub', `use:${itemId}`, qty);
}

test('raw rice restores stamina, applies fatigue, and previews the cause', () => {
  const e = game();
  const preview = previewEconomyCommand(e.state, 'content.item_hub', 'use:1', 1);
  assert.match(preview, /\+4 mệt/);
  assert.match(preview, /Gạo sống khó tiêu, nặng bụng/);
  const result = use(e.state, 1);
  assert.equal(e.state.player.stamina, 60);
  assert.equal(e.state.player.fatigue, 14);
  assert.match(result.message, /\+10 thể lực/);
  assert.match(result.message, /\+4 mệt/);
  assert.match(result.message, /Gạo sống khó tiêu, nặng bụng/);
});

test('items without side effects keep their existing result and scaled gains honor caps and floors', () => {
  const e = game('raw_no_side');
  const before = e.state.player.fatigue;
  const result = use(e.state, 11);
  assert.equal(e.state.player.stamina, 110);
  assert.equal(e.state.player.fatigue, before);
  assert.doesNotMatch(result.message, /Tác dụng phụ/);
  e.state.player.fatigue = 99;
  e.state.cultivation.heartDemon = 99;
  e.state.cultivation.pillToxicity = 99;
  e.state.player.constitutionCode = 'phoenix_mark';
  e.state.cultivation.realmTier = 4;
  assert.equal(scaleFatigueGain(e.state, 8), 9);
  e.state.player.constitutionCode = 'pure_yang';
  assert.equal(scaleHeartDemonGain(e.state, 8), 9);
  e.state.player.constitutionCode = 'eternal_pill_body';
  assert.equal(scalePillToxicity(e.state, 8), 4);
  assert.equal(scaleFatigueGain(e.state, 0), 0);
  e.state.player.constitutionCode = 'greater_yin';
  assert.equal(scaleHeartDemonGain(e.state, 1), 1);
  assert.equal(scaleFatigueGain(e.state, -2), -2);
  e.state.player.constitutionCode = 'phoenix_mark';
  e.state.player.fatigue = 99;
  use(e.state, 1);
  assert.equal(e.state.player.fatigue, 100);
  e.state.player.stamina = 2;
  use(e.state, 2);
  assert.equal(e.state.player.stamina, 0);
  e.state.cultivation.heartDemon = 99;
  use(e.state, 34);
  assert.equal(e.state.cultivation.heartDemon, 100);
  e.state.cultivation.pillToxicity = 99;
  use(e.state, 35);
  assert.equal(e.state.cultivation.pillToxicity, 100);
});

test('dish buff replaces the meal, scales later gains, and expires by day', () => {
  const e = game('raw_meal');
  e.state.bag[45][59] = 1;
  const result = executeEconomyCommand(e.state, 'content.item_hub', 'use:59', 1);
  assert.deepEqual(e.state.player.meal, { dishId: 59, untilDay: e.state.clock.dayIndex + 3 });
  assert.match(result.message, /No bụng chắc dạ/);
  assert.match(result.message, /3 ngày/);
  assert.equal(mealMultiplier(e.state, 'fatigue'), 0.85);
  assert.equal(scaleFatigueGain(e.state, 10), Math.max(1, Math.round(10 * constitutionEffects(e.state).fatigue * 0.85)));
  e.state.bag[45][58] = 1;
  executeEconomyCommand(e.state, 'content.item_hub', 'use:58', 1);
  assert.deepEqual(e.state.player.meal, { dishId: 58, untilDay: e.state.clock.dayIndex + 3 });
  e.state.clock.dayIndex += 3;
  assert.equal(activeMeal(e.state), null);
  assert.equal(mealMultiplier(e.state, 'fatigue'), 1);
  e.state.bag[45][61] = 1;
  executeEconomyCommand(e.state, 'content.item_hub', 'use:61', 1);
  assert.equal(mealMultiplier(e.state, 'demon'), 0.8);
  assert.equal(scaleHeartDemonGain(e.state, 10), Math.max(1, Math.round(10 * constitutionEffects(e.state).demon * 0.8)));
  e.state.bag[45][58] = 1;
  executeEconomyCommand(e.state, 'content.item_hub', 'use:58', 1);
  assert.equal(mealMultiplier(e.state, 'toxicity'), 0.8);
  assert.equal(scalePillToxicity(e.state, 10), Math.round(10 * constitutionEffects(e.state).toxicity * 0.8));
});

test('a buff dish remains usable at full direct-benefit bars and consumes one unit only', () => {
  const e = game('raw_meal_full');
  e.state.player.stamina = e.state.player.maxStamina;
  e.state.cultivation.pillToxicity = 0;
  e.state.bag[45][58] = 3;
  executeEconomyCommand(e.state, 'content.item_hub', 'use:58', 3);
  assert.equal(e.state.bag[45][58], 2);
  assert.equal(e.state.player.meal.dishId, 58);
});

test('item effect labels include every benefit and detail rows expose raw and meal effects', () => {
  const item = ITEMS.find((entry) => entry.id === 25);
  assert.match(effectHint(item), /tâm ma/);
  assert.match(effectLabel(item.effect), /Đan độc/);
  const rawRows = itemDetails(ITEMS.find((entry) => entry.id === 1));
  assert.equal(rawRows.find((row) => row.label === 'Tác dụng phụ').value, '+4 mệt (Gạo sống khó tiêu, nặng bụng)');
  assert.match(rawRows.find((row) => row.label === 'Chế biến').value, /Nấu hoặc pha chế/);
  assert.match(itemDetails(ITEMS.find((entry) => entry.id === 59)).find((row) => row.label === 'Dư vị').value, /giảm 15% mệt tích lũy/);
});

test('the bag shows the side effect, and reading it starts no meal', () => {
  const e = game('raw_read_only');
  const rice = renderInventoryHub(e.state).sections.flatMap((section) => section.rows || []).find((row) => row.key === 'item:1');
  renderCultivationHub(e.state);
  assert.equal(rice.details.find((row) => row.label === 'Tác dụng phụ').value, '+4 mệt (Gạo sống khó tiêu, nặng bụng)');
  assert.equal('meal' in e.state.player, false);
});

test('foundation recovers in proportion to the poison cleared', () => {
  const gainFrom = (toxicity) => {
    const e = game('raw_foundation');
    e.state.cultivation.pillToxicity = toxicity;
    e.state.cultivation.heartDemon = 0;
    e.state.cultivation.foundation = 50;
    use(e.state, 25);
    return e.state.cultivation.foundation - 50;
  };
  assert.deepEqual([1, 8, 22, 60].map(gainFrom), [1, 2, 6, 6]);
});

test('winning a wild animal fight drops beast meat', () => {
  const e = game('raw_meat_drop');
  e.state.player.attributes.war = 180;
  e.state.cultivation.realmTier = 4;
  const lair = WILD_LAIRS.find((entry) => entry.familyCode === 'ice_bear');
  e.state.wilds ??= { discoveredLairIds: [lair.id], visits: {}, bestiary: {} };
  e.state.wilds.discoveredLairIds = [...new Set([...e.state.wilds.discoveredLairIds, lair.id])];
  assert.equal(e.executeCommand('world.chronicle', `wild:enter:lair:${lair.code}`).ok, true);
  const result = e.executeCommand('world.chronicle', 'wild:act:fight');
  assert.equal(result.ok, true, result.message);
  assert.match(result.message, /Thịt Yêu Thú/);
  assert.equal(e.state.activeSession.loot.items.find((item) => item.id === 56)?.qty, 1);
});

test('plant and spirit fights do not drop beast meat', () => {
  const e = game('raw_no_meat');
  e.state.player.attributes.war = 180;
  e.state.cultivation.realmTier = 4;
  const lair = WILD_LAIRS.find((entry) => entry.familyCode === 'ancient_treant');
  e.state.wilds ??= { discoveredLairIds: [], visits: {}, bestiary: {} };
  e.state.wilds.discoveredLairIds = [lair.id];
  assert.equal(e.executeCommand('world.chronicle', `wild:enter:lair:${lair.code}`).ok, true);
  const result = e.executeCommand('world.chronicle', 'wild:act:fight');
  assert.equal(result.ok, true, result.message);
  assert.doesNotMatch(result.message, /Thịt Yêu Thú/);
  assert.equal(e.state.activeSession.loot.items.some((item) => item.id === 56), false);
});
