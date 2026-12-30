/**
 * Cultivation Methods (Tâm Pháp Chủ Tu & Phụ Tu — Vạn Kiếp Tu Tiên multi-slot style).
 * - 1 Primary slot (100% stats + Primary Passive) + 0..4 Auxiliary slots unlocked by realm tier (50% stats).
 * - Automatic resonance synergies when equipping matching or diverse multi-element sets.
 * - Deterministic comprehension from Seclusion, Meditation, Realm Exploration, Gates, and Stroll wonders (never mutates rngState).
 * - Layers 1..9 progression via active training or passive seclusion/meditation XP.
 * - Strict menu declutter: renders ONLY learned methods; completely hidden (`isHiddenWhenEmpty: true`) when none learned.
 * Pure ES2022 (Web runtime).
 */
import { SimError, ensureCultivationState, syncSubStage } from '../core/state.js';
import { clampFinite as clamp, logChronicle } from '../core/state-utils.js';
import { CULTIVATION_TIERS } from '../core/world-data.js';
import { hash32 } from './skills/catalog.js';

export const MAX_METHOD_LAYER = 9;

export const METHOD_LAYER_XP = Object.freeze([0, 30, 50, 75, 110, 150, 200, 260, 340, 0]);

export const COMPREHENSION_TIERS = Object.freeze([
  { min: 0, labelVi: 'Sơ Ngộ', slots: 1 },
  { min: 55, labelVi: 'Thông Hiểu', slots: 2 },
  { min: 75, labelVi: 'Tinh Thông', slots: 3 },
  { min: 90, labelVi: 'Xuất Thần', slots: 4 },
]);

export function comprehensionMeta(pct) {
  const clamped = clamp(Math.trunc(Number(pct) || 35), 35, 100);
  let tier = COMPREHENSION_TIERS[0];
  for (const t of COMPREHENSION_TIERS) {
    if (clamped >= t.min) tier = t;
  }
  return { pct: clamped, labelVi: tier.labelVi, slots: tier.slots };
}

export const METHOD_AFFIX_POOL = Object.freeze([
  // Khuyết (Flaw / Trade-off)
  { id: 'flaw_stagnant_meridian', tier: 'flaw', tierVi: 'Khuyết', nameVi: 'Kinh Mạch Tắc', summaryVi: '-6% tốc tu', bonuses: { expBonusPct: -6 } },
  { id: 'flaw_distracted_mind', tier: 'flaw', tierVi: 'Khuyết', nameVi: 'Tạp Niệm', summaryVi: '-5 Đạo Tâm', bonuses: { daoHeartBonus: -5 } },
  { id: 'flaw_blood_frenzy', tier: 'flaw', tierVi: 'Khuyết', nameVi: 'Sát Tâm Trỗi Dậy', summaryVi: '+12 chiến lực, +2 Tâm Ma/kỳ', bonuses: { combatBonus: 12, heartDemonGain: 2 } },
  { id: 'flaw_qi_drain', tier: 'flaw', tierVi: 'Khuyết', nameVi: 'Hao Nguyên', summaryVi: '+12% tốc tu, -12 linh khí tối đa', bonuses: { expBonusPct: 12, maxQiBonus: -12 } },
  { id: 'flaw_fatigue_strain', tier: 'flaw', tierVi: 'Khuyết', nameVi: 'Nội Tức Rối', summaryVi: '+6% mệt mỏi', bonuses: { fatigueReductionPct: -6 } },
  // Phàm (Mortal)
  { id: 'mortal_swift_qi', tier: 'mortal', tierVi: 'Phàm', nameVi: 'Tốc Nạp', summaryVi: '+4% tốc tu', bonuses: { expBonusPct: 4 } },
  { id: 'mortal_sharp_edge', tier: 'mortal', tierVi: 'Phàm', nameVi: 'Lợi Khí', summaryVi: '+4 chiến lực', bonuses: { combatBonus: 4 } },
  { id: 'mortal_deep_sea', tier: 'mortal', tierVi: 'Phàm', nameVi: 'Đan Điền Mở', summaryVi: '+6 linh khí tối đa', bonuses: { maxQiBonus: 6 } },
  { id: 'mortal_calm_breath', tier: 'mortal', tierVi: 'Phàm', nameVi: 'Dưỡng Sinh', summaryVi: '+4 năm thọ', bonuses: { lifespanBonus: 4 } },
  // Linh (Spirit)
  { id: 'spirit_fast_flow', tier: 'spirit', tierVi: 'Linh', nameVi: 'Chu Thiên Thông', summaryVi: '+9% tốc tu', bonuses: { expBonusPct: 9 } },
  { id: 'spirit_sword_intent', tier: 'spirit', tierVi: 'Linh', nameVi: 'Linh Ý Trảm Yêu', summaryVi: '+9 chiến lực', bonuses: { combatBonus: 9 } },
  { id: 'spirit_dao_heart', tier: 'spirit', tierVi: 'Linh', nameVi: 'Đạo Tâm Kiên', summaryVi: '+6 Đạo Tâm', bonuses: { daoHeartBonus: 6 } },
  { id: 'spirit_longevity', tier: 'spirit', tierVi: 'Linh', nameVi: 'Thanh Xuân', summaryVi: '+10 năm thọ', bonuses: { lifespanBonus: 10 } },
  { id: 'spirit_light_body', tier: 'spirit', tierVi: 'Linh', nameVi: 'Khinh Linh', summaryVi: '-8% mệt mỏi', bonuses: { fatigueReductionPct: 8 } },
  // Cực Phẩm (Supreme)
  { id: 'supreme_origin_nourish', tier: 'supreme', tierVi: 'Cực Phẩm', nameVi: 'Chân Nguyên Tự Dưỡng', summaryVi: '+16% tốc tu', bonuses: { expBonusPct: 16 } },
  { id: 'supreme_peerless_intent', tier: 'supreme', tierVi: 'Cực Phẩm', nameVi: 'Kiếm Tâm Thông Minh', summaryVi: '+16 chiến lực', bonuses: { combatBonus: 16 } },
  { id: 'supreme_heaven_aegis', tier: 'supreme', tierVi: 'Cực Phẩm', nameVi: 'Thiên Đạo Hộ Mệnh', summaryVi: '+12 Đạo Tâm', bonuses: { daoHeartBonus: 12 } },
  { id: 'supreme_immortal_bone', tier: 'supreme', tierVi: 'Cực Phẩm', nameVi: 'Trường Sinh Cốt', summaryVi: '+20 năm thọ', bonuses: { lifespanBonus: 20 } },
  { id: 'supreme_ocean_qi', tier: 'supreme', tierVi: 'Cực Phẩm', nameVi: 'Khí Hải Vô Biên', summaryVi: '+22 linh khí tối đa', bonuses: { maxQiBonus: 22 } },
  { id: 'supreme_pure_heart', tier: 'supreme', tierVi: 'Cực Phẩm', nameVi: 'Tịnh Tâm Minh Cảnh', summaryVi: '-3 Tâm Ma & -3 Đan Độc/kỳ', bonuses: { heartDemonRelief: 3, toxicityRelief: 3 } },
]);

const AFFIX_BY_ID = new Map(METHOD_AFFIX_POOL.map((a) => [a.id, a]));
const AFFIXES_BY_TIER = Object.freeze({
  flaw: METHOD_AFFIX_POOL.filter((a) => a.tier === 'flaw'),
  mortal: METHOD_AFFIX_POOL.filter((a) => a.tier === 'mortal'),
  spirit: METHOD_AFFIX_POOL.filter((a) => a.tier === 'spirit'),
  supreme: METHOD_AFFIX_POOL.filter((a) => a.tier === 'supreme'),
});

export function findMethodAffix(id) {
  return AFFIX_BY_ID.get(String(id ?? '').trim()) ?? null;
}

