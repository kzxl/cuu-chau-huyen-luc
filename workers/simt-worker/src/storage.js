// Pure Web/ES2022 save store powered by @kzxl/zerojs/storage.
// Supports Cloudflare KV binding (env.SIMT_SAVES) with an isolated per-client in-memory fallback.

import { KeyedMutex } from '@kzxl/zerojs/async';
import { createDocumentStore, createKvBackend, createMemoryBackend } from '@kzxl/zerojs/storage';

const MEMORY_BACKENDS = new Map();
const clientMutex = new KeyedMutex();

function sanitizeClientId(raw) {
  const cleaned = String(raw ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.length >= 6 ? cleaned.slice(0, 48) : 'default';
}

function getMemoryBackend(clientId) {
  const key = sanitizeClientId(clientId);
  let backend = MEMORY_BACKENDS.get(key);
  if (!backend) {
    backend = createMemoryBackend();
    MEMORY_BACKENDS.set(key, backend);
  }
  return backend;
}

function summaryEqual(prev, next) {
  return prev.name === next.name
    && (prev.gender || 'male') === (next.gender || 'male')
    && (prev.startCityNameVi || '') === (next.startCityNameVi || '')
    && (prev.realmNameVi || 'Phàm Nhân') === (next.realmNameVi || 'Phàm Nhân')
    && (prev.generation || 1) === (next.generation || 1)
    && (prev.liquidCash ?? 0) === (next.liquidCash ?? 0)
    && prev.gameDate === next.gameDate;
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
  const backend = kv ? createKvBackend(kv) : getMemoryBackend(cid);
  const docStore = createDocumentStore({
    backend,
    indexKey: `simt:${cid}:index`,
    itemKey: (id) => `simt:${cid}:save:${id}`,
    idField: 'campaignId',
    timestampField: 'lastPlayedUtc',
    coalesceMs: kv ? 60_000 : 0,
    summaryEqual,
    lock: clientMutex,
    lockKey: cid
  });

  return {
    mode: backend.mode,
    clientId: cid,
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
  MEMORY_BACKENDS.clear();
}
