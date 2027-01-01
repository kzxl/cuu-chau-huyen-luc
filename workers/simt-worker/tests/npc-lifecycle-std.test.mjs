import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { CITIES, FACTIONS } from '../src/core/world-data.js';
import { MAX_BONUS_POWER, reconcileNpcArcs, trimLifeLog } from '../src/modules/world-sim/npc-arcs.js';
import {
  DYNAMIC_ID_BASE, DYNAMIC_LIFE_LOG_CAP,
  ensureNpcPopulationState, pushLife, reconcileWorldPopulation, spawnNextGenNpc,
} from '../src/modules/world-sim/npc-population.js';

const game = (id, seed = 733) => SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed });
const basePower = (n) => n.realmTier * 100 + n.subStage * 20 + Math.round(n.talent / 5);

test('(a) live cityOwners decide where a faction seats new disciples', () => {
  const faction = FACTIONS.find((f) => CITIES.some((c) => c.factionId === f.id));
  const conquered = CITIES.find((c) => c.factionId > 0 && c.factionId !== faction.id);
  assert.ok(faction && conquered);

  // Static seats without live ownership map.
  const plain = game('std-city-static');
  const pw = ensureNpcPopulationState(plain.state, 0);
  delete pw.cityOwners;
  const staticSeats = new Set(CITIES.filter((c) => c.factionId === faction.id).map((c) => c.id));
  for (let i = 0; i < 6; i += 1) {
    const npc = spawnNextGenNpc(plain.state, { factionId: faction.id, sectRole: 'outer', dayIndex: 0 });
    assert.ok(staticSeats.has(npc.homeCityId));
  }

  // Faction lost all static seats and conquered one foreign city.
  const e = game('std-city-live');
  const w = ensureNpcPopulationState(e.state, 0);
  w.cityOwners = {};
  for (const c of CITIES) w.cityOwners[c.id] = c.factionId === faction.id ? conquered.factionId : c.factionId;
  w.cityOwners[conquered.id] = faction.id;
  for (let i = 0; i < 6; i += 1) {
    const npc = spawnNextGenNpc(e.state, { factionId: faction.id, sectRole: 'outer', dayIndex: 0 });
    assert.equal(npc.homeCityId, conquered.id);
    assert.equal(npc.cityId, conquered.id);
  }
  // The former owner of the conquered city now seats disciples in the faction's old cities.
  const formerOwnerSeats = new Set(CITIES.filter((c) => w.cityOwners[c.id] === conquered.factionId).map((c) => c.id));
  for (let i = 0; i < 4; i += 1) {
    const npc = spawnNextGenNpc(e.state, { factionId: conquered.factionId, sectRole: 'outer', dayIndex: 0 });
    assert.ok(formerOwnerSeats.has(npc.homeCityId));
    assert.notEqual(npc.homeCityId, conquered.id);
  }
});

test('(b) rival duel win grants persistent bonusPower', () => {
  const mk = (id, factionId) => ({
    id, alive: true, nameVi: `R${id}`, gender: 'male', daoPath: 'sword', factionId, cityId: 1,
    birthYear: -30, maxLifespanYears: 400, realmTier: 2, subStage: 0, talent: 60, powerScore: 212, lifeLog: [],
  });
  const a = mk(DYNAMIC_ID_BASE, 1);
  const b = mk(DYNAMIC_ID_BASE + 1, 2);
  a.rivalId = b.id; b.rivalId = a.id;
  const state = { worldSim: { dynamicNpcs: [a, b], populationSeed: 99 } };
  let year = 1;
  for (; year < 400; year += 1) if (reconcileNpcArcs(state, year, year * 360).duels > 0) break;
  assert.ok(year < 400, 'a duel should occur');
  const winner = [a, b].find((n) => n.bonusPower > 0);
  assert.equal(winner.bonusPower, 5);
  assert.equal(winner.powerScore, 217);

  winner.bonusPower = MAX_BONUS_POWER;
  const before = winner.powerScore;
  winner.rivalId = (winner === a ? b : a).id;
  const loser = winner === a ? b : a;
  loser.alive = true; loser.rivalId = winner.id; loser.powerScore = winner.powerScore + 500;
  for (let y = year + 1; y < year + 400; y += 1) {
    reconcileNpcArcs(state, y, y * 360);
    if (winner.bonusPower !== MAX_BONUS_POWER) break;
  }
  assert.equal(winner.bonusPower, MAX_BONUS_POWER, 'bonusPower never exceeds the cap');
  assert.ok(winner.powerScore >= before);
});

