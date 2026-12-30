import { debounce } from '@kzxl/zerojs/async';
import { formatInt } from '@kzxl/zerojs/text';
import { Api } from './api.js';
import { el } from './dom-utils.js';
import { MapCanvas } from './map-canvas.js';
import { ScreenRenderer } from './screen-renderer.js';

const THEME_KEY = 'simt.web.theme';

const DOCK_ICONS = {
  'group.self': '<path d="M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/><path d="M5 20c0-3.5 3.1-6 7-6s7 2.5 7 6"/>',
  'group.trade': '<path d="M3 8h18l-1.5-4h-15z"/><path d="M5 8v12h14V8"/><path d="M9 13h6"/>',
  'group.social': '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3 2.5-5 6-5s6 2 6 5"/><path d="M15 20c0-2 1.2-3.5 3-4"/>',
  'group.adventure': '<path d="M14.5 4l5.5 5.5-9.5 9.5H5v-5.5z"/><path d="M13 5.5l5.5 5.5"/>',
  'group.world': '<path d="M3 20h18M5 20V10M9 20V10M15 20V10M19 20V10M2 10l10-6 10 6"/>'
};

const debouncedSearch = debounce((val) => screenRenderer.setQuery(val), 120);

const state = {
  hud: null,
  scenarios: [],
  selectedScenario: '184',
  selectedGender: 'male',
  activeGroupId: null,
  activeScreenId: null,
  mapDirty: false,
  busy: false
};

const dom = {
  titleScreen: document.getElementById('title-screen'),
  savesSection: document.getElementById('saves-section'),
  savesList: document.getElementById('saves-list'),
  scenarioGrid: document.getElementById('scenario-grid'),
  genderToggle: document.getElementById('gender-toggle'),
  playerNameInput: document.getElementById('input-player-name'),
  startNewBtn: document.getElementById('btn-start-new'),
  titleError: document.getElementById('title-error'),
  titleThemeBtn: document.getElementById('btn-title-theme'),
  importSaveBtn: document.getElementById('btn-import-save'),
  importSaveInput: document.getElementById('input-import-save'),
  exportSaveBtn: document.getElementById('btn-export-save'),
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
  barExp: document.getElementById('bar-exp'),
  valExp: document.getElementById('val-exp'),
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
  themeLabel: document.getElementById('theme-label'),

  drawerBackdrop: document.getElementById('drawer-backdrop'),
  drawerTitle: document.getElementById('drawer-title'),
  drawerStatus: document.getElementById('drawer-status'),
  drawerSubtabs: document.getElementById('drawer-subtabs'),
  drawerSearch: document.getElementById('drawer-search'),
  drawerFilterChips: document.getElementById('drawer-filter-chips'),
  drawerBody: document.getElementById('drawer-body'),
  appraisalBar: document.getElementById('appraisal-bar'),
  btnModeVisual: document.getElementById('btn-mode-visual'),
  btnModeTable: document.getElementById('btn-mode-table'),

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
  }
});

function toast(message, kind = 'ok') {
  const node = el('div', `toast${kind === 'error' ? ' is-error' : kind === 'warn' ? ' is-warn' : ''}`, message);
  dom.toastStack.appendChild(node);
  window.setTimeout(() => node.remove(), 4200);
}

function applyTheme(theme) {
  const next = theme === 'lacquer' ? 'lacquer' : 'paper';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, next); } catch { /* ignore */ }
  dom.themeLabel.textContent = next === 'paper' ? 'Sơn mài' : 'Tuyên chỉ';
  dom.titleThemeBtn.textContent = next === 'paper' ? 'Sơn mài tối' : 'Tuyên chỉ sáng';
  mapCanvas.refreshTheme();
}

function toggleTheme() {
  applyTheme(document.documentElement.dataset.theme === 'paper' ? 'lacquer' : 'paper');
}

function setGameChromeVisible(visible) {
  dom.hudOverlay.classList[visible ? 'remove' : 'add']('hidden');
  dom.titleScreen.classList[visible ? 'add' : 'remove']('hidden');
}

