// Standard Cloudflare Workers ES Module entrypoint for SimT Huyen Huyen.
// Zero Node built-ins; powered by @kzxl/zerojs WinterCG-pure ES2022 primitives.

import { randomId, randomUint32 } from '@kzxl/zerojs/bytes';
import {
  HttpError,
  createRouter,
  errorResponse,
  jsonResponse,
  parseCookies,
  readJsonBody,
  serializeCookie,
  withEtag,
  withHeaders
} from '@kzxl/zerojs/http';
import { createGcraLimiter, rateLimitHeaders } from '@kzxl/zerojs/ratelimit';
import { safeParse, v } from '@kzxl/zerojs/validate';
import { buildSaveSummary } from './core/save-summary.js';
import { resolveLocale } from './core/i18n.js';
import {
  localizeAtlas,
  localizeCommandResult,
  localizeHud,
  localizeMapScene,
  localizeSaveSummaries,
  localizeScreen,
  localizeText
} from './core/localize-dto.js';
import { SimError } from './core/state.js';
import { SimEngine, getScenariosDto, getStaticWorldAtlas } from './modules/engine.js';
import { runExclusive } from './client-lock.js';
import { createSaveStore } from './storage.js';

const CLIENT_COOKIE = 'simt_cid';
// Active save pointer `<id>.<rev>` for stores with native KV metadata (saves a KV read and write per request).
const ACTIVE_COOKIE = 'simt_active';
const ACTIVE_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const COOKIE_MAX_AGE = 2592000;
const writeLimiter = createGcraLimiter({ ratePerSec: 15, burst: 60 });

const createSaveSchema = v.object({
  name: v.optional(v.string({ trim: true }), 'Lữ Khách'),
  scenarioCode: v.optional(v.union([v.string(), v.number()]), '184'),
  gender: v.optional(v.string({ trim: true }), 'male')
});

const commandSchema = v.object({
  screenId: v.string({ min: 1 }),
  commandId: v.string({ min: 1 }),
  quantity: v.optional(v.nullable(v.number())),
  includeMap: v.optional(v.boolean(), true),
  mapMode: v.optional(v.nullable(v.string())),
  quotesKey: v.optional(v.nullable(v.string()))
});

const advanceSchema = v.object({
  days: v.optional(v.number(), 1),
  includeMap: v.optional(v.boolean(), true),
  activeScreenId: v.optional(v.nullable(v.string())),
  mapMode: v.optional(v.nullable(v.string())),
  quotesKey: v.optional(v.nullable(v.string()))
});

const strollChoiceSchema = v.object({
  choiceKey: v.string({ min: 1 }),
  param: v.optional(v.nullable(v.union([v.string(), v.number()]))),
  includeMap: v.optional(v.boolean(), true),
  mapMode: v.optional(v.nullable(v.string())),
  quotesKey: v.optional(v.nullable(v.string()))
});

function emptyHud() {
  return {
    hasActiveSave: false,
    campaignId: '',
    campaignName: '',
    playerName: '',
    currentCityId: 0,
    currentCityName: '',
    wildSiteNameVi: '',
    regionName: '',
    dateShort: '',
    dateLong: '',
    seasonKey: 'spring',
    seasonLabel: '',
    eraTitle: '',
    year: 184,
    month: 1,
    day: 1,
    turn: 1,
    liquidCash: 0,
    totalBalance: 0,
    safeCash: 0,
    stamina: 0,
    maxStamina: 120,
    fatigue: 0,
    fame: 0,
    reputationTier: 1,
    reputationTitle: '',
    alerts: [],
    navGroups: []
  };
}

function resolveClient(request) {
  const headerCid = request.headers.get('X-SimT-Client');
  if (headerCid && /^[a-zA-Z0-9_-]{6,48}$/.test(headerCid.trim())) {
    return { clientId: headerCid.trim(), setCookie: false };
  }
  const cookies = parseCookies(request.headers.get('Cookie'));
  const existing = cookies.get(CLIENT_COOKIE);
  if (existing && /^[a-zA-Z0-9_-]{6,48}$/.test(existing)) {
    return { clientId: existing, setCookie: false };
  }
  return { clientId: `c_${randomId(16)}`, setCookie: true };
}

