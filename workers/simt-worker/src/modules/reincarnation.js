/** Luân Hồi (Reincarnation), Thông Tin Một Đời (Life Summary) & Phù Sinh Lục (Past Lives Archive). Pure ES2022, deterministic. */
import { ensureCultivationState, getEffectiveLifespan } from '../core/state.js';
import { logChronicle, pushBounded } from '../core/state-utils.js';
import { CULTIVATION_TIERS, STARTER_VILLAGE_IDS, findCity, findFaction } from '../core/world-data.js';
import { SUB_STAGE_NAMES, getReputationTitle, getSpiritRootTier } from './character-data.js';
import { MAX_EQUIPPED_SKILLS } from './skills/catalog.js';
import { longestBondYears, recordBondOnRebirth } from './companion/core.js';
import { natalItemId } from './gear-memory.js';
import { ensureChronicleFields, evaluateMilestones } from './weapon-chronicle.js';
import { imprintQiLane, snapshotQiLane } from './qi-circuit.js';

export const PAST_LIVES_CAP = 24;
export const REALM_BASE_SCORES = Object.freeze([8, 22, 48, 78, 104, 160]);
const REBIRTH_AGE = 18;
const REBIRTH_LIQUID = 120;
const CHRONICLE_TITLE_PREFIXES = ['Kiếp thứ ', 'Một đời của '];

export const PATH_MULTIPLIERS = Object.freeze({
  default: Object.freeze({ labelVi: 'Phàm Trần', mult: 1.0 }),
  sword: Object.freeze({ labelVi: 'Kiếm Tu', mult: 1.1 }),
  alchemy: Object.freeze({ labelVi: 'Đan Đạo', mult: 1.05 }),
  formation: Object.freeze({ labelVi: 'Trận Đạo', mult: 1.05 }),
  forging: Object.freeze({ labelVi: 'Khí Đạo', mult: 1.05 }),
  talisman: Object.freeze({ labelVi: 'Phù Đạo', mult: 1.05 }),
  beast: Object.freeze({ labelVi: 'Ngự Linh', mult: 1.1 }),
  body: Object.freeze({ labelVi: 'Thể Tu', mult: 1.05 }),
  merchant: Object.freeze({ labelVi: 'Thương Đạo', mult: 1.0 }),
  obey_heaven: Object.freeze({ labelVi: 'Thuận Thiên', mult: 0.75 })
});

export const REINCARNATION_BOONS = Object.freeze([
  Object.freeze({ code: 'boon_root_plus', nameVi: 'Tiên Thiên Linh Căn', cost: 60, descVi: '+1 phẩm Linh Căn (tối đa Hỗn Độn).' }),
  Object.freeze({ code: 'boon_destiny_pts', nameVi: 'Thiên Mệnh Gia Trì', cost: 40, descVi: '+2 Điểm Thiên Mệnh.' }),
  Object.freeze({ code: 'boon_wealth', nameVi: 'Túc Thế Tài Lộc', cost: 35, descVi: '+400 linh thạch khởi nghiệp.' }),
  Object.freeze({ code: 'boon_keep_method', nameVi: 'Túc Tuệ Tâm Pháp', cost: 80, descVi: 'Giữ lại tâm pháp chủ tu, bắt đầu từ tầng 1.' }),
  Object.freeze({ code: 'boon_keep_skill', nameVi: 'Túc Tuệ Tuyệt Kỹ', cost: 60, descVi: 'Giữ lại 1 tuyệt kỹ đang trang bị.' }),
  Object.freeze({ code: 'boon_dao_insight', nameVi: 'Tiền Kiếp Ngộ Đạo', cost: 50, descVi: '+2 Ngộ Đạo, +8 Căn Cơ.' }),
  Object.freeze({ code: 'boon_beast_egg', nameVi: 'Linh Thú Tiền Duyên', cost: 70, descVi: 'Khởi đầu với một Linh Thú Noãn thuộc huyết mạch mạnh nhất kiếp trước.' }),
  Object.freeze({ code: 'boon_heirloom_weapon', nameVi: 'Tiền Kiếp Bội Binh', cost: 75, descVi: 'Mang theo binh khí bản mệnh (hoặc vũ khí đang cầm) sang kiếp mới, giữ nguyên Binh Lịch và danh vọng, giảm nửa phẩm cấp.' }),
  Object.freeze({ code: 'boon_lifespan', nameVi: 'Trường Sinh Túc Căn', cost: 55, descVi: '+15 năm thọ nguyên tối đa (cộng dồn qua các kiếp).' }),
  Object.freeze({ code: 'boon_meridian_imprint', nameVi: 'Mạch Văn Tiền Kiếp', cost: 65, descVi: 'Lưu giữ bố cục huyệt vị của 1 mạch tâm đắc nhất sang kiếp mới (xóa sẹo và đặt lại mức tôi luyện về 0).' }),
  Object.freeze({ code: 'boon_ascended_dao', nameVi: 'Phi Thăng Đạo Ấn', cost: 90, descVi: 'Mang đạo ấn Phi Thăng sang kiếp mới: +3 Ngộ Đạo, +15 Căn Cơ và +20% tốc độ tu vi đầu kiếp.' })
]);