function updateHud(hud) {
  state.hud = hud;
  if (dom.btnResumeSession) dom.btnResumeSession.classList.toggle('hidden', !Boolean(hud?.session));
  if (dom.hudLifespan && hud?.lifespan) {
    dom.hudLifespan.textContent = `${hud.lifespan.ageYears}/${hud.lifespan.maxYears}n · Đ${hud.lifespan.generation}`;
    dom.hudLifespan.closest('.hud-stat')?.classList.toggle('is-warn', hud.lifespan.remainingYears <= 15);
  }
  if (!hud || !hud.hasActiveSave) {
    setGameChromeVisible(false);
    return;
  }

  setGameChromeVisible(true);
  dom.hudYear.textContent = String(hud.year);
  dom.hudMonth.textContent = `Tháng ${hud.month} · Ngày ${hud.day}`;
  dom.hudPlayerName.textContent = hud.playerName;
  dom.hudRepTitle.textContent = hud.reputationTitle;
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
  dom.barFatigue.className = `vital-fill${hud.fatigue >= 70 ? ' is-danger' : ' is-warn'}`;
  dom.valFatigue.textContent = `${hud.fatigue}%`;

  if (hud.cultivation && dom.barExp && dom.valExp) {
    const exp = hud.cultivation.cultivationExp ?? 0;
    const maxExp = Math.max(1, hud.cultivation.nextTierExp ?? 100);
    dom.barExp.style.transform = `scaleX(${Math.max(0, Math.min(1, exp / maxExp))})`;
    dom.valExp.textContent = `${exp}/${maxExp}`;
    if (dom.btnQuickCult) {
      dom.btnQuickCult.textContent = hud.cultivation.canBreakthrough ? 'Đột phá!' : 'Tu luyện';
      dom.btnQuickCult.classList.toggle('btn-seal', Boolean(hud.cultivation.canBreakthrough));
      dom.btnQuickCult.classList.toggle('btn-ghost', !hud.cultivation.canBreakthrough);
    }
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

  dom.hudCash.textContent = `${formatInt(Math.round(Number(hud.liquidCash) || 0))} quan`;
  dom.hudSafe.textContent = formatInt(Math.round(Number(hud.safeCash) || 0));
  dom.hudFame.textContent = formatInt(Math.round(Number(hud.fame) || 0));
  dom.alertCount.textContent = String((hud.alerts || []).length);

  if (dom.worldFeedTicker) {
    const topFeed = Array.isArray(hud.worldFeed) && hud.worldFeed.length > 0 ? hud.worldFeed[0] : null;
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

async function openScreen(screenId, { filterChip = 'all' } = {}) {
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
  dom.drawerStatus.textContent = '';
  dom.drawerSearch.value = '';
  screenRenderer.query = '';
  screenRenderer.activeChip = filterChip || 'all';
  screenRenderer.setLoading();

  try {
    const screen = await Api.getScreen(screenId);
    dom.drawerTitle.textContent = screen.title;
    dom.drawerStatus.textContent = screen.statusLine || '';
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
      dom.drawerStatus.textContent = res.screen.statusLine || '';
      screenRenderer.render(res.screen, { keepSelection: true });
    }

    if (res.session) {
      showInteractiveModal(res.session, screenId);
    } else if (res.completedSession) {
      showCompletedSessionModal(res.completedSession);
    }

    toast(res.message || (res.ok ? 'Hoàn tất.' : 'Không thể thực hiện.'), res.ok ? 'ok' : 'error');
    if (res.report && res.daysAdvanced > 0) {
      const sign = res.report.net >= 0 ? '+' : '';
      toast(`Thu chi ${res.report.days} ngày: ${sign}${formatInt(Math.round(Number(res.report.net) || 0))} quan`, res.report.net < 0 ? 'warn' : 'ok');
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
      dom.drawerStatus.textContent = screen.statusLine || '';
      screenRenderer.render(screen, { keepSelection: true });
    }
    const netText = res.report
      ? ` · Ròng ${res.report.net >= 0 ? '+' : ''}${formatInt(Math.round(Number(res.report.net) || 0))} quan`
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
      dom.drawerStatus.textContent = screen.statusLine || '';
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

function closeModal() {
  dom.modalBackdrop.classList.add('hidden');
  if (dom.modalCard) delete dom.modalCard.dataset.sessionKind;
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
          dom.drawerStatus.textContent = res.screen.statusLine || '';
          screenRenderer.render(res.screen, { keepSelection: true });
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
  const feed = renderVkttFeed(outcome.beats, []);
  if (feed) nodes.push(feed);
  else nodes.push(el('p', '', outcome.narrative));
  if (outcome.rewardSummary) {
    nodes.push(el('div', 'advice-bar', outcome.rewardSummary));
  }

  if (outcome.requiresChoice && outcome.merchantOffers?.length) {
    for (const offer of outcome.merchantOffers) {
      const btn = el('button', 'btn btn-seal', `Mua ${offer.itemName} (${formatInt(Math.round(Number(offer.unitPrice) || 0))} quan)`);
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

function showAlertsModal() {
  const alerts = state.hud?.alerts || [];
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
    const [scenarios, saves] = await Promise.all([Api.getScenarios(), Api.listSaves()]);
    state.scenarios = scenarios;
    renderScenarios(scenarios);
    renderSaves(saves);
  } catch (err) {
    dom.titleError.textContent = err.message;
    dom.titleError.classList.remove('hidden');
  }
}

function renderScenarios(scenarios) {
  dom.scenarioGrid.innerHTML = '';
  for (const s of scenarios) {
    const card = el('button', `scenario-card${state.selectedScenario === s.code ? ' is-selected' : ''}`);
    card.type = 'button';
    card.append(
      el('div', 'scenario-year', String(s.year)),
      el('div', 'scenario-title', s.name),
      el('div', 'scenario-desc', s.description)
    );
    const chips = el('div', 'faction-chips');
    for (const f of s.factions || []) {
      const chip = el('span', 'faction-chip');
      const dot = el('span', 'city-dot');
      dot.style.backgroundColor = f.color;
      chip.append(dot, el('span', '', f.name));
      chips.appendChild(chip);
    }
    card.append(chips, el('div', 'tile-sub', `Khởi hành gợi ý: ${s.suggestedCityName}`));
    card.addEventListener('click', () => {
      state.selectedScenario = s.code;
      renderScenarios(state.scenarios);
    });
    dom.scenarioGrid.appendChild(card);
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
      el('div', 'tile-sub', `${s.gender === 'female' ? 'Tiên Tử' : 'Đạo Hữu'} · ${s.realmNameVi || 'Phàm Nhân'} · Đời ${s.generation || 1} · ${formatInt(Math.round(Number(s.liquidCash) || 0))} quan · ${s.gameDate || ''}${s.startCityNameVi ? ` · ${s.startCityNameVi}` : ''}`)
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
    mapCanvas.fitView();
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
  document.getElementById('btn-theme').addEventListener('click', toggleTheme);
  dom.titleThemeBtn.addEventListener('click', toggleTheme);
  if (dom.localModeBadge) {
    dom.localModeBadge.textContent = Api.mode === 'server'
      ? 'Server Mode · /api/*'
      : 'Local-First · Lưu trên máy';
  }
  dom.exportSaveBtn?.addEventListener('click', async () => {
    try {
      const exported = await Api.exportSave(state.hud?.campaignId || null);
      downloadJsonFile(exported.filename, exported.json);
      toast(`Đã tải bản lưu ${exported.filename}`);
    } catch (err) {
      toast(err.message, 'error');
    }
  });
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
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  dom.worldFeedTicker?.addEventListener('click', () => openScreen('world.chronicle'));
  document.getElementById('btn-alerts').addEventListener('click', showAlertsModal);
  document.getElementById('btn-saves').addEventListener('click', async () => {
    closeDrawer();
    await loadTitleScreen();
    setGameChromeVisible(false);
  });

  document.getElementById('btn-zoom-in').addEventListener('click', () => mapCanvas.zoomBy(1.22));
  document.getElementById('btn-zoom-out').addEventListener('click', () => mapCanvas.zoomBy(1 / 1.22));
  document.getElementById('btn-zoom-reset').addEventListener('click', () => mapCanvas.fitView());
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
  });
  document.getElementById('btn-toggle-routes')?.addEventListener('click', (e) => {
    const active = mapCanvas.toggleRoutes();
    e.currentTarget.classList.toggle('is-active', active);
  });
  document.getElementById('btn-toggle-fog')?.addEventListener('click', (e) => {
    const active = mapCanvas.toggleFog();
    e.currentTarget.classList.toggle('is-active', active);
  });
  dom.btnToggleHeroCard?.addEventListener('click', () => {
    const collapsed = dom.topHud?.classList.toggle('is-collapsed');
    if (dom.btnToggleHeroCard) dom.btnToggleHeroCard.textContent = collapsed ? '▸' : '▾';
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
    if (persist) {
      try { localStorage.setItem('simt.web.hintDismissed', hidden ? '1' : '0'); } catch { /* ignore */ }
    }
  };
  try {
    if (localStorage.getItem('simt.web.hintDismissed') === '1') setHintHidden(true, false);
  } catch { /* ignore */ }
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
  });
  document.getElementById('btn-map-home').addEventListener('click', () => {
    closeDrawer();
    mapCanvas.fitView();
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
  dom.btnModeVisual.addEventListener('click', () => {
    dom.btnModeVisual.classList.add('is-active');
    dom.btnModeTable.classList.remove('is-active');
    screenRenderer.setViewMode('visual');
  });
  dom.btnModeTable.addEventListener('click', () => {
    dom.btnModeTable.classList.add('is-active');
    dom.btnModeVisual.classList.remove('is-active');
    screenRenderer.setViewMode('table');
  });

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
    enterCampaign(() => Api.createSave(dom.playerNameInput.value.trim(), state.selectedScenario, state.selectedGender))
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
    } else if (/^[1-5]$/.test(e.key)) {
      const idx = parseInt(e.key, 10) - 1;
      const group = (state.hud.navGroups || [])[idx];
      if (!group) return;
      openGroup(group);
    }
  });
}

async function boot() {
  let savedTheme = 'paper';
  try { savedTheme = localStorage.getItem(THEME_KEY) || 'paper'; } catch { /* ignore */ }
  applyTheme(savedTheme);
  bindUi();

  try {
    const hud = await Api.getState();
    if (hud?.hasActiveSave) {
      updateHud(hud);
      const mapScene = await Api.getMap();
      mapCanvas.render(mapScene);
      mapCanvas.fitView();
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
