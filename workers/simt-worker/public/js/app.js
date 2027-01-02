import { debounce } from '@kzxl/zerojs/async';
import { createIdlePrefetcher, createLazy } from '@kzxl/zerojs/lazy';
import { formatInt } from '@kzxl/zerojs/text';
import { Api } from './api.js';
import { createBootLoader, nextPaint } from './boot-loader.js';
import { artFigure, COMPACT_LAYOUT_QUERY, el, isCompactLayout, portrait } from './dom-utils.js';
import { siteUrl } from './site-url.js';
import { GAME_VERSION_LABEL } from './changelog-content.js';
import {
  applySettings,
  loadSettings,
  motionReduced,
  saveSettings,
  countAlerts, visibleAlerts,
  visibleFeed
} from './settings.js';
import { createAmbienceController } from './ambience-audio.js';
import { playCombatSfx } from './combat-sfx.js';
import { buildClashTurns, clashBeatTiming, clashLogEntry, clashPace, normalizeClashEnemies, skillCastPercents } from './clash-turns.js';
import { attachTip, helpButton } from './screen-sections.js';
import { deltaParts } from './delta-chips.js';
import { renderHudStatusStrip, renderHudMissionPin, formatVitalRateTag } from './hud-torn.js';
import { uiEvents } from './ui-kit.js';
import { applyDomTranslations, getLocale, resolveLocale, setLocale, t, tr, translateNavLabel, translateScreenHeading } from '../engine/core/i18n.js';

const ambience = createAmbienceController();


const DOCK_ICONS = {
  'group.self': [{ tag: 'path', attrs: { d: 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z' } }, { tag: 'path', attrs: { d: 'M5 20c0-3.5 3.1-6 7-6s7 2.5 7 6' } }],
  'group.trade': [{ tag: 'path', attrs: { d: 'M3 8h18l-1.5-4h-15z' } }, { tag: 'path', attrs: { d: 'M5 8v12h14V8' } }, { tag: 'path', attrs: { d: 'M9 13h6' } }],
  'group.social': [{ tag: 'circle', attrs: { cx: '9', cy: '8', r: '3' } }, { tag: 'circle', attrs: { cx: '17', cy: '9', r: '2.5' } }, { tag: 'path', attrs: { d: 'M3 20c0-3 2.5-5 6-5s6 2 6 5' } }, { tag: 'path', attrs: { d: 'M15 20c0-2 1.2-3.5 3-4' } }],
  'group.adventure': [{ tag: 'path', attrs: { d: 'M14.5 4l5.5 5.5-9.5 9.5H5v-5.5z' } }, { tag: 'path', attrs: { d: 'M13 5.5l5.5 5.5' } }],
  'group.world': [{ tag: 'path', attrs: { d: 'M3 20h18M5 20V10M9 20V10M15 20V10M19 20V10M2 10l10-6 10 6' } }],
  settings: [{ tag: 'circle', attrs: { cx: '12', cy: '12', r: '3' } }, { tag: 'path', attrs: { d: 'M12 3.5v2.2M12 18.3v2.2M4.8 6.4l1.6 1.6M17.6 16l1.6 1.6M3.5 12h2.2M18.3 12h2.2M4.8 17.6l1.6-1.6M17.6 8l1.6-1.6' } }]
};

function buildDockIcon(key) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  for (const shape of DOCK_ICONS[key] || DOCK_ICONS['group.self']) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', shape.tag);
    for (const [name, value] of Object.entries(shape.attrs)) element.setAttribute(name, value);
    svg.appendChild(element);
  }
  return svg;
}

const debouncedSearch = debounce((val) => lazyScreenRenderer.peek()?.setQuery(val), 120);

const idlePrefetcher = createIdlePrefetcher({
  concurrency: 1,
  schedule: (cb) => {
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(() => cb(), { timeout: 1500 });
    } else {
      window.setTimeout(cb, 120);
    }
  }
});

// Every new campaign starts in this year; the API still accepts the other scenario codes.
const DEFAULT_SCENARIO = '184';

