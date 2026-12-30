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
  withHeaders
} from '@kzxl/zerojs/http';
import { safeParse, v } from '@kzxl/zerojs/validate';
import { formatDateShort } from './core/clock.js';
import { CULTIVATION_TIERS } from './core/world-data.js';
import { SimError } from './core/state.js';
import { SimEngine, getScenariosDto, getStaticWorldAtlas } from './modules/engine.js';
import { runExclusive } from './client-lock.js';
import { createSaveStore } from './storage.js';

const CLIENT_COOKIE = 'simt_cid';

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

function snapshotMeta(snapshot) {
  const dateText = formatDateShort(snapshot.clock);
  const tierIdx = snapshot.cultivation?.realmTier ?? 0;
  const tier = CULTIVATION_TIERS.find((t) => t.tier === tierIdx) ?? CULTIVATION_TIERS[0];
  return {
    name: snapshot.meta.name,
    gender: snapshot.player?.gender || snapshot.meta?.gender || 'male',
    startCityNameVi: snapshot.meta?.startCityNameVi || '',
    realmNameVi: tier?.nameVi || 'Phàm Nhân',
    generation: snapshot.cultivation?.generation || 1,
    liquidCash: snapshot.ledger?.liquid || 0,
    gameDate: dateText,
    lastPlayedUtc: snapshot.meta.lastPlayedUtc || new Date().toISOString(),
    modules: ['pure-js-xuanhuan']
  };
}

async function loadActiveEngine(store) {
  const activeId = await store.getActiveId();
  if (!activeId) return null;
  const snapshot = await store.get(activeId);
  // Reads run outside the client lock, so a missing save is reported, not repaired here.
  if (!snapshot) return null;
  return { activeId, engine: SimEngine.fromSnapshot(snapshot) };
}

async function requireActiveEngine(store) {
  const active = await loadActiveEngine(store);
  if (!active) {
    throw new SimError('save.none_open', 'Chưa mở bản lưu nào. Vui lòng chọn hoặc tạo nhân vật trước.');
  }
  return active;
}

async function saveEngine(store, campaignId, engine) {
  if (engine.state?.meta) {
    engine.state.meta.lastPlayedUtc = new Date().toISOString();
  }
  await store.put(campaignId, engine.toJson(), snapshotMeta(engine.state), { setActive: true });
}

