import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { ensureArtifactState } from '../src/modules/artifact-abode-wards.js';
import { afterGearRemoved, discardGearCopies, gearSaleQuote, reconcileGearCopies, registerForgedGear } from '../src/modules/equipment.js';
import { getStowedRecords, hasUpgradedStowedGear } from '../src/modules/gear-memory.js';
import {
  computeProvenanceBonuses, ensureSlotProvenance, formatProvenanceBrief, getLegendTier, getSlotProvenance,
  getWeaponResaleMultiplier, inscribeWeaponName, recordGearDeed, registerCraftedProvenance, renderWeaponLegendsSection,
} from '../src/modules/gear-provenance.js';
import * as sockets from '../src/modules/talisman-socketing.js';

const SWORD = 16;

function newGame(id = 'provenance') {
  return SimEngine.createNew({ campaignId: id, scenarioCode: '184', seed: 11 });
}

const cityOf = (e) => e.state.player.currentCityId;

function give(e, itemId, qty = 1) {
  const bag = (e.state.bag[cityOf(e)] ??= {});
  bag[itemId] = (bag[itemId] ?? 0) + qty;
}

function take(e, itemId, qty = 1) {
  const bag = e.state.bag[cityOf(e)];
  const next = (bag[itemId] ?? 0) - qty;
  if (next <= 0) delete bag[itemId];
  else bag[itemId] = next;
  return Math.max(0, next);
}

function run(e, command) {
  const res = e.executeCommand('self.inventory', command);
  assert.equal(res.ok, true, res.message);
  return res;
}

const slotOf = (e, key) => e.getScreen('self.inventory').equipment.slots.find((slot) => slot.key === key);

test('P0: salvaging or selling the last copy wipes its stowed upgrades and provenance', () => {
  const e = newGame('p0');
  give(e, SWORD);
  run(e, `equip:${SWORD}`);
  const original = getSlotProvenance(e.state, 'sword');
  assert.ok(original?.instanceId);
  ensureArtifactState(e.state).grades.sword = 3;
  give(e, 39);
  sockets.socketItemIntoSlot(e.state, 'sword', 39);
  run(e, 'unequip:sword');
  assert.equal(hasUpgradedStowedGear(e.state, SWORD), true);

  const remaining = take(e, SWORD);
  discardGearCopies(e.state, SWORD, remaining);
  assert.deepEqual(getStowedRecords(e.state, SWORD), []);
  assert.equal(e.state.player.gearMemory.items[SWORD], undefined);

  give(e, SWORD);
  run(e, `equip:${SWORD}`);
  assert.equal(slotOf(e, 'sword').grade, 0);
  assert.equal(slotOf(e, 'sword').sockets.gems.length, 0);
  const fresh = getSlotProvenance(e.state, 'sword');
  assert.notEqual(fresh.instanceId, original.instanceId);
  assert.equal(fresh.fameScore, 0);
});

test('two copies of the same sword keep their own upgrades', () => {
  const e = newGame('two-copies');
  give(e, SWORD, 2);
  run(e, `equip:${SWORD}`);
  const a = getSlotProvenance(e.state, 'sword').instanceId;
  ensureArtifactState(e.state).grades.sword = 2;
  run(e, 'unequip:sword');

  // Wear the other, fresh copy without popping the upgraded one.
  take(e, SWORD);
  e.state.player.equipment.sword = SWORD;
  const b = ensureSlotProvenance(e.state, 'sword', SWORD).instanceId;
  assert.notEqual(a, b);
  assert.equal(slotOf(e, 'sword').grade, 0);
  run(e, 'unequip:sword');
  assert.equal(getStowedRecords(e.state, SWORD).length, 2);

  run(e, `equip:${SWORD}`);
  assert.equal(getSlotProvenance(e.state, 'sword').instanceId, b);
  assert.equal(slotOf(e, 'sword').grade, 0, 'fresh copy must not inherit the upgraded grade');
  run(e, 'unequip:sword');

  // Sell one copy: the plain one goes first.
  const remaining = take(e, SWORD);
  discardGearCopies(e.state, SWORD, remaining, { preferFresh: true });
  assert.equal(getStowedRecords(e.state, SWORD).length, 1);
  run(e, `equip:${SWORD}`);
  assert.equal(getSlotProvenance(e.state, 'sword').instanceId, a);
  assert.equal(slotOf(e, 'sword').grade, 2);
});

test('old single-record gear memory still restores', () => {
  const e = newGame('legacy');
  give(e, SWORD);
  e.state.player.gearMemory = { natalItemId: null, items: { [SWORD]: { grade: 2 } } };
  run(e, `equip:${SWORD}`);
  assert.equal(slotOf(e, 'sword').grade, 2);
  assert.ok(getSlotProvenance(e.state, 'sword'));
});

