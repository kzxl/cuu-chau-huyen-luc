// @ts-check
/**
 * WinterCG-pure lazy loading primitives: single-flight lazy cells, keyed lazy registries,
 * priority idle prefetchers, bounded LRU resource loaders, and virtual window math.
 */
import { Semaphore, SingleFlight } from './async.js';
import { BinaryHeap, LruTtlCache } from './collections.js';

/**
 * Memoized, single-flight lazy loader for an expensive value or dynamic ES module.
 * Failed loads are automatically cleared so subsequent calls can retry cleanly.
 *
 * @template T
 * @param {() => T | Promise<T>} factory
 * @param {{ onLoad?: (value: T) => void, onError?: (err: unknown) => void, dispose?: (value: T) => void }} [options]
 */
export function createLazy(factory, options = {}) {
  if (typeof factory !== 'function') throw new TypeError('createLazy requires a factory function.');
  const { onLoad, onError, dispose } = options;

  let loaded = false;
  /** @type {T | undefined} */
  let value;
  /** @type {Promise<T> | null} */
  let pending = null;
  let generation = 0;

  /** @returns {Promise<T>} */
  function get() {
    if (loaded) return Promise.resolve(/** @type {T} */ (value));
    if (pending) return pending;

    const gen = generation;
    const p = Promise.resolve().then(() => factory()).then(
      (res) => {
        if (gen !== generation) {
          dispose?.(res);
          return res;
        }
        value = res;
        loaded = true;
        pending = null;
        onLoad?.(res);
        return res;
      },
      (err) => {
        if (gen === generation) pending = null;
        onError?.(err);
        throw err;
      }
    );
    pending = p;
    return p;
  }

  return {
    get,
    /** @returns {T | undefined} */
    peek() {
      return loaded ? value : undefined;
    },
    isLoaded() {
      return loaded;
    },
    isPending() {
      return pending !== null;
    },
    preload() {
      if (loaded || pending) return;
      get().catch(() => {});
    },
    reset() {
      generation += 1;
      const prev = loaded ? value : undefined;
      loaded = false;
      value = undefined;
      pending = null;
      if (prev !== undefined) dispose?.(prev);
    },
  };
}

/**
 * Keyed lazy module/chunk registry with SingleFlight deduplication, Semaphore concurrency
 * limiting, and optional LRU+TTL cache eviction.
 *
 * @template {string} K
 * @template V
 * @param {Record<K, () => V | Promise<V>> | Map<K, () => V | Promise<V>>} [loaders]
 * @param {{ maxConcurrency?: number, maxCached?: number, ttlMs?: number, now?: () => number, onError?: (key: K, err: unknown) => void, dispose?: (key: K, value: V) => void }} [options]
 */
export function createLazyRegistry(loaders = {}, options = {}) {
  const {
    maxConcurrency = 4,
    maxCached = 0,
    ttlMs = 0,
    now,
    onError,
    dispose,
  } = options;

  /** @type {Map<K, () => V | Promise<V>>} */
  const factories = new Map();
  if (loaders instanceof Map) {
    for (const [k, fn] of loaders) {
      if (typeof fn !== 'function') throw new TypeError(`Loader for "${String(k)}" must be a function.`);
      factories.set(k, fn);
    }
  } else if (loaders && typeof loaders === 'object') {
    for (const k of Object.keys(loaders)) {
      const key = /** @type {K} */ (k);
      const fn = loaders[key];
      if (typeof fn !== 'function') throw new TypeError(`Loader for "${String(key)}" must be a function.`);
      factories.set(key, fn);
    }
  }

  const useLru = maxCached > 0 || ttlMs > 0;
  /** @type {LruTtlCache<K, V> | null} */
  const lru = useLru
    ? new LruTtlCache({
        maxSize: maxCached > 0 ? maxCached : 256,
        ttlMs,
        now,
        onEvict: dispose ? (key, value) => { dispose(key, value); } : null,
      })
    : null;
  /** @type {Map<K, V> | null} */
  const plain = useLru ? null : new Map();
  /** @type {Map<K, number>} */
  const epochs = new Map();

  const flight = new SingleFlight();
  const sem = new Semaphore(Math.max(1, Math.trunc(maxConcurrency)));
  let hits = 0;
  let misses = 0;

  /** @param {K} key */
  function readCache(key) {
    if (lru) return lru.get(key);
    return plain?.get(key);
  }

  /** @param {K} key */
  function hasCache(key) {
    if (lru) return lru.has(key);
    return Boolean(plain?.has(key));
  }

  /** @param {K} key @param {V} val */
  function writeCache(key, val) {
    if (lru) lru.set(key, val);
    else plain?.set(key, val);
  }

  /** @param {K} key @returns {Promise<V>} */
  function load(key) {
    if (hasCache(key)) {
      hits += 1;
      return Promise.resolve(/** @type {V} */ (readCache(key)));
    }
    const fn = factories.get(key);
    if (!fn) {
      return Promise.reject(new RangeError(`Unknown lazy registry key: ${String(key)}`));
    }
    const startEpoch = epochs.get(key) ?? 0;
    return flight.do(key, () => sem.run(async () => {
      if (hasCache(key)) {
        hits += 1;
        return /** @type {V} */ (readCache(key));
      }
      misses += 1;
      try {
        const res = await fn();
        if ((epochs.get(key) ?? 0) === startEpoch) {
          writeCache(key, res);
        } else {
          dispose?.(key, res);
        }
        return res;
      } catch (err) {
        onError?.(key, err);
        throw err;
      }
    }));
  }

  return {
    /** @param {K} key @param {() => V | Promise<V>} fn */
    register(key, fn) {
      if (typeof fn !== 'function') throw new TypeError(`Loader for "${String(key)}" must be a function.`);
      factories.set(key, fn);
      return this;
    },
    /** @param {K} key */
    unregister(key) {
      epochs.set(key, (epochs.get(key) ?? 0) + 1);
      this.evict(key);
      return factories.delete(key);
    },
    /** @param {K} key */
    has(key) {
      return factories.has(key);
    },
    /** @param {K} key */
    isLoaded(key) {
      return hasCache(key);
    },
    /** @param {K} key */
    peek(key) {
      return readCache(key);
    },
    load,
    /** @param {Iterable<K>} keys */
    preload(keys) {
      for (const k of keys) {
        if (factories.has(k) && !hasCache(k)) {
          load(k).catch(() => {});
        }
      }
    },
    /** @param {K} key */
    evict(key) {
      if (lru) return lru.delete(key);
      const had = Boolean(plain?.has(key));
      if (!had) return false;
      const prev = /** @type {V} */ (plain?.get(key));
      plain?.delete(key);
      dispose?.(key, prev);
      return true;
    },
    clear() {
      if (lru) {
        lru.clear();
      } else if (plain) {
        if (dispose) {
          const entries = [...plain.entries()];
          plain.clear();
          for (const [k, v] of entries) dispose(k, v);
        } else {
          plain.clear();
        }
      }
    },
    keys() {
      return [...factories.keys()];
    },
    stats() {
      return {
        registered: factories.size,
        loaded: lru ? lru.size : (plain?.size ?? 0),
        inFlight: flight.size,
        hits,
        misses,
      };
    },
  };
}