function bagQty(state, cityId, itemId) {
  const bag = state?.bag?.[cityId];
  if (!bag) return 0;
  return Math.max(0, Math.trunc(Number(bag[itemId] ?? bag[String(itemId)] ?? 0)));
}

function consumeBagItem(state, cityId, itemId, qty = 1) {
  if (!state.bag || typeof state.bag !== 'object') state.bag = {};
  if (!state.bag[cityId] || typeof state.bag[cityId] !== 'object') state.bag[cityId] = {};
  const have = bagQty(state, cityId, itemId);
  if (have < qty) return false;
  const next = have - qty;
  delete state.bag[cityId][itemId];
  delete state.bag[cityId][String(itemId)];
  if (next > 0) state.bag[cityId][itemId] = next;
  return true;
}

function rollInitialComprehension(state, def) {
  const c = state?.cultivation ?? {};
  const attrs = state?.player?.attributes ?? {};
  const intStat = Number(attrs.int ?? 50);
  const lckStat = Number(attrs.lck ?? 50);
  const insights = Math.max(0, Math.trunc(Number(c.daoInsights) || 0));
  const affinityBonus = c.daoPath && def?.daoAffinities?.includes(c.daoPath) ? 10 : 0;
  const variance = (hash32(`method_comp:${state?.meta?.seed ?? 1}:${def?.code ?? ''}:${state?.clock?.dayIndex ?? 0}`) % 28) - 12;
  const raw = 50 + Math.round((intStat - 50) * 0.45) + Math.round((lckStat - 50) * 0.25) + Math.min(18, insights * 3) + affinityBonus + variance;
  return clamp(raw, 35, 100);
}

function rollMethodAffix(state, code, slotIndex, comprehensionPct, { attempt = 0, existingIds = [], forbidFlaw = false } = {}) {
  const pct = clamp(Math.trunc(Number(comprehensionPct) || 35), 35, 100);
  let flawW;
  let mortalW;
  let spiritW;
  let supremeW;
  if (pct < 55) {
    flawW = 35; mortalW = 40; spiritW = 20; supremeW = 5;
  } else if (pct < 75) {
    flawW = 22; mortalW = 31; spiritW = 35; supremeW = 12;
  } else if (pct < 90) {
    flawW = 10; mortalW = 23; spiritW = 45; supremeW = 22;
  } else {
    flawW = 3; mortalW = 12; spiritW = 45; supremeW = 40;
  }
  if (forbidFlaw && flawW > 0) {
    const toSpirit = Math.ceil(flawW / 2);
    const toMortal = flawW - toSpirit;
    spiritW += toSpirit;
    mortalW += toMortal;
    flawW = 0;
  }

  const baseKey = `method_affix:${state?.meta?.seed ?? 1}:${code}:${slotIndex}:${attempt}`;
  const tierRoll = hash32(`${baseKey}:tier`) % 100;
  let tier = 'supreme';
  if (tierRoll < flawW) tier = 'flaw';
  else if (tierRoll < flawW + mortalW) tier = 'mortal';
  else if (tierRoll < flawW + mortalW + spiritW) tier = 'spirit';

  const existingSet = new Set(existingIds);
  const fullPool = AFFIXES_BY_TIER[tier];
  const available = fullPool.filter((a) => !existingSet.has(a.id));
  const pickPool = available.length > 0 ? available : fullPool;
  return pickPool[hash32(`${baseKey}:pick`) % pickPool.length];
}

function syncUnlockedAffixes(state, code, entry) {
  const targetSlots = comprehensionMeta(entry.comprehensionPct).slots;
  if (!Array.isArray(entry.affixes)) entry.affixes = [];
  entry.affixes = entry.affixes.filter((id) => AFFIX_BY_ID.has(id));
  const newlyUnlocked = [];
  while (entry.affixes.length < targetSlots) {
    const slotIdx = entry.affixes.length;
    const picked = rollMethodAffix(state, code, slotIdx, entry.comprehensionPct, {
      attempt: 0,
      existingIds: entry.affixes,
    });
    entry.affixes.push(picked.id);
    newlyUnlocked.push(picked);
  }
  return newlyUnlocked;
}

export const METHOD_GRADES = Object.freeze({
  pham: { labelVi: 'Phàm giai', rarity: 'common' },
  hoang: { labelVi: 'Hoàng giai', rarity: 'uncommon' },
  huyen: { labelVi: 'Huyền giai', rarity: 'rare' },
  dia: { labelVi: 'Địa giai', rarity: 'epic' },
  thien: { labelVi: 'Thiên giai', rarity: 'legendary' },
});

