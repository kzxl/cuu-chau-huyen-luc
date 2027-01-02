/** Local display and play preferences. They stay on this machine, outside the save file. */
import { t } from '../engine/core/i18n.js';

export const SETTINGS_KEY = 'simt.web.settings';

export const DEFAULT_SETTINGS = {
  locale: 'vi',
  font: 'md',
  icons: 'md',
  hints: true,
  preview: true,
  motion: 'system',
  news: 'all',
  letters: true,
  travellers: true,
  routes: false,
  chatDialog: true,
  autoSkill: true,
  fastClash: false,
  ambienceAudio: false,
  combatSfx: true
};

const FONT = new Set(['md', 'lg', 'xl']);
const ICONS = new Set(['md', 'lg', 'xl']);
const MOTION = new Set(['system', 'reduce']);
const NEWS = new Set(['all', 'important', 'off']);
const IMPORTANT_NEWS = new Set(['war', 'beast_tide', 'demon_incursion', 'nemesis', 'breakthrough']);

function readStore(store) {
  try {
    return store?.getItem?.(SETTINGS_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Fill missing keys and drop unknown values. An old hint flag turns hints off once. */
export function normalizeSettings(raw, legacyHintDismissed = false) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const hints = typeof source.hints === 'boolean' ? source.hints : !legacyHintDismissed;
  return {
    font: FONT.has(source.font) ? source.font : DEFAULT_SETTINGS.font,
    locale: ['vi', 'en', 'zh'].includes(source.locale) ? source.locale : DEFAULT_SETTINGS.locale,
    icons: ICONS.has(source.icons) ? source.icons : DEFAULT_SETTINGS.icons,
    hints,
    preview: source.preview !== false,
    motion: MOTION.has(source.motion) ? source.motion : DEFAULT_SETTINGS.motion,
    news: NEWS.has(source.news) ? source.news : DEFAULT_SETTINGS.news,
    letters: source.letters !== false,
    travellers: source.travellers !== false,
    routes: source.routes === true,
    chatDialog: source.chatDialog !== false,
    autoSkill: source.autoSkill !== false,
    fastClash: source.fastClash === true,
    ambienceAudio: source.ambienceAudio === true,
    combatSfx: Boolean(source?.combatSfx ?? true)
  };
}

export function loadSettings(store = globalThis.localStorage) {
  let parsed = null;
  const text = readStore(store);
  if (text) {
    try { parsed = JSON.parse(text); } catch { parsed = null; }
  }
  let legacyHint = false;
  try { legacyHint = store?.getItem?.('simt.web.hintDismissed') === '1'; } catch { /* ignore */ }
  return normalizeSettings(parsed, legacyHint && parsed == null);
}

export function saveSettings(settings, store = globalThis.localStorage) {
  const next = normalizeSettings(settings);
  try { store?.setItem?.(SETTINGS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  try { store?.setItem?.('simt.web.locale', next.locale); } catch { /* ignore */ }
  return next;
}

export function motionReduced(settings, media = globalThis.matchMedia) {
  if (settings?.motion === 'reduce') return true;
  try { return Boolean(media?.('(prefers-reduced-motion: reduce)')?.matches); } catch { return false; }
}

/** Push font, icon, preview, and motion choices onto the document. */
export function applySettings(settings, root = globalThis.document?.documentElement) {
  if (!root) return settings;
  root.dataset.font = settings.font;
  root.dataset.icons = settings.icons;
  root.dataset.preview = settings.preview ? 'on' : 'off';
  root.dataset.motion = motionReduced(settings) ? 'reduce' : 'full';
  return settings;
}

export function previewEnabled(root = globalThis.document?.documentElement) {
  return root?.dataset?.preview !== 'off';
}

/** Letter and escort notices can be hidden without changing the save. */
export function visibleAlerts(alerts, settings) {
  const list = Array.isArray(alerts) ? alerts : [];
  if (settings?.letters !== false) return list;
  return list.filter((alert) => alert?.screenId !== 'social.letters' && !String(alert?.message || '').includes('hộ pháp'));
}

/** Bell order: what is waiting on the player first, the ambient sky last. */
const ALERT_GROUPS = [
  ['pending', 'Đang dở dang'],
  ['self', 'Thân thể & Tu vi'],
  ['event', 'Sự kiện Cửu Châu'],
  ['people', 'Thư & Lời mời'],
  ['estate', 'Cơ nghiệp'],
  ['sky', 'Thiên tượng'],
];

/** Alerts under their headings, warnings first; empty headings are left out. */
export function groupAlerts(alerts) {
  const known = new Set(ALERT_GROUPS.map(([key]) => key));
  const groupOf = (alert) => (known.has(alert.group) ? alert.group : 'event');
  const weight = (alert) => (alert.level === 'Info' ? 1 : 0);
  return ALERT_GROUPS
    .map(([key, fallback]) => ({
      key,
      heading: t(`alerts.group.${key}`, {}, undefined) === `alerts.group.${key}` ? fallback : t(`alerts.group.${key}`),
      items: alerts.filter((a) => groupOf(a) === key).sort((a, b) => weight(a) - weight(b))
    }))
    .filter((group) => group.items.length > 0);
}

/** The bell counts what needs the player; some phenomenon is always in the sky. */
export function countAlerts(alerts) {
  return alerts.filter((alert) => alert.group !== 'sky').length;
}

export function visibleFeed(feed, news) {
  const list = Array.isArray(feed) ? feed : [];
  if (news === 'off') return [];
  if (news === 'important') return list.filter((item) => IMPORTANT_NEWS.has(item?.kind));
  return list;
}
