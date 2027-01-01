/**
 * NPC Life Chronicle (Bình Sinh Ký).
 *
 * Pure ES2022, browser-safe, zero Node APIs, never touches `state.rngState`.
 *   - Origin biography (birth, sect/rogue path, early realm milestones, a youth deed) is derived
 *     deterministically from the hero id, so it costs zero save bytes.
 *   - Dynamic milestones live in `worldSim.npcStates[id].lifeLog[]` as compact
 *     `{ dayIndex, code, params, cityId, tag }` entries, capped at MAX_LIFE_LOG with priority pruning.
 * Every rendered entry carries `{ code, params }` for vi/en/zh i18n plus a Vietnamese `textVi` fallback.
 */
import { CULTIVATION_TIERS, citiesNear, findCity, findFaction } from '../../core/world-data.js';
import { DAYS_PER_YEAR, REALM_LIFESPAN_MAX } from '../../core/time-balance.js';
import { findHero } from '../character-data.js';

export const MAX_LIFE_LOG = 16;

/** Higher priority survives pruning; ties drop the oldest entry first. */
export const LIFE_EVENT_PRIORITY = Object.freeze({
  passing: 100,
  bond: 90,
  forge_masterwork: 72,
  legacy: 75,
  disciple: 65,
  mentor: 65,
  npc_bond: 62,
  mate: 62,
  heir: 64,
  duel_win: 58,
  duel: 58,
  elixir: 55,
  rival: 42,
  breakthrough: 80,
  weapon_legend: 70,
  opportunity: 60,
  keepsake: 50,
  token: 45,
  memorial: 40,
  deed: 30,
  tribulation_death: 100,
  sworn_vengeance: 70,
  slain: 100,
  slew_rival: 68,
  healed_by: 52,
  gifted_pill: 50,
  dao_wound: 48,
});
const MAJOR_TAGS = new Set(['passing', 'bond', 'breakthrough', 'weapon_legend', 'opportunity', 'forge_masterwork', 'legacy', 'disciple', 'mentor', 'npc_bond', 'mate', 'heir', 'tribulation_death', 'sworn_vengeance', 'slain', 'slew_rival']);

/** Minimum days between two logged war/hunt deeds of the same NPC. */
export const DEED_LOG_COOLDOWN_DAYS = 90;

const REALM_NAMES_VI = CULTIVATION_TIERS.map((t) => t.nameVi);

