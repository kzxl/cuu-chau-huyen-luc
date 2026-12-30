/**
 * Procedural HiDPI Canvas 2D Ink-Wash Cartography Engine for Cửu Châu & Bát Hoang.
 * Powered by @kzxl/zerojs math, rng, and geom primitives; crisp at any zoom/DPR.
 */
import { clamp } from '@kzxl/zerojs/math';
import { createCamera2D, lerp, sampleCatmullRom } from '@kzxl/zerojs/geom';
import { isCompactLayout } from './dom-utils.js';
import { POINTER_RADIUS, collectMapEvents, layoutPointers } from './map-events.js';
import { CONTINENT_LABELS, HOME_SHIFT, LANDMARKS, REGION_LABELS, boundsOf, buildGeography, clipRing, isInside, makePatchNoise, mulberry32 } from './map-geography.js';

export const DEFAULT_W = 7200;
export const DEFAULT_H = 4200;
export const DEFAULT_OX = 960 + HOME_SHIFT.x;
export const DEFAULT_OY = 580 + HOME_SHIFT.y;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 3.8;
// Tiles hold the same number of pixels at every scale, so each costs the GPU about the same to paint.
const TILE_PX = 400;
const TILE_SCALES = [0.5, 1, 2];
// Farther than the widest coast stroke reaches, so the cut edges of a clipped coast never show inside a tile.
const COAST_PAD = 60;
// The view counts as moving above this many screen pixels per frame, and for a moment after.
const MOVING_PX = 1.5;
const SETTLE_MS = 90;
// Below this zoom the map names whole continents, above it regions and seas.
const CONTINENT_LABEL_ZOOM = 0.3;
const TOUCH_HIT_RADIUS = 26;

// Phones redraw fewer pixels, less often: the ambient qi animation otherwise keeps the GPU busy all the time.
// Canvas memory is 4 bytes per pixel, so the pixel limits below also bound what the map caches hold.
function renderBudget() {
  return isCompactLayout()
    ? { maxDpr: 2, qiFrameMs: 100, overviewPx: 1.5e6, tilePx: 6e6, factionScale: 0.2 }
    : { maxDpr: 2.5, qiFrameMs: 50, overviewPx: 2.6e6, tilePx: 15e6, factionScale: 0.28 };
}

const TRAVELLER_GLYPHS = {
  army: '軍',
  rival: '商',
  caravan: '貨',
  npc: '仙',
  nemesis: '仇',
};

// Light screen-space washes for the day's celestial phenomenon. Painted after the cached map, never into tiles.
const CELESTIAL_WASHES = {
  blood_moon: { mode: 'fill', color: 'rgba(176, 48, 52, 0.11)' },
  heavenly_thunder: { mode: 'fill', color: 'rgba(24, 40, 68, 0.18)' },
  qi_tide: { mode: 'fill', color: 'rgba(92, 156, 128, 0.11)' },
  purple_qi: { mode: 'fill', color: 'rgba(118, 78, 164, 0.12)' },
  azure_dragon: { mode: 'sea', color: 'rgba(46, 118, 188, 0.16)' },
  nine_stars: { mode: 'fill', color: 'rgba(196, 208, 236, 0.10)' },
};
// Đông Hải, the sea side of the home continent.
const EAST_SEA_POINT = { x: 2040 + HOME_SHIFT.x, y: 1120 + HOME_SHIFT.y };

function tracePolyline(ctx, pts, close = false) {
  if (!pts || pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
  if (close) ctx.closePath();
}

function outlinePath(rings) {
  const path = new Path2D();
  for (const pts of rings) {
    if (pts.length < 2) continue;
    path.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) path.lineTo(pts[i][0], pts[i][1]);
    path.closePath();
  }
  return path;
}

function tileKey(scale, col, row) {
  return `${scale}:${col}:${row}`;
}

function overlapsBox(a, b) {
  return a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;
}

function parseRgb(colorStr) {
  const s = String(colorStr || '').trim();
  if (!s) return null;
  if (s.startsWith('#')) {
    const raw = s.slice(1);
    if (raw.length === 3) {
      return [
        parseInt(raw[0] + raw[0], 16),
        parseInt(raw[1] + raw[1], 16),
        parseInt(raw[2] + raw[2], 16),
      ];
    }
    if (raw.length >= 6) {
      return [
        parseInt(raw.slice(0, 2), 16),
        parseInt(raw.slice(2, 4), 16),
        parseInt(raw.slice(4, 6), 16),
      ];
    }
  }
  const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return null;
}