const BOON_BY_CODE = new Map(REINCARNATION_BOONS.map((b) => [b.code, b]));

export function findReincarnationBoon(code) {
  return BOON_BY_CODE.get(String(code ?? '').trim()) ?? null;
}

export const DEATH_CAUSES = Object.freeze({
  old_age: 'Thọ nguyên đã tận',
  breakthrough: 'Đột phá thất bại, thân tử đạo tiêu',
  tribulation: 'Bỏ mạng dưới thiên kiếp',
  battle: 'Tử trận nơi sa trường',
  heart_demon: 'Tâm ma phản phệ, bỏ mạng',
  voluntary: 'Tự nguyện tọa hóa',
  ascension: 'Phi thăng tiên giới, lưu danh vạn cổ'
});

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const int = (v) => Math.trunc(num(v));
const arrLen = (v) => (Array.isArray(v) ? v.length : 0);
const formatMult = (m) => `×${String(m).replace('.', ',')}`;

/** logChronicle formats state.clock; fall back to a dateless entry on clock-less (corrupt/minimal) saves. */
function logLife(state, title, narrative) {
  if (isPlainObject(state.clock)) {
    logChronicle(state, title, narrative);
    return;
  }
  if (!Array.isArray(state.chronicle)) state.chronicle = [];
  const cityId = state.player?.currentCityId ?? null;
  pushBounded(state.chronicle, { dayIndex: 0, dateShort: '', title, narrative, cityId, nameVi: findCity(cityId)?.nameVi ?? '' }, 120);
}

function currentCityNameVi(state) {
  return findCity(state.player?.currentCityId)?.nameVi ?? 'Cửu Châu';
}

/* Achievements: deterministic predicates over state. `ctx` carries { causeVi, cityVi }. */
export const LIFE_ACHIEVEMENTS = Object.freeze([
  { code: 'foundation_city', label: (ctx) => `Trúc cơ ở ${ctx.cityVi}`, points: 5, test: (s) => int(s.cultivation?.realmTier) >= 2 },
  { code: 'core_forming', label: () => 'Kết Đan', points: 12, test: (s) => int(s.cultivation?.realmTier) >= 3 },
  { code: 'nascent_soul', label: () => 'Nguyên Anh', points: 25, test: (s) => int(s.cultivation?.realmTier) >= 4 },
  { code: 'spirit_severing', label: () => 'Hóa Thần', points: 45, test: (s) => int(s.cultivation?.realmTier) >= 5 },
  {
    code: 'slay_heart_demon', label: () => 'Chém tâm ma', points: 15,
    test: (s) => int(s.cultivation?.breakthroughAttempts) >= 1 && num(s.cultivation?.heartDemon) <= 10 && int(s.cultivation?.realmTier) >= 2
  },
  {
    // Spec label used the banned currency token; "phá ải" keeps the meaning (barrier breaker).
    code: 'gate_breaker', label: () => 'Kẻ phá ải', points: 10,
    test: (s) => int(s.arena?.wins) >= 3 || int(s.cultivation?.titleStats?.gatesCleared) >= 2
  },
  { code: 'top_prodigy', label: () => 'Đứng đầu Thiên Kiêu Bảng', points: 30, test: (s) => num(s.player?.fame) >= 400 || int(s.cultivation?.realmTier) >= 4 },
  {
    code: 'dao_title_master', label: () => 'Đạo Hiệu viên mãn', points: 8,
    test: (s) => { const t = s.cultivation?.titles; return Boolean(t) && typeof t === 'object' && Object.keys(t).length >= 3; }
  },
  { code: 'has_disciple', label: () => 'Có đồ đệ', points: 4, test: (s) => arrLen(s.social?.retainers) >= 1 },
  { code: 'sect_elder', label: () => 'Trưởng lão', points: 20, test: (s) => int(s.court?.officeRank) >= 3 },
  { code: 'sect_ancestor', label: () => 'Lão tổ', points: 40, test: (s) => int(s.court?.officeRank) >= 5 },
  { code: 'has_spouse', label: () => 'Kết làm đạo lữ', points: 5, test: (s) => Boolean(s.worldSim?.lineage?.spouseNpcId) },
  { code: 'bach_dau', label: () => 'Bạch đầu giai lão', points: 12, test: (s) => longestBondYears(s) >= 100 },
  { code: 'dan_master', label: () => 'Đan sư', points: 5, test: (s) => num(s.player?.alchemy?.masteryXp) >= 40 },
  { code: 'artifact_master', label: () => 'Khí sư', points: 5, test: (s) => num(s.player?.workshop?.forgeXp) >= 40 },
  { code: 'beast_tamer', label: () => 'Ngự thú sư', points: 8, test: (s) => arrLen(s.player?.beasts?.roster) >= 1 },
  { code: 'soul_puppeteer', label: () => 'Luyện Hồn Khôi', points: 6, test: (s) => arrLen(s.player?.puppets?.active) >= 1 },
  { code: 'ascended_immortal', label: () => 'Phi Thăng Tiên Giới', points: 80, test: (s) => Boolean(s.ascension?.ascended) },
  {
    code: 'dao_perish', label: () => 'Thân tử đạo tiêu', points: 2,
    test: (_s, ctx) => /đột phá|kiếp|bỏ mạng|tử/u.test(String(ctx.causeVi ?? '').toLowerCase())
  }
].map((a) => Object.freeze(a)));

