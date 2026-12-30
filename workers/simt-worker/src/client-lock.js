// Serializes the load -> mutate -> save cycle of one client inside a Worker isolate.
//
// A plain promise-chain mutex is unsafe here: if the runtime drops the request that holds the lock,
// its `finally` may never run and every later request of that client would wait forever. Each waiter
// therefore waits on its predecessor for a bounded time, using a timer owned by its own request.
//
// Scope: one isolate. Requests of the same client served by different isolates are not serialized;
// that needs a Durable Object.

const DEFAULT_MAX_WAIT_MS = 10_000;
const tails = new Map();

function settledWithin(promise, maxWaitMs) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, maxWaitMs);
    promise.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

export async function runExclusive(key, fn, { maxWaitMs = DEFAULT_MAX_WAIT_MS } = {}) {
  const previous = tails.get(key);
  let release;
  const tail = new Promise((resolve) => { release = resolve; });
  tails.set(key, tail);
  if (previous) await settledWithin(previous, maxWaitMs);
  try {
    return await fn();
  } finally {
    release();
    if (tails.get(key) === tail) tails.delete(key);
  }
}
