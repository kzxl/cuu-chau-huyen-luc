import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { SimEngine } from '../src/modules/engine.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import { ITEMS, findItem } from '../src/modules/economy-data.js';
import {
  BASE_CARRY,
  RING_CARRY,
  BELT_CARRY,
  bagLoad,
  personalCarryCapacity,
} from '../src/modules/equipment.js';
import { itemTipLines } from '../public/js/screen-sections.js';

function newGame(id, seed = 21) {
  return SimEngine.createNew({ campaignId: id, scenarioCode: '184', seed });
}

function cityOf(engine) {
  return engine.state.player.currentCityId;
}

function walkQuote(engine) {
  const here = cityOf(engine);
  const dest = engine.getMapScene().cities.find((city) => city.id !== here && Array.isArray(city.quotes) && city.quotes.length > 0);
  return dest?.quotes.find((quote) => quote.modeKey === 'walk');
}

test('new game starts with empty equipment slots and a base carry of 40', () => {
  const e = newGame('eq_start');
  const inv = e.getScreen('self.inventory');
  assert.equal(inv.layout, 'inventory');
  assert.equal(inv.equipment.slots.length, 7);
  assert.deepEqual(inv.equipment.slots.map((s) => s.key), ['sword', 'armor', 'mount', 'incense', 'pearl', 'ring', 'belt']);
  assert.equal(inv.equipment.slots.every((s) => s.equipped === false), true);
  assert.equal(inv.equipment.capacity, BASE_CARRY);
  assert.equal(inv.equipment.load, bagLoad(e.state));
  assert.equal(personalCarryCapacity(e.state), 40);
  assert.equal(inv.metrics.length, 0);
  assert.doesNotMatch(JSON.stringify(inv), /Vạn vật phổ|Vạn Vật Phổ|Đồ Giám/);
});

test('catalog sells a storage ring and a storage belt', () => {
  const ring = findItem(37);
  const belt = findItem(38);
  assert.equal(ITEMS.length, 111);
  assert.equal(ring?.nameVi, 'Nhẫn Trữ Vật');
  assert.equal(belt?.nameVi, 'Đai Trữ Vật');
  assert.match(ring.descVi, /20/);
  assert.match(belt.descVi, /30/);
});

test('gear in the bag does nothing until it is equipped, then unequip returns it', () => {
  const e = newGame('eq_sword');
  const cityId = cityOf(e);
  e.state.bag[cityId][16] = 1;
  const before = computeCombatBreakdown(e.state).gearBonus;
  assert.equal(before, 0);

  const worn = e.executeCommand('self.inventory', 'equip:16');
  assert.equal(worn.ok, true, worn.message);
  assert.equal(e.state.player.equipment.sword, 16);
  assert.equal(e.state.bag[cityId][16] ?? 0, 0);
  assert.equal(computeCombatBreakdown(e.state).gearBonus, 12);

  const sheet = e.getScreen('self.cultivation').characterSheet;
  assert.equal(sheet.gear.find((g) => g.slot === 'Binh khí')?.carried, true);

  const off = e.executeCommand('self.inventory', 'unequip:sword');
  assert.equal(off.ok, true, off.message);
  assert.equal(e.state.player.equipment.sword, null);
  assert.equal(e.state.bag[cityId][16], 1);
  assert.equal(computeCombatBreakdown(e.state).gearBonus, 0);
});

test('equipped ring and belt raise personal carry and travel capacity', () => {
  const e = newGame('eq_carry');
  const cityId = cityOf(e);
  e.state.bag[cityId][37] = 1;
  e.state.bag[cityId][38] = 1;
  assert.equal(personalCarryCapacity(e.state), 40);

  assert.equal(e.executeCommand('self.inventory', 'equip:37').ok, true);
  assert.equal(personalCarryCapacity(e.state), 40 + RING_CARRY);
  assert.equal(e.executeCommand('self.inventory', 'equip:38').ok, true);
  assert.equal(personalCarryCapacity(e.state), 40 + RING_CARRY + BELT_CARRY);

  const walk = walkQuote(e);
  assert.equal(walk.carryCapacity, 40 + RING_CARRY + BELT_CARRY);

  const inv = e.getScreen('self.inventory');
  assert.equal(inv.equipment.capacity, 40 + RING_CARRY + BELT_CARRY);
  assert.equal(inv.equipment.slots.find((s) => s.key === 'ring')?.equipped, true);
  assert.equal(inv.equipment.slots.find((s) => s.key === 'belt')?.name, 'Đai Trữ Vật');
});

test('a warhorse must be equipped before it raises travel carry', () => {
  const e = newGame('eq_horse');
  const cityId = cityOf(e);
  const base = walkQuote(e);
  e.state.bag[cityId][7] = 1;
  const bagOnly = walkQuote(e);
  assert.equal(bagOnly.carryCapacity, base.carryCapacity);

  assert.equal(e.executeCommand('self.inventory', 'equip:7').ok, true);
  const worn = walkQuote(e);
  assert.ok(worn.carryCapacity > base.carryCapacity);
  assert.ok(worn.actualDays <= base.actualDays);
});