async function readObjectBody(request) {
  try {
    return await readJsonBody(request, { maxBytes: 1_048_576, requireObject: true, allowEmpty: true });
  } catch (err) {
    if (err instanceof HttpError) {
      if (err.code === 'http.payload_too_large') {
        throw new HttpError('payload_too_large', 'Dữ liệu JSON vượt quá giới hạn cho phép.', 413);
      }
      throw new HttpError('bad_json', 'Dữ liệu JSON không hợp lệ.', err.status || 400);
    }
    throw err;
  }
}

function validateBody(schema, body) {
  const parsed = safeParse(schema, body);
  if (!parsed.ok) {
    const first = parsed.issues[0];
    throw new SimError('bad_request', first ? `${first.path || 'body'}: ${first.message}` : 'Dữ liệu yêu cầu không hợp lệ.');
  }
  return parsed.value;
}

function parseActiveCookie(cookieHeader) {
  if (!cookieHeader) return null;
  const value = parseCookies(cookieHeader).get(ACTIVE_COOKIE);
  if (!value) return null;
  const dot = value.lastIndexOf('.');
  const id = dot >= 0 ? value.slice(0, dot) : value;
  if (!ACTIVE_ID_RE.test(id)) return null;
  const rev = dot >= 0 ? Math.max(0, Math.trunc(Number(value.slice(dot + 1)) || 0)) : 0;
  return { id, rev };
}

function formatActiveCookie(id, rev) {
  return `${id}.${Math.max(1, Math.trunc(Number(rev) || 1))}`;
}

function snapshotMeta(campaignId, snapshot) {
  return buildSaveSummary(campaignId ?? snapshot?.meta?.campaignId ?? null, snapshot, {
    dateFormat: 'dmy',
    modules: ['pure-js-xuanhuan']
  });
}

async function loadActiveEngine(store, cookieState = {}) {
  // Reads run outside the client lock, so a missing save is reported, not repaired here.
  if (store.usesCookieActive) {
    const cookieId = cookieState.active?.id || null;
    const activeId = cookieId || (await store.getLegacyActiveId());
    if (!activeId) return null;
    const raw = await store.getRaw(activeId);
    if (!raw) {
      // The pointed-to save is gone (deleted elsewhere): drop the stale cookie.
      if (cookieId) cookieState.nextActive = null;
      return null;
    }
    // Migrate a legacy index pointer into the cookie on this response.
    if (!cookieId) cookieState.nextActive = formatActiveCookie(activeId, raw.metadata?.rev ?? 1);
    return {
      activeId,
      engine: SimEngine.fromJson(raw.text),
      prevCrc: raw.metadata?.crc ?? null,
      prevRev: raw.metadata?.rev ?? 0
    };
  }

  const activeId = await store.getActiveId();
  if (!activeId) return null;
  const raw = await store.getRaw(activeId);
  if (!raw) return null;
  const engine = typeof raw.text === 'string' ? SimEngine.fromJson(raw.text) : SimEngine.fromSnapshot(raw.text);
  return { activeId, engine, prevCrc: null, prevRev: 0 };
}

async function requireActiveEngine(store, cookieState) {
  const active = await loadActiveEngine(store, cookieState);
  if (!active) {
    throw new SimError('save.none_open', 'Chưa mở bản lưu nào. Vui lòng chọn hoặc tạo nhân vật trước.');
  }
  return active;
}

async function saveEngine(store, campaignId, engine, metaCtx = {}) {
  if (engine.state?.meta) {
    engine.state.meta.lastPlayedUtc = new Date().toISOString();
  }
  if (store.usesCookieActive) {
    const res = await store.put(campaignId, engine.toJson(), snapshotMeta(campaignId, engine.state), {
      setActive: true,
      prevCrc: metaCtx.prevCrc,
      prevRev: metaCtx.prevRev,
      saveSchema: engine.state?.meta?.saveSchema
    });
    if (metaCtx.cookieState) metaCtx.cookieState.nextActive = formatActiveCookie(campaignId, res?.rev);
    return res;
  }
  return store.put(campaignId, engine.toJson(), snapshotMeta(campaignId, engine.state), { setActive: true });
}

// Persist a mutated active save, carrying the loaded revision so metadata KV can skip or bump it.
function saveActive(store, active, cookieState) {
  return saveEngine(store, active.activeId, active.engine, {
    cookieState,
    prevCrc: active.prevCrc,
    prevRev: active.prevRev
  });
}

