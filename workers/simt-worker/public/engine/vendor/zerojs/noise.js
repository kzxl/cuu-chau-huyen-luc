// @ts-check
import { createMulberry32 } from './rng.js';

const GRAD2 = [
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [1, 0], [-1, 0], [0, 1], [0, -1],
];
const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;

/** @param {number} seed @returns {Uint8Array} */
function buildPerm(seed) {
  const rng = createMulberry32(seed);
  const base = Array.from({ length: 256 }, (_, i) => i);
  rng.shuffleInPlace(base);
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i += 1) perm[i] = base[i & 255];
  return perm;
}

/** @param {number} t */
function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** @param {number} hash @param {number} x @param {number} y */
function grad(hash, x, y) {
  const g = GRAD2[hash & 7];
  return g[0] * x + g[1] * y;
}

/**
 * Creates deterministic 2D procedural noise generators (`simplex`, `perlin`, `value`) in `[-1, 1]`.
 * @param {number} [seed]
 */
export function createNoise2D(seed = 1) {
  const perm = buildPerm(seed);

  /** @param {number} x @param {number} y @returns {number} */
  function simplex(x, y) {
    const s = (x + y) * F2;
    const i = Math.floor(x + s);
    const j = Math.floor(y + s);
    const t = (i + j) * G2;
    const x0 = x - (i - t);
    const y0 = y - (j - t);
    const i1 = x0 > y0 ? 1 : 0;
    const j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;

    const ii = i & 255;
    const jj = j & 255;
    let n0 = 0, n1 = 0, n2 = 0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 >= 0) { t0 *= t0; n0 = t0 * t0 * grad(perm[ii + perm[jj]], x0, y0); }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 >= 0) { t1 *= t1; n1 = t1 * t1 * grad(perm[ii + i1 + perm[jj + j1]], x1, y1); }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 >= 0) { t2 *= t2; n2 = t2 * t2 * grad(perm[ii + 1 + perm[jj + 1]], x2, y2); }
    return 70 * (n0 + n1 + n2);
  }

  /** @param {number} x @param {number} y @returns {number} */
  function perlin(x, y) {
    const xi = Math.floor(x) & 255;
    const yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = fade(xf);
    const v = fade(yf);
    const aa = perm[perm[xi] + yi];
    const ab = perm[perm[xi] + yi + 1];
    const ba = perm[perm[xi + 1] + yi];
    const bb = perm[perm[xi + 1] + yi + 1];
    const x1 = grad(aa, xf, yf) * (1 - u) + grad(ba, xf - 1, yf) * u;
    const x2 = grad(ab, xf, yf - 1) * (1 - u) + grad(bb, xf - 1, yf - 1) * u;
    return x1 * (1 - v) + x2 * v;
  }

  /** @param {number} x @param {number} y @returns {number} */
  function value(x, y) {
    const xi = Math.floor(x) & 255;
    const yi = Math.floor(y) & 255;
    const u = fade(x - Math.floor(x));
    const v = fade(y - Math.floor(y));
    const aa = perm[perm[xi] + yi] / 127.5 - 1;
    const ba = perm[perm[xi + 1] + yi] / 127.5 - 1;
    const ab = perm[perm[xi] + yi + 1] / 127.5 - 1;
    const bb = perm[perm[xi + 1] + yi + 1] / 127.5 - 1;
    const x1 = aa + (ba - aa) * u;
    const x2 = ab + (bb - ab) * u;
    return x1 + (x2 - x1) * v;
  }

  return { simplex, perlin, value };
}

/**
 * Fractal Brownian Motion (fBM) layering over any 2D noise function.
 * @param {(x: number, y: number) => number} noiseFn
 * @param {number} x
 * @param {number} y
 * @param {{ octaves?: number, lacunarity?: number, gain?: number }} [options]
 * @returns {number}
 */
export function fbm2D(noiseFn, x, y, { octaves = 4, lacunarity = 2, gain = 0.5 } = {}) {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += noiseFn(x * freq, y * freq) * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return norm > 0 ? sum / norm : 0;
}

