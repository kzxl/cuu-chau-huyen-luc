// @ts-check

/** @template T @typedef {{ ok: true, value: T, error: null }} OkResult */
/** @typedef {{ ok: false, value: null, error: ZeroError }} ErrResult */

/** @typedef {{ status?: number, cause?: unknown, meta?: unknown, detail?: unknown }} ZeroErrorOptions */

const OPTION_KEYS = ['status', 'cause', 'meta', 'detail'];

/**
 * True for plain objects (Object.prototype or null prototype) that carry at least one own option key.
 * @param {unknown} value
 * @returns {value is ZeroErrorOptions}
 */
function isErrorOptions(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  for (let i = 0; i < OPTION_KEYS.length; i++) {
    if (Object.hasOwn(value, OPTION_KEYS[i])) return true;
  }
  return false;
}

export class ZeroError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {unknown} [detailOrOptions] Legacy positional detail, or `{ status, cause, meta, detail }` options.
   */
  constructor(code, message, detailOrOptions = null) {
    const options = isErrorOptions(detailOrOptions) ? detailOrOptions : null;
    if (options && options.cause !== undefined) super(message, { cause: options.cause });
    else super(message);
    this.name = 'ZeroError';
    this.code = code;
    if (options) {
      /** @type {number | undefined} */
      this.status = typeof options.status === 'number' && Number.isFinite(options.status) ? options.status : undefined;
      /** @type {unknown} */
      this.meta = Object.hasOwn(options, 'meta') ? options.meta : null;
      /** @type {unknown} */
      this.detail = Object.hasOwn(options, 'detail') ? options.detail : detailOrOptions;
    } else {
      /** @type {unknown} */
      this.meta = null;
      /** @type {unknown} */
      this.detail = detailOrOptions;
    }
  }
}

/** @template T @param {T} value @returns {OkResult<T>} */
export function ok(value) { return { ok: true, value, error: null }; }
/** @param {string} code @param {string} message @param {unknown} [detailOrOptions] @returns {ErrResult} */
export function err(code, message, detailOrOptions = null) { return { ok: false, value: null, error: new ZeroError(code, message, detailOrOptions) }; }
/** @param {unknown} error @param {string} [fallbackCode] @returns {ErrResult} */
export function errFrom(error, fallbackCode = 'error.unknown') {
  if (error instanceof ZeroError) return { ok: false, value: null, error };
  const source = /** @type {{ code?: unknown, message?: unknown, status?: unknown } | null} */ (error);
  const code = typeof source?.code === 'string' ? source.code : fallbackCode;
  const message = typeof source?.message === 'string' ? source.message : String(error);
  const status = source?.status;
  if (typeof status === 'number' && Number.isFinite(status)) return err(code, message, { status, detail: null });
  return err(code, message);
}
/** @param {{ ok: boolean }} result */
export function isOk(result) { return result.ok === true; }
/** @param {{ ok: boolean }} result */
export function isErr(result) { return result.ok === false; }
/** @template T @param {OkResult<T> | ErrResult} result @returns {T} */
export function unwrap(result) { if (result.ok) return result.value; throw result.error; }
/** @template T @param {OkResult<T> | ErrResult} result @param {T} fallback @returns {T} */
export function unwrapOr(result, fallback) { return result.ok ? result.value : fallback; }
