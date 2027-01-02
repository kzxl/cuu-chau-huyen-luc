/**
 * Zero-dependency DTO localization layer for `en` and `zh`.
 * When `locale === 'vi'`, every function returns its input untouched with O(1) cost.
 * Non-mutating: cloned DTOs are returned for `en`/`zh` so cached engine objects stay pure.
 */
import { LruTtlCache } from '@kzxl/zerojs/collections';
import { getCatalog, getLocale, normalizeLocale, translateNavLabel } from './i18n.js';
import { EXACT_PHRASES as EN_EXACT, PATTERNS as EN_PATTERNS, TERMS as EN_TERMS } from '../locales/en/dto-phrases.js';
import { EXACT_PHRASES as ZH_EXACT, PATTERNS as ZH_PATTERNS, TERMS as ZH_TERMS } from '../locales/zh/dto-phrases.js';

const PACKS = {
  en: { exact: EN_EXACT, patterns: EN_PATTERNS, terms: EN_TERMS },
  zh: { exact: ZH_EXACT, patterns: ZH_PATTERNS, terms: ZH_TERMS },
};

const CATALOG_GROUPS = [
  'items', 'recipes', 'realms', 'elements', 'slots', 'legendTiers', 'qualityTiers',
  'guilds', 'daoPaths', 'factions', 'cities', 'continents', 'mysticRealms', 'wonders',
  'reputations', 'rarities', 'categories', 'seasons', 'subStages',
];

const indexCache = new Map();
const MAX_TEXT_CACHE = 4096;
const textCache = new LruTtlCache({ maxSize: MAX_TEXT_CACHE });

