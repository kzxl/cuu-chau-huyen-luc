// @ts-check

/** @param {number} x @param {number} y */
export function vec2(x, y) {
  return { x, y };
}

/** @param {number} ax @param {number} ay @param {number} bx @param {number} by */
export function dist2(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

/** @param {number} ax @param {number} ay @param {number} bx @param {number} by */
export function dist(ax, ay, bx, by) {
  return Math.sqrt(dist2(ax, ay, bx, by));
}

/** @param {number} a @param {number} b @param {number} t */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** @param {number} a @param {number} b @param {number} value */
export function invLerp(a, b, value) {
  return a === b ? 0 : (value - a) / (b - a);
}

/** @param {number} t */
export function clamp01(t) {
  return Math.min(1, Math.max(0, t));
}

/** @param {number} edge0 @param {number} edge1 @param {number} x */
export function smoothstep(edge0, edge1, x) {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** @typedef {{ x: number, y: number, width: number, height: number }} Rect */

/** @param {Rect} rect @param {number} x @param {number} y */
export function rectContains(rect, x, y) {
  return x >= rect.x && y >= rect.y && x <= rect.x + rect.width && y <= rect.y + rect.height;
}

/** @param {Rect} a @param {Rect} b */
export function rectIntersects(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x
    && a.y < b.y + b.height && a.y + a.height > b.y;
}

/** @param {Rect} rect @param {number} pad */
export function expandRect(rect, pad) {
  return { x: rect.x - pad, y: rect.y - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 };
}

/**
 * @param {{ worldWidth: number, worldHeight: number, minZoom?: number, maxZoom?: number, zoom?: number, x?: number, y?: number }} options
 */
export function createViewport({ worldWidth, worldHeight, minZoom = 0.25, maxZoom = 4, zoom = 1, x = 0, y = 0 }) {
  if (!Number.isFinite(zoom) || zoom <= 0) throw new RangeError('zoom must be positive');
  /** @returns {{ x: number, y: number, zoom: number, worldWidth: number, worldHeight: number }} */
  const getState = () => ({ x, y, zoom, worldWidth, worldHeight });
  return {
    screenToWorld(sx, sy) { return { x: (sx - x) / zoom, y: (sy - y) / zoom }; },
    worldToScreen(wx, wy) { return { x: wx * zoom + x, y: wy * zoom + y }; },
    panBy(dx, dy) { x += dx; y += dy; return getState(); },
    zoomAt(nextZoom, screenX, screenY) {
      const worldX = (screenX - x) / zoom;
      const worldY = (screenY - y) / zoom;
      zoom = Math.min(maxZoom, Math.max(minZoom, nextZoom));
      x = screenX - worldX * zoom;
      y = screenY - worldY * zoom;
      return getState();
    },
    visibleBounds(viewWidth, viewHeight, pad = 0) {
      return { x: -x / zoom - pad, y: -y / zoom - pad, width: viewWidth / zoom + pad * 2, height: viewHeight / zoom + pad * 2 };
    },
    isRectVisible(rect, viewWidth, viewHeight, pad = 0) {
      const bx = -x / zoom - pad;
      const by = -y / zoom - pad;
      const bw = viewWidth / zoom + pad * 2;
      const bh = viewHeight / zoom + pad * 2;
      return rect.x < bx + bw && rect.x + rect.width > bx && rect.y < by + bh && rect.y + rect.height > by;
    },
    getState,
  };
}

/**
 * Look-at centered 2D camera with world bounds clamping, damped spring-like exponential easing,
 * cursor-anchored zoom, and viewport fit helpers.
 * @param {{
 *   mapWidth: number,
 *   mapHeight: number,
 *   viewWidth?: number,
 *   viewHeight?: number,
 *   minZoom?: number,
 *   maxZoom?: number,
 *   padRatio?: number,
 *   zoom?: number,
 *   x?: number,
 *   y?: number,
 *   easeRate?: number
 * }} options
 */
export function createCamera2D({
  mapWidth,
  mapHeight,
  viewWidth = 1,
  viewHeight = 1,
  minZoom = 0.22,
  maxZoom = 3.8,
  padRatio = 0.28,
  zoom = 0.6,
  x = undefined,
  y = undefined,
  easeRate = 12,
}) {
  let mapW = mapWidth;
  let mapH = mapHeight;
  let viewW = Math.max(1, viewWidth);
  let viewH = Math.max(1, viewHeight);
  const startX = x ?? mapW / 2;
  const startY = y ?? mapH / 2;
  const state = {
    x: startX,
    y: startY,
    zoom: Math.min(maxZoom, Math.max(minZoom, zoom)),
    targetX: startX,
    targetY: startY,
    targetZoom: Math.min(maxZoom, Math.max(minZoom, zoom)),
  };

  function clampBounds() {
    const padX = mapW * padRatio;
    const padY = mapH * padRatio;
    if (state.targetX < -padX) state.targetX = -padX;
    else if (state.targetX > mapW + padX) state.targetX = mapW + padX;
    if (state.targetY < -padY) state.targetY = -padY;
    else if (state.targetY > mapH + padY) state.targetY = mapH + padY;
    if (state.x < -padX) state.x = -padX;
    else if (state.x > mapW + padX) state.x = mapW + padX;
    if (state.y < -padY) state.y = -padY;
    else if (state.y > mapH + padY) state.y = mapH + padY;
    if (state.targetZoom < minZoom) state.targetZoom = minZoom;
    else if (state.targetZoom > maxZoom) state.targetZoom = maxZoom;
    if (state.zoom < minZoom) state.zoom = minZoom;
    else if (state.zoom > maxZoom) state.zoom = maxZoom;
  }

  return {
    state,
    getState: () => ({ ...state, mapWidth: mapW, mapHeight: mapH, viewWidth: viewW, viewHeight: viewH }),
    setViewport(w, h) {
      viewW = Math.max(1, w);
      viewH = Math.max(1, h);
    },
    setMapSize(w, h) {
      mapW = w;
      mapH = h;
      clampBounds();
    },
    worldToScreen(wx, wy, shiftX = 0, shiftY = 0) {
      return {
        sx: viewW / 2 + shiftX + (wx - state.x) * state.zoom,
        sy: viewH / 2 + shiftY + (wy - state.y) * state.zoom,
      };
    },
    screenToWorld(sx, sy, shiftX = 0, shiftY = 0) {
      return {
        wx: state.x + (sx - (viewW / 2 + shiftX)) / state.zoom,
        wy: state.y + (sy - (viewH / 2 + shiftY)) / state.zoom,
      };
    },
    clamp: clampBounds,
    panBy(dxScreen, dyScreen) {
      state.targetX -= dxScreen / state.zoom;
      state.targetY -= dyScreen / state.zoom;
      state.x = state.targetX;
      state.y = state.targetY;
      clampBounds();
    },
    zoomAt(sx, sy, factor, { instant = false, shiftX = 0, shiftY = 0 } = {}) {
      const beforeWx = state.x + (sx - (viewW / 2 + shiftX)) / state.zoom;
      const beforeWy = state.y + (sy - (viewH / 2 + shiftY)) / state.zoom;
      const nextZoom = Math.min(maxZoom, Math.max(minZoom, state.targetZoom * factor));
      state.targetZoom = nextZoom;
      state.targetX = beforeWx - (sx - (viewW / 2 + shiftX)) / nextZoom;
      state.targetY = beforeWy - (sy - (viewH / 2 + shiftY)) / nextZoom;
      if (instant) {
        state.zoom = state.targetZoom;
        state.x = state.targetX;
        state.y = state.targetY;
      }
      clampBounds();
    },
    fitView({ availW = viewW, availH = viewH, margin = 0.96, maxFitZoom = 1.5, instant = false } = {}) {
      const scaleX = Math.max(1, availW) / Math.max(1, mapW);
      const scaleY = Math.max(1, availH) / Math.max(1, mapH);
      const target = Math.min(maxFitZoom, Math.max(minZoom, Math.min(scaleX, scaleY) * margin));
      state.targetZoom = target;
      state.targetX = mapW / 2;
      state.targetY = mapH / 2;
      if (instant) {
        state.zoom = state.targetZoom;
        state.x = state.targetX;
        state.y = state.targetY;
      }
    },
    focusWorld(wx, wy, nextZoom = null, { instant = false } = {}) {
      state.targetX = wx;
      state.targetY = wy;
      if (nextZoom != null) {
        state.targetZoom = Math.min(maxZoom, Math.max(minZoom, nextZoom));
      }
      if (instant) {
        state.x = state.targetX;
        state.y = state.targetY;
        state.zoom = state.targetZoom;
      }
      clampBounds();
    },
    step(dt, reducedMotion = false) {
      const dx = state.targetX - state.x;
      const dy = state.targetY - state.y;
      const dz = state.targetZoom - state.zoom;
      const animating = Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25 || Math.abs(dz) > 0.001;
      if (!animating || reducedMotion) {
        state.x = state.targetX;
        state.y = state.targetY;
        state.zoom = state.targetZoom;
        return false;
      }
      if (!(dt > 0) || !Number.isFinite(dt)) return true;
      const ease = 1 - Math.exp(-easeRate * dt);
      state.x += dx * ease;
      state.y += dy * ease;
      state.zoom += dz * ease;
      return true;
    },
  };
}

/**
 * Samples a Catmull-Rom spline into evenly parameterized points.
 * Preserves input point representation ([x, y] tuples or { x, y } objects).
 * Pre-allocates the output array for hot-path Canvas 2D efficiency.
 * @template {readonly [number, number] | { x: number, y: number }} P
 * @param {readonly P[] | null | undefined} points
 * @param {number} [segments]
 * @returns {P[]}
 */
export function sampleCatmullRom(points, segments = 12) {
  const len = points?.length ?? 0;
  if (len === 0) return [];
  if (len === 1) return /** @type {P[]} */ (points.slice());
  const segs = Math.max(1, Math.trunc(segments));
  const isTuple = Array.isArray(points[0]);
  const total = (len - 1) * segs + 1;
  const out = new Array(total);
  let cursor = 0;

  for (let i = 0; i < len - 1; i += 1) {
    const p0 = points[i > 0 ? i - 1 : 0];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < len ? i + 2 : len - 1];
    const p0x = isTuple ? p0[0] : p0.x;
    const p0y = isTuple ? p0[1] : p0.y;
    const p1x = isTuple ? p1[0] : p1.x;
    const p1y = isTuple ? p1[1] : p1.y;
    const p2x = isTuple ? p2[0] : p2.x;
    const p2y = isTuple ? p2[1] : p2.y;
    const p3x = isTuple ? p3[0] : p3.x;
    const p3y = isTuple ? p3[1] : p3.y;

    const ax = 2 * p1x;
    const ay = 2 * p1y;
    const bx = -p0x + p2x;
    const by = -p0y + p2y;
    const cx = 2 * p0x - 5 * p1x + 4 * p2x - p3x;
    const cy = 2 * p0y - 5 * p1y + 4 * p2y - p3y;
    const dx = -p0x + 3 * p1x - 3 * p2x + p3x;
    const dy = -p0y + 3 * p1y - 3 * p2y + p3y;

    for (let s = 0; s < segs; s += 1) {
      const t = s / segs;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * (ax + bx * t + cx * t2 + dx * t3);
      const y = 0.5 * (ay + by * t + cy * t2 + dy * t3);
      out[cursor++] = isTuple ? [x, y] : { x, y };
    }
  }
  const last = points[len - 1];
  out[cursor] = isTuple ? [last[0], last[1]] : { x: last.x, y: last.y };
  return /** @type {P[]} */ (out);
}

/** @typedef {{ x: number, y: number }} Point */

/** @param {Point[]} points @param {{ precision?: number }} [options] */
export function catmullRomSvgPath(points, { precision = 1 } = {}) {
  if (points.length < 2) return '';
  /** @param {number} value */
  const fmt = (value) => value.toFixed(precision);
  let path = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
  if (points.length === 2) return `${path} L ${fmt(points[1].x)} ${fmt(points[1].y)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    path += ` C ${fmt(p1.x + (p2.x - p0.x) / 6)} ${fmt(p1.y + (p2.y - p0.y) / 6)} ${fmt(p2.x - (p3.x - p1.x) / 6)} ${fmt(p2.y - (p3.y - p1.y) / 6)} ${fmt(p2.x)} ${fmt(p2.y)}`;
  }
  return path;
}

/** @param {number} wx @param {number} wy @param {number} tileW @param {number} tileH */
export function worldToIso(wx, wy, tileW, tileH) {
  if (!(tileW > 0) || !(tileH > 0)) throw new RangeError('tileW and tileH must be positive');
  return { x: (wx - wy) * (tileW * 0.5), y: (wx + wy) * (tileH * 0.5) };
}

/** @param {number} ix @param {number} iy @param {number} tileW @param {number} tileH */
export function isoToWorld(ix, iy, tileW, tileH) {
  if (!(tileW > 0) || !(tileH > 0)) throw new RangeError('tileW and tileH must be positive');
  const a = ix / (tileW * 0.5);
  const b = iy / (tileH * 0.5);
  return { x: (a + b) * 0.5, y: (b - a) * 0.5 };
}

/** @param {number} wx @param {number} wy @param {number} [layer] */
export function isoDepthKey(wx, wy, layer = 0) {
  return layer * 65536 + wx + wy;
}

/** @param {number} wx @param {number} wy @param {number} tileW @param {number} tileH */
export function isoTileBounds(wx, wy, tileW, tileH) {
  const p = worldToIso(wx, wy, tileW, tileH);
  return { x: p.x - tileW * 0.5, y: p.y - tileH * 0.5, width: tileW, height: tileH };
}
