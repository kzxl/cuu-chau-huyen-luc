import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { ensureCultivationState } from '../src/core/state.js';
import { CULTIVATION_TIERS } from '../src/core/world-data.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { ensureEquippedSkills, selectCombatSkill } from '../src/modules/combat-skills.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import { buildBreakthroughRitualView, executeBreakthroughRitual } from '../src/modules/world/breakthrough-ritual.js';
import { getCultivationPacingSummary } from '../src/modules/world/cultivation.js';
import { renderArtsHub } from '../src/modules/hubs/self-hubs.js';
import {
  COMMAND_ROUTES,
  ENGINE_COMMAND_HANDLERS,
  ENGINE_COMMAND_REGISTRY,
  resolveCommandRoute,
} from '../src/modules/engine/command-registry.js';
import {
  QI_LANES,
  computeQiCircuitBonuses,
  getQiCircuitSkillOverride,
} from '../src/modules/qi-circuit.js';

const round2 = (x) => Math.round(x * 100) / 100;

function newGame(id = 'qi_int', seed = 77) {
  const e = SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed, startCityId: 45 });
  e.state.player.stamina = 120;
  e.state.player.fatigue = 0;
  return e;
}

function equipHeroSkills(state, count = 3) {
  for (const h of HERO_NPCS.slice(0, count)) {
    state.social.learnedSkills.push({
      code: h.skillCode,
      nameVi: h.skillNameVi,
      descVi: h.skillDescVi,
      teacherId: h.id,
      teacherNameVi: h.nameVi,
    });
    ensureEquippedSkills(state).push(h.skillCode);
  }
}

function breakthroughState(seed = 91) {
  const e = SimEngine.createNew({ campaignId: `qi-bt-${seed}`, name: 'Lâm Trần', scenarioCode: '184', seed });
  const s = e.state;
  const c = ensureCultivationState(s);
  Object.assign(c, {
    realmTier: 4,
    subStage: 3,
    cultivationExp: CULTIVATION_TIERS[4].expMax,
    foundation: 80,
    // Maxed heart demon and toxicity push the raw total below 0%, so the attempt always fails.
    heartDemon: 100,
    pillToxicity: 100,
    breakthroughAttempts: 0,
    realmQualities: [],
    daoPath: null,
    rootGrade: 1,
    daoInsights: 0,
    hiredProtectorBonus: 0,
    hiredProtectorLabel: '',
    lifespanPenalty: 0,
    ageYears: 22,
  });
  s.abode = { ...(s.abode || {}), founded: false, cityId: null };
  if (!s.bag) s.bag = {};
  s.bag[s.player.currentCityId] = {};
  return { engine: e, state: s };
}

function run(engine, commandId) {
  const res = engine.executeCommand('self.arts', commandId, null, { includeMap: false });
  assert.equal(res.ok, true, `${commandId}: ${res.message}`);
  return res;
}

test('qi_circuit route is appended after the historical routes and has a handler', () => {
  assert.equal(COMMAND_ROUTES[0].verbs[0], 'craft_req');
  assert.equal(COMMAND_ROUTES[1].verbs[0], 'tactics');
  assert.deepEqual(COMMAND_ROUTES.at(-1), { verbs: ['qi_circuit'], handler: 'qi_circuit' });
  assert.ok(COMMAND_ROUTES.some((r) => r.verbs.includes('qi_circuit')));
  assert.equal(resolveCommandRoute(COMMAND_ROUTES, 'qi_circuit:place:nham:0:conv_metal').handler, 'qi_circuit');
  assert.equal(resolveCommandRoute(ENGINE_COMMAND_REGISTRY, 'qi_circuit:remove:nham:0').handler, 'qi_circuit');
  assert.equal(typeof ENGINE_COMMAND_HANDLERS.qi_circuit.preview, 'function');
  assert.equal(typeof ENGINE_COMMAND_HANDLERS.qi_circuit.execute, 'function');
});

test('SimEngine previews without mutating and executes qi_circuit:place', () => {
  const e = newGame('qi_route', 31);
  const preview = e.previewCommand('self.arts', 'qi_circuit:place:nham:0:conv_metal');
  assert.equal(typeof preview, 'string');
  assert.match(preview, /Huyệt Canh Kim/);
  assert.equal(e.state.player.qiCircuit, undefined, 'preview is read-only');

  const res = run(e, 'qi_circuit:place:nham:0:conv_metal');
  assert.equal(res.daysAdvanced, 0);
  assert.equal(e.state.player.qiCircuit.lanes.nham[0].nodeId, 'conv_metal');
  if (res.screen) assert.equal(res.screen.qiCircuit.configured, true);

  const bad = e.executeCommand('self.arts', 'qi_circuit:place:nham:9:conv_metal', null, { includeMap: false });
  assert.equal(bad.ok, false);
});

