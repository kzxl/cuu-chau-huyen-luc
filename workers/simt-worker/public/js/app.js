import { debounce } from '@kzxl/zerojs/async';
import { formatInt } from '@kzxl/zerojs/text';
import { Api } from './api.js';
import { artFigure, COMPACT_LAYOUT_QUERY, el, isCompactLayout, portrait } from './dom-utils.js';
import { MapCanvas } from './map-canvas.js';
import { ScreenRenderer } from './screen-renderer.js';
import {
  applySettings,
  loadSettings,
  motionReduced,
  saveSettings,
  visibleAlerts,
  visibleFeed
} from './settings.js';


const DOCK_ICONS = {
  'group.self': '<path d="M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/><path d="M5 20c0-3.5 3.1-6 7-6s7 2.5 7 6"/>',
  'group.trade': '<path d="M3 8h18l-1.5-4h-15z"/><path d="M5 8v12h14V8"/><path d="M9 13h6"/>',
  'group.social': '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3 2.5-5 6-5s6 2 6 5"/><path d="M15 20c0-2 1.2-3.5 3-4"/>',
  'group.adventure': '<path d="M14.5 4l5.5 5.5-9.5 9.5H5v-5.5z"/><path d="M13 5.5l5.5 5.5"/>',
  'group.world': '<path d="M3 20h18M5 20V10M9 20V10M15 20V10M19 20V10M2 10l10-6 10 6"/>'
};

const debouncedSearch = debounce((val) => screenRenderer.setQuery(val), 120);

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

const mapCanvas = new MapCanvas({
  viewport: document.getElementById('map-viewport'),
  canvas: document.getElementById('map-surface'),
  tooltip: document.getElementById('map-tooltip'),
  inspector: document.getElementById('map-inspector'),
  banner: document.getElementById('mystic-banner'),
  onTravel: (cityId, modeKey) => executeCommand('world.map', `travel:${cityId}:${modeKey}`, null),
  onMysticAction: (cmd) => executeCommand('world.map', cmd, null),
  onOpenScreen: (screenId, opts) => openScreen(screenId, opts),
  onQuickAction: (action) => {
    if (action === 'stroll') triggerStroll();
    else if (action === 'rest') restDay();
  }
});

const screenRenderer = new ScreenRenderer({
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
    screenRenderer.setQuery('');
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
  onOpenScreen: (screenId) => openScreen(screenId)
});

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
  dom.hudCityName.textContent = hud.currentCityName;
  dom.quickCityName.textContent = hud.currentCityName;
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
    mapCanvas.render(mapScene);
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
  screenRenderer.query = '';
  screenRenderer.activeChip = filterChip || 'all';
  screenRenderer.setLoading();

  try {
    const screen = await Api.getScreen(screenId);
    dom.drawerTitle.textContent = screen.title;
    setDrawerStatus(screen.statusLine);
    const chipKeys = new Set((screen.filterChips || []).map((chip) => chip.key));
    if (!filterChip && screen.defaultChip && chipKeys.has(screen.defaultChip)) {
      screenRenderer.activeChip = screen.defaultChip;
    } else if (!chipKeys.has(screenRenderer.activeChip)) {
      screenRenderer.activeChip = screen.defaultChip || screen.filterChips?.[0]?.key || 'all';
    }
    screenRenderer.render(screen);
  } catch (err) {
    dom.drawerTitle.textContent = 'Lỗi tải dữ liệu';
    screenRenderer.setError(err.message);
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
      screenRenderer.render(res.screen, { keepSelection: true });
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

    toast(res.message || (res.ok ? 'Hoàn tất.' : 'Không thể thực hiện.'), res.ok ? 'ok' : 'error');
    if (res.report && res.daysAdvanced > 0) {
      const sign = res.report.net >= 0 ? '+' : '';
      toast(`Thu chi ${res.report.days} ngày: ${sign}${formatInt(Math.round(Number(res.report.net) || 0))} linh thạch`, res.report.net < 0 ? 'warn' : 'ok');
    }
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
      screenRenderer.render(screen, { keepSelection: true });
    }
    const netText = res.report
      ? ` · Ròng ${res.report.net >= 0 ? '+' : ''}${formatInt(Math.round(Number(res.report.net) || 0))} linh thạch`
      : '';
    if (res.session) showInteractiveModal(res.session, 'social.heroes');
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
      screenRenderer.render(screen, { keepSelection: true });
    }
    if (res.session) showInteractiveModal(res.session, 'social.heroes');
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
    dom.modalCard.classList.remove('is-settings', 'is-chat');
  }
  clashAbort?.();
  clashAbort = null;
  chatAbort?.();
  chatAbort = null;
  syncMapPause();
}

