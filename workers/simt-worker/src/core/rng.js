import { createMulberry32, createSplitMix64 } from '@kzxl/zerojs/rng';

export { createSplitMix64 };

export function createRng(seed) {
  const rng = createMulberry32(seed);
  function wrap(instance) {
    return {
      next() {
        return instance.next();
      },
      nextInt(min, max) {
        return instance.nextInt(min, max);
      },
      pick(arr) {
        return instance.pick(arr);
      },
      getSeed() {
        return instance.getState();
      },
      clone() {
        return wrap(instance.clone());
      },
      fork(salt) {
        return wrap(instance.fork(salt));
      }
    };
  }
  return wrap(rng);
}