test('unconfigured save: every wired output is unchanged and state is never touched', () => {
  const e = newGame('qi_zero', 41);
  equipHeroSkills(e.state);
  const s = e.state;

  const breakdown = computeCombatBreakdown(s);
  assert.equal(breakdown.qiCircuitBonus, 0);

  const pick = selectCombatSkill(s, { contextKey: 'qi', floor: 1 });
  assert.equal(pick.source, 'equipped_skill');
  for (const key of ['originalElement', 'meridianTransformedVi', 'qiCircuitLane']) {
    assert.equal(Object.hasOwn(pick, key), false, key);
  }

  // An empty (but present) circuit record behaves exactly like an absent one.
  const withEmpty = structuredClone(s);
  withEmpty.player.qiCircuit = { version: 1, lanes: { nham: [null, null, null], doc: [], xung: [] } };
  assert.deepEqual(selectCombatSkill(withEmpty, { contextKey: 'qi', floor: 1 }), pick);
  assert.equal(computeCombatBreakdown(withEmpty).total, breakdown.total);

  const { state: bt } = breakthroughState(51);
  const view = buildBreakthroughRitualView(bt);
  assert.equal(view.rows.some((r) => r.key === 'qi_circuit'), false);

  const arts = renderArtsHub(s);
  assert.equal(arts.layout, 'dao-phap');
  assert.ok(arts.skills && arts.methods && arts.statusLine);
  assert.equal(arts.qiCircuit.configured, false);

  const failed = executeBreakthroughRitual(bt);
  assert.equal(failed.succeeded, false);
  assert.equal(Object.hasOwn(failed.backlash, 'meridianScar'), false);
  assert.doesNotMatch(failed.message, /Tổn thương kinh mạch/);

  assert.equal(s.player.qiCircuit, undefined);
  assert.equal(bt.player.qiCircuit, undefined);
});

test('configured circuit raises combat power and overrides the fed skill slot', () => {
  const e = newGame('qi_skill', 53);
  equipHeroSkills(e.state);
  const s = e.state;
  const baseBreakdown = computeCombatBreakdown(s);
  const basePick = selectCombatSkill(s, { contextKey: 'qi', floor: 1 });
  const slotIdx = s.social.equippedSkills.indexOf(basePick.code);
  assert.ok(slotIdx >= 0 && slotIdx < QI_LANES.length);
  const lane = QI_LANES[slotIdx].key;

  const useFire = basePick.element === 'lôi';
  const convertNode = useFire ? 'conv_fire' : 'conv_thunder';
  const expectedLegacy = useFire ? 'hỏa' : 'lôi';
  run(e, `qi_circuit:place:${lane}:0:${convertNode}`);
  run(e, `qi_circuit:place:${lane}:1:amp_pierce`);
  run(e, `qi_circuit:place:${lane}:2:amp_surge`);

  const bonuses = computeQiCircuitBonuses(s);
  const breakdown = computeCombatBreakdown(s);
  assert.ok(bonuses.combatBonus > 0);
  assert.equal(breakdown.qiCircuitBonus, bonuses.combatBonus);
  assert.equal(breakdown.total, baseBreakdown.total + bonuses.combatBonus);

  const override = getQiCircuitSkillOverride(s, slotIdx);
  assert.ok(override && override.powerBonus > 0 && override.effectMultBonus > 0);
  const pick = selectCombatSkill(s, { contextKey: 'qi', floor: 1 });
  assert.equal(pick.code, basePick.code);
  assert.equal(pick.element, expectedLegacy);
  assert.equal(pick.originalElement, basePick.element);
  assert.equal(pick.meridianTransformedVi, override.noteVi);
  assert.equal(pick.qiCircuitLane, lane);
  assert.equal(pick.powerBonus, basePick.powerBonus + override.powerBonus);
  assert.equal(pick.effectMult, round2(basePick.effectMult + override.effectMultBonus));

  const arts = renderArtsHub(s);
  assert.equal(arts.qiCircuit.configured, true);
  assert.equal(arts.layout, 'dao-phap');
});

