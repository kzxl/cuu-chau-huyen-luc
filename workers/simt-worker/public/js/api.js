import { createLazy } from '@kzxl/zerojs/lazy';
import { createLocalApi } from './local-store.js';
import { getLocale, t } from '../engine/core/i18n.js';

export function hydrateCompactMap(compact, atlas, prevFullMap = null) {
  if (!compact || compact.kind !== 'map_compact' || !atlas) return compact;

  const dynCityById = new Map();
  for (const c of compact.cities || []) dynCityById.set(c.id, c);

  const prevQuotesById = new Map();
  if (compact.quotesReused && prevFullMap?.cities) {
    for (const c of prevFullMap.cities) prevQuotesById.set(c.id, c.quotes || []);
  }

  const cities = (atlas.cities || []).map((st) => {
    const dyn = dynCityById.get(st.id) || {};
    const quotes = compact.quotesReused
      ? (prevQuotesById.get(st.id) || [])
      : (dyn.quotes || []);
    return {
      ...st,
      storedItemsSummaryVi: dyn.storedItemsSummaryVi ?? '',
      factionId: dyn.factionId ?? 0,
      factionNameVi: dyn.factionNameVi ?? '',
      factionColor: dyn.factionColor ?? '',
      underSiege: Boolean(dyn.underSiege),
      presentHeroes: dyn.presentHeroes || [],
      marketShockVi: dyn.marketShockVi ?? '',
      marketShockDelta: dyn.marketShockDelta ?? 0,
      spyLevel: dyn.spyLevel ?? 0,
      bestTradeHintVi: dyn.bestTradeHintVi ?? '',
      discovered: dyn.discovered !== false,
      quotes
    };
  });

  const hazardByEdge = new Map();
  for (const h of compact.routeHazards || []) {
    const a = Number(h.fromId);
    const b = Number(h.toId);
    hazardByEdge.set(a < b ? `${a}-${b}` : `${b}-${a}`, h);
  }
  const routes = (atlas.routes || []).map((r) => {
    const a = Number(r.fromId);
    const b = Number(r.toId);
    const h = hazardByEdge.get(a < b ? `${a}-${b}` : `${b}-${a}`);
    return h
      ? { fromId: r.fromId, toId: r.toId, days: r.days, danger: h.danger, kind: r.kind, blockedReasonVi: h.blockedReasonVi || '' }
      : { fromId: r.fromId, toId: r.toId, days: r.days, danger: r.danger, kind: r.kind, blockedReasonVi: '' };
  });

  const dynRealmById = new Map();
  for (const r of compact.mystic?.realms || []) dynRealmById.set(r.id, r);
  const realms = (atlas.realms || []).map((st) => {
    const dyn = dynRealmById.get(st.id) || {};
    return {
      ...st,
      isDiscovered: Boolean(dyn.isDiscovered),
      cooldownDays: dyn.cooldownDays ?? 0,
      isUnlocked: Boolean(dyn.isUnlocked),
      celestialBoostVi: dyn.celestialBoostVi ?? ''
    };
  });

  const dynLairById = new Map();
  for (const l of compact.wildLairs || []) dynLairById.set(l.id, l);
  const wildLairs = (atlas.wildLairs || []).map((st) => {
    const dyn = dynLairById.get(st.id) || {};
    return {
      ...st,
      discovered: Boolean(dyn.discovered),
      clearedCount: dyn.clearedCount ?? 0,
    };
  });

  const { quotesKey: _qk, quotesReused: _qr, routeHazards: _rh, wildLairs: _wl, ...rest } = compact;
  return {
    ...rest,
    kind: 'map',
    cities,
    routes,
    wildLairs,
    mystic: {
      canvasWidth: atlas.canvasWidth,
      canvasHeight: atlas.canvasHeight,
      originOffsetX: atlas.originOffsetX,
      originOffsetY: atlas.originOffsetY,
      cultivation: compact.mystic?.cultivation,
      celestial: compact.mystic?.celestial,
      realms,
      leyLines: atlas.leyLines || [],
      teleport: compact.mystic?.teleport
    }
  };
}

