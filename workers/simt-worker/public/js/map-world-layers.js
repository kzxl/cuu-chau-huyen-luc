/**
 * World-space procedural map layers (terrain marks, mountains, factions, fog, ley lines, routes)
 * plus shared canvas geometry/color helpers. Split from map-engine.js.
 */
import { clamp } from '@kzxl/zerojs/math';
import { lerp, sampleCatmullRom } from '@kzxl/zerojs/geom';
import { boundsOf, isInside, makePatchNoise, mulberry32 } from './map-geography.js';

export const CONTINENT_LABEL_ZOOM = 0.3;

export function tracePolyline(ctx, pts, close = false) {
  if (!pts || pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
  if (close) ctx.closePath();
}

export function outlinePath(rings) {
  const path = new Path2D();
  for (const pts of rings) {
    if (pts.length < 2) continue;
    path.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) path.lineTo(pts[i][0], pts[i][1]);
    path.closePath();
  }
  return path;
}

export function tileKey(scale, col, row) {
  return `${scale}:${col}:${row}`;
}

export function overlapsBox(a, b) {
  return a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;
}

export function parseRgb(colorStr) {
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

export function withAlpha(colorStr, alpha) {
  const rgb = parseRgb(colorStr);
  if (!rgb) return colorStr;
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

export function traceRoundedRect(ctx, x, y, w, h, r) {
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


export function drawTerrainMarks(ctx, p, near, scale) {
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

export function drawCompassRose(ctx, p, x, y, size, near) {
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

export function drawMountainsBatch(ctx, peaks, p, near, scale) {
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

export function drawFactionWashWorld(ctx) {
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

export function drawFogOfWarWorld(ctx, p) {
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

export function drawFactionBordersWorld(ctx, p) {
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

export function buildFactionBorders() {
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

export function renderFactionWashInto(ctx, cities) {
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

export function drawLeyLinesWorld(ctx, p) {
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

export function buildActiveHighlight() {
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

export function drawRoutesWorld(ctx, p) {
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
