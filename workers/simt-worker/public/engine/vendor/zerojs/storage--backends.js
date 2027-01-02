// @ts-check
import { ZeroError } from './result.js';

/** @param {any} err */
function isQuotaError(err) {
  return Boolean(err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 'storage.quota'));
}

/** @param {any} err @param {string} [message] */
function wrapStorageError(err, message = 'Storage quota exceeded') {
  if (isQuotaError(err) && err.code !== 'storage.quota') {
    return new ZeroError('storage.quota', message, { status: 507, detail: null });
  }
  return err;
}

/** @param {string} code @param {string} message @param {number} [status] */
export function makeStorageError(code, message, status = 400) {
  return new ZeroError(code, message, { status, detail: null });
}

const KV_LIST_MAX = 1000;
const PUT_OPTION_KEYS = ['metadata', 'expiration', 'expirationTtl'];

/** @param {any} options @returns {Record<string, any> | null} */
function pickPutOptions(options) {
  if (!options || typeof options !== 'object') return null;
  /** @type {Record<string, any> | null} */
  let out = null;
  for (const name of PUT_OPTION_KEYS) {
    if (options[name] !== undefined) {
      if (!out) out = {};
      out[name] = options[name];
    }
  }
  return out;
}

/** @param {any} metadata */
function cloneMetadata(metadata) {
  if (metadata === undefined || metadata === null) return null;
  return JSON.parse(JSON.stringify(metadata));
}

/** @param {any} entry */
function normalizeListKey(entry) {
  return {
    name: entry.name,
    metadata: entry.metadata ?? null,
    expiration: entry.expiration ?? null,
  };
}

/**
 * Paginates `list({ prefix, cursor })` until the listing is complete.
 * @param {(opts: { prefix: string, cursor?: string }) => Promise<{ keys: any[], listComplete: boolean, cursor: string | null }>} list
 * @param {string} prefix
 */
async function collectAll(list, prefix) {
  const out = [];
  /** @type {string | undefined} */
  let cursor;
  for (;;) {
    const page = await list(cursor === undefined ? { prefix } : { prefix, cursor });
    for (const entry of page.keys) out.push(normalizeListKey(entry));
    if (page.listComplete || !page.cursor || page.cursor === cursor) break;
    cursor = page.cursor;
  }
  return out;
}

/** @param {{ now?: () => number }} [options] */
export function createMemoryBackend({ now = () => Date.now() } = {}) {
  /** @type {Map<string, { value: string, metadata: any, expiration: number | null }>} */
  const map = new Map();

  /** @param {string} key */
  function live(key) {
    const rec = map.get(key);
    if (!rec) return null;
    if (rec.expiration !== null && rec.expiration * 1000 <= now()) {
      map.delete(key);
      return null;
    }
    return rec;
  }

  /** @param {{ prefix?: string, cursor?: string | null, limit?: number }} [options] */
  async function list({ prefix = '', cursor, limit } = {}) {
    let offset = 0;
    if (cursor !== undefined && cursor !== null && cursor !== '') {
      offset = /^\d+$/.test(String(cursor)) ? Number(cursor) : NaN;
      if (!Number.isSafeInteger(offset)) throw makeStorageError('storage.invalid_cursor', 'List cursor is invalid.', 400);
    }
    let size = KV_LIST_MAX;
    if (limit !== undefined && limit !== null) {
      if (!Number.isInteger(limit) || limit < 1) throw new RangeError('limit must be a positive integer');
      size = Math.min(limit, KV_LIST_MAX);
    }
    const names = [];
    for (const key of map.keys()) {
      if (key.startsWith(prefix) && live(key)) names.push(key);
    }
    names.sort();
    const slice = names.slice(offset, offset + size);
    const end = offset + slice.length;
    const listComplete = end >= names.length;
    return {
      keys: slice.map((name) => {
        const rec = /** @type {{ value: string, metadata: any, expiration: number | null }} */ (map.get(name));
        return { name, metadata: cloneMetadata(rec.metadata), expiration: rec.expiration };
      }),
      listComplete,
      cursor: listComplete ? null : String(end),
    };
  }

  return {
    mode: 'memory',
    hasMetadata: true,
    /** @param {string} key */
    async get(key) {
      const rec = live(key);
      return rec ? rec.value : null;
    },
    /** @param {string} key */
    async getWithMetadata(key) {
      const rec = live(key);
      return rec ? { value: rec.value, metadata: cloneMetadata(rec.metadata) } : { value: null, metadata: null };
    },
    /** @param {string} key @param {string} value @param {Record<string, any>} [options] */
    async put(key, value, options) {
      const opts = pickPutOptions(options);
      let expiration = null;
      if (opts && opts.expiration !== undefined) {
        if (!Number.isFinite(opts.expiration)) throw new RangeError('expiration must be a finite number of epoch seconds');
        expiration = Math.floor(opts.expiration);
      } else if (opts && opts.expirationTtl !== undefined) {
        if (!Number.isFinite(opts.expirationTtl) || opts.expirationTtl <= 0) {
          throw new RangeError('expirationTtl must be a positive number of seconds');
        }
        expiration = Math.floor(now() / 1000) + Math.floor(opts.expirationTtl);
      }
      map.set(key, { value: String(value), metadata: cloneMetadata(opts ? opts.metadata : null), expiration });
    },
    /** @param {string} key */
    async delete(key) {
      map.delete(key);
    },
    list,
    async listAll(prefix = '') {
      return collectAll(list, prefix);
    },
    clear() {
      map.clear();
    },
  };
}

