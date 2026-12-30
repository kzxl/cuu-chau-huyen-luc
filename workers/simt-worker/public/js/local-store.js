/** Pure ES2022 Local-First campaign storage & save-file export/import (.simt.json) powered by @kzxl/zerojs. */

import { randomId, randomUint32 } from '@kzxl/zerojs/bytes';
import {
  createDocumentStore,
  createMemoryBackend,
  createWebStorageBackend,
  readEnvelope,
  writeEnvelope
} from '@kzxl/zerojs/storage';
import { slugify } from '@kzxl/zerojs/text';

export const SAVE_FILE_FORMAT = 'simt-save';
export const SAVE_FILE_VERSION = 1;

const INDEX_KEY = 'simt.local.v1.index';
const SAVE_KEY_PREFIX = 'simt.local.v1.save.';
const QUOTA_MESSAGE = 'Bộ nhớ trình duyệt đã đầy. Hãy xuất file .simt.json rồi xóa bớt bản lưu cũ.';

function makeId(prefix = 'cmp') {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    return `${prefix}_${randomId(6)}`;
  }
  let seed = Date.now() >>> 0;
  let hex = '';
  for (let i = 0; i < 6; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    hex += ((seed >>> 24) & 0xff).toString(16).padStart(2, '0');
  }
  return `${prefix}_${hex}`;
}

function makeSeed() {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    return (randomUint32() || 1840502) >>> 0;
  }
  return (Date.now() ^ 1840502) >>> 0;
}

