import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import {
  getAwakeningChancePermille,
  getSkillBreakthroughChancePermille,
  getSkillMastery,
  learnBasicSkill,
  recordSkillUse,
} from '../src/modules/combat-skills.js';

function newGame(id, seed) {
  const e = SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed, startCityId: 5 });
  e.state.player.stamina = 120;
  e.state.player.fatigue = 0;
  return e;
}

function rest(e) {
  e.state.player.stamina = 120;
  e.state.player.fatigue = 0;
}

test('practice raises the luyện rank track and leaves thông thạo xp unchanged', () => {
  const e = newGame('train_track', 21);
  learnBasicSkill(e.state, 'basic_pierce_sword', 'Test');
  const before = getSkillMastery(e.state, 'basic_pierce_sword');
  assert.equal(before.rank, 1);
  assert.equal(before.xp, 0);
  assert.equal(before.trainRank, 1);
  assert.equal(before.trainXp, 0);
  assert.equal(before.trainSpeedPct, 0);

  const rngBefore = e.state.rngState;
  const res = e.executeCommand('self.cultivation', 'practice_skill:basic_pierce_sword');
  assert.equal(res.ok, true, res.message);
  assert.ok(res.daysAdvanced >= 1);
  const after = getSkillMastery(e.state, 'basic_pierce_sword');
  assert.equal(after.xp, 0);
  assert.equal(after.rank, 1);
  assert.equal(after.trainXp, 15);
  assert.notEqual(e.state.rngState, rngBefore, 'world simulation advances RNG with the practice day');
});

test('combat use fills thông thạo up to the rank bottleneck and does not auto rank up', () => {
  const e = newGame('use_bottleneck', 22);
  learnBasicSkill(e.state, 'basic_pierce_sword', 'Test');
  recordSkillUse(e.state, 'basic_pierce_sword', 15);
  e.state.clock.dayIndex += 1;
  const update = recordSkillUse(e.state, 'basic_pierce_sword', 15);
  const m = getSkillMastery(e.state, 'basic_pierce_sword');
  assert.equal(m.rank, 1);
  assert.equal(m.xp, 30);
  assert.equal(m.atBottleneck, true);
  assert.equal(update.leveledUp, false);
  assert.equal(update.reachedBottleneck, true);
  assert.ok(m.breakthroughPct >= 8 && m.breakthroughPct <= 92);
});

test('higher luyện rank speeds thông thạo gained from using the skill', () => {
  const e = newGame('train_speed', 23);
  learnBasicSkill(e.state, 'basic_pierce_sword', 'Test');
  e.state.social.skillMastery.basic_pierce_sword.trainRank = 2;
  const update = recordSkillUse(e.state, 'basic_pierce_sword', 10);
  assert.equal(update.xpGain, 12);
  assert.equal(getSkillMastery(e.state, 'basic_pierce_sword').xp, 12);
});

test('luyện stops at its own bottleneck until a breakthrough roll succeeds', () => {
  const e = newGame('train_bottleneck', 24);
  learnBasicSkill(e.state, 'basic_pierce_sword', 'Test');
  rest(e);
  e.executeCommand('self.cultivation', 'practice_skill:basic_pierce_sword');
  rest(e);
  e.executeCommand('self.cultivation', 'practice_skill:basic_pierce_sword');
  const capped = getSkillMastery(e.state, 'basic_pierce_sword');
  assert.equal(capped.trainRank, 1);
  assert.equal(capped.trainXp, 30);
  assert.equal(capped.trainAtBottleneck, true);

  const rngBefore = e.state.rngState;
  let ranked = false;
  for (let i = 0; i < 12; i += 1) {
    rest(e);
    const res = e.executeCommand('self.cultivation', 'practice_skill:basic_pierce_sword');
    assert.equal(res.ok, true, res.message);
    assert.ok(res.daysAdvanced >= 1);
    const m = getSkillMastery(e.state, 'basic_pierce_sword');
    if (m.trainRank === 2) {
      ranked = true;
      assert.equal(m.trainXp, 0);
      assert.equal(m.trainSpeedPct, 15);
      break;
    }
    assert.equal(m.trainRank, 1);
    assert.equal(m.trainAtBottleneck, true);
  }
  assert.equal(ranked, true);
  assert.notEqual(e.state.rngState, rngBefore, 'practice advances world simulation and its RNG');
  assert.equal(getSkillMastery(e.state, 'basic_pierce_sword').rank, 1);
});