/** @param {number} ix @param {number} iy @param {number} seed */
function hashCell(ix, iy, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * 2D Worley (cellular) noise returning closest distance `f1`, second closest `f2`, `edge` (`f2 - f1`), and nearest `cellId`.
 * @param {number} x
 * @param {number} y
 * @param {{ seed?: number, metric?: 'euclidean' | 'manhattan' | 'chebyshev' }} [options]
 */
export function worley2D(x, y, { seed = 1, metric = 'euclidean' } = {}) {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  let f1 = Infinity;
  let f2 = Infinity;
  let cellId = 0;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const ix = cx + dx;
      const iy = cy + dy;
      const h1 = hashCell(ix, iy, seed);
      const h2 = hashCell(ix, iy, (seed + 0x9e3779b9) | 0);
      const px = ix + h1 / 4294967296;
      const py = iy + h2 / 4294967296;
      const vx = Math.abs(px - x);
      const vy = Math.abs(py - y);
      const d = metric === 'manhattan' ? vx + vy : metric === 'chebyshev' ? Math.max(vx, vy) : Math.hypot(vx, vy);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        cellId = h1;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return { f1, f2, edge: f2 - f1, cellId };
}

/**
 * Bridson's fast deterministic 2D Poisson disk sampling.
 * @param {{ width: number, height: number, minDist: number, maxAttempts?: number, seed?: number, maxPoints?: number }} options
 * @returns {Array<{ x: number, y: number }>}
 */
export function poissonDisk2D({ width, height, minDist, maxAttempts = 30, seed = 1, maxPoints = Infinity }) {
  if (!(width > 0) || !(height > 0) || !(minDist > 0)) {
    throw new RangeError('width, height, and minDist must be positive');
  }
  const rng = createMulberry32(seed);
  const cellSize = minDist / Math.SQRT2;
  const cols = Math.ceil(width / cellSize);
  const rows = Math.ceil(height / cellSize);
  const grid = new Int32Array(cols * rows).fill(-1);
  /** @type {Array<{ x: number, y: number }>} */
  const points = [];
  /** @type {number[]} */
  const active = [];
  const minDist2 = minDist * minDist;

  /** @param {number} px @param {number} py */
  function addPoint(px, py) {
    const idx = points.length;
    points.push({ x: px, y: py });
    active.push(idx);
    grid[Math.floor(py / cellSize) * cols + Math.floor(px / cellSize)] = idx;
  }

  /** @param {number} px @param {number} py */
  function isValid(px, py) {
    if (px < 0 || py < 0 || px >= width || py >= height) return false;
    const gx = Math.floor(px / cellSize);
    const gy = Math.floor(py / cellSize);
    const x0 = Math.max(0, gx - 2);
    const x1 = Math.min(cols - 1, gx + 2);
    const y0 = Math.max(0, gy - 2);
    const y1 = Math.min(rows - 1, gy + 2);
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const pi = grid[y * cols + x];
        if (pi >= 0) {
          const dx = points[pi].x - px;
          const dy = points[pi].y - py;
          if (dx * dx + dy * dy < minDist2) return false;
        }
      }
    }
    return true;
  }

  addPoint(rng.next() * width, rng.next() * height);
  while (active.length > 0 && points.length < maxPoints) {
    const ai = rng.nextInt(0, active.length - 1);
    const base = points[active[ai]];
    let found = false;
    for (let a = 0; a < maxAttempts; a += 1) {
      const angle = rng.next() * Math.PI * 2;
      const dist = minDist * (1 + rng.next());
      const nx = base.x + Math.cos(angle) * dist;
      const ny = base.y + Math.sin(angle) * dist;
      if (isValid(nx, ny)) {
        addPoint(nx, ny);
        found = true;
        break;
      }
    }
    if (!found) {
      active[ai] = active[active.length - 1];
      active.pop();
    }
  }
  return points;
}
