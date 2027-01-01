import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignState } from '../src/core/state.js';
import {
  ARTIFACT_GRADES, bondNatalArtifact, devourWeaponIntoSlot, ensureArtifactState,
  executeArtifactCommand, mendArtifactScar, refineArtifactSlot,
} from '../src/modules/artifact-abode-wards.js';
import { ensureSlotProvenance, recordGearDeed } from '../src/modules/gear-provenance.js';

function setup({ realmTier = 4, qi = 200, liquid = 10000 } = {}) {
  const state = createCampaignState({ campaignId: 'artifact_ascension', seed: 17, startCityId: 1 });
  state.cultivation.realmTier = realmTier;
  state.cultivation.spiritQi = qi;
  state.ledger.liquid = liquid;
  state.bag = { 1: {} };
  state.player.equipment.sword = 16;
  state.player.equipment.armor = 6;
  return state;
}

function give(state, id, qty = 1) {
  state.bag[state.player.currentCityId][id] = qty;
}

test('grade 5 Tiên Khí progression queues artifact tribulation', () => {
  const state = setup();
  assert.equal(ARTIFACT_GRADES[5].nameVi, 'Tiên Khí');
  ensureArtifactState(state).grades.sword = 4;
  give(state, 55, 2);
  give(state, 44, 2);
  const result = refineArtifactSlot(state, 'sword');
  assert.equal(result.grade, 5);
  assert.equal(result.gradeNameVi, 'Tiên Khí');
  assert.deepEqual(state.player.flameTrib.pendingArtifactTrib, { slotKey: 'sword', slotLabelVi: 'Kiếm Phôi Thục Sơn' });
});

test('devouring a spare grants Khí Uẩn, unlocks devourer, and substitutes one material group', () => {
  const state = setup({ realmTier: 3 });
  give(state, 16, 1);
  const result = devourWeaponIntoSlot(state, 'sword', 16);
  assert.equal(result.kiUanGain, 20);
  assert.equal(state.player.gearProvenance.slots.sword.tally.devoured, 1);
  assert.ok(state.player.gearProvenance.slots.sword.milestones.devourer !== undefined);
  const record = state.player.gearProvenance.slots.sword;
  record.kiUan = 200;
  ensureArtifactState(state).grades.sword = 3;
  give(state, 36, 1); // one group is present; Khí Uẩn substitutes the other group
  const refined = refineArtifactSlot(state, 'sword');
  assert.equal(refined.grade, 4);
  assert.equal(refined.kiUanSpent, 160);
});

test('mending removes one scar and records the smith', () => {
  const state = setup();
  const record = ensureSlotProvenance(state, 'sword', 16);
  record.scars = [{ day: 1, cause: 'test' }, { day: 2, cause: 'test' }];
  const result = mendArtifactScar(state, 'sword');
  assert.equal(result.scarsLeft, 1);
  assert.deepEqual(record.smiths, [state.player.name || 'Đạo Hữu']);
  assert.equal(record.tally.repairs, 1);
});

test('dormant spirit snapshots on rebond and restores with one level loss', () => {
  const state = setup();
  state.player.workshop = { natalSpiritLevel: 4, natalSpiritElement: 'fire' };
  ensureSlotProvenance(state, 'sword', 16);
  ensureSlotProvenance(state, 'armor', 6);
  bondNatalArtifact(state, 'sword');
  bondNatalArtifact(state, 'armor');
  const sleeping = state.player.gearProvenance.slots.sword.dormantSpirit;
  assert.equal(sleeping.level, 4);
  assert.equal(sleeping.element, 'fire');
  assert.equal(state.player.workshop.natalSpiritLevel, 2);
  bondNatalArtifact(state, 'sword');
  assert.equal(state.player.workshop.natalSpiritLevel, 3);
  assert.equal(state.player.gearProvenance.slots.sword.dormantSpirit, null);
});

test('artifact devour command routes to the devour action', () => {
  const state = setup();
  give(state, 16, 1);
  assert.equal(executeArtifactCommand(state, 'artifact:devour:sword:16').ok, true);
});