export function evaluateLifeAchievements(state, { causeVi = DEATH_CAUSES.old_age, cityVi = null } = {}) {
  const ctx = { causeVi, cityVi: cityVi ?? state.cultivation?.foundationCityNameVi ?? currentCityNameVi(state) };
  return LIFE_ACHIEVEMENTS.filter((a) => a.test(state, ctx)).map((a) => ({ code: a.code, labelVi: a.label(ctx), points: a.points }));
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function sanitizeRecord(raw) {
  if (!isPlainObject(raw)) return null;
  return {
    realmVi: String(raw.realmVi ?? ''),
    ageYears: Math.max(0, int(raw.ageYears)),
    score: Math.max(0, int(raw.score)),
    lifeNumber: Math.max(1, int(raw.lifeNumber) || 1)
  };
}

export function ensureReincarnationState(state) {
  const r = state.reincarnation;
  if (!isPlainObject(r)) {
    state.reincarnation = { lifeNumber: 1, points: 0, totalPointsEarned: 0, pathRecords: {}, pastLives: [], pendingDeath: null };
    return state.reincarnation;
  }
  r.lifeNumber = Math.max(1, int(r.lifeNumber) || 1);
  r.points = Math.max(0, int(r.points));
  r.totalPointsEarned = Math.max(r.points, int(r.totalPointsEarned));
  const records = {};
  if (isPlainObject(r.pathRecords)) {
    for (const [key, raw] of Object.entries(r.pathRecords)) {
      if (!Object.hasOwn(PATH_MULTIPLIERS, key)) continue;
      const rec = sanitizeRecord(raw);
      if (rec) records[key] = rec;
    }
  }
  r.pathRecords = records;
  r.pastLives = Array.isArray(r.pastLives) ? r.pastLives.filter(isPlainObject).slice(-PAST_LIVES_CAP) : [];
  if (!isPlainObject(r.pendingDeath)) r.pendingDeath = null;
  return r;
}

function resolvePathKey(state, pathMode) {
  const key = String(pathMode ?? state.cultivation?.daoPath ?? 'default');
  return Object.hasOwn(PATH_MULTIPLIERS, key) ? key : 'default';
}

function realmFullVi(tier, subStage) {
  const def = CULTIVATION_TIERS[tier] ?? CULTIVATION_TIERS[0];
  return tier === 0 ? def.nameVi : `${def.nameVi} ${SUB_STAGE_NAMES[subStage] ?? SUB_STAGE_NAMES[0]}`;
}

function qualityPoints(entry) {
  const q = String(typeof entry === 'string' ? entry : entry?.quality ?? '');
  if (q.includes('Cực')) return 12;
  if (q.includes('Thiên')) return 8;
  if (q.includes('Thượng')) return 4;
  return 2;
}

function lifeStartDay(r) {
  const last = r.pastLives[r.pastLives.length - 1];
  return last ? int(last.endDayIndex) : -Infinity;
}

function lifeChronicle(state, r) {
  const start = lifeStartDay(r);
  const list = Array.isArray(state.chronicle) ? state.chronicle : [];
  return list.filter((e) => isPlainObject(e)
    && num(e.dayIndex) >= start
    && !CHRONICLE_TITLE_PREFIXES.some((p) => String(e.title ?? '').startsWith(p)));
}

function sectOrCityVi(state) {
  const foundedName = String(state.court?.founded?.nameVi ?? '').trim();
  if (foundedName) return foundedName;
  const sectId = state.court?.sectId;
  const sect = sectId != null && int(state.court?.officeRank) > 0 ? findFaction(sectId) : null;
  return sect?.nameVi ?? currentCityNameVi(state);
}

export function buildLifeSummary(state, { causeVi = DEATH_CAUSES.old_age, deathPlaceVi = null, isRandomMode = false, pathMode = null } = {}) {
  const r = ensureReincarnationState(state);
  const c = state.cultivation && typeof state.cultivation === 'object' ? state.cultivation : {};
  const tier = Math.max(0, Math.min(REALM_BASE_SCORES.length - 1, int(c.realmTier)));
  const subStage = Math.max(0, Math.min(SUB_STAGE_NAMES.length - 1, int(c.subStage)));
  const realmVi = realmFullVi(tier, subStage);
  const nameVi = String(state.player?.name ?? state.meta?.name ?? 'Lữ Khách');
  const ageYears = Math.max(0, int(c.ageYears ?? REBIRTH_AGE));
  const placeVi = deathPlaceVi ?? currentCityNameVi(state);

  const scoreItems = [];
  scoreItems.push({ code: 'realm', labelVi: `Cảnh giới ${realmVi}`, delta: REALM_BASE_SCORES[tier] + subStage * 6, tone: 'gain' });
  const qualities = Array.isArray(c.realmQualities) ? c.realmQualities : [];
  qualities.forEach((entry, i) => {
    const q = String(typeof entry === 'string' ? entry : entry?.quality ?? 'Phàm Phẩm');
    const realmName = typeof entry === 'object' && entry?.nameVi ? `${entry.nameVi} · ` : '';
    scoreItems.push({ code: `quality:${i}`, labelVi: `Phẩm chất ${realmName}${q}`, delta: qualityPoints(entry), tone: 'gain' });
  });
  for (const a of evaluateLifeAchievements(state, { causeVi })) {
    scoreItems.push({ code: `ach:${a.code}`, labelVi: a.labelVi, delta: a.points, tone: 'gain' });
  }
  const chronicle = lifeChronicle(state, r);
  const chronicleCount = Math.min(20, chronicle.length);
  if (chronicleCount > 0) {
    scoreItems.push({ code: 'chronicle', labelVi: `Chuyện xưa ×${chronicleCount}`, delta: 3 * chronicleCount, tone: 'gain' });
  }
  let subtotal = scoreItems.reduce((sum, item) => sum + item.delta, 0);
  if (isRandomMode) {
    const bonus = Math.round(subtotal * 0.2);
    scoreItems.push({ code: 'random_mode', labelVi: 'Thế giới ngẫu nhiên (+20%)', delta: bonus, tone: 'gain' });
    subtotal += bonus;
  }
  const pathCode = resolvePathKey(state, pathMode);
  const path = PATH_MULTIPLIERS[pathCode];
  const pathDelta = Math.round(subtotal * path.mult) - subtotal;
  scoreItems.push({
    code: `path:${pathCode}`,
    labelVi: `Đạo lộ ${path.labelVi} (${formatMult(path.mult)})`,
    delta: pathDelta,
    tone: pathDelta > 0 ? 'gain' : pathDelta < 0 ? 'loss' : 'meta'
  });
  const totalScore = Math.max(0, Math.trunc(subtotal + pathDelta));

  const prev = r.pathRecords[pathCode] ?? null;
  const previousRecord = prev ? { realmVi: prev.realmVi, ageYears: prev.ageYears, score: prev.score, lifeNumber: prev.lifeNumber } : null;
  const isNewRecord = !previousRecord || totalScore > previousRecord.score;
  const prevVi = previousRecord
    ? `${previousRecord.realmVi}, ${previousRecord.ageYears} tuổi, ${previousRecord.score} điểm · kiếp ${previousRecord.lifeNumber}`
    : '';
  const recordComparisonVi = !previousRecord
    ? 'Kỷ lục đầu tiên của đạo lộ này.'
    : isNewRecord
      ? `Kỷ lục mới của đạo lộ này (trước đó: ${prevVi}).`
      : `Chưa vượt kỷ lục của đạo lộ này (kỷ lục: ${prevVi}).`;

  const highlights = chronicle.slice(-5).reverse().map((e) => ({ title: String(e.title ?? ''), text: String(e.narrative ?? '') }));

  return {
    titleVi: `Một đời của ${nameVi} đã hết`,
    lifeNumber: r.lifeNumber,
    nameVi,
    ageYears,
    realmTier: tier,
    realmFullVi: realmVi,
    causeVi: String(causeVi),
    deathPlaceVi: placeVi,
    stamp: { pathCode, pathLabelVi: path.labelVi, isNewRecord },
    previousRecord,
    recordComparisonVi,
    worldTitleVi: `Thiên hạ gọi ngươi: ${getReputationTitle(state.player?.fame).titleVi} (${sectOrCityVi(state)})`,
    scoreItems,
    totalScore,
    highlights
  };
}

/** The same tally while the character still lives: nothing here may read as a death. */
function buildLifePreview(state) {
  const { causeVi: _cause, deathPlaceVi, ...life } = buildLifeSummary(state, { causeVi: '' });
  const { remainingYears } = getEffectiveLifespan(state);
  return {
    ...life,
    isPreview: true,
    titleVi: `Một đời của ${life.nameVi} đến nay`,
    epitaphVi: `Đang ở tuổi ${life.ageYears}, thọ nguyên còn ${remainingYears} năm. Cảnh giới ${life.realmFullVi}, đang ở ${deathPlaceVi}.`,
    stamp: { ...life.stamp, isNewRecord: false },
    recordComparisonVi: life.previousRecord
      ? `Kỷ lục của đạo lộ này: ${life.previousRecord.realmVi}, ${life.previousRecord.ageYears} tuổi, ${life.previousRecord.score} điểm.`
      : 'Đạo lộ này chưa có kỷ lục nào.'
  };
}

export function triggerLifeEnd(state, options = {}) {
  const r = ensureReincarnationState(state);
  if (r.pendingDeath) {
    return { ok: false, lifeSummary: r.pendingDeath, message: 'Một đời này đã khép lại, hãy nhập luân hồi.', daysAdvanced: 0 };
  }
  const lifeSummary = buildLifeSummary(state, options);
  const pathKey = lifeSummary.stamp.pathCode;
  const prev = r.pathRecords[pathKey];
  lifeSummary.stamp.isNewRecord = false;
  if (!prev || lifeSummary.totalScore > prev.score) {
    r.pathRecords[pathKey] = {
      realmVi: lifeSummary.realmFullVi,
      ageYears: lifeSummary.ageYears,
      score: lifeSummary.totalScore,
      lifeNumber: lifeSummary.lifeNumber
    };
    lifeSummary.stamp.isNewRecord = true;
  }
  pushBounded(r.pastLives, {
    ...lifeSummary,
    stamp: { ...lifeSummary.stamp },
    endDayIndex: int(state.clock?.dayIndex)
  }, PAST_LIVES_CAP);
  r.points += lifeSummary.totalScore;
  r.totalPointsEarned += lifeSummary.totalScore;
  r.pendingDeath = lifeSummary;
  const message = `${lifeSummary.titleVi} · ${lifeSummary.causeVi} · +${lifeSummary.totalScore} Điểm luân hồi.`;
  logLife(state, lifeSummary.titleVi,`${lifeSummary.realmFullVi}, hưởng thọ ${lifeSummary.ageYears} tuổi tại ${lifeSummary.deathPlaceVi}. ${lifeSummary.causeVi}. ${lifeSummary.recordComparisonVi}`);
  return { ok: true, lifeSummary, message, daysAdvanced: 0 };
}

function normalizeBoonCodes(boonCodes) {
  const list = Array.isArray(boonCodes) ? boonCodes : String(boonCodes ?? '').split(',');
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const code = String(raw ?? '').trim();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
  }
  return out;
}