/**
 * Priority-ordered background prefetcher for non-critical modules and assets.
 * Accepts an injectable `schedule` callback (e.g. `requestIdleCallback` in browsers).
 *
 * @param {{ concurrency?: number, schedule?: (run: () => void) => void, onError?: (key: string, err: unknown) => void }} [options]
 */
export function createIdlePrefetcher(options = {}) {
  const concurrency = Math.max(1, Math.trunc(options.concurrency ?? 2));
  const schedule = typeof options.schedule === 'function'
    ? options.schedule
    : (cb) => { Promise.resolve().then(cb); };
  const onError = options.onError;

  /** @type {BinaryHeap<{ key: string, task: () => unknown | Promise<unknown>, priority: number, seq: number, cancelled: boolean }>} */
  const heap = new BinaryHeap((a, b) => (b.priority - a.priority) || (a.seq - b.seq));
  /** @type {Map<string, { key: string, task: () => unknown | Promise<unknown>, priority: number, seq: number, cancelled: boolean }>} */
  const active = new Map();
  let seq = 0;
  let running = 0;
  let paused = false;
  let scheduled = false;
  let completed = 0;
  let failed = 0;
  /** @type {Array<() => void>} */
  const idleWaiters = [];

  function notifyIdleIfDone() {
    if (running === 0 && (heap.isEmpty || paused)) {
      while (idleWaiters.length > 0) {
        idleWaiters.shift()?.();
      }
    }
  }

  function schedulePump() {
    if (paused || scheduled || running >= concurrency || heap.isEmpty) return;
    scheduled = true;
    schedule(() => {
      scheduled = false;
      pump();
    });
  }

  function pump() {
    if (paused) {
      notifyIdleIfDone();
      return;
    }
    while (running < concurrency && !heap.isEmpty) {
      const item = heap.pop();
      if (!item || item.cancelled) continue;
      running += 1;
      Promise.resolve()
        .then(() => item.task())
        .then(
          () => {
            completed += 1;
          },
          (err) => {
            failed += 1;
            if (active.get(item.key) === item) active.delete(item.key);
            onError?.(item.key, err);
          }
        )
        .finally(() => {
          running -= 1;
          if (!paused && !heap.isEmpty) schedulePump();
          else notifyIdleIfDone();
        });
    }
    notifyIdleIfDone();
  }

  return {
    /**
     * @param {string} key
     * @param {() => unknown | Promise<unknown>} task
     * @param {{ priority?: number }} [opts]
     */
    enqueue(key, task, opts = {}) {
      if (typeof task !== 'function') throw new TypeError('Prefetch task must be a function.');
      if (active.has(key)) return false;
      const item = { key, task, priority: Number(opts.priority) || 0, seq: seq++, cancelled: false };
      active.set(key, item);
      heap.push(item);
      schedulePump();
      return true;
    },
    start() {
      paused = false;
      schedulePump();
    },
    pause() {
      paused = true;
      notifyIdleIfDone();
    },
    /** @param {string} key */
    cancel(key) {
      const item = active.get(key);
      if (!item) return false;
      item.cancelled = true;
      active.delete(key);
      return true;
    },
    clear() {
      for (const item of active.values()) item.cancelled = true;
      heap.clear();
      active.clear();
      notifyIdleIfDone();
    },
    flush() {
      if (running === 0 && (heap.isEmpty || paused)) return Promise.resolve();
      return new Promise((resolve) => {
        idleWaiters.push(resolve);
        schedulePump();
      });
    },
    stats() {
      return {
        queued: heap.size,
        running,
        completed,
        failed,
        paused,
      };
    },
  };
}

