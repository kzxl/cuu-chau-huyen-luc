import { el, creatureArt } from './dom-utils.js';

const cellsOf = (row) => Array.isArray(row?.cells) ? row.cells : [];
const commandsOf = (row) => Array.isArray(row?.commands) ? row.commands : [];

function addLocate(host, row, renderer) {
  if (row?.focusCityId && typeof renderer?.createLocateBtn === 'function') {
    host.appendChild(renderer.createLocateBtn(row.focusCityId));
  }
}

function addCommandButton(host, command, renderer, className = 'gdeck-action') {
  const button = el('button', className, command.label || command.labelVi || command.labelKey || 'Thực hiện');
  button.type = 'button';
  button.addEventListener('click', () => renderer?.triggerCommand?.(command));
  host.appendChild(button);
  return button;
}

function addChip(host, text, className = 'gdeck-chip') {
  if (text !== undefined && text !== null && String(text).trim()) host.appendChild(el('span', className, text));
}

function renderBountyCard(row, renderer) {
  const cells = cellsOf(row);
  const card = el('article', 'gdeck-bounty-card');
  const title = row?.title || cells[0] || 'Yêu vương';
  card.appendChild(row?.art
    ? creatureArt(row.art, title, 'gdeck-bounty-art')
    : el('div', 'gdeck-monogram', '妖'));

  const body = el('div', 'gdeck-card-body');
  body.appendChild(el('h3', 'gdeck-heading', title));
  card.appendChild(body);

  const danger = el('span', 'gdeck-danger', `Hiểm ${cells[2] || '1'}`);
  danger.setAttribute('aria-label', `Mức hiểm ${cells[2] || '1'}`);
  body.appendChild(danger);

  if (row?.flag?.text) {
    const rawTone = String(row.flag.tone || row.flag.kind || '').toLowerCase();
    const toneClass = /danger|negative|bad|crimson/.test(rawTone) ? 'is-danger'
      : /warn|caution/.test(rawTone) ? 'is-warn' : 'is-good';
    body.appendChild(el('span', `gdeck-fit ${toneClass}`, row.flag.text));
  }

  const locations = el('div', 'gdeck-chip-row');
  addChip(locations, cells[1]);
  addChip(locations, cells[3]);
  addLocate(locations, row, renderer);
  if (locations.childNodes.length) body.appendChild(locations);

  const reward = row?.details?.find?.((detail) => /thưởng|reward|报酬/i.test(String(detail?.label || detail?.title || '')))?.value;
  if (reward) body.appendChild(el('p', 'gdeck-reward', `Thưởng: ${reward}`));
  if (cells[4]) body.appendChild(el('p', 'gdeck-status', cells[4]));

  const actions = el('div', 'gdeck-actions');
  for (const command of commandsOf(row)) addCommandButton(actions, command, renderer, 'gdeck-action gdeck-bounty-action');
  if (actions.childNodes.length) body.appendChild(actions);
  return card;
}

function renderAlbumCard(row, renderer) {
  const cells = cellsOf(row);
  const seen = !row?.isMuted;
  const card = el('article', `gdeck-album-card ${seen ? 'is-seen' : 'is-unseen'}`);
  card.appendChild(el('h3', 'gdeck-heading', row?.title || cells[0] || 'Dị vật'));
  const chips = el('div', 'gdeck-chip-row');
  addChip(chips, cells[1]);
  addChip(chips, cells[2]);
  if (chips.childNodes.length) card.appendChild(chips);
  card.appendChild(el('span', 'gdeck-stamp', cells[3] || 'Đã lưu giữ'));
  const lore = row?.details?.[0]?.value;
  if (lore) card.appendChild(el('p', 'gdeck-lore', lore));
  addLocate(card, row, renderer);
  for (const command of commandsOf(row)) addCommandButton(card, command, renderer, 'gdeck-action gdeck-album-action');
  return card;
}

function renderQuestCard(row, renderer) {
  const cells = cellsOf(row);
  const category = cells[0] || 'Đạo đồ';
  const categoryClass = category === 'Ác nghiệp' ? ' is-sin' : category === 'Thiện duyên' ? ' is-virtue' : '';
  const card = el('article', `gdeck-quest-card${row?.isMuted ? ' is-done' : ''}${categoryClass}`);
  card.appendChild(el('span', 'gdeck-quest-seal', category));
  card.appendChild(el('h3', 'gdeck-heading', cells[1] || row?.title || 'Mục tiêu'));
  const metadata = el('div', 'gdeck-chip-row');
  addChip(metadata, cells[2]);
  addChip(metadata, cells[3]);
  if (metadata.childNodes.length) card.appendChild(metadata);
  for (const command of commandsOf(row)) {
    if (/claim|nhận|领取/i.test(`${command.id || ''} ${command.label || command.labelVi || ''}`)) {
      addCommandButton(card, command, renderer, 'gdeck-action gdeck-quest-action');
    }
  }
  return card;
}

export function renderGameUiDeckSection(sec, items, sIdx) {
  const root = el('div', `gdeck gdeck-${String(sec?.viewMode || '').toLowerCase()}`);
  root.dataset.sectionIndex = String(sIdx);
  for (const entry of items || []) {
    const row = entry?.row || entry || {};
    if (sec?.viewMode === 'BountyBoard') root.appendChild(renderBountyCard(row, this));
    else if (sec?.viewMode === 'CollectionAlbum') root.appendChild(renderAlbumCard(row, this));
    else if (sec?.viewMode === 'QuestScroll') root.appendChild(renderQuestCard(row, this));
  }
  return root;
}