function snapshotPrimaryMethod(state) {
  const m = state.cultivation?.methods;
  const code = m?.primary;
  const entry = code ? m?.learned?.[code] : null;
  if (!code || !isPlainObject(entry)) return null;
  return {
    code,
    entry: {
      layer: 1,
      xp: 0,
      learnedDay: int(state.clock?.dayIndex),
      sourceVi: 'Túc Tuệ Tâm Pháp',
      comprehensionPct: entry.comprehensionPct,
      affixes: Array.isArray(entry.affixes) ? [...entry.affixes] : [],
      reforgeCount: 0
    }
  };
}

function snapshotEquippedSkill(state) {
  const social = state.social;
  const learned = Array.isArray(social?.learnedSkills) ? social.learnedSkills : [];
  const equipped = Array.isArray(social?.equippedSkills) ? social.equippedSkills : [];
  for (const raw of equipped.slice(0, MAX_EQUIPPED_SKILLS)) {
    const code = String(raw ?? '').trim();
    const entry = learned.find((s) => String(s?.code ?? '') === code);
    if (code && isPlainObject(entry)) return { code, entry: { ...entry } };
  }
  return null;
}

function beastStrength(p) {
  return num(p?.basePower) + Math.max(0, int(p?.level) - 1) * 2 + num(p?.tier) * 10;
}