const state = {
  hud: null,
  selectedGender: 'male',
  activeGroupId: null,
  activeScreenId: null,
  mapDirty: false,
  busy: false,
  settings: loadSettings(),
  settingsTab: 'display'
};
const bootLocale = resolveLocale({ queryLang: new URLSearchParams(globalThis.location?.search ?? '').get('lang'), saveLocale: null, storedLocale: globalThis.localStorage?.getItem?.('simt.web.locale') ?? state.settings.locale });
state.settings.locale = bootLocale;
setLocale(bootLocale);
applyDomTranslations(globalThis.document, bootLocale);
const DEFAULT_PLAYER_NAMES = new Set(['Lữ Khách', 'Wanderer', '旅人', '']);
function syncTitleLocaleToggle(locale) {
  const toggle = globalThis.document?.getElementById?.('title-locale-toggle');
  if (!toggle) return;
  toggle.querySelectorAll('.locale-btn').forEach((btn) => {
    const active = btn.dataset.locale === locale;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}
function syncModeBadge() {
  if (!dom.localModeBadge) return;
  dom.localModeBadge.textContent = Api.mode === 'server'
    ? t('title.serverModeBadge')
    : t('title.localModeBadge');
}
syncTitleLocaleToggle(bootLocale);
async function changeLocale(rawLocale) {
  const locale = setLocale(rawLocale);
  state.settings = saveSettings({ ...state.settings, locale });
  globalThis.localStorage?.setItem?.('simt.web.locale', locale);
  if (state.hud?.meta) state.hud.meta.locale = locale;
  applyDomTranslations(globalThis.document, locale);
  syncTitleLocaleToggle(locale);
  syncModeBadge();
  if (dom.playerNameInput && DEFAULT_PLAYER_NAMES.has(dom.playerNameInput.value.trim())) {
    dom.playerNameInput.value = t('title.defaultName', {}, locale);
  }
  if (state.hud?.hasActiveSave) {
    try {
      const freshHud = await Api.getState();
      if (freshHud?.hasActiveSave) updateHud(freshHud);
      else updateHud(state.hud);
    } catch {
      updateHud(state.hud);
    }
    state.mapDirty = true;
    try {
      const freshMap = await Api.getMap();
      state.mapDirty = false;
      await mapCanvas.render(freshMap);
    } catch { /* map refresh is best-effort */ }
    if (state.activeScreenId) await openScreen(state.activeScreenId);
  } else {
    if (state.hud) updateHud(state.hud);
    await loadTitleScreen();
  }
  return locale;
}
globalThis.addEventListener?.('simt:locale-changed', (event) => { void changeLocale(event.detail?.locale ?? event.detail ?? bootLocale); });
uiEvents.on('locale-changed', (locale) => { void changeLocale(locale); });
applySettings(state.settings);

const dom = {
  titleScreen: document.getElementById('title-screen'),
  savesSection: document.getElementById('saves-section'),
  savesList: document.getElementById('saves-list'),
  genderToggle: document.getElementById('gender-toggle'),
  playerNameInput: document.getElementById('input-player-name'),
  startNewBtn: document.getElementById('btn-start-new'),
  titleError: document.getElementById('title-error'),
  importSaveBtn: document.getElementById('btn-import-save'),
  importSaveInput: document.getElementById('input-import-save'),
  exportSaveBtn: null,
  worldFeedTicker: document.getElementById('world-feed-ticker'),
  localModeBadge: document.getElementById('local-mode-badge'),

  hudOverlay: document.getElementById('hud-overlay'),
  topHud: document.getElementById('top-hud'),
  mapControls: document.getElementById('map-controls'),
  cityQuickbar: document.getElementById('city-quickbar'),
  bottomDock: document.getElementById('bottom-dock'),
  toastStack: document.getElementById('toast-stack'),

  hudYear: document.getElementById('hud-year'),
  hudMonth: document.getElementById('hud-month'),
  hudPlayerName: document.getElementById('hud-player-name'),
  hudRepTitle: document.getElementById('hud-rep-title'),
  hudCityName: document.getElementById('hud-city-name'),
  hudSeason: document.getElementById('hud-season'),
  hudTurn: document.getElementById('hud-turn'),
  hudLifespan: document.getElementById('hud-lifespan'),
  barExpPool: document.getElementById('bar-exp-pool'),
  valExpPool: document.getElementById('val-exp-pool'),
  barStamina: document.getElementById('bar-stamina'),
  valStamina: document.getElementById('val-stamina'),
  barFatigue: document.getElementById('bar-fatigue'),
  valFatigue: document.getElementById('val-fatigue'),
  barExp: document.getElementById('bar-exp'),
  valExp: document.getElementById('val-exp'),
  rateStamina: document.getElementById('rate-stamina'),
  rateFatigue: document.getElementById('rate-fatigue'),
  rateExp: document.getElementById('rate-exp'),
  rateExpPool: document.getElementById('rate-exp-pool'),
  hudStatusStrip: document.getElementById('hud-status-strip'),
  hudMissionPin: document.getElementById('hud-mission-pin'),
  btnBreakthrough: document.getElementById('btn-breakthrough'),
  barQi: document.getElementById('bar-qi'),
  valQi: document.getElementById('val-qi'),
  hudFoundation: document.getElementById('hud-foundation'),
  hudRealms: document.getElementById('hud-realms'),
  btnToggleHeroCard: document.getElementById('btn-toggle-hero-card'),
  btnSeclude: document.getElementById('btn-seclude'),
  btnQuickCult: document.getElementById('btn-quick-cult'),
  starterHintCard: document.getElementById('starter-hint-card'),
  starterHintText: document.getElementById('starter-hint-text'),
  hintExploreBadge: document.getElementById('hint-explore-badge'),
  btnHintOk: document.getElementById('btn-hint-ok'),
  btnHintDismiss: document.getElementById('btn-hint-dismiss'),
  btnHintReopen: document.getElementById('btn-hint-reopen'),
  hudCash: document.getElementById('hud-cash'),
  hudSafe: document.getElementById('hud-safe'),
  hudFame: document.getElementById('hud-fame'),
  alertCount: document.getElementById('alert-count'),
  quickCityName: document.getElementById('quick-city-name'),
  btnStroll: document.getElementById('btn-stroll'),

  drawerBackdrop: document.getElementById('drawer-backdrop'),
  drawerTitle: document.getElementById('drawer-title'),
  drawerStatus: document.getElementById('drawer-status'),
  drawerSubtabs: document.getElementById('drawer-subtabs'),
  drawerSearch: document.getElementById('drawer-search'),
  drawerFilterChips: document.getElementById('drawer-filter-chips'),
  drawerBody: document.getElementById('drawer-body'),
  appraisalBar: document.getElementById('appraisal-bar'),

  modalBackdrop: document.getElementById('modal-backdrop'),
  modalTitle: document.getElementById('modal-title'),
  modalSub: document.getElementById('modal-sub'),
  modalBody: document.getElementById('modal-body')
};
dom.modalCard = document.getElementById('modal-card');

const bootLoader = createBootLoader({
  root: document.getElementById('boot-loader'),
  textEl: document.getElementById('boot-loader-text')
});

const lazyMapCanvas = createLazy(async () => {
  const { MapCanvas } = await import('./map-canvas.js');
  const mc = new MapCanvas({
    viewport: document.getElementById('map-viewport'),
    canvas: document.getElementById('map-surface'),
    tooltip: document.getElementById('map-tooltip'),
    inspector: document.getElementById('map-inspector'),
    onTravel: (cityId, modeKey) => executeCommand('world.map', `travel:${cityId}:${modeKey}`, null),
    onMysticAction: (cmd) => executeCommand('world.map', cmd, null),
    onOpenScreen: (screenId, opts) => openScreen(screenId, opts),
    onOpenPerson: (npcId) => showPersonModal(npcId),
    onOpenCityFinds: (city) => showCityFindsModal(city),
    onQuickAction: (action) => {
      if (action === 'explore') exploreHere();
    }
  });
  mc.setTravellers(state.settings.travellers);
  mc.setRoutes(state.settings.routes);
  return mc;
});

const mapCanvas = {
  async render(scene) {
    const mc = await lazyMapCanvas.get();
    mc.render(scene);
  },
  showHome() { lazyMapCanvas.peek()?.showHome(); },
  fitView() { lazyMapCanvas.peek()?.fitView(); },
  focusPlayer() { lazyMapCanvas.peek()?.focusPlayer(); },
  focusRegion(code) { lazyMapCanvas.peek()?.focusRegion(code); },
  focusCity(id) { lazyMapCanvas.peek()?.focusCity(id); },
  focusRealm(code) { lazyMapCanvas.peek()?.focusRealm(code); },
  focusGate(id) { lazyMapCanvas.peek()?.focusGate(id); },
  focusWildLair(id) { lazyMapCanvas.peek()?.focusWildLair(id); },
  zoomBy(factor) { lazyMapCanvas.peek()?.zoomBy(factor); },
  setPaused(flag) { lazyMapCanvas.peek()?.setPaused(flag); },
  invalidateLayout() { lazyMapCanvas.peek()?.invalidateLayout(); },
  setTravellers(flag) { lazyMapCanvas.peek()?.setTravellers(flag); },
  setRoutes(flag) { lazyMapCanvas.peek()?.setRoutes(flag); },
  toggleEvents() { return lazyMapCanvas.peek()?.toggleEvents() ?? false; },
  toggleFactions() { return lazyMapCanvas.peek()?.toggleFactions() ?? false; },
  toggleLeyLines() { return lazyMapCanvas.peek()?.toggleLeyLines() ?? false; },
  toggleMystic() { return lazyMapCanvas.peek()?.toggleMystic() ?? false; },
  toggleTravellers() { return lazyMapCanvas.peek()?.toggleTravellers() ?? false; },
  toggleRoutes() { return lazyMapCanvas.peek()?.toggleRoutes() ?? false; },
  toggleFog() { return lazyMapCanvas.peek()?.toggleFog() ?? false; },
};

const lazyScreenRenderer = createLazy(async () => {
  const { ScreenRenderer } = await import('./screen-renderer.js');
  const sr = new ScreenRenderer({
    bodyEl: dom.drawerBody,
    appraisalEl: dom.appraisalBar,
    filterChipsEl: dom.drawerFilterChips,
    onCommand: (screenId, commandId, qty) => executeCommand(screenId, commandId, qty),
    onOpenPerson: (npcId) => showPersonModal(npcId),
    onPreview: (screenId, commandId, qty) => Api.previewCommand(screenId, commandId, qty),
    onRetry: () => {
      if (state.activeScreenId) openScreen(state.activeScreenId);
    },
    onClearFilter: () => {
      dom.drawerSearch.value = '';
      sr.setQuery('');
    },
    onFocusCity: async (cityId) => {
      await closeDrawer({ skipFlush: true });
      await flushMapIfDirty();
      mapCanvas.focusCity(cityId);
    },
    onFocusRealm: async (realmCode) => {
      await closeDrawer({ skipFlush: true });
      await flushMapIfDirty();
      mapCanvas.focusRealm(realmCode);
    },
    onFocusGate: async (gateId) => {
      await closeDrawer({ skipFlush: true });
      await flushMapIfDirty();
      mapCanvas.focusGate(gateId);
    },
    onFocusWildLair: async (lairId) => {
      await closeDrawer({ skipFlush: true });
      await flushMapIfDirty();
      mapCanvas.focusWildLair(lairId);
    },
    onOpenScreen: (screenId) => openScreen(screenId)
  });
  return sr;
});

function warmActiveGameChunks() {
  idlePrefetcher.enqueue('screen-renderer', () => lazyScreenRenderer.get(), { priority: 3 });
  idlePrefetcher.enqueue('app-modals', () => lazyModals.get(), { priority: 2 });
}

function warmTitleScreenChunks() {
  idlePrefetcher.enqueue('sim-engine', () => { Api.preloadEngine(); }, { priority: 2 });
  idlePrefetcher.enqueue('map-canvas', () => lazyMapCanvas.get(), { priority: 1 });
}

function toast(message, kind = 'ok') {
  const node = el('div', `toast${kind === 'error' ? ' is-error' : kind === 'warn' ? ' is-warn' : ''}`, message);
  dom.toastStack.appendChild(node);
  window.setTimeout(() => node.remove(), 4200);
}

function setGameChromeVisible(visible) {
  dom.hudOverlay.classList[visible ? 'remove' : 'add']('hidden');
  dom.titleScreen.classList[visible ? 'add' : 'remove']('hidden');
}

function compactDrawerStatus(line, hud = state.hud) {
  const raw = String(line || '').trim();
  if (!raw) return '';
  if (!hud?.hasActiveSave) return raw;

  const city = String(hud.currentCityName || '').trim();
  const cash = Math.round(Number(hud.liquidCash) || 0);
  const cashText = formatInt(cash);
  const dateLong = hud.dateLong || (hud.year && hud.month && hud.day
    ? `Ngày ${hud.day} Tháng ${hud.month} Năm ${hud.year}`
    : '');
  const dateShort = hud.dateShort || (hud.year && hud.month && hud.day
    ? `${String(hud.day).padStart(2, '0')}/${String(hud.month).padStart(2, '0')}/${hud.year}`
    : '');

  const isHudRepeat = (part) => {
    if (city && part === city) return true;
    if (dateLong && part === dateLong) return true;
    if (dateShort && part === dateShort) return true;
    if (/^Ngày \d+ Tháng \d+ Năm \d+$/.test(part)) return true;
    if (/^Day \d+, Month \d+, Year \d+$/.test(part)) return true;
    if (/^\d{3,4}年\d+月\d+日$/.test(part)) return true;
    if (/^\d{2}\/\d{2}\/\d{2,4}$/.test(part)) return true;
    if (part === `Túi ${cash} linh thạch` || part === `Túi ${cashText} linh thạch`) return true;
    if (part === `Bag ${cash} spirit stones` || part === `Bag ${cashText} spirit stones`) return true;
    if (part === `${cash} linh thạch` || part === `${cashText} linh thạch`) return true;
    if (part === `${cash} spirit stones` || part === `${cashText} spirit stones`) return true;
    if (/^Mệt\s+\d+$/.test(part) || /^Mệt mỏi\s+\d+%?$/.test(part) || /^Fatigue\s+\d+%?$/i.test(part)) return true;
    return false;
  };

  const parts = raw.split(/\s*[·•]\s*/).map((part) => part.trim()).filter(Boolean);
  const kept = parts.filter((part) => !isHudRepeat(part));
  if (kept.length === 0) return '';
  return kept.join(' · ');
}

const drawerStatusTips = [];
if (dom.drawerStatus) {
  dom.drawerStatus.tabIndex = 0;
  attachTip(dom.drawerStatus, drawerStatusTips);
}

function setDrawerStatus(line, tips = []) {
  drawerStatusTips.splice(0, drawerStatusTips.length, ...(Array.isArray(tips) ? tips.filter(Boolean) : []));
  if (!dom.drawerStatus) return;
  dom.drawerStatus.textContent = compactDrawerStatus(line);
  dom.drawerStatus.classList.toggle('has-tip', drawerStatusTips.length > 0);
}

function updateHud(hud) {
  state.hud = hud;
  if (dom.hudLifespan && hud?.lifespan) {
    const left = Math.max(0, Math.trunc(Number(hud.lifespan.remainingYears) || 0));
    dom.hudLifespan.textContent = getLocale() === 'vi' ? `còn ${left} năm` : t('hud.lifespanLeft', { years: left });
    const pressure = hud.lifespan;
    const eta = Number(pressure.yearsToBreakthrough);
    dom.hudLifespan.title = `${t('hud.lifespanTip', { age: pressure.ageYears, max: pressure.maxYears, generation: pressure.generation })}${Number.isFinite(eta) ? ` · ${t('hud.etaBreakthrough', { years: eta })}` : ''}`;
    const stat = dom.hudLifespan.closest('.hud-stat');
    stat?.classList.toggle('is-warn', pressure.warningLevel === 'warn' || pressure.warningLevel === 'danger' || left <= 15);
    stat?.classList.toggle('is-danger', pressure.warningLevel === 'critical');
  }
  if (!hud || !hud.hasActiveSave) {
    setGameChromeVisible(false);
    return;
  }

  setGameChromeVisible(true);
  dom.hudYear.textContent = String(hud.year);
  dom.hudMonth.textContent = t('hud.monthDay', { month: hud.month, day: hud.day });
  dom.hudPlayerName.textContent = hud.playerName;
  const realmName = [hud.cultivation?.realmNameVi, hud.cultivation?.subStageNameVi].filter(Boolean).join(' ');
  dom.hudRepTitle.textContent = realmName ? `${realmName} · ${hud.reputationTitle}` : hud.reputationTitle;
  dom.hudCityName.textContent = hud.wildSiteNameVi ? t('hud.outside', { city: hud.currentCityName }) : hud.currentCityName;
  dom.quickCityName.textContent = hud.wildSiteNameVi || hud.currentCityName;
  dom.btnStroll.textContent = hud.wildSiteNameVi ? t('toolbar.explore') : t('toolbar.stroll');
  dom.btnStroll.title = hud.wildSiteNameVi ? t('toolbar.exploreTip') : t('toolbar.strollTip');
  document.getElementById('btn-camp').hidden = !hud.wildSiteNameVi;
  dom.hudSeason.textContent = t('hud.season', { season: hud.seasonLabel });
  dom.hudTurn.textContent = t('hud.turn', { turn: hud.turn });

  const staminaRatio = Math.max(0, Math.min(1, hud.stamina / Math.max(1, hud.maxStamina)));
  dom.barStamina.style.transform = `scaleX(${staminaRatio})`;
  dom.barStamina.className = `vital-fill${staminaRatio < 0.25 ? ' is-danger' : staminaRatio < 0.5 ? ' is-warn' : ''}`;
  dom.valStamina.textContent = `${hud.stamina}/${hud.maxStamina}`;

  const fatigueRatio = Math.max(0, Math.min(1, hud.fatigue / 100));
  dom.barFatigue.style.transform = `scaleX(${fatigueRatio})`;
  dom.barFatigue.className = `vital-fill${hud.fatigue >= 70 ? ' is-danger' : ' is-calm'}`;
  dom.valFatigue.textContent = String(Math.max(0, Math.trunc(Number(hud.fatigue) || 0)));

  if (hud.cultivation) {
    const c = hud.cultivation;
    const ratio = (value, max) => Math.max(0, Math.min(1, value / Math.max(1, max)));
    dom.barExp.style.transform = `scaleX(${ratio(c.cultivationExp, c.nextTierExp)})`;
    dom.barExp.className = `vital-fill${c.canBreakthrough ? ' is-ready' : ' is-jade'}`;
    dom.valExp.textContent = `${c.cultivationExp}/${c.nextTierExp}`;
    dom.btnBreakthrough.classList.toggle('hidden', !c.canBreakthrough);
    dom.barQi.style.transform = `scaleX(${ratio(c.spiritQi, c.maxSpiritQi)})`;
    dom.valQi.textContent = `${c.spiritQi}/${c.maxSpiritQi}`;
    dom.hudFoundation.textContent = `${c.foundation}%`;
    dom.hudRealms.textContent = `${c.realmsVisited}/${c.totalRealms}`;
  }
  if (hud.cultivation && dom.btnQuickCult) {
    dom.btnQuickCult.textContent = hud.cultivation.canBreakthrough ? t('toolbar.breakthrough') : t('toolbar.cultivate');
    dom.btnQuickCult.classList.toggle('btn-seal', Boolean(hud.cultivation.canBreakthrough));
    dom.btnQuickCult.classList.toggle('btn-ghost', !hud.cultivation.canBreakthrough);
  }
  if (hud.cultivation && dom.barExpPool && dom.valExpPool) {
    const pool = hud.cultivation.experiencePoints ?? 100;
    const poolRatio = Math.max(0, Math.min(1, pool / 100));
    dom.barExpPool.style.transform = `scaleX(${poolRatio})`;
    dom.barExpPool.className = `vital-fill${pool < 20 ? ' is-danger' : ' is-azure'}`;
    dom.valExpPool.textContent = `${pool}/100`;
  }
  const fullLabel = tr('hudTorn.full', 'ĐẦY');
  for (const [elRate, kind] of [
    [dom.rateStamina, 'stamina'],
    [dom.rateFatigue, 'fatigue'],
    [dom.rateExp, 'exp'],
    [dom.rateExpPool, 'pool'],
  ]) {
    if (!elRate) continue;
    const label = formatVitalRateTag(kind, hud);
    elRate.textContent = label;
    elRate.classList.toggle('is-full', label === fullLabel);
  }
  renderHudStatusStrip(dom.hudStatusStrip, hud.tornHud?.statusBadges || []);
  renderHudMissionPin(dom.hudMissionPin, hud.tornHud?.activeMission || null, {
    onOpenScreen: (screenId) => openScreen(screenId),
    onFocusCity: (cityId) => mapCanvas.focusCity(cityId),
  });
  if (dom.starterHintText && hud.starterGuide?.hintVi) {
    dom.starterHintText.textContent = hud.starterGuide.hintVi;
  }
  if (dom.hintExploreBadge && hud.exploration) {
    dom.hintExploreBadge.textContent = t('hud.regions', { found: hud.exploration.discoveredCount, total: hud.exploration.totalCities });
  }
  ambience.setSeason(hud.seasonKey);

  dom.hudCash.textContent = `${formatInt(Math.round(Number(hud.liquidCash) || 0))}`;
  dom.hudSafe.textContent = formatInt(Math.round(Number(hud.safeCash) || 0));
  dom.hudFame.textContent = formatInt(Math.round(Number(hud.fame) || 0));
  const alertTotal = countAlerts(visibleAlerts(hud.alerts || [], state.settings));
  dom.alertCount.textContent = String(alertTotal);
  document.getElementById('btn-alerts')?.classList.toggle('has-alerts', alertTotal > 0);

  if (dom.worldFeedTicker) {
    const feed = visibleFeed(hud.worldFeed, state.settings.news);
    const topFeed = feed.length > 0 ? feed[0] : null;
    if (topFeed) {
      dom.worldFeedTicker.replaceChildren();
      dom.worldFeedTicker.append(
        el('span', 'world-feed-tag', topFeed.dateShort || t('hud.newsTag')),
        el('span', 'world-feed-text', `${topFeed.titleVi}: ${topFeed.bodyVi}`)
      );
      dom.worldFeedTicker.classList.remove('hidden');
    } else {
      dom.worldFeedTicker.classList.add('hidden');
    }
  }

  renderBottomDock(hud.navGroups || []);
}

function renderBottomDock(groups) {
  dom.bottomDock.replaceChildren();
  groups.forEach((group, idx) => {
    const btn = el('button', `dock-item${state.activeGroupId === group.id ? ' is-active' : ''}`);
    btn.type = 'button';
    const locale = getLocale();
    const groupTitle = locale === 'vi' ? group.title : translateNavLabel(group.id, group.title, locale);
    btn.title = `${groupTitle} — ${group.subtitle}`;
    const icon = buildDockIcon(group.id);

    btn.append(
      el('span', 'dock-key', String(idx + 1)),
      icon,
      el('span', '', groupTitle)
    );
    if (group.badgeCount > 0) {
      btn.appendChild(el('span', 'dock-badge', group.badgeCount > 9 ? '9+' : String(group.badgeCount)));
    }
    btn.addEventListener('click', () => {
      openGroup(group);
    });
    dom.bottomDock.appendChild(btn);
  });

  const settings = el('button', 'dock-item dock-settings');
  settings.type = 'button';
  settings.id = 'btn-settings';
  settings.title = t('toolbar.settingsDock');
  const icon = buildDockIcon('settings');
  settings.append(icon, el('span', '', translateNavLabel('settings', 'Cài đặt', getLocale())));
  settings.addEventListener('click', showSettingsModal);
  dom.bottomDock.appendChild(settings);
}

function openGroup(group) {
  state.activeGroupId = group.id;
  renderBottomDock(state.hud?.navGroups || []);
  openScreen(group.defaultScreenId);
}

function syncMapPause() {
  const modalOpen = Boolean(dom.modalBackdrop && !dom.modalBackdrop.classList.contains('hidden'));
  mapCanvas.setPaused(Boolean(state.activeScreenId) || modalOpen);
}

async function flushMapIfDirty() {
  if (!state.mapDirty) return;
  try {
    const mapScene = await Api.getMap();
    state.mapDirty = false;
    await mapCanvas.render(mapScene);
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function openScreen(screenId, opts = {}) {
  const filterChip = opts.filterChip;
  if (screenId === 'world.map') {
    closeDrawer();
    return;
  }

  if (!(document.activeElement instanceof HTMLElement) || !dom.drawerBackdrop.contains(document.activeElement)) lastDrawerFocus = document.activeElement instanceof HTMLElement ? document.activeElement : lastDrawerFocus;
  state.activeScreenId = screenId;
  const groups = state.hud?.navGroups || [];
  const owner = groups.find((g) => g.screens.some((s) => s.id === screenId));
  if (owner) state.activeGroupId = owner.id;
  renderBottomDock(groups);

  dom.drawerBackdrop.classList.remove('hidden');
  debouncedSearch.cancel?.();
  syncMapPause();
  dom.drawerSubtabs.replaceChildren();
  if (owner) {
    for (const s of owner.screens) {
      const tabTitle = translateNavLabel(s.id, s.title, getLocale());
      const tab = el('button', `subtab${s.id === screenId ? ' is-active' : ''}${s.isUnlocked ? '' : ' is-locked'}`, s.isUnlocked ? tabTitle : `${t('drawer.locked')} ${tabTitle}`);
      tab.type = 'button';
      tab.title = s.subtitle;
      if (s.badgeCount > 0) {
        tab.appendChild(el('span', 'subtab-badge', String(s.badgeCount)));
      }
      tab.addEventListener('click', () => openScreen(s.id));
      dom.drawerSubtabs.appendChild(tab);
    }
  }

  dom.drawerTitle.textContent = t('drawer.loading');
  setDrawerStatus('');
  dom.drawerSearch.value = '';
  const loadedSr = lazyScreenRenderer.peek();
  if (loadedSr) {
    loadedSr.query = '';
    loadedSr.activeChip = filterChip || 'all';
    loadedSr.setLoading();
  } else {
    const loadingPanel = el('div', 'state-panel');
    loadingPanel.appendChild(el('strong', '', 'Đang mở sổ...'));
    dom.drawerBody.replaceChildren(loadingPanel);
  }

  try {
    const [screen, sr] = await Promise.all([Api.getScreen(screenId), lazyScreenRenderer.get()]);
    sr.query = '';
    sr.activeChip = filterChip || 'all';
    dom.drawerTitle.textContent = translateScreenHeading(screen.title, getLocale());
    setDrawerStatus(screen.statusLine, screen.statusTip);
    const chipKeys = new Set((screen.filterChips || []).map((chip) => chip.key));
    if (!filterChip && screen.defaultChip && chipKeys.has(screen.defaultChip)) {
      sr.activeChip = screen.defaultChip;
    } else if (!chipKeys.has(sr.activeChip)) {
      sr.activeChip = screen.defaultChip || screen.filterChips?.[0]?.key || 'all';
    }
    sr.render(screen);
  } catch (err) {
    dom.drawerTitle.textContent = t('drawer.loadError');
    const sr = lazyScreenRenderer.peek();
    if (sr) sr.setError(err.message);
    else dom.drawerBody.textContent = err.message;
  }
}

let lastDrawerFocus = null;
let lastModalFocus = null;

function closeDrawer({ skipFlush = false } = {}) {
  state.activeScreenId = null;
  state.activeGroupId = null;
  dom.drawerBackdrop.classList.add('hidden');
  debouncedSearch.cancel?.();
  renderBottomDock(state.hud?.navGroups || []);
  syncMapPause();
  if (lastDrawerFocus?.isConnected && typeof lastDrawerFocus.focus === 'function') lastDrawerFocus.focus();
  lastDrawerFocus = null;
  if (!skipFlush) flushMapIfDirty();
}

async function executeCommand(screenId, commandId, qty) {
  if (String(commandId || '') === 'mystic:breakthrough') {
    await openBreakthroughRitualModal();
    return { ok: true };
  }
  if (state.busy) return;
  state.busy = true;
  dom.drawerBody?.setAttribute('aria-busy', 'true');
  const includeMap = !(state.activeScreenId && screenId !== 'world.map');
  try {
    let res = await Api.executeCommand(screenId, commandId, qty, { includeMap });
    if (res.state) updateHud(res.state);
    if (res.map) {
      state.mapDirty = false;
      mapCanvas.render(res.map);
    } else if (!includeMap) {
      state.mapDirty = true;
    }

    if (res.screen && state.activeScreenId === screenId) {
      dom.drawerTitle.textContent = translateScreenHeading(res.screen.title, getLocale());
      setDrawerStatus(res.screen.statusLine, res.screen.statusTip);
      (await lazyScreenRenderer.get()).render(res.screen, { keepSelection: true });
    }

    const isChatCmd = /^(npc_chat|chat|local_chat):/.test(String(commandId || ''));
    const isHeldBySession = res.errorCode === 'session.active';
    const hasUpdatedSession = Boolean(res.session && (isHeldBySession || res.sessionUpdated !== false));
    if (res.clash) {
      let clashRes = res;
      for (;;) {
        const clashEnd = await playClashScene(clashRes.clash);
        if (!clashEnd?.again || !clashRes.clash?.againCommand || !clashRes.session) break;
        const nextCommand = clashRes.clash.againCommand;
        const nextScreen = clashRes.session.kind === 'wild' ? 'world.chronicle' : 'world.realms';
        clashRes = await Api.executeCommand(nextScreen, nextCommand, qty, { includeMap });
        if (clashRes.state) updateHud(clashRes.state);
        if (nextCommand === 'wild:act:advance_deep' || !clashRes.clash) break;
      }
      res = clashRes;
      if (res.session) {
        const resumed = await Api.executeCommand(
          res.session.kind === 'wild' ? 'world.chronicle' : 'world.realms',
          'session:resume',
          null,
          { includeMap: false }
        );
        if (resumed.state) updateHud(resumed.state);
        if (resumed.session) res = { ...res, session: resumed.session };
      }
      if (!res.session && !res.completedSession) closeModal();
    }

    if (res.dialogue && (String(commandId).startsWith('npc_chat:') || state.settings.chatDialog !== false)) {
      showNpcChatModal(res.dialogue, screenId);
    } else if (res.completedSession) {
      showCompletedSessionModal(res.completedSession);
    } else if (hasUpdatedSession && !isChatCmd) {
      if (res.session) showInteractiveModal(res.session, screenId);
    } else if (res.place) {
      showPlaceModal(res.place);
    } else if (res.haggle) {
      showHaggleModal(res.haggle);
    } else if (res.notice) {
      showNoticeModal(res.notice);
    } else if (res.jobs) {
      showJobsModal(res.jobs);
    } else if (res.ok && /^(haggle|post:put):/.test(String(commandId || ''))) {
      closeModal(); // the deal is done
    }

    if (res.lifeSummary) showLifeSummaryModal(res.lifeSummary, res.reincarnationView);
    else if (String(commandId || '') === 'reincarnate:preview_life' && res.reincarnationView) showPastLivesModal(res.reincarnationView);
    else if (String(commandId || '').startsWith('reincarnate:rebirth:') && res.ok && res.reincarnationView) showPastLivesModal(res.reincarnationView);

    if (res.ok && state.settings.ambienceAudio) {
      const cmdStr = String(commandId || '');
      if (cmdStr.startsWith('leisure:tea')) ambience.playChime('tea');
      else if (cmdStr.startsWith('leisure:stamp:') || cmdStr.startsWith('leisure:festival:') || cmdStr === 'leisure:fortune') ambience.playChime('seal');
      else if (cmdStr.startsWith('mystic:breakthrough') || cmdStr.startsWith('ritual_bt:attempt') || cmdStr.startsWith('tribulation:act:')) ambience.playChime('breakthrough');
    }
    const isShownInDialog = res.ok && (/^(place:open:|job:open$)/.test(String(commandId || '')) || Boolean(res.haggle || res.notice));
    if (!isShownInDialog) toast(res.message || (res.ok ? t('toasts.done') : t('toasts.failed')), res.ok ? 'ok' : 'error');
    if (res.report && res.daysAdvanced > 0) {
      const sign = res.report.net >= 0 ? '+' : '';
      toast(t('toasts.cashflow', { days: res.report.days, sign, net: formatInt(Math.round(Number(res.report.net) || 0)) }), res.report.net < 0 ? 'warn' : 'ok');
    }
    return res;
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    state.busy = false;
    dom.drawerBody?.removeAttribute('aria-busy');
  }
}



async function triggerStroll() {
  if (state.busy) return;
  state.busy = true;
  try {
    const outcome = await Api.stroll();
    if (outcome.state) updateHud(outcome.state);
    if (outcome.map) mapCanvas.render(outcome.map);
    if (outcome.errorCode === 'session.active' && outcome.session) {
      showInteractiveModal(outcome.session);
      toast(outcome.message, 'warn');
    } else {
      showStrollModal(outcome);
    }
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    state.busy = false;
  }
}

/** One button, two places: stroll the streets inside a city, or push into the wilds outside it. */
function exploreHere() {
  if (state.hud?.wildSiteNameVi) return executeCommand('world.map', `wild:enter:city:${state.hud.currentCityId}`, null);
  return triggerStroll();
}

function showModal(title, subtitle, bodyNodes) {
  if (!(document.activeElement instanceof HTMLElement) || !dom.modalBackdrop.contains(document.activeElement)) lastModalFocus = document.activeElement instanceof HTMLElement ? document.activeElement : lastModalFocus;
  dom.modalTitle.textContent = title;
  dom.modalSub.textContent = subtitle || '';
  dom.modalBody.replaceChildren();
  for (const node of bodyNodes) dom.modalBody.appendChild(node);
  dom.modalBackdrop.classList.remove('hidden');
  syncMapPause();
}

let clashAbort = null;
let chatAbort = null;

function closeModal() {
  dom.modalBackdrop.classList.add('hidden');
  if (dom.modalCard) {
    delete dom.modalCard.dataset.sessionKind;
    dom.modalCard.classList.remove('is-settings', 'is-chat', 'is-legal');
  }
  clashAbort?.();
  clashAbort = null;
  chatAbort?.();
  chatAbort = null;
  syncMapPause();
  if (lastModalFocus?.isConnected && typeof lastModalFocus.focus === 'function') lastModalFocus.focus();
  lastModalFocus = null;
}

function renderBeatFeed(beats, fallbackLogs = []) {
  const normalized = Array.isArray(beats) && beats.length > 0
    ? beats
    : (Array.isArray(fallbackLogs) ? fallbackLogs : []).map((line, idx) => ({
      step: idx + 1,
      phaseVi: `Hồi ${idx + 1}`,
      actorVi: '',
      tone: 'info',
      textVi: String(line),
      deltaVi: ''
    }));
  if (normalized.length === 0) return null;
  const feed = el('div', 'beat-feed');
  normalized.forEach((b, idx) => {
    const toneCls = b.tone ? ` is-${String(b.tone).toLowerCase()}` : '';
    const latestCls = idx === normalized.length - 1 ? ' is-latest' : '';
    const card = el('article', `beat-card${toneCls}${latestCls}`);
    const head = el('div', 'beat-head');
    head.append(
      el('span', 'beat-phase', b.phaseVi || `Hồi ${b.step || idx + 1}`),
      el('span', 'beat-actor', b.actorVi || '')
    );
    card.append(head, el('p', 'beat-text', b.textVi || ''));
    const deltas = renderDeltaRow(b.deltaVi);
    if (deltas) card.append(deltas);
    feed.appendChild(card);
  });
  queueMicrotask(() => {
    feed.scrollTop = feed.scrollHeight;
  });
  return feed;
}

function renderDeltaRow(raw) {
  const parts = deltaParts(raw);
  if (parts.length === 0) return null;
  const row = el('div', 'beat-deltas');
  for (const part of parts) {
    row.appendChild(el('span', `beat-chip is-${part.tone}`, part.text));
  }
  return row;
}

function waitMs(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function prefersReducedMotion() {
  return motionReduced(state.settings);
}

function clashDetailLines(clash) {
  const lines = [];
  if (clash.mitigation?.summaryVi) lines.push(clash.mitigation.summaryVi);
  for (const note of clash.mitigation?.conversionNotesVi || []) lines.push(`Chuyển sát thương: ${note}`);
  for (const note of clash.mitigation?.extraNotesVi || []) lines.push(`ST thêm: ${note}`);
  for (const mod of clash.mitigation?.monsterMods?.mods || []) if (mod.nameVi) lines.push(mod.nameVi);
  if (clash.supportResult?.summaryVi) lines.push(t('clash.supportPrefix', { text: clash.supportResult.summaryVi }));
  if (clash.battleSim?.summaryVi) lines.push(clash.battleSim.summaryVi);
  if (Array.isArray(clash.battleSim?.opponentSeals) && clash.battleSim.opponentSeals.length > 0) {
    lines.push(`Phụ Ấn đối thủ: ${clash.battleSim.opponentSeals.map((seal) => seal.nameVi || seal).join(' · ')}`);
  }
  if (clash.masteryUpdate?.reachedBottleneck) lines.push(t('clash.bottleneck', { name: clash.masteryUpdate.nameVi }));
  if (clash.masteryUpdate?.insightGained?.length) {
    lines.push(t('clash.insight', { names: clash.masteryUpdate.insightGained.map((s) => s.nameVi).join(', ') }));
  }
  return lines;
}

function clashVerdictText(clash, script) {
  const dealt = (script.beats || [])
    .filter((beat) => beat.side === 'player')
    .reduce((sum, beat) => sum + (beat.hits || []).reduce((hitSum, hit) => hitSum + (Number(hit.damage) || 0), 0), 0);
  const taken = Math.max(0, (Number(script.playerStart) || 0) - (Number(script.playerHp) || 0));
  const blood = `${script.playerHp}/${script.playerMax}`;
  return t('clash.verdict', { result: clash.win ? t('clash.win') : t('clash.lose'), dealt, taken, blood });
}

function playClashScene(clash) {
  const sfxEnabled = state.settings.combatSfx !== false;
  const kind = String(clash?.kind || '').toLowerCase();
  if (/domain/.test(kind)) playCombatSfx('domain', sfxEnabled);
  if (/detonate/.test(kind)) playCombatSfx('detonate', sfxEnabled);
  if (/heal/.test(kind)) playCombatSfx('heal', sfxEnabled);
  if (/thunder|lôi/.test(kind)) playCombatSfx('thunder', sfxEnabled);
  else if (/fire|hỏa/.test(kind)) playCombatSfx('fire', sfxEnabled);
  else playCombatSfx('slash', sfxEnabled);
  return new Promise((resolve) => {
    const enemies = normalizeClashEnemies(clash);
    const script = buildClashTurns(clash, state.settings.autoSkill !== false);
    const pace = clashPace(script.beats, enemies.length);
    const isMulti = enemies.length >= 2;
    const stage = el('div', 'clash-stage');
    const mitigation = clash.mitigation || {};
    const notes = [];
    for (const note of mitigation.conversionNotesVi || []) notes.push(['convert_dmg', note]);
    for (const note of mitigation.extraNotesVi || []) notes.push(['extra_dmg', note]);
    if ((mitigation.armorPenPct || 0) > 0) notes.push(['nemesis_defense', `Xuyên giáp +${mitigation.armorPenPct}%`]);
    if ((mitigation.elemPenPct || 0) > 0) notes.push(['nemesis_defense', `Xuyên kháng +${mitigation.elemPenPct}%`]);
    if (mitigation.monsterMods?.mods?.length) notes.push([mitigation.monsterMods.iconCode || 'magic_seal', `${mitigation.monsterMods.rarityVi} (${mitigation.monsterMods.mods.length} mod)`]);
    if (notes.length) {
      const strip = el('div', 'clash-mod-strip');
      for (const [icon, label] of notes) { const chip = el('span', 'clash-mod-chip'); const img = document.createElement('img'); img.className = 'mod-emblem'; img.width = 16; img.height = 16; img.loading = 'lazy'; img.decoding = 'async'; img.alt = ''; img.src = siteUrl(`assets/icons/mods/${icon}.webp`); chip.append(img, document.createTextNode(String(label))); strip.appendChild(chip); }
      stage.appendChild(strip);
    }

    const timers = new Set();
    const schedule = (fn, ms) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
      return id;
    };
    const clearTimers = () => {
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
    };

    const makePlayer = () => {
      const card = el('div', 'clash-fighter is-player');
      const medallion = el('div', 'clash-medallion');
      const visual = clash.playerPortrait
        ? portrait(clash.playerPortrait, clash.playerName || t('clash.you'), 'clash-portrait')
        : el('div', 'clash-seal', '修');
      medallion.appendChild(visual);
      const hp = el('div', 'clash-hp');
      const fill = el('div', 'clash-hp-fill');
      const ghost = el('div', 'clash-hp-ghost');
      hp.append(ghost, fill);
      const label = el('span', 'clash-hp-label tabular', '100');
      const unitFloaters = el('div', 'clash-unit-floaters');
      unitFloaters.setAttribute('aria-hidden', 'true');
      medallion.appendChild(unitFloaters);
      const metaText = [clash.playerRealmVi, clash.weaponTagVi].filter(Boolean).join(' · ');
      card.append(
        medallion,
        el('strong', 'clash-name', clash.playerName || t('clash.you')),
        el('span', 'clash-meta', metaText),
        hp,
        label
      );
      return { card, fill, ghost, label, unitFloaters };
    };

    const enemySeal = (className, enemy) => {
      const seal = el('div', className);
      if (!enemy?.art) {
        seal.textContent = enemy?.glyph || '妖';
        return seal;
      }
      const img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener('error', () => {
        seal.replaceChildren();
        seal.textContent = enemy.glyph || '妖';
      });
      img.src = siteUrl(`assets/creatures/${encodeURIComponent(enemy.art)}.webp`);
      seal.appendChild(img);
      return seal;
    };

    const player = makePlayer();
    const enemyUnits = new Map();

    const makeSingleEnemy = (e) => {
      const card = el('div', 'clash-fighter is-enemy');
      const medallion = el('div', 'clash-medallion');
      medallion.appendChild(enemySeal('clash-seal', e));
      const unitFloaters = el('div', 'clash-unit-floaters');
      unitFloaters.setAttribute('aria-hidden', 'true');
      medallion.appendChild(unitFloaters);
      const hp = el('div', 'clash-hp');
      const fill = el('div', 'clash-hp-fill');
      const ghost = el('div', 'clash-hp-ghost');
      hp.append(ghost, fill);
      const label = el('span', 'clash-hp-label tabular', '100');
      const downTag = el('span', 'clash-down-tag hidden', t('clash.downed'));
      const metaText = clash.kind === 'arena' ? t('clash.arenaMeta') : (Number(clash.floor) >= 3 ? t('clash.demonKing') : t('clash.floor', { n: clash.floor || 1 }));
      card.append(medallion, el('strong', 'clash-name', e.nameVi), el('span', 'clash-meta', metaText), hp, label, downTag);
      enemyUnits.set(e.id, { card, fill, ghost, label, downTag, unitFloaters });
      return card;
    };

    const makeEnemyGrid = () => {
      const grid = el('div', 'clash-enemy-grid');
      grid.dataset.count = String(enemies.length);
      for (const e of enemies) {
        const unit = el('div', `clash-enemy-unit${e.isBoss ? ' is-boss' : ''}`);
        unit.dataset.enemyId = e.id;
        const seal = enemySeal('clash-unit-seal', e);
        const info = el('div', 'clash-unit-info');
        const head = el('div', 'clash-unit-head');
        head.appendChild(el('strong', 'clash-unit-name', e.nameVi));
        if (e.isBoss) head.appendChild(el('span', 'clash-boss-tag', t('clash.boss')));
        const hp = el('div', 'clash-hp is-mini');
        const fill = el('div', 'clash-hp-fill');
        const ghost = el('div', 'clash-hp-ghost');
        hp.append(ghost, fill);
        const foot = el('div', 'clash-unit-foot');
        const label = el('span', 'clash-hp-label tabular', '100');
        const downTag = el('span', 'clash-down-tag hidden', t('clash.downed'));
        foot.append(label, downTag);
        info.append(head, hp, foot);
        const unitFloaters = el('div', 'clash-unit-floaters');
        unitFloaters.setAttribute('aria-hidden', 'true');
        unit.append(seal, info, unitFloaters);
        grid.appendChild(unit);
        enemyUnits.set(e.id, { card: unit, fill, ghost, label, downTag, unitFloaters });
      }
      return grid;
    };

    const enemySide = isMulti ? makeEnemyGrid() : makeSingleEnemy(enemies[0]);

    const mid = el('div', 'clash-mid');
    const spark = el('div', 'clash-spark', '戰');
    const vfxLayer = el('div', 'clash-vfx-layer');
    vfxLayer.setAttribute('aria-hidden', 'true');
    mid.append(spark, vfxLayer);

    const skillBanner = el('div', 'clash-skill-banner hidden');
    const domainBanner = el('div', 'clash-domain-banner hidden');
    const statusStrip = el('div', 'clash-status-strip');
    const playerStatus = el('div', 'clash-status-row');
    const enemyStatus = el('div', 'clash-status-row');
    statusStrip.append(playerStatus, enemyStatus);
    const aoeSweep = el('div', 'clash-aoe-sweep hidden');
    aoeSweep.setAttribute('aria-hidden', 'true');
    const arena = el('div', `clash-arena${isMulti ? ' is-multi' : ''}`);
    arena.append(skillBanner, aoeSweep, player.card, mid, enemySide);

    const equippedList = Array.isArray(clash.equippedSkills) ? clash.equippedSkills : [];
    const skillPillMap = new Map();
    let skillTray = null;
    if (equippedList.length > 0 || clash.autoSkill) {
      skillTray = el('div', 'clash-skill-tray');
      const items = equippedList.length > 0
        ? equippedList
        : [{ code: clash.autoSkill.code, nameVi: clash.autoSkill.nameVi, glyph: clash.autoSkill.glyph, vfx: clash.autoSkill.vfx }];
      const cast = skillCastPercents(script);
      for (const sk of items) {
        const pill = el('span', 'clash-skill-pill', `${sk.glyph || '訣'} ${sk.nameVi}`);
        pill.tabIndex = 0;
        const code = String(sk.code);
        const uses = cast.counts[code] || 0;
        const pct = cast.pct[code] || 0;
        const tip = [tr('clash.castPct', `Thi triển ${pct}%`, { pct })];
        if (cast.total > 0) tip.push(t('clash.castUses', { uses, total: cast.total }));
        if (pct === 0) tip.push(state.settings.autoSkill === false ? t('clash.autoDisabled') : t('clash.noCast'));
        else if (clash.daoTech?.nameVi && pct < 100) tip.push(t('clash.interleave', { name: clash.daoTech.nameVi }));
        if (sk.masteryRank) tip.push(t('clash.masteryRank', { rank: sk.masteryRank }));
        attachTip(pill, tip, sk.nameVi);
        skillPillMap.set(code, pill);
        skillTray.appendChild(pill);
      }
    }

    const log = el('ol', 'clash-log');
    log.setAttribute('role', 'status');
    log.setAttribute('aria-live', 'polite');
    log.setAttribute('aria-label', t('clash.logAria'));
    const logged = new Set();
    const appendLog = (beat) => {
      if (!beat || logged.has(beat)) return;
      logged.add(beat);
      const entry = clashLogEntry(beat, clash, enemies);
      const beatText = `${beat?.text || ''} ${beat?.outcome || ''}`.toLowerCase();
      if (/hồi|heal/.test(beatText)) playCombatSfx('heal', sfxEnabled);
      else if (/lôi|thunder/.test(beatText)) playCombatSfx('thunder', sfxEnabled);
      else if (/hỏa|fire/.test(beatText)) playCombatSfx('fire', sfxEnabled);
      else if (beat?.side === 'player') playCombatSfx('slash', sfxEnabled);
      for (const row of log.querySelectorAll('.is-latest')) row.classList.remove('is-latest');
      const item = el('li', `clash-log-line is-${entry.tone} is-latest`);
      item.append(
        el('span', 'clash-log-turn tabular', String(entry.turn)),
        el('strong', 'clash-log-amount', entry.text)
      );
      if (entry.detail) item.appendChild(el('span', 'clash-log-detail', entry.detail));
      log.appendChild(item);
      log.scrollTop = log.scrollHeight;
    };
    const fillLog = () => {
      for (const beat of script.beats) appendLog(beat);
    };
    const verdict = el('div', 'clash-verdict hidden');
    const actions = el('div', 'clash-actions');
    const autoLabel = el('label', 'clash-auto-opt');
    const autoCb = document.createElement('input');
    autoCb.type = 'checkbox';
    autoCb.checked = state.settings.autoSkill !== false;
    autoCb.addEventListener('change', () => {
      state.settings = saveSettings({ ...state.settings, autoSkill: autoCb.checked });
    });
    autoLabel.append(autoCb, el('span', '', t('clash.autoSkill')));

    const btnGroup = el('div', 'clash-action-btns');
    let paused = false;
    const pauseBtn = el('button', 'btn btn-ghost', 'Tạm dừng');
    pauseBtn.type = 'button';
    pauseBtn.addEventListener('click', () => { paused = !paused; pauseBtn.textContent = paused ? 'Tiếp tục' : 'Tạm dừng'; });
    const speedBtn = el('button', 'btn btn-ghost');
    speedBtn.type = 'button';
    const showSpeed = () => {
      speedBtn.textContent = state.settings.fastClash ? t('clash.speed2') : t('clash.speed1');
      speedBtn.setAttribute('aria-pressed', String(state.settings.fastClash));
    };
    speedBtn.addEventListener('click', () => {
      state.settings = saveSettings({ ...state.settings, fastClash: !state.settings.fastClash });
      showSpeed();
    });
    showSpeed();
    const skipBtn = el('button', 'btn btn-ghost', t('clash.skip'));
    skipBtn.type = 'button';
    const nextBtn = el('button', 'btn btn-seal hidden', t('clash.continue'));
    nextBtn.type = 'button';
    const againBtn = el('button', 'btn btn-seal hidden', t('clash.nextWave'));
    againBtn.type = 'button';
    btnGroup.append(speedBtn, pauseBtn, skipBtn, nextBtn, againBtn);
    const pillRow = el('div', 'clash-pill-row hidden');
    actions.append(autoLabel, btnGroup);

    const packTag = isMulti ? t('clash.packTag', { n: enemies.length }) : '';
    const kickerLabel = clash.kind === 'arena'
      ? t('clash.kickerArena', { stance: clash.stanceLabelVi || t('clash.arenaDefaultStance') })
      : t('clash.kickerFloor', { floor: clash.floor || 1, pack: packTag, stance: clash.stanceLabelVi || (clash.skill ? t('clash.skillStance') : t('clash.directStance')) });
    const turnTag = el('span', 'clash-turn-tag tabular', t('clash.turnOf', { turn: 1, total: script.turns }));
    const kicker = el('p', 'clash-kicker', kickerLabel);
    kicker.appendChild(turnTag);
    stage.append(kicker, domainBanner, arena, statusStrip);
    if (skillTray) stage.appendChild(skillTray);
    stage.append(log, verdict, pillRow, actions);

    if (dom.modalCard) dom.modalCard.dataset.sessionKind = clash.kind || 'gate';
    const modalSub = clash.kind === 'arena'
      ? t('clash.fightingArena')
      : t('clash.fightingFloor', { floor: clash.floor || 1, pack: packTag });
    showModal(clash.titleVi || t('clash.title'), modalSub, [stage]);

    let finished = false;
    let skipped = false;
    let again = false;
    const setHp = (unit, value, instant = false) => {
      const max = unit === player ? script.playerMax : 100;
      const points = Math.max(0, Math.min(max, Math.round(value)));
      const hp = (points / max) * 100;
      unit.fill.style.setProperty('--hp', String(hp / 100));
      unit.label.textContent = max === 100 ? String(points) : `${points}/${max}`;
      if (instant) {
        unit.ghost.style.setProperty('--hp', String(hp / 100));
      } else {
        schedule(() => {
          if (!finished && !skipped) unit.ghost.style.setProperty('--hp', String(hp / 100));
        }, 280);
      }
    };
    setHp(player, script.playerStart, true);
    for (const unit of enemyUnits.values()) setHp(unit, 100, true);

    const spawnFloater = (unit, side, amount, isCrit = false) => {
      if (!unit?.unitFloaters || !amount) return;
      const sign = side === 'heal' ? '+' : '-';
      const node = el('span', `clash-dmg is-${side}${isCrit ? ' is-crit' : ''}`, `${isCrit ? '★ ' : ''}${sign}${amount}`);
      unit.unitFloaters.appendChild(node);
      schedule(() => node.remove(), 700);
    };
    const paintStatus = (row, status = {}, shield = 0) => {
      row.replaceChildren();
      if (Number(shield) > 0) row.appendChild(el('span', 'clash-status-pill', `Thuẫn ${Math.round(shield)}`));
      const labels = [['burn', 'Thiêu'], ['poison', 'Độc'], ['paralysis', 'Tê'], ['armorBreak', 'Phá Giáp'], ['voidMark', 'Hư Ấn'], ['renewal', 'Hồi Xuân'], ['killingIntent', 'Sát Ý']];
      for (const [key, label] of labels) {
        const value = status?.[key];
        if (value && value !== 0 && value !== false) row.appendChild(el('span', `clash-status-pill ${['renewal', 'killingIntent'].includes(key) ? 'is-buff' : 'is-debuff'}`, label));
      }
    };

    const triggerVfx = (round) => {
      const vfxClass = `is-vfx-${round.vfx || 'slash'}`;
      vfxLayer.replaceChildren();
      vfxLayer.className = `clash-vfx-layer ${vfxClass} is-from-${round.side}`;
      vfxLayer.append(
        el('span', 'clash-slash-beam'),
        el('span', 'clash-ring'),
        el('span', 'clash-glyph-burst', round.glyph || '戰')
      );

      if (round.mode === 'aoe' || round.mode === 'cleave') {
        aoeSweep.className = `clash-aoe-sweep ${vfxClass}`;
      } else {
        aoeSweep.className = 'clash-aoe-sweep hidden';
      }

      if (round.skillName) {
        skillBanner.textContent = `${round.isAuto ? 'Tự động · ' : ''}${round.glyph || ''} ${round.skillName}`.trim();
        skillBanner.className = `clash-skill-banner ${vfxClass}`;
      } else {
        skillBanner.className = 'clash-skill-banner hidden';
      }
      if (round.domainEvent) {
        const domain = round.domainEvent;
        const owner = domain.side === 'enemy' || domain.owner === 'enemy' ? 'Yêu Vực' : 'Đạo Vực';
        domainBanner.textContent = `${owner}: ${domain.nameVi || domain.domainNameVi || domain.name || ''}`;
        domainBanner.classList.remove('hidden');
      }
      paintStatus(playerStatus, round.playerStatus || round.playerEffects, round.playerShield ?? script.playerShield ?? 0);
      paintStatus(enemyStatus, round.enemyStatus || round.enemyEffects, round.enemyShield || 0);

      for (const pill of skillPillMap.values()) pill.classList.remove('is-active');
      if (round.skillCode && skillPillMap.has(String(round.skillCode))) {
        skillPillMap.get(String(round.skillCode)).classList.add('is-active');
      }
    };

    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimers();
      if (clashAbort === finish) clashAbort = null;
      resolve({ again });
    };
    clashAbort = finish;

    const revealVerdict = () => {
      playCombatSfx(clash.win ? 'victory' : 'defeat', sfxEnabled);
      clearTimers();
      stage.classList.remove('is-hit-player', 'is-hit-enemy', 'is-lunge-player', 'is-lunge-enemy', 'is-casting');
      setHp(player, script.playerHp, true);
      player.card.classList.remove('is-acting');
      turnTag.textContent = t('clash.turnsTotal', { total: script.turns });
      player.card.classList.toggle('is-down', !clash.win);
      for (const e of enemies) {
        const unit = enemyUnits.get(e.id);
        if (!unit) continue;
        setHp(unit, script.enemyHp[e.id], true);
        unit.card.classList.remove('is-hit', 'is-lunge', 'is-acting');
        unit.card.classList.toggle('is-down', Boolean(clash.win));
        unit.downTag?.classList.toggle('hidden', !clash.win);
      }
      fillLog();
      skillBanner.classList.add('hidden');
      aoeSweep.classList.add('hidden');
      arena.classList.remove('is-shake');
      verdict.classList.remove('hidden');
      verdict.classList.toggle('is-win', Boolean(clash.win));
      verdict.classList.toggle('is-lose', !clash.win);
      paintClashVerdict();
      skipBtn.classList.add('hidden');
      speedBtn.classList.add('hidden');
      nextBtn.classList.remove('hidden');
      if (clash.againCommand) {
        againBtn.classList.remove('hidden');
        againBtn.focus();
      } else {
        nextBtn.focus();
      }
      renderClashPills();
    };

    const paintClashVerdict = () => {
      const details = clashDetailLines(clash);
      verdict.replaceChildren(document.createTextNode(clashVerdictText(clash, script)));
      if (details.length > 0) verdict.appendChild(helpButton(t('clash.helpTopic'), details));
    };

    let pillBusy = false;
    const renderClashPills = () => {
      const uses = Array.isArray(clash.bagUses) ? clash.bagUses : [];
      pillRow.replaceChildren();
      if (!uses.length || !clash.pillPrefix) {
        pillRow.classList.add('hidden');
        return;
      }
      pillRow.classList.remove('hidden');
      for (const item of uses) {
        const btn = el('button', 'btn btn-ghost', `${item.nameVi} ×${item.qty}`);
        btn.type = 'button';
        btn.title = item.hintVi || '';
        btn.addEventListener('click', async () => {
          if (pillBusy || finished) return;
          pillBusy = true;
          try {
            const res = await Api.executeCommand(
              clash.pillScreenId || 'world.realms',
              `${clash.pillPrefix}${item.id}`,
              null,
              { includeMap: false }
            );
            if (!res?.ok) {
              toast(res?.message || t('clash.cannotUse'), 'error');
              return;
            }
            if (res.state) updateHud(res.state);
            toast(res.message, 'ok');
            clash.bagUses = res.session?.bagUses ?? [];
            if (res.state) {
              script.playerHp = res.state.stamina;
              script.playerMax = res.state.maxStamina;
              setHp(player, res.state.stamina, true);
            }
            paintClashVerdict();
            renderClashPills();
          } catch (err) {
            toast(err.message, 'error');
          } finally {
            pillBusy = false;
          }
        });
        pillRow.appendChild(btn);
      }
    };

    const waitRound = async (ms) => {
      let remaining = ms;
      while (remaining > 0 && !finished && !skipped) {
        if (paused) { await new Promise((res) => window.setTimeout(res, 150)); continue; }
        const slice = Math.min(150, remaining);
        await new Promise((res) => window.setTimeout(res, slice));
        if (!paused) remaining -= slice;
      }
    };

    nextBtn.addEventListener('click', finish);
    againBtn.addEventListener('click', () => {
      again = true;
      finish();
    });
    skipBtn.addEventListener('click', () => {
      skipped = true;
      revealVerdict();
    });

    (async () => {
      // Reduced motion drops the shaking and sliding in CSS; the fight itself still plays turn by turn.
      for (const round of script.beats) {
        if (finished || skipped || dom.modalBackdrop.classList.contains('hidden')) {
          if (dom.modalBackdrop.classList.contains('hidden')) finish();
          return;
        }
        while (paused && !finished && !skipped) await new Promise((resolveWait) => window.setTimeout(resolveWait, 150));
        if (finished || skipped) return;
        stage.classList.remove('is-hit-player', 'is-hit-enemy', 'is-lunge-player', 'is-lunge-enemy', 'is-casting');
        arena.classList.remove('is-shake');
        for (const u of enemyUnits.values()) u.card.classList.remove('is-hit', 'is-lunge', 'is-acting');
        turnTag.textContent = t('clash.turnOf', { turn: round.turn, total: script.turns });
        player.card.classList.toggle('is-acting', round.side === 'player');
        if (round.kind === 'skill') stage.classList.add('is-casting');
        stage.classList.add(round.side === 'player' ? 'is-lunge-player' : 'is-lunge-enemy');
        if (round.side === 'enemy' && Array.isArray(round.attackerIds)) {
          for (const id of round.attackerIds) enemyUnits.get(id)?.card.classList.add('is-lunge', 'is-acting');
        }
        triggerVfx(round);
        await waitRound(clashBeatTiming(round, enemies.length, state.settings.fastClash, pace).windUp);
        if (skipped || finished) return;
        appendLog(round);

        if (round.side === 'player') {
          const hits = Array.isArray(round.hits) ? round.hits : [];
          if (hits.length > 0) {
            stage.classList.add('is-hit-enemy');
            if (round.isCrit) arena.classList.add('is-shake');
            for (const hit of hits) {
              const unit = enemyUnits.get(hit.enemyId);
              if (!unit) continue;
              unit.card.classList.add('is-hit');
              spawnFloater(unit, 'enemy', hit.damage, round.isCrit);
              setHp(unit, hit.hpAfter);
              if (hit.downed) {
                unit.card.classList.add('is-down');
                unit.downTag?.classList.remove('hidden');
              }
            }
          }
          if (round.playerHeal > 0) {
            setHp(player, round.playerHp);
            spawnFloater(player, 'heal', round.playerHeal);
          }
        } else if (round.side === 'enemy') {
          if (round.playerDamage > 0) {
            stage.classList.add('is-hit-player');
            if (round.isCrit) arena.classList.add('is-shake');
            spawnFloater(player, 'player', round.playerDamage, round.isCrit);
          }
          setHp(player, round.playerHp);
        }
        await waitRound(clashBeatTiming(round, enemies.length, state.settings.fastClash, pace).hold);
        if (skipped || finished) return;
      }
      if (!finished && !skipped && verdict.classList.contains('hidden') && !dom.modalBackdrop.classList.contains('hidden')) {
        revealVerdict();
      }
    })();
  });
}

const lazyModals = createLazy(async () => {
  const { createAppModals, downloadJsonFile } = await import('./app-modals.js');
  return {
    ...createAppModals({
      state,
      dom,
      get mapCanvas() { return mapCanvas; },
      get screenRenderer() { return lazyScreenRenderer.peek(); },
      toast,
      setDrawerStatus,
      updateHud,
      openScreen,
      showModal,
      closeModal,
      renderBeatFeed,
      waitMs,
      prefersReducedMotion,
      playClashScene,
      exportCurrentSave,
      openSaveList,
      commitSettings,
      executeCommand,
      /** Stops the talk on screen, if any, and lets closeModal stop the new one. */
      replaceChatAbort(next) {
        chatAbort?.();
        chatAbort = next;
      },
    }),
    downloadJsonFile,
  };
});

async function showCompletedSessionModal(...args) { return (await lazyModals.get()).showCompletedSessionModal(...args); }
async function showInteractiveModal(...args) { return (await lazyModals.get()).showInteractiveModal(...args); }
async function showStrollModal(...args) { return (await lazyModals.get()).showStrollModal(...args); }
async function showPlaceModal(...args) { return (await lazyModals.get()).showPlaceModal(...args); }
async function showCityFindsModal(...args) { return (await lazyModals.get()).showCityFindsModal(...args); }
async function showJobsModal(...args) { return (await lazyModals.get()).showJobsModal(...args); }
async function showNoticeModal(...args) { return (await lazyModals.get()).showNoticeModal(...args); }
async function showHaggleModal(...args) { return (await lazyModals.get()).showHaggleModal(...args); }
async function showPersonModal(...args) { return (await lazyModals.get()).showPersonModal(...args); }
async function showNpcChatModal(...args) { return (await lazyModals.get()).showNpcChatModal(...args); }
async function showSettingsModal(...args) { return (await lazyModals.get()).showSettingsModal(...args); }
async function showAlertsModal(...args) { return (await lazyModals.get()).showAlertsModal(...args); }
async function showLifeSummaryModal(...args) { return (await lazyModals.get()).showLifeSummaryModal(...args); }
async function openChangelogModal(options = {}) {
  const { createChangelogModal } = await import('./modals/changelog-modal.js');
  createChangelogModal({ showModal, closeModal }).openChangelogModal(options);
}

async function openBreakthroughRitualModal() {
  const { createBreakthroughModal } = await import('./modals/breakthrough-modal.js');
  const { openBreakthroughModal } = createBreakthroughModal({ showModal, closeModal });
  const encode = (sel) => `${sel.burnMode || 'none'}:${sel.desiredQuality || 'any'}:${(sel.pillIds || []).join(',')}`;
  const loadView = async (sel) => {
    const res = await Api.executeCommand('self.cultivation', `ritual_bt:view:${encode(sel)}`, 1, { includeMap: false });
    return res?.ritualView || null;
  };
  openBreakthroughModal(loadView, async (sel) => {
    const out = await executeCommand('self.cultivation', `ritual_bt:attempt:${encode(sel)}`);
    return out?.ok ? {} : { keepOpen: true };
  });
}

async function showPastLivesModal(...args) { return (await lazyModals.get()).showPastLivesModal(...args); }

async function exportCurrentSave() {
  const [exported, modals] = await Promise.all([
    Api.exportSave(state.hud?.campaignId || null),
    lazyModals.get(),
  ]);
  modals.downloadJsonFile(exported.filename, exported.json);
  toast(t('toasts.downloaded', { file: exported.filename }));
}

async function openSaveList() {
  closeModal();
  closeDrawer();
  await loadTitleScreen();
  setGameChromeVisible(false);
}

function commitSettings(patch) {
  state.settings = saveSettings({ ...state.settings, ...patch });
  applySettings(state.settings);
  ambience.setEnabled(state.settings.ambienceAudio, state.hud?.seasonKey);
  applyHintPreference();
  applyMapLayerPreference();
  if (state.hud) updateHud(state.hud);
  const sr = lazyScreenRenderer.peek();
  if (state.activeScreenId && sr?.screen) sr.render(sr.screen, { keepSelection: true });
}

function applyHintPreference() {
  const hidden = !state.settings.hints;
  dom.starterHintCard?.classList.toggle('hidden', hidden);
  dom.btnHintReopen?.classList.toggle('hidden', !hidden);
  mapCanvas.invalidateLayout();
}

function applyMapLayerPreference() {
  mapCanvas.setTravellers(state.settings.travellers);
  mapCanvas.setRoutes(state.settings.routes);
  document.getElementById('btn-toggle-travellers')?.classList.toggle('is-active', state.settings.travellers);
  document.getElementById('btn-toggle-routes')?.classList.toggle('is-active', state.settings.routes);
}

// Settings & alerts modals moved to ./app-modals.js

async function loadTitleScreen() {
  dom.titleError.classList.add('hidden');
  try {
    renderSaves(await Api.listSaves());
  } catch (err) {
    dom.titleError.textContent = err.message;
    dom.titleError.classList.remove('hidden');
  }
}

function renderSaves(saves) {
  if (!saves || saves.length === 0) {
    dom.savesSection.classList.add('hidden');
    return;
  }

  dom.savesSection.classList.remove('hidden');
  dom.savesList.replaceChildren();
  for (const s of saves) {
    const row = el('div', 'save-row');
    const info = el('div');
    info.append(
      el('strong', '', s.name),
      el('div', 'tile-sub', `${s.gender === 'female' ? t('saves.femaleHonorific') : t('saves.maleHonorific')} · ${s.realmNameVi || t('saves.mortal')} · ${t('saves.generation', { n: s.generation || 1 })} · ${formatInt(Math.round(Number(s.liquidCash) || 0))} ${t('currency.stones')} · ${s.gameDate || ''}${s.startCityNameVi ? ` · ${s.startCityNameVi}` : ''}`)
    );

    const actions = el('div', 'action-btn-group');
    const play = el('button', 'btn btn-sm btn-seal', t('saves.continue'));
    play.type = 'button';
    play.addEventListener('click', () => enterCampaign(() => Api.openSave(s.campaignId)));

    const dup = el('button', 'btn btn-sm btn-ghost', t('saves.duplicate'));
    dup.type = 'button';
    dup.addEventListener('click', async () => {
      try {
        await Api.duplicateSave(s.campaignId);
        renderSaves(await Api.listSaves());
        toast(t('saves.duplicated'));
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    const exp = el('button', 'btn btn-sm btn-ghost', t('saves.exportFile'));
    exp.type = 'button';
    exp.addEventListener('click', async () => {
      try {
        const [exported, modals] = await Promise.all([Api.exportSave(s.campaignId), lazyModals.get()]);
        modals.downloadJsonFile(exported.filename, exported.json);
        toast(t('saves.exported', { file: exported.filename }));
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    const del = el('button', 'btn btn-sm btn-danger', t('saves.delete'));
    del.type = 'button';
    del.addEventListener('click', async () => {
      if (!window.confirm(t('saves.confirmDelete', { name: s.name }))) return;
      try {
        await Api.deleteSave(s.campaignId);
        renderSaves(await Api.listSaves());
        toast(t('saves.deleted'));
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    actions.append(play, dup, exp, del);
    row.append(info, actions);
    dom.savesList.appendChild(row);
  }
}

async function showCampaign(hud) {
  bootLoader.step(t('boot.buildingMap'));
  // The map comes first: updateHud drops the title screen, and showHome measures the HUD.
  await mapCanvas.render(await Api.getMap());
  updateHud(hud);
  mapCanvas.showHome();
  bootLoader.step(t('boot.entering'));
  await nextPaint();
  warmActiveGameChunks();
}

async function enterCampaign(loader) {
  if (dom.startNewBtn.disabled) return;
  dom.titleError.classList.add('hidden');
  dom.startNewBtn.disabled = true;
  bootLoader.show(t('boot.opening'), { delay: 150 });
  try {
    const hud = await loader();
    await showCampaign(hud);
    toast(t('toasts.welcome', { name: hud.playerName, city: hud.currentCityName }));
  } catch (err) {
    dom.titleError.textContent = err.message;
    dom.titleError.classList.remove('hidden');
    toast(err.message, 'error');
  } finally {
    bootLoader.hide();
    dom.startNewBtn.disabled = false;
  }
}

function openSecludeModal() {
  const pool = state.hud?.cultivation?.experiencePoints ?? 100;
  const grid = el('div', 'seclude-grid');
  const presets = [[30, t('seclude.month1')], [90, t('seclude.month3')], [360, t('seclude.year1')], [1800, t('seclude.year5')], [3600, t('seclude.year10')]];
  presets.forEach(([days, label], idx) => {
    const btn = el('button', idx === 0 ? 'btn btn-seal' : 'btn', label);
    btn.type = 'button';
    btn.addEventListener('click', async () => {
      closeModal();
      await executeCommand('self.cultivation', `mystic:seclude:${days}`, null);
    });
    grid.appendChild(btn);
  });
  showModal(t('seclude.title'), t('seclude.expPoolStatus', { pool }), [
    el('p', 'session-narrative', t('seclude.desc')),
    grid
  ]);
}

function bindUi() {
  syncModeBadge();
  const titleLocaleToggle = document.getElementById('title-locale-toggle');
  if (titleLocaleToggle) {
    syncTitleLocaleToggle(getLocale());
    titleLocaleToggle.querySelectorAll('.locale-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.locale;
        if (code) globalThis.dispatchEvent(new CustomEvent('simt:locale-changed', { detail: { locale: code } }));
      });
    });
  }
  const versionBadge = document.getElementById('btn-version-badge');
  if (versionBadge) {
    versionBadge.textContent = GAME_VERSION_LABEL;
    const proverbs = [
      'Đường tu vạn dặm, khởi đầu từ một bước.',
      'Tâm vững thì kiếm vững, chí bền thì đạo thành.',
      'Cơ duyên chỉ đến với người đã sẵn sàng.',
      'Luyện công không ngại chậm, chỉ ngại bỏ dở.',
      'Qua muôn thử thách, bản tâm vẫn sáng.'
    ];
    let clickCount = 0;
    let clickWindowStart = 0;
    let proverbIndex = 0;
    versionBadge.addEventListener('click', () => {
      openChangelogModal();
      const now = Date.now();
      if (now - clickWindowStart > 6000) clickCount = 0;
      if (!clickCount) clickWindowStart = now;
      clickCount += 1;
      if (clickCount === 7) {
        clickCount = 0;
        clickWindowStart = 0;
        toast(proverbs[proverbIndex], 'info');
        proverbIndex = (proverbIndex + 1) % proverbs.length;
      }
    });
  }
  globalThis.addEventListener('simt:open-changelog', (event) => openChangelogModal(event.detail || {}));
  globalThis.addEventListener('simt:open-settings', () => showSettingsModal());
  dom.importSaveBtn?.addEventListener('click', () => dom.importSaveInput?.click());
  dom.importSaveInput?.addEventListener('change', async (e) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    try {
      const isSimz = file.name.toLowerCase().endsWith('.simz');
      const input = isSimz ? new Uint8Array(await file.arrayBuffer()) : await file.text();
      const imported = await Api.importSave(input);
      renderSaves(await Api.listSaves());
      toast(t('saves.imported', { name: imported.name }));
      if (state.hud?.hasActiveSave) await openSaveList();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  dom.worldFeedTicker?.addEventListener('click', () => openScreen('world.chronicle'));
  document.getElementById('btn-alerts')?.addEventListener('click', showAlertsModal);

  document.getElementById('btn-zoom-in')?.addEventListener('click', () => mapCanvas.zoomBy(1.22));
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => mapCanvas.zoomBy(1 / 1.22));
  document.getElementById('btn-zoom-reset')?.addEventListener('click', () => mapCanvas.fitView());
  document.getElementById('btn-toggle-events')?.addEventListener('click', (e) => {
    const active = mapCanvas.toggleEvents();
    e.currentTarget.classList.toggle('is-active', active);
  });
  document.getElementById('btn-toggle-factions')?.addEventListener('click', (e) => {
    const active = mapCanvas.toggleFactions();
    e.currentTarget.classList.toggle('is-active', active);
  });
  document.getElementById('btn-toggle-leylines')?.addEventListener('click', (e) => {
    const active = mapCanvas.toggleLeyLines();
    e.currentTarget.classList.toggle('is-active', active);
  });
  document.getElementById('btn-toggle-mystic')?.addEventListener('click', (e) => {
    const active = mapCanvas.toggleMystic();
    e.currentTarget.classList.toggle('is-active', active);
  });
  document.getElementById('btn-toggle-travellers')?.addEventListener('click', (e) => {
    const active = mapCanvas.toggleTravellers();
    e.currentTarget.classList.toggle('is-active', active);
    state.settings = saveSettings({ ...state.settings, travellers: active });
  });
  document.getElementById('btn-toggle-routes')?.addEventListener('click', (e) => {
    const active = mapCanvas.toggleRoutes();
    e.currentTarget.classList.toggle('is-active', active);
    state.settings = saveSettings({ ...state.settings, routes: active });
  });
  document.getElementById('btn-toggle-fog')?.addEventListener('click', (e) => {
    const active = mapCanvas.toggleFog();
    e.currentTarget.classList.toggle('is-active', active);
  });
  const setHeroCollapsed = (collapsed) => {
    dom.topHud?.classList.toggle('is-collapsed', collapsed);
    if (dom.btnToggleHeroCard) {
      dom.btnToggleHeroCard.textContent = collapsed ? '▸' : '▾';
      dom.btnToggleHeroCard.setAttribute('aria-expanded', String(!collapsed));
    }
    mapCanvas.invalidateLayout();
  };
  setHeroCollapsed(isCompactLayout());
  if (typeof window.matchMedia === 'function') {
    const compactMq = window.matchMedia(COMPACT_LAYOUT_QUERY);
    const syncHeroToLayout = () => {
      if (compactMq.matches) setHeroCollapsed(true);
    };
    compactMq.addEventListener?.('change', syncHeroToLayout);
  }
  dom.btnToggleHeroCard?.addEventListener('click', () => {
    setHeroCollapsed(!dom.topHud?.classList.contains('is-collapsed'));
  });
  dom.btnSeclude?.addEventListener('click', openSecludeModal);
  document.getElementById('btn-quick-seclude')?.addEventListener('click', openSecludeModal);
  const setHintHidden = (hidden, persist = false) => {
    dom.starterHintCard?.classList.toggle('hidden', hidden);
    dom.btnHintReopen?.classList.toggle('hidden', !hidden);
    mapCanvas.invalidateLayout();
    if (persist) {
      state.settings = saveSettings({ ...state.settings, hints: !hidden });
    }
  };
  applyHintPreference();
  applyMapLayerPreference();
  dom.btnHintOk?.addEventListener('click', () => setHintHidden(true, false));
  dom.btnHintDismiss?.addEventListener('click', () => setHintHidden(true, true));
  // Phones show the hint in one line; a tap opens the rest.
  dom.starterHintText?.addEventListener('click', () => {
    const isOpen = dom.starterHintCard.classList.toggle('is-open');
    dom.starterHintText.setAttribute('aria-expanded', String(isOpen));
    mapCanvas.invalidateLayout();
  });
  dom.btnHintReopen?.addEventListener('click', () => setHintHidden(false, true));
  const layersBtn = document.getElementById('btn-map-layers');
  const layersPopover = document.getElementById('map-layers-popover');
  if (layersBtn && layersPopover) {
    layersBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isHidden = layersPopover.classList.toggle('hidden');
      layersBtn.setAttribute('aria-expanded', String(!isHidden));
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.map-layers-wrap')) {
        layersPopover.classList.add('hidden');
        layersBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }
  document.getElementById('map-region-select')?.addEventListener('change', (e) => {
    mapCanvas.focusRegion(e.currentTarget.value);
    e.currentTarget.value = '';
  });
  document.getElementById('btn-map-home')?.addEventListener('click', () => {
    closeDrawer();
    mapCanvas.focusPlayer();
  });

  dom.btnStroll?.addEventListener('click', exploreHere);
  document.getElementById('btn-quick-cult')?.addEventListener('click', () => openScreen('self.cultivation'));
  dom.btnBreakthrough?.addEventListener('click', () => { openBreakthroughRitualModal().catch(() => openScreen('self.cultivation')); });
  document.getElementById('btn-camp')?.addEventListener('click', () => executeCommand('world.map', 'camp:rest', null));

  document.getElementById('btn-drawer-close')?.addEventListener('click', closeDrawer);
  dom.drawerBackdrop?.addEventListener('click', (e) => {
    if (e.target === dom.drawerBackdrop) closeDrawer();
  });
  document.getElementById('btn-modal-close')?.addEventListener('click', closeModal);
  dom.modalBackdrop?.addEventListener('click', (e) => {
    if (e.target === dom.modalBackdrop) closeModal();
  });

  dom.drawerSearch?.addEventListener('input', () => debouncedSearch(dom.drawerSearch.value));
  if (dom.genderToggle) {
    dom.genderToggle.querySelectorAll('.gender-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedGender = btn.dataset.gender === 'female' ? 'female' : 'male';
        dom.genderToggle.querySelectorAll('.gender-btn').forEach((b) => {
          const active = b.dataset.gender === state.selectedGender;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
      });
    });
  }

  dom.startNewBtn?.addEventListener('click', () =>
    enterCampaign(() => Api.createSave(dom.playerNameInput.value.trim(), DEFAULT_SCENARIO, state.selectedGender))
  );

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      const trap = !dom.modalBackdrop.classList.contains('hidden') ? dom.modalCard : ((!dom.drawerBackdrop.classList.contains('hidden') || state.activeScreenId) ? dom.drawer : null);
      if (trap) { const focusable = [...trap.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter((node) => node.offsetParent !== null); const first = focusable[0]; const last = focusable[focusable.length - 1]; if (!focusable.length) { e.preventDefault(); trap.focus?.(); } else if (e.shiftKey && (document.activeElement === first || !trap.contains(document.activeElement))) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && (document.activeElement === last || !trap.contains(document.activeElement))) { e.preventDefault(); first.focus(); } }
      return;
    }
    if (!dom.modalBackdrop.classList.contains('hidden') && /^[1-4]$/.test(e.key)) {
      const idx = parseInt(e.key, 10) - 1;
      dom.modalBody.querySelectorAll('.session-choice-btn')[idx]?.click();
      return;
    }

    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!state.hud?.hasActiveSave) return;

    if (e.key === 'Escape') {
      if (!dom.modalBackdrop.classList.contains('hidden')) closeModal();
      else if (state.activeScreenId) closeDrawer();
      return;
    }

    if (e.key === 't' || e.key === 'T') {
      exploreHere();
    } else if (e.key === 'm' || e.key === 'M') {
      closeDrawer();
      mapCanvas.fitView();
    } else if (e.key === 'h' || e.key === 'H') {
      closeDrawer();
      mapCanvas.focusPlayer();
    } else if (/^[1-5]$/.test(e.key)) {
      const idx = parseInt(e.key, 10) - 1;
      const group = (state.hud.navGroups || [])[idx];
      if (!group) return;
      openGroup(group);
    }
  });
}

async function boot() {
  try {
    bindUi();
    const hud = await Api.getState();
    if (hud?.hasActiveSave) {
      await showCampaign(hud);
    } else {
      await loadTitleScreen();
      setGameChromeVisible(false);
      warmTitleScreenChunks();
    }
  } catch (err) {
    await loadTitleScreen();
    setGameChromeVisible(false);
    dom.titleError.textContent = err.message;
    dom.titleError.classList.remove('hidden');
  } finally {
    bootLoader.hide();
  }
}

boot();
