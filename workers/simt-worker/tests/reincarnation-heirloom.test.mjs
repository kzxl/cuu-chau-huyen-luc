import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmReincarnation } from '../src/modules/reincarnation.js';

function stateWithProvenance() {
  return {
    meta: { startCityId: 45, seed: 123 },
    clock: { dayIndex: 240 },
    reincarnation: { lifeNumber: 1, points: 500, totalPointsEarned: 500, pathRecords: {}, pastLives: [], pendingDeath: { lifeNumber: 1 } },
    player: {
      name: 'Test', currentCityId: 45, equipment: { sword: 701 },
      artifacts: { grades: { sword: 5 } },
      flameTrib: { thunderTemperedSlots: { sword: true } },
      gearProvenance: {
        slots: { sword: { instanceId: 'heirloom-1', itemId: 701, fameScore: 222, history: [{ day: 3 }], tally: { kills: 4 }, milestones: { first_blood: 3 }, customName: 'Old Name', scars: [{ day: 4, cause: 'battle' }], thunderScars: 1, smiths: ['Master'], kiUan: 9 } },
        bagQueue: { 702: [{ instanceId: 'bag-old', itemId: 702, fameScore: 80 }] },
        legends: [
          { instanceId: 'heirloom-1', status: 'equipped', fameScore: 222 },
          { instanceId: 'bag-old', status: 'bag', fameScore: 80 },
          { instanceId: 'archived', status: 'retired', fameScore: 50 }
        ]
      }
    },
    cultivation: {}, ledger: { liquid: 0 }, social: {}, bag: {}
  };
}

test('rebirth clears stale provenance and retires equipped and bag legends', () => {
  const state = stateWithProvenance();
  assert.equal(confirmReincarnation(state).ok, true);
  assert.deepEqual(state.player.gearProvenance.slots, {});
  assert.deepEqual(state.player.gearProvenance.bagQueue, {});
  assert.deepEqual(state.player.gearProvenance.legends.map((entry) => entry.status), ['past_life', 'past_life', 'retired']);
});

test('heirloom boon carries weapon provenance, life milestone, and halved grade', () => {
  const state = stateWithProvenance();
  assert.equal(confirmReincarnation(state, { boonCodes: ['boon_heirloom_weapon'] }).ok, true);
  const cityId = state.meta.startCityId;
  assert.equal(state.bag[cityId][701], 1);
  const record = state.player.gearProvenance.bagQueue[701][0];
  assert.equal(record.fameScore, 222);
  assert.deepEqual(record.history, [{ day: 3 }]);
  assert.equal(record.customName, 'Old Name');
  assert.equal(record.lives, 1);
  assert.ok(record.milestones.crossed_life != null);
  assert.equal(state.player.gearMemory.stowed['701'][0].grade, 2);
  assert.equal(state.player.gearMemory.stowed['701'][0].tempered, true);
});

test('meridian imprint boon carries the fullest qi lane with scars cleared and temper reset', () => {
  const state = stateWithProvenance();
  state.player.qiCircuit = {
    version: 1,
    lanes: {
      nham: [{ nodeId: 'conv_fire', scarred: true, scarSource: 'x', temper: 2 }, null, null],
      doc: [
        { nodeId: 'conv_metal', scarred: true, scarSource: 'tribulation', temper: 2 },
        { nodeId: 'amp_surge', scarred: false, scarSource: '', temper: 1 },
        null
      ],
      xung: [null, null, null]
    }
  };
  const res = confirmReincarnation(state, { boonCodes: ['boon_meridian_imprint'] });
  assert.equal(res.ok, true);
  assert.equal(res.remainingPoints, 500 - 65);
  assert.deepEqual(state.player.qiCircuit.lanes.doc, [
    { nodeId: 'conv_metal', scarred: false, scarSource: '', temper: 0 },
    { nodeId: 'amp_surge', scarred: false, scarSource: '', temper: 0 },
    { nodeId: null, scarred: false, scarSource: '', temper: 0 }
  ]);
  assert.deepEqual(state.player.qiCircuit.lanes.nham, [
    { nodeId: null, scarred: false, scarSource: '', temper: 0 },
    { nodeId: null, scarred: false, scarSource: '', temper: 0 },
    { nodeId: null, scarred: false, scarSource: '', temper: 0 }
  ]);
});

test('meridian imprint boon is a safe no-op when no lane holds a node', () => {
  const state = stateWithProvenance();
  const res = confirmReincarnation(state, { boonCodes: ['boon_meridian_imprint'] });
  assert.equal(res.ok, true);
  assert.equal(state.player.qiCircuit, undefined);
});
