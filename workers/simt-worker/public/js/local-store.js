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
import { encodeSimz, decodeSimz, isSimzBytes } from '../engine/core/save-codec.js';
import { buildSaveSummary } from '../engine/core/save-summary.js';
import { getLocale, t } from '../engine/core/i18n.js';
import {
  localizeCommandResult,
  localizeHud,
  localizeMapScene,
  localizeSaveSummaries,
  localizeScreen,
  localizeText
} from '../engine/core/localize-dto.js';
import { createIdbSaveStore } from './idb-store.js';

export const SAVE_FILE_FORMAT = 'simt-save';
export const SAVE_FILE_VERSION = 1;

const INDEX_KEY = 'simt.local.v1.index';
const LAST_START_CITY_KEY = 'simt.local.v1.lastStartCityId';
const SAVE_KEY_PREFIX = 'simt.local.v1.save.';
const QUOTA_MESSAGE = 'Bộ nhớ trình duyệt đã đầy. Hãy xuất file .simt.json rồi xóa bớt bản lưu cũ.';

function lcgFallbackUint32() {
  let seed = Date.now() >>> 0;
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed;
}

function makeId(prefix = 'cmp') {
  let seed = Date.now() >>> 0;
  const fallback = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed;
  };
  return `${prefix}_${randomId(6, { fallback })}`;
}

function makeSeed() {
  return (randomUint32({ fallback: () => (lcgFallbackUint32() ^ 1840502) >>> 0 }) || 1840502) >>> 0;
}

function slugifyName(name) {
  return slugify(name || 'save').slice(0, 32) || 'simt';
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
  return buildSaveSummary(campaignId, snapshot, { dateFormat: 'iso', fallback, modules: ['local-first-xuanhuan'] });
}

