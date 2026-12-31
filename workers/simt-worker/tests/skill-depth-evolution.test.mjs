import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import {
  MAX_CUSTOM_SKILLS,
  applySupportSkillEffect,
  computeElementalMatchup,
  computeEquippedSkillCombos,
  getFusionCandidates,
  getSkillMastery,
  learnBasicSkill,
  recordSkillUse,
  selectCombatSkill,
} from '../src/modules/combat-skills.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import { learnCultivationMethod } from '../src/modules/cultivation-methods.js';

function createGame(seed = 900) {
  const e = SimEngine.createNew({
    campaignId: `skill_depth_${seed}`,
    name: 'Tiêu Viêm',
    scenarioCode: '184',
    seed,
  });
  e.state.player.stamina = 120;
  e.state.player.maxStamina = 120;
  e.state.player.fatigue = 0;
  e.state.cultivation.spiritQi = 150;
  e.state.cultivation.maxQiBonus = 150;
  e.state.cultivation.daoInsights = 6;
  return e;
}

test('Skill Combos activate from equipped roles/elements and feed computeCombatBreakdown.comboBonus', () => {
  const e = createGame(901);
  // Equip 3 skills: mộc (aoe) + hỏa (cleave) + thủy (support) -> wind_fire_storm, water_wood_revive, tri_role_harmony, three_elements_cycle
  learnBasicSkill(e.state, 'basic_whirlwind_slash', 'Test'); // mộc, aoe
  learnBasicSkill(e.state, 'basic_flame_palm', 'Test'); // hỏa, cleave
  learnBasicSkill(e.state, 'basic_breath_guard', 'Test'); // thủy, support

  const combos = computeEquippedSkillCombos(e.state);
  const codes = new Set(combos.activeCombos.map((c) => c.code));
  assert.ok(codes.has('wind_fire_storm'), 'expected wind_fire_storm');
  assert.ok(codes.has('water_wood_revive'), 'expected water_wood_revive');
  assert.ok(codes.has('tri_role_harmony'), 'expected tri_role_harmony');
  assert.ok(codes.has('three_elements_cycle'), 'expected three_elements_cycle');
  assert.equal(combos.negateElementalDisadvantage, true);
  assert.equal(computeCombatBreakdown(e.state).comboBonus, combos.combatBonus);
  assert.ok(combos.combatBonus >= 40);

  // Disadvantage is negated by three_elements_cycle
  const matchup = computeElementalMatchup('mộc', 'kim', 1, { negateDisadvantage: combos.negateElementalDisadvantage });
  assert.equal(matchup.relation, 'neutral');
  assert.equal(matchup.powerDelta, 0);
});

test('Skill Evolution branches unlock free at Rank 3, cost 1 daoInsight to switch, and scale effects', () => {
  const e = createGame(902);
  learnBasicSkill(e.state, 'basic_pierce_sword', 'Test');
  const rngBefore = e.state.rngState;

  // Blocked before Rank 3
  const blocked = e.executeCommand('self.cultivation', 'evolve_skill:basic_pierce_sword:fierce');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.errorCode, 'skill.rank_required');

  // Rank 3 is a precondition for evolution; ranking itself is covered by the bottleneck tests.
  e.state.social.skillMastery.basic_pierce_sword.rank = 3;
  e.state.social.skillMastery.basic_pierce_sword.xp = 0;
  assert.ok(getSkillMastery(e.state, 'basic_pierce_sword').rank >= 3);

  // Preview must be valid
  assert.doesNotMatch(e.previewCommand('self.cultivation', 'evolve_skill:basic_pierce_sword:fierce'), /không hợp lệ/i);

  // First evolution is FREE
  const insBefore = e.state.cultivation.daoInsights;
  const evo1 = e.executeCommand('self.cultivation', 'evolve_skill:basic_pierce_sword:fierce');
  assert.equal(evo1.ok, true, evo1.message);
  assert.equal(e.state.cultivation.daoInsights, insBefore);
  assert.equal(e.state.social.skillEvolutions.basic_pierce_sword, 'fierce');
  assert.equal(e.state.rngState, rngBefore, 'evolve_skill must not mutate rngState');

  // Switching to refined costs 1 daoInsight and triggers fatigue/qi recovery in applySupportSkillEffect
  const evo2 = e.executeCommand('self.cultivation', 'evolve_skill:basic_pierce_sword:refined');
  assert.equal(evo2.ok, true, evo2.message);
  assert.equal(e.state.cultivation.daoInsights, insBefore - 1);
  e.state.player.fatigue = 10;
  e.state.cultivation.spiritQi = 20;
  const picked = selectCombatSkill(e.state, { contextKey: 'test:evo', floor: 1 });
  const sup = applySupportSkillEffect(e.state, picked);
  assert.ok(sup && sup.fatigueRelief === 3 && sup.qiGain === 4);
  assert.equal(e.state.player.fatigue, 7);
  assert.equal(e.state.cultivation.spiritQi, 24);

  // Elemental evolution grants extra advantage bonus
  assert.equal(e.executeCommand('self.cultivation', 'evolve_skill:basic_pierce_sword:elemental').ok, true);
  const elAdv = computeElementalMatchup('kim', 'mộc', 3, { extraAdvBonus: 6 });
  assert.equal(elAdv.powerDelta, 16);
});

