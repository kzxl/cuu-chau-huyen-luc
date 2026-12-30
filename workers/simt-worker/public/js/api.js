import { createLocalApi } from './local-store.js';

async function serverRequest(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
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
    const err = new Error(payload?.message || `Yêu cầu thất bại (${res.status})`);
    err.status = res.status;
    err.code = payload?.code || 'http_error';
    throw err;
  }

  return payload;
}

const serverApi = {
  mode: 'server',
  health: () => serverRequest('/api/health'),
  getScenarios: () => serverRequest('/api/scenarios'),
  listSaves: () => serverRequest('/api/saves'),
  createSave: (name, scenarioCode, gender = 'male') =>
    serverRequest('/api/saves', { method: 'POST', body: JSON.stringify({ name, scenarioCode, gender }) }),
  openSave: (campaignId) =>
    serverRequest(`/api/saves/${encodeURIComponent(campaignId)}/open`, { method: 'POST' }),
  closeSave: () => serverRequest('/api/saves/close', { method: 'POST' }),
  duplicateSave: (campaignId) =>
    serverRequest(`/api/saves/${encodeURIComponent(campaignId)}/duplicate`, { method: 'POST' }),
  deleteSave: (campaignId) =>
    serverRequest(`/api/saves/${encodeURIComponent(campaignId)}`, { method: 'DELETE' }),
  getState: () => serverRequest('/api/state'),
  getMap: () => serverRequest('/api/map'),
  getScreen: (screenId) => serverRequest(`/api/screens/${encodeURIComponent(screenId)}`),
  previewCommand: (screenId, commandId, quantity) =>
    serverRequest(`/api/screens/${encodeURIComponent(screenId)}/preview`, {
      method: 'POST',
      body: JSON.stringify({ commandId, quantity })
    }),
  executeCommand: (screenId, commandId, quantity = null, options = {}) =>
    serverRequest('/api/commands', {
      method: 'POST',
      body: JSON.stringify({
        screenId,
        commandId,
        quantity,
        includeMap: options?.includeMap !== false
      })
    }),
  advance: (days = 1, options = {}) =>
    serverRequest('/api/advance', {
      method: 'POST',
      body: JSON.stringify({
        days,
        includeMap: options?.includeMap !== false,
        activeScreenId: options?.activeScreenId || null
      })
    }),
  rest: (options = {}) =>
    serverRequest('/api/rest', {
      method: 'POST',
      body: JSON.stringify({
        includeMap: options?.includeMap !== false,
        activeScreenId: options?.activeScreenId || null
      })
    }),
  stroll: (options = {}) =>
    serverRequest('/api/stroll', {
      method: 'POST',
      body: JSON.stringify({ includeMap: options?.includeMap !== false })
    }),
  resolveStrollChoice: (choiceKey, param = null, options = {}) =>
    serverRequest('/api/stroll/choice', {
      method: 'POST',
      body: JSON.stringify({
        choiceKey,
        param,
        includeMap: options?.includeMap !== false
      })
    }),
  exportSave: async () => {
    throw new Error('Xuất file trực tiếp chỉ hỗ trợ ở chế độ Local-First.');
  },
  importSave: async () => {
    throw new Error('Nhập file trực tiếp chỉ hỗ trợ ở chế độ Local-First.');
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

let localApiPromise = null;
async function getLocalApi() {
  if (!localApiPromise) {
    localApiPromise = import('/engine/modules/engine.js').then(({ SimEngine, getScenariosDto }) => {
      let storage = null;
      try { storage = window.localStorage; } catch { storage = null; }
      return createLocalApi({ SimEngine, getScenariosDto, storage });
    });
  }
  return localApiPromise;
}

const useServer = isServerMode();

async function call(method, ...args) {
  if (useServer) return serverApi[method](...args);
  const local = await getLocalApi();
  return local[method](...args);
}

export const Api = {
  mode: useServer ? 'server' : 'local',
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
  exportSave: (campaignId = null) => call('exportSave', campaignId),
  importSave: (rawText) => call('importSave', rawText)
};
