import { el } from './dom-utils.js';
import { t } from '../engine/core/i18n.js';

export function renderRealmGateDeck(sec, items, sIdx) {
  const deck = el('div', 'realm-gate-deck');
  deck.dataset.sectionIndex = String(sIdx);
  for (const entry of items) {
    const row = entry.row;
    const card = el('article', `realm-gate-card${row.isMuted ? ' is-locked' : ''}${row.tags?.includes('cooldown') ? ' is-cooling' : ''}${row.flag ? ' is-resonant' : ''}`);
    const art = el('div', 'realm-gate-art', row.art || row.title?.slice(0, 1) || '玄');
    art.setAttribute('aria-hidden', 'true');
    card.appendChild(art);
    const seal = el('span', 'realm-gate-tier', row.cells?.[2] || t('realmGateUi.fallback'));
    card.append(seal, el('h3', 'realm-gate-title', row.title || row.cells?.[0] || t('realmGateUi.fallback')));
    if (row.flag) card.appendChild(el('p', 'realm-gate-resonance', row.flag.text));
    if (row.tags?.includes('cooldown')) card.appendChild(el('p', 'realm-gate-cooldown', row.cells?.[3] || t('realmGateUi.cooling')));
    if (row.isMuted) card.appendChild(el('span', 'realm-gate-mist', t('realmGateUi.locked')));
    const action = row.commands?.find((cmd) => cmd.id.startsWith('delve:start:')) || row.commands?.find((cmd) => cmd.isMain || cmd.kind === 'Primary') || row.commands?.[0];
    if (action) {
      const button = el('button', 'realm-gate-cta', t('realmGateUi.explore'));
      button.type = 'button';
      button.addEventListener('click', () => this.triggerCommand(action));
      card.appendChild(button);
    }
    deck.appendChild(card);
  }
  return deck;
}

