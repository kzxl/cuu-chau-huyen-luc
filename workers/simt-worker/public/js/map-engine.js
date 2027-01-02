/**
 * Procedural HiDPI Canvas 2D Ink-Wash Cartography Engine for Cửu Châu & Bát Hoang.
 * Powered by @kzxl/zerojs math, rng, and geom primitives; crisp at any zoom/DPR.
 */
import { clamp } from '@kzxl/zerojs/math';
import { createCamera2D, sampleCatmullRom } from '@kzxl/zerojs/geom';
import { createSpatialHash } from '@kzxl/zerojs/spatial';
import { isCompactLayout } from './dom-utils.js';
import { POINTER_RADIUS, collectMapEvents } from './map-events.js';
import { HOME_SHIFT, boundsOf, buildGeography, clipRing, isInside, mulberry32 } from './map-geography.js';
import { outlinePath, overlapsBox, tileKey, tracePolyline, withAlpha, drawTerrainMarks as drawTerrainMarksImpl, drawCompassRose as drawCompassRoseImpl, drawMountainsBatch as drawMountainsBatchImpl, drawFactionWashWorld as drawFactionWashWorldImpl, drawFogOfWarWorld as drawFogOfWarWorldImpl, drawFactionBordersWorld as drawFactionBordersWorldImpl, buildFactionBorders as buildFactionBordersImpl, renderFactionWashInto as renderFactionWashIntoImpl, drawLeyLinesWorld as drawLeyLinesWorldImpl, buildActiveHighlight as buildActiveHighlightImpl, drawRoutesWorld as drawRoutesWorldImpl } from './map-world-layers.js';
import { drawRegionLabelsScreen as drawRegionLabelsScreenImpl, drawRouteDayPills as drawRouteDayPillsImpl, drawTravellersScreen as drawTravellersScreenImpl, drawRealmsScreen as drawRealmsScreenImpl, drawLandmarksScreen as drawLandmarksScreenImpl, drawGatesScreen as drawGatesScreenImpl, drawWildLairsScreen as drawWildLairsScreenImpl, drawWildSitesScreen as drawWildSitesScreenImpl, drawEventPointers as drawEventPointersImpl, drawWonderPins as drawWonderPinsImpl, drawCitiesScreen as drawCitiesScreenImpl } from './map-screen-layers.js';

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
  constructor({ viewport, canvas, getVisibleBounds, getObstacles, onSelectEvent, onSelectCity, onSelectRealm, onSelectGate, onSelectWildLair, onSelectWildSite, onHover }) {
    this.viewport = viewport;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.getVisibleBounds = getVisibleBounds;
    this.getObstacles = getObstacles;
    this.onSelectEvent = onSelectEvent;
    this.onSelectCity = onSelectCity;
    this.onSelectRealm = onSelectRealm;
    this.onSelectGate = onSelectGate;
    this.onSelectWildLair = onSelectWildLair;
    this.onSelectWildSite = onSelectWildSite;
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
    this.selectedWildLairId = null;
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
    this.hitWildLairs = [];
    this.hitWildSites = [];
    this.hitIndex = createSpatialHash({ cellSize: 56 });
    this.hitEntries = [];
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
        else if (hit?.kind === 'wildLair') this.onSelectWildLair?.(hit.data.id);
        else if (hit?.kind === 'wildSite') this.onSelectWildSite?.(hit.data.id);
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

  setSelection(cityId, realmCode, gateId = null, wildLairId = null, wildSiteCityId = null) {
    this.selectedCityId = cityId;
    this.selectedRealmCode = realmCode;
    this.selectedGateId = gateId;
    this.selectedWildLairId = wildLairId;
    this.selectedWildSiteCityId = wildSiteCityId;
    this.requestRender();
  }

  rebuildHitIndex() {
    this.hitIndex.clear();
    this.hitEntries = [];
    const add = (kind, data, sx, sy, radius, box = null) => {
      const id = this.hitEntries.length;
      this.hitEntries.push({ kind, data, sx, sy, radius, box });
      this.hitIndex.insert(id, sx, sy, radius);
    };
    for (const e of this.hitPointers) add('event', e.event, e.sx, e.sy, POINTER_RADIUS + 6);
    if (this.showMystic) {
      for (const g of this.hitGates) add('gate', g.gate, g.sx, g.sy, g.radius);
      for (const wl of this.hitWildLairs) add('wildLair', wl.lair, wl.sx, wl.sy, wl.radius);
      for (const r of this.hitRealms) add('realm', r.realm, r.sx, r.sy, r.radius);
    }
    for (const s of this.hitWildSites) add('wildSite', s.city, s.sx, s.sy, s.radius);
    for (const c of this.hitCities) add('city', c.city, c.sx, c.sy, 17, c.box || null);
    if (this.showTravellers) {
      for (const t of this.hitTravellers) add('traveller', t.traveller, t.sx, t.sy, 13);
    }
  }

  hitTest(sx, sy) {
    if (this.hitEntries.length) {
      const priority = { event: 0, gate: 1, wildLair: 2, realm: 3, wildSite: 4, city: 5, traveller: 6 };
      const candidates = this.hitIndex.queryRadius(sx, sy, 28);
      let best = null;
      let bestRank = Infinity;
      let bestIdx = -1;
      for (const id of candidates) {
        const entry = this.hitEntries[id];
        if (!entry) continue;
        const rank = priority[entry.kind] ?? 9;
        if (rank > bestRank || (rank === bestRank && id < bestIdx)) continue;
        if (Math.hypot(sx - entry.sx, sy - entry.sy) <= entry.radius) {
          best = entry;
          bestRank = rank;
          bestIdx = id;
        }
      }
      if (best) return { kind: best.kind, data: best.data };
    }
    const pointer = this.hitPointers.find((e) => Math.hypot(sx - e.sx, sy - e.sy) <= POINTER_RADIUS + 6);
    if (pointer) return { kind: 'event', data: pointer.event };
    if (this.showMystic) {
      for (let i = this.hitGates.length - 1; i >= 0; i -= 1) {
        const g = this.hitGates[i];
        if (Math.hypot(sx - g.sx, sy - g.sy) <= g.radius) return { kind: 'gate', data: g.gate };
      }
      for (let i = this.hitWildLairs.length - 1; i >= 0; i -= 1) {
        const wl = this.hitWildLairs[i];
        if (Math.hypot(sx - wl.sx, sy - wl.sy) <= wl.radius) return { kind: 'wildLair', data: wl.lair };
      }
      for (let i = this.hitRealms.length - 1; i >= 0; i -= 1) {
        const r = this.hitRealms[i];
        if (Math.hypot(sx - r.sx, sy - r.sy) <= r.radius) return { kind: 'realm', data: r.realm };
      }
    }
    for (let i = this.hitWildSites.length - 1; i >= 0; i -= 1) {
      const s = this.hitWildSites[i];
      if (Math.hypot(sx - s.sx, sy - s.sy) <= s.radius) return { kind: 'wildSite', data: s.city };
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
    if (this.hitEntries.length) {
      const candidates = this.hitIndex.queryRadius(sx, sy, radius);
      let best = null;
      let bestDist = radius;
      for (const id of candidates) {
        const entry = this.hitEntries[id];
        if (!entry || entry.kind === 'event' || entry.kind === 'traveller') continue;
        const d = Math.hypot(sx - entry.sx, sy - entry.sy);
        if (d < bestDist) {
          bestDist = d;
          best = { kind: entry.kind, data: entry.data };
        }
      }
      return best;
    }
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
    consider(this.hitWildSites, 'wildSite', 'city');
    if (this.showMystic) {
      consider(this.hitRealms, 'realm', 'realm');
      consider(this.hitGates, 'gate', 'gate');
      consider(this.hitWildLairs, 'wildLair', 'lair');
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
    this.hitWildLairs = [];
    this.hitWildSites = [];
      this.hitTravellers = [];
      this.hitPointers = [];
      if (this.scene) {
        this.drawRegionLabelsScreen(ctx, p);
        this.drawRouteDayPills(ctx, p);
        this.drawLandmarksScreen(ctx, p);
        if (this.showTravellers) this.drawTravellersScreen(ctx, p);
        if (this.showMystic) {
          this.drawRealmsScreen(ctx, p);
          this.drawWildLairsScreen(ctx, p);
          this.drawGatesScreen(ctx, p);
        }
        this.drawWildSitesScreen(ctx, p);
        this.drawCitiesScreen(ctx, p);
        this.drawEventPointers(ctx, p);
        this.rebuildHitIndex();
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
  drawTerrainMarks(ctx, p, near, scale) { return drawTerrainMarksImpl.call(this, ctx, p, near, scale); }

  drawCompassRose(ctx, p, x, y, size, near) { return drawCompassRoseImpl.call(this, ctx, p, x, y, size, near); }

  /** Names of continents (far out) or regions and seas (closer), widely spaced like on an old atlas. */
  drawRegionLabelsScreen(ctx, p) { return drawRegionLabelsScreenImpl.call(this, ctx, p); }

  drawMountainsBatch(ctx, peaks, p, near, scale) { return drawMountainsBatchImpl.call(this, ctx, peaks, p, near, scale); }

  drawFactionWashWorld(ctx) { return drawFactionWashWorldImpl.call(this, ctx); }

  drawFogOfWarWorld(ctx, p) { return drawFogOfWarWorldImpl.call(this, ctx, p); }

  /** Dashed frontier wherever the lands of two factions meet; rebuilt only when ownership or discovery changes. */
  drawFactionBordersWorld(ctx, p) { return drawFactionBordersWorldImpl.call(this, ctx, p); }

  buildFactionBorders() { return buildFactionBordersImpl.call(this); }

  renderFactionWashInto(ctx, cities) { return renderFactionWashIntoImpl.call(this, ctx, cities); }

  drawLeyLinesWorld(ctx, p) { return drawLeyLinesWorldImpl.call(this, ctx, p); }

  buildActiveHighlight() { return buildActiveHighlightImpl.call(this); }

  drawRoutesWorld(ctx, p) { return drawRoutesWorldImpl.call(this, ctx, p); }

  drawRouteDayPills(ctx, p) { return drawRouteDayPillsImpl.call(this, ctx, p); }

  drawTravellersScreen(ctx, p) { return drawTravellersScreenImpl.call(this, ctx, p); }

  drawRealmsScreen(ctx, p) { return drawRealmsScreenImpl.call(this, ctx, p); }

  drawLandmarksScreen(ctx, p) { return drawLandmarksScreenImpl.call(this, ctx, p); }

  drawGatesScreen(ctx, p) { return drawGatesScreenImpl.call(this, ctx, p); }

  /** Signature wilderness lairs: independent Fog of War + zoom gating. */
  drawWildLairsScreen(ctx, p) { return drawWildLairsScreenImpl.call(this, ctx, p); }

  /** The wild country outside each discovered city; the one the player stands at carries the seal colour. */
  drawWildSitesScreen(ctx, p) { return drawWildSitesScreenImpl.call(this, ctx, p); }

  /** Wonders show through the fog as places to aim for, before their city is discovered. */
  /** Round "!" markers near the edge that point at events outside the view; tapping one flies there. */
  drawEventPointers(ctx, p) { return drawEventPointersImpl.call(this, ctx, p); }

  drawWonderPins(ctx, p, cities) { return drawWonderPinsImpl.call(this, ctx, p, cities); }

  drawCitiesScreen(ctx, p) { return drawCitiesScreenImpl.call(this, ctx, p); }

  destroy() {
    this.destroyed = true;
    if (this.rafId) window.cancelAnimationFrame(this.rafId);
    this.ro?.disconnect();
    if (this.onVisibilityChange && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
  }
}
