// @ts-check

const HEX = '0123456789abcdef';
const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const BASE64URL_VALUES = new Int16Array(128).fill(-1);
for (let i = 0; i < BASE64URL.length; i += 1) BASE64URL_VALUES[BASE64URL.charCodeAt(i)] = i;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const randomUint32Scratch = new Uint32Array(1);

/** @param {number} length @returns {void} */
function validateRandomLength(length) {
  if (!Number.isSafeInteger(length) || length < 0) throw new RangeError('Length must be a safe non-negative integer');
}

const UNAVAILABLE_MESSAGE = 'Secure random number generation is unavailable';

/** @returns {any} */
function tryGetCrypto() {
  const crypto = globalThis.crypto;
  return crypto && typeof crypto.getRandomValues === 'function' ? crypto : null;
}

/**
 * Fills `length` bytes from a caller-supplied fallback. The fallback is called as `fallback(length)`:
 * a returned Uint8Array of exactly `length` bytes is used as-is (copied); a returned number is treated as a
 * uint32 generator and the fallback is called repeatedly, expanding each uint32 little-endian into bytes.
 * @param {(len: number) => Uint8Array | number} fallback
 * @param {number} length
 * @returns {Uint8Array}
 */
function bytesFromFallback(fallback, length) {
  const result = new Uint8Array(length);
  if (length === 0) return result;
  let value = fallback(length);
  if (value instanceof Uint8Array) {
    if (value.length !== length) throw new RangeError(`fallback returned ${value.length} bytes, expected ${length}`);
    result.set(value);
    return result;
  }
  for (let offset = 0; offset < length; offset += 4) {
    if (offset > 0) value = fallback(length);
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError('fallback must return a Uint8Array or a finite uint32 number');
    const word = value >>> 0;
    for (let k = 0; k < 4 && offset + k < length; k += 1) result[offset + k] = (word >>> (k * 8)) & 0xff;
  }
  return result;
}

/** @param {unknown} fallback */
function validateFallback(fallback) {
  if (fallback !== undefined && fallback !== null && typeof fallback !== 'function') throw new TypeError('fallback must be a function');
}

/**
 * @param {number} length
 * @param {{ fallback?: ((len: number) => Uint8Array | number) | null }} [options]
 * @returns {Uint8Array}
 */
export function randomBytes(length, { fallback } = {}) {
  validateRandomLength(length);
  validateFallback(fallback);
  const crypto = tryGetCrypto();
  if (!crypto) {
    if (typeof fallback === 'function') return bytesFromFallback(fallback, length);
    throw new Error(UNAVAILABLE_MESSAGE);
  }
  const result = new Uint8Array(length);
  for (let offset = 0; offset < length; offset += 65536) crypto.getRandomValues(result.subarray(offset, Math.min(offset + 65536, length)));
  return result;
}

/**
 * @param {number} [byteLength]
 * @param {{ fallback?: ((len: number) => Uint8Array | number) | null }} [options]
 * @returns {string}
 */
export function randomHex(byteLength = 16, { fallback } = {}) { return toHex(randomBytes(byteLength, { fallback })); }

/**
 * @param {{ fallback?: ((len: number) => Uint8Array | number) | null }} [options]
 * @returns {number}
 */
export function randomUint32({ fallback } = {}) {
  validateFallback(fallback);
  const crypto = tryGetCrypto();
  if (crypto) { crypto.getRandomValues(randomUint32Scratch); return randomUint32Scratch[0]; }
  if (typeof fallback !== 'function') throw new Error(UNAVAILABLE_MESSAGE);
  const b = bytesFromFallback(fallback, 4);
  return (b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)) >>> 0;
}

/**
 * @param {number} [length]
 * @param {{ fallback?: ((len: number) => Uint8Array | number) | null }} [options]
 * @returns {string}
 */
export function randomId(length = 16, { fallback } = {}) {
  validateRandomLength(length);
  if (length === 0) return '';
  return toBase64Url(randomBytes(Math.ceil(length * 3 / 4), { fallback })).slice(0, length);
}

/** @param {Uint8Array} bytes @returns {string} */
export function toHex(bytes) {
  let result = '';
  for (const byte of bytes) result += HEX[byte >>> 4] + HEX[byte & 15];
  return result;
}

/** @param {string} hex @returns {Uint8Array} */
export function fromHex(hex) {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) throw new RangeError('Invalid hex string');
  const result = new Uint8Array(hex.length / 2);
  for (let i = 0; i < result.length; i += 1) result[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return result;
}

/** @param {Uint8Array} bytes @returns {string} */
export function toBase64Url(bytes) {
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const hasB = i + 1 < bytes.length;
    const hasC = i + 2 < bytes.length;
    const b = hasB ? bytes[i + 1] : 0;
    const c = hasC ? bytes[i + 2] : 0;
    result += BASE64URL[a >>> 2] + BASE64URL[((a & 3) << 4) | (b >>> 4)];
    if (hasB) result += BASE64URL[((b & 15) << 2) | (c >>> 6)];
    if (hasC) result += BASE64URL[c & 63];
  }
  return result;
}

