// @ts-check

/** @returns {{ on: Function, once: Function, off: Function, emit: Function, clear: Function, listenerCount: Function }} */
export function createEventBus() {
  /** @type {Map<unknown, Set<{ handler: Function, active: boolean, once: boolean }>>} */
  const events = new Map();
  const add = (event, handler, once) => {
    const entry = { handler, active: true, once };
    let listeners = events.get(event);
    if (!listeners) { listeners = new Set(); events.set(event, listeners); }
    listeners.add(entry);
    return () => {
      if (!entry.active) return;
      entry.active = false;
      listeners.delete(entry);
      if (events.get(event) === listeners && !listeners.size) events.delete(event);
    };
  };
  return {
    on: (event, handler) => add(event, handler, false),
    once: (event, handler) => add(event, handler, true),
    off(event, handler) {
      const listeners = events.get(event);
      if (!listeners) return;
      for (const entry of [...listeners]) {
        if (entry.handler === handler) { entry.active = false; listeners.delete(entry); }
      }
      if (events.get(event) === listeners && !listeners.size) events.delete(event);
    },
    emit(event, payload) {
      const listeners = events.get(event);
      if (!listeners || !listeners.size) return 0;
      if (listeners.size === 1) {
        const entry = listeners.values().next().value;
        if (!entry || !entry.active) return 0;
        if (entry.once) {
          entry.active = false;
          listeners.delete(entry);
          if (events.get(event) === listeners && !listeners.size) events.delete(event);
        }
        entry.handler(payload);
        return 1;
      }
      const snapshot = [...listeners];
      let count = 0;
      for (const entry of snapshot) {
        if (!entry.active || !listeners.has(entry)) continue;
        count++;
        if (entry.once) { entry.active = false; listeners.delete(entry); }
        entry.handler(payload);
      }
      if (events.get(event) === listeners && !listeners.size) events.delete(event);
      return count;
    },
    clear(event) {
      if (arguments.length === 0) {
        for (const set of events.values()) for (const entry of set) entry.active = false;
        events.clear();
        return;
      }
      const listeners = events.get(event);
      if (listeners) for (const entry of listeners) entry.active = false;
      events.delete(event);
    },
    listenerCount(event) { return events.get(event)?.size ?? 0; }
  };
}

/** @template T @param {T} initialState */
export function createStore(initialState) {
  let state = initialState;
  /** @type {Set<Function>} */ const listeners = new Set();
  return {
    get() { return state; },
    set(nextOrUpdater) {
      const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(state) : nextOrUpdater;
      const previous = state;
      if (Object.is(previous, next)) return state;
      state = next;
      const size = listeners.size;
      if (size === 1) {
        const only = listeners.values().next().value;
        only(state, previous);
      } else if (size > 1) {
        for (const listener of [...listeners]) if (listeners.has(listener)) listener(state, previous);
      }
      return state;
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    select(selector, listener, eq = Object.is) {
      let selected = selector(state);
      return this.subscribe((nextState) => { const nextSelected = selector(nextState); if (!eq(selected, nextSelected)) { const previous = selected; selected = nextSelected; listener(nextSelected, previous); } });
    }
  };
}
