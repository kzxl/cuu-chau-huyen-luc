// @ts-check
import { toHex } from './bytes.js';

const FNV32_OFFSET = 0x811c9dc5;
const FNV32_PRIME = 0x01000193;
const FNV64_OFFSET = 0xcbf29ce484222325n;
const FNV64_PRIME = 0x100000001b3n;
const FNV64_MASK = 0xffffffffffffffffn;
const textEncoder = new TextEncoder();
const BYTE_BIGINT = Array.from({ length: 256 }, (_, i) => BigInt(i));

/** @type {Uint32Array} */
const CRC32_T0 = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) value = (value & 1) !== 0 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
    table[i] = value >>> 0;
  }
  return table;
})();
/** @type {Uint32Array} */
const CRC32_T1 = new Uint32Array(256);
/** @type {Uint32Array} */
const CRC32_T2 = new Uint32Array(256);
/** @type {Uint32Array} */
const CRC32_T3 = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  CRC32_T1[i] = (CRC32_T0[CRC32_T0[i] & 0xff] ^ (CRC32_T0[i] >>> 8)) >>> 0;
  CRC32_T2[i] = (CRC32_T0[CRC32_T1[i] & 0xff] ^ (CRC32_T1[i] >>> 8)) >>> 0;
  CRC32_T3[i] = (CRC32_T0[CRC32_T2[i] & 0xff] ^ (CRC32_T2[i] >>> 8)) >>> 0;
}
export const CRC32_TABLE = CRC32_T0;

/** @typedef {Uint8Array | ArrayBuffer | ArrayBufferView | string} HashBytesInput */
/** @param {Exclude<HashBytesInput, string>} input @returns {Uint8Array} */
function asBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  throw new TypeError('Expected a string, ArrayBuffer, or ArrayBufferView');
}

/** @param {number} crc @param {number} byte @returns {number} */
function updateCrcByte(crc, byte) { return (CRC32_T0[(crc ^ byte) & 0xff] ^ (crc >>> 8)) >>> 0; }

/** @param {number} crc @param {Uint8Array} bytes @param {number} start @returns {number} */
function updateCrcBytes(crc, bytes, start = 0) {
  let i = start;
  const len = bytes.length;
  while (i + 3 < len) {
    const word = (bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)) >>> 0;
    const value = (crc ^ word) >>> 0;
    crc = (CRC32_T3[value & 0xff] ^ CRC32_T2[(value >>> 8) & 0xff] ^ CRC32_T1[(value >>> 16) & 0xff] ^ CRC32_T0[value >>> 24]) >>> 0;
    i += 4;
  }
  while (i < len) crc = updateCrcByte(crc, bytes[i++]);
  return crc;
}

/**
 * Updates a finalized/public IEEE CRC-32 value. Start with 0; chunks can be
 * passed successively and the result equals crc32(concatenated chunks).
 * @param {number} crc @param {HashBytesInput} input @returns {number}
 */
export function updateCrc32(crc, input) {
  let state = ((crc >>> 0) ^ 0xffffffff) >>> 0;
  if (typeof input === 'string') {
    const len = input.length;
    let i = 0;
    // Single-pass ASCII Slicing-by-4 loop; falls back to UTF-8 only from first non-ASCII code unit.
    while (i + 3 < len) {
      const c0 = input.charCodeAt(i);
      const c1 = input.charCodeAt(i + 1);
      const c2 = input.charCodeAt(i + 2);
      const c3 = input.charCodeAt(i + 3);
      if ((c0 | c1 | c2 | c3) >= 0x80) break;
      const value = (state ^ (c0 | (c1 << 8) | (c2 << 16) | (c3 << 24))) >>> 0;
      state = (CRC32_T3[value & 0xff] ^ CRC32_T2[(value >>> 8) & 0xff] ^ CRC32_T1[(value >>> 16) & 0xff] ^ CRC32_T0[value >>> 24]) >>> 0;
      i += 4;
    }
    while (i < len) {
      const code = input.charCodeAt(i);
      if (code >= 0x80) {
        const rest = textEncoder.encode(input.slice(i));
        state = updateCrcBytes(state, rest);
        return (state ^ 0xffffffff) >>> 0;
      }
      state = updateCrcByte(state, code);
      i += 1;
    }
    return (state ^ 0xffffffff) >>> 0;
  }
  const bytes = asBytes(input);
  state = updateCrcBytes(state, bytes);
  return (state ^ 0xffffffff) >>> 0;
}