export const CULTIVATION_METHODS = Object.freeze([
  {
    code: 'basic_qi_breath',
    nameVi: 'Thổ Nạp Dẫn Khí Quyết',
    grade: 'pham',
    element: 'hư',
    elementVi: 'Hư',
    minRealmTier: 0,
    sources: ['seclude', 'meditate', 'stroll'],
    daoAffinities: [],
    bonuses: { expBonusPct: 8, maxQiBonus: 8 },
    primaryPassiveVi: 'Chủ Tu: Mỗi đợt bế quan thu thêm +3 linh khí và tĩnh tâm.',
    descVi: 'Pháp môn thổ nạp căn bản, dẫn linh khí thiên địa vào đan điền ổn định.',
  },
  {
    code: 'green_wood_longevity',
    nameVi: 'Thanh Mộc Trường Xuân Công',
    grade: 'hoang',
    element: 'mộc',
    elementVi: 'Mộc',
    minRealmTier: 0,
    sources: ['seclude', 'meditate', 'stroll', 'explore'],
    daoAffinities: ['beast', 'alchemy'],
    bonuses: { expBonusPct: 12, lifespanBonus: 12, fatigueReductionPct: 8 },
    primaryPassiveVi: 'Chủ Tu: Dưỡng sinh trường thọ (+12 năm thọ nền) và giảm mệt khi bế quan.',
    descVi: 'Mượn sinh cơ thanh mộc bồi bổ kinh mạch, kéo dài thọ nguyên và giữ khí huyết sung mãn.',
  },
  {
    code: 'tai_xuan_sword',
    nameVi: 'Thái Huyền Kiếm Quyết',
    grade: 'hoang',
    element: 'kim',
    elementVi: 'Kim',
    minRealmTier: 0,
    sources: ['seclude', 'gate', 'explore'],
    daoAffinities: ['sword', 'forging'],
    bonuses: { combatBonus: 10, expBonusPct: 10 },
    primaryPassiveVi: 'Chủ Tu: Kiếm ý dưỡng thân, tăng mạnh sát thương trừ yêu.',
    descVi: 'Lấy kiếm khí rèn kinh mạch, mỗi chu thiên vận chuyển đều mài sắc phong mang.',
  },
  {
    code: 'iron_body_sutra',
    nameVi: 'Kim Cang Luyện Thể Kinh',
    grade: 'hoang',
    element: 'thổ',
    elementVi: 'Thổ',
    minRealmTier: 0,
    sources: ['seclude', 'gate', 'explore'],
    daoAffinities: ['body'],
    bonuses: { combatBonus: 9, lifespanBonus: 8, fatigueReductionPct: 10 },
    primaryPassiveVi: 'Chủ Tu: Đúc thể như kim cang, giảm hao mệt trên đường dài.',
    descVi: 'Rèn gân cốt bằng địa mạch hậu thổ, thân thể cứng cỏi khó bị ngoại thương.',
  },
  {
    code: 'clear_heart_mantra',
    nameVi: 'Huyền Minh Tĩnh Tâm Kinh',
    grade: 'huyen',
    element: 'thủy',
    elementVi: 'Thủy',
    minRealmTier: 1,
    sources: ['meditate', 'explore', 'stroll', 'seclude'],
    daoAffinities: ['formation', 'talisman'],
    bonuses: { expBonusPct: 15, daoHeartBonus: 8, heartDemonRelief: 3 },
    primaryPassiveVi: 'Chủ Tu: Gột rửa tâm ma mỗi lần bế quan/tĩnh tọa và vững Đạo Tâm độ kiếp.',
    descVi: 'Như mặt nước hàn đàm không gợn sóng, hóa giải tạp niệm và tâm ma.',
  },
  {
    code: 'crimson_flame_alchemy',
    nameVi: 'Xích Viêm Luyện Đan Quyết',
    grade: 'huyen',
    element: 'hỏa',
    elementVi: 'Hỏa',
    minRealmTier: 1,
    sources: ['seclude', 'explore', 'meditate'],
    daoAffinities: ['alchemy', 'forging'],
    bonuses: { expBonusPct: 14, maxQiBonus: 18, toxicityRelief: 3 },
    primaryPassiveVi: 'Chủ Tu: Chân hỏa tự thiêu đan độc trong kinh mạch khi bế quan.',
    descVi: 'Ngưng tụ một sợi xích viêm trong khí hải, vừa trợ luyện đan vừa luyện hóa tạp chất.',
  },
  {
    code: 'wind_cloud_step',
    nameVi: 'Phong Vân Ngự Khí Quyết',
    grade: 'huyen',
    element: 'mộc',
    elementVi: 'Mộc',
    minRealmTier: 1,
    sources: ['stroll', 'explore', 'seclude'],
    daoAffinities: ['merchant', 'talisman'],
    bonuses: { combatBonus: 12, maxQiBonus: 16, expBonusPct: 12 },
    primaryPassiveVi: 'Chủ Tu: Khí mạch khinh linh, công thủ linh hoạt và nạp linh khí dồi dào.',
    descVi: 'Ngự gió cưỡi mây, hành khí nhẹ tựa hồng mao nhưng xuất thủ nhanh như chớp.',
  },
  {
    code: 'nine_thunder_body',
    nameVi: 'Cửu Tiêu Dẫn Lôi Quyết',
    grade: 'dia',
    element: 'lôi',
    elementVi: 'Lôi',
    minRealmTier: 2,
    sources: ['gate', 'explore', 'meditate'],
    daoAffinities: ['sword', 'talisman', 'body'],
    bonuses: { combatBonus: 20, expBonusPct: 18, maxQiBonus: 20 },
    primaryPassiveVi: 'Chủ Tu: Dẫn thiên lôi tôi thể, uy lực trừ yêu và phong ấn Liệt Phùng cực thịnh.',
    descVi: 'Cảm ứng lôi đình chín tầng trời, dùng điện quang đánh thông kỳ kinh bát mạch.',
  },
  {
    code: 'five_elements_origin',
    nameVi: 'Ngũ Hành Quy Nguyên Kinh',
    grade: 'dia',
    element: 'hư',
    elementVi: 'Hư',
    minRealmTier: 2,
    sources: ['explore', 'meditate', 'seclude'],
    daoAffinities: ['formation', 'alchemy', 'merchant'],
    bonuses: { expBonusPct: 22, daoHeartBonus: 12, maxQiBonus: 25 },
    primaryPassiveVi: 'Chủ Tu: Điều hòa ngũ hành, tăng mạnh tốc độ tu hành và Đạo Tâm đột phá.',
    descVi: 'Ngũ hành tương sinh tuần hoàn bất tận, tạo nền căn cơ sâu dày cho đại đạo.',
  },
  {
    code: 'blood_demon_art',
    nameVi: 'Huyết Sát Ma Công',
    grade: 'dia',
    element: 'hỏa',
    elementVi: 'Hỏa',
    minRealmTier: 2,
    sources: ['gate', 'explore'],
    daoAffinities: ['sword', 'body'],
    bonuses: { combatBonus: 28, expBonusPct: 20, heartDemonGain: 2 },
    primaryPassiveVi: 'Chủ Tu: Sát phạt vô song (+28 chiến lực nền), nhưng mỗi kỳ bế quan sinh nhẹ tâm ma.',
    descVi: 'Ma đạo tuyệt học luyện hóa sát khí thành tu vi, uy lực kinh thiên nhưng dễ động tâm ma.',
  },
  {
    code: 'immortal_longevity_canon',
    nameVi: 'Trường Sinh Thái Ất Kinh',
    grade: 'thien',
    element: 'mộc',
    elementVi: 'Mộc',
    minRealmTier: 3,
    sources: ['explore', 'stroll', 'meditate'],
    daoAffinities: ['alchemy', 'beast', 'formation'],
    bonuses: { expBonusPct: 28, lifespanBonus: 35, daoHeartBonus: 16, maxQiBonus: 35 },
    primaryPassiveVi: 'Chủ Tu: Thái Ất trường sinh, thọ nguyên kéo dài vượt phàm tục và đạo tâm viên dung.',
    descVi: 'Tiên gia thượng thừa tâm pháp, lấy Thái Ất sinh khí dưỡng nguyên thần bất diệt.',
  },
  {
    code: 'void_primordial_scripture',
    nameVi: 'Hỗn Độn Thái Sơ Chân Kinh',
    grade: 'thien',
    element: 'hư',
    elementVi: 'Hư',
    minRealmTier: 3,
    sources: ['gate', 'explore', 'meditate'],
    daoAffinities: ['sword', 'talisman', 'forging', 'body'],
    bonuses: { combatBonus: 30, expBonusPct: 30, daoHeartBonus: 18, maxQiBonus: 40 },
    primaryPassiveVi: 'Chủ Tu: Thái Sơ hỗn độn bao dung vạn pháp, đẩy chiến lực và tốc tu lên đỉnh phong.',
    descVi: 'Chân kinh cổ xưa diễn hóa từ hỗn độn sơ khai, một bộ trấn áp quần pháp.',
  },
]);

const METHOD_BY_CODE = new Map(CULTIVATION_METHODS.map((m) => [m.code, m]));

export const METHOD_RESONANCES = Object.freeze([
  {
    code: 'five_elements_harmony',
    nameVi: 'Vạn Pháp Tương Sinh',
    check: (equippedDefs) => new Set(equippedDefs.map((d) => d.element)).size >= 3,
    bonuses: { expBonusPct: 12, daoHeartBonus: 8, maxQiBonus: 15 },
    descVi: 'Trang bị ≥3 bộ công pháp khác hệ: +12% tốc tu, +8 Đạo Tâm, +15 linh khí tối đa.',
  },
  {
    code: 'sword_body_union',
    nameVi: 'Kiếm Thể Hợp Nhất',
    check: (equippedDefs) => equippedDefs.some((d) => d.element === 'kim' || d.element === 'lôi')
      && equippedDefs.some((d) => d.element === 'thổ' || d.element === 'hỏa'),
    bonuses: { combatBonus: 14, fatigueReductionPct: 8 },
    descVi: 'Kết hợp công pháp Kim/Lôi cùng Thổ/Hỏa: +14 chiến lực, -8% mệt mỏi.',
  },
  {
    code: 'longevity_serenity',
    nameVi: 'Trường Xuân Tĩnh Đạo',
    check: (equippedDefs) => equippedDefs.some((d) => d.element === 'mộc')
      && equippedDefs.some((d) => d.element === 'thủy' || d.element === 'hư'),
    bonuses: { lifespanBonus: 12, expBonusPct: 8, heartDemonRelief: 2 },
    descVi: 'Kết hợp công pháp Mộc cùng Thủy/Hư: +12 năm thọ nguyên, +8% tốc tu, gột tâm ma.',
  },
]);

export function findCultivationMethod(code) {
  return METHOD_BY_CODE.get(String(code ?? '').trim()) ?? null;
}

/** Max auxiliary method slots unlocked by realm tier (Vạn Kiếp Tu Tiên multi-gongfa progression). */
export function maxAuxMethodSlots(state) {
  const tier = Math.max(0, Math.trunc(Number(state?.cultivation?.realmTier) || 0));
  return Math.min(4, tier); // 0 at Mortal, 1 at Luyện Khí, 2 at Trúc Cơ, 3 at Kim Đan, 4 at Nguyên Anh+
}

