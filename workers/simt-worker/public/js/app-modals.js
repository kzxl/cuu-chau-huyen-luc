/**
 * Modal builders extracted from app.js (completed session, interactive session,
 * stroll, NPC quick dialogue, settings, alerts, and JSON download).
 */
import { formatInt } from '@kzxl/zerojs/text';
import { Api } from './api.js';
import { artFigure, bustPortrait, el, leaderRow, portrait } from './dom-utils.js';
import { progressBar, tagChip } from './screen-sections.js';
import { deltaParts, uncoveredDeltaParts } from './delta-chips.js';
import { saveSettings, countAlerts, groupAlerts, visibleAlerts } from './settings.js';
import { LEGAL_META, LEGAL_TABS } from './legal-content.js';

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

export function createAppModals(ctx) {
  const {
    state,
    dom,
    toast,
    setDrawerStatus,
    updateHud,
    openScreen,
    showModal,
    closeModal,
    renderBeatFeed,
    waitMs,
    prefersReducedMotion,
    playClashScene,
    exportCurrentSave,
    openSaveList,
    commitSettings,
    executeCommand,
    replaceChatAbort,
  } = ctx;

  // Bind lazy getters via local helpers or direct ctx property access where needed
  const getMapCanvas = () => ctx.mapCanvas;
  const getScreenRenderer = () => ctx.screenRenderer;

  function showCompletedSessionModal(completed) {
    if (!completed) return;
    const nodes = [];
    if (dom.modalCard) dom.modalCard.dataset.sessionKind = completed.kind || 'event';
    const feed = renderBeatFeed(completed.beats, []);
    if (feed) nodes.push(feed);
    const verdictText = completed.verdictVi || 'Diễn biến đã khép lại.';
    const lastBeat = Array.isArray(completed.beats) ? completed.beats[completed.beats.length - 1] : null;
    const verdictAlreadyShown = Boolean(lastBeat && String(lastBeat.textVi || '') === verdictText);
    if (!verdictAlreadyShown) {
      const verdictCls = completed.tone === 'warn' ? ' is-warn' : completed.tone === 'danger' ? ' is-danger' : '';
      nodes.push(el('div', `beat-verdict${verdictCls}`, verdictText));
    }
    const doneBtn = el('button', 'btn btn-seal', 'Khép lại diễn biến');
    doneBtn.type = 'button';
    doneBtn.addEventListener('click', closeModal);
    nodes.push(doneBtn);
    showModal(completed.titleVi || 'Tổng kết diễn biến', completed.subtitleVi || 'Đã khép lại', nodes);
  }

  function showInteractiveModal(session, fallbackScreenId = 'self.cultivation') {
    if (!session) {
      closeModal();
      return;
    }
    const nodes = [];
    if (dom.modalCard) dom.modalCard.dataset.sessionKind = session.kind || '';

    const totalSteps = Math.max(1, Number(session.totalSteps || 1));
    const curStep = Math.max(1, Math.min(totalSteps, Number(session.step || 1)));
    if (totalSteps > 1) {
      const stepper = el('div', 'session-stepper');
      for (let i = 1; i <= totalSteps; i += 1) {
        const chip = el('span', `session-step${i < curStep ? ' is-done' : i === curStep ? ' is-active' : ''}`, `${i}/${totalSteps}`);
        stepper.appendChild(chip);
      }
      nodes.push(stepper);
    }

    if (Array.isArray(session.metrics) && session.metrics.length > 0) {
      const bar = el('div', 'session-metrics');
      for (const m of session.metrics) {
        const cell = el('div', `session-metric tone-${String(m.tone || 'Neutral').toLowerCase()}`);
        cell.append(
          el('span', 'session-metric-label', m.label),
          el('strong', 'session-metric-value tabular', m.value)
        );
        bar.appendChild(cell);
      }
      nodes.push(bar);
    }

    const narrative = String(session.narrativeVi || '').trim();
    if (narrative) {
      nodes.push(el('p', 'session-narrative', narrative));
    }

    const beats = (Array.isArray(session.beats) ? session.beats : [])
      .filter((beat) => String(beat?.textVi || '').trim() !== narrative);
    const feed = renderBeatFeed(beats, narrative || beats.length ? [] : session.log);
    if (feed) nodes.push(feed);

    if (session.foeSight?.lines?.length) {
      const sight = el('section', 'foe-sight');
      sight.appendChild(el('h3', 'foe-sight-title', session.foeSight.titleVi || 'Yêu vật'));
      const list = el('ul', 'foe-sight-lines');
      for (const line of session.foeSight.lines) list.appendChild(el('li', '', line));
      sight.appendChild(list);
      nodes.push(sight);
    }

    if (session.bagUses?.length) {
      const bag = el('section', 'session-bag');
      bag.appendChild(el('h3', 'foe-sight-title', 'Đan dược trong túi'));
      const bagList = el('div', 'session-bag-list');
      for (const item of session.bagUses) {
        const btn = el('button', 'btn session-bag-btn');
        btn.type = 'button';
        btn.append(
          el('span', 'session-choice-label', `${item.nameVi} ×${item.qty}`),
          el('span', 'session-choice-desc', item.hintVi || '')
        );
        btn.addEventListener('click', () => runSessionAction(
          session.kind === 'wild' ? 'world.chronicle' : 'world.realms',
          `${session.kind === 'wild' ? 'wild' : 'gate'}:act:pill:${item.id}`,
          fallbackScreenId
        ));
        bagList.appendChild(btn);
      }
      bag.appendChild(bagList);
      nodes.push(bag);
    }

    const choiceWrap = el('div', 'session-choices');
    for (const ch of (session.choices || [])) {
      const cls = ch.tone === 'Primary' ? 'btn btn-seal' : ch.tone === 'Danger' ? 'btn btn-danger' : 'btn';
      const btn = el('button', `${cls} session-choice-btn`);
      btn.type = 'button';
      btn.append(
        el('span', 'session-choice-label', ch.label),
        el('span', 'session-choice-desc', ch.desc || '')
      );
      btn.addEventListener('click', () => runSessionAction(ch.screenId || fallbackScreenId, ch.commandId, fallbackScreenId));
      choiceWrap.appendChild(btn);
    }
    nodes.push(choiceWrap);

    async function runSessionAction(screenId, commandId, resumeScreenId) {
      if (state.busy) return;
      state.busy = true;
      try {
        let nextScreen = screenId;
        let nextCommand = commandId;
        for (;;) {
          const res = await Api.executeCommand(nextScreen, nextCommand, null);
          if (res.state) updateHud(res.state);
          if (res.map) getMapCanvas().render(res.map);
          if (state.activeScreenId && res.screen && state.activeScreenId === nextScreen) {
            dom.drawerTitle.textContent = res.screen.title;
            setDrawerStatus(res.screen.statusLine, res.screen.statusTip);
            getScreenRenderer().render(res.screen, { keepSelection: true });
          }
          let again = false;
          if (res.clash) {
            const clashEnd = await playClashScene(res.clash);
            if (dom.modalBackdrop.classList.contains('hidden')) return;
            again = Boolean(clashEnd?.again && res.clash.againCommand && res.session);
            if (!again && res.session) {
              const resumed = await Api.executeCommand(
                res.session.kind === 'wild' ? 'world.chronicle' : 'world.realms',
                'session:resume',
                null
              );
              if (resumed.state) updateHud(resumed.state);
              if (resumed.session) res.session = resumed.session;
            }
          }
          if (!res.ok) {
            toast(res.message || 'Không thể thực hiện.', 'error');
            if (res.session) showInteractiveModal(res.session, resumeScreenId);
            return;
          }
          if (again) {
            nextCommand = res.clash.againCommand;
            nextScreen = res.session?.kind === 'wild' ? 'world.chronicle' : 'world.realms';
            if (nextCommand === 'wild:act:advance_deep') {
              const advanced = await Api.executeCommand(nextScreen, nextCommand, null);
              if (advanced.state) updateHud(advanced.state);
              toast(advanced.message || 'Tiến tiếp.', advanced.ok ? 'ok' : 'error');
              if (advanced.session) showInteractiveModal(advanced.session, resumeScreenId);
              else if (advanced.completedSession) showCompletedSessionModal(advanced.completedSession);
              return;
            }
            continue;
          }
          toast(res.message || 'Hoàn tất.', 'ok');
          if (res.session) {
            showInteractiveModal(res.session, resumeScreenId);
          } else if (res.completedSession) {
            showCompletedSessionModal(res.completedSession);
          } else {
            const doneBtn = el('button', 'btn btn-seal', 'Hoàn tất');
            doneBtn.type = 'button';
            doneBtn.addEventListener('click', closeModal);
            showModal(session.titleVi || 'Kết quả', 'Đã khép lại', [
              el('div', 'advice-bar', res.message || 'Sự kiện hoàn tất.'),
              doneBtn
            ]);
          }
          return;
        }
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        state.busy = false;
      }
    }

    showModal(session.titleVi || 'Sự kiện tu tiên', session.subtitleVi || '', nodes);
  }

  function showStrollModal(outcome) {
    const nodes = [];
    if (outcome.art) nodes.push(artFigure(outcome.art));
    const feed = renderBeatFeed(outcome.beats, []);
    if (feed) nodes.push(feed);
    else nodes.push(el('p', '', outcome.narrative));
    const leftover = feed
      ? uncoveredDeltaParts(outcome.rewardSummary, outcome.beats)
      : deltaParts(outcome.rewardSummary);
    if (leftover.length > 0) {
      const row = el('div', 'beat-deltas');
      for (const part of leftover) row.appendChild(el('span', `beat-chip is-${part.tone}`, part.text));
      nodes.push(row);
    }

    if (outcome.requiresChoice && outcome.merchantOffers?.length) {
      for (const offer of outcome.merchantOffers) {
        const btn = el('button', 'btn btn-seal', `Mua ${offer.itemName} (${formatInt(Math.round(Number(offer.unitPrice) || 0))} linh thạch)`);
        btn.type = 'button';
        btn.addEventListener('click', async () => {
          try {
            const next = await Api.resolveStrollChoice('offer', String(offer.itemId));
            if (next.state) updateHud(next.state);
            if (next.map) getMapCanvas().render(next.map);
            showStrollModal(next);
          } catch (err) {
            toast(err.message, 'error');
          }
        });
        nodes.push(btn);
      }
      const skip = el('button', 'btn btn-ghost', 'Cáo biệt không mua');
      skip.type = 'button';
      skip.addEventListener('click', async () => {
        try {
          const next = await Api.resolveStrollChoice('leave', null);
          if (next.state) updateHud(next.state);
          if (next.map) getMapCanvas().render(next.map);
        } catch (err) {
          toast(err.message, 'error');
        } finally {
          closeModal();
        }
      });
      nodes.push(skip);
    } else if (outcome.requiresChoice && outcome.choices?.length) {
      for (const choice of outcome.choices) {
        const btn = el('button', choice.isRecommended ? 'btn btn-seal' : 'btn', choice.costSummary ? `${choice.label} (${choice.costSummary})` : choice.label);
        btn.type = 'button';
        btn.title = choice.description;
        btn.addEventListener('click', async () => {
          try {
            const next = await Api.resolveStrollChoice(choice.key, null);
            if (next.state) updateHud(next.state);
            if (next.map) getMapCanvas().render(next.map);
            showStrollModal(next);
          } catch (err) {
            toast(err.message, 'error');
          }
        });
        nodes.push(btn);
      }
    } else {
      const okBtn = el('button', 'btn btn-seal', 'Tiếp tục');
      okBtn.type = 'button';
      okBtn.addEventListener('click', closeModal);
      nodes.push(okBtn);
    }

    showModal(outcome.title || 'Du ngoạn phố thị', outcome.locationName || '', nodes);
  }

  function plainCard() {
    if (!dom.modalCard) return;
    delete dom.modalCard.dataset.sessionKind;
    dom.modalCard.classList.remove('is-chat', 'is-settings', 'is-legal');
  }

  function modalButton(label, className, onClick) {
    const btn = el('button', className, label);
    btn.type = 'button';
    btn.addEventListener('click', onClick);
    return btn;
  }

  /** Inside an inn, clinic, or shop: its keeper on top, then what can be done there. */
  function showPlaceModal(place) {
    if (!place) return;
    const keeper = el('button', 'place-keeper');
    keeper.type = 'button';
    const names = el('span', 'place-keeper-text');
    names.append(el('strong', '', place.keeper.nameVi), el('span', 'place-keeper-role', place.keeper.titleVi));
    keeper.append(portrait(place.keeper.portrait, place.keeper.nameVi), names, el('span', 'place-keeper-view', 'Xem'));
    keeper.addEventListener('click', () => showPersonModal(place.keeper.id, { onBack: () => showPlaceModal(place) }));

    const list = el('div', 'place-choices');
    place.choices.forEach((choice, index) => {
      const facts = [
        choice.cost ? `${formatInt(choice.cost)} linh thạch` : '',
        choice.days ? `${choice.days} ngày` : '',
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
    list.appendChild(modalButton(`${place.choices.length + 1}. Đi ra`, 'place-choice', closeModal));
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
      modalButton('Trả lại việc', 'btn btn-ghost btn-sm', () => run(job.dropCommand))
    ));
    const offers = board.offers.map((offer) => {
      const take = modalButton('Nhận việc', 'btn btn-sm', () => run(offer.command));
      take.disabled = Boolean(offer.blockedVi);
      const node = card(offer.headVi, [offer.lineVi, offer.noteVi, offer.riskVi, offer.blockedVi], take);
      const giver = modalButton('', 'job-giver', () => showPersonModal(offer.giver.id, { onBack: () => showJobsModal(board) }));
      giver.append(portrait(offer.giver.portrait, offer.giver.nameVi), `${offer.giver.nameVi}, ${offer.giver.titleVi}`);
      node.prepend(giver);
      return node;
    });
    const list = el('div', 'place-choices');
    if (active.length > 0) list.append(heading(`Đang làm (${active.length}/${board.maxActive})`), ...active);
    list.append(
      heading(`Người trong thành đang nhờ (${offers.length})`),
      ...(offers.length > 0 ? offers : [el('p', 'section-note', `Bảng đang trống. Khoảng ${board.renewDays} ngày nữa có việc mới.`)])
    );
    plainCard();
    showModal(`Bảng việc · ${board.cityVi}`, `Đổi việc mới sau ${board.renewDays} ngày`, [list, modalButton('Đóng', 'btn btn-ghost', closeModal)]);
  }

  /** Two lists for one city: what it always gives, and what may turn up there. */
  async function showCityFindsModal(city) {
    const [{ cityFinds }, { RARITY_VI }] = await Promise.all([import('../engine/modules/city-finds.js'), import('../engine/modules/economy-data.js')]);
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
    showModal(row.title, row.place, [head, facts, ...(bio && bio !== '—' ? [el('p', 'session-narrative', bio)] : []), actions]);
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
      exchangeWrap.innerHTML = '';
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
    return settingsChoice(label, key, [[true, 'Bật'], [false, 'Tắt']]);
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
    tabs.setAttribute('aria-label', 'Điều khoản và chính sách');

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
      listWrap.innerHTML = '';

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
          box.appendChild(el('h3', 'legal-original-title', 'Tài nguyên tự sinh (không dùng bản ghi bên thứ ba)'));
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
          details.appendChild(el('summary', '', 'Tóm tắt điều kiện giấy phép (SIL OFL 1.1 · MIT / ISC · Apache-2.0)'));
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
    for (const [id, label] of [['display', 'Hiển thị'], ['play', 'Trò chơi'], ['saves', 'Bản lưu'], ['legal', 'Pháp lý']]) {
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
        settingsChoice('Cỡ chữ', 'font', [['md', 'Vừa'], ['lg', 'Lớn'], ['xl', 'Rất lớn']]),
        settingsChoice('Cỡ biểu tượng', 'icons', [['md', 'Vừa'], ['lg', 'Lớn'], ['xl', 'Rất lớn']]),
        settingsToggle('Gợi ý người mới', 'hints'),
        settingsToggle('Xem trước kết quả lựa chọn', 'preview'),
        settingsChoice('Giảm chuyển động', 'motion', [['system', 'Theo máy'], ['reduce', 'Bật']])
      );
    } else if (state.settingsTab === 'play') {
      body.append(
        settingsChoice('Tin thế sự', 'news', [['all', 'Tất cả'], ['important', 'Việc quan trọng'], ['off', 'Tắt']]),
        settingsToggle('Thư và lời mời hộ pháp', 'letters'),
        settingsToggle('Mở khung chat khi đàm đạo', 'chatDialog'),
        settingsToggle('Tự động tung tuyệt kỹ khi giao chiến', 'autoSkill'),
        settingsToggle('Âm thanh thiền thủy mặc (cổ cầm & mưa gió)', 'ambienceAudio'),
        settingsToggle('Hành giả trên bản đồ', 'travellers'),
        settingsToggle('Hiện đường đi', 'routes')
      );
    }

    const saveBtn = el('button', 'btn btn-seal', 'Lưu');
    saveBtn.type = 'button';
    saveBtn.id = 'btn-saves';
    saveBtn.title = 'Đổi bản lưu';
    saveBtn.addEventListener('click', () => {
      openSaveList().catch((err) => toast(err.message, 'error'));
    });

    const loadBtn = el('button', 'btn', 'Nạp');
    loadBtn.type = 'button';
    loadBtn.id = 'btn-load-save';
    loadBtn.title = 'Mở danh sách bản lưu';
    loadBtn.addEventListener('click', () => {
      openSaveList().catch((err) => toast(err.message, 'error'));
    });

    const exportBtn = el('button', 'btn', 'Xuất');
    exportBtn.type = 'button';
    exportBtn.id = 'btn-export-save';
    exportBtn.title = 'Tải bản lưu .simt.json về máy';
    exportBtn.addEventListener('click', () => {
      exportCurrentSave().catch((err) => toast(err.message, 'error'));
    });

    const simzBtn = el('button', 'btn btn-sm', 'Xuất .simz');
    simzBtn.type = 'button';
    simzBtn.title = 'Tải bản lưu nén .simz nhỏ gọn (có CRC32)';
    simzBtn.addEventListener('click', async () => {
      try {
        const res = await Api.exportSave(state.hud?.campaignId || null, { format: 'simz' });
        downloadBinaryFile(res.filename, res.bytes);
      } catch (err) { toast(err.message, 'error'); }
    });

    const importBtn = el('button', 'btn', 'Nhập');
    importBtn.type = 'button';
    importBtn.id = 'btn-import-settings';
    importBtn.title = 'Nhập file .simt.json hoặc .simz';
    importBtn.addEventListener('click', () => dom.importSaveInput?.click());

    const closeBtn = el('button', 'btn btn-ghost', 'Đóng');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', closeModal);

    const legalRow = el('div', 'settings-row settings-legal-row');
    legalRow.appendChild(el('span', 'settings-label', 'Pháp lý & ghi công'));
    const legalChoices = el('div', 'settings-choices');
    legalChoices.setAttribute('role', 'group');
    legalChoices.setAttribute('aria-label', 'Pháp lý & ghi công');

    const termsBtn = el('button', 'btn btn-sm', 'Điều khoản sử dụng');
    termsBtn.type = 'button';
    termsBtn.id = 'btn-legal-terms';
    termsBtn.addEventListener('click', () => {
      showLegalModal('terms', { returnToSettings: true });
    });

    const privacyBtn = el('button', 'btn btn-sm', 'Quyền riêng tư');
    privacyBtn.type = 'button';
    privacyBtn.id = 'btn-legal-privacy';
    privacyBtn.addEventListener('click', () => {
      showLegalModal('privacy', { returnToSettings: true });
    });

    const ossBtn = el('button', 'btn btn-sm', 'Mã nguồn mở');
    ossBtn.type = 'button';
    ossBtn.id = 'btn-legal-oss';
    ossBtn.addEventListener('click', () => {
      showLegalModal('oss', { returnToSettings: true });
    });

    legalChoices.append(termsBtn, privacyBtn, ossBtn);
    legalRow.appendChild(legalChoices);

    if (state.settingsTab === 'saves') {
      body.append(
        settingsButtons('Bản lưu trên máy', saveBtn, loadBtn),
        settingsButtons('Chép ra file', exportBtn, simzBtn),
        settingsButtons('Lấy từ file', importBtn)
      );
    } else if (state.settingsTab === 'legal') {
      body.append(legalRow);
    }
    const actions = el('div', 'settings-actions');
    actions.append(closeBtn);
    showModal('Cài đặt', 'Tùy chọn nằm trên máy này. Bản lưu vẫn tách riêng.', [tabs, body, actions]);
  }

  function showAlertsModal() {
    const alerts = visibleAlerts(state.hud?.alerts || [], state.settings);
    if (alerts.length === 0) {
      showModal('Thông báo', 'Tình hình ổn định', [
        el('p', '', 'Hiện chưa có cảnh báo khẩn cấp nào.'),
        (() => {
          const b = el('button', 'btn btn-seal', 'Đóng');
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
        actions.append(button('Vị trí', ' btn-ghost', () => {
          closeModal();
          if (a.gateId != null) getMapCanvas().focusGate(a.gateId);
          else getMapCanvas().focusCity(a.cityId);
        }));
      }
      if (state.hud?.session && a.message.includes('dở dang')) {
        actions.append(button('Tiếp tục', ' btn-seal', async () => {
          if (state.busy) return;
          const screenId = state.hud.session?.kind === 'wild' ? 'world.chronicle' : 'world.realms';
          try {
            const res = await Api.executeCommand(screenId, 'session:resume', null);
            if (res.state) updateHud(res.state);
            if (res.session) showInteractiveModal(res.session, screenId);
            else toast(res.message || 'Không mở lại được chuyến đi.', 'error');
          } catch (err) {
            toast(err.message, 'error');
          }
        }));
      } else if (a.screenId) {
        actions.append(button('Mở', '', () => {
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
    showModal('Thông báo', waiting > 0 ? `${waiting} mục cần chú ý` : 'Tình hình ổn định', nodes);
  }

  function showPastLivesModal(view) {
    const data = view || {};
    const nodes = [];
    const stats = el('div', 'past-life-stats');
    for (const [label, value] of [['Kiếp hiện tại', data.lifeNumber ?? 1], ['Điểm luân hồi', data.points ?? 0], ['Tổng điểm từng nhận', data.totalPointsEarned ?? 0]]) {
      const item = el('p', 'past-life-stat');
      item.append(el('span', 'past-life-label', label), el('strong', 'tabular', formatInt(Number(value) || 0)));
      stats.append(item);
    }
    nodes.push(stats);
    const records = Object.entries(data.pathRecords || {});
    if (records.length) {
      nodes.push(el('h3', 'past-life-heading', 'Kỷ lục đạo lộ'));
      const grid = el('div', 'past-life-records');
      for (const [code, record] of records) {
        const card = el('article', 'past-life-card');
        card.append(el('h3', '', record.pathLabelVi || code), el('p', '', `${record.realmVi} · ${record.ageYears} tuổi`), el('strong', 'tabular', `${formatInt(Number(record.score) || 0)} điểm`));
        grid.append(card);
      }
      nodes.push(grid);
    }
    const lives = Array.isArray(data.pastLives) ? [...data.pastLives].reverse() : [];
    if (!lives.length) nodes.push(el('p', 'past-life-empty', 'Cuộn Phù Sinh Lục còn trắng. Mỗi đời khép lại sẽ được lưu tại đây.'));
    for (const life of lives) {
      const card = el('article', `past-life-card${life.stamp?.isNewRecord ? ' is-record' : ''}`);
      card.append(el('h3', '', `Kiếp ${life.lifeNumber} · ${life.nameVi}`));
      card.append(el('p', '', `${life.realmFullVi} · ${life.ageYears} tuổi · ${life.causeVi}`));
      card.append(el('p', '', `${life.stamp?.pathLabelVi || 'Đạo lộ'}${life.stamp?.isNewRecord ? ' · Kỷ lục mới' : ''} · ${life.deathPlaceVi}`));
      card.append(el('strong', 'past-life-score tabular', `+${formatInt(Number(life.totalScore) || 0)} Điểm luân hồi`));
      for (const highlight of (life.highlights || []).slice(0, 3)) card.append(el('p', 'past-life-highlight', `${highlight.title}${highlight.text ? ` — ${highlight.text}` : ''}`));
      nodes.push(card);
    }
    const close = el('button', 'btn', 'Khép cuộn');
    close.type = 'button'; close.addEventListener('click', closeModal); nodes.push(close);
    showModal('Phù Sinh Lục', 'Dấu tích những kiếp đã qua', nodes);
  }

  function showReincarnationModal(view, summary = null) {
    const data = view || {};
    const nodes = [];
    const budget = el('p', 'boon-budget'); nodes.push(budget);
    const list = el('div', 'boon-list');
    const selected = new Set();
    const options = Array.isArray(data.availableBoons) ? data.availableBoons : [];
    const updateBudget = () => {
      const spent = options.filter((boon) => selected.has(boon.code)).reduce((sum, boon) => sum + boon.cost, 0);
      budget.textContent = `Điểm luân hồi: ${formatInt(data.points || 0)} · Đã chọn: ${formatInt(spent)} · Còn: ${formatInt((data.points || 0) - spent)}`;
      for (const input of list.querySelectorAll('input[type="checkbox"]')) {
        const boon = options.find((item) => item.code === input.value);
        input.disabled = !selected.has(input.value) && (!boon?.affordable || spent + boon.cost > (data.points || 0));
      }
    };
    for (const boon of options) {
      const label = el('label', `boon-item${boon.affordable ? '' : ' is-unaffordable'}`);
      const input = document.createElement('input'); input.type = 'checkbox'; input.value = boon.code; input.disabled = !boon.affordable;
      input.addEventListener('change', () => { input.checked ? selected.add(boon.code) : selected.delete(boon.code); updateBudget(); });
      const copy = el('span', 'boon-copy'); copy.append(el('strong', '', boon.nameVi), el('span', '', boon.descVi));
      label.append(input, copy, el('span', 'boon-cost tabular', `${formatInt(boon.cost)} điểm`)); list.append(label);
    }
    nodes.push(list);
    const name = document.createElement('input'); name.className = 'boon-name'; name.type = 'text'; name.maxLength = 40; name.autocomplete = 'name'; name.placeholder = 'Tên mới (không bắt buộc)'; name.setAttribute('aria-label', 'Tên mới không bắt buộc'); nodes.push(name);
    const status = el('p', 'boon-status'); status.setAttribute('aria-live', 'polite');
    nodes.push(status);
    const canRebirth = Boolean(data.pendingDeath);
    if (!canRebirth) {
      status.textContent = 'Kiếp này vẫn còn tiếp diễn. Muốn nhập luân hồi thì phải khép lại kiếp này trước.';
      const end = el('button', 'btn btn-danger', 'Kết thúc kiếp này'); end.type = 'button';
      let isArmed = false;
      end.addEventListener('click', async () => {
        if (!isArmed) {
          isArmed = true;
          end.textContent = 'Bấm lần nữa để kết thúc';
          status.textContent = 'Nhân vật này sẽ mất và không lấy lại được. Đóng cửa sổ nếu muốn tu luyện tiếp.';
          return;
        }
        end.disabled = true;
        const result = await executeCommand?.('self.cultivation', 'reincarnate:end_life:voluntary', null);
        if (!result?.ok) { end.disabled = false; status.textContent = result?.message || 'Chưa thể khép lại kiếp này.'; }
      });
      nodes.push(end);
    }
    const actions = el('div', 'life-actions');
    const confirm = el('button', 'btn btn-seal', 'Luân hồi'); confirm.type = 'button';
    confirm.disabled = !canRebirth;
    confirm.addEventListener('click', async () => {
      if (!canRebirth) return;
      confirm.disabled = true;
      confirm.textContent = 'Đang xử lý';
      const codes = [...selected].join(',');
      const suffix = name.value.trim() ? `|name=${encodeURIComponent(name.value.trim())}` : '';
      const result = await executeCommand?.('self.cultivation', `reincarnate:rebirth:${codes}${suffix}`, null);
      if (result?.ok) return;
      else {
        confirm.disabled = false;
        confirm.textContent = 'Thử lại';
        status.textContent = result?.message || 'Chưa thể luân hồi. Kiểm tra điểm và thử lại.';
      }
    });
    const history = el('button', 'btn', 'Phù Sinh Lục'); history.type = 'button'; history.addEventListener('click', () => showPastLivesModal(data));
    actions.append(confirm, history); nodes.push(actions); updateBudget();
    showModal('Luân hồi', 'Chọn phúc duyên mang sang kiếp mới', nodes);
  }

  function showLifeSummaryModal(summary, pastLivesView) {
    if (!summary) return;
    const scroll = el('article', 'life-scroll');
    const header = el('header', 'life-scroll-header');
    header.append(el('h2', '', summary.titleVi || `Một đời của ${summary.nameVi} đã hết`));
    const stamp = el('div', 'life-stamp'); stamp.setAttribute('aria-label', `Đạo lộ ${summary.stamp?.pathLabelVi || 'Vô Danh'}`);
    stamp.append(el('span', 'life-stamp-label', 'Đạo lộ'), el('strong', 'life-stamp-path', summary.stamp?.pathLabelVi || 'Vô Danh'));
    if (summary.stamp?.isNewRecord) stamp.append(el('span', 'life-record-banner', 'Kỷ lục mới'));
    header.append(stamp);
    scroll.append(header);
    scroll.append(el('p', 'life-epitaph', summary.epitaphVi || `${summary.causeVi} ở tuổi ${summary.ageYears}, cảnh giới ${summary.realmFullVi}. Nằm lại ở ${summary.deathPlaceVi}.`));
    scroll.append(el('p', 'life-comparison', summary.recordComparisonVi || ''), el('p', 'life-world-title', summary.worldTitleVi || ''));
    const ledger = el('div', 'life-ledger');
    for (const item of summary.scoreItems || []) {
      const row = el('div', `life-row${item.tone === 'loss' ? ' is-loss' : ''}`);
      row.append(el('span', '', item.labelVi), el('strong', 'tabular', `${item.delta > 0 ? '+' : ''}${formatInt(item.delta)}`)); ledger.append(row);
    }
    const total = el('div', 'life-total'); total.append(el('strong', '', summary.isPreview ? 'Điểm luân hồi tạm tính' : 'Điểm luân hồi'), el('strong', 'tabular', `+${formatInt(summary.totalScore || 0)}`)); ledger.append(total); scroll.append(ledger);
    const actions = el('div', 'life-actions');
    const rebirth = el('button', summary.isPreview ? 'btn' : 'btn btn-seal', summary.isPreview ? 'Khép lại sớm' : 'Luân hồi'); rebirth.type = 'button'; rebirth.addEventListener('click', () => showReincarnationModal(pastLivesView, summary));
    const past = el('button', 'btn', 'Phù Sinh Lục'); past.type = 'button'; past.addEventListener('click', () => showPastLivesModal(pastLivesView));
    if (summary.isPreview) actions.append(past, rebirth);
    else actions.append(rebirth, past);
    scroll.append(actions);
    showModal('Thông Tin Một Đời', '', [scroll]);
  }

  return {
    showCompletedSessionModal,
    showInteractiveModal,
    showStrollModal,
    showNpcChatModal,
    showPlaceModal,
    showHaggleModal,
    showNoticeModal,
    showJobsModal,
    showCityFindsModal,
    showPersonModal,
    showSettingsModal,
    showLegalModal,
    showAlertsModal,
    showLifeSummaryModal,
    showReincarnationModal,
    showPastLivesModal,
  };
}