const serverResilienceLazy = createLazy(() => Promise.all([
  import('@kzxl/zerojs/resilience'),
  import('@kzxl/zerojs/async')
]).then(([resilience, asyncMod]) => ({
  withTimeout: resilience.withTimeout,
  retry: resilience.retry,
  flight: new asyncMod.SingleFlight()
})));

async function rawFetchJson(path, options = {}, signal = null) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', 'X-SimT-Locale': getLocale(), ...(options.headers || {}) },
    ...options,
    signal: signal ?? options.signal
  });

  let payload = null;
  const text = await res.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { ok: false, message: text };
    }
  }

  if (!res.ok) {
    const err = new Error(payload?.message || t('toasts.httpError', { status: res.status }));
    err.status = res.status;
    err.code = payload?.code || 'http_error';
    throw err;
  }

  return payload;
}

function shouldRetryGet(err) {
  if (!err) return false;
  if (err.name === 'AbortError') return false;
  const status = Number(err.status || 0);
  if (status >= 400 && status < 500) return false;
  return true;
}

async function serverRequest(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const { withTimeout, retry, flight } = await serverResilienceLazy.get();
  const exec = () => withTimeout((signal) => rawFetchJson(path, options, signal), 15_000);

  if (method !== 'GET') {
    return exec();
  }
  return flight.do(path, () => retry(exec, {
    maxAttempts: 3,
    baseDelayMs: 150,
    shouldRetry: shouldRetryGet
  }));
}

const atlasByLocale = new Map();
let lastHydratedMap = null;
let lastQuotesKey = null;

function getAtlas() {
  const locale = getLocale();
  if (!atlasByLocale.has(locale)) {
    atlasByLocale.set(locale, serverRequest(`/api/world-atlas?lang=${encodeURIComponent(locale)}`));
  }
  return atlasByLocale.get(locale);
}

async function maybeHydrateMap(mapPayload) {
  if (!mapPayload || mapPayload.kind !== 'map_compact') {
    if (mapPayload?.kind === 'map') lastHydratedMap = mapPayload;
    return mapPayload;
  }
  const atlas = await getAtlas();
  lastQuotesKey = mapPayload.quotesKey || null;
  const hydrated = hydrateCompactMap(mapPayload, atlas, lastHydratedMap);
  lastHydratedMap = hydrated;
  return hydrated;
}

async function serverCommandRequest(path, bodyObj) {
  const includeMap = bodyObj.includeMap !== false;
  const payload = includeMap
    ? { ...bodyObj, mapMode: 'compact', quotesKey: lastQuotesKey }
    : bodyObj;
  const res = await serverRequest(path, { method: 'POST', body: JSON.stringify(payload) });
  if (res && res.map) {
    res.map = await maybeHydrateMap(res.map);
  }
  return res;
}