export function ensureCultivationMethodsState(state) {
  const c = ensureCultivationState(state);
  if (!c.methods || typeof c.methods !== 'object') {
    c.methods = {
      primary: null,
      aux: [],
      learned: {},
      discoveryAttempts: 0,
    };
  }
  const m = c.methods;
  if (!m.learned || typeof m.learned !== 'object') m.learned = {};
  if (!Array.isArray(m.aux)) m.aux = [];
  m.discoveryAttempts = Math.max(0, Math.trunc(Number(m.discoveryAttempts) || 0));

  // Sanitize learned records
  for (const code of Object.keys(m.learned)) {
    if (!METHOD_BY_CODE.has(code)) {
      delete m.learned[code];
      continue;
    }
    const entry = m.learned[code];
    const def = METHOD_BY_CODE.get(code);
    const layer = clamp(Math.trunc(Number(entry?.layer) || 1), 1, MAX_METHOD_LAYER);
    const maxXp = METHOD_LAYER_XP[layer] || 0;
    const xp = layer >= MAX_METHOD_LAYER ? 0 : clamp(Math.trunc(Number(entry?.xp) || 0), 0, maxXp);
    const hasComp = entry?.comprehensionPct != null && Number.isFinite(Number(entry.comprehensionPct));
    const comprehensionPct = hasComp
      ? clamp(Math.trunc(Number(entry.comprehensionPct)), 35, 100)
      : rollInitialComprehension(state, def);
    const nextEntry = {
      layer,
      xp,
      learnedDay: Math.trunc(Number(entry?.learnedDay) || 0),
      sourceVi: String(entry?.sourceVi || 'Tự lĩnh ngộ'),
      comprehensionPct,
      affixes: Array.isArray(entry?.affixes) ? entry.affixes.filter((id) => AFFIX_BY_ID.has(id)) : [],
      reforgeCount: Math.max(0, Math.trunc(Number(entry?.reforgeCount) || 0)),
    };
    syncUnlockedAffixes(state, code, nextEntry);
    m.learned[code] = nextEntry;
  }

  // Sanitize primary & aux slots
  if (m.primary && !m.learned[m.primary]) m.primary = null;
  const maxAux = maxAuxMethodSlots(state);
  const seen = new Set(m.primary ? [m.primary] : []);
  m.aux = m.aux
    .map((code) => String(code ?? '').trim())
    .filter((code) => {
      if (!code || !m.learned[code] || seen.has(code)) return false;
      seen.add(code);
      return true;
    })
    .slice(0, maxAux);

  return m;
}

function layerScale(layer) {
  return 1 + (clamp(Math.trunc(Number(layer) || 1), 1, MAX_METHOD_LAYER) - 1) * 0.12;
}

export function computeMethodBonuses(state) {
  const m = ensureCultivationMethodsState(state);
  const totals = {
    expBonusPct: 0,
    combatBonus: 0,
    maxQiBonus: 0,
    daoHeartBonus: 0,
    lifespanBonus: 0,
    fatigueReductionPct: 0,
    heartDemonRelief: 0,
    toxicityRelief: 0,
    heartDemonGain: 0,
    resonances: [],
    equippedCount: 0,
    primaryDef: null,
  };

  const equippedDefs = [];
  const applySlot = (code, weight) => {
    const def = METHOD_BY_CODE.get(code);
    const prog = m.learned[code];
    if (!def || !prog) return;
    equippedDefs.push(def);
    const scale = layerScale(prog.layer) * weight;
    const b = def.bonuses || {};
    if (b.expBonusPct) totals.expBonusPct += Math.round(b.expBonusPct * scale);
    if (b.combatBonus) totals.combatBonus += Math.round(b.combatBonus * scale);
    if (b.maxQiBonus) totals.maxQiBonus += Math.round(b.maxQiBonus * scale);
    if (b.daoHeartBonus) totals.daoHeartBonus += Math.round(b.daoHeartBonus * scale);
    if (b.lifespanBonus) totals.lifespanBonus += Math.round(b.lifespanBonus * scale);
    if (b.fatigueReductionPct) totals.fatigueReductionPct += Math.round(b.fatigueReductionPct * scale);
    if (weight >= 1) {
      if (b.heartDemonRelief) totals.heartDemonRelief += b.heartDemonRelief;
      if (b.toxicityRelief) totals.toxicityRelief += b.toxicityRelief;
      if (b.heartDemonGain) totals.heartDemonGain += b.heartDemonGain;
      totals.primaryDef = def;
    }
    for (const affixId of prog.affixes || []) {
      const affix = AFFIX_BY_ID.get(affixId);
      const ab = affix?.bonuses;
      if (!ab) continue;
      if (ab.expBonusPct) totals.expBonusPct += Math.round(ab.expBonusPct * weight);
      if (ab.combatBonus) totals.combatBonus += Math.round(ab.combatBonus * weight);
      if (ab.maxQiBonus) totals.maxQiBonus += Math.round(ab.maxQiBonus * weight);
      if (ab.daoHeartBonus) totals.daoHeartBonus += Math.round(ab.daoHeartBonus * weight);
      if (ab.lifespanBonus) totals.lifespanBonus += Math.round(ab.lifespanBonus * weight);
      if (ab.fatigueReductionPct) totals.fatigueReductionPct += Math.round(ab.fatigueReductionPct * weight);
      if (ab.heartDemonRelief) totals.heartDemonRelief += ab.heartDemonRelief;
      if (ab.toxicityRelief) totals.toxicityRelief += ab.toxicityRelief;
      if (ab.heartDemonGain) totals.heartDemonGain += ab.heartDemonGain;
    }
  };

  if (m.primary) applySlot(m.primary, 1.0);
  for (const auxCode of m.aux) applySlot(auxCode, 0.5);

  totals.equippedCount = equippedDefs.length;
  for (const res of METHOD_RESONANCES) {
    if (res.check(equippedDefs)) {
      totals.resonances.push({ code: res.code, nameVi: res.nameVi, descVi: res.descVi });
      const b = res.bonuses;
      if (b.expBonusPct) totals.expBonusPct += b.expBonusPct;
      if (b.combatBonus) totals.combatBonus += b.combatBonus;
      if (b.maxQiBonus) totals.maxQiBonus += b.maxQiBonus;
      if (b.daoHeartBonus) totals.daoHeartBonus += b.daoHeartBonus;
      if (b.lifespanBonus) totals.lifespanBonus += b.lifespanBonus;
      if (b.fatigueReductionPct) totals.fatigueReductionPct += b.fatigueReductionPct;
      if (b.heartDemonRelief) totals.heartDemonRelief += b.heartDemonRelief;
    }
  }
  totals.expBonusPct = Math.max(0, totals.expBonusPct);
  totals.combatBonus = Math.max(0, totals.combatBonus);
  totals.maxQiBonus = Math.max(0, totals.maxQiBonus);
  totals.daoHeartBonus = Math.max(0, totals.daoHeartBonus);
  totals.lifespanBonus = Math.max(0, totals.lifespanBonus);
  totals.fatigueReductionPct = clamp(totals.fatigueReductionPct, -20, 35);

  // Sync cached bonuses onto state.cultivation so core/state.js & qiCap read without circular imports
  const c = state.cultivation;
  if (c && typeof c === 'object') {
    c.methodLifespanBonus = totals.lifespanBonus;
    c.methodQiBonus = totals.maxQiBonus;
  }
  return totals;
}

