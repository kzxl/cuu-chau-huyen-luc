import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import {
  BASIC_SKILLS,
  ELEMENT_LABELS_VI,
  EQUIPPED_SKILL_CLASH_BONUS,
  HERO_SKILL_SUPPORT,
  MASTERY_RANKS,
  ROLE_LABELS_VI,
  SKILL_EVOLUTIONS,
  SKILL_TARGETING,
  computeElementalMatchup,
  computeTacticalThresholdCut,
  ensureEquippedSkills,
  getAwakeningChancePermille,
  getSkillMastery,
  getSkillMeta,
  learnBasicSkill,
  pickGateSkillDrop,
  recordSkillUse,
  resolveBiomeElement,
  selectCombatSkill,
} from '../src/modules/combat-skills.js';

function newGame(id = 'skill_roles', seed = 77) {
  const e = SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed, startCityId: 5 });
  e.state.player.stamina = 120;
  e.state.player.maxStamina = 120;
  e.state.player.fatigue = 0;
  e.state.cultivation.spiritQi = 60;
  e.state.ledger.liquid = 1000;
  return e;
}

test('all 20 hero skills and 8 basic skills have targeting, element, grade, and role metadata', () => {
  assert.equal(HERO_NPCS.length, 20);
  assert.equal(BASIC_SKILLS.length, 8);
  assert.equal(BASIC_SKILLS.filter((s) => s.grade === 'pham').length, 4);
  assert.equal(BASIC_SKILLS.filter((s) => s.grade === 'hoang').length, 4);

  for (const h of HERO_NPCS) {
    assert.ok(SKILL_TARGETING[h.skillCode], `missing targeting for hero ${h.skillCode}`);
    const meta = getSkillMeta({ code: h.skillCode, teacherId: h.id, nameVi: h.skillNameVi });
    assert.ok(meta.element && meta.elementLabelVi);
    assert.ok(meta.roleLabelVi);
    if (meta.targeting === 'support') {
      assert.ok(HERO_SKILL_SUPPORT[h.skillCode], `missing supportEffect for hero ${h.skillCode}`);
    }
  }
  for (const s of BASIC_SKILLS) {
    assert.equal(SKILL_TARGETING[s.code], s.targeting);
    const meta = getSkillMeta(s);
    assert.equal(meta.grade, s.grade);
    assert.ok(meta.effectSummaryVi.length > 0);
  }
});

test('bazaar sells Pham basic skills at tier 0 and locks Hoang until Luyen Khi (tier 1)', () => {
  const e = newGame('buy_basic_skill', 15);
  const liquidBefore = e.state.ledger.liquid;

  const bazaar = e.getScreen('trade.bazaar');
  const manualSec = bazaar.sections.find((s) => String(s.heading || '').includes('Sạp Bí Kíp'));
  assert.ok(manualSec);
  assert.equal(manualSec.rows.length, 8);

  // Pham skill buys cleanly at tier 0 and auto-equips into slot 1
  const buyPham = e.executeCommand('trade.bazaar', 'buy_skill:basic_whirlwind_slash');
  assert.equal(buyPham.ok, true, buyPham.message);
  assert.equal(e.state.ledger.liquid, liquidBefore - 75);
  assert.ok(ensureEquippedSkills(e.state).includes('basic_whirlwind_slash'));

  // Hoang skill blocked at tier 0
  const blockedHoang = e.executeCommand('trade.bazaar', 'buy_skill:basic_earth_tremor');
  assert.equal(blockedHoang.ok, false);
  assert.equal(blockedHoang.errorCode, 'skill.realm_locked');

  // Unlocks at Luyen Khi (tier 1)
  e.state.cultivation.realmTier = 1;
  const buyHoang = e.executeCommand('trade.bazaar', 'buy_skill:basic_earth_tremor');
  assert.equal(buyHoang.ok, true, buyHoang.message);
  assert.ok(ensureEquippedSkills(e.state).includes('basic_earth_tremor'));
});

test('awakening chance scales with attributes and same-element insight, not failed tries', () => {
  const e = newGame('awake_formula', 22);
  e.state.player.attributes.war = 50;
  e.state.player.attributes.con = 50;
  e.state.player.attributes.lck = 50;
  assert.equal(getAwakeningChancePermille(e.state, 'basic_whirlwind_slash'), 250);

  e.state.player.attributes.war = 60; // +120
  e.state.player.attributes.con = 55; // +40
  e.state.player.attributes.lck = 60; // +50
  assert.equal(getAwakeningChancePermille(e.state, 'basic_whirlwind_slash'), 460);

  e.state.social.skillAttempts = { basic_whirlwind_slash: 10 };
  assert.equal(getAwakeningChancePermille(e.state, 'basic_whirlwind_slash'), 460);

  e.state.social.skillInsight = { basic_whirlwind_slash: 2 };
  assert.equal(getAwakeningChancePermille(e.state, 'basic_whirlwind_slash'), 540);

  e.state.player.attributes.war = 10;
  e.state.player.attributes.con = 10;
  e.state.player.attributes.lck = 10;
  e.state.social.skillAttempts = {};
  e.state.social.skillInsight = {};
  assert.equal(getAwakeningChancePermille(e.state, 'basic_whirlwind_slash'), 50);
});

