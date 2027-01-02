import test from 'node:test';
import assert from 'node:assert/strict';
import { hashCanonical } from '@kzxl/zerojs/hash';
import { createRng } from '../src/core/rng.js';
import { addDays, createDate, formatDateLong, formatDateShort, fromDayIndex, getEraTitle, getSeason, getSolarTerm, toDayIndex } from '../src/core/clock.js';
import { buildFinancialReport, chargeLiquid, payLiquid, recentEntries, transferToSafe, withdrawFromSafe } from '../src/core/ledger.js';
import { CELESTIAL_PHENOMENA, CITIES, CULTIVATION_TIERS, FACTIONS, LEY_LINES, MYSTIC_REALMS, ROUTES, SCENARIOS, STARTER_VILLAGE_IDS, WORLD_CANVAS, findMysticRealm, findShortestPath, getCelestialPhenomenon } from '../src/core/world-data.js';
import { createCampaignState } from '../src/core/state.js';
import { SimEngine } from '../src/modules/engine.js';

test('RNG is deterministic and handles inclusive bounds and empty picks', () => {
  const a = createRng(42);
  const b = createRng(42);
  assert.equal(a.next(), b.next());
  assert.equal(a.nextInt(1, 6), b.nextInt(1, 6));
  assert.equal(a.pick([]), null);
  assert.equal(a.getSeed(), b.getSeed());
});

test('SimT calendar converts, formats, and names seasons and solar terms', () => {
  const d = createDate(184, 5, 2);
  assert.deepEqual(fromDayIndex(toDayIndex(d)), d);
  assert.deepEqual(addDays(d, 30), createDate(184, 6, 2));
  assert.equal(formatDateShort(d), '02/05/184');
  assert.equal(formatDateLong(d), 'Ngày 2 Tháng 5 Năm 184');
  assert.equal(getSeason(5).key, 'summer');
  assert.ok(getSolarTerm(d).length > 0);
  assert.ok(getEraTitle(220).includes('Tiên Môn'));
});

test('ledger posts, rejects overdrafts, and reports period totals', () => {
  const state = createCampaignState({ campaignId: 'c1', scenarioCode: '184' });
  payLiquid(state, 500, 'TEST.IN', 'Thu linh thạch');
  chargeLiquid(state, 200, 'TEST.OUT', 'Mua phù lục');
  transferToSafe(state, 300);
  withdrawFromSafe(state, 100);
  assert.equal(state.ledger.liquid, 2100);
  assert.equal(state.ledger.safe, 200);
  assert.throws(() => chargeLiquid(state, 99999, 'OVER', 'Quá mức'), (e) => e.code === 'ledger.insufficient');
  const report = buildFinancialReport(state, state.clock.dayIndex, state.clock.dayIndex);
  assert.equal(report.income, 600);
  assert.equal(report.spend, 500);
  assert.ok(recentEntries(state, 2).length === 2);
});

test('world catalogs have required counts, unique lore, and connected routes', () => {
  assert.equal(WORLD_CANVAS.width, 7200);
  assert.equal(WORLD_CANVAS.height, 4200);
  assert.equal(SCENARIOS.length, 4);
  assert.equal(FACTIONS.length, 12);
  assert.equal(CITIES.length, 164);
  assert.equal(STARTER_VILLAGE_IDS.length, 6);
  assert.equal(MYSTIC_REALMS.length, 64);
  assert.ok(MYSTIC_REALMS.filter((realm) => realm.minRealmTier === 5).length >= 2);
  assert.equal(LEY_LINES.length, 13);
  assert.equal(CULTIVATION_TIERS.length, 6);
  assert.equal(CELESTIAL_PHENOMENA.length, 6);
  assert.equal(findMysticRealm('jade_pool_peak').id, 1);
  assert.equal(findMysticRealm('returning_ruin_maelstrom').id, 13);
  assert.equal(findMysticRealm('thunder_pool').id, 19);
  assert.equal(getCelestialPhenomenon(0).daysRemaining, 10);
  assert.ok(ROUTES.length >= 75);
  for (const city of CITIES) {
    const path = findShortestPath(1, city.id);
    assert.ok(path.pathNodeIds.includes(city.id), `City ${city.id} (${city.nameVi}) must be reachable from city 1`);
  }
});

test('campaign state is serializable and seeded from its scenario', () => {
  const state = createCampaignState({ campaignId: 'test', name: 'Lữ Khách', scenarioCode: '184', seed: 1840502 });
  assert.equal(state.meta.scenarioCode, '184');
  assert.ok(STARTER_VILLAGE_IDS.includes(state.player.currentCityId));
  assert.equal(state.bag[state.player.currentCityId][1], 5);
  assert.equal(state.farms.length, 2);
  assert.deepEqual(state.farms.map((plot) => plot.rented), [false, false]);
  assert.equal(state.worldSim.rivals.length, 6);
  assert.equal(Object.keys(state.worldSim.cityOwners).length, CITIES.length);
  assert.doesNotThrow(() => JSON.stringify(state));
});

test('seeded SimEngine runs produce identical canonical state hash via @kzxl/zerojs/hash', () => {
  const stripMetaTime = (snap) => {
    const copy = structuredClone(snap);
    delete copy.meta.createdUtc;
    delete copy.meta.lastPlayedUtc;
    return copy;
  };
  const a = SimEngine.createNew({ campaignId: 'det-1', name: 'Lữ Khách', scenarioCode: '184', seed: 1840502 });
  const b = SimEngine.createNew({ campaignId: 'det-1', name: 'Lữ Khách', scenarioCode: '184', seed: 1840502 });
  a.advanceDays(5);
  b.advanceDays(5);
  a.rest();
  b.rest();
  const digestA = hashCanonical(stripMetaTime(a.serialize()));
  const digestB = hashCanonical(stripMetaTime(b.serialize()));
  assert.match(digestA, /^[0-9a-f]{16}$/);
  assert.equal(digestA, digestB);
});
