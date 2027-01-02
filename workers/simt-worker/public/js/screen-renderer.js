import { stripDiacritics } from '@kzxl/zerojs/text';
import { createSearchIndex } from '@kzxl/zerojs/search';
import { bustPortrait, creatureArt, el, isCompactLayout, leaderRow, portrait } from './dom-utils.js';
import { siteUrl } from './site-url.js';
import { renderQiCircuitPanel } from './qi-circuit-panel.js';
import { renderDaoPassivesPanel } from './dao-passives-panel.js';
import { previewEnabled } from './settings.js';
import { cmdClass, planCommands, plannedCmdClass, progressBar, tagChip, rowFlag, pips, familyTree, splitDetails, attachTip, helpButton, hideTip, renderStatusIcons, skillTagIcon, renderLadder, renderActionChips, renderDestinyWheel, bagIcon, renderBagGrid as renderBagGridImpl, renderRowsSection as renderRowsSectionImpl, renderRelationSection as renderRelationSectionImpl, personCard as personCardImpl, renderCardsSection as renderCardsSectionImpl, renderPlannedCardActions as renderPlannedCardActionsImpl, sectionHeading, craftEmblem } from './screen-sections.js';
import { t } from '../engine/core/i18n.js';
import { renderWeaponChronicleCard } from './weapon-chronicle-card.js';
import { renderCraftsRpgHeader, renderCraftsRpgSection } from './crafts-rpg-panel.js';
import { renderRealmGateDeck } from './realm-gate-deck.js';
import { renderAbodeDioramaSection } from './abode-diorama.js';
import { renderCompanionSanctuary } from './companion-sanctuary-card.js';
import { renderParchmentDossierSection } from './parchment-dossier.js';
import { renderGameUiDeckSection } from './game-ui-decks.js';
import { renderBazaarHeader, renderBazaarSellStrip, renderBazaarBuyGrid } from './bazaar-shelf.js';

function renderPoEBuildStrip(summary) {
  if (!summary?.hasAny || !Array.isArray(summary.chips) || summary.chips.length === 0) return null;
  const strip = el('div', 'poe-build-strip');
  for (const chip of summary.chips) {
    const item = el('span', `poe-build-chip is-${chip.tone || 'info'}`);
    const img = document.createElement('img');
    img.className = 'mod-emblem'; img.width = 16; img.height = 16; img.loading = 'lazy'; img.decoding = 'async'; img.alt = '';
    img.src = siteUrl('assets/icons/mods/' + chip.iconCode + '.webp');
    item.append(img, document.createTextNode(String(chip.labelVi || '')));
    strip.appendChild(item);
  }
  return strip;
}

const commandListForCrafts = (row) => (Array.isArray(row?.commands) ? row.commands : []).some((cmd) => /^(workshop:(upgrade|craft|study)|alchemy:(brew|study))/.test(String(cmd?.id || '')));

/** Localized label with a Vietnamese fallback while the key is absent from the catalogs. */
function tr(key, fallback, params) {
  const text = t(key, params);
  return text === key ? fallback : text;
}

/** Inscription needs a tempered piece, a master seal, or fame >= 30 (same gate as the engine). */
export function canInscribeSlot(slot) {
  const p = slot?.provenance;
  if (!slot?.equipped || !p) return false;
  return Number(slot.grade ?? 0) >= 1 || Boolean(p.masterSeal) || Number(p.fameScore ?? 0) >= 30;
}

/** Legend tier from the record when present, else from fame (30 / 60 / 100 thresholds). */
function provenanceLegendTier(p) {
  if (p?.legendTier != null && Number.isFinite(Number(p.legendTier))) return Number(p.legendTier);
  const fame = Number(p?.fameScore ?? 0);
  return fame >= 100 ? 3 : fame >= 60 ? 2 : fame >= 30 ? 1 : 0;
}

/** Screen commands follow the open chip when they carry tags; untagged commands stay on every chip. */
export function commandsForChip(commands, chip) {
  const list = Array.isArray(commands) ? commands : [];
  if (!chip || chip === 'all') return list;
  return list.filter((cmd) => {
    const tags = Array.isArray(cmd?.tags) ? cmd.tags : [];
    return tags.length === 0 || tags.includes(chip);
  });
}

/** Hide the drawer search once a list is short enough to scan without it. */
export const DRAWER_SEARCH_ROW_LIMIT = 8;

/** Compact metric strips keep the first two boxes unless a screen opts out. */
export function visibleMetrics(screen) {
  const metrics = Array.isArray(screen?.metrics) ? screen.metrics : [];
  if (screen?.metricsCompact === false) return metrics;
  return metrics.slice(0, 2);
}

export function shouldHideDrawerSearch(rowCount, query = '') {
  return Number(rowCount) < DRAWER_SEARCH_ROW_LIMIT && !String(query || '').trim();
}

const SKILL_ROLE_TIPS = {
  single: 'screenUi.skillRole.single',
  cleave: 'screenUi.skillRole.cleave',
  aoe: 'screenUi.skillRole.aoe',
  support: 'screenUi.skillRole.support',
  none: 'screenUi.skillRole.none',
};

/** A skill's seal: its glyph, bordered by grade and tinted by element. Hover or tap for the full sheet. */
function skillEmblem(sk) {
  const btn = el('button', 'skill-emblem');
  btn.type = 'button';
  if (sk.code) {
    const img = document.createElement('img');
    img.alt = '';
    img.width = 44;
    img.height = 44;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', () => {
      btn.replaceChildren();
      btn.textContent = sk.glyph || '掌';
    });
    img.src = siteUrl(`assets/skills/${encodeURIComponent(sk.code)}.webp`);
    btn.appendChild(img);
  } else {
    btn.textContent = sk.glyph || '掌';
  }
  btn.dataset.element = sk.element || 'hư';
  btn.dataset.grade = sk.grade || 'pham';
  btn.setAttribute('aria-label', `${sk.nameVi}, ${sk.gradeVi || t('screenUi.basicGrade')}`);
  const elements = [sk.elementLabelVi, sk.secondaryElementLabelVi].filter(Boolean).join('/');
  return attachTip(btn, [
    [sk.gradeVi, sk.roleLabelVi, elements && t('screenUi.elementPrefix', { name: elements })].filter(Boolean).join(' · '),
    sk.descVi,
    sk.effectSummaryVi,
    sk.teacherNameVi && t('screenUi.learnedFrom', { name: sk.teacherNameVi }),
  ].filter(Boolean), sk.nameVi);
}

/** The row of tag icons under a skill's name: lead mark, awakened intent, role, element(s). */
function skillTagRow(sk) {
  const row = el('div', 'skill-tag-row');
  if (sk.isPinned) row.appendChild(skillTagIcon('lead', t('screenUi.leadSkill'), [t('screenUi.leadSkillTip')], 'is-lead'));
  if (sk.evolution) row.appendChild(skillTagIcon(`evo-${sk.evolution.code}`, sk.evolution.nameVi, [sk.evolution.descVi], 'is-evolution'));
  row.appendChild(skillTagIcon(`role-${sk.targeting || 'single'}`, sk.roleLabelVi || t('screenUi.skillDefault'), [SKILL_ROLE_TIPS[sk.targeting] ? t(SKILL_ROLE_TIPS[sk.targeting]) : ''].filter(Boolean), `is-role-${sk.targeting || 'single'}`));
  for (const [element, label] of [[sk.element, sk.elementLabelVi], [sk.secondaryElement, sk.secondaryElementLabelVi]]) {
    if (!element) continue;
    const icon = skillTagIcon(`el-${element}`, t('screenUi.elementPrefix', { name: label || element }));
    icon.dataset.element = element;
    row.appendChild(icon);
  }
  return row;
}

/** Optional command fields: isMain (the one recommended action), group (label it is filed under, behind "Việc khác"). */
export class ScreenRenderer {
  constructor({ bodyEl, appraisalEl, filterChipsEl, onCommand, onPreview, onRetry, onClearFilter, onFocusCity, onFocusRealm, onFocusGate, onFocusWildLair, onOpenScreen, onOpenPerson }) {
    this.bodyEl = bodyEl;
    this.appraisalEl = appraisalEl;
    this.filterChipsEl = filterChipsEl;
    this.onCommand = onCommand;
    this.onPreview = onPreview;
    this.onRetry = onRetry;
    this.onClearFilter = onClearFilter;
    this.onFocusCity = onFocusCity;
    this.onFocusRealm = onFocusRealm;
    this.onFocusGate = onFocusGate;
    this.onFocusWildLair = onFocusWildLair;
    this.onOpenScreen = onOpenScreen;
    this.onOpenPerson = onOpenPerson;

    this.screen = null;
    this.query = '';
    this.activeChip = 'all';
    this.counter = 'buy';
    this.selectedRow = null;
    this.selectedSectionIdx = 0;
    this.selectedRowIdx = 0;
    this.qty = 1;
    this.previewSeq = 0;
    this.rowHaystackCache = new WeakMap();
    this.rowSearchCache = new WeakMap();
    this.openDisclosures = new Map(); // key -> whether the player left it open
    this.groupBy = null;
    this.openSlotKey = null; // equipment slot whose details are open
    this.artsTab = 'skills';
  }

  setLoading() {
    this.appraisalEl.classList.add('hidden');
    this.bodyEl.replaceChildren();
    for (let i = 0; i < 4; i++) {
      this.bodyEl.appendChild(el('div', 'skeleton-row'));
    }
    this.syncDrawerSearchChrome(0);
  }

  setError(message) {
    this.appraisalEl.classList.add('hidden');
    this.bodyEl.replaceChildren();
    this.syncDrawerSearchChrome(0);
    const panel = el('div', 'state-panel');
    panel.append(
      el('strong', '', t('screenUi.loadErrorHeading')),
      el('p', '', message || t('screenUi.unexpectedError'))
    );
    const retry = el('button', 'btn btn-seal btn-sm', t('screenUi.retry'));
    retry.type = 'button';
    retry.addEventListener('click', () => this.onRetry?.());
    panel.appendChild(retry);
    this.bodyEl.appendChild(panel);
  }

  setQuery(query) {
    this.query = stripDiacritics(query || '').trim().toLowerCase();
    if (this.screen) this.render(this.screen, { keepSelection: true });
  }

  setFilterChip(chipKey) {
    this.activeChip = chipKey || 'all';
    if (this.screen) this.render(this.screen, { keepSelection: false });
  }

