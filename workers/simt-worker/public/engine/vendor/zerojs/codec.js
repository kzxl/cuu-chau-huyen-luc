// @ts-check
import { ByteReader, ByteWriter } from './bytes.js';
import { crc32 } from './hash.js';
import { ZeroError } from './result.js';

const MAGIC_A = 0x5a;
const MAGIC_B = 0x43;
const VERSION = 1;

export const BINARY_ENVELOPE_HEADER_SIZE = 18;
export const BINARY_ENVELOPE_FLAG_GZIP = 1;
const textEncoder = new TextEncoder();

/** @typedef {Uint8Array | ArrayBuffer | ArrayBufferView | string} BinaryInput */
/** @param {BinaryInput} input @returns {Uint8Array} */
function toBytes(input) {
  if (typeof input === 'string') return textEncoder.encode(input);
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  throw new ZeroError('codec.corrupt', 'Expected string or binary input');
}

/** @param {string | Uint8Array} magic @returns {Uint8Array} */
function magicBytes(magic) {
  if (typeof magic !== 'string' && !(magic instanceof Uint8Array)) throw new ZeroError('codec.corrupt', 'Magic must be a string or Uint8Array');
  const bytes = typeof magic === 'string' ? textEncoder.encode(magic) : magic;
  if (bytes.length !== 4) throw new ZeroError('codec.corrupt', 'Magic must contain exactly 4 bytes');
  return bytes;
}

/** @param {Uint8Array} input @returns {Promise<Uint8Array>} */
export async function gzipBytes(input) {
  if (!(input instanceof Uint8Array)) throw new ZeroError('codec.corrupt', 'Expected Uint8Array input');
  try {
    const stream = new Blob([input]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch (error) { throw new ZeroError('codec.corrupt', 'Gzip compression failed', error); }
}

/** @param {Uint8Array} input @param {{ maxBytes?: number }} [options] @returns {Promise<Uint8Array>} */
export async function gunzipBytes(input, { maxBytes = 16 * 1024 * 1024 } = {}) {
  if (!(input instanceof Uint8Array)) throw new ZeroError('codec.corrupt', 'Expected Uint8Array input');
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new ZeroError('codec.limit', 'Invalid decompressed byte limit');
  let reader;
  const chunks = [];
  let total = 0;
  try {
    reader = new Blob([input]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new ZeroError('codec.limit', 'Decompressed data exceeds maxBytes');
      }
      chunks.push(value);
    }
    const output = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.byteLength; }
    return output;
  } catch (error) {
    if (error instanceof ZeroError) throw error;
    if (reader) await reader.cancel().catch(() => {});
    throw new ZeroError('codec.corrupt', 'Invalid gzip data', error);
  } finally {
    if (reader) { try { reader.releaseLock(); } catch {} }
  }
}

/** @param {BinaryInput} input @param {string | Uint8Array} magic @returns {boolean} */
export function isBinaryEnvelope(input, magic) {
  let bytes;
  try { bytes = toBytes(input); } catch { return false; }
  let expected;
  try { expected = magicBytes(magic); } catch { return false; }
  return bytes.length >= BINARY_ENVELOPE_HEADER_SIZE && expected.every((byte, index) => bytes[index] === byte);
}

/** @param {BinaryInput} payload @param {{ magic: string | Uint8Array, version?: number, schemaVersion?: number, compress?: boolean, minCompressBytes?: number }} options @returns {Promise<Uint8Array>} */
export async function encodeBinaryEnvelope(payload, { magic, version = 1, schemaVersion = 1, compress = true, minCompressBytes = 256 }) {
  const raw = toBytes(payload);
  const signature = magicBytes(magic);
  if (!Number.isInteger(version) || version < 1 || version > 255 || !Number.isInteger(schemaVersion) || schemaVersion < 0 || schemaVersion > 0xffff) throw new ZeroError('codec.corrupt', 'Invalid envelope version');
  if (typeof compress !== 'boolean' || !Number.isSafeInteger(minCompressBytes) || minCompressBytes < 0) throw new ZeroError('codec.corrupt', 'Invalid compression options');
  if (raw.byteLength > 0xffffffff) throw new ZeroError('codec.limit', 'Payload exceeds envelope length limit');
  let body = raw;
  let flags = 0;
  if (compress && raw.byteLength >= minCompressBytes) {
    const gz = await gzipBytes(raw);
    if (gz.byteLength < raw.byteLength) { body = gz; flags = BINARY_ENVELOPE_FLAG_GZIP; }
  }
  const output = new Uint8Array(BINARY_ENVELOPE_HEADER_SIZE + body.byteLength);
  output.set(signature, 0);
  const view = new DataView(output.buffer);
  view.setUint8(4, version);
  view.setUint8(5, flags);
  view.setUint16(6, schemaVersion, true);
  view.setUint32(8, raw.byteLength, true);
  view.setUint32(12, crc32(raw), true);
  view.setUint16(16, 0, true);
  output.set(body, BINARY_ENVELOPE_HEADER_SIZE);
  return output;
}