export function createLocalApi({ SimEngine = null, getScenariosDto = null, loadEngine = null, storage = null, idb = null } = {}) {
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
  const idbCandidate = idb ? createIdbSaveStore({ indexedDB: idb, legacyStorage: storage, quotaMessage: QUOTA_MESSAGE }) : null;
  let resolvedStorePromise = null;
  function resolveStore() {
    if (!idbCandidate) return Promise.resolve(docStore);
    if (!resolvedStorePromise) {
      resolvedStorePromise = idbCandidate.ensureReady().then(() => idbCandidate).catch(() => docStore);
    }
    return resolvedStorePromise;
  }

  async function hydrateFromStore(store, campaignId) {
    let raw = typeof store.getRaw === 'function' ? await store.getRaw(campaignId) : await store.get(campaignId);
    if (!raw) return null;
    const { SimEngine: Engine } = await ensureEngineMod();
    if (typeof raw === 'string' && typeof Engine.fromJson === 'function') return Engine.fromJson(raw);
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch { return null; }
    }
    return Engine.fromSnapshot(raw);
  }

  let engineMod = SimEngine ? { SimEngine, getScenariosDto } : null;
  let activeEngine = null;
  let activeId = null;
  let lastStartCityId = null;
  try {
    const savedCityId = globalThis.localStorage?.getItem(LAST_START_CITY_KEY);
    if (savedCityId != null && savedCityId !== '') lastStartCityId = Number(savedCityId);
  } catch { /* localStorage may be unavailable or blocked */ }

  async function ensureEngineMod() {
    if (engineMod) return engineMod;
    const loaded = await loadEngine();
    if (!loaded?.SimEngine) throw new Error('Loaded engine module is missing SimEngine.');
    engineMod = loaded;
    return engineMod;
  }

  async function persistActive() {
    if (!activeEngine || !activeId) return;
    const store = await resolveStore();
    if (typeof activeEngine.toJson === 'function' && activeEngine.state) {
      await store.put(
        activeId,
        activeEngine.toJson(),
        snapshotMeta(activeId, activeEngine.state),
        { setActive: true }
      );
      return;
    }
    const snap = activeEngine.serialize();
    await store.put(activeId, snap, snapshotMeta(activeId, snap), { setActive: true });
  }

  async function requireActive() {
    if (activeEngine) return activeEngine;
    const store = await resolveStore();
    const savedActiveId = await store.getActiveId();
    if (savedActiveId) {
      const engine = await hydrateFromStore(store, savedActiveId);
      if (engine) {
        activeId = savedActiveId;
        activeEngine = engine;
        return activeEngine;
      }
    }
    throw makeHttpLikeError('no_active_save', t('toasts.noActiveSave'), 409);
  }

  return {
    mode: 'local',

    async health() {
      const store = await resolveStore();
      return { ok: true, mode: 'local', runtime: 'browser-es2022', storage: store.mode === 'indexeddb' ? 'indexeddb' : (store.mode === 'web-storage' ? 'localStorage' : 'memory') };
    },

    async getScenarios() {
      const { getScenariosDto: getScenarios } = await ensureEngineMod();
      return typeof getScenarios === 'function' ? getScenarios() : [];
    },

    async listSaves() {
      return localizeSaveSummaries(await (await resolveStore()).list(), getLocale());
    },

    async createSave(name, scenarioCode = '184', gender = 'male', options = {}) {
      const { SimEngine: Engine } = await ensureEngineMod();
      const campaignId = makeId('cmp');
      const locale = getLocale();
      const fallbackName = t('title.defaultName', {}, locale);
      const cleanName = String(name || fallbackName).trim().slice(0, 32) || fallbackName;
      const cleanGender = String(gender || 'male').trim().toLowerCase() === 'female' ? 'female' : 'male';
      const previousCityId = lastStartCityId;
      const engine = Engine.createNew({
        campaignId,
        name: cleanName,
        scenarioCode: String(scenarioCode || '184'),
        gender: cleanGender,
        seed: makeSeed(),
        ...(options?.startCityId != null ? { startCityId: options.startCityId } : { excludeCityId: previousCityId })
      });
      if (engine.state?.meta) engine.state.meta.locale = locale;
      lastStartCityId = engine.state?.player?.currentCityId ?? null;
      try {
        if (lastStartCityId != null) globalThis.localStorage?.setItem(LAST_START_CITY_KEY, String(lastStartCityId));
      } catch { /* keep the in-memory fallback */ }
      activeId = campaignId;
      activeEngine = engine;
      await persistActive();
      return localizeHud(engine.getHudState(), locale);
    },

    async openSave(campaignId) {
      const store = await resolveStore();
      const engine = await hydrateFromStore(store, campaignId);
      if (!engine) throw makeHttpLikeError('save_not_found', t('toasts.saveNotFound'), 404);
      activeId = campaignId;
      activeEngine = engine;
      await store.setActiveId(campaignId);
      return localizeHud(activeEngine.getHudState(), getLocale());
    },

    async closeSave() {
      activeId = null;
      activeEngine = null;
      await (await resolveStore()).setActiveId(null);
      return { ok: true };
    },

    async duplicateSave(campaignId) {
      const store = await resolveStore();
      const engine = await hydrateFromStore(store, campaignId);
      const snap = engine?.serialize();
      if (!snap) throw makeHttpLikeError('save_not_found', t('toasts.saveNotFoundDup'), 404);
      const newId = makeId('cmp');
      const cloned = JSON.parse(JSON.stringify(snap));
      if (!cloned.meta) cloned.meta = {};
      cloned.meta.campaignId = newId;
      cloned.meta.name = `${cloned.meta.name || t('title.defaultName')} (${t('saves.copySuffix')})`.slice(0, 40);
      cloned.meta.lastPlayedUtc = new Date().toISOString();
      return store.put(newId, cloned, snapshotMeta(newId, cloned));
    },

    async deleteSave(campaignId) {
      await (await resolveStore()).delete(campaignId);
      if (activeId === campaignId) {
        activeId = null;
        activeEngine = null;
      }
      return { ok: true };
    },

    async getState() {
      if (!activeEngine) {
        const store = await resolveStore();
        const savedActiveId = await store.getActiveId();
        if (savedActiveId) {
          const engine = await hydrateFromStore(store, savedActiveId);
          if (engine) {
            activeId = savedActiveId;
            activeEngine = engine;
          }
        }
      }
      if (!activeEngine) return { hasActiveSave: false };
      return localizeHud(activeEngine.getHudState(), getLocale());
    },

    async getMap() {
      return localizeMapScene((await requireActive()).getMapScene(), getLocale());
    },

    async getScreen(screenId) {
      return localizeScreen((await requireActive()).getScreen(screenId), getLocale());
    },

    async previewCommand(screenId, commandId, quantity = 1) {
      const preview = (await requireActive()).previewCommand(screenId, commandId, quantity);
      return { ok: true, preview: localizeText(preview, getLocale()) };
    },

    async executeCommand(screenId, commandId, quantity = null, options = {}) {
      const res = (await requireActive()).executeCommand(screenId, commandId, quantity, options);
      await persistActive();
      return localizeCommandResult(res, getLocale());
    },

    async advance(days = 1, options = {}) {
      const res = (await requireActive()).advanceDays(days, options);
      await persistActive();
      return localizeCommandResult(res, getLocale());
    },

    async rest(options = {}) {
      const res = (await requireActive()).rest(options);
      await persistActive();
      return localizeCommandResult(res, getLocale());
    },

    async stroll(options = {}) {
      const res = (await requireActive()).stroll(options);
      await persistActive();
      return localizeCommandResult(res, getLocale());
    },

    async resolveStrollChoice(choiceKey, param = null, options = {}) {
      const res = (await requireActive()).resolveStrollChoice(choiceKey, param, options);
      await persistActive();
      return localizeCommandResult(res, getLocale());
    },

    async exportSave(campaignId = null, { format = 'json' } = {}) {
      const store = await resolveStore();
      const targetId = campaignId || activeId || (await store.getActiveId());
      if (!targetId) throw makeHttpLikeError('save_not_found', t('toasts.saveNotFoundExport'), 404);
      const snap = targetId === activeId && activeEngine ? activeEngine.serialize() : await (async () => {
        const engine = await hydrateFromStore(store, targetId);
        return engine?.serialize() || null;
      })();
      if (!snap) throw makeHttpLikeError('save_not_found', t('toasts.saveMissingData'), 404);
      const meta = snapshotMeta(targetId, snap);
      if (format === 'simz') {
        const jsonText = targetId === activeId && activeEngine && typeof activeEngine.toJson === 'function'
          ? activeEngine.toJson() : JSON.stringify(snap);
        const rawBytes = new TextEncoder().encode(jsonText).length;
        const bytes = await encodeSimz(jsonText, { compress: true });
        return { filename: `${slugifyName(meta.name)}-${meta.gameDate}.simz`, bytes, format: 'simz', rawBytes, compressedBytes: bytes.length };
      }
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
      const store = await resolveStore();
      let decoded;
      if (isSimzBytes(rawTextOrObj)) {
        try { decoded = await decodeSimz(rawTextOrObj); } catch {
          throw makeHttpLikeError('save_invalid_format', t('toasts.invalidSimz'), 400);
        }
      } else {
        try {
          decoded = readEnvelope(rawTextOrObj, {
            format: SAVE_FILE_FORMAT,
            targetVersion: SAVE_FILE_VERSION,
            allowRaw: true
          });
        } catch (err) {
          if (err?.code === 'storage.invalid_json') {
            throw makeHttpLikeError('save_invalid_json', t('toasts.invalidJson'), 400);
          }
          throw makeHttpLikeError('save_invalid_format', t('toasts.invalidFormat'), 400);
        }
      }

      const candidate = decoded.state;
      if (!candidate?.player || !candidate?.clock || !candidate?.ledger) {
        throw makeHttpLikeError('save_invalid_format', t('toasts.missingCoreData'), 400);
      }

      const newId = makeId('cmp_imp');
      const cloned = JSON.parse(JSON.stringify(candidate));
      if (!cloned.meta) cloned.meta = {};
      cloned.meta.campaignId = newId;
      cloned.meta.lastPlayedUtc = new Date().toISOString();

      // Hydrate through SimEngine to verify integrity
      const { SimEngine: Engine } = await ensureEngineMod();
      const hydrated = typeof Engine.fromJson === 'function'
        ? Engine.fromJson(JSON.stringify(cloned)) : Engine.fromSnapshot(cloned);
      const verifiedSnap = hydrated.serialize();
      return store.put(newId, verifiedSnap, snapshotMeta(newId, verifiedSnap, decoded.meta || {}));
    }
  };
}