/** @param {HashBytesInput} input @returns {number} */
export function crc32(input) { return updateCrc32(0, input) >>> 0; }
/** @param {HashBytesInput} input @returns {string} */
export function crc32Hex(input) { return crc32(input).toString(16).padStart(8, '0'); }
export function createCrc32() {
  let value = 0;
  return {
    /** @param {HashBytesInput} input */
    update(input) { value = updateCrc32(value, input); return this; },
    digest() { return value >>> 0; },
    digestHex() { return value.toString(16).padStart(8, '0'); },
    reset() { value = 0; return this; },
  };
}

/** @param {number} hash @param {string} str @returns {number} */
function fnv32UpdateStr(hash, str) {
  const len = str.length;
  for (let i = 0; i < len; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 0x80) {
      const rest = textEncoder.encode(str.slice(i));
      for (let j = 0; j < rest.length; j += 1) {
        hash = Math.imul(hash ^ rest[j], FNV32_PRIME);
      }
      return hash;
    }
    hash = Math.imul(hash ^ code, FNV32_PRIME);
  }
  return hash;
}

/** @param {bigint} hash @param {string} str @returns {bigint} */
function fnv64UpdateStr(hash, str) {
  const len = str.length;
  for (let i = 0; i < len; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 0x80) {
      const rest = textEncoder.encode(str.slice(i));
      for (let j = 0; j < rest.length; j += 1) {
        hash = ((hash ^ BYTE_BIGINT[rest[j]]) * FNV64_PRIME) & FNV64_MASK;
      }
      return hash;
    }
    hash = ((hash ^ BYTE_BIGINT[code]) * FNV64_PRIME) & FNV64_MASK;
  }
  return hash;
}

/** @param {Uint8Array | string} input @returns {number} */
export function fnv1a32(input) {
  let hash = FNV32_OFFSET;
  if (typeof input === 'string') {
    hash = fnv32UpdateStr(hash, input);
  } else {
    for (let i = 0; i < input.length; i += 1) {
      hash = Math.imul(hash ^ input[i], FNV32_PRIME);
    }
  }
  return hash >>> 0;
}

/** @param {Uint8Array | string} input @returns {bigint} */
export function fnv1a64(input) {
  let hash = FNV64_OFFSET;
  if (typeof input === 'string') {
    hash = fnv64UpdateStr(hash, input);
  } else {
    for (let i = 0; i < input.length; i += 1) {
      hash = ((hash ^ BYTE_BIGINT[input[i]]) * FNV64_PRIME) & FNV64_MASK;
    }
  }
  return hash;
}

/** @param {Uint8Array | string} input @returns {string} */
export function fnv1a64Hex(input) {
  return fnv1a64(input).toString(16).padStart(16, '0');
}

/** @param {unknown} value @returns {string} */
export function stableStringify(value) {
  const ancestors = new Set();
  /** @param {unknown} current @param {boolean} inArray @returns {string | undefined} */
  function serialize(current, inArray = false) {
    if (current === null) return 'null';
    if (typeof current === 'string' || typeof current === 'boolean') return JSON.stringify(current);
    if (typeof current === 'number') return Number.isFinite(current) ? JSON.stringify(Object.is(current, -0) ? 0 : current) : 'null';
    if (typeof current === 'bigint') return JSON.stringify(`__bigint__:${current.toString(10)}`);
    if (typeof current === 'undefined' || typeof current === 'function' || typeof current === 'symbol') return inArray ? 'null' : undefined;
    if (ancestors.has(current)) throw new TypeError('Converting circular structure to canonical JSON');
    ancestors.add(current);
    try {
      if (Array.isArray(current)) return `[${current.map((item) => serialize(item, true) ?? 'null').join(',')}]`;
      const object = /** @type {Record<string, unknown>} */ (current);
      const keys = Object.keys(object).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
      const fields = [];
      for (const key of keys) {
        const encoded = serialize(object[key]);
        if (encoded !== undefined) fields.push(`${JSON.stringify(key)}:${encoded}`);
      }
      return `{${fields.join(',')}}`;
    } finally { ancestors.delete(current); }
  }
  return serialize(value, true) ?? 'null';
}

const B_LBRACE = 123;
const B_RBRACE = 125;
const B_LBRACKET = 91;
const B_RBRACKET = 93;
const B_COMMA = 44;
const B_COLON = 58;