/** @param {BinaryInput} input @param {{ magic: string | Uint8Array, maxVersion?: number, maxRawBytes?: number }} options */
export async function decodeBinaryEnvelope(input, { magic, maxVersion = 1, maxRawBytes = 8 * 1024 * 1024 }) {
  const bytes = toBytes(input);
  const signature = magicBytes(magic);
  if (!Number.isInteger(maxVersion) || maxVersion < 1 || maxVersion > 255 || !Number.isSafeInteger(maxRawBytes) || maxRawBytes < 0) throw new ZeroError('codec.limit', 'Invalid envelope limits');
  if (bytes.length < BINARY_ENVELOPE_HEADER_SIZE) throw new ZeroError('codec.corrupt', 'Truncated binary envelope header');
  for (let i = 0; i < 4; i += 1) if (bytes[i] !== signature[i]) throw new ZeroError('codec.corrupt', 'Binary envelope magic mismatch');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint8(4);
  const flags = view.getUint8(5);
  const schemaVersion = view.getUint16(6, true);
  const rawLength = view.getUint32(8, true);
  const expectedCrc = view.getUint32(12, true);
  if (version < 1 || version > maxVersion) throw new ZeroError('codec.corrupt', 'Unsupported binary envelope version');
  if ((flags & ~BINARY_ENVELOPE_FLAG_GZIP) !== 0 || view.getUint16(16, true) !== 0) throw new ZeroError('codec.corrupt', 'Invalid binary envelope flags or reserved field');
  if (rawLength > maxRawBytes) throw new ZeroError('codec.limit', 'Binary envelope exceeds maxRawBytes');
  const body = bytes.subarray(BINARY_ENVELOPE_HEADER_SIZE);
  let raw;
  if ((flags & BINARY_ENVELOPE_FLAG_GZIP) !== 0) raw = await gunzipBytes(body, { maxBytes: Math.min(rawLength, maxRawBytes) });
  else raw = body;
  if (raw.byteLength !== rawLength) throw new ZeroError('codec.corrupt', 'Binary envelope length mismatch');
  if (crc32(raw) !== expectedCrc) throw new ZeroError('codec.corrupt', 'Binary envelope CRC mismatch');
  return { version, schemaVersion, flags, compressed: (flags & BINARY_ENVELOPE_FLAG_GZIP) !== 0, rawLength, crc32: expectedCrc, payload: raw };
}

/** @typedef {{ op: 'replace', value: unknown } | { op: 'object', set: Record<string, Patch>, del: string[] }} Patch */

/** @param {unknown} value @param {Set<unknown>} [ancestors] @returns {Uint8Array} */
export function encodeSnapshot(value) {
  const strings = [];
  const indices = new Map();
  const ancestors = new Set();
  const intern = (text) => { let index = indices.get(text); if (index === undefined) { index = strings.length; indices.set(text, index); strings.push(text); } return index; };
  const body = new ByteWriter(256);
  /** @param {unknown} item */
  const write = (item) => {
    if (item === null) body.writeU8(0);
    else if (item === undefined) body.writeU8(1);
    else if (item === false) body.writeU8(2);
    else if (item === true) body.writeU8(3);
    else if (typeof item === 'number') { if (Number.isSafeInteger(item) && item >= 0) body.writeU8(4).writeVarUint(item); else if (Number.isSafeInteger(item) && item < 0) body.writeU8(5).writeVarUint(-item); else body.writeU8(6).writeF64LE(item); }
    else if (typeof item === 'string') body.writeU8(7).writeVarUint(intern(item));
    else if (item instanceof Uint8Array) body.writeU8(8).writeVarUint(item.length).writeBytes(item);
    else if (Array.isArray(item)) {
      if (ancestors.has(item)) throw new TypeError('Circular reference in snapshot');
      ancestors.add(item);
      try { body.writeU8(9).writeVarUint(item.length); for (const child of item) write(child); }
      finally { ancestors.delete(item); }
    }
    else if (item !== null && typeof item === 'object') {
      if (ancestors.has(item)) throw new TypeError('Circular reference in snapshot');
      ancestors.add(item);
      try {
        const object = /** @type {Record<string, unknown>} */ (item);
        const keys = Object.keys(object);
        body.writeU8(10).writeVarUint(keys.length);
        for (const key of keys) { body.writeVarUint(intern(key)); write(object[key]); }
      } finally { ancestors.delete(item); }
    }
    else throw new TypeError('Unsupported snapshot value');
  };
  write(value);
  const output = new ByteWriter(256); output.writeU8(MAGIC_A).writeU8(MAGIC_B).writeU8(VERSION).writeVarUint(strings.length);
  for (const text of strings) output.writeUtf8(text);
  output.writeBytes(body.view()); return output.toUint8Array();
}