/** Vietnamese fallback templates keyed by i18n code; `{name}` placeholders come from `params`. */
const LIFE_TEXT_VI = Object.freeze({
  'npc.life.birth': 'Chào đời tại {city}.',
  'npc.life.join_sect': 'Bái nhập {sect} tại {city}, bắt đầu con đường tu tiên.',
  'npc.life.rogue_path': 'Rời quê làm tán tu, một mình dò đường tu tiên quanh {city}.',
  'npc.life.realm': 'Lần đầu bước vào cảnh giới {realm} tại {city}.',
  'npc.life.youth.duel_elder': 'Thiếu thời dám khiêu chiến sư huynh lớn hơn mười tuổi ở {city}, tuy bại mà thành danh.',
  'npc.life.youth.saved_village': 'Thiếu thời một mình đẩy lui yêu thú, cứu cả thôn gần {city}.',
  'npc.life.youth.lost_in_ruins': 'Lạc bảy ngày trong cổ tích ngoài {city}, trở ra với ánh mắt khác hẳn.',
  'npc.life.youth.herb_prodigy': 'Nổi tiếng thần đồng nhận dược khi mới mười tuổi ở {city}.',
  'npc.life.youth.stole_manual': 'Lén chép một trang bí tịch trong Tàng Kinh Các ở {city}, bị phạt quỳ ba ngày.',
  'npc.life.youth.starry_night': 'Một đêm ngắm sao ở {city} bỗng ngộ được khí cảm đầu tiên.',
  'npc.life.youth.debt_of_life': 'Được một vị ẩn sĩ vô danh cứu mạng tại {city}, thề sẽ trả ân.',
  'npc.life.youth.sworn_rival': 'Kết một mối kình địch định mệnh trong kỳ thí luyện ở {city}.',
  'npc.life.breakthrough': 'Đột phá lên {realm} tại {city}.',
  'npc.life.breakthrough_escorted': 'Được {helper} hộ pháp, vượt kiếp lên {realm} tại {city}.',
  'npc.life.opportunity.enlightenment': 'Chợt ngộ đạo cơ bên {city}.',
  'npc.life.opportunity.relic_find': 'Đào được di vật cổ tại {city}.',
  'npc.life.opportunity.beast_encounter': 'Đánh lui hung thú gần {city}.',
  'npc.life.opportunity.spirit_herb': 'Hái được linh dược dưỡng thọ ở {city}.',
  'npc.life.opportunity.realm_glimpse': 'Cảm nhận bí cảnh lay động tại {city}.',
  'npc.life.deed.hunt': 'Lịch luyện trừ yêu, lập chiến công quanh {city}.',
  'npc.life.deed.war': 'Lên đường trợ trận, lập chiến công tại {city}.',
  'npc.life.weapon_legend': 'Thần binh {weapon} vang danh nhờ chiến tích tại {city}.',
  'npc.life.bond': 'Kết duyên đạo lữ cùng {player}.',
  'npc.life.passing': 'Thọ nguyên đã tận, tọa hóa sau {years} năm kết duyên.',
  'npc.life.keepsake.weapon': 'Để lại thần binh {ref} làm di vật.',
  'npc.life.keepsake.skill': 'Truyền lại tuyệt kỹ {ref} làm di vật.',
  'npc.life.keepsake.letter': 'Để lại một phong thư cuối.',
  'npc.life.token': 'Nhận tín vật {ref} từ {player}.',
  'npc.life.memorial': '{player} lập đàn tưởng niệm.',
  'npc.life.passing_hero': 'Thọ nguyên đã tận, tọa hóa ở tuổi {age}.',
  'npc.life.tribulation_death': 'Độ kiếp thất bại tại {city}, thân tử đạo tiêu ở tuổi {age}.',
  'npc.life.dao_wound': 'Độ kiếp bất thành tại {city}, lưu lại đạo thương.',
  'npc.life.slain_by': 'Bại dưới tay {rival} tại {city}, đạo tiêu thân tử.',
  'npc.life.slew_rival': 'Trảm sát kình địch {rival} tại {city}.',
  'npc.life.sworn_vengeance': 'Thề báo thù {rival} vì cái chết của {victim}.',
  'npc.life.healed_by': 'Được {healer} tặng đan chữa lành đạo thương.',
  'npc.life.gifted_pill': 'Được {healer} tặng {item} trợ lực tu hành.',
  'npc.life.forge_masterwork': 'Rèn thành tuyệt phẩm {weapon} tại {city}.',
  'npc.life.elixir': 'Luyện thành đan dược {item} tại {city}.',
  'npc.life.disciple': 'Thu nhận đệ tử {name} tại {city}.',
  'npc.life.npc_bond': 'Kết duyên đạo lữ cùng {name} tại {city}.',
  'npc.life.mate': 'Kết duyên đạo lữ cùng {mate} tại {city}.',
  'npc.life.heir_born': 'Hạ sinh hậu duệ {heir} tại {city}.',
  'npc.life.apprenticed': 'Bái nhập môn hạ {mentor} tại {city}.',
  'npc.life.took_apprentice': 'Thu nhận đệ tử {apprentice} tại {city}.',
  'npc.life.rivalry': 'Kết mối kình địch cùng {rival}.',
  'npc.life.duel_win': 'Quyết đấu thắng {rival} tại {city}.',
  'npc.life.legacy': 'Di vật {weapon} hóa thành cổ tích tại {city}.',
  'npc.life.rival': 'Kết mối kình địch cùng {name}.',
  'npc.life.opportunity.master_ore': 'Tìm được linh khoáng hiếm tại {city}, thủ nghệ tinh tiến.',
  'npc.life.opportunity.ancient_recipe': 'Phát hiện cổ phương luyện đan tại {city}.',
  'npc.life.born_to_clan': 'Xuất thân danh môn tại {city}.',
  'npc.life.joined_sect': 'Bái nhập tông môn tại {city}.',
  'npc.life.origin': 'Bước vào con đường tu tiên tại {city}.',
  'npc.life.promoted': 'Được thăng chức trong tông môn tại {city}.',
});

const YOUTH_QUIRKS = Object.freeze([
  'duel_elder', 'saved_village', 'lost_in_ruins', 'herb_prodigy',
  'stole_manual', 'starry_night', 'debt_of_life', 'sworn_rival',
]);

