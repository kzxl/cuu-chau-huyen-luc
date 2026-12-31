import { DEFAULT_H, DEFAULT_OX, DEFAULT_OY, DEFAULT_W, MapEngine } from './map-engine.js';
import { CONTINENTS } from '../engine/core/world-regions.js';
import { el, isCompactLayout } from './dom-utils.js';
import { renderTooltip as renderTooltipImpl, renderGateInspector as renderGateInspectorImpl, renderWildLairInspector as renderWildLairInspectorImpl, renderWildSiteInspector as renderWildSiteInspectorImpl, renderRealmInspector as renderRealmInspectorImpl } from './map-inspectors.js';
import { renderCityInspector as renderCityInspectorImpl } from './city-inspector.js';

const OVERLAY_PANELS = '#top-hud, #starter-hint-card, #world-feed-ticker, .bottom-dock, #map-inspector, #map-controls, #city-quickbar';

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
    onTravel,
    onMysticAction,
    onOpenScreen,
    onOpenPerson,
    onOpenCityFinds,
    onQuickAction,
  }) {
    this.viewport = viewport;
    this.canvas = canvas;
    this.tooltip = tooltip;
    this.inspector = inspector;
    this.onTravel = onTravel;
    this.onMysticAction = onMysticAction;
    this.onOpenScreen = onOpenScreen;
    this.onOpenPerson = onOpenPerson;
    this.onOpenCityFinds = onOpenCityFinds;
    this.onQuickAction = onQuickAction;

    this.scene = null;
    this.selectedCityId = null;
    this.selectedRealmCode = null;
    this.selectedGateId = null;
    this.selectedWildLairId = null;
    this.selectedWildSiteCityId = null;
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
          this.clearPinSelection();
          this.engine.routeFocusActive = false;
          this.engine.setSelection(null, null, null);
          this.inspector?.classList.add('hidden');
          return;
        }
        this.inspectorDismissed = false;
        this.clearPinSelection();
        this.selectedCityId = cityId;
        this.engine.routeFocusActive = true;
        this.engine.setSelection(this.selectedCityId, this.selectedRealmCode, null);
        this.renderInspector();
        const city = this.engine.cityById.get(cityId);
        if (city) this.keepAboveSheet(city.x + this.offsetX, city.y + this.offsetY);
      },
      onSelectRealm: (realmCode) => {
        this.inspectorDismissed = false;
        this.clearPinSelection();
        this.selectedRealmCode = realmCode;
        this.engine.setSelection(this.selectedCityId, this.selectedRealmCode, null);
        this.renderInspector();
        const realm = (this.scene?.mystic?.realms || []).find((r) => r.code === realmCode);
        if (realm) this.keepAboveSheet(realm.x, realm.y);
      },
      onSelectGate: (gateId) => {
        this.inspectorDismissed = false;
        this.clearPinSelection();
        this.selectedGateId = gateId;
        this.engine.setSelection(this.selectedCityId, null, this.selectedGateId, null);
        this.renderInspector();
        const gate = (this.scene?.gates || []).find((g) => Number(g.id) === Number(gateId));
        if (gate) this.keepAboveSheet(gate.x, gate.y);
      },
      onSelectWildLair: (lairId) => {
        this.inspectorDismissed = false;
        this.clearPinSelection();
        this.selectedWildLairId = lairId;
        this.engine.setSelection(this.selectedCityId, null, null, this.selectedWildLairId);
        this.renderInspector();
        const lair = (this.scene?.wildLairs || []).find((l) => Number(l.id) === Number(lairId));
        if (lair) this.keepAboveSheet(lair.x, lair.y);
      },
      onSelectWildSite: (cityId) => {
        this.selectWildSite(cityId);
        const site = this.engine.cityById.get(cityId)?.wildSite;
        if (site) this.keepAboveSheet(site.x, site.y);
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
    const topH = !isLandscape ? heroBottom - rect.top + 8 : 16;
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
    this.clearPinSelection();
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

  /** Only one gate, lair, realm or wild site is selected at a time; the city behind it stays remembered. */
  clearPinSelection() {
    this.selectedRealmCode = null;
    this.selectedGateId = null;
    this.selectedWildLairId = null;
    this.selectedWildSiteCityId = null;
  }

  selectWildSite(cityId) {
    this.clearPinSelection();
    this.selectedWildSiteCityId = Number(cityId);
    this.inspectorDismissed = false;
    this.engine.setSelection(this.selectedCityId, null, null, null, this.selectedWildSiteCityId);
    this.renderInspector();
  }

  focusCity(cityId) {
    if (!this.scene) return;
    const target = this.scene.cities.find((c) => c.id === Number(cityId));
    if (!target) return;
    this.clearPinSelection();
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
    this.clearPinSelection();
    this.selectedGateId = gate.id;
    this.inspectorDismissed = false;
    this.engine.setSelection(this.selectedCityId, null, this.selectedGateId, null);
    this.renderInspector();
    this.focusVisible(gate.x, gate.y, Math.max(1.2, this.scale));
  }

  focusWildLair(lairId) {
    if (!this.scene) return;
    const lair = (this.scene.wildLairs || []).find((l) => Number(l.id) === Number(lairId));
    if (!lair) return;
    this.clearPinSelection();
    this.selectedWildLairId = lair.id;
    this.inspectorDismissed = false;
    this.engine.setSelection(this.selectedCityId, null, null, this.selectedWildLairId);
    this.renderInspector();
    this.focusVisible(lair.x, lair.y, Math.max(1.15, this.scale));
  }

  focusRealm(realmCode) {
    if (!this.scene) return;
    const realm = (this.scene.mystic?.realms || []).find((r) => r.code === realmCode);
    if (!realm) return;
    this.clearPinSelection();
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
    this.renderInspector();
    const site = this.inspectorDismissed ? null : this.engine.cityById.get(this.selectedWildSiteCityId)?.wildSite;
    if (site) this.keepAboveSheet(site.x, site.y);
  }

  renderTooltip(entity, clientX, clientY) { return renderTooltipImpl.call(this, entity, clientX, clientY); }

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

    if (this.selectedWildLairId != null) {
      const lair = (this.scene.wildLairs || []).find((l) => Number(l.id) === Number(this.selectedWildLairId));
      if (lair && lair.discovered) {
        this.renderWildLairInspector(box, lair);
        this.engine.invalidateBounds();
        return;
      }
      this.selectedWildLairId = null;
    }

    if (this.selectedWildSiteCityId != null) {
      const city = this.engine.cityById.get(this.selectedWildSiteCityId);
      if (city?.wildSite) {
        this.renderWildSiteInspector(box, city);
        this.engine.invalidateBounds();
        return;
      }
      this.selectedWildSiteCityId = null;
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

  renderGateInspector(box, gate) { return renderGateInspectorImpl.call(this, box, gate); }

  renderWildLairInspector(box, lair) { return renderWildLairInspectorImpl.call(this, box, lair); }

  renderWildSiteInspector(box, city) { return renderWildSiteInspectorImpl.call(this, box, city); }

  renderRealmInspector(box, realm) { return renderRealmInspectorImpl.call(this, box, realm); }

  renderCityInspector(box, city) { return renderCityInspectorImpl.call(this, box, city); }
}
