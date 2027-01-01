import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCampaignState } from '../src/core/state.js';
import {
  ARTIFACT_GRADES,
  ABODE_WARD_TALISMANS,
  ensureArtifactState,
  ensureAbodeWardState,
  bondNatalArtifact,
  refineArtifactSlot,
  computeArtifactBonuses,
  installAbodeWard,
  getActiveAbodeWard,
  previewArtifactCommand,
  executeArtifactCommand,
  previewAbodeWardCommand,
  executeAbodeWardCommand,
  renderArtifactSection,
  renderAbodeWardSection,
} from '../src/modules/artifact-abode-wards.js';

const BANNED_TOKEN = new RegExp(`\\b${['n', 'a', 'n'].join('')}\\b`, 'i');
const SRC_URL = new URL('../src/modules/artifact-abode-wards.js', import.meta.url);

function newState({ qi = 200, liquid = 10000, realmTier = 3 } = {}) {
  const state = createCampaignState({ campaignId: 'aw_test', seed: 7, startCityId: 1 });
  state.cultivation.spiritQi = qi;
  state.cultivation.realmTier = realmTier;
  state.ledger.liquid = liquid;
  state.bag = { 1: {} };
  return state;
}

function city(state) {
  return state.player.currentCityId;
}

function give(state, itemId, qty) {
  const bag = state.bag[city(state)] ??= {};
  bag[itemId] = (bag[itemId] ?? 0) + qty;
}

function qty(state, itemId) {
  return state.bag[city(state)]?.[itemId] ?? 0;
}

function joinGuilds(state) {
  state.guilds.memberships.forger_guild = { rank: 1, xp: 0, joinedDay: 0 };
  state.guilds.memberships.formation_guild = { rank: 1, xp: 0, joinedDay: 0 };
}

function foundAbode(state) {
  state.abode.founded = true;
  state.abode.cityId = city(state);
}

function assertSimError(fn, code) {
  assert.throws(fn, (err) => {
    assert.equal(err.code, code, `expected ${code}, got ${err.code}: ${err.message}`);
    return true;
  });
}

// ---------- data shape ----------

