import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { DAYS_PER_YEAR } from '../src/core/time-balance.js';
import { npcLifespan } from '../src/modules/companion/core.js';
import { getNpcLifeChronicle, recordNpcLifeEvent } from '../src/modules/companion/life-log.js';
import { deriveLifeStage, deriveNpcArchetype, listWorldActors, applyPillBoost } from '../src/modules/world-sim/npc-arcs.js';
import { ensureNpcPopulationState, getSectRosterView, reconcileWorldPopulation } from '../src/modules/world-sim/npc-population.js';

const game = (id, seed = 907) => SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed });

test('derives all eight archetypes deterministically without storing arc or stage', () => {
  const cases = [
    [{ daoPath: 'sword' }, 'sword_seeker'], [{ daoPath: 'alchemy' }, 'healer_alchemist'],
    [{ daoPath: 'forging' }, 'forge_grandmaster'], [{ factionId: 1, sectRole: 'elder' }, 'sect_pillar'],
    [{ factionId: 0 }, 'rogue_treasure'], [{ daoPath: 'merchant' }, 'merchant_magnate'],
    [{ factionId: 3 }, 'heretic'], [{ factionId: 1 }, 'wandering_hermit'],
  ];
  for (const [actor, expected] of cases) {
    assert.equal(deriveNpcArchetype(actor), expected);
    assert.equal(deriveNpcArchetype(actor), expected);
    assert.equal('arc' in actor, false); assert.equal('stage' in actor, false);
  }
});

test('derives all life stages from lifespan ratio and death state', () => {
  for (const [ageYears, expected] of [[10, 'youth'], [30, 'rising'], [60, 'peak'], [90, 'twilight']])
    assert.equal(deriveLifeStage({ ageYears, maxLifespanYears: 100 }, 1), expected);
  assert.equal(deriveLifeStage({ ageYears: 10, maxLifespanYears: 100, alive: false }, 1), 'passed');
});

test('lists heroes and dynamic NPCs without initializing state', () => {
  const state = { worldSim: { dynamicNpcs: [{ id: 10001, alive: true, nameVi: 'A', birthYear: 0, maxLifespanYears: 100, daoPath: 'sword' }] } };
  const before = JSON.stringify(state);
  const actors = listWorldActors(state, 0);
  assert.equal(actors.length, HERO_NPCS.length + 1);
  assert.equal(actors.at(-1).id, 10001);
  assert.equal(JSON.stringify(state), before);
});

test('applies breakthrough and longevity pills with diminishing returns, cap, and three-pill limit', () => {
  const npc = { alive: true, realmTier: 1, lifespanBonus: 0, maxLifespanYears: 100 };
  assert.equal(applyPillBoost(npc, 26, 0).delta, 0.2);
  assert.equal(applyPillBoost(npc, 27, 0).applied, false);
  const first = applyPillBoost(npc, { id: 112, lifespanYears: 20 }, 0);
  const second = applyPillBoost(npc, { id: 113, lifespanYears: 20 }, 0);
  const third = applyPillBoost(npc, { id: 114, lifespanYears: 20 }, 0);
  assert.ok(Math.abs(second.delta - first.delta / 2) < 1e-9);
  assert.ok(Math.abs(third.delta - second.delta / 2) < 1e-9);
  assert.ok(npc.lifespanBonus <= 75);
  assert.equal(npc.pillsTaken, 3);
  assert.equal(applyPillBoost(npc, { id: 112, lifespanYears: 20 }, 0).applied, false);
  const capped = { alive: true, realmTier: 1, lifespanBonus: 0, maxLifespanYears: 150 };
  const capHit = applyPillBoost(capped, { id: 114, lifespanYears: 1000 }, 0);
  assert.equal(capHit.delta, 75);
  assert.equal(capped.lifespanBonus, 75);
});

test('records dynamic life events with an eight-entry cap and reads chronicle without mutation', () => {
  const npc = { id: 10001, alive: true, nameVi: 'A', lifeLog: [{ dayIndex: -999, code: 'npc.life.origin', params: {}, tag: 'origin' }] };
  const state = { worldSim: { dynamicNpcs: [npc] } };
  for (let i = 0; i < 10; i++) recordNpcLifeEvent(state, npc.id, { dayIndex: i, code: `npc.life.rival`, tag: 'rival', params: { name: `N${i}` } });
  assert.equal(npc.lifeLog.length, 8);
  assert.equal(npc.lifeLog[0].tag, 'origin');
  const before = JSON.stringify(npc.lifeLog);
  const rows = getNpcLifeChronicle(state, npc.id);
  assert.equal(rows.length, 8); assert.deepEqual(rows.map(r => r.dayIndex), [...rows.map(r => r.dayIndex)].sort((a,b) => a-b));
  assert.equal(JSON.stringify(npc.lifeLog), before);
});

test('npcLifespan includes the world NPC state lifespan bonus', () => {
  const hero = HERO_NPCS[0];
  const state = { clock: { dayIndex: 0, startDayIndex: 0 }, worldSim: { npcStates: { [hero.id]: { lifespanBonus: 77 } } } };
  assert.equal(npcLifespan(state, hero.id).lifespanBonus, 77);
});

test('population reconciliation is deterministic for 200 years and leaves rngState untouched', () => {
  const a = game('arcs-equal'), b = game('arcs-equal');
  a.state.clock.startDayIndex = 0; b.state.clock.startDayIndex = 0;
  ensureNpcPopulationState(a.state, 0); ensureNpcPopulationState(b.state, 0);
  const rng = a.state.rngState;
  let da = 0, db = 0;
  for (let year = 1; year <= 200; year++) {
    da += reconcileWorldPopulation(a.state, year * DAYS_PER_YEAR).deaths;
    db += reconcileWorldPopulation(b.state, year * DAYS_PER_YEAR).deaths;
  }
  assert.deepEqual(a.state.worldSim.dynamicNpcs, b.state.worldSim.dynamicNpcs);
  assert.deepEqual(a.state.worldSim.lineage?.bonds, b.state.worldSim.lineage?.bonds);
  assert.equal(da, db); assert.equal(a.state.rngState, rng); assert.equal(b.state.rngState, rng);
  console.log(JSON.stringify(a.state.worldSim).length);
});

test('natural hero mortality logs passing and removes dead hero from roster; active companion is reaper-exempt', () => {
  const e = game('hero-mortality'); const state = e.state;
  state.clock.startDayIndex = 0; state.clock.dayIndex = 0;
  ensureNpcPopulationState(state, 0);
  const companion = HERO_NPCS.find((h) => h.id === 18) ?? HERO_NPCS[0];
  state.worldSim.lineage.bonds = [{ npcId: companion.id, bondedDay: 0, lifespanBonus: 0 }];
  let target;
  for (let year = 1; year <= 350; year++) {
    reconcileWorldPopulation(state, year * DAYS_PER_YEAR);
    target = HERO_NPCS.find(h => h.id !== companion.id && state.worldSim.npcStates[h.id]?.alive === false);
    if (target) break;
  }
  assert.ok(target);
  assert.equal(state.worldSim.npcStates[target.id].deathCause, 'old_age');
  assert.equal(getNpcLifeChronicle(state, target.id).some(r => r.code === 'npc.life.passing_hero'), true);
  assert.equal(state.worldSim.npcStates[companion.id]?.alive, undefined);
  assert.equal(listWorldActors(state, state.clock.dayIndex).some(a => a.id === target.id), false);
  const roster = getSectRosterView(state, target.factionId);
  assert.equal([roster.leader, ...roster.elders, ...roster.inner, ...roster.outer].some(m => m?.id === target.id), false);
});
