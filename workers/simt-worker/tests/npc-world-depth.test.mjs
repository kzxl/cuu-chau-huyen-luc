import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { DAYS_PER_YEAR } from '../src/core/time-balance.js';
import { ensureWorldSimState } from '../src/core/state.js';
import {
  TRIBULATION_DEATH_CHANCE,
  ensureNpcPopulationState,
  reconcileWorldPopulation,
} from '../src/modules/world-sim/npc-population.js';
import { getNpcProfileProjection, reconcileNpcArcs } from '../src/modules/world-sim/npc-arcs.js';
import { reconcileNpcCrafting } from '../src/modules/world-sim/npc-crafting.js';
import { duelNemesis } from '../src/modules/auction-nemesis.js';
import { computeCraftRenown } from '../src/modules/craft-renown.js';
import { renderChronicleHub } from '../src/modules/hubs/chronicle-hub.js';

const game = (id, seed = 907) => SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed });

// ---------------------------------------------------------------------------
// Tribulation (Thiên Kiếp)
// ---------------------------------------------------------------------------

const PROBE_BASE = 90001;
const PROBE_COUNT = 400;

/** Population state after the first pass, with a cohort of tier-3 NPCs primed to attempt breakthrough. */
function tribulationCohort(flags = {}) {
  const e = game('tribulation-cohort');
  const state = e.state;
  state.clock.startDayIndex = 0;
  state.clock.dayIndex = 0;
  ensureNpcPopulationState(state, 0);
  reconcileWorldPopulation(state, 0);
  const world = state.worldSim;
  if (!Array.isArray(world.npcArtifacts)) world.npcArtifacts = [];
  for (let i = 0; i < PROBE_COUNT; i += 1) {
    const id = PROBE_BASE + i;
    world.dynamicNpcs.push({
      id, alive: true, nameVi: `Thí Kiếp ${i}`, gender: 'male', factionId: 0, cityId: 1,
      birthYear: -30, maxLifespanYears: 5000, realmTier: 3, subStage: 3, exp: 1e9, talent: 60,
      lifeFactor: 0.9, powerScore: 100,
      ...(flags.boost ? { breakthroughBoost: 0.2 } : {}),
    });
    if (flags.divine) {
      world.npcArtifacts.push({ i: `probe-${i}`, l: `PROBE-${i}`, t: 36, f: 1, m: id, mn: 'Thí Kiếp', w: id, wn: 'Thí Kiếp', c: 1, d: 0, st: 'wielded' });
    }
  }
  reconcileWorldPopulation(state, DAYS_PER_YEAR);
  const probes = world.dynamicNpcs.filter((n) => n.id >= PROBE_BASE && n.id < PROBE_BASE + PROBE_COUNT);
  return {
    probes,
    slain: probes.filter((n) => n.alive === false && n.deathCause === 'tribulation'),
    wounded: probes.filter((n) => n.alive && Number(n.daoWoundYears) > 0),
  };
}

test('TRIBULATION_DEATH_CHANCE is frozen and only tiers >= 3 can die', () => {
  assert.ok(Object.isFrozen(TRIBULATION_DEATH_CHANCE));
  for (let tier = 0; tier < 3; tier += 1) assert.equal(TRIBULATION_DEATH_CHANCE[tier] ?? 0, 0);
  assert.ok(TRIBULATION_DEATH_CHANCE[3] > 0);
});

test('failed tier-3 breakthrough can kill via tribulation or leave a Dao wound; pill and divine weapon lower risk', () => {
  const base = tribulationCohort();
  assert.ok(base.slain.length > 0, 'some tier-3 NPCs die to tribulation');
  assert.ok(base.wounded.length > 0, 'survivors of a failed breakthrough carry a Dao wound');
  for (const npc of base.slain) assert.equal(npc.daoWoundYears, undefined);

  const boosted = tribulationCohort({ boost: true });
  assert.ok(boosted.slain.length < base.slain.length, `pill boost lowers deaths (${boosted.slain.length} < ${base.slain.length})`);
  assert.ok(boosted.probes.every((n) => n.breakthroughBoost === undefined), 'boost is consumed by the roll');

  // Divine weapon keeps RNG consumption identical, so deaths are a strict subset of the baseline.
  const divine = tribulationCohort({ divine: true });
  const baseDead = new Set(base.slain.map((n) => n.id));
  assert.ok(divine.slain.every((n) => baseDead.has(n.id)));
  assert.ok(divine.slain.length < base.slain.length, `divine weapon lowers deaths (${divine.slain.length} < ${base.slain.length})`);
});

