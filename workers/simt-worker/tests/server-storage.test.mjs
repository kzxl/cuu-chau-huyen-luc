import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { runExclusive } from '../src/client-lock.js';
import { createMemorySaves } from '../src/memory-saves.js';
import { clearMemoryStores } from '../src/storage.js';

function createSlowKv() {
  const data = new Map();
  const ops = { puts: 0 };
  const nap = () => new Promise((resolve) => setTimeout(resolve, 2));
  return {
    data,
    ops,
    async get(key) { await nap(); return data.get(key) ?? null; },
    async put(key, value) { await nap(); ops.puts += 1; data.set(key, String(value)); },
    async delete(key) { await nap(); data.delete(key); }
  };
}

function client(env, clientId, ctx) {
  return async (method, path, body) => {
    const res = await worker.fetch(new Request(`https://simt.workers.dev${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-SimT-Client': clientId },
      body: body ? JSON.stringify(body) : undefined
    }), env, ctx);
    return { status: res.status, body: await res.json() };
  };
}

const ONE_DAY = { days: 1, includeMap: false };

test('Concurrent commands from one client are all applied', async () => {
  const call = client({ SIMT_SAVES: createSlowKv() }, 'lock_client_1');
  await call('POST', '/api/saves', { name: 'Lock' });
  const before = (await call('GET', '/api/state')).body.turn;
  await Promise.all([1, 2, 3, 4, 5].map(() => call('POST', '/api/advance', ONE_DAY)));
  assert.equal((await call('GET', '/api/state')).body.turn, before + 5);
});

test('A failing request releases the client lock and work is registered with waitUntil', async () => {
  const registered = [];
  const call = client({ SIMT_SAVES: createSlowKv() }, 'lock_client_2', { waitUntil: (p) => registered.push(p) });
  const [failed, created] = await Promise.all([
    call('POST', '/api/advance', ONE_DAY),
    call('POST', '/api/saves', { name: 'After failure' })
  ]);
  assert.equal(failed.status, 400);
  assert.equal(created.status, 200);
  assert.equal(registered.length, 2);
  await Promise.all(registered);
});

test('runExclusive does not wait forever for a holder that never finishes', async () => {
  runExclusive('dead', () => new Promise(() => {}));
  assert.equal(await runExclusive('dead', () => 'ran', { maxWaitMs: 20 }), 'ran');
});

test('Index writes are coalesced while the save list stays exact', async () => {
  const kv = createSlowKv();
  const call = client({ SIMT_SAVES: kv }, 'index_client');
  await call('POST', '/api/saves', { name: 'Budget' });
  kv.ops.puts = 0;
  for (let i = 0; i < 20; i += 1) await call('POST', '/api/advance', ONE_DAY);
  assert.ok(kv.ops.puts <= 21, `Expected <=21 KV puts for 20 advances, got ${kv.ops.puts}`);

  const [saveKey] = [...kv.data.keys()].filter((key) => key.includes(':save:'));
  const save = JSON.parse(kv.data.get(saveKey));
  const { clock } = save;
  const pad = (n) => String(n).padStart(2, '0');
  const [listed] = (await call('GET', '/api/saves')).body;
  assert.equal(listed.gameDate, `${pad(clock.day)}/${pad(clock.month)}/${clock.year}`);
  assert.equal(listed.liquidCash, save.ledger.liquid);
  assert.equal(listed.lastPlayedUtc, save.meta.lastPlayedUtc);
  assert.equal(listed.isActive, true);
});

test('Memory saves drop the least recently used client and cap each client', async () => {
  const saves = createMemorySaves({ totalChars: 100, clientChars: 60 });
  const [a, b, c] = ['a', 'b', 'c'].map((id) => saves.backendFor(id));
  assert.equal(await a.get('k'), null);
  assert.equal(saves.clientCount, 0, 'Reading must not allocate a client');

  await a.put('k', 'x'.repeat(40));
  await b.put('k', 'x'.repeat(40));
  await a.get('k');
  await c.put('k', 'x'.repeat(40));
  assert.equal(await b.get('k'), null);
  assert.equal((await a.get('k')).length, 40);
  assert.equal(saves.usedChars, 80);

  await assert.rejects(() => a.put('k2', 'x'.repeat(30)), (e) => e.code === 'storage.quota' && e.status === 507);
  await a.put('k', 'x');
  await c.delete('k');
  assert.equal(saves.usedChars, 1);
  assert.equal(saves.clientCount, 1);
});

test('Without KV, a save survives between requests', async () => {
  clearMemoryStores();
  const call = client({}, 'memory_client');
  await call('POST', '/api/saves', { name: 'Volatile' });
  assert.equal((await call('GET', '/api/state')).body.playerName !== '', true);
  assert.equal((await call('GET', '/api/saves')).body.length, 1);
});
