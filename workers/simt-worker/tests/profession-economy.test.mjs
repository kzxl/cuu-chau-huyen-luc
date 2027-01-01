import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ITEMS } from '../src/modules/economy-data.js';
import { BEAST_SPECIES } from '../src/modules/spirit-beasts.js';
import { SPECIES_REAGENT_MAP, harvestBeastReagent, getCityProfessionDemand, getBreederOverview, executeProfessionEcoCommand } from '../src/modules/profession-economy.js';

const base = () => ({ clock: { dayIndex: 20 }, player: { currentCityId: 1, beasts: { roster: [{ id: 7, nameVi: 'Linh Thú', speciesCode: 'wolf', tier: 1, bond: 30, injuredUntilDay: 0 }] } }, cultivation: {} });
const clone = (value) => structuredClone(value);

test('all beast species map to real beast reagent items', () => {
  assert.deepEqual(Object.keys(SPECIES_REAGENT_MAP).sort(), Object.keys(BEAST_SPECIES).sort());
  for (const id of Object.values(SPECIES_REAGENT_MAP)) assert.ok(ITEMS.some((item) => item.id === id && item.category === 'beastpart'));
});

test('harvest failures leave state untouched', () => {
  const cases = [
    [base(), 999],
    [Object.assign(base(), { player: { currentCityId: 1, beasts: { roster: [{ id: 7, speciesCode: 'wolf', bond: 14 }] } } }), 7],
    [Object.assign(base(), { player: { currentCityId: 1, beasts: { roster: [{ id: 7, speciesCode: 'wolf', bond: 30, injuredUntilDay: 21 }] } } }), 7],
    [Object.assign(base(), { player: { currentCityId: 1, beasts: { roster: [{ id: 7, speciesCode: 'wolf', bond: 30, lastHarvestDay: 19 }] } } }), 7],
    [Object.assign(base(), { player: { currentCityId: 1, beasts: { roster: [{ id: 7, speciesCode: 'wolf', bond: 30 }], harvestLog: { dayIndex: 20, count: 3 } } } }), 7],
  ];
  for (const [state, id] of cases) { const before = clone(state); assert.equal(harvestBeastReagent(state, id).ok, false); assert.deepEqual(state, before); }
});

test('harvest adds reagent and applies quantity, bond, guild XP, and cooldown', () => {
  const state = base();
  state.guilds = { memberships: { gatherer_guild: { rank: 1, xp: 0 } } };
  state.player.beasts.roster[0].bond = 20;
  const result = harvestBeastReagent(state, 7);
  assert.equal(result.ok, true); assert.equal(result.qty, 1); assert.equal(state.bag[1][result.itemId], 1);
  assert.equal(state.player.beasts.roster[0].bond, 18); assert.equal(state.guilds.memberships.gatherer_guild.xp, 10);
  assert.equal(result.nextHarvestDay, 27);
  const beastPath = base(); beastPath.cultivation = { daoPath: 'beast' };
  assert.equal(harvestBeastReagent(beastPath, 7).qty, 2);
  const tier3 = base(); tier3.player.beasts.roster[0].tier = 3;
  assert.equal(harvestBeastReagent(tier3, 7).qty, 2);
});

test('profession demand is read-only, deterministic, clamped, and responds to requests', () => {
  const state = base(); const before = clone(state);
  const first = getCityProfessionDemand(state); const second = getCityProfessionDemand(clone(state));
  assert.deepEqual(state, before); assert.deepEqual(first, second);
  assert.ok(first.demands.every((entry) => entry.scarcityPct >= -15 && entry.scarcityPct <= 35));
  const withRequests = clone(state);
  withRequests.player.craftRenown = { requests: Array.from({ length: 8 }, (_, i) => ({ id: i, discipline: 'alchemy', status: 'active', itemId: 45 })) };
  const changed = getCityProfessionDemand(withRequests);
  assert.ok(changed.demands.find((entry) => entry.discipline === 'alchemy').scarcityPct > first.demands.find((entry) => entry.discipline === 'alchemy').scarcityPct);
  assert.equal(withRequests.player.craftRenown.requests.length, 8);
});

test('breeder overview and command handlers expose the slice commands', () => {
  const state = base();
  assert.equal(getBreederOverview(state)[0].canHarvest, true);
  assert.equal(executeProfessionEcoCommand(state, 'breed:harvest:7').ok, true);
  assert.equal(executeProfessionEcoCommand(state, 'breed:demand').ok, true);
});

test('module source is browser-safe and contains no forbidden currency wording', async () => {
  const source = await readFile(new URL('../src/modules/profession-economy.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /from\s+['"]node:/);
  assert.doesNotMatch(source, /\bquan\b(?!\s+(?:trọng|hệ|bế quan))|đồng vàng/i);
});
