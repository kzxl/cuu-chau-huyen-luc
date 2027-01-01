import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SimEngine } from '../src/modules/engine.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import { computeBrewOdds } from '../src/modules/alchemy-furnace.js';
import { computeWorkshopCraftOdds } from '../src/modules/crafting-workshop.js';
import { CITIES } from '../src/core/world-data.js';
import { DISHES } from '../src/modules/cooking-data.js';
import { ITEMS, RECIPES, findItem, isSoldAt } from '../src/modules/economy-data.js';
import { GEAR, findGear, personalCarryCapacity } from '../src/modules/equipment.js';
import { confirmReincarnation, triggerLifeEnd } from '../src/modules/reincarnation.js';
import { isCurioItem } from '../src/modules/curios.js';
import { TREASURES, findTreasure, treasureStat } from '../src/modules/treasures.js';
import { evaluateBreakthrough } from '../src/modules/world/cultivation.js';
import { travelQuote } from '../src/modules/world/travel.js';

const GOURD = 88;
const CAULDRON = 89;
const FLAGS = 91;
const LAMP = 92;
const SEAL = 93;
const ROPE = 96;

function newGame(seed = 7) {
  return SimEngine.createNew({ campaignId: `treasure-${seed}`, scenarioCode: '184', seed });
}
function give(e, ...ids) {
  const bag = (e.state.bag[e.state.player.currentCityId] ??= {});
  for (const id of ids) bag[id] = (bag[id] ?? 0) + 1;
}
const bagOf = (e) => e.state.bag[e.state.player.currentCityId];
const run = (e, command) => {
  const res = e.executeCommand('self.inventory', command);
  assert.equal(res.ok, true, res.message);
  return res;
};
const treasuresOf = (e) => e.getScreen('self.inventory').equipment.treasures;

test('every item has an icon, a unique code, a real home city, and the new ones all have a use', () => {
  const cityIds = new Set(CITIES.map((c) => c.id));
  assert.equal(new Set(ITEMS.map((i) => i.code)).size, ITEMS.length);
  assert.equal(new Set(RECIPES.map((r) => r.id)).size, RECIPES.length);
  const used = new Set([...RECIPES, ...DISHES].flatMap((r) => r.ingredients.map((i) => i.itemId)));
  for (const item of ITEMS) {
    assert.ok(fs.existsSync(new URL(`../public/assets/icons/items/${item.code}.webp`, import.meta.url)), item.code);
    if (item.id < 71) continue;
    assert.ok(item.originCityIds.length > 0 && item.originCityIds.every((id) => cityIds.has(id)), item.code);
    assert.ok(isSoldAt(item, item.originCityIds[0]), item.code);
    assert.ok(findGear(item.id) || findTreasure(item.id) || used.has(item.id) || item.lifespanYears > 0 || isCurioItem(item.id), `${item.code} has no use`);
  }
});

test('what an item description promises is exactly what wearing it gives', () => {
  for (const { itemId } of [...GEAR, ...TREASURES].filter((g) => g.itemId >= 71)) {
    const effect = (findGear(itemId) ?? findTreasure(itemId)).effect;
    assert.ok(findItem(itemId).descVi.includes(`(${effect})`), `${itemId}: ${effect}`);
  }
});

test('new recipes never print money: goods in cost at least nine tenths of goods out', () => {
  const price = (id) => findItem(id).basePrice;
  for (const r of RECIPES.filter((x) => x.id > 32)) {
    const cost = r.fee + r.ingredients.reduce((sum, i) => sum + price(i.itemId) * i.qty, 0);
    assert.ok(cost >= price(r.outputItemId) * r.outputQty * 0.9, r.nameVi);
  }
});