/**
 * Wraps an injected Web Storage-compatible object ({ getItem, setItem, removeItem }).
 * Falls back to an internal Map when the injected storage is null or throws non-quota errors.
 * Maps QuotaExceededError to ZeroError('storage.quota') with status 507.
 * @param {{ getItem(key: string): string | null, setItem(key: string, value: string): void, removeItem(key: string): void } | null | undefined} storage
 * @param {{ quotaMessage?: string }} [options]
 */
export function createWebStorageBackend(storage, { quotaMessage = 'Storage quota exceeded' } = {}) {
  const fallback = new Map();
  let backing = storage && typeof storage.getItem === 'function' ? storage : null;

  return {
    get mode() {
      return backing ? 'web-storage' : 'memory';
    },
    /** @param {string} key */
    async get(key) {
      if (!backing) return fallback.has(key) ? fallback.get(key) : null;
      try {
        return backing.getItem(key);
      } catch {
        backing = null;
        return fallback.has(key) ? fallback.get(key) : null;
      }
    },
    /** @param {string} key @param {string} value */
    async put(key, value) {
      const str = String(value);
      if (!backing) {
        fallback.set(key, str);
        return;
      }
      try {
        backing.setItem(key, str);
      } catch (err) {
        if (isQuotaError(err)) throw wrapStorageError(err, quotaMessage);
        backing = null;
        fallback.set(key, str);
      }
    },
    /** @param {string} key */
    async delete(key) {
      if (!backing) {
        fallback.delete(key);
        return;
      }
      try {
        backing.removeItem(key);
      } catch {
        // Ignore deletion failures on detached/restricted storage.
      }
    },
  };
}

/**
 * Wraps an injected Cloudflare KV-compatible binding ({ get, put, delete }).
 * @param {{
 *   get(key: string, type?: string): Promise<any>,
 *   put(key: string, value: string, options?: any): Promise<any>,
 *   delete(key: string): Promise<any>,
 *   list?: (options?: any) => Promise<any>,
 *   getWithMetadata?: (key: string, type?: string) => Promise<any>
 * }} kv
 */