/** @param {string} value @returns {Uint8Array} */
export function fromBase64Url(value) {
  if (value.length % 4 === 1) throw new RangeError('Invalid base64url length');
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= BASE64URL_VALUES.length || BASE64URL_VALUES[code] < 0) throw new RangeError('Invalid base64url character');
  }
  const result = new Uint8Array(Math.floor(value.length * 6 / 8));
  let out = 0;
  for (let i = 0; i < value.length; i += 4) {
    const remain = value.length - i;
    const a = BASE64URL_VALUES[value.charCodeAt(i)];
    const b = BASE64URL_VALUES[value.charCodeAt(i + 1)];
    const c = remain > 2 ? BASE64URL_VALUES[value.charCodeAt(i + 2)] : 0;
    const d = remain > 3 ? BASE64URL_VALUES[value.charCodeAt(i + 3)] : 0;
    result[out++] = (a << 2) | (b >>> 4);
    if (remain > 2) result[out++] = ((b & 15) << 4) | (c >>> 2);
    if (remain > 3) result[out++] = ((c & 3) << 6) | d;
  }
  return result;
}

/** @param {Uint8Array} a @param {Uint8Array} b @returns {boolean} */
export function equalBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Constant-time equality comparison for Uint8Array buffers (safe for MACs, digests, and tokens).
 * @param {Uint8Array} a
 * @param {Uint8Array} b
 * @returns {boolean}
 */
export function timingSafeEqual(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array)) throw new TypeError('Expected Uint8Array');
  let diff = a.length ^ b.length;
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (i < a.length ? a[i] : 0) ^ (i < b.length ? b[i] : 0);
  }
  return diff === 0;
}

/** @param {...Uint8Array} chunks @returns {Uint8Array} */
export function concatBytes(...chunks) {
  let length = 0;
  for (const chunk of chunks) length += chunk.length;
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
  return result;
}

/** @param {number} value @param {Uint8Array} dst @param {number} [offset] @returns {number} */
export function writeVarUint(value, dst, offset = 0) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Varuint must be a safe non-negative integer');
  if (!Number.isInteger(offset) || offset < 0 || offset > dst.length) throw new RangeError('Invalid destination offset');
  let count = 1;
  for (let rest = value; rest >= 128; rest = Math.floor(rest / 128)) count += 1;
  if (dst.length - offset < count) throw new RangeError('Destination buffer is too small');
  let rest = value;
  for (let i = 0; i < count; i += 1) {
    const byte = rest % 128;
    rest = Math.floor(rest / 128);
    dst[offset + i] = byte | (rest > 0 ? 0x80 : 0);
  }
  return count;
}

/** @param {Uint8Array} src @param {number} [offset] @returns {{ value: number, bytesRead: number }} */
export function readVarUint(src, offset = 0) {
  if (!Number.isInteger(offset) || offset < 0 || offset > src.length) throw new RangeError('Invalid source offset');
  let value = 0;
  let factor = 1;
  for (let i = offset; i < src.length; i += 1) {
    if (i - offset >= 8) throw new RangeError('Varuint exceeds safe integer');
    const byte = src[i];
    const digit = byte & 0x7f;
    if (digit > 0 && factor > (Number.MAX_SAFE_INTEGER - value) / digit) throw new RangeError('Varuint exceeds Number.MAX_SAFE_INTEGER');
    value += digit * factor;
    if ((byte & 0x80) === 0) return { value, bytesRead: i - offset + 1 };
    if (i === src.length - 1) throw new RangeError('Truncated varuint');
    factor *= 128;
  }
  throw new RangeError('Truncated varuint');
}

