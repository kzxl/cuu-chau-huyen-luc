import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildClashTurns, clashBeatTiming, clashLogEntry, clashPace, normalizeClashEnemies, skillCastPercents } from '../public/js/clash-turns.js';
import { hashCanonical } from '@kzxl/zerojs/hash';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import {
  SKILL_TARGETING,
  computeTacticalThresholdCut,
  ensureEquippedSkills,
  selectCombatSkill,
} from '../src/modules/combat-skills.js';
import { buildGateEncounter } from '../src/modules/gates.js';
import { ensureInitialProposal, executeNpcInteractionCommand } from '../src/modules/npc-interactions.js';

function newGame(id = 'multi_enemy', seed = 77) {
  const e = SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed, startCityId: 45 });
  e.state.player.stamina = 120;
  e.state.player.fatigue = 0;
  e.state.cultivation.spiritQi = 60;
  return e;
}

test('SKILL_TARGETING covers all 20 Hero skillCodes', () => {
  assert.equal(HERO_NPCS.length, 20);
  for (const hero of HERO_NPCS) {
    assert.ok(SKILL_TARGETING[hero.skillCode], `missing targeting for ${hero.skillCode}`);
  }
});

test('buildGateEncounter spawns 2-4 pack on floors 1-2, boss+adds on floor 3, and sums to baseThreshold', () => {
  const e = newGame('gate_pack', 101);
  for (const step of [1, 2, 3]) {
    for (const isRedGate of [false, true]) {
      const session = { gateId: 7, step, rank: 'C', danger: 3, isRedGate };
      const base = 70 + step * 15;
      const rngBefore = e.state.rngState;
      const enemies = buildGateEncounter(e.state, session, base);
      assert.equal(e.state.rngState, rngBefore, 'buildGateEncounter must not mutate rngState');
      assert.ok(enemies.length >= 2 && enemies.length <= 4, `unexpected count ${enemies.length}`);
      const sum = enemies.reduce((s, u) => s + u.power, 0);
      assert.equal(sum, base, 'apportionment must sum exactly to baseThreshold');
      if (step === 3) {
        assert.equal(enemies.filter((u) => u.isBoss).length, 1);
      } else {
        assert.equal(enemies.filter((u) => u.isBoss).length, 0);
      }
    }
  }
});

test('selectCombatSkill favors AoE vs pack and Single vs boss+1 add without mutating rngState', () => {
  const e = newGame('skill_pick_multi', 55);
  const aoeHero = HERO_NPCS.find((h) => h.skillCode === 'bagua_astral_array');
  const singleHero = HERO_NPCS.find((h) => h.skillCode === 'sky_piercer_halberd');
  for (const h of [aoeHero, singleHero]) {
    e.state.social.learnedSkills.push({ code: h.skillCode, nameVi: h.skillNameVi, teacherId: h.id });
    ensureEquippedSkills(e.state).push(h.skillCode);
  }
  const rngBefore = e.state.rngState;

  const pack = [
    { id: 'm1', power: 20, isBoss: false },
    { id: 'm2', power: 20, isBoss: false },
    { id: 'm3', power: 20, isBoss: false },
  ];
  const bossDuo = [
    { id: 'boss', power: 60, isBoss: true },
    { id: 'm1', power: 20, isBoss: false },
  ];
  const pickedPack = selectCombatSkill(e.state, { contextKey: 'gate:1', floor: 1, enemies: pack });
  const pickedBoss = selectCombatSkill(e.state, { contextKey: 'gate:1', floor: 3, enemies: bossDuo });
  assert.equal(pickedPack.targeting, 'aoe');
  assert.equal(pickedBoss.targeting, 'single');
  assert.equal(e.state.rngState, rngBefore);
});

