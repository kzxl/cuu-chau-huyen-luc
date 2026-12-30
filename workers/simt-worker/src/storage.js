// Pure Web/ES2022 save store: supports Cloudflare KV binding (env.SIMT_SAVES)
// with an isolated per-client in-memory fallback for local dev, tests, or free-tier previews.

import { KeyedMutex } from '@kzxl/zerojs/async';

const MEMORY_CLIENTS = new Map();
const clientMutex = new KeyedMutex();

function withClientLock(clientId, task) {
  return clientMutex.run(clientId, task);
}

function sanitizeClientId(raw) {
  const cleaned = String(raw ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.length >= 6 ? cleaned.slice(0, 48) : 'default';
}

function getMemoryBucket(clientId) {
  const key = sanitizeClientId(clientId);
  let bucket = MEMORY_CLIENTS.get(key);
  if (!bucket) {
    bucket = { activeId: null, saves: new Map() };
    MEMORY_CLIENTS.set(key, bucket);
  }
  return bucket;
}

export function createSaveStore(env, clientId = 'default') {
  const cid = sanitizeClientId(clientId);
  const kv = env?.SIMT_SAVES && typeof env.SIMT_SAVES.get === 'function' ? env.SIMT_SAVES : null;

  if (kv) {
    const indexKey = `simt:${cid}:index`;
    const saveKey = (id) => `simt:${cid}:save:${id}`;

    async function readIndex() {
      const raw = await kv.get(indexKey, 'json');
      return raw && typeof raw === 'object'
        ? { activeId: raw.activeId ?? null, items: Array.isArray(raw.items) ? raw.items : [] }
        : { activeId: null, items: [] };
    }

    async function writeIndex(index) {
      await kv.put(indexKey, JSON.stringify(index));
    }

    return {
      mode: 'kv',
      clientId: cid,
      async list() {
        const index = await readIndex();
        return index.items;
      },
      async get(campaignId) {
        return await kv.get(saveKey(campaignId), 'json');
      },
      async put(campaignId, snapshotOrJson, meta, options = {}) {
        const json = typeof snapshotOrJson === 'string' ? snapshotOrJson : JSON.stringify(snapshotOrJson);
        const setActive = Boolean(options?.setActive);
        return withClientLock(cid, async () => {
          await kv.put(saveKey(campaignId), json);
          const index = await readIndex();
          const entry = {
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
          const pos = index.items.findIndex((x) => x.campaignId === campaignId);
          const activeUnchanged = !setActive || index.activeId === campaignId;
          if (pos >= 0) {
            const prev = index.items[pos];
            const summaryUnchanged = prev.name === entry.name
              && (prev.gender || 'male') === entry.gender
              && (prev.startCityNameVi || '') === entry.startCityNameVi
              && (prev.realmNameVi || 'Phàm Nhân') === entry.realmNameVi
              && (prev.generation || 1) === entry.generation
              && (prev.liquidCash ?? 0) === entry.liquidCash
              && prev.gameDate === entry.gameDate;
            const prevMs = Date.parse(prev.lastPlayedUtc || '');
            const nextMs = Date.parse(entry.lastPlayedUtc || '');
            const recentEnough = Number.isFinite(prevMs) && Number.isFinite(nextMs) && nextMs >= prevMs && (nextMs - prevMs) < 60_000;
            if (summaryUnchanged && activeUnchanged && recentEnough) {
              return;
            }
            index.items[pos] = entry;
          } else {
            index.items.unshift(entry);
          }
          if (setActive) index.activeId = campaignId;
          await writeIndex(index);
        });
      },
      async delete(campaignId) {
        return withClientLock(cid, async () => {
          await kv.delete(saveKey(campaignId));
          const index = await readIndex();
          index.items = index.items.filter((x) => x.campaignId !== campaignId);
          if (index.activeId === campaignId) index.activeId = null;
          await writeIndex(index);
        });
      },
      async getActiveId() {
        const index = await readIndex();
        return index.activeId;
      },
      async setActiveId(campaignId) {
        return withClientLock(cid, async () => {
          const index = await readIndex();
          index.activeId = campaignId ?? null;
          await writeIndex(index);
        });
      }
    };
  }

  const bucket = getMemoryBucket(cid);
  return {
    mode: 'memory',
    clientId: cid,
    async list() {
      return [...bucket.saves.values()].map(({ meta }) => ({ ...meta }));
    },
    async get(campaignId) {
      const record = bucket.saves.get(campaignId);
      return record ? JSON.parse(record.json) : null;
    },
    async put(campaignId, snapshotOrJson, meta, options = {}) {
      const json = typeof snapshotOrJson === 'string' ? snapshotOrJson : JSON.stringify(snapshotOrJson);
      bucket.saves.set(campaignId, {
        json,
        meta: {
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
        }
      });
      if (options?.setActive) bucket.activeId = campaignId;
    },
    async delete(campaignId) {
      bucket.saves.delete(campaignId);
      if (bucket.activeId === campaignId) bucket.activeId = null;
    },
    async getActiveId() {
      return bucket.activeId;
    },
    async setActiveId(campaignId) {
      bucket.activeId = campaignId ?? null;
    }
  };
}

export function clearMemoryStores() {
  MEMORY_CLIENTS.clear();
}
