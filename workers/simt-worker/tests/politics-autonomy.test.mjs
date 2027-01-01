import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignState } from '../src/core/state.js';
import { FACTIONS } from '../src/core/world-data.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { CITY_MAX, CITY_MIN, MAX_WARS, TROOP_MIN } from '../src/modules/world-sim/shared.js';
import {
  HERO_WAR_BONUS_CAP,
  HERO_WAR_BONUS_EACH,
  REGEN_TREASURY_PER_CITY,
  WAR_WINDOW_DAYS,
  regenerateFactions,
  sidePower,
  tickLivingWorld,
} from '../src/modules/world-sim/politics.js';

const fixedRng = { nextInt: (min) => min, next: () => 0 };

test('regenerateFactions restores troops and treasury per owned city and skips cityless factions', () => {
  const [a, b, c, d] = FACTIONS.map((f) => f.id);
  const cityOwners = {};
  for (let id = CITY_MIN; id <= CITY_MAX; id += 1) cityOwners[id] = c;
  cityOwners[CITY_MIN] = a;
  cityOwners[CITY_MIN + 1] = a;
  cityOwners[CITY_MIN + 2] = b;
  const world = {
    cityOwners,
    factionStats: {
      [a]: { troops: TROOP_MIN, treasury: 0, morale: 100 },
      [b]: { troops: TROOP_MIN, treasury: 0, morale: 100 },
      [d]: { troops: TROOP_MIN, treasury: 0, morale: 100 },
    },
  };
  regenerateFactions(world, 30);
  const sa = world.factionStats[a];
  const sb = world.factionStats[b];
  const sd = world.factionStats[d];
  assert.equal(sa.treasury, 2 * REGEN_TREASURY_PER_CITY);
  assert.equal(sb.treasury, REGEN_TREASURY_PER_CITY);
  assert.equal(sa.troops - TROOP_MIN, 2 * (sb.troops - TROOP_MIN));
  assert.ok(sb.troops > TROOP_MIN);
  assert.deepEqual(sd, { troops: TROOP_MIN, treasury: 0, morale: 100 }, 'cityless faction must not regenerate');
});

test('one 90-day tick evaluates wars on deterministic windows and respects MAX_WARS', () => {
  const SEED = 90901;
  const single = createCampaignState({ campaignId: 'pa-single', seed: SEED });
  const originDay = single.clock.dayIndex;
  tickLivingWorld(single, 90);
  const world = single.worldSim;
  assert.equal(world.lastSimDay, originDay + 90);
  assert.ok(world.wars.length <= MAX_WARS);
  for (const war of world.wars) {
    assert.equal(war.startDay % WAR_WINDOW_DAYS, 0, 'wars start only on window days');
    assert.ok(war.startDay > originDay && war.startDay <= originDay + 90);
  }
  const warEvents = world.wars.length + (single.chronicle || []).filter(
    (e) => e.dayIndex > originDay && (e.title === 'Linh mạch đổi chủ' || e.title === 'Linh mạch vẫn vững')
  ).length;
  assert.ok(warEvents >= 1, 'a 90-day seclusion should still see war activity');

  // Cadence is keyed to absolute days: one 90-day tick must equal ninety 1-day ticks.
  const stepped = createCampaignState({ campaignId: 'pa-single', seed: SEED });
  for (let i = 0; i < 90; i += 1) tickLivingWorld(stepped, 1);
  assert.equal(stepped.worldSim.lastSimDay, world.lastSimDay);
  assert.deepEqual(stepped.worldSim.wars, world.wars, 'tick size must not change war cadence');
  assert.deepEqual(stepped.worldSim.factionStats, world.factionStats);
  assert.deepEqual(stepped.worldSim.cityOwners, world.cityOwners);
});

test('sidePower adds a bounded bonus for living faction heroes pursuing war', () => {
  const hero = HERO_NPCS.find((npc) => HERO_NPCS.filter((o) => o.factionId === npc.factionId).length >= 2);
  assert.ok(hero, 'need a faction with at least two heroes');
  const allies = HERO_NPCS.filter((npc) => npc.factionId === hero.factionId);
  const stats = { troops: 10000, morale: 70 };
  const base = sidePower(stats, fixedRng, 10, hero.factionId);
  assert.equal(sidePower(stats, fixedRng, 10, hero.factionId, { npcStates: {} }), base);

  const oneAtWar = { npcStates: { [allies[0].id]: { goal: 'war' } } };
  assert.equal(sidePower(stats, fixedRng, 10, hero.factionId, oneAtWar), base + HERO_WAR_BONUS_EACH);

  const deadAtWar = { npcStates: { [allies[0].id]: { goal: 'war', alive: false } } };
  assert.equal(sidePower(stats, fixedRng, 10, hero.factionId, deadAtWar), base, 'dead heroes are ignored');

  const otherFaction = FACTIONS.find((f) => f.id !== hero.factionId).id;
  const baseOther = sidePower(stats, fixedRng, 10, otherFaction);
  assert.equal(sidePower(stats, fixedRng, 10, otherFaction, oneAtWar), baseOther, 'foreign heroes are ignored');

  const everyone = { npcStates: Object.fromEntries(HERO_NPCS.map((npc) => [npc.id, { goal: 'war' }])) };
  const bonus = sidePower(stats, fixedRng, 10, hero.factionId, everyone) - base;
  assert.equal(bonus, Math.min(HERO_WAR_BONUS_CAP, allies.length * HERO_WAR_BONUS_EACH));
});