test('inventory rows offer Dùng or Trang bị and hide the sell price from the card', () => {
  const e = newGame('eq_rows');
  const cityId = cityOf(e);
  e.state.bag[cityId][10] = 1;
  e.state.bag[cityId][37] = 1;
  const inv = e.getScreen('self.inventory');
  const rows = inv.sections[0].rows;
  const pill = rows.find((r) => r.title === 'Luyện Khí Đan');
  const ring = rows.find((r) => r.title === 'Nhẫn Trữ Vật');
  assert.ok(pill.commands.some((c) => c.id === 'use:10' && c.requiresQuantity === false));
  assert.ok(ring.commands.some((c) => c.id === 'equip:37'));
  assert.equal(pill.cells.some((cell) => /linh thạch/.test(String(cell))), false);
  assert.match(String(pill.cells.join(' ')), /Tu Vi/);
  assert.ok(inv.filterChips.every((chip) => chip.key === 'all' || Number.isInteger(chip.count)));
});

test('legacy saves auto-wear gear that is already in the current bag', () => {
  const e = newGame('eq_legacy');
  const cityId = cityOf(e);
  e.state.bag[cityId][16] = 1;
  delete e.state.player.equipment;
  const restored = SimEngine.fromSnapshot(e.serialize());
  assert.equal(computeCombatBreakdown(restored.state).gearBonus, 12);
  assert.equal(restored.state.player.equipment.sword, 16);
  assert.equal(restored.state.bag[cityId][16] ?? 0, 0);
});

test('inventory bag is a cell grid with quantity, rarity, and remaining capacity slots', () => {
  const e = newGame('eq_grid');
  const cityId = cityOf(e);
  e.state.bag[cityId][10] = 2;
  e.state.bag[cityId][16] = 1;
  const inv = e.getScreen('self.inventory');
  const section = inv.sections[0];
  assert.equal(section.viewMode, 'BagGrid');

  const rice = section.rows.find((row) => row.key === 'item:1');
  const pill = section.rows.find((row) => row.key === 'item:10');
  const sword = section.rows.find((row) => row.key === 'item:16');
  assert.equal(rice.qty, 5);
  assert.equal(rice.glyph, 'grain');
  assert.equal(rice.icon, 'spirit_rice');
  assert.equal(rice.rarityHint, 'common');
  assert.equal(pill.qty, 2);
  assert.equal(pill.glyph, 'pill');
  assert.equal(pill.rarityHint, 'uncommon');
  assert.equal(sword.glyph, 'weapon');
  assert.equal(sword.rarityHint, 'rare');
  assert.equal(inv.bagGrid.emptySlots, inv.equipment.capacity - inv.equipment.load);
  assert.equal(inv.bagGrid.overflowSlots, 0);

  assert.equal(e.executeCommand('self.inventory', 'equip:16').ok, true);
  const after = e.getScreen('self.inventory');
  assert.equal(after.sections[0].rows.some((row) => row.key === 'item:16'), false);
  assert.equal(after.equipment.slots.find((slot) => slot.key === 'sword')?.equipped, true);
  assert.equal(after.bagGrid.emptySlots, after.equipment.capacity - after.equipment.load);
});

test('an item tooltip lists kind, effect, price, and description once', () => {
  const rice = newGame('eq_tip').getScreen('self.inventory').sections[0].rows.find((row) => row.key === 'item:1');
  const lines = itemTipLines(rice);
  assert.equal(lines[0], rice.subtitle);
  assert.equal(lines.some((line) => line.startsWith('Loại:') || line.endsWith(': —')), false);
  assert.ok(lines.some((line) => line.startsWith('Giá thu mua tại thành: ')));
  assert.ok(lines.some((line) => line.startsWith('Mô tả: ')));
});

test('an overweight bag shows overflow slots and no empty slots', () => {
  const e = newGame('eq_over');
  const cityId = cityOf(e);
  e.state.bag[cityId][1] = 50;
  const inv = e.getScreen('self.inventory');
  assert.equal(inv.equipment.load, 50);
  assert.equal(inv.equipment.capacity, 40);
  assert.equal(inv.equipment.overweight, true);
  assert.equal(inv.bagGrid.emptySlots, 0);
  assert.equal(inv.bagGrid.overflowSlots, 10);
});

test('every catalog item has a bag icon file', () => {
  for (const item of ITEMS) {
    const file = new URL(`../public/assets/icons/items/${item.code}.webp`, import.meta.url);
    assert.equal(existsSync(file), true, item.code);
  }
});

test('using a pill from inventory consumes one without a quantity prompt', () => {
  const e = newGame('eq_use');
  const cityId = cityOf(e);
  e.state.bag[cityId][10] = 2;
  e.state.cultivation.cultivationExp = 0;
  const used = e.executeCommand('self.inventory', 'use:10', 1);
  assert.equal(used.ok, true, used.message);
  assert.equal(e.state.bag[cityId][10], 1);
  assert.ok((e.state.cultivation.cultivationExp ?? 0) > 0);
});

test('an equipment slot offers what its state allows: wear from the bag, take off, or nothing', () => {
  const e = SimEngine.createNew({ campaignId: 'doll', name: 'Thử', scenarioCode: '184', seed: 7, gender: 'female' });
  const sword = () => {
    const { equipment } = e.getScreen('self.inventory');
    assert.equal(equipment.figure, 'player_female');
    return equipment.slots.find((slot) => slot.key === 'sword');
  };
  assert.equal(sword().command, null);
  assert.equal(sword().effect, null);
  const cityId = e.state.player.currentCityId;
  (e.state.bag[cityId] ??= {})[16] = 1;
  assert.deepEqual(sword().command, { id: 'equip:16', label: 'Trang bị' });
  assert.equal(sword().effect, null);
  assert.equal(e.executeCommand('self.inventory', sword().command.id).ok, true);
  assert.deepEqual([sword().equipped, sword().command.id], [true, 'unequip:sword']);
  assert.equal(sword().effect, '+12 chiến lực');
});
