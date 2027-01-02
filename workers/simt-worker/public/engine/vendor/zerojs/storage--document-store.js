// @ts-check
import { KeyedMutex } from './async.js';

/** @param {unknown} value @returns {number} */
function parseTimestampMs(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (typeof value === 'string' && value.length > 0) return Date.parse(value);
  return NaN;
}

/**
 * Indexed document store with KeyedMutex serialization, active document pointer,
 * and optional index-write coalescing for write-budgeted backends (e.g. Cloudflare KV).
 *
 * @param {{
 *   backend: any,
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
  const makeItemKey = typeof itemKey === 'function' ? itemKey : (/** @type {string} */ id) => `${itemPrefix}${id}`;
  const mutex = lock || new KeyedMutex();
  /** @param {() => Promise<any>} fn */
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

  /** @param {string | null} nextActive @param {string} [onlyIfCurrent] */
  async function updateActive(nextActive, onlyIfCurrent = undefined) {
    const index = await readIndex();
    const current = index.activeId ?? null;
    if (onlyIfCurrent !== undefined && current !== onlyIfCurrent) return;
    if (current === nextActive) return;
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

  /** @param {{ activeId: string | null, items: any[] }} index */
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
    /** @param {string | null} id */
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
    /** @param {string} id */
    async getRaw(id) {
      return backend.get(makeItemKey(id));
    },
    /** @param {string} id */
    async get(id) {
      const raw = await backend.get(makeItemKey(id));
      if (raw == null) return null;
      try {
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        return null;
      }
    },
    /** @param {string} id @param {any} docOrJson @param {any} [meta] @param {{ setActive?: boolean }} [options] */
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
        const pos = index.items.findIndex((/** @type {any} */ item) => item && item[idField] === id);
        const activeUnchanged = !setActive || index.activeId === id;

        if (pos >= 0 && activeUnchanged && coalesceMs > 0 && typeof summaryEqual === 'function') {
          const prev = index.items[pos];
          if (summaryEqual(prev, entry)) {
            const prevMs = parseTimestampMs(prev?.[timestampField]);
            const rawNextMs = parseTimestampMs(entry?.[timestampField]);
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
    /** @param {string} id */
    async delete(id) {
      if (metaMode) {
        return withLock(async () => {
          await backend.delete(makeItemKey(id));
          await updateActive(null, id);
        });
      }
      return withLock(async () => {
        await backend.delete(makeItemKey(id));
        const index = await readIndex();
        const beforeLen = index.items.length;
        index.items = index.items.filter((/** @type {any} */ item) => !(item && item[idField] === id));
        const activeCleared = index.activeId === id;
        if (activeCleared) index.activeId = null;
        if (index.items.length !== beforeLen || activeCleared) {
          await writeIndex(index);
        }
      });
    },
  };
}