const serverApi = {
  mode: 'server',
  health: () => serverRequest('/api/health'),
  getScenarios: () => serverRequest('/api/scenarios'),
  listSaves: () => serverRequest('/api/saves'),
  createSave: (name, scenarioCode, gender = 'male') =>
    serverRequest('/api/saves', { method: 'POST', body: JSON.stringify({ name, scenarioCode, gender }) }),
  openSave: (campaignId) => {
    lastHydratedMap = null;
    lastQuotesKey = null;
    return serverRequest(`/api/saves/${encodeURIComponent(campaignId)}/open`, { method: 'POST' });
  },
  closeSave: () => {
    lastHydratedMap = null;
    lastQuotesKey = null;
    return serverRequest('/api/saves/close', { method: 'POST' });
  },
  duplicateSave: (campaignId) =>
    serverRequest(`/api/saves/${encodeURIComponent(campaignId)}/duplicate`, { method: 'POST' }),
  deleteSave: (campaignId) =>
    serverRequest(`/api/saves/${encodeURIComponent(campaignId)}`, { method: 'DELETE' }),
  getState: () => serverRequest('/api/state'),
  getMap: async () => {
    const q = lastQuotesKey ? `?compact=1&quotesKey=${encodeURIComponent(lastQuotesKey)}` : '?compact=1';
    const [mapRes] = await Promise.all([serverRequest(`/api/map${q}`), getAtlas()]);
    return maybeHydrateMap(mapRes);
  },
  getScreen: (screenId) => serverRequest(`/api/screens/${encodeURIComponent(screenId)}`),
  previewCommand: (screenId, commandId, quantity) =>
    serverRequest(`/api/screens/${encodeURIComponent(screenId)}/preview`, {
      method: 'POST',
      body: JSON.stringify({ commandId, quantity })
    }),
  executeCommand: (screenId, commandId, quantity = null, options = {}) =>
    serverCommandRequest('/api/commands', {
      screenId,
      commandId,
      quantity,
      includeMap: options?.includeMap !== false
    }),
  advance: (days = 1, options = {}) =>
    serverCommandRequest('/api/advance', {
      days,
      includeMap: options?.includeMap !== false,
      activeScreenId: options?.activeScreenId || null
    }),
  rest: (options = {}) =>
    serverCommandRequest('/api/rest', {
      includeMap: options?.includeMap !== false,
      activeScreenId: options?.activeScreenId || null
    }),
  stroll: (options = {}) =>
    serverCommandRequest('/api/stroll', { includeMap: options?.includeMap !== false }),
  resolveStrollChoice: (choiceKey, param = null, options = {}) =>
    serverCommandRequest('/api/stroll/choice', {
      choiceKey,
      param,
      includeMap: options?.includeMap !== false
    }),
  exportSave: async () => {
    throw new Error(t('toasts.serverOnlyExport'));
  },
  importSave: async () => {
    throw new Error(t('toasts.serverOnlyImport'));
  }
};

function isServerMode() {
  if (typeof window === 'undefined') return true;
  try {
    return new URLSearchParams(window.location.search).get('mode') === 'server';
  } catch {
    return false;
  }
}

const engineModuleLazy = createLazy(() => import('../engine/modules/engine.js'));

let localApiInstance = null;
function getLocalApi() {
  if (!localApiInstance) {
    let storage = null;
    let idb = null;
    try { storage = window.localStorage; } catch { storage = null; }
    try { idb = window.indexedDB || null; } catch { idb = null; }
    localApiInstance = createLocalApi({
      loadEngine: () => engineModuleLazy.get(),
      storage,
      idb
    });
  }
  return localApiInstance;
}

const useServer = isServerMode();

async function call(method, ...args) {
  if (useServer) return serverApi[method](...args);
  return getLocalApi()[method](...args);
}

export const Api = {
  mode: useServer ? 'server' : 'local',
  preloadEngine: () => { if (!useServer) engineModuleLazy.preload(); },
  isEngineLoaded: () => (useServer ? true : engineModuleLazy.isLoaded()),
  health: () => call('health'),
  getScenarios: () => call('getScenarios'),
  listSaves: () => call('listSaves'),
  createSave: (name, scenarioCode, gender = 'male') => call('createSave', name, scenarioCode, gender),
  openSave: (campaignId) => call('openSave', campaignId),
  closeSave: () => call('closeSave'),
  duplicateSave: (campaignId) => call('duplicateSave', campaignId),
  deleteSave: (campaignId) => call('deleteSave', campaignId),
  getState: () => call('getState'),
  getMap: () => call('getMap'),
  getScreen: (screenId) => call('getScreen', screenId),
  previewCommand: (screenId, commandId, quantity) => call('previewCommand', screenId, commandId, quantity),
  executeCommand: (screenId, commandId, quantity = null, options = {}) => call('executeCommand', screenId, commandId, quantity, options),
  advance: (days = 1, options = {}) => call('advance', days, options),
  rest: (options = {}) => call('rest', options),
  stroll: (options = {}) => call('stroll', options),
  resolveStrollChoice: (choiceKey, param = null, options = {}) => call('resolveStrollChoice', choiceKey, param, options),
  exportSave: (campaignId = null, options = {}) => call('exportSave', campaignId, options),
  importSave: (rawText) => call('importSave', rawText)
};