test('practice_skill awakens deterministically while advancing a day and trains mastery', () => {
  const e = newGame('practice_mastery', 33);
  e.state.player.attributes.war = 90;
  e.state.player.attributes.con = 90;
  e.state.player.attributes.lck = 90;
  e.state.social.skillAttempts = { basic_whirlwind_slash: 5 };
  const rngBefore = e.state.rngState;

  // Attempt until awakened (max 5 tries with 95% chance, deterministic)
  let awakened = false;
  for (let i = 0; i < 6; i += 1) {
    e.state.player.stamina = 120;
    e.state.player.fatigue = 0;
    const res = e.executeCommand('self.cultivation', 'practice_skill:basic_whirlwind_slash');
    assert.equal(res.ok, true, res.message);
    assert.ok(res.daysAdvanced >= 1);
    if (e.state.social.learnedSkills.some((s) => s.code === 'basic_whirlwind_slash')) {
      awakened = true;
      break;
    }
  }
  assert.equal(awakened, true);
  assert.notEqual(e.state.rngState, rngBefore, 'practice advances world simulation and its RNG');

  // Practice raises the luyện track. Thông thạo only moves when the skill is used.
  const before = getSkillMastery(e.state, 'basic_whirlwind_slash');
  assert.equal(before.rank, 1);
  assert.equal(before.powerBonus, EQUIPPED_SKILL_CLASH_BONUS);
  const masteryXpBefore = before.xp;

  e.state.player.stamina = 120;
  e.state.player.fatigue = 0;
  const practice = e.executeCommand('self.cultivation', 'practice_skill:basic_whirlwind_slash');
  assert.ok(practice.daysAdvanced >= 1);
  const after = getSkillMastery(e.state, 'basic_whirlwind_slash');
  assert.equal(after.xp, masteryXpBefore);
  assert.equal(after.rank, 1);
  assert.equal(after.trainXp, 15);

  e.state.social.skillMastery.basic_whirlwind_slash.rank = 2;
  e.state.social.skillMastery.basic_whirlwind_slash.xp = 0;
  const r2 = getSkillMastery(e.state, 'basic_whirlwind_slash');
  assert.equal(r2.rank, 2);
  assert.equal(r2.nameVi, MASTERY_RANKS[1].nameVi);
  assert.equal(r2.powerBonus, 5);
  assert.equal(r2.effectMult, 1.15);
});

test('mastery rank scales tactical threshold cuts and powerBonus', () => {
  const e = newGame('mastery_scale', 44);
  learnBasicSkill(e.state, 'basic_whirlwind_slash', 'Test');
  const pack = [
    { id: 'm1', power: 40, isBoss: false },
    { id: 'm2', power: 40, isBoss: false },
    { id: 'm3', power: 20, isBoss: false },
  ];
  const cutR1 = computeTacticalThresholdCut(pack, { targetingMode: 'aoe', effectMult: 1.0 });
  const cutR3 = computeTacticalThresholdCut(pack, { targetingMode: 'aoe', effectMult: 1.3 });
  assert.equal(cutR1.cut, 30);
  assert.equal(cutR3.cut, 39);

  e.state.social.skillMastery.basic_whirlwind_slash.rank = 4;
  e.state.social.skillMastery.basic_whirlwind_slash.xp = 0;
  const m = getSkillMastery(e.state, 'basic_whirlwind_slash');
  assert.equal(m.rank, 4);
  assert.ok(m.powerBonus >= 8);
});

test('support skill auto-prioritizes when fatigued and reduces fatigue + restores stamina', () => {
  const e = newGame('support_auto', 66);
  learnBasicSkill(e.state, 'basic_whirlwind_slash', 'Test');
  learnBasicSkill(e.state, 'basic_breath_guard', 'Test');
  assert.equal(ensureEquippedSkills(e.state).length, 2);

  const pack = [
    { id: 'm1', power: 25, isBoss: false },
    { id: 'm2', power: 25, isBoss: false },
  ];
  // Healthy -> favors AoE vs pack
  e.state.player.fatigue = 10;
  e.state.player.stamina = 100;
  assert.equal(selectCombatSkill(e.state, { contextKey: 'g:1', floor: 1, enemies: pack }).targeting, 'aoe');

  // Strained -> favors Support
  e.state.player.fatigue = 55;
  e.state.player.stamina = 40;
  assert.equal(selectCombatSkill(e.state, { contextKey: 'g:1', floor: 1, enemies: pack }).targeting, 'support');

  // Fighting in Arena with strained player triggers support recovery & mastery XP
  const beforeStam = e.state.player.stamina;
  const beforeFatigue = e.state.player.fatigue;
  const res = e.executeCommand('military.arena', 'fight:1:steady');
  assert.equal(res.ok, true);
  assert.equal(res.clash.autoSkill?.targeting, 'support');
  assert.ok(res.clash.supportResult?.fatigueRelief > 0);
  assert.ok(res.clash.supportResult?.staminaGain > 0);
  assert.ok(res.clash.masteryUpdate?.xp > 0);
  assert.notEqual(res.message.indexOf('Hộ thể:'), -1);
  // Support relieved fatigue and restored stamina before final post-fight deltas
  assert.ok(e.state.player.fatigue < beforeFatigue + (res.clash.win ? 8 : 12));
  assert.ok(e.state.player.stamina > beforeStam - (res.clash.win ? 6 : 18));
});

