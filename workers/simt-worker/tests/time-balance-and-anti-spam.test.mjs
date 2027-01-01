import test from 'node:test';
import assert from 'node:assert/strict';
import { clampAffinity, applyDailyGainCap, checkDailyActionLimit } from '../src/core/anti-spam.js';
import { tickLivingWorld } from '../src/modules/world-sim.js';
import { recipeCraftDays } from '../src/modules/crafting-workshop.js';

test('anti-spam affinity, diminishing gain segments, rollover, and action limits', () => {
  assert.equal(clampAffinity(-4), 0);
  assert.equal(clampAffinity(140), 100);
  const state = { clock: { dayIndex: 1 } };
  const parts = [applyDailyGainCap(state, 'b', 'n', 20), applyDailyGainCap(state, 'b', 'n', 20), applyDailyGainCap(state, 'b', 'n', 20), applyDailyGainCap(state, 'b', 'n', 20)];
  assert.deepEqual(parts.map((x) => x.applied), [20, 10, 4, 0]);
  state.clock.dayIndex = 2;
  assert.equal(applyDailyGainCap(state, 'b', 'n', 20).applied, 20);
  assert.equal(Object.keys(state.dailyCaps.b).length, 1);
  const limit = checkDailyActionLimit(state, 'actions', 'target', 1);
  assert.equal(limit.allowed, true);
  assert.equal(limit.markUsed(), true);
  assert.equal(checkDailyActionLimit(state, 'actions', 'target', 1).allowed, false);
});

test('workshop crafting floor scales by tier without shortening recipe time', () => {
  assert.equal(recipeCraftDays({ minRealmTier: 0 }), 3);
  assert.equal(recipeCraftDays({ minRealmTier: 3, craftDays: 1 }), 9);
  assert.equal(recipeCraftDays({ minRealmTier: 9, craftDays: 18 }), 18);
});

test('living world catches up a multi-year action within ten bounded years', () => {
  const state = { clock: { dayIndex: 3600 }, worldSim: { lastSimDay: 0 }, rngState: 1 };
  const result = tickLivingWorld(state, 3600);
  assert.equal(result.daysAdvanced, 3600);
  assert.equal(state.worldSim.lastSimDay, 3600);
  assert.ok(state.worldSim.gates === undefined || state.worldSim.gates.length < 20);
});