export class ByteWriter {
  /** @param {number | Uint8Array} [initialCapacityOrBuffer] @param {{ growable?: boolean }} [options] */
  constructor(initialCapacityOrBuffer = 64, { growable = true } = {}) {
    if (initialCapacityOrBuffer instanceof Uint8Array) {
      this._buffer = initialCapacityOrBuffer;
      this._growable = growable;
    } else {
      if (!Number.isInteger(initialCapacityOrBuffer) || initialCapacityOrBuffer < 0) throw new RangeError('Invalid initial capacity');
      this._buffer = new Uint8Array(initialCapacityOrBuffer);
      this._growable = growable;
    }
    this._offset = 0;
    this._view = new DataView(this._buffer.buffer, this._buffer.byteOffset, this._buffer.byteLength);
  }
  /** @param {number} count */
  _ensure(count) {
    if (count <= this._buffer.length - this._offset) return;
    if (!this._growable) throw new RangeError('ByteWriter capacity exceeded');
    let capacity = Math.max(1, this._buffer.length);
    while (capacity - this._offset < count) capacity *= 2;
    const next = new Uint8Array(capacity);
    next.set(this._buffer.subarray(0, this._offset));
    this._buffer = next;
    this._view = new DataView(next.buffer, next.byteOffset, next.byteLength);
  }
  /** @param {number} value @returns {this} */
  writeU8(value) { this._ensure(1); this._buffer[this._offset++] = value & 0xff; return this; }
  /** @param {number} value @returns {this} */
  writeU16LE(value) { this._ensure(2); this._view.setUint16(this._offset, value, true); this._offset += 2; return this; }
  /** @param {number} value @returns {this} */
  writeU32LE(value) { this._ensure(4); this._view.setUint32(this._offset, value, true); this._offset += 4; return this; }
  /** @param {number} value @returns {this} */
  writeI32LE(value) { this._ensure(4); this._view.setInt32(this._offset, value, true); this._offset += 4; return this; }
  /** @param {number} value @returns {this} */
  writeF64LE(value) { this._ensure(8); this._view.setFloat64(this._offset, value, true); this._offset += 8; return this; }
  /** @param {number} value @returns {this} */
  writeVarUint(value) {
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Varuint must be a safe non-negative integer');
    let count = 1;
    for (let rest = value; rest >= 128; rest = Math.floor(rest / 128)) count += 1;
    this._ensure(count);
    let rest = value;
    for (let i = 0; i < count; i += 1) {
      const byte = rest % 128;
      rest = Math.floor(rest / 128);
      this._buffer[this._offset++] = byte | (rest > 0 ? 0x80 : 0);
    }
    return this;
  }
  /** @param {Uint8Array} bytes @returns {this} */
  writeBytes(bytes) { this._ensure(bytes.length); this._buffer.set(bytes, this._offset); this._offset += bytes.length; return this; }
  /** @param {string} str @returns {this} */
  writeUtf8(str) { const bytes = textEncoder.encode(str); return this.writeVarUint(bytes.length).writeBytes(bytes); }
  /** @returns {Uint8Array} */
  toUint8Array() { return this._buffer.slice(0, this._offset); }
  /** @returns {Uint8Array} */
  view() { return this._buffer.subarray(0, this._offset); }
  /** @returns {this} */
  reset() { this._offset = 0; return this; }
  /** @returns {number} */
  get length() { return this._offset; }
}

export class ByteReader {
  /** @param {Uint8Array} bytes @param {number} [offset] @param {number} [length] */
  constructor(bytes, offset = 0, length = bytes.length - offset) {
    if (!Number.isInteger(offset) || !Number.isInteger(length) || offset < 0 || length < 0 || offset > bytes.length || length > bytes.length - offset) throw new RangeError('Invalid reader bounds');
    this._bytes = bytes; this._start = offset; this._offset = 0; this._length = length;
    this._view = new DataView(bytes.buffer, bytes.byteOffset + offset, length);
  }
  /** @param {number} count */
  _check(count) { if (!Number.isInteger(count) || count < 0 || count > this.remaining) throw new RangeError('Read exceeds available bytes'); }
  /** @returns {number} */
  readU8() { this._check(1); return this._bytes[this._start + this._offset++]; }
  /** @returns {number} */
  readU16LE() { this._check(2); const v = this._view.getUint16(this._offset, true); this._offset += 2; return v; }
  /** @returns {number} */
  readU32LE() { this._check(4); const v = this._view.getUint32(this._offset, true); this._offset += 4; return v; }
  /** @returns {number} */
  readI32LE() { this._check(4); const v = this._view.getInt32(this._offset, true); this._offset += 4; return v; }
  /** @returns {number} */
  readF64LE() { this._check(8); const v = this._view.getFloat64(this._offset, true); this._offset += 8; return v; }
  /** @returns {number} */
  readVarUint() {
    const absStart = this._start + this._offset;
    const end = this._start + this._length;
    let value = 0;
    let factor = 1;
    for (let i = absStart; i < end; i += 1) {
      if (i - absStart >= 8) throw new RangeError('Varuint exceeds safe integer');
      const byte = this._bytes[i];
      const digit = byte & 0x7f;
      if (digit > 0 && factor > (Number.MAX_SAFE_INTEGER - value) / digit) throw new RangeError('Varuint exceeds Number.MAX_SAFE_INTEGER');
      value += digit * factor;
      if ((byte & 0x80) === 0) {
        this._offset += i - absStart + 1;
        return value;
      }
      if (i === end - 1) throw new RangeError('Truncated varuint');
      factor *= 128;
    }
    throw new RangeError('Truncated varuint');
  }
  /** @param {number} len @returns {Uint8Array} */
  readBytesView(len) { this._check(len); const value = this._bytes.subarray(this._start + this._offset, this._start + this._offset + len); this._offset += len; return value; }
  /** @param {number} len @returns {Uint8Array} */
  readBytes(len) { return this.readBytesView(len).slice(); }
  /** @returns {string} */
  readUtf8() { return textDecoder.decode(this.readBytesView(this.readVarUint())); }
  /** @param {number} len @returns {this} */
  skip(len) { this._check(len); this._offset += len; return this; }
  /** @returns {number} */
  get offset() { return this._offset; }
  /** @returns {number} */
  get remaining() { return this._length - this._offset; }
}
