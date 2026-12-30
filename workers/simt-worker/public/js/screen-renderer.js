import { stripDiacritics } from '@kzxl/zerojs/text';
import { el, isCompactLayout, leaderRow, portrait } from './dom-utils.js';

function cmdClass(kind) {
  if (kind === 'Primary') return 'btn btn-sm btn-seal';
  if (kind === 'Danger') return 'btn btn-sm btn-danger';
  return 'btn btn-sm';
}

const QTY_PRESETS = [5, 10, 25];

/** Optional command fields: isMain (the one recommended action), group (label it is filed under, behind "Việc khác"). */
function planCommands(cmds) {
  const main = cmds.find((c) => c.isMain) || null;
  const common = cmds.filter((c) => c !== main && !c.group);
  const groups = new Map();
  for (const cmd of cmds) {
    if (cmd === main || !cmd.group) continue;
    if (!groups.has(cmd.group)) groups.set(cmd.group, []);
    groups.get(cmd.group).push(cmd);
  }
  return { main, common, groups, isPlanned: Boolean(main) || groups.size > 0 };
}

function plannedCmdClass(cmd, isMain) {
  if (isMain) return 'btn btn-sm btn-seal btn-main';
  if (cmd.kind === 'Danger') return 'btn btn-sm btn-danger';
  return cmd.kind === 'Ghost' ? 'btn btn-sm btn-ghost' : 'btn btn-sm';
}

function costLabel(cmd) {
  return cmd.cost ? `${cmd.label} (${cmd.cost})` : cmd.label;
}

/** row.progress as a word, a number and a thin bar. */
function progressBar(data) {
  const value = Number(data.value) || 0;
  const max = Number(data.max) || 0;
  const progress = el('div', 'row-progress-wrap');
  const meta = el('div', 'row-progress-meta');
  meta.appendChild(el('span', '', data.label || ''));
  meta.appendChild(el('span', 'tabular-nums', `${value}/${max}`));
  const track = el('div', 'row-progress-track');
  const fill = el('div', 'row-progress-fill');
  fill.style.transform = `scaleX(${Math.max(0, Math.min(1, max > 0 ? value / max : 0))})`;
  track.appendChild(fill);
  progress.append(meta, track);
  return progress;
}

function tagChip(data) {
  return data ? el('span', `row-flag is-${data.tone || 'good'}`, data.text) : null;
}

function rowFlag(row) {
  return tagChip(row.flag);
}

const PIPS = 5;

/** row.progress as five small marks, for places too small for a bar. */
function pips(data) {
  const value = Number(data.value) || 0;
  const filled = Math.ceil((value / (Number(data.max) || 100)) * PIPS);
  const node = el('span', 'pips');
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', `Giao tình ${value}/${data.max}`);
  for (let i = 0; i < PIPS; i++) node.appendChild(el('i', i < filled ? 'is-on' : ''));
  return node;
}

/** A person in the family tree. */
function treeNode(person, className = '') {
  const node = el('div', `tree-node ${className}`.trim());
  node.append(el('span', 'tree-role', person.role), portrait(person.portrait, person.name), el('span', 'tree-name', person.name));
  if (person.note) node.appendChild(el('span', 'tree-note', person.note));
  return node;
}

/** Optional screen.familyTree: player, spouse beside, heirs and disciples below on a dashed line (no shared blood). */
function familyTree(tree) {
  const wrap = el('div', 'family-tree');
  const couple = el('div', 'tree-couple');
  couple.appendChild(treeNode(tree.self, 'is-self'));
  if (tree.spouse) couple.append(el('span', 'tree-bond'), treeNode(tree.spouse));
  wrap.appendChild(couple);
  if (tree.below.length > 0) {
    const below = el('div', 'tree-below');
    for (const person of tree.below) below.appendChild(treeNode(person));
    if (tree.hiddenCount > 0) below.appendChild(treeNode({ role: 'Môn đồ', name: `Và ${tree.hiddenCount} người nữa`, portrait: null }, 'is-rest'));
    wrap.append(below, el('p', 'tree-legend', 'Nét đứt: thu nhận về, không cùng huyết thống.'));
  } else if (!tree.spouse) {
    wrap.appendChild(el('p', 'tree-legend', tree.emptyText));
  }
  return wrap;
}