function slugifyName(name) {
  return slugify(name || 'save').slice(0, 32) || 'simt';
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

function summaryEqual(prev, next) {
  return prev.name === next.name
    && (prev.gender || 'male') === (next.gender || 'male')
    && (prev.startCityNameVi || '') === (next.startCityNameVi || '')
    && (prev.realmNameVi || 'Phàm Nhân') === (next.realmNameVi || 'Phàm Nhân')
    && (prev.generation || 1) === (next.generation || 1)
    && (prev.liquidCash ?? 0) === (next.liquidCash ?? 0)
    && prev.gameDate === next.gameDate;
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

export function createLocalApi({ SimEngine = null, getScenariosDto = null, loadEngine = null, storage = null } = {}) {
  if (!SimEngine && typeof loadEngine !== 'function') {
    throw new Error('SimEngine or loadEngine is required for createLocalApi.');
  }
  const backend = storage
    ? createWebStorageBackend(storage, { quotaMessage: QUOTA_MESSAGE })
    : createMemoryBackend();
  const docStore = createDocumentStore({
    backend,
    indexKey: INDEX_KEY,
    itemKey: (id) => `${SAVE_KEY_PREFIX}${id}`,
    idField: 'campaignId',
    timestampField: 'lastPlayedUtc',
    coalesceMs: 60_000,
    summaryEqual
  });

  let engineMod = SimEngine ? { SimEngine, getScenariosDto } : null;
  let activeEngine = null;
  let activeId = null;

  async function ensureEngineMod() {
    if (engineMod) return engineMod;
    const loaded = await loadEngine();
    if (!loaded?.SimEngine) throw new Error('Loaded engine module is missing SimEngine.');
    engineMod = loaded;
    return engineMod;
  }

  async function persistActive() {
    if (!activeEngine || !activeId) return;
    if (typeof activeEngine.toJson === 'function' && activeEngine.state) {
      await docStore.put(
        activeId,
        activeEngine.toJson(),
        snapshotMeta(activeId, activeEngine.state),
        { setActive: true }
      );
      return;
    }
    const snap = activeEngine.serialize();
    await docStore.put(activeId, snap, snapshotMeta(activeId, snap), { setActive: true });
  }

  async function requireActive() {
    if (activeEngine) return activeEngine;
    const savedActiveId = await docStore.getActiveId();
    if (savedActiveId) {
      const snap = await docStore.get(savedActiveId);
      if (snap) {
        const { SimEngine: Engine } = await ensureEngineMod();
        activeId = savedActiveId;
        activeEngine = Engine.fromSnapshot(snap);
        return activeEngine;
      }
    }
    throw makeHttpLikeError('no_active_save', 'Chưa mở bản lưu nào.', 409);
  }

  return {
    mode: 'local',

    async health() {
      return { ok: true, mode: 'local', runtime: 'browser-es2022', storage: backend.mode === 'web-storage' ? 'localStorage' : 'memory' };
    },

    async getScenarios() {
      const { getScenariosDto: getScenarios } = await ensureEngineMod();
      return typeof getScenarios === 'function' ? getScenarios() : [];
    },

    async listSaves() {
      return docStore.list();
    },

    async createSave(name, scenarioCode = '184', gender = 'male') {
      const { SimEngine: Engine } = await ensureEngineMod();
      const campaignId = makeId('cmp');
      const cleanName = String(name || 'Lữ Khách').trim().slice(0, 32) || 'Lữ Khách';
      const cleanGender = String(gender || 'male').trim().toLowerCase() === 'female' ? 'female' : 'male';
      const engine = Engine.createNew({
        campaignId,
        name: cleanName,
        scenarioCode: String(scenarioCode || '184'),
        gender: cleanGender,
        seed: makeSeed()
      });
      activeId = campaignId;
      activeEngine = engine;
      await persistActive();
      return engine.getHudState();
    },

    async openSave(campaignId) {
      const snap = await docStore.get(campaignId);
      if (!snap) throw makeHttpLikeError('save_not_found', 'Không tìm thấy bản lưu trên máy.', 404);
      const { SimEngine: Engine } = await ensureEngineMod();
      activeId = campaignId;
      activeEngine = Engine.fromSnapshot(snap);
      await docStore.setActiveId(campaignId);
      return activeEngine.getHudState();
    },

    async closeSave() {
      activeId = null;
      activeEngine = null;
      await docStore.setActiveId(null);
      return { ok: true };
    },

    async duplicateSave(campaignId) {
      const snap = await docStore.get(campaignId);
      if (!snap) throw makeHttpLikeError('save_not_found', 'Không tìm thấy bản lưu để nhân bản.', 404);
      const newId = makeId('cmp');
      const cloned = JSON.parse(JSON.stringify(snap));
      if (!cloned.meta) cloned.meta = {};
      cloned.meta.campaignId = newId;
      cloned.meta.name = `${cloned.meta.name || 'Lữ Khách'} (Bản sao)`.slice(0, 40);
      cloned.meta.lastPlayedUtc = new Date().toISOString();
      return docStore.put(newId, cloned, snapshotMeta(newId, cloned));
    },

    async deleteSave(campaignId) {
      await docStore.delete(campaignId);
      if (activeId === campaignId) {
        activeId = null;
        activeEngine = null;
      }
      return { ok: true };
    },

    async getState() {
      if (!activeEngine) {
        const savedActiveId = await docStore.getActiveId();
        if (savedActiveId) {
          const snap = await docStore.get(savedActiveId);
          if (snap) {
            const { SimEngine: Engine } = await ensureEngineMod();
            activeId = savedActiveId;
            activeEngine = Engine.fromSnapshot(snap);
          }
        }
      }
      if (!activeEngine) return { hasActiveSave: false };
      return activeEngine.getHudState();
    },

    async getMap() {
      return (await requireActive()).getMapScene();
    },

    async getScreen(screenId) {
      return (await requireActive()).getScreen(screenId);
    },

    async previewCommand(screenId, commandId, quantity = 1) {
      const preview = (await requireActive()).previewCommand(screenId, commandId, quantity);
      return { ok: true, preview };
    },

    async executeCommand(screenId, commandId, quantity = null, options = {}) {
      const res = (await requireActive()).executeCommand(screenId, commandId, quantity, options);
      await persistActive();
      return res;
    },

    async advance(days = 1, options = {}) {
      const res = (await requireActive()).advanceDays(days, options);
      await persistActive();
      return res;
    },

    async rest(options = {}) {
      const res = (await requireActive()).rest(options);
      await persistActive();
      return res;
    },

    async stroll(options = {}) {
      const res = (await requireActive()).stroll(options);
      await persistActive();
      return res;
    },

    async resolveStrollChoice(choiceKey, param = null, options = {}) {
      const res = (await requireActive()).resolveStrollChoice(choiceKey, param, options);
      await persistActive();
      return res;
    },

    async exportSave(campaignId = null) {
      const targetId = campaignId || activeId || (await docStore.getActiveId());
      if (!targetId) throw makeHttpLikeError('save_not_found', 'Không có bản lưu nào để xuất.', 404);
      const snap = targetId === activeId && activeEngine ? activeEngine.serialize() : await docStore.get(targetId);
      if (!snap) throw makeHttpLikeError('save_not_found', 'Không tìm thấy dữ liệu bản lưu.', 404);
      const meta = snapshotMeta(targetId, snap);
      const payload = writeEnvelope(snap, {
        format: SAVE_FILE_FORMAT,
        version: SAVE_FILE_VERSION,
        meta
      });
      const filename = `${slugifyName(meta.name)}-${meta.gameDate}.simt.json`;
      return {
        filename,
        json: JSON.stringify(payload, null, 2),
        payload
      };
    },

    async importSave(rawTextOrObj) {
      let decoded;
      try {
        decoded = readEnvelope(rawTextOrObj, {
          format: SAVE_FILE_FORMAT,
          targetVersion: SAVE_FILE_VERSION,
          allowRaw: true
        });
      } catch (err) {
        if (err?.code === 'storage.invalid_json') {
          throw makeHttpLikeError('save_invalid_json', 'File nhập không phải JSON hợp lệ.', 400);
        }
        throw makeHttpLikeError('save_invalid_format', 'Cấu trúc file lưu không hợp lệ.', 400);
      }

      const candidate = decoded.state;
      if (!candidate?.player || !candidate?.clock || !candidate?.ledger) {
        throw makeHttpLikeError('save_invalid_format', 'File lưu thiếu dữ liệu cốt lõi (player, clock, ledger).', 400);
      }

      const newId = makeId('cmp_imp');
      const cloned = JSON.parse(JSON.stringify(candidate));
      if (!cloned.meta) cloned.meta = {};
      cloned.meta.campaignId = newId;
      cloned.meta.lastPlayedUtc = new Date().toISOString();

      // Hydrate through SimEngine to verify integrity
      const { SimEngine: Engine } = await ensureEngineMod();
      const hydrated = Engine.fromSnapshot(cloned);
      const verifiedSnap = hydrated.serialize();
      return docStore.put(newId, verifiedSnap, snapshotMeta(newId, verifiedSnap, decoded.meta || {}));
    }
  };
}
