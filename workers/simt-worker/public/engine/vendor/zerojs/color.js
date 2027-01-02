// @ts-check

const clampByte = (n) => (n <= 0 ? 0 : n >= 255 ? 255 : (n + 0.5) | 0);
const clampFiniteByte = (n) => (Number.isFinite(n) ? clampByte(n) : 0);

const SRGB_TO_LINEAR = new Float64Array(256);
for (let i = 0; i < 256; i += 1) {
  const c = i / 255;
  SRGB_TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * Pack 0..255 RGBA channels into a big-endian unsigned 32-bit integer `0xRRGGBBAA`.
 * @param {number} r @param {number} g @param {number} b @param {number} [a]
 * @returns {number}
 */
export function packRgba(r, g, b, a = 255) {
  return (
    ((clampFiniteByte(r) << 24) |
      (clampFiniteByte(g) << 16) |
      (clampFiniteByte(b) << 8) |
      clampFiniteByte(a)) >>>
    0
  );
}

/**
 * Unpack `0xRRGGBBAA` into an `{ r, g, b, a }` object.
 * @param {number} u32
 * @returns {{ r: number, g: number, b: number, a: number }}
 */
export function unpackRgba(u32) {
  const n = u32 >>> 0;
  return { r: n >>> 24, g: (n >>> 16) & 255, b: (n >>> 8) & 255, a: n & 255 };
}

/**
 * Pack 0..255 RGBA channels into little-endian `0xAABBGGRR` (Canvas/ImageData order).
 * @param {number} r @param {number} g @param {number} b @param {number} [a]
 * @returns {number}
 */
export function packAbgr(r, g, b, a = 255) {
  return (
    ((clampFiniteByte(a) << 24) |
      (clampFiniteByte(b) << 16) |
      (clampFiniteByte(g) << 8) |
      clampFiniteByte(r)) >>>
    0
  );
}

/**
 * Swap byte order `0xRRGGBBAA` -> `0xAABBGGRR` (zero allocation).
 * @param {number} n
 * @returns {number}
 */
export function rgbaToAbgr(n) {
  const u = n >>> 0;
  return (
    ((u & 0x000000ff) << 24) |
    ((u & 0x0000ff00) << 8) |
    ((u & 0x00ff0000) >>> 8) |
    (u >>> 24)
  ) >>> 0;
}

/**
 * Swap byte order `0xAABBGGRR` -> `0xRRGGBBAA` (zero allocation).
 * @param {number} n
 * @returns {number}
 */
export function abgrToRgba(n) {
  return rgbaToAbgr(n);
}

/**
 * @param {number} ch
 * @returns {number}
 */
function hexNibble(ch) {
  if (ch >= 48 && ch <= 57) return ch - 48;
  if (ch >= 65 && ch <= 70) return ch - 55;
  if (ch >= 97 && ch <= 102) return ch - 87;
  return -1;
}

/**
 * Parse `#RGB`, `#RGBA`, `#RRGGBB`, or `#RRGGBBAA` into packed `0xRRGGBBAA`.
 * @param {string} hex
 * @returns {number}
 */
export function parseHexColor(hex) {
  if (typeof hex !== 'string' || hex.charCodeAt(0) !== 35) {
    throw new RangeError('invalid hex color');
  }
  const len = hex.length - 1;
  if (len === 3 || len === 4) {
    const r = hexNibble(hex.charCodeAt(1));
    const g = hexNibble(hex.charCodeAt(2));
    const b = hexNibble(hex.charCodeAt(3));
    const a = len === 4 ? hexNibble(hex.charCodeAt(4)) : 15;
    if ((r | g | b | a) < 0) throw new RangeError('invalid hex color');
    return (((r * 17) << 24) | ((g * 17) << 16) | ((b * 17) << 8) | (a * 17)) >>> 0;
  }
  if (len === 6 || len === 8) {
    let val = 0;
    for (let i = 1; i <= len; i += 1) {
      const d = hexNibble(hex.charCodeAt(i));
      if (d < 0) throw new RangeError('invalid hex color');
      val = (val << 4) | d;
    }
    return (len === 6 ? (val << 8) | 0xff : val) >>> 0;
  }
  throw new RangeError('invalid hex color');
}

const HEX_DIGITS = '0123456789abcdef';

/**
 * Format packed `0xRRGGBBAA` as lowercase `#rrggbb` or `#rrggbbaa`.
 * @param {number} u32
 * @param {boolean} [includeAlpha]
 * @returns {string}
 */
export function toHexColor(u32, includeAlpha = false) {
  const n = u32 >>> 0;
  const r = n >>> 24;
  const g = (n >>> 16) & 255;
  const b = (n >>> 8) & 255;
  const base =
    '#' +
    HEX_DIGITS[r >>> 4] +
    HEX_DIGITS[r & 15] +
    HEX_DIGITS[g >>> 4] +
    HEX_DIGITS[g & 15] +
    HEX_DIGITS[b >>> 4] +
    HEX_DIGITS[b & 15];
  if (!includeAlpha) return base;
  const a = n & 255;
  return base + HEX_DIGITS[a >>> 4] + HEX_DIGITS[a & 15];
}

/**
 * Linearly interpolate between two packed `0xRRGGBBAA` colors (zero allocation).
 * @param {number} a
 * @param {number} b
 * @param {number} t
 * @returns {number}
 */
export function lerpRgba(a, b, t) {
  const v = !Number.isFinite(t) || t <= 0 ? 0 : t >= 1 ? 1 : t;
  const ua = a >>> 0;
  const ub = b >>> 0;
  const ar = ua >>> 24;
  const ag = (ua >>> 16) & 255;
  const ab = (ua >>> 8) & 255;
  const aa = ua & 255;
  const br = ub >>> 24;
  const bg = (ub >>> 16) & 255;
  const bb = (ub >>> 8) & 255;
  const ba = ub & 255;
  return (
    ((clampByte(ar + (br - ar) * v) << 24) |
      (clampByte(ag + (bg - ag) * v) << 16) |
      (clampByte(ab + (bb - ab) * v) << 8) |
      clampByte(aa + (ba - aa) * v)) >>>
    0
  );
}

/**
 * Porter-Duff source-over alpha composite of two packed `0xRRGGBBAA` colors (zero allocation).
 * @param {number} src
 * @param {number} dst
 * @returns {number}
 */
export function blendOver(src, dst) {
  const s = src >>> 0;
  const saByte = s & 255;
  if (saByte === 255) return s;
  const d = dst >>> 0;
  if (saByte === 0) return d;
  const daByte = d & 255;
  if (daByte === 0) return s;

  const sa = saByte / 255;
  const invSa = 1 - sa;
  const daTerm = (daByte / 255) * invSa;
  const oa = sa + daTerm;
  const invOa = 1 / oa;

  const sr = s >>> 24;
  const sg = (s >>> 16) & 255;
  const sb = (s >>> 8) & 255;
  const dr = d >>> 24;
  const dg = (d >>> 16) & 255;
  const db = (d >>> 8) & 255;

  const rr = clampByte((sr * sa + dr * daTerm) * invOa);
  const rg = clampByte((sg * sa + dg * daTerm) * invOa);
  const rb = clampByte((sb * sa + db * daTerm) * invOa);
  const ra = clampByte(oa * 255);
  return ((rr << 24) | (rg << 16) | (rb << 8) | ra) >>> 0;
}

/**
 * Premultiply RGB channels by alpha in packed `0xRRGGBBAA` (zero allocation).
 * @param {number} u32
 * @returns {number}
 */
export function premultiplyRgba(u32) {
  const n = u32 >>> 0;
  const aByte = n & 255;
  if (aByte === 255) return n;
  if (aByte === 0) return 0;
  const a = aByte / 255;
  const r = clampByte((n >>> 24) * a);
  const g = clampByte(((n >>> 16) & 255) * a);
  const b = clampByte(((n >>> 8) & 255) * a);
  return ((r << 24) | (g << 16) | (b << 8) | aByte) >>> 0;
}

/**
 * Convert sRGB 0..255 channels to HSL (`h` in `[0, 360)`, `s`/`l` in `[0, 1]`).
 * @param {number} r @param {number} g @param {number} b
 * @returns {{ h: number, s: number, l: number }}
 */
export function rgbToHsl(r, g, b) {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = R > G ? (R > B ? R : B) : G > B ? G : B;
  const min = R < G ? (R < B ? R : B) : G < B ? G : B;
  const d = max - min;
  const l = (max + min) * 0.5;
  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === R) h = 60 * (((G - B) / d) % 6);
    else if (max === G) h = 60 * ((B - R) / d + 2);
    else h = 60 * ((R - G) / d + 4);
  }
  return { h: (h + 360) % 360, s, l };
}

