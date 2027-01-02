// @ts-check
import { applyPatch, diffState } from './codec.js';

/** @typedef {{ ts: number, count: number, node: string }} HlcTimestamp */

/**
 * Total ordering comparator for Hybrid Logical Clock timestamps.
 * @param {HlcTimestamp} a
 * @param {HlcTimestamp} b
 * @returns {number}
 */
export function compareHlc(a, b) {
  if (a.ts !== b.ts) return a.ts < b.ts ? -1 : 1;
  if (a.count !== b.count) return a.count < b.count ? -1 : 1;
  return a.node < b.node ? -1 : a.node > b.node ? 1 : 0;
}

/**
 * Hybrid Logical Clock (HLC) for causal ordering across distributed clients/tabs.
 * @param {{ nodeId: string, now?: () => number, maxDriftMs?: number }} options
 */
export function createHlc({ nodeId, now = () => Date.now(), maxDriftMs = 60_000 }) {
  if (!nodeId || typeof nodeId !== 'string') throw new TypeError('nodeId must be a non-empty string');
  /** @type {HlcTimestamp} */
  let state = { ts: 0, count: 0, node: nodeId };

  return {
    tick() {
      const physical = Math.floor(now());
      if (physical > state.ts) {
        state = { ts: physical, count: 0, node: nodeId };
      } else {
        state = { ts: state.ts, count: state.count + 1, node: nodeId };
      }
      return { ...state };
    },
    /** @param {HlcTimestamp} remote */
    receive(remote) {
      const physical = Math.floor(now());
      if (remote.ts - physical > maxDriftMs) {
        throw new RangeError('Remote HLC timestamp exceeds maxDriftMs');
      }
      const nextTs = Math.max(physical, state.ts, remote.ts);
      let nextCount = 0;
      if (nextTs === state.ts && nextTs === remote.ts) nextCount = Math.max(state.count, remote.count) + 1;
      else if (nextTs === state.ts) nextCount = state.count + 1;
      else if (nextTs === remote.ts) nextCount = remote.count + 1;
      state = { ts: nextTs, count: nextCount, node: nodeId };
      return { ...state };
    },
    current() {
      return { ...state };
    },
    /** @param {HlcTimestamp} [hlc] */
    pack(hlc = state) {
      return `${String(hlc.ts).padStart(15, '0')}:${String(hlc.count).padStart(6, '0')}:${hlc.node}`;
    },
    /** @param {string} packed @returns {HlcTimestamp} */
    unpack(packed) {
      const first = packed.indexOf(':');
      const second = first >= 0 ? packed.indexOf(':', first + 1) : -1;
      if (first < 0 || second < 0) throw new RangeError('Invalid packed HLC timestamp');
      const ts = Number(packed.slice(0, first));
      const count = Number(packed.slice(first + 1, second));
      const node = packed.slice(second + 1);
      if (!Number.isInteger(ts) || !Number.isInteger(count) || !node) {
        throw new RangeError('Invalid packed HLC timestamp');
      }
      return { ts, count, node };
    },
  };
}

/**
 * State-based CRDT Last-Write-Wins Map driven by an HLC clock.
 * @template V
 * @param {{ nodeId: string, clock?: ReturnType<typeof createHlc> }} options
 */
export function createLwwMap({ nodeId, clock = createHlc({ nodeId }) }) {
  /** @type {Map<string, { value: V | undefined, deleted: boolean, hlc: HlcTimestamp }>} */
  const data = new Map();

  return {
    /** @param {string} key @param {V} value */
    set(key, value) {
      const hlc = clock.tick();
      data.set(key, { value, deleted: false, hlc });
      return hlc;
    },
    /** @param {string} key */
    delete(key) {
      const hlc = clock.tick();
      data.set(key, { value: undefined, deleted: true, hlc });
      return hlc;
    },
    /** @param {string} key @returns {V | undefined} */
    get(key) {
      const entry = data.get(key);
      return entry && !entry.deleted ? entry.value : undefined;
    },
    /** @param {string} key */
    has(key) {
      const entry = data.get(key);
      return Boolean(entry && !entry.deleted);
    },
    entries() {
      /** @type {Array<[string, V]>} */
      const out = [];
      for (const [k, e] of data) {
        if (!e.deleted) out.push([k, /** @type {V} */ (e.value)]);
      }
      return out;
    },
    toObject() {
      /** @type {Record<string, V>} */
      const out = {};
      for (const [k, e] of data) {
        if (e.deleted) continue;
        if (k === '__proto__') Object.defineProperty(out, k, { value: e.value, enumerable: true, writable: true, configurable: true });
        else out[k] = /** @type {V} */ (e.value);
      }
      return out;
    },
    snapshot() {
      return [...data.entries()].map(([k, e]) => ({
        key: k,
        value: e.value,
        deleted: e.deleted,
        hlc: { ...e.hlc },
      }));
    },
    /** @param {Array<{ key: string, value: V | undefined, deleted: boolean, hlc: HlcTimestamp }>} snap */
    merge(snap) {
      let changed = 0;
      for (const item of snap) {
        clock.receive(item.hlc);
        const cur = data.get(item.key);
        if (!cur || compareHlc(item.hlc, cur.hlc) > 0) {
          data.set(item.key, { value: item.value, deleted: Boolean(item.deleted), hlc: { ...item.hlc } });
          changed += 1;
        }
      }
      return changed;
    },
  };
}

/**
 * State-based CRDT Positive-Negative Counter.
 * @param {{ nodeId: string }} options
 */
