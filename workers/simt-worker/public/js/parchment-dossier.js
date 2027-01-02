import { el, portrait } from './dom-utils.js';
import { t } from '../engine/core/i18n.js';

const cellsOf = (row) => Array.isArray(row.cells) ? row.cells : [];
const commandsOf = (row) => Array.isArray(row.commands) ? row.commands : [];
const addLocate = (host, row, renderer) => {
  if (!row.focusCityId || typeof renderer?.createLocateBtn !== 'function') return;
  host.appendChild(renderer.createLocateBtn(row.focusCityId));
};
const addActions = (host, row, renderer) => {
  for (const command of commandsOf(row)) {
    const button = el('button', 'parchment-dossier-action', command.label || command.labelVi || command.labelKey || t('dossierUi.execute'));
    button.type = 'button';
    button.addEventListener('click', () => renderer?.triggerCommand?.(command));
    host.appendChild(button);
  }
};

export function renderParchmentDossierSection(sec, items, sIdx) {
  const root = el('div', `parchment-dossier parchment-dossier--${sec.viewMode}`);
  root.dataset.sectionIndex = String(sIdx);
  for (const entry of items) {
    const row = entry.row;
    const cells = cellsOf(row);
    const commands = commandsOf(row);
    if (sec.viewMode === 'SpySealGrid') {
      const card = el('article', 'parchment-dossier-card parchment-dossier-seal');
      card.append(el('h3', 'parchment-dossier-heading', row.title || cells[0] || t('dossierUi.cityFallback')));
      card.append(el('span', 'parchment-dossier-badge', cells[1] || t('dossierUi.unplaced')));
      card.append(el('p', 'parchment-dossier-location', cells[3] || t('dossierUi.unknownLoc')));
      addLocate(card, row, this);
      const place = commands.find((cmd) => /spy|seal|phu|đặt/i.test(`${cmd.id || ''} ${cmd.label || cmd.labelVi || ''}`)) || commands[0];
      if (place) addActions(card, { commands: [place] }, this);
      root.appendChild(card);
      continue;
    }
    if (sec.viewMode === 'SealedLetters') {
      const unclaimed = commands.some((cmd) => /^(claim_letter:|npc_prop:accept:)/.test(String(cmd.id || '')));
      const card = el('article', `parchment-dossier-card parchment-dossier-letter${unclaimed ? ' is-unclaimed' : ''}`);
      const header = el('div', 'parchment-dossier-letter-head');
      if (row.portrait || row.portraitCode) header.appendChild(portrait(row.portrait || row.portraitCode, row.title || cells[1] || t('dossierUi.letterFallback')));
      header.append(el('div', 'parchment-dossier-letter-names', ''));
      const names = header.lastChild;
      names.append(el('h3', 'parchment-dossier-heading', row.title || cells[1] || t('dossierUi.anonLetter')), el('p', 'parchment-dossier-subtitle', row.subtitle || cells[0] || t('dossierUi.remoteLetter')));
      card.append(header, el('p', 'parchment-dossier-snippet', row.text || t('dossierUi.emptyLetter')));
      const hint = row.note || row.details?.find?.((detail) => /gợi ý|hint|提示/i.test(String(detail.label || detail.title || '')))?.value;
      if (hint || row.focusCityId) {
        const location = el('div', 'parchment-dossier-location');
        if (hint) location.appendChild(el('span', '', hint));
        addLocate(location, row, this);
        card.appendChild(location);
      }
      addActions(card, row, this);
      root.appendChild(card);
      continue;
    }
    const dangerous = row.rarityHint === 'legendary' || commands.some((cmd) => String(cmd.id || '').includes('calamity:'));
    const card = el('article', `parchment-dossier-card parchment-dossier-omen${dangerous ? ' is-crimson' : ''}`);
    card.append(el('h3', 'parchment-dossier-heading', row.title || cells[2] || cells[0] || t('dossierUi.omenFallback')));
    const place = el('div', 'parchment-dossier-location');
    if (cells[1]) place.appendChild(el('span', 'parchment-dossier-chip', cells[1]));
    addLocate(place, row, this);
    if (cells[1] || row.focusCityId) card.appendChild(place);
    if (cells[3]) card.appendChild(el('p', 'parchment-dossier-stamp', cells[3]));
    const rawProgress = row.progress;
    const progressRatio = rawProgress && typeof rawProgress === 'object'
      ? (Number(rawProgress.max) > 0 ? Number(rawProgress.value) / Number(rawProgress.max) : NaN)
      : Number(rawProgress);
    if (Number.isFinite(progressRatio)) {
      const track = el('div', 'parchment-dossier-track');
      const fill = el('span', 'parchment-dossier-progress');
      fill.style.transform = `scaleX(${Math.max(0, Math.min(1, progressRatio))})`;
      track.appendChild(fill);
      card.appendChild(track);
    }
    addActions(card, row, this);
    root.appendChild(card);
  }
  return root;
}
