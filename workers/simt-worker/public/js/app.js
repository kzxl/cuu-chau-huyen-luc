import { debounce } from '@kzxl/zerojs/async';
import { createIdlePrefetcher, createLazy } from '@kzxl/zerojs/lazy';
import { formatInt } from '@kzxl/zerojs/text';
import { Api } from './api.js';
import { artFigure, COMPACT_LAYOUT_QUERY, el, isCompactLayout, portrait } from './dom-utils.js';
import {
  applySettings,
  loadSettings,
  motionReduced,
  saveSettings,
  visibleAlerts,
  visibleFeed
} from './settings.js';
import { createAmbienceController } from './ambience-audio.js';

const ambience = createAmbienceController();


const DOCK_ICONS = {
  'group.self': '<path d="M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/><path d="M5 20c0-3.5 3.1-6 7-6s7 2.5 7 6"/>',
  'group.trade': '<path d="M3 8h18l-1.5-4h-15z"/><path d="M5 8v12h14V8"/><path d="M9 13h6"/>',
  'group.social': '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3 2.5-5 6-5s6 2 6 5"/><path d="M15 20c0-2 1.2-3.5 3-4"/>',
  'group.adventure': '<path d="M14.5 4l5.5 5.5-9.5 9.5H5v-5.5z"/><path d="M13 5.5l5.5 5.5"/>',
  'group.world': '<path d="M3 20h18M5 20V10M9 20V10M15 20V10M19 20V10M2 10l10-6 10 6"/>'
};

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
  settingsTab: 'general'
};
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
  btnResumeSession: document.getElementById('btn-resume-session'),
  barExpPool: document.getElementById('bar-exp-pool'),
  valExpPool: document.getElementById('val-exp-pool'),
  barStamina: document.getElementById('bar-stamina'),
  valStamina: document.getElementById('val-stamina'),
  barFatigue: document.getElementById('bar-fatigue'),
  valFatigue: document.getElementById('val-fatigue'),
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