/** @param {unknown} value @param {(b: number) => void} writeByte @param {(s: string) => void} writeStr */
function streamCanonical(value, writeByte, writeStr) {
  const ancestors = new Set();
  /** @param {unknown} current @param {boolean} inArray */
  function visit(current, inArray) {
    if (current === null) { writeStr('null'); return; }
    const t = typeof current;
    if (t === 'string' || t === 'boolean') { writeStr(JSON.stringify(current)); return; }
    if (t === 'number') {
      const n = /** @type {number} */ (current);
      writeStr(Number.isFinite(n) ? JSON.stringify(Object.is(n, -0) ? 0 : n) : 'null');
      return;
    }
    if (t === 'bigint') { writeStr(`"__bigint__:${/** @type {bigint} */ (current).toString(10)}"`); return; }
    if (t === 'undefined' || t === 'function' || t === 'symbol') { if (inArray) writeStr('null'); return; }
    if (ancestors.has(current)) throw new TypeError('Converting circular structure to canonical JSON');
    ancestors.add(current);
    try {
      if (Array.isArray(current)) {
        writeByte(B_LBRACKET);
        for (let i = 0; i < current.length; i += 1) {
          if (i > 0) writeByte(B_COMMA);
          visit(current[i], true);
        }
        writeByte(B_RBRACKET);
        return;
      }
      const object = /** @type {Record<string, unknown>} */ (current);
      const keys = Object.keys(object).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
      writeByte(B_LBRACE);
      let wrote = false;
      for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        const v = object[key];
        const vt = typeof v;
        if (vt === 'undefined' || vt === 'function' || vt === 'symbol') continue;
        if (wrote) writeByte(B_COMMA);
        wrote = true;
        writeStr(JSON.stringify(key));
        writeByte(B_COLON);
        visit(v, false);
      }
      writeByte(B_RBRACE);
    } finally { ancestors.delete(current); }
  }
  visit(value, true);
}

/** @param {unknown} value @returns {string} */
export function hashCanonical(value) {
  let hash = FNV64_OFFSET;
  streamCanonical(
    value,
    (b) => { hash = ((hash ^ BYTE_BIGINT[b]) * FNV64_PRIME) & FNV64_MASK; },
    (s) => { hash = fnv64UpdateStr(hash, s); },
  );
  return hash.toString(16).padStart(16, '0');
}

export function createFnv1a32() {
  let hash = FNV32_OFFSET;
  return {
    /** @param {Uint8Array | string} input */
    update(input) {
      if (typeof input === 'string') {
        hash = fnv32UpdateStr(hash, input);
      } else {
        for (let i = 0; i < input.length; i += 1) {
          hash = Math.imul(hash ^ input[i], FNV32_PRIME);
        }
      }
      return this;
    },
    digest() { return hash >>> 0; },
    digestHex() { return (hash >>> 0).toString(16).padStart(8, '0'); },
    reset() { hash = FNV32_OFFSET; return this; },
  };
}

export function createFnv1a64() {
  let hash = FNV64_OFFSET;
  return {
    /** @param {Uint8Array | string} input */
    update(input) {
      if (typeof input === 'string') {
        hash = fnv64UpdateStr(hash, input);
      } else {
        for (let i = 0; i < input.length; i += 1) {
          hash = ((hash ^ BYTE_BIGINT[input[i]]) * FNV64_PRIME) & FNV64_MASK;
        }
      }
      return this;
    },
    digest() { return hash; },
    digestHex() { return hash.toString(16).padStart(16, '0'); },
    reset() { hash = FNV64_OFFSET; return this; },
  };
}

/** @param {unknown} value @returns {number} */
export function hashCanonical32(value) {
  let hash = FNV32_OFFSET;
  streamCanonical(
    value,
    (b) => { hash = Math.imul(hash ^ b, FNV32_PRIME); },
    (s) => { hash = fnv32UpdateStr(hash, s); },
  );
  return hash >>> 0;
}

/**
 * Computes a SHA-256 digest using Web Crypto (`globalThis.crypto.subtle`).
 * @param {HashBytesInput} input
 * @returns {Promise<Uint8Array>}
 */
export async function sha256(input) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof subtle.digest !== 'function') {
    throw new Error('Web Crypto subtle.digest is unavailable');
  }
  const bytes = typeof input === 'string' ? textEncoder.encode(input) : asBytes(input);
  const owned = new Uint8Array(bytes.byteLength);
  owned.set(bytes);
  return new Uint8Array(await subtle.digest('SHA-256', owned));
}

/**
 * Computes a lowercase hex SHA-256 digest using Web Crypto (`globalThis.crypto.subtle`).
 * @param {HashBytesInput} input
 * @returns {Promise<string>}
 */
export async function sha256Hex(input) {
  return toHex(await sha256(input));
}