test('elemental biome matchup computes advantage/disadvantage cleanly without mutating rngState', () => {
  assert.equal(resolveBiomeElement({ regionVi: 'Lôi Vực' }), 'lôi');
  assert.equal(resolveBiomeElement({ regionVi: 'Đông Hải' }), 'thủy');
  assert.equal(resolveBiomeElement({ regionVi: 'Trung Nguyên' }, 'jade'), 'mộc');
  assert.equal(resolveBiomeElement({ regionVi: 'Trung Nguyên' }, 'crimson'), 'hỏa');

  const adv = computeElementalMatchup('kim', 'mộc', 1);
  assert.equal(adv.relation, 'advantage');
  assert.equal(adv.powerDelta, 6);

  const advR3 = computeElementalMatchup('kim', 'mộc', 3);
  assert.equal(advR3.powerDelta, 10);

  const dis = computeElementalMatchup('mộc', 'kim', 1);
  assert.equal(dis.relation, 'disadvantage');
  assert.equal(dis.powerDelta, -4);

  const neutral = computeElementalMatchup('mộc', 'mộc', 1);
  assert.equal(neutral.relation, 'neutral');
  assert.equal(neutral.powerDelta, 0);
});

test('pickGateSkillDrop guarantees a basic skill early when learnedSkills < 2 without mutating rngState', () => {
  const e = newGame('gate_drop', 88);
  const rngBefore = e.state.rngState;
  const drop1 = pickGateSkillDrop(e.state, { gateId: 1, rank: 'E' });
  assert.ok(drop1);
  assert.equal(drop1.grade, 'pham');
  assert.equal(e.state.rngState, rngBefore);

  learnBasicSkill(e.state, drop1.code, 'Drop 1');
  const drop2 = pickGateSkillDrop(e.state, { gateId: 2, rank: 'D' });
  assert.ok(drop2);
  assert.notEqual(drop2.code, drop1.code);
  assert.equal(e.state.rngState, rngBefore);
});

test('Dao Phap is its own screen with 3 skill slots, and the character sheet no longer repeats them', async () => {
  const e = newGame('dao_than_skills', 99);
  learnBasicSkill(e.state, 'basic_pierce_sword', 'Phường Thị');
  const { skills } = e.getScreen('self.arts');
  assert.equal('skills' in e.getScreen('self.cultivation').characterSheet, false);
  assert.ok(skills);
  assert.equal(skills.maxSlots, 3);
  assert.equal(skills.equipped.length, 1);
  assert.equal(skills.equipped[0].code, 'basic_pierce_sword');
  assert.equal(skills.equipped[0].mastery.rank, 1);
  assert.equal(skills.comprehendable.length, 7);

  const renderer = await readFile(new URL('../public/js/screen-renderer.js', import.meta.url), 'utf8');
  assert.match(renderer, /renderDaoSkills/);
  assert.match(renderer, /Kỹ năng chiến đấu/);
  assert.match(renderer, /Thông thạo ·/);
  assert.match(renderer, /Luyện ·/);
  assert.match(renderer, /breakthrough_skill/);
  assert.match(renderer, /Lĩnh ngộ \$\{sk\.chancePct\}%/);
  assert.doesNotMatch(renderer, /Lĩnh ngộ \(\$\{sk\.chancePct\}%\)/);
});

test('every skill tag has its own icon, and learnable skills carry their seal glyph', async () => {
  const e = newGame('skill_tag_icons', 7);
  const { skills } = e.getScreen('self.arts');
  assert.ok(skills.comprehendable.every((sk) => sk.glyph));
  const sections = await readFile(new URL('../public/js/screen-sections.js', import.meta.url), 'utf8');
  const keys = [
    ...Object.keys(ROLE_LABELS_VI).map((k) => `role-${k}`),
    ...Object.keys(ELEMENT_LABELS_VI).map((k) => `el-${k}`),
    ...Object.keys(SKILL_EVOLUTIONS).map((k) => `evo-${k}`),
  ];
  for (const key of keys) assert.ok(sections.includes(`'${key}':`), key);
});
