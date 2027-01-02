/**
 * Screen-space crisp map overlays (region labels, pills, travellers, realms, landmarks,
 * gates, wild lairs, event pointers, wonder pins, cities). Split from map-engine.js.
 */
import { clamp } from '@kzxl/zerojs/math';
import { lerp } from '@kzxl/zerojs/geom';
import { isCompactLayout } from './dom-utils.js';
import { getLocale, t } from '../engine/core/i18n.js';
import { localizeText } from '../engine/core/localize-dto.js';
import { POINTER_RADIUS, collectMapEvents, layoutPointers } from './map-events.js';
import { CONTINENT_LABELS, LANDMARKS, REGION_LABELS, boundsOf } from './map-geography.js';
import { CONTINENT_LABEL_ZOOM, overlapsBox, traceRoundedRect, withAlpha } from './map-world-layers.js';

export const TRAVELLER_GLYPHS = {
  army: '軍',
  rival: '商',
  caravan: '貨',
  npc: '仙',
  nemesis: '仇',
  seeker: '求',
};

export function drawRegionLabelsScreen(ctx, p) {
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
    const loc = getLocale();
    const displayText = loc === 'vi' ? label.text : (label.code ? t(`regions.${label.code}`, {}, loc) : localizeText(label.text, loc));
    const half = ctx.measureText(displayText).width / 2 + 4;
    if (placed.some((b) => Math.abs(b.sx - sx) < b.half + half && Math.abs(b.sy - sy) < size + 3)) continue;
    placed.push({ sx, sy, half });
    ctx.fillText(displayText, sx, sy);
  }
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.restore();
}

