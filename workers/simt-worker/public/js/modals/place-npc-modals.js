/**
 * Place and NPC modals: inns/shops, the job board, city finds, notices,
 * haggling, a person's card, and the NPC quick dialogue.
 */
import { formatInt } from '@kzxl/zerojs/text';
import { Api } from '../api.js';
import { bustPortrait, el, leaderRow, portrait } from '../dom-utils.js';
import { progressBar, tagChip } from '../screen-sections.js';
import { saveSettings } from '../settings.js';
import { t } from '../../engine/core/i18n.js';

export function createPlaceNpcModals(shared) {
  const {
    state,
    dom,
    toast,
    setDrawerStatus,
    updateHud,
    openScreen,
    showModal,
    closeModal,
    waitMs,
    prefersReducedMotion,
    executeCommand,
    replaceChatAbort,
    getMapCanvas,
    getScreenRenderer,
    plainCard,
    modalButton,
  } = shared;

  /** Inside an inn, clinic, or shop: its keeper on top, then what can be done there. */
  function showPlaceModal(place) {
    if (!place) return;
    const keeper = el('button', 'place-keeper');
    keeper.type = 'button';
    const names = el('span', 'place-keeper-text');
    names.append(el('strong', '', place.keeper.nameVi), el('span', 'place-keeper-role', place.keeper.titleVi));
    keeper.append(portrait(place.keeper.portrait, place.keeper.nameVi), names, el('span', 'place-keeper-view', t('placesUi.view')));
    keeper.addEventListener('click', () => showPersonModal(place.keeper.id, { onBack: () => showPlaceModal(place) }));

    const list = el('div', 'place-choices');
    place.choices.forEach((choice, index) => {
      const facts = [
        choice.cost ? `${formatInt(choice.cost)} ${t('currency.stones')}` : '',
        choice.days ? t('placesUi.days', { n: choice.days }) : '',
      ].filter(Boolean).join(' · ');
      const btn = modalButton('', 'place-choice', () => {
        if (choice.openScreen) {
          closeModal();
          openScreen(choice.openScreen);
        } else {
          executeCommand('world.map', choice.commandId, null);
        }
      });
      btn.disabled = Boolean(choice.blockedVi);
      btn.append(
        el('span', 'place-choice-label', `${index + 1}. ${choice.label}${facts ? ` (${facts})` : ''}`),
        el('span', 'place-choice-note', choice.blockedVi ? `${choice.effectVi}. ${choice.blockedVi}.` : choice.effectVi)
      );
      list.appendChild(btn);
    });
    list.appendChild(modalButton(`${place.choices.length + 1}. ${t('placesUi.leave')}`, 'place-choice', closeModal));
    plainCard();
    showModal(`${place.nameVi} · ${place.cityVi}`, '', [keeper, el('p', 'session-narrative', place.sceneVi), list]);
  }

  /** The job board: what the player has promised, then what townspeople are asking for. */
  function showJobsModal(board) {
    const run = (commandId) => executeCommand('world.map', commandId, null);
    const heading = (text) => el('h3', 'section-heading', text);
    const card = (head, notes, ...buttons) => {
      const node = el('div', 'job-card');
      node.appendChild(el('div', 'place-choice-label', head));
      for (const note of notes) if (note) node.appendChild(el('div', 'place-choice-note', note));
      const bar = el('div', 'person-actions');
      bar.append(...buttons);
      if (buttons.length > 0) node.appendChild(bar);
      return node;
    };

    const active = board.active.map((job) => card(
      job.headVi,
      [job.noteVi, job.riskVi],
      ...(job.doLabel ? [modalButton(job.doLabel, 'btn btn-seal btn-sm', () => run(job.doCommand))] : []),
      modalButton(t('placesUi.returnJob'), 'btn btn-ghost btn-sm', () => run(job.dropCommand))
    ));
    const offers = board.offers.map((offer) => {
      const take = modalButton(t('placesUi.takeJob'), 'btn btn-sm', () => run(offer.command));
      take.disabled = Boolean(offer.blockedVi);
      const node = card(offer.headVi, [offer.lineVi, offer.noteVi, offer.riskVi, offer.blockedVi], take);
      const giver = modalButton('', 'job-giver', () => showPersonModal(offer.giver.id, { onBack: () => showJobsModal(board) }));
      giver.append(portrait(offer.giver.portrait, offer.giver.nameVi), `${offer.giver.nameVi}, ${offer.giver.titleVi}`);
      node.prepend(giver);
      return node;
    });
    const list = el('div', 'place-choices');
    if (active.length > 0) list.append(heading(t('placesUi.activeJobs', { cur: active.length, max: board.maxActive })), ...active);
    list.append(
      heading(t('placesUi.cityOffers', { n: offers.length })),
      ...(offers.length > 0 ? offers : [el('p', 'section-note', t('placesUi.emptyJobs', { days: board.renewDays }))])
    );
    plainCard();
    showModal(t('placesUi.jobBoardTitle', { city: board.cityVi }), t('placesUi.jobRenewSub', { days: board.renewDays }), [list, modalButton(t('placesUi.close'), 'btn btn-ghost', closeModal)]);
  }

  /** Two lists for one city: what it always gives, and what may turn up there. */
  async function showCityFindsModal(city) {
    const [{ cityFinds }, { RARITY_VI }] = await Promise.all([import('../../engine/modules/city-finds.js'), import('../../engine/modules/economy-data.js')]);
    const discoveredLairIds = (getMapCanvas()?.scene?.wildLairs || []).filter((lair) => lair.discovered).map((lair) => lair.id);
    const finds = cityFinds(city.id, { discoveredLairIds });
    const grade = (rarity) => el('span', `grade is-${rarity}`, RARITY_VI[rarity]);

    const groupRow = (group) => {
      const row = el('details', 'finds-group');
      const range = el('span', 'finds-range');
      range.append(grade(group.low));
      if (group.high !== group.low) range.append(' – ', grade(group.high));
      const summary = el('summary');
      summary.append(el('span', 'finds-label', `${group.labelVi} (${group.items.length})`), range);
      const list = el('ul', 'finds-items');
      for (const item of group.items) {
        const line = el('li', '', item.nameVi);
        line.append(' ', grade(item.rarity));
        list.appendChild(line);
      }
      row.append(summary, list);
      return row;
    };
    const panel = (parts) => {
      const node = el('div', 'finds-panel');
      for (const part of parts) {
        const block = el('section', 'finds-part');
        block.append(el('h3', 'section-heading', part.titleVi), el('p', 'finds-note', part.noteVi), ...part.groups.map(groupRow));
        node.appendChild(block);
      }
      return node;
    };

    const body = el('div');
    const tabs = el('div', 'finds-tabs');
    const views = [['Kiếm được', finds.steady], ['Có thể gặp', finds.chances]].map(([label, parts]) => {
      const tab = modalButton(`${label} (${parts.length})`, 'filter-chip', () => select(label));
      tabs.appendChild(tab);
      return { label, tab, node: panel(parts) };
    });
    const select = (label) => {
      for (const view of views) {
        const isActive = view.label === label;
        view.tab.classList.toggle('is-active', isActive);
        view.tab.setAttribute('aria-pressed', String(isActive));
        if (isActive) body.replaceChildren(view.node);
      }
    };
    select(views[0].label);
    plainCard();
    showModal(finds.nameVi, 'Ở đây có gì', [tabs, body]);
  }

  /** Asks the server again for one more or one fewer, so prices are always its own. */
  function qtyStepper({ qty, maxQty }, openCommand, screenId) {
    const stepper = el('div', 'qty-controls');
    const step = (label, ariaLabel, next) => {
      const btn = modalButton(label, 'btn btn-sm btn-ghost', () => executeCommand(screenId, `${openCommand}:${next}`, null));
      btn.setAttribute('aria-label', ariaLabel);
      btn.disabled = next < 1 || next > maxQty;
      return btn;
    };
    stepper.append(
      el('span', 'vital-label', 'Số lượng:'),
      step('−', 'Bớt 1', qty - 1),
      el('strong', 'haggle-qty', String(qty)),
      step('+', 'Thêm 1', qty + 1),
      el('span', 'vital-label', `tối đa ${maxQty}`)
    );
    return stepper;
  }

  function pricedChoices(choices, leaveVi, screenId) {
    const list = el('div', 'place-choices');
    choices.forEach((choice, index) => {
      const btn = modalButton('', 'place-choice', () => executeCommand(screenId, choice.commandId, null));
      btn.disabled = Boolean(choice.blockedVi);
      btn.append(
        el('span', 'place-choice-label', `${index + 1}. ${choice.label} (${formatInt(choice.total)} linh thạch)`),
        el('span', 'place-choice-note', choice.blockedVi || choice.noteVi)
      );
      list.appendChild(btn);
    });
    list.appendChild(modalButton(`${choices.length + 1}. ${leaveVi}`, 'place-choice', closeModal));
    return list;
  }

  /** Putting up a notice: what comes back, how many, and how much to offer. */
  function showNoticeModal(notice) {
    plainCard();
    showModal(notice.titleVi, notice.subVi, [
      el('p', 'session-narrative', notice.lineVi),
      ...(notice.qtyCommand ? [qtyStepper(notice, notice.qtyCommand, notice.screenId)] : []),
      pricedChoices(notice.choices, 'Thôi, để sau', notice.screenId),
    ]);
  }

  /** Bargaining over one thing: who sells it, what they say, and every price that can be offered. */
  function showHaggleModal(deal) {
    const { vendor, item } = deal;
    const keeper = el('button', 'place-keeper');
    keeper.type = 'button';
    const names = el('span', 'place-keeper-text');
    names.append(
      el('strong', '', vendor.nameVi),
      el('span', 'place-keeper-role', `${vendor.titleVi} · Hảo cảm ${vendor.affinity}/100`),
      el('span', 'place-keeper-role', `Kiên nhẫn ${vendor.patience}/${vendor.maxPatience}`)
    );
    keeper.append(portrait(vendor.portrait, vendor.nameVi), names, el('span', 'place-keeper-view', 'Xem'));
    keeper.addEventListener('click', () => showPersonModal(vendor.id, { onBack: () => showHaggleModal(deal) }));

    const stepper = qtyStepper(deal, `haggle:open:${item.id}`, 'trade.bazaar');
    const list = pricedChoices(deal.choices, 'Thôi, không mua', 'trade.bazaar');
    plainCard();
    showModal(`Trả giá · ${item.nameVi}`, `Giá niêm yết ${formatInt(deal.listUnit)} linh thạch mỗi món · mua xong tốn 2 ngày`, [keeper, el('p', 'session-narrative', deal.lineVi), stepper, list]);
  }

  /** Who someone is, with the talks open right now. The facts are those of their row in "Anh Hùng & Giao Tình". */
  async function showPersonModal(npcId, { onBack = null } = {}) {
    let row;
    try {
      const screen = await Api.getScreen(`social.person:${npcId}`);
      [row] = screen.sections[0].rows;
    } catch (err) {
      toast(err.message, 'error');
      return;
    }
    const head = el('div', 'appraisal-head');
    const names = el('div', 'rel-text');
    names.append(el('div', 'appraisal-title', row.title), el('div', 'appraisal-sub', row.subtitle || ''));
    if (row.chip && row.chip.text !== row.progress?.label) names.appendChild(tagChip(row.chip));
    if (row.progress) names.appendChild(progressBar(row.progress));
    head.append(bustPortrait(row.portrait, row.title), names);

    const facts = el('div', 'person-facts');
    for (const d of row.details) if (!d.isMore) facts.appendChild(leaderRow(d.label, d.value));
    const bio = row.details.find((d) => d.label === 'Tiểu sử')?.value;

    const actions = el('div', 'person-actions');
    const talk = row.commands.find((c) => /^(local_chat|chat):/.test(c.id));
    if (talk) {
      const isSpent = talk.cost === 'mai gặp lại';
      actions.appendChild(modalButton(
        isSpent ? 'Trò chuyện' : 'Đàm đạo (1 lần/ngày)',
        'btn btn-seal',
        async () => {
          const res = await executeCommand('social.heroes', isSpent ? `npc_chat:open:${npcId}` : talk.id, null);
          if (res?.ok && !isSpent && state.settings.chatDialog === false) showPersonModal(npcId, { onBack });
        }
      ));
    }
    for (const cmd of row.commands.filter((c) => /^(job:take|party:invite|npc_spar:challenge):/.test(c.id))) {
      actions.appendChild(modalButton(`${cmd.label} (${cmd.cost})`, 'btn', async () => {
        const res = await executeCommand('social.heroes', cmd.id, null);
        // The other two open a dialog of their own.
        if (res?.ok && cmd.id.startsWith('party:')) showPersonModal(npcId, { onBack });
      }));
    }
    if (row.key.startsWith('hero:')) {
      actions.appendChild(modalButton('Xem đầy đủ', 'btn', () => {
        closeModal();
        openScreen('social.heroes', { filterChip: row.isHere ? 'here' : 'all' });
      }));
    }
    actions.appendChild(modalButton(onBack ? 'Quay lại' : 'Đóng', 'btn btn-ghost', onBack ?? closeModal));
    plainCard();
    const profile = row.companionProfile;
    if (profile) {
      const tablist = el('div', 'dao-tabs');
      tablist.setAttribute('role', 'tablist');
      tablist.setAttribute('aria-label', 'Hồ sơ đạo lữ');
      const panel = el('section', 'dao-profile-panel');
      panel.setAttribute('role', 'tabpanel');
      const tabs = [['profile', 'Hồ sơ'], ['relationship', 'Quan hệ'], ['inventory', 'Hành trang']];
      const renderTab = (key) => {
        panel.replaceChildren();
        const section = profile[key] || (key === 'profile' ? profile : {});
        if (key === 'profile') {
          const letter = section.letterCard || profile.letterCard;
          if (letter) {
            const card = el('article', 'dao-letter-card');
            const banner = document.createElement('img');
            banner.className = 'dao-letter-banner'; banner.alt = ''; banner.src = `./assets/scenes/dao-companion/${letter.bannerCode}.webp`;
            banner.addEventListener('error', () => { banner.removeAttribute('src'); card.classList.add('is-banner-fallback'); }, { once: true });
            card.append(banner, el('h3', '', 'Lời nhắn của đạo lữ'), el('p', 'dao-letter-copy', letter.text || letter.textVi || ''));
            panel.appendChild(card);
          }
          const life = section.lifeChronicle || profile.lifeChronicle;
          const timeline = el('section', 'dao-life-timeline');
          timeline.appendChild(el('h3', '', 'Lịch sử cuộc đời · Bình Sinh Ký'));
          const arcLabel = life?.arcLabel || profile.arcLabel;
          const stageLabel = life?.stageLabel || profile.stageLabel;
          if (arcLabel || stageLabel) timeline.appendChild(el('p', 'dao-profile-fact', `Hướng tu: ${arcLabel || '—'} · Giai đoạn: ${stageLabel || '—'}`));
          const events = Array.isArray(life) ? life : (life?.events || []);
          if (events.length) for (const event of events) timeline.appendChild(el('p', 'dao-life-event', `${event.date || event.year || ''} ${event.text || event.label || event.textVi || ''}`.trim()));
          else timeline.appendChild(el('p', 'dao-profile-empty', 'Chưa ghi lại biến cố trong đời.'));
          panel.appendChild(timeline);
        } else {
          const entries = Array.isArray(section) ? section : Object.entries(section);
          if (entries.length) for (const entry of entries) panel.appendChild(el('p', 'dao-profile-fact', Array.isArray(entry) ? `${entry[0]} · ${entry[1]}` : String(entry)));
          else panel.appendChild(el('p', 'dao-profile-empty', 'Chưa có ghi chép.'));
          if (key === 'inventory') {
            const works = (Array.isArray(profile.works) && profile.works.length) ? profile.works : section.works;
            if (Array.isArray(works) && works.length) {
              const block = el('section', 'dao-npc-works');
              block.appendChild(el('h3', '', 'Tác phẩm & Đan dược'));
              for (const work of works) {
                const description = [work.nameVi, work.kind, work.qualityNameVi, work.lotCode].filter(Boolean).join(' · ');
                block.appendChild(el('p', 'dao-profile-fact', description));
              }
              panel.appendChild(block);
            }
          }
        }
      };
      tabs.forEach(([key, label], index) => {
        const tab = el('button', 'dao-tab', label); tab.type = 'button'; tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', String(index === 0)); tab.tabIndex = index === 0 ? 0 : -1;
        tab.addEventListener('click', () => { [...tablist.children].forEach((node) => { node.setAttribute('aria-selected', 'false'); node.tabIndex = -1; }); tab.setAttribute('aria-selected', 'true'); tab.tabIndex = 0; renderTab(key); });
        tab.addEventListener('keydown', (event) => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); const next = (index + (event.key === 'ArrowRight' ? 1 : 2)) % 3; tablist.children[next].focus(); tablist.children[next].click(); } });
        tablist.appendChild(tab);
      });
      renderTab('profile');
      actions.classList.add('dao-quick-actions');
      showModal(row.title, row.place, [head, tablist, panel, facts, actions]);
    } else showModal(row.title, row.place, [head, facts, ...(bio && bio !== '—' ? [el('p', 'session-narrative', bio)] : []), actions]);
  }

  function buildNpcChatBubble(msg, dialogue) {
    const isPlayer = msg.side === 'player';
    const row = el('div', `npc-chat-msg${isPlayer ? ' is-player' : ' is-npc'}`);
    if (!isPlayer) {
      row.appendChild(portrait(dialogue.npcPortrait, dialogue.npcName, 'npc-chat-msg-avatar'));
    }
    const bubble = el('div', 'npc-chat-bubble');
    bubble.appendChild(el('div', 'npc-chat-speaker', msg.speaker || (isPlayer ? dialogue.playerName : dialogue.npcName)));
    if (msg.gestureVi) {
      bubble.appendChild(el('p', 'npc-chat-gesture', msg.gestureVi));
    }
    bubble.appendChild(el('p', 'npc-chat-text', msg.textVi || ''));
    row.appendChild(bubble);
    return row;
  }

  function buildNpcChatTyping(dialogue) {
    const row = el('div', 'npc-chat-msg is-npc npc-chat-typing');
    row.appendChild(portrait(dialogue.npcPortrait, dialogue.npcName, 'npc-chat-msg-avatar'));
    const bubble = el('div', 'npc-chat-bubble');
    bubble.appendChild(el('span', 'npc-chat-typing-text', `${dialogue.npcName} đang đáp lời…`));
    row.appendChild(bubble);
    return row;
  }

  function showNpcChatModal(dialogue, screenId = 'social.heroes') {
    if (!dialogue) return;
    let aborted = false;
    let topicBusy = false;

    replaceChatAbort(() => {
      aborted = true;
    });

    if (dom.modalCard) {
      dom.modalCard.dataset.sessionKind = 'npc_chat';
      dom.modalCard.classList.remove('is-settings');
      dom.modalCard.classList.add('is-chat');
    }

    const header = el('div', 'npc-chat-header');
    const idBlock = el('div', 'npc-chat-identity');
    idBlock.appendChild(portrait(dialogue.npcPortrait, dialogue.npcName, 'npc-chat-avatar'));
    const meta = el('div', 'npc-chat-meta');
    meta.append(
      el('div', 'npc-chat-name', dialogue.npcName || ''),
      el('div', 'npc-chat-sub', dialogue.npcSubtitle || '')
    );
    idBlock.appendChild(meta);

    const aff = dialogue.affinity || { before: 0, after: 0, delta: 0, label: 'Lạ mặt', max: 100 };
    const affBox = el('div', 'npc-chat-affinity');
    const affTop = el('div', 'npc-chat-affinity-top');
    affTop.appendChild(el('span', 'npc-chat-affinity-label', `${aff.label} · ${aff.after}/${aff.max || 100}`));
    if (aff.delta > 0) {
      affTop.appendChild(el('span', 'npc-chat-delta is-positive', `+${aff.delta}`));
    } else if (aff.delta < 0) {
      affTop.appendChild(el('span', 'npc-chat-delta is-negative', String(aff.delta)));
    }
    const affTrack = el('div', 'npc-chat-affinity-track');
    const affFill = el('span', 'npc-chat-affinity-fill');
    affFill.style.width = `${Math.max(0, Math.min(100, Math.round((aff.after / (aff.max || 100)) * 100)))}%`;
    affTrack.appendChild(affFill);
    affBox.append(affTop, affTrack);
    header.append(idBlock, affBox);

    const feed = el('div', 'npc-chat-feed');
    feed.setAttribute('role', 'log');
    feed.setAttribute('aria-live', 'polite');
    const sceneEl = dialogue.sceneVi ? el('div', 'npc-chat-scene', dialogue.sceneVi) : null;
    if (sceneEl) feed.appendChild(sceneEl);

    const exchangeWrap = el('div', 'npc-chat-exchange');
    feed.appendChild(exchangeWrap);

    const summaryEl = dialogue.summaryVi ? el('div', 'npc-chat-summary', dialogue.summaryVi) : null;
    const scrollFeed = () => {
      feed.scrollTop = feed.scrollHeight;
    };

    const renderExchange = async (msgs, summaryText = '') => {
      exchangeWrap.replaceChildren();
      const list = (Array.isArray(msgs) ? msgs : []).slice(-2);
      if (summaryEl) {
        if (summaryText) summaryEl.textContent = summaryText;
        summaryEl.remove();
      }
      if (prefersReducedMotion() || list.length <= 1) {
        for (const msg of list) exchangeWrap.appendChild(buildNpcChatBubble(msg, dialogue));
        if (summaryEl && summaryEl.textContent) feed.appendChild(summaryEl);
        scrollFeed();
        return;
      }
      exchangeWrap.appendChild(buildNpcChatBubble(list[0], dialogue));
      scrollFeed();
      await waitMs(260);
      if (aborted) return;
      for (let i = 1; i < list.length; i += 1) {
        exchangeWrap.appendChild(buildNpcChatBubble(list[i], dialogue));
      }
      if (summaryEl && summaryEl.textContent) feed.appendChild(summaryEl);
      scrollFeed();
    };

    const topicsWrap = el('div', 'npc-chat-topics');
    topicsWrap.appendChild(el('div', 'npc-chat-topics-label', 'Chọn chuyện để nói'));
    const topicGrid = el('div', 'npc-chat-topic-grid');
    topicGrid.setAttribute('role', 'group');
    topicGrid.setAttribute('aria-label', 'Chủ đề trò chuyện');
    const topicButtons = [];

    for (const topic of (dialogue.topics || [])) {
      const chip = el('button', `btn npc-chat-topic${topic.asked ? ' is-asked' : ''}`, topic.label);
      chip.type = 'button';
      chip.disabled = Boolean(topic.asked);
      chip.addEventListener('click', async () => {
        if (aborted || topicBusy || chip.disabled) return;
        topicBusy = true;
        for (const b of topicButtons) b.disabled = true;
        try {
          const res = await Api.executeCommand(screenId, `npc_chat:topic:${dialogue.npcId}:${topic.key}`, null, { includeMap: false });
          if (aborted) return;
          if (res.state) updateHud(res.state);
          if (res.screen && state.activeScreenId === screenId) {
            dom.drawerTitle.textContent = res.screen.title;
            setDrawerStatus(res.screen.statusLine, res.screen.statusTip);
            getScreenRenderer().render(res.screen, { keepSelection: true });
          }
          const nextMsgs = Array.isArray(res.newMessages) && res.newMessages.length > 0
            ? res.newMessages
            : (res.dialogue?.messages || []);
          await renderExchange(nextMsgs, res.dialogue?.summaryVi || '');
          chip.classList.add('is-asked');
          topic.asked = true;
        } catch (err) {
          if (!aborted) toast(err.message, 'error');
        } finally {
          topicBusy = false;
          if (!aborted) {
            topicButtons.forEach((b, idx) => {
              b.disabled = Boolean((dialogue.topics || [])[idx]?.asked);
            });
          }
        }
      });
      topicButtons.push(chip);
      topicGrid.appendChild(chip);
    }
    topicsWrap.appendChild(topicGrid);

    const footer = el('div', 'npc-chat-footer');
    const autoLabel = el('label', 'npc-chat-auto');
    const autoCb = document.createElement('input');
    autoCb.type = 'checkbox';
    autoCb.checked = state.settings.chatDialog !== false;
    autoCb.addEventListener('change', () => {
      state.settings = saveSettings({ ...state.settings, chatDialog: autoCb.checked });
    });
    autoLabel.append(autoCb, el('span', '', 'Tự mở khi đàm đạo'));

    const footerActions = el('div', 'npc-chat-footer-actions');
    const byeBtn = el('button', 'btn btn-seal', 'Cáo từ');
    byeBtn.type = 'button';
    byeBtn.addEventListener('click', closeModal);
    footerActions.append(byeBtn);
    footer.append(autoLabel, footerActions);

    const subText = [dialogue.cityName, dialogue.dateShort].filter(Boolean).join(' · ');
    showModal(`Đàm đạo · ${dialogue.npcName}`, subText, [header, feed, topicsWrap, footer]);
    renderExchange(dialogue.messages, dialogue.summaryVi || '');
  }

  return {
    showNpcChatModal,
    showPlaceModal,
    showHaggleModal,
    showNoticeModal,
    showJobsModal,
    showCityFindsModal,
    showPersonModal,
  };
}