test('crafted master seal, LOT code, deeds, tier crossings, hall, bonuses, resale and inscription', () => {
  const e = newGame('crafted');
  const state = e.state;
  const record = registerCraftedProvenance(state, { itemId: SWORD, qualityCode: 'masterwork', forgeTier: 3, makerName: 'Lâm Phong', initialGrade: 2 });
  assert.equal(record.masterSeal, true);
  assert.match(record.masterSealLabel, /Lâm Phong · Tông Sư Ấn/);
  assert.match(record.lotCode, /^KHI-N\d+T\d{2}-C\d+-\d{4}$/);
  assert.equal(record.fameScore, 55);
  assert.equal(record.qualityNameVi, 'Tuyệt Phẩm');
  assert.equal(record.history[0].kind, 'forged');
  assert.equal(state.player.gearProvenance.legends[0].status, 'bag');
  assert.equal(getWeaponResaleMultiplier(state, SWORD), Math.round((1 + 0.2 + 0.15 + 0.24) * 100) / 100);

  give(e, SWORD);
  run(e, `equip:${SWORD}`);
  assert.equal(getSlotProvenance(state, 'sword').instanceId, record.instanceId);
  assert.equal(slotOf(e, 'sword').grade, 2);
  assert.equal(state.player.gearProvenance.legends[0].status, 'equipped');

  const fame0 = state.player.fame;
  const r1 = recordGearDeed(state, 'sword', { kind: 'kill', summary: 'Trảm yêu', fameDelta: 10, killDelta: 1, battleDelta: 1, opponentName: 'Hắc Lang' });
  assert.equal(r1.crossedTier, true);
  assert.equal(r1.newTier, 2);
  assert.equal(state.player.fame, fame0 + 15);
  assert.match(state.chronicle.at(-1).title, /Lưu Danh Châu Lục/);
  const r2 = recordGearDeed(state, 'sword', { kind: 'kill', summary: 'Trảm giao long', fameDelta: 40, killDelta: 1 });
  assert.equal(r2.newTier, 3);
  assert.equal(state.player.fame, fame0 + 50);
  assert.match(state.chronicle.at(-1).title, /Thiên Hạ Thần Binh/);
  assert.equal(getLegendTier(r2.record.fameScore).nameVi, 'Thiên Hạ Thần Binh');
  assert.equal(r2.record.killCount, 2);

  for (let i = 0; i < 20; i += 1) recordGearDeed(state, 'sword', { kind: 'battle', summary: `Trận ${i}`, battleDelta: 1 });
  assert.equal(r2.record.history.length, 12);
  assert.equal(r2.record.history[0].kind, 'forged');

  const bonuses = computeProvenanceBonuses(state);
  assert.equal(bonuses.combat, 10 + 3);
  assert.equal(bonuses.renownedCount, 1);
  assert.equal(bonuses.masterSealedCount, 1);

  assert.equal(inscribeWeaponName(state, 'sword', 'a').ok, false);
  assert.equal(inscribeWeaponName(state, 'armor', 'Thiết Bích').ok, false);
  const named = inscribeWeaponName(state, 'sword', '  Trảm   Long <b> ');
  assert.equal(named.ok, true);
  assert.equal(getSlotProvenance(state, 'sword').customName, 'Trảm Long b');
  assert.match(formatProvenanceBrief(getSlotProvenance(state, 'sword')), /Trảm Long b.*LOT KHI-/);

  const section = renderWeaponLegendsSection(state);
  assert.equal(section.heading, 'Thần Binh Phổ · Vũ Khí Lưu Danh');
  assert.equal(section.rows.length, 1);
  assert.doesNotMatch(JSON.stringify(section), /\bquan\b/i);

  run(e, 'unequip:sword');
  assert.equal(state.player.gearProvenance.legends[0].status, 'bag');
  assert.deepEqual(computeProvenanceBonuses(state), { combat: 0, daoHeart: 0, maxQi: 0, renownedCount: 0, masterSealedCount: 0 });
  assert.equal(getWeaponResaleMultiplier(state, SWORD), 2.04);
  assert.equal(getWeaponResaleMultiplier(state, SWORD, { includeStowed: false }), 1);

  discardGearCopies(state, SWORD, take(e, SWORD));
  assert.equal(state.player.gearProvenance.legends[0].status, 'retired');
  assert.equal(renderWeaponLegendsSection(state).rows[0].isMuted, true);
});

test('crafted provenance in the bag is trimmed when copies leave', () => {
  const e = newGame('bag-queue');
  registerCraftedProvenance(e.state, { itemId: SWORD, qualityCode: 'fine' });
  registerCraftedProvenance(e.state, { itemId: SWORD, qualityCode: 'legendary' });
  give(e, SWORD, 2);
  const { droppedProvenance } = discardGearCopies(e.state, SWORD, take(e, SWORD));
  assert.equal(droppedProvenance.length, 1);
  assert.equal(droppedProvenance[0].qualityCode, 'fine');
  assert.equal(e.state.player.gearProvenance.bagQueue[SWORD].length, 1);
});