function renderVkttFeed(beats, fallbackLogs = []) {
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
  const feed = el('div', 'vktt-feed');
  normalized.forEach((b, idx) => {
    const toneCls = b.tone ? ` is-${String(b.tone).toLowerCase()}` : '';
    const latestCls = idx === normalized.length - 1 ? ' is-latest' : '';
    const card = el('article', `vktt-beat${toneCls}${latestCls}`);
    const head = el('div', 'vktt-beat-head');
    head.append(
      el('span', 'vktt-phase', b.phaseVi || `Hồi ${b.step || idx + 1}`),
      el('span', 'vktt-actor', b.actorVi || '')
    );
    card.append(head, el('p', 'vktt-text', b.textVi || ''));
    if (b.deltaVi) {
      card.append(el('span', 'vktt-delta', b.deltaVi));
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

function clashRounds(clash, autoSkillOn = true) {
  const total = Math.max(1, Number(clash.playerPower) + Number(clash.enemyPower));
  const playerHit = Math.max(12, Math.round((Number(clash.playerPower) / total) * 52));
  const enemyHit = Math.max(10, Math.round((Number(clash.enemyPower) / total) * 52));
  const activeSkill = autoSkillOn ? clash.autoSkill : null;
  const skillBonus = activeSkill ? 14 : (clash.skill ? 10 : 0);
  const firstVfx = activeSkill?.vfx || (clash.weaponTagVi ? 'slash' : 'palm');
  const firstGlyph = activeSkill?.glyph || (clash.weaponTagVi ? '劍' : '掌');
  const isAutoEquipped = activeSkill && (activeSkill.source === 'equipped_skill' || activeSkill.source === 'learned_skill');
  const hpAfterFirst = Math.max(24, 100 - playerHit - skillBonus);
  const hasSeparateDao = Boolean(
    clash.daoTech
    && activeSkill
    && activeSkill.code !== `dao:${clash.daoTech.path}`
  );

  const rounds = [
    {
      side: 'player',
      kind: activeSkill ? 'skill' : 'strike',
      vfx: firstVfx,
      glyph: firstGlyph,
      skillCode: activeSkill?.code || null,
      skillName: activeSkill?.nameVi || '',
      isAuto: Boolean(isAutoEquipped),
      isCrit: Boolean(activeSkill),
      text: activeSkill
        ? `${clash.playerName} ${isAutoEquipped ? 'tự động thi triển' : 'phát động'} ${activeSkill.nameVi} vào ${clash.enemyName}!`
        : clash.skill
          ? `${clash.playerName} ngự khí, tung tuyệt sát vào ${clash.enemyName}!`
          : `${clash.playerName} tiến công trực diện!`,
      playerHp: 100,
      enemyHp: hpAfterFirst,
      damage: playerHit + skillBonus
    },
    {
      side: 'enemy',
      kind: 'counter',
      vfx: 'enemy',
      glyph: clash.enemyGlyph || '妖',
      skillCode: null,
      skillName: '',
      isAuto: false,
      isCrit: false,
      text: `${clash.enemyName} gầm lên, phản kích bằng yêu khí!`,
      playerHp: clash.win ? Math.max(34, 100 - Math.round(enemyHit * 0.6)) : Math.max(16, 100 - enemyHit - 8),
      enemyHp: hpAfterFirst,
      damage: clash.win ? Math.round(enemyHit * 0.6) : enemyHit + 8
    }
  ];

  let enemyHpNow = hpAfterFirst;
  if (hasSeparateDao) {
    const daoDmg = Math.max(8, Math.round(playerHit * 0.45));
    enemyHpNow = Math.max(14, enemyHpNow - daoDmg);
    rounds.push({
      side: 'player',
      kind: 'skill',
      vfx: clash.daoTech.vfx || 'array',
      glyph: clash.daoTech.glyph || '陣',
      skillCode: `dao:${clash.daoTech.path}`,
      skillName: clash.daoTech.nameVi,
      isAuto: false,
      isCrit: true,
      text: `${clash.playerName} tiếp nối đạo kỹ ${clash.daoTech.nameVi}!`,
      playerHp: rounds[1].playerHp,
      enemyHp: enemyHpNow,
      damage: daoDmg
    });
  }

  rounds.push({
    side: clash.win ? 'player' : 'enemy',
    kind: 'finisher',
    vfx: clash.win ? firstVfx : 'enemy',
    glyph: clash.win ? firstGlyph : (clash.enemyGlyph || '妖'),
    skillCode: clash.win ? (activeSkill?.code || null) : null,
    skillName: clash.win ? (activeSkill?.nameVi || '') : '',
    isAuto: false,
    isCrit: true,
    text: clash.win
      ? `${clash.playerName} chém dứt điểm, ${clash.enemyName} tan tác!`
      : `${clash.enemyName} đánh bật ${clash.playerName} khỏi thế công!`,
    playerHp: clash.win ? Math.max(22, 100 - enemyHit) : 8,
    enemyHp: clash.win ? 0 : Math.max(28, enemyHpNow - 6),
    damage: clash.win ? enemyHpNow : Math.max(12, 100 - enemyHit - 8)
  });

  return rounds;
}

function playClashScene(clash) {
  return new Promise((resolve) => {
    const stage = el('div', 'clash-stage');
    stage.setAttribute('role', 'status');
    stage.setAttribute('aria-live', 'polite');

    const makeFighter = (side, name, metaText, visualNode) => {
      const card = el('div', `clash-fighter is-${side}`);
      const medallion = el('div', 'clash-medallion');
      medallion.appendChild(visualNode);
      const hp = el('div', 'clash-hp');
      const fill = el('div', 'clash-hp-fill');
      const ghost = el('div', 'clash-hp-ghost');
      hp.append(ghost, fill);
      card.append(
        medallion,
        el('strong', 'clash-name', name),
        metaText ? el('span', 'clash-meta', metaText) : el('span', 'clash-meta', ''),
        hp,
        el('span', 'clash-hp-label tabular', '100')
      );
      return { card, medallion, fill, ghost, label: card.querySelector('.clash-hp-label') };
    };

    const playerVisual = clash.playerPortrait
      ? portrait(clash.playerPortrait, clash.playerName || 'Ngươi', 'clash-portrait')
      : el('div', 'clash-seal', '修');
    const playerMeta = [clash.playerRealmVi, clash.weaponTagVi].filter(Boolean).join(' · ');
    const player = makeFighter('player', clash.playerName || 'Ngươi', playerMeta, playerVisual);

    const enemySeal = el('div', 'clash-seal', clash.enemyGlyph || '妖');
    const enemyMeta = clash.kind === 'arena' ? 'Yêu đài' : (Number(clash.floor) >= 3 ? 'Yêu Vương' : `Tầng ${clash.floor || 1}`);
    const enemy = makeFighter('enemy', clash.enemyName || 'Yêu vật', enemyMeta, enemySeal);

    const mid = el('div', 'clash-mid');
    const spark = el('div', 'clash-spark', '⚔');
    const vfxLayer = el('div', 'clash-vfx-layer');
    vfxLayer.setAttribute('aria-hidden', 'true');
    const floaters = el('div', 'clash-floaters');
    mid.append(spark, vfxLayer, floaters);

    const skillBanner = el('div', 'clash-skill-banner hidden');
    const arena = el('div', 'clash-arena');
    arena.append(skillBanner, player.card, mid, enemy.card);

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

    const kickerLabel = clash.kind === 'arena'
      ? `Trừ Yêu · ${clash.stanceLabelVi || 'Luận Đạo'}`
      : `Tầng ${clash.floor || 1} · ${clash.stanceLabelVi || (clash.skill ? 'Ngự Khí Tuyệt Sát' : 'Tiến Công Trực Diện')}`;
    stage.append(el('p', 'clash-kicker', kickerLabel), arena);
    if (skillTray) stage.appendChild(skillTray);
    stage.append(log, verdict, actions);

    if (dom.modalCard) dom.modalCard.dataset.sessionKind = clash.kind || 'gate';
    const modalSub = clash.kind === 'arena' ? 'Yêu đài · Đang giao chiến' : `Tầng ${clash.floor || 1} · Đang giao chiến`;
    showModal(clash.titleVi || 'Giao chiến', modalSub, [stage]);

    let finished = false;
    let skipped = false;
    const setHp = (fighter, value, instant = false) => {
      const hp = Math.max(0, Math.min(100, Math.round(value)));
      fighter.fill.style.setProperty('--hp', String(hp / 100));
      fighter.label.textContent = String(hp);
      if (instant) fighter.ghost.style.setProperty('--hp', String(hp / 100));
      else window.setTimeout(() => fighter.ghost.style.setProperty('--hp', String(hp / 100)), 280);
    };
    setHp(player, 100, true);
    setHp(enemy, 100, true);

    const showFloater = (side, amount, isCrit = false) => {
      const node = el('span', `clash-dmg is-${side}${isCrit ? ' is-crit' : ''}`, `${isCrit ? '★ ' : ''}-${amount}`);
      floaters.appendChild(node);
      window.setTimeout(() => node.remove(), 740);
    };

    const triggerVfx = (round) => {
      const vfxClass = `is-vfx-${round.vfx || 'slash'}`;
      vfxLayer.innerHTML = '';
      vfxLayer.className = `clash-vfx-layer ${vfxClass} is-from-${round.side}`;
      const beam = el('span', 'clash-slash-beam');
      const ring = el('span', 'clash-ring');
      const burst = el('span', 'clash-glyph-burst', round.glyph || '⚔');
      vfxLayer.append(beam, ring, burst);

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
      if (clashAbort === finish) clashAbort = null;
      resolve();
    };
    clashAbort = finish;

    const revealVerdict = () => {
      setHp(player, clash.win ? Math.max(22, 100 - Math.round(Number(clash.enemyPower) * 0.4)) : 8, true);
      setHp(enemy, clash.win ? 0 : Math.max(28, 40), true);
      player.card.classList.toggle('is-down', !clash.win);
      enemy.card.classList.toggle('is-down', clash.win);
      skillBanner.classList.add('hidden');
      arena.classList.remove('is-shake');
      verdict.classList.remove('hidden');
      verdict.classList.toggle('is-win', Boolean(clash.win));
      verdict.classList.toggle('is-lose', !clash.win);
      const skillBonusNote = clash.autoSkill?.powerBonus > 0 ? ` · ${clash.autoSkill.nameVi}` : '';
      verdict.textContent = clash.win
        ? `Thắng · ${clash.playerPower} vs ${clash.enemyPower}${skillBonusNote}`
        : `Bị đẩy lui · ${clash.playerPower} vs ${clash.enemyPower}`;
      log.textContent = clash.win
        ? (clash.kind === 'arena'
          ? `${clash.enemyName} đã bại dưới tay ${clash.playerName}.`
          : `${clash.enemyName} đã bị hạ ở tầng ${clash.floor}.`)
        : `${clash.playerName} chịu phản kích của ${clash.enemyName}.`;
      skipBtn.classList.add('hidden');
      nextBtn.classList.remove('hidden');
      nextBtn.focus();
    };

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
        if (round.kind === 'skill') stage.classList.add('is-casting');
        stage.classList.add(round.side === 'player' ? 'is-lunge-player' : 'is-lunge-enemy');
        triggerVfx(round);
        log.textContent = round.text;
        await waitMs(round.kind === 'skill' ? 280 : 210);
        if (skipped || finished) return;
        stage.classList.add(round.side === 'player' ? 'is-hit-enemy' : 'is-hit-player');
        if (round.isCrit) arena.classList.add('is-shake');
        showFloater(round.side === 'player' ? 'enemy' : 'player', round.damage, round.isCrit);
        setHp(player, round.playerHp);
        setHp(enemy, round.enemyHp);
        await waitMs(round.kind === 'finisher' ? 620 : 520);
        if (skipped || finished) return;
      }
      if (!finished && !skipped && verdict.classList.contains('hidden') && !dom.modalBackdrop.classList.contains('hidden')) {
        revealVerdict();
      }
    })();
  });
}

function showCompletedSessionModal(completed) {
  if (!completed) return;
  const nodes = [];
  if (dom.modalCard) dom.modalCard.dataset.sessionKind = completed.kind || 'event';
  const feed = renderVkttFeed(completed.beats, []);
  if (feed) nodes.push(feed);
  const verdictCls = completed.tone === 'warn' ? ' is-warn' : completed.tone === 'danger' ? ' is-danger' : '';
  nodes.push(el('div', `vktt-verdict${verdictCls}`, completed.verdictVi || 'Diễn biến đã khép lại.'));
  const doneBtn = el('button', 'btn btn-seal', 'Khép lại diễn biến');
  doneBtn.type = 'button';
  doneBtn.addEventListener('click', closeModal);
  nodes.push(doneBtn);
  showModal(completed.titleVi || 'Tổng kết diễn biến', completed.subtitleVi || 'Đã khép lại', nodes);
}

function downloadJsonFile(filename, jsonText) {
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'simt-save.simt.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showInteractiveModal(session, fallbackScreenId = 'self.cultivation') {
  if (!session) {
    closeModal();
    return;
  }
  const nodes = [];
  if (dom.modalCard) dom.modalCard.dataset.sessionKind = session.kind || '';

  const totalSteps = Math.max(1, Number(session.totalSteps || 1));
  const curStep = Math.max(1, Math.min(totalSteps, Number(session.step || 1)));
  if (totalSteps > 1) {
    const stepper = el('div', 'session-stepper');
    for (let i = 1; i <= totalSteps; i += 1) {
      const chip = el('span', `session-step${i < curStep ? ' is-done' : i === curStep ? ' is-active' : ''}`, `${i}/${totalSteps}`);
      stepper.appendChild(chip);
    }
    nodes.push(stepper);
  }

  if (Array.isArray(session.metrics) && session.metrics.length > 0) {
    const bar = el('div', 'session-metrics');
    for (const m of session.metrics) {
      const cell = el('div', `session-metric tone-${String(m.tone || 'Neutral').toLowerCase()}`);
      cell.append(
        el('span', 'session-metric-label', m.label),
        el('strong', 'session-metric-value tabular', m.value)
      );
      bar.appendChild(cell);
    }
    nodes.push(bar);
  }

  if (session.narrativeVi) {
    nodes.push(el('p', 'session-narrative', session.narrativeVi));
  }

  const feed = renderVkttFeed(session.beats, session.log);
  if (feed) nodes.push(feed);

  const choiceWrap = el('div', 'session-choices');
  for (const ch of (session.choices || [])) {
    const cls = ch.tone === 'Primary' ? 'btn btn-seal' : ch.tone === 'Danger' ? 'btn btn-danger' : 'btn';
    const btn = el('button', `${cls} session-choice-btn`);
    btn.type = 'button';
    btn.append(
      el('span', 'session-choice-label', ch.label),
      el('span', 'session-choice-desc', ch.desc || '')
    );
    btn.addEventListener('click', async () => {
      if (state.busy) return;
      state.busy = true;
      try {
        const res = await Api.executeCommand(ch.screenId || fallbackScreenId, ch.commandId, null);
        if (res.state) updateHud(res.state);
        if (res.map) mapCanvas.render(res.map);
        if (state.activeScreenId && res.screen && state.activeScreenId === (ch.screenId || fallbackScreenId)) {
          dom.drawerTitle.textContent = res.screen.title;
          setDrawerStatus(res.screen.statusLine);
          screenRenderer.render(res.screen, { keepSelection: true });
        }
        if (res.clash) {
          await playClashScene(res.clash);
          if (dom.modalBackdrop.classList.contains('hidden')) return;
        }
        toast(res.message || (res.ok ? 'Hoàn tất.' : 'Không thể thực hiện.'), res.ok ? 'ok' : 'error');
        if (res.session) {
          showInteractiveModal(res.session, ch.screenId || fallbackScreenId);
        } else if (res.completedSession) {
          showCompletedSessionModal(res.completedSession);
        } else {
          const doneBtn = el('button', 'btn btn-seal', 'Hoàn tất');
          doneBtn.type = 'button';
          doneBtn.addEventListener('click', closeModal);
          showModal(session.titleVi || 'Kết quả', 'Đã khép lại', [
            el('div', 'advice-bar', res.message || 'Sự kiện hoàn tất.'),
            doneBtn
          ]);
        }
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        state.busy = false;
      }
    });
    choiceWrap.appendChild(btn);
  }
  nodes.push(choiceWrap);

  showModal(session.titleVi || 'Sự kiện tu tiên', session.subtitleVi || '', nodes);
}

function showStrollModal(outcome) {
  const nodes = [];
  if (outcome.art) nodes.push(artFigure(outcome.art));
  const feed = renderVkttFeed(outcome.beats, []);
  if (feed) nodes.push(feed);
  else nodes.push(el('p', '', outcome.narrative));
  if (outcome.rewardSummary) {
    nodes.push(el('div', 'advice-bar', outcome.rewardSummary));
  }

  if (outcome.requiresChoice && outcome.merchantOffers?.length) {
    for (const offer of outcome.merchantOffers) {
      const btn = el('button', 'btn btn-seal', `Mua ${offer.itemName} (${formatInt(Math.round(Number(offer.unitPrice) || 0))} linh thạch)`);
      btn.type = 'button';
      btn.addEventListener('click', async () => {
        try {
          const next = await Api.resolveStrollChoice('offer', String(offer.itemId));
          if (next.state) updateHud(next.state);
          if (next.map) mapCanvas.render(next.map);
          showStrollModal(next);
        } catch (err) {
          toast(err.message, 'error');
        }
      });
      nodes.push(btn);
    }
    const skip = el('button', 'btn btn-ghost', 'Cáo biệt không mua');
    skip.type = 'button';
    skip.addEventListener('click', async () => {
      try {
        const next = await Api.resolveStrollChoice('leave', null);
        if (next.state) updateHud(next.state);
        if (next.map) mapCanvas.render(next.map);
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        closeModal();
      }
    });
    nodes.push(skip);
  } else if (outcome.requiresChoice && outcome.choices?.length) {
    for (const choice of outcome.choices) {
      const btn = el('button', choice.isRecommended ? 'btn btn-seal' : 'btn', choice.costSummary ? `${choice.label} (${choice.costSummary})` : choice.label);
      btn.type = 'button';
      btn.title = choice.description;
      btn.addEventListener('click', async () => {
        try {
          const next = await Api.resolveStrollChoice(choice.key, null);
          if (next.state) updateHud(next.state);
          if (next.map) mapCanvas.render(next.map);
          showStrollModal(next);
        } catch (err) {
          toast(err.message, 'error');
        }
      });
      nodes.push(btn);
    }
  } else {
    const okBtn = el('button', 'btn btn-seal', 'Tiếp tục');
    okBtn.type = 'button';
    okBtn.addEventListener('click', closeModal);
    nodes.push(okBtn);
  }

  showModal(outcome.title || 'Du ngoạn phố thị', outcome.locationName || '', nodes);
}

function buildNpcChatBubble(msg, dialogue) {
  const isPlayer = msg.side === 'player';
  const row = el('div', `npc-chat-msg${isPlayer ? ' is-player' : ' is-npc'}`);
  if (!isPlayer) {
    row.appendChild(portrait(dialogue.npcPortrait, dialogue.npcName, 'npc-chat-msg-avatar'));
  }
  const bubble = el('div', 'npc-chat-bubble');
  bubble.appendChild(el('div', 'npc-chat-speaker', msg.speaker || (isPlayer ? dialogue.playerName : dialogue.npcName)));
  if (msg.gestureVi) {
    bubble.appendChild(el('p', 'npc-chat-gesture', msg.gestureVi));
  }
  bubble.appendChild(el('p', 'npc-chat-text', msg.textVi || ''));
  row.appendChild(bubble);
  return row;
}

function buildNpcChatTyping(dialogue) {
  const row = el('div', 'npc-chat-msg is-npc npc-chat-typing');
  row.appendChild(portrait(dialogue.npcPortrait, dialogue.npcName, 'npc-chat-msg-avatar'));
  const bubble = el('div', 'npc-chat-bubble');
  bubble.appendChild(el('span', 'npc-chat-typing-text', `${dialogue.npcName} đang đáp lời…`));
  row.appendChild(bubble);
  return row;
}

function showNpcChatModal(dialogue, screenId = 'social.heroes') {
  if (!dialogue) return;
  chatAbort?.();
  let aborted = false;
  let topicBusy = false;

  chatAbort = () => {
    aborted = true;
  };

  if (dom.modalCard) {
    dom.modalCard.dataset.sessionKind = 'npc_chat';
    dom.modalCard.classList.remove('is-settings');
    dom.modalCard.classList.add('is-chat');
  }

  const header = el('div', 'npc-chat-header');
  const idBlock = el('div', 'npc-chat-identity');
  idBlock.appendChild(portrait(dialogue.npcPortrait, dialogue.npcName, 'npc-chat-avatar'));
  const meta = el('div', 'npc-chat-meta');
  meta.append(
    el('div', 'npc-chat-name', dialogue.npcName || ''),
    el('div', 'npc-chat-sub', dialogue.npcSubtitle || '')
  );
  idBlock.appendChild(meta);

  const aff = dialogue.affinity || { before: 0, after: 0, delta: 0, label: 'Lạ mặt', max: 100 };
  const affBox = el('div', 'npc-chat-affinity');
  const affTop = el('div', 'npc-chat-affinity-top');
  affTop.appendChild(el('span', 'npc-chat-affinity-label', `${aff.label} · ${aff.after}/${aff.max || 100}`));
  if (aff.delta > 0) {
    affTop.appendChild(el('span', 'npc-chat-delta is-positive', `+${aff.delta}`));
  } else if (aff.delta < 0) {
    affTop.appendChild(el('span', 'npc-chat-delta is-negative', String(aff.delta)));
  }
  const affTrack = el('div', 'npc-chat-affinity-track');
  const affFill = el('span', 'npc-chat-affinity-fill');
  affFill.style.width = `${Math.max(0, Math.min(100, Math.round((aff.after / (aff.max || 100)) * 100)))}%`;
  affTrack.appendChild(affFill);
  affBox.append(affTop, affTrack);
  header.append(idBlock, affBox);

  const feed = el('div', 'npc-chat-feed');
  feed.setAttribute('role', 'log');
  feed.setAttribute('aria-live', 'polite');
  const sceneEl = dialogue.sceneVi ? el('div', 'npc-chat-scene', dialogue.sceneVi) : null;
  if (sceneEl) feed.appendChild(sceneEl);

  const exchangeWrap = el('div', 'npc-chat-exchange');
  feed.appendChild(exchangeWrap);

  const summaryEl = dialogue.summaryVi ? el('div', 'npc-chat-summary', dialogue.summaryVi) : null;
  const scrollFeed = () => {
    feed.scrollTop = feed.scrollHeight;
  };

  const renderExchange = async (msgs, summaryText = '') => {
    exchangeWrap.innerHTML = '';
    const list = (Array.isArray(msgs) ? msgs : []).slice(-2);
    if (summaryEl) {
      if (summaryText) summaryEl.textContent = summaryText;
      summaryEl.remove();
    }
    if (prefersReducedMotion() || list.length <= 1) {
      for (const msg of list) exchangeWrap.appendChild(buildNpcChatBubble(msg, dialogue));
      if (summaryEl && summaryEl.textContent) feed.appendChild(summaryEl);
      scrollFeed();
      return;
    }
    exchangeWrap.appendChild(buildNpcChatBubble(list[0], dialogue));
    scrollFeed();
    await waitMs(260);
    if (aborted) return;
    for (let i = 1; i < list.length; i += 1) {
      exchangeWrap.appendChild(buildNpcChatBubble(list[i], dialogue));
    }
    if (summaryEl && summaryEl.textContent) feed.appendChild(summaryEl);
    scrollFeed();
  };

  const topicsWrap = el('div', 'npc-chat-topics');
  topicsWrap.setAttribute('role', 'group');
  topicsWrap.setAttribute('aria-label', 'Chủ đề trò chuyện');
  const topicButtons = [];

  for (const topic of (dialogue.topics || [])) {
    const chip = el('button', `btn btn-sm npc-chat-topic${topic.asked ? ' is-asked' : ''}`, topic.label);
    chip.type = 'button';
    chip.disabled = Boolean(topic.asked);
    chip.addEventListener('click', async () => {
      if (aborted || topicBusy || chip.disabled) return;
      topicBusy = true;
      for (const b of topicButtons) b.disabled = true;
      try {
        const res = await Api.executeCommand(screenId, `npc_chat:topic:${dialogue.npcId}:${topic.key}`, null, { includeMap: false });
        if (aborted) return;
        if (res.state) updateHud(res.state);
        if (res.screen && state.activeScreenId === screenId) {
          dom.drawerTitle.textContent = res.screen.title;
          setDrawerStatus(res.screen.statusLine);
          screenRenderer.render(res.screen, { keepSelection: true });
        }
        const nextMsgs = Array.isArray(res.newMessages) && res.newMessages.length > 0
          ? res.newMessages
          : (res.dialogue?.messages || []);
        await renderExchange(nextMsgs, res.dialogue?.summaryVi || '');
        chip.classList.add('is-asked');
        topic.asked = true;
      } catch (err) {
        if (!aborted) toast(err.message, 'error');
      } finally {
        topicBusy = false;
        if (!aborted) {
          topicButtons.forEach((b, idx) => {
            b.disabled = Boolean((dialogue.topics || [])[idx]?.asked);
          });
        }
      }
    });
    topicButtons.push(chip);
    topicsWrap.appendChild(chip);
  }

  const footer = el('div', 'npc-chat-footer');
  const autoLabel = el('label', 'npc-chat-auto');
  const autoCb = document.createElement('input');
  autoCb.type = 'checkbox';
  autoCb.checked = state.settings.chatDialog !== false;
  autoCb.addEventListener('change', () => {
    state.settings = saveSettings({ ...state.settings, chatDialog: autoCb.checked });
  });
  autoLabel.append(autoCb, el('span', '', 'Tự mở khi đàm đạo'));

  const footerActions = el('div', 'npc-chat-footer-actions');
  const byeBtn = el('button', 'btn btn-seal', 'Cáo từ');
  byeBtn.type = 'button';
  byeBtn.addEventListener('click', closeModal);
  footerActions.append(byeBtn);
  footer.append(autoLabel, footerActions);

  const subText = [dialogue.cityName, dialogue.dateShort].filter(Boolean).join(' · ');
  showModal(`Đàm đạo · ${dialogue.npcName}`, subText, [header, feed, topicsWrap, footer]);
  renderExchange(dialogue.messages, dialogue.summaryVi || '');
}

async function exportCurrentSave() {
  const exported = await Api.exportSave(state.hud?.campaignId || null);
  downloadJsonFile(exported.filename, exported.json);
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
  applyHintPreference();
  applyMapLayerPreference();
  if (state.hud) updateHud(state.hud);
  if (state.activeScreenId && screenRenderer.screen) screenRenderer.render(screenRenderer.screen, { keepSelection: true });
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

function settingsChoice(label, key, options) {
  const row = el('div', 'settings-row');
  row.appendChild(el('span', 'settings-label', label));
  const group = el('div', 'settings-choices');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  for (const [value, text] of options) {
    const btn = el('button', `btn btn-sm${state.settings[key] === value ? ' btn-seal' : ''}`, text);
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(state.settings[key] === value));
    btn.addEventListener('click', () => {
      commitSettings({ [key]: value });
      showSettingsModal();
    });
    group.appendChild(btn);
  }
  row.appendChild(group);
  return row;
}

function settingsToggle(label, key) {
  return settingsChoice(label, key, [[true, 'Bật'], [false, 'Tắt']]);
}

function showSettingsModal() {
  if (dom.modalCard) dom.modalCard.classList.add('is-settings');
  const tabs = el('div', 'settings-tabs');
  tabs.setAttribute('role', 'tablist');
  for (const [id, label] of [['general', 'Chung'], ['display', 'Hiển thị'], ['play', 'Trò chơi']]) {
    const tab = el('button', `settings-tab${state.settingsTab === id ? ' is-active' : ''}`, label);
    tab.type = 'button';
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(state.settingsTab === id));
    tab.addEventListener('click', () => {
      state.settingsTab = id;
      showSettingsModal();
    });
    tabs.appendChild(tab);
  }

  const body = el('div', 'settings-panel');
  if (state.settingsTab === 'display') {
    body.append(
      settingsToggle('Gợi ý người mới', 'hints'),
      settingsToggle('Xem trước kết quả lựa chọn', 'preview'),
      settingsChoice('Giảm chuyển động', 'motion', [['system', 'Theo máy'], ['reduce', 'Bật']])
    );
  } else if (state.settingsTab === 'play') {
    body.append(
      settingsChoice('Tin thế sự', 'news', [['all', 'Tất cả'], ['important', 'Việc quan trọng'], ['off', 'Tắt']]),
      settingsToggle('Thư và lời mời hộ pháp', 'letters'),
      settingsToggle('Mở khung chat khi đàm đạo', 'chatDialog'),
      settingsToggle('Tự động tung tuyệt kỹ khi giao chiến', 'autoSkill'),
      settingsToggle('Hành giả trên bản đồ', 'travellers'),
      settingsToggle('Hiện đường đi', 'routes')
    );
  } else {
    body.append(
      settingsChoice('Cỡ chữ', 'font', [['md', 'Vừa'], ['lg', 'Lớn'], ['xl', 'Rất lớn']]),
      settingsChoice('Cỡ biểu tượng', 'icons', [['md', 'Vừa'], ['lg', 'Lớn'], ['xl', 'Rất lớn']])
    );
  }

  const saveBtn = el('button', 'btn btn-seal', 'Lưu');
  saveBtn.type = 'button';
  saveBtn.id = 'btn-saves';
  saveBtn.title = 'Đổi bản lưu';
  saveBtn.addEventListener('click', () => {
    openSaveList().catch((err) => toast(err.message, 'error'));
  });

  const loadBtn = el('button', 'btn', 'Nạp');
  loadBtn.type = 'button';
  loadBtn.id = 'btn-load-save';
  loadBtn.title = 'Mở danh sách bản lưu';
  loadBtn.addEventListener('click', () => {
    openSaveList().catch((err) => toast(err.message, 'error'));
  });

  const exportBtn = el('button', 'btn', 'Xuất');
  exportBtn.type = 'button';
  exportBtn.id = 'btn-export-save';
  exportBtn.title = 'Tải bản lưu .simt.json về máy';
  exportBtn.addEventListener('click', () => {
    exportCurrentSave().catch((err) => toast(err.message, 'error'));
  });

  const importBtn = el('button', 'btn', 'Nhập');
  importBtn.type = 'button';
  importBtn.id = 'btn-import-settings';
  importBtn.title = 'Nhập file .simt.json';
  importBtn.addEventListener('click', () => dom.importSaveInput?.click());

  const closeBtn = el('button', 'btn btn-ghost', 'Đóng');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', closeModal);

  const actions = el('div', 'settings-actions');
  actions.append(saveBtn, loadBtn, exportBtn, importBtn, closeBtn);
  showModal('Cài đặt', 'Tùy chọn nằm trên máy này. Bản lưu vẫn tách riêng.', [tabs, body, actions]);
}

