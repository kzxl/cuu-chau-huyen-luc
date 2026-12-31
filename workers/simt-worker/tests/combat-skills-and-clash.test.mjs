import test from 'node:test';
import assert from 'node:assert/strict';
import { hashCanonical } from '@kzxl/zerojs/hash';
import { SimEngine } from '../src/modules/engine.js';
import { ARENA_CHALLENGES, HERO_NPCS } from '../src/modules/character-data.js';
import {
  EQUIPPED_SKILL_CLASH_BONUS,
  MAX_EQUIPPED_SKILLS,
  ensureEquippedSkills,
  selectCombatSkill,
} from '../src/modules/combat-skills.js';
import { normalizeSettings } from '../public/js/settings.js';

// The first arena king only fights in its own city.
const KING_CITY = ARENA_CHALLENGES[0].cityId;

function newGame(id = 'combat_skills', seed = 77) {
  const e = SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed, startCityId: 45 });
  e.state.player.stamina = 120;
  e.state.player.fatigue = 0;
  e.state.cultivation.spiritQi = 60;
  return e;
}

test('learning skills auto-equips up to 3 slots and equip/unequip enforce learned & slot cap', () => {
  const e = newGame('skill_slots', 12);
  const heroes = HERO_NPCS.slice(0, 4);
  for (const h of heroes) {
    e.state.social.affinity[h.id] = 50;
    const res = e.executeCommand('social.heroes', `learn:${h.id}`);
    assert.equal(res.ok, true, res.message);
  }
  assert.equal(e.state.social.learnedSkills.length, 4);
  assert.equal(ensureEquippedSkills(e.state).length, MAX_EQUIPPED_SKILLS);

  // Attempting to equip 4th while full fails
  const full = e.executeCommand('social.letters', `equip_skill:${heroes[3].skillCode}`);
  assert.equal(full.ok, false);
  assert.equal(full.errorCode, 'skill.slots_full');

  // Unlearned skill fails
  const unknown = e.executeCommand('social.letters', 'equip_skill:nonexistent_skill');
  assert.equal(unknown.ok, false);
  assert.equal(unknown.errorCode, 'skill.not_learned');

  // Unequip then equip 4th succeeds
  const un = e.executeCommand('social.letters', `unequip_skill:${heroes[0].skillCode}`);
  assert.equal(un.ok, true, un.message);
  assert.equal(ensureEquippedSkills(e.state).length, 2);

  const eq = e.executeCommand('social.letters', `equip_skill:${heroes[3].skillCode}`);
  assert.equal(eq.ok, true, eq.message);
  assert.ok(ensureEquippedSkills(e.state).includes(heroes[3].skillCode));

  // Techniques live in the Dao arts tab; the letters no longer list them
  const letters = e.getScreen('social.letters');
  assert.equal(letters.sections.some((sec) => sec.rows.some((r) => String(r.key).startsWith('skill:'))), false);
  const arts = JSON.stringify(e.getScreen('self.arts').skills);
  assert.ok(arts.includes(heroes[0].skillCode) && arts.includes(heroes[3].skillCode));
});

test('selectCombatSkill rotates equipped skills across floors without mutating rngState', () => {
  const e = newGame('skill_rotate', 88);
  const heroes = HERO_NPCS.slice(0, 3);
  for (const h of heroes) {
    e.state.social.learnedSkills.push({
      code: h.skillCode,
      nameVi: h.skillNameVi,
      descVi: h.skillDescVi,
      teacherId: h.id,
      teacherNameVi: h.nameVi,
    });
    ensureEquippedSkills(e.state).push(h.skillCode);
  }
  const rngBefore = e.state.rngState;
  const picks = [1, 2, 3].map((floor) => selectCombatSkill(e.state, { contextKey: 'gate:1', floor }));
  assert.equal(e.state.rngState, rngBefore);
  assert.equal(new Set(picks.map((p) => p.code)).size, 3);
  for (const p of picks) {
    assert.equal(p.source, 'equipped_skill');
    assert.equal(p.powerBonus, EQUIPPED_SKILL_CLASH_BONUS);
  }
});