test('Active Pinned Skill prioritizes pinned skill with +3 focus bonus, yields to support when strained', () => {
  const e = createGame(903);
  learnBasicSkill(e.state, 'basic_whirlwind_slash', 'Test'); // aoe
  learnBasicSkill(e.state, 'basic_pierce_sword', 'Test'); // single
  learnBasicSkill(e.state, 'basic_breath_guard', 'Test'); // support

  const pinRes = e.executeCommand('self.cultivation', 'pin_skill:basic_pierce_sword');
  assert.equal(pinRes.ok, true, pinRes.message);

  // Healthy -> always picks pinned skill with pinnedFocus bonus
  const healthyPick = selectCombatSkill(e.state, {
    contextKey: 'pin:test',
    floor: 1,
    enemies: [{ id: 'm1', power: 20, isBoss: false }, { id: 'm2', power: 20, isBoss: false }],
  });
  assert.equal(healthyPick.code, 'basic_pierce_sword');
  assert.equal(healthyPick.pinnedFocus, true);

  // Strained -> yields to support skill
  e.state.player.fatigue = 60;
  const strainedPick = selectCombatSkill(e.state, { contextKey: 'pin:test', floor: 1 });
  assert.equal(strainedPick.targeting, 'support');

  // Toggle off cleanly
  const unpin = e.executeCommand('self.cultivation', 'pin_skill:basic_pierce_sword');
  assert.equal(unpin.ok, true);
  assert.equal(e.state.social.pinnedSkill, null);
});

test('Self-Created Fusion creates Địa-grade dual-element hybrid skill and caps at MAX_CUSTOM_SKILLS = 2', () => {
  const e = createGame(904);
  learnBasicSkill(e.state, 'basic_pierce_sword', 'Test'); // kim, single
  learnBasicSkill(e.state, 'basic_breath_guard', 'Test'); // thủy, support
  learnBasicSkill(e.state, 'basic_flame_palm', 'Test'); // hỏa, cleave

  // Hidden & blocked before Trúc Cơ
  assert.equal(getFusionCandidates(e.state).length, 0);
  const blockRealm = e.executeCommand('self.cultivation', 'fuse_skill:basic_pierce_sword:basic_breath_guard');
  assert.equal(blockRealm.ok, false);
  assert.equal(blockRealm.errorCode, 'skill.fuse_realm');

  // Reach Trúc Cơ (realmTier = 2) but skills still Rank 1 -> blocked
  e.state.cultivation.realmTier = 2;
  const blockRank = e.executeCommand('self.cultivation', 'fuse_skill:basic_pierce_sword:basic_breath_guard');
  assert.equal(blockRank.ok, false);
  assert.equal(blockRank.errorCode, 'skill.fuse_rank');

  // Rank 2 is a precondition for fusion; ranking itself is covered by the bottleneck tests.
  for (const code of ['basic_pierce_sword', 'basic_breath_guard', 'basic_flame_palm']) {
    e.state.social.skillMastery[code].rank = 2;
    e.state.social.skillMastery[code].xp = 0;
  }
  assert.ok(getFusionCandidates(e.state).length >= 3);

  // Fuse #1: kim/single + thủy/support -> Địa-grade dual-element + hybrid support
  const insBefore = e.state.cultivation.daoInsights;
  const f1 = e.executeCommand('self.cultivation', 'fuse_skill:basic_pierce_sword:basic_breath_guard');
  assert.equal(f1.ok, true, f1.message);
  assert.equal(e.state.cultivation.daoInsights, insBefore - 2);
  const custom1 = e.state.social.learnedSkills.find((s) => s.isCustom);
  assert.ok(custom1);
  assert.equal(custom1.grade, 'dia');
  assert.equal(custom1.element, 'kim');
  assert.equal(custom1.secondaryElement, 'thủy');
  assert.ok(custom1.supportEffect, 'offensive + support fusion must inherit hybrid supportEffect');

  // Fuse #2
  const f2 = e.executeCommand('self.cultivation', 'fuse_skill:basic_flame_palm:basic_pierce_sword');
  assert.equal(f2.ok, true, f2.message);
  assert.equal(e.state.social.learnedSkills.filter((s) => s.isCustom).length, MAX_CUSTOM_SKILLS);

  // Fuse #3 blocked by MAX_CUSTOM_SKILLS
  e.state.cultivation.daoInsights = 6;
  e.state.cultivation.spiritQi = 150;
  const f3 = e.executeCommand('self.cultivation', 'fuse_skill:basic_flame_palm:basic_breath_guard');
  assert.equal(f3.ok, false);
  assert.equal(f3.errorCode, 'skill.fuse_limit');
});

test('Tâm Pháp Tương Thông adds +5 skill power bonus when primary method element matches skill element', () => {
  const e = createGame(905);
  learnBasicSkill(e.state, 'basic_pierce_sword', 'Test'); // kim
  const basePick = selectCombatSkill(e.state, { contextKey: 'method:syn', floor: 1 });
  assert.equal(basePick.methodSynergyVi, '');

  // Equip Kim primary method (tai_xuan_sword)
  learnCultivationMethod(e.state, 'tai_xuan_sword', 'Test');
  const synPick = selectCombatSkill(e.state, { contextKey: 'method:syn', floor: 1 });
  assert.equal(synPick.methodSynergyVi, 'Tâm Pháp Tương Thông');
  assert.equal(synPick.powerBonus, basePick.powerBonus + 5);

  // Screen DTO hygiene
  const json = JSON.stringify(e.getScreen('self.arts').skills);
  assert.doesNotMatch(json, /\bNaN\b/);
  assert.doesNotMatch(json, /\bquan\b/i);
});