export function learnCultivationMethod(state, code, sourceVi = 'Tự lĩnh ngộ') {
  const def = findCultivationMethod(code);
  if (!def) throw new SimError('method.unknown', 'Không tìm thấy bộ tâm pháp này.');
  const m = ensureCultivationMethodsState(state);
  if (m.learned[def.code]) {
    return { learned: false, method: def, autoSlot: null };
  }
  const comprehensionPct = rollInitialComprehension(state, def);
  const newEntry = {
    layer: 1,
    xp: 0,
    learnedDay: state.clock?.dayIndex ?? 0,
    sourceVi,
    comprehensionPct,
    affixes: [],
    reforgeCount: 0,
  };
  syncUnlockedAffixes(state, def.code, newEntry);
  m.learned[def.code] = newEntry;
  let autoSlot = null;
  if (!m.primary) {
    m.primary = def.code;
    autoSlot = 'primary';
  } else if (m.aux.length < maxAuxMethodSlots(state)) {
    m.aux.push(def.code);
    autoSlot = 'aux';
  }
  computeMethodBonuses(state);
  const meta = comprehensionMeta(newEntry.comprehensionPct);
  logChronicle(
    state,
    `Lĩnh ngộ tâm pháp: ${def.nameVi}`,
    `Từ ${sourceVi} đốn ngộ ${def.nameVi} (${METHOD_GRADES[def.grade].labelVi}) · Lĩnh hội ${newEntry.comprehensionPct}% (${meta.slots} dòng)${autoSlot === 'primary' ? ', đã vận làm Chủ Tu' : autoSlot === 'aux' ? ', đã lắp vào ô Phụ Tu' : ''}.`
  );
  return { learned: true, method: def, autoSlot, comprehensionPct: newEntry.comprehensionPct, affixes: newEntry.affixes.slice() };
}

/**
 * Deterministic comprehension roll on seclusion/meditation/explore/gate/stroll.
 * Never mutates state.rngState so existing seeded tests remain 100% deterministic.
 */
export function tryDiscoverCultivationMethod(state, { source = 'seclude', days = 1, sourceLabelVi = '' } = {}) {
  const m = ensureCultivationMethodsState(state);
  const c = ensureCultivationState(state);
  const tier = Math.max(0, Math.trunc(Number(c.realmTier) || 0));
  const pool = CULTIVATION_METHODS.filter(
    (def) => !m.learned[def.code] && tier >= def.minRealmTier && def.sources.includes(source)
  );
  if (pool.length === 0) return null;

  const learnedCount = Object.keys(m.learned).length;
  const intStat = Number(state.player?.attributes?.int ?? 50);
  const insights = Number(c.daoInsights ?? 0);
  const baseBySource = { seclude: 160, meditate: 240, explore: 320, gate: 280, stroll: 220 };
  const base = baseBySource[source] ?? 180;
  const dayBonus = source === 'seclude' ? Math.min(260, Math.max(0, days - 1) * 18) : 0;
  const intBonus = Math.max(0, Math.round((intStat - 45) * 4));
  const insightBonus = Math.min(180, insights * 30);
  const pityBonus = m.discoveryAttempts * (learnedCount === 0 ? 180 : 90);
  const chancePermille = clamp(base + dayBonus + intBonus + insightBonus + pityBonus - learnedCount * 35, 80, 960);

  const key = `method_discover:${state.meta?.seed ?? 1}:${state.clock?.dayIndex ?? 0}:${source}:${m.discoveryAttempts}:${learnedCount}`;
  const roll = (hash32(key) % 1000) + 1;

  if (roll > chancePermille) {
    m.discoveryAttempts += 1;
    return null;
  }

  // Prefer dao-path matching method when available
  const daoMatches = c.daoPath ? pool.filter((def) => def.daoAffinities.includes(c.daoPath)) : [];
  const pickPool = daoMatches.length > 0 ? daoMatches : pool;
  const picked = pickPool[hash32(`${key}:pick`) % pickPool.length];
  m.discoveryAttempts = 0;

  const defaultSourceLabels = {
    seclude: 'Bế quan tĩnh ngộ',
    meditate: 'Tĩnh tọa Huyền Cảnh',
    explore: 'Kỳ ngộ Bí Cảnh',
    gate: 'Phong ấn Liệt Phùng',
    stroll: 'Kỳ ngộ du ngoạn',
  };
  return learnCultivationMethod(state, picked.code, sourceLabelVi || defaultSourceLabels[source] || 'Tự lĩnh ngộ');
}

function addMethodXp(state, code, xpGain) {
  const m = ensureCultivationMethodsState(state);
  const entry = m.learned[code];
  if (!entry || entry.layer >= MAX_METHOD_LAYER) {
    return { leveledUp: false, layer: entry?.layer ?? 1, layersGained: 0, newlyUnlocked: [] };
  }
  let { layer, xp } = entry;
  xp += Math.max(0, Math.trunc(Number(xpGain) || 0));
  let layersGained = 0;
  while (layer < MAX_METHOD_LAYER) {
    const need = METHOD_LAYER_XP[layer];
    if (xp >= need) {
      xp -= need;
      layer += 1;
      layersGained += 1;
    } else {
      break;
    }
  }
  if (layer >= MAX_METHOD_LAYER) xp = 0;
  entry.layer = layer;
  entry.xp = xp;
  let newlyUnlocked = [];
  if (layersGained > 0) {
    entry.comprehensionPct = clamp((entry.comprehensionPct || 35) + layersGained * 2, 35, 100);
    newlyUnlocked = syncUnlockedAffixes(state, code, entry);
  }
  return { leveledUp: layersGained > 0, layer, xp, layersGained, newlyUnlocked };
}

/** Passive layer progression for equipped methods during seclusion or meditation. */
export function advanceEquippedMethodsXp(state, baseXp = 12) {
  const m = ensureCultivationMethodsState(state);
  const ups = [];
  const check = (code, xpAmount) => {
    const r = addMethodXp(state, code, xpAmount);
    if (!r.leveledUp) return;
    const affixNote = r.newlyUnlocked?.length > 0
      ? ` (mở Đạo Vận: ${r.newlyUnlocked.map((a) => a.nameVi).join(', ')})`
      : '';
    ups.push(`${findCultivationMethod(code)?.nameVi} → Tầng ${r.layer}${affixNote}`);
  };
  if (m.primary) check(m.primary, baseXp);
  for (const auxCode of m.aux) check(auxCode, Math.max(3, Math.round(baseXp * 0.45)));
  if (ups.length > 0) computeMethodBonuses(state);
  return ups;
}

export function equipPrimaryMethod(state, code) {
  const def = findCultivationMethod(code);
  if (!def) throw new SimError('method.unknown', 'Không tìm thấy bộ tâm pháp này.');
  const m = ensureCultivationMethodsState(state);
  if (!m.learned[def.code]) throw new SimError('method.not_learned', `Chưa lĩnh ngộ ${def.nameVi}.`);
  if (m.primary === def.code) throw new SimError('method.already_primary', `${def.nameVi} đang là Tâm Pháp Chủ Tu rồi.`);

  const prevPrimary = m.primary;
  // Remove target from aux if it was there
  m.aux = m.aux.filter((c) => c !== def.code);
  m.primary = def.code;
  // Demote previous primary into aux if slot available
  if (prevPrimary && m.aux.length < maxAuxMethodSlots(state) && !m.aux.includes(prevPrimary)) {
    m.aux.unshift(prevPrimary);
  }
  computeMethodBonuses(state);
  return {
    ok: true,
    message: `Đã chuyển ${def.nameVi} (Tầng ${m.learned[def.code].layer}) làm Tâm Pháp Chủ Tu (100% uy lực).`,
    daysAdvanced: 0,
  };
}

