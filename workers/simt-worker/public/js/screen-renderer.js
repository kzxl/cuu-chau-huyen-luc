const CODEX_VIEW_MODES = new Set([
  'BazaarTradingDeck',
  'ItemCodexShowcase',
  'EstatePouchGrid',
  'NpcDirectoryDeck',
  'TacticalWarCamp'
]);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function cmdClass(kind) {
  if (kind === 'Primary') return 'btn btn-sm btn-seal';
  if (kind === 'Danger') return 'btn btn-sm btn-danger';
  return 'btn btn-sm';
}

function leaderRow(label, value) {
  const row = el('div', 'leader-row');
  row.append(
    el('span', 'leader-label', label),
    el('span', 'leader-dots'),
    el('span', 'leader-value', value)
  );
  return row;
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
    this.viewMode = 'visual'; // 'visual' | 'table'
    this.query = '';
    this.activeChip = 'all';
    this.selectedRow = null;
    this.selectedSectionIdx = 0;
    this.selectedRowIdx = 0;
    this.qty = 1;
    this.previewSeq = 0;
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

  setViewMode(mode) {
    this.viewMode = mode;
    if (this.screen) this.render(this.screen, { keepSelection: true });
  }

  setQuery(query) {
    this.query = (query || '').trim().toLowerCase();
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
    for (const chip of chips) {
      const btn = el('button', `filter-chip${this.activeChip === chip.key ? ' is-active' : ''}`, chip.label);
      btn.type = 'button';
      btn.addEventListener('click', () => this.setFilterChip(chip.key));
      this.filterChipsEl.appendChild(btn);
    }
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
    this.screen = screen;
    this.bodyEl.innerHTML = '';

    if (!keepSelection) {
      this.selectedSectionIdx = 0;
      this.selectedRowIdx = 0;
      this.selectedRow = null;
      this.qty = 1;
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

      const block = el('div', 'section-block');
      const head = el('div', 'section-heading-row');
      head.append(
        el('h3', 'section-heading', sec.heading),
        el('span', 'section-count', `${filteredRows.length}/${allRows.length} mục`)
      );
      block.appendChild(head);

      const targetContainer = isTradeWorkspace ? (sIdx === 0 ? tradeMain : tradeSide) : this.bodyEl;

      if (filteredRows.length === 0) {
        const emptySec = el('div', 'state-panel');
        emptySec.append(el('p', '', (this.query || this.activeChip !== 'all') ? 'Không có mục nào khớp bộ lọc.' : 'Danh sách hiện đang trống.'));
        block.appendChild(emptySec);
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

      const useTable = this.viewMode === 'table';
      const useCodex = !useTable && CODEX_VIEW_MODES.has(sec.viewMode);

      if (useTable) {
        block.appendChild(this.renderTableSection(sec, filteredRows, sIdx));
      } else if (useCodex) {
        block.appendChild(this.renderCodexSection(sec, filteredRows, sIdx));
      } else {
        block.appendChild(this.renderCardsSection(sec, filteredRows, sIdx));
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

    if (!selectionValid && firstVisibleRow) {
      this.selectedRow = firstVisibleRow.row;
      this.selectedSectionIdx = firstVisibleRow.sIdx;
      this.selectedRowIdx = firstVisibleRow.rIdx;
    }

    this.highlightSelection();
    this.renderAppraisalBar();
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
      const haystack = [
        row.title || '',
        ...(row.cells || []),
        ...(row.details || []).map((d) => `${d.label} ${d.value}`)
      ].join(' ').toLowerCase();
      if (haystack.includes(this.query)) {
        out.push({ row, origIdx });
      }
    });
    return out;
  }

  renderCodexSection(sec, items, sIdx) {
    const grid = el('div', 'codex-grid');
    for (const { row, origIdx } of items) {
      const tile = el('button', 'codex-tile');
      tile.type = 'button';
      tile.dataset.sidx = String(sIdx);
      tile.dataset.ridx = String(origIdx);
      if (row.rarityHint) tile.dataset.rarity = String(row.rarityHint).toLowerCase();
      if (row.isMuted) tile.classList.add('is-muted');

      const titleText = row.title || row.cells[0] || '—';
      const subText = row.cells[1] || '';
      const priceText = row.cells[2] || '';

      tile.append(
        el('div', 'tile-title', titleText),
        el('div', 'tile-sub', subText),
        el('div', 'tile-price', priceText)
      );
      tile.addEventListener('click', () => this.selectRow(row, sIdx, origIdx));
      grid.appendChild(tile);
    }
    return grid;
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

      card.appendChild(el('div', 'paper-card-title', row.title || row.cells[0] || '—'));

      const startCol = row.title ? 0 : 1;
      for (let i = startCol; i < Math.min(row.cells.length, startCol + 4); i++) {
        card.appendChild(leaderRow(cols[i] || `Mục ${i + 1}`, row.cells[i]));
      }

      if (row.progress && typeof row.progress === 'object') {
        const value = Number(row.progress.value) || 0;
        const max = Number(row.progress.max) || 0;
        const ratio = Math.max(0, Math.min(1, max > 0 ? value / max : 0));
        const progress = el('div', 'row-progress-wrap');
        const meta = el('div', 'row-progress-meta');
        meta.append(el('span', '', row.progress.label || ''), el('span', 'tabular-nums', `${value}/${max}`));
        const track = el('div', 'row-progress-track');
        const fill = el('div', 'row-progress-fill');
        fill.style.transform = `scaleX(${ratio})`;
        track.appendChild(fill);
        progress.append(meta, track);
        card.appendChild(progress);
      }

      const locateBtn = this.createLocateBtn(row);
      if (row.commands?.length > 0 || locateBtn) {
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

  renderTableSection(sec, items, sIdx) {
    const wrap = el('div', 'table-wrap');
    const table = el('table', 'ink-table');
    const thead = el('thead');
    const hrow = el('tr');
    for (const col of sec.columns || []) {
      hrow.appendChild(el('th', '', col));
    }
    hrow.appendChild(el('th', '', 'Thao tác'));
    thead.appendChild(hrow);
    table.appendChild(thead);

    const tbody = el('tbody');
    for (const { row, origIdx } of items) {
      const tr = el('tr');
      tr.dataset.sidx = String(sIdx);
      tr.dataset.ridx = String(origIdx);
      tr.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        this.selectRow(row, sIdx, origIdx);
      });

      const colCount = Math.max((sec.columns || []).length, row.cells.length);
      for (let i = 0; i < colCount; i++) {
        const td = el('td', '', row.cells[i] ?? '');
        if (i === colCount - 1 || /^-?\+?\d/.test(row.cells[i] || '')) td.classList.add('tabular');
        tr.appendChild(td);
      }

      const actionTd = el('td');
      const group = el('div', 'action-btn-group');
      group.style.justifyContent = 'flex-start';
      const locateBtn = this.createLocateBtn(row);
      if (locateBtn) group.appendChild(locateBtn);
      for (const cmd of row.commands || []) {
        const btn = el('button', cmdClass(cmd.kind), cmd.cost ? `${cmd.label} (${cmd.cost})` : cmd.label);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          this.selectRow(row, sIdx, origIdx);
          this.triggerCommand(cmd);
        });
        group.appendChild(btn);
      }
      actionTd.appendChild(group);
      tr.appendChild(actionTd);
      tbody.appendChild(tr);
    }

    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  selectRow(row, sIdx, rIdx) {
    this.selectedRow = row;
    this.selectedSectionIdx = sIdx;
    this.selectedRowIdx = rIdx;
    this.highlightSelection();
    this.renderAppraisalBar();
  }

  highlightSelection() {
    this.bodyEl.querySelectorAll('.is-selected').forEach((node) => node.classList.remove('is-selected'));
    const selector = `[data-sidx="${this.selectedSectionIdx}"][data-ridx="${this.selectedRowIdx}"]`;
    this.bodyEl.querySelectorAll(selector).forEach((node) => node.classList.add('is-selected'));
  }

  renderAppraisalBar() {
    const bar = this.appraisalEl;
    const row = this.selectedRow;
    if (!row) {
      bar.classList.add('hidden');
      return;
    }

    bar.classList.remove('hidden');
    bar.innerHTML = '';

    const left = el('div');
    left.appendChild(el('div', 'appraisal-title', row.title || row.cells[0] || 'Chi tiết'));

    const detailsWrap = el('div', 'appraisal-details');
    const detailItems = (row.details && row.details.length > 0)
      ? row.details.slice(0, 6)
      : (row.cells || []).slice(1, 5).map((val, idx) => ({ label: `Thông tin ${idx + 1}`, value: val }));
    for (const d of detailItems) {
      detailsWrap.appendChild(leaderRow(d.label, d.value));
    }
    left.appendChild(detailsWrap);

    const right = el('div', 'appraisal-actions');
    const cmds = row.commands || [];
    const needsQty = cmds.some((c) => c.requiresQuantity);
    const hasPreview = cmds.some((c) => c.hasPreview);
    const previewEl = el('div', 'preview-line', '');
    const qtyButtons = [];

    const formatCmdLabel = (cmd) => {
      const base = cmd.requiresQuantity
        ? `${String(cmd.label || '').replace(/…$/, '').replace(/\.\.\.$/, '').trim()} ×${this.qty}`
        : cmd.label;
      return cmd.cost ? `${base} (${cmd.cost})` : base;
    };

    if (needsQty) {
      const qtyWrap = el('div', 'qty-controls');
      const minus = el('button', 'btn btn-sm btn-ghost', '−');
      minus.type = 'button';
      const input = el('input', 'qty-input');
      input.type = 'number';
      input.min = '1';
      input.max = '9999';
      input.value = String(this.qty);
      const plus = el('button', 'btn btn-sm btn-ghost', '+');
      plus.type = 'button';
      const x5 = el('button', 'btn btn-sm btn-ghost', '+5');
      x5.type = 'button';
      const x10 = el('button', 'btn btn-sm btn-ghost', '+10');
      x10.type = 'button';
      const x25 = el('button', 'btn btn-sm btn-ghost', '+25');
      x25.type = 'button';

      const updateQty = (next) => {
        this.qty = Math.max(1, Math.min(9999, Math.round(next || 1)));
        input.value = String(this.qty);
        for (const entry of qtyButtons) {
          entry.btn.textContent = formatCmdLabel(entry.cmd);
        }
        this.refreshPreview(cmds, previewEl);
      };

      minus.addEventListener('click', () => updateQty(this.qty - 1));
      plus.addEventListener('click', () => updateQty(this.qty + 1));
      x5.addEventListener('click', () => updateQty(this.qty + 5));
      x10.addEventListener('click', () => updateQty(this.qty + 10));
      x25.addEventListener('click', () => updateQty(this.qty + 25));
      input.addEventListener('input', () => updateQty(parseInt(input.value, 10)));

      qtyWrap.append(el('span', 'vital-label', 'Số lượng:'), minus, input, plus, x5, x10, x25);
      right.appendChild(qtyWrap);
    }
    if (hasPreview) {
      right.appendChild(previewEl);
      const firstPreviewCmd = cmds.find((cmd) => cmd.hasPreview);
      this.refreshPreviewCmd(firstPreviewCmd, previewEl);
    }

    const locateBtn = this.createLocateBtn(row);
    if (cmds.length > 0 || locateBtn) {
      const group = el('div', 'action-btn-group');
      if (locateBtn) group.appendChild(locateBtn);
      for (const cmd of cmds) {
        const btn = el('button', cmdClass(cmd.kind), formatCmdLabel(cmd));
        btn.type = 'button';
        if (cmd.requiresQuantity) qtyButtons.push({ btn, cmd });
        if (cmd.hasPreview) {
          btn.addEventListener('mouseenter', () => this.refreshPreviewCmd(cmd, previewEl));
          btn.addEventListener('focus', () => this.refreshPreviewCmd(cmd, previewEl));
        }
        btn.addEventListener('click', () => this.triggerCommand(cmd));
        group.appendChild(btn);
      }
      right.appendChild(group);
    }

    bar.append(left, right);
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
