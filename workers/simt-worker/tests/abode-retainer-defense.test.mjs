import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignState } from '../src/core/state.js';
import { applyAbodeThreat } from '../src/modules/abode-events.js';

function makeState() {
  const state = createCampaignState({ campaignId: 'abode_retainer_defense', seed: 41, startCityId: 1 });
  state.abode.founded = true;
  state.abode.cityId = 1;
  state.abode.nameVi = 'Test Abode';
  state.abode.facilities = { spiritArray: 0, herbGarden: 0, pillRoom: 0, wardArray: 0, beastPen: 0 };
  Object.assign(state.abode, { storedExp: 1000, storedHerbs: 100, storedBeastMats: 100 });
  return state;
}

function stationRetainer(state, alive = true) {
  state.abode.assignedRetainerIds = [1];
  state.social.retainers = [{ npcId: 1, nameVi: 'Tạ Vân Cơ' }];
  state.worldSim.npcStates[1] = { alive };
}

test('a living stationed retainer improves mitigation and reduces threat losses', () => {
  const exposed = makeState();
  const exposedResult = applyAbodeThreat(exposed, { severity: 2 });

  const guarded = makeState();
  stationRetainer(guarded);
  const guardedResult = applyAbodeThreat(guarded, { severity: 2, sourceLabel: 'Thú triều' });

  assert.ok(guardedResult.mitigationPct > exposedResult.mitigationPct);
  assert.ok(guardedResult.retainerMitigationPct > 0);
  assert.ok(guardedResult.lostExp < exposedResult.lostExp);
  assert.ok(guardedResult.lostHerbs < exposedResult.lostHerbs);
  assert.deepEqual(guardedResult.defenderNames, ['Tạ Vân Cơ']);
  assert.match(guardedResult.message, /Tạ Vân Cơ/);
});

test('a dead stationed retainer contributes no defense', () => {
  const state = makeState();
  stationRetainer(state, false);
  const result = applyAbodeThreat(state, { severity: 2 });

  assert.equal(result.retainerMitigationPct, 0);
  assert.equal(result.mitigationPct, 0);
  assert.deepEqual(result.defenderNames, []);
});

test('persistent defense telemetry counts repelled and breached raids', () => {
  const state = makeState();
  state.clock.dayIndex = 12;
  const breach = applyAbodeThreat(state, { severity: 1, sourceLabel: 'Raid A' });
  assert.equal(breach.defended, false);
  assert.deepEqual(state.abode.defenseStats, {
    repelled: 0,
    breached: 1,
    lastThreatDay: 12,
    lastSourceLabel: 'Raid A'
  });

  state.abode.facilities.wardArray = 2;
  state.clock.dayIndex = 13;
  const repelled = applyAbodeThreat(state, { severity: 1, sourceLabel: 'Raid B' });
  assert.equal(repelled.defended, true);
  assert.deepEqual(state.abode.defenseStats, {
    repelled: 1,
    breached: 1,
    lastThreatDay: 13,
    lastSourceLabel: 'Raid B'
  });
});
