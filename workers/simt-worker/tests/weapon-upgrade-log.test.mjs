import test from 'node:test';
import assert from 'node:assert/strict';
import { UPGRADE_LOG_CAP, pushUpgradeLog } from '../src/modules/weapon-chronicle.js';
import { HISTORY_CAP, recordGearDeed, recordUpgradeLog } from '../src/modules/gear-provenance.js';
import { refineArtifactSlot } from '../src/modules/artifact-abode-wards.js';
import { equipmentView } from '../src/modules/equipment.js';

const baseState = () => ({
  player: {
    currentCityId: 1, fame: 0,
    equipment: { sword: 16, armor: null, mount: null, incense: null, pearl: null, ring: null, belt: null },
    artifacts: { grades: {} },
    gearProvenance: { seq: 1, slots: { sword: { itemId: 16, instanceId: 'eq_1', lotCode: 'T-1', history: [], fameScore: 0, killCount: 0, battleCount: 0 } }, bagQueue: {}, legends: [] },
  }, clock: { dayIndex: 9 }, bag: { 1: {} }, chronicle: [], ledger: { liquid: 100000, entries: [] }, cultivation: { spiritQi: 100000 },
});

test('upgrade log caps at 24 and combat history does not evict entries', () => {
  const record = { history: [] };
  assert.equal(UPGRADE_LOG_CAP, 24);
  for (let i = 0; i < 26; i += 1) pushUpgradeLog(record, { text: `Upgrade ${i}` });
  assert.equal(record.upgradeLog.length, 24);
  assert.equal(record.upgradeLog[0].text, 'Upgrade 2');
  const state = baseState();
  for (let i = 0; i < 30; i += 1) recordGearDeed(state, 'sword', { kind: 'kill', summary: 'Kill', killDelta: 1 });
  assert.equal(record.upgradeLog.length, 24);
});

test('legacy history cap remains 12', () => assert.equal(HISTORY_CAP, 12));

test('recordUpgradeLog writes only upgrade log and safely ignores empty slot', () => {
  const state = baseState();
  const record = state.player.gearProvenance.slots.sword;
  const fame = record.fameScore;
  const kills = record.killCount;
  assert.equal(recordUpgradeLog(state, 'sword', { kind: 'refine', text: 'Nâng cấp' }).text, 'Nâng cấp');
  assert.equal(record.fameScore, fame);
  assert.equal(record.killCount, kills);
  assert.equal(recordUpgradeLog(state, '', { text: 'skip' }), null);
});

test('selected deeds mirror to upgrade log while kills stay in combat history', () => {
  const state = baseState();
  for (const type of ['refine', 'devour', 'repair', 'runeword', 'tribulation']) {
    recordGearDeed(state, 'sword', { kind: type, type, summary: `${type} deed`, titleVi: `${type} title` });
  }
  recordGearDeed(state, 'sword', { kind: 'kill', type: 'kill', summary: 'A kill', killDelta: 1 });
  const log = state.player.gearProvenance.slots.sword.upgradeLog;
  assert.deepEqual(log.map((entry) => entry.kind), ['refine', 'devour', 'repair', 'runeword', 'tribulation']);
});

test('refinement records materials or Khí Uẩn used', () => {
  const state = baseState();
  state.player.cultivation = { spiritQi: 100000 };
  state.cultivation = state.player.cultivation;
  state.ledger.liquid = 100000;
  state.bag[1][46] = 2;
  refineArtifactSlot(state, 'sword');
  assert.match(state.player.gearProvenance.slots.sword.upgradeLog[0].text, /Tế luyện .*→ .*\(.+\)/);
});

test('equipment view lists spare weapon copies without changing bag quantities', () => {
  const state = baseState();
  state.bag[1][64] = 2;
  const before = structuredClone(state.bag);
  const view = equipmentView(state);
  const sword = view.slots.find((slot) => slot.key === 'sword');
  assert.equal(sword.ascension.devourChoices[0].itemId, 64);
  assert.equal(sword.ascension.devourChoices[0].qty, 2);
  assert.deepEqual(state.bag, before);
});