async function listSavesDto(store) {
  const { activeId, items } = await store.readIndex();
  // The index is written at most once a minute during play; the saves hold the current values.
  const current = await Promise.all(items.map(async (item) => {
    const snapshot = await store.get(item.campaignId);
    return snapshot ? { ...item, ...snapshotMeta(snapshot) } : item;
  }));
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

const apiRouter = createRouter()
  .get('/api/health', async ({ store }) => jsonResponse({
    ok: true,
    product: 'SimT.Worker.JS',
    runtime: 'cloudflare-workers-es2022',
    storage: store.mode,
    modulesReady: true
  }))
  .get('/api/scenarios', async () => jsonResponse(getScenariosDto()))
  .get('/api/saves', async ({ store }) => jsonResponse(await listSavesDto(store)))
  .post('/api/saves', async ({ request, store }) => {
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
    await saveEngine(store, campaignId, engine);
    return jsonResponse(engine.getHudState());
  })
  .post('/api/saves/close', async ({ store }) => {
    await store.setActiveId(null);
    return jsonResponse(emptyHud());
  })
  .post('/api/saves/:id/open', async ({ params, store }) => {
    const id = params.id;
    const snapshot = await store.get(id);
    if (!snapshot) throw new SimError('save.not_found', `Không tìm thấy bản lưu '${id}'.`);
    const engine = SimEngine.fromSnapshot(snapshot);
    await saveEngine(store, id, engine);
    return jsonResponse(engine.getHudState());
  })
  .post('/api/saves/:id/duplicate', async ({ params, store }) => {
    const id = params.id;
    const snapshot = await store.get(id);
    if (!snapshot) throw new SimError('save.not_found', `Không tìm thấy bản lưu '${id}'.`);
    const copyId = randomId(16);
    const copy = JSON.parse(JSON.stringify(snapshot));
    copy.meta.campaignId = copyId;
    copy.meta.name = `${copy.meta.name} (Bản sao)`;
    copy.meta.lastPlayedUtc = new Date().toISOString();
    const meta = snapshotMeta(copy);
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
  .delete('/api/saves/:id', async ({ params, store }) => {
    await store.delete(params.id);
    return jsonResponse({ ok: true });
  })
  .get('/api/state', async ({ store }) => {
    const active = await loadActiveEngine(store);
    return jsonResponse(active ? active.engine.getHudState() : emptyHud());
  })
  .get('/api/world-atlas', async () => jsonResponse(getStaticWorldAtlas(), { cacheControl: 'public, max-age=3600' }))
  .get('/api/map', async ({ url, store }) => {
    const { engine } = await requireActiveEngine(store);
    const recommendation = url.searchParams.get('recommendation');
    const compact = url.searchParams.get('compact') === '1';
    const quotesKey = url.searchParams.get('quotesKey') || null;
    return jsonResponse(engine.getMapScene(recommendation, compact ? { compact: true, quotesKey } : {}));
  })
  .post('/api/screens/:screenId/preview', async ({ request, params, store }) => {
    const body = await readObjectBody(request);
    const { engine } = await requireActiveEngine(store);
    const preview = engine.previewCommand(params.screenId, body.commandId, Number(body.quantity ?? 1));
    return jsonResponse({ ok: true, preview });
  })
  .get('/api/screens/:screenId', async ({ params, store }) => {
    const { engine } = await requireActiveEngine(store);
    return jsonResponse(engine.getScreen(params.screenId));
  })
  .post('/api/commands', async ({ request, store }) => {
    const body = validateBody(commandSchema, await readObjectBody(request));
    const { activeId, engine } = await requireActiveEngine(store);
    const result = engine.executeCommand(body.screenId, body.commandId, body.quantity ?? null, {
      includeMap: body.includeMap !== false,
      mapMode: body.mapMode || null,
      quotesKey: body.quotesKey || null
    });
    if (result.ok) {
      await saveEngine(store, activeId, engine);
    }
    return jsonResponse(result);
  })
  .post('/api/advance', async ({ request, store }) => {
    const body = validateBody(advanceSchema, await readObjectBody(request));
    const { activeId, engine } = await requireActiveEngine(store);
    const result = engine.advanceDays(Number(body.days ?? 1), {
      includeMap: body.includeMap !== false,
      activeScreenId: body.activeScreenId || null,
      mapMode: body.mapMode || null,
      quotesKey: body.quotesKey || null
    });
    await saveEngine(store, activeId, engine);
    return jsonResponse(result);
  })
  .post('/api/rest', async ({ request, store }) => {
    const raw = await readObjectBody(request);
    const body = raw && typeof raw === 'object' ? raw : {};
    const { activeId, engine } = await requireActiveEngine(store);
    const result = engine.rest({
      includeMap: body.includeMap !== false,
      activeScreenId: typeof body.activeScreenId === 'string' && body.activeScreenId ? body.activeScreenId : null,
      mapMode: typeof body.mapMode === 'string' ? body.mapMode : null,
      quotesKey: typeof body.quotesKey === 'string' ? body.quotesKey : null
    });
    await saveEngine(store, activeId, engine);
    return jsonResponse(result);
  })
  .post('/api/stroll', async ({ request, store }) => {
    const raw = await readObjectBody(request);
    const body = raw && typeof raw === 'object' ? raw : {};
    const { activeId, engine } = await requireActiveEngine(store);
    const outcome = engine.stroll({
      includeMap: body.includeMap !== false,
      mapMode: typeof body.mapMode === 'string' ? body.mapMode : null,
      quotesKey: typeof body.quotesKey === 'string' ? body.quotesKey : null
    });
    await saveEngine(store, activeId, engine);
    return jsonResponse(outcome);
  })
  .post('/api/stroll/choice', async ({ request, store }) => {
    const body = validateBody(strollChoiceSchema, await readObjectBody(request));
    const { activeId, engine } = await requireActiveEngine(store);
    const outcome = engine.resolveStrollChoice(body.choiceKey, body.param ?? null, {
      includeMap: body.includeMap !== false,
      mapMode: body.mapMode || null,
      quotesKey: body.quotesKey || null
    });
    await saveEngine(store, activeId, engine);
    return jsonResponse(outcome);
  });

export default {
  async fetch(request, env = {}, ctx = null) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      const { clientId, setCookie } = resolveClient(request);
      const store = createSaveStore(env, clientId);
      let response;
      try {
        const match = apiRouter.match(request.method, url.pathname);
        if (!match) {
          response = errorResponse('not_found', `Không tìm thấy API '${url.pathname}'.`, 404);
        } else {
          const handle = () => match.handler({ request, url, env, store, params: match.params });
          if (request.method === 'GET') {
            response = await handle();
          } else {
            const pending = runExclusive(clientId, handle);
            // Finish the save and release the lock even if the client disconnects.
            ctx?.waitUntil?.(pending.catch(() => {}));
            response = await pending;
          }
        }
      } catch (err) {
        if (err instanceof HttpError) {
          response = errorResponse(err.code, err.message, err.status);
        } else if (err instanceof SimError || (err && typeof err.code === 'string')) {
          response = errorResponse(
            err.code || 'sim_error',
            err.message || 'Lỗi xử lý.',
            err.code === 'save.not_found' ? 404 : 400
          );
        } else {
          response = errorResponse('internal_error', err?.message || 'Lỗi nội bộ Worker.', 500);
        }
      }

      if (setCookie) {
        return withHeaders(
          response,
          {
            'Set-Cookie': serializeCookie(CLIENT_COOKIE, clientId, {
              path: '/',
              httpOnly: true,
              sameSite: 'Lax',
              maxAge: 2592000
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