const LONG_DETAIL = 110;
const MAX_DETAILS = 7;

function isFigure(value) {
  return /^[-+×]?\d/.test(value);
}

/** Columns of a row that say something its title does not. */
function cellFacts(sec, row) {
  const title = String(row.title || row.cells?.[0] || '');
  const withoutTitle = (text) => (title && text !== title && text.startsWith(title) ? text.slice(title.length).replace(/^[\s·(]+|\)$/g, '') : text);
  return (row.cells || [])
    .map((value, i) => ({ label: sec?.columns?.[i] || '', value: withoutTitle(String(value ?? '').trim()) }))
    .filter(({ value }) => value && value !== '—' && !(title.includes(value) && !isFigure(value)));
}

/** Panel facts: the row's own details plus every column they do not repeat; long texts go behind "Xem thêm". */
function splitDetails(sec, row) {
  const details = row.details || [];
  if (details.some((d) => d.isMore)) {
    return { shown: details.filter((d) => !d.isMore), more: details.filter((d) => d.isMore) };
  }
  const known = new Set(details.flatMap((d) => [d.label, String(d.value)]));
  const facts = cellFacts(sec, row).filter((f) => !known.has(f.label) && !known.has(f.value));
  const all = [...facts, ...details];
  const short = all.filter((d) => String(d.value).length <= LONG_DETAIL);
  const long = all.filter((d) => String(d.value).length > LONG_DETAIL);
  if (short.length === 0) return { shown: long, more: [] };
  return { shown: short.slice(0, MAX_DETAILS), more: [...short.slice(MAX_DETAILS), ...long] };
}

/** Commands safe to run straight from a row. Ones that need a quantity wait for the panel and its stepper. */
function quickCommands(cmds) {
  const { main, isPlanned } = planCommands(cmds);
  if (isPlanned) return main && !main.requiresQuantity ? [main] : [];
  const direct = cmds.filter((c) => !c.requiresQuantity);
  if (direct.length <= 2) return direct;
  return direct.filter((c) => c.kind === 'Primary').slice(0, 1);
}

export class ScreenRenderer {
  constructor({ bodyEl, appraisalEl, filterChipsEl, onCommand, onPreview, onRetry, onClearFilter, onFocusCity, onFocusRealm, onFocusGate }) {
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

    this.screen = null;
    this.query = '';
    this.activeChip = 'all';
    this.selectedRow = null;
    this.selectedSectionIdx = 0;
    this.selectedRowIdx = 0;
    this.qty = 1;
    this.previewSeq = 0;
    this.rowHaystackCache = new WeakMap();
    this.openDisclosures = new Map(); // key -> whether the player left it open
    this.groupBy = null;
  }

