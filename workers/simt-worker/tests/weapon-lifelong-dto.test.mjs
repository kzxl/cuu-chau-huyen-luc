import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { ensureCultivationState, setPlayerHp } from '../src/core/state.js';
import { CULTIVATION_TIERS } from '../src/core/world-data.js';
import { findItem } from '../src/modules/economy-data.js';
import { recordVictoryDeed } from '../src/modules/character/combat.js';
import { executeBreakthroughRitual } from '../src/modules/world/breakthrough-ritual.js';
import { socketItemIntoSlot } from '../src/modules/talisman-socketing.js';
import { equipmentView } from '../src/modules/equipment.js';
import { buildNatalView } from '../src/modules/gear-loadout.js';
import { getSlotProvenance } from '../src/modules/gear-provenance.js';
import { deriveWeaponTitle } from '../src/modules/weapon-chronicle.js';

const SWORD = 16;
const ARMOR = 6;

function newGame(id, seed = 31) {
  return SimEngine.createNew({ campaignId: `lk_s5a_${id}`, name: 'Lâm Trần', scenarioCode: '184', seed });
}

function give(e, itemId, qty = 1) {
  const bag = (e.state.bag[e.state.player.currentCityId] ??= {});
  bag[itemId] = (Number(bag[itemId]) || 0) + qty;
}

function run(e, command) {
  const res = e.executeCommand('self.inventory', command);
  assert.equal(res.ok, true, res.message);
  return res;
}

function withSword(id, seed) {
  const e = newGame(id, seed);
  e.state.player.fatigue = 0;
  give(e, SWORD);
  run(e, `equip:${SWORD}`);
  assert.equal(Number(e.state.player.equipment.sword), SWORD);
  return e;
}

const swordRecord = (e) => getSlotProvenance(e.state, 'sword');
const fullHp = (e) => setPlayerHp(e.state, Number.MAX_SAFE_INTEGER);

test('boss_kill unlocks Diệt Vương; a comfortable win does not unlock Hộ Chủ', () => {
  const e = withSword('boss');
  fullHp(e);
  recordVictoryDeed(e.state, { nameVi: 'Hắc Phong Yêu Vương', isBoss: true }, { margin: 80 });
  const record = swordRecord(e);
  assert.equal(record.tally.bossKills, 1);
  assert.notEqual(record.milestones.boss_bane, undefined);
  assert.equal(record.milestones.last_stand, undefined, 'full HP and a wide margin is no near death');
  assert.equal(record.tally.nearDeath, 0);
  assert.ok(e.state.chronicle.some((entry) => /Diệt Vương/.test(JSON.stringify(entry))));
});

test('near_death unlocks Hộ Chủ from a narrow margin or from low HP', () => {
  const narrow = withSword('narrow');
  fullHp(narrow);
  recordVictoryDeed(narrow.state, { nameVi: 'Toán cướp đường' }, { margin: 3 });
  assert.equal(swordRecord(narrow).tally.nearDeath, 1);
  assert.notEqual(swordRecord(narrow).milestones.last_stand, undefined);
  assert.equal(swordRecord(narrow).milestones.boss_bane, undefined, 'a plain foe is no boss');

  const lowHp = withSword('low_hp');
  setPlayerHp(lowHp.state, 1);
  recordVictoryDeed(lowHp.state, { nameVi: 'Toán cướp đường' }, { margin: 80 });
  assert.notEqual(swordRecord(lowHp).milestones.last_stand, undefined);

  const explicit = withSword('explicit');
  setPlayerHp(explicit.state, 1);
  recordVictoryDeed(explicit.state, { nameVi: 'Toán cướp đường' }, { nearDeath: false });
  assert.equal(swordRecord(explicit).milestones.last_stand, undefined, 'an explicit flag overrides the check');
});

function readyForBreakthrough(e) {
  const c = ensureCultivationState(e.state);
  Object.assign(c, {
    realmTier: 0, subStage: 3, cultivationExp: CULTIVATION_TIERS[0].expMax, foundation: 100, heartDemon: 0,
    pillToxicity: 0, breakthroughAttempts: 0, realmQualities: [], daoPath: null, rootGrade: 5, daoInsights: 3,
    hiredProtectorBonus: 0, hiredProtectorLabel: '', lifespanPenalty: 0, ageYears: 22,
  });
  e.state.abode = { founded: true, cityId: e.state.player.currentCityId, facilities: { spiritArray: 5 } };
  give(e, 10);
}

test('breakthrough success unlocks Đồng Độ on the worn sword', () => {
  const e = withSword('realm');
  readyForBreakthrough(e);
  const res = executeBreakthroughRitual(e.state, { pillIds: [10] });
  assert.equal(res.succeeded, true, `rolled ${res.rolled}`);
  const record = swordRecord(e);
  assert.equal(record.tally.realms, 1);
  assert.notEqual(record.milestones.realm_witness, undefined);
  assert.ok(record.history.some((h) => h.text.includes(`Đồng độ ${CULTIVATION_TIERS[1].nameVi}`)));
});

test('breakthrough success without a sword never throws', () => {
  const e = newGame('realm_bare');
  e.state.player.equipment.sword = null;
  readyForBreakthrough(e);
  const res = executeBreakthroughRitual(e.state, { pillIds: [10] });
  assert.equal(res.succeeded, true, `rolled ${res.rolled}`);
  assert.equal(swordRecord(e), null);
});