// ---------------------------------------------------------------------------
// Mortal rival duel
// ---------------------------------------------------------------------------

function duelState() {
  const npc = (id, extra) => ({ id, alive: true, nameVi: `N${id}`, gender: 'male', cityId: 1, birthYear: 0, maxLifespanYears: 100000, realmTier: 2, ...extra });
  return {
    worldSim: {
      populationSeed: 0,
      dynamicNpcs: [
        npc(10001, { nameVi: 'Cường Giả', factionId: 1, powerScore: 500, rivalId: 10002 }),
        npc(10002, { nameVi: 'Nhược Giả', factionId: 2, powerScore: 10, rivalId: 10001, mateId: 10003, mateYear: 0 }),
        npc(10003, { nameVi: 'Đạo Lữ', gender: 'female', factionId: 2, powerScore: 20, mateId: 10002, mateYear: 0 }),
        npc(10004, { nameVi: 'Con Trai', factionId: 2, powerScore: 5, parentNpcIds: [10002, 10003] }),
        npc(10005, { nameVi: 'Đệ Tử', factionId: 2, powerScore: 5, mentorId: 10002 }),
      ],
      npcArtifacts: [
        { i: 'loser-blade', l: 'LOT-L', t: 36, f: 10, m: 10002, mn: 'Nhược Giả', w: 10002, wn: 'Nhược Giả', c: 1, d: 0, st: 'wielded' },
      ],
    },
  };
}

test('mortal rival duel slays the weaker NPC, plunders its artifact, and kin swear vengeance', () => {
  let state = null;
  let result = null;
  for (let seed = 1; seed <= 5000; seed += 1) {
    const s = duelState();
    const r = reconcileNpcArcs(s, 1, DAYS_PER_YEAR, { seed });
    if (r.slain > 0) { state = s; result = r; break; }
  }
  assert.ok(state, 'a lethal duel occurs for some seed');
  const [winner, loser, mate, child, apprentice] = state.worldSim.dynamicNpcs;
  assert.equal(result.duels >= 1, true);
  assert.equal(loser.alive, false);
  assert.equal(loser.deathCause, 'slain');
  assert.equal(winner.alive, true);
  const blade = state.worldSim.npcArtifacts[0];
  assert.equal(blade.st, 'wielded');
  assert.equal(blade.w, winner.id);
  assert.equal(blade.wn, winner.nameVi);
  for (const kin of [mate, child, apprentice]) {
    assert.equal(kin.rivalId, winner.id);
    assert.ok(kin.lifeLog.some((e) => e.code === 'npc.life.sworn_vengeance'));
  }
  assert.equal(mate.mateId, undefined);
  assert.equal(apprentice.mentorId, undefined);
});

// ---------------------------------------------------------------------------
// Alchemist aid
// ---------------------------------------------------------------------------

