import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { createRng } from '../src/core/rng.js';
import { findGuild, getProfessionSynergySummary } from '../src/modules/guilds.js';
import {
  CRAFT_DISCIPLINES,
  getCraftDisciplineLabelVi,
  renderCraftPatronageSection,
  tickCraftGravity,
} from '../src/modules/craft-renown.js';
import { ensureNpcStates, simulateNpcs } from '../src/modules/world-sim/npcs.js';
import { findCity } from '../src/core/world-data.js';

function fresh(seed = 1201) {
  return SimEngine.createNew({ campaignId: `profession_web_${seed}`, name: 'Hàn Lập', scenarioCode: '184', seed }).state;
}

function gravityState(overrides = {}) {
  const npcStates = Object.fromEntries(HERO_NPCS.map((npc) => [npc.id, { alive: true }]));
  return {
    clock: { dayIndex: 90 },
    player: { currentCityId: 7, fame: 0, craftRenown: { rep: { appraisal: 20 }, requests: [], npcCooldowns: {} } },
    worldSim: { npcStates },
    ...overrides,
  };
}

test('gatherer guild matches beast, alchemy, and forging Dao paths', () => {
  const paths = findGuild('gatherer_guild').matchPaths;
  for (const p of ['beast', 'alchemy', 'forging']) assert.ok(paths.includes(p), p);
});

test('getProfessionSynergySummary is read-only and reports the profession web', () => {
  const state = fresh();
  const before = JSON.stringify(state);
  const s = getProfessionSynergySummary(state);
  assert.equal(JSON.stringify(state), before, 'state must not be mutated');

  assert.equal(s.gatherer.guildCode, 'gatherer_guild');
  assert.deepEqual(s.gatherer.feedsGuilds, ['alchemist_guild', 'forger_guild']);
  assert.deepEqual(s.gatherer.matchPaths, ['beast', 'alchemy', 'forging']);
  assert.deepEqual(s.alchemy, { guildCode: 'alchemist_guild', rank: 0, fedBy: ['gatherer_guild'] });
  assert.deepEqual(s.forging, { guildCode: 'forger_guild', rank: 0, fedBy: ['gatherer_guild'] });
  assert.equal(s.formation.guildCode, 'formation_guild');
  assert.deepEqual(s.formation.coversPaths, ['formation', 'merchant', 'talisman']);
  assert.deepEqual(s.appraisal, { learned: Boolean(state.player?.appraisal?.learned), activeDisciplines: ['appraisal'], feedsMarket: true });
  for (const k of ['gatherer', 'alchemy', 'forging', 'formation']) assert.equal(s[k].rank, 0, `${k} rank on fresh save`);

  // Works on bare states too, and reflects memberships without touching them.
  const bare = { guilds: { memberships: { gatherer_guild: { rank: 3 } } }, player: { appraisal: { learned: true } } };
  const bareBefore = JSON.stringify(bare);
  const b = getProfessionSynergySummary(bare);
  assert.equal(JSON.stringify(bare), bareBefore);
  assert.equal(b.gatherer.rank, 3);
  assert.equal(b.appraisal.learned, true);
  b.gatherer.matchPaths.push('x');
  assert.equal(findGuild('gatherer_guild').matchPaths.includes('x'), false, 'summary returns copies');
  assert.deepEqual(getProfessionSynergySummary({}).formation.rank, 0);
});

test('getCraftDisciplineLabelVi maps every discipline and the patronage section uses it', () => {
  const expected = { forging: 'Rèn Khí', alchemy: 'Luyện Đan', talisman: 'Chế Phù', cooking: 'Linh Thiện', appraisal: 'Giám Bảo' };
  for (const d of CRAFT_DISCIPLINES) {
    const label = getCraftDisciplineLabelVi(d);
    assert.equal(typeof label, 'string');
    assert.ok(label.length > 0);
    assert.equal(label, expected[d]);
  }
  const state = {
    clock: { dayIndex: 10 },
    player: { fame: 0, craftRenown: { rep: {}, requests: [{ id: 'cr_1', npcId: HERO_NPCS[0].id, npcNameVi: HERO_NPCS[0].nameVi, discipline: 'appraisal', status: 'pending' }] } },
  };
  const before = JSON.stringify(state);
  const sec = renderCraftPatronageSection(state);
  assert.equal(JSON.stringify(state), before, 'render is read-only');
  for (const d of CRAFT_DISCIPLINES) {
    const row = sec.rows.find((r) => r.key === `craft_renown:${d}`);
    assert.ok(row, d);
    assert.equal(row.cells[0], expected[d]);
  }
  const req = sec.rows.find((r) => r.key === 'craft_req:cr_1');
  assert.equal(req.cells[1], 'Giám Bảo');
  assert.deepEqual(req.commands.map((c) => c.id), ['accept', 'haggle', 'deliver', 'decline', 'abandon'].map((a) => `craft_req:${a}:cr_1`));
  assert.equal(sec.rows.some((r) => r.cells.includes('forging') || r.cells.includes('appraisal')), false);
});