function normKey(text) {
  return String(text ?? '').normalize('NFC').trim();
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildLocaleIndex(loc) {
  if (indexCache.has(loc)) return indexCache.get(loc);
  const pack = PACKS[loc];
  const exactMap = new Map();
  const lowerMap = new Map();

  const register = (viText, locText) => {
    const k = normKey(viText);
    if (!k || !locText || k === locText) return;
    if (!exactMap.has(k)) exactMap.set(k, locText);
    const lk = k.toLowerCase();
    if (!lowerMap.has(lk)) lowerMap.set(lk, locText);
  };

  // Reverse-index catalog entries from vi -> loc
  const viCat = getCatalog('vi');
  const locCat = getCatalog(loc);
  const entityPairs = [];
  for (const group of CATALOG_GROUPS) {
    const viGroup = viCat?.[group];
    const locGroup = locCat?.[group];
    if (!viGroup || !locGroup) continue;
    for (const [id, viEntry] of Object.entries(viGroup)) {
      const locEntry = locGroup[id];
      if (!viEntry?.name || !locEntry?.name) continue;
      register(viEntry.name, locEntry.name);
      if (viEntry.region && locEntry.region) register(viEntry.region, locEntry.region);
      if (viEntry.title && locEntry.title) register(viEntry.title, locEntry.title);
      if (viEntry.role && locEntry.role) register(viEntry.role, locEntry.role);
      if (viEntry.name.length >= 4) entityPairs.push([viEntry.name, locEntry.name]);
    }
  }

  for (const [viText, locText] of Object.entries(pack?.exact || {})) {
    register(viText, locText);
  }

  // Build longest-first term list for prose fallback (domain terms + major catalog nouns)
  const termPairs = [...(pack?.terms || [])];
  const seenLower = new Set(termPairs.map(([src]) => src.toLowerCase()));
  for (const [src, dst] of entityPairs) {
    const ls = src.toLowerCase();
    if (seenLower.has(ls)) continue;
    seenLower.add(ls);
    termPairs.push([src, dst]);
  }
  termPairs.sort((a, b) => b[0].length - a[0].length);
  const termMap = new Map(termPairs.map(([src, dst]) => [src.toLowerCase(), dst]));
  const termRegex = termPairs.length > 0
    ? new RegExp(`(?<![\\p{L}\\p{N}])(${termPairs.map(([s]) => escapeRegExp(s)).join('|')})(?![\\p{L}\\p{N}])`, 'giu')
    : null;

  const built = { exactMap, lowerMap, patterns: pack?.patterns || [], termMap, termRegex };
  indexCache.set(loc, built);
  return built;
}

function translateSingle(raw, loc, idx) {
  const trimmed = normKey(raw);
  if (!trimmed) return raw;
  const exact = idx.exactMap.get(trimmed) ?? idx.lowerMap.get(trimmed.toLowerCase());
  if (exact) return exact;

  const recurse = (sub) => localizeText(sub, loc);
  for (const [re, replacer] of idx.patterns) {
    const match = trimmed.match(re);
    if (match) return replacer(...match, recurse);
  }

  // Split composite lines joined by ' · ' or ' — '
  for (const sep of [' · ', ' — ']) {
    if (trimmed.includes(sep)) {
      const parts = trimmed.split(sep);
      if (parts.length > 1) {
        return parts.map((p) => localizeText(p, loc)).join(sep);
      }
    }
  }

  if (idx.termRegex) {
    const replaced = trimmed.replace(idx.termRegex, (m) => idx.termMap.get(m.toLowerCase()) ?? m);
    if (replaced !== trimmed) return replaced;
  }
  return raw;
}

export function localizeText(text, locale = getLocale()) {
  const loc = normalizeLocale(locale);
  if (loc === 'vi' || typeof text !== 'string' || !text) return text;
  const cacheKey = `${loc}\0${text}`;
  const cached = textCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const idx = buildLocaleIndex(loc);
  const out = translateSingle(text, loc, idx);
  textCache.set(cacheKey, out);
  return out;
}

function mapFields(obj, fields, loc) {
  if (!obj || typeof obj !== 'object') return obj;
  let copy = null;
  for (const field of fields) {
    const val = obj[field];
    if (typeof val === 'string' && val) {
      const next = localizeText(val, loc);
      if (next !== val) {
        if (!copy) copy = { ...obj };
        copy[field] = next;
      }
    } else if (Array.isArray(val) && val.every((x) => typeof x === 'string')) {
      const next = val.map((x) => localizeText(x, loc));
      if (next.some((x, i) => x !== val[i])) {
        if (!copy) copy = { ...obj };
        copy[field] = next;
      }
    }
  }
  return copy ?? obj;
}

export function localizeSaveSummaries(saves, locale = getLocale()) {
  const loc = normalizeLocale(locale);
  if (loc === 'vi' || !Array.isArray(saves)) return saves;
  return saves.map((s) => mapFields(s, ['realmNameVi', 'startCityNameVi'], loc));
}

export function localizeHud(hud, locale = getLocale()) {
  const loc = normalizeLocale(locale);
  if (loc === 'vi' || !hud || typeof hud !== 'object') return hud;
  const out = { ...hud };
  for (const key of ['currentCityName', 'wildSiteNameVi', 'regionName', 'seasonLabel', 'eraTitle', 'reputationTitle', 'honorificVi', 'dateLong']) {
    if (typeof out[key] === 'string' && out[key]) out[key] = localizeText(out[key], loc);
  }
  if (out.cultivation) {
    out.cultivation = mapFields(out.cultivation, ['realmNameVi', 'subStageNameVi', 'daoPathNameVi'], loc);
  }
  if (out.starterGuide) {
    out.starterGuide = mapFields(out.starterGuide, ['hintVi'], loc);
  }
  if (out.tornHud && typeof out.tornHud === 'object') {
    const torn = { ...out.tornHud };
    if (Array.isArray(torn.statusBadges)) {
      torn.statusBadges = torn.statusBadges.map((b) => mapFields(b, ['labelVi', 'tipVi'], loc));
    }
    if (torn.activeMission && typeof torn.activeMission === 'object') {
      torn.activeMission = mapFields(torn.activeMission, ['labelVi'], loc);
    }
    out.tornHud = torn;
  }
  if (Array.isArray(out.alerts)) {
    out.alerts = out.alerts.map((a) => mapFields(a, ['message'], loc));
  }
  if (Array.isArray(out.worldFeed)) {
    out.worldFeed = out.worldFeed.map((f) => mapFields(f, ['titleVi', 'bodyVi'], loc));
  }
  if (Array.isArray(out.navGroups)) {
    out.navGroups = out.navGroups.map((g) => ({
      ...g,
      title: translateNavLabel(g.id, g.title, loc),
      subtitle: localizeText(g.subtitle, loc),
      screens: Array.isArray(g.screens)
        ? g.screens.map((s) => ({
          ...s,
          title: translateNavLabel(s.id, s.title, loc),
          subtitle: localizeText(s.subtitle, loc),
        }))
        : g.screens,
    }));
  }
  return out;
}

export function localizeAtlas(atlas, locale = getLocale()) {
  const loc = normalizeLocale(locale);
  if (loc === 'vi' || !atlas || typeof atlas !== 'object') return atlas;
  const cat = getCatalog(loc);
  const out = { ...atlas };
  if (Array.isArray(atlas.cities)) {
    out.cities = atlas.cities.map((c) => {
      const entry = cat?.cities?.[c.id];
      const next = mapFields(c, ['nameVi', 'regionVi', 'tierVi', 'wonderVi', 'primarySpecialtyVi', 'secondarySpecialtyVi', 'resourceNamesVi', 'biomeVi', 'climateVi', 'topographyVi', 'landmarksVi'], loc);
      return entry
        ? { ...next, nameVi: entry.name || next.nameVi, regionVi: entry.region || next.regionVi }
        : next;
    });
  }
  if (Array.isArray(atlas.realms)) {
    out.realms = atlas.realms.map((r) => {
      const entry = r.code ? cat?.mysticRealms?.[r.code] : null;
      const next = mapFields(r, ['nameVi', 'regionVi', 'descVi'], loc);
      return entry ? { ...next, nameVi: entry.name || next.nameVi } : next;
    });
  }
  return out;
}

export function localizeMapScene(scene, locale = getLocale()) {
  const loc = normalizeLocale(locale);
  if (loc === 'vi' || !scene || typeof scene !== 'object') return scene;
  const cat = getCatalog(loc);
  const out = { ...scene };

  if (Array.isArray(scene.cities)) {
    out.cities = scene.cities.map((c) => {
      const entry = cat?.cities?.[c.id];
      let next = mapFields(c, [
        'nameVi', 'regionVi', 'factionNameVi', 'tierVi', 'wonderVi',
        'primarySpecialtyVi', 'secondarySpecialtyVi', 'resourceNamesVi',
        'biomeVi', 'climateVi', 'topographyVi', 'bestTradeHintVi',
        'marketShockVi', 'storedItemsSummaryVi', 'landmarksVi',
      ], loc);
      if (entry) {
        next = { ...next, nameVi: entry.name || next.nameVi, regionVi: entry.region || next.regionVi };
      }
      if (Array.isArray(next.quotes)) {
        next = { ...next, quotes: next.quotes.map((q) => mapFields(q, ['nameVi', 'noteVi', 'blockedReasonVi'], loc)) };
      }
      if (next.governor) {
        next = { ...next, governor: mapFields(next.governor, ['titleVi', 'aliasVi'], loc) };
      }
      return next;
    });
  }
  if (Array.isArray(scene.routes)) {
    out.routes = scene.routes.map((r) => mapFields(r, ['blockedReasonVi'], loc));
  }
  if (Array.isArray(scene.gates)) {
    out.gates = scene.gates.map((g) => mapFields(g, ['titleVi', 'rankVi', 'anchorCityNameVi'], loc));
  }
  if (Array.isArray(scene.wildLairs)) {
    out.wildLairs = scene.wildLairs.map((l) => mapFields(l, ['nameVi', 'biomeNameVi'], loc));
  }
  if (Array.isArray(scene.places)) {
    out.places = scene.places.map((p) => mapFields(p, ['nameVi', 'keeperVi'], loc));
  }
  if (Array.isArray(scene.travellers)) {
    out.travellers = scene.travellers.map((t) => mapFields(t, ['purposeVi', 'labelVi'], loc));
  }
  if (scene.dangerNotes && typeof scene.dangerNotes === 'object') {
    out.dangerNotes = Object.fromEntries(
      Object.entries(scene.dangerNotes).map(([k, v]) => [k, mapFields(v, ['textVi'], loc)])
    );
  }
  if (scene.mystic && typeof scene.mystic === 'object') {
    const mystic = { ...scene.mystic };
    if (Array.isArray(mystic.realms)) {
      mystic.realms = mystic.realms.map((r) => {
        const entry = r.code ? cat?.mysticRealms?.[r.code] : null;
        const next = mapFields(r, ['nameVi', 'regionVi', 'celestialBoostVi', 'descVi'], loc);
        return entry ? { ...next, nameVi: entry.name || next.nameVi } : next;
      });
    }
    if (mystic.celestial) {
      mystic.celestial = mapFields(mystic.celestial, ['nameVi', 'summaryVi'], loc);
    }
    if (mystic.cultivation) {
      mystic.cultivation = mapFields(mystic.cultivation, ['realmNameVi', 'subStageNameVi'], loc);
    }
    out.mystic = mystic;
  }
  if (scene.signals && typeof scene.signals === 'object') {
    const sig = { ...scene.signals };
    if (sig.calamity) sig.calamity = mapFields(sig.calamity, ['titleVi'], loc);
    if (sig.tournament) sig.tournament = mapFields(sig.tournament, ['titleVi'], loc);
    if (sig.abode) sig.abode = mapFields(sig.abode, ['nameVi'], loc);
    if (Array.isArray(sig.letters)) sig.letters = sig.letters.map((x) => mapFields(x, ['titleVi'], loc));
    if (Array.isArray(sig.hunts)) sig.hunts = sig.hunts.map((x) => mapFields(x, ['titleVi'], loc));
    if (Array.isArray(sig.jobs)) sig.jobs = sig.jobs.map((x) => mapFields(x, ['titleVi'], loc));
    if (Array.isArray(sig.leads)) sig.leads = sig.leads.map((x) => mapFields(x, ['titleVi'], loc));
    if (Array.isArray(sig.questClues)) sig.questClues = sig.questClues.map((x) => mapFields(x, ['label'], loc));
    out.signals = sig;
  }
  return out;
}

function localizeCommand(cmd, loc) {
  if (!cmd || typeof cmd !== 'object') return cmd;
  return mapFields(cmd, ['label', 'cost', 'hint', 'group', 'disabledReason', 'previewHint'], loc);
}

function localizeRow(row, loc) {
  if (!row || typeof row !== 'object') return row;
  let next = mapFields(row, ['title', 'subtitle', 'text', 'note', 'name', 'rarityLabel', 'gradeNameVi', 'categoryLabelVi', 'effect', 'label'], loc);
  if (Array.isArray(next.cells)) {
    next = { ...next, cells: next.cells.map((c) => (typeof c === 'string' ? localizeText(c, loc) : c)) };
  }
  if (Array.isArray(next.details)) {
    next = { ...next, details: next.details.map((d) => mapFields(d, ['label', 'value', 'title'], loc)) };
  }
  if (next.flag && typeof next.flag === 'object') {
    next = { ...next, flag: mapFields(next.flag, ['text'], loc) };
  }
  if (Array.isArray(next.commands)) {
    next = { ...next, commands: next.commands.map((c) => localizeCommand(c, loc)) };
  }
  if (Array.isArray(next.materials)) {
    next = { ...next, materials: next.materials.map((m) => (typeof m === 'string' ? localizeText(m, loc) : mapFields(m, ['name', 'label'], loc))) };
  }
  if (Array.isArray(next.costs)) {
    next = { ...next, costs: next.costs.map((m) => (typeof m === 'string' ? localizeText(m, loc) : mapFields(m, ['name', 'label'], loc))) };
  }
  return next;
}

function localizeSection(sec, loc) {
  if (!sec || typeof sec !== 'object') return sec;
  let next = mapFields(sec, ['heading', 'subtitle', 'emptyText', 'note', 'columns'], loc);
  if (Array.isArray(next.groups)) {
    next = { ...next, groups: next.groups.map((g) => mapFields(g, ['label', 'note'], loc)) };
  }
  if (Array.isArray(next.rows)) {
    next = { ...next, rows: next.rows.map((r) => localizeRow(r, loc)) };
  }
  if (Array.isArray(next.commands)) {
    next = { ...next, commands: next.commands.map((c) => localizeCommand(c, loc)) };
  }
  return next;
}

export function localizeScreen(screen, locale = getLocale()) {
  const loc = normalizeLocale(locale);
  if (loc === 'vi' || !screen || typeof screen !== 'object') return screen;
  const out = { ...screen };
  out.title = translateNavLabel(screen.screenId, screen.title, loc);
  if (typeof out.statusLine === 'string' && out.statusLine) out.statusLine = localizeText(out.statusLine, loc);
  if (Array.isArray(out.statusTip)) out.statusTip = out.statusTip.map((s) => localizeText(s, loc));
  if (typeof out.recommendation === 'string' && out.recommendation) out.recommendation = localizeText(out.recommendation, loc);
  if (Array.isArray(out.adviceNotes)) out.adviceNotes = out.adviceNotes.map((s) => (typeof s === 'string' ? localizeText(s, loc) : s));
  if (out.vendor && typeof out.vendor === 'object') {
    out.vendor = mapFields(out.vendor, ['titleVi', 'quoteVi'], loc);
  }
  if (out.bazaarMeta && typeof out.bazaarMeta === 'object') {
    const meta = mapFields(out.bazaarMeta, ['cityNameVi', 'policyLabelVi', 'shockReasonVi'], loc);
    if (Array.isArray(meta.quickLinks)) {
      out.bazaarMeta = {
        ...meta,
        quickLinks: meta.quickLinks.map((link) => mapFields(link, ['labelVi', 'label', 'title'], loc)),
      };
    } else {
      out.bazaarMeta = meta;
    }
  }
  if (Array.isArray(out.alerts)) out.alerts = out.alerts.map((a) => mapFields(a, ['message'], loc));
  if (Array.isArray(out.filterChips)) out.filterChips = out.filterChips.map((c) => mapFields(c, ['label'], loc));
  if (Array.isArray(out.metrics)) out.metrics = out.metrics.map((m) => mapFields(m, ['label', 'value', 'hint'], loc));
  if (Array.isArray(out.commands)) out.commands = out.commands.map((c) => localizeCommand(c, loc));
  if (Array.isArray(out.sections)) out.sections = out.sections.map((s) => localizeSection(s, loc));
  return out;
}

export function localizeCommandResult(res, locale = getLocale()) {
  const loc = normalizeLocale(locale);
  if (loc === 'vi' || !res || typeof res !== 'object') return res;
  const out = { ...res };
  if (typeof out.message === 'string' && out.message) out.message = localizeText(out.message, loc);
  if (typeof out.rewardVi === 'string' && out.rewardVi) out.rewardVi = localizeText(out.rewardVi, loc);
  if (typeof out.preview === 'string' && out.preview) out.preview = localizeText(out.preview, loc);
  if (out.state) out.state = localizeHud(out.state, loc);
  if (out.map) out.map = localizeMapScene(out.map, loc);
  if (out.screen) out.screen = localizeScreen(out.screen, loc);
  if (out.session) out.session = mapFields(out.session, ['titleVi', 'subtitleVi', 'narrativeVi'], loc);
  if (out.completedSession) out.completedSession = mapFields(out.completedSession, ['titleVi', 'subtitleVi', 'verdictVi'], loc);
  if (out.place) {
    out.place = {
      ...mapFields(out.place, ['nameVi', 'cityVi', 'sceneVi'], loc),
      ...(Array.isArray(out.place.choices) ? { choices: out.place.choices.map((c) => mapFields(c, ['label', 'effectVi', 'blockedVi'], loc)) } : {}),
    };
  }
  if (out.jobs) {
    out.jobs = {
      ...mapFields(out.jobs, ['cityVi'], loc),
      ...(Array.isArray(out.jobs.active) ? { active: out.jobs.active.map((j) => mapFields(j, ['headVi', 'noteVi', 'riskVi', 'doLabel'], loc)) } : {}),
      ...(Array.isArray(out.jobs.offers) ? { offers: out.jobs.offers.map((j) => mapFields(j, ['headVi', 'lineVi', 'noteVi', 'riskVi', 'blockedVi'], loc)) } : {}),
    };
  }
  return out;
}
