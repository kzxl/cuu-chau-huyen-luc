import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  addWeaponScar, buildChronicleView, chronicleCombatDelta, deriveWeaponTitle, displayName, ensureChronicleFields,
  evaluateMilestones, MAX_WEAPON_SCARS, MAX_WEAPON_SMITHS, PROVENANCE_COMBAT_CAP, repairWeaponScar,
  temperScarsToThunder, WEAPON_MILESTONES,
} from '../src/modules/weapon-chronicle.js';
import {
  computeProvenanceBonuses, getRecordDisplayName, recordGearDeed,
  displayName as reexportedDisplayName, PROVENANCE_COMBAT_CAP as reexportedCap,
} from '../src/modules/gear-provenance.js';
import { gearUpgradeScore, isUpgradedGearRecord } from '../src/modules/gear-memory.js';

const SWORD = 16;

/** Minimal state with a sword worn and its provenance record in the slot. */
function wornState(record = {}) {
  return {
    player: {
      currentCityId: 1,
      fame: 0,
      equipment: { sword: SWORD, armor: null },
      gearProvenance: {
        seq: 1, bagQueue: {}, legends: [], npcWielded: [],
        slots: { sword: { instanceId: 'eq_1', itemId: SWORD, lotCode: 'KHI-N1T01-C1-0001', fameScore: 0, killCount: 0, battleCount: 0, legendTier: 0, history: [], ...record } },
      },
    },
    clock: { dayIndex: 7, day: 8, month: 1, year: 1 },
    chronicle: [],
  };
}

test('constants and catalog', () => {
  assert.equal(MAX_WEAPON_SCARS, 3);
  assert.equal(MAX_WEAPON_SMITHS, 5);
  assert.equal(PROVENANCE_COMBAT_CAP, 30);
  assert.equal(reexportedCap, 30);
  assert.equal(reexportedDisplayName, displayName);
  const expected = {
    first_blood: ['Sơ Ẩm Huyết', 10], hundred_battles: ['Bách Chiến', 20], demon_slayer: ['Trảm Yêu', 30],
    boss_bane: ['Diệt Vương', 40], thunder_forged: ['Độ Kiếp', 50], realm_witness: ['Đồng Độ', 35],
    last_stand: ['Hộ Chủ', 45], devourer: ['Thực Binh', 25], reforged_by: ['Tái Tạo', 15],
    crossed_life: ['Luân Hồi', 60], runeword_awakened: ['Trận Khai', 22],
  };
  assert.equal(Object.keys(WEAPON_MILESTONES).length, 11);
  for (const [code, [nameVi, priority]] of Object.entries(expected)) {
    assert.equal(WEAPON_MILESTONES[code].nameVi, nameVi, code);
    assert.equal(WEAPON_MILESTONES[code].priority, priority, code);
  }
  assert.ok(Object.isFrozen(WEAPON_MILESTONES));
});

test('ensureChronicleFields initializes without wiping existing fields', () => {
  const record = { instanceId: 'x', fameScore: 40, tally: { bossKills: 2 }, milestones: { boss_bane: 3, bogus: 1 }, lives: 1 };
  ensureChronicleFields(record);
  assert.equal(record.fameScore, 40);
  assert.equal(record.tally.bossKills, 2);
  assert.equal(record.tally.devoured, 0);
  assert.deepEqual(record.milestones, { boss_bane: 3 });
  assert.deepEqual(record.scars, []);
  assert.equal(record.thunderScars, 0);
  assert.deepEqual(record.smiths, []);
  assert.equal(record.kiUan, 0);
  assert.equal(record.lives, 1);
  assert.equal(record.dormantSpirit, null);
  assert.equal(ensureChronicleFields(null), null);
});

