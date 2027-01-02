import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { MAX_EQUIPPED_SKILLS, maxSkillSlotsForRealm } from '../src/modules/skills/catalog.js';
import { computeEquippedSkillCombos, getEquippedSkillDetails } from '../src/modules/skills/mastery.js';
import { buildCombatClash } from '../src/modules/skills/combat.js';
import { buildFoeSight, buildEnemyDefenseProfile } from '../src/modules/skills/mitigation.js';
import { rollMonsterMods } from '../src/modules/monster-mods.js';
import { SUPPORT_SEALS, deriveOpponentSeals } from '../src/modules/skills/support-seals.js';
import { buildClashTurns, clashLogEntry, normalizeClashEnemies } from '../public/js/clash-turns.js';

function createFreshEngine() {
  return SimEngine.createNew({
    campaignId: 'v210-test',
    name: 'Lâm Thanh',
    scenarioCode: '184',
    seed: 12345,
    gender: 'male',
  });
}

test('realm-gated 3 -> 4 -> 5 skill slots and 4/5-skill combos work through SimEngine', () => {
  assert.equal(MAX_EQUIPPED_SKILLS, 3);
  assert.equal(maxSkillSlotsForRealm(0), 3);
  assert.equal(maxSkillSlotsForRealm(1), 4);
  assert.equal(maxSkillSlotsForRealm(2), 5);

  const engine = createFreshEngine();
  const state = engine.state;
  state.cultivation.realmTier = 2;
  state.social.learnedSkills = [
    { code: 'basic_flame_palm', nameVi: 'Xích Diễm Phần Chưởng', element: 'hỏa', targeting: 'cleave', glyph: '火' },
    { code: 'basic_whirlwind_slash', nameVi: 'Toàn Phong Hoành Tảo', element: 'mộc', targeting: 'aoe', glyph: '木' },
    { code: 'basic_breath_guard', nameVi: 'Quy Tức Hộ Thể', element: 'thủy', targeting: 'support', glyph: '水' },
    { code: 'basic_pierce_sword', nameVi: 'Nhất Điểm Phá Giáp', element: 'kim', targeting: 'single', glyph: '金' },
    { code: 'basic_earth_tremor', nameVi: 'Liệt Địa Chấn Ba', element: 'thổ', targeting: 'aoe', glyph: '土' },
  ];
  state.social.equippedSkills = [];

  for (const s of state.social.learnedSkills) {
    const res = engine.executeCommand('self.arts', `equip_skill:${s.code}`);
    assert.ok(res.ok, `Expected equip_skill:${s.code} to succeed`);
  }
  assert.equal(state.social.equippedSkills.length, 5);

  const combos = computeEquippedSkillCombos(state);
  const codes = new Set(combos.activeCombos.map((c) => c.code));
  assert.ok(codes.has('five_elements_grand_cycle'), 'Expected five_elements_grand_cycle combo');
  assert.ok(codes.has('venom_flame_detonation'), 'Expected venom_flame_detonation combo');
  assert.ok(codes.has('blood_immortal_aegis'), 'Expected blood_immortal_aegis combo');
});

test('support seal equip/unequip enforces mastery rank sockets on real social.learnedSkills state', () => {
  assert.equal(SUPPORT_SEALS.length, 12);
  const engine = createFreshEngine();
  const state = engine.state;
  state.social.learnedSkills = [{ code: 'basic_flame_palm', nameVi: 'Xích Diễm Phần Chưởng', element: 'hỏa', targeting: 'cleave' }];
  state.social.equippedSkills = ['basic_flame_palm'];
  state.social.skillMastery = { ...(state.social.skillMastery || {}), basic_flame_palm: { rank: 3, xp: 0, uses: 0 } };

  const eq1 = engine.executeCommand('self.arts', 'skill:seal:equip:basic_flame_palm:multistrike');
  assert.equal(eq1.ok, true);
  assert.match(eq1.message, /Khảm|khảm/i);

  const eq2 = engine.executeCommand('self.arts', 'skill:seal:equip:basic_flame_palm:convert_fire');
  assert.equal(eq2.ok, true);

  const eq3 = engine.executeCommand('self.arts', 'skill:seal:equip:basic_flame_palm:life_leech');
  assert.equal(eq3.ok, false);

  const equippedDetails = getEquippedSkillDetails(state);
  assert.equal(equippedDetails[0].maxSealSlots, 2);
  assert.equal(equippedDetails[0].supportSeals.length, 2);
  assert.equal(equippedDetails[0].supportSeals[0].id, 'multistrike');
  assert.ok(equippedDetails[0].supportSeals[0].nameVi);

  const un1 = engine.executeCommand('self.arts', 'skill:seal:unequip:basic_flame_palm:multistrike');
  assert.equal(un1.ok, true);
  assert.deepEqual(state.player.skillSeals.basic_flame_palm, ['convert_fire']);
});

