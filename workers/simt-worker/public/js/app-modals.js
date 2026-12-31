/**
 * Thin assembler for the app's modal builders. The modals themselves live in
 * ./modals/ grouped by concern; this file wires shared helpers into each group
 * and returns one flat object with the same method keys app.js always used.
 *
 * Cross-group calls (e.g. alerts -> interactive session) go through `modals`,
 * which is filled after every group is created (late binding).
 */
import { el } from './dom-utils.js';
import { createPlaceNpcModals } from './modals/place-npc-modals.js';
import { createStrollEventModals } from './modals/stroll-event-modals.js';
import { createReincarnationModals } from './modals/reincarnation-modals.js';
import { createUtilityModals } from './modals/utility-modals.js';

export { downloadJsonFile, downloadBinaryFile } from './modals/utility-modals.js';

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

  // ctx exposes these as lazy getters; read them at call time, never snapshot.
  const getMapCanvas = () => ctx.mapCanvas;
  const getScreenRenderer = () => ctx.screenRenderer;

  /** Resets the modal card to its neutral look before a plain dialog. */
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

  const modals = {};
  const shared = {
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
    getMapCanvas,
    getScreenRenderer,
    plainCard,
    modalButton,
    modals,
  };

  Object.assign(
    modals,
    createStrollEventModals(shared),
    createPlaceNpcModals(shared),
    createUtilityModals(shared),
    createReincarnationModals(shared),
  );
  return modals;
}