export function equipAuxMethod(state, code) {
  const def = findCultivationMethod(code);
  if (!def) throw new SimError('method.unknown', 'Không tìm thấy bộ tâm pháp này.');
  const m = ensureCultivationMethodsState(state);
  if (!m.learned[def.code]) throw new SimError('method.not_learned', `Chưa lĩnh ngộ ${def.nameVi}.`);
  if (m.primary === def.code) throw new SimError('method.is_primary', `${def.nameVi} đang là Chủ Tu.`);
  if (m.aux.includes(def.code)) throw new SimError('method.already_aux', `${def.nameVi} đã được lắp ở ô Phụ Tu.`);
  const maxAux = maxAuxMethodSlots(state);
  if (maxAux <= 0) {
    throw new SimError('method.aux_locked', 'Cần đạt Luyện Khí (bậc 1) để mở ô Tâm Pháp Phụ Tu đầu tiên.');
  }
  if (m.aux.length >= maxAux) {
    throw new SimError('method.aux_full', `Đã đầy ${maxAux}/${maxAux} ô Phụ Tu. Hãy tháo bớt một bộ hoặc đột phá cảnh giới để mở thêm ô.`);
  }
  m.aux.push(def.code);
  computeMethodBonuses(state);
  return {
    ok: true,
    message: `Đã lắp ${def.nameVi} (Tầng ${m.learned[def.code].layer}) vào ô Phụ Tu (${m.aux.length}/${maxAux}, +50% hiệu lực).`,
    daysAdvanced: 0,
  };
}

export function unequipMethod(state, code) {
  const def = findCultivationMethod(code);
  if (!def) throw new SimError('method.unknown', 'Không tìm thấy bộ tâm pháp này.');
  const m = ensureCultivationMethodsState(state);
  if (m.primary === def.code) {
    m.primary = m.aux.shift() ?? null;
    computeMethodBonuses(state);
    return {
      ok: true,
      message: `Đã tháo ${def.nameVi} khỏi ô Chủ Tu${m.primary ? ` (${findCultivationMethod(m.primary)?.nameVi} tự đôn lên Chủ Tu)` : ''}.`,
      daysAdvanced: 0,
    };
  }
  const idx = m.aux.indexOf(def.code);
  if (idx < 0) throw new SimError('method.not_equipped', `${def.nameVi} hiện chưa được trang bị.`);
  m.aux.splice(idx, 1);
  computeMethodBonuses(state);
  return {
    ok: true,
    message: `Đã tháo ${def.nameVi} khỏi ô Phụ Tu (${m.aux.length}/${maxAuxMethodSlots(state)}).`,
    daysAdvanced: 0,
  };
}

export function trainCultivationMethod(state, code) {
  const def = findCultivationMethod(code);
  if (!def) throw new SimError('method.unknown', 'Không tìm thấy bộ tâm pháp này.');
  const m = ensureCultivationMethodsState(state);
  const entry = m.learned[def.code];
  if (!entry) throw new SimError('method.not_learned', `Chưa lĩnh ngộ ${def.nameVi}.`);
  if (entry.layer >= MAX_METHOD_LAYER) {
    throw new SimError('method.max_layer', `${def.nameVi} đã đạt Tầng ${MAX_METHOD_LAYER} (Đại Viên Mãn).`);
  }
  const c = ensureCultivationState(state);
  const qiCost = 8 + entry.layer * 3;
  if ((c.spiritQi ?? 0) < qiCost) {
    throw new SimError('method.qi', `Vận công tu luyện ${def.nameVi} Tầng ${entry.layer} cần ${qiCost} linh khí (hiện có ${c.spiritQi ?? 0}).`);
  }
  if ((state.player?.fatigue ?? 0) >= 92) {
    throw new SimError('method.fatigue', 'Tâm lực quá mệt (≥92%), hãy nghỉ ngơi trước khi vận công.');
  }
  c.spiritQi -= qiCost;
  state.player.fatigue = clamp((state.player.fatigue ?? 0) + 5, 0, 100);
  const intStat = Number(state.player?.attributes?.int ?? 50);
  const xpGain = 22 + Math.max(0, Math.round((intStat - 45) * 0.4)) + (m.primary === def.code ? 6 : 0);
  const expGain = 8 + entry.layer * 3;
  const res = addMethodXp(state, def.code, xpGain);
  c.cultivationExp = clamp((c.cultivationExp ?? 0) + expGain, 0, 2500);
  syncSubStage(state, CULTIVATION_TIERS);
  computeMethodBonuses(state);

  if (res.leveledUp) {
    const unlockNote = res.newlyUnlocked?.length > 0
      ? ` · mở Đạo Vận mới: ${res.newlyUnlocked.map((a) => `${a.nameVi} [${a.tierVi}]`).join(', ')}`
      : '';
    logChronicle(state, `Tâm pháp tinh tiến: ${def.nameVi}`, `${def.nameVi} đột phá Tầng ${res.layer}/${MAX_METHOD_LAYER} (Lĩnh hội ${entry.comprehensionPct}%${unlockNote}).`);
  }
  const need = METHOD_LAYER_XP[res.layer] || 0;
  const unlockText = res.newlyUnlocked?.length > 0
    ? ` · Bừng ngộ ${res.newlyUnlocked.map((a) => `${a.nameVi} [${a.tierVi}]`).join(', ')}`
    : '';
  return {
    ok: true,
    leveledUp: res.leveledUp,
    layer: res.layer,
    comprehensionPct: entry.comprehensionPct,
    newlyUnlocked: res.newlyUnlocked || [],
    message: res.leveledUp
      ? `Vận công viên mãn! ${def.nameVi} đột phá lên Tầng ${res.layer}/${MAX_METHOD_LAYER} (Lĩnh hội ${entry.comprehensionPct}%${unlockText}, +${expGain} Tu Vi).`
      : `Tu luyện ${def.nameVi}: +${xpGain} tâm đắc (${entry.xp}/${need} Tầng ${entry.layer}), +${expGain} Tu Vi.`,
    daysAdvanced: 1,
  };
}

export function comprehendCultivationMethod(state, code) {
  const def = findCultivationMethod(code);
  if (!def) throw new SimError('method.unknown', 'Không tìm thấy bộ tâm pháp này.');
  const m = ensureCultivationMethodsState(state);
  const entry = m.learned[def.code];
  if (!entry) throw new SimError('method.not_learned', `Chưa lĩnh ngộ ${def.nameVi}.`);
  if (entry.comprehensionPct >= 100) {
    throw new SimError('method.max_comprehension', `${def.nameVi} đã đạt Lĩnh hội 100% (Xuất Thần viên mãn).`);
  }
  const c = ensureCultivationState(state);
  const cityId = Number(state.player?.currentCityId ?? 1);
  let costNote = '';
  if (consumeBagItem(state, cityId, 18, 1)) {
    costNote = '1 Đạo Kinh Tàn Quyển';
  } else if ((c.daoInsights ?? 0) >= 2 && (c.spiritQi ?? 0) >= 15) {
    c.daoInsights -= 2;
    c.spiritQi -= 15;
    costNote = '2 Ngộ Đạo + 15 linh khí';
  } else {
    throw new SimError('method.comprehend_cost', 'Cần 1 Đạo Kinh Tàn Quyển hoặc 2 Ngộ Đạo + 15 linh khí để tham ngộ.');
  }

  const prevPct = entry.comprehensionPct;
  const gained = 8 + (hash32(`method_comp_up:${state?.meta?.seed ?? 1}:${def.code}:${prevPct}:${state?.clock?.dayIndex ?? 0}`) % 8);
  entry.comprehensionPct = clamp(prevPct + gained, 35, 100);
  const actualGained = entry.comprehensionPct - prevPct;
  const newlyUnlocked = syncUnlockedAffixes(state, def.code, entry);
  computeMethodBonuses(state);

  const unlockNote = newlyUnlocked.length > 0
    ? ` Mở Đạo Vận mới: ${newlyUnlocked.map((a) => `${a.nameVi} [${a.tierVi}] (${a.summaryVi})`).join(', ')}!`
    : '';
  logChronicle(
    state,
    `Tham ngộ ${def.nameVi}`,
    `Dùng ${costNote} nâng Lĩnh hội từ ${prevPct}% lên ${entry.comprehensionPct}%.${unlockNote}`
  );
  return {
    ok: true,
    comprehensionPct: entry.comprehensionPct,
    gained: actualGained,
    newlyUnlocked,
    message: `Tham ngộ ${def.nameVi}: Lĩnh hội +${actualGained}% (${prevPct}% → ${entry.comprehensionPct}%).${unlockNote}`,
    daysAdvanced: 1,
  };
}

