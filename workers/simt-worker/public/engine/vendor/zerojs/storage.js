// @ts-check
// Pure WinterCG / ES2022 storage adapters, coalesced document store, and versioned save envelopes.
// Zero ambient globals: web storage, KV bindings, and clocks are explicitly injected.

import { ZeroError } from './result.js';
import { KeyedMutex } from './async.js';

function isQuotaError(err) {
  return Boolean(err && (err.name === 'QuotaExceededError' || err.code === 22));
}

function wrapStorageError(err, message = 'Storage quota exceeded') {
  if (isQuotaError(err)) return new ZeroError('storage.quota', message, { status: 507, detail: null });
  return err;
}

function makeStorageError(code, message, status = 400) {
  return new ZeroError(code, message, { status, detail: null });
}

const KV_LIST_MAX = 1000;
const PUT_OPTION_KEYS = ['metadata', 'expiration', 'expirationTtl'];

/**
 * Returns a filtered KV put-options object, or null when no supported option is defined.
 * @param {any} options
 */
function pickPutOptions(options) {
  if (!options || typeof options !== 'object') return null;
  let out = null;
  for (const name of PUT_OPTION_KEYS) {
    if (options[name] !== undefined) {
      if (!out) out = {};
      out[name] = options[name];
    }
  }
  return out;
}

function cloneMetadata(metadata) {
  if (metadata === undefined || metadata === null) return null;
  // KV serializes metadata as JSON; mirror that so callers cannot mutate stored metadata by reference.
  return JSON.parse(JSON.stringify(metadata));
}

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

/**
 * In-memory string key-value backend for tests, local dev, and volatile edge previews.
 * Mirrors the Cloudflare KV metadata/expiration/list surface. `now` (ms) is injectable and only
 * consulted for expiration bookkeeping; no timers are scheduled (expired keys are evicted lazily).
 * @param {{ now?: () => number }} [options]
 */