test('(b) bonusPower survives the yearly reconcileWorldPopulation recompute', () => {
  const e = game('std-bonus');
  const w = ensureNpcPopulationState(e.state, 0);
  const npc = w.dynamicNpcs.find((n) => n.alive);
  // Peak realm never cultivates further, and a long lifespan keeps it alive through the pass.
  Object.assign(npc, { realmTier: 5, subStage: 2, birthYear: -20, maxLifespanYears: 5000, bonusPower: 40 });
  const capped = w.dynamicNpcs.find((n) => n.alive && n.id !== npc.id);
  Object.assign(capped, { realmTier: 5, subStage: 1, birthYear: -20, maxLifespanYears: 5000, bonusPower: 9999 });
  w.lastPopulationYear = 0;
  const res = reconcileWorldPopulation(e.state, 360);
  assert.equal(res.reconciled, true);
  assert.ok(npc.alive && npc.bonusPower >= 40);
  assert.equal(npc.powerScore, basePower(npc) + Math.min(MAX_BONUS_POWER, npc.bonusPower));
  assert.equal(capped.powerScore, basePower(capped) + MAX_BONUS_POWER);
});

test('(c) pushLife keeps origin and priority milestones over routine spam', () => {
  const npc = { id: DYNAMIC_ID_BASE, lifeLog: [] };
  pushLife(npc, { dayIndex: 0, code: 'npc.life.origin', tag: 'origin' });
  const milestones = ['mate', 'heir', 'mentor', 'passing'];
  let day = 1;
  for (const tag of milestones) {
    for (let i = 0; i < 3; i += 1) pushLife(npc, { dayIndex: day++, code: 'npc.life.duel_win', tag: 'duel' });
    pushLife(npc, { dayIndex: day++, code: `npc.life.${tag}`, tag });
    for (let i = 0; i < 3; i += 1) pushLife(npc, { dayIndex: day++, code: 'npc.life.promoted', tag: i % 2 ? 'promotion' : 'cultivate' });
  }
  for (let i = 0; i < 20; i += 1) pushLife(npc, { dayIndex: day++, code: 'npc.life.duel_win', tag: 'duel' });

  assert.equal(npc.lifeLog.length, DYNAMIC_LIFE_LOG_CAP);
  assert.equal(npc.lifeLog[0].tag, 'origin');
  const tags = npc.lifeLog.map((e) => e.tag);
  for (const tag of milestones) assert.ok(tags.includes(tag), `${tag} kept`);
  const days = npc.lifeLog.map((e) => e.dayIndex);
  assert.deepEqual(days, [...days].sort((x, y) => x - y), 'chronological order preserved');
  // Remaining routine slots hold the newest routine entries.
  assert.equal(npc.lifeLog.at(-1).dayIndex, day - 1);

  // When every slot is a milestone, the oldest milestone (not origin) yields.
  const full = [{ tag: 'origin', dayIndex: 0 }, ...Array.from({ length: 8 }, (_, i) => ({ tag: 'mate', dayIndex: i + 1 }))];
  trimLifeLog(full, 8);
  assert.equal(full.length, 8);
  assert.equal(full[0].tag, 'origin');
  assert.equal(full[1].dayIndex, 2);
});

test('leader death leaves a sect_succession entry on the promoted successor', () => {
  const e = game('std-succession', 12);
  const w = ensureNpcPopulationState(e.state, 0);
  const faction = FACTIONS.find((f) => w.sectRosters[String(f.id)].elder.some((id) => id >= DYNAMIC_ID_BASE)) ?? FACTIONS[0];
  const roster = w.sectRosters[String(faction.id)];
  const oldLeaderId = roster.leader[0];
  let elder = w.dynamicNpcs.find((n) => roster.elder.includes(n.id));
  if (!elder) {
    elder = spawnNextGenNpc(e.state, { factionId: faction.id, sectRole: 'elder', realmTier: 4, dayIndex: 0 });
    roster.elder.push(elder.id);
  }
  Object.assign(elder, { realmTier: 5, bonusPower: MAX_BONUS_POWER, birthYear: -20, maxLifespanYears: 5000 });
  if (oldLeaderId >= DYNAMIC_ID_BASE) {
    Object.assign(w.dynamicNpcs.find((n) => n.id === oldLeaderId), { birthYear: -1000, maxLifespanYears: 10 });
  } else {
    if (!w.npcStates || typeof w.npcStates !== 'object') w.npcStates = {};
    w.npcStates[oldLeaderId] = { ...(w.npcStates[oldLeaderId] || {}), alive: false };
  }
  w.lastPopulationYear = 0;
  reconcileWorldPopulation(e.state, 360);
  assert.equal(w.sectRosters[String(faction.id)].leader[0], elder.id);
  const entry = elder.lifeLog.find((x) => x.tag === 'sect_succession');
  assert.ok(entry, 'succession logged');
  assert.equal(entry.code, 'npc.life.sect_succession');
  assert.equal(entry.params.factionId, faction.id);
  assert.equal(entry.params.predecessorId, oldLeaderId);
});
