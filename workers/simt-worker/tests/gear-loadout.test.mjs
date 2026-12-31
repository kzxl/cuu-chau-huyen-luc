import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import { ensureArtifactState, rebondCostVi } from '../src/modules/artifact-abode-wards.js';
import { ensureWorkshopState } from '../src/modules/crafting-workshop.js';
import { learnCultivationMethod } from '../src/modules/cultivation-methods.js';
import { EQUIP_SLOTS, GEAR, findGear, hasSwiftMount, personalCarryCapacity, wornGearStat } from '../src/modules/equipment.js';
import { findItem } from '../src/modules/economy-data.js';
import { natalItemId } from '../src/modules/gear-memory.js';
import { confirmReincarnation, triggerLifeEnd } from '../src/modules/reincarnation.js';

const SWORD = 16;
const FROST = 64;

function newGame(id = 'loadout') {
  return SimEngine.createNew({ campaignId: id, scenarioCode: '184', seed: 11 });
}

function give(e, ...itemIds) {
  const bag = (e.state.bag[e.state.player.currentCityId] ??= {});
  for (const id of itemIds) bag[id] = (bag[id] ?? 0) + 1;
}

function run(e, command) {
  const res = e.executeCommand('self.inventory', command);
  assert.equal(res.ok, true, res.message);
  return res;
}

const equipmentOf = (e) => e.getScreen('self.inventory').equipment;
const slotOf = (e, key) => equipmentOf(e).slots.find((slot) => slot.key === key);

test('every slot has at least two pieces, and no two pieces of a slot give the same stats', () => {
  for (const slot of EQUIP_SLOTS) {
    const pieces = GEAR.filter((gear) => gear.slot === slot.key);
    assert.ok(pieces.length >= 2, slot.key);
    assert.equal(new Set(pieces.map((gear) => findGear(gear.itemId).effect)).size, pieces.length, slot.key);
    for (const gear of pieces) assert.ok(findItem(gear.itemId), String(gear.itemId));
  }
});

test('grade, sockets, affixes and tempering stay with the piece, not with the slot', () => {
  const e = newGame();
  give(e, SWORD, FROST);
  run(e, `equip:${SWORD}`);
  ensureArtifactState(e.state).grades.sword = 3;
  e.state.player.sockets.sword = [39, 40];
  ensureWorkshopState(e.state).slotAffixes.sword = ['supreme_immortal_edge'];
  e.state.player.craftEvo = { slotForks: { sword: 'fortified' }, slotUses: { sword: 12 } };
  e.state.player.flameTrib = { thunderTemperedSlots: { sword: true } };
  const refined = computeCombatBreakdown(e.state).total;

  run(e, `equip:${FROST}`);
  assert.equal(slotOf(e, 'sword').itemId, FROST);
  assert.equal(slotOf(e, 'sword').grade, 0);
  assert.equal(slotOf(e, 'sword').sockets.gems.length, 0);
  assert.equal(ensureWorkshopState(e.state).slotAffixes.sword, undefined);
  assert.equal(e.state.player.craftEvo.slotForks.sword, undefined);
  assert.equal(e.state.player.flameTrib.thunderTemperedSlots.sword, undefined);
  assert.equal(slotOf(e, 'sword').choices.find((c) => c.itemId === SWORD).gradeNameVi, 'Địa Phẩm');

  const reloaded = SimEngine.fromSnapshot(e.serialize());
  run(reloaded, `equip:${SWORD}`);
  assert.equal(slotOf(reloaded, 'sword').grade, 3);
  assert.deepEqual(slotOf(reloaded, 'sword').sockets.gems.map((gem) => gem.itemId), [39, 40]);
  assert.equal(reloaded.state.player.craftEvo.slotUses.sword, 12);
  assert.equal(computeCombatBreakdown(reloaded.state).total, refined);
});

test('an old save with an empty but refined slot hands those values to the ordinary piece', () => {
  const e = newGame();
  give(e, SWORD, FROST);
  run(e, `equip:${SWORD}`);
  run(e, 'unequip:sword');
  delete e.state.player.gearMemory;
  e.state.player.artifacts = { natalSlot: 'sword', grades: { sword: 2 } };

  run(e, `equip:${FROST}`);
  assert.equal(slotOf(e, 'sword').grade, 0);
  assert.equal(slotOf(e, 'sword').isNatal, false);
  run(e, `equip:${SWORD}`);
  assert.equal(slotOf(e, 'sword').grade, 2);
  assert.equal(slotOf(e, 'sword').isNatal, true);
});

test('an old save keeps the values of the piece it is wearing', () => {
  const e = newGame();
  give(e, SWORD);
  run(e, `equip:${SWORD}`);
  delete e.state.player.gearMemory;
  e.state.player.artifacts = { natalSlot: 'sword', grades: { sword: 2 } };
  assert.equal(slotOf(e, 'sword').grade, 2);
  assert.equal(natalItemId(e.state), SWORD);
});