test('converge_one keystone locks non-focus slots and focuses the bonus', () => {
  const e = newGame('qi_converge', 67);
  equipHeroSkills(e.state);
  const s = e.state;
  const basePick = selectCombatSkill(s, { contextKey: 'qi', floor: 1 });
  const slotIdx = s.social.equippedSkills.indexOf(basePick.code);
  const lane = QI_LANES[slotIdx].key;
  const focus = QI_LANES[(slotIdx + 1) % QI_LANES.length].key;

  run(e, `qi_circuit:place:${lane}:0:conv_thunder`);
  run(e, `qi_circuit:place:${lane}:1:amp_pierce`);
  run(e, `qi_circuit:place:${focus}:0:amp_surge`);
  const unfocused = getQiCircuitSkillOverride(s, slotIdx);
  assert.ok(unfocused, 'slot is overridden before the keystone');

  run(e, `qi_circuit:keystone:converge_one:${focus}`);
  assert.equal(getQiCircuitSkillOverride(s, slotIdx), null);
  const focusIdx = QI_LANES.findIndex((l) => l.key === focus);
  const focused = getQiCircuitSkillOverride(s, focusIdx);
  assert.ok(focused);
  assert.equal(focused.powerBonus, computeQiCircuitBonuses(s).combatBonus);

  // The chosen skill sits on a locked lane: no element override, no extra power.
  assert.deepEqual(selectCombatSkill(s, { contextKey: 'qi', floor: 1 }), basePick);
});

test('breakthrough view shows the qi_circuit row and a failure scars a meridian', () => {
  const { engine, state } = breakthroughState(73);
  run(engine, 'qi_circuit:place:xung:0:conv_earth');
  run(engine, 'qi_circuit:place:xung:1:amp_surge');

  const bonuses = computeQiCircuitBonuses(state);
  assert.notEqual(bonuses.breakthroughPct, 0);
  const view = buildBreakthroughRitualView(state);
  const row = view.rows.find((r) => r.key === 'qi_circuit');
  assert.ok(row);
  assert.equal(row.label, 'Chu Thiên Khí Đồ');
  assert.equal(row.valuePct, bonuses.breakthroughPct);
  assert.equal(view.chancePct, 0);

  const res = executeBreakthroughRitual(state);
  assert.equal(res.succeeded, false);
  const scar = res.backlash.meridianScar;
  assert.ok(scar, 'a filled circuit takes a scar on failure');
  assert.equal(scar.lane, 'xung');
  assert.equal(state.player.qiCircuit.lanes.xung[scar.slotIndex].scarred, true);
  assert.equal(state.player.qiCircuit.scarsCount, 1);
  assert.match(res.message, /Tổn thương kinh mạch: Xung Mạch #\d/);
  // Backward-compatible backlash keys stay present.
  for (const key of ['mult', 'expLoss', 'qiLoss', 'heartDemonGain', 'foundationLoss', 'fatigueGain']) {
    assert.ok(Object.hasOwn(res.backlash, key), key);
  }
});

test('seclusion bonus includes the circuit exp bonus', () => {
  const e = newGame('qi_seclusion', 89);
  const before = getCultivationPacingSummary(e.state).rawBonusPct;
  run(e, 'qi_circuit:place:nham:0:conv_wood');
  run(e, 'qi_circuit:place:nham:1:amp_flow');
  const exp = computeQiCircuitBonuses(e.state).expBonusPct;
  assert.ok(exp > 0);
  const after = getCultivationPacingSummary(e.state).rawBonusPct;
  assert.equal(after - before, exp);
});

test('wiring sources keep self.cultivation untouched and import qi-circuit', async () => {
  const read = (rel) => readFile(new URL(rel, import.meta.url), 'utf8');
  const selfHubs = await read('../src/modules/hubs/self-hubs.js');
  assert.match(selfHubs, /qiCircuit: buildQiCircuitView\(state\)/);
  for (const rel of [
    '../src/modules/skills/combat.js',
    '../src/modules/character/combat.js',
    '../src/modules/world/breakthrough-ritual.js',
    '../src/modules/world/cultivation.js',
    '../src/modules/engine/command-registry.js',
  ]) {
    assert.match(await read(rel), /from '\.\.\/qi-circuit\.js'/, rel);
  }
});