test('a runeword opened on the sword unlocks Trận Khai; an armor runeword does not touch the sword', () => {
  const e = withSword('runeword');
  give(e, 39);
  give(e, 40);
  assert.equal(socketItemIntoSlot(e.state, 'sword', 39).activatedRuneword, null);
  assert.equal(swordRecord(e)?.milestones?.runeword_awakened, undefined);
  const res = socketItemIntoSlot(e.state, 'sword', 40);
  assert.equal(res.activatedRuneword.code, 'crimson_thunder');
  const record = swordRecord(e);
  assert.equal(record.tally.runewords, 1);
  assert.notEqual(record.milestones.runeword_awakened, undefined);

  give(e, ARMOR);
  run(e, `equip:${ARMOR}`);
  give(e, 41);
  give(e, 43);
  socketItemIntoSlot(e.state, 'armor', 41);
  const armorRes = socketItemIntoSlot(e.state, 'armor', 43);
  assert.equal(armorRes.activatedRuneword?.code, 'black_tortoise_ward');
  assert.equal(swordRecord(e).tally.runewords, 1);
});

test('equipmentView exposes chronicle and ascension DTOs without mutating state', () => {
  const e = withSword('dto');
  fullHp(e);
  recordVictoryDeed(e.state, { nameVi: 'Hắc Phong Yêu Vương', isBoss: true }, { margin: 3 });
  const provenanceBefore = JSON.stringify(e.state.player.gearProvenance);
  equipmentView(e.state);
  assert.equal(JSON.stringify(e.state.player.gearProvenance), provenanceBefore, 'provenance is read-only');
  const stateBefore = JSON.stringify(e.state);
  const view = equipmentView(e.state);
  assert.equal(JSON.stringify(e.state), stateBefore, 'equipmentView never mutates state');

  const sword = view.slots.find((slot) => slot.key === 'sword');
  for (const key of ['key', 'itemId', 'icon', 'label', 'name', 'effect', 'equipped', 'grade', 'gradeNameVi', 'isNatal', 'sockets', 'command', 'choices']) {
    assert.ok(key in sword, `existing key ${key} kept`);
  }
  const codes = sword.chronicle.milestones.map((m) => m.code);
  assert.ok(codes.includes('boss_bane') && codes.includes('last_stand') && codes.includes('first_blood'));
  assert.match(sword.chronicle.displayNameVi, new RegExp(findItem(SWORD).nameVi));
  assert.equal(sword.chronicle.titleVi, 'Hộ Chủ');
  assert.deepEqual(sword.ascension, {
    grade: 0, gradeNameVi: sword.gradeNameVi, nextGrade: 1, nextGradeNameVi: sword.ascension.nextGradeNameVi,
    kiUan: 0, kiUanCost: 40, canRefine: true, isNatal: false, scarsCount: 0, thunderScars: 0, devourChoices: [],
  });
  assert.equal(typeof sword.ascension.nextGradeNameVi, 'string');

  const record = swordRecord(e);
  record.kiUan = 75;
  record.scars = [{ day: 1, cause: 'tribulation' }];
  record.thunderScars = 2;
  e.state.player.artifacts.grades.sword = 5;
  const maxed = equipmentView(e.state).slots.find((slot) => slot.key === 'sword');
  assert.equal(maxed.ascension.grade, 5);
  assert.equal(maxed.ascension.nextGrade, null);
  assert.equal(maxed.ascension.nextGradeNameVi, null);
  assert.equal(maxed.ascension.kiUanCost, null);
  assert.equal(maxed.ascension.canRefine, false);
  assert.equal(maxed.ascension.kiUan, 75);
  assert.equal(maxed.ascension.scarsCount, 1);
  assert.equal(maxed.ascension.thunderScars, 2);

  const empty = view.slots.find((slot) => !slot.equipped);
  assert.ok(empty, 'a fresh game leaves some slot empty');
  assert.equal('chronicle' in empty, false);
  assert.equal('ascension' in empty, false);

  const inventory = e.getScreen('self.inventory').equipment.slots.find((slot) => slot.key === 'sword');
  assert.ok(inventory.provenance?.lotCode, 'inventory hub still adds provenance keys');
  assert.ok(inventory.chronicle && inventory.ascension);
});

test('buildNatalView carries displayNameVi and titleVi from the natal provenance', () => {
  const e = withSword('natal');
  assert.equal('displayNameVi' in buildNatalView(e.state), false, 'no natal bond yet');
  run(e, 'artifact:bond:sword');
  fullHp(e);
  recordVictoryDeed(e.state, { nameVi: 'Hắc Phong Yêu Vương', isBoss: true }, { margin: 80 });
  const natal = buildNatalView(e.state);
  const record = swordRecord(e);
  assert.equal(natal.titleVi, deriveWeaponTitle(record, 0));
  assert.match(natal.titleVi, /Diệt Vương/);
  assert.match(natal.displayNameVi, new RegExp(findItem(SWORD).nameVi));
  const bond = equipmentView(e.state).slots.find((slot) => slot.key === 'sword');
  assert.equal(bond.ascension.isNatal, true);
});
