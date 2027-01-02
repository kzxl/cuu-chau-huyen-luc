import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignState } from '../src/core/state.js';
import { computeCombatBreakdown, renderArenaScreen } from '../src/modules/character/combat.js';
import { evaluateBreakthrough, executeWorldCommand, getCultivationPacingSummary } from '../src/modules/world/cultivation.js';
import { applyAbodeThreat } from '../src/modules/abode-events.js';
import { tickExpansionDays } from '../src/modules/expansion-screens.js';

function makeState() {
  const state = createCampaignState({ campaignId: 'companion_3_wiring', seed: 73, startCityId: 1 });
  state.worldSim.lineage.bonds = [{ npcId: 1, nameVi: 'Tạ Vân Cơ', role: 'primary', bondXp: 0 }];
  return state;
}

test('companion passives wire into combat, cultivation, abode defense, and deterministic resident growth', () => {
  const empty = createCampaignState({ campaignId: 'companion_none', seed: 73, startCityId: 1 });
  const emptyCombat = computeCombatBreakdown(empty);
  assert.equal(emptyCombat.companionBonus, 0);
  const emptyClone = structuredClone(empty);
  assert.equal(computeCombatBreakdown(emptyClone).total, emptyCombat.total);
  assert.equal(evaluateBreakthrough(empty).companionShieldMod, 0);
  const emptySeclude = structuredClone(empty);
  const emptyHeart = emptySeclude.cultivation.heartDemon;
  executeWorldCommand(emptySeclude, 'mystic:seclude:7');
  assert.equal(emptySeclude.cultivation.heartDemon, Math.max(0, emptyHeart - 1));
  const noCompanionThreat = applyAbodeThreat(structuredClone(empty), { severity: 1 });
  assert.equal(noCompanionThreat.companionAbodeDefensePct, 0);

  const state = makeState();
  state.worldSim.npcStates[1] = { alive: true };
  state.worldSim.npcLocations[1] = 1;
  state.worldSim.lineage.bonds[0].bondXp = 120; // kindred_spirit unlocks breakthroughShieldPct
  const combat = computeCombatBreakdown(state);
  assert.ok(combat.companionBonus > 0);
  assert.ok(combat.total > computeCombatBreakdown(createCampaignState({ campaignId: 'bare', seed: 73, startCityId: 1 })).total);
  const arena = renderArenaScreen(state);
  const line = arena.statusTip[0];
  const sum = [...line.matchAll(/(?:^|[+=])(?:[^+=]*?\s)(\d+)(?=\s*(?:\+|$))/g)].reduce((n, match) => n + Number(match[1]), 0);
  const target = Number(line.match(/^Chiến lực (\d+)/)?.[1]);
  assert.equal(sum, target);

  const breakthrough = evaluateBreakthrough(state);
  assert.ok(breakthrough.companionShieldMod > 0);
  const without = evaluateBreakthrough(createCampaignState({ campaignId: 'bare2', seed: 73, startCityId: 1 }));
  assert.ok(breakthrough.totalScore > without.totalScore);
  const seclude = structuredClone(state);
  seclude.cultivation.heartDemon = 20;
  const secludeBare = createCampaignState({ campaignId: 'bare_demon', seed: 73, startCityId: 1 });
  secludeBare.cultivation.heartDemon = 20;
  executeWorldCommand(seclude, 'mystic:seclude:7');
  executeWorldCommand(secludeBare, 'mystic:seclude:7');
  assert.ok(seclude.cultivation.heartDemon < secludeBare.cultivation.heartDemon);
  const noCompanionPacing = getCultivationPacingSummary(createCampaignState({ campaignId: 'bare3', seed: 73, startCityId: 1 }));
  assert.ok(getCultivationPacingSummary(state).rawBonusPct > noCompanionPacing.rawBonusPct);

  state.abode.founded = true;
  state.abode.cityId = 1;
  state.worldSim.lineage.bonds[0].inAbode = true;
  const defense = applyAbodeThreat(state, { severity: 1 });
  assert.ok(defense.companionAbodeDefensePct > 0);
  assert.ok(defense.mitigationPct >= defense.companionAbodeDefensePct);

  const one = makeState();
  one.abode.founded = true;
  one.worldSim.lineage.bonds[0].residingInAbode = true;
  const many = structuredClone(one);
  const rng = many.rngState;
  tickExpansionDays(one, 30);
  for (let i = 0; i < 30; i++) tickExpansionDays(many, 1);
  assert.equal(one.worldSim.lineage.bonds[0].bondXp, many.worldSim.lineage.bonds[0].bondXp);
  assert.equal(one.social.affinity[1], many.social.affinity[1]);
  assert.equal(many.rngState, rng);
});
