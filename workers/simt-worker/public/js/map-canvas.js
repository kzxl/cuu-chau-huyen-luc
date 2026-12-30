import { formatInt } from '@kzxl/zerojs/text';
import { DEFAULT_H, DEFAULT_OX, DEFAULT_OY, DEFAULT_W, MapEngine } from './map-engine.js';
import { CONTINENTS } from '../engine/core/world-regions.js';
import { artFigure, el, isCompactLayout, leaderRow } from './dom-utils.js';

const REALM_TIER_NAMES = [
  'Phàm Nhân',
  'Luyện Khí',
  'Trúc Cơ',
  'Kim Đan',
  'Nguyên Anh',
  'Hóa Thần',
];

const ELEMENT_LABELS = {
  gold: 'Kim · Tiên Đạo',
  jade: 'Mộc · Linh Đạo',
  azure: 'Thủy · Huyền Minh',
  violet: 'Tinh · Tử Khí',
  crimson: 'Hỏa · Chu Tước',
};

function elementVar(element) {
  switch (element) {
    case 'gold': return 'var(--mystic-gold)';
    case 'jade': return 'var(--mystic-jade)';
    case 'azure': return 'var(--mystic-azure)';
    case 'violet': return 'var(--mystic-violet)';
    case 'crimson': return 'var(--mystic-crimson)';
    default: return 'var(--seal)';
  }
}

function elementSoftVar(element) {
  switch (element) {
    case 'gold': return 'var(--mystic-gold-soft)';
    case 'jade': return 'var(--mystic-jade-soft)';
    case 'azure': return 'var(--mystic-azure-soft)';
    case 'violet': return 'var(--mystic-violet-soft)';
    case 'crimson': return 'var(--mystic-crimson-soft)';
    default: return 'var(--seal-soft)';
  }
}

const OVERLAY_PANELS = '#top-hud, #starter-hint-card, #world-feed-ticker, .bottom-dock, #mystic-banner, #map-inspector, #map-controls, #city-quickbar';

// Regions of the home continent, in world coordinates; continents carry their own view in the world data.
const JUMP_TARGETS = {
  center: { x: 3756, y: 1625, zoom: 0.88 },
  west: { x: 2748, y: 1437, zoom: 0.92 },
  west_outer: { x: 2720, y: 1700, zoom: 0.85 },
  asura: { x: 2524, y: 1362, zoom: 0.92 },
  east: { x: 4596, y: 1399, zoom: 0.92 },
  east_sea: { x: 4652, y: 1963, zoom: 0.84 },
  far_east: { x: 4876, y: 1813, zoom: 0.9 },
  north: { x: 3756, y: 1061, zoom: 0.88 },
  thunder: { x: 4540, y: 986, zoom: 0.92 },
  south: { x: 3532, y: 2302, zoom: 0.86 },
  nine_nether: { x: 3644, y: 2490, zoom: 0.92 },
  jade_sword: { x: 2972, y: 1963, zoom: 0.92 },
};

export class MapCanvas {
  constructor({
    viewport,
    canvas,
    tooltip,
    inspector,
    banner,
    onTravel,
    onMysticAction,
    onOpenScreen,
    onQuickAction,
  }) {
    this.viewport = viewport;
    this.canvas = canvas;
    this.tooltip = tooltip;
    this.inspector = inspector;
    this.banner = banner;
    this.onTravel = onTravel;
    this.onMysticAction = onMysticAction;
    this.onOpenScreen = onOpenScreen;
    this.onQuickAction = onQuickAction;

    this.scene = null;
    this.selectedCityId = null;
    this.selectedRealmCode = null;
    this.selectedGateId = null;
    this.inspectorDismissed = false;
    this.topStack = document.querySelector('.hud-top-stack');
    this.bottomStack = document.querySelector('.hud-bottom-stack');
    this.controlsEl = document.getElementById('map-controls');
    this.topHudEl = document.getElementById('top-hud');
    this.quickbarEl = document.getElementById('city-quickbar');

    this.engine = new MapEngine({
      viewport,
      canvas,
      getVisibleBounds: () => this.getVisibleBounds(),
      getObstacles: () => this.getObstacles(),
      onSelectEvent: (event) => {
        this.renderTooltip(null);
        if (event.gateId != null) this.focusGate(event.gateId);
        else this.focusCity(event.cityId);
      },
      onSelectCity: (cityId) => {
        if (cityId == null) {
          this.inspectorDismissed = true;
          this.selectedCityId = null;
          this.selectedRealmCode = null;
          this.selectedGateId = null;
          this.engine.routeFocusActive = false;
          this.engine.setSelection(null, null, null);
          this.inspector?.classList.add('hidden');
          return;
        }
        this.inspectorDismissed = false;
        this.selectedRealmCode = null;
        this.selectedGateId = null;
        this.selectedCityId = cityId;
        this.engine.routeFocusActive = true;
        this.engine.setSelection(this.selectedCityId, this.selectedRealmCode, null);
        this.renderInspector();
        const city = this.engine.cityById.get(cityId);
        if (city) this.keepAboveSheet(city.x + this.offsetX, city.y + this.offsetY);
      },
      onSelectRealm: (realmCode) => {
        this.inspectorDismissed = false;
        this.selectedGateId = null;
        this.selectedRealmCode = realmCode;
        this.engine.setSelection(this.selectedCityId, this.selectedRealmCode, null);
        this.renderInspector();
        const realm = (this.scene?.mystic?.realms || []).find((r) => r.code === realmCode);
        if (realm) this.keepAboveSheet(realm.x, realm.y);
      },
      onSelectGate: (gateId) => {
        this.inspectorDismissed = false;
        this.selectedRealmCode = null;
        this.selectedGateId = gateId;
        this.engine.setSelection(this.selectedCityId, null, this.selectedGateId);
        this.renderInspector();
        const gate = (this.scene?.gates || []).find((g) => Number(g.id) === Number(gateId));
        if (gate) this.keepAboveSheet(gate.x, gate.y);
      },
      onHover: (entity, clientX, clientY) => this.renderTooltip(entity, clientX, clientY),
    });
  }