async function listSavesDto(store, cookieState = {}) {
  let activeId;
  let current;
  if (store.hasMetadataList) {
    // One kv.list() call; summaries come from each key's metadata, no save blobs are read.
    current = await store.list();
    activeId = cookieState.active?.id || null;
    if (!activeId) {
      activeId = await store.getLegacyActiveId();
      const legacyHit = activeId ? current.find((m) => m.campaignId === activeId) : null;
      if (legacyHit) cookieState.nextActive = formatActiveCookie(activeId, legacyHit._rev || 1);
    }
  } else {
    const index = await store.readIndex();
    activeId = index.activeId;
    // The index is written at most once a minute during play; the saves hold the current values.
    current = await Promise.all(index.items.map(async (item) => {
      const snapshot = await store.get(item.campaignId);
      return snapshot ? { ...item, ...snapshotMeta(item.campaignId, snapshot) } : item;
    }));
  }
  return current.map((m) => ({
    campaignId: m.campaignId,
    name: m.name,
    gender: m.gender || 'male',
    startCityNameVi: m.startCityNameVi || '',
    realmNameVi: m.realmNameVi || 'Phàm Nhân',
    generation: m.generation || 1,
    liquidCash: m.liquidCash || 0,
    gameDate: m.gameDate,
    lastPlayedUtc: m.lastPlayedUtc,
    isActive: m.campaignId === activeId,
    modules: m.modules ?? ['pure-js-xuanhuan']
  }));
}

function requestLocale(request, url) {
  return resolveLocale({
    queryLang: url.searchParams.get('lang'),
    storedLocale: request.headers.get('X-SimT-Locale') || parseCookies(request.headers.get('Cookie')).get('simt_lang')
  });
}