test('computeTacticalThresholdCut applies AoE/Cleave/Single cuts on groups and 0 on solo', () => {
  const solo = [{ id: 'e0', power: 50, isBoss: false }];
  assert.equal(computeTacticalThresholdCut(solo, { targetingMode: 'aoe' }).cut, 0);
  assert.equal(computeTacticalThresholdCut(solo, { targetingMode: 'single' }).cut, 0);

  const pack = [
    { id: 'm1', power: 30, isBoss: false },
    { id: 'm2', power: 20, isBoss: false },
    { id: 'm3', power: 10, isBoss: false },
  ];
  assert.equal(computeTacticalThresholdCut(pack, { targetingMode: 'aoe' }).cut, 18); // round(60 * 0.30)
  assert.equal(computeTacticalThresholdCut(pack, { targetingMode: 'cleave' }).cut, 10); // round(50 * 0.20)
  assert.equal(computeTacticalThresholdCut(pack, { targetingMode: 'single' }).cut, 0);

  const bossPack = [
    { id: 'boss', power: 60, isBoss: true },
    { id: 'm1', power: 20, isBoss: false },
  ];
  assert.equal(computeTacticalThresholdCut(bossPack, { targetingMode: 'single' }).cut, 9); // round(60 * 0.15)
});

test('Gate clash returns 1-vs-N pack with tactical cut while Arena stays solo', () => {
  const e = newGame('gate_vs_arena', 42);
  const aoeHero = HERO_NPCS.find((h) => h.skillCode === 'bagua_astral_array');
  e.state.social.learnedSkills.push({ code: aoeHero.skillCode, nameVi: aoeHero.skillNameVi, teacherId: aoeHero.id });
  ensureEquippedSkills(e.state).push(aoeHero.skillCode);

  e.state.player.currentCityId = 5; // the king's city
  const arena = e.executeCommand('military.arena', 'fight:1:steady');
  assert.equal(arena.ok, true);
  assert.equal(arena.clash.formation, 'solo');
  assert.equal(arena.clash.enemies.length, 1);
  assert.equal(arena.clash.targeting.cut, 0);

  const gate = e.state.worldSim.gates.find((g) => g.anchorCityId === 45 && g.rank === 'E') || e.state.worldSim.gates[0];
  assert.equal(e.executeCommand('world.realms', `gate:enter:${gate.id}`).ok, true);
  const hit = e.executeCommand('world.realms', 'gate:act:advance');
  assert.equal(hit.ok, true);
  assert.equal(hit.clash.formation, 'pack');
  assert.ok(hit.clash.enemies.length >= 2 && hit.clash.enemies.length <= 4);
  const sum = hit.clash.enemies.reduce((s, u) => s + u.power, 0);
  assert.equal(sum, hit.clash.baseEnemyPower);
  assert.equal(hit.clash.targeting.mode, 'aoe');
  assert.ok(hit.clash.targeting.cut > 0);
  assert.equal(hit.clash.mitigation.rawEnemyThreat, hit.clash.baseEnemyPower - hit.clash.targeting.cut);
  assert.equal(hit.clash.enemyPower, hit.clash.mitigation.effectiveEnemyThreat);
  assert.equal(e.state.activeSession?.enemies, undefined, 'must not persist enemies in activeSession');
});

test('seeded determinism holds for 1-vs-N gate clashes', () => {
  const stripMetaTime = (snap) => {
    const copy = structuredClone(snap);
    delete copy.meta.createdUtc;
    delete copy.meta.lastPlayedUtc;
    return copy;
  };
  const a = newGame('det_1vn', 909);
  const b = newGame('det_1vn', 909);
  for (const e of [a, b]) {
    const gate = e.state.worldSim.gates[0];
    e.executeCommand('world.realms', `gate:enter:${gate.id}`);
  }
  const ra = a.executeCommand('world.realms', 'gate:act:skill');
  const rb = b.executeCommand('world.realms', 'gate:act:skill');
  assert.deepEqual(ra.clash, rb.clash);
  assert.equal(hashCanonical(stripMetaTime(a.serialize())), hashCanonical(stripMetaTime(b.serialize())));
});

