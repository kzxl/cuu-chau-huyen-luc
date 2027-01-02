import { el } from './dom-utils.js';
import { t } from '../engine/core/i18n.js';
import { createCraftStationGlyph } from './craft-station-glyphs.js';

const commandList = (row) => Array.isArray(row?.commands) ? row.commands : [];
const idOf = (cmd) => String(cmd?.id || '');

export function renderCraftsRpgHeader(screen, triggerCommand = () => {}) {
  const wrap = el('section', 'cr-header');
  const metrics = Array.isArray(screen?.metrics) ? screen.metrics.slice(0, 3) : [];
  const grid = el('div', 'cr-kpis');
  for (const metric of metrics) {
    const card = el('div', 'cr-kpi');
    card.append(el('span', 'cr-kpi-label', metric?.label || ''), el('strong', 'cr-kpi-value tabular-nums', metric?.value ?? '—'));
    if (metric?.hint) card.appendChild(el('span', 'cr-kpi-hint', metric.hint));
    grid.appendChild(card);
  }
  wrap.appendChild(grid);
  if (screen?.recommendation) {
    const guide = el('details', 'crafts-guide');
    guide.append(el('summary', '', t('craftsUi.guide')), el('p', '', screen.recommendation));
    wrap.appendChild(guide);
  }
  const commands = Array.isArray(screen?.commands) ? screen.commands : [];
  if (commands.length) {
    const bar = el('div', 'cr-global-actions');
    for (const cmd of commands) {
      const button = el('button', `btn btn-sm${cmd?.kind === 'Primary' ? ' btn-seal' : ''}`, cmd?.cost ? `${cmd.label} (${cmd.cost})` : (cmd?.label || t('craftsUi.execute')));
      button.type = 'button';
      button.addEventListener('click', () => triggerCommand(cmd));
      bar.appendChild(button);
    }
    wrap.appendChild(bar);
  }
  return wrap;
}

function stationRow(row) {
  return row?.title === 'Xưởng Luyện Khí & Đài Chế Phù' || commandList(row).some((cmd) => idOf(cmd).startsWith('workshop:upgrade'));
}

function materialsFor(row) {
  if (Array.isArray(row?.materials)) return row.materials;
  return Array.isArray(row?.costs) ? row.costs : [];
}

export function renderCraftsRpgSection(sec, triggerCommand = () => {}, onSelectRow = () => {}) {
  const section = el('div', 'cr-section');
  const rows = Array.isArray(sec?.rows) ? sec.rows : [];
  for (const row of rows) {
    const commands = commandList(row);
    const card = el('article', `cr-card${stationRow(row) ? ' cr-station' : ''}`);
    if (stationRow(row)) {
      const head = el('div', 'cr-station-head');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '24'); svg.setAttribute('height', '24'); svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M5 20h14M7 20V9l5-5 5 5v11M9 12h6M10 16h4'); path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '1.5'); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round'); svg.appendChild(path);
      head.append(svg, el('div', 'cr-card-copy', row?.title || sec?.heading || t('craftsUi.workshopFallback')));
      if (row?.subtitle) head.appendChild(el('span', 'cr-status', row.subtitle));
      card.appendChild(head);
      const actions = el('div', 'cr-station-actions');
      for (const cmd of commands) { const button = el('button', 'btn btn-sm cr-secondary', cmd?.label || t('craftsUi.upgrade')); button.type = 'button'; button.addEventListener('click', (event) => { event.stopPropagation(); triggerCommand(cmd); }); actions.appendChild(button); }
      card.appendChild(actions);
    } else {
      const primary = commands.find((cmd) => /^(alchemy:brew:|workshop:craft:)/.test(idOf(cmd)));
      const unavailable = row?.learned === false || row?.isLearned === false || row?.craftable === false || row?.canCraft === false;
      const craftable = Boolean(primary) && !unavailable;
      const rarity = String(row?.rarity || row?.tier || 'common').toLowerCase();
      card.classList.add(`is-${['common','uncommon','rare','epic','legendary'].includes(rarity) ? rarity : 'common'}`);
      const station = row?.station || (commands.some((cmd) => idOf(cmd).startsWith('alchemy:')) ? 'alchemy' : 'forge');
      const emblem = el('span', 'cr-emblem');
      emblem.appendChild(createCraftStationGlyph(({ forge: 'anvil', talisman: 'talisman-brush', alchemy: 'cauldron' })[station] || 'relic'));
      const copy = el('div', 'cr-card-copy');
      copy.append(el('strong', 'cr-title', row?.title || row?.name || t('craftsUi.recipeFallback')), el('span', `cr-status${craftable ? ' is-ready' : ''}`, row?.learned === false || row?.isLearned === false ? t('craftsUi.unlearned') : craftable ? t('craftsUi.ready') : (row?.rarityLabel || row?.rarity || t('craftsUi.recipeFallback'))));
      const materialTags = el('div', 'cr-materials');
      for (const material of materialsFor(row)) {
        const name = typeof material === 'string' ? material : (material?.name || material?.label || t('craftsUi.materialFallback'));
        const have = material?.have ?? material?.owned ?? material?.current;
        const need = material?.need ?? material?.required ?? material?.count;
        materialTags.appendChild(el('span', `cr-reagent${have != null && need != null && Number(have) >= Number(need) ? ' is-ready' : ' is-short'}`, `${name}${have != null && need != null ? ` ${have}/${need}` : ''}`));
      }
      copy.appendChild(materialTags);
      const source = Array.isArray(row?.details) ? row.details.find((detail) => detail?.label === 'Nơi tìm' || detail?.label === 'Source' || detail?.label === '获取途径') : null;
      if (source?.value) copy.appendChild(el('span', 'cr-source-hint', source.value));
      card.append(emblem, copy);
      const actionCommands = commands.filter((cmd) => /^(alchemy:brew:|workshop:craft:)/.test(idOf(cmd)));
      const actions = el('div', 'cr-recipe-actions');
      for (const cmd of actionCommands.length ? actionCommands : [primary || commands[0]].filter(Boolean)) {
        const button = el('button', `btn btn-sm ${craftable ? 'btn-seal' : 'cr-secondary'}`, cmd?.label || t('craftsUi.viewRecipe'));
        button.type = 'button';
        button.addEventListener('click', (event) => { event.stopPropagation(); triggerCommand(cmd); });
        actions.appendChild(button);
      }
      if (!actions.childElementCount) { const button = el('button', `btn btn-sm ${craftable ? 'btn-seal' : 'cr-secondary'}`, t('craftsUi.viewRecipe')); button.type = 'button'; button.addEventListener('click', (event) => { event.stopPropagation(); onSelectRow(row); }); actions.appendChild(button); }
      card.appendChild(actions);
      card.addEventListener('click', () => onSelectRow(row));
    }
    section.appendChild(card);
  }
  return section;
}
