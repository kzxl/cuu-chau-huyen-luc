// Pure Web/ES2022 save store powered by @kzxl/zerojs/storage.
// Supports Cloudflare KV binding (env.SIMT_SAVES) with a bounded per-client in-memory fallback.
// Callers that read, change, and write a save must do so inside `runExclusive` (client-lock.js).

import { createDocumentStore, createKvBackend } from '@kzxl/zerojs/storage';
import { createMemorySaves } from './memory-saves.js';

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

export function createSaveStore(env, clientId = 'default') {
  const cid = sanitizeClientId(clientId);
  const kv = env?.SIMT_SAVES && typeof env.SIMT_SAVES.get === 'function' ? env.SIMT_SAVES : null;
  const backend = kv ? createKvBackend(kv) : memorySaves.backendFor(cid);
  const docStore = createDocumentStore({
    backend,
    indexKey: `simt:${cid}:index`,
    itemKey: (id) => `simt:${cid}:save:${id}`,
    idField: 'campaignId',
    timestampField: 'lastPlayedUtc',
    coalesceMs: kv ? 60_000 : 0,
    summaryEqual
  });

  return {
    mode: backend.mode,
    clientId: cid,
    readIndex: () => docStore.readIndex(),
    list: () => docStore.list(),
    get: (campaignId) => docStore.get(campaignId),
    async put(campaignId, snapshotOrJson, meta, options = {}) {
      await docStore.put(campaignId, snapshotOrJson, normalizeMeta(campaignId, meta), options);
    },
    delete: (campaignId) => docStore.delete(campaignId),
    getActiveId: () => docStore.getActiveId(),
    setActiveId: (campaignId) => docStore.setActiveId(campaignId)
  };
}

export function clearMemoryStores() {
  memorySaves.clear();
}