export function createKvBackend(kv) {
  if (!kv || typeof kv.get !== 'function' || typeof kv.put !== 'function' || typeof kv.delete !== 'function') {
    throw new TypeError('kv backend must implement get, put, and delete');
  }

  /** @param {string} key */
  async function get(key) {
    const val = await kv.get(key, 'text');
    return val === undefined ? null : val;
  }

  /** @param {{ prefix?: string, cursor?: string | null, limit?: number }} [options] */
  async function list({ prefix = '', cursor, limit } = {}) {
    if (typeof kv.list !== 'function') {
      throw new ZeroError('storage.unsupported', 'KV binding does not support list()', { status: 501 });
    }
    /** @type {Record<string, unknown>} */
    const opts = {};
    if (prefix) opts.prefix = prefix;
    if (cursor !== undefined && cursor !== null) opts.cursor = cursor;
    if (limit !== undefined && limit !== null) opts.limit = limit;
    const page = await kv.list(opts);
    const listComplete = page?.list_complete !== undefined
      ? page.list_complete !== false
      : page?.listComplete !== undefined
        ? page.listComplete !== false
        : true;
    return {
      keys: page?.keys ?? [],
      listComplete,
      cursor: page?.cursor ?? null,
    };
  }

  return {
    mode: 'kv',
    hasMetadata: typeof kv.list === 'function' && typeof kv.getWithMetadata === 'function',
    get,
    /** @param {string} key */
    async getWithMetadata(key) {
      if (typeof kv.getWithMetadata !== 'function') return { value: await get(key), metadata: null };
      const res = await kv.getWithMetadata(key, 'text');
      return { value: res?.value ?? null, metadata: res?.metadata ?? null };
    },
    /** @param {string} key @param {string} value @param {Record<string, any>} [options] */
    async put(key, value, options) {
      const kvOpts = pickPutOptions(options);
      if (kvOpts) await kv.put(key, String(value), kvOpts);
      else await kv.put(key, String(value));
    },
    /** @param {string} key */
    async delete(key) {
      await kv.delete(key);
    },
    list,
    async listAll(prefix = '') {
      return collectAll(list, prefix);
    },
  };
}

/**
 * IndexedDB string key-value backend over an explicitly injected IDBFactory.
 * @param {{ indexedDB?: any, dbName?: string, storeName?: string, version?: number, quotaMessage?: string }} [options]
 */