test('npc-interactions Spar reads combat.total instead of undefined totalPower', () => {
  const e = newGame('spar_edge_fix', 77);
  e.state.player.attributes.war = 95;
  e.state.cultivation.realmTier = 2;
  assert.ok(computeCombatBreakdown(e.state).total >= 85);

  ensureInitialProposal(e.state);
  const hero = HERO_NPCS[0];
  e.state.social.affinity[hero.id] = 20;
  const prop = {
    id: 999,
    kind: 'spar_challenge',
    npcId: hero.id,
    npcNameVi: hero.nameVi,
    cityId: e.state.player.currentCityId,
    expiresDay: e.state.clock.dayIndex + 5,
    titleVi: 'Chiến thư',
    bodyVi: 'Luận đạo',
  };
  e.state.worldSim.npcProposals.push(prop);
  const res = executeNpcInteractionCommand(e.state, 'npc_prop:accept:999');
  assert.ok(res.message);
  assert.equal(e.state.activeSession?.kind, 'npc_spar');
  assert.equal(e.state.activeSession.playerEdge, 4);
});

test('UI uses scaleX HP bars, 1-vs-N fallback, and managed timer cleanup', async () => {
  const appJs = await readFile(new URL('../public/js/app.js', import.meta.url), 'utf8');
  const appCss = await readFile(new URL('../public/styles/app.css', import.meta.url), 'utf8');
  const mobileCss = await readFile(new URL('../public/styles/mobile.css', import.meta.url), 'utf8');
  assert.match(appCss, /\.clash-hp-fill[\s\S]*?transform:\s*scaleX\(var\(--hp,\s*1\)\)/);
  assert.match(appJs, /buildClashTurns\(clash, state\.settings\.autoSkill !== false\)/);
  assert.doesNotMatch(appJs, /prefersReducedMotion\(\)\) \{\s*revealVerdict/, 'reduced motion must not skip the fight');
  assert.match(appJs, /const timers = new Set\(\)/);
  assert.match(appJs, /clearTimers\(\)/);
  assert.match(appJs, /clash-enemy-grid/);
  assert.match(appJs, /clashLogEntry\(beat, clash, enemies\)/);
  assert.match(appJs, /Thi triển \$\{pct\}%/);
  assert.match(appJs, /fillLog\(\)/);
  assert.match(appJs, /log\.setAttribute\('aria-live', 'polite'\)/);
  assert.doesNotMatch(appJs, /stage\.setAttribute\('aria-live'/);
  assert.match(appCss, /\.clash-log-line\.is-deal/);
  assert.match(appCss, /\.clash-log\s*\{[^}]*height:\s*11\.5em/);
  assert.match(mobileCss, /\.clash-log\s*\{[^}]*height:\s*10\.5em/);
  assert.match(mobileCss, /\.clash-arena\.is-multi/);
});

test('each blow logs damage dealt or damage taken, and cast share follows the turns a skill is used', () => {
  const autoSkill = { code: 's1', nameVi: 'Hỏa Vũ', glyph: '火', vfx: 'flame', targeting: 'aoe', source: 'equipped_skill' };
  const daoTech = { path: 'sword', nameVi: 'Kiếm Ý', glyph: '劍', vfx: 'slash' };
  const clash = clashOf(3, { autoSkill, daoTech, playerBlood: { before: 100, after: 88, max: 100 } });
  const script = buildClashTurns(clash);
  const enemies = normalizeClashEnemies(clash);
  const player = script.beats.find((beat) => beat.side === 'player');
  const dealt = clashLogEntry(player, clash, enemies);
  const dealtSum = player.hits.reduce((sum, hit) => sum + hit.damage, 0);
  assert.equal(dealt.tone, 'deal');
  assert.match(dealt.text, new RegExp(`gây ${dealtSum}$`));
  assert.ok(player.hits.every((hit) => dealt.detail.includes(`−${hit.damage}`)));

  const counter = script.beats.find((beat) => beat.side === 'enemy');
  const taken = clashLogEntry(counter, clash, enemies);
  assert.equal(taken.tone, 'take');
  assert.match(taken.text, new RegExp(`nhận ${counter.playerDamage}$`));

  const cast = skillCastPercents(script);
  assert.equal(cast.total, script.turns);
  assert.equal(cast.counts.s1, 2);
  assert.equal(cast.pct.s1, Math.round((2 / script.turns) * 100));
  assert.equal(cast.counts['dao:sword'], 1);
  assert.equal(skillCastPercents(buildClashTurns(clash, false)).pct.s1, undefined);
});

const pack = (n) => Array.from({ length: n }, (_, i) => ({ id: `e${i}`, nameVi: `Yêu ${i}`, power: 10 + i * 5, isBoss: i === n - 1 }));
const clashOf = (n, extra = {}) => ({
  playerName: 'Lữ Khách', playerPower: 72, enemyPower: 51, win: true, enemies: pack(n),
  primaryEnemyId: `e${n - 1}`, targeting: { mode: 'single', hitIds: [`e${n - 1}`] }, ...extra,
});

test('a battle plays as turns: the player strikes, then every enemy still standing strikes back alone', () => {
  for (const win of [true, false]) {
    for (const n of [1, 2, 3, 4]) {
      for (const mode of ['single', 'cleave', 'aoe']) {
        const label = `${n} enemies, ${mode}, ${win ? 'win' : 'loss'}`;
        const { turns, beats, playerHp, enemyHp } = buildClashTurns(clashOf(n, { win, targeting: { mode, hitIds: [`e${n - 1}`] } }));
        assert.ok(turns >= 3, label);
        const hp = Object.fromEntries(pack(n).map((e) => [e.id, 100]));
        let player = 100;
        for (let turn = 1; turn <= turns; turn += 1) {
          const own = beats.filter((b) => b.turn === turn);
          assert.equal(own[0].side, 'player', label);
          assert.equal(own.filter((b) => b.side === 'player').length, 1, label);
          for (const hit of own[0].hits) {
            assert.ok(hp[hit.enemyId] > 0, `${label}: struck a fallen enemy`);
            assert.ok(hit.damage > 0, label);
            hp[hit.enemyId] -= hit.damage;
            assert.equal(hit.hpAfter, hp[hit.enemyId], label);
            assert.equal(hit.downed, hp[hit.enemyId] === 0, label);
          }
          const standing = Object.keys(hp).filter((id) => hp[id] > 0);
          assert.deepEqual(own.slice(1).map((b) => b.attackerIds[0]), standing, `${label}: turn ${turn} counter-attacks`);
          for (const blow of own.slice(1)) {
            player -= blow.playerDamage;
            assert.equal(blow.playerHp, player, label);
          }
        }
        assert.equal(player, playerHp, label);
        assert.deepEqual(hp, enemyHp, label);
        assert.equal(Object.values(hp).every((v) => v === 0), win, label);
        if (!win) assert.equal(beats.at(-1).side, 'enemy', label);
      }
    }
  }
});

test('battle pacing leaves time to read each blow without dragging on, and the fast setting halves it', () => {
  const lengthOf = (clash, fast) => {
    const script = buildClashTurns(clash);
    const pace = clashPace(script.beats, clash.enemies.length);
    return script.beats
      .map((b) => clashBeatTiming(b, clash.enemies.length, fast, pace))
      .reduce((sum, t) => sum + t.windUp + t.hold, 0);
  };
  for (const n of [1, 2, 3, 4]) {
    const normal = lengthOf(clashOf(n), false);
    assert.ok(normal >= 5000 && normal <= 16000, `${n} enemies last ${normal}ms`);
    assert.ok(lengthOf(clashOf(n), true) <= normal / 2);
    const lost = lengthOf(clashOf(n, { win: false }), false);
    assert.ok(lost <= 16000, `${n} enemies losing last ${lost}ms`);
  }
});

test('skills and the Dao technique take their own turns', () => {
  const autoSkill = { code: 's1', nameVi: 'Hỏa Vũ', glyph: '火', vfx: 'flame', targeting: 'aoe', source: 'equipped_skill' };
  const daoTech = { path: 'sword', nameVi: 'Kiếm Ý', glyph: '劍', vfx: 'slash' };
  const names = (script) => script.beats.filter((b) => b.side === 'player').map((b) => b.skillName);
  assert.deepEqual(names(buildClashTurns(clashOf(3, { autoSkill, daoTech }))), ['Hỏa Vũ', 'Kiếm Ý', 'Hỏa Vũ']);
  assert.deepEqual(names(buildClashTurns(clashOf(3, { autoSkill }), false)), ['', '', '']);
});

test('the battle scene shows the real vital energy before and after the fight', () => {
  const script = buildClashTurns(clashOf(3, { playerBlood: { before: 101, after: 93, max: 117 } }));
  assert.deepEqual([script.playerStart, script.playerMax, script.playerHp], [101, 117, 93]);
  assert.equal(script.beats.at(-1).playerHp, 93);
  assert.equal(script.beats.reduce((sum, b) => sum + b.playerDamage, 0), 8);
  const unhurt = buildClashTurns(clashOf(2, { playerBlood: { before: 117, after: 117, max: 117 } }));
  assert.ok(unhurt.beats.filter((b) => b.side === 'enemy').every((b) => b.playerDamage === 0 && !b.outcome.includes('mất')));

  const e = newGame('blood', 5);
  e.executeCommand('world.map', `wild:enter:city:${e.state.player.currentCityId}`);
  Object.assign(e.state.activeSession.encounter, { kind: 'pack', resolved: false });
  const metric = e.state.activeSession.metrics[0];
  assert.equal(metric.label, 'Khí huyết');
  assert.equal(metric.value, `${e.state.player.stamina}/${e.state.player.maxStamina}`);
  const before = e.state.player.stamina;
  const res = e.executeCommand('world.chronicle', 'wild:act:fight');
  assert.ok(res.clash, 'fighting a pack yields a battle scene');
  assert.deepEqual(res.clash.playerBlood, { before, after: e.state.player.stamina, max: e.state.player.maxStamina });
});

test('a rift left half done leads the realms screen and can be resumed from there', () => {
  const e = newGame('resume_gate', 12);
  assert.notEqual(e.getScreen('world.realms').sections[0].heading, 'Đang khám phá');
  assert.equal(e.executeCommand('world.realms', 'session:resume').ok, false);

  const gate = e.state.worldSim.gates[0];
  assert.ok(e.executeCommand('world.realms', `gate:enter:${gate.id}`).ok);
  const screen = e.getScreen('world.realms');
  const [underway, gates] = screen.sections;
  assert.equal(underway.heading, 'Đang khám phá');
  assert.equal(underway.rows[0].title, e.state.activeSession.titleVi);
  assert.ok(underway.rows[0].cells.some((cell) => cell.startsWith('Khí huyết ')));
  assert.equal(gates.rows.some((row) => row.key === `gate:${gate.id}`), false, 'listed once, not twice');
  assert.equal(screen.filterChips.find((chip) => chip.key === 'gate').count, e.state.worldSim.gates.length);

  const before = JSON.stringify(e.state.activeSession);
  for (const command of ['session:resume', `gate:enter:${gate.id}`]) {
    const res = e.executeCommand('world.realms', command);
    assert.ok(res.ok, command);
    assert.equal(res.sessionUpdated, true, `${command} reopens the panel`);
    assert.equal(JSON.stringify(e.state.activeSession), before, `${command} changes nothing`);
  }
});