export function drawRouteDayPills(ctx, p) {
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
    const txt = r.blockedReasonVi ? '×' : `${r.days}${t('mapInspector.dayShort')}`;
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

export function drawTravellersScreen(ctx, p) {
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
    // Renowned patrons (Khách Cầu Nghệ) always read in palette gold, whatever color the sim sends.
    const isSeeker = t.kind === 'seeker';
    const r = far ? 3.5 : isArmy ? 11 : 9.5;
    const col = isSeeker ? p.gold : t.color || (isArmy ? p.seal : t.kind === 'rival' ? p.gold : p.jade);
    ctx.fillStyle = p.surfaceElevated;
    ctx.strokeStyle = col;
    ctx.lineWidth = isArmy ? 2.2 : isSeeker ? 2 : 1.6;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
    if (isSeeker) {
      ctx.fillStyle = withAlpha(p.gold, 0.18);
      ctx.fill();
    }
    ctx.stroke();
    if (isSeeker && !far) {
      ctx.strokeStyle = withAlpha(p.gold, 0.45);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(sx, sy, r + 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = col;
    ctx.font = `400 ${isArmy ? 12 : 10.5}px ${p.fontBrush}`;
    if (!far) ctx.fillText(TRAVELLER_GLYPHS[t.kind] || '行', sx, sy + 0.5);

    this.hitTravellers.push({ sx, sy, traveller: t });
  }
}

/** Small map pins for persistent archaeological clues. */
export function drawArchaeologicalCluesScreen(ctx, p) {
  const clues = this.scene?.clues || this.scene?.questClues || [];
  if (!Array.isArray(clues) || !clues.length) return;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const clue of clues) {
    const city = this.cityById?.get(Number(clue.cityId));
    if (!city) continue;
    const { sx, sy } = this.worldToScreen(city.x + this.offsetX, city.y + this.offsetY);
    if (sx < -20 || sx > this.viewW + 20 || sy < -20 || sy > this.viewH + 20) continue;
    const color = clue.reliability === 'high' ? p.gold : clue.reliability === 'low' ? p.inkMuted : p.jade;
    ctx.globalAlpha = 0.78; ctx.fillStyle = p.surfaceElevated; ctx.strokeStyle = color; ctx.lineWidth = 1.25;
    ctx.beginPath(); ctx.arc(sx, sy - 13, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = color; ctx.font = `400 9px ${p.fontBrush}`; ctx.fillText('古', sx, sy - 13);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

export function drawRealmsScreen(ctx, p) {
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

export function drawLandmarksScreen(ctx, p) {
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

export function drawGatesScreen(ctx, p) {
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

export function drawWildLairsScreen(ctx, p) {
  const lairs = this.scene.wildLairs || [];
  if (!lairs.length || this.cam.zoom < 0.28) return;
  const showLabel = this.cam.zoom >= 0.45;
  const colorOf = (el) => {
    if (el === 'hỏa') return p.routeDanger;
    if (el === 'thủy') return p.azure;
    if (el === 'lôi') return p.violet;
    if (el === 'kim' || el === 'thổ') return p.gold;
    return p.jade;
  };
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const lair of lairs) {
    if (this.showFogOfWar && !lair.discovered) continue;
    const { sx, sy } = this.worldToScreen(lair.x, lair.y);
    if (sx < -40 || sx > this.viewW + 40 || sy < -40 || sy > this.viewH + 40) continue;
    const isSel = Number(this.selectedWildLairId) === Number(lair.id);
    const isHov = this.hovered?.kind === 'wildLair' && Number(this.hovered.data.id) === Number(lair.id);
    const col = colorOf(lair.element);
    const r = isSel || isHov ? 11.5 : 9.5;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(sx, sy - r);
    ctx.lineTo(sx + r, sy);
    ctx.lineTo(sx, sy + r);
    ctx.lineTo(sx - r, sy);
    ctx.closePath();
    ctx.fillStyle = p.surfaceElevated;
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = isSel || isHov ? 2.2 : 1.6;
    ctx.stroke();

    ctx.fillStyle = col;
    ctx.font = `700 10px ${p.fontBody}`;
    ctx.fillText(lair.bossGlyph || '獸', sx, sy + 0.5);

    if (showLabel) {
      const lbl = lair.nameVi;
      ctx.font = `600 9.5px ${p.fontBody}`;
      const tw = ctx.measureText(lbl).width + 8;
      ctx.fillStyle = p.surfaceElevated;
      ctx.fillRect(sx - tw / 2, sy + r + 2, tw, 13);
      ctx.strokeStyle = p.border;
      ctx.lineWidth = 1;
      ctx.strokeRect(sx - tw / 2, sy + r + 2, tw, 13);
      ctx.fillStyle = p.ink;
      ctx.fillText(lbl, sx, sy + r + 8.5);
    }
    ctx.restore();
    this.hitWildLairs.push({ sx, sy, radius: r + 5, lair });
  }
}

export function drawWildSitesScreen(ctx, p) {
  const zoom = this.cam.zoom;
  if (zoom < 0.3) return;
  const outsideId = this.scene.isOutsideCity ? this.scene.currentCityId : null;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const city of this.scene.cities || []) {
    const site = city.wildSite;
    if (!site || (this.showFogOfWar && !this.discoveredSet.has(city.id))) continue;
    const isHere = city.id === outsideId;
    const isActive = isHere || city.id === this.selectedWildSiteCityId
      || (this.hovered?.kind === 'wildSite' && this.hovered.data.id === city.id);
    if (zoom < 0.55 && !isActive) continue;
    const { sx, sy } = this.worldToScreen(site.x, site.y);
    if (sx < -40 || sx > this.viewW + 40 || sy < -40 || sy > this.viewH + 40) continue;
    const from = this.worldToScreen(city.x + this.offsetX, city.y + this.offsetY);
    const col = this.elementColor(site.mapElement);
    const r = isActive ? 10 : 8;

    ctx.strokeStyle = withAlpha(isHere ? p.seal : p.inkSecondary, isActive ? 0.95 : 0.6);
    ctx.lineWidth = isActive ? 2 : 1.4;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(from.sx, from.sy);
    ctx.lineTo(sx, sy);
    ctx.stroke();
    ctx.setLineDash([]);

    if (isHere) {
      ctx.strokeStyle = p.seal;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, r + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = isHere ? p.seal : p.surfaceElevated;
    ctx.fill();
    ctx.strokeStyle = isHere ? p.sealInk : col;
    ctx.lineWidth = isActive ? 2 : 1.4;
    ctx.stroke();
    ctx.fillStyle = isHere ? p.sealInk : col;
    ctx.font = `400 ${isActive ? 12 : 10}px ${p.fontBrush}`;
    ctx.fillText(site.glyph, sx, sy + 0.5);

    let box = null;
    if (isActive) {
      ctx.font = `700 10.5px ${p.fontBody}`;
      const w = ctx.measureText(site.nameVi).width + 12;
      // On the side away from the city, whose own label usually hangs below its pin.
      box = { x: sx - w / 2, y: sy <= from.sy + 4 ? sy - r - 21 : sy + r + 5, w, h: 16 };
      traceRoundedRect(ctx, box.x, box.y, box.w, box.h, 4);
      ctx.fillStyle = isHere ? p.seal : withAlpha(p.surface, 0.96);
      ctx.fill();
      ctx.strokeStyle = isHere ? p.seal : col;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = isHere ? p.sealInk : p.ink;
      ctx.fillText(site.nameVi, sx, box.y + 8.5);
    }
    this.hitWildSites.push({ sx, sy, radius: r + 5, box, city });
  }
  ctx.restore();
}

export function drawEventPointers(ctx, p) {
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

export function drawWonderPins(ctx, p, cities) {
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

export function drawCitiesScreen(ctx, p) {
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
  const overlaps = (b, ownCityId) => {
    for (let i = 0; i < occupied.length; i += 1) {
      const o = occupied[i];
      if (o.cityId === ownCityId) continue;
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
    occupied.push({ x: sx - 8, y: sy - 8, w: 16, h: 16, cityId: city.id });
  }

  for (const { sx, sy, box } of this.hitWildSites) {
    occupied.push({ x: sx - 8, y: sy - 8, w: 16, h: 16 });
    if (box) occupied.push(box);
  }

  // Try 4 candidate label positions around each pin to eliminate stacking at every zoom
  const drawQueue = this.drawQueueBuf;
  drawQueue.length = 0;
  for (let i = 0; i < cities.length; i += 1) {
    const city = cities[i];
    const { sx, sy } = this.worldToScreen(city.x + this.offsetX, city.y + this.offsetY);
    if (sx < -60 || sx > this.viewW + 60 || sy < -60 || sy > this.viewH + 60) continue;
    const isCur = city.id === curCityId && !this.scene.isOutsideCity;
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
      if (!overlaps(cand, city.id)) {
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
    const isSect = signals.sect && Number(signals.sect.cityId) === city.id;

    if (isCur || isSel || city.underSiege || isCalamity || isAuction || isAbode || isSect) {
      ctx.strokeStyle = isCalamity
        ? p.routeDanger
        : isCur || isSel
          ? p.seal
          : city.underSiege
            ? p.routeDanger
            : isAuction || isSect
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
    if (signals.sect && Number(signals.sect.cityId) === city.id) sigBadges.push({ glyph: '宗', color: p.gold });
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