test('a kỳ trân works only while carried, and comes back to the bag', () => {
  const e = newGame();
  give(e, SEAL, GOURD);
  const base = computeCombatBreakdown(e.state).total;
  const carry = personalCarryCapacity(e.state);
  run(e, `equip:${SEAL}`);
  run(e, `equip:${GOURD}`);
  assert.equal(bagOf(e)[SEAL], undefined);
  assert.ok(computeCombatBreakdown(e.state).total > base);
  assert.equal(personalCarryCapacity(e.state), carry + 20);
  run(e, 'unequip:treasure:0');
  assert.equal(bagOf(e)[SEAL], 1);
  assert.equal(computeCombatBreakdown(e.state).total, base);
});

test('two slots at first, a third at Kim Đan, never the same kỳ trân twice', () => {
  const e = newGame();
  give(e, SEAL, SEAL, GOURD, ROPE);
  run(e, `equip:${SEAL}`);
  assert.equal(e.executeCommand('self.inventory', `equip:${SEAL}`).ok, false);
  run(e, `equip:${GOURD}`);
  assert.equal(e.executeCommand('self.inventory', `equip:${ROPE}`).ok, false);
  assert.equal(e.executeCommand('self.inventory', `equip:${ROPE}:2`).ok, false);
  assert.equal(e.executeCommand('self.inventory', `equip:${ROPE}:9`).ok, false);
  assert.equal(treasuresOf(e)[2].lockedVi, 'Cần Kim Đan');
  assert.equal(bagOf(e)[ROPE], 1);

  run(e, `equip:${ROPE}:0`);
  assert.equal(bagOf(e)[SEAL], 2, 'the replaced one returns');
  e.state.cultivation.realmTier = 3;
  run(e, `equip:${SEAL}`);
  assert.deepEqual(e.state.player.treasures, [ROPE, GOURD, SEAL]);
});

test('cauldron, flags, and lamp help brewing, forging, and the tribulation', () => {
  const e = newGame();
  give(e, CAULDRON, FLAGS);
  const pill = RECIPES.find((r) => r.id === 3);
  const forge = RECIPES.find((r) => r.id === 7);
  const brew = computeBrewOdds(e.state, pill);
  const craft = computeWorkshopCraftOdds(e.state, forge);
  run(e, `equip:${CAULDRON}`);
  run(e, `equip:${FLAGS}`);
  assert.equal(computeBrewOdds(e.state, pill).successPct, brew.successPct + 8);
  assert.equal(computeBrewOdds(e.state, pill).qualityPct, brew.qualityPct + 8);
  assert.equal(computeWorkshopCraftOdds(e.state, forge).masterworkPct, craft.masterworkPct + 6);

  const score = evaluateBreakthrough(e.state).totalScore;
  e.state.player.treasures = [LAMP, null, null];
  assert.equal(evaluateBreakthrough(e.state).totalScore, score + 10);
});

test('old and damaged saves read as empty slots, and looking does not write', () => {
  const e = newGame();
  assert.equal(treasuresOf(e).every((slot) => !slot.equipped), true);
  assert.equal(e.state.player.treasures, undefined);
  e.state.player.treasures = ['x', 16];
  assert.equal(treasureStat(e.state, 'combat'), 0);
});

test('a new life starts without the old kỳ trân', () => {
  const e = newGame();
  e.state.player.treasures = [SEAL, null, null];
  triggerLifeEnd(e.state, { cause: 'old_age', causeVi: 'Thọ nguyên đã tận' });
  assert.equal(confirmReincarnation(e.state, { boonCodes: [] }).ok, true);
  assert.equal(treasureStat(e.state, 'combat'), 0);
});

test('the walking load counts the real mount, whatever it carries', () => {
  const e = newGame();
  const from = e.state.player.currentCityId;
  const to = CITIES.find((c) => c.id !== from && !travelQuote(e.state, from, c.id, 'walk').blockedReasonVi).id;
  for (const [mount, extra] of [[null, 0], [7, 15], [66, 40], [80, 5], [82, 25], [83, 0]]) {
    e.state.player.equipment.mount = mount;
    assert.equal(travelQuote(e.state, from, to, 'walk').carryCapacity, 40 + extra, String(mount));
  }
});