export function reforgeMethodAffix(state, code, slotIndexRaw) {
  const def = findCultivationMethod(code);
  if (!def) throw new SimError('method.unknown', 'Không tìm thấy bộ tâm pháp này.');
  const m = ensureCultivationMethodsState(state);
  const entry = m.learned[def.code];
  if (!entry) throw new SimError('method.not_learned', `Chưa lĩnh ngộ ${def.nameVi}.`);
  const slotIdx = Math.trunc(Number(slotIndexRaw));
  if (!Number.isInteger(slotIdx) || slotIdx < 0 || slotIdx >= entry.affixes.length) {
    throw new SimError('method.affix_slot', 'Dòng đạo vận cần tẩy không hợp lệ.');
  }
  const c = ensureCultivationState(state);
  const cityId = Number(state.player?.currentCityId ?? 1);
  let costNote = '';
  if (consumeBagItem(state, cityId, 25, 1)) {
    costNote = '1 Thanh Tâm Đan';
  } else if ((c.daoInsights ?? 0) >= 1) {
    c.daoInsights -= 1;
    costNote = '1 Ngộ Đạo';
  } else {
    throw new SimError('method.reforge_cost', 'Cần 1 Thanh Tâm Đan hoặc 1 Ngộ Đạo để tẩy đạo vận.');
  }

  const prevAffix = findMethodAffix(entry.affixes[slotIdx]);
  entry.reforgeCount = (entry.reforgeCount || 0) + 1;
  const existingIds = entry.affixes.filter((_, i) => i !== slotIdx);
  const nextAffix = rollMethodAffix(state, def.code, slotIdx, entry.comprehensionPct, {
    attempt: entry.reforgeCount,
    existingIds,
    forbidFlaw: prevAffix?.tier === 'flaw',
  });
  entry.affixes[slotIdx] = nextAffix.id;
  computeMethodBonuses(state);

  const actionVi = prevAffix?.tier === 'flaw' ? 'Tẩy khuyết' : 'Tẩy vận';
  logChronicle(
    state,
    `${actionVi} ${def.nameVi}`,
    `Dùng ${costNote} đổi dòng #${slotIdx + 1}: ${prevAffix?.nameVi ?? '—'} → ${nextAffix.nameVi} [${nextAffix.tierVi}] (${nextAffix.summaryVi}).`
  );
  return {
    ok: true,
    slotIndex: slotIdx,
    oldAffix: prevAffix,
    newAffix: nextAffix,
    message: `${actionVi} ${def.nameVi} (#${slotIdx + 1}): ${prevAffix?.nameVi ?? '—'} → ${nextAffix.nameVi} [${nextAffix.tierVi}] (${nextAffix.summaryVi}).`,
    daysAdvanced: 0,
  };
}

export function previewMethodCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':');
  if (parts[0] !== 'method' || parts.length < 3) return 'Lệnh tâm pháp không hợp lệ.';
  const [, action, code, arg] = parts;
  const def = findCultivationMethod(code);
  if (!def) return 'Không tìm thấy tâm pháp này.';
  const m = ensureCultivationMethodsState(state);
  const entry = m.learned[def.code];
  if (!entry) return `Chưa lĩnh ngộ ${def.nameVi}.`;
  if (action === 'equip_primary') return `Đặt ${def.nameVi} (Tầng ${entry.layer}) làm Chủ Tu: phát huy 100% chỉ số và nội tại Chủ Tu.`;
  if (action === 'equip_aux') return `Lắp ${def.nameVi} (Tầng ${entry.layer}) vào ô Phụ Tu (${m.aux.length}/${maxAuxMethodSlots(state)}): cộng 50% chỉ số tầng & hỗ trợ Cộng Hưởng.`;
  if (action === 'unequip') return `Tháo ${def.nameVi} khỏi ô vận công (giữ nguyên Tầng ${entry.layer}).`;
  if (action === 'train') {
    const qiCost = 8 + entry.layer * 3;
    return `Vận công tu luyện ${def.nameVi} (Tầng ${entry.layer}/${MAX_METHOD_LAYER}): tốn ${qiCost} linh khí, 1 ngày, tăng tâm đắc & Tu Vi (+2% Lĩnh hội khi lên tầng).`;
  }
  if (action === 'comprehend') {
    if (entry.comprehensionPct >= 100) return `${def.nameVi} đã đạt Lĩnh hội 100% (Xuất Thần).`;
    return `Tham ngộ ${def.nameVi} (hiện ${entry.comprehensionPct}%): tốn 1 Đạo Kinh Tàn Quyển hoặc 2 Ngộ Đạo + 15 linh khí, 1 ngày (+8%..+15% Lĩnh hội, mở thêm dòng Đạo Vận).`;
  }
  if (action === 'reforge') {
    const idx = Math.trunc(Number(arg));
    const cur = findMethodAffix(entry.affixes[idx]);
    if (!Number.isInteger(idx) || !cur) return 'Dòng đạo vận cần tẩy không hợp lệ.';
    const label = cur.tier === 'flaw' ? 'Tẩy khuyết (đảm bảo không ra Khuyết)' : 'Tẩy vận';
    return `${label} ${def.nameVi} dòng #${idx + 1} (${cur.nameVi}): tốn 1 Thanh Tâm Đan hoặc 1 Ngộ Đạo, 0 ngày.`;
  }
  return 'Lệnh tâm pháp không hợp lệ.';
}

export function executeMethodCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':');
  if (parts[0] !== 'method' || parts.length < 3) throw new SimError('method.command', 'Lệnh tâm pháp không hợp lệ.');
  const [, action, code, arg] = parts;
  if (action === 'equip_primary') return equipPrimaryMethod(state, code);
  if (action === 'equip_aux') return equipAuxMethod(state, code);
  if (action === 'unequip') return unequipMethod(state, code);
  if (action === 'train') return trainCultivationMethod(state, code);
  if (action === 'comprehend') return comprehendCultivationMethod(state, code);
  if (action === 'reforge') {
    if (parts.length < 4) throw new SimError('method.command', 'Lệnh tẩy đạo vận thiếu vị trí dòng.');
    return reforgeMethodAffix(state, code, arg);
  }
  throw new SimError('method.command', 'Lệnh tâm pháp không hợp lệ.');
}

function formatMethodStatsVi(def, layer, weight = 1) {
  const scale = layerScale(layer) * weight;
  const b = def.bonuses || {};
  const parts = [];
  if (b.expBonusPct) parts.push(`+${Math.round(b.expBonusPct * scale)}% tốc tu`);
  if (b.combatBonus) parts.push(`+${Math.round(b.combatBonus * scale)} chiến lực`);
  if (b.maxQiBonus) parts.push(`+${Math.round(b.maxQiBonus * scale)} linh khí`);
  if (b.daoHeartBonus) parts.push(`+${Math.round(b.daoHeartBonus * scale)} Đạo Tâm`);
  if (b.lifespanBonus) parts.push(`+${Math.round(b.lifespanBonus * scale)} năm thọ`);
  if (b.fatigueReductionPct) parts.push(`-${Math.round(b.fatigueReductionPct * scale)}% mệt`);
  return parts.join(' · ') || '—';
}