test('alchemist heals ally Dao wounds and gifts spare longevity/breakthrough pills', () => {
  const year = 100;
  const faction = 77;
  const npc = (id, extra) => ({ id, alive: true, nameVi: `N${id}`, gender: 'male', cityId: 1, factionId: faction, realmTier: 1, subStage: 0, birthYear: year - 20, maxLifespanYears: 100, ...extra });
  const state = {
    meta: { campaignId: 'alchemy-aid' },
    clock: { dayIndex: year * DAYS_PER_YEAR, startDayIndex: year * DAYS_PER_YEAR },
    worldSim: {
      dynamicNpcs: [
        npc(10001, { nameVi: 'Đan Sư', daoPath: 'alchemy', pills: { 26: 3, 112: 3 } }),
        npc(10002, { nameVi: 'Thương Giả', daoWoundYears: 2 }),
        npc(10003, { nameVi: 'Lão Giả', birthYear: year - 90 }),
        npc(10004, { nameVi: 'Sắp Đột Phá', realmTier: 2, subStage: 3 }),
      ],
    },
  };
  const result = reconcileNpcCrafting(state, year * DAYS_PER_YEAR);
  const [, wounded, elder, ready] = state.worldSim.dynamicNpcs;
  assert.equal(result.reconciled, true);
  assert.ok(result.healed >= 1);
  assert.ok(result.gifted >= 2);
  assert.equal(wounded.daoWoundYears, undefined);
  assert.ok(Number(elder.lifespanBonus) > 0, 'twilight ally received a longevity pill');
  assert.equal(ready.breakthroughBoost, 0.2, 'breakthrough-ready ally received a breakthrough pill');
  assert.ok(wounded.lifeLog.some((e) => e.code === 'npc.life.healed_by'));
});

// ---------------------------------------------------------------------------
// Nemesis plunder
// ---------------------------------------------------------------------------

test('duelNemesis victory moves the wielded NPC artifact to the bag as acquired without player renown', () => {
  const e = game('nemesis-plunder');
  const state = e.state;
  const hero = HERO_NPCS[1];
  const world = ensureWorldSimState(state);
  // Fame component of renown is capped at 900 fame, so the +25 win fame cannot move the score.
  state.player.fame = 5000;
  world.npcStates[hero.id] = { ...(world.npcStates[hero.id] ?? {}), grudge: 90, realmTier: 0, powerBonus: -10000 };
  world.npcArtifacts = [
    { i: 'nemesis-blade', l: 'LOT-N', t: 36, q: 'masterwork', f: 40, m: 10042, mn: 'Danh Sư', w: hero.id, wn: hero.nameVi, c: 1, d: 0, st: 'wielded' },
  ];
  const cityId = state.player.currentCityId ?? 1;
  const bagBefore = Number(state.bag?.[cityId]?.[36] ?? 0);
  const renownBefore = computeCraftRenown(state, 'forging');

  const res = duelNemesis(state, hero.id);
  assert.match(res.message, /Chiến thắng/);
  assert.equal(world.npcArtifacts[0].st, 'bag');
  assert.equal(Number(state.bag[cityId][36]), bagBefore + 1);
  const record = state.player.gearProvenance.bagQueue[36].find((r) => r.instanceId === 'nemesis-blade');
  assert.ok(record);
  assert.equal(record.acquired, true);
  assert.equal(record.creatorId, 'npc:10042');
  const renownAfter = computeCraftRenown(state, 'forging');
  assert.equal(renownAfter.breakdown.achievements, renownBefore.breakdown.achievements);
  assert.equal(renownAfter.score, renownBefore.score);
});

// ---------------------------------------------------------------------------
// Read-only projections
// ---------------------------------------------------------------------------

test('getNpcProfileProjection returns arc, stage, wound, and works without mutating state', () => {
  const state = {
    clock: { dayIndex: 10 * DAYS_PER_YEAR },
    worldSim: {
      dynamicNpcs: [{ id: 10001, alive: true, nameVi: 'Đan Sư', daoPath: 'alchemy', factionId: 1, birthYear: 0, maxLifespanYears: 100, realmTier: 2, daoWoundYears: 2, pills: { 112: 2 } }],
      npcArtifacts: [{ i: 'w1', l: 'LOT-1', t: 36, f: 5, m: 10001, mn: 'Đan Sư', w: 10001, wn: 'Đan Sư', c: 1, d: 0, st: 'wielded' }],
    },
  };
  const before = JSON.stringify(state);
  const view = getNpcProfileProjection(state, 10001);
  assert.equal(JSON.stringify(state), before);
  assert.equal(typeof view.arcLabel, 'string');
  assert.equal(typeof view.stageLabel, 'string');
  assert.equal(view.daoWoundYears, 2);
  assert.equal(view.works.length, 2);
  assert.deepEqual(view.works.map((w) => w.kind).sort(), ['pill', 'weapon']);

  const heroState = { clock: { dayIndex: 0 } };
  const heroBefore = JSON.stringify(heroState);
  const heroView = getNpcProfileProjection(heroState, HERO_NPCS[0].id);
  assert.equal(heroView.daoWoundYears, 0);
  assert.deepEqual(heroView.works, []);
  assert.equal(JSON.stringify(heroState), heroBefore);
  assert.equal(getNpcProfileProjection(heroState, 999999), null);
});

