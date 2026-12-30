/** Pure ES2022 Local-First campaign storage & save-file export/import (.simt.json) matching the Worker Api contract. */

export const SAVE_FILE_FORMAT = 'simt-save';
export const SAVE_FILE_VERSION = 1;

const INDEX_KEY = 'simt.local.v1.index';
const SAVE_KEY_PREFIX = 'simt.local.v1.save.';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    }
  };
}

function makeId(prefix = 'cmp') {
  const bytes = new Uint8Array(6);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    let seed = Date.now() >>> 0;
    for (let i = 0; i < bytes.length; i += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      bytes[i] = (seed >>> 24) & 0xff;
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

function slugifyName(name) {
  return String(name || 'save')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'simt';
}

function realmNameForTier(tier) {
  const names = ['Phàm Nhân', 'Luyện Khí', 'Trúc Cơ', 'Kim Đan', 'Nguyên Anh', 'Hóa Thần'];
  const idx = Math.max(0, Math.min(names.length - 1, Math.trunc(Number(tier) || 0)));
  return names[idx];
}

function makeHttpLikeError(code, message, status = 400) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

function wrapQuotaError(err) {
  if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
    return makeHttpLikeError(
      'storage.quota',
      'Bộ nhớ trình duyệt đã đầy. Hãy xuất file .simt.json rồi xóa bớt bản lưu cũ.',
      507
    );
  }
  return err;
}

function snapshotMeta(campaignId, snapshot, fallback = {}) {
  const meta = snapshot?.meta || {};
  const player = snapshot?.player || {};
  const clock = snapshot?.clock || {};
  const year = clock.year ?? 184;
  const month = String(clock.month ?? 1).padStart(2, '0');
  const day = String(clock.day ?? 1).padStart(2, '0');
  return {
    campaignId,
    name: String(meta.name || fallback.name || player.name || 'Lữ Khách').slice(0, 48),
    gender: meta.gender || player.gender || fallback.gender || 'male',
    startCityNameVi: meta.startCityNameVi || fallback.startCityNameVi || '',
    realmNameVi: realmNameForTier(snapshot?.cultivation?.realmTier),
    generation: Math.max(1, Math.trunc(Number(snapshot?.cultivation?.generation) || 1)),
    liquidCash: Math.trunc(Number(snapshot?.ledger?.liquid) || 0),
    gameDate: `${year}-${month}-${day}`,
    lastPlayedUtc: meta.lastPlayedUtc || new Date().toISOString(),
    modules: ['local-first-xuanhuan']
  };
}

export function createLocalApi({ SimEngine, getScenariosDto, storage = null } = {}) {
  if (!SimEngine) throw new Error('SimEngine is required for createLocalApi.');
  let backing = storage || createMemoryStorage();
  let activeEngine = null;
  let activeId = null;

  function safeGet(key) {
    try {
      return backing.getItem(key);
    } catch {
      backing = createMemoryStorage();
      return backing.getItem(key);
    }
  }

  function safeSet(key, value) {
    try {
      backing.setItem(key, value);
    } catch (err) {
      throw wrapQuotaError(err);
    }
  }

  function safeRemove(key) {
    try {
      backing.removeItem(key);
    } catch {
      // ignore removal error
    }
  }

  function readIndex() {
    const raw = safeGet(INDEX_KEY);
    if (!raw) return { activeId: null, items: [] };
    try {
      const parsed = JSON.parse(raw);
      return {
        activeId: parsed?.activeId || null,
        items: Array.isArray(parsed?.items) ? parsed.items : []
      };
    } catch {
      return { activeId: null, items: [] };
    }
  }

  function writeIndex(index) {
    safeSet(INDEX_KEY, JSON.stringify(index));
  }

  function loadSnapshot(campaignId) {
    const raw = safeGet(`${SAVE_KEY_PREFIX}${campaignId}`);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function saveSnapshot(campaignId, snapshotOrJson, fallbackMeta = {}, options = {}) {
    const json = typeof snapshotOrJson === 'string' ? snapshotOrJson : JSON.stringify(snapshotOrJson);
    const snapshotObj = options.snapshotObj || (typeof snapshotOrJson === 'string' ? null : snapshotOrJson);
    safeSet(`${SAVE_KEY_PREFIX}${campaignId}`, json);
    const index = readIndex();
    const entry = snapshotMeta(campaignId, snapshotObj || JSON.parse(json), fallbackMeta);
    const setActive = options.setActive !== undefined ? Boolean(options.setActive) : activeId === campaignId;
    const pos = index.items.findIndex((item) => item.campaignId === campaignId);
    const activeUnchanged = !setActive || index.activeId === campaignId;
    if (pos >= 0) {
      const prev = index.items[pos];
      const summaryUnchanged = prev.name === entry.name
        && (prev.gender || 'male') === entry.gender
        && (prev.startCityNameVi || '') === entry.startCityNameVi
        && (prev.realmNameVi || 'Phàm Nhân') === entry.realmNameVi
        && (prev.generation || 1) === entry.generation
        && (prev.liquidCash ?? 0) === entry.liquidCash
        && prev.gameDate === entry.gameDate;
      const prevMs = Date.parse(prev.lastPlayedUtc || '');
      const nextMs = Date.parse(entry.lastPlayedUtc || '');
      const recentEnough = Number.isFinite(prevMs) && Number.isFinite(nextMs) && nextMs >= prevMs && (nextMs - prevMs) < 60_000;
      if (summaryUnchanged && activeUnchanged && recentEnough) {
        return entry;
      }
      index.items[pos] = entry;
    } else {
      index.items.unshift(entry);
    }
    if (setActive) index.activeId = campaignId;
    writeIndex(index);
    return entry;
  }

  function persistActive() {
    if (!activeEngine || !activeId) return;
    if (typeof activeEngine.toJson === 'function' && activeEngine.state) {
      saveSnapshot(activeId, activeEngine.toJson(), {}, { snapshotObj: activeEngine.state, setActive: true });
      return;
    }
    const snap = activeEngine.serialize();
    saveSnapshot(activeId, snap, {}, { snapshotObj: snap, setActive: true });
  }

  function requireActive() {
    if (activeEngine) return activeEngine;
    const index = readIndex();
    if (index.activeId) {
      const snap = loadSnapshot(index.activeId);
      if (snap) {
        activeId = index.activeId;
        activeEngine = SimEngine.fromSnapshot(snap);
        return activeEngine;
      }
    }
    throw makeHttpLikeError('no_active_save', 'Chưa mở bản lưu nào.', 409);
  }

  return {
    mode: 'local',

    async health() {
      return { ok: true, mode: 'local', runtime: 'browser-es2022', storage: storage ? 'localStorage' : 'memory' };
    },

    async getScenarios() {
      return typeof getScenariosDto === 'function' ? getScenariosDto() : [];
    },

    async listSaves() {
      return readIndex().items;
    },

    async createSave(name, scenarioCode = '184', gender = 'male') {
      const campaignId = makeId('cmp');
      const cleanName = String(name || 'Lữ Khách').trim().slice(0, 32) || 'Lữ Khách';
      const cleanGender = String(gender || 'male').trim().toLowerCase() === 'female' ? 'female' : 'male';
      const seedBytes = new Uint32Array(1);
      if (typeof globalThis.crypto?.getRandomValues === 'function') {
        globalThis.crypto.getRandomValues(seedBytes);
      } else {
        seedBytes[0] = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
      }
      const engine = SimEngine.createNew({
        campaignId,
        name: cleanName,
        scenarioCode: String(scenarioCode || '184'),
        gender: cleanGender,
        seed: (seedBytes[0] || 1840502) >>> 0
      });
      activeId = campaignId;
      activeEngine = engine;
      persistActive();
      return engine.getHudState();
    },

    async openSave(campaignId) {
      const snap = loadSnapshot(campaignId);
      if (!snap) throw makeHttpLikeError('save_not_found', 'Không tìm thấy bản lưu trên máy.', 404);
      activeId = campaignId;
      activeEngine = SimEngine.fromSnapshot(snap);
      const index = readIndex();
      index.activeId = campaignId;
      writeIndex(index);
      return activeEngine.getHudState();
    },

    async closeSave() {
      activeId = null;
      activeEngine = null;
      const index = readIndex();
      index.activeId = null;
      writeIndex(index);
      return { ok: true };
    },

    async duplicateSave(campaignId) {
      const snap = loadSnapshot(campaignId);
      if (!snap) throw makeHttpLikeError('save_not_found', 'Không tìm thấy bản lưu để nhân bản.', 404);
      const newId = makeId('cmp');
      const cloned = JSON.parse(JSON.stringify(snap));
      if (!cloned.meta) cloned.meta = {};
      cloned.meta.campaignId = newId;
      cloned.meta.name = `${cloned.meta.name || 'Lữ Khách'} (Bản sao)`.slice(0, 40);
      cloned.meta.lastPlayedUtc = new Date().toISOString();
      return saveSnapshot(newId, cloned);
    },

    async deleteSave(campaignId) {
      safeRemove(`${SAVE_KEY_PREFIX}${campaignId}`);
      const index = readIndex();
      index.items = index.items.filter((x) => x.campaignId !== campaignId);
      if (index.activeId === campaignId) index.activeId = null;
      writeIndex(index);
      if (activeId === campaignId) {
        activeId = null;
        activeEngine = null;
      }
      return { ok: true };
    },

    async getState() {
      const index = readIndex();
      if (!activeEngine && index.activeId) {
        const snap = loadSnapshot(index.activeId);
        if (snap) {
          activeId = index.activeId;
          activeEngine = SimEngine.fromSnapshot(snap);
        }
      }
      if (!activeEngine) return { hasActiveSave: false };
      return activeEngine.getHudState();
    },

    async getMap() {
      return requireActive().getMapScene();
    },

    async getScreen(screenId) {
      return requireActive().getScreen(screenId);
    },

    async previewCommand(screenId, commandId, quantity = 1) {
      const preview = requireActive().previewCommand(screenId, commandId, quantity);
      return { ok: true, preview };
    },

    async executeCommand(screenId, commandId, quantity = null, options = {}) {
      const res = requireActive().executeCommand(screenId, commandId, quantity, options);
      persistActive();
      return res;
    },

    async advance(days = 1, options = {}) {
      const res = requireActive().advanceDays(days, options);
      persistActive();
      return res;
    },

    async rest(options = {}) {
      const res = requireActive().rest(options);
      persistActive();
      return res;
    },

    async stroll(options = {}) {
      const res = requireActive().stroll(options);
      persistActive();
      return res;
    },

    async resolveStrollChoice(choiceKey, param = null, options = {}) {
      const res = requireActive().resolveStrollChoice(choiceKey, param, options);
      persistActive();
      return res;
    },

    async exportSave(campaignId = null) {
      const targetId = campaignId || activeId || readIndex().activeId;
      if (!targetId) throw makeHttpLikeError('save_not_found', 'Không có bản lưu nào để xuất.', 404);
      const snap = targetId === activeId && activeEngine ? activeEngine.serialize() : loadSnapshot(targetId);
      if (!snap) throw makeHttpLikeError('save_not_found', 'Không tìm thấy dữ liệu bản lưu.', 404);
      const meta = snapshotMeta(targetId, snap);
      const payload = {
        format: SAVE_FILE_FORMAT,
        version: SAVE_FILE_VERSION,
        exportedAtUtc: new Date().toISOString(),
        meta,
        state: snap
      };
      const filename = `${slugifyName(meta.name)}-${meta.gameDate}.simt.json`;
      return {
        filename,
        json: JSON.stringify(payload, null, 2),
        payload
      };
    },

    async importSave(rawTextOrObj) {
      let parsed = rawTextOrObj;
      if (typeof rawTextOrObj === 'string') {
        try {
          parsed = JSON.parse(rawTextOrObj);
        } catch {
          throw makeHttpLikeError('save_invalid_json', 'File nhập không phải JSON hợp lệ.', 400);
        }
      }
      if (!parsed || typeof parsed !== 'object') {
        throw makeHttpLikeError('save_invalid_format', 'Cấu trúc file lưu không hợp lệ.', 400);
      }

      const candidate = parsed.format === SAVE_FILE_FORMAT && parsed.state
        ? parsed.state
        : parsed;

      if (!candidate?.player || !candidate?.clock || !candidate?.ledger) {
        throw makeHttpLikeError('save_invalid_format', 'File lưu thiếu dữ liệu cốt lõi (player, clock, ledger).', 400);
      }

      const newId = makeId('cmp_imp');
      const cloned = JSON.parse(JSON.stringify(candidate));
      if (!cloned.meta) cloned.meta = {};
      cloned.meta.campaignId = newId;
      cloned.meta.lastPlayedUtc = new Date().toISOString();

      // Hydrate through SimEngine to verify integrity
      const hydrated = SimEngine.fromSnapshot(cloned);
      const verifiedSnap = hydrated.serialize();
      return saveSnapshot(newId, verifiedSnap, parsed.meta || {});
    }
  };
}