/** @param {Uint8Array} bytes @param {{ maxDepth?: number, maxStrings?: number, maxElements?: number }} [options] @returns {unknown} */
export function decodeSnapshot(bytes, { maxDepth = 64, maxStrings = 1_000_000, maxElements = 1_000_000 } = {}) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Expected Uint8Array');
  const reader = new ByteReader(bytes);
  if (reader.readU8() !== MAGIC_A || reader.readU8() !== MAGIC_B) throw new RangeError('Invalid snapshot magic');
  if (reader.readU8() !== VERSION) throw new RangeError('Unsupported snapshot version');
  const count = reader.readVarUint();
  if (count > maxStrings || count > reader.remaining) throw new RangeError('Snapshot string table exceeds limit');
  const strings = new Array(count); for (let i = 0; i < count; i += 1) strings[i] = reader.readUtf8();
  /** @param {number} depth @returns {unknown} */
  const read = (depth) => {
    if (depth > maxDepth) throw new RangeError('Snapshot exceeds maximum nesting depth');
    const tag = reader.readU8();
    if (tag === 0) return null; if (tag === 1) return undefined; if (tag === 2) return false; if (tag === 3) return true;
    if (tag === 4) return reader.readVarUint(); if (tag === 5) return -reader.readVarUint(); if (tag === 6) return reader.readF64LE();
    if (tag === 7) { const index = reader.readVarUint(); if (index >= strings.length) throw new RangeError('Invalid string reference'); return strings[index]; }
    if (tag === 8) return reader.readBytes(reader.readVarUint());
    if (tag === 9) {
      const length = reader.readVarUint();
      if (length > maxElements || length > reader.remaining) throw new RangeError('Snapshot array exceeds limit');
      const result = new Array(length);
      for (let i = 0; i < length; i += 1) result[i] = read(depth + 1);
      return result;
    }
    if (tag === 10) {
      const length = reader.readVarUint();
      if (length > maxElements || length > reader.remaining) throw new RangeError('Snapshot object exceeds limit');
      const result = {};
      for (let i = 0; i < length; i += 1) {
        const index = reader.readVarUint();
        if (index >= strings.length) throw new RangeError('Invalid key reference');
        const key = strings[index];
        const val = read(depth + 1);
        if (key === '__proto__') Object.defineProperty(result, key, { value: val, enumerable: true, writable: true, configurable: true });
        else result[key] = val;
      }
      return result;
    }
    throw new RangeError('Invalid snapshot tag');
  };
  const value = read(0); if (reader.remaining !== 0) throw new RangeError('Trailing snapshot data'); return value;
}

/** @param {unknown} a @param {unknown} b @returns {boolean} */
function equal(a, b) {
  if (Object.is(a, b)) return true;
  if (a instanceof Uint8Array && b instanceof Uint8Array) return a.length === b.length && a.every((v, i) => v === b[i]);
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => equal(v, b[i]));
  if (isObject(a) && isObject(b)) { const ak = Object.keys(a); const bk = Object.keys(b); return ak.length === bk.length && ak.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k])); }
  return false;
}
/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Uint8Array);
/** @param {unknown} prev @param {unknown} next @returns {Patch | null} */
export function diffState(prev, next) {
  if (equal(prev, next)) return null;
  if (!isObject(prev) || !isObject(next)) return { op: 'replace', value: next };
  /** @type {Record<string, Patch>} */ const set = {}; const del = [];
  for (const key of Object.keys(prev)) if (!Object.hasOwn(next, key)) del.push(key);
  for (const key of Object.keys(next)) { const patch = diffState(prev[key], next[key]); if (patch) { if (key === '__proto__') Object.defineProperty(set, key, { value: patch, enumerable: true, writable: true, configurable: true }); else set[key] = patch; } }
  return { op: 'object', set, del };
}
/** @param {unknown} base @param {unknown} patch @returns {unknown} */
export function applyPatch(base, patch) {
  if (patch === null) return base;
  if (!patch || typeof patch !== 'object') throw new TypeError('Invalid patch');
  const p = /** @type {Record<string, unknown>} */ (patch);
  if (p.op === 'replace') return p.value;
  if (p.op !== 'object' || !isObject(p.set) || !Array.isArray(p.del)) throw new TypeError('Invalid patch');
  const result = isObject(base) ? { ...base } : {};
  for (const key of p.del) { if (typeof key !== 'string') throw new TypeError('Invalid patch key'); delete result[key]; }
  for (const [key, child] of Object.entries(p.set)) {
    if (!child || typeof child !== 'object' || !Object.hasOwn(child, 'op')) throw new TypeError('Invalid patch node');
    const nextVal = applyPatch(Object.hasOwn(result, key) ? result[key] : undefined, child);
    if (key === '__proto__') Object.defineProperty(result, key, { value: nextVal, enumerable: true, writable: true, configurable: true });
    else result[key] = nextVal;
  }
  return result;
}
/** @param {Patch | null} patch @returns {Uint8Array} */
export function encodePatch(patch) { return encodeSnapshot(patch); }
/** @param {Uint8Array} bytes @returns {Patch | null} */
export function decodePatch(bytes) { return /** @type {Patch | null} */ (decodeSnapshot(bytes)); }