  get scale() {
    return this.engine.cam.zoom;
  }

  get mapW() {
    return this.engine.mapW || DEFAULT_W;
  }

  get mapH() {
    return this.engine.mapH || DEFAULT_H;
  }

  get offsetX() {
    return this.engine.offsetX ?? DEFAULT_OX;
  }

  get offsetY() {
    return this.engine.offsetY ?? DEFAULT_OY;
  }

  /**
   * Compact layout: the HUD frames the map from above and below only. The inspector sheet is left
   * out on purpose, so opening it never makes the map jump; keepAboveSheet() pans instead.
   */
  getCompactBounds(rect) {
    const isLandscape = rect.width > rect.height;
    const heroBottom = this.topHudEl?.offsetParent ? this.topHudEl.getBoundingClientRect().bottom : rect.top;
    const bannerBottom = this.banner && !this.banner.classList.contains('hidden') && this.banner.offsetParent
      ? this.banner.getBoundingClientRect().bottom
      : heroBottom;
    const topH = !isLandscape ? Math.max(heroBottom, bannerBottom) - rect.top + 8 : 16;
    const bottomH = this.quickbarEl?.offsetParent ? rect.bottom - this.quickbarEl.getBoundingClientRect().top + 8 : 16;
    return {
      rect,
      topH,
      bottomH,
      leftW: 8,
      rightW: 8,
      availW: Math.max(240, rect.width - 16),
      availH: Math.max(120, rect.height - topH - bottomH),
      centerShiftX: 0,
      centerShiftY: (topH - bottomH) / 2,
    };
  }

  /** Free screen point that a focused marker should sit at while the inspector is open. */
  getFocusPoint() {
    const bounds = this.getCompactBounds(this.viewport.getBoundingClientRect());
    const { rect, topH, bottomH } = bounds;
    let right = rect.width;
    let bottom = rect.height - bottomH;
    if (this.inspector && !this.inspector.classList.contains('hidden')) {
      const sheet = this.inspector.getBoundingClientRect();
      if (rect.width > rect.height) right = sheet.left - rect.left;
      else bottom = sheet.top - rect.top;
    }
    return { x: right / 2, y: (topH + bottom) / 2, right, bottom, topH };
  }

  /** Pans so a world point lands on the free area; a plain centered focus on desktop. */
  focusVisible(wx, wy, zoom) {
    if (!isCompactLayout()) {
      this.engine.focusWorld(wx, wy, zoom);
      return;
    }
    const p = this.getFocusPoint();
    const { shiftX, shiftY } = this.engine.computeCenterShift();
    const dx = p.x - (this.engine.viewW / 2 + shiftX);
    const dy = p.y - (this.engine.viewH / 2 + shiftY);
    this.engine.focusWorld(wx - dx / zoom, wy - dy / zoom, zoom);
  }

  /** Compact layout only: pans a tapped marker out from under the sheet, otherwise leaves the map alone. */
  keepAboveSheet(wx, wy) {
    if (!isCompactLayout()) return;
    const p = this.getFocusPoint();
    const { sx, sy } = this.engine.worldToScreen(wx, wy);
    const pad = 28;
    if (sx > pad && sx < p.right - pad && sy > p.topH + pad && sy < p.bottom - pad) return;
    this.focusVisible(wx, wy, this.engine.cam.targetZoom);
  }

  /** Opening view: the current city, close enough to read on phones and with its surroundings on desktop. */
  showHome(zoom = isCompactLayout() ? 0.85 : 0.62) {
    const city = this.engine.cityById.get(this.scene?.currentCityId);
    if (!city) {
      this.fitView();
      return;
    }
    this.inspectorDismissed = true;
    this.inspector?.classList.add('hidden');
    this.invalidateLayout();
    this.focusVisible(city.x + this.offsetX, city.y + this.offsetY, zoom);
  }

  /** Brings the player's city back into view, close enough to read its name; never zooms out. */
  focusPlayer() {
    this.selectedCityId = this.scene?.currentCityId ?? this.selectedCityId;
    this.selectedRealmCode = null;
    this.selectedGateId = null;
    this.engine.setSelection(this.selectedCityId, null);
    this.showHome(Math.max(1, this.scale));
  }

  invalidateLayout() {
    this.engine.invalidateBounds();
    this.engine.requestRender();
  }

  getVisibleBounds() {
    const rect = this.viewport.getBoundingClientRect();
    if (isCompactLayout()) return this.getCompactBounds(rect);
    const topStack = this.topStack;
    const bottomStack = this.bottomStack;
    const controls = this.controlsEl;
    const topH = topStack && !topStack.classList.contains('hidden') ? topStack.getBoundingClientRect().height + 16 : 24;
    const bottomH = bottomStack && !bottomStack.classList.contains('hidden') ? bottomStack.getBoundingClientRect().height + 16 : 24;
    const leftW = controls && !controls.classList.contains('hidden') ? controls.getBoundingClientRect().width + 20 : 16;
    const rightW = this.inspector && !this.inspector.classList.contains('hidden') ? this.inspector.getBoundingClientRect().width + 20 : 16;
    return {
      rect,
      topH,
      bottomH,
      leftW,
      rightW,
      availW: Math.max(240, rect.width - leftW - rightW),
      availH: Math.max(180, rect.height - topH - bottomH),
      centerShiftX: (leftW - rightW) / 2,
      centerShiftY: (topH - bottomH) / 2,
    };
  }