/** Baseline age (years) at which each realm tier is first reached (tier 1..5). */
const REALM_BASE_AGE = Object.freeze([0, 14, 38, 110, 320, 900]);

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const int = (v, fallback = 0) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? n : fallback;
};

/** 32-bit FNV-1a hash of a string (unsigned). */
export function fnv1a(text) {
  let h = 0x811c9dc5;
  const s = String(text ?? '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Realm tier (CULTIVATION_TIERS numbering) parsed from a hero's `realmNameVi` prefix. */
export function heroRealmTier(hero) {
  const prefix = String(hero?.realmNameVi ?? '').split('·')[0].trim();
  const tier = CULTIVATION_TIERS.find((t) => t.nameVi === prefix)?.tier;
  return Math.max(0, Math.min(REALM_LIFESPAN_MAX.length - 1, int(tier, 3)));
}

/** Deterministic age of a hero when the campaign starts (single source for lifespan and chronicle). */
export function heroAgeAtCampaignStart(hero) {
  const id = int(hero?.id, 0);
  const baseMax = REALM_LIFESPAN_MAX[heroRealmTier(hero)] ?? REALM_LIFESPAN_MAX[0];
  return (0.35 + (fnv1a(String(id)) % 30) / 100) * baseMax;
}

function fill(template, params) {
  return String(template ?? '').replace(/\{(\w+)\}/g, (_, k) => (params?.[k] == null ? '' : String(params[k])));
}

/** Rendered Vietnamese text for a `{ code, params }` pair (unknown codes fall back to `textVi`). */
export function lifeEventTextVi(code, params = {}, fallback = '') {
  const tpl = LIFE_TEXT_VI[code];
  return tpl ? fill(tpl, params).trim() : String(fallback || '');
}

function tagPriority(tag) {
  return LIFE_EVENT_PRIORITY[tag] ?? 10;
}

function cleanParams(params) {
  if (!isObj(params)) return {};
  const out = {};
  for (const [k, v] of Object.entries(params)) {
    if (v == null) continue;
    out[k] = typeof v === 'number' ? v : String(v).slice(0, 60);
  }
  return out;
}

function npcStateOf(state, npcId) {
  const sim = state?.worldSim;
  if (!isObj(sim)) return null;
  if (!isObj(sim.npcStates)) sim.npcStates = {};
  let st = sim.npcStates[npcId] ?? sim.npcStates[String(npcId)];
  if (!isObj(st)) {
    // `ensureNpcStates` backfills the cultivation defaults onto this stub on its next pass.
    st = {};
    sim.npcStates[npcId] = st;
  }
  return st;
}

/**
 * Append a compact milestone to an NPC's life log. Deduplicates on `(code, dayIndex)` and, past
 * MAX_LIFE_LOG, prunes the lowest-priority (then oldest) entries so major milestones survive.
 * Returns the stored entry (or the existing duplicate), or null when the save has no worldSim.
 */
export function recordNpcLifeEvent(state, npcId, entry = {}) {
  const id = int(npcId, 0);
  const hero = findHero(id);
  const dynamic = hero ? null : state?.worldSim?.dynamicNpcs?.find((n) => n?.id === id);
  if ((!hero && !dynamic) || !isObj(entry) || !entry.code) return null;
  const st = hero ? npcStateOf(state, hero.id) : dynamic;
  if (!st) return null;
  if (!Array.isArray(st.lifeLog)) st.lifeLog = [];
  const code = String(entry.code).slice(0, 80);
  const dayIndex = int(entry.dayIndex, int(state?.clock?.dayIndex, 0));
  const dup = st.lifeLog.find((e) => e?.code === code && int(e.dayIndex) === dayIndex);
  if (dup) return dup;
  const stored = {
    dayIndex,
    code,
    params: cleanParams(entry.params),
    cityId: int(entry.cityId, 0) || null,
    tag: String(entry.tag || 'event').slice(0, 24),
  };
  st.lifeLog.push(stored);
  const cap = dynamic ? 8 : MAX_LIFE_LOG;
  while (st.lifeLog.length > cap) {
    let drop = dynamic ? 1 : 0;
    for (let i = dynamic ? 2 : 1; i < st.lifeLog.length; i += 1) {
      const a = st.lifeLog[i];
      const b = st.lifeLog[drop];
      const pa = tagPriority(a?.tag);
      const pb = tagPriority(b?.tag);
      if (pa < pb || (pa === pb && int(a?.dayIndex) < int(b?.dayIndex))) drop = i;
    }
    st.lifeLog.splice(drop, 1);
  }
  if (dynamic) {
    const origin = st.lifeLog[0];
    st.lifeLog.splice(1, st.lifeLog.length - 1, ...st.lifeLog.slice(1).sort((a, b) => int(a.dayIndex) - int(b.dayIndex)));
    if (origin && st.lifeLog[0] !== origin) st.lifeLog.unshift(origin);
  } else st.lifeLog.sort((a, b) => int(a.dayIndex) - int(b.dayIndex));
  return stored;
}

/** Last logged day for a tag, or -Infinity. Used to throttle noisy deeds. */
export function lastLifeEventDay(st, tag) {
  let last = -Infinity;
  for (const e of Array.isArray(st?.lifeLog) ? st.lifeLog : []) if (e?.tag === tag) last = Math.max(last, int(e.dayIndex));
  return last;
}

function pick(list, seed) {
  return list.length ? list[seed % list.length] : null;
}

/**
 * Deterministic origin biography from `npc.id` (zero save bloat). `st` is accepted for API symmetry;
 * the origin only depends on static hero data so it never shifts after breakthroughs.
 * Returns `{ dayOffsetYears, ageAtEvent, code, params, cityId, tag, textVi }[]` oldest first, where
 * `dayOffsetYears` is negative years before the campaign start.
 */
export function deriveNpcOriginHistory(npc, st = null) {
  const hero = isObj(npc) && npc.id != null ? (findHero(npc.id) ?? npc) : findHero(npc);
  if (!hero) return [];
  const id = int(hero.id, 0);
  const h = fnv1a(`life:${id}`);
  const h2 = fnv1a(`youth:${id}`);
  const ageAtStart = Math.max(16, heroAgeAtCampaignStart(hero));
  const homeId = int(hero.cityId, 1) || 1;
  const region = citiesNear(homeId).filter((c) => c && c.id);
  const birthCity = pick(region, h) ?? findCity(homeId);
  const birthCityId = int(birthCity?.id, homeId);
  const faction = findFaction(hero.factionId);
  const isRogue = !faction || h % 7 === 0;
  const topTier = Math.max(1, Math.min(5, heroRealmTier(hero)));

  const entryAge = 7 + (h % 9);
  const realmAges = [];
  for (let t = 1; t <= topTier; t += 1) {
    const jitter = 0.8 + ((h >>> (t * 3)) % 40) / 100;
    realmAges.push({ tier: t, age: t === 1 ? entryAge + 1 + (h % 4) : REALM_BASE_AGE[t] * jitter });
  }
  // Compress the ladder so the highest milestone lands before the campaign-start age.
  const lastAge = realmAges[realmAges.length - 1].age;
  const limit = Math.max(entryAge + realmAges.length + 1, ageAtStart * 0.9);
  if (lastAge > limit) {
    const k = (limit - entryAge) / Math.max(1, lastAge - entryAge);
    for (const r of realmAges) r.age = entryAge + (r.age - entryAge) * k;
  }
  for (let i = 1; i < realmAges.length; i += 1) realmAges[i].age = Math.max(realmAges[i].age, realmAges[i - 1].age + 1);

  const cityLabel = (cid) => findCity(cid)?.nameVi ?? '';
  const out = [];
  const push = (ageAtEvent, code, params, cityId, tag) => {
    const age = Math.max(0, Math.round(ageAtEvent));
    const p = { ...params, age };
    out.push({
      dayOffsetYears: age - Math.floor(ageAtStart),
      ageAtEvent: age,
      code,
      params: p,
      cityId,
      tag,
      textVi: lifeEventTextVi(code, p),
    });
  };

  push(0, 'npc.life.birth', { city: cityLabel(birthCityId) }, birthCityId, 'origin');
  const pathCityId = homeId;
  if (isRogue) push(entryAge, 'npc.life.rogue_path', { city: cityLabel(pathCityId) }, pathCityId, 'origin');
  else push(entryAge, 'npc.life.join_sect', { sect: faction.nameVi, city: cityLabel(pathCityId) }, pathCityId, 'origin');

  const quirk = YOUTH_QUIRKS[h2 % YOUTH_QUIRKS.length];
  const firstRealmAge = realmAges[0].age;
  const youthAge = entryAge + Math.max(0, (firstRealmAge - entryAge) * 0.5) + (h2 % 3);
  const youthCity = pick(region, h2 >>> 4) ?? findCity(homeId);
  push(Math.min(youthAge, ageAtStart * 0.95), `npc.life.youth.${quirk}`, { city: cityLabel(youthCity?.id ?? homeId) }, int(youthCity?.id, homeId), 'youth');

  for (const r of realmAges) {
    const cid = r.tier <= 2 ? pathCityId : int((pick(region, h >>> r.tier) ?? findCity(homeId))?.id, homeId);
    push(r.age, 'npc.life.realm', { realm: REALM_NAMES_VI[r.tier], city: cityLabel(cid) }, cid, 'realm');
  }
  return out.sort((a, b) => a.ageAtEvent - b.ageAtEvent);
}

/**
 * Full chronicle: origin biography + dynamic `lifeLog`, oldest first. Read-only.
 * Each entry: `{ dayIndex, ageYears, code, params, cityId, cityNameVi, tag, textVi, source, isMajor }`.
 */
export function getNpcLifeChronicle(state, npcId) {
  const id = int(npcId, 0);
  const hero = findHero(id);
  if (!hero) {
    const npc = state?.worldSim?.dynamicNpcs?.find((n) => n?.id === id);
    const log = Array.isArray(npc?.lifeLog) ? npc.lifeLog.filter(isObj) : [];
    return log.map((e) => {
      const cityId = int(e.cityId, 0) || null;
      const params = isObj(e.params) ? e.params : {};
      return { dayIndex: int(e.dayIndex, 0), ageYears: 0, code: String(e.code || ''), params, cityId,
        cityNameVi: cityId ? (findCity(cityId)?.nameVi ?? '') : '', tag: String(e.tag || 'event'),
        textVi: lifeEventTextVi(e.code, { city: cityId ? findCity(cityId)?.nameVi ?? '' : '', ...params }, e.textVi),
        source: 'log', isMajor: MAJOR_TAGS.has(e.tag) };
    }).sort((a, b) => a.dayIndex - b.dayIndex);
  }
  const sim = state?.worldSim;
  const st = isObj(sim?.npcStates) ? (sim.npcStates[hero.id] ?? sim.npcStates[String(hero.id)] ?? null) : null;
  const dayNow = Math.max(0, int(state?.clock?.dayIndex, 0));
  const startDay = int(state?.clock?.startDayIndex, dayNow);
  const ageAtStart = Math.floor(Math.max(16, heroAgeAtCampaignStart(hero)));
  const rows = [];
  for (const o of deriveNpcOriginHistory(hero, st)) {
    rows.push({
      dayIndex: startDay + o.dayOffsetYears * DAYS_PER_YEAR,
      ageYears: o.ageAtEvent,
      code: o.code,
      params: o.params,
      cityId: o.cityId,
      cityNameVi: findCity(o.cityId)?.nameVi ?? '',
      tag: o.tag,
      textVi: o.textVi,
      source: 'origin',
      isMajor: o.tag === 'realm',
    });
  }
  const log = Array.isArray(st?.lifeLog) ? st.lifeLog.filter(isObj) : [];
  for (const e of log) {
    const d = int(e.dayIndex, startDay);
    const cityId = int(e.cityId, 0) || null;
    const params = isObj(e.params) ? e.params : {};
    rows.push({
      dayIndex: d,
      ageYears: Math.max(0, Math.floor(ageAtStart + (d - startDay) / DAYS_PER_YEAR)),
      code: String(e.code || ''),
      params,
      cityId,
      cityNameVi: cityId ? (findCity(cityId)?.nameVi ?? '') : '',
      tag: String(e.tag || 'event'),
      textVi: lifeEventTextVi(e.code, { city: cityId ? findCity(cityId)?.nameVi ?? '' : '', ...params }, e.textVi),
      source: 'log',
      isMajor: MAJOR_TAGS.has(e.tag),
    });
  }
  return rows.sort((a, b) => a.dayIndex - b.dayIndex || (a.source === b.source ? 0 : a.source === 'origin' ? -1 : 1));
}
