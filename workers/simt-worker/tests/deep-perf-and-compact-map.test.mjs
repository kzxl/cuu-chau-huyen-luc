import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { CITIES } from '../src/core/world-data.js';
import { SimEngine, getStaticWorldAtlas } from '../src/modules/engine.js';
import { buildCityBestTradeHintsMap, getCityBestTradeHint } from '../src/modules/economy.js';
import { hydrateCompactMap } from '../public/js/api.js';
import worker from '../src/worker.js';

function createMockKv() {
  const data = new Map();
  return {
    async get(key, type) {
      const raw = data.get(key);
      if (raw === undefined) return null;
      return type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(key, value) {
      data.set(key, String(value));
    },
    async delete(key) {
      data.delete(key);
    }
  };
}

test('buildCityBestTradeHintsMap matches getCityBestTradeHint across all cities and invalidates on state mutations', () => {
  const engine = SimEngine.createNew('Test Trade Hints', '184', 'male');
  const state = engine.state;

  const verifyParity = (label) => {
    const map = buildCityBestTradeHintsMap(state);
    assert.equal(map.size, CITIES.length, `${label}: expected ${CITIES.length} entries`);
    for (const city of CITIES) {
      const expected = getCityBestTradeHint(state, city.id);
      const actual = map.get(city.id) ?? '';
      assert.equal(actual, expected, `${label}: mismatch at city ${city.id} (${city.nameVi})`);
    }
  };

  verifyParity('initial');

  // Mutate cityMarketShocks + spy level >= 2 + global marketShock + advance 5 days
  state.cityMarketShocks = state.cityMarketShocks || {};
  state.cityMarketShocks[1] = {
    factorPermilleDelta: 220,
    expiresDay: state.clock.dayIndex + 30,
    reasonVi: 'Test shock'
  };
  state.worldSim = state.worldSim || {};
  state.worldSim.spies = state.worldSim.spies || {};
  state.worldSim.spies[1] = { level: 2, plantedDay: state.clock.dayIndex };
  state.marketShocks = state.marketShocks || {};
  state.marketShocks[1] = 1120;
  verifyParity('after shock and spy');

  engine.advanceDays(5, { includeMap: false });
  verifyParity('after advancing 5 days');
});

test('hydrateCompactMap deep-equals full getMapScene on cold compact, warm compact, and after travel', () => {
  const engine = SimEngine.createNew('Test Compact Map', '184', 'male');
  const atlas = getStaticWorldAtlas();
  const full1 = engine.getMapScene();

  const coldCompact = engine.getMapScene(null, { compact: true });
  assert.equal(coldCompact.kind, 'map_compact');
  assert.equal(coldCompact.quotesReused, false);
  const hydratedCold = hydrateCompactMap(coldCompact, atlas, null);
  assert.deepEqual(hydratedCold, full1);

  const warmCompact = engine.getMapScene(null, { compact: true, quotesKey: coldCompact.quotesKey });
  assert.equal(warmCompact.kind, 'map_compact');
  assert.equal(warmCompact.quotesReused, true);
  const hydratedWarm = hydrateCompactMap(warmCompact, atlas, hydratedCold);
  assert.deepEqual(hydratedWarm, full1);

  // Move to a reachable neighbor city and verify quotes recompute cleanly
  const curId = engine.state.player.currentCityId;
  const targetCity = full1.cities.find((c) => c.id !== curId && c.quotes && c.quotes.length > 0 && !c.quotes[0].blockedReasonVi);
  assert.ok(targetCity, 'Expected a reachable target city');
  engine.state.player.currentCityId = targetCity.id;

  const fullAfterMove = engine.getMapScene();
  const compactAfterMove = engine.getMapScene(null, { compact: true, quotesKey: coldCompact.quotesKey });
  assert.equal(compactAfterMove.quotesReused, false);
  const hydratedAfterMove = hydrateCompactMap(compactAfterMove, atlas, hydratedWarm);
  assert.deepEqual(hydratedAfterMove, fullAfterMove);
});

test('Worker /api/world-atlas caches publicly and compact /api/map?quotesKey shrinks payload >= 75%', async () => {
  const env = { SIMT_SAVES: createMockKv() };
  const headers = { 'Content-Type': 'application/json', 'X-SimT-Client': 'deep_perf_01' };

  const atlasRes = await worker.fetch(new Request('https://simt.workers.dev/api/world-atlas'), env);
  assert.equal(atlasRes.status, 200);
  const cacheCtrl = atlasRes.headers.get('Cache-Control') || '';
  assert.match(cacheCtrl, /public/);
  assert.match(cacheCtrl, /max-age=3600/);
  const atlas = await atlasRes.json();
  assert.equal(atlas.cities.length, CITIES.length);

  const createRes = await worker.fetch(new Request('https://simt.workers.dev/api/saves', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'Atlas Tester', scenarioCode: '184', gender: 'male' })
  }), env);
  assert.equal(createRes.status, 200);

  const fullRes = await worker.fetch(new Request('https://simt.workers.dev/api/map', { headers }), env);
  assert.equal(fullRes.status, 200);
  const fullText = await fullRes.text();
  const fullMap = JSON.parse(fullText);

  const coldRes = await worker.fetch(new Request('https://simt.workers.dev/api/map?compact=1', { headers }), env);
  assert.equal(coldRes.status, 200);
  const coldMap = await coldRes.json();
  assert.equal(coldMap.kind, 'map_compact');
  assert.equal(coldMap.quotesReused, false);

  const warmRes = await worker.fetch(
    new Request(`https://simt.workers.dev/api/map?compact=1&quotesKey=${encodeURIComponent(coldMap.quotesKey)}`, { headers }),
    env
  );
  assert.equal(warmRes.status, 200);
  const warmText = await warmRes.text();
  const warmMap = JSON.parse(warmText);
  assert.equal(warmMap.quotesReused, true);

  const fullBytes = Buffer.byteLength(fullText, 'utf8');
  const warmBytes = Buffer.byteLength(warmText, 'utf8');
  const reductionPct = ((fullBytes - warmBytes) / fullBytes) * 100;
  assert.ok(reductionPct >= 75, `Expected >= 75% reduction, got ${reductionPct.toFixed(1)}% (${fullBytes} -> ${warmBytes} bytes)`);

  const hydrated = hydrateCompactMap(warmMap, atlas, fullMap);
  assert.deepEqual(hydrated, fullMap);

  const fullGz = gzipSync(Buffer.from(fullText)).length;
  const warmGz = gzipSync(Buffer.from(warmText)).length;
  assert.ok(warmGz < fullGz, `Expected gzip shrink (${fullGz} -> ${warmGz})`);
});

test('screens format large coin values with Vietnamese dot grouping via formatInt', () => {
  const engine = SimEngine.createNew('Test FormatInt Screens', '184', 'male');
  engine.state.ledger.liquid = 2000;
  engine.state.ledger.safe = 123456;
  engine.state.worldSim.playerBank = {
    founded: true,
    capital: 50000,
    depositRatePct: 2,
    loanRatePct: 5,
    branches: [1],
    deposits: [],
    loans: []
  };

  const inventory = engine.getScreen('self.inventory');
  assert.ok(JSON.stringify(inventory).includes('2.000 linh thạch'), 'Expected 2.000 linh thạch in self.inventory');

  const treasury = engine.getScreen('trade.treasury');
  const treasuryJson = JSON.stringify(treasury);
  assert.ok(treasuryJson.includes('50.000 linh thạch'), 'Expected 50.000 linh thạch in trade.treasury');
  assert.ok(!treasuryJson.includes('50,000 linh thạch'), 'Expected dot grouping, not comma');

  const cultivation = engine.getScreen('self.cultivation');
  assert.ok(JSON.stringify(cultivation).includes('125.456/25.000 linh thạch'), 'Expected 125.456/25.000 linh thạch in self.cultivation');
});
