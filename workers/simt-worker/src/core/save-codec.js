// SIMZ save envelope: an 18-byte little-endian header followed by the (optionally gzipped) save JSON.
// Powered by @kzxl/zerojs/hash (IEEE CRC-32) and @kzxl/zerojs/codec (bounded gzip binary envelope).
// Pure ES2022 Web runtime; no Node built-ins.

import { crc32 } from '@kzxl/zerojs/hash';
import {
  BINARY_ENVELOPE_FLAG_GZIP,
  BINARY_ENVELOPE_HEADER_SIZE,
  decodeBinaryEnvelope,
  encodeBinaryEnvelope,
  isBinaryEnvelope
} from '@kzxl/zerojs/codec';
import { CURRENT_SAVE_SCHEMA } from './code-migrate.js';

export { CURRENT_SAVE_SCHEMA, crc32 };

export const SIMZ_MAGIC = new Uint8Array([0x53, 0x49, 0x4d, 0x5a]);
export const SIMZ_VERSION = 1;
export const SIMZ_FLAG_GZIP = BINARY_ENVELOPE_FLAG_GZIP;
export const SIMZ_HEADER_SIZE = BINARY_ENVELOPE_HEADER_SIZE;
export const MAX_SIMZ_RAW_BYTES = 8 * 1024 * 1024;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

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

function mapEnvelopeError(err, limit) {
  const msg = String(err?.message || err);
  if (/exceeds maxRawBytes/i.test(msg)) {
    return corrupt(`SIMZ raw length exceeds maximum ${limit} bytes.`);
  }
  if (/exceeds|limit/i.test(msg) || err?.code === 'codec.limit') {
    return corrupt(`SIMZ gzip payload exceeds allowed size (${limit} bytes).`);
  }
  return corrupt(`SIMZ save is corrupt: ${msg}`);
}

export function isSimzBytes(input) {
  const bytes = toBytes(input);
  if (!bytes || bytes.byteLength < 4) return false;
  if (isBinaryEnvelope(bytes, SIMZ_MAGIC)) return true;
  for (let i = 0; i < 4; i += 1) {
    if (bytes[i] !== SIMZ_MAGIC[i]) return false;
  }
  return true;
}

export async function encodeSimz(stateOrJson, { compress = true, schemaVersion = CURRENT_SAVE_SCHEMA } = {}) {
  const jsonText = typeof stateOrJson === 'string' ? stateOrJson : JSON.stringify(stateOrJson);
  const rawBytes = encoder.encode(jsonText);
  const safeSchema = Math.max(0, Math.min(0xffff, Math.trunc(Number(schemaVersion) || 0)));
  const canCompress = Boolean(compress && typeof CompressionStream === 'function');
  return encodeBinaryEnvelope(rawBytes, {
    magic: SIMZ_MAGIC,
    version: SIMZ_VERSION,
    schemaVersion: safeSchema,
    compress: canCompress,
    minCompressBytes: 0
  });
}

export async function decodeSimz(input, { maxRawBytes = MAX_SIMZ_RAW_BYTES } = {}) {
  const limit = Math.max(1, Math.trunc(Number(maxRawBytes) || MAX_SIMZ_RAW_BYTES));
  if (isSimzBytes(input)) {
    const bytes = toBytes(input);
    let envelope;
    try {
      envelope = await decodeBinaryEnvelope(bytes, {
        magic: SIMZ_MAGIC,
        maxVersion: SIMZ_VERSION,
        maxRawBytes: limit
      });
    } catch (err) {
      throw mapEnvelopeError(err, limit);
    }

    const jsonText = decoder.decode(envelope.payload);
    const state = JSON.parse(jsonText);
    return {
      format: 'simz',
      schemaVersion: envelope.schemaVersion,
      crc32: envelope.crc32,
      compressed: envelope.compressed,
      jsonText,
      state
    };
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
