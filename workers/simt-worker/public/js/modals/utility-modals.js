/**
 * Utility modals: settings, legal/credits, alerts, and file downloads.
 */
import { Api } from '../api.js';
import { el } from '../dom-utils.js';
import { countAlerts, groupAlerts, visibleAlerts } from '../settings.js';
import { LEGAL_META, LEGAL_TABS } from '../legal-content.js';
import { GAME_VERSION_LABEL } from '../changelog-content.js';
import { t, getLocale, SUPPORTED_LOCALES, LOCALE_LABELS } from '../../engine/core/i18n.js';

/** Localized label with a Vietnamese fallback while the key is absent from the catalogs. */
function tr(key, fallback) {
  const text = t(key);
  return text === key ? fallback : text;
}

export function downloadJsonFile(filename, jsonText) {
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'simt-save.simt.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadBinaryFile(filename, bytes) {
  const blob = new Blob([bytes], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'simt-save.simz';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createUtilityModals(shared) {
  const {
    state,
    dom,
    toast,
    updateHud,
    openScreen,
    showModal,
    closeModal,
    exportCurrentSave,
    openSaveList,
    commitSettings,
    getMapCanvas,
    modals,
  } = shared;

  function settingsChoice(label, key, options) {
    const row = el('div', 'settings-row');
    row.appendChild(el('span', 'settings-label', label));
    const group = el('div', 'settings-choices');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    for (const [value, text] of options) {
      const btn = el('button', `btn btn-sm${state.settings[key] === value ? ' btn-seal' : ''}`, text);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(state.settings[key] === value));
      btn.addEventListener('click', () => {
        commitSettings({ [key]: value });
        showSettingsModal();
      });
      group.appendChild(btn);
    }
    row.appendChild(group);
    return row;
  }

  function settingsToggle(label, key) {
    return settingsChoice(label, key, [[true, t('settings.on')], [false, t('settings.off')]]);
  }

  /** Language row for the supported locales. */
  function settingsLanguage() {
    const label = tr('settings.language', 'Ngôn ngữ');
    const current = state.settings.locale || getLocale();
    const row = el('div', 'settings-row');
    row.appendChild(el('span', 'settings-label', label));
    const group = el('div', 'settings-choices');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    for (const code of SUPPORTED_LOCALES) {
      const btn = el('button', `btn btn-sm${current === code ? ' btn-seal' : ''}`, LOCALE_LABELS[code] || code);
      btn.type = 'button';
      btn.lang = code;
      btn.setAttribute('aria-pressed', String(current === code));
      btn.addEventListener('click', () => {
        globalThis.dispatchEvent(new CustomEvent('simt:locale-changed', { detail: { locale: code } }));
        showSettingsModal();
      });
      group.appendChild(btn);
    }
    row.appendChild(group);
    return row;
  }

  function showLegalModal(initialTab = 'terms', { returnToSettings = true } = {}) {
    if (dom.modalCard) {
      delete dom.modalCard.dataset.sessionKind;
      dom.modalCard.classList.remove('is-settings');
      dom.modalCard.classList.add('is-legal');
    }

    let activeTab = LEGAL_TABS.some((t) => t.id === initialTab) ? initialTab : 'terms';

    const tabs = el('div', 'legal-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', tr('legalUi.tabsAria', 'Điều khoản và chính sách'));

    const listWrap = el('div', 'legal-list');
    listWrap.setAttribute('role', 'tabpanel');

    const footer = el('div', 'legal-footer');
    const note = el('p', 'legal-footer-note', LEGAL_META.footerNoteVi);
    const ackBtn = el('button', 'btn legal-ack-btn', LEGAL_META.ackLabelVi);
    ackBtn.type = 'button';
    ackBtn.id = 'btn-legal-ack';
    ackBtn.addEventListener('click', () => {
      if (returnToSettings) {
        showSettingsModal();
      } else {
        closeModal();
      }
    });
    footer.append(note, ackBtn);

    const tabButtons = new Map();

    function renderActiveTab() {
      const current = LEGAL_TABS.find((t) => t.id === activeTab) || LEGAL_TABS[0];
      for (const [id, btn] of tabButtons.entries()) {
        const isActive = id === current.id;
        btn.classList.toggle('is-active', isActive);
        btn.setAttribute('aria-selected', String(isActive));
        btn.tabIndex = isActive ? 0 : -1;
      }

      note.textContent = current.footerNoteVi || LEGAL_META.footerNoteVi;
      listWrap.setAttribute('aria-labelledby', `legal-tab-${current.id}`);
      listWrap.replaceChildren();

      if (current.kind === 'credits') {
        const ul = el('ul', 'legal-credits-list');
        for (const item of current.items) {
          const li = el('li', 'legal-credit-item');
          const link = document.createElement('a');
          link.className = 'legal-credit-link';
          link.href = item.url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = item.name;
          const metaParts = [item.author, item.license, item.roleVi].filter(Boolean);
          const meta = el('span', 'legal-credit-meta', ` · ${metaParts.join(' · ')}`);
          li.append(link, meta);
          ul.appendChild(li);
        }
        listWrap.appendChild(ul);

        if (Array.isArray(current.originalAssets) && current.originalAssets.length > 0) {
          const box = el('div', 'legal-original-box');
          box.appendChild(el('h3', 'legal-original-title', tr('legalUi.originalTitle', 'Tài nguyên tự sinh (không dùng bản ghi bên thứ ba)')));
          const oList = el('ul', 'legal-original-list');
          for (const asset of current.originalAssets) {
            const li = el('li', '');
            li.append(el('strong', '', `${asset.labelVi}: `), document.createTextNode(asset.detailVi));
            oList.appendChild(li);
          }
          box.appendChild(oList);
          listWrap.appendChild(box);
        }

        if (Array.isArray(current.licenseNotes) && current.licenseNotes.length > 0) {
          const details = el('details', 'legal-license-details');
          details.appendChild(el('summary', '', tr('legalUi.licenseSummary', 'Tóm tắt điều kiện giấy phép (SIL OFL 1.1 · MIT / ISC · Apache-2.0)')));
          const lList = el('ul', 'legal-license-list');
          for (const entry of current.licenseNotes) {
            const li = el('li', '');
            li.append(el('strong', '', `${entry.license}: `), document.createTextNode(entry.summaryVi));
            lList.appendChild(li);
          }
          details.appendChild(lList);
          listWrap.appendChild(details);
        }
      } else {
        const list = el('ol', 'legal-clauses');
        for (const item of current.items) {
          const li = el('li', 'legal-clause');
          const num = el('span', 'legal-num', String(item.number));
          num.setAttribute('aria-hidden', 'true');
          const content = el('div', 'legal-clause-body');
          content.append(
            el('h3', 'legal-clause-title', item.headingVi),
            el('p', 'legal-clause-text', item.bodyVi),
          );
          li.append(num, content);
          list.appendChild(li);
        }
        listWrap.appendChild(list);
      }
      listWrap.scrollTop = 0;
    }

    for (const tab of LEGAL_TABS) {
      const btn = el('button', 'legal-tab', tab.labelVi);
      btn.type = 'button';
      btn.id = `legal-tab-${tab.id}`;
      btn.dataset.legalTab = tab.id;
      btn.setAttribute('role', 'tab');
      btn.addEventListener('click', () => {
        if (activeTab === tab.id) return;
        activeTab = tab.id;
        renderActiveTab();
      });
      tabButtons.set(tab.id, btn);
      tabs.appendChild(btn);
    }

    renderActiveTab();
    showModal(LEGAL_META.titleVi, LEGAL_META.subtitleVi, [tabs, listWrap, footer]);
  }

  function settingsButtons(label, ...buttons) {
    const row = el('div', 'settings-row');
    const choices = el('div', 'settings-choices');
    choices.append(...buttons);
    row.append(el('span', 'settings-label', label), choices);
    return row;
  }

  function showSettingsModal() {
    if (dom.modalCard) {
      dom.modalCard.classList.remove('is-legal');
      dom.modalCard.classList.add('is-settings');
    }
    const tabs = el('div', 'settings-tabs');
    tabs.setAttribute('role', 'tablist');
    for (const [id, label] of [
      ['display', t('settings.tabDisplay')],
      ['play', t('settings.tabPlay')],
      ['saves', t('settings.tabSaves')],
      ['legal', t('settings.tabLegal')],
    ]) {
      const tab = el('button', `settings-tab${state.settingsTab === id ? ' is-active' : ''}`, label);
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(state.settingsTab === id));
      tab.addEventListener('click', () => {
        state.settingsTab = id;
        showSettingsModal();
      });
      tabs.appendChild(tab);
    }

    const body = el('div', 'settings-panel');
    if (state.settingsTab === 'display') {
      body.append(
        settingsLanguage(),
        settingsChoice(t('settings.fontSize'), 'font', [['md', t('settings.sizeMd')], ['lg', t('settings.sizeLg')], ['xl', t('settings.sizeXl')]]),
        settingsChoice(t('settings.iconSize'), 'icons', [['md', t('settings.sizeMd')], ['lg', t('settings.sizeLg')], ['xl', t('settings.sizeXl')]]),
        settingsToggle(t('settings.hints'), 'hints'),
        settingsToggle(t('settings.preview'), 'preview'),
        settingsChoice(t('settings.motion'), 'motion', [['system', t('settings.motionSystem')], ['reduce', t('settings.motionReduce')]])
      );
    } else if (state.settingsTab === 'play') {
      body.append(
        settingsChoice(t('settings.news'), 'news', [['all', t('settings.newsAll')], ['important', t('settings.newsImportant')], ['off', t('settings.off')]]),
        settingsToggle(t('settings.letters'), 'letters'),
        settingsToggle(t('settings.chatDialog'), 'chatDialog'),
        settingsToggle(t('settings.autoSkill'), 'autoSkill'),
        settingsToggle(t('settings.ambienceAudio'), 'ambienceAudio'),
        settingsToggle(t('settings.travellers'), 'travellers'),
        settingsToggle(t('settings.routes'), 'routes')
      );
    }

    const saveBtn = el('button', 'btn btn-seal', t('settings.saveBtn'));
    saveBtn.type = 'button';
    saveBtn.id = 'btn-saves';
    saveBtn.title = t('settings.saveTip');
    saveBtn.addEventListener('click', () => {
      openSaveList().catch((err) => toast(err.message, 'error'));
    });

    const loadBtn = el('button', 'btn', t('settings.loadBtn'));
    loadBtn.type = 'button';
    loadBtn.id = 'btn-load-save';
    loadBtn.title = t('settings.loadTip');
    loadBtn.addEventListener('click', () => {
      openSaveList().catch((err) => toast(err.message, 'error'));
    });

    const exportBtn = el('button', 'btn', t('settings.exportBtn'));
    exportBtn.type = 'button';
    exportBtn.id = 'btn-export-save';
    exportBtn.title = t('settings.exportTip');
    exportBtn.addEventListener('click', () => {
      exportCurrentSave().catch((err) => toast(err.message, 'error'));
    });

    const simzBtn = el('button', 'btn btn-sm', t('settings.exportSimz'));
    simzBtn.type = 'button';
    simzBtn.title = t('settings.exportSimzTip');
    simzBtn.addEventListener('click', async () => {
      try {
        const res = await Api.exportSave(state.hud?.campaignId || null, { format: 'simz' });
        downloadBinaryFile(res.filename, res.bytes);
      } catch (err) { toast(err.message, 'error'); }
    });

    const importBtn = el('button', 'btn', t('settings.importBtn'));
    importBtn.type = 'button';
    importBtn.id = 'btn-import-settings';
    importBtn.title = t('settings.importTip');
    importBtn.addEventListener('click', () => dom.importSaveInput?.click());

    const closeBtn = el('button', 'btn btn-ghost', t('settings.close'));
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', closeModal);

    const legalRow = el('div', 'settings-row settings-legal-row');
    legalRow.appendChild(el('span', 'settings-label', t('settings.legalCredits')));
    const legalChoices = el('div', 'settings-choices');
    legalChoices.setAttribute('role', 'group');
    legalChoices.setAttribute('aria-label', t('settings.legalCredits'));

    const termsBtn = el('button', 'btn btn-sm', t('settings.terms'));
    termsBtn.type = 'button';
    termsBtn.id = 'btn-legal-terms';
    termsBtn.addEventListener('click', () => {
      showLegalModal('terms', { returnToSettings: true });
    });

    const privacyBtn = el('button', 'btn btn-sm', t('settings.privacy'));
    privacyBtn.type = 'button';
    privacyBtn.id = 'btn-legal-privacy';
    privacyBtn.addEventListener('click', () => {
      showLegalModal('privacy', { returnToSettings: true });
    });

    const ossBtn = el('button', 'btn btn-sm', t('settings.oss'));
    ossBtn.type = 'button';
    ossBtn.id = 'btn-legal-oss';
    ossBtn.addEventListener('click', () => {
      showLegalModal('oss', { returnToSettings: true });
    });

    legalChoices.append(termsBtn, privacyBtn, ossBtn);
    legalRow.appendChild(legalChoices);

    if (state.settingsTab === 'saves') {
      body.append(
        settingsButtons(t('settings.localSaves'), saveBtn, loadBtn),
        settingsButtons(t('settings.exportToFile'), exportBtn, simzBtn),
        settingsButtons(t('settings.importFromFile'), importBtn)
      );
    } else if (state.settingsTab === 'legal') {
      const versionRow = el('div', 'settings-row');
      versionRow.appendChild(el('span', 'settings-label', t('settings.versionChangelog', { version: GAME_VERSION_LABEL })));
      const changelogBtn = el('button', 'btn btn-ghost btn-sm', t('settings.changelogBtn'));
      changelogBtn.type = 'button';
      changelogBtn.id = 'btn-open-changelog';
      changelogBtn.addEventListener('click', () => globalThis.dispatchEvent(new CustomEvent('simt:open-changelog', { detail: { returnToSettings: true } })));
      versionRow.appendChild(changelogBtn);
      body.append(versionRow, legalRow);
    }
    const actions = el('div', 'settings-actions');
    actions.append(closeBtn);
    showModal(t('settings.title'), t('settings.subtitle'), [tabs, body, actions]);
  }

  function showAlertsModal() {
    const alerts = visibleAlerts(state.hud?.alerts || [], state.settings);
    if (alerts.length === 0) {
      showModal(t('alerts.title'), t('alerts.stable'), [
        el('p', '', t('alerts.empty')),
        (() => {
          const b = el('button', 'btn btn-seal', t('settings.close'));
          b.type = 'button';
          b.addEventListener('click', closeModal);
          return b;
        })()
      ]);
      return;
    }

    const button = (label, cls, onClick) => {
      const node = el('button', `btn btn-sm${cls}`, label);
      node.type = 'button';
      node.addEventListener('click', onClick);
      return node;
    };
    const alertRow = (a) => {
      const row = el('div', `advice-bar alert-row${a.level === 'Info' ? '' : ' is-warn'}`);
      const actions = el('div', 'alert-actions');
      if (a.gateId != null || a.cityId != null) {
        actions.append(button(t('alerts.locate'), ' btn-ghost', () => {
          closeModal();
          if (a.gateId != null) getMapCanvas().focusGate(a.gateId);
          else getMapCanvas().focusCity(a.cityId);
        }));
      }
      if (state.hud?.session && a.message.includes('dở dang')) {
        actions.append(button(t('alerts.resume'), ' btn-seal', async () => {
          if (state.busy) return;
          const screenId = state.hud.session?.kind === 'wild' ? 'world.chronicle' : 'world.realms';
          try {
            const res = await Api.executeCommand(screenId, 'session:resume', null);
            if (res.state) updateHud(res.state);
            // Late-bound: the session modal lives in stroll-event-modals.js.
            if (res.session) modals.showInteractiveModal(res.session, screenId);
            else toast(res.message || t('alerts.resumeFailed'), 'error');
          } catch (err) {
            toast(err.message, 'error');
          }
        }));
      } else if (a.screenId) {
        actions.append(button(t('alerts.open'), '', () => {
          closeModal();
          openScreen(a.screenId);
        }));
      }
      row.append(el('span', '', a.message), actions);
      return row;
    };
    const nodes = groupAlerts(alerts).map((group) => {
      const section = el('section', 'alert-group');
      section.append(el('h3', 'section-heading', group.heading), ...group.items.map(alertRow));
      return section;
    });
    const waiting = countAlerts(alerts);
    showModal(t('alerts.title'), waiting > 0 ? t('alerts.waitingCount', { n: waiting }) : t('alerts.stable'), nodes);
  }

  return {
    showSettingsModal,
    showLegalModal,
    showAlertsModal,
  };
}