export function createIndexedDbBackend({
  indexedDB = null,
  dbName = 'zerojs_kv',
  storeName = 'kv',
  version = 1,
  quotaMessage = 'Storage quota exceeded',
} = {}) {
  const factory = indexedDB && typeof indexedDB.open === 'function' ? indexedDB : null;
  /** @type {Promise<any> | null} */
  let dbPromise = null;
  /** @type {any} */
  let db = null;
  let openGen = 0;

  /** @param {any} conn */
  function dropConnection(conn) {
    if (db === conn) {
      db = null;
      dbPromise = null;
    }
  }

  function open() {
    if (!factory) return Promise.reject(new Error('createIndexedDbBackend requires an injected indexedDB factory with open()'));
    if (dbPromise) return dbPromise;
    const gen = openGen;
    const pending = new Promise((resolve, reject) => {
      let settled = false;
      /** @param {any} error */
      const fail = (error) => {
        if (settled) return;
        settled = true;
        reject(error);
      };
      let req;
      try {
        req = factory.open(dbName, version);
      } catch (error) {
        fail(error);
        return;
      }
      req.onupgradeneeded = () => {
        const conn = req.result;
        if (!conn.objectStoreNames.contains(storeName)) conn.createObjectStore(storeName);
      };
      req.onsuccess = () => {
        const conn = req.result;
        if (settled || gen !== openGen) {
          try { conn.close(); } catch { /* ignore */ }
          if (!settled) fail(new Error(`IndexedDB open cancelled for "${dbName}"`));
          return;
        }
        settled = true;
        conn.onversionchange = () => {
          try { conn.close(); } catch { /* ignore */ }
          dropConnection(conn);
        };
        conn.onclose = () => {
          dropConnection(conn);
        };
        db = conn;
        resolve(conn);
      };
      req.onerror = () => fail(req.error || new Error(`IndexedDB open failed for "${dbName}"`));
      req.onblocked = () => fail(new Error(`IndexedDB open blocked for "${dbName}"`));
    });
    dbPromise = pending;
    pending.catch(() => {
      if (dbPromise === pending) dbPromise = null;
    });
    return pending;
  }

  /**
   * @param {'readonly' | 'readwrite'} mode
   * @param {(store: any) => any} makeRequest
   */
  async function run(mode, makeRequest) {
    const conn = await open();
    return new Promise((resolve, reject) => {
      /** @type {any} */
      let result;
      let tx;
      try {
        tx = conn.transaction(storeName, mode);
        const req = makeRequest(tx.objectStore(storeName));
        req.onsuccess = () => { result = req.result; };
      } catch (/** @type {any} */ error) {
        if (error && error.name === 'InvalidStateError') dropConnection(conn);
        reject(wrapStorageError(error, quotaMessage));
        return;
      }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(wrapStorageError(tx.error || new Error('IndexedDB transaction failed'), quotaMessage));
      tx.onabort = () => reject(wrapStorageError(tx.error || new Error('IndexedDB transaction aborted'), quotaMessage));
    });
  }

  /** @param {{ prefix?: string, cursor?: string | null, limit?: number }} [options] */
  async function list({ prefix = '', cursor, limit } = {}) {
    let offset = 0;
    if (cursor !== undefined && cursor !== null && cursor !== '') {
      offset = /^\d+$/.test(String(cursor)) ? Number(cursor) : NaN;
      if (!Number.isSafeInteger(offset)) throw makeStorageError('storage.invalid_cursor', 'List cursor is invalid.', 400);
    }
    let size = KV_LIST_MAX;
    if (limit !== undefined && limit !== null) {
      if (!Number.isInteger(limit) || limit < 1) throw new RangeError('limit must be a positive integer');
      size = Math.min(limit, KV_LIST_MAX);
    }
    const conn = await open();
    /** @type {string[]} */
    const names = await new Promise((resolve, reject) => {
      /** @type {string[]} */
      const collected = [];
      let tx;
      try {
        tx = conn.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        if (typeof store.getAllKeys === 'function') {
          const req = store.getAllKeys();
          req.onsuccess = () => {
            const rawKeys = Array.isArray(req.result) ? req.result : [];
            for (const k of rawKeys) {
              const name = String(k);
              if (name.startsWith(prefix)) collected.push(name);
            }
          };
        } else if (typeof store.openCursor === 'function') {
          const req = store.openCursor();
          req.onsuccess = () => {
            const cur = req.result;
            if (!cur) return;
            const name = String(cur.key);
            if (name.startsWith(prefix)) collected.push(name);
            cur.continue();
          };
        } else {
          reject(new ZeroError('storage.unsupported', 'IndexedDB store does not support getAllKeys() or openCursor()', { status: 501 }));
          return;
        }
      } catch (/** @type {any} */ error) {
        if (error && error.name === 'InvalidStateError') dropConnection(conn);
        reject(wrapStorageError(error, quotaMessage));
        return;
      }
      tx.oncomplete = () => resolve(collected);
      tx.onerror = () => reject(wrapStorageError(tx.error || new Error('IndexedDB transaction failed'), quotaMessage));
      tx.onabort = () => reject(wrapStorageError(tx.error || new Error('IndexedDB transaction aborted'), quotaMessage));
    });
    names.sort();
    const slice = names.slice(offset, offset + size);
    const end = offset + slice.length;
    const listComplete = end >= names.length;
    return {
      keys: slice.map((name) => ({ name, metadata: null, expiration: null })),
      listComplete,
      cursor: listComplete ? null : String(end),
    };
  }

  return {
    mode: 'indexeddb',
    async ready() {
      await open();
    },
    /** @param {string} key */
    async get(key) {
      const value = await run('readonly', (store) => store.get(key));
      return value === undefined || value === null ? null : value;
    },
    /** @param {string} key @param {string} value */
    async put(key, value) {
      await run('readwrite', (store) => store.put(String(value), key));
    },
    /** @param {string} key */
    async delete(key) {
      await run('readwrite', (store) => store.delete(key));
    },
    list,
    async listAll(prefix = '') {
      return collectAll(list, prefix);
    },
    async clear() {
      await run('readwrite', (store) => {
        if (typeof store.clear !== 'function') {
          throw new ZeroError('storage.unsupported', 'IndexedDB store does not support clear()', { status: 501 });
        }
        return store.clear();
      });
    },
    close() {
      openGen += 1;
      const conn = db;
      db = null;
      dbPromise = null;
      if (conn) {
        try { conn.close(); } catch { /* ignore */ }
      }
    },
  };
}

/**
 * Ordered backend chain with optional runtime failover on non-quota errors.
 * @param {Array<any>} backends
 * @param {{ failOverOnError?: boolean }} [options]
 */
