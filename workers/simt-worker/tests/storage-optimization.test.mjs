import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine, getScenariosDto } from '../src/modules/engine.js';
import { encodeSimz, decodeSimz, isSimzBytes } from '../public/engine/core/save-codec.js';
import { buildSaveSummary, formatSaveDate, toKvMetadata, fromKvMetadata } from '../public/engine/core/save-summary.js';
import { CURRENT_SAVE_SCHEMA, migrateSaveCodes } from '../src/core/code-migrate.js';
import { CULTIVATION_TIERS } from '../src/core/world-data.js';
import { hashCanonical } from '@kzxl/zerojs/hash';
import { createIdbSaveStore } from '../public/js/idb-store.js';
import { createLocalApi } from '../public/js/local-store.js';
import { createSaveStore } from '../src/storage.js';
import worker from '../src/worker.js';
import { crc32 } from '../src/core/save-codec.js';

function memoryIndexedDB({ openError = null, quota = false } = {}) {
  const databases = new Map();
  const stats = { reads: { saves: 0, meta: 0, kv: 0 }, transactions: [] };
  return {
    stats,
    open(name) {
      const req = {};
      queueMicrotask(() => {
        if (openError) { req.error = openError; req.onerror?.(); return; }
        let db = databases.get(name);
        if (!db) {
          db = { maps: new Map(), objectStoreNames: { contains: (key) => db.maps.has(key) }, createObjectStore(key) { db.maps.set(key, new Map()); return {}; } };
          databases.set(name, db);
        }
        req.result = {
          objectStoreNames: db.objectStoreNames,
          createObjectStore: db.createObjectStore,
          transaction(names, mode) {
            const selected = Array.isArray(names) ? names : [names];
            stats.transactions.push({ names: selected, mode });
            const tx = { pending: 0, finished: false, maybeFinish() { if (!tx.pending && !tx.finished) { tx.finished = true; queueMicrotask(() => tx.oncomplete?.()); } } };
            tx.objectStore = (key) => {
              const map = db.maps.get(key);
              return {
                get(id) { stats.reads[key] += 1; return request((r) => { r.result = map.get(id); }); },
                getAll() { stats.reads[key] += 1; return request((r) => { r.result = [...map.values()]; }); },
                put(value, id) { return request((r) => { if (quota) { r.error = Object.assign(new Error('quota'), { name: 'QuotaExceededError' }); r.onerror?.(); tx.onerror?.(); tx.onabort?.(); return; } map.set(id, value); r.result = id; }); },
                delete(id) { return request((r) => { map.delete(id); r.result = undefined; }); }
              };
              function request(run) {
                const r = {};
                tx.pending += 1;
                queueMicrotask(() => { run(r); if (!r.error) r.onsuccess?.(); tx.pending -= 1; tx.maybeFinish(); });
                return r;
              }
            };
            return tx;
          }
        };
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    }
  };
}

function metadataKv(pageSize = 100) {
  const data = new Map();
  const ops = { gets: 0, puts: 0, deletes: 0, lists: 0 };
  return {
    ops,
    async get(key, type) { ops.gets += 1; const row = data.get(key); return row ? (type === 'json' ? JSON.parse(row.value) : row.value) : null; },
    async getWithMetadata(key) { ops.gets += 1; const row = data.get(key); return row ? { value: row.value, metadata: row.metadata } : { value: null, metadata: null }; },
    async put(key, value, options = {}) { ops.puts += 1; data.set(key, { value: String(value), metadata: options.metadata || null }); },
    async delete(key) { ops.deletes += 1; data.delete(key); },
    async list({ prefix = '', cursor = null } = {}) {
      ops.lists += 1;
      const keys = [...data.entries()].filter(([key]) => key.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b));
      const offset = Number(cursor || 0);
      const page = keys.slice(offset, offset + pageSize).map(([name, row]) => ({ name, metadata: row.metadata }));
      const next = offset + page.length;
      return { keys: page, list_complete: next >= keys.length, cursor: next >= keys.length ? undefined : String(next) };
    }
  };
}

test('SIMZ round-trips compressed and raw payloads and rejects corruption', async () => {
  const state = { player: { name: 'Đạo Hữu' }, clock: { year: 184, month: 1, day: 1 }, ledger: { liquid: 1 } };
  for (const compress of [true, false]) {
    const bytes = await encodeSimz(state, { compress });
    assert.equal(isSimzBytes(bytes), true);
    assert.deepEqual((await decodeSimz(bytes)).state, state);
  }
  const bytes = await encodeSimz(state, { compress: false });
  const damaged = bytes.slice(); damaged[damaged.length - 1] ^= 1;
  await assert.rejects(decodeSimz(damaged), (err) => err.code === 'save.corrupt');
  await assert.rejects(decodeSimz(new Uint8Array([83, 73, 77, 90])), (err) => err.code === 'save.corrupt');
  assert.deepEqual((await decodeSimz(JSON.stringify(state))).state, state);
});

test('SIMZ rejects oversized header rawLen and aborts gzip-bomb payloads before unbounded allocation', async () => {
  const big = new Uint8Array(16 * 1024);
  const compressed = await encodeSimz(JSON.stringify({ pad: 'a'.repeat(16 * 1024) }), { compress: true });

  // 1) Header rawLen above maxRawBytes fails before decompressing
  await assert.rejects(
    decodeSimz(compressed, { maxRawBytes: 1024 }),
    (err) => err.code === 'save.corrupt' && /exceeds maximum/i.test(err.message)
  );

  // 2) Crafted header claims 64 bytes while gzip payload expands past 64 bytes
  const crafted = compressed.slice();
  const view = new DataView(crafted.buffer, crafted.byteOffset, crafted.byteLength);
  view.setUint32(8, 64, true);
  await assert.rejects(
    decodeSimz(crafted, { maxRawBytes: big.byteLength * 2 }),
    (err) => err.code === 'save.corrupt' && /exceeds allowed size/i.test(err.message)
  );
});

test('SIMZ compression reduces a generated 600-day save below one quarter', async () => {
  const engine = SimEngine.createNew({ campaignId: 'cmp_storage600', name: 'Storage', scenarioCode: '184', seed: 1840502 });
  engine.advanceDays(600);
  const snapshot = engine.serialize();
  snapshot.chronicle = Array.from({ length: 600 }, (_, day) => ({ day: day + 1, event: 'Một ngày tu hành bình lặng.' }));
  const json = JSON.stringify(snapshot);
  const bytes = await encodeSimz(json, { compress: true });
  assert.ok(bytes.length < new TextEncoder().encode(json).length / 4);
});

test('save summaries keep compact metadata and canonical engine hydration', () => {
  assert.equal(formatSaveDate({ year: 184, month: 2, day: 3 }, 'dmy'), '03/02/184');
  assert.equal(formatSaveDate({ year: 184, month: 2, day: 3 }, 'iso'), '184-02-03');
  const source = SimEngine.createNew({ campaignId: 'cmp_storage1', name: 'Storage', scenarioCode: '184', seed: 1840502 }).serialize();
  const summary = buildSaveSummary(source.meta.campaignId, source, { dateFormat: 'iso' });
  const compact = toKvMetadata(summary);
  assert.ok(new TextEncoder().encode(JSON.stringify(compact)).length < 512);
  const restored = fromKvMetadata(summary.campaignId, compact);
  for (const key of ['name', 'gender', 'startCityNameVi', 'realmNameVi', 'generation', 'liquidCash', 'gameDate', 'modules']) {
    assert.deepEqual(restored[key], summary[key], `KV metadata round-trip mismatch for ${key}`);
  }
  for (const tier of CULTIVATION_TIERS) {
    const tierSnapshot = { ...source, cultivation: { realmTier: tier.tier, generation: 1 } };
    assert.equal(buildSaveSummary(source.meta.campaignId, tierSnapshot).realmNameVi, tier.nameVi);
  }
  const jsonEngine = SimEngine.fromJson(JSON.stringify(source));
  const snapshotEngine = SimEngine.fromSnapshot(source);
  assert.equal(hashCanonical(jsonEngine.serialize()), hashCanonical(snapshotEngine.serialize()));
  const schema2 = { meta: { saveSchema: CURRENT_SAVE_SCHEMA }, config: { scenarioCode: 'tiandao' } };
  migrateSaveCodes(schema2); assert.equal(schema2.config.scenarioCode, 'tiandao');
  migrateSaveCodes(schema2, { force: true }); assert.equal(schema2.config.scenarioCode, 'heavenly_court');
  const legacy = { meta: {}, config: { scenarioCode: 'tiandao' } };
  migrateSaveCodes(legacy); assert.equal(legacy.config.scenarioCode, 'heavenly_court'); assert.equal(legacy.meta.saveSchema, 2);
  assert.equal(typeof getScenariosDto, 'function');
});

test('IndexedDB store atomically persists saves, summaries, active id, and migrates legacy storage once', async () => {
  const idb = memoryIndexedDB();
  const legacyMap = new Map([
    ['simt.local.v1.index', JSON.stringify({ activeId: 'cmp_old', items: [{ campaignId: 'cmp_old', name: 'Legacy', lastPlayedUtc: '2026-01-01' }] })],
    ['simt.local.v1.save.cmp_old', JSON.stringify({ meta: { campaignId: 'cmp_old', name: 'Legacy' }, player: {}, clock: {}, ledger: {} })]
  ]);
  const legacyStorage = { getItem: (key) => legacyMap.get(key) ?? null };
  const store = createIdbSaveStore({ indexedDB: idb, legacyStorage });
  await store.ensureReady();
  assert.equal(await store.getActiveId(), 'cmp_old');
  assert.equal((await store.list())[0].name, 'Legacy');
  assert.equal(legacyMap.has('simt.local.v1.save.cmp_old'), true);
  await store.put('cmp_new', { player: {}, clock: {}, ledger: {} }, { name: 'New', lastPlayedUtc: '2026-02-01' }, { setActive: true });
  assert.equal((await store.get('cmp_new')).player !== undefined, true);
  const last = idb.stats.transactions.findLast((tx) => tx.mode === 'readwrite' && tx.names.includes('saves'));
  assert.deepEqual(last.names, ['saves', 'meta', 'kv']); assert.equal(last.mode, 'readwrite');
  const readsBefore = idb.stats.reads.saves;
  await store.list(); assert.equal(idb.stats.reads.saves, readsBefore);
  await store.delete('cmp_new'); assert.equal(await store.getActiveId(), null);
  const deletion = idb.stats.transactions.findLast((tx) => tx.mode === 'readwrite' && tx.names.includes('saves'));
  assert.deepEqual(deletion.names, ['saves', 'meta', 'kv']);
});

test('local API exports and imports SIMZ and falls back when IndexedDB open fails', async () => {
  const idb = memoryIndexedDB();
  const api = createLocalApi({ SimEngine, getScenariosDto, storage: null, idb });
  const hud = await api.createSave('Nén thử', '184');
  const exported = await api.exportSave(hud.campaignId, { format: 'simz' });
  assert.equal(exported.format, 'simz');
  const imported = await api.importSave(exported.bytes);
  assert.equal(imported.name, 'Nén thử');
  const fallback = createLocalApi({ SimEngine, getScenariosDto, idb: memoryIndexedDB({ openError: new Error('blocked') }) });
  assert.equal((await fallback.health()).storage, 'memory');
  const fallbackWeb = createLocalApi({ SimEngine, getScenariosDto, storage: { getItem: () => null, setItem() {}, removeItem() {} }, idb: memoryIndexedDB({ openError: new Error('blocked') }) });
  assert.equal((await fallbackWeb.health()).storage, 'localStorage');
  const quotaApi = createLocalApi({ SimEngine, getScenariosDto, idb: memoryIndexedDB({ quota: true }) });
  await assert.rejects(() => quotaApi.createSave('Full'), (err) => err.code === 'storage.quota' && err.status === 507);
});

test('metadata KV Worker routes list without reads and uses active cookies for state and writes', async () => {
  const kv = metadataKv();
  const env = { SIMT_SAVES: kv };
  const request = (path, { method = 'GET', body, cookie = '' } = {}) => worker.fetch(new Request(`https://simt.test${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  }), env);
  const created = await request('/api/saves', { method: 'POST', body: { name: 'KV Save', scenarioCode: '184', gender: 'male' } });
  const hud = await created.json();
  const cookies = created.headers.getSetCookie();
  const cid = cookies.find((value) => value.startsWith('simt_cid=')).split(';')[0];
  const active = cookies.find((value) => value.startsWith('simt_active=')).split(';')[0];
  const saveKey = (id) => `simt:${cid.slice('simt_cid='.length)}:save:${id}`;
  assert.equal(kv.ops.puts, 1); assert.equal(kv.ops.gets, 0);
  for (let i = 0; i < 4; i += 1) {
    const doc = SimEngine.createNew({ campaignId: `cmp_seed_${i}`, name: `Seed ${i}`, scenarioCode: '184', seed: 200 + i }).serialize();
    const summary = buildSaveSummary(doc.meta.campaignId, doc, { dateFormat: 'dmy' });
    await kv.put(saveKey(doc.meta.campaignId), JSON.stringify(doc), { metadata: toKvMetadata(summary, { crc: crc32(JSON.stringify(doc)) }) });
  }
  kv.ops.gets = 0; kv.ops.puts = 0; kv.ops.lists = 0;
  const listRes = await request('/api/saves', { cookie: `${cid}; ${active}` });
  assert.equal((await listRes.json()).length, 5); assert.equal(kv.ops.lists, 1); assert.equal(kv.ops.gets, 0);

  kv.ops.gets = 0; kv.ops.puts = 0;
  const opened = await request(`/api/saves/${hud.campaignId}/open`, { method: 'POST', cookie: `${cid}; ${active}` });
  assert.equal(opened.status, 200); assert.equal(kv.ops.gets, 1); assert.equal(kv.ops.puts, 0);
  kv.ops.gets = 0; kv.ops.puts = 0;
  const closed = await request('/api/saves/close', { method: 'POST', cookie: `${cid}; ${active}` });
  assert.equal(closed.headers.getSetCookie().some((value) => value.startsWith('simt_active=;')), true);
  assert.equal(kv.ops.gets, 0); assert.equal(kv.ops.puts, 0);

  kv.ops.gets = 0; kv.ops.puts = 0;
  await request('/api/state', { cookie: `${cid}; ${active}` });
  assert.equal(kv.ops.gets, 1); assert.equal(kv.ops.puts, 0);
  kv.ops.gets = 0; kv.ops.puts = 0;
  await request('/api/advance', { method: 'POST', cookie: `${cid}; ${active}`, body: { days: 1, includeMap: false } });
  assert.equal(kv.ops.gets, 1); assert.equal(kv.ops.puts, 1);
  kv.ops.gets = 0; kv.ops.puts = 0;
  const failed = await request('/api/commands', { method: 'POST', cookie: `${cid}; ${active}`, body: { screenId: 'invalid.screen', commandId: 'invalid.command', includeMap: false } });
  assert.equal((await failed.json()).ok, false); assert.equal(kv.ops.gets, 1); assert.equal(kv.ops.puts, 0);
  kv.ops.gets = 0; kv.ops.puts = 0; kv.ops.deletes = 0;
  await request(`/api/saves/cmp_seed_3`, { method: 'DELETE', cookie: cid });
  assert.equal(kv.ops.deletes, 1); assert.equal(kv.ops.gets, 0); assert.equal(kv.ops.puts, 0);

  const paged = metadataKv(2);
  for (let i = 0; i < 5; i += 1) await paged.put(`simt:c_paging:save:cmp_${i}`, '{}', { metadata: { n: `S${i}`, t: `2026-01-0${i + 1}` } });
  paged.ops.lists = 0;
  const pagedStore = createSaveStore({ SIMT_SAVES: paged }, 'c_paging');
  assert.equal((await pagedStore.list()).length, 5); assert.equal(paged.ops.lists, 3);
  const sameJson = '{"same":true}';
  const direct = createSaveStore({ SIMT_SAVES: paged }, 'c_direct');
  const skipped = await direct.put('cmp_same', sameJson, { name: 'same' }, { prevCrc: crc32(sameJson), prevRev: 3 });
  assert.equal(skipped.written, false); assert.equal(paged.ops.puts, 5);
});
