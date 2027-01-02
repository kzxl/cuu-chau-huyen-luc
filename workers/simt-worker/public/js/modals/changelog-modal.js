import { CHANGELOG_ENTRIES, GAME_RELEASE_DATE, GAME_VERSION_LABEL } from '../changelog-content.js';
import { el } from '../dom-utils.js';
import { t } from '../../engine/core/i18n.js';

export function createChangelogModal({ showModal, closeModal }) {
  function openChangelogModal(options = {}) {
    let filter = 'all';
    const root = el('section', 'changelog-modal');
    const release = el('p', 'changelog-release', `${GAME_VERSION_LABEL} · ${GAME_RELEASE_DATE}`);
    const filters = el('div', 'changelog-filters');
    const list = el('div', 'changelog-list');
    const render = () => {
      filters.replaceChildren();
      for (const [key, label] of [
        ['all', t('changelogUi.filterAll')],
        ['added', t('changelogUi.filterAdded')],
        ['balanced', t('changelogUi.filterBalanced')],
        ['fixed', t('changelogUi.filterFixed')],
      ]) {
        const button = el('button', 'btn btn-ghost btn-sm', label);
        button.type = 'button';
        button.setAttribute('aria-pressed', String(filter === key));
        button.addEventListener('click', () => { filter = key; render(); });
        filters.append(button);
      }
      list.replaceChildren();
      let shown = 0;
      CHANGELOG_ENTRIES.forEach((entry, index) => {
        const categories = Object.entries(entry.categories).filter(([category, items]) => (filter === 'all' || filter === category) && items.length > 0);
        if (categories.length === 0) return;
        shown += 1;
        const card = el(index === 0 || filter !== 'all' ? 'section' : 'details', 'changelog-card');
        if (card.tagName === 'DETAILS') {
          const summary = el('summary', 'changelog-summary', `v${entry.version} · ${entry.titleVi} · ${entry.date}`);
          card.append(summary);
        }
        const heading = el('h3', 'changelog-title', `${index === 0 ? `${GAME_VERSION_LABEL} · ` : `v${entry.version} · `}${entry.titleVi}`);
        const date = el('p', 'changelog-date', entry.date);
        const intro = el('p', 'changelog-summary-text', entry.summaryVi);
        const content = el('div', 'changelog-entry-content');
        content.append(heading, date, intro);
        const labels = {
          added: t('changelogUi.catAdded'),
          changed: t('changelogUi.catChanged'),
          balanced: t('changelogUi.catBalanced'),
          fixed: t('changelogUi.catFixed'),
        };
        for (const [category, items] of categories) {
          const group = el('section', 'changelog-category');
          group.appendChild(el('h4', 'changelog-category-label', labels[category]));
          const ul = el('ul', '');
          items.forEach((item) => ul.appendChild(el('li', '', item)));
          group.appendChild(ul);
          content.appendChild(group);
        }
        card.append(content);
        list.appendChild(card);
      });
      if (shown === 0) list.appendChild(el('p', 'changelog-date', t('changelogUi.empty')));
    };
    render();
    root.append(release, filters, list);
    const actions = el('div', 'changelog-actions');
    const button = el('button', 'btn btn-ghost', options.returnToSettings ? t('changelogUi.backToSettings') : t('changelogUi.close'));
    button.type = 'button';
    button.addEventListener('click', () => {
      closeModal();
      if (options.returnToSettings) globalThis.dispatchEvent(new CustomEvent('simt:open-settings'));
    });
    actions.append(button);
    showModal(t('changelogUi.title'), '', [root, actions]);
  }
  return { openChangelogModal };
}
