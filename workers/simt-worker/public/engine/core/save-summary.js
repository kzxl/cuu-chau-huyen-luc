// Save-list summaries and their compact Cloudflare KV metadata form (KV metadata must stay under 1 KB).
// Self-contained on purpose: no world-data.js or engine.js import, so listing saves stays cheap.

import { CURRENT_SAVE_SCHEMA } from './code-migrate.js';

const DEFAULT_MODULE = 'pure-js-xuanhuan';
const DEFAULT_NAME = 'Lữ Khách';

/** Mirrors CULTIVATION_TIERS[].nameVi in world-data.js, indexed by tier. */
export const REALM_TIER_NAMES = ['Phàm Nhân', 'Luyện Khí', 'Trúc Cơ', 'Kim Đan', 'Nguyên Anh', 'Hóa Thần'];

function clampTier(tier) {
  const n = Math.trunc(Number(tier) || 0);
  return Math.max(0, Math.min(REALM_TIER_NAMES.length - 1, n));
}

export function realmNameForTier(tier) {
  return REALM_TIER_NAMES[clampTier(tier)];
}

function tierFromRealmName(name) {
  const idx = REALM_TIER_NAMES.indexOf(String(name || ''));
  return idx < 0 ? 0 : idx;
}

const pad2 = (n) => String(n).padStart(2, '0');

export function formatSaveDate(clock, format = 'dmy') {
  if (!clock || typeof clock !== 'object') return '';
  const { year, month, day } = clock;
  if (format === 'iso') return `${year}-${pad2(month)}-${pad2(day)}`;
  return `${pad2(day)}/${pad2(month)}/${year}`;
}

function cleanName(raw) {
  const name = String(raw ?? '').trim().slice(0, 48);
  return name || DEFAULT_NAME;
}

export function buildSaveSummary(
  campaignId,
  snapshot,
  { dateFormat = 'dmy', fallback = {}, modules = [DEFAULT_MODULE] } = {}
) {
  const meta = snapshot?.meta ?? {};
  return {
    campaignId: campaignId ?? meta.campaignId ?? fallback.campaignId ?? null,
    name: cleanName(meta.name ?? fallback.name),
    gender: snapshot?.player?.gender || meta.gender || fallback.gender || 'male',
    startCityNameVi: meta.startCityNameVi || fallback.startCityNameVi || '',
    realmNameVi: snapshot?.cultivation
      ? realmNameForTier(snapshot.cultivation.realmTier)
      : (fallback.realmNameVi || REALM_TIER_NAMES[0]),
    generation: Math.max(1, Math.trunc(Number(snapshot?.cultivation?.generation ?? fallback.generation) || 1)),
    liquidCash: snapshot?.ledger
      ? Math.trunc(Number(snapshot.ledger.liquid) || 0)
      : Math.trunc(Number(fallback.liquidCash) || 0),
    gameDate: snapshot?.clock ? formatSaveDate(snapshot.clock, dateFormat) : (fallback.gameDate || ''),
    lastPlayedUtc: meta.lastPlayedUtc || fallback.lastPlayedUtc || new Date().toISOString(),
    modules: Array.isArray(modules) && modules.length ? [...modules] : [DEFAULT_MODULE]
  };
}

/** Compact KV metadata (short keys, bounded strings): stays well under Cloudflare KV's 1024-byte limit. */
export function toKvMetadata(summary, { rev = 1, sv = CURRENT_SAVE_SCHEMA, crc = 0 } = {}) {
  const s = summary ?? {};
  return {
    n: String(s.name || '').slice(0, 48),
    g: s.gender === 'female' ? 'f' : 'm',
    c: String(s.startCityNameVi || '').slice(0, 40),
    r: Math.max(0, Math.min(5, tierFromRealmName(s.realmNameVi))),
    gen: Math.max(1, Math.trunc(Number(s.generation) || 1)),
    cash: Math.trunc(Number(s.liquidCash) || 0),
    d: String(s.gameDate || '').slice(0, 24),
    t: String(s.lastPlayedUtc || '').slice(0, 32),
    m: String(Array.isArray(s.modules) ? s.modules[0] || DEFAULT_MODULE : DEFAULT_MODULE).slice(0, 40),
    rev: Math.max(1, Math.trunc(Number(rev) || 1)),
    sv: Math.max(1, Math.trunc(Number(sv) || CURRENT_SAVE_SCHEMA)),
    crc: (Number(crc) || 0) >>> 0
  };
}

export function fromKvMetadata(campaignId, meta) {
  if (!meta || typeof meta !== 'object') return null;
  return {
    campaignId,
    name: meta.n || DEFAULT_NAME,
    gender: meta.g === 'f' ? 'female' : 'male',
    startCityNameVi: meta.c || '',
    realmNameVi: realmNameForTier(meta.r),
    generation: Math.max(1, Math.trunc(Number(meta.gen) || 1)),
    liquidCash: Math.trunc(Number(meta.cash) || 0),
    gameDate: meta.d || '',
    lastPlayedUtc: meta.t || '',
    modules: [meta.m || DEFAULT_MODULE],
    _rev: meta.rev ?? 0,
    _sv: meta.sv ?? 1,
    _crc: meta.crc ?? undefined
  };
}