  setLoading() {
    this.appraisalEl.classList.add('hidden');
    this.bodyEl.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      this.bodyEl.appendChild(el('div', 'skeleton-row'));
    }
  }

  setError(message) {
    this.appraisalEl.classList.add('hidden');
    this.bodyEl.innerHTML = '';
    const panel = el('div', 'state-panel');
    panel.append(
      el('strong', '', 'Không thể tải màn hình'),
      el('p', '', message || 'Đã xảy ra lỗi ngoài ý muốn.')
    );
    const retry = el('button', 'btn btn-seal btn-sm', 'Thử lại');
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
    if (!chips || chips.length === 0) {
      this.filterChipsEl.classList.add('hidden');
      this.filterChipsEl.innerHTML = '';
      return;
    }
    this.filterChipsEl.classList.remove('hidden');
    this.filterChipsEl.innerHTML = '';
    if (!chips.some((c) => c.key === this.activeChip)) this.activeChip = 'all';
    // Chips that carry a count disappear at 0; a lone "all" chip filters nothing.
    const shown = chips.filter((c) => c.count !== 0 || c.key === this.activeChip);
    if (shown.length < 2) this.filterChipsEl.classList.add('hidden');
    for (const chip of shown) {
      const btn = el('button', `filter-chip${this.activeChip === chip.key ? ' is-active' : ''}`, chip.label);
      btn.type = 'button';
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

  /** 'tap' = a row opens the detail panel (default), 'none' = cards hold everything. */
  get detailMode() {
    return this.screen?.detailMode || 'tap';
  }

  createLocateBtn(row) {
    if (!row || (!row.focusGateId && !row.focusRealmCode && !row.focusCityId)) return null;
    const btn = el('button', 'btn btn-ghost btn-sm btn-locate', 'Định vị');
    btn.type = 'button';
    btn.title = row.focusGateId
      ? 'Bay tới Liệt Phùng Bí Cảnh trên bản đồ'
      : row.focusRealmCode
        ? 'Bay tới huyền cảnh trên bản đồ'
        : 'Bay tới thành trì trên bản đồ';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (row.focusGateId) this.onFocusGate?.(row.focusGateId);
      else if (row.focusRealmCode) this.onFocusRealm?.(row.focusRealmCode);
      else if (row.focusCityId) this.onFocusCity?.(row.focusCityId);
    });
    return btn;
  }

  render(screen, { keepSelection = false } = {}) {
    const scrollTop = keepSelection ? this.bodyEl.scrollTop : 0;
    this.screen = screen;
    this.bodyEl.innerHTML = '';

    if (!keepSelection) {
      this.selectedSectionIdx = 0;
      this.selectedRowIdx = 0;
      this.selectedRow = null;
      this.qty = 1;
      this.openDisclosures.clear();
    }

    if (!screen) {
      this.renderFilterChips([]);
      this.appraisalEl.classList.add('hidden');
      return;
    }

    this.renderFilterChips(screen.filterChips || []);

    if (!screen.isUnlocked) {
      const warn = el('div', 'advice-bar is-warn', `Chưa mở khóa: ${screen.lockCondition}. ${screen.lockAdvice || ''}`);
      this.bodyEl.appendChild(warn);
    }

    if (screen.metrics && screen.metrics.length > 0) {
      const strip = el('div', 'metrics-strip');
      for (const m of screen.metrics) {
        const box = el('div', `metric-box is-${m.tone || 'Neutral'}`);
        box.append(el('div', 'metric-label', m.label), el('div', 'metric-value', m.value));
        if (m.hint) box.appendChild(el('div', 'metric-hint', m.hint));
        strip.appendChild(box);
      }
      this.bodyEl.appendChild(strip);
    }

    if (screen.recommendation) {
      this.bodyEl.appendChild(el('div', 'advice-bar', screen.recommendation));
    }

    for (const alert of screen.alerts || []) {
      const cls = alert.level === 'Critical' || alert.level === 'Warning' ? 'advice-bar is-warn' : 'advice-bar';
      this.bodyEl.appendChild(el('div', cls, alert.message));
    }

    if (screen.familyTree) this.bodyEl.appendChild(familyTree(screen.familyTree));

    if (screen.commands && screen.commands.length > 0) {
      const bar = el('div', 'global-cmd-bar');
      for (const cmd of screen.commands) {
        const label = cmd.cost ? `${cmd.label} (${cmd.cost})` : cmd.label;
        const btn = el('button', cmdClass(cmd.kind), label);
        btn.type = 'button';
        btn.addEventListener('click', () => this.triggerCommand(cmd));
        bar.appendChild(btn);
      }
      this.bodyEl.appendChild(bar);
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
    let tradeGrid = null;
    let tradeMain = null;
    let tradeSide = null;
    if (isTradeWorkspace) {
      tradeGrid = el('div', 'trade-workspace-grid');
      tradeMain = el('div', 'trade-col-main');
      tradeSide = el('div', 'trade-col-side');
      tradeGrid.append(tradeMain, tradeSide);
      this.bodyEl.appendChild(tradeGrid);
    }

    sections.forEach((sec, sIdx) => {
      const allRows = sec.rows || [];
      totalRowsCount += allRows.length;
      const filteredRows = this.filterRows(allRows);
      renderedRowsCount += filteredRows.length;
      const isFiltering = Boolean(this.query) || this.activeChip !== 'all';
      if (filteredRows.length === 0 && (sec.isHiddenWhenEmpty || isFiltering)) return;

      const block = el('div', 'section-block');
      if (!sec.isHeadingHidden) block.appendChild(el('h3', 'section-heading', sec.heading));

      const targetContainer = isTradeWorkspace ? (sIdx === 0 ? tradeMain : tradeSide) : this.bodyEl;

      if (filteredRows.length === 0) {
        block.appendChild(el('p', 'section-note', sec.emptyText || 'Danh sách hiện đang trống.'));
        targetContainer.appendChild(block);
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
        if (sec.groupings) return this.renderRelationSection(sec, items, sIdx, isFiltering);
        if (sec.viewMode === 'RankingBoard') return this.renderRankingSection(items, sIdx);
        return this.detailMode === 'none' ? this.renderCardsSection(sec, items, sIdx) : this.renderRowsSection(sec, items, sIdx);
      };
      // Rows marked isMore fold away until the player filters or asks for them.
      const moreRows = isFiltering ? [] : filteredRows.filter((entry) => entry.row.isMore);
      const mainRows = moreRows.length > 0 ? filteredRows.filter((entry) => !entry.row.isMore) : filteredRows;
      if (mainRows.length > 0) block.appendChild(renderItems(mainRows));
      else if (sec.emptyText) block.appendChild(el('p', 'section-note', sec.emptyText));
      if (moreRows.length > 0) {
        const more = this.disclosure(`sec:${sIdx}`, `${sec.moreLabel || 'Xem thêm'} (${moreRows.length})`);
        more.appendChild(renderItems(moreRows));
        block.appendChild(more);
      }

      targetContainer.appendChild(block);
    });

    if (renderedRowsCount === 0 && totalRowsCount > 0 && (this.query || this.activeChip !== 'all')) {
      const clearBtn = el('button', 'btn btn-sm', 'Xóa bộ lọc');
      clearBtn.type = 'button';
      clearBtn.addEventListener('click', () => {
        this.activeChip = 'all';
        this.onClearFilter?.();
      });
      const hint = el('div', 'state-panel');
      hint.append(el('strong', '', 'Không tìm thấy kết quả'), el('p', '', 'Không có mục nào khớp bộ lọc hiện tại.'), clearBtn);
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
    } else if (!selectionValid && firstVisibleRow) {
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
    rows.forEach((row, origIdx) => {
      if (this.activeChip !== 'all') {
        const tags = Array.isArray(row.tags) ? row.tags : [];
        if (!tags.includes(this.activeChip)) return;
      }
      if (!this.query) {
        out.push({ row, origIdx });
        return;
      }
      let haystack = this.rowHaystackCache.get(row);
      if (haystack === undefined) {
        haystack = stripDiacritics([
          row.title || '',
          row.subtitle || '',
          ...(row.cells || []),
          ...(row.details || []).map((d) => `${d.label} ${d.value}`)
        ].join(' ')).toLowerCase();
        this.rowHaystackCache.set(row, haystack);
      }
      if (haystack.includes(this.query)) {
        out.push({ row, origIdx });
      }
    });
    return out;
  }

  /** The one list style: name and key figures on a compact row, everything else a tap away in the detail panel. */
  renderRowsSection(sec, items, sIdx) {
    const list = el('div', 'row-list');
    for (const { row, origIdx } of items) {
      const card = el('article', `row-card${row.isMuted ? ' is-muted' : ''}`);
      card.dataset.sidx = String(sIdx);
      card.dataset.ridx = String(origIdx);
      if (row.rarityHint) card.dataset.rarity = String(row.rarityHint).toLowerCase();

      const open = el('button', 'row-open');
      open.type = 'button';
      const title = el('span', 'row-title', row.title || row.cells[0] || '—');
      const flag = rowFlag(row);
      if (flag) title.appendChild(flag);
      open.appendChild(title);
      const facts = cellFacts(sec, row);
      if (facts.length > 0) {
        const line = el('span', 'row-facts');
        for (const fact of facts) {
          const item = el('span', 'row-fact');
          if (isFigure(fact.value)) item.append(el('span', 'row-fact-label', `${fact.label} `));
          item.append(fact.value);
          line.appendChild(item);
        }
        open.appendChild(line);
      }
      card.appendChild(open);

      const quick = quickCommands(row.commands || []);
      const locateBtn = quick.length === 0 ? this.createLocateBtn(row) : null;
      if (quick.length > 0 || locateBtn) {
        const actions = el('div', 'row-actions');
        for (const cmd of quick) {
          const btn = el('button', cmdClass(cmd.kind), cmd.label);
          btn.type = 'button';
          if (cmd.cost) btn.appendChild(el('span', 'btn-cost', cmd.cost));
          btn.addEventListener('click', () => {
            this.selectRow(row, sIdx, origIdx);
            this.triggerCommand(cmd);
          });
          actions.appendChild(btn);
        }
        if (locateBtn) actions.appendChild(locateBtn);
        card.appendChild(actions);
      }

      card.addEventListener('click', (e) => {
        if (!e.target.closest('.row-actions')) this.selectRow(row, sIdx, origIdx);
      });
      list.appendChild(card);
    }
    return list;
  }

  /** Optional sec.root and sec.groupings: the player on top, people below in folding branches. */
  renderRelationSection(sec, items, sIdx, isFiltering) {
    const map = el('div', 'rel-map');
    const grouping = sec.groupings.find((g) => g.key === this.groupBy) || sec.groupings[0];

    const root = el('div', 'rel-root');
    const rootText = el('div', 'rel-text');
    const rootName = el('div', 'rel-name');
    rootName.append(el('span', 'self-tag', 'Ta'), sec.root.name);
    rootText.append(rootName, el('div', 'rel-line', sec.root.note));
    root.append(portrait(sec.root.portrait, sec.root.name), rootText);
    const sorter = el('div', 'rel-sort');
    sorter.setAttribute('role', 'group');
    sorter.setAttribute('aria-label', 'Xếp theo');
    sorter.appendChild(el('span', 'rel-sort-label', 'Xếp theo'));
    for (const option of sec.groupings) {
      const btn = el('button', `filter-chip${option === grouping ? ' is-active' : ''}`, option.label);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(option === grouping));
      btn.addEventListener('click', () => {
        this.groupBy = option.key;
        this.render(this.screen, { keepSelection: true });
        this.bodyEl.querySelector('.rel-sort .is-active')?.focus({ preventScroll: true });
      });
      sorter.appendChild(btn);
    }
    map.append(sorter, root);

    const branches = el('div', 'rel-branches');
    for (const group of grouping.groups) {
      const members = items.filter(({ row }) => row.groupKeys?.[grouping.key] === group.key);
      if (members.length === 0) continue;
      const label = el('span', 'rel-group-label', group.label);
      const branch = this.disclosure(`rel:${group.key}`, label, `rel-group is-${group.tone || 'plain'}`, { isOpen: group.isOpen, isForced: isFiltering });
      if (group.note && !isFiltering) label.after(el('span', 'rel-group-note', group.note));
      branch.querySelector('summary').appendChild(el('span', 'rel-count', String(members.length)));
      const cards = el('div', 'rel-cards');
      for (const { row, origIdx } of members) cards.appendChild(this.personCard(row, sIdx, origIdx));
      branch.appendChild(cards);
      const joint = el('div', 'rel-branch'); // carries the connector line
      joint.appendChild(branch);
      branches.appendChild(joint);
    }
    map.appendChild(branches);
    return map;
  }

  personCard(row, sIdx, origIdx) {
    const card = el('button', 'rel-card');
    card.type = 'button';
    card.dataset.sidx = String(sIdx);
    card.dataset.ridx = String(origIdx);
    const text = el('span', 'rel-text');
    const place = el('span', `rel-line${row.isHere ? ' is-here' : ''}`, row.place || '');
    text.append(el('span', 'rel-name', row.title), row.chip ? place : el('span', 'rel-line', row.subtitle || ''));
    const foot = el('span', 'rel-foot');
    if (!row.chip) foot.appendChild(place);
    for (const chip of [tagChip(row.chip), rowFlag(row)]) if (chip) foot.appendChild(chip);
    if (row.chip && row.progress) foot.appendChild(pips(row.progress));
    text.appendChild(foot);
    card.append(portrait(row.portrait, row.title), text);
    card.addEventListener('click', () => this.selectRow(row, sIdx, origIdx));
    return card;
  }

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

  renderCardsSection(sec, items, sIdx) {
    const grid = el('div', 'card-grid');
    const cols = sec.columns || [];
    for (const { row, origIdx } of items) {
      const card = el('article', 'paper-card');
      card.dataset.sidx = String(sIdx);
      card.dataset.ridx = String(origIdx);
      if (row.rarityHint) card.dataset.rarity = String(row.rarityHint).toLowerCase();
      if (row.isMuted) card.classList.add('is-muted');
      card.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        this.selectRow(row, sIdx, origIdx);
      });

      const title = el('div', 'paper-card-title', row.title || row.cells[0] || '—');
      const flag = rowFlag(row);
      if (flag) title.appendChild(flag);
      // Rows with a subtitle or text read as a short note instead of a list of columns.
      const isNote = row.subtitle !== undefined || row.text !== undefined;
      const head = el('div', 'paper-card-head');
      if (row.portrait !== undefined) head.appendChild(portrait(row.portrait, row.cells[0] || row.title));
      const names = el('div', 'rel-text');
      names.appendChild(title);
      if (row.subtitle) names.appendChild(el('div', 'paper-card-sub', row.subtitle));
      head.appendChild(names);
      card.appendChild(head);
      if (row.text) card.appendChild(el('p', 'paper-card-text', row.text));
      if (row.note) card.appendChild(el('div', 'paper-card-note', row.note));

      const startCol = row.title ? 0 : 1;
      for (let i = startCol; !isNote && i < Math.min(row.cells.length, startCol + 4); i++) {
        card.appendChild(leaderRow(cols[i] || `Mục ${i + 1}`, row.cells[i]));
      }

      if (row.progress && typeof row.progress === 'object') {
        card.appendChild(progressBar(row.progress));
      }

      const locateBtn = this.createLocateBtn(row);
      const plan = planCommands(row.commands || []);
      if (plan.isPlanned) {
        card.appendChild(this.renderPlannedCardActions(row, plan, locateBtn, () => this.selectRow(row, sIdx, origIdx)));
      } else if (row.commands?.length > 0 || locateBtn) {
        const actions = el('div', 'paper-card-actions');
        if (locateBtn) actions.appendChild(locateBtn);
        for (const cmd of row.commands) {
          const btn = el('button', cmdClass(cmd.kind), cmd.cost ? `${cmd.label} (${cmd.cost})` : cmd.label);
          btn.type = 'button';
          btn.addEventListener('click', () => {
            this.selectRow(row, sIdx, origIdx);
            this.triggerCommand(cmd);
          });
          actions.appendChild(btn);
        }
        card.appendChild(actions);
      }

      grid.appendChild(card);
    }
    return grid;
  }

  /** Card buttons: recommended first, common next, grouped ones behind "Việc khác". */
  renderPlannedCardActions(row, plan, locateBtn, select) {
    const wrap = el('div', 'paper-card-actions');
    const add = (parent, cmd, isMain) => {
      const btn = el('button', plannedCmdClass(cmd, isMain), costLabel(cmd));
      btn.type = 'button';
      btn.addEventListener('click', () => {
        select();
        this.triggerCommand(cmd);
      });
      parent.appendChild(btn);
    };
    if (plan.main) add(wrap, plan.main, true);
    for (const cmd of plan.common) add(wrap, cmd, false);
    if (locateBtn) wrap.appendChild(locateBtn);
    if (plan.groups.size > 0) {
      const more = this.disclosure(`card:${row.key || row.title}`, 'Việc khác');
      for (const [label, cmds] of plan.groups) {
        more.appendChild(el('div', 'cmd-group-label', label));
        const group = el('div', 'action-btn-group');
        for (const cmd of cmds) add(group, cmd, false);
        more.appendChild(group);
      }
      wrap.appendChild(more);
    }
    return wrap;
  }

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
    const bar = this.appraisalEl;
    const row = this.selectedRow;
    if (!row || this.detailMode === 'none') {
      bar.classList.add('hidden');
      return;
    }

    bar.classList.remove('hidden');
    bar.innerHTML = '';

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
    if (row.portrait !== undefined) head.appendChild(portrait(row.portrait, row.title, 'is-large'));
    const names = el('div', 'rel-text');
    names.appendChild(title);
    if (row.subtitle) names.appendChild(el('div', 'appraisal-sub', row.subtitle));
    // The friendship bar below already says words like "Thân thiết".
    if (row.chip && row.chip.text !== row.progress?.label) names.appendChild(tagChip(row.chip));
    head.appendChild(names);
    left.appendChild(head);
    if (row.progress) {
      left.appendChild(progressBar(row.progress));
      if (row.progress.hint) left.appendChild(el('div', 'appraisal-hint', row.progress.hint));
    }

    const detailsWrap = el('div', 'appraisal-details');
    const { shown: detailItems, more: moreDetails } = splitDetails(this.screen.sections?.[this.selectedSectionIdx], row);
    for (const d of detailItems) {
      detailsWrap.appendChild(leaderRow(d.label, d.value));
    }
    left.appendChild(detailsWrap);

    let moreInfo = null;
    if (moreDetails.length > 0) {
      moreInfo = this.disclosure('detail:info', 'Xem thêm');
      const list = el('div', 'more-details');
      for (const d of moreDetails) list.appendChild(leaderRow(d.label, d.value));
      moreInfo.appendChild(list);
    }

    bar.append(left, this.renderDetailActions(row));
    if (moreInfo) bar.appendChild(moreInfo);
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

    // The stepper stands right next to the commands that use it.
    const qtyCmds = cmds.filter((c) => c.requiresQuantity);
    const qtyBlock = () => {
      const block = el('div', 'qty-action');
      block.append(this.renderQtyStepper(qtyCmds, () => {
        for (const entry of qtyButtons) entry.btn.textContent = formatCmdLabel(entry.cmd);
        this.refreshPreview(cmds, previewEl);
      }), buttonGroup(qtyCmds));
      return block;
    };

    const hasPreview = cmds.some((c) => c.hasPreview);
    const isMainQty = Boolean(plan.main?.requiresQuantity);
    const locateBtn = this.createLocateBtn(row);
    if (plan.main && !isMainQty) right.appendChild(buttonGroup([plan.main]));
    if (qtyCmds.length > 0 && (isMainQty || !plan.isPlanned)) right.appendChild(qtyBlock());
    if (hasPreview) {
      right.appendChild(previewEl);
      const first = plan.main ?? cmds.find((cmd) => cmd.hasPreview);
      this.refreshPreviewCmd(first.hasPreview ? first : null, previewEl);
    }
    if (qtyCmds.length > 0 && plan.isPlanned && !isMainQty) right.appendChild(qtyBlock());
    const rest = plan.common.filter((c) => !c.requiresQuantity);
    if (rest.length > 0 || locateBtn) right.appendChild(buttonGroup(rest, locateBtn));

    if (plan.groups.size > 0) {
      const more = this.disclosure('detail:actions', 'Việc khác');
      for (const [label, list] of plan.groups) {
        more.append(el('div', 'cmd-group-label', label), buttonGroup(list));
      }
      right.appendChild(more);
    }
    return right;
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
    for (const step of QTY_PRESETS) {
      if (step * 2 <= max) wrap.appendChild(stepBtn(`+${step}`, `Thêm ${step}`, step));
    }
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
    if (!previewCmd || !this.screen) {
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

  triggerCommand(cmd) {
    if (!this.screen) return;
    const qty = cmd.requiresQuantity ? this.qty : null;
    this.onCommand(this.screen.screenId, cmd.id, qty);
  }
}
