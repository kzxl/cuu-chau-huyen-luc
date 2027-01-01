import { el } from './dom-utils.js';
import { siteUrl } from './site-url.js';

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
    guide.append(el('summary', '', 'Bí kíp Bách Nghệ'), el('p', '', screen.recommendation));
    wrap.appendChild(guide);
  }
  const commands = Array.isArray(screen?.commands) ? screen.commands : [];
  if (commands.length) {
    const bar = el('div', 'cr-global-actions');
    for (const cmd of commands) {
      const button = el('button', `btn btn-sm${cmd?.kind === 'Primary' ? ' btn-seal' : ''}`, cmd?.cost ? `${cmd.label} (${cmd.cost})` : (cmd?.label || 'Thực hiện'));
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
      head.append(svg, el('div', 'cr-card-copy', row?.title || sec?.heading || 'Xưởng luyện'));
      if (row?.subtitle) head.appendChild(el('span', 'cr-status', row.subtitle));
      card.appendChild(head);
      const actions = el('div', 'cr-station-actions');
      for (const cmd of commands) { const button = el('button', 'btn btn-sm cr-secondary', cmd?.label || 'Nâng cấp'); button.type = 'button'; button.addEventListener('click', (event) => { event.stopPropagation(); triggerCommand(cmd); }); actions.appendChild(button); }
      card.appendChild(actions);
    } else {
      const primary = commands.find((cmd) => /^(alchemy:brew:|workshop:craft:)/.test(idOf(cmd)));
      const unavailable = row?.learned === false || row?.isLearned === false || row?.craftable === false || row?.canCraft === false;
      const craftable = Boolean(primary) && !unavailable;
      const rarity = String(row?.rarity || row?.tier || 'common').toLowerCase();
      card.classList.add(`is-${['common','uncommon','rare','epic','legendary'].includes(rarity) ? rarity : 'common'}`);
      const emblem = el('span', 'cr-emblem', String(row?.sealMark || row?.glyph || row?.title || '?').trim().slice(0, 1));
      if (row?.icon) { const img = document.createElement('img'); img.alt = ''; img.width = 36; img.height = 36; img.loading = 'lazy'; img.src = siteUrl(`assets/icons/items/${encodeURIComponent(String(row.icon))}.webp`); img.addEventListener('error', () => img.remove(), { once: true }); emblem.replaceChildren(img); }
      const copy = el('div', 'cr-card-copy');
      copy.append(el('strong', 'cr-title', row?.title || row?.name || 'Công thức'), el('span', `cr-status${craftable ? ' is-ready' : ''}`, row?.learned === false || row?.isLearned === false ? 'Chưa học' : craftable ? 'Sẵn sàng' : (row?.rarityLabel || row?.rarity || 'Công thức')));
      const materialTags = el('div', 'cr-materials');
      for (const material of materialsFor(row)) {
        const name = typeof material === 'string' ? material : (material?.name || material?.label || 'Nguyên liệu');
        const have = material?.have ?? material?.owned ?? material?.current;
        const need = material?.need ?? material?.required ?? material?.count;
        materialTags.appendChild(el('span', `cr-material${have != null && need != null && Number(have) >= Number(need) ? ' is-ready' : ''}`, `${name}${have != null && need != null ? ` ${have}/${need}` : ''}`));
      }
      copy.appendChild(materialTags);
      card.append(emblem, copy);
      const button = el('button', `btn btn-sm ${craftable ? 'btn-seal' : 'cr-secondary'}`, primary?.label || (commands[0]?.label || 'Xem công thức'));
      button.type = 'button';
      if (primary) button.addEventListener('click', (event) => { event.stopPropagation(); triggerCommand(primary); });
      else button.addEventListener('click', (event) => { event.stopPropagation(); if (commands[0]) triggerCommand(commands[0]); else onSelectRow(row); });
      card.appendChild(button);
      card.addEventListener('click', () => onSelectRow(row));
    }
    section.appendChild(card);
  }
  return section;
}