export function createFallbackBackend(backends, { failOverOnError = true } = {}) {
  if (!Array.isArray(backends) || backends.length === 0) {
    throw new TypeError('createFallbackBackend requires a non-empty array of backends');
  }
  for (const b of backends) {
    if (!b || typeof b.get !== 'function' || typeof b.put !== 'function' || typeof b.delete !== 'function') {
      throw new TypeError('every fallback backend must implement get, put, and delete');
    }
  }
  const chain = backends.slice();
  /** @type {any} */
  let active = null;
  let activeIndex = -1;
  /** @type {Promise<any> | null} */
  let resolving = null;

  async function probe(startIndex = 0) {
    let lastError = null;
    for (let i = startIndex; i < chain.length; i += 1) {
      const backend = chain[i];
      try {
        if (typeof backend.ready === 'function') await backend.ready();
        return { backend, index: i };
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error('no storage backend is available');
  }

  function resolve() {
    if (active) return Promise.resolve(active);
    if (!resolving) {
      resolving = probe(0).then(
        ({ backend, index }) => {
          active = backend;
          activeIndex = index;
          return backend;
        },
        (error) => {
          resolving = null;
          throw error;
        },
      );
    }
    return resolving;
  }

  /** @param {(backend: any) => Promise<any>} op */
  async function invoke(op) {
    let backend = await resolve();
    for (;;) {
      try {
        return await op(backend);
      } catch (error) {
        if (!failOverOnError || isQuotaError(error) || activeIndex >= chain.length - 1) throw error;
        const next = await probe(activeIndex + 1);
        active = next.backend;
        activeIndex = next.index;
        resolving = Promise.resolve(active);
        backend = active;
      }
    }
  }

  return {
    get mode() {
      return active ? active.mode : 'pending';
    },
    get hasMetadata() {
      return Boolean(active?.hasMetadata);
    },
    resolve,
    /** @param {string} key */
    async get(key) {
      return invoke((b) => b.get(key));
    },
    /** @param {string} key */
    async getWithMetadata(key) {
      return invoke(async (b) => {
        if (typeof b.getWithMetadata === 'function') return b.getWithMetadata(key);
        return { value: await b.get(key), metadata: null };
      });
    },
    /** @param {string} key @param {string} value @param {Record<string, any>} [options] */
    async put(key, value, options) {
      return invoke((b) => (options !== undefined ? b.put(key, value, options) : b.put(key, value)));
    },
    /** @param {string} key */
    async delete(key) {
      return invoke((b) => b.delete(key));
    },
    /** @param {Record<string, any>} [options] */
    async list(options) {
      return invoke((b) => {
        if (typeof b.list !== 'function') {
          throw new ZeroError('storage.unsupported', 'Active storage backend does not support list()', { status: 501 });
        }
        return b.list(options);
      });
    },
    async listAll(prefix = '') {
      return invoke((b) => {
        if (typeof b.listAll === 'function') return b.listAll(prefix);
        if (typeof b.list === 'function') return collectAll((opts) => b.list(opts), prefix);
        throw new ZeroError('storage.unsupported', 'Active storage backend does not support listAll()', { status: 501 });
      });
    },
    close() {
      for (const b of chain) {
        if (typeof b.close === 'function') {
          try { b.close(); } catch { /* ignore */ }
        }
      }
    },
  };
}

/**
 * Idempotent one-time key migration between backends (e.g. localStorage -> IndexedDB).
 * @param {{
 *   from: { get(key: string): Promise<string | null>, delete(key: string): Promise<void> },
 *   to: { get(key: string): Promise<string | null>, put(key: string, value: string): Promise<void> },
 *   keys: Iterable<string>,
 *   markerKey?: string | null,
 *   deleteSource?: boolean
 * }} options
 */
export async function migrateBackend({ from, to, keys, markerKey = null, deleteSource = false }) {
  if (!from || typeof from.get !== 'function') throw new TypeError('migrateBackend requires a source backend');
  if (!to || typeof to.get !== 'function' || typeof to.put !== 'function') throw new TypeError('migrateBackend requires a target backend');
  if (!keys || typeof keys[Symbol.iterator] !== 'function') throw new TypeError('migrateBackend requires an iterable of keys');
  if (markerKey != null && (await to.get(markerKey))) return { migrated: 0, skipped: true };

  let migrated = 0;
  for (const key of keys) {
    const value = await from.get(key);
    if (value == null) continue;
    await to.put(key, value);
    if (deleteSource) await from.delete(key);
    migrated += 1;
  }
  if (markerKey != null) await to.put(markerKey, '1');
  return { migrated, skipped: false };
}