  renderFilterChips(chips) {
    if (!this.filterChipsEl) return;
    this.filterChipsEl.setAttribute?.('role', 'tablist');
    if (!chips || chips.length === 0) {
      this.filterChipsEl.classList.add('hidden');
      this.filterChipsEl.replaceChildren();
      return;
    }
    this.filterChipsEl.classList.remove('hidden');
    this.filterChipsEl.replaceChildren();
    if (!chips.some((c) => c.key === this.activeChip)) {
      const fallback = this.screen?.defaultChip;
      this.activeChip = fallback && chips.some((c) => c.key === fallback) ? fallback : (chips[0]?.key || 'all');
    }
    // Chips that carry a count disappear at 0; a lone "all" chip filters nothing.
    const shown = chips.filter((c) => c.count !== 0 || c.key === this.activeChip);
    if (shown.length < 2) this.filterChipsEl.classList.add('hidden');
    for (const chip of shown) {
      const btn = el('button', `filter-chip${this.activeChip === chip.key ? ' is-active' : ''}`, chip.label);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(this.activeChip === chip.key));
      if (chip.count != null && !/\(\d+(?:\/\d+)?\)$/.test(String(chip.label || ''))) {
        btn.appendChild(el('span', 'filter-chip-count tabular', String(chip.count)));
      }
      btn.addEventListener('click', () => this.setFilterChip(chip.key));
      this.filterChipsEl.appendChild(btn);
    }
  }

  /** Native <details> that keeps the player's choice when the same screen renders again. */
  disclosure(key, label, className = 'more', { isOpen = false, isForced = false } = {}) {
    const node = el('details', className);
    const summary = el('summary');
    summary.append(label);
    node.appendChild(summary);
    node.open = isForced || (this.openDisclosures.get(key) ?? isOpen);
    if (!isForced) node.addEventListener('toggle', () => this.openDisclosures.set(key, node.open));
    return node;
  }

  /** Hide search chrome on short lists so the first screen stays on the rows. */
  syncDrawerSearchChrome(rowCount) {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const search = document.getElementById('drawer-search');
    if (!search) return;
    const hide = shouldHideDrawerSearch(rowCount, this.query);
    search.classList.toggle('hidden', hide);
    search.hidden = hide;
    const toolbar = search.closest?.('.drawer-toolbar') || document.querySelector?.('.drawer-toolbar');
    const toolbarLeft = toolbar?.querySelector?.('.toolbar-left') || document.querySelector?.('.toolbar-left');
    const chipsVisible = Boolean(this.filterChipsEl && !this.filterChipsEl.classList.contains('hidden') && this.filterChipsEl.childElementCount > 0);
    const hideToolbar = hide && !chipsVisible;
    if (toolbar) {
      toolbar.classList.toggle('hidden', hideToolbar);
      toolbar.hidden = hideToolbar;
    }
    if (toolbarLeft && hide && !chipsVisible) toolbarLeft.classList.add('hidden');
    else toolbarLeft?.classList.remove('hidden');
  }

  /** First side task stays open; later trade tasks share one disclosure and open one at a time. */
  placeTradeSideSections(tradeSide, sideBlocks, isFiltering, keepSelection) {
    if (!tradeSide || sideBlocks.length === 0) return;
    const [first, ...rest] = sideBlocks;
    tradeSide.appendChild(first.block);
    if (rest.length === 0) return;

    const selectedRest = keepSelection && rest.some((item) => item.sIdx === this.selectedSectionIdx);
    const more = this.disclosure('trade-side-more', t('screenUi.otherTasks', { n: rest.length }), 'more', {
      isOpen: selectedRest,
      isForced: isFiltering
    });
    const panes = [];
    for (const item of rest) {
      const heading = item.sec.heading || t('screenUi.otherTasksLabel');
      const paneKey = `trade-side:${item.sIdx}`;
      const pane = this.disclosure(paneKey, heading, 'more', {
        isOpen: keepSelection && item.sIdx === this.selectedSectionIdx,
        isForced: isFiltering
      });
      pane.dataset.disclosureKey = paneKey;
      const innerHeading = item.block.querySelector?.('.section-heading');
      if (innerHeading) innerHeading.classList.add('hidden');
      pane.appendChild(item.block);
      more.appendChild(pane);
      panes.push(pane);
    }
    if (!isFiltering) {
      for (const pane of panes) {
        pane.addEventListener('toggle', () => {
          if (!pane.open) return;
          for (const other of panes) {
            if (other !== pane && other.open) {
              other.open = false;
              this.openDisclosures.set(other.dataset.disclosureKey, false);
            }
          }
        });
      }
      const openPane = panes.find((pane) => pane.open);
      if (openPane) {
        for (const pane of panes) {
          if (pane !== openPane) pane.open = false;
        }
      }
    }
    tradeSide.appendChild(more);
  }

  /** 'tap' = a row opens the detail panel (default), 'none' = cards hold everything. */
  get detailMode() {
    return this.screen?.detailMode || 'tap';
  }

  createLocateBtn(row) {
    if (!row || (!row.focusGateId && !row.focusWildLairId && !row.focusRealmCode && !row.focusCityId)) return null;
    const btn = el('button', 'btn btn-ghost btn-sm btn-locate', t('screenUi.locate'));
    btn.type = 'button';
    btn.title = row.focusGateId
      ? t('screenUi.locateGateTip')
      : row.focusWildLairId
        ? t('screenUi.locateLairTip')
        : row.focusRealmCode
          ? 'Bay tới huyền cảnh trên bản đồ'
          : 'Bay tới thành trì trên bản đồ';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (row.focusGateId) this.onFocusGate?.(row.focusGateId);
      else if (row.focusWildLairId) this.onFocusWildLair?.(row.focusWildLairId);
      else if (row.focusRealmCode) this.onFocusRealm?.(row.focusRealmCode);
      else if (row.focusCityId) this.onFocusCity?.(row.focusCityId);
    });
    return btn;
  }

  render(screen, { keepSelection = false } = {}) {
    const scrollTop = keepSelection ? this.bodyEl.scrollTop : 0;
    this.screen = screen;
    this.bodyEl.classList.toggle('is-rpg-crafts', screen?.screenId === 'trade.crafts');
    this.bodyEl.replaceChildren();

    if (!keepSelection) {
      this.artsTab = 'skills';
      this.selectedSectionIdx = 0;
      this.selectedRowIdx = screen?.layout === 'dao-than' ? -1 : 0;
      this.selectedRow = null;
      this.qty = 1;
      this.openDisclosures.clear();
      this.openSlotKey = null;
    }

    if (!screen) {
      this.renderFilterChips([]);
      this.appraisalEl.classList.add('hidden');
      this.syncDrawerSearchChrome(0);
      return;
    }

    this.renderFilterChips(screen.filterChips || []);

    if (screen.screenId === 'self.cultivation' && screen.heartDemon) {
      const demon = screen.heartDemon;
      const bonus = demon.daoHeartBonus || {};
      const card = el('section', 'heart-demon-card');
      card.append(el('h3', '', 'Tâm Ma Hóa Thân'), el('p', '', `Tâm Ma căng thẳng: ${demon.tension ?? 0}/100 · Đã trảm: ${demon.heartDemonsSlain ?? 0}`));
      card.appendChild(el('p', '', `Đạo Tâm Kiên Cố: +${bonus.allResPct ?? 0}% kháng · +${bonus.bonusMasteryXp ?? 0} XP kỹ năng`));
      const mirrored = Array.isArray(demon.mirroredSkills) ? demon.mirroredSkills : [];
      card.appendChild(el('p', '', mirrored.length ? `Kỹ năng phản chiếu: ${mirrored.map((skill) => skill.nameVi || skill).join(' · ')}` : 'Chưa có kỹ năng phản chiếu'));
      const challenge = el('button', 'btn btn-sm btn-seal', 'Trảm Tâm Ma');
      challenge.type = 'button';
      challenge.addEventListener('click', () => this.triggerCommand({ id: 'heart_demon:challenge' }));
      card.appendChild(challenge);
      this.bodyEl.appendChild(card);
    }
    if (screen.screenId === 'world.realms' && screen.endlessTower) {
      const tower = screen.endlessTower;
      const card = el('section', 'tower-deck-card');
      card.appendChild(el('h3', '', 'Vô Tận Thông Thiên Tháp'));
      const stats = el('div', 'tower-stats-grid');
      const pendingLabel = `${tower.pendingCash ?? 0} LT · ${tower.pendingEssence ?? 0} TH`;
      for (const [label, value] of [['Tầng', tower.floor ?? 1], ['Kỷ lục', Math.max(Number(tower.bestFloor) || 0, Number(tower.legacyBestFloor) || 0)], ['Dị biến', tower.modCount ?? 0], ['Thưởng chờ', pendingLabel]]) stats.appendChild(el('div', '', `${label}: ${value}`));
      card.appendChild(stats);
      const actions = el('div', 'tower-actions');
      const wager = el('button', 'btn btn-sm btn-ghost', `Cược Tầng: ${tower.wager ? 'Bật' : 'Tắt'}`);
      wager.type = 'button'; wager.setAttribute('aria-pressed', String(Boolean(tower.wager)));
      wager.addEventListener('click', () => this.triggerCommand({ id: 'tower:wager' }));
      const challenge = el('button', 'btn btn-sm btn-seal', 'Khiêu Chiến');
      challenge.type = 'button'; challenge.addEventListener('click', () => this.triggerCommand({ id: 'tower:challenge' }));
      actions.append(wager, challenge);
      if (Number(tower.pendingCash) > 0 || Number(tower.pendingEssence) > 0 || Number(tower.floor) > 1) {
        const claim = el('button', 'btn btn-sm btn-ghost', 'Nhận Thưởng');
        claim.type = 'button'; claim.addEventListener('click', () => this.triggerCommand({ id: 'tower:claim' }));
        actions.appendChild(claim);
      }
      card.appendChild(actions);
      this.bodyEl.appendChild(card);
    }

    if (!screen.isUnlocked) {
      const warn = el('div', 'advice-bar is-warn', `Chưa mở khóa: ${screen.lockCondition}. ${screen.lockAdvice || ''}`);
      this.bodyEl.appendChild(warn);
    }

    if (screen.layout === 'dao-phap') {
      const qiCircuit = el('section', 'qi-circuit-wrap');
      qiCircuit.appendChild(renderQiCircuitPanel(screen.qiCircuit, screen.skills, (cmd) => this.triggerCommand(cmd), (cmd) => this.onPreview(screen.screenId, cmd.id, null)));
      const passivesPanel = renderDaoPassivesPanel(screen.passivesOverview, {
        onCommand: (cmd) => this.triggerCommand(cmd),
        onOpenScreen: (id) => this.onOpenScreen?.(id),
        onFocusCity: (cityId) => this.onFocusCity?.(cityId),
      });
      const tabbar = el('div', 'arts-tabbar');
      tabbar.setAttribute('role', 'tablist');
      const panels = [
        ['skills', 'Tuyệt Kỹ & Công Pháp', el('div', 'arts-tabpanel')],
        ['circuit', 'Chu Thiên Khí Đồ', el('div', 'arts-tabpanel')],
        ['passives', 'Nội Tại & Giám Định', el('div', 'arts-tabpanel')],
      ];
      panels[0][2].append(this.renderDaoSkills(screen.skills), this.renderDaoMethods(screen.methods));
      panels[1][2].appendChild(qiCircuit);
      panels[2][2].appendChild(passivesPanel);
      const activateArtsTab = (key) => {
        this.artsTab = key;
        for (const [panelKey, , panel] of panels) {
          const button = tabbar.querySelector(`[data-arts-tab="${panelKey}"]`);
          const active = panelKey === key;
          button?.setAttribute('aria-selected', String(active));
          button?.classList.toggle('is-active', active);
          panel.classList.toggle('hidden', !active);
        }
      };
      for (const [key, label] of panels) {
        const button = el('button', `arts-tab${this.artsTab === key ? ' is-active' : ''}`, label);
        button.type = 'button';
        button.dataset.artsTab = key;
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-selected', String(this.artsTab === key));
        button.addEventListener('click', () => activateArtsTab(key));
        tabbar.appendChild(button);
      }
      tabbar.addEventListener('keydown', (event) => {
        const buttons = [...tabbar.querySelectorAll('[role="tab"]')];
        const current = buttons.indexOf(document.activeElement);
        let next = current;
        if (event.key === 'ArrowLeft') next = (current + buttons.length - 1) % buttons.length;
        else if (event.key === 'ArrowRight') next = (current + 1) % buttons.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = buttons.length - 1;
        else return;
        event.preventDefault(); buttons[next]?.focus(); buttons[next]?.click();
      });
      activateArtsTab(panels.some(([key]) => key === this.artsTab) ? this.artsTab : 'skills');
      this.bodyEl.appendChild(tabbar);
      for (const [, , panel] of panels) this.bodyEl.appendChild(panel);
      this.appraisalEl.classList.add('hidden');
      this.syncDrawerSearchChrome(0);
      this.bodyEl.scrollTop = scrollTop;
      return;
    }

    const showSheet = screen.layout === 'dao-than' && screen.characterSheet && this.activeChip === 'tu' && !this.query;
    const isRpgCraftsHeader = screen.screenId === 'trade.crafts' && screen.recommendationCollapsible;
    const rpgHeaderScreen = isRpgCraftsHeader ? { ...screen, commands: commandsForChip(screen.commands, this.activeChip).filter((cmd) => !cmd.counter || cmd.counter === this.counter) } : screen;
    const metrics = screen.layout === 'dao-than' && this.activeChip !== 'tu' && !this.query ? [] : visibleMetrics(screen);
    if (isRpgCraftsHeader) {
      this.bodyEl.appendChild(renderCraftsRpgHeader(rpgHeaderScreen, (cmd) => this.triggerCommand(cmd)));
    } else if (metrics.length > 0) {
      const strip = el('div', 'metrics-strip');
      for (const m of metrics) {
        const box = el('div', `metric-box is-${m.tone || 'Neutral'}`);
        box.append(el('div', 'metric-label', m.label), el('div', 'metric-value', m.value));
        if (m.hint) box.appendChild(el('div', 'metric-hint', m.hint));
        const tipLines = Array.isArray(m.tip) ? m.tip.filter(Boolean) : [];
        if (tipLines.length > 0) {
          box.tabIndex = 0;
          box.classList.add('has-tip');
          attachTip(box, tipLines, m.label);
        }
        strip.appendChild(box);
      }
      this.bodyEl.appendChild(strip);
    }

    const isBazaarShelf = screen.screenId === 'trade.bazaar' && screen.layout === 'trade-workspace' && (screen.sections || []).length >= 2;
    if (!isRpgCraftsHeader && !isBazaarShelf && screen.recommendation) {
      const advice = el('div', 'advice-bar', screen.recommendation);
      if (screen.adviceNotes?.length > 0) advice.appendChild(helpButton('chi tiết', screen.adviceNotes));
      this.bodyEl.appendChild(advice);
    }

    if (screen.founding) this.bodyEl.appendChild(this.renderFoundingForm(screen.founding));

    if (screen.layout === 'inventory' && screen.equipment) {
      this.bodyEl.appendChild(this.renderEquipmentFrame(screen.equipment));
    }

    for (const alert of screen.alerts || []) {
      const cls = alert.level === 'Critical' || alert.level === 'Warning' ? 'advice-bar is-warn' : 'advice-bar';
      this.bodyEl.appendChild(el('div', cls, alert.message));
    }

    if (screen.familyTree) this.bodyEl.appendChild(familyTree(screen.familyTree));
    if (screen.companionSanctuary) {
      this.bodyEl.appendChild(renderCompanionSanctuary(screen.companionSanctuary, (cmd) => this.triggerCommand(cmd)));
    }

    const chipCommands = showSheet ? [] : commandsForChip(screen.commands, this.activeChip).filter((cmd) => !cmd.counter || cmd.counter === this.counter);
    if (!isRpgCraftsHeader && chipCommands.length > 0) {
      const bar = el('div', 'global-cmd-bar');
      for (const cmd of chipCommands) {
        const label = cmd.cost ? `${cmd.label} (${cmd.cost})` : cmd.label;
        const btn = el('button', cmdClass(cmd.kind), label);
        btn.type = 'button';
        btn.addEventListener('click', () => this.triggerCommand(cmd));
        bar.appendChild(btn);
      }
      this.bodyEl.appendChild(bar);
    }

    if (screen.screenId === 'world.chronicle' && Array.isArray(screen.storyArcs) && screen.storyArcs.length > 0) {
      const section = el('section', 'story-arcs-section');
      section.appendChild(el('h3', '', 'Kỳ Ngộ Trường Thiên'));
      const grid = el('div', 'story-arcs-grid');
      for (const arc of screen.storyArcs) {
        const card = el('article', 'story-arc-card');
        const heading = el('div', 'story-arc-head');
        heading.appendChild(el('h4', '', arc.titleVi || arc.title || 'Kỳ ngộ'));
        if (arc.factionTagVi || arc.factionVi || arc.faction) {
          heading.appendChild(el('span', 'story-arc-faction', arc.factionTagVi || arc.factionVi || arc.faction));
        }
        card.appendChild(heading);
        const progress = Number(arc.chapterProgress ?? arc.chapter ?? 0);
        card.appendChild(el('p', 'story-arc-progress', `Chương ${progress}/5`));
        if (arc.completed) card.appendChild(el('span', 'story-arc-completed', 'Đã hoàn thành'));
        const promptText = arc.currentPromptVi || arc.promptVi || '';
        if (promptText) card.appendChild(el('p', 'story-arc-prompt', promptText));
        const choices = Array.isArray(arc.choices) ? arc.choices : (Array.isArray(arc.branchChoices) ? arc.branchChoices : []);
        const choiceRow = el('div', 'story-choice-row');
        for (const choice of choices.slice(0, 3)) {
          const branch = String(choice.branch ?? choice.id ?? '');
          if (!branch) continue;
          const button = el('button', 'btn btn-sm btn-ghost', choice.labelVi || choice.titleVi || choice.nameVi || branch);
          button.type = 'button';
          button.disabled = Boolean(arc.completed);
          button.addEventListener('click', () => this.triggerCommand({ id: `story:advance:${arc.id}:${branch}` }));
          choiceRow.append(button, el('span', 'story-choice-hint', choice.hintVi || ''));
        }
        if (choiceRow.childNodes.length > 0) card.appendChild(choiceRow);
        grid.appendChild(card);
      }
      section.appendChild(grid);
      this.bodyEl.appendChild(section);
    }

    if (screen.screenId === 'politics.court' && screen.sectVeinWar) {
      const war = screen.sectVeinWar;
      const section = el('section', 'vein-war-section');
      const head = el('div', 'vein-war-head');
      const titleBlock = el('div', 'vein-war-title');
      titleBlock.appendChild(el('h3', '', 'Tranh Bá Linh Mạch'));
      titleBlock.appendChild(el('p', 'vein-war-summary', `${war.controlledCount ?? 0}/${war.totalVeins ?? 0} linh mạch · +${war.dailyCashYield ?? 0} LT · +${war.dailyQiYield ?? 0} linh khí`));
      head.appendChild(titleBlock);
      const collect = el('button', 'btn btn-sm btn-seal', 'Thu Hoạch Linh Mạch');
      collect.type = 'button';
      collect.disabled = !war.canCollect;
      collect.addEventListener('click', () => this.triggerCommand({ id: 'vein_war:collect' }));
      head.appendChild(collect);
      section.appendChild(head);

      const grid = el('div', 'vein-grid');
      const veins = Array.isArray(war.veins) ? war.veins : [];
      for (const vein of veins) {
        const card = el('article', 'vein-card');
        const name = vein.nameVi || vein.name || 'Linh mạch';
        card.appendChild(el('h4', '', name));
        card.appendChild(el('p', 'vein-card-meta', `Phẩm giai: ${vein.gradeVi || vein.grade || '—'} · Uy hiếp: ${vein.threatVi || (vein.threat ?? 0)}`));
        if (vein.controlled) card.appendChild(el('span', 'vein-controlled-badge', 'Đã khống chế'));
        const deploy = el('button', 'btn btn-sm btn-ghost', vein.controlled ? 'Gia Cố' : 'Điều Quân Tranh Đoạt');
        deploy.type = 'button';
        deploy.addEventListener('click', () => this.triggerCommand({ id: `vein_war:deploy:${vein.id}` }));
        card.appendChild(deploy);
        grid.appendChild(card);
      }
      section.appendChild(grid);
      this.bodyEl.appendChild(section);
    }

    const sections = screen.sections || [];
    if (sections.length === 0) {
      const empty = el('div', 'state-panel');
      empty.append(
        el('strong', '', 'Chưa có dữ liệu'),
        el('p', '', screen.statusLine || 'Mục này hiện chưa phát sinh bản ghi.')
      );
      this.bodyEl.appendChild(empty);
      this.appraisalEl.classList.add('hidden');
      this.syncDrawerSearchChrome(0);
      return;
    }

    // Rows with a key keep the selection even when an action changes their order.
    if (keepSelection && this.selectedRow?.key) {
      const { key } = this.selectedRow;
      this.selectedRowIdx = -1;
      sections.forEach((sec, sIdx) => (sec.rows || []).forEach((row, rIdx) => {
        if (row.key === key) [this.selectedSectionIdx, this.selectedRowIdx] = [sIdx, rIdx];
      }));
    }
    const opensOnTap = this.detailMode === 'none' || isCompactLayout();
    if (opensOnTap && !this.selectedRow) this.selectedRowIdx = -1;

    let renderedRowsCount = 0;
    let totalRowsCount = 0;
    let firstVisibleRow = null;
    let selectionValid = false;
    const isTradeWorkspace = screen.layout === 'trade-workspace' && sections.length >= 2;
    const foldableSections = new Set();
    if (!isTradeWorkspace && !this.query && !showSheet) {
      const visibleSections = sections.filter((sec) => {
        if ((isBazaarShelf && sec.counter) || (!isBazaarShelf && sec.counter && sec.counter !== this.counter)) return false;
        if (showSheet && sec.heading === 'Đạo thân') return false;
        const rows = this.filterRows(sec.rows || []);
        return !(rows.length === 0 && sec.isHiddenWhenEmpty && sec.viewMode !== 'BagGrid');
      });
      if (visibleSections.length >= 4) visibleSections.slice(2).forEach((sec) => {
        if (!['BagGrid', 'StatusIcons', 'ActionChips'].includes(sec.viewMode)) foldableSections.add(sec);
      });
    }
    let tradeGrid = null;
    let tradeMain = null;
    let tradeSide = null;
    const tradeSideBlocks = [];
    if (isTradeWorkspace) {
      tradeGrid = el('div', 'trade-workspace-grid');
      tradeMain = el('div', 'trade-col-main');
      tradeSide = el('div', 'trade-col-side');
      tradeGrid.append(tradeMain, tradeSide);
      this.bodyEl.appendChild(tradeGrid);
      if (isBazaarShelf) {
        tradeMain.appendChild(renderBazaarHeader(screen, {
          onOpenScreen: (id) => this.onOpenScreen?.(id),
          onOpenPerson: (npcId) => this.onOpenPerson?.(npcId),
        }));
        const isFilteringShelf = Boolean(this.query) || this.activeChip !== 'all';
        const sellIdx = sections.findIndex((sec) => sec.counter === 'sell');
        const buyIdx = sections.findIndex((sec) => sec.counter === 'buy');
        const registerShelfEntries = (sIdx, filtered) => {
          filtered.forEach((entry) => {
            if (!firstVisibleRow) firstVisibleRow = { row: entry.row, sIdx, rIdx: entry.origIdx };
            if (sIdx === this.selectedSectionIdx && entry.origIdx === this.selectedRowIdx) {
              this.selectedRow = entry.row;
              selectionValid = true;
            }
          });
        };
        const selectShelfRow = (sIdx, allRows, row) => {
          const origIdx = allRows.indexOf(row);
          if (origIdx < 0) return;
          this.selectedRow = row;
          this.selectedSectionIdx = sIdx;
          this.selectedRowIdx = origIdx;
          this.render(this.screen, { keepSelection: true });
        };
        if (sellIdx >= 0) {
          const sellSec = sections[sellIdx];
          const sellAll = sellSec.rows || [];
          const sellFiltered = this.filterRows(sellAll);
          totalRowsCount += sellAll.length;
          renderedRowsCount += sellFiltered.length;
          registerShelfEntries(sellIdx, sellFiltered);
          tradeMain.appendChild(renderBazaarSellStrip(sellSec, sellFiltered.map((entry) => entry.row), {
            triggerCommand: (cmd, qtyOverride) => this.triggerCommand(cmd, qtyOverride),
            onSelectRow: (row) => selectShelfRow(sellIdx, sellAll, row),
          }));
        }
        if (buyIdx >= 0) {
          const buySec = sections[buyIdx];
          const buyAll = buySec.rows || [];
          const buyFiltered = this.filterRows(buyAll);
          totalRowsCount += buyAll.length;
          renderedRowsCount += buyFiltered.length;
          registerShelfEntries(buyIdx, buyFiltered);
          const buyBlock = el('div', 'section-block');
          if (!buySec.isHeadingHidden) buyBlock.appendChild(sectionHeading(buySec));
          buyBlock.appendChild(renderBazaarBuyGrid(buySec, buyFiltered.map((entry) => entry.row), {
            triggerCommand: (cmd, qtyOverride) => this.triggerCommand(cmd, qtyOverride),
            onSelectRow: (row) => selectShelfRow(buyIdx, buyAll, row),
            selectedKey: this.selectedRow?.key ?? null,
            keepsOpen: isFilteringShelf,
          }));
          tradeMain.appendChild(buyBlock);
        }
      } else {
        if (screen.vendor) tradeMain.appendChild(this.renderVendor(screen.vendor));
        if (sections.some((sec) => sec.counter)) tradeMain.appendChild(this.renderCounterSwitch(sections));
      }
    }
    if (showSheet) this.bodyEl.appendChild(this.renderCharacterSheet(screen.characterSheet));

    sections.forEach((sec, sIdx) => {
      if (isBazaarShelf && sec.counter) return;
      if (!isBazaarShelf && sec.counter && sec.counter !== this.counter) return;
      const allRows = sec.rows || [];
      totalRowsCount += allRows.length;
      if (showSheet && sec.heading === 'Đạo thân') return;
      const filteredRows = this.filterRows(allRows);
      renderedRowsCount += filteredRows.length;
      const isFiltering = Boolean(this.query) || this.activeChip !== 'all';
      const isBagGrid = sec.viewMode === 'BagGrid';
      if (filteredRows.length === 0 && (sec.isHiddenWhenEmpty || isFiltering) && !isBagGrid) return;

      const block = el('div', 'section-block');
      const heading = sec.isHeadingHidden ? null : sectionHeading(sec);
      if (heading) block.appendChild(heading);

      const targetContainer = isTradeWorkspace ? tradeMain : this.bodyEl;
      const placeSection = (node) => {
        if (foldableSections.has(sec) && !isTradeWorkspace) {
          const fold = this.disclosure(`fold:${screen.screenId}:${sIdx}`, '', 'section-fold');
          const summary = fold.querySelector('summary');
          summary?.classList.add('section-fold-summary');
          if (heading) summary?.appendChild(heading);
          if (filteredRows.length > 0) summary?.appendChild(el('span', 'section-fold-count tabular', `(${filteredRows.length})`));
          fold.appendChild(node);
          this.bodyEl.appendChild(fold);
          return;
        }
        if (isTradeWorkspace && !sec.counter) tradeSideBlocks.push({ sec, block: node, sIdx });
        else targetContainer.appendChild(node);
      };

      if (isBagGrid) {
        filteredRows.forEach((entry) => {
          if (!firstVisibleRow) firstVisibleRow = { row: entry.row, sIdx, rIdx: entry.origIdx };
          if (sIdx === this.selectedSectionIdx && entry.origIdx === this.selectedRowIdx) {
            this.selectedRow = entry.row;
            selectionValid = true;
          }
        });
        block.appendChild(this.renderBagGrid(sec, filteredRows, sIdx, isFiltering));
        placeSection(block);
        return;
      }

      if ((sec.viewMode === 'StatusIcons' || sec.viewMode === 'ActionChips') && filteredRows.length > 0) {
        block.appendChild(sec.viewMode === 'StatusIcons' ? renderStatusIcons(filteredRows) : renderActionChips.call(this, filteredRows));
        placeSection(block);
        return;
      }

      if (filteredRows.length === 0) {
        block.appendChild(el('p', 'section-note', sec.emptyText || 'Danh sách hiện đang trống.'));
        placeSection(block);
        return;
      }

      filteredRows.forEach((entry) => {
        if (!firstVisibleRow) firstVisibleRow = { row: entry.row, sIdx, rIdx: entry.origIdx };
        if (sIdx === this.selectedSectionIdx && entry.origIdx === this.selectedRowIdx) {
          this.selectedRow = entry.row;
          selectionValid = true;
        }
      });

      const renderItems = (items) => {
        const isCraftRpgSection = screen.screenId === 'trade.crafts' && items.some((entry) => commandListForCrafts(entry.row));
        if (isCraftRpgSection) return renderCraftsRpgSection({ ...sec, rows: items.map((entry) => entry.row) }, (cmd) => this.triggerCommand(cmd), (row) => {
          const rowIdx = allRows.indexOf(row);
          if (rowIdx >= 0) { this.selectedRow = row; this.selectedSectionIdx = sIdx; this.selectedRowIdx = rowIdx; this.highlightSelection(); this.renderAppraisalBar(); }
        });
        if (sec.groupings) return this.renderRelationSection(sec, items, sIdx, isFiltering);
        if (screen.layout === 'realm-atlas') return renderRealmGateDeck.call(this, sec, items, sIdx);
        if (['SpiritFieldPlots', 'VeinGauge', 'FormationDiscs'].includes(sec.viewMode)) return renderAbodeDioramaSection.call(this, sec, items, sIdx);
        if (['OmenScroll', 'SpySealGrid', 'SealedLetters'].includes(sec.viewMode)) return renderParchmentDossierSection.call(this, sec, items, sIdx);
        if (['BountyBoard', 'CollectionAlbum', 'QuestScroll'].includes(sec.viewMode)) return renderGameUiDeckSection.call(this, sec, items, sIdx);
        if (sec.viewMode === 'RankingBoard') return this.renderRankingSection(items, sIdx);
        if (sec.viewMode === 'DestinyWheel') return renderDestinyWheel.call(this, sec, items, sIdx);
        return this.detailMode === 'none' ? this.renderCardsSection(sec, items, sIdx) : this.renderRowsSection(sec, items, sIdx);
      };
      // Rows marked isMore fold away until the player filters or asks for them.
      const showsAll = Boolean(this.query) || (this.activeChip !== 'all' && !sec.keepsFold);
      const moreRows = showsAll ? [] : filteredRows.filter((entry) => entry.row.isMore);
      const mainRows = moreRows.length > 0 ? filteredRows.filter((entry) => !entry.row.isMore) : filteredRows;
      if (sec.lead) block.appendChild(el('p', 'section-note', sec.lead));
      if (sec.ladder) block.appendChild(renderLadder(sec.ladder));
      if (mainRows.length > 0) block.appendChild(renderItems(mainRows));
      else if (sec.emptyText) block.appendChild(el('p', 'section-note', sec.emptyText));
      if (moreRows.length > 0) {
        const more = this.disclosure(`sec:${sIdx}`, `${sec.moreLabel || 'Xem thêm'} (${moreRows.length})`);
        more.appendChild(renderItems(moreRows));
        block.appendChild(more);
      }

      placeSection(block);
    });

    if (isTradeWorkspace) {
      this.placeTradeSideSections(tradeSide, tradeSideBlocks, Boolean(this.query) || this.activeChip !== 'all', keepSelection);
    }

    this.syncDrawerSearchChrome(renderedRowsCount);

    if (renderedRowsCount === 0 && (this.query || this.activeChip !== 'all')) {
      const clearBtn = el('button', 'btn btn-sm empty-reset-btn', 'Xóa bộ lọc');
      clearBtn.type = 'button';
      clearBtn.addEventListener('click', () => {
        this.query = '';
        const search = document.getElementById('drawer-search');
        if (search) search.value = '';
        this.activeChip = 'all';
        this.onClearFilter?.();
        this.render(this.screen);
      });
      const hint = el('div', 'state-panel');
      hint.append(el('strong', '', 'Không tìm thấy kết quả'), el('p', '', 'Không có mục khớp bộ lọc hiện tại.'), clearBtn);
      this.bodyEl.appendChild(hint);
    }

    if (totalRowsCount === 0 && screen.emptyText) {
      const empty = el('div', 'state-panel');
      empty.append(el('strong', '', 'Chưa có gì ở đây'), el('p', '', screen.emptyText));
      this.bodyEl.appendChild(empty);
    }

    if (!selectionValid && opensOnTap) {
      this.selectedRow = null;
      this.selectedRowIdx = -1;
    } else if (!selectionValid && firstVisibleRow && !showSheet) {
      this.selectedRow = firstVisibleRow.row;
      this.selectedSectionIdx = firstVisibleRow.sIdx;
      this.selectedRowIdx = firstVisibleRow.rIdx;
    }

    this.highlightSelection();
    this.renderAppraisalBar();
    this.bodyEl.scrollTop = scrollTop;
  }

  filterRows(rows) {
    const out = [];
    if (!this.query) {
      rows.forEach((row, origIdx) => {
        if (this.activeChip !== 'all') {
          const tags = Array.isArray(row.tags) ? row.tags : [];
          if (!tags.includes(this.activeChip)) return;
        }
        out.push({ row, origIdx });
      });
      return out;
    }

    let searchIdx = this.rowSearchCache.get(rows);
    if (!searchIdx) {
      searchIdx = createSearchIndex({ maxDocs: Math.max(64, rows.length + 16), minGram: 2, maxGram: 3 });
      rows.forEach((row, origIdx) => {
        let haystack = this.rowHaystackCache.get(row);
        if (haystack === undefined) {
          haystack = stripDiacritics([
            row.title || '',
            row.subtitle || '',
            ...(row.cells || []),
            ...(row.details || []).map((d) => `${d.label} ${d.value}`),
          ].join(' ')).toLowerCase();
          this.rowHaystackCache.set(row, haystack);
        }
        searchIdx.add(origIdx, haystack);
      });
      this.rowSearchCache.set(rows, searchIdx);
    }

    const scoreByIdx = new Map();
    if (this.query.length >= 2) {
      for (const hit of searchIdx.search(this.query, { limit: rows.length, fuzzyFallback: true })) {
        scoreByIdx.set(Number(hit.id), hit.score);
      }
    }

    const matched = [];
    rows.forEach((row, origIdx) => {
      if (this.activeChip !== 'all') {
        const tags = Array.isArray(row.tags) ? row.tags : [];
        if (!tags.includes(this.activeChip)) return;
      }
      const haystack = this.rowHaystackCache.get(row) ?? stripDiacritics([
        row.title || '',
        row.subtitle || '',
        ...(row.cells || []),
        ...(row.details || []).map((d) => `${d.label} ${d.value}`),
      ].join(' ')).toLowerCase();
      this.rowHaystackCache.set(row, haystack);
      const exactHit = haystack.includes(this.query);
      const score = scoreByIdx.get(origIdx) ?? (exactHit ? 1 : 0);
      if (exactHit || score > 0) matched.push({ row, origIdx, score: exactHit ? score + 10 : score });
    });
    matched.sort((a, b) => b.score - a.score || a.origIdx - b.origIdx);
    return matched.map(({ row, origIdx }) => ({ row, origIdx }));
  }

  /** Bag cells: glyph, rarity wash, and stack count. Empty cells show the carry room still free. */
  renderBagGrid(sec, items, sIdx, isFiltering) { return renderBagGridImpl.call(this, sec, items, sIdx, isFiltering); }

  /** The one list style: name and key figures on a compact row, everything else a tap away in the detail panel. */
  renderRowsSection(sec, items, sIdx) { return renderRowsSectionImpl.call(this, sec, items, sIdx); }

  /** Optional sec.root and sec.groupings: the player on top, people below in folding branches. */
  renderRelationSection(sec, items, sIdx, isFiltering) { return renderRelationSectionImpl.call(this, sec, items, sIdx, isFiltering); }

  personCard(row, sIdx, origIdx) { return personCardImpl.call(this, row, sIdx, origIdx); }

  /** Rows with rank, score and isSelf: the top three on a podium, the rest on compact lines. */
  renderRankingSection(items, sIdx) {
    const board = el('div', 'rank-board');
    const podium = el('div', 'rank-podium');
    const list = el('div', 'rank-list');
    for (const { row, origIdx } of items) {
      const isTop = row.rank <= 3;
      const card = el('button', `${isTop ? `rank-top is-rank-${row.rank}` : 'rank-row'}${row.isSelf ? ' is-self' : ''}`);
      card.type = 'button';
      card.dataset.sidx = String(sIdx);
      card.dataset.ridx = String(origIdx);
      const text = el('span', 'rel-text');
      const name = el('span', 'rel-name');
      if (row.isSelf) name.appendChild(el('span', 'self-tag', 'Ta'));
      name.append(row.title);
      text.append(name, el('span', 'rel-line', row.note || ''));
      const place = el('span', 'rank-place', isTop ? ['Đệ Nhất', 'Đệ Nhị', 'Đệ Tam'][row.rank - 1] : String(row.rank));
      const score = el('span', 'rank-score', String(row.score));
      if (isTop) score.prepend(el('span', 'rank-score-label', 'Điểm '));
      card.append(place, portrait(row.portrait, row.title), text, score);
      card.addEventListener('click', () => this.selectRow(row, sIdx, origIdx));
      (isTop ? podium : list).appendChild(card);
    }
    if (podium.childElementCount > 0) board.appendChild(podium);
    if (list.childElementCount > 0) board.appendChild(list);
    return board;
  }

  renderCardsSection(sec, items, sIdx) { return renderCardsSectionImpl.call(this, sec, items, sIdx); }

  /** Card buttons: recommended first, common next, grouped ones behind "Việc khác". */
  renderPlannedCardActions(row, plan, locateBtn, select) { return renderPlannedCardActionsImpl.call(this, row, plan, locateBtn, select); }

  selectRow(row, sIdx, rIdx) {
    if (row !== this.selectedRow) {
      this.openDisclosures.delete('detail:info');
      this.openDisclosures.delete('detail:actions');
      this.qty = 1;
    }
    this.selectedRow = row;
    this.selectedSectionIdx = sIdx;
    this.selectedRowIdx = rIdx;
    this.highlightSelection();
    this.renderAppraisalBar();
    this.appraisalEl.scrollTop = 0;
    // The panel shrinks the list, so bring the tapped tile back into view.
    if (isCompactLayout()) this.bodyEl.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' });
  }

  closeDetail() {
    const node = this.bodyEl.querySelector('.is-selected');
    this.selectedRow = null;
    this.selectedRowIdx = -1;
    this.highlightSelection();
    this.renderAppraisalBar();
    node?.focus?.({ preventScroll: true });
  }

  highlightSelection() {
    this.bodyEl.querySelectorAll('.is-selected').forEach((node) => node.classList.remove('is-selected'));
    const selector = `[data-sidx="${this.selectedSectionIdx}"][data-ridx="${this.selectedRowIdx}"]`;
    this.bodyEl.querySelectorAll(selector).forEach((node) => node.classList.add('is-selected'));
  }

  renderAppraisalBar() {
    hideTip();
    const bar = this.appraisalEl;
    const row = this.selectedRow;
    if (!row || this.detailMode === 'none') {
      bar.classList.add('hidden');
      return;
    }

    bar.classList.remove('hidden');
    bar.replaceChildren();
    bar.classList.toggle('is-person', row.portrait !== undefined);

    const left = el('div', 'appraisal-info');
    const title = el('div', 'appraisal-title', row.title || row.cells[0] || 'Chi tiết');
    const flag = rowFlag(row);
    if (flag) title.appendChild(flag);
    const close = el('button', 'btn btn-ghost btn-icon appraisal-close', '✕');
    close.type = 'button';
    close.setAttribute('aria-label', 'Đóng chi tiết');
    close.addEventListener('click', () => this.closeDetail());
    bar.appendChild(close);
    const head = el('div', 'appraisal-head');
    if (row.portrait !== undefined) head.appendChild(bustPortrait(row.portrait, row.title));
    else if (row.art) head.appendChild(creatureArt(row.art, row.title, 'is-detail'));
    const names = el('div', 'rel-text');
    names.appendChild(title);
    if (row.subtitle) names.appendChild(el('div', 'appraisal-sub', row.subtitle));
    // The friendship bar below already says words like "Thân thiết".
    if (row.chip && row.chip.text !== row.progress?.label) names.appendChild(tagChip(row.chip));
    head.appendChild(names);
    left.appendChild(head);
    if (row.progress) {
      const target = row.portrait !== undefined ? names : left;
      const progress = progressBar(row.progress);
      target.appendChild(progress);
      if (row.progress.hint && target === names) {
        progress.querySelector('.row-progress-meta').appendChild(helpButton(row.progress.label, [row.progress.hint]));
      } else if (row.progress.hint) {
        target.appendChild(el('div', 'appraisal-hint', row.progress.hint));
      }
    }

    const detailsWrap = el('div', 'appraisal-details');
    const { shown: detailItems, more: moreDetails } = splitDetails(this.screen.sections?.[this.selectedSectionIdx], row);
    for (const d of detailItems) {
      detailsWrap.appendChild(this.detailRow(d));
    }
    left.appendChild(detailsWrap);

    let moreInfo = null;
    if (moreDetails.length > 0) {
      moreInfo = this.disclosure('detail:info', 'Xem thêm');
      const list = el('div', 'more-details');
      for (const d of moreDetails) list.appendChild(leaderRow(d.label, d.value));
      moreInfo.appendChild(list);
    }

    const { actions, moreActions } = this.renderDetailActions(row);
    bar.append(left, actions);
    // Both disclosures share one row until one is opened.
    if (moreActions || moreInfo) {
      const more = el('div', 'detail-more');
      more.append(...[moreActions, moreInfo].filter(Boolean));
      bar.appendChild(more);
    }
  }

  /** One fact of the detail panel, with a "?" and a small action beside it when the server sent help. */
  detailRow(detail) {
    const line = leaderRow(detail.label, detail.value);
    if (!detail.help) return line;
    const { lines, command } = detail.help;
    const value = line.querySelector('.leader-value');
    value.appendChild(helpButton(detail.label, lines));
    if (command) {
      const btn = el('button', 'help-action', `${command.label} · ${command.cost}`);
      btn.type = 'button';
      btn.addEventListener('click', () => this.triggerCommand(command));
      value.appendChild(btn);
    }
    return line;
  }

  /** Buying and selling are two counters: one shows the keeper's goods, the other the player's own. */
  renderCounterSwitch(sections) {
    const bar = el('div', 'counter-switch');
    for (const [key, label] of [['buy', 'Mua hàng'], ['sell', 'Bán đồ']]) {
      const { rows } = sections.find((sec) => sec.counter === key);
      const isActive = this.counter === key;
      const btn = el('button', `counter-btn${isActive ? ' is-active' : ''}`, `${label} (${this.filterRows(rows).length})`);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(isActive));
      btn.addEventListener('click', () => {
        this.counter = key;
        this.render(this.screen);
      });
      bar.appendChild(btn);
    }
    return bar;
  }

  /** Who stands behind the counter. How they feel about the player decides how well bargaining goes. */
  renderVendor(vendor) {
    const btn = el('button', 'place-keeper market-vendor');
    btn.type = 'button';
    const text = el('span', 'place-keeper-text');
    text.append(
      el('strong', '', vendor.nameVi),
      el('span', 'place-keeper-role', `${vendor.titleVi} · Hảo cảm ${vendor.affinity}/100`),
      el('span', 'place-keeper-role', vendor.patience > 0 ? `Còn nghe trả giá ${vendor.patience} lượt hôm nay` : 'Hôm nay không nghe trả giá nữa')
    );
    btn.append(portrait(vendor.portrait, vendor.nameVi), text, el('span', 'place-keeper-view', 'Xem'));
    btn.addEventListener('click', () => this.onOpenPerson?.(vendor.id));
    return btn;
  }

  renderDetailActions(row) {
    const right = el('div', 'appraisal-actions');
    const cmds = row.commands || [];
    const plan = planCommands(cmds);
    const previewEl = el('div', 'preview-line', '');
    const qtyButtons = [];

    const formatCmdLabel = (cmd) => {
      const base = cmd.requiresQuantity
        ? `${String(cmd.label || '').replace(/…$/, '').replace(/\.\.\.$/, '').trim()} ×${this.qty}`
        : cmd.label;
      return cmd.cost ? `${base} (${cmd.cost})` : base;
    };

    const cmdButton = (cmd) => {
      const btn = el('button', plan.isPlanned ? plannedCmdClass(cmd, cmd === plan.main) : cmdClass(cmd.kind), formatCmdLabel(cmd));
      btn.type = 'button';
      if (cmd.requiresQuantity) qtyButtons.push({ btn, cmd });
      if (cmd.hasPreview) {
        btn.addEventListener('mouseenter', () => this.refreshPreviewCmd(cmd, previewEl));
        btn.addEventListener('focus', () => this.refreshPreviewCmd(cmd, previewEl));
      }
      btn.addEventListener('click', () => this.triggerCommand(cmd));
      return btn;
    };

    const buttonGroup = (list, locateBtn = null) => {
      const group = el('div', 'action-btn-group');
      if (locateBtn && !plan.isPlanned) group.appendChild(locateBtn);
      for (const cmd of list) group.appendChild(cmdButton(cmd));
      if (locateBtn && plan.isPlanned) group.appendChild(locateBtn);
      return group;
    };

    // The stepper stands right next to the one quantity action that stays visible.
    const qtyCmds = cmds.filter((c) => c.requiresQuantity);
    const groupedCmds = new Set([...plan.groups.values()].flat());
    const primaryQty = plan.main?.requiresQuantity
      ? plan.main
      : qtyCmds.find((c) => c.kind === 'Primary') || qtyCmds[0] || null;
    const visibleQty = primaryQty ? [primaryQty] : [];
    const extraQty = qtyCmds.filter((c) => c !== primaryQty && !groupedCmds.has(c));
    const qtyBlock = () => {
      const block = el('div', 'qty-action');
      block.append(this.renderQtyStepper(qtyCmds, () => {
        for (const entry of qtyButtons) entry.btn.textContent = formatCmdLabel(entry.cmd);
        this.refreshPreview(cmds, previewEl);
      }), buttonGroup(visibleQty));
      return block;
    };

    const hasPreview = cmds.some((c) => c.hasPreview);
    const isMainQty = Boolean(plan.main?.requiresQuantity);
    const locateBtn = this.createLocateBtn(row);
    const rest = plan.common.filter((c) => !c.requiresQuantity);
    const pairMain = Boolean(plan.main && !isMainQty && rest.length + (locateBtn ? 1 : 0) === 1);
    if (pairMain) {
      const group = buttonGroup([plan.main, ...rest], locateBtn);
      group.classList.add('is-paired');
      right.appendChild(group);
    } else if (plan.main && !isMainQty) {
      right.appendChild(buttonGroup([plan.main]));
    }
    if (qtyCmds.length > 0 && (isMainQty || !plan.isPlanned)) right.appendChild(qtyBlock());
    if (hasPreview) {
      right.appendChild(previewEl);
      const first = plan.main ?? cmds.find((cmd) => cmd.hasPreview);
      this.refreshPreviewCmd(first.hasPreview ? first : null, previewEl);
    }
    if (qtyCmds.length > 0 && plan.isPlanned && !isMainQty) right.appendChild(qtyBlock());
    if (!pairMain && (rest.length > 0 || locateBtn)) right.appendChild(buttonGroup(rest, locateBtn));

    let moreActions = null;
    if (plan.groups.size > 0 || extraQty.length > 0) {
      moreActions = this.disclosure('detail:actions', 'Việc khác');
      if (extraQty.length > 0) moreActions.appendChild(buttonGroup(extraQty));
      for (const [label, list] of plan.groups) {
        moreActions.append(el('div', 'cmd-group-label', label), buttonGroup(list));
      }
    }
    return { actions: right, moreActions };
  }

  renderQtyStepper(qtyCmds, onChange) {
    const max = Math.min(9999, ...qtyCmds.map((c) => Number(c.maxQuantity) || 9999));
    this.qty = Math.min(this.qty, max);
    const wrap = el('div', 'qty-controls');
    const input = el('input', 'qty-input');
    input.type = 'number';
    input.min = '1';
    input.max = String(max);
    input.value = String(this.qty);
    input.setAttribute('aria-label', 'Số lượng');

    const updateQty = (next) => {
      this.qty = Math.max(1, Math.min(max, Math.round(next || 1)));
      input.value = String(this.qty);
      onChange();
    };
    const stepBtn = (label, ariaLabel, delta) => {
      const btn = el('button', 'btn btn-sm btn-ghost', label);
      btn.type = 'button';
      btn.setAttribute('aria-label', ariaLabel);
      btn.addEventListener('click', () => updateQty(this.qty + delta));
      return btn;
    };
    // An emptied field stays empty while typing; it falls back to 1 only when left.
    input.addEventListener('input', () => {
      if (input.value !== '') updateQty(parseInt(input.value, 10));
    });
    input.addEventListener('blur', () => updateQty(parseInt(input.value, 10)));

    wrap.append(el('span', 'vital-label', 'Số lượng:'), stepBtn('−', 'Bớt 1', -1), input, stepBtn('+', 'Thêm 1', 1));
    return wrap;
  }

  async refreshPreview(cmds, targetEl) {
    const previewCmd = this.activePreviewCmd?.requiresQuantity && this.activePreviewCmd.hasPreview
      ? this.activePreviewCmd
      : cmds.find((c) => c.requiresQuantity && c.hasPreview);
    return this.refreshPreviewCmd(previewCmd, targetEl);
  }

  async refreshPreviewCmd(previewCmd, targetEl) {
    this.activePreviewCmd = previewCmd;
    if (!previewEnabled() || !previewCmd || !this.screen) {
      targetEl.textContent = '';
      return;
    }

    const seq = ++this.previewSeq;
    try {
      const res = await this.onPreview(this.screen.screenId, previewCmd.id, previewCmd.requiresQuantity ? this.qty : null);
      if (seq === this.previewSeq) {
        targetEl.textContent = res?.preview || '';
      }
    } catch {
      if (seq === this.previewSeq) {
        targetEl.textContent = '';
      }
    }
  }

  triggerCommand(cmd, qtyOverride = null) {
    if (!this.screen) return;
    const qty = qtyOverride ?? (cmd.requiresQuantity ? this.qty : null);
    this.onCommand(this.screen.screenId, cmd.id, qty);
  }

  renderFoundingForm(founding) {
    const wrap = el('section', 'sect-founding');
    wrap.appendChild(el('h3', 'section-heading', 'Đặt tên và chọn sơn môn'));
    const name = el('input', 'search-input');
    name.type = 'text';
    name.maxLength = 16;
    name.placeholder = 'Tên tông môn';
    name.setAttribute('aria-label', 'Tên tông môn');
    const city = el('select', 'search-input');
    city.setAttribute('aria-label', 'Thành đặt sơn môn');
    for (const item of founding.cities || []) {
      const option = document.createElement('option');
      option.value = String(item.id);
      option.textContent = item.here ? `${item.nameVi} · đang đứng` : item.nameVi;
      if (item.id === founding.seatCityId) option.selected = true;
      city.appendChild(option);
    }
    const submit = el('button', 'btn btn-primary', `Khai lập tông môn (${founding.fee} linh thạch)`);
    submit.type = 'button';
    submit.addEventListener('click', () => {
      const nameVi = name.value.replace(/[:\s]+/g, ' ').trim();
      if (nameVi.length < 2) {
        name.focus();
        return;
      }
      this.triggerCommand({ id: `found:${city.value}:${nameVi}`, label: 'Khai lập tông môn', kind: 'Primary' });
    });
    wrap.append(name, city, submit);
    return wrap;
  }

  /** Equipment slots, socketed talismans/runewords, and carry load sit above the bag on Hành Trang. */
  renderEquipmentFrame(equipment) {
    const wrap = el('section', 'inv-equip');
    const head = el('div', 'inv-equip-head');
    head.append(
      el('h3', 'section-heading', 'Đang trang bị'),
      el('span', `inv-carry tabular-nums${equipment.overweight ? ' is-over' : ''}`, `${equipment.load}/${equipment.capacity} đơn vị`)
    );
    wrap.appendChild(head);
    const poeStrip = renderPoEBuildStrip(equipment?.combatAffixSummary);
    if (poeStrip) wrap.appendChild(poeStrip);
    const { natal } = equipment;
    const methodSlots = equipment.methods?.slots || [];
    if (methodSlots.length > 0) {
      const row = el('div', 'inv-methods');
      for (const slot of methodSlots) row.appendChild(this.renderMethodSlot(slot, slot.isPrimary && Boolean(natal?.resonance)));
      wrap.appendChild(row);
    }
    const doll = el('div', 'inv-doll');
    const figure = el('img', 'inv-doll-figure');
    figure.src = siteUrl(`assets/scenes/figures/${equipment.figure}.webp`);
    figure.alt = '';
    figure.addEventListener('error', () => figure.remove(), { once: true });
    doll.appendChild(figure);
    const slots = equipment.slots || [];
    for (const slot of slots) doll.appendChild(this.renderEquipmentSlot(slot));
    if (natal) doll.appendChild(this.renderNatalSlot(natal));
    wrap.appendChild(doll);
    if (natal?.resonance) wrap.appendChild(el('p', 'inv-resonance', natal.resonance));
    const treasures = equipment.treasures || [];
    if (treasures.length > 0) {
      const row = el('div', 'inv-treasures');
      for (const slot of treasures) row.appendChild(this.renderTreasureSlot(slot));
      wrap.appendChild(row);
    }
    const open = slots.find((slot) => slot.key === this.openSlotKey);
    const openTreasure = treasures.find((slot) => slot.key === this.openSlotKey);
    const openMethod = methodSlots.find((slot) => slot.key === this.openSlotKey);
    if (open) wrap.appendChild(this.renderEquipmentDetail(open));
    else if (openMethod) wrap.appendChild(this.renderMethodDetail(openMethod));
    else if (openTreasure) wrap.appendChild(this.renderTreasureDetail(openTreasure));
    else if (natal && this.openSlotKey === 'natal') wrap.appendChild(this.renderNatalDetail(natal));
    return wrap;
  }

  /** A cell of the figure: a button with a tooltip that opens or closes the slot's details below. */
  figureSlotButton({ key, state, label, status, effect = null, cell }) {
    const btn = el('button', `inv-doll-slot is-${key} ${state}${key === this.openSlotKey ? ' is-selected' : ''}`);
    btn.type = 'button';
    btn.setAttribute('aria-label', `${label}: ${status}`);
    btn.append(cell, el('span', 'inv-slot-label', label));
    attachTip(btn, [status, effect].filter(Boolean), label);
    btn.addEventListener('click', () => {
      this.openSlotKey = this.openSlotKey === key ? null : key;
      hideTip();
      this.render(this.screen, { keepSelection: true });
    });
    return btn;
  }

  /** Cultivation method slots sit above the figure; the art itself is shown by its element. */
  renderMethodSlot(slot, isResonant) {
    const { method } = slot;
    const state = method ? 'is-worn' : slot.lockedVi ? 'is-locked' : slot.choices.length > 0 ? 'is-ready' : 'is-bare';
    const cell = el('span', 'inv-doll-cell inv-method-cell', method ? method.element : slot.lockedVi || 'Trống');
    return this.figureSlotButton({
      key: slot.key,
      state: `inv-method ${state}${isResonant ? ' is-resonant' : ''}`,
      label: slot.label,
      status: method ? `${method.name} · Tầng ${method.layer}` : slot.lockedVi || 'Trống',
      effect: method?.effect,
      cell,
    });
  }

  /** Kỳ trân are carried, not worn, so they stand in a row below the figure. */
  renderTreasureSlot(slot) {
    const state = slot.equipped ? 'is-worn' : slot.lockedVi ? 'is-locked' : slot.choices.length > 0 ? 'is-ready' : 'is-bare';
    const cell = el('span', 'inv-doll-cell');
    cell.appendChild(slot.lockedVi && !slot.equipped
      ? el('span', 'inv-treasure-lock', slot.lockedVi)
      : bagIcon({ icon: slot.icon ?? slot.choices[0]?.icon, iconHint: 'treasure' }));
    return this.figureSlotButton({
      key: slot.key,
      state,
      label: slot.label,
      status: slot.name || slot.lockedVi || (slot.choices.length > 0 ? `Trống, có ${slot.choices[0].name} trong túi` : 'Trống'),
      effect: slot.effect,
      cell,
    });
  }

  renderTreasureDetail(slot) {
    const card = el('div', `inv-slot${slot.equipped ? ' is-worn' : ''}`);
    card.appendChild(el('span', 'inv-slot-label', slot.equipped ? slot.label : `${slot.label} · ${slot.lockedVi || 'Trống'}`));
    if (slot.equipped) {
      card.append(el('strong', '', slot.name), el('span', 'inv-slot-effect', slot.effect), this.slotButton(slot.command));
    } else if (!slot.lockedVi && slot.choices.length === 0) {
      card.appendChild(el('span', 'inv-slot-effect', 'Trong túi chưa có kỳ trân nào để mang.'));
    }
    this.appendSlotChoices(card, slot.choices);
    return card;
  }

  /** The bonded treasure rests at the dantian, in the middle of the figure. */
  renderNatalSlot(natal) {
    const cell = el('span', 'inv-doll-cell');
    if (natal.itemId) cell.appendChild(bagIcon({ icon: natal.icon, iconHint: 'relic' }));
    const state = !natal.itemId ? (natal.choices.length > 0 ? 'is-ready' : 'is-bare') : natal.worn ? 'is-worn' : 'is-bare';
    return this.figureSlotButton({
      key: 'natal',
      state: `${state}${natal.resonance ? ' is-resonant' : ''}`,
      label: 'Bản mệnh',
      status: !natal.itemId ? 'Trống' : natal.worn ? natal.name : `${natal.name}, đang cất trong túi`,
      effect: natal.worn ? this.natalSummary(natal) : null,
      cell,
    });
  }

  natalSummary(natal) {
    const spirit = natal.spiritLevel > 0
      ? `Khí Linh ${natal.spiritLevel}/5${natal.spiritElement ? ` hệ ${natal.spiritElement}` : ''} (+${natal.spiritCombat} chiến lực)`
      : 'Khí Linh chưa thức tỉnh';
    return `${natal.gradeNameVi} · ${spirit}`;
  }

  renderNatalDetail(natal) {
    const card = el('div', `inv-slot${natal.worn ? ' is-worn' : ''}`);
    card.appendChild(el('span', 'inv-slot-label', 'Đan điền · Bản mệnh pháp bảo'));
    if (natal.itemId) {
      card.append(
        el('strong', '', natal.name),
        el('span', 'inv-slot-effect', natal.worn ? this.natalSummary(natal) : `Không mang trên người. Trang bị lại vào ô ${natal.slotLabel} thì bản mệnh mới có tác dụng.`)
      );
    } else if (natal.choices.length === 0) {
      card.appendChild(el('span', 'inv-slot-effect', 'Trang bị một pháp bảo trước, rồi luyện nó thành bản mệnh.'));
    }
    this.appendSlotChoices(card, natal.choices.map((choice) => ({
      ...choice,
      effect: `Tốn ${choice.priceVi}`,
      warning: choice.lossVi ? `Phản phệ: ${choice.lossVi}` : null,
    })));
    return card;
  }

  renderMethodDetail(slot) {
    const { method } = slot;
    const card = el('div', `inv-slot${method ? ' is-worn' : ''}`);
    card.appendChild(el('span', 'inv-slot-label', method ? slot.label : `${slot.label} · ${slot.lockedVi || 'Trống'}`));
    if (method) {
      card.append(
        el('strong', '', `${method.name} · Tầng ${method.layer}`),
        el('span', 'inv-slot-effect', `Hệ ${method.element} · ${method.effect}`)
      );
    } else if (!slot.lockedVi && slot.choices.length === 0) {
      card.appendChild(el('span', 'inv-slot-effect', 'Chưa có công pháp nào để lắp vào ô này.'));
    }
    this.appendSlotChoices(card, slot.choices.map((choice) => ({
      ...choice,
      name: `${choice.name} · Tầng ${choice.layer}`,
      effect: `Hệ ${choice.element} · ${choice.effect}`,
    })));
    const actions = el('div', 'inv-slot-actions');
    if (method) actions.appendChild(this.slotButton(method.command));
    if (!slot.lockedVi) {
      const open = el('button', 'btn btn-sm btn-ghost', 'Mở Đạo Pháp');
      open.type = 'button';
      open.addEventListener('click', () => this.onOpenScreen?.('self.arts'));
      actions.appendChild(open);
    }
    card.appendChild(actions);
    return card;
  }

  slotButton(command) {
    const btn = el('button', 'btn btn-sm btn-ghost', command.label);
    btn.type = 'button';
    btn.addEventListener('click', () => this.triggerCommand(command));
    return btn;
  }

  /** What could go into the open slot, one line and one button each. */
  appendSlotChoices(card, choices) {
    if (!choices || choices.length === 0) return;
    const list = el('div', 'inv-slot-choices');
    for (const choice of choices) {
      const row = el('div', 'inv-slot-choice');
      const text = el('div', 'inv-slot-choice-text');
      text.append(
        el('strong', '', choice.gradeNameVi ? `${choice.name} · ${choice.gradeNameVi}` : choice.name),
        el('span', 'inv-slot-effect', choice.effect)
      );
      if (choice.warning) text.appendChild(el('span', 'inv-slot-warning', choice.warning));
      row.append(text, this.slotButton(choice.command));
      list.appendChild(row);
    }
    card.appendChild(list);
  }

  /** One slot on the figure; its place comes from the slot key in the stylesheet. */
  renderEquipmentSlot(slot) {
    const state = slot.equipped ? 'is-worn' : slot.command ? 'is-ready' : 'is-bare';
    const status = slot.equipped ? slot.name : slot.command ? `Trống, có ${slot.name} trong túi` : 'Trống';
    const cell = el('span', 'inv-doll-cell');
    cell.appendChild(bagIcon({ icon: slot.icon, iconHint: 'relic' }));
    return this.figureSlotButton({ key: slot.key, state, label: slot.label, status, effect: slot.effect, cell });
  }

  /** Provenance of a worn piece: name, LOT, maker, origin, renown badges, recent deeds, and Khắc Danh. */
  renderProvenanceCard(slot, { compact = false } = {}) {
    const p = slot.provenance;
    const info = el('div', `inv-slot-provenance inv-provenance-card${compact ? ' is-compact' : ''}`);
    info.appendChild(el('strong', 'inv-provenance-name', p.customName ? `「${p.customName}」` : `LOT ${p.lotCode || '—'}`));
    if (p.customName && p.lotCode) info.appendChild(el('span', 'inv-provenance-lot tabular-nums', `LOT ${p.lotCode}`));
    const badges = el('div', 'inv-slot-badges');
    if (p.masterSeal && p.masterSealLabel) {
      const seal = el('span', 'inv-grade-tag inv-provenance-badge');
      seal.append(craftEmblem('crafting/master_seal', 16), document.createTextNode(`${tr('crafting.masterSeal', 'Ấn Ký Tông Sư')} · ${p.masterSealLabel}`));
      badges.appendChild(seal);
    }
    if (p.legendTierName) {
      const legend = el('span', 'inv-grade-tag inv-provenance-badge');
      if (provenanceLegendTier(p) >= 2) legend.appendChild(craftEmblem('crafting/legend_tier_divine', 16));
      legend.appendChild(document.createTextNode(p.legendTierName));
      badges.appendChild(legend);
    }
    if (badges.childNodes.length) info.appendChild(badges);
    const maker = [p.creatorName, p.qualityNameVi].filter(Boolean);
    if (maker.length) info.appendChild(el('span', 'inv-slot-effect', `${tr('crafting.maker', 'Người rèn')}: ${maker.join(' · ')}`));
    const origins = [p.forgedCityName, p.flameNameVi].filter(Boolean);
    if (origins.length) info.appendChild(el('span', 'inv-slot-effect', origins.join(' · ')));
    info.appendChild(el('span', 'inv-slot-effect tabular-nums', `${p.killCount || 0} trảm · Danh vọng ${p.fameScore || 0}`));
    const deeds = (p.history || []).slice(-4);
    if (deeds.length) {
      const history = el('details', 'inv-slot-history');
      history.appendChild(el('summary', '', tr('crafting.recentDeeds', 'Sự tích gần đây')));
      const list = el('ol', 'inv-provenance-history');
      for (const deed of deeds.slice().reverse()) list.appendChild(el('li', '', deed?.text || String(deed)));
      history.appendChild(list);
      info.appendChild(history);
    }
    if (canInscribeSlot(slot)) info.appendChild(this.renderInscribeControl(slot));
    return info;
  }

  /** Inline Khắc Danh form: no modal dependency, dispatches workshop:inscribe through the normal command path. */
  renderInscribeControl(slot) {
    const wrap = el('div', 'inv-inscribe');
    const open = el('button', 'btn btn-sm btn-secondary', tr('crafting.inscribeBtn', 'Khắc Danh'));
    open.type = 'button';
    const form = el('form', 'inv-inscribe-form hidden');
    const input = el('input', 'search-input');
    input.type = 'text';
    input.maxLength = 28;
    input.minLength = 2;
    input.value = slot.provenance?.customName || '';
    input.placeholder = tr('crafting.inscribePlaceholder', 'Tên khắc (2–28 ký tự)');
    input.setAttribute('aria-label', tr('crafting.inscribePlaceholder', 'Tên khắc (2–28 ký tự)'));
    const confirm = el('button', 'btn btn-sm btn-seal', tr('crafting.inscribeConfirm', 'Khắc'));
    confirm.type = 'submit';
    const cancel = el('button', 'btn btn-sm btn-ghost', tr('crafting.inscribeCancel', 'Hủy'));
    cancel.type = 'button';
    const toggle = (show) => {
      form.classList.toggle('hidden', !show);
      open.classList.toggle('hidden', show);
      if (show) input.focus();
    };
    open.addEventListener('click', () => toggle(true));
    cancel.addEventListener('click', () => toggle(false));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const name = input.value.replace(/[:\s]+/g, ' ').trim().slice(0, 28);
      if (name.length < 2) {
        input.focus();
        return;
      }
      this.triggerCommand({ id: `workshop:inscribe:${slot.key}:${name}`, label: tr('crafting.inscribeBtn', 'Khắc Danh'), kind: 'Primary', requiresQuantity: false });
    });
    form.append(input, confirm, cancel);
    wrap.append(open, form);
    return wrap;
  }

  renderEquipmentDetail(slot) {
    const card = el('div', `inv-slot${slot.equipped ? ' is-worn' : ''}`);
    card.appendChild(el('span', 'inv-slot-label', slot.equipped ? slot.label : `${slot.label} · Trống`));
    if (slot.equipped) card.append(el('strong', '', slot.name), el('span', 'inv-slot-effect', slot.effect));
    else if (!slot.command) card.appendChild(el('span', 'inv-slot-effect', 'Trong túi chưa có món nào hợp ô này.'));
    if (slot.equipped && (slot.isNatal || (slot.grade ?? 0) > 0)) {
      const badgeRow = el('div', 'inv-slot-badges');
      if (slot.isNatal) badgeRow.appendChild(el('span', 'inv-natal-tag', '★ Bản Mệnh'));
      if ((slot.grade ?? 0) > 0 && slot.gradeNameVi) {
        badgeRow.appendChild(el('span', 'inv-grade-tag', slot.gradeNameVi));
      }
      card.appendChild(badgeRow);
    }
    if (slot.equipped && slot.sockets && slot.sockets.maxSockets > 0) {
      const sockWrap = el('div', 'inv-slot-sockets');
      if (slot.sockets.runeword) {
        sockWrap.appendChild(el('span', 'inv-runeword-tag', slot.sockets.runeword.nameVi));
      }
      const pips = el('div', 'inv-socket-list');
      for (const gem of slot.sockets.gems || []) {
        const pill = el('span', `inv-socket-gem rarity-${gem.rarity || 'uncommon'}`);
        pill.appendChild(el('span', '', gem.nameVi));
        if (gem.command) {
          const rem = el('button', 'inv-socket-remove', '×');
          rem.type = 'button';
          rem.title = 'Xem cảnh báo cộng hưởng trước khi tháo phù';
          rem.addEventListener('click', () => this.triggerCommand(gem.command));
          pill.appendChild(rem);
        }
        pips.appendChild(pill);
      }
      const free = Math.max(0, slot.sockets.maxSockets - (slot.sockets.gems?.length || 0));
      const socketHint = free > 0 ? this.findSocketCommand(slot.key) : null;
      for (let i = 0; i < free; i += 1) pips.appendChild(this.renderEmptySocket(slot, socketHint));
      sockWrap.appendChild(pips);
      card.appendChild(sockWrap);
    }
    const hasWeaponRecord = slot.equipped && (slot.provenance || slot.ascension);
    if (hasWeaponRecord) {
      // Upgrade actions live inside the weapon card; the provenance card owns the name/LOT header (is-compact dedupe).
      const weaponRecord = renderWeaponChronicleCard(slot, (command) => this.triggerCommand(command), { compact: Boolean(slot.provenance) });
      if (slot.provenance) card.appendChild(this.renderProvenanceCard(slot, { compact: Boolean(weaponRecord) }));
      if (weaponRecord) card.appendChild(weaponRecord);
    }
    if (slot.equipped) {
      const footer = el('div', 'inv-slot-footer');
      if (hasWeaponRecord) {
        const crafts = el('button', 'btn btn-secondary', 'Bách Nghệ →');
        crafts.type = 'button';
        crafts.title = 'Mở Bách Nghệ: Tế luyện, Khí Văn, Rèn Chế';
        crafts.addEventListener('click', () => this.onOpenScreen?.('trade.crafts'));
        footer.appendChild(crafts);
      }
      if (slot.command) footer.appendChild(this.slotButton(slot.command));
      if (footer.childNodes.length) card.appendChild(footer);
    }
    this.appendSlotChoices(card, slot.choices);
    return card;
  }

  /** First bag command that sockets a phù into this slot (`socket:<slot>:<itemId>`), with the phù's name. */
  findSocketCommand(slotKey) {
    const prefix = `socket:${slotKey}:`;
    for (const section of this.screen?.sections || []) {
      for (const row of section.rows || []) {
        const command = (row.commands || []).find((cmd) => String(cmd?.id || '').startsWith(prefix));
        if (command) return { command, name: row.title || row.name || '' };
      }
    }
    return null;
  }

  /** Empty socket as a real button: sockets the matching phù from the bag when one exists, otherwise opens Bách Nghệ. */
  renderEmptySocket(slot, socketHint) {
    const btn = el('button', `inv-socket-empty${socketHint ? ' has-match' : ''}`, '○ Trống');
    btn.type = 'button';
    if (socketHint) {
      const name = socketHint.name || 'phù trong túi';
      btn.appendChild(el('span', 'inv-socket-hint', `+ ${name}`));
      btn.title = `Khảm ${name} vào ${slot.label}`;
      btn.setAttribute('aria-label', `Lỗ khảm trống: khảm ${name} vào ${slot.label}`);
      btn.addEventListener('click', () => this.triggerCommand(socketHint.command));
    } else {
      btn.title = 'Chưa có phù hợp ô này trong túi: mở Bách Nghệ để chế phù';
      btn.setAttribute('aria-label', `Lỗ khảm trống trên ${slot.label}: mở Bách Nghệ để chế phù`);
      btn.addEventListener('click', () => this.onOpenScreen?.('trade.crafts'));
    }
    return btn;
  }

  /** Dao Than sheet: identity, bars, attributes, spirit root, and carried gear. */
  renderCharacterSheet(sheet) {
    const root = el('section', 'dao-sheet');
    const head = el('header', 'dao-sheet-head');
    head.appendChild(portrait(sheet.portrait, sheet.name, 'dao-sheet-face'));
    const id = el('div', 'dao-sheet-id');
    id.append(
      el('strong', 'dao-sheet-name', sheet.name),
      el('span', 'dao-sheet-realm', sheet.realm),
      el('span', 'dao-sheet-meta', [sheet.fameTitle, sheet.cityName].filter(Boolean).join(' · ')),
      el('span', 'dao-sheet-meta', `${sheet.honorific} · ${sheet.sect}`),
      el('span', 'dao-sheet-meta', sheet.footing || '')
    );
    head.appendChild(id);
    root.appendChild(head);
    const poeStrip = renderPoEBuildStrip(sheet?.combatAffixSummary);
    if (poeStrip) root.appendChild(poeStrip);

    const bars = el('div', 'dao-sheet-bars');
    for (const bar of sheet.bars || []) {
      const row = el('div', 'dao-bar');
      const pct = Math.max(0, Math.min(100, Math.round((Number(bar.value) / Math.max(1, Number(bar.max))) * 100)));
      const track = el('div', 'dao-bar-track');
      const fill = el('div', `dao-bar-fill is-${bar.key}`);
      fill.style.width = `${pct}%`;
      track.appendChild(fill);
      row.append(el('span', 'dao-bar-label', bar.label), track, el('span', 'dao-bar-text tabular', bar.text));
      bars.appendChild(row);
    }
    root.appendChild(bars);

    if ((sheet.notices || []).length > 0) {
      const notes = el('div', 'dao-sheet-notices');
      for (const note of sheet.notices) notes.appendChild(el('p', `dao-notice is-${note.tone || 'info'}`, note.text));
      root.appendChild(notes);
    }

    const vitals = el('div', 'dao-vital-grid dao-core-grid');
    for (const vital of sheet.vitals || []) {
      const cell = el('div', 'dao-vital');
      const label = el('span', '', vital.label);
      if (vital.hint) label.appendChild(helpButton(vital.label, [vital.hint]));
      cell.append(label, el('strong', 'tabular', vital.value));
      vitals.appendChild(cell);
    }
    root.appendChild(vitals);

    if (sheet?.combatProfile) {
      const cp = sheet.combatProfile;
      const combat = el('section', 'dao-combat-panel');
      const combatHead = el('header', 'dao-combat-head');
      const artsButton = el('button', 'btn btn-sm btn-ghost', 'Đạo Pháp');
      artsButton.type = 'button';
      artsButton.addEventListener('click', () => this.onOpenScreen?.('self.arts'));
      combatHead.append(el('h3', 'section-heading', 'Thực chiến & Tuyệt kỹ'), artsButton);
      combat.appendChild(combatHead);

      const combatGrid = el('div', 'dao-combat-grid');
      const combatCells = [
        ['ST ước tính', String(cp.effectiveDamage), `Lực gốc ${cp.rawPower}`],
        ['Giáp / Giảm ST', `${cp.armor} · -${cp.armorDrPct}%`],
        ['Xuyên giáp / kháng', `+${cp.armorPenPct}% / +${cp.elemPenPct}%`],
        ['Cơ cấu ST', cp.damageSplitVi || 'Thuần Vật']
      ];
      for (const [labelText, valueText, hintText] of combatCells) {
        const cell = el('div', 'dao-combat-cell');
        const label = el('span', '', labelText);
        if (hintText) label.title = hintText;
        cell.append(label, el('strong', 'tabular', valueText));
        combatGrid.appendChild(cell);
      }
      combat.appendChild(combatGrid);

      const skills = el('div', 'dao-equipped-skills');
      const equipped = Array.isArray(cp.equippedSkills) ? cp.equippedSkills : [];
      skills.appendChild(el('div', 'dao-equipped-skills-head', `${equipped.length}/${cp.maxSkillSlots}${cp.primaryMethodVi ? ` · ${cp.primaryMethodVi}` : ''}`));
      if (equipped.length) {
        for (const skill of equipped) {
          const chip = el('div', 'dao-skill-chip');
          chip.append(el('span', 'dao-skill-glyph', skill.glyph || ''), el('strong', '', skill.nameVi || ''), el('span', '', [skill.elementVi, skill.rankLabelVi].filter(Boolean).join(' · ')));
          if (skill.atBottleneck) chip.appendChild(el('span', 'dao-skill-bottleneck', 'Bình cảnh'));
          skills.appendChild(chip);
        }
      } else skills.appendChild(el('p', 'dao-equipped-skills-empty', 'Chưa gắn tuyệt kỹ nào.'));
      combat.appendChild(skills);

      const hints = el('div', 'dao-upgrade-hints');
      for (const hint of cp.upgradeHints || []) {
        const row = el('div', 'dao-upgrade-hint');
        const action = el('button', 'btn btn-sm', hint.actionLabelVi || 'Mở');
        action.type = 'button';
        action.addEventListener('click', () => this.onOpenScreen?.(hint.targetScreen));
        row.append(el('span', '', hint.textVi || ''), action);
        hints.appendChild(row);
      }
      if (hints.childNodes.length) combat.appendChild(hints);
      root.appendChild(combat);
    }

    const grid = el('div', 'dao-sheet-grid');
    const attrs = el('div', 'dao-sheet-attrs');
    attrs.appendChild(el('h3', 'section-heading', 'Thuộc tính'));
    const attrGrid = el('div', 'dao-attr-grid');
    for (const attr of sheet.attributes || []) {
      const btn = el('button', 'dao-attr');
      btn.type = 'button';
      btn.append(el('span', 'dao-attr-label', attr.label), el('strong', 'dao-attr-value tabular', String(attr.value)));
      if (attr.sources?.length > 0) attachTip(btn, attr.sources);
      attrGrid.appendChild(btn);
    }
    attrs.appendChild(attrGrid);
    grid.appendChild(attrs);

    const roots = el('div', 'dao-sheet-root');
    const rootHead = el('div', 'dao-root-head');
    rootHead.append(
      el('h3', 'section-heading', 'Linh căn'),
      el('span', 'dao-root-name', `${sheet.root?.name || '—'} · tốc tu ${sheet.root?.speed || '—'}`)
    );
    if (sheet.root?.desc) rootHead.appendChild(helpButton('linh căn', [sheet.root.desc]));
    roots.appendChild(rootHead);
    const ring = el('div', 'dao-root-ring');
    for (const element of sheet.root?.elements || []) {
      const state = element.lit ? 'Đã khai' : `Chưa khai, cần ${element.cost} điểm mệnh`;
      const btn = el('button', `dao-root-node is-${element.key}${element.lit ? ' is-lit' : ''}`, element.label);
      btn.type = 'button';
      btn.setAttribute('aria-label', `${element.name}: ${state}`);
      ring.appendChild(attachTip(btn, [state, element.effect].filter(Boolean), element.name));
    }
    const openDestiny = el('button', 'btn btn-sm', `Mệnh cách (${sheet.root?.points ?? 0})`);
    openDestiny.type = 'button';
    openDestiny.addEventListener('click', () => this.setFilterChip('destiny'));
    ring.appendChild(openDestiny);
    roots.appendChild(ring);
    const marks = el('div', 'dao-root-marks');
    const visibleMarks = (sheet.root?.marks || []).filter((mark) => mark.lit);
    for (const mark of visibleMarks) {
      const chip = el('button', 'dao-mark is-lit', mark.name);
      chip.type = 'button';
      marks.appendChild(attachTip(chip, [mark.effect].filter(Boolean), mark.name));
    }
    if (visibleMarks.length > 0) roots.appendChild(marks);
    grid.appendChild(roots);

    const gearCol = el('div', 'dao-sheet-gear');
    const gearHead = el('div', 'dao-gear-head');
    const openBag = el('button', 'btn btn-sm btn-ghost', 'Hành trang');
    openBag.type = 'button';
    openBag.addEventListener('click', () => this.onOpenScreen?.('self.inventory'));
    gearHead.append(el('h3', 'section-heading', 'Pháp bảo'), openBag);
    gearCol.appendChild(gearHead);
    const worn = (sheet.gear || []).filter((item) => item.carried);
    const gearRow = el('div', 'dao-gear-row');
    if (worn.length === 0) {
      gearRow.appendChild(el('p', 'dao-sheet-note', 'Chưa mang món nào.'));
    } else {
      for (const item of worn) {
        const row = el('button', 'dao-gear is-carried');
        row.type = 'button';
        row.title = `${item.name} · ${item.effect}`;
        row.append(
          el('strong', '', item.name),
          el('span', 'dao-gear-effect', item.effect)
        );
        row.addEventListener('click', () => this.onOpenScreen?.('self.inventory'));
        gearRow.appendChild(row);
      }
    }
    gearCol.appendChild(gearRow);
    grid.appendChild(gearCol);
    root.appendChild(grid);

    if (sheet.beasts?.hasAny) {
      root.appendChild(this.renderDaoBeasts(sheet.beasts));
    }

    if (sheet.resistancesTitles?.hasAny) {
      root.appendChild(this.renderDaoResistancesTitles(sheet.resistancesTitles));
    }

    const identity = el('div', 'dao-sheet-identity');
    const bodyName = sheet.constitution?.name || 'Chưa rõ thể chất';
    for (const [label, value] of [
      ['Thể chất', bodyName],
      ['Đạo lộ', sheet.path || 'Chưa định đạo'],
      ['Tông môn', sheet.sect || 'Chưa quy tông'],
      ['Danh hiệu', sheet.fameTitle || '—'],
    ]) {
      const cell = el('div', 'dao-identity');
      cell.append(el('span', '', label), el('strong', '', value));
      identity.appendChild(cell);
    }
    root.appendChild(identity);
    if (sheet.constitution) {
      const body = sheet.constitution;
      identity.firstElementChild.classList.add('has-help');
      identity.firstElementChild.appendChild(helpButton('Thể chất', [
        `${body.tierVi} · ${body.desc}`,
        body.traitPlus && `+ ${body.traitPlus}`,
        body.traitMinus && `− ${body.traitMinus}`,
        ...body.stats,
        body.extra,
        body.specialLabel && `${body.specialLabel} ${body.specialValue}`,
      ].filter(Boolean)));
    }

    const actions = el('div', 'dao-sheet-actions');
    if (sheet.primary) {
      const main = el('button', 'btn btn-seal', sheet.primary.cost ? `${sheet.primary.label} (${sheet.primary.cost})` : sheet.primary.label);
      main.type = 'button';
      main.addEventListener('click', () => this.triggerCommand(sheet.primary));
      actions.appendChild(main);
    }
    for (const cmd of sheet.secondary || []) {
      const btn = el('button', 'btn btn-sm', cmd.label);
      btn.type = 'button';
      btn.addEventListener('click', () => this.triggerCommand(cmd));
      actions.appendChild(btn);
    }
    root.appendChild(actions);
    return root;
  }

  beastCommandButton(label, cmd, className = 'btn btn-sm btn-ghost') {
    const btn = el('button', className, label);
    btn.type = 'button';
    btn.addEventListener('click', () => this.triggerCommand({ requiresQuantity: false, hasPreview: true, ...cmd }));
    return btn;
  }

  renderDaoBeasts(view) {
    const beasts = Array.isArray(view?.beasts) ? view.beasts : [];
    const eggs = Array.isArray(view?.eggs) ? view.eggs : [];
    const pending = view?.pendingEncounter || null;

    const wrap = el('section', 'dao-sheet-skills dao-sheet-beasts');
    const head = el('div', 'dao-skills-head');
    head.appendChild(el('h3', 'section-heading', `Linh Thú (${view?.deployedCount ?? 0}/${view?.maxDeploy ?? 1} xuất trận · ${view?.rosterCount ?? beasts.length}/${view?.maxRoster ?? 3} linh viên)`));
    wrap.appendChild(head);

    if (pending) {
      const box = el('div', 'dao-beast-pending');
      box.appendChild(el('span', 'dao-beast-pending-text', 'Dấu vết linh thú có thể kết khế'));
      const btns = el('div', 'dao-skill-btns');
      btns.append(
        this.beastCommandButton('Kết khế', { id: 'beast:tame', label: 'Kết khế linh thú', cost: 'Linh khí' }, 'btn btn-sm btn-seal'),
        this.beastCommandButton('Dùng Hổ Phách', { id: 'beast:tame_amber', label: 'Kết khế bằng Hổ Phách Tinh', cost: '1 Hổ Phách Tinh' }),
        this.beastCommandButton('Bỏ qua', { id: 'beast:dismiss_pending', label: 'Bỏ qua dấu vết linh thú' })
      );
      box.appendChild(btns);
      wrap.appendChild(box);
    }

    if (eggs.length > 0) {
      const eggRow = el('div', 'dao-beast-eggs');
      for (const egg of eggs) {
        const chip = el('div', 'dao-beast-egg');
        chip.append(
          el('span', '', 'Linh thú noãn'),
          el('span', 'tabular dao-beast-egg-day', `Ngày ${egg.hatchDay}`),
          this.beastCommandButton('Khai linh', { id: `beast:hatch:${egg.id}`, label: 'Khai linh thú noãn', cost: '10 khí nếu chưa đủ ngày' })
        );
        eggRow.appendChild(chip);
      }
      wrap.appendChild(eggRow);
    }

    const ordered = [...beasts.filter((b) => b.deployed), ...beasts.filter((b) => !b.deployed)];
    for (const b of ordered) {
      const card = el('div', `dao-skill-slot is-filled dao-beast-card${b.deployed ? ' is-deployed' : ''}`);
      const top = el('div', 'dao-skill-top');
      const name = el('strong', 'dao-skill-name');
      if (b.speciesCode) name.appendChild(creatureArt(`species_${b.speciesCode}`, b.nameVi, 'is-beast'));
      else name.append(el('span', 'dao-beast-glyph', b.glyph || ''));
      name.append(document.createTextNode(` ${b.nameVi}`));
      top.appendChild(name);
      const badges = el('div', 'dao-skill-badges');
      badges.append(
        el('span', `dao-skill-tag dao-beast-role is-${b.role}`, b.roleNameVi),
        el('span', 'dao-skill-tag', b.elementNameVi),
        el('span', 'dao-skill-tag tabular', `Lv ${b.level}/${b.maxLv}`),
        el('span', 'dao-skill-tag', b.injuredDaysLeft > 0 ? `Dưỡng thương ${b.injuredDaysLeft} ngày` : b.deployed ? 'Xuất trận' : 'Dự bị')
      );
      top.appendChild(badges);
      card.appendChild(top);
      card.appendChild(el('p', 'dao-skill-effect tabular', `${b.speciesNameVi} · Lực ${b.power} · Khế ${b.bond}/100`));

      if (Array.isArray(b.traitLabelsVi) && b.traitLabelsVi.length > 0) {
        const traits = el('div', 'dao-beast-traits');
        for (const t of b.traitLabelsVi) traits.appendChild(el('span', 'dao-skill-tag', t));
        card.appendChild(traits);
      }

      const mWrap = el('div', 'dao-skill-mastery');
      const mMeta = el('div', 'dao-skill-mastery-meta');
      const isMax = b.level >= b.maxLv;
      mMeta.append(el('span', '', 'Huyết mạch'), el('span', 'tabular', isMax ? 'Đỉnh phong' : `${b.xp}/100`));
      const mTrack = el('div', 'dao-skill-mastery-track');
      const mFill = el('div', 'dao-skill-mastery-fill');
      mFill.style.transform = `scaleX(${isMax ? 1 : Math.max(0, Math.min(1, Number(b.xp) / 100))})`;
      mTrack.appendChild(mFill);
      mWrap.append(mMeta, mTrack);
      card.appendChild(mWrap);

      const btns = el('div', 'dao-skill-btns');
      for (const f of b.feedOptions || []) {
        btns.appendChild(this.beastCommandButton(`${f.nameVi} (${f.qty})`, {
          id: `beast:feed:${b.id}:${f.itemId}`,
          label: `Cho ${b.nameVi} ăn ${f.nameVi}`,
          cost: `1 ${f.nameVi}`,
        }));
      }
      if (b.injuredDaysLeft <= 0 || b.deployed) {
        btns.appendChild(this.beastCommandButton(b.deployed ? 'Cho nghỉ' : 'Xuất trận', {
          id: `beast:deploy:${b.id}`,
          label: b.deployed ? `Cho ${b.nameVi} nghỉ` : `${b.nameVi} xuất trận`,
        }, b.deployed ? 'btn btn-sm btn-ghost' : 'btn btn-sm btn-seal'));
      }
      if (b.canEvolve) {
        for (const evo of b.evolutions || []) {
          if (!evo.unlocked) continue;
          btns.appendChild(this.beastCommandButton(`Tiến hóa: ${evo.nameVi}`, {
            id: `beast:evolve:${b.id}:${evo.code}`,
            label: `Tiến hóa ${b.nameVi} thành ${evo.nameVi}`,
            cost: evo.roleNameVi,
          }, `btn btn-sm btn-seal${evo.isHidden ? ' dao-beast-hidden-evo' : ''}`));
        }
      }
      btns.appendChild(this.beastCommandButton('Phóng sinh', { id: `beast:release:${b.id}`, label: `Phóng sinh ${b.nameVi}` }, 'btn btn-sm btn-ghost dao-beast-release'));
      card.appendChild(btns);
      wrap.appendChild(card);
    }
    return wrap;
  }

  renderDaoResistancesTitles(view) {
    const resistances = Array.isArray(view?.resistances) ? view.resistances : [];
    const titles = Array.isArray(view?.titles) ? view.titles : [];
    const wrap = el('section', 'dao-sheet-skills dao-sheet-trials');
    const head = el('div', 'dao-skills-head');
    head.appendChild(el('h3', 'section-heading', 'Kháng Tính & Đạo Hiệu'));
    wrap.appendChild(head);
    if (resistances.length > 0) {
      const row = el('div', 'dao-trial-chips');
      for (const r of resistances) {
        const chip = el('span', `dao-trial-chip tabular${r.isApex ? ' is-apex' : ''}`, `${r.nameVi} Tầng ${r.lv}`);
        chip.title = `${r.summaryVi}${r.isApex ? '' : ` · ${r.xp}/${r.maxXp} lịch luyện`}`;
        row.appendChild(chip);
      }
      wrap.appendChild(row);
    }
    if (titles.length > 0) {
      const row = el('div', 'dao-trial-titles');
      for (const t of titles) {
        const pill = el('span', `dao-title-pill${t.isTaboo ? ' is-taboo' : ''}`, t.nameVi);
        pill.title = `${t.isTaboo ? 'Cấm kỵ · ' : ''}${t.summaryVi}`;
        row.appendChild(pill);
      }
      wrap.appendChild(row);
    }
    return wrap;
  }

  renderDaoMethods(methods) {
    const primary = methods?.primary || null;
    const aux = Array.isArray(methods?.aux) ? methods.aux : [];
    const reserve = Array.isArray(methods?.reserve) ? methods.reserve : [];
    const maxAux = Number(methods?.maxAuxSlots) || 0;
    const resonances = Array.isArray(methods?.resonances) ? methods.resonances : [];

    const wrap = el('section', 'dao-sheet-skills dao-sheet-methods');
    const head = el('div', 'dao-skills-head');
    head.appendChild(el('h3', 'section-heading', `Tâm Pháp (${primary ? 1 : 0} Chủ Tu${maxAux > 0 ? ` · ${aux.length}/${maxAux} Phụ Tu` : ''})`));
    wrap.appendChild(head);
    if (!primary && aux.length === 0 && reserve.length === 0) {
      wrap.appendChild(el('p', 'section-note', 'Chưa có tâm pháp nào. Tĩnh tọa, du ngoạn, vào bí cảnh hay Liệt Phùng đều có thể ngộ ra.'));
      return wrap;
    }

    if (resonances.length > 0) {
      const resBar = el('div', 'dao-method-resonances');
      for (const r of resonances) {
        const tag = el('span', 'dao-skill-tag is-grade', `✦ ${r.nameVi}`);
        tag.title = r.descVi;
        resBar.appendChild(tag);
      }
      wrap.appendChild(resBar);
    }

    const renderCard = (m, isPrimary) => {
      const card = el('div', `dao-skill-slot is-filled${isPrimary ? ' is-primary-method' : ''}`);
      const top = el('div', 'dao-skill-top');
      const name = el('strong', 'dao-skill-name', m.nameVi);
      name.appendChild(helpButton(m.nameVi, [m.descVi, `Nội tại khi Chủ Tu: ${m.primaryPassiveVi}`, `Nguồn: ${m.sourceVi}`]));
      top.appendChild(name);
      const badges = el('div', 'dao-skill-badges');
      badges.append(
        el('span', `dao-skill-tag${isPrimary ? ' is-grade' : ''}`, isPrimary ? '★ Chủ Tu' : '◆ Phụ Tu'),
        el('span', 'dao-skill-tag', m.elementVi),
        el('span', 'dao-skill-tag', m.gradeVi),
        el('span', 'dao-skill-tag', `Lĩnh hội ${m.comprehensionPct ?? 0}% (${(m.affixes || []).length}/${m.maxAffixSlots || 4})`)
      );
      top.appendChild(badges);
      card.appendChild(top);
      card.appendChild(el('p', 'dao-skill-effect', m.statsVi));

      if (Array.isArray(m.affixes) && m.affixes.length > 0) {
        const affixRow = el('div', 'dao-method-affixes');
        for (const a of m.affixes) {
          const pill = el('button', `dao-affix-pill is-${a.tier}`, a.nameVi);
          pill.type = 'button';
          pill.title = `[${a.tierVi}] ${a.summaryVi} · Bấm để ${a.tier === 'flaw' ? 'tẩy khuyết' : 'tẩy vận'}`;
          pill.addEventListener('click', () => this.triggerCommand({
            id: `method:reforge:${m.code}:${a.index}`,
            label: `${a.tier === 'flaw' ? 'Tẩy khuyết' : 'Tẩy vận'} ${a.nameVi}`,
            requiresQuantity: false,
            hasPreview: true,
            cost: 'Thanh Tâm Đan / 1 Ngộ Đạo',
          }));
          affixRow.appendChild(pill);
        }
        card.appendChild(affixRow);
      }

      const mWrap = el('div', 'dao-skill-mastery');
      const mMeta = el('div', 'dao-skill-mastery-meta');
      mMeta.append(
        el('span', '', `Tầng ${m.layer}/${m.maxLayer}`),
        el('span', 'tabular', m.isMax ? 'Đại Viên Mãn' : `${m.xp}/${m.maxXp}`)
      );
      const mTrack = el('div', 'dao-skill-mastery-track');
      const mFill = el('div', 'dao-skill-mastery-fill');
      const ratio = m.isMax ? 1 : Math.max(0, Math.min(1, Number(m.xp) / Math.max(1, Number(m.maxXp))));
      mFill.style.transform = `scaleX(${ratio})`;
      mTrack.appendChild(mFill);
      mWrap.append(mMeta, mTrack);
      card.appendChild(mWrap);

      const btns = el('div', 'dao-skill-btns');
      if (!m.isMax) {
        const trBtn = el('button', 'btn btn-sm btn-ghost', 'Luyện tầng');
        trBtn.type = 'button';
        trBtn.addEventListener('click', () => this.triggerCommand({
          id: `method:train:${m.code}`,
          label: `Luyện ${m.nameVi}`,
          requiresQuantity: false,
          hasPreview: true,
          cost: `${m.qiCost} khí`,
        }));
        btns.appendChild(trBtn);
      }
      if (m.canComprehend) {
        const cpBtn = el('button', 'btn btn-sm btn-ghost', 'Tham ngộ');
        cpBtn.type = 'button';
        cpBtn.addEventListener('click', () => this.triggerCommand({
          id: `method:comprehend:${m.code}`,
          label: `Tham ngộ ${m.nameVi}`,
          requiresQuantity: false,
          hasPreview: true,
          cost: 'Đạo Kinh / 2 Ngộ Đạo',
        }));
        btns.appendChild(cpBtn);
      }
      if (Number.isInteger(m.flawIndex) && m.flawIndex >= 0) {
        const rfBtn = el('button', 'btn btn-sm btn-ghost', 'Tẩy khuyết');
        rfBtn.type = 'button';
        rfBtn.addEventListener('click', () => this.triggerCommand({
          id: `method:reforge:${m.code}:${m.flawIndex}`,
          label: `Tẩy khuyết ${m.nameVi}`,
          requiresQuantity: false,
          hasPreview: true,
          cost: 'Thanh Tâm Đan / 1 Ngộ Đạo',
        }));
        btns.appendChild(rfBtn);
      }
      if (!isPrimary) {
        const pBtn = el('button', 'btn btn-sm btn-seal', 'Đặt Chủ Tu');
        pBtn.type = 'button';
        pBtn.addEventListener('click', () => this.triggerCommand({
          id: `method:equip_primary:${m.code}`,
          label: `Đặt ${m.nameVi} làm Chủ Tu`,
          requiresQuantity: false,
          hasPreview: true,
        }));
        btns.appendChild(pBtn);
      }
      const unBtn = el('button', 'btn btn-sm', 'Tháo');
      unBtn.type = 'button';
      unBtn.addEventListener('click', () => this.triggerCommand({
        id: `method:unequip:${m.code}`,
        label: `Tháo ${m.nameVi}`,
        requiresQuantity: false,
        hasPreview: true,
      }));
      btns.appendChild(unBtn);
      card.appendChild(btns);
      return card;
    };

    const slots = el('div', 'dao-skill-slots');
    if (primary) slots.appendChild(renderCard(primary, true));
    for (const a of aux) slots.appendChild(renderCard(a, false));
    if (slots.childElementCount > 0) wrap.appendChild(slots);

    if (reserve.length > 0) {
      const lib = el('div', 'dao-skill-library');
      const group = el('div', 'dao-skill-lib-group');
      group.appendChild(el('h4', 'dao-skill-lib-title', 'Tâm pháp đã lĩnh ngộ'));
      for (const r of reserve) {
        const row = el('div', 'dao-skill-lib-row');
        const info = el('div', 'dao-skill-lib-info');
        info.append(
          el('strong', '', `${r.nameVi} (${r.gradeVi})`),
          el('span', 'dao-sheet-note', `Tầng ${r.layer}/${r.maxLayer} · ${r.elementVi} · ${r.statsVi}`)
        );
        const acts = el('div', 'dao-skill-lib-acts');
        const pBtn = el('button', 'btn btn-sm btn-seal', 'Đặt Chủ Tu');
        pBtn.type = 'button';
        pBtn.addEventListener('click', () => this.triggerCommand({
          id: `method:equip_primary:${r.code}`,
          label: `Đặt ${r.nameVi} làm Chủ Tu`,
          requiresQuantity: false,
          hasPreview: true,
        }));
        acts.appendChild(pBtn);
        if (maxAux > 0 && aux.length < maxAux) {
          const aBtn = el('button', 'btn btn-sm', 'Lắp Phụ Tu');
          aBtn.type = 'button';
          aBtn.addEventListener('click', () => this.triggerCommand({
            id: `method:equip_aux:${r.code}`,
            label: `Lắp ${r.nameVi} làm Phụ Tu`,
            requiresQuantity: false,
            hasPreview: true,
          }));
          acts.appendChild(aBtn);
        }
        row.append(info, acts);
        group.appendChild(row);
      }
      lib.appendChild(group);
      wrap.appendChild(lib);
    }

    return wrap;
  }

  skillTrackRow(label, value, ratio, train = false) {
    const wrap = el('div', 'dao-skill-mastery');
    const meta = el('div', 'dao-skill-mastery-meta');
    meta.append(el('span', '', label), el('span', 'tabular', value));
    const track = el('div', 'dao-skill-mastery-track');
    const fill = el('div', train ? 'dao-skill-mastery-fill is-train' : 'dao-skill-mastery-fill');
    fill.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio))})`;
    track.appendChild(fill);
    wrap.append(meta, track);
    return wrap;
  }

  appendSkillProgress(card, mastery) {
    const m = mastery || {};
    const masteryRatio = m.isMax ? 1 : Math.max(0, Math.min(1, Number(m.xp) / Math.max(1, Number(m.maxXp) || 30)));
    const trainRatio = m.trainIsMax ? 1 : Math.max(0, Math.min(1, Number(m.trainXp) / Math.max(1, Number(m.trainMaxXp) || 30)));
    const masteryValue = m.isMax ? 'Hóa Cảnh' : m.atBottleneck ? `Bình cảnh · ${m.breakthroughPct}%` : `${m.xp ?? 0}/${m.maxXp ?? 30}`;
    const trainValue = m.trainIsMax ? 'Luyện Hóa' : m.trainAtBottleneck ? `Bình cảnh · ${m.trainBreakthroughPct}%` : `${m.trainXp ?? 0}/${m.trainMaxXp ?? 30}`;
    const speed = Number(m.trainSpeedPct) > 0 ? ` · +${m.trainSpeedPct}%` : '';
    card.append(
      this.skillTrackRow(`Thông thạo · ${m.nameVi || 'Sơ Nhập'}`, masteryValue, masteryRatio),
      this.skillTrackRow(`Luyện · ${m.trainNameVi || 'Sơ Luyện'}${speed}`, trainValue, trainRatio, true),
    );
  }

  skillPracticeButton(sk, mastery) {
    const m = mastery || {};
    if (m.trainIsMax) return null;
    const breaking = Boolean(m.trainAtBottleneck);
    const btn = el('button', 'btn btn-sm btn-ghost', breaking ? 'Đột phá luyện' : 'Luyện');
    btn.type = 'button';
    btn.addEventListener('click', () => this.triggerCommand({
      id: `practice_skill:${sk.code}`,
      label: breaking ? `Đột phá luyện ${sk.nameVi}` : `Luyện ${sk.nameVi}`,
      requiresQuantity: false,
      hasPreview: true,
      cost: breaking ? `${m.trainBreakthroughPct}% · -10 thể lực` : '-10 thể lực',
    }));
    return btn;
  }

  skillBreakthroughButton(sk, mastery) {
    const m = mastery || {};
    if (!m.atBottleneck) return null;
    const btn = el('button', 'btn btn-sm btn-seal', 'Đột phá');
    btn.type = 'button';
    btn.addEventListener('click', () => this.triggerCommand({
      id: `breakthrough_skill:${sk.code}`,
      label: `Đột phá ${sk.nameVi}`,
      requiresQuantity: false,
      hasPreview: true,
      cost: `${m.breakthroughPct}% · -10 thể lực`,
    }));
    return btn;
  }

  renderDaoSkills(skills) {
    const equipped = Array.isArray(skills?.equipped) ? skills.equipped : [];
    const unequipped = Array.isArray(skills?.unequipped) ? skills.unequipped : [];
    const comprehendable = Array.isArray(skills?.comprehendable) ? skills.comprehendable : [];
    const learnable = comprehendable.filter((sk) => sk.unlocked);
    const fusionCandidates = Array.isArray(skills?.fusionCandidates) ? skills.fusionCandidates : [];
    const activeCombos = Array.isArray(skills?.combos?.activeCombos) ? skills.combos.activeCombos : [];
    const maxSlots = Number(skills?.maxSlots) || 3;

    const wrap = el('section', 'dao-sheet-skills');
    const head = el('div', 'dao-skills-head');
    head.appendChild(el('h3', 'section-heading', `Kỹ năng chiến đấu (${equipped.length}/${maxSlots})`));
    wrap.appendChild(head);

    if (Array.isArray(skills?.buildPresets)) {
      const strip = el('section', 'preset-strip');
      for (const [slot, label] of [[1, 'Săn Quái'], [2, 'Diệt Boss'], [3, 'Lôi Đài']]) {
        const preset = skills.buildPresets.find((item) => Number(item?.slot) === slot) || {};
        const card = el('div', 'preset-card');
        card.appendChild(el('strong', '', preset.labelVi || label));
        const actions = el('div', 'preset-actions');
        for (const [verb, action] of [['Lưu', 'save'], ['Nạp', 'load']]) {
          const button = el('button', 'btn btn-sm btn-ghost', verb);
          button.type = 'button';
          button.disabled = action === 'load' && !preset.saved;
          button.addEventListener('click', () => this.triggerCommand({ id: `preset:${action}:${slot}` }));
          actions.appendChild(button);
        }
        card.append(actions);
        strip.appendChild(card);
      }
      wrap.appendChild(strip);
    }

    const activeStance = skills?.tacticalPlan?.stance || 'balanced';
    const tactics = el('div', 'tactics-strip');
    tactics.appendChild(el('strong', '', 'Chiến Thuật Thực Chiến'));
    for (const [stance, label] of [['balanced', 'Cân bằng'], ['burst', 'Toàn lực'], ['guard', 'Thủ chắc'], ['focus_heal', 'Ưu tiên hồi']]) {
      const active = stance === activeStance;
      const button = el('button', `btn btn-sm${active ? ' btn-seal' : ' btn-ghost'}`, label);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(active));
      button.addEventListener('click', () => this.triggerCommand({ id: `skill:tactics:${stance}` }));
      tactics.appendChild(button);
    }
    wrap.appendChild(tactics);
    if (skills?.woodenDummyPreview) {
      const preview = skills.woodenDummyPreview;
      const dummy = el('section', 'dummy-dps-card');
      dummy.appendChild(el('strong', '', `Mộc Nhân Thí Kiếm · ${preview.turns ?? 10} hiệp (${preview.totalDamage ?? 0} ST)`));
      const grid = el('div', 'dummy-dps-grid');
      const avgDps = Math.round(Number(preview.avgDpsPerTurn ?? preview.dpsPerTurn ?? 0));
      const sustain = Math.round(Number(preview.totalHeal || 0) + Number(preview.totalShield || 0));
      const triggers = Array.isArray(preview.sealTriggers) ? preview.sealTriggers.length : Number(preview.sealsTriggered || 0);
      for (const [label, value] of [['DPS/hiệp', avgDps], ['Hồi/Thuẫn', sustain], ['Đạo Vực', preview.domainActivations ?? 0], ['Phụ Ấn kích', triggers]]) {
        grid.appendChild(el('span', '', `${label}: ${value}`));
      }
      const retry = el('button', 'btn btn-sm btn-ghost', 'Thử lại');
      retry.type = 'button';
      retry.addEventListener('click', () => this.triggerCommand({ id: 'skill:dummy:run' }));
      dummy.append(grid, retry);
      wrap.appendChild(dummy);
    }

    if (activeCombos.length > 0) {
      const comboBar = el('div', 'dao-method-resonances');
      for (const c of activeCombos) {
        const tag = el('button', 'dao-skill-tag is-grade', `✦ Liên chiêu: ${c.nameVi}`);
        tag.type = 'button';
        comboBar.appendChild(attachTip(tag, [c.summaryVi], c.nameVi));
      }
      wrap.appendChild(comboBar);
    }

    const slots = el('div', 'dao-skill-slots');
    for (const sk of equipped) {
      const m = sk.mastery || { rank: 1, nameVi: 'Sơ Nhập', xp: 0, maxXp: 30, isMax: false, trainRank: 1, trainNameVi: 'Sơ Luyện', trainXp: 0, trainMaxXp: 30 };
      const card = el('div', `dao-skill-slot is-filled${sk.isPinned ? ' is-primary-method' : ''}`);
      const top = el('div', 'dao-skill-top');
      const title = el('div', 'dao-skill-title');
      title.append(el('strong', 'dao-skill-name', sk.nameVi), skillTagRow(sk));
      top.append(skillEmblem(sk), title);
      card.appendChild(top);
      if (sk.effectSummaryVi) card.appendChild(el('p', 'dao-skill-effect', `${sk.effectSummaryVi} · +${sk.powerBonus ?? 4} lực`));
      this.appendSkillProgress(card, m);

      const catalog = Array.isArray(skills?.supportSealsCatalog) ? skills.supportSealsCatalog : [];
      const catalogById = new Map(catalog.map((s) => [String(s.id || s.code || ''), s]));
      const rawSeals = Array.isArray(sk.supportSeals) ? sk.supportSeals : (Array.isArray(sk.seals) ? sk.seals : []);
      const seals = rawSeals.map((entry) => {
        if (typeof entry === 'string') {
          const found = catalogById.get(entry);
          return found ? { id: found.id, nameVi: found.nameVi, descVi: found.descVi || '' } : { id: entry, nameVi: entry, descVi: '' };
        }
        return entry;
      }).filter(Boolean);
      const equippedIds = new Set(seals.map((s) => String(s.id || s.code || '')));
      const sealBar = el('div', 'skill-seal-bar');
      sealBar.appendChild(el('span', 'dao-sheet-note', `Phụ Ấn ${seals.length}/${Number(sk.maxSealSlots) || 0}`));
      for (const seal of seals) {
        const sealId = String(seal.id || seal.code || '');
        const chip = el('button', 'skill-seal-chip is-active', `${seal.nameVi} · ${seal.rankLabelVi || `C${seal.tier || 1}`}${seal.corrupted ? ' · Dị' : ''}`);
        chip.type = 'button';
        attachTip(chip, [seal.scaledDescVi || seal.descVi || ''], seal.nameVi);
        chip.addEventListener('click', () => this.triggerCommand({ id: `skill:seal:unequip:${sk.code}:${sealId}` }));
        sealBar.appendChild(chip);
      }
      const pick = el('button', 'btn btn-sm btn-ghost seal-picker-trigger', 'Chọn & Nâng Phụ Ấn');
      pick.type = 'button'; pick.addEventListener('click', () => this.openSupportSealPicker(sk, skills, pick)); sealBar.appendChild(pick);
      card.appendChild(sealBar);

      const btns = el('div', 'dao-skill-btns');
      const pinBtn = el('button', `btn btn-sm${sk.isPinned ? ' btn-seal' : ' btn-ghost'}`, sk.isPinned ? 'Bỏ ghim' : 'Ghim');
      pinBtn.type = 'button';
      pinBtn.addEventListener('click', () => this.triggerCommand({
        id: `pin_skill:${sk.isPinned ? 'none' : sk.code}`,
        label: sk.isPinned ? 'Bỏ ghim chiêu chủ lực' : `Ghim ${sk.nameVi}`,
        requiresQuantity: false,
        hasPreview: true,
      }));
      const trainBtn = this.skillPracticeButton(sk, m);
      const breakBtn = this.skillBreakthroughButton(sk, m);
      const unequipBtn = el('button', 'btn btn-sm', 'Tháo');
      unequipBtn.type = 'button';
      unequipBtn.addEventListener('click', () => this.triggerCommand({
        id: `unequip_skill:${sk.code}`,
        label: `Tháo ${sk.nameVi}`,
        requiresQuantity: false,
        hasPreview: true,
      }));
      btns.append(pinBtn);
      if (trainBtn) btns.appendChild(trainBtn);
      if (breakBtn) btns.appendChild(breakBtn);
      btns.appendChild(unequipBtn);
      card.appendChild(btns);
      if (sk.canEvolve && !sk.evolution) {
        const evoRow = el('div', 'dao-method-affixes');
        for (const [bCode, bLabel] of [['fierce', 'Sát Phạt'], ['refined', 'Viên Dung'], ['elemental', 'Chân Ý']]) {
          const eBtn = el('button', 'dao-affix-pill is-spirit', bLabel);
          eBtn.type = 'button';
          eBtn.title = `Thức tỉnh ${bLabel} (miễn phí lần đầu)`;
          eBtn.addEventListener('click', () => this.triggerCommand({
            id: `evolve_skill:${sk.code}:${bCode}`,
            label: `Thức tỉnh ${bLabel} · ${sk.nameVi}`,
            requiresQuantity: false,
            hasPreview: true,
          }));
          evoRow.appendChild(eBtn);
        }
        card.appendChild(evoRow);
      }
      slots.appendChild(card);
    }
    if (equipped.length > 0) wrap.appendChild(slots);
    if (equipped.length < maxSlots) {
      const free = el('div', 'dao-slot-free');
      for (let i = equipped.length; i < maxSlots; i += 1) free.appendChild(el('span', '', `Ô ${i + 1} · Trống`));
      wrap.append(free, el('p', 'dao-sheet-note', unequipped.length > 0
        ? 'Bấm Trang bị ở chiêu đã học để lắp vào ô trống.'
        : 'Lĩnh ngộ một chiêu bên dưới, hoặc mua ở Phường Thị.'));
    }

    if (unequipped.length > 0 || learnable.length > 0 || fusionCandidates.length > 0) {
      const lib = el('div', 'dao-skill-library');
      if (fusionCandidates.length > 0) {
        const group = el('div', 'dao-skill-lib-group');
        group.appendChild(el('h4', 'dao-skill-lib-title', 'Dung Hợp Tự Sáng Tuyệt Kỹ'));
        for (const pair of fusionCandidates) {
          const row = el('div', 'dao-skill-lib-row');
          const info = el('div', 'dao-skill-lib-info');
          info.append(
            el('strong', '', pair.labelVi),
            el('span', 'dao-sheet-note', `${pair.previewVi} · 2 Ngộ Đạo, 25 linh khí`)
          );
          const acts = el('div', 'dao-skill-lib-acts');
          const fBtn = el('button', 'btn btn-sm btn-seal', 'Dung hợp');
          fBtn.type = 'button';
          fBtn.addEventListener('click', () => this.triggerCommand({
            id: `fuse_skill:${pair.codeA}:${pair.codeB}`,
            label: `Dung hợp ${pair.labelVi}`,
            requiresQuantity: false,
            hasPreview: true,
            cost: '2 Ngộ Đạo · 25 khí',
          }));
          acts.appendChild(fBtn);
          row.append(info, acts);
          group.appendChild(row);
        }
        lib.appendChild(group);
      }
      if (unequipped.length > 0) {
        const group = el('div', 'dao-skill-lib-group');
        group.appendChild(el('h4', 'dao-skill-lib-title', 'Chiêu đã học'));
        for (const sk of unequipped) {
          const m = sk.mastery || { rank: 1, nameVi: 'Sơ Nhập', trainNameVi: 'Sơ Luyện' };
          const row = el('div', 'dao-skill-lib-row');
          const info = el('div', 'dao-skill-lib-info');
          const masteryNote = m.atBottleneck ? `Thông thạo bình cảnh · ${m.breakthroughPct}%` : `Thông thạo ${m.nameVi} ${m.xp ?? 0}/${m.maxXp ?? 30}`;
          const trainNote = m.trainIsMax ? 'Luyện Hóa' : m.trainAtBottleneck ? `Luyện bình cảnh · ${m.trainBreakthroughPct}%` : `Luyện ${m.trainNameVi || 'Sơ Luyện'} ${m.trainXp ?? 0}/${m.trainMaxXp ?? 30}`;
          info.append(
            el('strong', '', sk.nameVi),
            skillTagRow(sk),
            el('span', 'dao-sheet-note', `${masteryNote} · ${trainNote}`)
          );
          const acts = el('div', 'dao-skill-lib-acts');
          const eqBtn = el('button', 'btn btn-sm btn-seal', 'Trang bị');
          eqBtn.type = 'button';
          eqBtn.addEventListener('click', () => this.triggerCommand({
            id: `equip_skill:${sk.code}`,
            label: `Trang bị ${sk.nameVi}`,
            requiresQuantity: false,
            hasPreview: true,
          }));
          const prBtn = this.skillPracticeButton(sk, m);
          const breakBtn = this.skillBreakthroughButton(sk, m);
          acts.append(eqBtn);
          if (prBtn) acts.appendChild(prBtn);
          if (breakBtn) acts.appendChild(breakBtn);
          row.append(skillEmblem(sk), info, acts);
          group.appendChild(row);
        }
        lib.appendChild(group);
      }

      if (learnable.length > 0) {
        const group = el('div', 'dao-skill-lib-group');
        group.appendChild(el('h4', 'dao-skill-lib-title', 'Tự lĩnh ngộ'));
        for (const sk of learnable) {
          const row = el('div', 'dao-skill-lib-row');
          const info = el('div', 'dao-skill-lib-info');
          const name = el('strong', '', sk.nameVi);
          name.appendChild(helpButton(sk.nameVi, [
            `Mỗi lần thử tốn 10 thể lực. Tỉ lệ hiện tại ${sk.chancePct}%.`,
            'Dùng chiêu đã học cùng hệ để tăng cảm ngộ. Thử lại không tự tăng tỉ lệ.',
            `Có thể mua với giá ${sk.price} linh thạch ở Phường Thị.`,
          ]));
          info.append(name, skillTagRow(sk), el('span', 'dao-sheet-note', `${sk.effectSummaryVi} · Lĩnh ngộ ${sk.chancePct}%`));
          const acts = el('div', 'dao-skill-lib-acts');
          const btn = el('button', 'btn btn-sm btn-seal', 'Lĩnh ngộ');
          btn.type = 'button';
          btn.addEventListener('click', () => this.triggerCommand({
            id: `practice_skill:${sk.code}`,
            label: `Lĩnh ngộ ${sk.nameVi}`,
            requiresQuantity: false,
            hasPreview: true,
            cost: '-10 thể lực',
          }));
          acts.appendChild(btn);
          row.append(skillEmblem(sk), info, acts);
          group.appendChild(row);
        }
        lib.appendChild(group);
      }
      wrap.appendChild(lib);
    }

    return wrap;
  }

  openSupportSealPicker(sk, skills, trigger) {
    const rawCatalog = Array.isArray(skills?.supportSealsCatalog) ? skills.supportSealsCatalog : [];
    const catalog = rawCatalog.map((s) => (s?.progress ? { ...s, ...s.progress } : s));
    const equipped = (sk.supportSeals || sk.seals || []).map((item) => (typeof item === 'string' ? catalog.find((seal) => String(seal.id || seal.code) === item) : item)).filter(Boolean);
    const max = Number(sk.maxSealSlots) || 0;
    const backdrop = el('div', 'seal-picker-backdrop');
    const dialog = el('section', 'seal-picker-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', `Kho Phụ Ấn — ${sk.nameVi}`);
    const close = () => { backdrop.remove(); trigger?.focus(); document.removeEventListener('keydown', onKey); };
    const onKey = (event) => { if (event.key === 'Escape') close(); };
    const header = el('header', 'seal-picker-head');
    header.appendChild(el('strong', '', `Kho Phụ Ấn — ${sk.nameVi} (${equipped.length}/${max})`));
    const x = el('button', 'btn btn-sm btn-ghost', '×');
    x.type = 'button';
    x.setAttribute('aria-label', 'Đóng');
    x.addEventListener('click', close);
    header.appendChild(x);
    dialog.appendChild(header);
    const filters = el('nav', 'seal-picker-filters');
    const grid = el('div', 'seal-picker-grid');
    const categories = ['Tất cả', 'Công kích', 'Hình thái', 'Nguyên tố', 'Hộ thể & Hồi', 'Nhịp & Khí'];
    let filter = 'Tất cả';
    const filterButtons = [];
    const matchesFilter = (seal) => {
      if (filter === 'Tất cả') return true;
      const cat = String(seal.categoryLabelVi || seal.categoryVi || seal.category || '');
      if (filter === 'Hộ thể & Hồi') return ['sustain', 'defense', 'counter'].includes(seal.category) || /Hộ thể|Hồi phục|Phản kích/.test(cat);
      if (filter === 'Nhịp & Khí') return ['cycle', 'resource', 'burst'].includes(seal.category) || /Nhịp|Chiến khí|Bùng nổ/.test(cat);
      return cat.includes(filter);
    };
    const render = () => {
      for (const [cat, btn] of filterButtons) {
        const active = cat === filter;
        btn.className = `btn btn-sm${active ? ' btn-seal' : ' btn-ghost'}`;
        btn.setAttribute('aria-pressed', String(active));
      }
      grid.replaceChildren();
      for (const seal of catalog) {
        if (!matchesFilter(seal)) continue;
        const id = String(seal.id || seal.code || '');
        const isEquipped = equipped.some((item) => String(item.id || item.code) === id);
        const card = el('article', `seal-picker-card${isEquipped ? ' is-equipped' : ''}`);
        const head = el('div', 'seal-card-head');
        head.appendChild(el('strong', '', seal.nameVi || id));
        const badges = el('div', 'seal-card-badges');
        badges.append(
          el('span', 'seal-cat-badge', seal.categoryLabelVi || seal.category || ''),
          el('span', 'seal-tier-badge', seal.rankLabelVi || ['Nhất Phẩm', 'Nhị Phẩm', 'Tam Phẩm', 'Tứ Phẩm', 'Ngũ Phẩm'][(seal.tier || 1) - 1]),
        );
        if ((seal.copies || 1) > 1) badges.appendChild(el('span', 'seal-cat-badge', `×${seal.copies}`));
        if (seal.corrupted) badges.appendChild(el('span', 'seal-corrupt-badge', 'Dị Hóa'));
        head.appendChild(badges);
        card.append(head, el('p', 'seal-card-desc', `${seal.scaledDescVi || seal.descVi || ''}${seal.corrupted && seal.corruptTradeoffVi ? ` ${seal.corruptTradeoffVi}` : ''}`));
        const actions = el('div', 'seal-card-actions');
        const add = (label, command, cls = 'btn btn-sm btn-ghost') => {
          const button = el('button', cls, label);
          button.type = 'button';
          button.addEventListener('click', async () => { close(); await this.triggerCommand({ id: command }); });
          actions.appendChild(button);
        };
        if (isEquipped) add('Tháo', `skill:seal:unequip:${sk.code}:${id}`);
        else if (equipped.length < max) add('Khảm', `skill:seal:equip:${sk.code}:${id}`, 'btn btn-sm btn-seal');
        if (seal.canUpgrade !== false && (seal.tier || 1) < 5) add(`Nâng (${seal.upgradeCost?.cash ?? 120} LT · ${seal.upgradeCost?.essence ?? 4} TH)`, `skill:seal:upgrade:${id}`);
        if (seal.canCorrupt) add('Dị Hóa (12 TH)', `skill:seal:corrupt:${id}`);
        card.appendChild(actions);
        grid.appendChild(card);
      }
    };
    for (const category of categories) {
      const button = el('button', 'btn btn-sm btn-ghost', category);
      button.type = 'button';
      button.addEventListener('click', () => { filter = category; render(); });
      filterButtons.push([category, button]);
      filters.appendChild(button);
    }
    dialog.append(filters, grid);
    backdrop.appendChild(dialog);
    backdrop.addEventListener('click', (event) => { if (event.target === backdrop) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(backdrop);
    x.focus();
    render();
  }
}
