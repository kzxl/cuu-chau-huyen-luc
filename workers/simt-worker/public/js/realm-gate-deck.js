import { el, realmArt } from './dom-utils.js';
import { t } from '../engine/core/i18n.js';
import { uiBadge, uiButton, uiCard } from './ui-kit.js';

export function renderRealmGateDeck(sec, items, sIdx) {
  const deck = el('div', 'realm-gate-deck');
  deck.dataset.sectionIndex = String(sIdx);
  for (const entry of items) {
    const row = entry.row;
    const isCooling = Boolean(row.tags?.includes('cooldown'));
    const card = uiCard({
      muted: Boolean(row.isMuted),
      accent: row.flag ? 'gold' : '',
      className: `realm-gate-card${row.isMuted ? ' is-locked' : ''}${isCooling ? ' is-cooling' : ''}${row.flag ? ' is-resonant' : ''}`,
    });
    const title = row.title || row.cells?.[0] || t('realmGateUi.fallback');
    const art = row.art
      ? realmArt(row.art, title, 'realm-gate-art')
      : el('div', 'realm-gate-art', title.slice(0, 1) || '玄');
    art.setAttribute('aria-hidden', 'true');
    card.appendChild(art);
    card.append(
      uiBadge(row.cells?.[2] || t('realmGateUi.fallback'), { tone: 'neutral', size: 'xs', className: 'realm-gate-tier' }),
      el('h3', 'realm-gate-title', title)
    );
    if (row.flag) card.appendChild(el('p', 'realm-gate-resonance', row.flag.text));
    if (isCooling) card.appendChild(el('p', 'realm-gate-cooldown', row.cells?.[3] || t('realmGateUi.cooling')));
    if (row.isMuted) card.appendChild(uiBadge(t('realmGateUi.locked'), { tone: 'warn', size: 'xs', className: 'realm-gate-mist' }));
    const action = row.commands?.find((cmd) => cmd.id.startsWith('delve:start:')) || row.commands?.find((cmd) => cmd.isMain || cmd.kind === 'Primary') || row.commands?.[0];
    if (action) {
      card.appendChild(uiButton(t('realmGateUi.explore'), {
        variant: 'primary',
        size: 'sm',
        className: 'realm-gate-cta',
        onClick: () => this.triggerCommand(action),
      }));
    }
    deck.appendChild(card);
  }
  return deck;
}
