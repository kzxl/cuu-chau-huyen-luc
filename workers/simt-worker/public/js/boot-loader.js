// Full-screen loading cover. index.html ships it visible, so it also hides the title screen
// until app.js knows whether a campaign is active. All motion lives in app.css.

export function createBootLoader({
  root,
  textEl,
  setTimer = (cb, ms) => globalThis.setTimeout(cb, ms),
  clearTimer = (id) => globalThis.clearTimeout(id)
}) {
  let pending = null;

  function cancelPending() {
    if (pending !== null) clearTimer(pending);
    pending = null;
  }

  return {
    step(text) {
      if (textEl) textEl.textContent = text;
    },
    /** Cover the screen once `delay` ms pass, so quick loads never flash it. */
    show(text, { delay = 0 } = {}) {
      cancelPending();
      this.step(text);
      if (delay > 0) {
        pending = setTimer(() => {
          pending = null;
          root?.classList.remove('is-hidden');
        }, delay);
      } else {
        root?.classList.remove('is-hidden');
      }
    },
    hide() {
      cancelPending();
      root?.classList.add('is-hidden');
    }
  };
}

/** Resolves after the next frame is painted. Background tabs get no frames, so a timer backs it up. */
export function nextPaint(win = globalThis, fallbackMs = 1500) {
  return new Promise((resolve) => {
    win.setTimeout(resolve, fallbackMs);
    win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve()));
  });
}