function snapshotStrongestBeast(state) {
  const roster = Array.isArray(state.player?.beasts?.roster) ? state.player.beasts.roster : [];
  let best = null;
  for (const p of roster) {
    if (!isPlainObject(p) || !p.speciesCode) continue;
    if (!best || beastStrength(p) > beastStrength(best)) best = p;
  }
  return best ? { species: String(best.speciesCode), element: best.element ?? null, nameVi: String(best.speciesNameVi ?? best.nameVi ?? '') } : null;
}

function snapshotHeirloomWeapon(state) {
  const p = state.player ?? {};
  const natalId = natalItemId(state);
  const equippedNatalId = natalId && Object.values(p.equipment ?? {}).some((id) => Number(id) === natalId) ? natalId : null;
  const itemId = Number(equippedNatalId ?? p.equipment?.sword);
  if (!Number.isInteger(itemId) || itemId <= 0) return null;
  const slotKey = equippedNatalId
    ? Object.keys(p.equipment ?? {}).find((key) => Number(p.equipment[key]) === itemId) ?? 'sword'
    : 'sword';
  const provenance = p.gearProvenance?.slots?.[slotKey]
    ?? p.gearProvenance?.bagQueue?.[itemId]?.[0]
    ?? null;
  return {
    itemId,
    provenance: isPlainObject(provenance) ? structuredClone(provenance) : null,
    grade: Math.max(0, int(p.artifacts?.grades?.[slotKey])),
    tempered: Boolean(p.flameTrib?.thunderTemperedSlots?.[slotKey])
  };
}

const IMPRINT_LANE_ORDER = Object.freeze(['nham', 'doc', 'xung']);

/** Fullest filled qi lane (ties keep nham → doc → xung order); null when no lane holds a node. */
function snapshotMeridianImprint(state) {
  let best = null;
  let bestCount = 0;
  for (const laneKey of IMPRINT_LANE_ORDER) {
    const snap = snapshotQiLane(state, laneKey);
    const count = snap ? snap.slots.filter((s) => s.nodeId).length : 0;
    if (count > bestCount) {
      best = snap;
      bestCount = count;
    }
  }
  return best;
}

