import { ZeroError } from '@kzxl/zerojs/result';

const INDEX_KEY = 'simt.local.v1.index';
const SAVE_PREFIX = 'simt.local.v1.save.';

function requestResult(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB request failed.'));
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted.'));
  });
}

export function createIdbSaveStore({ indexedDB = globalThis.indexedDB, dbName = 'simt_local_v2', legacyStorage = null, quotaMessage = 'Bộ nhớ trình duyệt đã đầy.' } = {}) {
  let dbPromise = null;
  let migrationPromise = null;

  function wrapIdbError(err) {
    if (err?.name === 'QuotaExceededError' || err?.code === 22) {
      const mapped = new ZeroError('storage.quota', quotaMessage);
      mapped.status = 507;
      throw mapped;
    }
    throw err;
  }

  function openDb() {
    if (!indexedDB) return Promise.reject(new Error('IndexedDB is unavailable.'));
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      let req;
      try { req = indexedDB.open(dbName, 1); } catch (err) { reject(err); return; }
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of ['saves', 'meta', 'kv']) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB open failed.'));
      req.onblocked = () => reject(new Error('IndexedDB open was blocked.'));
    }).catch((err) => { dbPromise = null; throw err; });
    return dbPromise;
  }

  async function migrate(db) {
    if (!legacyStorage) return;
    if (migrationPromise) return migrationPromise;
    migrationPromise = (async () => {
      const checkTx = db.transaction(['kv'], 'readonly');
      const already = await requestResult(checkTx.objectStore('kv').get('migratedV1'));
      await transactionDone(checkTx);
      if (already) return;

      let index = null;
      const entries = [];
      try {
        const rawIndex = legacyStorage.getItem(INDEX_KEY);
        if (rawIndex) {
          index = JSON.parse(rawIndex);
          const ids = Array.isArray(index) ? index : (Array.isArray(index?.items) ? index.items : []);
          for (const item of ids) {
            const id = typeof item === 'string' ? item : item?.campaignId;
            if (!id) continue;
            const json = legacyStorage.getItem(`${SAVE_PREFIX}${id}`);
            if (!json) continue;
            try {
              const doc = JSON.parse(json);
              const summary = item && typeof item === 'object' ? item : doc?.meta || {};
              entries.push({ id, json, summary: { ...summary, campaignId: id } });
            } catch { /* Skip a corrupt legacy save. */ }
          }
        }
      } catch { /* Mark malformed legacy data as migrated to avoid retry loops. */ }

      try {
        const tx = db.transaction(['saves', 'meta', 'kv'], 'readwrite');
        const saves = tx.objectStore('saves');
        const meta = tx.objectStore('meta');
        const kv = tx.objectStore('kv');
        for (const entry of entries) {
          saves.put(entry.json, entry.id);
          meta.put(entry.summary, entry.id);
        }
        const activeId = index?.activeId || index?.active || null;
        if (activeId) kv.put(activeId, 'activeId');
        kv.put(true, 'migratedV1');
        await transactionDone(tx);
      } catch (err) { wrapIdbError(err); }
    })().catch((err) => { migrationPromise = null; throw err; });
    return migrationPromise;
  }

  async function ready() {
    const db = await openDb();
    await migrate(db);
    return db;
  }

  async function run(names, mode, action) {
    const db = await ready();
    try {
      const tx = db.transaction(names, mode);
      const done = transactionDone(tx);
      try {
        const value = await action(tx);
        await done;
        return value;
      } catch (err) {
        await done.catch(() => {});
        wrapIdbError(err);
      }
    } catch (err) { wrapIdbError(err); }
  }

  async function getRaw(id) {
    return run(['saves'], 'readonly', async (tx) => (await requestResult(tx.objectStore('saves').get(id))) ?? null);
  }

  return {
    mode: 'indexeddb',
    ensureReady: async () => { await ready(); return true; },
    list: async () => run(['meta'], 'readonly', async (tx) => (await requestResult(tx.objectStore('meta').getAll()) || []).sort((a, b) => String(b.lastPlayedUtc || '').localeCompare(String(a.lastPlayedUtc || '')))),
    getRaw,
    get: async (id) => {
      const raw = await getRaw(id);
      if (typeof raw !== 'string') return raw;
      try { return JSON.parse(raw); } catch { return null; }
    },
    getActiveId: async () => run(['kv'], 'readonly', async (tx) => (await requestResult(tx.objectStore('kv').get('activeId'))) ?? null),
    setActiveId: async (id) => run(['kv'], 'readwrite', async (tx) => { await requestResult(tx.objectStore('kv').put(id ?? null, 'activeId')); return id ?? null; }),
    put: async (id, jsonOrDoc, meta, { setActive = false } = {}) => {
      const json = typeof jsonOrDoc === 'string' ? jsonOrDoc : JSON.stringify(jsonOrDoc);
      const entry = { ...meta, campaignId: id };
      return run(['saves', 'meta', 'kv'], 'readwrite', async (tx) => {
        await Promise.all([
          requestResult(tx.objectStore('saves').put(json, id)),
          requestResult(tx.objectStore('meta').put(entry, id)),
          ...(setActive ? [requestResult(tx.objectStore('kv').put(id, 'activeId'))] : [])
        ]);
        return entry;
      });
    },
    delete: async (id) => run(['saves', 'meta', 'kv'], 'readwrite', async (tx) => {
      const kv = tx.objectStore('kv');
      const active = await requestResult(kv.get('activeId'));
      await Promise.all([requestResult(tx.objectStore('saves').delete(id)), requestResult(tx.objectStore('meta').delete(id))]);
      if (active === id) await requestResult(kv.put(null, 'activeId'));
      return true;
    })
  };
}
