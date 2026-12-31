// SIMZ save envelope: an 18-byte little-endian header followed by the (optionally gzipped) save JSON.
// Pure ES2022 Web runtime: TextEncoder, DataView, CompressionStream; no Node built-ins.
//
// Header layout:
//   [0..3]   "SIMZ" magic
//   [4]      envelope version (u8)
//   [5]      flags (u8, bit 0 = gzip)
//   [6..7]   save schema version (u16)
//   [8..11]  raw JSON byte length (u32)
//   [12..15] CRC-32 (IEEE) of the raw JSON bytes (u32)
//   [16..17] reserved (u16, 0)
//   [18..]   payload

import { CURRENT_SAVE_SCHEMA } from './code-migrate.js';

export { CURRENT_SAVE_SCHEMA };

export const SIMZ_MAGIC = new Uint8Array([0x53, 0x49, 0x4d, 0x5a]);
export const SIMZ_VERSION = 1;
export const SIMZ_FLAG_GZIP = 1;
export const SIMZ_HEADER_SIZE = 18;
export const MAX_SIMZ_RAW_BYTES = 8 * 1024 * 1024;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  return null;
}

function corrupt(message) {
  const err = new Error(message);
  err.code = 'save.corrupt';
  return err;
}

/** CRC-32 (IEEE 802.3). Strings are hashed as UTF-8. Returns an unsigned 32-bit integer. */
export function crc32(input) {
  const bytes = typeof input === 'string' ? encoder.encode(input) : toBytes(input);
  if (!bytes) throw new TypeError('crc32 expects a string, Uint8Array, or ArrayBuffer.');
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function isSimzBytes(input) {
  const bytes = toBytes(input);
  if (!bytes || bytes.byteLength < 4) return false;
  for (let i = 0; i < 4; i += 1) {
    if (bytes[i] !== SIMZ_MAGIC[i]) return false;
  }
  return true;
}

async function pipeBytes(bytes, transform) {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function decompressBounded(bytes, maxBytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = toBytes(value);
      if (!chunk || chunk.byteLength === 0) continue;
      total += chunk.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw corrupt(`SIMZ gzip payload exceeds allowed size (${maxBytes} bytes).`);
      }
      chunks.push(chunk);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function encodeSimz(stateOrJson, { compress = true, schemaVersion = CURRENT_SAVE_SCHEMA } = {}) {
  const jsonText = typeof stateOrJson === 'string' ? stateOrJson : JSON.stringify(stateOrJson);
  const rawBytes = encoder.encode(jsonText);
  const rawLen = rawBytes.length;
  const checksum = crc32(rawBytes);

  let payload = rawBytes;
  let flags = 0;
  if (compress && typeof CompressionStream === 'function') {
    payload = await pipeBytes(rawBytes, new CompressionStream('gzip'));
    flags = SIMZ_FLAG_GZIP;
  }

  const out = new Uint8Array(SIMZ_HEADER_SIZE + payload.length);
  out.set(SIMZ_MAGIC, 0);
  const view = new DataView(out.buffer);
  view.setUint8(4, SIMZ_VERSION);
  view.setUint8(5, flags);
  view.setUint16(6, Math.max(0, Math.min(0xffff, Math.trunc(Number(schemaVersion) || 0))), true);
  view.setUint32(8, rawLen, true);
  view.setUint32(12, checksum, true);
  view.setUint16(16, 0, true);
  out.set(payload, SIMZ_HEADER_SIZE);
  return out;
}

export async function decodeSimz(input, { maxRawBytes = MAX_SIMZ_RAW_BYTES } = {}) {
  const limit = Math.max(1, Math.trunc(Number(maxRawBytes) || MAX_SIMZ_RAW_BYTES));
  if (isSimzBytes(input)) {
    const bytes = toBytes(input);
    if (bytes.byteLength < SIMZ_HEADER_SIZE) {
      throw corrupt(`SIMZ save is truncated: ${bytes.byteLength} bytes, header needs ${SIMZ_HEADER_SIZE}.`);
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const version = view.getUint8(4);
    if (version !== SIMZ_VERSION) {
      throw corrupt(`Unsupported SIMZ envelope version ${version} (expected ${SIMZ_VERSION}).`);
    }
    const flags = view.getUint8(5);
    const schemaVersion = view.getUint16(6, true);
    const rawLen = view.getUint32(8, true);
    if (rawLen > limit) {
      throw corrupt(`SIMZ raw length ${rawLen} exceeds maximum ${limit} bytes.`);
    }
    const expectedCrc = view.getUint32(12, true);
    const payload = bytes.subarray(SIMZ_HEADER_SIZE);
    const compressed = (flags & SIMZ_FLAG_GZIP) !== 0;

    let rawBytes;
    if (compressed) {
      if (typeof DecompressionStream !== 'function') {
        throw corrupt('SIMZ save is gzip-compressed but DecompressionStream is unavailable in this runtime.');
      }
      try {
        rawBytes = await decompressBounded(payload, Math.min(rawLen, limit));
      } catch (err) {
        if (err?.code === 'save.corrupt') throw err;
        throw corrupt(`SIMZ gzip payload could not be decompressed: ${err?.message || err}`);
      }
    } else {
      if (payload.byteLength > limit) {
        throw corrupt(`SIMZ uncompressed payload length ${payload.byteLength} exceeds maximum ${limit} bytes.`);
      }
      rawBytes = payload;
    }

    if (rawBytes.length !== rawLen) {
      throw corrupt(`SIMZ length mismatch: header says ${rawLen} bytes, payload has ${rawBytes.length}.`);
    }
    const actualCrc = crc32(rawBytes);
    if (actualCrc !== expectedCrc) {
      throw corrupt(`SIMZ checksum mismatch: expected ${expectedCrc.toString(16)}, got ${actualCrc.toString(16)}.`);
    }

    const jsonText = decoder.decode(rawBytes);
    const state = JSON.parse(jsonText);
    return { format: 'simz', schemaVersion, crc32: expectedCrc, compressed, jsonText, state };
  }

  if (typeof input === 'string') {
    const state = JSON.parse(input);
    return {
      format: 'json',
      schemaVersion: Number(state?.meta?.saveSchema || 1),
      crc32: crc32(input),
      compressed: false,
      jsonText: input,
      state
    };
  }

  if (input && typeof input === 'object' && !toBytes(input)) {
    const jsonText = JSON.stringify(input);
    return {
      format: 'json',
      schemaVersion: Number(input?.meta?.saveSchema || 1),
      crc32: crc32(jsonText),
      compressed: false,
      jsonText,
      state: input
    };
  }

  throw new TypeError('Unsupported save payload.');
}