function resetLifeState(state, lifeNumber, newName) {
  const reincarnation = isPlainObject(state.reincarnation) ? state.reincarnation : {};
  const oldLegacy = Math.max(0, int(reincarnation.towerBestFloor));
  const oldSlain = Math.max(0, int(state.player?.heartDemonsSlain));
  reincarnation.towerBestFloor = Math.max(
    oldLegacy,
    int(state.endlessTower?.bestFloor),
    int(state.endlessTower?.legacyBestFloor),
  );
  state.reincarnation = reincarnation;
  const previousCityId = state.meta?.startCityId ?? state.player?.currentCityId;
  const pool = STARTER_VILLAGE_IDS.filter((id) => id !== Number(previousCityId));
  const seed = Number(state.meta?.seed) || 1840502;
  const rebirthIndex = (Math.imul(seed, 1664525) + Math.imul(lifeNumber, 1013904223)) >>> 0;
  const candidateCities = pool.length ? pool : STARTER_VILLAGE_IDS;
  const rebirthCityId = candidateCities[rebirthIndex % candidateCities.length] ?? 45;
  if (!isPlainObject(state.meta)) state.meta = {};
  state.meta.startCityId = rebirthCityId;
  state.meta.startCityNameVi = findCity(rebirthCityId)?.nameVi ?? '';
  const c = ensureCultivationState(state);
  Object.assign(c, {
    realmTier: 0, subStage: 0, cultivationExp: 0, foundation: 80, heartDemon: 0, pillToxicity: 0,
    breakthroughAttempts: 0, ageYears: REBIRTH_AGE, ageDayCarry: 0, lifespanPenalty: 0, generation: lifeNumber,
    daoPath: null, rootGrade: 1, daoInsights: 0, hiredProtectorBonus: 0, hiredProtectorLabel: '',
    experiencePoints: 100, spiritQi: 30, realmQualities: []
  });
  c.methods = { primary: null, aux: [], learned: {}, discoveryAttempts: 0 };
  c.reincarnationLifespanBonus = Math.max(0, int(c.reincarnationLifespanBonus));

  if (!isPlainObject(state.player)) state.player = {};
  const p = state.player;
  const gp = isPlainObject(p.gearProvenance) ? p.gearProvenance : (p.gearProvenance = {});
  if (!Array.isArray(gp.legends)) gp.legends = [];
  for (const legend of gp.legends) {
    if (legend && ['equipped', 'bag'].includes(legend.status)) legend.status = 'past_life';
  }
  gp.slots = {};
  gp.bagQueue = {};
  p.currentCityId = rebirthCityId;
  const maxStamina = Math.max(1, int(p.maxStamina) || 120);
  Object.assign(p, {
    wildSiteCityId: null, maxStamina, stamina: maxStamina, fatigue: 0, stress: 0, fame: 0, wounds: [],
    equipment: {}, treasures: null, gearMemory: null, sockets: null, artifacts: null, puppets: null, tactics: null, flameTrib: null, craftEvo: null, workshop: null, alchemy: null, appraisal: null, cooking: null, meal: null,
  });
  p.heartDemonsSlain = Math.max(oldSlain, int(p.heartDemonsSlain));
  delete p.qiCircuit;
  p.attributes = { war: 50, int: 50, wil: 50, con: 50, cha: 50, lck: 50, ldr: 50 };
  p.spiritRoot = getSpiritRootTier(1).nameVi;
  p.beasts = { roster: [], pendingEncounter: null, eggs: [], nextId: 1 };
  const name = String(newName ?? '').trim();
  if (name) {
    p.name = name;
    if (isPlainObject(state.meta)) state.meta.name = name;
  }

  if (!isPlainObject(state.social)) state.social = {};
  state.social.learnedSkills = [];
  state.social.equippedSkills = [];
  state.social.skillMastery = {};
  state.social.retainers = [];
  state.social.affinity = {};
  state.social.favors = {};
  state.social.swornIds = [];
  state.party = null;
  state.notices = null;
  state.jobs = null;

  if (!isPlainObject(state.ledger)) state.ledger = { liquid: 0, safe: 0, nextId: 1, entries: [] };
  state.ledger.liquid = REBIRTH_LIQUID;
  state.ledger.safe = 0;
  state.bank = { debt: 0, creditLimit: 1500 };
  state.bag = {};
  state.warehouses = {};
  state.farms = [];
  state.caravans = [];
  state.abode = null;
  state.guilds = null;
  state.court = null;
  c.heavenlyBoard = null;
  if (isPlainObject(state.worldSim)) {
    state.worldSim.playerBank = null;
    state.worldSim.playerStalls = [];
    recordBondOnRebirth(state);
    state.worldSim.lineage = null;
    state.worldSim.spies = [];
  }
  if (!isPlainObject(state.arena)) state.arena = {};
  state.arena.challengeCooldowns = {};
  state.arena.wins = 0;
  state.arena.clearedIds = [];
  state.activeSession = null;
}

