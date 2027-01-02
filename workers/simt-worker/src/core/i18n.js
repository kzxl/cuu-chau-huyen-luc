import { MESSAGES as vi } from '../locales/vi/messages.js';
import { MESSAGES as en } from '../locales/en/messages.js';
import { MESSAGES as zh } from '../locales/zh/messages.js';
import { CATALOG as viCatalog } from '../locales/vi/catalog.js';
import { CATALOG as enCatalog } from '../locales/en/catalog.js';
import { CATALOG as zhCatalog } from '../locales/zh/catalog.js';

export const SUPPORTED_LOCALES = Object.freeze(['vi', 'en', 'zh']);
export const DEFAULT_LOCALE = 'vi';
export const LOCALE_LABELS = Object.freeze({ vi: 'Tiếng Việt', en: 'English', zh: '中文' });
const MESSAGES = { vi, en, zh };
const CATALOG = { vi: viCatalog, en: enCatalog, zh: zhCatalog };
let currentLocale = DEFAULT_LOCALE;
let missingKeyHandler = null;

export function getMessages(locale = getLocale()) { return MESSAGES[normalizeLocale(locale)] ?? MESSAGES.vi; }
export function getCatalog(locale = getLocale()) { return CATALOG[normalizeLocale(locale)] ?? CATALOG.vi; }
export function normalizeLocale(raw) { const loc = String(raw ?? '').trim().toLowerCase().split(/[-_]/)[0]; return SUPPORTED_LOCALES.includes(loc) ? loc : DEFAULT_LOCALE; }
export function resolveLocale({ queryLang, saveLocale, storedLocale } = {}) { for (const value of [queryLang, saveLocale, storedLocale]) { if (value != null && SUPPORTED_LOCALES.includes(String(value).trim().toLowerCase().split(/[-_]/)[0])) return normalizeLocale(value); } return DEFAULT_LOCALE; }
export function getLocale() { return currentLocale; }
export function setLocale(locale) { currentLocale = normalizeLocale(locale); return currentLocale; }
export function setMissingKeyHandler(fn) { missingKeyHandler = typeof fn === 'function' ? fn : null; }
function lookup(obj, key) { return String(key).split('.').reduce((value, part) => value?.[part], obj); }
function interpolate(template, params) {
  return template.replace(/\{([\w.-]+)\}/g, (match, name) => params[name] === undefined ? match : String(params[name]));
}
export function t(key, params = {}, locale = getLocale()) {
  const loc = normalizeLocale(locale); let value = lookup(MESSAGES[loc], key); if (value === undefined) value = lookup(MESSAGES.vi, key);
  if (value === undefined) { try { missingKeyHandler?.(key, loc); } catch { /* diagnostics must not affect rendering */ } return key; }
  if (value && typeof value === 'object' && params.count !== undefined) value = value[new Intl.PluralRules(loc).select(Number(params.count))] ?? value.other ?? value.one;
  if (typeof value !== 'string') return key;
  return interpolate(value, params);
}
export function tr(key, fallbackVi, params = {}, locale = getLocale()) {
  const loc = normalizeLocale(locale);
  const value = lookup(MESSAGES[loc], key);
  if (typeof value === 'string') return interpolate(value, params);
  const viValue = lookup(MESSAGES.vi, key);
  if (typeof viValue === 'string') return interpolate(viValue, params);
  return typeof fallbackVi === 'string' ? interpolate(fallbackVi, params) : key;
}
export function catalogText(entity, field = 'name', locale = getLocale()) {
  if (!entity) return '';
  const code = entity.code; const loc = normalizeLocale(locale);
  const overlay = code && (
    CATALOG[loc]?.[code]?.[field]
    ?? CATALOG[loc]?.items?.[code]?.[field]
    ?? CATALOG[loc]?.recipes?.[code]?.[field]
    ?? CATALOG[loc]?.realms?.[code]?.[field]
    ?? CATALOG[loc]?.cities?.[code]?.[field]
    ?? CATALOG[loc]?.continents?.[code]?.[field]
    ?? CATALOG[loc]?.mysticRealms?.[code]?.[field]
    ?? CATALOG[loc]?.wonders?.[code]?.[field]
    ?? CATALOG[loc]?.factions?.[code]?.[field]
  );
  return overlay ?? entity[`${field}Vi`] ?? entity[field] ?? code ?? '';
}
export function formatNumber(value, locale = getLocale()) { return new Intl.NumberFormat(normalizeLocale(locale)).format(value); }
export function formatLocaleNumber(value, options = {}, locale = getLocale()) {
  return new Intl.NumberFormat(normalizeLocale(locale), options).format(value);
}
export function formatLocaleDate(date, format = 'short', locale = getLocale()) {
  if (!date || typeof date !== 'object') return String(date ?? '');
  const loc = normalizeLocale(locale);
  const day = Math.trunc(Number(date.day) || 1);
  const month = Math.trunc(Number(date.month) || 1);
  const year = Math.trunc(Number(date.year) || 184);
  if (format === 'long') {
    if (loc === 'zh') return `${year}年${month}月${day}日`;
    if (loc === 'en') return `Day ${day}, Month ${month}, Year ${year}`;
    return `Ngày ${day} Tháng ${month} Năm ${year}`;
  }
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  if (loc === 'zh') return `${year}/${mm}/${dd}`;
  if (loc === 'en') return `${year}-${mm}-${dd}`;
  return `${dd}/${mm}/${year}`;
}
function translateKeyIfPresent(key, loc) {
  const value = t(key, {}, loc);
  return value !== key ? value : null;
}

