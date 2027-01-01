import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignState } from '../src/core/state.js';
import { tickGateDays } from '../src/modules/gates.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { getActiveMapClues, reconcileExpiredQuestChains, unlockClue } from '../src/modules/world/quest-chains.js';

function gateState(seed, npcState) {
  const state = createCampaignState({ campaignId: 'autonomy-p0', name: 'Test', scenarioCode: '184', seed });
  state.clock.dayIndex = 4;
  const npc = HERO_NPCS[0];
  for (const h of HERO_NPCS) state.worldSim.npcLocations[h.id] = h.id === npc.id ? 1 : 2;
  state.worldSim.npcStates[npc.id] = { realmTier: 5, ...npcState };
  state.worldSim.gates = [{ id: 1, rank: 'E', minRealmTier: 0, anchorCityId: 1, anchorCityNameVi: 'Test',
    titleVi: 'Test Gate', spawnDay: 0, expiresDay: 20, cleared: false }];
  return state;
}

test('dead hero NPCs never clear an anchor city gate, living eligible heroes can', () => {
  for (const deadState of [{ alive: false }, { dead: true }]) {
    const state = gateState(7, deadState);
    tickGateDays(state, 1);
    assert.equal(state.worldSim.worldFeed.some((entry) => entry.kind === 'gate_clear_npc'), false);
    assert.ok(state.worldSim.gates.some((gate) => gate.id === 1));
  }

  let cleared = false;
  for (let seed = 1; seed <= 20 && !cleared; seed += 1) {
    const state = gateState(seed, { alive: true });
    tickGateDays(state, 1);
    cleared = state.worldSim.worldFeed.some((entry) => entry.kind === 'gate_clear_npc');
  }
  assert.equal(cleared, true);
});

test('getActiveMapClues is strictly read-only', () => {
  const state = createCampaignState({ campaignId: 'clues-readonly', name: 'Test', scenarioCode: '184', seed: 9 });
  state.worldSim.questChains = { active: [{ id: 'qc1', chainId: 'ancient_tomb_map', act: 1, clues: [
    { id: 'c1', cityId: 1, titleVi: 'Clue', act: 1, totalActs: 4, verified: false, expiresDay: state.clock.dayIndex + 20 }
  ] }], archived: [], nextId: 2, extra: { retained: true } };
  const before = JSON.stringify(state);
  assert.equal(getActiveMapClues(state).length, 1);
  assert.equal(JSON.stringify(state), before);
});

test('expired quest clues refresh twice and then archive as stalled_archived', () => {
  const state = createCampaignState({ campaignId: 'clues-expired', name: 'Test', scenarioCode: '184', seed: 12 });
  let clue = unlockClue(state, { chainId: 'ancient_tomb_map' });
  const run = state.worldSim.questChains.active[0];
  for (let refresh = 1; refresh <= 2; refresh += 1) {
    state.clock.dayIndex = clue.expiresDay + 1;
    reconcileExpiredQuestChains(state);
    assert.equal(run.refreshCount, refresh);
    assert.equal(run.clues.at(-2).expired, true);
    assert.equal(run.clues.at(-1).expiresDay, state.clock.dayIndex + 45);
    assert.equal(getActiveMapClues(state).some((item) => item.id === run.clues.at(-1).id), true);
    clue = run.clues.at(-1);
  }
  state.clock.dayIndex = clue.expiresDay + 1;
  reconcileExpiredQuestChains(state);
  assert.equal(state.worldSim.questChains.active.includes(run), false);
  assert.equal(state.worldSim.questChains.archived.at(-1).status, 'stalled_archived');
  assert.equal(state.worldSim.questChains.archived.at(-1).completed, false);
  assert.equal(state.worldSim.questChains.archived.at(-1).expiredDay, state.clock.dayIndex);
  assert.match(state.chronicle.at(-1).title, /Quest chain stalled/);
});