function withAlpha(colorStr, alpha) {
  const rgb = parseRgb(colorStr);
  if (!rgb) return colorStr;
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function traceRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/** Soft banks of cloud for unexplored land: dense in places, thin enough elsewhere to hint at the coast below. */
function buildClouds(color) {
  const w = 240;
  const h = 140;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(w, h);
  const [red, green, blue] = parseRgb(color) ?? [240, 234, 220];
  const noise = makePatchNoise(515);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const n = noise(x / 34, y / 22) * 0.55 + noise(x / 13 + 7, y / 9 + 3) * 0.3 + noise(x / 5 + 2, y / 4) * 0.15;
      const i = (y * w + x) * 4;
      image.data[i] = red;
      image.data[i + 1] = green;
      image.data[i + 2] = blue;
      image.data[i + 3] = 255 * clamp(0.3 + (n - 0.38) * 1.7, 0.3, 0.86);
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function buildGrainPattern(ctx) {
  const size = 128;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const tctx = tile.getContext('2d');
  const rng = mulberry32(1990);
  for (let i = 0; i < 620; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 1 + rng() * 1.8;
    const a = 0.02 + rng() * 0.035;
    tctx.fillStyle = `rgba(82, 65, 44, ${a})`;
    tctx.fillRect(x, y, w, 1);
  }
  return ctx.createPattern(tile, 'repeat');
}

export class MapEngine {
  constructor({ viewport, canvas, getVisibleBounds, getObstacles, onSelectEvent, onSelectCity, onSelectRealm, onSelectGate, onHover }) {
    this.viewport = viewport;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.getVisibleBounds = getVisibleBounds;
    this.getObstacles = getObstacles;
    this.onSelectEvent = onSelectEvent;
    this.onSelectCity = onSelectCity;
    this.onSelectRealm = onSelectRealm;
    this.onSelectGate = onSelectGate;
    this.onHover = onHover;

    this.mapW = DEFAULT_W;
    this.mapH = DEFAULT_H;
    this.offsetX = DEFAULT_OX;
    this.offsetY = DEFAULT_OY;
    this.budget = renderBudget();
    this.dpr = Math.min(window.devicePixelRatio || 1, this.budget.maxDpr);
    this.viewW = 1;
    this.viewH = 1;

    this.camera = createCamera2D({
      mapWidth: this.mapW,
      mapHeight: this.mapH,
      viewWidth: this.viewW,
      viewHeight: this.viewH,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      padRatio: 0.28,
      zoom: 0.6,
      easeRate: 12,
    });
    this.cam = this.camera.state;

    this.scene = null;
    this.geo = buildGeography();
    this.geoTiles = new Map();
    this.geoTilePx = 0;
    this.tilesPending = false;
    this.isMoving = false;
    this.movedAt = -Infinity;
    this.lastView = { x: 0, y: 0, zoom: 1 };
    this.palette = null;
    this.grain = null;
    this.selectedCityId = null;
    this.selectedRealmCode = null;
    this.selectedGateId = null;
    this.hovered = null;

    this.showFactions = true;
    this.showEvents = true;
    this.events = [];
    this.hitPointers = [];
    this.obstacles = null;
    this.showLeyLines = true;
    this.showMystic = true;
    this.showTravellers = true;
    this.showAllRoutes = false;
    this.routeFocusActive = false;
    this.showFogOfWar = true;
    this.fogCanvas = null;
    this.fogCacheKey = '';
    this.fogSig = '';

    this.hitCities = [];
    this.hitRealms = [];
    this.hitGates = [];
    this.hitTravellers = [];

    this.cityById = new Map();
    this.sceneVersion = 0;
    this.discoveredSet = new Set();
    this.frontierSet = new Set();
    this.escortCitySet = new Set();
    this.highlightCache = { key: '', value: null };
    this.sortedCitiesBuf = [];
    this.drawQueueBuf = [];
    this.occupiedBuf = [];
    this.sampledLeyLines = [];
    this.factionCacheCanvas = null;
    this.factionCacheKey = '';
    this.factionSig = '';
    this.labelWidthCache = new Map();
    this.cachedBounds = null;
    this.frameCenterShift = null;

    this.pointers = new Map();
    this.dragMoved = 0;
    this.lastPinchDist = 0;
    this.lastPinchMid = null;
    this.rafId = 0;
    this.lastTime = 0;
    this.lastQiRenderTs = 0;
    this.qiTime = 0;
    this.paused = false;
    this.docHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;
    this.destroyed = false;

    this.reducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.onVisibilityChange = () => {
      this.docHidden = Boolean(document.hidden);
      if (this.docHidden) {
        if (this.rafId) {
          window.cancelAnimationFrame(this.rafId);
          this.rafId = 0;
        }
      } else if (!this.paused && !this.destroyed && this.scene) {
        this.lastTime = 0;
        this.requestRender();
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }

    this.loadPalette();
    this.handleResize();
    this.bindEvents();
    this.scheduleFrame();
  }

  invalidateBounds() {
    this.cachedBounds = null;
    this.obstacles = null;
  }

  setPaused(paused) {
    const next = Boolean(paused);
    if (this.paused === next) return;
    this.paused = next;
    if (next) {
      if (this.rafId) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    } else if (!this.docHidden && !this.destroyed && this.scene) {
      this.lastTime = 0;
      this.requestRender();
    }
  }

  measureTextCached(ctx, font, text) {
    const key = `${font}|${text}`;
    let w = this.labelWidthCache.get(key);
    if (w === undefined) {
      ctx.font = font;
      w = ctx.measureText(text).width;
      if (this.labelWidthCache.size > 512) this.labelWidthCache.clear();
      this.labelWidthCache.set(key, w);
    }
    return w;
  }

  hitKey(hit) {
    if (!hit) return '';
    if (hit.kind === 'city') return `c:${hit.data.id}`;
    if (hit.kind === 'realm') return `r:${hit.data.code}`;
    if (hit.kind === 'gate') return `g:${hit.data.id}`;
    if (hit.kind === 'event') return `e:${hit.data.gateId ?? ''}:${hit.data.cityId}`;
    return `t:${hit.data.labelVi || ''}`;
  }

  loadPalette() {
    const cs = getComputedStyle(document.documentElement);
    const v = (name) => cs.getPropertyValue(name).trim();
    this.palette = {
      scrollBg: v('--scroll-bg'),
      scrollEdge: v('--scroll-edge'),
      scrollSea: v('--scroll-sea'),
      scrollWave: v('--scroll-wave'),
      mtDark: v('--scroll-mountain-dark'),
      mtMid: v('--scroll-mountain-mid'),
      mtLight: v('--scroll-mountain-light'),
      ice: v('--scroll-ice'),
      mist: v('--scroll-mist'),
      calligraphy: v('--scroll-calligraphy'),
      ink: v('--ink'),
      inkSecondary: v('--ink-secondary'),
      inkMuted: v('--ink-muted'),
      surface: v('--surface'),
      surfaceElevated: v('--surface-elevated'),
      border: v('--border'),
      borderStrong: v('--border-strong'),
      borderSubtle: v('--border-subtle'),
      seal: v('--seal'),
      sealInk: v('--seal-ink'),
      sealSoft: v('--seal-soft'),
      routeStroke: v('--route-stroke'),
      routeDanger: v('--route-danger'),
      gold: v('--mystic-gold'),
      jade: v('--mystic-jade'),
      azure: v('--mystic-azure'),
      violet: v('--mystic-violet'),
      crimson: v('--mystic-crimson'),
      goldSoft: v('--mystic-gold-soft'),
      jadeSoft: v('--mystic-jade-soft'),
      azureSoft: v('--mystic-azure-soft'),
      violetSoft: v('--mystic-violet-soft'),
      crimsonSoft: v('--mystic-crimson-soft'),
      fontDisplay: v('--font-display') || 'Georgia, serif',
      fontBody: v('--font-body') || 'sans-serif',
      fontBrush: v('--font-brush') || 'Georgia, serif',
    };
    this.grain = buildGrainPattern(this.ctx);
    this.geoOverview = null;
    this.geoTiles.clear();
    this.geoTilePx = 0;
    this.factionCacheCanvas = null;
    this.factionCacheKey = '';
    this.labelWidthCache?.clear();
    this.requestRender();
  }

  elementColor(elName) {
    const p = this.palette;
    if (elName === 'gold') return p.gold;
    if (elName === 'jade') return p.jade;
    if (elName === 'azure') return p.azure;
    if (elName === 'violet') return p.violet;
    if (elName === 'crimson') return p.crimson;
    return p.seal;
  }

  elementSoft(elName) {
    const p = this.palette;
    if (elName === 'gold') return p.goldSoft;
    if (elName === 'jade') return p.jadeSoft;
    if (elName === 'azure') return p.azureSoft;
    if (elName === 'violet') return p.violetSoft;
    if (elName === 'crimson') return p.crimsonSoft;
    return p.sealSoft;
  }

  handleResize() {
    const rect = this.viewport.getBoundingClientRect();
    this.viewW = Math.max(1, Math.round(rect.width));
    this.viewH = Math.max(1, Math.round(rect.height));
    this.camera.setViewport(this.viewW, this.viewH);
    this.enforceMapFrame();
    this.budget = renderBudget();
    this.dpr = Math.min(window.devicePixelRatio || 1, this.budget.maxDpr);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
    this.canvas.style.width = `${this.viewW}px`;
    this.canvas.style.height = `${this.viewH}px`;
    this.invalidateBounds();
    this.requestRender();
  }

  bindEvents() {
    if (typeof ResizeObserver === 'function') {
      this.ro = new ResizeObserver(() => this.handleResize());
      this.ro.observe(this.viewport);
    } else {
      window.addEventListener('resize', () => this.handleResize());
    }

    this.canvas.addEventListener('pointerdown', (e) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.dragMoved = 0;
        this.viewport.classList.add('is-dragging');
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.lastPinchMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      }
      this.canvas.setPointerCapture?.(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (this.pointers.has(e.pointerId)) {
        const prev = this.pointers.get(e.pointerId);
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pointers.size === 1) {
          const dx = e.clientX - prev.x;
          const dy = e.clientY - prev.y;
          this.dragMoved += Math.hypot(dx, dy);
          this.cam.targetX -= dx / this.cam.zoom;
          this.cam.targetY -= dy / this.cam.zoom;
          this.cam.x = this.cam.targetX;
          this.cam.y = this.cam.targetY;
          this.enforceMapFrame();
          this.requestRender();
          this.onHover?.(null, e.clientX, e.clientY);
          return;
        }
        if (this.pointers.size === 2) {
          const pts = [...this.pointers.values()];
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
          if (this.lastPinchMid) this.camera.panBy(mid.x - this.lastPinchMid.x, mid.y - this.lastPinchMid.y);
          this.lastPinchMid = mid;
          if (this.lastPinchDist > 8 && dist > 8) {
            this.zoomAt(mid.x - rect.left, mid.y - rect.top, dist / this.lastPinchDist, true);
          }
          this.enforceMapFrame();
          this.lastPinchDist = dist;
          this.dragMoved = 999;
          return;
        }
      }

      const hit = this.hitTest(sx, sy);
      const changed = this.hitKey(hit) !== this.hitKey(this.hovered);
      this.hovered = hit;
      this.canvas.style.cursor = hit ? 'pointer' : 'grab';
      if (hit || changed) {
        this.onHover?.(hit, e.clientX, e.clientY);
      }
      if (changed) {
        this.requestRender();
      }
    });

    const endPointer = (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const isTouch = e.pointerType === 'touch';
      const wasTap = e.type === 'pointerup' && this.pointers.size === 1 && this.dragMoved < (isTouch ? 10 : 6);
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) {
        this.lastPinchDist = 0;
        this.lastPinchMid = null;
      }
      if (this.pointers.size === 0) this.viewport.classList.remove('is-dragging');
      if (wasTap) {
        const rect = this.canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const hit = this.hitTest(sx, sy) || (isTouch ? this.hitTestNearest(sx, sy, TOUCH_HIT_RADIUS) : null);
        if (hit?.kind === 'event') this.onSelectEvent?.(hit.data);
        else if (hit?.kind === 'gate') this.onSelectGate?.(hit.data.id);
        else if (hit?.kind === 'realm') this.onSelectRealm?.(hit.data.code);
        else if (hit?.kind === 'city') {
          this.routeFocusActive = true;
          this.onSelectCity?.(hit.data.id);
        } else {
          this.routeFocusActive = false;
          this.onSelectCity?.(null);
        }
      }
    };
    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);
    this.canvas.addEventListener('pointerleave', (e) => {
      if (this.pointers.size === 0) {
        this.hovered = null;
        this.onHover?.(null, e.clientX, e.clientY);
        this.requestRender();
      }
    });

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
      this.zoomAt(sx, sy, factor, false);
    }, { passive: false });

    this.canvas.addEventListener('dblclick', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const hit = this.hitTest(sx, sy);
      if (!hit) this.zoomAt(sx, sy, 1.65, false);
    });
  }

  computeCenterShift() {
    if (!this.cachedBounds) {
      this.cachedBounds = this.getVisibleBounds ? this.getVisibleBounds() : null;
    }
    const b = this.cachedBounds;
    return {
      shiftX: b?.centerShiftX ?? 0,
      shiftY: b?.centerShiftY ?? 0,
      availW: b?.availW ?? this.viewW,
      availH: b?.availH ?? this.viewH,
    };
  }

  getCenterShift() {
    return this.frameCenterShift || this.computeCenterShift();
  }

  worldToScreen(wx, wy) {
    const { shiftX, shiftY } = this.getCenterShift();
    return this.camera.worldToScreen(wx, wy, shiftX, shiftY);
  }

  screenToWorld(sx, sy) {
    const { shiftX, shiftY } = this.getCenterShift();
    return this.camera.screenToWorld(sx, sy, shiftX, shiftY);
  }

  cityWorldPos(city) {
    return { wx: city.x + this.offsetX, wy: city.y + this.offsetY };
  }

  clampCamera() {
    this.camera.clamp();
    this.enforceMapFrame();
  }

  coverZoom() {
    return Math.max(MIN_ZOOM, this.viewW / this.mapW, this.viewH / this.mapH);
  }

  clampAxisToMap(center, zoom, viewSize, mapSize, shift) {
    const scale = Math.max(0.0001, zoom);
    const before = (viewSize / 2 + shift) / scale;
    const after = (viewSize / 2 - shift) / scale;
    if (before + after >= mapSize) return mapSize / 2 + shift / scale;
    return Math.min(mapSize - after, Math.max(before, center));
  }

  enforceMapFrame() {
    const floor = this.coverZoom();
    if (this.cam.targetZoom < floor) this.cam.targetZoom = floor;
    if (this.cam.zoom < floor) this.cam.zoom = floor;
    const { shiftX, shiftY } = this.getCenterShift();
    this.cam.x = this.clampAxisToMap(this.cam.x, this.cam.zoom, this.viewW, this.mapW, shiftX);
    this.cam.y = this.clampAxisToMap(this.cam.y, this.cam.zoom, this.viewH, this.mapH, shiftY);
    this.cam.targetX = this.clampAxisToMap(this.cam.targetX, this.cam.targetZoom, this.viewW, this.mapW, shiftX);
    this.cam.targetY = this.clampAxisToMap(this.cam.targetY, this.cam.targetZoom, this.viewH, this.mapH, shiftY);
  }

  zoomAt(sx, sy, factor, instant = false) {
    const { shiftX, shiftY } = this.getCenterShift();
    this.camera.zoomAt(sx, sy, factor, { instant: instant || this.reducedMotion, shiftX, shiftY });
    this.enforceMapFrame();
    this.requestRender();
  }

  setZoom(nextZoom) {
    const { shiftX, shiftY } = this.getCenterShift();
    const cx = this.viewW / 2 + shiftX;
    const cy = this.viewH / 2 + shiftY;
    this.zoomAt(cx, cy, nextZoom / Math.max(0.01, this.cam.targetZoom), false);
  }

  zoomBy(factor) {
    const { shiftX, shiftY } = this.getCenterShift();
    this.zoomAt(this.viewW / 2 + shiftX, this.viewH / 2 + shiftY, factor, false);
  }

  fitView(instant = false) {
    const zoom = this.coverZoom();
    this.camera.focusWorld(this.mapW / 2, this.mapH / 2, zoom, { instant: instant || this.reducedMotion });
    this.enforceMapFrame();
    this.requestRender();
  }

  focusWorld(wx, wy, zoom) {
    this.camera.focusWorld(wx, wy, zoom ?? null, { instant: this.reducedMotion });
    this.requestRender();
  }

  setScene(scene, selectedCityId, selectedRealmCode) {
    this.scene = scene;
    this.sceneVersion += 1;
    this.highlightCache.key = '';
    this.highlightCache.value = null;
    this.selectedCityId = selectedCityId;
    this.selectedRealmCode = selectedRealmCode;
    const cities = scene?.cities || [];
    const routes = scene?.routes || [];
    this.cityById = new Map();
    this.discoveredSet.clear();
    this.frontierSet.clear();
    this.escortCitySet.clear();
    this.events = collectMapEvents(scene);
    const curId = scene?.currentCityId;
    let fogSig = '';
    let factionSig = '';
    for (let i = 0; i < cities.length; i += 1) {
      const c = cities[i];
      this.cityById.set(c.id, c);
      factionSig += `${c.id}:${c.factionColor || ''}:${c.discovered === false ? 0 : 1}|`;
      if (c.discovered !== false || c.id === curId) {
        this.discoveredSet.add(c.id);
        fogSig += `${c.id},`;
      }
    }
    this.fogSig = fogSig;
    this.factionSig = factionSig;
    for (let i = 0; i < routes.length; i += 1) {
      const r = routes[i];
      const aD = this.discoveredSet.has(r.fromId);
      const bD = this.discoveredSet.has(r.toId);
      if (aD && !bD) this.frontierSet.add(r.toId);
      else if (bD && !aD) this.frontierSet.add(r.fromId);
    }
    const escorts = scene?.signals?.escortCityIds || [];
    for (let i = 0; i < escorts.length; i += 1) {
      this.escortCitySet.add(Number(escorts[i].cityId));
    }
    this.sampledLeyLines = (scene?.mystic?.leyLines || [])
      .map((line) => {
        const pts = (line.points || []).map((pt) => [pt.x, pt.y]);
        if (pts.length < 2) return null;
        const sampled = sampleCatmullRom(pts, 12);
        const path = new Path2D();
        path.moveTo(sampled[0][0], sampled[0][1]);
        for (let i = 1; i < sampled.length; i += 1) path.lineTo(sampled[i][0], sampled[i][1]);
        return { element: line.element, sampled, path, box: boundsOf(sampled) };
      })
      .filter(Boolean);
    if (scene?.mystic) {
      this.mapW = scene.mystic.canvasWidth || DEFAULT_W;
      this.mapH = scene.mystic.canvasHeight || DEFAULT_H;
      this.camera.setMapSize(this.mapW, this.mapH);
      this.offsetX = scene.mystic.originOffsetX ?? DEFAULT_OX;
      this.offsetY = scene.mystic.originOffsetY ?? DEFAULT_OY;
    }
    this.invalidateBounds();
    this.requestRender();
  }

  setSelection(cityId, realmCode, gateId = null) {
    this.selectedCityId = cityId;
    this.selectedRealmCode = realmCode;
    this.selectedGateId = gateId;
    this.requestRender();
  }

  hitTest(sx, sy) {
    const pointer = this.hitPointers.find((e) => Math.hypot(sx - e.sx, sy - e.sy) <= POINTER_RADIUS + 6);
    if (pointer) return { kind: 'event', data: pointer.event };
    if (this.showMystic) {
      for (let i = this.hitGates.length - 1; i >= 0; i -= 1) {
        const g = this.hitGates[i];
        if (Math.hypot(sx - g.sx, sy - g.sy) <= g.radius) return { kind: 'gate', data: g.gate };
      }
      for (let i = this.hitRealms.length - 1; i >= 0; i -= 1) {
        const r = this.hitRealms[i];
        if (Math.hypot(sx - r.sx, sy - r.sy) <= r.radius) return { kind: 'realm', data: r.realm };
      }
    }
    for (let i = this.hitCities.length - 1; i >= 0; i -= 1) {
      const c = this.hitCities[i];
      if (Math.hypot(sx - c.sx, sy - c.sy) <= 17) return { kind: 'city', data: c.city };
      if (c.box && sx >= c.box.x && sx <= c.box.x + c.box.w && sy >= c.box.y && sy <= c.box.y + c.box.h) {
        return { kind: 'city', data: c.city };
      }
    }
    if (this.showTravellers) {
      for (let i = this.hitTravellers.length - 1; i >= 0; i -= 1) {
        const t = this.hitTravellers[i];
        if (Math.hypot(sx - t.sx, sy - t.sy) <= 13) return { kind: 'traveller', data: t.traveller };
      }
    }
    return null;
  }

  /** Fingers miss small pins: picks the closest selectable marker within `radius` screen pixels. */
  hitTestNearest(sx, sy, radius) {
    let best = null;
    let bestDist = radius;
    const consider = (list, kind, key) => {
      for (let i = 0; i < list.length; i += 1) {
        const d = Math.hypot(sx - list[i].sx, sy - list[i].sy);
        if (d < bestDist) {
          bestDist = d;
          best = { kind, data: list[i][key] };
        }
      }
    };
    consider(this.hitCities, 'city', 'city');
    if (this.showMystic) {
      consider(this.hitRealms, 'realm', 'realm');
      consider(this.hitGates, 'gate', 'gate');
    }
    return best;
  }

  requestRender() {
    this.dirty = true;
    this.scheduleFrame();
  }

  scheduleFrame() {
    if (this.rafId || this.destroyed || this.paused || this.docHidden) return;
    this.rafId = window.requestAnimationFrame((ts) => this.tick(ts));
  }

  tick(ts) {
    this.rafId = 0;
    if (this.destroyed || this.paused || this.docHidden) return;
    const dt = this.lastTime ? Math.min(0.05, (ts - this.lastTime) / 1000) : 0.016;
    this.lastTime = ts;

    const animating = this.camera.step(dt, this.reducedMotion);
    this.enforceMapFrame();
    if (animating) this.dirty = true;
    this.trackMotion(ts);
    if (this.tilesPending && !this.isMoving) this.dirty = true;

    const animateQi = !this.reducedMotion && this.showLeyLines && this.sampledLeyLines.length > 0 && Boolean(this.scene);
    if (animateQi) {
      if (this.dirty || animating || !this.lastQiRenderTs) {
        this.qiTime += dt * 0.14;
      } else if (ts - this.lastQiRenderTs >= this.budget.qiFrameMs) {
        this.qiTime += Math.min(0.1, (ts - this.lastQiRenderTs) / 1000) * 0.14;
        this.dirty = true;
      }
    }

    if (this.dirty) {
      this.dirty = false;
      this.draw();
      if (animateQi) this.lastQiRenderTs = ts;
    }

    if (animating || animateQi || this.tilesPending) this.scheduleFrame();
  }

  trackMotion(ts) {
    const { x, y, zoom } = this.cam;
    const last = this.lastView;
    const movedPx = Math.max(Math.abs(x - last.x) * zoom, Math.abs(y - last.y) * zoom, Math.abs(zoom / last.zoom - 1) * this.viewW / 2);
    if (movedPx > MOVING_PX) this.movedAt = ts;
    this.isMoving = ts - this.movedAt < SETTLE_MS;
    this.lastView = { x, y, zoom };
  }

  draw() {
    const ctx = this.ctx;
    const p = this.palette;
    if (!ctx || !p) return;

    this.frameCenterShift = this.computeCenterShift();
    try {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = p.scrollSea;
      ctx.fillRect(0, 0, this.viewW, this.viewH);

      // 1. World-space procedural geography & vector layers
      const { shiftX, shiftY } = this.frameCenterShift;
      ctx.save();
      ctx.translate(this.viewW / 2 + shiftX, this.viewH / 2 + shiftY);
      ctx.scale(this.cam.zoom, this.cam.zoom);
      ctx.translate(-this.cam.x, -this.cam.y);

      this.drawGeographyCached(ctx, p);
      if (this.scene) {
        if (this.showFactions) {
          this.drawFactionWashWorld(ctx);
          this.drawFactionBordersWorld(ctx, p);
        }
        if (this.showLeyLines) this.drawLeyLinesWorld(ctx, p);
        if (this.showFogOfWar) this.drawFogOfWarWorld(ctx, p);
        this.drawRoutesWorld(ctx, p);
      }
      ctx.restore();

      // 2. Screen-space celestial wash, then crisp markers, labels, travellers & HUD flourishes
      this.drawCelestialWashScreen(ctx);
      this.hitCities = [];
      this.hitRealms = [];
      this.hitGates = [];
      this.hitTravellers = [];
      this.hitPointers = [];
      if (this.scene) {
        this.drawRegionLabelsScreen(ctx, p);
        this.drawRouteDayPills(ctx, p);
        this.drawLandmarksScreen(ctx, p);
        if (this.showTravellers) this.drawTravellersScreen(ctx, p);
        if (this.showMystic) {
          this.drawRealmsScreen(ctx, p);
          this.drawGatesScreen(ctx, p);
        }
        this.drawCitiesScreen(ctx, p);
        this.drawEventPointers(ctx, p);
      }
    } finally {
      this.frameCenterShift = null;
    }
  }

  /** Screen-space tint for the active phenomenon. Drawn after the map so labels stay readable. */
  drawCelestialWashScreen(ctx) {
    const wash = CELESTIAL_WASHES[this.scene?.mystic?.celestial?.code];
    if (!wash) return;
    ctx.save();
    if (wash.mode === 'sea') {
      const sea = this.worldToScreen(EAST_SEA_POINT.x, EAST_SEA_POINT.y);
      const dirX = sea.sx - this.viewW / 2;
      const dirY = sea.sy - this.viewH / 2;
      const len = Math.hypot(dirX, dirY) || 1;
      const reach = Math.max(this.viewW, this.viewH);
      const gradient = ctx.createLinearGradient(
        this.viewW / 2 - (dirX / len) * reach,
        this.viewH / 2 - (dirY / len) * reach,
        this.viewW / 2 + (dirX / len) * reach,
        this.viewH / 2 + (dirY / len) * reach,
      );
      gradient.addColorStop(0, withAlpha(wash.color, 0));
      gradient.addColorStop(0.45, withAlpha(wash.color, 0.02));
      gradient.addColorStop(1, wash.color);
      ctx.fillStyle = gradient;
    } else {
      ctx.fillStyle = wash.color;
    }
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    ctx.restore();
  }

  /**
   * The world is far too large for one full-size bitmap. A small overview of everything is always
   * underneath; sharp tiles are painted over it for the part in view.
   *
   * Drawing calls only record work that the GPU does later, so timing them here says nothing about the real
   * cost of a tile (most of a frame). Hence one tile per frame, and none while the view is moving.
   */
  drawGeographyCached(ctx, p) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      this.drawGeographyWorld(ctx, p);
      return;
    }
    const W = this.mapW;
    const H = this.mapH;
    if (!this.geoOverview) {
      const scale = Math.min(1, Math.sqrt(this.budget.overviewPx / (W * H)));
      const canvas = this.paintGeography(p, { x: 0, y: 0, w: W, h: H }, scale);
      if (!canvas) {
        this.drawGeographyWorld(ctx, p);
        return;
      }
      this.geoOverview = { canvas, scale };
    }
    ctx.drawImage(this.geoOverview.canvas, 0, 0, W, H);

    const pixelsPerUnit = this.cam.zoom * this.dpr;
    this.tilesPending = false;
    if (pixelsPerUnit <= this.geoOverview.scale * 1.15) return;
    const a = this.screenToWorld(0, 0);
    const b = this.screenToWorld(this.viewW, this.viewH);
    const cellsInView = (scale) => {
      const size = TILE_PX / scale;
      const lastCol = Math.ceil(W / size) - 1;
      const lastRow = Math.ceil(H / size) - 1;
      const col0 = clamp(Math.floor(a.wx / size), 0, lastCol);
      const col1 = clamp(Math.floor(b.wx / size), 0, lastCol);
      const row0 = clamp(Math.floor(a.wy / size), 0, lastRow);
      const row1 = clamp(Math.floor(b.wy / size), 0, lastRow);
      return { col0, col1, row0, row1, lastCol, lastRow };
    };
    const pixelsOf = (cells) => (cells.col1 - cells.col0 + 1) * (cells.row1 - cells.row0 + 1) * TILE_PX ** 2;

    let scale = 0;
    let cells = null;
    for (const candidate of TILE_SCALES) {
      const inView = cellsInView(candidate);
      if (pixelsOf(inView) > this.budget.tilePx) break;
      scale = candidate;
      cells = inView;
      if (candidate >= pixelsPerUnit * 0.8) break;
    }
    if (scale <= this.geoOverview.scale) return;

    const visible = [];
    for (let row = cells.row0; row <= cells.row1; row += 1) {
      for (let col = cells.col0; col <= cells.col1; col += 1) visible.push([col, row]);
    }
    let canPaint = !this.isMoving;
    const missing = visible.filter(([col, row]) => !this.reuseTile(scale, col, row));
    if (missing.length && canPaint) {
      this.addTile(p, scale, ...missing.shift());
      canPaint = false;
    }
    if (missing.length) {
      this.tilesPending = true;
      // Tiles of another sharpness stand in for the missing ones, coarse ones first.
      const others = [...this.geoTiles.values()].filter((t) => t.scale !== scale
        && t.rect.x < b.wx && t.rect.x + t.rect.w > a.wx && t.rect.y < b.wy && t.rect.y + t.rect.h > a.wy);
      for (const t of others.sort((t1, t2) => t1.scale - t2.scale)) this.drawTile(ctx, t);
    }
    for (const [col, row] of visible) {
      const tile = this.geoTiles.get(tileKey(scale, col, row));
      if (tile) this.drawTile(ctx, tile);
    }

    // With the view complete, get the tiles just outside it ready so that a drag starts out sharp.
    const ring = {
      col0: Math.max(0, cells.col0 - 1),
      col1: Math.min(cells.lastCol, cells.col1 + 1),
      row0: Math.max(0, cells.row0 - 1),
      row1: Math.min(cells.lastRow, cells.row1 + 1),
    };
    if (!this.tilesPending && pixelsOf(ring) <= this.budget.tilePx) {
      for (let row = ring.row0; row <= ring.row1; row += 1) {
        for (let col = ring.col0; col <= ring.col1; col += 1) {
          if (this.reuseTile(scale, col, row)) continue;
          if (canPaint) this.addTile(p, scale, col, row);
          else this.tilesPending = true;
          canPaint = false;
        }
      }
    }
    // Map keeps insertion order and tiles in use were just re-inserted, so the first ones are the oldest.
    for (const [key, tile] of this.geoTiles) {
      if (this.geoTilePx <= this.budget.tilePx) break;
      this.geoTiles.delete(key);
      this.geoTilePx -= tile.canvas.width * tile.canvas.height;
    }
  }

  drawTile(ctx, { canvas, rect }) {
    ctx.drawImage(canvas, rect.x, rect.y, rect.w, rect.h);
  }

  /** Whether the tile is cached; marks it as the most recently used. */
  reuseTile(scale, col, row) {
    const key = tileKey(scale, col, row);
    const tile = this.geoTiles.get(key);
    if (!tile) return false;
    this.geoTiles.delete(key);
    this.geoTiles.set(key, tile);
    return true;
  }

  addTile(p, scale, col, row) {
    const size = TILE_PX / scale;
    const x = col * size;
    const y = row * size;
    const rect = { x, y, w: Math.min(size, this.mapW - x), h: Math.min(size, this.mapH - y) };
    const canvas = this.paintGeography(p, rect, scale);
    if (!canvas) return;
    this.geoTiles.set(tileKey(scale, col, row), { canvas, rect, scale });
    this.geoTilePx += canvas.width * canvas.height;
  }

  paintGeography(p, rect, scale) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(rect.w * scale));
    canvas.height = Math.max(1, Math.round(rect.h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(canvas.width / rect.w, canvas.height / rect.h);
    ctx.translate(-rect.x, -rect.y);
    this.drawGeographyWorld(ctx, p, rect, scale);
    return canvas;
  }

  /** Coasts near `rect`: stroking all 22 000 points of them for every tile is what the GPU chokes on. */
  landPath(rect) {
    this.coasts ??= [...this.geo.landmasses, ...this.geo.islands.map((isl) => isl.pts)].map((pts) => ({ pts, box: boundsOf(pts) }));
    const view = { x0: rect.x - COAST_PAD, y0: rect.y - COAST_PAD, x1: rect.x + rect.w + COAST_PAD, y1: rect.y + rect.h + COAST_PAD };
    return outlinePath(this.coasts.filter(({ box }) => overlapsBox(box, view)).map(({ pts }) => clipRing(pts, view)));
  }

  rockPath(near) {
    return outlinePath(this.geo.rocks.filter((pts) => near(pts[0][0], pts[0][1], 50)));
  }

  drawGeographyWorld(ctx, p, rect = { x: 0, y: 0, w: this.mapW, h: this.mapH }, scale = 1) {
    const W = this.mapW;
    const H = this.mapH;
    const g = this.geo;
    const sx = (v) => v + HOME_SHIFT.x;
    const sy = (v) => v + HOME_SHIFT.y;
    const near = (x, y, pad) => x > rect.x - pad && x < rect.x + rect.w + pad && y > rect.y - pad && y < rect.y + rect.h + pad;
    const nearBox = (shape, pad) => overlapsBox((shape.box ??= boundsOf(shape.pts)), {
      x0: rect.x - pad, y0: rect.y - pad, x1: rect.x + rect.w + pad, y1: rect.y + rect.h + pad,
    });
    const land = this.landPath(rect);

    // Open sea, then shallow-water lines around every coast, then the land on top of them
    ctx.fillStyle = p.scrollSea;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const [reach, ink] of [[34, 0.16], [14, 0.3]]) {
      ctx.lineWidth = reach * 2 + 2.6;
      ctx.strokeStyle = withAlpha(p.azure, ink);
      ctx.stroke(land);
      ctx.lineWidth = reach * 2;
      ctx.strokeStyle = p.scrollSea;
      ctx.stroke(land);
    }

    ctx.fillStyle = p.scrollBg;
    ctx.fill(land);

    // Painterly regional washes, kept on land by the clip
    ctx.save();
    ctx.clip(land);
    for (const [x, y, r, col, alpha] of [
      [sx(320), sy(580), 620, p.gold, 0.16], [sx(1420), sy(840), 480, p.jade, 0.11], [sx(640), sy(1120), 420, p.jade, 0.12], [sx(1080), sy(1460), 620, p.jade, 0.14],
      [1340, 1960, 560, p.gold, 0.28], [1800, 1860, 300, p.gold, 0.2], [900, 1080, 420, p.jade, 0.13], [1640, 760, 420, p.jade, 0.12],
      [560, 2900, 420, p.gold, 0.22], [1150, 2960, 420, p.jade, 0.13], [700, 3500, 380, p.crimson, 0.1], [2660, 3260, 420, p.gold, 0.18], [2660, 3240, 260, p.crimson, 0.08],
      [3640, 3060, 420, p.jade, 0.17], [4140, 3640, 200, p.crimson, 0.16], [6080, 1080, 520, p.jade, 0.11], [5900, 1380, 240, p.crimson, 0.14], [6700, 760, 340, p.violet, 0.09],
      [6100, 2060, 420, p.jade, 0.17], [6640, 2360, 420, p.jade, 0.2], [6340, 2900, 300, p.gold, 0.1], [5400, 3500, 460, p.crimson, 0.15], [5800, 3300, 260, p.gold, 0.12],
      [1880 + HOME_SHIFT.x, 1510 + HOME_SHIFT.y, 185, p.crimson, 0.2], [sx(2340), sy(150), 175, p.gold, 0.2], [sx(130), sy(480), 165, p.crimson, 0.24], [sx(1380), sy(1740), 260, p.violet, 0.26],
    ]) {
      if (!near(x, y, r)) continue;
      const grad = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
      grad.addColorStop(0, withAlpha(col, alpha * 0.8));
      grad.addColorStop(1, withAlpha(col, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Ink gathers along the inside of every coast
    for (const [reach, ink] of [[46, 0.07], [24, 0.09], [9, 0.13]]) {
      ctx.lineWidth = reach * 2;
      ctx.strokeStyle = withAlpha(p.inkMuted, ink);
      ctx.stroke(land);
    }
    // Frost on the northern sickle and the land of endless night
    const frost = ctx.createLinearGradient(0, 160, 0, 900);
    frost.addColorStop(0, p.ice);
    frost.addColorStop(1, withAlpha(p.azure, 0));
    ctx.fillStyle = frost;
    ctx.fillRect(rect.x, 0, rect.w, 900);
    if (near(2060, 3900, 480)) {
      const night = ctx.createRadialGradient(2060, 3900, 60, 2060, 3900, 460);
      night.addColorStop(0, withAlpha(p.azure, 0.22));
      night.addColorStop(1, withAlpha(p.azure, 0));
      ctx.fillStyle = night;
      ctx.fillRect(1600, 3440, 920, 820);
    }
    ctx.restore();

    if (this.grain) {
      ctx.fillStyle = this.grain;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    }

    ctx.strokeStyle = withAlpha(p.inkMuted, 0.62);
    ctx.lineWidth = Math.max(1.6, 1.4 / scale);
    ctx.stroke(land);
    ctx.fillStyle = withAlpha(p.inkMuted, 0.42);
    ctx.fill(this.rockPath(near));

    // Classical sea wave brush strokes (Thủy Ba Văn)
    ctx.strokeStyle = withAlpha(p.scrollWave, 0.72);
    ctx.lineWidth = 1.45;
    for (const w of g.waves) {
      if (!near(w.x, w.y, 90)) continue;
      ctx.beginPath();
      ctx.moveTo(w.x, w.y);
      ctx.quadraticCurveTo(w.x + w.span * 0.5, w.y - 7, w.x + w.span, w.y);
      ctx.quadraticCurveTo(w.x + w.span * 1.5, w.y + 7, w.x + w.span * 2, w.y);
      ctx.moveTo(w.x + w.span * 0.25, w.y + 6);
      ctx.quadraticCurveTo(w.x + w.span * 0.8, w.y + 2, w.x + w.span * 1.35, w.y + 6);
      ctx.stroke();
    }

    for (const isl of g.islands) {
      if (isl.ridge.length && near(isl.ridge[0].x, isl.ridge[0].y, 400)) this.drawMountainsBatch(ctx, isl.ridge, p, near, scale);
    }

    // Whirlpool rings (Dragon Palace & Guixu, the sunken kingdom, the ghost triangle)
    for (const [cx, cy, r1, r2] of [[sx(2140), sy(980), 68, 36], [sx(2220), sy(1260), 78, 40], [250, 1560, 74, 38], [5900, 2640, 60, 30]]) {
      if (!near(cx, cy, r1 + 4)) continue;
      ctx.save();
      ctx.setLineDash([10, 6]);
      ctx.strokeStyle = withAlpha(p.azure, 0.52);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, r1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = p.ice;
      ctx.beginPath();
      ctx.arc(cx, cy, r2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Great Lakes & Spirit Marshes
    for (const lake of g.lakes) {
      if (!nearBox(lake, 4)) continue;
      tracePolyline(ctx, lake.pts, true);
      ctx.fillStyle = p.scrollSea;
      ctx.fill();
      ctx.strokeStyle = withAlpha(p.azure, 0.48);
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    this.drawTerrainMarks(ctx, p, near, scale);

    // Major rivers (soft outer bed + crisp inner ink current + gleaming center sheen + calligraphy name)
    for (const river of g.rivers) {
      if (!nearBox(river, 120)) continue;
      for (const [col, alpha, width] of [
        [p.azure, 0.12, river.width * 2.6],
        [p.azure, 0.4, river.width],
        [p.ice, 0.3, Math.max(0.8, river.width * 0.32)],
      ]) {
        tracePolyline(ctx, river.pts);
        ctx.strokeStyle = withAlpha(col, alpha);
        ctx.lineWidth = width;
        ctx.stroke();
      }
      const lp = scale >= 0.5 && river.labelAt != null ? river.pts[river.labelAt] : null;
      if (lp) {
        ctx.font = `italic 600 12.5px ${p.fontDisplay}`;
        ctx.fillStyle = withAlpha(p.azure, 0.72);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(river.name, lp[0], lp[1] - 11);
      }
    }

    // Desert dune lines
    ctx.strokeStyle = withAlpha(p.gold, 0.4);
    ctx.lineWidth = 1.4;
    for (const d of g.dunes) {
      if (!near(d.x, d.y, 90)) continue;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.quadraticCurveTo(d.x + d.len * 0.5, d.y - d.h, d.x + d.len, d.y);
      ctx.stroke();
    }

    this.drawMountainsBatch(ctx, g.mountains, p, near, scale);

    // Arcane rings (Starfall Desert & White Tiger Desert, the Eye of Sand)
    for (const [cx, cy, r, col] of [
      [sx(480), sy(240), 52, p.violet], [sx(430), sy(260), 26, p.violet], [sx(150), sy(860), 54, p.gold], [sx(210), sy(900), 28, p.gold],
      [430, 2980, 46, p.gold], [430, 2980, 30, p.crimson], [430, 2980, 14, p.gold],
    ]) {
      if (!near(cx, cy, r + 4)) continue;
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = withAlpha(col, 0.48);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Northern Big Dipper constellation
    if (near(g.dipper[3][0], g.dipper[3][1], 320)) {
      ctx.save();
      ctx.setLineDash([5, 4]);
      tracePolyline(ctx, g.dipper);
      ctx.strokeStyle = withAlpha(p.azure, 0.58);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = p.azure;
      for (const pt of g.dipper) {
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Double classical scroll border
    ctx.strokeStyle = withAlpha(p.borderStrong, 0.62);
    ctx.lineWidth = 5;
    ctx.strokeRect(20, 20, W - 40, H - 40);
    ctx.strokeStyle = withAlpha(p.gold, 0.5);
    ctx.lineWidth = 2;
    ctx.strokeRect(34, 34, W - 68, H - 68);

    this.drawCompassRose(ctx, p, 4720, 2760, 2, near);
  }

  /** Thousands of tiny trees and hills, each kind drawn as one path. */
  drawTerrainMarks(ctx, p, near, scale) {
    ctx.beginPath();
    for (const t of this.geo.trees) {
      if (!near(t.x, t.y, 12)) continue;
      ctx.moveTo(t.x - t.r * 0.62, t.y);
      ctx.quadraticCurveTo(t.x - t.r * 0.5, t.y - t.r * 0.9, t.x, t.y - t.r * 1.9);
      ctx.quadraticCurveTo(t.x + t.r * 0.5, t.y - t.r * 0.9, t.x + t.r * 0.62, t.y);
      ctx.closePath();
    }
    ctx.fillStyle = withAlpha(p.mtDark, 0.34);
    ctx.fill();
    ctx.beginPath();
    for (const k of this.geo.knolls) {
      if (!near(k.x, k.y, 14)) continue;
      ctx.moveTo(k.x - k.r, k.y);
      ctx.quadraticCurveTo(k.x - k.r * 0.3, k.y - k.r * 1.15, k.x + k.r * 0.1, k.y - k.r * 1.1);
      ctx.quadraticCurveTo(k.x + k.r * 0.5, k.y - k.r * 0.7, k.x + k.r, k.y);
    }
    ctx.strokeStyle = withAlpha(p.inkMuted, 0.42);
    ctx.lineWidth = Math.max(1.1, 0.8 / scale);
    ctx.stroke();
  }

  drawCompassRose(ctx, p, x, y, size, near) {
    if (!near(x, y, 90 * size)) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    ctx.globalAlpha = 0.42;
    ctx.strokeStyle = p.borderStrong;
    ctx.lineWidth = 1.2;
    for (const r of [52, 40]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, -52); ctx.lineTo(0, 52);
    ctx.moveTo(-52, 0); ctx.lineTo(52, 0);
    ctx.stroke();
    ctx.fillStyle = p.inkMuted;
    ctx.font = `400 18px ${p.fontBrush}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('北', 0, -64);
    ctx.fillText('南', 0, 66);
    ctx.fillText('東', 64, 0);
    ctx.fillText('西', -64, 0);
    ctx.restore();
  }

  /** Names of continents (far out) or regions and seas (closer), widely spaced like on an old atlas. */
  drawRegionLabelsScreen(ctx, p) {
    const zoom = this.cam.zoom;
    const far = zoom < CONTINENT_LABEL_ZOOM;
    const fade = far ? 0.88 : clamp(1.15 - zoom * 0.62, 0.16, 0.6);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = far ? p.ink : p.inkSecondary;
    const placed = [];
    for (const label of far ? CONTINENT_LABELS : REGION_LABELS) {
      const { sx, sy } = this.worldToScreen(label.x, label.y);
      if (sx < -200 || sx > this.viewW + 200 || sy < -40 || sy > this.viewH + 40) continue;
      const size = far ? clamp(70 * zoom, 9.5, 17) : clamp(label.size * 0.95 * zoom, 11, 34);
      ctx.globalAlpha = fade;
      ctx.font = `400 ${size}px ${p.fontDisplay}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${size * (far ? 0.12 : 0.32)}px`;
      const half = ctx.measureText(label.text).width / 2 + 4;
      if (placed.some((b) => Math.abs(b.sx - sx) < b.half + half && Math.abs(b.sy - sy) < size + 3)) continue;
      placed.push({ sx, sy, half });
      ctx.fillText(label.text, sx, sy);
    }
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.restore();
  }

  drawMountainsBatch(ctx, peaks, p, near, scale) {
    const showHatch = scale >= 1;
    for (const m of peaks) {
      if (!near(m.x, m.y, 110)) continue;
      const topX = m.x + m.skew;
      const topY = m.y - m.h;
      const leftX = m.x - m.w;
      const rightX = m.x + m.w;
      const style = m.style || 'ink';
      let baseCol = m.layer === 0 ? p.mtLight : m.layer === 1 ? p.mtMid : p.mtDark;
      if (style === 'jade' && m.layer >= 1) baseCol = p.jade;
      else if (style === 'volcanic' && m.layer >= 1) baseCol = p.crimson;
      const fill = withAlpha(baseCol, m.layer === 0 ? 0.30 : m.layer === 1 ? (style === 'ink' ? 0.42 : 0.24) : (style === 'ink' ? 0.48 : 0.30));
      const stroke = m.layer === 0 ? withAlpha(p.inkMuted, 0.16) : withAlpha(p.inkMuted, 0.42);

      // Soft mountain-base mist puff
      if (m.layer === 2) {
        ctx.fillStyle = withAlpha(p.mist || p.surfaceElevated, 0.26);
        ctx.beginPath();
        ctx.ellipse(m.x, m.y + 2, m.w * 0.92, Math.max(4, m.h * 0.18), 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.moveTo(leftX, m.y);
      ctx.quadraticCurveTo(m.x - m.w * 0.35, m.y - m.h * 0.32, topX, topY);
      ctx.quadraticCurveTo(m.x + m.w * 0.35, m.y - m.h * 0.30, rightX, m.y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();

      // Sunlit / ink-shaded ridge split
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.lineTo(m.x + m.w * m.ridgeOffset, m.y);
      ctx.lineTo(rightX, m.y);
      ctx.quadraticCurveTo(m.x + m.w * 0.35, m.y - m.h * 0.30, topX, topY);
      ctx.closePath();
      ctx.fillStyle = withAlpha(p.mtDark, m.layer === 2 ? 0.24 : 0.12);
      ctx.fill();

      // Snow ridge caps on northern / Kunlun peaks
      if (style === 'snow' && m.layer >= 1) {
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.lineTo(topX - m.w * 0.26, topY + m.h * 0.32);
        ctx.lineTo(topX + m.w * 0.04, topY + m.h * 0.26);
        ctx.lineTo(topX + m.w * 0.24, topY + m.h * 0.34);
        ctx.closePath();
        ctx.fillStyle = withAlpha(p.ice, 0.78);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.moveTo(leftX, m.y);
      ctx.quadraticCurveTo(m.x - m.w * 0.35, m.y - m.h * 0.32, topX, topY);
      ctx.quadraticCurveTo(m.x + m.w * 0.35, m.y - m.h * 0.30, rightX, m.y);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = m.layer === 2 ? 1.45 : 1;
      ctx.stroke();

      if (showHatch && m.layer >= 1) {
        ctx.strokeStyle = withAlpha(p.inkMuted, 0.22);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(topX + m.w * 0.08, topY + m.h * 0.22);
        ctx.lineTo(topX + m.w * 0.22, m.y - m.h * 0.18);
        ctx.moveTo(topX + m.w * 0.22, topY + m.h * 0.45);
        ctx.lineTo(topX + m.w * 0.42, m.y - m.h * 0.12);
        ctx.stroke();
      }
    }
  }

  drawFactionWashWorld(ctx) {
    const cities = this.scene.cities || [];
    if (!cities.length) return;
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      this.renderFactionWashInto(ctx, cities);
      return;
    }
    const cacheKey = `${this.mapW}x${this.mapH}:${this.showFogOfWar ? 'fog' : 'clear'}:${this.factionSig}`;
    if (!this.factionCacheCanvas || this.factionCacheKey !== cacheKey) {
      const off = this.factionCacheCanvas || document.createElement('canvas');
      const scale = this.budget.factionScale;
      off.width = Math.round(this.mapW * scale);
      off.height = Math.round(this.mapH * scale);
      const octx = off.getContext('2d');
      if (octx) {
        octx.scale(scale, scale);
        this.renderFactionWashInto(octx, cities);
        this.factionCacheCanvas = off;
        this.factionCacheKey = cacheKey;
      } else {
        this.renderFactionWashInto(ctx, cities);
        return;
      }
    }
    ctx.drawImage(this.factionCacheCanvas, 0, 0, this.mapW, this.mapH);
  }

  drawFogOfWarWorld(ctx, p) {
    const cities = this.scene?.cities || [];
    if (!cities.length) return;
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;

    const scale = 0.16;
    const fw = Math.max(1, Math.round(this.mapW * scale));
    const fh = Math.max(1, Math.round(this.mapH * scale));
    const cacheKey = `${fw}x${fh}:${this.fogSig}`;
    if (!this.fogCanvas || this.fogCacheKey !== cacheKey) {
      const off = this.fogCanvas || document.createElement('canvas');
      off.width = fw;
      off.height = fh;
      const fctx = off.getContext('2d');
      if (!fctx) return;
      fctx.globalCompositeOperation = 'source-over';
      fctx.clearRect(0, 0, fw, fh);
      fctx.imageSmoothingEnabled = true;
      fctx.drawImage(this.cloudCanvas ??= buildClouds(p.scrollSea), 0, 0, fw, fh);

      fctx.globalCompositeOperation = 'destination-out';
      for (const c of cities) {
        if (c.discovered === false && c.id !== this.scene.currentCityId) continue;
        const cx = (c.x + this.offsetX) * scale;
        const cy = (c.y + this.offsetY) * scale;
        const r = (c.id === this.scene.currentCityId ? 330 : 275) * scale;
        const grad = fctx.createRadialGradient(cx, cy, r * 0.42, cx, cy, r);
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(0.62, 'rgba(0,0,0,0.88)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        fctx.fillStyle = grad;
        fctx.beginPath();
        fctx.arc(cx, cy, r, 0, Math.PI * 2);
        fctx.fill();
      }
      fctx.globalCompositeOperation = 'source-over';
      this.fogCanvas = off;
      this.fogCacheKey = cacheKey;
    }

    ctx.drawImage(this.fogCanvas, 0, 0, this.mapW, this.mapH);
  }

  /** Dashed frontier wherever the lands of two factions meet; rebuilt only when ownership or discovery changes. */
  drawFactionBordersWorld(ctx, p) {
    const key = `${this.showFogOfWar}:${this.factionSig}`;
    if (this.borderKey !== key) {
      this.borderKey = key;
      this.borderPath = this.buildFactionBorders();
    }
    const zoom = this.cam.zoom;
    ctx.save();
    ctx.setLineDash([9 / zoom, 6 / zoom]);
    ctx.lineWidth = 1.5 / zoom;
    ctx.strokeStyle = withAlpha(p.crimson, 0.5);
    ctx.stroke(this.borderPath);
    ctx.restore();
  }

  buildFactionBorders() {
    const reach = 210;
    const step = 12;
    const path = new Path2D();
    const wobble = makePatchNoise(337);
    const coasts = [...this.geo.landmasses, ...this.geo.islands.map((isl) => isl.pts)];
    const seats = (this.scene.cities || [])
      .filter((c) => c.factionColor && !(this.showFogOfWar && c.discovered === false))
      .map((c) => ({ ...this.cityWorldPos(c), color: c.factionColor }));
    for (let i = 0; i < seats.length; i += 1) {
      for (let j = i + 1; j < seats.length; j += 1) {
        const a = seats[i];
        const b = seats[j];
        const gap = Math.hypot(b.wx - a.wx, b.wy - a.wy);
        if (a.color === b.color || gap < 1 || gap >= reach * 2) continue;
        const half = Math.sqrt(reach * reach - (gap * gap) / 4);
        const ux = -(b.wy - a.wy) / gap;
        const uy = (b.wx - a.wx) / gap;
        let drawing = false;
        for (let t = -half; t <= half; t += step) {
          const x = (a.wx + b.wx) / 2 + ux * t;
          const y = (a.wy + b.wy) / 2 + uy * t;
          const own = Math.hypot(x - a.wx, y - a.wy) - 0.5;
          const isFrontier = seats.every((c) => c === a || c === b || Math.hypot(x - c.wx, y - c.wy) >= own)
            && coasts.some((ring) => isInside(ring, x, y));
          if (isFrontier) {
            const px = x + (wobble(x / 40, y / 40) - 0.5) * 26;
            const py = y + (wobble(x / 40 + 20, y / 40 + 20) - 0.5) * 26;
            if (drawing) path.lineTo(px, py);
            else path.moveTo(px, py);
          }
          drawing = isFrontier;
        }
      }
    }
    return path;
  }

  renderFactionWashInto(ctx, cities) {
    const alpha = 0.09;
    for (const city of cities) {
      if (!city.factionColor) continue;
      if (this.showFogOfWar && city.discovered === false) continue;
      const { wx, wy } = this.cityWorldPos(city);
      const r = city.id <= 20 ? 96 : 138;
      const grad = ctx.createRadialGradient(wx, wy, 10, wx, wy, r);
      grad.addColorStop(0, withAlpha(city.factionColor, alpha));
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(wx, wy, r, 0, Math.PI * 2);
      ctx.fill();

      if (city.tier === 'capital') {
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = withAlpha(city.factionColor, 0.20);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(wx, wy, r * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  drawLeyLinesWorld(ctx, p) {
    for (const line of this.sampledLeyLines) {
      const sampled = line.sampled;
      const col = this.elementColor(line.element);

      // Delicate mystical silk aura
      ctx.strokeStyle = withAlpha(col, 0.08);
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.stroke(line.path);

      // Core dashed vein
      ctx.save();
      ctx.setLineDash([10, 9]);
      ctx.strokeStyle = withAlpha(col, 0.38);
      ctx.lineWidth = 1.5;
      ctx.stroke(line.path);
      ctx.restore();

      // Traveling qi-motes
      if (sampled.length > 2) {
        const idxA = Math.floor((this.qiTime % 1) * (sampled.length - 1));
        const idxB = Math.floor(((this.qiTime + 0.5) % 1) * (sampled.length - 1));
        ctx.fillStyle = p.surfaceElevated;
        for (const idx of [idxA, idxB]) {
          const [qx, qy] = sampled[idx];
          ctx.beginPath();
          ctx.arc(qx, qy, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }
    }
  }

  buildActiveHighlight() {
    let focusCityId = null;

    if (this.hovered?.kind === 'city') {
      focusCityId = this.hovered.data.id;
    } else if (this.routeFocusActive && !this.selectedRealmCode && !this.selectedGateId && this.selectedCityId) {
      focusCityId = this.selectedCityId;
    }

    const cacheKey = `${this.sceneVersion}:${focusCityId ?? 'none'}`;
    if (this.highlightCache.key === cacheKey && this.highlightCache.value) {
      return this.highlightCache.value;
    }

    const pathEdges = new Set();
    const neighborEdges = new Set();
    const cityById = this.cityById;

    if (focusCityId != null) {
      const routes = this.scene.routes || [];
      for (let i = 0; i < routes.length; i += 1) {
        const r = routes[i];
        if (r.fromId === focusCityId || r.toId === focusCityId) {
          neighborEdges.add(`${Math.min(r.fromId, r.toId)}-${Math.max(r.fromId, r.toId)}`);
        }
      }
      const sel = cityById.get(focusCityId);
      if (sel && sel.id !== this.scene.currentCityId) {
        const pathIds = sel.quotes?.[0]?.pathNodeIds || [];
        for (let i = 0; i < pathIds.length - 1; i += 1) {
          const a = pathIds[i];
          const b = pathIds[i + 1];
          pathEdges.add(`${Math.min(a, b)}-${Math.max(a, b)}`);
        }
      }
    }

    const value = { cityById, pathEdges, neighborEdges, focusCityId };
    this.highlightCache.key = cacheKey;
    this.highlightCache.value = value;
    return value;
  }

  drawRoutesWorld(ctx, p) {
    const { cityById, pathEdges, neighborEdges } = this.buildActiveHighlight();
    for (const r of this.scene.routes || []) {
      const key = `${Math.min(r.fromId, r.toId)}-${Math.max(r.fromId, r.toId)}`;
      const isPath = pathEdges.has(key);
      const isNeighbor = neighborEdges.has(key);
      if (!this.showAllRoutes && !isPath && !isNeighbor) continue;

      const from = cityById.get(r.fromId);
      const to = cityById.get(r.toId);
      if (!from || !to) continue;
      const a = this.cityWorldPos(from);
      const b = this.cityWorldPos(to);
      const isBad = r.danger >= 3 || Boolean(r.blockedReasonVi);
      const isSea = r.kind === 'sea';
      const mx = (a.wx + b.wx) / 2;
      const my = (a.wy + b.wy) / 2 - (isSea ? 26 : 0);

      const traceRoute = () => {
        ctx.beginPath();
        ctx.moveTo(a.wx, a.wy);
        if (isSea) ctx.quadraticCurveTo(mx, my, b.wx, b.wy);
        else ctx.lineTo(b.wx, b.wy);
      };

      ctx.save();
      if (isPath) {
        traceRoute();
        ctx.strokeStyle = withAlpha(p.seal, 0.24);
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.stroke();

        traceRoute();
        ctx.strokeStyle = p.seal;
        ctx.lineWidth = 3.2;
        ctx.stroke();

        // Midpoint directional diamond
        const ang = Math.atan2(b.wy - a.wy, b.wx - a.wx);
        ctx.translate(mx, my);
        ctx.rotate(ang);
        ctx.fillStyle = p.sealInk;
        ctx.beginPath();
        ctx.moveTo(5, 0);
        ctx.lineTo(-4, -3.5);
        ctx.lineTo(-4, 3.5);
        ctx.closePath();
        ctx.fill();
      } else if (isNeighbor) {
        traceRoute();
        ctx.setLineDash([7, 5]);
        ctx.strokeStyle = isBad
          ? withAlpha(p.routeDanger, 0.85)
          : isSea
            ? withAlpha(p.azure, 0.82)
            : withAlpha(p.gold, 0.82);
        ctx.lineWidth = 2.1;
        ctx.stroke();
      } else {
        traceRoute();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = isBad
          ? withAlpha(p.routeDanger, 0.30)
          : isSea
            ? withAlpha(p.azure, 0.28)
            : withAlpha(p.routeStroke, 0.35);
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawRouteDayPills(ctx, p) {
    const { cityById, pathEdges, neighborEdges } = this.buildActiveHighlight();
    if (!pathEdges.size && !neighborEdges.size) return;
    ctx.font = `700 10.5px ${p.fontBody}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const r of this.scene.routes || []) {
      const key = `${Math.min(r.fromId, r.toId)}-${Math.max(r.fromId, r.toId)}`;
      const isPath = pathEdges.has(key);
      const isNeighbor = neighborEdges.has(key) && this.cam.zoom >= 0.72;
      if (!isPath && !isNeighbor) continue;
      const from = cityById.get(r.fromId);
      const to = cityById.get(r.toId);
      if (!from || !to) continue;
      const a = this.worldToScreen(from.x + this.offsetX, from.y + this.offsetY);
      const b = this.worldToScreen(to.x + this.offsetX, to.y + this.offsetY);
      const mx = (a.sx + b.sx) / 2;
      const my = (a.sy + b.sy) / 2 - (r.kind === 'sea' ? 12 * this.cam.zoom : 0);
      const txt = r.blockedReasonVi ? '×' : `${r.days}n`;
      const tw = ctx.measureText(txt).width + 11;
      traceRoundedRect(ctx, mx - tw / 2, my - 8.5, tw, 17, 5);
      ctx.fillStyle = isPath ? p.seal : p.surfaceElevated;
      ctx.fill();
      ctx.strokeStyle = isPath ? p.sealInk : p.borderStrong;
      ctx.lineWidth = isPath ? 1.2 : 1;
      ctx.stroke();
      ctx.fillStyle = isPath ? p.sealInk : p.ink;
      ctx.fillText(txt, mx, my + 0.5);
    }
  }

  drawTravellersScreen(ctx, p) {
    const cityById = this.cityById;
    const far = this.cam.zoom < CONTINENT_LABEL_ZOOM;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of this.scene.travellers || []) {
      const from = cityById.get(t.fromId);
      const to = cityById.get(t.toId);
      if (!from || !to) continue;
      const prog = clamp(Number(t.progress ?? 0.5), 0.12, 0.88);
      const wx = lerp(from.x + this.offsetX, to.x + this.offsetX, prog);
      const wy = lerp(from.y + this.offsetY, to.y + this.offsetY, prog);
      const { sx, sy } = this.worldToScreen(wx, wy);
      if (sx < -30 || sx > this.viewW + 30 || sy < -30 || sy > this.viewH + 30) continue;

      const isArmy = t.kind === 'army';
      const r = far ? 3.5 : isArmy ? 11 : 9.5;
      const col = t.color || (isArmy ? p.seal : t.kind === 'rival' ? p.gold : p.jade);
      ctx.fillStyle = p.surfaceElevated;
      ctx.strokeStyle = col;
      ctx.lineWidth = isArmy ? 2.2 : 1.6;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = col;
      ctx.font = `400 ${isArmy ? 12 : 10.5}px ${p.fontBrush}`;
      if (!far) ctx.fillText(TRAVELLER_GLYPHS[t.kind] || '行', sx, sy + 0.5);

      this.hitTravellers.push({ sx, sy, traveller: t });
    }
  }

  drawRealmsScreen(ctx, p) {
    const realms = this.scene.mystic?.realms || [];
    const showLabelGlobal = this.cam.zoom >= 0.55;
    const far = this.cam.zoom < CONTINENT_LABEL_ZOOM;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const realm of realms) {
      const { sx, sy } = this.worldToScreen(realm.x, realm.y);
      if (sx < -60 || sx > this.viewW + 60 || sy < -60 || sy > this.viewH + 60) continue;

      const isSel = realm.code === this.selectedRealmCode;
      const isHov = this.hovered?.kind === 'realm' && this.hovered.data.code === realm.code;
      const col = this.elementColor(realm.element);
      const soft = this.elementSoft(realm.element);
      const r = isSel ? 15 : isHov ? 14 : far ? 5.5 : 12;

      ctx.save();
      if (!realm.isUnlocked) ctx.globalAlpha = 0.68;

      if (isSel || isHov) {
        ctx.fillStyle = withAlpha(col, 0.24);
        ctx.beginPath();
        ctx.arc(sx, sy, r + 6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Diamond seal
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + r, sy);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - r, sy);
      ctx.closePath();
      ctx.fillStyle = isSel ? soft : p.surfaceElevated;
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = isSel ? 2.4 : 1.6;
      if (!realm.isUnlocked) ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      if (r > 6) {
        ctx.fillStyle = col;
        ctx.font = `400 ${isSel ? 15 : 13}px ${p.fontBrush}`;
        ctx.fillText((realm.nameHan || '').slice(0, 1), sx, sy + 0.5);
      }

      if (realm.cooldownDays > 0 && r > 6) {
        const badge = `${realm.cooldownDays}n`;
        ctx.font = `700 9.5px ${p.fontBody}`;
        ctx.fillStyle = p.surface;
        ctx.fillRect(sx + r - 4, sy - r - 6, 18, 12);
        ctx.fillStyle = p.inkMuted;
        ctx.fillText(badge, sx + r + 5, sy - r + 0.5);
      }

      if (showLabelGlobal || isSel || isHov) {
        ctx.font = `600 10.5px ${p.fontBody}`;
        const tw = ctx.measureText(realm.nameVi).width + 10;
        ctx.fillStyle = withAlpha(p.surfaceElevated, 0.9);
        ctx.fillRect(sx - tw / 2, sy + r + 3, tw, 15);
        ctx.strokeStyle = withAlpha(col, 0.55);
        ctx.lineWidth = 1;
        ctx.strokeRect(sx - tw / 2, sy + r + 3, tw, 15);
        ctx.fillStyle = p.ink;
        ctx.fillText(realm.nameVi, sx, sy + r + 10.5);
      }

      ctx.restore();
      this.hitRealms.push({ sx, sy, radius: r + 8, realm });
    }
  }

  drawLandmarksScreen(ctx, p) {
    if (this.cam.zoom < 0.58) return;
    ctx.save();
    ctx.font = `italic 10px ${p.fontDisplay || p.fontBody}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const lm of LANDMARKS) {
      const { sx, sy } = this.worldToScreen(lm.x, lm.y);
      if (sx < -60 || sx > this.viewW + 60 || sy < -30 || sy > this.viewH + 30) continue;
      if (lm.glyph) {
        ctx.fillStyle = withAlpha(p.gold, 0.58);
        ctx.font = `400 11px ${p.fontBrush}`;
        ctx.fillText(lm.glyph, sx, sy - 9);
      }
      ctx.fillStyle = withAlpha(p.inkMuted, 0.72);
      ctx.font = `italic 10px ${p.fontDisplay || p.fontBody}`;
      ctx.fillText(lm.name, sx, sy + 2);
    }
    ctx.restore();
  }

  drawGatesScreen(ctx, p) {
    const gates = this.scene.gates || [];
    if (!gates.length) return;
    const rankColor = (g) => {
      if (g.isRedGate || g.colorKey === 'crimson') return p.routeDanger;
      if (g.colorKey === 'gold') return p.gold;
      if (g.colorKey === 'violet') return p.violet;
      if (g.colorKey === 'azure') return p.azure;
      return p.jade;
    };
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const gate of gates) {
      const anchor = this.cityById?.get(Number(gate.anchorCityId));
      const hiddenInFog = this.showFogOfWar && anchor && anchor.discovered === false && !gate.isRedGate;
      if (hiddenInFog) continue;
      const { sx, sy } = this.worldToScreen(gate.x, gate.y);
      if (sx < -40 || sx > this.viewW + 40 || sy < -40 || sy > this.viewH + 40) continue;
      const isSel = Number(this.selectedGateId) === Number(gate.id);
      const isHov = this.hovered?.kind === 'gate' && Number(this.hovered.data.id) === Number(gate.id);
      const col = rankColor(gate);
      const rx = isSel || isHov ? 11 : 9.5;
      const ry = isSel || isHov ? 15 : 13;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(sx, sy - ry);
      ctx.lineTo(sx + rx, sy - ry * 0.42);
      ctx.lineTo(sx + rx, sy + ry * 0.42);
      ctx.lineTo(sx, sy + ry);
      ctx.lineTo(sx - rx, sy + ry * 0.42);
      ctx.lineTo(sx - rx, sy - ry * 0.42);
      ctx.closePath();
      ctx.fillStyle = p.surfaceElevated;
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = isSel || isHov ? 2.4 : 1.8;
      ctx.stroke();

      ctx.fillStyle = col;
      ctx.font = `700 10.5px ${p.fontBody}`;
      ctx.fillText(gate.isRedGate ? '血' : String(gate.rank || 'E'), sx, sy + 0.5);

      if (gate.daysRemaining != null) {
        const badge = `${gate.daysRemaining}n`;
        ctx.font = `700 9px ${p.fontBody}`;
        ctx.fillStyle = gate.daysRemaining <= 3 || gate.isRedGate ? p.routeDanger : p.surface;
        ctx.fillRect(sx - 11, sy + ry + 2, 22, 12);
        ctx.fillStyle = gate.daysRemaining <= 3 || gate.isRedGate ? p.sealInk : p.inkMuted;
        ctx.fillText(badge, sx, sy + ry + 8.5);
      }
      ctx.restore();
      this.hitGates.push({ sx, sy, radius: ry + 6, gate });
    }
  }

  /** Wonders show through the fog as places to aim for, before their city is discovered. */
  /** Round "!" markers near the edge that point at events outside the view; tapping one flies there. */
  drawEventPointers(ctx, p) {
    if (!this.showEvents || this.events.length === 0) return;
    const targets = [];
    for (const event of this.events) {
      const gate = event.gateId != null ? this.scene.gates.find((g) => g.id === event.gateId) : null;
      const city = this.cityById.get(event.cityId);
      if (!gate && !city) continue;
      const { wx, wy } = gate ? { wx: gate.x, wy: gate.y } : this.cityWorldPos(city);
      targets.push({ ...this.worldToScreen(wx, wy), event });
    }
    this.obstacles ??= this.getObstacles?.() ?? [];
    const { shiftX, shiftY } = this.getCenterShift();
    this.hitPointers = layoutPointers(targets, {
      width: this.viewW,
      height: this.viewH,
      center: { x: this.viewW / 2 + shiftX, y: this.viewH / 2 + shiftY },
      obstacles: this.obstacles,
    });
    const tones = { danger: p.routeDanger, gold: p.gold, jade: p.jade, violet: p.violet };
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 16px ${p.fontBody}`;
    for (const { sx, sy, angle, event } of this.hitPointers) {
      const color = tones[event.tone] || p.seal;
      const isHovered = this.hovered?.kind === 'event' && this.hovered.data === event;
      ctx.beginPath();
      for (const [turn, reach] of [[-0.42, POINTER_RADIUS], [0, POINTER_RADIUS + 8], [0.42, POINTER_RADIUS]]) {
        ctx.lineTo(sx + Math.cos(angle + turn) * reach, sy + Math.sin(angle + turn) * reach);
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx, sy, POINTER_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = isHovered ? color : p.surfaceElevated;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = isHovered ? p.surfaceElevated : color;
      ctx.fillText('!', sx, sy + 1);
    }
    ctx.restore();
  }

  drawWonderPins(ctx, p, cities) {
    const named = this.cam.zoom >= CONTINENT_LABEL_ZOOM;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const c of cities) {
      if (!c.wonderVi || this.discoveredSet.has(c.id)) continue;
      const { sx, sy } = this.worldToScreen(c.x + this.offsetX, c.y + this.offsetY);
      if (sx < -80 || sx > this.viewW + 80 || sy < -30 || sy > this.viewH + 30) continue;
      const r = named ? 7 : 4.5;
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const d = i % 2 ? r * 0.45 : r;
        ctx.lineTo(sx + Math.cos(a) * d, sy + Math.sin(a) * d);
      }
      ctx.closePath();
      ctx.fillStyle = p.gold;
      ctx.strokeStyle = p.surfaceElevated;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fill();
      if (named) {
        ctx.font = `700 11px ${p.fontDisplay}`;
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = withAlpha(p.scrollBg, 0.92);
        ctx.strokeText(c.wonderVi, sx, sy + 16);
        ctx.fillStyle = p.inkSecondary;
        ctx.fillText(c.wonderVi, sx, sy + 16);
      }
      this.hitCities.push({ sx, sy, box: null, city: c });
    }
    ctx.restore();
  }

  drawCitiesScreen(ctx, p) {
    const citiesAll = this.scene.cities || [];
    const discoveredSet = this.discoveredSet;
    const frontierSet = this.frontierSet;
    const cities = this.sortedCitiesBuf;
    cities.length = 0;
    for (let i = 0; i < citiesAll.length; i += 1) {
      const c = citiesAll[i];
      if (!this.showFogOfWar || discoveredSet.has(c.id)) {
        cities.push(c);
      }
    }
    const curCityId = this.scene.currentCityId;
    const selCityId = !this.selectedRealmCode ? this.selectedCityId : null;
    const hovCityId = this.hovered?.kind === 'city' ? this.hovered.data.id : null;
    const priority = (c) => {
      if (c.id === curCityId) return 0;
      if (c.id === selCityId) return 1;
      if (c.id === hovCityId) return 2;
      if (c.underSiege) return 3;
      if (c.id <= 20) return 4;
      return 5;
    };
    cities.sort((a, b) => priority(a) - priority(b) || a.id - b.id);

    if (this.showFogOfWar) this.drawWonderPins(ctx, p, citiesAll);

    // Subtle mist pins for frontier undiscovered neighbors
    if (this.showFogOfWar && frontierSet.size > 0) {
      for (let i = 0; i < citiesAll.length; i += 1) {
        const c = citiesAll[i];
        if (!frontierSet.has(c.id)) continue;
        const { sx, sy } = this.worldToScreen(c.x + this.offsetX, c.y + this.offsetY);
        if (sx < -30 || sx > this.viewW + 30 || sy < -30 || sy > this.viewH + 30) continue;
        ctx.save();
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = p.inkMuted;
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        this.hitCities.push({ sx, sy, box: null, city: c });
      }
    }

    const occupied = this.occupiedBuf;
    occupied.length = 0;
    const pad = 4;
    const overlaps = (b) => {
      for (let i = 0; i < occupied.length; i += 1) {
        const o = occupied[i];
        if (!(b.x + b.w + pad < o.x || b.x - pad > o.x + o.w || b.y + b.h + pad < o.y || b.y - pad > o.y + o.h)) {
          return true;
        }
      }
      return false;
    };

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Reserve city pins first so labels avoid covering neighbor dots
    for (let i = 0; i < cities.length; i += 1) {
      const city = cities[i];
      const { sx, sy } = this.worldToScreen(city.x + this.offsetX, city.y + this.offsetY);
      if (sx < -60 || sx > this.viewW + 60 || sy < -60 || sy > this.viewH + 60) continue;
      occupied.push({ x: sx - 8, y: sy - 8, w: 16, h: 16 });
    }

    // Try 4 candidate label positions around each pin to eliminate stacking at every zoom
    const drawQueue = this.drawQueueBuf;
    drawQueue.length = 0;
    for (let i = 0; i < cities.length; i += 1) {
      const city = cities[i];
      const { sx, sy } = this.worldToScreen(city.x + this.offsetX, city.y + this.offsetY);
      if (sx < -60 || sx > this.viewW + 60 || sy < -60 || sy > this.viewH + 60) continue;
      const isCur = city.id === curCityId;
      const isSel = city.id === selCityId;
      const isHov = city.id === hovCityId;
      const label = city.nameVi;
      const labelFont = `${isCur || isSel ? '700' : '600'} 11.5px ${p.fontBody}`;
      const lw = this.measureTextCached(ctx, labelFont, label) + 14 + (city.underSiege ? 13 : 0);
      const lh = 19;
      const candidates = [
        { x: sx - lw / 2, y: sy + 10, w: lw, h: lh },
        { x: sx - lw / 2, y: sy - 10 - lh, w: lw, h: lh },
        { x: sx + 11, y: sy - lh / 2, w: lw, h: lh },
        { x: sx - 11 - lw, y: sy - lh / 2, w: lw, h: lh },
      ];
      const forceLabel = isCur || isSel || isHov;
      let chosenBox = candidates[0];
      let showLabel = false;
      for (let j = 0; j < candidates.length; j += 1) {
        const cand = candidates[j];
        if (!overlaps(cand)) {
          chosenBox = cand;
          showLabel = true;
          occupied.push(cand);
          break;
        }
      }
      if (!showLabel && forceLabel) {
        showLabel = true;
        occupied.push(chosenBox);
      }
      drawQueue.push({ city, sx, sy, isCur, isSel, isHov, label, box: chosenBox, showLabel });
    }

    drawQueue.reverse();
    const signals = this.scene.signals || {};
    const escortCities = this.escortCitySet;
    for (const item of drawQueue) {
      const { city, sx, sy, isCur, isSel, isHov, label, box, showLabel } = item;
      const dotR = isCur ? 8 : isSel ? 7 : isHov ? 7 : city.id <= 20 ? 5.5 : 5;
      const fillCol = this.showFactions && city.factionColor ? city.factionColor : p.inkMuted;
      const isCalamity = signals.calamity && Number(signals.calamity.cityId) === city.id;
      const isAuction = signals.auction && Number(signals.auction.cityId) === city.id;
      const isAbode = signals.abode && Number(signals.abode.cityId) === city.id;

      if (isCur || isSel || city.underSiege || isCalamity || isAuction || isAbode) {
        ctx.strokeStyle = isCalamity
          ? p.routeDanger
          : isCur || isSel
            ? p.seal
            : city.underSiege
              ? p.routeDanger
              : isAuction
                ? p.gold
                : p.violet;
        ctx.lineWidth = isCalamity ? 2.4 : isCur ? 2 : isSel ? 1.5 : city.underSiege ? 1.5 : 1;
        ctx.beginPath();
        ctx.arc(sx, sy, dotR + (isCalamity ? 7 : 4.5), 0, Math.PI * 2);
        ctx.stroke();
      }

      if (city.tier === 'village' && !isCur) {
        const half = dotR + 0.5;
        ctx.fillStyle = fillCol;
        ctx.fillRect(sx - half, sy - half, half * 2, half * 2);
        ctx.strokeStyle = p.jade;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(sx - half, sy - half, half * 2, half * 2);
      } else {
        ctx.fillStyle = isCur ? p.seal : fillCol;
        ctx.beginPath();
        ctx.arc(sx, sy, dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isCur ? p.sealInk : p.surfaceElevated;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        if (city.tier === 'capital' && !isCur) {
          ctx.strokeStyle = withAlpha(p.gold, 0.85);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(sx, sy, dotR + 2.8, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Living world event signal pills above city node
      const sigBadges = [];
      if (signals.auction && Number(signals.auction.cityId) === city.id) sigBadges.push({ glyph: '拍', color: p.gold });
      if (signals.tournament && Number(signals.tournament.cityId) === city.id) sigBadges.push({ glyph: '會', color: p.jade });
      if (isCalamity) sigBadges.push({ glyph: '劫', color: p.routeDanger });
      if (signals.abode && Number(signals.abode.cityId) === city.id) sigBadges.push({ glyph: '府', color: p.violet });
      if (escortCities.has(city.id)) sigBadges.push({ glyph: '渡', color: p.gold });
      if (signals.letters?.some((l) => Number(l.cityId) === city.id)) sigBadges.push({ glyph: '!', color: p.routeDanger });
      if (sigBadges.length > 0) {
        const bw = 15;
        const gap = 3;
        const totalW = sigBadges.length * bw + (sigBadges.length - 1) * gap;
        let bx = sx - totalW / 2;
        const by = sy - dotR - 18;
        ctx.font = `700 9.5px ${p.fontBrush}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const sb of sigBadges) {
          ctx.fillStyle = p.surfaceElevated;
          ctx.fillRect(bx, by, bw, 14);
          ctx.strokeStyle = sb.color;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bx, by, bw, 14);
          ctx.fillStyle = sb.color;
          ctx.fillText(sb.glyph, bx + bw / 2, by + 7.5);
          bx += bw + gap;
        }
      }

      if (showLabel) {
        const lcx = box.x + box.w / 2;
        const lcy = box.y + box.h / 2 + 0.5;
        const labelTxt = city.underSiege ? `${label} 戰` : label;
        const isFramed = isCur || isSel || isHov;

        if (isFramed) {
          traceRoundedRect(ctx, box.x, box.y, box.w, box.h, 4);
          ctx.fillStyle = isCur ? p.seal : withAlpha(p.surface, 0.96);
          ctx.fill();
          ctx.strokeStyle = p.seal;
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.fillStyle = isCur ? p.sealInk : p.ink;
          ctx.font = `700 11.5px ${p.fontBody}`;
          ctx.textAlign = 'center';
          ctx.fillText(labelTxt, lcx, lcy);
        } else {
          // Borderless Ink-on-Paper Typography with soft scroll halo
          ctx.font = `${city.tier === 'capital' ? '700' : '600'} 11.5px ${p.fontBody}`;
          ctx.textAlign = 'center';
          ctx.lineWidth = 3.5;
          ctx.lineJoin = 'round';
          ctx.strokeStyle = withAlpha(p.scrollBg, 0.92);
          ctx.strokeText(labelTxt, lcx, lcy);
          ctx.fillStyle = city.underSiege ? p.routeDanger : city.tier === 'capital' ? p.ink : p.inkSecondary;
          ctx.fillText(labelTxt, lcx, lcy);
        }

        // Rich LOD details when zoomed in
        if (this.cam.zoom >= 0.58) {
          const badges = [];
          if (city.presentHeroes?.length > 0) badges.push(`仙×${city.presentHeroes.length}`);
          if (city.spyLevel > 0) badges.push(`探${city.spyLevel}`);
          if (city.marketShockDelta > 0) badges.push('▲');
          else if (city.marketShockDelta < 0) badges.push('▼');
          if (badges.length > 0) {
            const sub = badges.join(' ');
            ctx.font = `600 9.5px ${p.fontBody}`;
            const sw = ctx.measureText(sub).width + 8;
            traceRoundedRect(ctx, lcx - sw / 2, box.y + box.h + 2, sw, 13, 3);
            ctx.fillStyle = p.surfaceElevated;
            ctx.fill();
            ctx.strokeStyle = p.border;
            ctx.lineWidth = 0.8;
            ctx.stroke();
            ctx.fillStyle = p.inkSecondary;
            ctx.fillText(sub, lcx, box.y + box.h + 9);
          }
        }
      }

      this.hitCities.push({ sx, sy, box: showLabel ? box : null, city });
    }
  }

  destroy() {
    this.destroyed = true;
    if (this.rafId) window.cancelAnimationFrame(this.rafId);
    this.ro?.disconnect();
    if (this.onVisibilityChange && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
  }
}