test('every milestone unlocks from its trigger and keeps its first unlock day', () => {
  const cases = [
    ['first_blood', { killCount: 1 }],
    ['hundred_battles', { battleCount: 100 }],
    ['demon_slayer', { tally: { eliteKills: 10 } }],
    ['boss_bane', { tally: { bossKills: 1 } }],
    ['thunder_forged', { tally: { tribs: 1 } }],
    ['realm_witness', { tally: { realms: 1 } }],
    ['last_stand', { tally: { nearDeath: 1 } }],
    ['devourer', { tally: { devoured: 1 } }],
    ['reforged_by', { tally: { repairs: 1 } }],
    ['crossed_life', { lives: 1 }],
    ['runeword_awakened', { tally: { runewords: 1 } }],
  ];
  for (const [code, fields] of cases) {
    const record = { ...fields };
    const unlocked = evaluateMilestones(record, 5);
    assert.deepEqual(unlocked, [{ code, nameVi: WEAPON_MILESTONES[code].nameVi }], code);
    assert.equal(record.milestones[code], 5);
    assert.deepEqual(evaluateMilestones(record, 9), [], `${code} unlocks once`);
    assert.equal(record.milestones[code], 5, `${code} keeps the first day`);
  }
  assert.deepEqual(evaluateMilestones({ battleCount: 99, tally: { eliteKills: 9 } }), []);
  assert.deepEqual(evaluateMilestones({ thunderScars: 1 }).map((m) => m.code), ['thunder_forged']);
});

test('deriveWeaponTitle follows milestone priority and grade prefixes', () => {
  // Follows the catalog priorities (devourer 25 outranks runeword_awakened 22).
  const order = ['crossed_life', 'thunder_forged', 'last_stand', 'boss_bane', 'realm_witness', 'demon_slayer',
    'devourer', 'runeword_awakened', 'hundred_battles', 'reforged_by', 'first_blood'];
  const milestones = Object.fromEntries(order.map((code) => [code, 1]));
  for (const code of order) {
    assert.equal(deriveWeaponTitle({ milestones }), WEAPON_MILESTONES[code].nameVi);
    delete milestones[code];
  }
  assert.equal(deriveWeaponTitle({}), '');
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((g) => deriveWeaponTitle({}, g)), ['', 'Linh', 'Huyền', 'Địa', 'Thiên', 'Tiên']);
  assert.equal(deriveWeaponTitle({ milestones: { thunder_forged: 2, first_blood: 1 } }, 2), 'Độ Kiếp Huyền');
});

test('displayName with and without customName', () => {
  const record = { itemId: SWORD, milestones: { boss_bane: 1 } };
  assert.equal(displayName(record, 3, 'Thanh Phong Kiếm'), 'Diệt Vương Địa Thanh Phong Kiếm');
  assert.equal(displayName({ ...record, customName: 'Trảm Long' }, 3, 'Thanh Phong Kiếm'), 'Diệt Vương Địa 「Trảm Long」');
  assert.equal(displayName({ itemNameVi: 'Thiết Kiếm' }), 'Thiết Kiếm');
  assert.equal(displayName({ itemId: 9 }), 'Vật phẩm #9');
  const named = getRecordDisplayName({ itemId: SWORD, customName: 'Trảm Long', milestones: { first_blood: 0 } }, 1);
  assert.equal(named, 'Sơ Ẩm Huyết Linh 「Trảm Long」');
  assert.doesNotMatch(getRecordDisplayName({ itemId: SWORD }, 0), /Vật phẩm/);
});

test('scars cap at 3, temper into Lôi Văn (-2 → +3) and combat delta follows', () => {
  const record = {};
  assert.equal(chronicleCombatDelta(record), 0);
  for (let i = 0; i < 5; i += 1) addWeaponScar(record, { day: i, cause: 'tribulation' });
  assert.equal(record.scars.length, MAX_WEAPON_SCARS);
  assert.deepEqual(record.scars[0], { day: 0, cause: 'tribulation' });
  assert.equal(chronicleCombatDelta(record), -6);

  assert.equal(temperScarsToThunder(record), 3);
  assert.deepEqual(record.scars, []);
  assert.equal(record.thunderScars, 3);
  assert.equal(chronicleCombatDelta(record), 9);
  addWeaponScar(record, { day: 9 });
  assert.equal(temperScarsToThunder(record), 0, 'Lôi Văn is already at the cap');
  assert.equal(record.thunderScars, 3);
  assert.equal(evaluateMilestones(record).some((m) => m.code === 'thunder_forged'), true);
});

