// @ts-check

const MAX_DEQUE_CAPACITY = 1 << 30;

/** @template T */
export class RingDeque {
  /** @param {{ initialCapacity?: number, maxCapacity?: number, overflow?: 'grow' | 'drop-oldest' | 'throw' }} [options] */
  constructor({ initialCapacity = 16, maxCapacity = 0, overflow = 'grow' } = {}) {
    if (!['grow', 'drop-oldest', 'throw'].includes(overflow)) throw new RangeError('Invalid overflow mode');
    if (!Number.isFinite(initialCapacity) || initialCapacity < 0 || initialCapacity > MAX_DEQUE_CAPACITY) throw new RangeError('Invalid initialCapacity');
    if (!Number.isFinite(maxCapacity) || maxCapacity < 0 || maxCapacity > MAX_DEQUE_CAPACITY) throw new RangeError('maxCapacity must be a finite non-negative number');
    const maxCap = Math.floor(maxCapacity);
    const target = Math.max(1, maxCap > 0 ? Math.min(Math.ceil(initialCapacity), maxCap) : Math.ceil(initialCapacity));
    let capacity = 1;
    while (capacity < target) capacity *= 2;
    this.buffer = Array(capacity).fill(undefined); this.head = 0; this.tail = 0; this._size = 0; this.mask = capacity - 1; this.maxCapacity = maxCap; this.overflow = overflow;
  }
  get size() { return this._size; }
  get capacity() { return this.buffer.length; }
  get isEmpty() { return this._size === 0; }
  _grow() {
    const next = this.capacity * 2;
    if (next > MAX_DEQUE_CAPACITY) throw new RangeError('Deque reached maximum capacity');
    const b = Array(next).fill(undefined);
    for (let i = 0; i < this._size; i++) b[i] = this.buffer[(this.head + i) & this.mask];
    this.buffer = b; this.head = 0; this.tail = this._size; this.mask = next - 1;
  }
  _room() { if (this.maxCapacity && this._size >= this.maxCapacity) { if (this.overflow === 'throw') throw new RangeError('Deque is full'); if (this.overflow === 'drop-oldest') { this.shift(); return; } throw new RangeError('Deque reached maxCapacity'); } if (this._size >= this.capacity) this._grow(); }
  push(value) { this._room(); this.buffer[this.tail] = value; this.tail = (this.tail + 1) & this.mask; this._size++; return this._size; }
  pushFront(value) { this._room(); this.head = (this.head - 1) & this.mask; this.buffer[this.head] = value; this._size++; return this._size; }
  shift() { if (!this._size) return undefined; const value = this.buffer[this.head]; this.buffer[this.head] = undefined; this.head = (this.head + 1) & this.mask; this._size--; return value; }
  pop() { if (!this._size) return undefined; this.tail = (this.tail - 1) & this.mask; const value = this.buffer[this.tail]; this.buffer[this.tail] = undefined; this._size--; return value; }
  peek() { return this._size ? this.buffer[this.head] : undefined; }
  peekBack() { return this._size ? this.buffer[(this.tail - 1) & this.mask] : undefined; }
  clear() { this.buffer.fill(undefined); this.head = this.tail = this._size = 0; }
  toArray() { const out = Array(this._size); for (let i = 0; i < this._size; i++) out[i] = this.buffer[(this.head + i) & this.mask]; return out; }
  *[Symbol.iterator]() { for (let i = 0; i < this._size; i++) yield this.buffer[(this.head + i) & this.mask]; }
}

export class LruTtlCache {
  /** @param {{ maxSize?: number, ttlMs?: number, now?: () => number, onEvict?: ((key: any, value: any, reason: 'evict' | 'expire' | 'delete' | 'clear') => void) | null }} [options] */
  constructor({ maxSize = 256, ttlMs = 0, now = () => Date.now(), onEvict = null } = {}) {
    if (!Number.isFinite(maxSize) || maxSize < 1) throw new RangeError('maxSize must be at least 1');
    this.maxSize = maxSize; this.ttlMs = ttlMs; this.now = now; this.onEvict = typeof onEvict === 'function' ? onEvict : null;
    this.map = new Map(); this.hits = 0; this.misses = 0; this.evictions = 0; this.expirations = 0;
  }
  get size() { return this.map.size; }
  _expired(entry) { return entry.expiresAt !== 0 && entry.expiresAt <= this.now(); }
  get(key) { const entry = this.map.get(key); if (!entry) { this.misses++; return undefined; } if (this._expired(entry)) { this.map.delete(key); this.expirations++; this.misses++; this.onEvict?.(key, entry.value, 'expire'); return undefined; } this.map.delete(key); this.map.set(key, entry); this.hits++; return entry.value; }
  set(key, value, ttlMs) { const ttl = ttlMs ?? this.ttlMs; const entry = { value, expiresAt: ttl > 0 ? this.now() + ttl : 0 }; this.map.delete(key); this.map.set(key, entry); if (this.map.size > this.maxSize) { const oldKey = this.map.keys().next().value; const oldEntry = this.map.get(oldKey); this.map.delete(oldKey); this.evictions++; this.onEvict?.(oldKey, oldEntry.value, 'evict'); } return this; }
  has(key) { const entry = this.map.get(key); if (!entry) return false; if (this._expired(entry)) { this.map.delete(key); this.expirations++; this.onEvict?.(key, entry.value, 'expire'); return false; } return true; }
  delete(key) { const entry = this.map.get(key); if (!entry) return false; this.map.delete(key); this.onEvict?.(key, entry.value, 'delete'); return true; }
  clear() { if (this.onEvict && this.map.size) { const entries = [...this.map.entries()]; this.map.clear(); for (const [k, e] of entries) this.onEvict(k, e.value, 'clear'); } else { this.map.clear(); } }
  prune() { let count = 0; for (const [key, entry] of this.map) if (this._expired(entry)) { this.map.delete(key); count++; this.onEvict?.(key, entry.value, 'expire'); } this.expirations += count; return count; }
  stats() { return { hits: this.hits, misses: this.misses, evictions: this.evictions, expirations: this.expirations, size: this.map.size }; }
}

