import test from 'node:test';
import assert from 'node:assert/strict';
import { queueArtifactTribulation, resolveMiniTribulation } from '../src/modules/flame-tribulation.js';
import { computeProvenanceBonuses, ensureSlotProvenance } from '../src/modules/gear-provenance.js';
import { addWeaponScar } from '../src/modules/weapon-chronicle.js';

function wornState(dayIndex = 0) {
  return {
    clock: { dayIndex },
    player: { equipment: { sword: 16 }, gearProvenance: { slots: {} }, artifacts: { grades: { sword: 2 } } },
    cultivation: { realmTier: 2, spiritQi: 100 },
  };
}

function crack(state) {
  queueArtifactTribulation(state, { slotKey: 'sword', slotLabelVi: 'Kiếm' });
  return resolveMiniTribulation(state, { kind: 'artifact', guardMode: 'ignore' });
}

test('cracks add at most three scars and only once per tribulation resolution', () => {
  const singleCrack = wornState();
  const singleResult = crack(singleCrack);
  assert.equal(singleCrack.player.gearProvenance.slots.sword.scars.length, 1);
  assert.equal(resultMessageHasScar(singleResult), true);

  const state = wornState();
  for (let i = 0; i < 5; i += 1) {
    state.clock.dayIndex = i;
    const result = crack(state);
    assert.equal(result.outcome, 'cracked');
  }
  const record = state.player.gearProvenance.slots.sword;
  assert.equal(record.scars.length, 3);
  assert.deepEqual(record.scars.map((scar) => scar.day), [0, 1, 2]);
});

function resultMessageHasScar(result) {
  return result.message.includes('Vết Nứt');
}

test('surviving a later artifact tribulation tempers scars into Lôi Văn', () => {
  let passedState;
  let result;
  for (let dayIndex = 0; dayIndex < 100; dayIndex += 1) {
    const candidate = wornState(dayIndex);
    const record = ensureSlotProvenance(candidate, 'sword', 16);
    addWeaponScar(record, { day: 1 });
    addWeaponScar(record, { day: 2 });
    queueArtifactTribulation(candidate, { slotKey: 'sword', slotLabelVi: 'Kiếm' });
    const attempt = resolveMiniTribulation(candidate, { kind: 'artifact', guardMode: 'qi' });
    if (attempt.outcome === 'tempered') { passedState = candidate; result = attempt; break; }
  }
  assert.ok(passedState, 'deterministic tribulation should pass for one day in the search range');
  assert.equal(passedState.player.gearProvenance.slots.sword.scars.length, 0);
  assert.equal(passedState.player.gearProvenance.slots.sword.thunderScars, 2);
  assert.match(result.message, /2 Vết Nứt hóa thành Lôi Văn \(\+3 lực\/vết\)/);
});

test('provenance combat changes each scar from -2 to +3', () => {
  const state = wornState();
  const record = ensureSlotProvenance(state, 'sword', 16);
  addWeaponScar(record, { day: 1 });
  assert.equal(computeProvenanceBonuses(state).combat, -2);
  record.scars = [];
  record.thunderScars = 1;
  assert.equal(computeProvenanceBonuses(state).combat, 3);
});