test('removal paths that skip discardGearCopies are reconciled before any upgrade can be restored', () => {
  const e = newGame('reconcile');
  give(e, SWORD);
  run(e, `equip:${SWORD}`);
  ensureArtifactState(e.state).grades.sword = 3;
  run(e, 'unequip:sword');

  // A copy parked in a warehouse still counts as owned.
  take(e, SWORD);
  e.state.warehouses ??= {};
  e.state.warehouses[cityOf(e)] = { rented: true, capacity: 200, items: { [SWORD]: 1 } };
  assert.deepEqual(reconcileGearCopies(e.state), []);
  assert.equal(getStowedRecords(e.state, SWORD).length, 1);

  // Sold from the warehouse without cleanup, then bought again: the next equipment read wipes the ghost.
  e.state.warehouses[cityOf(e)].items = {};
  e.getScreen('self.inventory');
  assert.deepEqual(getStowedRecords(e.state, SWORD), []);
  give(e, SWORD);
  run(e, `equip:${SWORD}`);
  assert.equal(slotOf(e, 'sword').grade, 0);
});

test('sale quote sells plain copies first and pays resale value only for upgraded ones', () => {
  const e = newGame('quote');
  give(e, SWORD, 2);
  run(e, `equip:${SWORD}`);
  ensureArtifactState(e.state).grades.sword = 2;
  run(e, 'unequip:sword');
  assert.equal(getWeaponResaleMultiplier(e.state, SWORD), 1.24);

  const one = gearSaleQuote(e.state, SWORD, 1, 100);
  assert.deepEqual([one.total, one.bonus, one.upgradedSold, one.warnVi], [100, 0, 0, '']);
  const both = gearSaleQuote(e.state, SWORD, 2, 100);
  assert.deepEqual([both.total, both.bonus, both.upgradedSold], [224, 24, 1]);
  assert.match(both.warnVi, /linh thạch/);
  assert.doesNotMatch(both.warnVi, /\bquan\b/i);
  assert.equal(gearSaleQuote(e.state, 1, 3, 10).total, 30, 'non-gear items sell at base price');
});

test('forge hook queues maker provenance and the removal hook trims it to owned copies', () => {
  const e = newGame('forge-hook');
  const state = e.state;
  state.player.workshop = { ...(state.player.workshop ?? {}), forgeTier: 3 };
  assert.deepEqual(registerForgedGear(state, 1, 2), [], 'non-gear output gets no provenance');
  give(e, SWORD, 2);
  const forged = registerForgedGear(state, SWORD, 2, { isMasterwork: true });
  assert.equal(forged.length, 2);
  assert.ok(forged.every((r) => r.masterSeal && r.qualityNameVi === 'Tuyệt Phẩm' && r.creatorId === 'player'));

  run(e, `equip:${SWORD}`);
  assert.equal(getSlotProvenance(state, 'sword').instanceId, forged[0].instanceId);

  take(e, SWORD);
  const { droppedProvenance } = afterGearRemoved(state, SWORD);
  assert.equal(droppedProvenance.length, 1);
  assert.equal(state.player.gearProvenance.bagQueue[SWORD], undefined);
  assert.equal(state.player.gearProvenance.legends.find((l) => l.instanceId === forged[1].instanceId).status, 'retired');
  assert.equal(getSlotProvenance(state, 'sword').instanceId, forged[0].instanceId, 'the worn copy keeps its provenance');
});

function socketState() {
  return {
    player: { currentCityId: 1, equipment: { sword: 16, armor: 6, mount: null, incense: null, pearl: null, ring: null, belt: null }, sockets: { sword: [39, 40], armor: [41, 43] } },
    cultivation: { daoPath: null, spiritQi: 20 }, bag: { 1: {} }, guilds: { memberships: {} }, chronicle: [], clock: { dayIndex: 3 },
  };
}

test('socket preview shows qi cost; unsocket preview and result warn about broken resonance', () => {
  const state = socketState();
  assert.match(sockets.previewSocketCommand(state, 'socket:sword:39'), /5 linh khí/);
  assert.match(sockets.previewSocketCommand(state, 'socket:sword:44'), /10 linh khí/);
  state.cultivation.spiritQi = 2;
  assert.match(sockets.previewSocketCommand(state, 'socket:sword:39'), /Chưa đủ 5 linh khí/);

  const preview = sockets.previewSocketCommand(state, 'unsocket:sword:0');
  assert.match(preview, /Xích Lôi Trảm Yêu Trận/);
  assert.match(preview, /Vạn Phù Quy Tông/);
  assert.match(preview, /dồn lên: Cửu Tiêu Lôi Phù/);
  assert.deepEqual(state.player.sockets.sword, [39, 40], 'preview must not change sockets');

  const result = sockets.executeSocketCommand(state, 'unsocket:sword:0');
  assert.match(result.message, /Vạn Phù Quy Tông/);
  assert.equal(result.brokeResonance, true);
  assert.deepEqual(state.player.sockets.sword, [40]);
  assert.doesNotMatch(sockets.previewSocketCommand(state, 'unsocket:armor:1'), /Vạn Phù Quy Tông/);
});