test('tickCraftGravity clears seek_craft on dead heroes and assigns living heroes to a valid city', () => {
  const state = gravityState();
  const [a, b] = HERO_NPCS;
  Object.assign(state.worldSim.npcStates[a.id], { alive: false, goal: 'seek_craft', goalTargetId: 7, craftDiscipline: 'forging' });
  Object.assign(state.worldSim.npcStates[b.id], { dead: true, goal: 'seek_craft', goalTargetId: 7, craftDiscipline: 'appraisal' });
  tickCraftGravity(state);
  for (const h of [a, b]) {
    const st = state.worldSim.npcStates[h.id];
    assert.equal(st.goal, undefined);
    assert.equal(st.goalTargetId, undefined);
    assert.equal(st.craftDiscipline, undefined);
  }
  const seekers = Object.values(state.worldSim.npcStates).filter((st) => st.goal === 'seek_craft');
  assert.ok(seekers.length >= 1);
  for (const st of seekers) {
    assert.equal(st.goalTargetId, 7);
    assert.equal(st.craftDiscipline, 'appraisal');
    assert.notEqual(st.alive, false);
  }

  const invalid = gravityState();
  invalid.player.currentCityId = 'nowhere';
  tickCraftGravity(invalid);
  const seeker = Object.values(invalid.worldSim.npcStates).find((st) => st.goal === 'seek_craft');
  assert.equal(seeker.goalTargetId, 1, 'invalid player city falls back to city 1');
});

function npcWorldState(seed) {
  const state = fresh(seed);
  const world = state.worldSim;
  ensureNpcStates(world);
  world.npcLocations ??= {};
  const hero = HERO_NPCS.find((h) => findCity(h.cityId) && world.npcStates[h.id]?.alive !== false);
  world.npcLocations[hero.id] = hero.cityId;
  return { state, world, hero, st: world.npcStates[hero.id] };
}

test('simulateNpcs handles appraisal seek_craft arrivals and clears invalid or dead pilgrimages', () => {
  // Arrival with appraisal discipline spawns an appraisal request and ends the pilgrimage.
  {
    const { state, world, hero, st } = npcWorldState(1202);
    const city = Number(world.npcLocations[hero.id]) || hero.cityId;
    world.npcLocations[hero.id] = city;
    state.player.craftRenown = { rep: { appraisal: 20 }, requests: [], npcCooldowns: {} };
    Object.assign(st, { goal: 'seek_craft', goalTargetId: city, craftDiscipline: 'appraisal' });
    simulateNpcs(state, world, createRng(1), Number(state.clock?.dayIndex) || 0);
    assert.notEqual(st.goal, 'seek_craft');
    assert.equal(st.craftDiscipline, undefined);
    const req = state.player.craftRenown.requests.find((r) => r.npcId === hero.id);
    assert.ok(req, 'appraisal request spawned on arrival');
    assert.equal(req.discipline, 'appraisal');
  }
  // Invalid target clears seek_craft without crashing.
  {
    const { state, world, st } = npcWorldState(1203);
    Object.assign(st, { goal: 'seek_craft', goalTargetId: 999999, craftDiscipline: 'appraisal' });
    simulateNpcs(state, world, createRng(2), Number(state.clock?.dayIndex) || 0);
    assert.notEqual(st.goal, 'seek_craft');
    assert.equal(st.craftDiscipline, undefined);
  }
  // Dead heroes drop stale seek_craft.
  {
    const { state, world, st } = npcWorldState(1204);
    Object.assign(st, { alive: false, goal: 'seek_craft', goalTargetId: 1, craftDiscipline: 'forging' });
    simulateNpcs(state, world, createRng(3), Number(state.clock?.dayIndex) || 0);
    assert.equal(st.goal, undefined);
    assert.equal(st.goalTargetId, undefined);
  }
  // Living hero en route keeps moving toward the target.
  {
    const { state, world, hero, st } = npcWorldState(1205);
    const start = Number(world.npcLocations[hero.id]) || hero.cityId;
    const target = start === 1 ? 2 : 1;
    world.npcLocations[hero.id] = start;
    Object.assign(st, { goal: 'seek_craft', goalTargetId: target, craftDiscipline: 'appraisal' });
    simulateNpcs(state, world, createRng(4), Number(state.clock?.dayIndex) || 0);
    assert.equal(st.goal, 'seek_craft', 'still travelling after one step');
    assert.equal(st.goalTargetId, target);
    assert.equal(st.craftDiscipline, 'appraisal');
    assert.notEqual(Number(world.npcLocations[hero.id]), start, 'hero moved toward the target');
  }
});