/** @template T */
export class BinaryHeap {
  /** @param {(a: T, b: T) => number} [compare] */
  constructor(compare = (a, b) => /** @type {number} */ (a) - /** @type {number} */ (b)) { this.compare = compare; this.values = []; }
  get size() { return this.values.length; } get isEmpty() { return this.size === 0; }
  push(value) { let i = this.values.length; this.values.push(value); while (i > 0) { const p = (i - 1) >> 1; if (this.compare(this.values[p], value) <= 0) break; this.values[i] = this.values[p]; i = p; } this.values[i] = value; return this.size; }
  pop() { if (!this.size) return undefined; const root = this.values[0], last = this.values.pop(); if (this.size) { let i = 0; while (true) { let c = i * 2 + 1; if (c >= this.size) break; if (c + 1 < this.size && this.compare(this.values[c + 1], this.values[c]) < 0) c++; if (this.compare(this.values[c], last) >= 0) break; this.values[i] = this.values[c]; i = c; } this.values[i] = last; } return root; }
  peek() { return this.values[0]; } clear() { this.values.length = 0; } toArray() { return [...this.values]; }
  /** @param {Iterable<T>} iterable @param {(a:T,b:T)=>number} [compare] */
  static from(iterable, compare) { const heap = new BinaryHeap(compare); heap.values = Array.from(iterable); for (let i = (heap.size >> 1) - 1; i >= 0; i--) heap._down(i); return heap; }
  _down(i) { const value = this.values[i]; while (i * 2 + 1 < this.size) { let c = i * 2 + 1; if (c + 1 < this.size && this.compare(this.values[c + 1], this.values[c]) < 0) c++; if (this.compare(this.values[c], value) >= 0) break; this.values[i] = this.values[c]; i = c; } this.values[i] = value; }
}

export class BitSet {
  constructor(bitCapacity = 64) { if (!Number.isInteger(bitCapacity) || bitCapacity < 0) throw new RangeError('Invalid capacity'); this._capacity = bitCapacity; this.words = new Uint32Array(Math.ceil(bitCapacity / 32)); }
  get capacity() { return this._capacity; }
  _check(i) { if (!Number.isInteger(i) || i < 0 || i >= this._capacity) throw new RangeError('Bit index out of range'); }
  set(i) { this._check(i); this.words[i >>> 5] |= 1 << (i & 31); return this; } clear(i) { this._check(i); this.words[i >>> 5] &= ~(1 << (i & 31)); return this; }
  has(i) { this._check(i); return (this.words[i >>> 5] & (1 << (i & 31))) !== 0; } toggle(i) { this._check(i); this.words[i >>> 5] ^= 1 << (i & 31); return this; }
  count() { let n = 0; for (let x0 of this.words) { let x = x0; x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); n += (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; } return n; }
  firstSetBit() { for (let i = 0; i < this.words.length; i++) { const w = this.words[i]; if (w) return i * 32 + 31 - Math.clz32(w & -w); } return -1; }
  reset() { this.words.fill(0); return this; } clone() { const b = new BitSet(this.capacity); b.words.set(this.words); return b; }
  _combine(other, op) { if (!(other instanceof BitSet) || other.capacity !== this.capacity) throw new RangeError('BitSet capacity mismatch'); for (let i = 0; i < this.words.length; i++) this.words[i] = op(this.words[i], other.words[i]); return this; }
  orInPlace(other) { return this._combine(other, (a, b) => a | b); } andInPlace(other) { return this._combine(other, (a, b) => a & b); } xorInPlace(other) { return this._combine(other, (a, b) => a ^ b); }
}

export class ObjectPool {
  constructor(factory, { reset, initialSize = 0, maxSize = 256 } = {}) {
    this.factory = factory; this.resetter = reset; this.maxSize = maxSize; this.pool = []; this.created = 0; this.reused = 0; this.dropped = 0;
    const prealloc = maxSize > 0 ? Math.min(Math.max(0, initialSize), maxSize) : Math.max(0, initialSize);
    for (let i = 0; i < prealloc; i++) this.pool.push(this._create());
  }
  _create() { this.created++; return this.factory(); } get size() { return this.pool.length; }
  acquire() { if (this.pool.length) { this.reused++; return this.pool.pop(); } return this._create(); }
  release(obj) { if (this.resetter) this.resetter(obj); if (this.pool.length >= this.maxSize) this.dropped++; else this.pool.push(obj); }
  clear() { this.pool.length = 0; } stats() { return { pooled: this.pool.length, maxSize: this.maxSize, created: this.created, reused: this.reused, dropped: this.dropped }; }
}