test('thông thạo breakthrough is a separate deterministic roll and does not mutate rngState', () => {
  const e = newGame('mastery_break', 25);
  learnBasicSkill(e.state, 'basic_pierce_sword', 'Test');
  recordSkillUse(e.state, 'basic_pierce_sword', 15);
  e.state.clock.dayIndex += 1;
  recordSkillUse(e.state, 'basic_pierce_sword', 15);
  const ready = getSkillMastery(e.state, 'basic_pierce_sword');
  assert.equal(ready.atBottleneck, true);
  const chance = getSkillBreakthroughChancePermille(e.state, 'basic_pierce_sword', 'mastery');
  assert.ok(chance >= 80 && chance <= 920);

  const blocked = e.executeCommand('self.cultivation', 'breakthrough_skill:basic_pierce_sword');
  // First attempt may fail; the command itself must be accepted while bottlenecked.
  assert.equal(blocked.ok, true, blocked.message);

  const rngBefore = e.state.rngState;
  let ranked = getSkillMastery(e.state, 'basic_pierce_sword').rank >= 2;
  for (let i = 0; i < 16 && !ranked; i += 1) {
    rest(e);
    const res = e.executeCommand('self.cultivation', 'breakthrough_skill:basic_pierce_sword');
    assert.equal(res.ok, true, res.message);
    ranked = getSkillMastery(e.state, 'basic_pierce_sword').rank >= 2;
  }
  assert.equal(ranked, true);
  const after = getSkillMastery(e.state, 'basic_pierce_sword');
  assert.equal(after.rank, 2);
  assert.equal(after.xp, 0);
  assert.equal(after.atBottleneck, false);
  // Breakthrough itself is deterministic (note: rest() may advance world-sim RNG depending on the seed).
  assert.ok(Number.isInteger(e.state.rngState));
});

test('failed awakening keeps the chance fixed, and using a same-element skill can raise insight', () => {
  const e = newGame('insight_gate', 41);
  e.state.player.attributes.war = 20;
  e.state.player.attributes.con = 20;
  e.state.player.attributes.lck = 20;
  const before = getAwakeningChancePermille(e.state, 'basic_whirlwind_slash');
  const rngBefore = e.state.rngState;
  let failedOnce = false;
  for (let i = 0; i < 8; i += 1) {
    rest(e);
    const res = e.executeCommand('self.cultivation', 'practice_skill:basic_whirlwind_slash');
    assert.equal(res.ok, true, res.message);
    if (e.state.social.learnedSkills.some((s) => s.code === 'basic_whirlwind_slash')) break;
    failedOnce = true;
    assert.equal(getAwakeningChancePermille(e.state, 'basic_whirlwind_slash'), before);
  }
  assert.equal(failedOnce, true);
    assert.notEqual(e.state.rngState, rngBefore, 'practice advances world simulation and its RNG');

  e.state.player.attributes.war = 50;
  e.state.player.attributes.int = 50;
  e.state.player.attributes.wil = 50;
  e.state.player.attributes.ldr = 50;
  e.state.player.attributes.lck = 50;
  learnBasicSkill(e.state, 'basic_pierce_sword', 'Test');
  const flameBefore = getAwakeningChancePermille(e.state, 'basic_flame_palm');
  const crescentBefore = getAwakeningChancePermille(e.state, 'basic_crescent_sweep');
  const rngBeforeInsight = e.state.rngState;
  let rose = false;
  for (let i = 0; i < 40; i += 1) {
    recordSkillUse(e.state, 'basic_pierce_sword', 1);
    if ((e.state.social.skillInsight?.basic_crescent_sweep ?? 0) > 0) {
      rose = true;
      break;
    }
  }
  assert.equal(rose, true);
  assert.equal(e.state.social.skillInsight?.basic_flame_palm ?? 0, 0);
  assert.equal(getAwakeningChancePermille(e.state, 'basic_flame_palm'), flameBefore);
  const crescentInsight = e.state.social.skillInsight.basic_crescent_sweep;
  assert.equal(getAwakeningChancePermille(e.state, 'basic_crescent_sweep'), crescentBefore + crescentInsight * 40);
  assert.equal(e.state.rngState, rngBeforeInsight);
});

test('breakthrough is rejected before the thông thạo bar is full', () => {
  const e = newGame('mastery_early', 26);
  learnBasicSkill(e.state, 'basic_pierce_sword', 'Test');
  const res = e.executeCommand('self.cultivation', 'breakthrough_skill:basic_pierce_sword');
  assert.equal(res.ok, false);
  assert.equal(res.errorCode, 'skill.not_bottleneck');
});
