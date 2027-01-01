import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { FACTIONS } from '../src/core/world-data.js';
import {
  DYNAMIC_ID_BASE, MAX_DYNAMIC_NPCS, MAX_SPAWNS_PER_YEAR, SECT_ROLE_TARGETS,
  ensureNpcPopulationState, getPopulationSummary, getSectRosterView,
  graduateHeirToWorldNpc, reconcileWorldPopulation, spawnNextGenNpc,
} from '../src/modules/world-sim/npc-population.js';

const game = (id = 'population-test', seed = 701) => SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed });
const dynamic = (state) => state.worldSim.dynamicNpcs;

test('initializes all faction rosters to the four tier targets and remains idempotent', () => {
  const e = game();
  const world = ensureNpcPopulationState(e.state, 0);
  const snapshot = JSON.stringify(world.sectRosters);
  assert.equal(FACTIONS.length, 12);
  for (const faction of FACTIONS) {
    const roster = getSectRosterView(e.state, faction.id);
    assert.equal(roster.leader ? 1 : 0, SECT_ROLE_TARGETS.leader);
    assert.ok(roster.elders.length >= SECT_ROLE_TARGETS.elder);
    assert.ok(roster.inner.length >= SECT_ROLE_TARGETS.inner);
    assert.ok(roster.outer.length >= SECT_ROLE_TARGETS.outer);
    assert.ok(roster.totalLiving >= 10);
  }
  ensureNpcPopulationState(e.state, 0);
  assert.equal(JSON.stringify(world.sectRosters), snapshot);
  for (const npc of dynamic(e.state)) {
    for (const key of ['id', 'nameVi', 'gender', 'daoPath', 'realmTier', 'birthYear', 'maxLifespanYears', 'homeCityId']) assert.ok(npc[key] != null, `${key} missing`);
    assert.ok(npc.sectRole === null || ['leader', 'elder', 'inner', 'outer'].includes(npc.sectRole), `invalid sectRole: ${npc.sectRole}`);
    assert.ok(Array.isArray(npc.lifeLog) && npc.lifeLog.length >= 1);
  }
});

test('reconciles aging, deaths, succession, and bounded yearly replenishment', () => {
  const e = game('aging', 12);
  const w = ensureNpcPopulationState(e.state, 0);
  const factionWithDynamicLeader = FACTIONS.find((f) => {
    const r = w.sectRosters[String(f.id)];
    return r?.leader?.[0] >= DYNAMIC_ID_BASE && r?.elder?.[0] >= DYNAMIC_ID_BASE;
  }) ?? FACTIONS[0];
  const roster = w.sectRosters[String(factionWithDynamicLeader.id)];
  let leader = dynamic(e.state).find(n => n.id === roster.leader[0]);
  if (!leader) {
    leader = spawnNextGenNpc(e.state, { factionId: factionWithDynamicLeader.id, sectRole: 'leader', realmTier: 4, dayIndex: 0 });
    roster.leader = [leader.id];
  }
  const elder = dynamic(e.state).find(n => n.id === roster.elder[0]);
  const outer = dynamic(e.state).find(n => n.id === roster.outer[0]);
  leader.birthYear = -1000; leader.maxLifespanYears = 10;
  elder.realmTier = 4; elder.powerScore = 999;
  const beforeBirth = outer.birthYear;
  w.lastPopulationYear = 0;
  const result = reconcileWorldPopulation(e.state, 360);
  assert.equal(result.deaths >= 1, true);
  assert.equal(leader.alive, false);
  assert.equal(outer.birthYear, beforeBirth);
  assert.equal(w.sectRosters[String(factionWithDynamicLeader.id)].leader[0], elder.id);
  assert.ok(result.spawned <= MAX_SPAWNS_PER_YEAR);
  assert.ok(dynamic(e.state).filter(n => n.alive).length <= MAX_DYNAMIC_NPCS);
});

test('is deterministic for equal seeds and stays bounded over 200 years', () => {
  const a = game('same-seed', 993), b = game('same-seed', 993);
  ensureNpcPopulationState(a.state, 0); ensureNpcPopulationState(b.state, 0);
  assert.deepEqual(dynamic(a.state), dynamic(b.state));
  for (let year = 1; year <= 200; year++) {
    const day = year * 360;
    const ra = reconcileWorldPopulation(a.state, day), rb = reconcileWorldPopulation(b.state, day);
    assert.ok(ra.spawned <= MAX_SPAWNS_PER_YEAR);
    assert.deepEqual(ra, rb);
    assert.ok(dynamic(a.state).filter(n => n.alive).length <= MAX_DYNAMIC_NPCS);
    assert.ok(dynamic(a.state).length <= MAX_DYNAMIC_NPCS + 24);
  }
  assert.deepEqual(dynamic(a.state), dynamic(b.state));
});

test('graduates adult heirs once and records parent lineage', () => {
  const e = game('heir', 15);
  e.state.worldSim.lineage.spouseNpcId = 42;
  const heir = { id: 8, nameVi: 'Tạ Nguyệt', age: 18, realmExp: 0, talent: 67 };
  const npc = graduateHeirToWorldNpc(e.state, heir);
  assert.ok(npc);
  assert.deepEqual(npc.parentNpcIds, [42]);
  assert.equal(npc.id >= DYNAMIC_ID_BASE, true);
  assert.equal(graduateHeirToWorldNpc(e.state, heir), npc);
  assert.equal(dynamic(e.state).filter(n => n.heirId === heir.id).length, 1);
});

test('social heroes screen renders the read-only sect roster overview', () => {
  const e = game('render-pop', 44);
  ensureNpcPopulationState(e.state, 0);
  const screen = e.getScreen('social.heroes');
  const section = screen.sections.find(s => s.heading === 'Quân số Đại Tông Môn');
  assert.ok(section);
  assert.equal(section.rows.length, FACTIONS.length);
  assert.deepEqual(section.columns, ['Thế lực', 'Còn sống', 'Tông chủ / Trưởng lão / Nội môn / Ngoại môn', 'Tông chủ · Cảnh giới']);
  assert.ok(section.rows.every(row => row.commands.length === 0 && row.details.length === 4));
  assert.ok(section.rows.every(row => row.cells[3].length > 0));
});