function applyBoon(state, code, snapshots) {
  const c = state.cultivation;
  const p = state.player;
  switch (code) {
    case 'boon_root_plus':
      c.rootGrade = Math.min(5, int(c.rootGrade || 1) + 1);
      p.spiritRoot = getSpiritRootTier(c.rootGrade).nameVi;
      break;
    case 'boon_destiny_pts':
      p.destinyPoints = Math.max(0, int(p.destinyPoints)) + 2;
      break;
    case 'boon_wealth':
      state.ledger.liquid = num(state.ledger.liquid) + 400;
      break;
    case 'boon_keep_method':
      c.methods.learned[snapshots.method.code] = snapshots.method.entry;
      c.methods.primary = snapshots.method.code;
      break;
    case 'boon_keep_skill':
      state.social.learnedSkills.push(snapshots.skill.entry);
      state.social.equippedSkills.push(snapshots.skill.code);
      state.social.skillMastery[snapshots.skill.code] = { rank: 1, xp: 0, uses: 0 };
      break;
    case 'boon_dao_insight':
      c.daoInsights = int(c.daoInsights) + 2;
      c.foundation = num(c.foundation) + 8;
      break;
    case 'boon_ascended_dao':
      c.daoInsights = int(c.daoInsights) + 3;
      c.foundation = Math.min(100, num(c.foundation) + 15);
      c.ascendedDaoMark = true;
      break;
    case 'boon_beast_egg': {
      const b = p.beasts;
      const today = int(state.clock?.dayIndex);
      b.eggs.push({ id: b.nextId++, sourceKey: 'reincarnation', species: snapshots.beast.species, element: snapshots.beast.element, hatchDay: today + 3 });
      break;
    }
    case 'boon_heirloom_weapon': {
      const heirloom = snapshots.heirloom;
      if (!heirloom) break;
      const cityId = state.meta.startCityId;
      state.bag[cityId] ??= {};
      state.bag[cityId][heirloom.itemId] = (Number(state.bag[cityId][heirloom.itemId]) || 0) + 1;
      if (heirloom.provenance) {
        const record = structuredClone(heirloom.provenance);
        ensureChronicleFields(record);
        record.lives = (record.lives || 0) + 1;
        evaluateMilestones(record, int(state.clock?.dayIndex));
        state.player.gearProvenance.bagQueue[heirloom.itemId] = [record];
      }
      const memory = p.gearMemory = { natalItemId: heirloom.itemId, items: {}, stowed: {} };
      memory.stowed[String(heirloom.itemId)] = [{ grade: Math.floor(heirloom.grade / 2), tempered: heirloom.tempered, natal: true }];
      memory.items[String(heirloom.itemId)] = memory.stowed[String(heirloom.itemId)][0];
      break;
    }
    case 'boon_meridian_imprint':
      if (snapshots.meridian) imprintQiLane(state, snapshots.meridian.laneKey, snapshots.meridian);
      break;
    case 'boon_lifespan':
      c.reincarnationLifespanBonus = int(c.reincarnationLifespanBonus) + 15;
      break;
    default:
      break;
  }
}

const fail = (message) => ({ ok: false, message, messageVi: message, daysAdvanced: 0 });

function validateRebirth(state, boonCodes) {
  const r = ensureReincarnationState(state);
  if (!r.pendingDeath) return { error: 'Chưa tận một đời, chưa thể nhập luân hồi.' };
  const codes = normalizeBoonCodes(boonCodes);
  const unknown = codes.find((code) => !BOON_BY_CODE.has(code));
  if (unknown) return { error: `Phúc duyên luân hồi không hợp lệ: ${unknown}.` };
  const cost = codes.reduce((sum, code) => sum + BOON_BY_CODE.get(code).cost, 0);
  if (cost > r.points) return { error: `Điểm luân hồi không đủ (cần ${cost}, hiện có ${r.points}).` };
  const snapshots = {
    method: codes.includes('boon_keep_method') ? snapshotPrimaryMethod(state) : null,
    skill: codes.includes('boon_keep_skill') ? snapshotEquippedSkill(state) : null,
    beast: codes.includes('boon_beast_egg') ? snapshotStrongestBeast(state) : null,
    heirloom: codes.includes('boon_heirloom_weapon') ? snapshotHeirloomWeapon(state) : null,
    meridian: codes.includes('boon_meridian_imprint') ? snapshotMeridianImprint(state) : null
  };
  if (codes.includes('boon_keep_method') && !snapshots.method) return { error: 'Không có tâm pháp chủ tu để lưu giữ.' };
  if (codes.includes('boon_keep_skill') && !snapshots.skill) return { error: 'Không có tuyệt kỹ đang trang bị để lưu giữ.' };
  if (codes.includes('boon_beast_egg') && !snapshots.beast) return { error: 'Kiếp này chưa từng kết khế linh thú.' };
  return { r, codes, cost, snapshots };
}

export function confirmReincarnation(state, { boonCodes = [], newName = null } = {}) {
  const v = validateRebirth(state, boonCodes);
  if (v.error) return fail(v.error);
  const { r, codes, cost, snapshots } = v;
  r.points -= cost;
  r.lifeNumber += 1;
  r.pendingDeath = null;
  resetLifeState(state, r.lifeNumber, newName);
  for (const code of codes) applyBoon(state, code, snapshots);
  const appliedBoons = codes.map((code) => ({ code, nameVi: BOON_BY_CODE.get(code).nameVi, cost: BOON_BY_CODE.get(code).cost }));
  const boonVi = appliedBoons.length ? appliedBoons.map((b) => b.nameVi).join(', ') : 'không mang theo phúc duyên';
  const title = `Kiếp thứ ${r.lifeNumber} · Tái nhập hồng trần`;
  logLife(state, title, `${state.player.name ?? 'Lữ Khách'} chuyển thế, ${boonVi}. Còn ${r.points} Điểm luân hồi.`);
  return { ok: true, lifeNumber: r.lifeNumber, appliedBoons, remainingPoints: r.points, message: title, daysAdvanced: 0 };
}

