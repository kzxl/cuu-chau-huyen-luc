// @ts-check
import { makeStorageError } from './storage--backends.js';

const RESERVED_KEYS = new Set(['format', 'version', 'exportedAtUtc', 'meta', 'state', '__proto__']);

/**
 * Wraps a serializable state object in a versioned export envelope.
 * Reserved header keys (`format`, `version`, `exportedAtUtc`, `meta`, `state`) cannot be overwritten by `extra`.
 * @param {unknown} state
 * @param {{ format: string, version?: number, meta?: unknown, extra?: Record<string, unknown> | null, now?: () => string }} options
 */
export function writeEnvelope(state, {
  format,
  version = 1,
  meta = undefined,
  extra = null,
  now = () => new Date().toISOString(),
}) {
  if (!format || typeof format !== 'string') {
    throw new RangeError('format must be a non-empty string');
  }
  if (!Number.isInteger(version) || version < 1) {
    throw new RangeError('version must be a positive integer');
  }
  /** @type {Record<string, unknown>} */
  const envelope = {};
  if (extra && typeof extra === 'object') {
    for (const key of Object.keys(extra)) {
      if (!RESERVED_KEYS.has(key)) envelope[key] = extra[key];
    }
  }
  envelope.format = format;
  envelope.version = version;
  envelope.exportedAtUtc = now();
  if (meta !== undefined) envelope.meta = meta;
  envelope.state = state;
  return envelope;
}

/**
 * Parses, validates, and migrates a versioned envelope (or optional raw state payload).
 * @param {string | Record<string, any>} rawOrObj
 * @param {{
 *   format: string,
 *   targetVersion?: number,
 *   migrations?: Record<number, (state: any) => any> | null,
 *   allowRaw?: boolean
 * }} options
 */
export function readEnvelope(rawOrObj, {
  format,
  targetVersion = 1,
  migrations = null,
  allowRaw = false,
}) {
  let parsed = rawOrObj;
  if (typeof rawOrObj === 'string') {
    try {
      parsed = JSON.parse(rawOrObj);
    } catch {
      throw makeStorageError('storage.invalid_json', 'Envelope payload is not valid JSON.', 400);
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw makeStorageError('storage.invalid_format', 'Envelope payload must be an object.', 400);
  }

  let version = targetVersion;
  let state;
  let meta = null;

  const isEnvelope = typeof parsed.format === 'string' && Object.prototype.hasOwnProperty.call(parsed, 'state');
  if (isEnvelope) {
    if (parsed.format !== format) {
      throw makeStorageError('storage.invalid_format', `Expected format "${format}", got "${parsed.format}".`, 400);
    }
    if (Object.hasOwn(parsed, 'version') && parsed.version !== undefined) {
      if (!Number.isInteger(parsed.version)) {
        throw makeStorageError(
          'storage.unsupported_version',
          `Invalid envelope version ${String(parsed.version)} (expected integer 1..${targetVersion}).`,
          400,
        );
      }
      version = parsed.version;
    } else {
      version = 1;
    }
    if (version < 1 || version > targetVersion) {
      throw makeStorageError(
        'storage.unsupported_version',
        `Unsupported envelope version ${version} (expected 1..${targetVersion}).`,
        400,
      );
    }
    state = parsed.state;
    meta = parsed.meta ?? null;
  } else if (allowRaw) {
    version = 1;
    state = parsed;
    meta = null;
  } else {
    throw makeStorageError('storage.invalid_format', `Missing envelope header for format "${format}".`, 400);
  }

  const migratedFrom = version;
  while (version < targetVersion) {
    const migrateFn = migrations && typeof migrations[version] === 'function' ? migrations[version] : null;
    if (!migrateFn) {
      throw makeStorageError(
        'storage.missing_migration',
        `Missing migration step from version ${version} to ${version + 1}.`,
        400,
      );
    }
    state = migrateFn(state);
    version += 1;
  }

  return { state, meta, version: targetVersion, migratedFrom };
}