const apiRouter = createRouter()
  .get('/api/health', async ({ store }) => jsonResponse({
    ok: true,
    product: 'SimT.Worker.JS',
    runtime: 'cloudflare-workers-es2022',
    storage: store.mode,
    modulesReady: true
  }))
  .get('/api/scenarios', async ({ request }) => withEtag(request, getScenariosDto(), { cacheControl: 'public, max-age=3600' }))
  .get('/api/saves', async ({ store, cookieState, locale }) => jsonResponse(localizeSaveSummaries(await listSavesDto(store, cookieState), locale)))
  .post('/api/saves', async ({ request, store, cookieState, locale }) => {
    const body = validateBody(createSaveSchema, await readObjectBody(request));
    const campaignId = randomId(16);
    const seed = randomUint32();
    const engine = SimEngine.createNew({
      campaignId,
      name: body.name || 'Lữ Khách',
      scenarioCode: String(body.scenarioCode || '184'),
      seed,
      gender: body.gender || 'male'
    });
    if (engine.state?.meta) engine.state.meta.locale = locale;
    await saveEngine(store, campaignId, engine, { cookieState, prevRev: 0 });
    return jsonResponse(localizeHud(engine.getHudState(), locale));
  })
  .post('/api/saves/close', async ({ store, cookieState }) => {
    if (store.usesCookieActive) cookieState.nextActive = null;
    else await store.setActiveId(null);
    return jsonResponse(emptyHud());
  })
  .post('/api/saves/:id/open', async ({ params, store, cookieState, locale }) => {
    const id = params.id;
    const raw = await store.getRaw(id);
    if (!raw) throw new SimError('save.not_found', `Không tìm thấy bản lưu '${id}'.`);
    const engine = typeof raw.text === 'string' ? SimEngine.fromJson(raw.text) : SimEngine.fromSnapshot(raw.text);
    if (store.usesCookieActive) {
      // Opening only moves the cookie pointer: no KV write.
      cookieState.nextActive = formatActiveCookie(id, raw.metadata?.rev ?? 1);
    } else {
      await saveEngine(store, id, engine);
    }
    return jsonResponse(localizeHud(engine.getHudState(), locale));
  })
  .post('/api/saves/:id/duplicate', async ({ params, store }) => {
    const id = params.id;
    const raw = await store.getRaw(id);
    const copy = raw ? JSON.parse(raw.text) : null;
    if (!copy || typeof copy !== 'object') throw new SimError('save.not_found', `Không tìm thấy bản lưu '${id}'.`);
    const copyId = randomId(16);
    copy.meta.campaignId = copyId;
    copy.meta.name = `${copy.meta.name} (Bản sao)`;
    copy.meta.lastPlayedUtc = new Date().toISOString();
    const meta = snapshotMeta(copyId, copy);
    await store.put(copyId, copy, meta);
    return jsonResponse({
      campaignId: copyId,
      name: meta.name,
      gameDate: meta.gameDate,
      lastPlayedUtc: meta.lastPlayedUtc,
      isActive: false,
      modules: meta.modules
    });
  })
  .delete('/api/saves/:id', async ({ params, store, cookieState }) => {
    await store.delete(params.id);
    if (store.usesCookieActive && cookieState.active?.id === params.id) cookieState.nextActive = null;
    return jsonResponse({ ok: true });
  })
  .get('/api/state', async ({ store, cookieState, locale }) => {
    const active = await loadActiveEngine(store, cookieState);
    return jsonResponse(active ? localizeHud(active.engine.getHudState(), locale) : emptyHud());
  })
  .get('/api/world-atlas', async ({ request, locale }) => withEtag(
    request,
    localizeAtlas(getStaticWorldAtlas(), locale),
    { headers: { Vary: 'X-SimT-Locale' }, cacheControl: 'public, max-age=3600' }
  ))
  .get('/api/map', async ({ url, store, cookieState, locale }) => {
    const { engine } = await requireActiveEngine(store, cookieState);
    const recommendation = url.searchParams.get('recommendation');
    const compact = url.searchParams.get('compact') === '1';
    const quotesKey = url.searchParams.get('quotesKey') || null;
    return jsonResponse(localizeMapScene(engine.getMapScene(recommendation, compact ? { compact: true, quotesKey } : {}), locale));
  })
  .post('/api/screens/:screenId/preview', async ({ request, params, store, cookieState, locale }) => {
    const body = await readObjectBody(request);
    const { engine } = await requireActiveEngine(store, cookieState);
    const preview = engine.previewCommand(params.screenId, body.commandId, Number(body.quantity ?? 1));
    return jsonResponse({ ok: true, preview: localizeText(preview, locale) });
  })
  .get('/api/screens/:screenId', async ({ params, store, cookieState, locale }) => {
    const { engine } = await requireActiveEngine(store, cookieState);
    return jsonResponse(localizeScreen(engine.getScreen(params.screenId), locale));
  })
  .post('/api/commands', async ({ request, store, cookieState, locale }) => {
    const body = validateBody(commandSchema, await readObjectBody(request));
    const active = await requireActiveEngine(store, cookieState);
    const result = active.engine.executeCommand(body.screenId, body.commandId, body.quantity ?? null, {
      includeMap: body.includeMap !== false,
      mapMode: body.mapMode || null,
      quotesKey: body.quotesKey || null
    });
    if (result.ok) {
      await saveActive(store, active, cookieState);
    }
    return jsonResponse(localizeCommandResult(result, locale));
  })
  .post('/api/advance', async ({ request, store, cookieState, locale }) => {
    const body = validateBody(advanceSchema, await readObjectBody(request));
    const active = await requireActiveEngine(store, cookieState);
    const result = active.engine.advanceDays(Number(body.days ?? 1), {
      includeMap: body.includeMap !== false,
      activeScreenId: body.activeScreenId || null,
      mapMode: body.mapMode || null,
      quotesKey: body.quotesKey || null
    });
    await saveActive(store, active, cookieState);
    return jsonResponse(localizeCommandResult(result, locale));
  })
  .post('/api/rest', async ({ request, store, cookieState, locale }) => {
    const raw = await readObjectBody(request);
    const body = raw && typeof raw === 'object' ? raw : {};
    const active = await requireActiveEngine(store, cookieState);
    const result = active.engine.rest({
      includeMap: body.includeMap !== false,
      activeScreenId: typeof body.activeScreenId === 'string' && body.activeScreenId ? body.activeScreenId : null,
      mapMode: typeof body.mapMode === 'string' ? body.mapMode : null,
      quotesKey: typeof body.quotesKey === 'string' ? body.quotesKey : null
    });
    await saveActive(store, active, cookieState);
    return jsonResponse(localizeCommandResult(result, locale));
  })
  .post('/api/stroll', async ({ request, store, cookieState, locale }) => {
    const raw = await readObjectBody(request);
    const body = raw && typeof raw === 'object' ? raw : {};
    const active = await requireActiveEngine(store, cookieState);
    const outcome = active.engine.stroll({
      includeMap: body.includeMap !== false,
      mapMode: typeof body.mapMode === 'string' ? body.mapMode : null,
      quotesKey: typeof body.quotesKey === 'string' ? body.quotesKey : null
    });
    await saveActive(store, active, cookieState);
    return jsonResponse(localizeCommandResult(outcome, locale));
  })
  .post('/api/stroll/choice', async ({ request, store, cookieState, locale }) => {
    const body = validateBody(strollChoiceSchema, await readObjectBody(request));
    const active = await requireActiveEngine(store, cookieState);
    const outcome = active.engine.resolveStrollChoice(body.choiceKey, body.param ?? null, {
      includeMap: body.includeMap !== false,
      mapMode: body.mapMode || null,
      quotesKey: body.quotesKey || null
    });
    await saveActive(store, active, cookieState);
    return jsonResponse(localizeCommandResult(outcome, locale));
  });