test('buildFoeSight reads real rollMonsterMods object and previews opponent seals', () => {
  const mods = rollMonsterMods({ seed: 'v210-boss', danger: 6, isBoss: true });
  assert.ok(mods.mods.length >= 2);
  const derived = deriveOpponentSeals({ seed: 'v210-boss', monsterMods: mods, isBoss: true, realmTier: 3 });
  assert.ok(derived.length >= 2 && derived.length <= 3);

  const sight = buildFoeSight({
    titleVi: 'Xích Viêm Yêu Vương',
    threat: 120,
    defense: buildEnemyDefenseProfile({ danger: 6, element: 'hỏa' }),
    enemies: [{ id: 'b0', nameVi: 'Xích Viêm Yêu Vương', isBoss: true, power: 120 }],
    monsterMods: mods,
    appraisalLevel: 2,
  });
  assert.ok(Array.isArray(sight.opponentSealPreview));
  assert.ok(sight.opponentSealPreview.length >= 2);
  assert.ok(sight.lines.some((line) => line.startsWith('Phụ ấn địch:')));
});

test('buildCombatClash attaches valid battleSim without mutating rngState and clash-turns renders cleanly', () => {
  const engine = createFreshEngine();
  const state = engine.state;
  const rngBefore = state.meta.rngState;
  state.cultivation.daoPath = 'sword';
  state.social.learnedSkills = [{ code: 'blade_one', nameVi: 'Thanh Liên Kiếm', element: 'kim', targeting: 'single', glyph: '劍' }];
  state.social.equippedSkills = ['blade_one'];
  state.player.skillSeals = { blade_one: ['convert_thunder', 'fortify_shield'] };

  const mods = rollMonsterMods({ seed: 'clash-test', danger: 6, isBoss: true });
  const clash = buildCombatClash(state, {
    kind: 'gate',
    floor: 3,
    titleVi: 'Huyết Môn Boss',
    enemyName: 'Hắc Lôi Yêu Vương',
    playerPower: 42,
    enemyPower: 38,
    win: true,
    enemies: [{ id: 'boss-1', nameVi: 'Hắc Lôi Yêu Vương', power: 38, maxHp: 320, isBoss: true }],
    mitigation: { monsterMods: mods },
    playerBlood: { before: 120, after: 84, max: 120 },
  });

  assert.equal(state.meta.rngState, rngBefore, 'battleSim must not mutate rngState');
  assert.ok(clash.battleSim);
  assert.ok(clash.battleSim.beats.length > 0);
  assert.equal(typeof clash.battleSim.enemyEndHp, 'object');
  assert.equal(Array.isArray(clash.battleSim.enemyEndHp), false);
  assert.ok(clash.battleSim.opponentSeals.every((s) => typeof s === 'object' && s.id && s.nameVi));
  for (const beat of clash.battleSim.beats) {
    assert.ok(Array.isArray(beat.hits), 'Every beat.hits must be an array');
    if (beat.domainEvent) assert.ok(beat.domainEvent.nameVi, 'domainEvent must include nameVi');
  }

  const script = buildClashTurns(clash);
  assert.equal(script.playerHp, 84);
  assert.equal(script.turns, clash.battleSim.turns);
  const foes = normalizeClashEnemies(clash);
  for (const foe of foes) assert.equal(script.enemyHp[foe.id], 0);
  for (const beat of script.beats) {
    const row = clashLogEntry(beat, clash, foes);
    assert.ok(row.text && typeof row.text === 'string');
  }
});