/** Compact view for characterSheet on Đạo Thân (only rendered when learnedCount > 0). */
export function buildCultivationMethodsView(state) {
  const m = ensureCultivationMethodsState(state);
  const bonuses = computeMethodBonuses(state);
  const maxAux = maxAuxMethodSlots(state);
  const toCard = (code, slotRole) => {
    const def = METHOD_BY_CODE.get(code);
    const prog = m.learned[code];
    if (!def || !prog) return null;
    const weight = slotRole === 'aux' ? 0.5 : 1.0;
    const need = METHOD_LAYER_XP[prog.layer] || 0;
    const comp = comprehensionMeta(prog.comprehensionPct);
    const affixes = (prog.affixes || []).map((id, index) => {
      const a = findMethodAffix(id);
      return a ? { id: a.id, index, tier: a.tier, tierVi: a.tierVi, nameVi: a.nameVi, summaryVi: a.summaryVi } : null;
    }).filter(Boolean);
    const flawIndex = affixes.findIndex((a) => a.tier === 'flaw');
    return {
      code: def.code,
      nameVi: def.nameVi,
      gradeVi: METHOD_GRADES[def.grade].labelVi,
      elementVi: def.elementVi,
      slotRole,
      layer: prog.layer,
      maxLayer: MAX_METHOD_LAYER,
      xp: prog.xp,
      maxXp: need,
      isMax: prog.layer >= MAX_METHOD_LAYER,
      statsVi: formatMethodStatsVi(def, prog.layer, weight),
      qiCost: 8 + prog.layer * 3,
      primaryPassiveVi: def.primaryPassiveVi,
      comprehensionPct: comp.pct,
      comprehensionLabelVi: comp.labelVi,
      maxAffixSlots: 4,
      affixes,
      flawIndex,
      canComprehend: comp.pct < 100,
    };
  };

  const primary = m.primary ? toCard(m.primary, 'primary') : null;
  const aux = m.aux.map((c) => toCard(c, 'aux')).filter(Boolean);
  const equippedSet = new Set([m.primary, ...m.aux].filter(Boolean));
  const reserve = Object.keys(m.learned)
    .filter((c) => !equippedSet.has(c))
    .map((c) => toCard(c, 'reserve'))
    .filter(Boolean);

  return {
    learnedCount: Object.keys(m.learned).length,
    maxAuxSlots: maxAux,
    primary,
    aux,
    reserve,
    resonances: bonuses.resonances,
  };
}

/** Table section for self.cultivation — strictly shows ONLY learned methods (hidden when empty). */
export function renderCultivationMethodsSection(state) {
  const m = ensureCultivationMethodsState(state);
  const bonuses = computeMethodBonuses(state);
  const maxAux = maxAuxMethodSlots(state);
  const learnedCodes = Object.keys(m.learned);

  if (learnedCodes.length === 0) {
    return {
      heading: 'Tâm Pháp Chủ Tu & Phụ Tu',
      columns: ['Tâm pháp', 'Vị trí', 'Tầng', 'Hiệu lực'],
      rows: [],
      isHiddenWhenEmpty: true,
      viewMode: 'DefaultTable',
    };
  }

  const ordered = [
    ...(m.primary ? [m.primary] : []),
    ...m.aux,
    ...learnedCodes.filter((c) => c !== m.primary && !m.aux.includes(c)),
  ];

  const rows = ordered.map((code) => {
    const def = METHOD_BY_CODE.get(code);
    const prog = m.learned[code];
    const isPrimary = m.primary === code;
    const isAux = m.aux.includes(code);
    const roleLabel = isPrimary ? '★ Chủ Tu (100%)' : isAux ? '◆ Phụ Tu (50%)' : 'Tàng kinh';
    const weight = isAux ? 0.5 : 1.0;
    const need = METHOD_LAYER_XP[prog.layer] || 0;
    const qiCost = 8 + prog.layer * 3;
    const comp = comprehensionMeta(prog.comprehensionPct);
    const affixes = (prog.affixes || []).map((id, index) => {
      const a = findMethodAffix(id);
      return a ? { id: a.id, index, tier: a.tier, tierVi: a.tierVi, nameVi: a.nameVi, summaryVi: a.summaryVi } : null;
    }).filter(Boolean);
    const flawIdx = affixes.findIndex((a) => a.tier === 'flaw');
    const commands = [];
    if (!isPrimary) {
      commands.push({ id: `method:equip_primary:${code}`, label: 'Đặt Chủ Tu', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '100% uy lực' });
    }
    if (!isPrimary && !isAux && maxAux > 0 && m.aux.length < maxAux) {
      commands.push({ id: `method:equip_aux:${code}`, label: 'Lắp Phụ Tu', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${m.aux.length + 1}/${maxAux}` });
    }
    if (prog.layer < MAX_METHOD_LAYER) {
      commands.push({ id: `method:train:${code}`, label: 'Luyện tầng', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${qiCost} khí · 1 ngày` });
    }
    if (comp.pct < 100) {
      commands.push({ id: `method:comprehend:${code}`, label: 'Tham ngộ', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Đạo Kinh / 2 Ngộ Đạo' });
    }
    if (flawIdx >= 0) {
      commands.push({ id: `method:reforge:${code}:${flawIdx}`, label: 'Tẩy khuyết', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Thanh Tâm Đan / 1 Ngộ Đạo' });
    } else if (affixes.length > 0) {
      commands.push({ id: `method:reforge:${code}:0`, label: 'Tẩy vận', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Thanh Tâm Đan / 1 Ngộ Đạo' });
    }
    if (isPrimary || isAux) {
      commands.push({ id: `method:unequip:${code}`, label: 'Tháo', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Giữ tầng' });
    }
    const layerText = prog.layer >= MAX_METHOD_LAYER
      ? `Tầng ${MAX_METHOD_LAYER} · Viên Mãn`
      : `Tầng ${prog.layer}/${MAX_METHOD_LAYER} (${prog.xp}/${need})`;
    return {
      key: `method:${code}`,
      cells: [
        `${def.nameVi} (${METHOD_GRADES[def.grade].labelVi})`,
        roleLabel,
        `${layerText} · Lĩnh hội ${comp.pct}% (${affixes.length}/4)`,
        formatMethodStatsVi(def, prog.layer, weight),
      ],
      commands,
      title: `${def.nameVi} · ${METHOD_GRADES[def.grade].labelVi} · Hệ ${def.elementVi}`,
      details: [
        { label: 'Lĩnh hội', value: `${comp.pct}% (${comp.labelVi} · ${affixes.length}/4 dòng Đạo Vận)` },
        ...affixes.map((a, idx) => ({ label: `Đạo Vận #${idx + 1} [${a.tierVi}]`, value: `${a.nameVi} (${a.summaryVi})` })),
        { label: 'Hiệu lực nền', value: formatMethodStatsVi(def, prog.layer, weight) },
        { label: 'Nội tại Chủ Tu', value: def.primaryPassiveVi },
        { label: 'Nguồn lĩnh ngộ', value: prog.sourceVi },
        { label: 'Đạo lý', value: def.descVi },
        ...(bonuses.resonances.length > 0 ? [{ label: 'Cộng Hưởng Công Pháp', value: bonuses.resonances.map((r) => r.nameVi).join(' · ') }] : []),
      ],
      progress: prog.layer < MAX_METHOD_LAYER ? { value: prog.xp, max: Math.max(1, need), label: `Tầng ${prog.layer}` } : null,
      rarityHint: METHOD_GRADES[def.grade].rarity,
      tags: ['path'],
      isMuted: !isPrimary && !isAux,
    };
  });

  const resTag = bonuses.resonances.length > 0 ? ` · Cộng hưởng: ${bonuses.resonances.map((r) => r.nameVi).join(', ')}` : '';
  return {
    heading: `Tâm Pháp Chủ Tu & Phụ Tu (${m.primary ? 1 : 0} Chủ · ${m.aux.length}/${maxAux} Phụ${resTag})`,
    columns: ['Tâm pháp', 'Vị trí', 'Tầng', 'Hiệu lực'],
    rows,
    isHiddenWhenEmpty: true,
    viewMode: 'DefaultTable',
  };
}