export function createPnCounter({ nodeId }) {
  if (!nodeId || typeof nodeId !== 'string') throw new TypeError('nodeId must be a non-empty string');
  /** @type {Map<string, number>} */
  const incMap = new Map();
  /** @type {Map<string, number>} */
  const decMap = new Map();

  return {
    /** @param {number} [by] */
    inc(by = 1) {
      if (!Number.isFinite(by) || by < 0) throw new RangeError('inc amount must be non-negative');
      incMap.set(nodeId, (incMap.get(nodeId) ?? 0) + by);
    },
    /** @param {number} [by] */
    dec(by = 1) {
      if (!Number.isFinite(by) || by < 0) throw new RangeError('dec amount must be non-negative');
      decMap.set(nodeId, (decMap.get(nodeId) ?? 0) + by);
    },
    value() {
      let sum = 0;
      for (const v of incMap.values()) sum += v;
      for (const v of decMap.values()) sum -= v;
      return sum;
    },
    snapshot() {
      return {
        inc: Object.fromEntries(incMap),
        dec: Object.fromEntries(decMap),
      };
    },
    /** @param {{ inc?: Record<string, number>, dec?: Record<string, number> }} snap */
    merge(snap) {
      if (snap.inc) {
        for (const [k, v] of Object.entries(snap.inc)) {
          if (v > (incMap.get(k) ?? 0)) incMap.set(k, v);
        }
      }
      if (snap.dec) {
        for (const [k, v] of Object.entries(snap.dec)) {
          if (v > (decMap.get(k) ?? 0)) decMap.set(k, v);
        }
      }
    },
  };
}

/**
 * State-based CRDT Observed-Remove Set (add-wins on concurrent add/remove).
 * @template {string | number} T
 * @param {{ nodeId: string }} options
 */
export function createOrSet({ nodeId }) {
  if (!nodeId || typeof nodeId !== 'string') throw new TypeError('nodeId must be a non-empty string');
  /** @type {Map<string, T>} */
  const adds = new Map(); // tag -> value
  /** @type {Set<string>} */
  const removes = new Set();
  let seq = 0;

  return {
    /** @param {T} value */
    add(value) {
      const tag = `${nodeId}:${++seq}`;
      adds.set(tag, value);
      return tag;
    },
    /** @param {T} value */
    remove(value) {
      let removed = false;
      for (const [tag, v] of adds) {
        if (Object.is(v, value) && !removes.has(tag)) {
          removes.add(tag);
          removed = true;
        }
      }
      return removed;
    },
    /** @param {T} value */
    has(value) {
      for (const [tag, v] of adds) {
        if (!removes.has(tag) && Object.is(v, value)) return true;
      }
      return false;
    },
    values() {
      /** @type {Set<T>} */
      const out = new Set();
      for (const [tag, v] of adds) {
        if (!removes.has(tag)) out.add(v);
      }
      return [...out];
    },
    snapshot() {
      return {
        adds: [...adds.entries()],
        removes: [...removes],
      };
    },
    /** @param {{ adds?: Array<[string, T]>, removes?: string[] }} snap */
    merge(snap) {
      if (Array.isArray(snap.adds)) {
        for (const [tag, v] of snap.adds) adds.set(tag, v);
      }
      if (Array.isArray(snap.removes)) {
        for (const tag of snap.removes) removes.add(tag);
      }
    },
  };
}

/**
 * Delta-based Undo/Redo stack powered by `codec.diffState` and `codec.applyPatch`.
 * @template T
 * @param {T} initialState
 * @param {{ maxHistory?: number, coalesceMs?: number, now?: () => number }} [options]
 */
export function createUndoStack(initialState, { maxHistory = 100, coalesceMs = 0, now = () => Date.now() } = {}) {
  if (!Number.isInteger(maxHistory) || maxHistory < 1) throw new RangeError('maxHistory must be >= 1');
  /** @type {T} */
  let state = initialState;
  /** @type {Array<{ undoPatch: import('../codec/index.js').Patch | null, redoPatch: import('../codec/index.js').Patch | null, ts: number }>} */
  const past = [];
  /** @type {Array<{ undoPatch: import('../codec/index.js').Patch | null, redoPatch: import('../codec/index.js').Patch | null, ts: number }>} */
  const future = [];

  return {
    current() {
      return state;
    },
    /** @param {T} nextState */
    push(nextState) {
      const redoPatch = diffState(state, nextState);
      if (redoPatch === null) return false;
      const ts = now();
      const top = past.length > 0 ? past[past.length - 1] : null;
      if (top && coalesceMs > 0 && ts - top.ts < coalesceMs) {
        const prevState = /** @type {T} */ (applyPatch(state, top.undoPatch));
        top.undoPatch = diffState(nextState, prevState);
        top.redoPatch = diffState(prevState, nextState);
        top.ts = ts;
      } else {
        const undoPatch = diffState(nextState, state);
        past.push({ undoPatch, redoPatch, ts });
        if (past.length > maxHistory) past.shift();
      }
      future.length = 0;
      state = nextState;
      return true;
    },
    undo() {
      const entry = past.pop();
      if (!entry) return state;
      state = /** @type {T} */ (applyPatch(state, entry.undoPatch));
      future.push(entry);
      return state;
    },
    redo() {
      const entry = future.pop();
      if (!entry) return state;
      state = /** @type {T} */ (applyPatch(state, entry.redoPatch));
      past.push(entry);
      return state;
    },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    /** @param {T} [nextState] */
    clear(nextState) {
      if (arguments.length > 0) state = /** @type {T} */ (nextState);
      past.length = 0;
      future.length = 0;
    },
    stats() {
      return { undoCount: past.length, redoCount: future.length };
    },
  };
}
