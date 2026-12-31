// Pure Web/ES2022 save store powered by @kzxl/zerojs/storage.
// Supports Cloudflare KV binding (env.SIMT_SAVES) with a bounded per-client in-memory fallback.
// Callers that read, change, and write a save must do so inside `runExclusive` (client-lock.js).
//
// Two modes:
// - Native KV metadata (binding has `list` + `getWithMetadata`): each save is one KV value whose
//   metadata carries the save-list summary, so listing is one `kv.list()` and saving is one PUT.
//   The active save id lives in the `simt_active` cookie (worker.js), not in KV.
// - Document store (memory fallback or minimal get/put/delete KV): a save blob plus a coalesced index.

import { createDocumentStore, createKvBackend } from '@kzxl/zerojs/storage';
import { createMemorySaves } from './memory-saves.js';
import { crc32 } from './core/save-codec.js';
import { CURRENT_SAVE_SCHEMA } from './core/code-migrate.js';
import { buildSaveSummary, fromKvMetadata, toKvMetadata } from './core/save-summary.js';

const memorySaves = createMemorySaves();

function sanitizeClientId(raw) {
  const cleaned = String(raw ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.length >= 6 ? cleaned.slice(0, 48) : 'default';
}

// Cash and game date change on nearly every command, so comparing them would write the index each
// time. They are left out: within the coalescing window the index may lag, and the save list reads
// those two fields from the saves themselves.
function summaryEqual(prev, next) {
  return prev.name === next.name
    && (prev.gender || 'male') === (next.gender || 'male')
    && (prev.startCityNameVi || '') === (next.startCityNameVi || '')
    && (prev.realmNameVi || 'Phàm Nhân') === (next.realmNameVi || 'Phàm Nhân')
    && (prev.generation || 1) === (next.generation || 1);
}

function normalizeMeta(campaignId, meta = {}) {
  return {
    campaignId,
    name: meta.name,
    gender: meta.gender || 'male',
    startCityNameVi: meta.startCityNameVi || '',
    realmNameVi: meta.realmNameVi || 'Phàm Nhân',
    generation: meta.generation || 1,
    liquidCash: meta.liquidCash ?? 0,
    gameDate: meta.gameDate,
    lastPlayedUtc: meta.lastPlayedUtc,
    modules: meta.modules ?? ['pure-js-xuanhuan']
  };
}

function tryParse(text) {
  if (typeof text !== 'string') return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function byLastPlayedDesc(a, b) {
  return String(b.lastPlayedUtc || '').localeCompare(String(a.lastPlayedUtc || ''));
}

function createMetadataKvStore(kv, cid) {
  const prefix = `simt:${cid}:save:`;
  const indexKey = `simt:${cid}:index`;
  const itemKey = (id) => `${prefix}${id}`;

  // Legacy (pre-metadata) index, read at most once per store instance and only when needed.
  let legacyIndexPromise = null;
  const readLegacyIndex = () => {
    legacyIndexPromise ??= kv.get(indexKey, 'text').then(tryParse, () => null);
    return legacyIndexPromise;
  };

  async function list() {
    const keys = [];
    let cursor;
    for (;;) {
      const page = await kv.list(cursor ? { prefix, cursor } : { prefix });
      keys.push(...(page?.keys ?? []));
      if (page?.list_complete !== false || !page.cursor) break;
      cursor = page.cursor;
    }

    const items = [];
    for (const key of keys) {
      const id = String(key.name).slice(prefix.length);
      if (!id) continue;
      let summary = key.metadata ? fromKvMetadata(id, key.metadata) : null;
      if (!summary) {
        // Saved before metadata existed: fill from the legacy index, else from the save itself.
        const legacy = await readLegacyIndex();
        const hit = Array.isArray(legacy?.items) ? legacy.items.find((x) => x?.campaignId === id) : null;
        if (hit) {
          summary = normalizeMeta(id, hit);
        } else {
          const snapshot = tryParse(await kv.get(itemKey(id), 'text'));
          if (snapshot) summary = normalizeMeta(id, buildSaveSummary(id, snapshot));
        }
      }
      if (summary) items.push(summary);
    }
    return items.sort(byLastPlayedDesc);
  }

  async function getRaw(id) {
    const { value, metadata } = (await kv.getWithMetadata(itemKey(id), 'text')) ?? {};
    if (value == null) return null;
    return { text: value, metadata: metadata ?? null };
  }

  async function getLegacyActiveId() {
    const parsed = await readLegacyIndex();
    return parsed?.activeId ?? null;
  }

  return {
    mode: 'kv',
    clientId: cid,
    hasMetadataList: true,
    usesCookieActive: true,
    list,
    readIndex: async () => ({ activeId: null, items: await list() }),
    getRaw,
    async get(id) {
      const raw = await getRaw(id);
      return raw ? tryParse(raw.text) : null;
    },
    async put(id, snapshotOrJson, meta, options = {}) {
      const jsonText = typeof snapshotOrJson === 'string' ? snapshotOrJson : JSON.stringify(snapshotOrJson);
      const nextCrc = crc32(jsonText);
      const normMeta = normalizeMeta(id, meta);
      if (
        options.prevCrc !== undefined
        && options.prevCrc !== null
        && (options.prevCrc >>> 0) === nextCrc
        && !options.forceWrite
      ) {
        return { written: false, crc: nextCrc, rev: options.prevRev ?? 1, summary: normMeta };
      }
      const nextRev = Math.max(1, (Number(options.prevRev) || 0) + 1);
      const sv = Number(options.saveSchema || CURRENT_SAVE_SCHEMA);
      await kv.put(itemKey(id), jsonText, { metadata: toKvMetadata(normMeta, { rev: nextRev, sv, crc: nextCrc }) });
      return { written: true, crc: nextCrc, rev: nextRev, summary: normMeta };
    },
    async delete(id) {
      await kv.delete(itemKey(id));
    },
    getLegacyActiveId,
    getActiveId: () => getLegacyActiveId(),
    // The `simt_active` cookie owns the active id in this mode.
    async setActiveId() {}
  };
}

export function createSaveStore(env, clientId = 'default') {
  const cid = sanitizeClientId(clientId);
  const kv = env?.SIMT_SAVES && typeof env.SIMT_SAVES.get === 'function' ? env.SIMT_SAVES : null;
  const hasNativeKvMeta = Boolean(kv && typeof kv.list === 'function' && typeof kv.getWithMetadata === 'function');
  if (hasNativeKvMeta) return createMetadataKvStore(kv, cid);

  const backend = kv ? createKvBackend(kv) : memorySaves.backendFor(cid);
  const itemKey = (id) => `simt:${cid}:save:${id}`;
  const docStore = createDocumentStore({
    backend,
    indexKey: `simt:${cid}:index`,
    itemKey,
    idField: 'campaignId',
    timestampField: 'lastPlayedUtc',
    coalesceMs: kv ? 60_000 : 0,
    summaryEqual
  });

  async function readRawText(campaignId) {
    const value = typeof docStore.getRaw === 'function'
      ? await docStore.getRaw(campaignId)
      : await backend.get(itemKey(campaignId));
    if (value == null) return null;
    return typeof value === 'string' ? value : JSON.stringify(value);
  }

  return {
    mode: backend.mode,
    clientId: cid,
    hasMetadataList: false,
    usesCookieActive: false,
    readIndex: () => docStore.readIndex(),
    list: () => docStore.list(),
    get: (campaignId) => docStore.get(campaignId),
    async getRaw(campaignId) {
      const text = await readRawText(campaignId);
      return text == null ? null : { text, metadata: null };
    },
    async put(campaignId, snapshotOrJson, meta, options = {}) {
      const entry = normalizeMeta(campaignId, meta);
      await docStore.put(campaignId, snapshotOrJson, entry, options);
      return { written: true, crc: null, rev: 1, summary: entry };
    },
    delete: (campaignId) => docStore.delete(campaignId),
    getActiveId: () => docStore.getActiveId(),
    getLegacyActiveId: () => docStore.getActiveId(),
    setActiveId: (campaignId) => docStore.setActiveId(campaignId)
  };
}

export function clearMemoryStores() {
  memorySaves.clear();
}
