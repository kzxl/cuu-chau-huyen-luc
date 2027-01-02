import { el } from './dom-utils.js';
import { t } from '../engine/core/i18n.js';

export function renderAbodeDioramaSection(sec, items, sIdx) {
  const wrap = el('div', `abode-diorama abode-${sec.viewMode.toLowerCase()}`);
  wrap.dataset.sectionIndex = String(sIdx);
  for (const entry of items) {
    const row = entry.row;
    const tile = el('article', `abode-diorama-tile${row.isMuted ? ' is-muted' : ''}${row.commands?.some((cmd) => cmd.id.startsWith('harvest:')) ? ' is-ripe' : ''}${row.flag ? ' is-active' : ''}`);
    tile.appendChild(el('h3', 'abode-diorama-title', row.title || row.cells?.[0] || t('abodeUi.fallback')));
    const cells = row.cells || [];
    if (sec.viewMode === 'VeinGauge') {
      tile.classList.add('is-medallion');
      tile.append(el('span', 'abode-gauge-value', cells[1] || cells[2] || t('abodeUi.vein')), el('span', 'abode-gauge-caption', cells[2] || t('abodeUi.qi')));
    } else if (sec.viewMode === 'FormationDiscs') {
      tile.classList.add('is-disc');
      tile.append(el('span', 'abode-disc-stock', cells[1] || '×0'), el('span', 'abode-disc-status', row.flag?.text || cells[2] || t('abodeUi.formation')));
    } else {
      tile.classList.add('is-plot');
      tile.appendChild(el('span', 'abode-plot-stage', cells[2] || cells[1] || t('abodeUi.waitingSeed')));
    }
    for (const cmd of row.commands || []) {
      const harvest = cmd.id.startsWith('harvest:') || cmd.id === 'harvest_all';
      const button = el('button', `abode-diorama-action${harvest ? ' is-harvest' : ''}`, harvest ? t('abodeUi.harvest') : cmd.label);
      button.type = 'button';
      button.disabled = Boolean(row.isMuted && harvest);
      button.addEventListener('click', () => this.triggerCommand(cmd));
      tile.appendChild(button);
    }
    wrap.appendChild(tile);
  }
  return wrap;
}
