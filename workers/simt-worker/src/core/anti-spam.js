/** Daily diminishing returns and action limits. Pure ES2022; does not use RNG. */
export function clampAffinity(value, min = 0, max = 100) {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.max(min, Math.min(max, number));
}

function dayOf(state, currentDay) {
  return currentDay ?? state?.clock?.dayIndex ?? state?.dayIndex ?? state?.day ?? 0;
}

function prepareBucket(state, bucketKey, currentDay) {
  if (!state || typeof state !== 'object') return null;
  const day = dayOf(state, currentDay);
  if (!state.dailyCaps || typeof state.dailyCaps !== 'object') state.dailyCaps = {};
  for (const [bucket, targets] of Object.entries(state.dailyCaps)) {
    if (!targets || typeof targets !== 'object') { delete state.dailyCaps[bucket]; continue; }
    for (const [target, entry] of Object.entries(targets)) {
      if (entry?.day !== day) delete targets[target];
    }
    if (Object.keys(targets).length === 0) delete state.dailyCaps[bucket];
  }
  state.dailyCaps[bucketKey] ??= {};
  return { day, bucket: state.dailyCaps[bucketKey] };
}

export function applyDailyGainCap(state, bucketKey, targetKey, rawAmount, options = {}) {
  const raw = Number.isFinite(Number(rawAmount)) ? Math.max(0, Number(rawAmount)) : 0;
  if (!state || typeof state !== 'object') {
    return { applied: raw, rawAmount: raw, usedBefore: 0, usedAfter: 0, throttled: false, capped: false };
  }
  const { fullCap = 20, halfCap = 40, hardCap = 60, clampMax = Infinity } = options;
  const prepared = prepareBucket(state, String(bucketKey), options.currentDay);
  const key = String(targetKey);
  const previous = prepared.bucket[key];
  const usedBefore = previous?.day === prepared.day ? Math.max(0, Number(previous.used) || 0) : 0;
  const usedAfter = Math.min(hardCap, usedBefore + raw);
  const weighted = (start, end, rate) => Math.max(0, Math.min(usedAfter, end) - Math.max(usedBefore, start)) * rate;
  let applied = weighted(0, fullCap, 1) + weighted(fullCap, halfCap, 0.5) + weighted(halfCap, hardCap, 0.2);
  applied = Math.min(applied, Math.max(0, Number(clampMax)));
  prepared.bucket[key] = { day: prepared.day, used: usedAfter };
  return { applied, rawAmount: raw, usedBefore, usedAfter, throttled: applied < raw, capped: usedAfter >= hardCap && applied === 0 };
}

export function checkDailyActionLimit(state, bucketKey, targetKey, limit, currentDay) {
  const max = Math.max(0, Math.trunc(Number(limit) || 0));
  const prepared = prepareBucket(state, String(bucketKey), currentDay);
  const key = String(targetKey);
  const entry = prepared?.bucket[key];
  let count = entry?.day === prepared?.day ? Math.max(0, Math.trunc(Number(entry.count) || 0)) : 0;
  const allowed = count < max;
  return {
    allowed, count, remaining: Math.max(0, max - count),
    markUsed() {
      if (!allowed || !prepared) return false;
      count += 1;
      prepared.bucket[key] = { day: prepared.day, count };
      return true;
    },
  };
}