export default {
  async fetch(request, env = {}, ctx = null) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      const { clientId, setCookie } = resolveClient(request);
      const locale = requestLocale(request, url);
      const store = createSaveStore(env, clientId);
      // `nextActive`: undefined = leave the cookie alone, null = clear it, string = set it.
      const cookieState = { active: parseActiveCookie(request.headers.get('Cookie')), nextActive: undefined };
      let response;
      let rateHeaders = null;
      try {
        const match = apiRouter.match(request.method, url.pathname);
        if (!match) {
          response = errorResponse('not_found', `Không tìm thấy API '${url.pathname}'.`, 404);
        } else {
          const handle = () => match.handler({ request, url, env, store, cookieState, locale, params: match.params });
          if (request.method === 'GET' || request.method === 'HEAD') {
            response = await handle();
          } else {
            const limit = await writeLimiter.check(clientId);
            rateHeaders = rateLimitHeaders(limit);
            if (!limit.allowed) {
              response = errorResponse('rate_limited', localizeText('Thao tác quá nhanh, vui lòng thử lại sau.', locale), 429);
            } else {
              const pending = runExclusive(clientId, handle);
              // Finish the save and release the lock even if the client disconnects.
              ctx?.waitUntil?.(pending.catch(() => {}));
              response = await pending;
            }
          }
        }
      } catch (err) {
        if (err instanceof HttpError) {
          response = errorResponse(err.code, err.message, err.status);
        } else if (err instanceof SimError || (err && typeof err.code === 'string')) {
          response = errorResponse(
            err.code || 'sim_error',
            localizeText(err.message || 'Lỗi xử lý.', locale),
            err.code === 'save.not_found' ? 404 : 400
          );
        } else {
          response = errorResponse('internal_error', localizeText(err?.message || 'Lỗi nội bộ Worker.', locale), 500);
        }
      }

      if (rateHeaders) {
        response = withHeaders(response, rateHeaders);
      }
      if (setCookie) {
        response = withHeaders(
          response,
          {
            'Set-Cookie': serializeCookie(CLIENT_COOKIE, clientId, {
              path: '/',
              httpOnly: true,
              sameSite: 'Lax',
              maxAge: COOKIE_MAX_AGE
            })
          },
          { append: true }
        );
      }
      if (cookieState.nextActive !== undefined) {
        const clear = cookieState.nextActive === null;
        response = withHeaders(
          response,
          {
            'Set-Cookie': serializeCookie(ACTIVE_COOKIE, clear ? '' : cookieState.nextActive, {
              path: '/',
              httpOnly: true,
              sameSite: 'Lax',
              maxAge: clear ? 0 : COOKIE_MAX_AGE
            })
          },
          { append: true }
        );
      }
      return response;
    }

    if (env?.ASSETS && typeof env.ASSETS.fetch === 'function') {
      const assetRes = await env.ASSETS.fetch(request);
      if (assetRes.status !== 404) return assetRes;
      if (request.method === 'GET' && !url.pathname.includes('.')) {
        return env.ASSETS.fetch(new Request(new URL('/index.html', url.origin), request));
      }
      return assetRes;
    }

    return new Response('SimT Worker static assets binding (ASSETS) is not configured.', { status: 404 });
  }
};
