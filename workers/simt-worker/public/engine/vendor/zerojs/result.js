// @ts-check

/** @template T @typedef {{ ok: true, value: T, error: null }} OkResult */
/** @typedef {{ ok: false, value: null, error: ZeroError }} ErrResult */

export class ZeroError extends Error {
  /** @param {string} code @param {string} message @param {unknown} [detail] */
  constructor(code, message, detail = null) {
    super(message);
    this.name = 'ZeroError';
    this.code = code;
    this.detail = detail;
  }
}

/** @template T @param {T} value @returns {OkResult<T>} */
export function ok(value) { return { ok: true, value, error: null }; }
/** @param {string} code @param {string} message @param {unknown} [detail] @returns {ErrResult} */
export function err(code, message, detail = null) { return { ok: false, value: null, error: new ZeroError(code, message, detail) }; }
/** @param {unknown} error @param {string} [fallbackCode] @returns {ErrResult} */
export function errFrom(error, fallbackCode = 'error.unknown') {
  if (error instanceof ZeroError) return { ok: false, value: null, error };
  const source = /** @type {{ code?: unknown, message?: unknown } | null} */ (error);
  return err(typeof source?.code === 'string' ? source.code : fallbackCode, typeof source?.message === 'string' ? source.message : String(error));
}
/** @param {{ ok: boolean }} result */
export function isOk(result) { return result.ok === true; }
/** @param {{ ok: boolean }} result */
export function isErr(result) { return result.ok === false; }
/** @template T @param {OkResult<T> | ErrResult} result @returns {T} */
export function unwrap(result) { if (result.ok) return result.value; throw result.error; }
/** @template T @param {OkResult<T> | ErrResult} result @param {T} fallback @returns {T} */
export function unwrapOr(result, fallback) { return result.ok ? result.value : fallback; }