// ---------------------------------------------------------------------------
// Chronicle: fallen heroes & tomb relics
// ---------------------------------------------------------------------------

const fallenSection = (screen) => screen.sections.find((s) => s?.code === 'fallen_and_relics');

test('renderChronicleHub hides the fallen & relics section when empty and never creates state', () => {
  const state = game('chronicle-empty').state;
  const hadLegacies = 'npcLegacies' in (state.worldSim ?? {});
  const npcStatesBefore = JSON.stringify(state.worldSim?.npcStates ?? null);
  const screen = renderChronicleHub(state);
  assert.equal(fallenSection(screen), undefined);
  assert.equal('npcLegacies' in (state.worldSim ?? {}), hadLegacies);
  assert.equal(JSON.stringify(state.worldSim?.npcStates ?? null), npcStatesBefore);
});

test('renderChronicleHub lists deceased heroes with death causes and unclaimed tomb relics', () => {
  const state = game('chronicle-fallen').state;
  const [h1, h2, h3] = HERO_NPCS;
  const world = ensureWorldSimState(state);
  world.npcStates[h1.id] = { ...(world.npcStates[h1.id] ?? {}), alive: false, deathCause: 'tribulation', deathYear: 12 };
  world.npcStates[String(h2.id)] = { ...(world.npcStates[h2.id] ?? {}), alive: false, deathCause: 'slain', deathYear: 13 };
  world.npcStates[h3.id] = { ...(world.npcStates[h3.id] ?? {}), alive: false, deathCause: 'old_age', deathYear: 14 };
  world.npcLegacies = [{ instanceId: 'relic-a', itemId: 36, makerNpcId: 10001, makerNameVi: 'Danh Sư', cityId: 1, kind: 'tomb', createdYear: 0 }];
  const before = JSON.stringify({ npcStates: world.npcStates, npcLegacies: world.npcLegacies });

  const section = fallenSection(renderChronicleHub(state));
  assert.ok(section);
  assert.equal(section.heading, 'Tiên Lộ Vẫn Lạc & Di Vật Cổ Mộ');
  assert.deepEqual(section.columns, ['Tên', 'Loại', 'Địa điểm', 'Ghi chú']);
  assert.equal(section.isHiddenWhenEmpty, true);
  const byName = new Map(section.rows.map((r) => [r.cells[0], r]));
  assert.match(byName.get(h1.nameVi).cells[3], /Độ kiếp thất bại/);
  assert.match(byName.get(h2.nameVi).cells[3], /Tử trận/);
  assert.match(byName.get(h3.nameVi).cells[3], /Thọ nguyên đã tận/);
  assert.ok(section.rows.some((r) => r.cells[1] === 'Di vật cổ mộ' && /Danh Sư/.test(r.cells[3])));
  assert.ok(section.rows.every((r) => r.tags?.includes('chronicle')));
  // Proper names (heroes, cities such as "... Quan") are excluded; only generated wording is checked.
  for (const row of section.rows) for (const cell of [row.cells[1], row.cells[3]]) assert.doesNotMatch(String(cell), /\bquan\b(?! (trọng|hệ))/i);
  assert.equal(JSON.stringify({ npcStates: world.npcStates, npcLegacies: world.npcLegacies }), before);
});
