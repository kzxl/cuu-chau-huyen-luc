// @ts-check
const MAX_TIMER_MS = 0x7fffffff;
let fallbackCounter = 0;
const rngScratch = new Uint32Array(1);
function defaultRng() {
  const crypto = globalThis.crypto;
  if (crypto?.getRandomValues) {
    crypto.getRandomValues(rngScratch);
    return rngScratch[0] / 4294967296;
  }
  fallbackCounter = (fallbackCounter + 0x6d2b79f5) >>> 0;
  return fallbackCounter / 4294967296;
}
/** @param {number} ms */
function clampDelay(ms) {
  return Number.isFinite(ms) ? Math.min(MAX_TIMER_MS, Math.max(0, ms)) : ms;
}
/** @param {AbortSignal} [signal] */
function abortError(signal) {
  return signal?.reason ?? new DOMException('Aborted', 'AbortError');
}
/** @param {number} attempt @param {{baseMs?:number,maxMs?:number,factor?:number,jitter?:number,rng?:()=>number}} [options] */
export function calculateBackoff(attempt, { baseMs = 100, maxMs = 10000, factor = 2, jitter = 0.2, rng = defaultRng } = {}) {
  const raw = Math.min(maxMs, baseMs * factor ** Math.max(0, attempt - 1));
  const r = Math.min(1, Math.max(0, rng()));
  return Math.max(0, raw * (1 - jitter + 2 * jitter * r));
}
/** @param {number} ms @param {AbortSignal} [signal] @returns {Promise<void>} */
export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError(signal)); return; }
    const delay = clampDelay(ms);
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    const timer = delay === Infinity ? undefined : setTimeout(done, delay);
    function done() {
      signal?.removeEventListener('abort', abort);
      resolve();
    }
    function abort() {
      if (timer !== undefined) clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      reject(abortError(signal));
    }
    signal?.addEventListener('abort', abort, { once: true });
  });
}
/** @template T @param {((signal?:AbortSignal)=>T|Promise<T>)|Promise<T>|T} fnOrPromise @param {number} ms @param {{signal?:AbortSignal,message?:string}} [options] @returns {Promise<T>} */
export async function withTimeout(fnOrPromise, ms, { signal, message = 'Operation timed out' } = {}) {
  if (signal?.aborted) throw abortError(signal);
  const controller = new AbortController();
  const delay = clampDelay(ms);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** @type {(() => void) | undefined} */
  let listener;
  const timeout = new Promise((_, reject) => {
    if (delay === Infinity) return;
    timer = setTimeout(() => {
      controller.abort();
      const e = /** @type {Error & { code?: string }} */ (new Error(message));
      e.code = 'resilience.timeout';
      reject(e);
    }, delay);
  });
  const aborted = new Promise((_, reject) => {
    if (signal?.aborted) { reject(abortError(signal)); return; }
    if (signal) {
      listener = () => {
        controller.abort();
        reject(abortError(signal));
      };
      signal.addEventListener('abort', listener, { once: true });
    }
  });
  try {
    const work = typeof fnOrPromise === 'function' ? fnOrPromise(controller.signal) : fnOrPromise;
    const workPromise = Promise.resolve(work);
    // Prevent UnhandledPromiseRejection if work rejects after timeout/abort already won the race.
    workPromise.catch(() => {});
    return await Promise.race([workPromise, timeout, aborted]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (listener) signal?.removeEventListener('abort', listener);
  }
}
/** @param {(attempt:number,signal?:AbortSignal)=>any} fn @param {object} [options] */
export async function retry(fn, { attempts = 3, baseMs = 100, maxMs = 10000, factor = 2, jitter = 0.2, signal, shouldRetry = () => true, onRetry = () => {}, sleep: sleepFn = sleep, rng } = {}) {
  if (!Number.isInteger(attempts) || attempts < 1) throw new RangeError('attempts must be an integer >= 1');
  let last;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (signal?.aborted) throw abortError(signal);
    try {
      return await fn(attempt, signal);
    } catch (error) {
      last = error;
      if (signal?.aborted) throw error;
      if (attempt >= attempts || !shouldRetry(error, attempt)) throw error;
      onRetry(error, attempt);
      await sleepFn(calculateBackoff(attempt, { baseMs, maxMs, factor, jitter, rng }), signal);
    }
  }
  throw last;
}
export class CircuitBreaker {
  constructor({ failureThreshold = 5, resetTimeoutMs = 30000, halfOpenSuccesses = 2, now = () => Date.now() } = {}) {
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
    this.halfOpenSuccesses = halfOpenSuccesses;
    this.now = now;
    this._state = 'closed';
    this.failures = 0;
    this.successes = 0;
    this.totalCalls = 0;
    this.totalFailures = 0;
    this.rejected = 0;
    this.openedAt = 0;
    this.halfSuccess = 0;
    this.halfOpenInFlight = 0;
  }
  get state() {
    if (this._state === 'open' && this.now() - this.openedAt >= this.resetTimeoutMs) this._state = 'half-open';
    return this._state;
  }
  canExecute() {
    const s = this.state;
    if (s === 'open') return false;
    if (s === 'half-open' && this.halfOpenInFlight >= this.halfOpenSuccesses) return false;
    return true;
  }
  recordSuccess() {
    this.successes++;
    if (this.state === 'half-open') {
      if (++this.halfSuccess >= this.halfOpenSuccesses) this.reset();
    } else if (this._state === 'closed') this.failures = 0;
  }
  recordFailure() {
    this.totalFailures++;
    this.failures++;
    if (this._state === 'half-open' || this.failures >= this.failureThreshold) {
      this._state = 'open';
      this.openedAt = this.now();
      this.halfSuccess = 0;
      this.halfOpenInFlight = 0;
    }
  }
  reset() {
    this._state = 'closed';
    this.failures = 0;
    this.halfSuccess = 0;
    this.halfOpenInFlight = 0;
  }
  async execute(fn) {
    if (!this.canExecute()) {
      this.rejected++;
      const e = /** @type {Error & { code?: string }} */ (new Error('Circuit is open'));
      e.code = 'resilience.circuit_open';
      throw e;
    }
    const isHalfOpen = this._state === 'half-open';
    if (isHalfOpen) this.halfOpenInFlight++;
    this.totalCalls++;
    try {
      const v = await fn();
      this.recordSuccess();
      return v;
    } catch (e) {
      this.recordFailure();
      throw e;
    } finally {
      if (isHalfOpen && this.halfOpenInFlight > 0) this.halfOpenInFlight--;
    }
  }
  stats() {
    return {
      state: this.state,
      failures: this.failures,
      successes: this.successes,
      totalCalls: this.totalCalls,
      totalFailures: this.totalFailures,
      rejected: this.rejected,
    };
  }
}
export class TokenBucket {
  constructor({ capacity, refillPerSec, initialTokens = capacity, now = () => Date.now() } = {}) {
    this.capacity = capacity;
    this.refillPerSec = refillPerSec;
    this.now = now;
    this.tokens = initialTokens;
    this.last = now();
  }
  _refill() {
    const t = this.now();
    this.tokens = Math.min(this.capacity, this.tokens + Math.max(0, t - this.last) * this.refillPerSec / 1000);
    this.last = t;
  }
  tryTake(tokens = 1) {
    if (!Number.isFinite(tokens) || tokens < 0) throw new RangeError('tokens must be a finite non-negative number');
    this._refill();
    if (this.tokens < tokens) return false;
    this.tokens -= tokens;
    return true;
  }
  waitTimeMs(tokens = 1) {
    if (!Number.isFinite(tokens) || tokens < 0) throw new RangeError('tokens must be a finite non-negative number');
    if (tokens > this.capacity) return Infinity;
    this._refill();
    return this.tokens >= tokens ? 0 : this.refillPerSec > 0 ? (tokens - this.tokens) * 1000 / this.refillPerSec : Infinity;
  }
  available() {
    this._refill();
    return this.tokens;
  }
  reset() {
    this.tokens = this.capacity;
    this.last = this.now();
  }
}