export function createMemoryBackend({ now = () => Date.now() } = {}) {
  /** @type {Map<string, { value: string, metadata: any, expiration: number | null }>} */
  const map = new Map();

  function live(key) {
    const rec = map.get(key);
    if (!rec) return null;
    if (rec.expiration !== null && rec.expiration * 1000 <= now()) {
      map.delete(key);
      return null;
    }
    return rec;
  }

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
    async get(key) {
      const rec = live(key);
      return rec ? rec.value : null;
    },
    async getWithMetadata(key) {
      const rec = live(key);
      return rec ? { value: rec.value, metadata: cloneMetadata(rec.metadata) } : { value: null, metadata: null };
    },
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
 * Falls back to an internal Map when the injected storage is null or throws on read.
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
    async get(key) {
      if (!backing) return fallback.has(key) ? fallback.get(key) : null;
      try {
        return backing.getItem(key);
      } catch {
        backing = null;
        return fallback.has(key) ? fallback.get(key) : null;
      }
    },
    async put(key, value) {
      const str = String(value);
      if (!backing) {
        fallback.set(key, str);
        return;
      }
      try {
        backing.setItem(key, str);
      } catch (err) {
        throw wrapStorageError(err, quotaMessage);
      }
    },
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
 * Optional native `list()` / `getWithMetadata()` enable `hasMetadata` (metadata-backed listing).
 * `put` forwards `metadata` / `expiration` / `expirationTtl` only when at least one is defined, so
 * minimal 2-arg KV mocks keep working.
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

  async function get(key) {
    const val = await kv.get(key, 'text');
    return val === undefined ? null : val;
  }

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
    return {
      keys: page?.keys ?? [],
      listComplete: page?.list_complete !== false,
      cursor: page?.cursor ?? null,
    };
  }

  return {
    mode: 'kv',
    hasMetadata: typeof kv.list === 'function' && typeof kv.getWithMetadata === 'function',
    get,
    async getWithMetadata(key) {
      if (typeof kv.getWithMetadata !== 'function') return { value: await get(key), metadata: null };
      const res = await kv.getWithMetadata(key, 'text');
      return { value: res?.value ?? null, metadata: res?.metadata ?? null };
    },
    async put(key, value, options) {
      const kvOpts = pickPutOptions(options);
      if (kvOpts) await kv.put(key, String(value), kvOpts);
      else await kv.put(key, String(value));
    },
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
 * Opens lazily, creates `storeName` on upgrade, and drops the cached open promise on
 * error/blocked so later calls retry. Quota failures map to ZeroError('storage.quota', 507).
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

  function dropConnection(conn) {
    if (db === conn) {
      db = null;
      dbPromise = null;
    }
  }

  function open() {
    if (!factory) return Promise.reject(new Error('createIndexedDbBackend requires an injected indexedDB factory with open()'));
    if (dbPromise) return dbPromise;
    const pending = new Promise((resolve, reject) => {
      let settled = false;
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
        if (settled) {
          // Open completed after we already gave up (e.g. blocked): release it so it cannot leak.
          try { conn.close(); } catch { /* ignore */ }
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
   * Runs one request in its own transaction and resolves after the transaction commits.
   * @param {'readonly' | 'readwrite'} mode
   * @param {(store: any) => any} makeRequest
   */
  async function run(mode, makeRequest) {
    const conn = await open();
    return new Promise((resolve, reject) => {
      let result;
      let tx;
      try {
        tx = conn.transaction(storeName, mode);
        const req = makeRequest(tx.objectStore(storeName));
        req.onsuccess = () => { result = req.result; };
      } catch (error) {
        if (error && error.name === 'InvalidStateError') dropConnection(conn);
        reject(wrapStorageError(error, quotaMessage));
        return;
      }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(wrapStorageError(tx.error || new Error('IndexedDB transaction failed'), quotaMessage));
      tx.onabort = () => reject(wrapStorageError(tx.error || new Error('IndexedDB transaction aborted'), quotaMessage));
    });
  }

  return {
    mode: 'indexeddb',
    async ready() {
      await open();
    },
    async get(key) {
      const value = await run('readonly', (store) => store.get(key));
      return value === undefined || value === null ? null : value;
    },
    async put(key, value) {
      await run('readwrite', (store) => store.put(String(value), key));
    },
    async delete(key) {
      await run('readwrite', (store) => store.delete(key));
    },
    close() {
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
 * Ordered backend chain: probes each backend's optional `ready()` once, in order, and locks onto
 * the first one that succeeds. A failed probe falls through; if every probe fails, `resolve()`
 * rejects and the next call probes again.
 * @param {Array<{ mode: string, ready?: () => Promise<unknown>, get(key: string): Promise<string | null>, put(key: string, value: string): Promise<void>, delete(key: string): Promise<void> }>} backends
 */
export function createFallbackBackend(backends) {
  if (!Array.isArray(backends) || backends.length === 0) {
    throw new TypeError('createFallbackBackend requires a non-empty array of backends');
  }
  for (const b of backends) {
    if (!b || typeof b.get !== 'function' || typeof b.put !== 'function' || typeof b.delete !== 'function') {
      throw new TypeError('every fallback backend must implement get, put, and delete');
    }
  }
  const chain = backends.slice();
  let active = null;
  /** @type {Promise<any> | null} */
  let resolving = null;

  async function probe() {
    let lastError = null;
    for (const backend of chain) {
      try {
        if (typeof backend.ready === 'function') await backend.ready();
        return backend;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error('no storage backend is available');
  }

  function resolve() {
    if (active) return Promise.resolve(active);
    if (!resolving) {
      resolving = probe().then(
        (backend) => {
          active = backend;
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

  return {
    get mode() {
      return active ? active.mode : 'pending';
    },
    resolve,
    async get(key) {
      return (await resolve()).get(key);
    },
    async put(key, value) {
      return (await resolve()).put(key, value);
    },
    async delete(key) {
      return (await resolve()).delete(key);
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

/**
 * Indexed document store with KeyedMutex serialization, active document pointer,
 * and optional index-write coalescing for write-budgeted backends (e.g. Cloudflare KV).
 *
 * @param {{
 *   backend: { mode: string, get(key: string): Promise<string | null>, put(key: string, value: string): Promise<void>, delete(key: string): Promise<void> },
 *   prefix?: string,
 *   indexKey?: string | null,
 *   itemKey?: ((id: string) => string) | null,
 *   idField?: string,
 *   timestampField?: string,
 *   coalesceMs?: number,
 *   summaryEqual?: ((prev: any, next: any) => boolean) | null,
 *   now?: () => number,
 *   lock?: KeyedMutex | null,
 *   lockKey?: string,
 *   useBackendMetadata?: boolean,
 *   keyPrefix?: string,
 *   toMetadata?: ((entry: any) => any) | null,
 *   fromMetadata?: ((id: string, metadata: any) => any) | null
 * }} options
 *
 * Metadata mode (`useBackendMetadata: true` on a backend with `hasMetadata === true`): each save is a
 * single PUT carrying the summary entry as native key metadata; `list()` is one paginated `listAll`
 * over the item key prefix (lexicographic key order); `delete()` is a single delete. The index key
 * then only holds the active pointer (`setActive` / `setActiveId` read it and write only on change).
 */
export function createDocumentStore({
  backend,
  prefix = 'doc',
  indexKey = null,
  itemKey = null,
  idField = 'id',
  timestampField = 'lastPlayedUtc',
  coalesceMs = 0,
  summaryEqual = null,
  now = () => Date.now(),
  lock = null,
  lockKey = 'default',
  useBackendMetadata = false,
  keyPrefix = '',
  toMetadata = null,
  fromMetadata = null,
}) {
  if (!backend || typeof backend.get !== 'function' || typeof backend.put !== 'function') {
    throw new TypeError('createDocumentStore requires a storage backend');
  }
  const idxKey = indexKey || `${prefix}:index`;
  const itemPrefix = keyPrefix || `${prefix}:item:`;
  const makeItemKey = typeof itemKey === 'function' ? itemKey : (id) => `${itemPrefix}${id}`;
  const mutex = lock || new KeyedMutex();
  const withLock = (fn) => mutex.run(lockKey, fn);
  const metaMode = Boolean(useBackendMetadata) && backend.hasMetadata === true && typeof backend.listAll === 'function';
  if (metaMode && typeof itemKey === 'function' && !keyPrefix) {
    throw new TypeError('useBackendMetadata with a custom itemKey requires an explicit keyPrefix for listing');
  }

  async function listFromMetadata() {
    const entries = await backend.listAll(itemPrefix);
    const items = [];
    for (const { name, metadata } of entries) {
      if (typeof name !== 'string' || !name.startsWith(itemPrefix)) continue;
      const id = name.slice(itemPrefix.length);
      let item;
      if (typeof fromMetadata === 'function') {
        item = fromMetadata(id, metadata ?? null);
      } else if (metadata && typeof metadata === 'object') {
        item = metadata[idField] === undefined ? { ...metadata, [idField]: id } : metadata;
      }
      if (item !== undefined && item !== null) items.push(item);
    }
    return items;
  }

  async function updateActive(nextActive, onlyIfCurrent = undefined) {
    const index = await readIndex();
    const current = index.activeId ?? null;
    if (onlyIfCurrent !== undefined && current !== onlyIfCurrent) return;
    if (current === nextActive) return;
    // Metadata mode keeps only the active pointer in the index key.
    await writeIndex({ activeId: nextActive, items: metaMode ? [] : index.items });
  }

  async function readIndex() {
    const raw = await backend.get(idxKey);
    if (!raw) return { activeId: null, items: [] };
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return {
        activeId: parsed && typeof parsed === 'object' ? (parsed.activeId ?? null) : null,
        items: parsed && Array.isArray(parsed.items) ? parsed.items : [],
      };
    } catch {
      return { activeId: null, items: [] };
    }
  }

  async function writeIndex(index) {
    await backend.put(idxKey, JSON.stringify(index));
  }

  return {
    get mode() {
      return backend.mode;
    },
    get usesBackendMetadata() {
      return metaMode;
    },
    async readIndex() {
      if (metaMode) {
        const [index, items] = await Promise.all([readIndex(), listFromMetadata()]);
        return { activeId: index.activeId, items };
      }
      return readIndex();
    },
    async list() {
      if (metaMode) return listFromMetadata();
      const index = await readIndex();
      return index.items;
    },
    async getActiveId() {
      const index = await readIndex();
      return index.activeId;
    },
    async setActiveId(id) {
      const nextActive = id ?? null;
      if (metaMode) return withLock(() => updateActive(nextActive));
      return withLock(async () => {
        const index = await readIndex();
        if ((index.activeId ?? null) === nextActive) return;
        index.activeId = nextActive;
        await writeIndex(index);
      });
    },
    async getRaw(id) {
      return backend.get(makeItemKey(id));
    },
    async get(id) {
      const raw = await backend.get(makeItemKey(id));
      if (raw == null) return null;
      try {
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        return null;
      }
    },
    async put(id, docOrJson, meta, { setActive = false } = {}) {
      const json = typeof docOrJson === 'string' ? docOrJson : JSON.stringify(docOrJson);
      const entry = meta && typeof meta === 'object' ? { ...meta } : { [idField]: id };
      if (entry[idField] === undefined) entry[idField] = id;

      if (metaMode) {
        return withLock(async () => {
          const metadata = typeof toMetadata === 'function' ? toMetadata(entry) : entry;
          await backend.put(makeItemKey(id), json, { metadata });
          if (setActive) await updateActive(id);
          return entry;
        });
      }

      return withLock(async () => {
        await backend.put(makeItemKey(id), json);
        const index = await readIndex();
        const pos = index.items.findIndex((item) => item && item[idField] === id);
        const activeUnchanged = !setActive || index.activeId === id;

        if (pos >= 0 && activeUnchanged && coalesceMs > 0 && typeof summaryEqual === 'function') {
          const prev = index.items[pos];
          if (summaryEqual(prev, entry)) {
            const prevMs = Date.parse(prev?.[timestampField] || '');
            const rawNextMs = Date.parse(entry?.[timestampField] || '');
            const nextMs = Number.isFinite(rawNextMs) ? rawNextMs : now();
            if (Number.isFinite(prevMs) && Number.isFinite(nextMs) && nextMs >= prevMs && (nextMs - prevMs) < coalesceMs) {
              return entry;
            }
          }
        }

        if (pos >= 0) index.items[pos] = entry;
        else index.items.unshift(entry);
        if (setActive) index.activeId = id;
        await writeIndex(index);
        return entry;
      });
    },
    async delete(id) {
      if (metaMode) {
        return withLock(async () => {
          await backend.delete(makeItemKey(id));
          // Clears the active pointer only when it targets the deleted id (no write otherwise).
          await updateActive(null, id);
        });
      }
      return withLock(async () => {
        await backend.delete(makeItemKey(id));
        const index = await readIndex();
        const beforeLen = index.items.length;
        index.items = index.items.filter((item) => !(item && item[idField] === id));
        const activeCleared = index.activeId === id;
        if (activeCleared) index.activeId = null;
        if (index.items.length !== beforeLen || activeCleared) {
          await writeIndex(index);
        }
      });
    },
  };
}

/**
 * Wraps a serializable state object in a versioned export envelope.
 * @param {unknown} state
 * @param {{ format: string, version?: number, meta?: unknown, extra?: Record<string, unknown> | null, now?: () => string }} options
 */
export function writeEnvelope(state, {
  format,
  version = 1,
  meta = undefined,
  extra = null,
  now = () => new Date().toISOString(),
}) {
  if (!format || typeof format !== 'string') {
    throw new RangeError('format must be a non-empty string');
  }
  if (!Number.isInteger(version) || version < 1) {
    throw new RangeError('version must be a positive integer');
  }
  const envelope = {
    format,
    version,
    exportedAtUtc: now(),
  };
  if (meta !== undefined) envelope.meta = meta;
  if (extra && typeof extra === 'object') Object.assign(envelope, extra);
  envelope.state = state;
  return envelope;
}

/**
 * Parses, validates, and migrates a versioned envelope (or optional raw state payload).
 * @param {string | Record<string, any>} rawOrObj
 * @param {{
 *   format: string,
 *   targetVersion?: number,
 *   migrations?: Record<number, (state: any) => any> | null,
 *   allowRaw?: boolean
 * }} options
 */
export function readEnvelope(rawOrObj, {
  format,
  targetVersion = 1,
  migrations = null,
  allowRaw = false,
}) {
  let parsed = rawOrObj;
  if (typeof rawOrObj === 'string') {
    try {
      parsed = JSON.parse(rawOrObj);
    } catch {
      throw makeStorageError('storage.invalid_json', 'Envelope payload is not valid JSON.', 400);
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw makeStorageError('storage.invalid_format', 'Envelope payload must be an object.', 400);
  }

  let version = targetVersion;
  let state;
  let meta = null;

  const isEnvelope = typeof parsed.format === 'string' && Object.prototype.hasOwnProperty.call(parsed, 'state');
  if (isEnvelope) {
    if (parsed.format !== format) {
      throw makeStorageError('storage.invalid_format', `Expected format "${format}", got "${parsed.format}".`, 400);
    }
    version = Number.isInteger(parsed.version) ? parsed.version : 1;
    if (version < 1 || version > targetVersion) {
      throw makeStorageError(
        'storage.unsupported_version',
        `Unsupported envelope version ${version} (expected 1..${targetVersion}).`,
        400,
      );
    }
    state = parsed.state;
    meta = parsed.meta ?? null;
  } else if (allowRaw) {
    version = 1;
    state = parsed;
    meta = null;
  } else {
    throw makeStorageError('storage.invalid_format', `Missing envelope header for format "${format}".`, 400);
  }

  const migratedFrom = version;
  while (version < targetVersion) {
    const migrateFn = migrations && typeof migrations[version] === 'function' ? migrations[version] : null;
    if (!migrateFn) {
      throw makeStorageError(
        'storage.missing_migration',
        `Missing migration step from version ${version} to ${version + 1}.`,
        400,
      );
    }
    state = migrateFn(state);
    version += 1;
  }

  return { state, meta, version: targetVersion, migratedFrom };
}
