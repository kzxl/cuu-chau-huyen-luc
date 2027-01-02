import { el } from './dom-utils.js';
import { t } from '../engine/core/i18n.js';
import { uiBadge, uiButton, uiCard } from './ui-kit.js';

export function renderAbodeDioramaSection(sec, items, sIdx) {
  const wrap = el('div', `abode-diorama abode-${sec.viewMode.toLowerCase()}`);
  wrap.dataset.sectionIndex = String(sIdx);
  for (const entry of items) {
    const row = entry.row;
    const isRipe = Boolean(row.commands?.some((cmd) => cmd.id.startsWith('harvest:')));
    const titleText = row.title || row.cells?.[0] || t('abodeUi.fallback');
    const tile = uiCard({
      muted: Boolean(row.isMuted),
      accent: isRipe ? 'good' : row.flag ? 'gold' : '',
      className: `abode-diorama-tile${isRipe ? ' is-ripe' : ''}${row.flag ? ' is-active' : ''}`,
    });
    const cells = row.cells || [];

    if (sec.viewMode === 'VeinGauge') {
      tile.classList.add('is-medallion');
      const head = el('div', 'abode-disc-head');
      const emblem = el('span', 'abode-vein-emblem', '脈');
      emblem.setAttribute('aria-hidden', 'true');
      head.append(
        emblem,
        el('h3', 'abode-diorama-title', titleText),
        uiBadge(cells[1] || cells[2] || t('abodeUi.vein'), { tone: 'good', className: 'abode-gauge-value tabular-nums' })
      );
      tile.append(head, el('p', 'abode-gauge-caption', cells[2] || t('abodeUi.qi')));
    } else if (sec.viewMode === 'FormationDiscs') {
      tile.classList.add('is-disc');
      const head = el('div', 'abode-disc-head');
      const emblem = el('span', 'abode-disc-emblem', '陣');
      emblem.setAttribute('aria-hidden', 'true');
      head.append(
        emblem,
        el('h3', 'abode-diorama-title', titleText),
        uiBadge(cells[1] || '×0', { tone: row.flag ? 'good' : 'gold', className: 'abode-disc-stock tabular-nums' })
      );
      tile.append(head, el('p', 'abode-disc-status', row.flag?.text || cells[2] || t('abodeUi.formation')));
    } else {
      tile.classList.add('is-plot');
      tile.append(
        el('h3', 'abode-diorama-title', titleText),
        el('p', 'abode-plot-stage', cells[2] || cells[1] || t('abodeUi.waitingSeed'))
      );
    }

    const cmds = row.commands || [];
    if (cmds.length) {
      const actions = el('div', 'abode-diorama-actions');
      for (const cmd of cmds) {
        const harvest = cmd.id.startsWith('harvest:') || cmd.id === 'harvest_all';
        actions.appendChild(uiButton(harvest ? t('abodeUi.harvest') : cmd.label, {
          variant: harvest ? 'primary' : 'default',
          size: 'sm',
          disabled: Boolean(row.isMuted && harvest),
          className: `abode-diorama-action${harvest ? ' is-harvest' : ''}`,
          onClick: () => this.triggerCommand(cmd),
        }));
      }
      tile.appendChild(actions);
    }
    wrap.appendChild(tile);
  }
  return wrap;
}