test('repairWeaponScar mends one scar and caps the smith lineage at 5', () => {
  const record = {};
  assert.equal(repairWeaponScar(record, 'Âu Dã Tử'), false, 'nothing to mend');
  assert.equal(record.tally.repairs, 0);
  for (let i = 0; i < 7; i += 1) {
    addWeaponScar(record, { day: i });
    assert.equal(repairWeaponScar(record, `Tượng ${i}`), true);
  }
  assert.deepEqual(record.scars, []);
  assert.equal(record.tally.repairs, 7);
  assert.deepEqual(record.smiths, ['Tượng 2', 'Tượng 3', 'Tượng 4', 'Tượng 5', 'Tượng 6']);
  assert.deepEqual(evaluateMilestones(record, 3).map((m) => m.code), ['reforged_by']);
});

test('buildChronicleView is a compact DTO and never mutates the record', () => {
  const record = { itemNameVi: 'Thiết Kiếm', customName: 'Hàn Sương', killCount: 3, milestones: { first_blood: 1, boss_bane: 4 }, tally: { bossKills: 1 }, scars: [{ day: 2, cause: 'tribulation' }], kiUan: 80, lives: 0 };
  const snapshot = JSON.stringify(record);
  const view = buildChronicleView(record, 2);
  assert.equal(JSON.stringify(record), snapshot);
  assert.equal(view.titleVi, 'Diệt Vương Huyền');
  assert.equal(view.displayNameVi, 'Diệt Vương Huyền 「Hàn Sương」');
  assert.deepEqual(view.milestones.map((m) => m.code), ['first_blood', 'boss_bane']);
  assert.equal(view.tally.bossKills, 1);
  assert.equal(view.tally.devoured, 0);
  assert.deepEqual(view.scars, [{ day: 2, cause: 'tribulation' }]);
  assert.deepEqual([view.thunderScars, view.kiUan, view.lives], [0, 80, 0]);
  assert.deepEqual(view.smiths, []);
});

test('recordGearDeed maps deed types to the tally and logs each new milestone once', () => {
  const state = wornState();
  const r1 = recordGearDeed(state, 'sword', { kind: 'boss_kill', summary: 'Hạ Hắc Giao Vương', killDelta: 1, battleDelta: 1 });
  assert.deepEqual(r1.unlockedMilestones.map((m) => m.code), ['first_blood', 'boss_bane']);
  assert.equal(r1.record.tally.bossKills, 1);
  assert.equal(r1.record.tally.eliteKills, 1);
  assert.equal(r1.record.milestones.boss_bane, 7);
  assert.deepEqual(state.chronicle.map((c) => c.title), ['Binh Lịch · Sơ Ẩm Huyết', 'Binh Lịch · Diệt Vương']);

  recordGearDeed(state, 'sword', { kind: 'kill', isBoss: true, killDelta: 1 });
  assert.equal(state.chronicle.length, 2, 'no repeat log');
  assert.equal(state.player.gearProvenance.slots.sword.tally.bossKills, 2);

  const deeds = [
    [{ kind: 'tribulation' }, 'tribs', 'thunder_forged'],
    [{ kind: 'battle', lastStand: true }, 'nearDeath', 'last_stand'],
    [{ type: 'realm_breakthrough', kind: 'deed' }, 'realms', 'realm_witness'],
    [{ kind: 'devour', kiUanDelta: 120 }, 'devoured', 'devourer'],
    [{ kind: 'runeword' }, 'runewords', 'runeword_awakened'],
    [{ kind: 'repair', smithName: 'Âu Dã Tử' }, 'repairs', 'reforged_by'],
  ];
  for (const [deed, key, code] of deeds) {
    const { record, unlockedMilestones } = recordGearDeed(state, 'sword', deed);
    assert.equal(record.tally[key], 1, key);
    assert.deepEqual(unlockedMilestones.map((m) => m.code), [code]);
  }
  const record = state.player.gearProvenance.slots.sword;
  assert.equal(record.kiUan, 120);
  assert.deepEqual(record.smiths, ['Âu Dã Tử']);
  assert.equal(state.chronicle.at(-1).title, 'Binh Lịch · Tái Tạo');
});

