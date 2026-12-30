import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { SimEngine } from '../src/modules/engine.js';
import { CITIES } from '../src/core/world-data.js';
import { buildCityBestTradeHintsMap, getCityBestTradeHint } from '../src/modules/economy.js';

function createMockKv() {
  const data = new Map();
  const ops = { gets: 0, puts: 0, deletes: 0 };
  return {
    ops,
    data,
    resetOps() {
      ops.gets = 0;
      ops.puts = 0;
      ops.deletes = 0;
    },
    async get(key, type) {
      ops.gets += 1;
      const raw = data.get(key);
      if (raw === undefined) return null;
      return type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(key, value) {
      ops.puts += 1;
      data.set(key, String(value));
    },
    async delete(key) {
      ops.deletes += 1;
      data.delete(key);
    }
  };
}

function req(urlPath, method = 'GET', body = null, clientId = 'kv_budget_01') {
  const headers = { 'X-SimT-Client': clientId };
  let payload;
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return new Request(`https://simt.workers.dev${urlPath}`, { method, headers, body: payload });
}

test('KV budget: save creation, unchanged meta command, and advance with includeMap=false minimize KV ops', async () => {
  const kv = createMockKv();
  const env = { SIMT_SAVES: kv };

  // Create save: 1 save put + 1 index get + 1 index put (no separate setActiveId call)
  kv.resetOps();
  const createdRes = await worker.fetch(req('/api/saves', 'POST', { name: 'KV Tester', scenarioCode: '184' }), env);
  assert.equal(createdRes.status, 200);
  assert.ok(kv.ops.puts <= 2, `Expected <=2 KV puts on create, got ${kv.ops.puts}`);
  assert.ok(kv.ops.gets <= 1, `Expected <=1 KV get on create, got ${kv.ops.gets}`);

  // Run command that changes neither liquidCash, realm, generation, nor gameDate
  kv.resetOps();
  const noopCmd = await (await worker.fetch(req('/api/commands', 'POST', {
    screenId: 'self.cultivation',
    commandId: 'mystic:invalid_probe_noop',
    includeMap: false
  }), env)).json();
  assert.equal(noopCmd.map, null);
  assert.equal(kv.ops.puts, 0, 'Failed command should not write KV');

  // Run advance with includeMap=false and activeScreenId (gameDate changes -> <=2 puts, <=3 gets)
  kv.resetOps();
  const adv = await (await worker.fetch(req('/api/advance', 'POST', {
    days: 1,
    includeMap: false,
    activeScreenId: 'trade.bazaar'
  }), env)).json();
  assert.equal(adv.ok, true);
  assert.equal(adv.map, null);
  assert.equal(adv.screen?.screenId, 'trade.bazaar');
  assert.ok(kv.ops.puts <= 2, `Expected <=2 KV puts on advance, got ${kv.ops.puts}`);
  assert.ok(kv.ops.gets <= 3, `Expected <=3 KV gets on advance, got ${kv.ops.gets}`);

  // Direct store check: unchanged summary within 60s uses exactly 1 KV put
  const { createSaveStore } = await import('../src/storage.js');
  const store = createSaveStore(env, 'kv_budget_01');
  const activeId = await store.getActiveId();
  const snap = await store.get(activeId);
  const indexBefore = await kv.get('simt:kv_budget_01:index', 'json');
  const meta = indexBefore.items.find((x) => x.campaignId === activeId);
  kv.resetOps();
  await store.put(activeId, JSON.stringify(snap), { ...meta, lastPlayedUtc: new Date().toISOString() }, { setActive: true });
  assert.equal(kv.ops.puts, 1, `Expected 1 KV put when index summary unchanged, got ${kv.ops.puts}`);
  assert.equal(kv.ops.gets, 1, `Expected 1 KV get when index summary unchanged, got ${kv.ops.gets}`);
});

test('Worker API supports includeMap=false, default includeMap=true, and activeScreenId on advance/rest', async () => {
  const kv = createMockKv();
  const env = { SIMT_SAVES: kv };

  await worker.fetch(req('/api/saves', 'POST', { name: 'Map Flag', scenarioCode: '184' }), env);

  // Default /api/advance returns full map
  const advFull = await (await worker.fetch(req('/api/advance', 'POST', { days: 1 }), env)).json();
  assert.equal(advFull.ok, true);
  assert.ok(advFull.map && Array.isArray(advFull.map.cities));
  assert.equal(advFull.screen?.screenId, 'city.hub');

  // /api/rest with includeMap=false & activeScreenId returns null map and requested screen
  const restLite = await (await worker.fetch(req('/api/rest', 'POST', {
    includeMap: false,
    activeScreenId: 'self.cultivation'
  }), env)).json();
  assert.equal(restLite.ok, true);
  assert.equal(restLite.map, null);
  assert.equal(restLite.screen?.screenId, 'self.cultivation');

  // /api/rest with empty body still succeeds and returns full map
  const restDefault = await (await worker.fetch(req('/api/rest', 'POST', null), env)).json();
  assert.equal(restDefault.ok, true);
  assert.ok(restDefault.map && Array.isArray(restDefault.map.cities));
});

test('GET /api/screens/world.map returns 200 with valid screenId and alerts', async () => {
  const kv = createMockKv();
  const env = { SIMT_SAVES: kv };

  await worker.fetch(req('/api/saves', 'POST', { name: 'World Map', scenarioCode: '184' }), env);
  const res = await worker.fetch(req('/api/screens/world.map'), env);
  assert.equal(res.status, 200);
  const screen = await res.json();
  assert.equal(screen.screenId, 'world.map');
  assert.ok(Array.isArray(screen.alerts) && screen.alerts.length >= 1);
});

test('buildCityBestTradeHintsMap matches getCityBestTradeHint across all 50 cities', () => {
  const engine = SimEngine.createNew({
    campaignId: 'hint_parity',
    name: 'Parity Tester',
    scenarioCode: '184',
    seed: 1840502,
    gender: 'male'
  });
  const hintsMap = buildCityBestTradeHintsMap(engine.state);
  assert.equal(hintsMap.size, CITIES.length);
  for (const city of CITIES) {
    assert.equal(hintsMap.get(city.id), getCityBestTradeHint(engine.state, city.id), `Mismatch at city ${city.id}`);
  }
});