const lazyMapCanvas = createLazy(async () => {
  const { MapCanvas } = await import('/js/map-canvas.js');
  const mc = new MapCanvas({
    viewport: document.getElementById('map-viewport'),
    canvas: document.getElementById('map-surface'),
    tooltip: document.getElementById('map-tooltip'),
    inspector: document.getElementById('map-inspector'),
    banner: document.getElementById('mystic-banner'),
    onTravel: (cityId, modeKey) => executeCommand('world.map', `travel:${cityId}:${modeKey}`, null),
    onMysticAction: (cmd) => executeCommand('world.map', cmd, null),
    onOpenScreen: (screenId, opts) => openScreen(screenId, opts),
    onQuickAction: (action) => {
      if (action === 'explore') exploreHere();
      else if (action === 'rest') restDay();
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
  const { ScreenRenderer } = await import('/js/screen-renderer.js');
  const sr = new ScreenRenderer({
    bodyEl: dom.drawerBody,
    appraisalEl: dom.appraisalBar,
    filterChipsEl: dom.drawerFilterChips,
    onCommand: (screenId, commandId, qty) => executeCommand(screenId, commandId, qty),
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
    if (/^\d{2}\/\d{2}\/\d{2,4}$/.test(part)) return true;
    if (part === `Túi ${cash} linh thạch` || part === `Túi ${cashText} linh thạch`) return true;
    if (part === `${cash} linh thạch` || part === `${cashText} linh thạch`) return true;
    if (/^Mệt\s+\d+$/.test(part) || /^Mệt mỏi\s+\d+%?$/.test(part)) return true;
    return false;
  };

  const parts = raw.split(/\s*[·•]\s*/).map((part) => part.trim()).filter(Boolean);
  const kept = parts.filter((part) => !isHudRepeat(part));
  if (kept.length === 0) return '';
  return kept.join(' · ');
}

function setDrawerStatus(line) {
  if (dom.drawerStatus) dom.drawerStatus.textContent = compactDrawerStatus(line);
}

function updateHud(hud) {
  state.hud = hud;
  if (dom.btnResumeSession) dom.btnResumeSession.classList.toggle('hidden', !Boolean(hud?.session));
  if (dom.hudLifespan && hud?.lifespan) {
    const left = Math.max(0, Math.trunc(Number(hud.lifespan.remainingYears) || 0));
    dom.hudLifespan.textContent = `còn ${left} năm`;
    dom.hudLifespan.title = `Tuổi ${hud.lifespan.ageYears}/${hud.lifespan.maxYears} · Đời ${hud.lifespan.generation}`;
    dom.hudLifespan.closest('.hud-stat')?.classList.toggle('is-warn', left <= 15);
  }
  if (!hud || !hud.hasActiveSave) {
    setGameChromeVisible(false);
    return;
  }

  setGameChromeVisible(true);
  dom.hudYear.textContent = String(hud.year);
  dom.hudMonth.textContent = `Tháng ${hud.month} · Ngày ${hud.day}`;
  dom.hudPlayerName.textContent = hud.playerName;
  const realmName = hud.cultivation?.realmNameVi;
  dom.hudRepTitle.textContent = realmName ? `${realmName} · ${hud.reputationTitle}` : hud.reputationTitle;
  dom.hudCityName.textContent = hud.wildSiteNameVi ? `Ngoài ${hud.currentCityName}` : hud.currentCityName;
  dom.quickCityName.textContent = hud.wildSiteNameVi || hud.currentCityName;
  dom.btnStroll.textContent = hud.wildSiteNameVi ? 'Thám hiểm' : 'Du ngoạn';
  dom.btnStroll.title = hud.wildSiteNameVi
    ? 'Vào sâu vùng hoang dã: yêu thú, linh liệu (phím T)'
    : 'Dạo quanh thành tìm duyên (phím T)';
  dom.hudSeason.textContent = `Mùa ${hud.seasonLabel}`;
  dom.hudTurn.textContent = `Lượt ${hud.turn}`;

  const staminaRatio = Math.max(0, Math.min(1, hud.stamina / Math.max(1, hud.maxStamina)));
  dom.barStamina.style.transform = `scaleX(${staminaRatio})`;
  dom.barStamina.className = `vital-fill${staminaRatio < 0.25 ? ' is-danger' : staminaRatio < 0.5 ? ' is-warn' : ''}`;
  dom.valStamina.textContent = `${hud.stamina}/${hud.maxStamina}`;

  const fatigueRatio = Math.max(0, Math.min(1, hud.fatigue / 100));
  dom.barFatigue.style.transform = `scaleX(${fatigueRatio})`;
  dom.barFatigue.className = `vital-fill${hud.fatigue >= 70 ? ' is-danger' : ' is-calm'}`;
  dom.valFatigue.textContent = String(Math.max(0, Math.trunc(Number(hud.fatigue) || 0)));

  if (hud.cultivation && dom.btnQuickCult) {
    dom.btnQuickCult.textContent = hud.cultivation.canBreakthrough ? 'Đột phá!' : 'Tu luyện';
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
  if (dom.starterHintText && hud.starterGuide?.hintVi) {
    dom.starterHintText.textContent = hud.starterGuide.hintVi;
  }
  if (dom.hintExploreBadge && hud.exploration) {
    dom.hintExploreBadge.textContent = `${hud.exploration.discoveredCount}/${hud.exploration.totalCities} vùng`;
  }
  ambience.setSeason(hud.seasonKey);

  dom.hudCash.textContent = `${formatInt(Math.round(Number(hud.liquidCash) || 0))}`;
  dom.hudSafe.textContent = formatInt(Math.round(Number(hud.safeCash) || 0));
  dom.hudFame.textContent = formatInt(Math.round(Number(hud.fame) || 0));
  const alertTotal = visibleAlerts(hud.alerts || [], state.settings).length;
  dom.alertCount.textContent = String(alertTotal);
  document.getElementById('btn-alerts')?.classList.toggle('has-alerts', alertTotal > 0);

  if (dom.worldFeedTicker) {
    const feed = visibleFeed(hud.worldFeed, state.settings.news);
    const topFeed = feed.length > 0 ? feed[0] : null;
    if (topFeed) {
      dom.worldFeedTicker.innerHTML = '';
      dom.worldFeedTicker.append(
        el('span', 'world-feed-tag', topFeed.dateShort || 'Tin mới'),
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
  dom.bottomDock.innerHTML = '';
  groups.forEach((group, idx) => {
    const btn = el('button', `dock-item${state.activeGroupId === group.id ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.title = `${group.title} — ${group.subtitle}`;
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('class', 'icon');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.innerHTML = DOCK_ICONS[group.id] || DOCK_ICONS['group.self'];

    btn.append(
      el('span', 'dock-key', String(idx + 1)),
      icon,
      el('span', '', group.title)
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
  settings.title = 'Cài đặt, lưu và xuất bản lưu';
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('class', 'icon');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.innerHTML = '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.2M12 18.3v2.2M4.8 6.4l1.6 1.6M17.6 16l1.6 1.6M3.5 12h2.2M18.3 12h2.2M4.8 17.6l1.6-1.6M17.6 8l1.6-1.6"/>';
  settings.append(icon, el('span', '', 'Cài đặt'));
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

  state.activeScreenId = screenId;
  const groups = state.hud?.navGroups || [];
  const owner = groups.find((g) => g.screens.some((s) => s.id === screenId));
  if (owner) state.activeGroupId = owner.id;
  renderBottomDock(groups);

  dom.drawerBackdrop.classList.remove('hidden');
  debouncedSearch.cancel?.();
  syncMapPause();
  dom.drawerSubtabs.innerHTML = '';
  if (owner) {
    for (const s of owner.screens) {
      const tab = el('button', `subtab${s.id === screenId ? ' is-active' : ''}${s.isUnlocked ? '' : ' is-locked'}`, s.isUnlocked ? s.title : `[Khóa] ${s.title}`);
      tab.type = 'button';
      tab.title = s.subtitle;
      if (s.badgeCount > 0) {
        tab.appendChild(el('span', 'subtab-badge', String(s.badgeCount)));
      }
      tab.addEventListener('click', () => openScreen(s.id));
      dom.drawerSubtabs.appendChild(tab);
    }
  }

  dom.drawerTitle.textContent = 'Đang tải...';
  setDrawerStatus('');
  dom.drawerSearch.value = '';
  const loadedSr = lazyScreenRenderer.peek();
  if (loadedSr) {
    loadedSr.query = '';
    loadedSr.activeChip = filterChip || 'all';
    loadedSr.setLoading();
  } else {
    dom.drawerBody.innerHTML = '<div class="state-panel"><strong>Đang mở sổ...</strong></div>';
  }

  try {
    const [screen, sr] = await Promise.all([Api.getScreen(screenId), lazyScreenRenderer.get()]);
    sr.query = '';
    sr.activeChip = filterChip || 'all';
    dom.drawerTitle.textContent = screen.title;
    setDrawerStatus(screen.statusLine);
    const chipKeys = new Set((screen.filterChips || []).map((chip) => chip.key));
    if (!filterChip && screen.defaultChip && chipKeys.has(screen.defaultChip)) {
      sr.activeChip = screen.defaultChip;
    } else if (!chipKeys.has(sr.activeChip)) {
      sr.activeChip = screen.defaultChip || screen.filterChips?.[0]?.key || 'all';
    }
    sr.render(screen);
  } catch (err) {
    dom.drawerTitle.textContent = 'Lỗi tải dữ liệu';
    const sr = lazyScreenRenderer.peek();
    if (sr) sr.setError(err.message);
    else dom.drawerBody.textContent = err.message;
  }
}

function closeDrawer({ skipFlush = false } = {}) {
  state.activeScreenId = null;
  state.activeGroupId = null;
  dom.drawerBackdrop.classList.add('hidden');
  debouncedSearch.cancel?.();
  renderBottomDock(state.hud?.navGroups || []);
  syncMapPause();
  if (!skipFlush) flushMapIfDirty();
}

async function executeCommand(screenId, commandId, qty) {
  if (state.busy) return;
  state.busy = true;
  const includeMap = !(state.activeScreenId && screenId !== 'world.map');
  try {
    const res = await Api.executeCommand(screenId, commandId, qty, { includeMap });
    if (res.state) updateHud(res.state);
    if (res.map) {
      state.mapDirty = false;
      mapCanvas.render(res.map);
    } else if (!includeMap) {
      state.mapDirty = true;
    }

    if (res.screen && state.activeScreenId === screenId) {
      dom.drawerTitle.textContent = res.screen.title;
      setDrawerStatus(res.screen.statusLine);
      (await lazyScreenRenderer.get()).render(res.screen, { keepSelection: true });
    }

    const isChatCmd = /^(npc_chat|chat|local_chat):/.test(String(commandId || ''));
    const hasUpdatedSession = Boolean(res.session && res.sessionUpdated !== false);
    if (res.clash) {
      await playClashScene(res.clash);
      if (!hasUpdatedSession && !res.completedSession) {
        closeModal();
      }
    }

    if (res.dialogue && (String(commandId).startsWith('npc_chat:') || state.settings.chatDialog !== false)) {
      showNpcChatModal(res.dialogue, screenId);
    } else if (res.completedSession) {
      showCompletedSessionModal(res.completedSession);
    } else if (hasUpdatedSession && !isChatCmd) {
      showInteractiveModal(res.session, screenId);
    }

    if (res.lifeSummary) showLifeSummaryModal(res.lifeSummary, res.reincarnationView);
    else if (String(commandId || '') === 'reincarnate:preview_life' && res.reincarnationView) showPastLivesModal(res.reincarnationView);
    else if (String(commandId || '').startsWith('reincarnate:rebirth:') && res.ok && res.reincarnationView) showPastLivesModal(res.reincarnationView);

    if (res.ok && state.settings.ambienceAudio) {
      const cmdStr = String(commandId || '');
      if (cmdStr.startsWith('leisure:tea')) ambience.playChime('tea');
      else if (cmdStr.startsWith('leisure:stamp:') || cmdStr.startsWith('leisure:festival:') || cmdStr === 'leisure:fortune') ambience.playChime('seal');
      else if (cmdStr.startsWith('mystic:breakthrough') || cmdStr.startsWith('tribulation:act:')) ambience.playChime('breakthrough');
    }
    toast(res.message || (res.ok ? 'Hoàn tất.' : 'Không thể thực hiện.'), res.ok ? 'ok' : 'error');
    if (res.report && res.daysAdvanced > 0) {
      const sign = res.report.net >= 0 ? '+' : '';
      toast(`Thu chi ${res.report.days} ngày: ${sign}${formatInt(Math.round(Number(res.report.net) || 0))} linh thạch`, res.report.net < 0 ? 'warn' : 'ok');
    }
    return res;
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    state.busy = false;
  }
}

async function advanceTime(days) {
  if (state.busy) return;
  state.busy = true;
  const activeScreenId = state.activeScreenId;
  const includeMap = !activeScreenId;
  try {
    const res = await Api.advance(days, { includeMap, activeScreenId });
    if (res.state) updateHud(res.state);
    if (res.map) {
      state.mapDirty = false;
      mapCanvas.render(res.map);
    } else if (!includeMap) {
      state.mapDirty = true;
    }
    if (activeScreenId) {
      const screen = res.screen && res.screen.screenId === activeScreenId
        ? res.screen
        : await Api.getScreen(activeScreenId);
      dom.drawerTitle.textContent = screen.title;
      setDrawerStatus(screen.statusLine);
      (await lazyScreenRenderer.get()).render(screen, { keepSelection: true });
    }
    const netText = res.report
      ? ` · Ròng ${res.report.net >= 0 ? '+' : ''}${formatInt(Math.round(Number(res.report.net) || 0))} linh thạch`
      : '';
    if (res.session) showInteractiveModal(res.session, 'social.heroes');
    if (res.lifeSummary) showLifeSummaryModal(res.lifeSummary, res.reincarnationView);
    toast(`${res.message}${netText}`);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    state.busy = false;
  }
}

async function restDay() {
  if (state.busy) return;
  state.busy = true;
  const activeScreenId = state.activeScreenId;
  const includeMap = !activeScreenId;
  try {
    const res = await Api.rest({ includeMap, activeScreenId });
    if (res.state) updateHud(res.state);
    if (res.map) {
      state.mapDirty = false;
      mapCanvas.render(res.map);
    } else if (!includeMap) {
      state.mapDirty = true;
    }
    if (activeScreenId) {
      const screen = res.screen && res.screen.screenId === activeScreenId
        ? res.screen
        : await Api.getScreen(activeScreenId);
      dom.drawerTitle.textContent = screen.title;
      setDrawerStatus(screen.statusLine);
      (await lazyScreenRenderer.get()).render(screen, { keepSelection: true });
    }
    if (res.session) showInteractiveModal(res.session, 'social.heroes');
    if (res.lifeSummary) showLifeSummaryModal(res.lifeSummary, res.reincarnationView);
    toast(res.message);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    state.busy = false;
  }
}

async function triggerStroll() {
  if (state.busy) return;
  state.busy = true;
  try {
    const outcome = await Api.stroll();
    if (outcome.state) updateHud(outcome.state);
    if (outcome.map) mapCanvas.render(outcome.map);
    showStrollModal(outcome);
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
  dom.modalTitle.textContent = title;
  dom.modalSub.textContent = subtitle || '';
  dom.modalBody.innerHTML = '';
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
    if (b.deltaVi) {
      card.append(el('span', 'beat-delta', b.deltaVi));
    }
    feed.appendChild(card);
  });
  queueMicrotask(() => {
    feed.scrollTop = feed.scrollHeight;
  });
  return feed;
}

function waitMs(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function prefersReducedMotion() {
  return motionReduced(state.settings);
}

function normalizeClashEnemies(clash) {
  if (Array.isArray(clash?.enemies) && clash.enemies.length > 0) {
    return clash.enemies.slice(0, 4).map((e, idx) => ({
      id: String(e?.id || `e${idx}`),
      nameVi: String(e?.nameVi || clash.enemyName || 'Yêu vật'),
      glyph: String(e?.glyph || (e?.isBoss ? '王' : (clash.enemyGlyph || '妖'))),
      role: String(e?.role || (e?.isBoss ? 'boss' : 'minion')),
      power: Math.max(1, Math.trunc(Number(e?.power) || 1)),
      maxHp: Math.max(1, Math.trunc(Number(e?.maxHp) || Number(e?.power) || 100)),
      isBoss: Boolean(e?.isBoss),
    }));
  }
  const p = Math.max(1, Math.trunc(Number(clash?.enemyPower) || 100));
  return [{
    id: 'e0',
    nameVi: String(clash?.enemyName || 'Yêu vật'),
    glyph: String(clash?.enemyGlyph || '妖'),
    role: 'solo',
    power: p,
    maxHp: p,
    isBoss: false,
  }];
}

function clashRounds(clash, autoSkillOn = true) {
  const enemies = normalizeClashEnemies(clash);
  const isMulti = enemies.length >= 2;
  const total = Math.max(1, Number(clash.playerPower) + Number(clash.enemyPower));
  const playerRatio = Math.max(0.28, Math.min(0.75, Number(clash.playerPower) / total));
  const enemyHitTotal = Math.max(10, Math.round((1 - playerRatio) * 52));
  const activeSkill = autoSkillOn ? clash.autoSkill : null;
  const firstVfx = activeSkill?.vfx || (clash.weaponTagVi ? 'slash' : 'palm');
  const firstGlyph = activeSkill?.glyph || (clash.weaponTagVi ? '劍' : '掌');
  const isAutoEquipped = activeSkill && (activeSkill.source === 'equipped_skill' || activeSkill.source === 'learned_skill');
  const mode = activeSkill?.targeting || clash.targeting?.mode || (clash.skill ? 'aoe' : 'single');
  const primaryId = clash.primaryEnemyId
    || enemies.find((e) => e.isBoss)?.id
    || enemies.reduce((best, cur) => (cur.power > best.power ? cur : best), enemies[0]).id;

  const targetIds = (() => {
    if (!isMulti) return [enemies[0].id];
    if (Array.isArray(clash.targeting?.hitIds) && clash.targeting.hitIds.length > 0 && activeSkill) {
      return clash.targeting.hitIds.filter((id) => enemies.some((e) => e.id === id));
    }
    if (mode === 'aoe') return enemies.map((e) => e.id);
    if (mode === 'cleave') {
      const rest = enemies.filter((e) => e.id !== primaryId).slice(0, 2).map((e) => e.id);
      return [primaryId, ...rest];
    }
    return [primaryId];
  })();

  const hpPct = new Map(enemies.map((e) => [e.id, 100]));
  const computeHits = (ids, dmgPct) => ids.map((id) => {
    const prev = hpPct.get(id) ?? 100;
    const next = Math.max(0, prev - dmgPct);
    hpPct.set(id, next);
    return { enemyId: id, damage: Math.max(6, Math.round(dmgPct)), hpAfter: next, downed: next <= 0 };
  });

  const openDmgPct = activeSkill
    ? (mode === 'aoe' ? 52 : mode === 'cleave' ? 58 : 66)
    : (clash.skill ? 48 : 42);
  const openHits = computeHits(targetIds, Math.min(72, Math.max(28, Math.round(openDmgPct * (0.8 + playerRatio * 0.45)))));
  const openLabel = activeSkill
    ? `${clash.playerName} ${isAutoEquipped ? 'tự động thi triển' : 'phát động'} ${activeSkill.nameVi}${isMulti && mode === 'aoe' ? ' càn quét cả bầy' : ''}!`
    : isMulti
      ? `${clash.playerName} tung chiêu vào ${targetIds.length} mục tiêu!`
      : `${clash.playerName} ${clash.skill ? 'ngự khí tuyệt sát' : 'tiến công trực diện'}!`;

  const rounds = [{
    side: 'player',
    kind: activeSkill ? 'skill' : 'strike',
    mode: isMulti ? (mode === 'aoe' || mode === 'cleave' ? mode : 'single') : 'single',
    vfx: firstVfx,
    glyph: firstGlyph,
    skillCode: activeSkill?.code || null,
    skillName: activeSkill?.nameVi || '',
    isAuto: Boolean(isAutoEquipped),
    isCrit: Boolean(activeSkill),
    text: openLabel,
    playerHp: 100,
    playerDamage: 0,
    hits: openHits,
  }];

  // Grouped enemy volley (single beat for all surviving enemies to keep pacing ~2.5-3.4s)
  const living = enemies.filter((e) => (hpPct.get(e.id) ?? 0) > 0);
  const pAfterVolley = clash.win
    ? Math.max(34, 100 - Math.round(enemyHitTotal * 0.6))
    : Math.max(16, 100 - enemyHitTotal - 8);
  const pDmgVolley = 100 - pAfterVolley;
  rounds.push({
    side: 'enemy',
    kind: 'counter',
    mode: living.length >= 2 ? 'volley' : 'single',
    vfx: 'enemy',
    glyph: living[0]?.glyph || clash.enemyGlyph || '妖',
    skillCode: null,
    skillName: '',
    isAuto: false,
    isCrit: false,
    text: living.length >= 2
      ? `${living.length} yêu vật đồng loạt hợp kích!`
      : `${living[0]?.nameVi || clash.enemyName} gầm lên phản kích!`,
    playerHp: pAfterVolley,
    playerDamage: pDmgVolley,
    hits: [],
    attackerIds: living.map((e) => e.id),
  });

  // Optional distinct Dao combo beat
  const hasSeparateDao = Boolean(
    clash.daoTech
    && activeSkill
    && activeSkill.code !== `dao:${clash.daoTech.path}`
    && living.length > 0
  );
  if (hasSeparateDao) {
    const daoMode = clash.daoTech.targeting || 'aoe';
    const daoTargets = daoMode === 'aoe' || daoMode === 'cleave'
      ? living.slice(0, daoMode === 'aoe' ? 4 : 3).map((e) => e.id)
      : [living[0].id];
    const daoHits = computeHits(daoTargets, 26);
    rounds.push({
      side: 'player',
      kind: 'skill',
      mode: isMulti ? daoMode : 'single',
      vfx: clash.daoTech.vfx || 'array',
      glyph: clash.daoTech.glyph || '陣',
      skillCode: `dao:${clash.daoTech.path}`,
      skillName: clash.daoTech.nameVi,
      isAuto: false,
      isCrit: true,
      text: `${clash.playerName} tiếp nối đạo kỹ ${clash.daoTech.nameVi}!`,
      playerHp: pAfterVolley,
      playerDamage: 0,
      hits: daoHits,
    });
  }

  // Finisher beat
  const stillAlive = enemies.filter((e) => (hpPct.get(e.id) ?? 0) > 0);
  if (clash.win) {
    const finalHits = (stillAlive.length > 0 ? stillAlive : [enemies[0]]).map((e) => {
      const rem = Math.max(8, hpPct.get(e.id) ?? 12);
      hpPct.set(e.id, 0);
      return { enemyId: e.id, damage: Math.round(rem), hpAfter: 0, downed: true };
    });
    rounds.push({
      side: 'player',
      kind: 'finisher',
      mode: isMulti && finalHits.length >= 2 ? 'aoe' : 'single',
      vfx: firstVfx,
      glyph: firstGlyph,
      skillCode: activeSkill?.code || null,
      skillName: activeSkill?.nameVi || '',
      isAuto: false,
      isCrit: true,
      text: isMulti
        ? `${clash.playerName} dứt điểm toàn bộ ${enemies.length} yêu vật!`
        : `${clash.playerName} chém dứt điểm, ${enemies[0].nameVi} tan tác!`,
      playerHp: Math.max(22, 100 - enemyHitTotal),
      playerDamage: 0,
      hits: finalHits,
    });
  } else {
    const finishDmg = Math.max(12, pAfterVolley - 8);
    rounds.push({
      side: 'enemy',
      kind: 'finisher',
      mode: stillAlive.length >= 2 ? 'volley' : 'single',
      vfx: 'enemy',
      glyph: stillAlive[0]?.glyph || clash.enemyGlyph || '妖',
      skillCode: null,
      skillName: '',
      isAuto: false,
      isCrit: true,
      text: isMulti
        ? `Bầy yêu áp đảo, đẩy lui ${clash.playerName}!`
        : `${enemies[0].nameVi} đánh bật ${clash.playerName} khỏi thế công!`,
      playerHp: 8,
      playerDamage: finishDmg,
      hits: [],
      attackerIds: stillAlive.map((e) => e.id),
    });
  }

  return rounds;
}

function playClashScene(clash) {
  return new Promise((resolve) => {
    const enemies = normalizeClashEnemies(clash);
    const isMulti = enemies.length >= 2;
    const stage = el('div', 'clash-stage');
    stage.setAttribute('role', 'status');
    stage.setAttribute('aria-live', 'polite');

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
        ? portrait(clash.playerPortrait, clash.playerName || 'Ngươi', 'clash-portrait')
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
        el('strong', 'clash-name', clash.playerName || 'Ngươi'),
        el('span', 'clash-meta', metaText),
        hp,
        label
      );
      return { card, fill, ghost, label, unitFloaters };
    };

    const player = makePlayer();
    const enemyUnits = new Map();

    const makeSingleEnemy = (e) => {
      const card = el('div', 'clash-fighter is-enemy');
      const medallion = el('div', 'clash-medallion');
      medallion.appendChild(el('div', 'clash-seal', e.glyph || '妖'));
      const unitFloaters = el('div', 'clash-unit-floaters');
      unitFloaters.setAttribute('aria-hidden', 'true');
      medallion.appendChild(unitFloaters);
      const hp = el('div', 'clash-hp');
      const fill = el('div', 'clash-hp-fill');
      const ghost = el('div', 'clash-hp-ghost');
      hp.append(ghost, fill);
      const label = el('span', 'clash-hp-label tabular', '100');
      const downTag = el('span', 'clash-down-tag hidden', 'Đã hạ');
      const metaText = clash.kind === 'arena' ? 'Yêu đài' : (Number(clash.floor) >= 3 ? 'Yêu Vương' : `Tầng ${clash.floor || 1}`);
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
        const seal = el('div', 'clash-unit-seal', e.glyph || '妖');
        const info = el('div', 'clash-unit-info');
        const head = el('div', 'clash-unit-head');
        head.appendChild(el('strong', 'clash-unit-name', e.nameVi));
        if (e.isBoss) head.appendChild(el('span', 'clash-boss-tag', 'Thủ lĩnh'));
        const hp = el('div', 'clash-hp is-mini');
        const fill = el('div', 'clash-hp-fill');
        const ghost = el('div', 'clash-hp-ghost');
        hp.append(ghost, fill);
        const foot = el('div', 'clash-unit-foot');
        const label = el('span', 'clash-hp-label tabular', '100');
        const downTag = el('span', 'clash-down-tag hidden', 'Đã hạ');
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
    const spark = el('div', 'clash-spark', '⚔');
    const vfxLayer = el('div', 'clash-vfx-layer');
    vfxLayer.setAttribute('aria-hidden', 'true');
    mid.append(spark, vfxLayer);

    const skillBanner = el('div', 'clash-skill-banner hidden');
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
      for (const sk of items) {
        const pill = el('span', 'clash-skill-pill', `${sk.glyph || '訣'} ${sk.nameVi}`);
        skillPillMap.set(String(sk.code), pill);
        skillTray.appendChild(pill);
      }
    }

    const log = el('p', 'clash-log', clash.skill ? 'Ngưng tụ linh khí...' : 'Hai bên áp sát...');
    const verdict = el('div', 'clash-verdict hidden');
    const actions = el('div', 'clash-actions');
    const autoLabel = el('label', 'clash-auto-opt');
    const autoCb = document.createElement('input');
    autoCb.type = 'checkbox';
    autoCb.checked = state.settings.autoSkill !== false;
    autoCb.addEventListener('change', () => {
      state.settings = saveSettings({ ...state.settings, autoSkill: autoCb.checked });
    });
    autoLabel.append(autoCb, el('span', '', 'Tự chọn kỹ năng'));

    const btnGroup = el('div', 'clash-action-btns');
    const skipBtn = el('button', 'btn btn-ghost', 'Bỏ qua');
    skipBtn.type = 'button';
    const nextBtn = el('button', 'btn btn-seal hidden', 'Tiếp tục');
    nextBtn.type = 'button';
    btnGroup.append(skipBtn, nextBtn);
    actions.append(autoLabel, btnGroup);

    const packTag = isMulti ? ` · 1 đấu ${enemies.length}` : '';
    const kickerLabel = clash.kind === 'arena'
      ? `Trừ Yêu · ${clash.stanceLabelVi || 'Luận Đạo'}`
      : `Tầng ${clash.floor || 1}${packTag} · ${clash.stanceLabelVi || (clash.skill ? 'Ngự Khí Tuyệt Sát' : 'Tiến Công Trực Diện')}`;
    stage.append(el('p', 'clash-kicker', kickerLabel), arena);
    if (skillTray) stage.appendChild(skillTray);
    stage.append(log, verdict, actions);

    if (dom.modalCard) dom.modalCard.dataset.sessionKind = clash.kind || 'gate';
    const modalSub = clash.kind === 'arena'
      ? 'Yêu đài · Đang giao chiến'
      : `Tầng ${clash.floor || 1}${packTag} · Đang giao chiến`;
    showModal(clash.titleVi || 'Giao chiến', modalSub, [stage]);

    let finished = false;
    let skipped = false;
    const setHp = (unit, value, instant = false) => {
      const hp = Math.max(0, Math.min(100, Math.round(value)));
      unit.fill.style.setProperty('--hp', String(hp / 100));
      unit.label.textContent = String(hp);
      if (instant) {
        unit.ghost.style.setProperty('--hp', String(hp / 100));
      } else {
        schedule(() => {
          if (!finished && !skipped) unit.ghost.style.setProperty('--hp', String(hp / 100));
        }, 280);
      }
    };
    setHp(player, 100, true);
    for (const unit of enemyUnits.values()) setHp(unit, 100, true);

    const spawnFloater = (unit, side, amount, isCrit = false) => {
      if (!unit?.unitFloaters || !amount) return;
      const node = el('span', `clash-dmg is-${side}${isCrit ? ' is-crit' : ''}`, `${isCrit ? '★ ' : ''}-${amount}`);
      unit.unitFloaters.appendChild(node);
      schedule(() => node.remove(), 700);
    };

    const triggerVfx = (round) => {
      const vfxClass = `is-vfx-${round.vfx || 'slash'}`;
      vfxLayer.innerHTML = '';
      vfxLayer.className = `clash-vfx-layer ${vfxClass} is-from-${round.side}`;
      vfxLayer.append(
        el('span', 'clash-slash-beam'),
        el('span', 'clash-ring'),
        el('span', 'clash-glyph-burst', round.glyph || '⚔')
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
      resolve();
    };
    clashAbort = finish;

    const revealVerdict = () => {
      clearTimers();
      setHp(player, clash.win ? Math.max(22, 100 - Math.round(Number(clash.enemyPower) * 0.4)) : 8, true);
      player.card.classList.toggle('is-down', !clash.win);
      for (const e of enemies) {
        const unit = enemyUnits.get(e.id);
        if (!unit) continue;
        setHp(unit, clash.win ? 0 : Math.max(28, 42), true);
        unit.card.classList.remove('is-hit', 'is-lunge');
        unit.card.classList.toggle('is-down', Boolean(clash.win));
        unit.downTag?.classList.toggle('hidden', !clash.win);
      }
      skillBanner.classList.add('hidden');
      aoeSweep.classList.add('hidden');
      arena.classList.remove('is-shake');
      verdict.classList.remove('hidden');
      verdict.classList.toggle('is-win', Boolean(clash.win));
      verdict.classList.toggle('is-lose', !clash.win);
      const skillNote = clash.autoSkill?.powerBonus > 0 ? ` · ${clash.autoSkill.nameVi}` : '';
      const cutNote = clash.targeting?.cut > 0 ? ` · ${clash.targeting.labelVi} -${clash.targeting.cut}` : '';
      const elNote = clash.elemental?.labelVi ? ` · ${clash.elemental.labelVi} (${clash.elemental.powerDelta >= 0 ? '+' : ''}${clash.elemental.powerDelta})` : '';
      const mitNote = clash.mitigation?.summaryVi ? ` · ${clash.mitigation.summaryVi}` : '';
      const supNote = clash.supportResult?.summaryVi ? ` · Hộ thể: ${clash.supportResult.summaryVi}` : '';
      const mastNote = clash.masteryUpdate?.leveledUp ? ` · Thuần thục lên ${clash.masteryUpdate.nameVi}!` : '';
      verdict.textContent = clash.win
        ? `Thắng · ${clash.playerPower} vs ${clash.enemyPower}${skillNote}${cutNote}${elNote}${mitNote}`
        : `Bị đẩy lui · ${clash.playerPower} vs ${clash.enemyPower}${cutNote}${elNote}${mitNote}`;
      log.textContent = (clash.win
        ? (clash.kind === 'arena'
          ? `${clash.enemyName} đã bại dưới tay ${clash.playerName}.`
          : clash.kind === 'wild'
            ? (isMulti ? `Quét sạch ${enemies.length} yêu vật hoang dã ở nhịp ${clash.floor}.` : `Đã hạ ${clash.enemyName} ở nhịp ${clash.floor}.`)
            : clash.kind === 'delve'
              ? `Phá giải trận thú tầng ${clash.floor} trong bí cảnh.`
              : clash.kind === 'calamity'
                ? `Đã đẩy lùi tiên phong ${clash.titleVi}!`
                : (isMulti ? `Toàn bộ ${enemies.length} yêu vật ở tầng ${clash.floor} đã bị hạ.` : `${clash.enemyName} đã bị hạ ở tầng ${clash.floor}.`))
        : `${clash.playerName} chịu phản kích của ${isMulti ? 'bầy yêu' : clash.enemyName}.`) + supNote + mastNote;
      skipBtn.classList.add('hidden');
      nextBtn.classList.remove('hidden');
      nextBtn.focus();
    };

    const waitRound = (ms) => new Promise((res) => {
      schedule(res, ms);
    });

    nextBtn.addEventListener('click', finish);
    skipBtn.addEventListener('click', () => {
      skipped = true;
      revealVerdict();
    });

    (async () => {
      if (prefersReducedMotion()) {
        revealVerdict();
        return;
      }
      const rounds = clashRounds(clash, state.settings.autoSkill !== false);
      for (const round of rounds) {
        if (finished || skipped || dom.modalBackdrop.classList.contains('hidden')) {
          if (dom.modalBackdrop.classList.contains('hidden')) finish();
          return;
        }
        stage.classList.remove('is-hit-player', 'is-hit-enemy', 'is-lunge-player', 'is-lunge-enemy', 'is-casting');
        arena.classList.remove('is-shake');
        for (const u of enemyUnits.values()) u.card.classList.remove('is-hit', 'is-lunge');
        if (round.kind === 'skill') stage.classList.add('is-casting');
        stage.classList.add(round.side === 'player' ? 'is-lunge-player' : 'is-lunge-enemy');
        if (round.side === 'enemy' && Array.isArray(round.attackerIds)) {
          for (const id of round.attackerIds) enemyUnits.get(id)?.card.classList.add('is-lunge');
        }
        triggerVfx(round);
        log.textContent = round.text;
        await waitRound(round.kind === 'skill' ? 260 : 200);
        if (skipped || finished) return;

        if (round.side === 'player') {
          stage.classList.add('is-hit-enemy');
          if (round.isCrit) arena.classList.add('is-shake');
          for (const hit of (round.hits || [])) {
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
        } else {
          stage.classList.add('is-hit-player');
          if (round.isCrit) arena.classList.add('is-shake');
          spawnFloater(player, 'player', round.playerDamage, round.isCrit);
          setHp(player, round.playerHp);
        }
        await waitRound(round.kind === 'finisher' ? 580 : 480);
        if (skipped || finished) return;
      }
      if (!finished && !skipped && verdict.classList.contains('hidden') && !dom.modalBackdrop.classList.contains('hidden')) {
        revealVerdict();
      }
    })();
  });
}

const lazyModals = createLazy(async () => {
  const { createAppModals, downloadJsonFile } = await import('/js/app-modals.js');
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
    }),
    downloadJsonFile,
  };
});

async function showCompletedSessionModal(...args) { return (await lazyModals.get()).showCompletedSessionModal(...args); }
async function showInteractiveModal(...args) { return (await lazyModals.get()).showInteractiveModal(...args); }
async function showStrollModal(...args) { return (await lazyModals.get()).showStrollModal(...args); }
async function showNpcChatModal(...args) { return (await lazyModals.get()).showNpcChatModal(...args); }
async function showSettingsModal(...args) { return (await lazyModals.get()).showSettingsModal(...args); }
async function showAlertsModal(...args) { return (await lazyModals.get()).showAlertsModal(...args); }
async function showLifeSummaryModal(...args) { return (await lazyModals.get()).showLifeSummaryModal(...args); }
async function showPastLivesModal(...args) { return (await lazyModals.get()).showPastLivesModal(...args); }

async function exportCurrentSave() {
  const [exported, modals] = await Promise.all([
    Api.exportSave(state.hud?.campaignId || null),
    lazyModals.get(),
  ]);
  modals.downloadJsonFile(exported.filename, exported.json);
  toast(`Đã tải bản lưu ${exported.filename}`);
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
  dom.savesList.innerHTML = '';
  for (const s of saves) {
    const row = el('div', 'save-row');
    const info = el('div');
    info.append(
      el('strong', '', s.name),
      el('div', 'tile-sub', `${s.gender === 'female' ? 'Tiên Tử' : 'Đạo Hữu'} · ${s.realmNameVi || 'Phàm Nhân'} · Đời ${s.generation || 1} · ${formatInt(Math.round(Number(s.liquidCash) || 0))} linh thạch · ${s.gameDate || ''}${s.startCityNameVi ? ` · ${s.startCityNameVi}` : ''}`)
    );

    const actions = el('div', 'action-btn-group');
    const play = el('button', 'btn btn-sm btn-seal', 'Tiếp tục');
    play.type = 'button';
    play.addEventListener('click', () => enterCampaign(() => Api.openSave(s.campaignId)));

    const dup = el('button', 'btn btn-sm btn-ghost', 'Nhân bản');
    dup.type = 'button';
    dup.addEventListener('click', async () => {
      try {
        await Api.duplicateSave(s.campaignId);
        renderSaves(await Api.listSaves());
        toast('Đã nhân bản bản lưu.');
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    const exp = el('button', 'btn btn-sm btn-ghost', 'Xuất file');
    exp.type = 'button';
    exp.addEventListener('click', async () => {
      try {
        const [exported, modals] = await Promise.all([Api.exportSave(s.campaignId), lazyModals.get()]);
        modals.downloadJsonFile(exported.filename, exported.json);
        toast(`Đã xuất file ${exported.filename}`);
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    const del = el('button', 'btn btn-sm btn-danger', 'Xóa');
    del.type = 'button';
    del.addEventListener('click', async () => {
      if (!window.confirm(`Xóa bản lưu "${s.name}"?`)) return;
      try {
        await Api.deleteSave(s.campaignId);
        renderSaves(await Api.listSaves());
        toast('Đã xóa bản lưu.');
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    actions.append(play, dup, exp, del);
    row.append(info, actions);
    dom.savesList.appendChild(row);
  }
}

async function enterCampaign(loader) {
  dom.titleError.classList.add('hidden');
  dom.startNewBtn.disabled = true;
  try {
    const hud = await loader();
    updateHud(hud);
    const mapScene = await Api.getMap();
    await mapCanvas.render(mapScene);
    mapCanvas.showHome();
    warmActiveGameChunks();
    toast(`Chào mừng ${hud.playerName} đến ${hud.currentCityName}.`);
  } catch (err) {
    dom.titleError.textContent = err.message;
    dom.titleError.classList.remove('hidden');
    toast(err.message, 'error');
  } finally {
    dom.startNewBtn.disabled = false;
  }
}

function bindUi() {
  if (dom.localModeBadge) {
    dom.localModeBadge.textContent = Api.mode === 'server'
      ? 'Server Mode · /api/*'
      : 'Local-First · Lưu trên máy';
  }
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
      toast(`Đã nhập bản lưu "${imported.name}"!`);
      if (state.hud?.hasActiveSave) await openSaveList();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  dom.worldFeedTicker?.addEventListener('click', () => openScreen('world.chronicle'));
  document.getElementById('btn-alerts').addEventListener('click', showAlertsModal);

  document.getElementById('btn-zoom-in').addEventListener('click', () => mapCanvas.zoomBy(1.22));
  document.getElementById('btn-zoom-out').addEventListener('click', () => mapCanvas.zoomBy(1 / 1.22));
  document.getElementById('btn-zoom-reset').addEventListener('click', () => mapCanvas.fitView());
  document.getElementById('btn-toggle-events').addEventListener('click', (e) => {
    const active = mapCanvas.toggleEvents();
    e.currentTarget.classList.toggle('is-active', active);
  });
  document.getElementById('btn-toggle-factions').addEventListener('click', (e) => {
    const active = mapCanvas.toggleFactions();
    e.currentTarget.classList.toggle('is-active', active);
  });
  document.getElementById('btn-toggle-leylines').addEventListener('click', (e) => {
    const active = mapCanvas.toggleLeyLines();
    e.currentTarget.classList.toggle('is-active', active);
  });
  document.getElementById('btn-toggle-mystic').addEventListener('click', (e) => {
    const active = mapCanvas.toggleMystic();
    e.currentTarget.classList.toggle('is-active', active);
  });
  document.getElementById('btn-toggle-travellers').addEventListener('click', (e) => {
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
  dom.btnSeclude?.addEventListener('click', () => {
    const pool = state.hud?.cultivation?.experiencePoints ?? 100;
    const grid = el('div', 'seclude-grid');
    for (const days of [7, 15, 30]) {
      const btn = el('button', days === 7 ? 'btn btn-seal' : 'btn', `${days} ngày`);
      btn.type = 'button';
      btn.addEventListener('click', async () => {
        closeModal();
        await executeCommand('self.cultivation', `mystic:seclude:${days}`, null);
      });
      grid.appendChild(btn);
    }
    showModal(
      'Bế Quan Tu Luyện',
      `Lịch luyện hiện có: ${pool}/100`,
      [
        el('p', 'session-narrative', 'Trong lúc bế quan, Lịch luyện giảm 3 điểm/ngày. Còn ≥20 nhận 100% hiệu suất, cạn về 0 giảm còn 35%. Du hành, buôn bán, dọn Liệt Phùng và gặp gỡ danh sĩ sẽ làm đầy lại.'),
        grid
      ]
    );
  });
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
  dom.btnHintReopen?.addEventListener('click', () => setHintHidden(false, true));
  const layersBtn = document.getElementById('btn-map-layers');
  const layersPopover = document.getElementById('map-layers-popover');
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
  document.getElementById('map-region-select').addEventListener('change', (e) => {
    mapCanvas.focusRegion(e.currentTarget.value);
    e.currentTarget.value = '';
  });
  document.getElementById('btn-map-home').addEventListener('click', () => {
    closeDrawer();
    mapCanvas.focusPlayer();
  });

  dom.btnStroll.addEventListener('click', exploreHere);
  document.getElementById('btn-quick-cult')?.addEventListener('click', () => openScreen('self.cultivation'));
  dom.btnResumeSession?.addEventListener('click', () => {
    if (state.hud?.session) showInteractiveModal(state.hud.session);
  });
  document.getElementById('btn-rest').addEventListener('click', restDay);
  document.getElementById('btn-advance-1').addEventListener('click', () => advanceTime(1));
  const daySplit = document.getElementById('day-split');
  const dayMenu = document.getElementById('day-split-menu');
  const dayToggle = document.getElementById('btn-advance-more');
  const setDayMenuOpen = (isOpen) => {
    dayMenu.classList.toggle('hidden', !isOpen);
    dayToggle.setAttribute('aria-expanded', String(isOpen));
  };
  dayToggle.addEventListener('click', () => setDayMenuOpen(dayMenu.classList.contains('hidden')));
  document.getElementById('btn-advance-7').addEventListener('click', () => {
    setDayMenuOpen(false);
    advanceTime(7);
  });
  document.addEventListener('pointerdown', (e) => {
    if (!daySplit.contains(e.target)) setDayMenuOpen(false);
  });
  daySplit.addEventListener('keydown', (e) => {
    // Space presses the focused button here instead of running the global "pass one day" shortcut.
    if (e.key === ' ') e.stopPropagation();
    if (e.key === 'Escape' && !dayMenu.classList.contains('hidden')) {
      e.stopPropagation();
      setDayMenuOpen(false);
      dayToggle.focus();
    }
  });

  document.getElementById('btn-drawer-close').addEventListener('click', closeDrawer);
  dom.drawerBackdrop.addEventListener('click', (e) => {
    if (e.target === dom.drawerBackdrop) closeDrawer();
  });
  document.getElementById('btn-modal-close').addEventListener('click', closeModal);
  dom.modalBackdrop.addEventListener('click', (e) => {
    if (e.target === dom.modalBackdrop) closeModal();
  });

  dom.drawerSearch.addEventListener('input', () => debouncedSearch(dom.drawerSearch.value));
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

  dom.startNewBtn.addEventListener('click', () =>
    enterCampaign(() => Api.createSave(dom.playerNameInput.value.trim(), DEFAULT_SCENARIO, state.selectedGender))
  );

  document.addEventListener('keydown', (e) => {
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

    if (e.key === ' ') {
      e.preventDefault();
      advanceTime(1);
    } else if (e.key === 'w' || e.key === 'W') {
      advanceTime(7);
    } else if (e.key === 'r' || e.key === 'R') {
      restDay();
    } else if (e.key === 't' || e.key === 'T') {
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
  bindUi();

  try {
    const hud = await Api.getState();
    if (hud?.hasActiveSave) {
      updateHud(hud);
      const mapScene = await Api.getMap();
      await mapCanvas.render(mapScene);
      mapCanvas.showHome();
      warmActiveGameChunks();
    } else {
      await loadTitleScreen();
      setGameChromeVisible(false);
      warmTitleScreenChunks();
    }
  } catch (err) {
    await loadTitleScreen();
    dom.titleError.textContent = err.message;
    dom.titleError.classList.remove('hidden');
  }
}

boot();