export function applyDomTranslations(root = globalThis.document, locale = getLocale()) {
  const loc = normalizeLocale(locale); if (!root) return loc;
  if (root.documentElement) root.documentElement.lang = loc; else if (root.lang !== undefined) root.lang = loc;
  const nodes = root.querySelectorAll?.('[data-i18n], [data-i18n-title], [data-i18n-placeholder], [data-i18n-aria], [data-i18n-label]') ?? [];
  for (const node of nodes) {
    if (node.dataset.i18n) {
      const text = translateKeyIfPresent(node.dataset.i18n, loc);
      if (text !== null) node.textContent = text;
    }
    if (node.dataset.i18nTitle) {
      const text = translateKeyIfPresent(node.dataset.i18nTitle, loc);
      if (text !== null) node.title = text;
    }
    if (node.dataset.i18nPlaceholder) {
      const text = translateKeyIfPresent(node.dataset.i18nPlaceholder, loc);
      if (text !== null) node.placeholder = text;
    }
    if (node.dataset.i18nAria) {
      const text = translateKeyIfPresent(node.dataset.i18nAria, loc);
      if (text !== null) node.setAttribute('aria-label', text);
    }
    if (node.dataset.i18nLabel) {
      const text = translateKeyIfPresent(node.dataset.i18nLabel, loc);
      if (text !== null) node.label = text;
    }
  }
  return loc;
}

// Navigation and heading translation is driven by the message dictionaries, so `vi`
// strings stay the single source of truth and `en`/`zh` only need matching keys.
const HEADING_SOURCES = ['screenTitle', 'nav.group', 'nav', 'screen', 'craft', 'crafting', 'settings', 'patronage'];
const headingKey = (text) => String(text ?? '').normalize('NFC').trim().toLowerCase();
let headingIndex = null;
function getHeadingIndex() {
  if (headingIndex) return headingIndex;
  headingIndex = new Map();
  const walk = (node, prefix) => {
    for (const [key, value] of Object.entries(node ?? {})) {
      const path = `${prefix}.${key}`;
      if (typeof value === 'string') { const k = headingKey(value); if (!headingIndex.has(k)) headingIndex.set(k, path); }
      else if (value && typeof value === 'object' && !HEADING_SOURCES.includes(path)) walk(value, path);
    }
  };
  for (const source of HEADING_SOURCES) walk(lookup(MESSAGES.vi, source), source);
  return headingIndex;
}
function localizedString(key, loc) { const value = lookup(MESSAGES[loc], key); return typeof value === 'string' && value ? value : undefined; }

/** Translates a navigation group/screen label; returns `fallbackVi` untouched for `vi` or unknown ids. */
export function translateNavLabel(screenId, fallbackVi, locale = getLocale()) {
  const loc = normalizeLocale(locale);
  if (loc === 'vi') return fallbackVi;
  const id = String(screenId ?? '');
  const candidates = id.startsWith('group.') ? [`nav.${id}`] : [`screenTitle.${id}`, `nav.${id}`, `nav.${id.split('.').at(-1)}`];
  for (const key of candidates) { const value = localizedString(key, loc); if (value) return value; }
  return fallbackVi == null ? fallbackVi : translateScreenHeading(fallbackVi, loc);
}

/** Translates a Vietnamese screen heading (exact or `Heading · detail`); `vi` and unknown headings pass through. */
export function translateScreenHeading(headingVi, locale = getLocale()) {
  const loc = normalizeLocale(locale);
  if (loc === 'vi' || headingVi == null) return headingVi;
  const index = getHeadingIndex();
  const exact = index.get(headingKey(headingVi));
  if (exact) return localizedString(exact, loc) ?? headingVi;
  const [head, ...rest] = String(headingVi).split(' · ');
  const headPath = rest.length ? index.get(headingKey(head)) : undefined;
  const translatedHead = headPath && localizedString(headPath, loc);
  return translatedHead ? [translatedHead, ...rest].join(' · ') : headingVi;
}