function showAlertsModal() {
  const alerts = visibleAlerts(state.hud?.alerts || [], state.settings);
  if (alerts.length === 0) {
    showModal('Cảnh báo & Nhắc nhở', 'Tình hình ổn định', [
      el('p', '', 'Hiện chưa có cảnh báo khẩn cấp nào.'),
      (() => {
        const b = el('button', 'btn btn-seal', 'Đóng');
        b.type = 'button';
        b.addEventListener('click', closeModal);
        return b;
      })()
    ]);
    return;
  }

  const nodes = alerts.map((a) => {
    const row = el('div', `advice-bar${a.level === 'Info' ? '' : ' is-warn'}`);
    row.style.justifyContent = 'space-between';
    row.append(el('span', '', a.message));
    if (state.hud?.session && a.message.includes('dở dang')) {
      const resume = el('button', 'btn btn-sm btn-seal', 'Tiếp tục');
      resume.type = 'button';
      resume.addEventListener('click', () => {
        showInteractiveModal(state.hud.session, a.screenId || 'self.cultivation');
      });
      row.appendChild(resume);
    } else if (a.screenId) {
      const go = el('button', 'btn btn-sm', 'Mở');
      go.type = 'button';
      go.addEventListener('click', () => {
        closeModal();
        openScreen(a.screenId);
      });
      row.appendChild(go);
    }
    return row;
  });
  showModal('Cảnh báo & Nhắc nhở', `${alerts.length} mục cần chú ý`, nodes);
}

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
        const exported = await Api.exportSave(s.campaignId);
        downloadJsonFile(exported.filename, exported.json);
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
    mapCanvas.render(mapScene);
    mapCanvas.showHome();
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
      const text = await file.text();
      const imported = await Api.importSave(text);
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

  document.getElementById('btn-stroll').addEventListener('click', triggerStroll);
  document.getElementById('btn-quick-cult')?.addEventListener('click', () => openScreen('self.cultivation'));
  dom.btnResumeSession?.addEventListener('click', () => {
    if (state.hud?.session) showInteractiveModal(state.hud.session);
  });
  document.getElementById('btn-quick-market').addEventListener('click', () => openScreen('trade.bazaar'));
  document.getElementById('btn-rest').addEventListener('click', restDay);
  document.getElementById('btn-advance-1').addEventListener('click', () => advanceTime(1));
  document.getElementById('btn-advance-7').addEventListener('click', () => advanceTime(7));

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
      triggerStroll();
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
      mapCanvas.render(mapScene);
      mapCanvas.showHome();
    } else {
      await loadTitleScreen();
      setGameChromeVisible(false);
    }
  } catch (err) {
    await loadTitleScreen();
    dom.titleError.textContent = err.message;
    dom.titleError.classList.remove('hidden');
  }
}

boot();
