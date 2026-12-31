/** One-shot access to the campaign RNG stream: seed from `state.rngState`, run, write the advanced seed back. */
import { createRng } from './rng.js';

/** Seed used by every campaign roll; a missing or zero state falls back to 1. */
export function rngSeedOf(state) {
  return (state?.rngState ?? 1) >>> 0 || 1;
}

/** Run `fn(rng)` on the campaign stream and persist the advanced seed. Returns `fn`'s result. */
export function withRng(state, fn) {
  const rng = createRng(rngSeedOf(state));
  const result = fn(rng);
  state.rngState = rng.getSeed();
  return result;
}

/** Single integer roll in [min, max] on the campaign stream. */
export function rollInt(state, min, max) {
  return withRng(state, (rng) => rng.nextInt(min, max));
}