test('the bond follows the treasure and gives nothing from the bag', () => {
  const e = newGame();
  give(e, SWORD, FROST);
  assert.equal(equipmentOf(e).natal.itemId, null);
  run(e, `equip:${SWORD}`);
  assert.deepEqual(equipmentOf(e).natal.choices.map((c) => [c.itemId, c.lossVi]), [[SWORD, '']]);
  run(e, 'artifact:bond:sword');
  ensureWorkshopState(e.state).natalSpiritLevel = 3;
  assert.equal(equipmentOf(e).natal.spiritCombat, 9);

  run(e, `equip:${FROST}`);
  const { natal } = equipmentOf(e);
  assert.deepEqual([natal.itemId, natal.worn, natal.spiritCombat], [SWORD, false, 0]);
  assert.equal(slotOf(e, 'sword').isNatal, false);
});

test('changing the bonded treasure costs spirit levels, heart demon and foundation', () => {
  const e = newGame();
  give(e, SWORD, FROST);
  run(e, `equip:${SWORD}`);
  run(e, 'artifact:bond:sword');
  const c = e.state.cultivation;
  Object.assign(c, { heartDemon: 5, foundation: 80, spiritQi: 30 });
  ensureWorkshopState(e.state).natalSpiritLevel = 3;

  run(e, `equip:${FROST}`);
  assert.equal(rebondCostVi(e.state, 'sword'), 'Khí Linh 3 → 1, tâm ma +12, căn cơ -5');
  const res = run(e, 'artifact:bond:sword');
  assert.match(res.message, /phản phệ/);
  assert.deepEqual([c.heartDemon, c.foundation, c.spiritQi], [17, 75, 15]);
  assert.equal(ensureWorkshopState(e.state).natalSpiritLevel, 1);
  assert.equal(natalItemId(e.state), FROST);

  run(e, `equip:${SWORD}`);
  assert.equal(slotOf(e, 'sword').isNatal, false, 'the old bond is gone for good');
});

test('a piece waiting for its thunder tribulation cannot be taken off or swapped', () => {
  const e = newGame();
  give(e, SWORD, FROST);
  run(e, `equip:${SWORD}`);
  e.state.player.flameTrib = { pendingArtifactTrib: { slotKey: 'sword', slotLabelVi: 'Kiếm' } };
  for (const command of ['unequip:sword', `equip:${FROST}`]) {
    const res = e.executeCommand('self.inventory', command);
    assert.equal(res.ok, false);
    assert.match(res.message, /lôi kiếp/);
  }
  assert.equal(e.state.player.equipment.sword, SWORD);
  assert.equal(e.state.bag[e.state.player.currentCityId][FROST], 1);
});

test('a pack horse carries more but does not shorten the road', () => {
  const e = newGame();
  give(e, 7, 66);
  run(e, 'equip:7');
  assert.deepEqual([hasSwiftMount(e.state), personalCarryCapacity(e.state)], [true, 55]);
  run(e, 'equip:66');
  assert.deepEqual([hasSwiftMount(e.state), personalCarryCapacity(e.state)], [false, 80]);
  give(e, 9, 67);
  run(e, 'equip:9');
  run(e, 'equip:67');
  assert.equal(wornGearStat(e.state, 'delvePct'), 28);
});

test('method slots open with the realm and swap from the equipment screen', () => {
  const e = newGame();
  const slots = () => equipmentOf(e).methods.slots;
  assert.deepEqual(slots().map((s) => s.lockedVi), [null, 'Luyện Khí mở', 'Trúc Cơ mở', 'Kim Đan mở', 'Nguyên Anh mở']);
  e.state.cultivation.realmTier = 1;
  learnCultivationMethod(e.state, 'crimson_flame_alchemy', 'test');
  assert.equal(slots()[0].method.code, 'crimson_flame_alchemy');
  assert.equal(slots()[1].lockedVi, null);
  run(e, slots()[0].method.command.id);
  assert.equal(slots()[0].method, null);
  assert.equal(slots()[1].choices.length, 0, 'the main slot is filled first');
  run(e, slots()[0].choices[0].command.id);
  assert.equal(slots()[0].method.code, 'crimson_flame_alchemy');
});

test('nothing put into gear passes into the next life', () => {
  const e = newGame();
  give(e, SWORD);
  run(e, `equip:${SWORD}`);
  run(e, 'artifact:bond:sword');
  e.state.player.sockets.sword = [39];
  run(e, 'unequip:sword');
  triggerLifeEnd(e.state, { cause: 'old_age', causeVi: 'Thọ nguyên đã tận' });
  assert.equal(confirmReincarnation(e.state, { boonCodes: [] }).ok, true);
  give(e, SWORD);
  run(e, `equip:${SWORD}`);
  assert.deepEqual([slotOf(e, 'sword').isNatal, slotOf(e, 'sword').sockets.gems.length], [false, 0]);
});
