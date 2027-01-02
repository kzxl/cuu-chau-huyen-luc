/**
 * Session, encounter, and stroll modals: interactive multi-step sessions,
 * their closing summary, and the city stroll outcome with its choices.
 */
import { formatInt } from '@kzxl/zerojs/text';
import { Api } from '../api.js';
import { artFigure, el } from '../dom-utils.js';
import { deltaParts, uncoveredDeltaParts } from '../delta-chips.js';
import { t } from '../../engine/core/i18n.js';
import { siteUrl } from '../site-url.js';

export function createStrollEventModals(shared) {
  const {
    state,
    dom,
    toast,
    setDrawerStatus,
    updateHud,
    showModal,
    closeModal,
    renderBeatFeed,
    playClashScene,
    getMapCanvas,
    getScreenRenderer,
  } = shared;

  function showCompletedSessionModal(completed) {
    if (!completed) return;
    const nodes = [];
    if (dom.modalCard) dom.modalCard.dataset.sessionKind = completed.kind || 'event';
    const feed = renderBeatFeed(completed.beats, []);
    if (feed) nodes.push(feed);
    const verdictText = completed.verdictVi || t('strollUi.verdictFallback');
    const lastBeat = Array.isArray(completed.beats) ? completed.beats[completed.beats.length - 1] : null;
    const verdictAlreadyShown = Boolean(lastBeat && String(lastBeat.textVi || '') === verdictText);
    if (!verdictAlreadyShown) {
      const verdictCls = completed.tone === 'warn' ? ' is-warn' : completed.tone === 'danger' ? ' is-danger' : '';
      nodes.push(el('div', `beat-verdict${verdictCls}`, verdictText));
    }
    const doneBtn = el('button', 'btn btn-seal', t('strollUi.closeEvent'));
    doneBtn.type = 'button';
    doneBtn.addEventListener('click', closeModal);
    nodes.push(doneBtn);
    showModal(completed.titleVi || t('strollUi.completedTitle'), completed.subtitleVi || t('strollUi.completedSub'), nodes);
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
      sight.appendChild(el('h3', 'foe-sight-title', session.foeSight.titleVi || t('strollUi.foeDefault')));
      const list = el('ul', 'foe-sight-lines');
      const modBadges = session.foeSight?.modBadges;
      const foeLines = modBadges?.mods?.length > 0
        ? session.foeSight.lines.filter((line) => !line.startsWith(`${modBadges.rarityVi} (${modBadges.mods.length} mod):`) && line !== modBadges.lootLineVi)
        : session.foeSight.lines;
      for (const line of foeLines) list.appendChild(el('li', '', line));
      sight.appendChild(list);
      if (modBadges?.mods?.length > 0) {
        const badges = el('div', 'monster-mod-badges');
        const rarity = el('div', 'monster-mod-rarity');
        if (modBadges.iconCode) {
          const emblem = document.createElement('img');
          emblem.src = siteUrl('assets/icons/mods/' + modBadges.iconCode + '.webp');
          emblem.loading = 'lazy'; emblem.decoding = 'async'; emblem.alt = '';
          emblem.width = 16; emblem.height = 16; emblem.className = 'mod-emblem';
          rarity.appendChild(emblem);
        }
        rarity.appendChild(document.createTextNode(`${modBadges.rarityVi} (${modBadges.mods.length} mod)`));
        badges.appendChild(rarity);
        let activeModChip = null;
        let activeModDetail = null;
        for (const mod of modBadges.mods) {
          const chip = el('button', 'monster-mod-chip');
          chip.type = 'button'; chip.setAttribute('aria-expanded', 'false');
          if (mod.iconCode) {
            const emblem = document.createElement('img');
            emblem.src = siteUrl('assets/icons/mods/' + mod.iconCode + '.webp');
            emblem.loading = 'lazy'; emblem.decoding = 'async'; emblem.alt = '';
            emblem.width = 16; emblem.height = 16; emblem.className = 'mod-emblem';
            chip.appendChild(emblem);
          }
          chip.appendChild(document.createTextNode(String(mod.nameVi || '')));
          if (mod.descVi) chip.title = mod.descVi;
          chip.addEventListener('click', () => {
            if (activeModChip === chip) { activeModDetail?.remove(); activeModDetail = null; activeModChip = null; chip.setAttribute('aria-expanded', 'false'); return; }
            activeModChip?.setAttribute('aria-expanded', 'false'); activeModDetail?.remove();
            activeModChip = chip; chip.setAttribute('aria-expanded', 'true');
            activeModDetail = el('div', 'monster-mod-detail');
            activeModDetail.append(el('strong', '', String(mod.nameVi || '')), el('p', '', String(mod.descVi || '')));
            badges.appendChild(activeModDetail);
          });
          badges.appendChild(chip);
        }
        if (modBadges.lootLineVi) badges.appendChild(el('span', 'monster-mod-loot', modBadges.lootLineVi));
        sight.appendChild(badges);
      }
      nodes.push(sight);
    }

    if (session.bagUses?.length) {
      const bag = el('section', 'session-bag');
      bag.appendChild(el('h3', 'foe-sight-title', t('strollUi.bagPills')));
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
      choiceWrap.setAttribute('aria-busy', 'true');
      const actionButtons = [...(dom.modalBody || choiceWrap).querySelectorAll('.session-choice-btn, .session-bag-btn')];
      actionButtons.forEach((button) => { button.disabled = true; });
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
        choiceWrap.removeAttribute('aria-busy');
        actionButtons.forEach((button) => { button.disabled = false; });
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

  return {
    showCompletedSessionModal,
    showInteractiveModal,
    showStrollModal,
  };
}