test('arena and gate clashes include enriched metadata and auto-skill bonus only when equipped', () => {
  const plain = newGame('clash_plain', 42);
  plain.state.player.currentCityId = KING_CITY;
  const arenaPlain = plain.executeCommand('military.arena', 'fight:1:steady');
  assert.equal(arenaPlain.ok, true);
  assert.equal(arenaPlain.clash.kind, 'arena');
  assert.ok(arenaPlain.clash.playerPortrait);
  assert.equal(arenaPlain.clash.autoSkill, null);

  const equipped = newGame('clash_equipped', 42);
  const hero = HERO_NPCS[1]; // azure_dragon_lord (sword -> slash)
  equipped.state.social.learnedSkills.push({
    code: hero.skillCode,
    nameVi: hero.skillNameVi,
    descVi: hero.skillDescVi,
    teacherId: hero.id,
    teacherNameVi: hero.nameVi,
  });
  ensureEquippedSkills(equipped.state).push(hero.skillCode);
  equipped.state.player.currentCityId = KING_CITY;
  const arenaEq = equipped.executeCommand('military.arena', 'fight:1:steady');
  assert.equal(arenaEq.ok, true);
  assert.equal(arenaEq.clash.kind, 'arena');
  assert.equal(arenaEq.clash.autoSkill?.code, hero.skillCode);
  assert.equal(arenaEq.clash.autoSkill?.source, 'equipped_skill');
  assert.equal(arenaEq.clash.autoSkill?.powerBonus, EQUIPPED_SKILL_CLASH_BONUS);
  // Learned skill (+6 passive in computeCombatBreakdown) + equipped clash bonus (+4) = +10 over plain
  assert.equal(arenaEq.clash.playerPower, arenaPlain.clash.playerPower + 6 + EQUIPPED_SKILL_CLASH_BONUS);
  assert.equal(arenaEq.clash.autoSkill?.nameVi != null, true);
  assert.doesNotMatch(arenaEq.message, /Giáp địch|Tự tung/);

  // Gate clash
  const gate = equipped.state.worldSim.gates.find((g) => g.anchorCityId === 45 && g.rank === 'E') || equipped.state.worldSim.gates[0];
  assert.equal(equipped.executeCommand('world.realms', `gate:enter:${gate.id}`).ok, true);
  const gateHit = equipped.executeCommand('world.realms', 'gate:act:advance');
  assert.equal(gateHit.ok, true);
  assert.equal(gateHit.clash.kind, 'gate');
  assert.equal(gateHit.clash.autoSkill?.code, hero.skillCode);
  assert.ok(gateHit.clash.equippedSkills.length === 1);
});

test('settings autoSkill defaults to true and normalizes false', () => {
  assert.equal(normalizeSettings(null, false).autoSkill, true);
  assert.equal(normalizeSettings({ autoSkill: false }).autoSkill, false);
  assert.equal(normalizeSettings({ autoSkill: true }).autoSkill, true);
});

test('seeded determinism holds for fights with equipped skills', () => {
  const stripMetaTime = (snap) => {
    const copy = structuredClone(snap);
    delete copy.meta.createdUtc;
    delete copy.meta.lastPlayedUtc;
    return copy;
  };
  const a = newGame('det_clash', 303);
  const b = newGame('det_clash', 303);
  const hero = HERO_NPCS[0];
  for (const e of [a, b]) {
    e.state.social.learnedSkills.push({ code: hero.skillCode, nameVi: hero.skillNameVi, teacherId: hero.id });
    ensureEquippedSkills(e.state).push(hero.skillCode);
    e.state.player.currentCityId = KING_CITY;
  }
  const ra = a.executeCommand('military.arena', 'fight:1:steady');
  const rb = b.executeCommand('military.arena', 'fight:1:steady');
  assert.deepEqual(ra.clash, rb.clash);
  assert.equal(hashCanonical(stripMetaTime(a.serialize())), hashCanonical(stripMetaTime(b.serialize())));
});
