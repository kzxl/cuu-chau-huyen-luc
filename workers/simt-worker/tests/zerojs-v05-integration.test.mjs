import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripDiacritics } from '@kzxl/zerojs/text';
import { createCamera2D, sampleCatmullRom } from '@kzxl/zerojs/geom';
import { SimEngine, getScenariosDto } from '../src/modules/engine.js';
import { createLocalApi } from '../public/js/local-store.js';
import { logChronicle, pushBounded, clampFinite } from '../src/core/state-utils.js';
import worker from '../src/worker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const vendorDir = path.resolve(__dirname, '..', 'public', 'engine', 'vendor', 'zerojs');

function createMockKv() {
  const data = new Map();
  const ops = { gets: 0, puts: 0, deletes: 0 };
  return {
    ops,
    reset() {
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

function createMockWebStorage({ throwQuotaOn = -1 } = {}) {
  const map = new Map();
  let writes = 0;
  return {
    get writes() { return writes; },
    resetWrites() { writes = 0; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) {
      if (throwQuotaOn >= 0 && writes >= throwQuotaOn) {
        const e = new Error('QuotaExceededError');
        e.name = 'QuotaExceededError';
        throw e;
      }
      writes += 1;
      map.set(k, String(v));
    },
    removeItem(k) { map.delete(k); }
  };
}

test('Vendored browser ZeroJs storage.js resolves rewritten relative imports cleanly', async () => {
  const url = new URL(`file://${path.join(vendorDir, 'storage.js').replace(/\\/g, '/')}`).href;
  const mod = await import(url);
  assert.equal(typeof mod.createDocumentStore, 'function');
  assert.equal(typeof mod.createWebStorageBackend, 'function');
  assert.equal(typeof mod.writeEnvelope, 'function');
  assert.equal(typeof mod.readEnvelope, 'function');
});

test('stripDiacritics matches Vietnamese diacritic-insensitive drawer searches', () => {
  const norm = (s) => stripDiacritics(s).toLowerCase();
  assert.ok(norm('Kim Đan Sơ Kỳ').includes(norm('kim dan')));
  assert.ok(norm('Đại Đạo Trúc Cơ').includes(norm('dai dao')));
  assert.ok(norm('Động Phủ Tư Gia').includes(norm('dong phu')));
  assert.ok(norm('Huyền Băng Tinh Phách').includes(norm('huyen bang')));
});

test('createLocalApi powered by @kzxl/zerojs/storage supports coalescing, quota 507, and .simt.json envelope', async () => {
  const web = createMockWebStorage();
  const api = createLocalApi({ SimEngine, getScenariosDto, storage: web });
  const hud = await api.createSave('Đạo Hữu Thử', '184', 'male');
  assert.equal(hud.hasActiveSave, true);

  // Export uses versioned simt-save envelope and ZeroJs slugify
  const exported = await api.exportSave(hud.campaignId);
  assert.ok(exported.filename.startsWith('dao-huu-thu-'));
  assert.equal(exported.payload.format, 'simt-save');
  assert.equal(exported.payload.version, 1);

  // Import verifies and persists
  const imported = await api.importSave(exported.json);
  assert.equal(imported.name, 'Đạo Hữu Thử');

  // Unchanged summary write coalesces to 1 setItem (blob only, index skipped)
  web.resetWrites();
  await api.executeCommand('self.cultivation', 'mystic:invalid_probe_noop', null, { includeMap: false });
  assert.equal(web.writes, 1, `Expected 1 localStorage write when summary unchanged, got ${web.writes}`);

  // Quota error maps cleanly to 507
  const fullStorage = createMockWebStorage({ throwQuotaOn: 0 });
  const fullApi = createLocalApi({ SimEngine, getScenariosDto, storage: fullStorage });
  await assert.rejects(
    () => fullApi.createSave('Full', '184', 'female'),
    (e) => e.code === 'storage.quota' && e.status === 507
  );
});

test('Worker withHeaders appends Set-Cookie and createSaveStore coalesces KV writes', async () => {
  const kv = createMockKv();
  const env = { SIMT_SAVES: kv };
  const res = await worker.fetch(new Request('https://simt.workers.dev/api/health'), env);
  assert.equal(res.status, 200);
  const cookies = res.headers.getSetCookie();
  assert.ok(cookies.some((c) => c.startsWith('simt_cid=')), 'Expected simt_cid Set-Cookie header');

  kv.reset();
  const created = await worker.fetch(new Request('https://simt.workers.dev/api/saves', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-SimT-Client': 'zerojs_v05_01' },
    body: JSON.stringify({ name: 'ZeroJs v0.5', scenarioCode: '184' })
  }), env);
  assert.equal(created.status, 200);
  assert.equal(kv.ops.puts, 2, 'New save should write blob + index (setActive folded)');

  kv.reset();
  await worker.fetch(new Request('https://simt.workers.dev/api/advance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-SimT-Client': 'zerojs_v05_01' },
    body: JSON.stringify({ days: 1, includeMap: false, activeScreenId: 'self.cultivation' })
  }), env);
  assert.ok(kv.ops.puts <= 2);
  assert.ok(kv.ops.gets <= 3);
});

test('createCamera2D and sampleCatmullRom match map viewport semantics', () => {
  const cam = createCamera2D({ mapWidth: 2800, mapHeight: 1880, viewWidth: 1400, viewHeight: 900, minZoom: 0.22, maxZoom: 3.8, zoom: 0.6 });
  cam.fitView({ availW: 1200, availH: 760, margin: 0.96, instant: true });
  assert.equal(cam.state.x, 1400);
  assert.equal(cam.state.y, 940);
  const pts = sampleCatmullRom([[10, 20], [80, 60], [160, 30]], 12);
  assert.equal(pts.length, 25);
  assert.deepEqual(pts[0], [10, 20]);
  assert.deepEqual(pts[24], [160, 30]);
});

test('state-utils clampFinite, pushBounded, and logChronicle enforce bounds cleanly', () => {
  assert.equal(clampFinite(Number.NaN, 5, 10), 5);
  assert.equal(clampFinite(99, 5, 10), 10);
  const arr = [1, 2];
  pushBounded(arr, 3, 2);
  assert.deepEqual(arr, [2, 3]);

  const fakeState = { clock: { year: 184, month: 5, day: 2, dayIndex: 122 }, player: { currentCityId: 1 }, chronicle: [] };
  for (let i = 0; i < 130; i += 1) logChronicle(fakeState, `T${i}`, `N${i}`);
  assert.equal(fakeState.chronicle.length, 120);
  assert.equal(fakeState.chronicle[0].title, 'T10');
  assert.equal(fakeState.chronicle[119].title, 'T129');
});
