/**
 * Reincarnation modals: the life summary scroll, the rebirth boon picker,
 * and the past-lives chronicle (Phù Sinh Lục).
 */
import { formatInt } from '@kzxl/zerojs/text';
import { el } from '../dom-utils.js';
import { t } from '../../engine/core/i18n.js';

export function createReincarnationModals(shared) {
  const { showModal, closeModal, executeCommand } = shared;

  function showPastLivesModal(view) {
    const data = view || {};
    const nodes = [];
    const stats = el('div', 'past-life-stats');
    for (const [label, value] of [[t('reincarnationUi.currentLife'), data.lifeNumber ?? 1], [t('reincarnationUi.points'), data.points ?? 0], [t('reincarnationUi.totalEarned'), data.totalPointsEarned ?? 0]]) {
      const item = el('p', 'past-life-stat');
      item.append(el('span', 'past-life-label', label), el('strong', 'tabular', formatInt(Number(value) || 0)));
      stats.append(item);
    }
    nodes.push(stats);
    const records = Object.entries(data.pathRecords || {});
    if (records.length) {
      nodes.push(el('h3', 'past-life-heading', t('reincarnationUi.pathRecords')));
      const grid = el('div', 'past-life-records');
      for (const [code, record] of records) {
        const card = el('article', 'past-life-card');
        card.append(el('h3', '', record.pathLabelVi || code), el('p', '', `${record.realmVi} · ${t('reincarnationUi.ageYears', { n: record.ageYears })}`), el('strong', 'tabular', t('reincarnationUi.scoreUnit', { n: formatInt(Number(record.score) || 0) })));
        grid.append(card);
      }
      nodes.push(grid);
    }
    const lives = Array.isArray(data.pastLives) ? [...data.pastLives].reverse() : [];
    if (!lives.length) nodes.push(el('p', 'past-life-empty', t('reincarnationUi.emptyLives')));
    for (const life of lives) {
      const card = el('article', `past-life-card${life.stamp?.isNewRecord ? ' is-record' : ''}`);
      card.append(el('h3', '', t('reincarnationUi.lifeTitle', { num: life.lifeNumber, name: life.nameVi })));
      card.append(el('p', '', `${life.realmFullVi} · ${t('reincarnationUi.ageYears', { n: life.ageYears })} · ${life.causeVi}`));
      card.append(el('p', '', `${life.stamp?.pathLabelVi || t('reincarnationUi.pathFallback')}${life.stamp?.isNewRecord ? ` · ${t('reincarnationUi.newRecord')}` : ''} · ${life.deathPlaceVi}`));
      card.append(el('strong', 'past-life-score tabular', t('reincarnationUi.scoreDelta', { n: formatInt(Number(life.totalScore) || 0) })));
      for (const highlight of (life.highlights || []).slice(0, 3)) card.append(el('p', 'past-life-highlight', `${highlight.title}${highlight.text ? ` — ${highlight.text}` : ''}`));
      nodes.push(card);
    }
    const close = el('button', 'btn', t('reincarnationUi.closeScroll'));
    close.type = 'button'; close.addEventListener('click', closeModal); nodes.push(close);
    showModal(t('reincarnationUi.pastLivesTitle'), t('reincarnationUi.pastLivesSub'), nodes);
  }

  function showReincarnationModal(view, summary = null) {
    const data = view || {};
    const nodes = [];
    const budget = el('p', 'boon-budget'); nodes.push(budget);
    const list = el('div', 'boon-list');
    const selected = new Set();
    const options = Array.isArray(data.availableBoons) ? data.availableBoons : [];
    const updateBudget = () => {
      const spent = options.filter((boon) => selected.has(boon.code)).reduce((sum, boon) => sum + boon.cost, 0);
      budget.textContent = t('reincarnationUi.budget', { total: formatInt(data.points || 0), spent: formatInt(spent), left: formatInt((data.points || 0) - spent) });
      for (const input of list.querySelectorAll('input[type="checkbox"]')) {
        const boon = options.find((item) => item.code === input.value);
        input.disabled = !selected.has(input.value) && (!boon?.affordable || spent + boon.cost > (data.points || 0));
      }
    };
    for (const boon of options) {
      const label = el('label', `boon-item${boon.affordable ? '' : ' is-unaffordable'}`);
      const input = document.createElement('input'); input.type = 'checkbox'; input.value = boon.code; input.disabled = !boon.affordable;
      input.addEventListener('change', () => { input.checked ? selected.add(boon.code) : selected.delete(boon.code); updateBudget(); });
      const copy = el('span', 'boon-copy'); copy.append(el('strong', '', boon.nameVi), el('span', '', boon.descVi));
      label.append(input, copy, el('span', 'boon-cost tabular', t('reincarnationUi.scoreUnit', { n: formatInt(boon.cost) }))); list.append(label);
    }
    nodes.push(list);
    const name = document.createElement('input'); name.className = 'boon-name'; name.type = 'text'; name.maxLength = 40; name.autocomplete = 'name'; name.placeholder = t('reincarnationUi.newNamePlaceholder'); name.setAttribute('aria-label', t('reincarnationUi.newNameAria')); nodes.push(name);
    const status = el('p', 'boon-status'); status.setAttribute('aria-live', 'polite');
    nodes.push(status);
    const canRebirth = Boolean(data.pendingDeath);
    if (!canRebirth) {
      status.textContent = t('reincarnationUi.stillAlive');
      const end = el('button', 'btn btn-danger', t('reincarnationUi.endLife')); end.type = 'button';
      let isArmed = false;
      end.addEventListener('click', async () => {
        if (!isArmed) {
          isArmed = true;
          end.textContent = t('reincarnationUi.endLifeConfirm');
          status.textContent = t('reincarnationUi.endLifeWarn');
          return;
        }
        end.disabled = true;
        const result = await executeCommand?.('self.cultivation', 'reincarnate:end_life:voluntary', null);
        if (!result?.ok) { end.disabled = false; status.textContent = result?.message || t('reincarnationUi.endLifeFailed'); }
      });
      nodes.push(end);
    }
    const actions = el('div', 'life-actions');
    const confirm = el('button', 'btn btn-seal', t('reincarnationUi.rebirth')); confirm.type = 'button';
    confirm.disabled = !canRebirth;
    confirm.addEventListener('click', async () => {
      if (!canRebirth) return;
      confirm.disabled = true;
      confirm.textContent = t('reincarnationUi.processing');
      const codes = [...selected].join(',');
      const suffix = name.value.trim() ? `|name=${encodeURIComponent(name.value.trim())}` : '';
      const result = await executeCommand?.('self.cultivation', `reincarnate:rebirth:${codes}${suffix}`, null);
      if (result?.ok) return;
      else {
        confirm.disabled = false;
        confirm.textContent = t('reincarnationUi.retry');
        status.textContent = result?.message || t('reincarnationUi.rebirthFailed');
      }
    });
    const history = el('button', 'btn', t('reincarnationUi.pastLivesTitle')); history.type = 'button'; history.addEventListener('click', () => showPastLivesModal(data));
    actions.append(confirm, history); nodes.push(actions); updateBudget();
    showModal(t('reincarnationUi.rebirthTitle'), t('reincarnationUi.rebirthSub'), nodes);
  }

  function showLifeSummaryModal(summary, pastLivesView) {
    if (!summary) return;
    const scroll = el('article', 'life-scroll');
    const header = el('header', 'life-scroll-header');
    header.append(el('h2', '', summary.titleVi || `Một đời của ${summary.nameVi} đã hết`));
    const stamp = el('div', 'life-stamp'); stamp.setAttribute('aria-label', `Đạo lộ ${summary.stamp?.pathLabelVi || 'Vô Danh'}`);
    stamp.append(el('span', 'life-stamp-label', 'Đạo lộ'), el('strong', 'life-stamp-path', summary.stamp?.pathLabelVi || 'Vô Danh'));
    if (summary.stamp?.isNewRecord) stamp.append(el('span', 'life-record-banner', 'Kỷ lục mới'));
    header.append(stamp);
    scroll.append(header);
    scroll.append(el('p', 'life-epitaph', summary.epitaphVi || `${summary.causeVi} ở tuổi ${summary.ageYears}, cảnh giới ${summary.realmFullVi}. Nằm lại ở ${summary.deathPlaceVi}.`));
    scroll.append(el('p', 'life-comparison', summary.recordComparisonVi || ''), el('p', 'life-world-title', summary.worldTitleVi || ''));
    const ledger = el('div', 'life-ledger');
    for (const item of summary.scoreItems || []) {
      const row = el('div', `life-row${item.tone === 'loss' ? ' is-loss' : ''}`);
      row.append(el('span', '', item.labelVi), el('strong', 'tabular', `${item.delta > 0 ? '+' : ''}${formatInt(item.delta)}`)); ledger.append(row);
    }
    const total = el('div', 'life-total'); total.append(el('strong', '', summary.isPreview ? t('reincarnationUi.previewScore') : t('reincarnationUi.points')), el('strong', 'tabular', `+${formatInt(summary.totalScore || 0)}`)); ledger.append(total); scroll.append(ledger);
    const actions = el('div', 'life-actions');
    const rebirth = el('button', summary.isPreview ? 'btn' : 'btn btn-seal', summary.isPreview ? t('reincarnationUi.endEarly') : t('reincarnationUi.rebirth')); rebirth.type = 'button'; rebirth.addEventListener('click', () => showReincarnationModal(pastLivesView, summary));
    const past = el('button', 'btn', t('reincarnationUi.pastLivesTitle')); past.type = 'button'; past.addEventListener('click', () => showPastLivesModal(pastLivesView));
    if (summary.isPreview) actions.append(past, rebirth);
    else actions.append(rebirth, past);
    scroll.append(actions);
    showModal(t('reincarnationUi.summaryTitle'), '', [scroll]);
  }

  return {
    showLifeSummaryModal,
    showReincarnationModal,
    showPastLivesModal,
  };
}