  /** Panels lying on top of the map, in map coordinates. */
  getObstacles() {
    const { left, top } = this.viewport.getBoundingClientRect();
    return [...document.querySelectorAll(OVERLAY_PANELS)]
      .map((panel) => panel.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ left: r.left - left, right: r.right - left, top: r.top - top, bottom: r.bottom - top }));
  }

  setPaused(paused) {
    this.engine.setPaused(paused);
  }

  fitView(instant = false) {
    this.engine.fitView(instant);
  }

  setZoom(next) {
    this.engine.setZoom(next);
  }

  zoomBy(factor) {
    this.engine.zoomBy(factor);
  }

  focusRegion(key) {
    if (key === 'all') {
      this.fitView();
      return;
    }
    const t = JUMP_TARGETS[key] ?? CONTINENTS.find((c) => c.code === key);
    if (!t) {
      this.fitView();
      return;
    }
    this.engine.focusWorld(t.x, t.y, t.zoom);
  }

  focusCity(cityId) {
    if (!this.scene) return;
    const target = this.scene.cities.find((c) => c.id === Number(cityId));
    if (!target) return;
    this.selectedRealmCode = null;
    this.selectedCityId = target.id;
    this.inspectorDismissed = false;
    this.engine.routeFocusActive = true;
    this.engine.setSelection(this.selectedCityId, this.selectedRealmCode);
    this.renderInspector();
    this.focusVisible(target.x + this.offsetX, target.y + this.offsetY, Math.max(1.15, this.scale));
  }

  focusGate(gateId) {
    if (!this.scene) return;
    const gate = (this.scene.gates || []).find((g) => Number(g.id) === Number(gateId));
    if (!gate) return;
    this.selectedRealmCode = null;
    this.selectedGateId = gate.id;
    this.inspectorDismissed = false;
    this.engine.setSelection(this.selectedCityId, null, this.selectedGateId);
    this.renderInspector();
    this.focusVisible(gate.x, gate.y, Math.max(1.2, this.scale));
  }

  focusRealm(realmCode) {
    if (!this.scene) return;
    const realm = (this.scene.mystic?.realms || []).find((r) => r.code === realmCode);
    if (!realm) return;
    this.selectedRealmCode = realm.code;
    this.inspectorDismissed = false;
    this.engine.setSelection(this.selectedCityId, this.selectedRealmCode);
    this.renderInspector();
    this.focusVisible(realm.x, realm.y, Math.max(1.15, this.scale));
  }

  toggleEvents() {
    this.engine.showEvents = !this.engine.showEvents;
    this.engine.requestRender();
    return this.engine.showEvents;
  }

  toggleFactions() {
    this.engine.showFactions = !this.engine.showFactions;
    this.engine.requestRender();
    return this.engine.showFactions;
  }

  toggleLeyLines() {
    this.engine.showLeyLines = !this.engine.showLeyLines;
    this.engine.requestRender();
    return this.engine.showLeyLines;
  }

  toggleMystic() {
    this.engine.showMystic = !this.engine.showMystic;
    this.engine.requestRender();
    return this.engine.showMystic;
  }

  toggleTravellers() {
    return this.setTravellers(!this.engine.showTravellers);
  }

  setTravellers(on) {
    this.engine.showTravellers = Boolean(on);
    this.engine.requestRender();
    return this.engine.showTravellers;
  }

  toggleRoutes() {
    return this.setRoutes(!this.engine.showAllRoutes);
  }

  setRoutes(on) {
    this.engine.showAllRoutes = Boolean(on);
    this.engine.requestRender();
    return this.engine.showAllRoutes;
  }

  toggleFog() {
    this.engine.showFogOfWar = !this.engine.showFogOfWar;
    this.engine.fogCacheKey = '';
    this.engine.factionCacheKey = '';
    this.engine.requestRender();
    return this.engine.showFogOfWar;
  }

  render(scene) {
    this.scene = scene;
    if (!scene) {
      this.engine.setScene(null, null, null);
      if (this.banner) this.banner.classList.add('hidden');
      this.inspector.classList.add('hidden');
      this.tooltip?.classList.add('hidden');
      return;
    }

    const mystic = scene.mystic;
    if (this.selectedRealmCode && !(mystic?.realms || []).some((r) => r.code === this.selectedRealmCode)) {
      this.selectedRealmCode = null;
    }
    if (!this.selectedRealmCode && (!this.selectedCityId || !scene.cities.some((c) => c.id === this.selectedCityId))) {
      this.selectedCityId = scene.currentCityId;
    }

    this.engine.setScene(scene, this.selectedCityId, this.selectedRealmCode);
    this.renderBanner();
    this.renderInspector();
  }

  renderTooltip(entity, clientX, clientY) {
    const tip = this.tooltip;
    if (!tip) return;
    if (!entity) {
      tip.classList.add('hidden');
      return;
    }
    tip.innerHTML = '';
    if (entity.kind === 'city') {
      const c = entity.data;
      const heroes = c.presentHeroes?.length ? ` · ${c.presentHeroes.length} danh sĩ` : '';
      const sigs = this.scene?.signals || {};
      const sigLabels = [];
      if (sigs.auction && Number(sigs.auction.cityId) === c.id) sigLabels.push('Đấu Giá');
      if (sigs.tournament && Number(sigs.tournament.cityId) === c.id) sigLabels.push('Đại Hội');
      if (sigs.calamity && Number(sigs.calamity.cityId) === c.id) sigLabels.push('Đại Kiếp');
      if (sigs.abode && Number(sigs.abode.cityId) === c.id) sigLabels.push('Động Phủ');
      if ((sigs.escortCityIds || []).some((e) => Number(e.cityId) === c.id)) sigLabels.push('Hộ Pháp');
      tip.append(
        el('div', 'map-tooltip-title', `${c.nameVi}${c.underSiege ? ' (Chiến sự)' : ''}`),
        el('div', 'map-tooltip-sub', `${c.regionVi}${c.factionNameVi ? ` · ${c.factionNameVi}` : ''} · Giá ${(c.priceFactorPermille / 1000).toFixed(2)}×${heroes}`)
      );
      if (c.wonderVi) tip.append(el('div', 'map-tooltip-sub', `Kỳ quan: ${c.wonderVi}`));
      if (sigLabels.length > 0) {
        tip.append(el('div', 'map-tooltip-sub', `Sự kiện: ${sigLabels.join(' · ')}`));
      }
      if (c.bestTradeHintVi) {
        tip.append(el('div', 'map-tooltip-sub', `Thương cơ: ${c.bestTradeHintVi}`));
      }
    } else if (entity.kind === 'event') {
      const { title, placeVi, daysLeft } = entity.data;
      tip.append(
        el('div', 'map-tooltip-title', title),
        el('div', 'map-tooltip-sub', `${placeVi}${daysLeft != null ? ` · Còn ${daysLeft} ngày` : ''}`)
      );
    } else if (entity.kind === 'gate') {
      const g = entity.data;
      tip.append(
        el('div', 'map-tooltip-title', `${g.titleVi} (Cấp ${g.rank})`),
        el('div', 'map-tooltip-sub', `${g.isRedGate ? 'Huyết Môn · ' : ''}Gần ${g.anchorCityNameVi} · Còn ${g.daysRemaining} ngày trước Bạo Động`)
      );
    } else if (entity.kind === 'realm') {
      const r = entity.data;
      const req = REALM_TIER_NAMES[r.minRealmTier] || 'Phàm Nhân';
      const cd = r.cooldownDays > 0 ? ` · Hồi ${r.cooldownDays}n` : '';
      tip.append(
        el('div', 'map-tooltip-title', `${r.nameHan} · ${r.nameVi}`),
        el('div', 'map-tooltip-sub', `${r.regionVi} · ${r.isUnlocked ? 'Đã mở' : `Cần ${req}`}${cd}`)
      );
    } else if (entity.kind === 'traveller') {
      const t = entity.data;
      const roleMap = {
        nemesis: 'Tử Địch',
        army: 'Quân đội',
        rival: 'Thương thủ',
        caravan: 'Linh chu',
        npc: 'Danh sĩ',
      };
      tip.append(
        el('div', 'map-tooltip-title', t.labelVi || 'Lữ khách'),
        el('div', 'map-tooltip-sub', roleMap[t.kind] || 'Hành giả')
      );
    }

    const rect = this.viewport.getBoundingClientRect();
    const x = Math.min(rect.width - 220, Math.max(12, clientX - rect.left + 14));
    const y = Math.min(rect.height - 64, Math.max(12, clientY - rect.top + 14));
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
    tip.classList.remove('hidden');
  }

  renderBanner() {
    const box = this.banner;
    if (!box) return;
    const mystic = this.scene?.mystic;
    if (!mystic) {
      box.classList.add('hidden');
      return;
    }

    const cult = mystic.cultivation;
    const cel = mystic.celestial;
    if (!cult) {
      box.classList.add('hidden');
      return;
    }
    const expPct = cult.realmTier >= 5 ? 100 : Math.min(100, Math.round((cult.cultivationExp / Math.max(1, cult.nextTierExp)) * 100));
    const qiPct = Math.min(100, Math.round((cult.spiritQi / Math.max(1, cult.maxSpiritQi)) * 100));

    box.classList.remove('hidden');
    box.innerHTML = '';

    const inner = el('div', 'mystic-banner-inner');
    const cultBlock = el('div', 'mystic-cult-block');
    const seal = el('span', 'mystic-realm-seal', cult.realmHan);
    seal.style.borderColor = cult.canBreakthrough ? 'var(--seal)' : 'var(--mystic-gold)';
    seal.style.color = cult.canBreakthrough ? 'var(--seal)' : 'var(--mystic-gold)';

    const cultText = el('button', 'mystic-cult-text mystic-banner-link');
    cultText.type = 'button';
    cultText.title = 'Mở Tu Luyện & Mệnh Cách';
    const subStageLabel = cult.subStageNameVi ? ` · ${cult.subStageNameVi}` : '';
    const foundLabel = cult.foundation != null ? ` · Căn ${cult.foundation}%` : '';
    const demonLabel = cult.heartDemon >= 35 ? ` · Ma ${cult.heartDemon}!` : '';
    const microBars = el('div', 'mystic-micro-bars');
    const expRow = el('div', 'mystic-bar-row');
    const expTrack = el('div', 'mystic-bar-track');
    const expFill = el('div', `mystic-bar-fill${cult.canBreakthrough ? ' is-ready' : ''}`);
    expFill.style.transform = `scaleX(${Math.max(0, Math.min(1, expPct / 100))})`;
    expTrack.appendChild(expFill);
    expRow.append(el('span', 'vital-label', 'Tu vi'), expTrack);

    const qiRow = el('div', 'mystic-bar-row');
    const qiTrack = el('div', 'mystic-bar-track');
    const qiFill = el('div', 'mystic-bar-fill is-qi');
    qiFill.style.transform = `scaleX(${Math.max(0, Math.min(1, qiPct / 100))})`;
    qiTrack.appendChild(qiFill);
    qiRow.append(el('span', 'vital-label', 'Linh khí'), qiTrack);
    microBars.append(expRow, qiRow);

    cultText.append(
      el('div', 'mystic-cult-title', `${cult.realmNameVi}${subStageLabel} · Huyền cảnh ${cult.discoveredCount}/${cult.totalRealms}`),
      el('div', 'mystic-mini-meters', `Tu vi ${cult.cultivationExp}/${cult.nextTierExp} (${expPct}%) · Linh khí ${cult.spiritQi}/${cult.maxSpiritQi} (${qiPct}%)${foundLabel}${demonLabel}`),
      microBars
    );
    cultText.addEventListener('click', () => this.onOpenScreen?.('self.cultivation'));
    cultBlock.append(seal, cultText);

    if (cult.canBreakthrough) {
      const btBtn = el('button', 'btn btn-sm btn-seal', 'Độ Kiếp');
      btBtn.type = 'button';
      btBtn.addEventListener('click', () => this.onOpenScreen?.('self.cultivation'));
      cultBlock.appendChild(btBtn);
    }

    inner.append(cultBlock);
    if (cel?.nameVi) {
      const celBlock = el('button', 'mystic-cel-block mystic-banner-link');
      celBlock.type = 'button';
      celBlock.title = cel.daysRemaining != null ? `${cel.nameVi} · còn ${cel.daysRemaining} ngày` : 'Mở danh mục Huyền Cảnh';
      celBlock.dataset.celestial = cel.code || '';
      const celBadge = el('span', 'mystic-cel-badge', cel.nameVi);
      celBadge.style.color = elementVar(cel.element);
      celBadge.style.background = elementSoftVar(cel.element);
      celBadge.style.borderColor = elementVar(cel.element);
      celBlock.append(
        celBadge,
        el('span', 'mystic-cel-bonus', `${cel.bonusSummaryVi || ''} (còn ${cel.daysRemaining ?? 0} ngày)`)
      );
      celBlock.addEventListener('click', () => this.onOpenScreen?.('world.realms'));
      inner.append(celBlock);
    }

    const sigs = this.scene?.signals || {};
    const cityNameById = (id) => (this.scene?.cities || []).find((c) => c.id === Number(id))?.nameVi || '';
    const pills = [];
    if (sigs.auction) pills.push({ label: `Đấu Giá · ${cityNameById(sigs.auction.cityId)}`, cls: 'signal-pill is-gold', cityId: sigs.auction.cityId });
    if (sigs.tournament) pills.push({ label: sigs.tournament.titleVi || 'Đại Hội', cls: 'signal-pill is-jade', cityId: sigs.tournament.cityId });
    if (sigs.calamity) pills.push({ label: `Đại Kiếp · ${sigs.calamity.progress || 0}%`, cls: 'signal-pill is-danger', cityId: sigs.calamity.cityId });
    if (sigs.abode?.hasLoot) pills.push({ label: 'Động Phủ sẵn thu', cls: 'signal-pill is-violet', cityId: sigs.abode.cityId });
    if (sigs.urgentGate) pills.push({ label: `Cổng ${sigs.urgentGate.rank}${sigs.urgentGate.isRedGate ? ' (Huyết)' : ''} · ${sigs.urgentGate.daysRemaining}n`, cls: 'signal-pill is-danger', gateId: sigs.urgentGate.id });
    if (sigs.escortCityIds?.length > 0) pills.push({ label: `Hộ Pháp (${sigs.escortCityIds.length})`, cls: 'signal-pill is-gold', cityId: sigs.escortCityIds[0].cityId });
    if (pills.length > 0) {
      const strip = el('div', 'mystic-signal-strip');
      for (const p of pills) {
        const btn = el('button', p.cls, p.label);
        btn.type = 'button';
        btn.addEventListener('click', () => (p.gateId ? this.focusGate(p.gateId) : this.focusCity(p.cityId)));
        strip.appendChild(btn);
      }
      inner.appendChild(strip);
    }

    box.appendChild(inner);
    this.engine.invalidateBounds();
  }

  renderInspector() {
    const box = this.inspector;
    if (!this.scene || this.inspectorDismissed) {
      box.classList.add('hidden');
      this.engine.invalidateBounds();
      return;
    }

    if (this.selectedGateId != null) {
      const gate = (this.scene.gates || []).find((g) => Number(g.id) === Number(this.selectedGateId));
      if (gate) {
        this.renderGateInspector(box, gate);
        this.engine.invalidateBounds();
        return;
      }
      this.selectedGateId = null;
    }

    if (this.selectedRealmCode) {
      const realm = (this.scene.mystic?.realms || []).find((r) => r.code === this.selectedRealmCode);
      if (realm) {
        this.renderRealmInspector(box, realm);
        this.engine.invalidateBounds();
        return;
      }
      this.selectedRealmCode = null;
    }

    const city = this.scene.cities.find((c) => c.id === this.selectedCityId)
      || this.scene.cities.find((c) => c.id === this.scene.currentCityId);
    if (!city) {
      box.classList.add('hidden');
      this.engine.invalidateBounds();
      return;
    }

    this.renderCityInspector(box, city);
    this.engine.invalidateBounds();
  }

  buildCloseBtn() {
    const closeBtn = el('button', 'btn btn-ghost btn-icon inspector-close-btn', '✕');
    closeBtn.type = 'button';
    closeBtn.title = 'Thu gọn bảng thông tin';
    closeBtn.setAttribute('aria-label', 'Thu gọn bảng thông tin');
    closeBtn.addEventListener('click', () => {
      this.inspectorDismissed = true;
      this.inspector.classList.add('hidden');
      this.invalidateLayout();
      if (!isCompactLayout()) this.fitView();
    });
    return closeBtn;
  }

  renderGateInspector(box, gate) {
    box.classList.remove('hidden');
    box.innerHTML = '';

    const scroller = el('div', 'map-inspector-scroll');
    const head = el('div', 'inspector-head');
    const titleWrap = el('div');
    titleWrap.append(
      el('div', 'inspector-title', gate.titleVi),
      el('div', 'inspector-sub', `${gate.rankTitleVi || `Cấp ${gate.rank}`} · Gần ${gate.anchorCityNameVi}`)
    );
    const badge = el('span', `gate-rank-badge is-${gate.colorKey || 'azure'}`, gate.isRedGate ? '血' : gate.rank);
    const headActions = el('div', 'inspector-head-actions');
    headActions.append(badge, this.buildCloseBtn());
    head.append(titleWrap, headActions);
    scroller.appendChild(head);

    if (gate.isRedGate) {
      const warn = el('div', 'advice-bar is-warn', 'Huyết Môn khóa đường lui! Cần đánh thắng Yêu Vương hoặc dùng Hộ Mạch Phù phá không.');
      warn.style.marginBottom = '8px';
      scroller.appendChild(warn);
    }
    scroller.appendChild(el('p', 'mystic-lore', gate.loreVi || ''));
    scroller.appendChild(leaderRow('Cảnh giới khuyên dùng', REALM_TIER_NAMES[gate.minRealmTier] || 'Phàm Nhân'));
    scroller.appendChild(leaderRow('Hạn Bạo Động', `Còn ${gate.daysRemaining} ngày`));
    scroller.appendChild(leaderRow('Phần thưởng lõi', gate.coreNameVi || 'Yêu Hạch'));
    if (gate.hasDoubleDungeon) {
      scroller.appendChild(leaderRow('Khí tức bất thường', 'Có dấu hiệu Song Trọng Bí Cảnh'));
    }

    const actions = el('div', 'travel-list');
    const enterBtn = el('button', `btn ${gate.isRedGate ? 'btn-danger' : 'btn-seal'}`, `Tiến Vào Cổng Cấp ${gate.rank}`);
    enterBtn.type = 'button';
    enterBtn.addEventListener('click', () => this.onMysticAction?.(`gate:enter:${gate.id}`));
    actions.appendChild(enterBtn);

    const anchorBtn = el('button', 'btn btn-ghost btn-sm', `Xem ${gate.anchorCityNameVi}`);
    anchorBtn.type = 'button';
    anchorBtn.addEventListener('click', () => this.focusCity(gate.anchorCityId));
    actions.appendChild(anchorBtn);

    scroller.appendChild(actions);
    box.appendChild(scroller);
  }

  renderRealmInspector(box, realm) {
    const cult = this.scene.mystic?.cultivation;
    box.classList.remove('hidden');
    box.innerHTML = '';

    const scroller = el('div', 'map-inspector-scroll');
    const head = el('div', 'inspector-head');
    const titleWrap = el('div');
    titleWrap.append(
      el('div', 'inspector-title', realm.nameVi),
      el('div', 'inspector-sub', `${realm.regionVi} · ${ELEMENT_LABELS[realm.element] || realm.element}`)
    );

    const badge = el('span', 'mystic-realm-seal', realm.nameHan);
    badge.style.borderColor = elementVar(realm.element);
    badge.style.color = elementVar(realm.element);
    badge.style.background = elementSoftVar(realm.element);

    const headActions = el('div', 'inspector-head-actions');
    headActions.append(badge, this.buildCloseBtn());
    head.append(titleWrap, headActions);
    scroller.appendChild(head);

    scroller.appendChild(el('p', 'mystic-lore', realm.loreVi));
    scroller.appendChild(leaderRow('Kỳ bảo đặc hữu', realm.specialtyVi));
    scroller.appendChild(leaderRow('Cảnh giới yêu cầu', REALM_TIER_NAMES[realm.minRealmTier] || 'Phàm Nhân'));
    scroller.appendChild(leaderRow('Độ hiểm trở', `${realm.dangerLevel}/5`));
    scroller.appendChild(leaderRow('Thành trì tiếp giáp', realm.anchorCityNameVi));
    scroller.appendChild(leaderRow('Trạng thái', realm.isDiscovered ? 'Đã khám phá' : 'Chưa từng đặt chân'));
    if (realm.cooldownDays > 0) {
      scroller.appendChild(leaderRow('Hồi phục linh khí', `Còn ${realm.cooldownDays} ngày`));
    }

    if (realm.celestialBoostVi) {
      const boost = el('div', 'advice-bar mystic-boost-bar', `Thiên tượng cộng hưởng: ${realm.celestialBoostVi}`);
      boost.style.marginTop = '8px';
      scroller.appendChild(boost);
    }

    const actions = el('div', 'travel-list');
    const delveBtn = el('button', 'travel-btn mystic-action-btn');
    delveBtn.type = 'button';
    delveBtn.disabled = !realm.isUnlocked || realm.cooldownDays > 0;
    const dlvTop = el('div', 'travel-btn-top');
    dlvTop.append(el('span', '', 'Thám hiểm 3 tầng (Mạo hiểm)'), el('span', 'tabular', realm.cooldownDays > 0 ? `Chờ ${realm.cooldownDays}n` : '3 tầng'));
    delveBtn.append(
      dlvTop,
      el('div', 'travel-btn-meta',
        !realm.isUnlocked
          ? `Tạm khóa: cần cảnh giới ${REALM_TIER_NAMES[realm.minRealmTier] || ''}`
          : realm.cooldownDays > 0
            ? `Linh khí đang hội tụ, mở lại sau ${realm.cooldownDays} ngày.`
            : 'Ngoại Vi → Nội Điện → Cấm Địa. Tự chọn rút lui giữ bảo hay tiến sâu săn cực phẩm!')
    );
    delveBtn.addEventListener('click', () => this.onMysticAction?.(`delve:start:${realm.code}`));
    actions.appendChild(delveBtn);

    const exploreBtn = el('button', 'travel-btn');
    exploreBtn.type = 'button';
    exploreBtn.disabled = !realm.isUnlocked || realm.cooldownDays > 0;
    const expTop = el('div', 'travel-btn-top');
    expTop.append(el('span', '', 'Thám hiểm nhanh'), el('span', 'tabular', realm.cooldownDays > 0 ? `Chờ ${realm.cooldownDays}n` : 'Kỳ bảo'));
    exploreBtn.append(
      expTop,
      el('div', 'travel-btn-meta',
        !realm.isUnlocked
          ? `Tạm khóa: cần cảnh giới ${REALM_TIER_NAMES[realm.minRealmTier] || ''}`
          : realm.cooldownDays > 0
            ? `Linh khí đang hội tụ, mở lại sau ${realm.cooldownDays} ngày.`
            : 'Thu hoạch kỳ trân, nhận Tu Vi, Linh khí, Danh vọng và vật phẩm.')
    );
    exploreBtn.addEventListener('click', () => this.onMysticAction?.(`mystic:explore:${realm.code}`));
    actions.appendChild(exploreBtn);

    const medBtn = el('button', 'travel-btn');
    medBtn.type = 'button';
    medBtn.disabled = !realm.isUnlocked;
    const medTop = el('div', 'travel-btn-top');
    medTop.append(el('span', '', 'Tĩnh tọa hấp linh'), el('span', 'tabular', '1 ngày'));
    medBtn.append(
      medTop,
      el('div', 'travel-btn-meta',
        !realm.isUnlocked
          ? `Tạm khóa: cần cảnh giới ${REALM_TIER_NAMES[realm.minRealmTier] || ''}`
          : 'Hồi phục Linh khí, tăng Tu Vi, giảm 15 Mệt mỏi & 22 Căng thẳng.')
    );
    medBtn.addEventListener('click', () => this.onMysticAction?.(`mystic:meditate:${realm.code}`));
    actions.appendChild(medBtn);

    if (cult?.canBreakthrough) {
      const btBtn = el('button', 'btn btn-seal', 'Đột phá cảnh giới ngay');
      btBtn.type = 'button';
      btBtn.addEventListener('click', () => this.onMysticAction?.('mystic:breakthrough'));
      actions.appendChild(btBtn);
    }

    const anchorBtn = el('button', 'btn btn-ghost btn-sm', `Xem thành ${realm.anchorCityNameVi}`);
    anchorBtn.type = 'button';
    anchorBtn.addEventListener('click', () => this.focusCity(realm.anchorCitadelId));
    actions.appendChild(anchorBtn);

    scroller.appendChild(actions);
    box.appendChild(scroller);
  }

  renderCityInspector(box, city) {
    box.classList.remove('hidden');
    box.innerHTML = '';

    const scroller = el('div', 'map-inspector-scroll');
    const head = el('div', 'inspector-head');
    const titleWrap = el('div');
    titleWrap.append(
      el('div', 'inspector-title', city.nameVi),
      el('div', 'inspector-sub', `${city.regionVi}${city.factionNameVi ? ` · ${city.factionNameVi}` : ''}`)
    );

    const cityGlyph = city.id === this.scene.currentCityId ? '駐' : city.tier === 'village' ? '村' : city.tier === 'capital' ? '都' : '城';
    const badge = el('span', 'seal-stamp', cityGlyph);
    badge.style.width = '28px';
    badge.style.height = '28px';
    badge.style.fontSize = '15px';

    const headActions = el('div', 'inspector-head-actions');
    headActions.append(badge, this.buildCloseBtn());
    head.append(titleWrap, headActions);
    scroller.appendChild(head);
    if (city.art) scroller.appendChild(artFigure(city.art, city.wonderVi ? `Kỳ quan: ${city.wonderVi}` : ''));

    if (city.underSiege) {
      const warNote = el('div', 'advice-bar is-warn', 'Thành đang có chiến sự giao tranh! Đường buôn biến động giá mạnh.');
      warNote.style.marginBottom = '8px';
      scroller.appendChild(warNote);
    }

    if (city.marketShockVi) {
      const shockSign = city.marketShockDelta >= 0 ? '+' : '';
      const shockPct = Math.round((city.marketShockDelta || 0) / 10);
      const shockNote = el('div', 'advice-bar mystic-boost-bar', `Giá biến động (${shockSign}${shockPct}%): ${city.marketShockVi}`);
      shockNote.style.marginBottom = '8px';
      scroller.appendChild(shockNote);
    }

    scroller.appendChild(leaderRow('Hệ số giá', `${(city.priceFactorPermille / 1000).toFixed(2)}×`));
    scroller.appendChild(leaderRow('Đặc sản chính', city.primarySpecialtyVi || '—'));
    if (city.secondarySpecialtyVi) {
      scroller.appendChild(leaderRow('Đặc sản phụ', city.secondarySpecialtyVi));
    }
    scroller.appendChild(leaderRow('Địa hình', city.topographyVi || city.biomeVi || '—'));
    scroller.appendChild(leaderRow('Nguy cơ', `${city.dangerLevel}/5`));
    if (city.governorNameVi) {
      scroller.appendChild(leaderRow('Trấn thủ', city.governorNameVi));
    }
    if (city.spyLevel > 0) {
      scroller.appendChild(leaderRow('Lưới mật thám', `Cấp ${city.spyLevel}`));
    }
    if (city.storedItemsSummaryVi) {
      scroller.appendChild(leaderRow('Hàng ký gửi', city.storedItemsSummaryVi));
    }

    if (city.resourceNamesVi?.length > 0) {
      scroller.appendChild(leaderRow('Tài nguyên địa phương', city.resourceNamesVi.join(' · ')));
    }
    const localGates = (this.scene.gates || []).filter((g) => Number(g.anchorCityId) === city.id);
    if (localGates.length > 0) {
      const gWrap = el('div', 'city-present-heroes');
      gWrap.appendChild(el('div', 'vital-label', `Liệt phùng gần đây (${localGates.length}):`));
      const gList = el('div', 'hero-pill-list');
      for (const g of localGates) {
        const gp = el('button', 'hero-pill', `${g.rank}: ${g.titleVi}`);
        gp.type = 'button';
        gp.addEventListener('click', () => this.focusGate(g.id));
        gList.appendChild(gp);
      }
      gWrap.appendChild(gList);
      scroller.appendChild(gWrap);
    }
    if (city.bestTradeHintVi) {
      const tradeNote = el('div', 'advice-bar', `Thương cơ: ${city.bestTradeHintVi}`);
      tradeNote.style.marginBottom = '8px';
      scroller.appendChild(tradeNote);
    }

    if (city.presentHeroes && city.presentHeroes.length > 0) {
      const wrap = el('div', 'city-present-heroes');
      wrap.appendChild(el('div', 'vital-label', `Người có mặt (${city.presentHeroes.length}):`));
      const list = el('div', 'hero-pill-list');
      for (const h of city.presentHeroes) {
        const tag = h.isNemesis ? ' [Tử Địch]' : h.escortPending ? ' [Hộ Pháp]' : '';
        const pill = el('button', 'hero-pill', `${h.nameVi}${tag}`);
        pill.type = 'button';
        pill.title = `${h.nameVi} · Hảo cảm ${h.affinity ?? 0}/100`;
        pill.addEventListener('click', () => this.onOpenScreen?.('social.heroes', { filterChip: 'here' }));
        list.appendChild(pill);
      }
      wrap.appendChild(list);
      scroller.appendChild(wrap);
    }

    const sig = this.scene.signals || {};
    const sigActions = [];
    if (sig.auction && Number(sig.auction.cityId) === city.id) {
      sigActions.push({ label: 'Tham gia Đấu Giá Hội', cls: 'btn btn-sm btn-seal', run: () => this.onMysticAction?.('auction:join') });
    }
    if (sig.tournament && Number(sig.tournament.cityId) === city.id) {
      sigActions.push({ label: `Vào ${sig.tournament.titleVi}`, cls: 'btn btn-sm btn-seal', run: () => this.onMysticAction?.('tournament:enter') });
    }
    if (sig.calamity && Number(sig.calamity.cityId) === city.id) {
      sigActions.push({ label: `Cứu viện ${sig.calamity.titleVi}`, cls: 'btn btn-sm btn-danger', run: () => this.onOpenScreen?.('society.espionage') });
    }
    if (sig.abode && Number(sig.abode.cityId) === city.id && sig.abode.hasLoot) {
      sigActions.push({ label: `Thu hoạch ${sig.abode.nameVi}`, cls: 'btn btn-sm', run: () => this.onMysticAction?.('abode:collect') });
    }
    for (const letter of sig.letters || []) {
      if (Number(letter.cityId) === city.id) {
        sigActions.push({ label: letter.titleVi, cls: 'btn btn-sm btn-seal', run: () => this.onOpenScreen?.('social.letters') });
      }
    }
    for (const esc of (sig.escortCityIds || [])) {
      if (Number(esc.cityId) === city.id) {
        sigActions.push({ label: `Hộ pháp ${esc.npcNameVi}`, cls: 'btn btn-sm btn-seal', run: () => this.onMysticAction?.(`help_npc_bt:${esc.npcId}`) });
      }
    }
    if (sigActions.length > 0) {
      const sigWrap = el('div', 'city-hub-actions');
      for (const sa of sigActions) {
        const b = el('button', sa.cls, sa.label);
        b.type = 'button';
        b.addEventListener('click', sa.run);
        sigWrap.appendChild(b);
      }
      scroller.appendChild(sigWrap);
    }

    if (city.id === this.scene.currentCityId) {
      const actionsGrid = el('div', 'city-hub-actions');
      const items = [
        { label: 'Phường Thị', cls: 'btn btn-sm btn-seal', run: () => this.onOpenScreen?.('trade.bazaar') },
        { label: 'Động Phủ', cls: 'btn btn-sm', run: () => this.onOpenScreen?.('trade.estate') },
        { label: 'Du ngoạn', cls: 'btn btn-sm', run: () => this.onQuickAction?.('stroll') },
        { label: 'Tĩnh tọa', cls: 'btn btn-sm btn-ghost', run: () => this.onQuickAction?.('rest') },
      ];
      for (const item of items) {
        const btn = el('button', item.cls, item.label);
        btn.type = 'button';
        btn.addEventListener('click', item.run);
        actionsGrid.appendChild(btn);
      }
      scroller.appendChild(actionsGrid);
      box.appendChild(scroller);
      return;
    }

    const travelList = el('div', 'travel-list');
    for (const q of city.quotes || []) {
      const btn = el('button', 'travel-btn');
      btn.type = 'button';
      const blocked = Boolean(q.blockedReasonVi);
      btn.disabled = blocked;

      const top = el('div', 'travel-btn-top');
      top.append(
        el('span', '', `${q.nameVi} · ${q.actualDays} ngày`),
        el('span', 'tabular', q.fee > 0 ? `${formatInt(Math.round(Number(q.fee) || 0))} linh thạch` : 'Miễn phí')
      );
      const meta = el(
        'div',
        'travel-btn-meta',
        blocked
          ? `Tạm khóa: ${q.blockedReasonVi}`
          : `${q.noteVi} · Lương\u00A0${q.rations} · Mệt\u00A0+${q.fatigue}`
      );

      btn.append(top, meta);
      btn.addEventListener('click', () => this.onTravel(city.id, q.modeKey));
      travelList.appendChild(btn);
    }

    const tp = this.scene.mystic?.teleport;
    if (tp) {
      const cult = this.scene.mystic.cultivation;
      const hasQi = cult.spiritQi >= tp.qiCost;
      const tpBtn = el('button', 'travel-btn mystic-action-btn');
      tpBtn.type = 'button';
      tpBtn.disabled = !tp.unlocked || !hasQi;

      const top = el('div', 'travel-btn-top');
      top.append(
        el('span', '', 'Độn Pháp Linh Mạch · 1 ngày'),
        el('span', 'tabular', tp.feeCost > 0 ? `${formatInt(Math.round(Number(tp.feeCost) || 0))} linh thạch` : 'Miễn phí')
      );
      const meta = el(
        'div',
        'travel-btn-meta',
        !tp.unlocked
          ? tp.requirementVi
          : !hasQi
            ? `Thiếu Linh khí (${cult.spiritQi}/${tp.qiCost}). Tĩnh tọa tại huyền cảnh để hồi.`
            : `Vượt long mạch trong 1 ngày · Tốn ${tp.qiCost} Linh khí`
      );
      tpBtn.append(top, meta);
      tpBtn.addEventListener('click', () => this.onMysticAction?.(`mystic:teleport:${city.id}`));
      travelList.appendChild(tpBtn);
    }

    const spyBtn = el('button', 'btn btn-ghost btn-sm', 'Chiến sự & Mật thám');
    spyBtn.type = 'button';
    spyBtn.addEventListener('click', () => this.onOpenScreen?.('society.espionage'));
    travelList.appendChild(spyBtn);

    scroller.appendChild(travelList);
    box.appendChild(scroller);
  }
}