/**
 * Bounded LRU+TTL + SingleFlight + Semaphore loader for dynamic on-demand resources
 * (sprites, portraits, map tiles, JSON chunks, audio buffers).
 *
 * @template K
 * @template V
 * @param {{ maxConcurrency?: number, maxSize?: number, ttlMs?: number, now?: () => number, onError?: (key: K, err: unknown) => void }} [options]
 */
export function createResourceLoader(options = {}) {
  const {
    maxConcurrency = 6,
    maxSize = 128,
    ttlMs = 0,
    now,
    onError,
  } = options;

  /** @type {LruTtlCache<K, V>} */
  const cache = new LruTtlCache({ maxSize: Math.max(1, Math.trunc(maxSize)), ttlMs, now });
  const flight = new SingleFlight();
  const sem = new Semaphore(Math.max(1, Math.trunc(maxConcurrency)));

  /**
   * @template T
   * @param {Promise<T>} promise
   * @param {AbortSignal | undefined} signal
   * @returns {Promise<T>}
   */
  function raceAbort(promise, signal) {
    if (!signal) return promise;
    if (signal.aborted) {
      return Promise.reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    }
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      signal.addEventListener('abort', onAbort, { once: true });
      promise.then(
        (v) => { signal.removeEventListener('abort', onAbort); resolve(v); },
        (e) => { signal.removeEventListener('abort', onAbort); reject(e); }
      );
    });
  }

  /**
   * @param {K} key
   * @param {(signal?: AbortSignal) => V | Promise<V>} fetcher
   * @param {{ ttlMs?: number, signal?: AbortSignal }} [opts]
   * @returns {Promise<V>}
   */
  function load(key, fetcher, opts = {}) {
    if (cache.has(key)) return Promise.resolve(/** @type {V} */ (cache.get(key)));
    if (opts.signal?.aborted) {
      return Promise.reject(opts.signal.reason ?? new DOMException('Aborted', 'AbortError'));
    }
    // Keep the shared flight decoupled from any individual caller's AbortSignal so one cancel cannot abort peers.
    const shared = flight.do(key, () => sem.run(async () => {
      if (cache.has(key)) return /** @type {V} */ (cache.get(key));
      try {
        const res = await fetcher();
        cache.set(key, res, opts.ttlMs);
        return res;
      } catch (err) {
        onError?.(key, err);
        throw err;
      }
    }));
    return raceAbort(shared, opts.signal);
  }

  return {
    load,
    /** @param {K} key */
    peek(key) {
      return cache.get(key);
    },
    /** @param {K} key */
    has(key) {
      return cache.has(key);
    },
    /**
     * @param {K} key
     * @param {(signal?: AbortSignal) => V | Promise<V>} fetcher
     * @param {{ ttlMs?: number }} [opts]
     */
    preload(key, fetcher, opts = {}) {
      if (cache.has(key) || flight.has(key)) return;
      load(key, fetcher, opts).catch(() => {});
    },
    /** @param {K} key */
    invalidate(key) {
      return cache.delete(key);
    },
    clear() {
      cache.clear();
    },
    prune() {
      return cache.prune();
    },
    stats() {
      return {
        ...cache.stats(),
        inFlight: flight.size,
      };
    },
  };
}

/**
 * Pure O(1) virtualized/windowed range calculator for long scrolling lists or grids.
 *
 * @param {{ total: number, itemHeight: number, scrollTop: number, viewportHeight: number, overscan?: number }} params
 */
export function computeVirtualWindow({ total, itemHeight, scrollTop, viewportHeight, overscan = 3 }) {
  const count = Math.max(0, Math.trunc(Number(total) || 0));
  const rowH = Math.max(1, Number(itemHeight) || 1);
  const vpH = Math.max(0, Number(viewportHeight) || 0);
  const top = Math.max(0, Number(scrollTop) || 0);
  const pad = Math.max(0, Math.trunc(Number(overscan) || 0));

  if (count === 0) {
    return { start: 0, end: 0, offsetTop: 0, totalHeight: 0, visibleCount: 0 };
  }

  const firstVisible = Math.floor(top / rowH);
  const visibleRows = Math.ceil(vpH / rowH) + 1;
  const start = Math.max(0, Math.min(count, firstVisible - pad));
  const end = Math.max(start, Math.min(count, firstVisible + visibleRows + pad));
  return {
    start,
    end,
    offsetTop: start * rowH,
    totalHeight: count * rowH,
    visibleCount: end - start,
  };
}