test('ARTIFACT_GRADES matches the six-grade spec exactly', () => {
  assert.equal(ARTIFACT_GRADES.length, 6);
  assert.deepEqual(ARTIFACT_GRADES.map((g) => g.grade), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(ARTIFACT_GRADES.map((g) => g.code), ['mortal', 'yellow', 'mystic', 'earth', 'heaven', 'immortal']);
  assert.deepEqual(ARTIFACT_GRADES.map((g) => g.combat), [0, 6, 14, 24, 38, 56]);
  assert.deepEqual(ARTIFACT_GRADES.map((g) => g.carry), [0, 0, 5, 10, 18, 28]);
  assert.deepEqual(ARTIFACT_GRADES.map((g) => g.extraSocket), [0, 0, 0, 1, 1, 1]);
  assert.deepEqual(ARTIFACT_GRADES.map((g) => g.fee), [0, 120, 260, 480, 820, 1400]);
  assert.deepEqual(ARTIFACT_GRADES.map((g) => g.qiCost), [0, 10, 20, 35, 50, 70]);
  assert.deepEqual(ARTIFACT_GRADES.map((g) => g.minRealmTier), [0, 0, 1, 2, 3, 4]);
  assert.deepEqual(ARTIFACT_GRADES[0].reqMaterials, []);
  assert.deepEqual(ARTIFACT_GRADES[1].reqMaterials, [{ itemIds: [46, 13], qty: 2 }]);
  assert.deepEqual(ARTIFACT_GRADES[3].reqMaterials, [{ itemIds: [53, 44, 15], qty: 1 }, { itemIds: [54, 35, 14], qty: 1 }]);
  assert.deepEqual(ARTIFACT_GRADES[4].reqMaterials, [{ itemIds: [55, 36, 19], qty: 1 }, { itemIds: [44, 9], qty: 1 }]);
  assert.deepEqual(ARTIFACT_GRADES[5].reqMaterials, [{ itemIds: [55, 36, 19], qty: 2 }, { itemIds: [44, 9], qty: 2 }]);
  assert.equal(ARTIFACT_GRADES[1].nameVi, 'Linh Khí');
  assert.equal(ARTIFACT_GRADES[4].nameVi, 'Thiên Phẩm');
  assert.equal(ARTIFACT_GRADES[5].nameVi, 'Tiên Khí');
});

test('ABODE_WARD_TALISMANS covers item ids 39-43 with spec values', () => {
  assert.deepEqual(Object.keys(ABODE_WARD_TALISMANS).map(Number).sort(), [39, 40, 41, 42, 43]);
  const t40 = ABODE_WARD_TALISMANS[40];
  assert.equal(t40.code, 'thunder_aegis_ward');
  assert.equal(t40.ambushReductionPct, 75);
  assert.equal(t40.daoHeartBonus, 6);
  assert.equal(ABODE_WARD_TALISMANS[42].smuggleRiskReductionPct, 10);
  assert.equal(ABODE_WARD_TALISMANS[42].herbMultBonus, 0.35);
  assert.equal(ABODE_WARD_TALISMANS[43].expMultBonus, 0.45);
  for (const def of Object.values(ABODE_WARD_TALISMANS)) {
    assert.equal(def.durationDays, 30);
    assert.ok(def.descVi.length > 10);
    assert.equal(def.itemId, Number(Object.keys(ABODE_WARD_TALISMANS).find((k) => ABODE_WARD_TALISMANS[k] === def)));
  }
});

// ---------- ensure helpers ----------

test('ensureArtifactState initializes and repairs corrupted data', () => {
  const state = newState();
  const a = ensureArtifactState(state);
  assert.deepEqual(a, { natalSlot: null, grades: { sword: 0, armor: 0, mount: 0, incense: 0, pearl: 0, ring: 0, belt: 0 } });
  state.player.artifacts = { natalSlot: 'bogus', grades: { sword: 99, armor: -3, mount: 'x' } };
  const fixed = ensureArtifactState(state);
  assert.equal(fixed.natalSlot, null);
  assert.equal(fixed.grades.sword, 5);
  assert.equal(fixed.grades.armor, 0);
  assert.equal(fixed.grades.mount, 0);
  assert.equal(fixed.grades.belt, 0);
});

test('ensureAbodeWardState only acts when abode exists', () => {
  const state = newState();
  assert.deepEqual(ensureAbodeWardState(state), { itemId: null, code: '', nameVi: '', expiresDay: 0 });
  assert.deepEqual(state.abode.talismanWard, { itemId: null, code: '', nameVi: '', expiresDay: 0 });
  delete state.abode;
  assert.equal(ensureAbodeWardState(state), null);
  assert.equal(state.abode, undefined);
});

// ---------- natal bonding ----------

test('bondNatalArtifact spends 15 qi and grants +4 combat at grade 0', () => {
  const state = newState({ qi: 20 });
  state.player.equipment.sword = 16;
  const before = state.ledger.liquid;
  const res = bondNatalArtifact(state, 'sword');
  assert.equal(res.daysAdvanced, 0);
  assert.match(res.message, /bản mệnh/);
  assert.equal(state.cultivation.spiritQi, 5);
  assert.equal(state.ledger.liquid, before);
  assert.equal(state.player.artifacts.natalSlot, 'sword');
  const b = computeArtifactBonuses(state);
  assert.equal(b.combatBonus, 4);
  assert.equal(b.natalBonusCombat, 4);
  assert.equal(b.natalSlot, 'sword');
  assert.ok(state.chronicle.at(-1).title.includes('bản mệnh'));
});

test('bondNatalArtifact falls back to 80 linh thạch when qi is short', () => {
  const state = newState({ qi: 14 });
  state.player.equipment.armor = 6;
  const before = state.ledger.liquid;
  bondNatalArtifact(state, 'armor');
  assert.equal(state.cultivation.spiritQi, 14);
  assert.equal(state.ledger.liquid, before - 80);
  assert.equal(state.ledger.entries.at(-1).journalCode, 'ARTIFACT.BOND');
});

test('bondNatalArtifact errors: invalid slot, empty slot, already natal, broke', () => {
  const state = newState({ qi: 0, liquid: 50 });
  assertSimError(() => bondNatalArtifact(state, 'hat'), 'artifact.slot');
  assertSimError(() => bondNatalArtifact(state, ''), 'artifact.slot');
  assertSimError(() => bondNatalArtifact(state, 'sword'), 'artifact.not_equipped');
  state.player.equipment.sword = 16;
  assertSimError(() => bondNatalArtifact(state, 'sword'), 'ledger.insufficient');
  assert.equal(ensureArtifactState(state).natalSlot, null);
  state.ledger.liquid = 500;
  bondNatalArtifact(state, 'sword');
  assertSimError(() => bondNatalArtifact(state, 'sword'), 'artifact.already_natal');
});

test('rebinding natal moves the bonus to the new slot', () => {
  const state = newState();
  state.player.equipment.sword = 16;
  state.player.equipment.armor = 6;
  bondNatalArtifact(state, 'sword');
  bondNatalArtifact(state, 'armor');
  assert.equal(state.player.artifacts.natalSlot, 'armor');
  assert.equal(computeArtifactBonuses(state).combatBonus, 4);
});

// ---------- refinement ----------

test('4-step refinement with beast-part materials reaches heaven grade', () => {
  const state = newState();
  joinGuilds(state);
  state.player.equipment.sword = 16;
  for (const [id, n] of [[46, 2], [52, 1], [48, 1], [53, 1], [54, 1], [55, 1], [44, 1]]) give(state, id, n);
  const liquid0 = state.ledger.liquid;
  const qi0 = state.cultivation.spiritQi;
  const results = [1, 2, 3, 4].map(() => refineArtifactSlot(state, 'sword'));
  assert.deepEqual(results.map((r) => r.grade), [1, 2, 3, 4]);
  assert.deepEqual(results.map((r) => r.gradeNameVi), ['Linh Khí', 'Huyền Phẩm', 'Địa Phẩm', 'Thiên Phẩm']);
  assert.ok(results.every((r) => r.daysAdvanced === 1));
  assert.equal(state.ledger.liquid, liquid0 - (120 + 260 + 480 + 820));
  assert.equal(state.cultivation.spiritQi, qi0 - (10 + 20 + 35 + 50));
  for (const id of [46, 52, 48, 53, 54, 55, 44]) assert.equal(qty(state, id), 0, `item ${id} consumed`);
  assert.equal(state.guilds.memberships.forger_guild.xp, 30 + 40 + 50 + 60);
  const refineEntries = state.ledger.entries.filter((e) => e.journalCode === 'ARTIFACT.REFINE');
  assert.equal(refineEntries.length, 4);
  const kiep = state.chronicle.filter((c) => c.narrative.includes('Độ Khí Kiếp thành công!'));
  assert.equal(kiep.length, 2, 'only grades 3 and 4 mention the tribulation');
  assert.ok(results[2].message.includes('Độ Khí Kiếp thành công!'));
  assert.ok(!results[1].message.includes('Độ Khí Kiếp'));
  const b = computeArtifactBonuses(state);
  assert.equal(b.combatBonus, 38);
  assert.equal(b.carryBonus, 18);
  assert.equal(b.extraSocketsBySlot.sword, 1);
  // Tiên Khí (grade 5) needs realm tier 4; this cultivator is tier 3.
  assertSimError(() => refineArtifactSlot(state, 'sword'), 'artifact.realm_short');
  state.player.artifacts.grades.sword = 5;
  assertSimError(() => refineArtifactSlot(state, 'sword'), 'artifact.max_grade');
});

test('refinement falls back to mineral ids when beast parts are missing', () => {
  const state = newState();
  state.player.equipment.ring = 37;
  for (const [id, n] of [[13, 2], [14, 1], [15, 1], [15, 1], [35, 1], [36, 1], [9, 1]]) give(state, id, n);
  // Grade 1 needs 2 of [46, 13]: only 13 available.
  refineArtifactSlot(state, 'ring');
  assert.equal(qty(state, 13), 0);
  // Grade 2: [52,14] -> 14, [48,15] -> 15.
  refineArtifactSlot(state, 'ring');
  assert.equal(qty(state, 14), 0);
  assert.equal(qty(state, 15), 1);
  // Grade 3: [53,44,15] -> 15, [54,35,14] -> 35.
  refineArtifactSlot(state, 'ring');
  assert.equal(qty(state, 15), 0);
  assert.equal(qty(state, 35), 0);
  // Grade 4: [55,36,19] -> 36, [44,9] -> 9.
  const r = refineArtifactSlot(state, 'ring');
  assert.equal(r.grade, 4);
  assert.equal(qty(state, 36), 0);
  assert.equal(qty(state, 9), 0);
});

test('first listed itemId with enough qty wins; partial stacks are skipped', () => {
  const state = newState();
  state.player.equipment.sword = 16;
  give(state, 46, 1); // not enough of preferred beast part
  give(state, 13, 3);
  refineArtifactSlot(state, 'sword');
  assert.equal(qty(state, 46), 1);
  assert.equal(qty(state, 13), 1);
  const state2 = newState();
  state2.player.equipment.sword = 16;
  give(state2, 46, 2);
  give(state2, 13, 2);
  refineArtifactSlot(state2, 'sword');
  assert.equal(qty(state2, 46), 0);
  assert.equal(qty(state2, 13), 2);
});

test('bag keyed by string ids is honored', () => {
  const state = newState();
  state.player.equipment.sword = 16;
  state.bag[city(state)] = { '13': 2 };
  refineArtifactSlot(state, 'sword');
  assert.equal(qty(state, 13), 0);
  assert.equal(state.bag[city(state)]['13'], undefined);
});

test('grade 3 and 4 grant extra sockets; natal scales refinement by 30%', () => {
  const state = newState();
  state.player.equipment.sword = 16;
  state.player.equipment.armor = 6;
  ensureArtifactState(state);
  state.player.artifacts.grades.sword = 3;
  state.player.artifacts.grades.armor = 4;
  let b = computeArtifactBonuses(state);
  assert.equal(b.combatBonus, 24 + 38);
  assert.equal(b.carryBonus, 10 + 18);
  assert.deepEqual([b.extraSocketsBySlot.sword, b.extraSocketsBySlot.armor, b.extraSocketsBySlot.mount], [1, 1, 0]);
  bondNatalArtifact(state, 'armor');
  b = computeArtifactBonuses(state);
  assert.equal(b.combatBonus, 24 + Math.round(38 * 1.3));
  assert.equal(b.carryBonus, 10 + Math.round(18 * 1.3));
  assert.equal(b.natalBonusCombat, Math.round(38 * 1.3) - 38);
  assert.ok(b.activeLabels.some((l) => l.includes('Bản mệnh')));
  state.player.artifacts.grades.armor = 2;
  b = computeArtifactBonuses(state);
  assert.equal(b.combatBonus, 24 + Math.round(14 * 1.3));
  assert.equal(b.carryBonus, 10 + Math.round(5 * 1.3));
});

test('unequipped slots contribute nothing, even if natal and refined', () => {
  const state = newState();
  state.player.equipment.sword = 16;
  ensureArtifactState(state).grades.sword = 4;
  bondNatalArtifact(state, 'sword');
  state.player.equipment.sword = null;
  const b = computeArtifactBonuses(state);
  assert.equal(b.combatBonus, 0);
  assert.equal(b.carryBonus, 0);
  assert.equal(b.natalSlot, null);
  assert.equal(b.natalBonusCombat, 0);
  assert.equal(b.extraSocketsBySlot.sword, 0);
  assert.deepEqual(b.activeLabels, []);
});

test('computeArtifactBonuses tolerates a missing equipment object', () => {
  const state = newState();
  delete state.player.equipment;
  const b = computeArtifactBonuses(state);
  assert.equal(b.combatBonus, 0);
  assert.equal(b.natalSlot, null);
});

test('refine errors leave state untouched', () => {
  const mk = (opts) => {
    const s = newState(opts);
    s.player.equipment.sword = 16;
    return s;
  };
  // empty slot
  const s0 = newState();
  assertSimError(() => refineArtifactSlot(s0, 'sword'), 'artifact.not_equipped');
  assertSimError(() => refineArtifactSlot(s0, 'nope'), 'artifact.slot');
  // realm short for grade 2
  const s1 = mk({ realmTier: 0 });
  ensureArtifactState(s1).grades.sword = 1;
  give(s1, 14, 1); give(s1, 15, 1);
  assertSimError(() => refineArtifactSlot(s1, 'sword'), 'artifact.realm_short');
  // qi short
  const s2 = mk({ qi: 9 });
  give(s2, 13, 2);
  assertSimError(() => refineArtifactSlot(s2, 'sword'), 'artifact.qi_short');
  assert.equal(qty(s2, 13), 2);
  // materials short
  const s3 = mk();
  give(s3, 13, 1);
  const snap3 = JSON.stringify({ l: s3.ledger, q: s3.cultivation.spiritQi, b: s3.bag });
  assertSimError(() => refineArtifactSlot(s3, 'sword'), 'artifact.materials_short');
  assert.equal(JSON.stringify({ l: s3.ledger, q: s3.cultivation.spiritQi, b: s3.bag }), snap3);
  assert.equal(s3.player.artifacts.grades.sword, 0);
  // fee short
  const s4 = mk({ liquid: 119 });
  give(s4, 13, 2);
  assertSimError(() => refineArtifactSlot(s4, 'sword'), 'artifact.fee_short');
  assert.equal(s4.cultivation.spiritQi, 200);
  assert.equal(qty(s4, 13), 2);
  assert.equal(s4.ledger.liquid, 119);
});

test('materials in another city bag do not count', () => {
  const state = newState();
  state.player.equipment.sword = 16;
  state.bag[999] = { 13: 5 };
  assertSimError(() => refineArtifactSlot(state, 'sword'), 'artifact.materials_short');
});

test('each requirement must be satisfied independently', () => {
  const state = newState();
  state.player.equipment.sword = 16;
  ensureArtifactState(state).grades.sword = 3;
  give(state, 44, 1); // satisfies only one of [55,36,19] or [44,9]
  assertSimError(() => refineArtifactSlot(state, 'sword'), 'artifact.materials_short');
  give(state, 19, 1);
  refineArtifactSlot(state, 'sword');
  assert.equal(qty(state, 19), 0);
  assert.equal(qty(state, 44), 0);
});

test('guild XP skipped gracefully when not a member', () => {
  const state = newState();
  state.player.equipment.sword = 16;
  give(state, 13, 2);
  const r = refineArtifactSlot(state, 'sword');
  assert.equal(r.grade, 1);
  assert.equal(state.guilds.memberships.forger_guild, undefined);
});

// ---------- abode wards ----------

test('installAbodeWard consumes talisman, sets expiry and awards XP', () => {
  const state = newState();
  joinGuilds(state);
  foundAbode(state);
  give(state, 40, 2);
  const day = state.clock.dayIndex;
  const res = installAbodeWard(state, 40);
  assert.equal(res.daysAdvanced, 0);
  assert.deepEqual(res.ward, { itemId: 40, code: 'thunder_aegis_ward', nameVi: 'Cửu Tiêu Lôi Giới Trận', expiresDay: day + 30 });
  assert.deepEqual(state.abode.talismanWard, res.ward);
  assert.equal(qty(state, 40), 1);
  assert.equal(state.guilds.memberships.formation_guild.xp, 18);
  assert.equal(state.guilds.memberships.forger_guild.xp, 12);
  assert.equal(state.chronicle.at(-1).title, 'Bố trận hộ sơn');
  const w = getActiveAbodeWard(state);
  assert.equal(w.active, true);
  assert.equal(w.daysLeft, 30);
  assert.equal(w.ambushReductionPct, 75);
  assert.equal(w.daoHeartBonus, 6);
  assert.equal(w.expMultBonus, 0.15);
});

test('ward expiry: active on expiresDay, inactive the day after', () => {
  const state = newState();
  foundAbode(state);
  give(state, 43, 1);
  installAbodeWard(state, '43');
  const exp = state.abode.talismanWard.expiresDay;
  state.clock.dayIndex = exp;
  assert.equal(getActiveAbodeWard(state).active, true);
  assert.equal(getActiveAbodeWard(state).daysLeft, 0);
  state.clock.dayIndex = exp + 1;
  const w = getActiveAbodeWard(state);
  assert.deepEqual(w, {
    active: false, itemId: null, code: '', nameVi: '', daysLeft: 0,
    expMultBonus: 0, herbMultBonus: 0, ambushReductionPct: 0, daoHeartBonus: 0, smuggleRiskReductionPct: 0,
  });
});

test('getActiveAbodeWard returns zeros without abode, ward, or with corrupt ward', () => {
  const state = newState();
  assert.equal(getActiveAbodeWard(state).active, false);
  foundAbode(state);
  assert.equal(getActiveAbodeWard(state).active, false);
  state.abode.talismanWard = { itemId: 999, code: 'x', nameVi: 'x', expiresDay: 1e9 };
  assert.equal(getActiveAbodeWard(state).active, false);
  state.abode.founded = false;
  state.abode.talismanWard = { itemId: 39, code: 'flame_slayer_ward', nameVi: '', expiresDay: 1e9 };
  assert.equal(getActiveAbodeWard(state).active, false);
  assert.equal(getActiveAbodeWard({}).active, false);
});

test('installing a new ward replaces the old one', () => {
  const state = newState();
  foundAbode(state);
  give(state, 39, 1);
  give(state, 42, 1);
  installAbodeWard(state, 39);
  installAbodeWard(state, 42);
  const w = getActiveAbodeWard(state);
  assert.equal(w.code, 'wind_veil_ward');
  assert.equal(w.herbMultBonus, 0.35);
  assert.equal(w.smuggleRiskReductionPct, 10);
});

test('installAbodeWard errors', () => {
  const state = newState();
  give(state, 41, 1);
  assertSimError(() => installAbodeWard(state, 41), 'abode_ward.no_abode');
  foundAbode(state);
  assertSimError(() => installAbodeWard(state, 17), 'abode_ward.invalid');
  assertSimError(() => installAbodeWard(state, 'abc'), 'abode_ward.invalid');
  assertSimError(() => installAbodeWard(state, 40), 'abode_ward.missing');
  assert.equal(qty(state, 41), 1);
});

// ---------- command routing ----------

test('artifact preview/execute route bond and refine', () => {
  const state = newState();
  state.player.equipment.sword = 16;
  give(state, 13, 2);
  assert.match(previewArtifactCommand(state, 'artifact:bond:sword'), /bản mệnh/);
  assert.match(previewArtifactCommand(state, 'artifact:refine:sword'), /Linh Khí/);
  assert.equal(executeArtifactCommand(state, 'artifact:bond:sword').daysAdvanced, 0);
  const r = executeArtifactCommand(state, 'artifact:refine:sword');
  assert.equal(r.grade, 1);
  state.player.artifacts.grades.sword = 4;
  assert.match(previewArtifactCommand(state, 'artifact:refine:sword'), /Tiên Khí/);
  state.player.artifacts.grades.sword = 5;
  assert.match(previewArtifactCommand(state, 'artifact:refine:sword'), /Tiên Khí viên mãn/);
  assertSimError(() => executeArtifactCommand(state, 'artifact:melt:sword'), 'artifact.command');
  assertSimError(() => executeArtifactCommand(state, 'equip:16'), 'artifact.command');
  assertSimError(() => previewArtifactCommand(state, 'artifact:bond:hat'), 'artifact.slot');
  assertSimError(() => previewArtifactCommand(state, null), 'artifact.command');
});

test('abode ward preview/execute route install', () => {
  const state = newState();
  foundAbode(state);
  give(state, 41, 1);
  assert.match(previewAbodeWardCommand(state, 'abode_ward:install:41'), /Huyền Vũ Hộ Sơn Trận/);
  const r = executeAbodeWardCommand(state, 'abode_ward:install:41');
  assert.equal(r.ward.itemId, 41);
  assertSimError(() => previewAbodeWardCommand(state, 'abode_ward:install:5'), 'abode_ward.invalid');
  assertSimError(() => executeAbodeWardCommand(state, 'abode_ward:remove:41'), 'abode_ward.command');
  assertSimError(() => executeAbodeWardCommand(state, ''), 'abode_ward.command');
});

// ---------- rendering ----------

test('renderArtifactSection emits canonical table with commands per equipped slot', () => {
  const state = newState();
  assert.equal(renderArtifactSection(state).rows.length, 0);
  assert.equal(renderArtifactSection(state).isHiddenWhenEmpty, true);
  state.player.equipment.sword = 16;
  const sec = renderArtifactSection(state);
  assert.equal(sec.heading, 'Bản Mệnh Pháp Bảo & Tế Luyện');
  assert.deepEqual(sec.columns, ['Trang bị', 'Phẩm giai', 'Bản mệnh', 'Tế luyện']);
  assert.equal(sec.rows.length, 1);
  const sword = sec.rows[0];
  assert.equal(sword.cells.length, 4);
  assert.deepEqual(sword.commands.map((c) => c.id), ['artifact:bond:sword', 'artifact:refine:sword']);
  assert.equal(sword.isMuted, false);
  bondNatalArtifact(state, 'sword');
  state.player.artifacts.grades.sword = 5;
  const after = renderArtifactSection(state).rows[0];
  assert.deepEqual(after.commands, []);
  assert.equal(after.cells[2], 'Bản mệnh');
  assert.equal(after.cells[3], 'Viên mãn');
  assert.equal(after.rarityHint, 'legendary');
});

test('renderAbodeWardSection lists carried talismans and the active ward', () => {
  const state = newState();
  give(state, 39, 1);
  let sec = renderAbodeWardSection(state);
  assert.equal(sec.heading, 'Phù Trận Hộ Sơn Động Phủ');
  assert.deepEqual(sec.columns, ['Trận nhãn', 'Hiệu lực', 'Thời hạn', 'Bố trận']);
  assert.equal(sec.isHiddenWhenEmpty, true);
  assert.equal(sec.rows.length, 0, 'hidden until an abode is founded');
  foundAbode(state);
  give(state, 43, 2);
  sec = renderAbodeWardSection(state);
  assert.deepEqual(sec.rows.flatMap((r) => r.commands.map((c) => c.id)), ['abode_ward:install:39', 'abode_ward:install:43']);
  installAbodeWard(state, 39);
  sec = renderAbodeWardSection(state);
  assert.equal(sec.rows[0].cells[0], 'Ly Hỏa Tru Ma Trận');
  assert.match(sec.rows[0].cells[2], /Còn 30 ngày/);
  assert.deepEqual(sec.rows.flatMap((r) => r.commands.map((c) => c.id)), ['abode_ward:install:43']);
  const empty = newState();
  const emptySec = renderAbodeWardSection(empty);
  assert.equal(emptySec.rows.length, 0);
  assert.equal(emptySec.isHiddenWhenEmpty, true);
});

// ---------- source hygiene ----------

test('module source stays web-pure and follows wording rules', () => {
  const src = readFileSync(SRC_URL, 'utf8');
  assert.ok(!/from\s+['"]node:/.test(src), 'no node: imports');
  assert.ok(!/\bprocess\b|\bBuffer\b/.test(src), 'no process/Buffer');
  assert.ok(!BANNED_TOKEN.test(src), 'no banned substring');
  assert.ok(!/\bquan\b/i.test(src), 'currency is linh thạch');
  assert.ok(src.includes('linh thạch'));
});

test('rendered output contains no banned token and no "quan" currency', () => {
  const state = newState({ qi: 0 });
  foundAbode(state);
  for (const slot of ['sword', 'armor', 'mount', 'incense', 'pearl', 'ring', 'belt']) state.player.equipment[slot] = 1;
  for (const id of [39, 40, 41, 42, 43]) give(state, id, 1);
  installAbodeWard(state, 40);
  const blob = JSON.stringify([renderArtifactSection(state), renderAbodeWardSection(state), computeArtifactBonuses(state), getActiveAbodeWard(state)]);
  assert.ok(!BANNED_TOKEN.test(blob));
  assert.ok(!/\bquan\b/i.test(blob));
});
