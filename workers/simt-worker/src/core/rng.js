import { createMulberry32, createSplitMix64 } from '@kzxl/zerojs/rng';

export { createSplitMix64 };

export function createRng(seed) {
  const rng = createMulberry32(seed);
  return {
    next() {
      return rng.next();
    },
    nextInt(min, max) {
      return rng.nextInt(min, max);
    },
    pick(arr) {
      return rng.pick(arr);
    },
    getSeed() {
      return rng.getState();
    }
  };
}