test('tier crossing stays the last chronicle entry after milestone logs', () => {
  const state = wornState({ fameScore: 55, masterSeal: true });
  const r = recordGearDeed(state, 'sword', { kind: 'kill', fameDelta: 10, killDelta: 1, battleDelta: 1 });
  assert.equal(r.crossedTier, true);
  assert.match(state.chronicle.at(-1).title, /Lưu Danh Châu Lục/);
  assert.equal(state.chronicle[0].title, 'Binh Lịch · Sơ Ẩm Huyết');
  const legend = state.player.gearProvenance.legends[0];
  assert.equal(legend.milestones.length, 1);
  assert.equal(legend.titleVi, 'Sơ Ẩm Huyết');
  assert.match(legend.displayNameVi, /^Sơ Ẩm Huyết /);
  assert.equal(legend.tally.eliteKills, 0);
  assert.deepEqual([legend.scars, legend.smiths, legend.thunderScars, legend.kiUan, legend.lives], [[], [], 0, 0, 0]);
});

test('computeProvenanceBonuses keeps plain values, applies scars / Lôi Văn, and caps at 30', () => {
  const plain = wornState({ fameScore: 100, masterSeal: true });
  assert.equal(computeProvenanceBonuses(plain).combat, 13);

  const scarred = wornState({ fameScore: 100, masterSeal: true, scars: [{ day: 1, cause: 'tribulation' }, { day: 2, cause: 'tribulation' }] });
  assert.equal(computeProvenanceBonuses(scarred).combat, 9);
  temperScarsToThunder(scarred.player.gearProvenance.slots.sword);
  assert.equal(computeProvenanceBonuses(scarred).combat, 19);

  const loaded = wornState({ fameScore: 200, masterSeal: true, thunderScars: 3 });
  loaded.player.equipment.armor = 6;
  loaded.player.gearProvenance.slots.armor = { instanceId: 'eq_2', itemId: 6, fameScore: 150, masterSeal: true, thunderScars: 3 };
  const bonuses = computeProvenanceBonuses(loaded);
  assert.equal(bonuses.combat, 30, '2 × (10 + 3 + 9) = 44 capped to 30');
  assert.deepEqual(Object.keys(bonuses), ['combat', 'daoHeart', 'maxQi', 'renownedCount', 'masterSealedCount']);
});

test('gear-memory recognizes lifelong weapon fields as upgraded', () => {
  assert.equal(isUpgradedGearRecord({ provenance: { instanceId: 'a', fameScore: 0 } }), false);
  assert.equal(gearUpgradeScore({ provenance: { instanceId: 'a' } }), 0);
  const lifelong = [
    { tally: { devoured: 1 } }, { tally: { tribs: 1 } }, { lives: 1 },
    { scars: [{ day: 1, cause: 'tribulation' }] }, { thunderScars: 1 },
  ];
  for (const provenance of lifelong) {
    const record = { provenance: { instanceId: 'a', ...provenance } };
    assert.equal(isUpgradedGearRecord(record), true, JSON.stringify(provenance));
    assert.ok(gearUpgradeScore(record) > 0, JSON.stringify(provenance));
  }
  assert.equal(isUpgradedGearRecord({ grade: 2 }), true, 'old upgrade signals still count');
});

test('old bare provenance records stay compatible', () => {
  const bare = { instanceId: 'eq_9', itemId: SWORD, lotCode: 'KHI-N1T01-C1-0009', fameScore: 30, killCount: 0, battleCount: 0, legendTier: 1, history: [] };
  assert.equal(chronicleCombatDelta(bare), 0);
  assert.equal(deriveWeaponTitle(bare), '');
  assert.equal(buildChronicleView(bare).milestones.length, 0);
  assert.equal(bare.tally, undefined, 'read helpers never mutate');
  const state = wornState(bare);
  assert.equal(computeProvenanceBonuses(state).combat, 2);
  const { record } = recordGearDeed(state, 'sword', { kind: 'battle', summary: 'Trận', battleDelta: 1 });
  assert.equal(record.battleCount, 1);
  assert.equal(record.tally.tribs, 0);
  assert.equal(record.fameScore, 30);
});

test('weapon-chronicle has no imports (no cycles with gear-provenance / gear-memory)', () => {
  const source = readFileSync(new URL('../src/modules/weapon-chronicle.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /^\s*import\s/m);
  assert.doesNotMatch(source, /\bimport\s*\(/);
  assert.doesNotMatch(source, /from\s+['"][^'"]*gear-(provenance|memory)/);
});