/**
 * Convert HSL (`h` degrees, `s`/`l` in `[0, 1]`) to sRGB 0..255 channels.
 * @param {number} h @param {number} s @param {number} l
 * @returns {{ r: number, g: number, b: number }}
 */
export function hslToRgb(h, s, l) {
  const hSafe = Number.isFinite(h) ? h : 0;
  const H = ((hSafe % 360) + 360) % 360;
  const S = !Number.isFinite(s) || s < 0 ? 0 : s > 1 ? 1 : s;
  const L = !Number.isFinite(l) || l < 0 ? 0 : l > 1 ? 1 : l;
  const c = (1 - Math.abs(2 * L - 1)) * S;
  const hp = H / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const m = L - c * 0.5;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) {
    r = c;
    g = x;
  } else if (hp < 2) {
    r = x;
    g = c;
  } else if (hp < 3) {
    g = c;
    b = x;
  } else if (hp < 4) {
    g = x;
    b = c;
  } else if (hp < 5) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  return {
    r: clampByte((r + m) * 255),
    g: clampByte((g + m) * 255),
    b: clampByte((b + m) * 255),
  };
}

/**
 * WCAG 2.1 relative luminance using a precomputed 256-entry sRGB-to-linear LUT (zero allocation).
 * @param {number} u32
 * @returns {number}
 */
export function relativeLuminance(u32) {
  const n = u32 >>> 0;
  return (
    0.2126 * SRGB_TO_LINEAR[n >>> 24] +
    0.7152 * SRGB_TO_LINEAR[(n >>> 16) & 255] +
    0.0722 * SRGB_TO_LINEAR[(n >>> 8) & 255]
  );
}

/**
 * WCAG 2.1 contrast ratio in `[1, 21]`.
 * @param {number} fg
 * @param {number} bg
 * @returns {number}
 */
export function contrastRatio(fg, bg) {
  const a = relativeLuminance(fg);
  const b = relativeLuminance(bg);
  return a >= b ? (a + 0.05) / (b + 0.05) : (b + 0.05) / (a + 0.05);
}

/**
 * Check WCAG 2.1 AA contrast threshold (`>= 4.5:1` normal text, `>= 3:1` large text).
 * @param {number} fg
 * @param {number} bg
 * @param {boolean} [largeText]
 * @returns {boolean}
 */
export function meetsWcagAA(fg, bg, largeText = false) {
  return contrastRatio(fg, bg) >= (largeText ? 3 : 4.5);
}