export function getPastLivesView(state) {
  const r = ensureReincarnationState(state);
  return {
    lifeNumber: r.lifeNumber,
    points: r.points,
    totalPointsEarned: r.totalPointsEarned,
    pathRecords: r.pathRecords,
    pastLives: r.pastLives,
    pendingDeath: r.pendingDeath,
    availableBoons: REINCARNATION_BOONS.map((b) => ({ ...b, affordable: b.cost <= r.points }))
  };
}

function parseCommand(commandId) {
  const parts = String(commandId ?? '').split(':');
  if (parts[0] !== 'reincarnate') return null;
  return { action: parts[1] ?? '', arg: parts.slice(2).join(':') };
}

function causeFromCode(code) {
  return DEATH_CAUSES[String(code ?? '').trim()] ?? DEATH_CAUSES.old_age;
}

export function previewReincarnationCommand(state, commandId) {
  const cmd = parseCommand(commandId);
  if (!cmd) return fail('Lệnh luân hồi không hợp lệ.');
  const r = ensureReincarnationState(state);
  switch (cmd.action) {
    case 'preview_life':
      return { ok: true, lifeSummary: r.pendingDeath ?? buildLifePreview(state), message: 'Xem trước Thông Tin Một Đời.', daysAdvanced: 0 };
    case 'end_life': {
      if (r.pendingDeath) return fail('Một đời này đã khép lại.');
      const lifeSummary = buildLifeSummary(state, { causeVi: causeFromCode(cmd.arg) });
      return { ok: true, lifeSummary, message: `Khép lại một đời · +${lifeSummary.totalScore} Điểm luân hồi.`, daysAdvanced: 0 };
    }
    case 'rebirth': {
      const v = validateRebirth(state, cmd.arg);
      if (v.error) return fail(v.error);
      return { ok: true, cost: v.cost, boonCodes: v.codes, remainingPoints: v.r.points - v.cost, message: `Nhập luân hồi · tiêu ${v.cost} Điểm luân hồi.`, daysAdvanced: 0 };
    }
    case 'dismiss_summary':
      return r.pendingDeath ? { ok: true, message: 'Khép cuộn Thông Tin Một Đời.', daysAdvanced: 0 } : fail('Không có cuộn tổng kết nào.');
    default:
      return fail('Lệnh luân hồi không được hỗ trợ.');
  }
}

export function executeReincarnationCommand(state, commandId) {
  const cmd = parseCommand(commandId);
  if (!cmd) return fail('Lệnh luân hồi không hợp lệ.');
  const r = ensureReincarnationState(state);
  switch (cmd.action) {
    case 'preview_life':
      return previewReincarnationCommand(state, commandId);
    case 'end_life':
      return triggerLifeEnd(state, { causeVi: causeFromCode(cmd.arg) });
    case 'rebirth':
      return confirmReincarnation(state, { boonCodes: cmd.arg });
    case 'dismiss_summary':
      if (!r.pendingDeath) return fail('Không có cuộn tổng kết nào.');
      r.pendingDeath.isDismissed = true;
      return { ok: true, message: 'Đã khép cuộn Thông Tin Một Đời.', daysAdvanced: 0 };
    default:
      return fail('Lệnh luân hồi không được hỗ trợ.');
  }
}

export function renderReincarnationSection(state) {
  const r = ensureReincarnationState(state);
  const isEmpty = r.lifeNumber === 1 && r.pastLives.length === 0 && r.points === 0 && !r.pendingDeath;
  const rows = [];
  if (!isEmpty) {
    rows.push({ id: 'current', cells: [`Kiếp thứ ${r.lifeNumber} (hiện tại)`, `Tổng tích lũy ${r.totalPointsEarned}`, String(r.points)] });
    if (r.pendingDeath) {
      const d = r.pendingDeath;
      rows.push({ id: 'pending', cells: [d.titleVi, `${d.realmFullVi} · ${d.causeVi}`, `+${d.totalScore}`] });
    }
    for (const life of [...r.pastLives].reverse()) {
      const stamp = isPlainObject(life.stamp) ? life.stamp : {};
      rows.push({
        id: `life:${int(life.lifeNumber)}`,
        cells: [
          `Kiếp ${int(life.lifeNumber)} · ${String(life.nameVi ?? '')}`,
          `${String(life.realmFullVi ?? '')} · ${String(stamp.pathLabelVi ?? '')}${stamp.isNewRecord ? ' · Kỷ lục' : ''}`,
          String(int(life.totalScore))
        ]
      });
    }
  }
  return { heading: 'Luân Hồi & Phù Sinh Lục', columns: ['Kiếp số / Hạng mục', 'Thành tựu & Đạo lộ', 'Điểm luân hồi'], rows, viewMode: 'DefaultTable', isHiddenWhenEmpty: true };
}
