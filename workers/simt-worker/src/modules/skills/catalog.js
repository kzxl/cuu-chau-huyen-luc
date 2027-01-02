/** Combat skill catalogs, basic early-game manuals, targeting roles, and visual/meta helpers. */
import { findHero } from '../character-data.js';
import { ELEMENT_COUNTERS_EXT, toLegacyElement } from '../../core/elements.js';

export const MAX_EQUIPPED_SKILLS = 3;
export const MAX_EQUIPPED_SKILLS_CAP = 5;
export function maxSkillSlotsForRealm(realmTier) { const t = Math.max(0, Math.trunc(Number(realmTier) || 0)); return t >= 2 ? 5 : t >= 1 ? 4 : 3; }
export const MAX_CUSTOM_SKILLS = 2;
export const EQUIPPED_SKILL_CLASH_BONUS = 4;

export const SKILL_COMBOS = Object.freeze([
  {
    code: 'wind_fire_storm',
    nameVi: 'Phong Hỏa Liêu Nguyên',
    summaryVi: '+10 lực, +12% hiệu ứng phá trận',
    bonuses: { combatBonus: 10, effectMultBonus: 0.12 },
    check: (skills) => {
      const els = new Set(skills.map((s) => s.element));
      const roles = new Set(skills.map((s) => s.targeting));
      return (els.has('mộc') && els.has('hỏa')) || (roles.has('aoe') && roles.has('cleave'));
    },
  },
  {
    code: 'thunder_metal_pierce',
    nameVi: 'Lôi Kim Phá Giáp',
    summaryVi: '+12 lực, +15% hiệu ứng phá trận',
    bonuses: { combatBonus: 12, effectMultBonus: 0.15 },
    check: (skills) => {
      const els = new Set(skills.map((s) => s.element));
      return els.has('kim') && els.has('lôi');
    },
  },
  {
    code: 'water_wood_revive',
    nameVi: 'Thủy Mộc Hồi Xuân',
    summaryVi: '+6 lực, +4 thể lực & -3 mệt khi hộ thể',
    bonuses: { combatBonus: 6, extraStamina: 4, extraFatigueRelief: 3 },
    check: (skills) => {
      const els = new Set(skills.map((s) => s.element));
      return skills.some((s) => s.targeting === 'support') && (els.has('thủy') || els.has('mộc'));
    },
  },
  {
    code: 'earth_thunder_prison',
    nameVi: 'Thổ Lôi Trấn Ngục',
    summaryVi: '+11 lực, -10% mệt khi thất lợi',
    bonuses: { combatBonus: 11, loseFatigueCutPct: 10 },
    check: (skills) => {
      const els = new Set(skills.map((s) => s.element));
      return els.has('thổ') && els.has('lôi');
    },
  },
  {
    code: 'tri_role_harmony',
    nameVi: 'Công Thủ Toàn Diện',
    summaryVi: '+14 lực, +10% hiệu ứng, +15% thuần thục',
    bonuses: { combatBonus: 14, effectMultBonus: 0.10, masteryXpPct: 15 },
    check: (skills) => skills.length >= 3 && new Set(skills.map((s) => s.targeting)).size >= 3,
  },
  {
    code: 'three_elements_cycle',
    nameVi: 'Ngũ Hành Luân Chuyển',
    summaryVi: '+10 lực, hóa giải bị khắc hệ Ngũ Hành',
    bonuses: { combatBonus: 10, negateElementalDisadvantage: true },
    check: (skills) => skills.length >= 3 && new Set(skills.map((s) => s.element).filter((e) => e && e !== 'hư')).size >= 3,
  },
  {
    code: 'five_elements_grand_cycle',
    nameVi: 'Ngũ Hành Đại Tuần Hoàn',
    summaryVi: '+20 lực, +18% hiệu ứng, hóa giải bất lợi Ngũ Hành',
    bonuses: { combatBonus: 20, effectMultBonus: 0.18, negateElementalDisadvantage: true },
    check: (skills) => skills.length >= 5 && new Set(skills.map((s) => s.element).filter((e) => e && e !== 'hư')).size >= 4,
  },
  {
    code: 'venom_flame_detonation',
    nameVi: 'Độc Hỏa Phần Thiên',
    summaryVi: '+16 lực, +22% hiệu ứng phá trận',
    bonuses: { combatBonus: 16, effectMultBonus: 0.22 },
    check: (skills) => {
      const els = new Set(skills.map((s) => s.element));
      return skills.length >= 4 && els.has('hỏa') && (els.has('mộc') || els.has('thủy'));
    },
  },
  {
    code: 'blood_immortal_aegis',
    nameVi: 'Huyết Sát Bất Tử',
    summaryVi: '+14 lực, +6 thể lực, -5 mệt khi hộ thể',
    bonuses: { combatBonus: 14, extraStamina: 6, extraFatigueRelief: 5 },
    check: (skills) => skills.length >= 4 && skills.some((s) => s.targeting === 'support') && skills.filter((s) => ['single', 'aoe', 'cleave'].includes(s.targeting)).length >= 2,
  },
]);

export const SKILL_EVOLUTIONS = Object.freeze({
  fierce: {
    code: 'fierce',
    nameVi: 'Sát Phạt Ý Cảnh',
    shortVi: 'Sát Phạt',
    powerBonus: 6,
    effectMultBonus: 0.20,
    fatigueDelta: 2,
    descVi: '+6 lực khi xuất chiêu, +20% uy lực phá trận (+2 mệt).',
  },
  refined: {
    code: 'refined',
    nameVi: 'Viên Dung Ý Cảnh',
    shortVi: 'Viên Dung',
    powerBonus: 3,
    fatigueRelief: 3,
    qiGain: 4,
    descVi: '+3 lực, mỗi lần xuất chiêu giảm 3 mệt và hồi 4 linh khí.',
  },
  elemental: {
    code: 'elemental',
    nameVi: 'Ngũ Hành Chân Ý',
    shortVi: 'Chân Ý',
    powerBonus: 4,
    elementalBonus: 6,
    masteryXpPct: 25,
    descVi: '+4 lực, +6 lực bổ sung khi khắc hệ Ngũ Hành, +25% thuần thục.',
  },
});

export const ELEMENT_LABELS_VI = {
  kim: 'Kim',
  mộc: 'Mộc',
  thủy: 'Thủy',
  hỏa: 'Hỏa',
  thổ: 'Thổ',
  lôi: 'Lôi',
  nguyệt: 'Nguyệt',
  hư: 'Hư',
};

export const ROLE_LABELS_VI = {
  aoe: 'Quần công',
  cleave: 'Quét ngang',
  single: 'Đơn thể',
  support: 'Hộ thể',
  none: 'Nội tại',
};

export const MASTERY_RANKS = [
  { rank: 1, nameVi: 'Sơ Nhập', maxXp: 30, powerBonus: EQUIPPED_SKILL_CLASH_BONUS, effectMult: 1.0 },
  { rank: 2, nameVi: 'Tiểu Thành', maxXp: 60, powerBonus: 5, effectMult: 1.15 },
  { rank: 3, nameVi: 'Đại Thành', maxXp: 100, powerBonus: 6, effectMult: 1.3 },
  { rank: 4, nameVi: 'Viên Mãn', maxXp: 150, powerBonus: 8, effectMult: 1.45 },
  { rank: 5, nameVi: 'Hóa Cảnh', maxXp: 150, powerBonus: 10, effectMult: 1.6 },
];

/** Practice ranks. speedPct scales thông thạo gained when the skill is used. */
export const TRAIN_RANKS = [
  { rank: 1, nameVi: 'Sơ Luyện', maxXp: 30, speedPct: 0 },
  { rank: 2, nameVi: 'Thuần Luyện', maxXp: 60, speedPct: 15 },
  { rank: 3, nameVi: 'Tinh Luyện', maxXp: 100, speedPct: 30 },
  { rank: 4, nameVi: 'Viên Luyện', maxXp: 150, speedPct: 45 },
  { rank: 5, nameVi: 'Luyện Hóa', maxXp: 150, speedPct: 60 },
];

export const BASIC_SKILLS = [
  {
    code: 'basic_whirlwind_slash',
    nameVi: 'Toàn Phong Hoành Tảo',
    grade: 'pham',
    gradeVi: 'Phàm giai',
    targeting: 'aoe',
    element: 'mộc',
    vfx: 'slash',
    glyph: '風',
    price: 75,
    minRealmTier: 0,
    matchAttrs: ['war', 'con'],
    descVi: 'Xoay gió quét vòng quanh, đánh tan bầy yêu nhỏ 2–4 con.',
  },
  {
    code: 'basic_pierce_sword',
    nameVi: 'Nhất Điểm Phá Giáp',
    grade: 'pham',
    gradeVi: 'Phàm giai',
    targeting: 'single',
    element: 'kim',
    vfx: 'slash',
    glyph: '劍',
    price: 75,
    minRealmTier: 0,
    matchAttrs: ['war', 'int'],
    descVi: 'Tụ lực vào một mũi kiếm, xuyên giáp dồn sát thương Thủ Lĩnh.',
  },
  {
    code: 'basic_breath_guard',
    nameVi: 'Quy Tức Hộ Thể',
    grade: 'pham',
    gradeVi: 'Phàm giai',
    targeting: 'support',
    element: 'thủy',
    vfx: 'palm',
    glyph: '護',
    price: 65,
    minRealmTier: 0,
    matchAttrs: ['con', 'wil'],
    supportEffect: { fatigueRelief: 5, staminaGain: 6, stressRelief: 1 },
    descVi: 'Điều hòa hơi thở khi giao chiến, giảm mệt và hồi nhẹ thể lực.',
  },
  {
    code: 'basic_flame_palm',
    nameVi: 'Xích Diễm Phần Chưởng',
    grade: 'pham',
    gradeVi: 'Phàm giai',
    targeting: 'cleave',
    element: 'hỏa',
    vfx: 'flame',
    glyph: '炎',
    price: 85,
    minRealmTier: 0,
    matchAttrs: ['war', 'wil'],
    descVi: 'Chưởng mang hỏa khí quét ngang 2–3 mục tiêu phía trước.',
  },
  {
    code: 'basic_earth_tremor',
    nameVi: 'Liệt Địa Chấn Ba',
    grade: 'hoang',
    gradeVi: 'Hoàng giai',
    targeting: 'aoe',
    element: 'thổ',
    vfx: 'array',
    glyph: '震',
    price: 165,
    minRealmTier: 1,
    matchAttrs: ['con', 'int'],
    descVi: 'Dẫn địa mạch chấn động diện rộng, áp chế cả bầy yêu thú.',
  },
  {
    code: 'basic_thunder_needle',
    nameVi: 'Cửu Tiêu Lôi Châm',
    grade: 'hoang',
    gradeVi: 'Hoàng giai',
    targeting: 'single',
    element: 'lôi',
    vfx: 'thunder',
    glyph: '雷',
    price: 175,
    minRealmTier: 1,
    matchAttrs: ['int', 'war'],
    descVi: 'Ngưng tụ lôi châm đánh thẳng vào yếu huyệt Yêu Vương.',
  },
  {
    code: 'basic_crescent_sweep',
    nameVi: 'Bán Nguyệt Khai Sơn',
    grade: 'hoang',
    gradeVi: 'Hoàng giai',
    targeting: 'cleave',
    element: 'kim',
    vfx: 'halberd',
    glyph: '戟',
    price: 160,
    minRealmTier: 1,
    matchAttrs: ['war', 'ldr'],
    descVi: 'Đường kích hình trăng khuyết quét xuyên 2–3 yêu vật cùng lúc.',
  },
  {
    code: 'basic_spring_circulation',
    nameVi: 'Tiểu Chu Thiên Tức',
    grade: 'hoang',
    gradeVi: 'Hoàng giai',
    targeting: 'support',
    element: 'mộc',
    vfx: 'palm',
    glyph: '生',
    price: 150,
    minRealmTier: 1,
    matchAttrs: ['wil', 'con'],
    supportEffect: { fatigueRelief: 7, staminaGain: 9, stressRelief: 2 },
    descVi: 'Vận chuyển tiểu chu thiên hộ mạch, giảm mệt sâu và hồi thể lực bền bỉ.',
  },
];

const BASIC_SKILL_BY_CODE = new Map(BASIC_SKILLS.map((s) => [s.code, s]));

export const HERO_SKILL_SUPPORT = {
  green_sac_revival: { fatigueRelief: 8, staminaGain: 12, stressRelief: 3 },
  wooden_ox_array: { fatigueRelief: 7, staminaGain: 10, stressRelief: 0 },
  river_spirit_veil: { fatigueRelief: 6, staminaGain: 8, stressRelief: 5 },
  eastern_tide_scripture: { fatigueRelief: 6, staminaGain: 10, qiGain: 4 },
  virtue_dragon_oath: { fatigueRelief: 7, staminaGain: 9, stressRelief: 4 },
  dark_armor_edict: { fatigueRelief: 9, staminaGain: 6, guardCutRatio: 0.1 },
};

const HERO_SKILL_ELEMENT_OVERRIDE = {
  western_spear_charge: 'thủy',
};

export const SKILL_TARGETING = {
  // Hero AoE / Quần công (6)
  bagua_astral_array: 'aoe',
  vermilion_zither: 'aoe',
  phoenix_chick_flame: 'aoe',
  thunder_bridge_roar: 'aoe',
  myriad_beast_banner: 'aoe',
  peace_talisman_tide: 'aoe',
  // Hero Cleave / Quét ngang 2-3 mục tiêu (4)
  azure_dragon_crescent: 'cleave',
  silver_dragon_seven: 'cleave',
  western_spear_charge: 'cleave',
  jade_eye_tide: 'cleave',
  // Hero Single-target / Đơn thể dồn sát thương (4)
  sky_piercer_halberd: 'single',
  moonflower_vow: 'single',
  nether_stratagem: 'single',
  void_cup_illusion: 'single',
  // Hero Support / Hộ thể (6)
  green_sac_revival: 'support',
  wooden_ox_array: 'support',
  river_spirit_veil: 'support',
  eastern_tide_scripture: 'support',
  virtue_dragon_oath: 'support',
  dark_armor_edict: 'support',
  // Basic early-game manuals (8)
  basic_whirlwind_slash: 'aoe',
  basic_pierce_sword: 'single',
  basic_breath_guard: 'support',
  basic_flame_palm: 'cleave',
  basic_earth_tremor: 'aoe',
  basic_thunder_needle: 'single',
  basic_crescent_sweep: 'cleave',
  basic_spring_circulation: 'support',
};

// Legacy Vietnamese-keyed view of the canonical combat table in core/elements.js.
const ELEMENT_COUNTERS = Object.fromEntries(
  Object.entries(ELEMENT_COUNTERS_EXT).map(([code, targets]) => [
    toLegacyElement(code),
    targets.map((target) => toLegacyElement(target)),
  ])
);

const GATE_ELEMENT_MAP = {
  jade: 'mộc',
  azure: 'thủy',
  crimson: 'hỏa',
  gold: 'kim',
  violet: 'thổ',
};

const DAO_VFX_MAP = {
  sword: { element: 'kim', vfx: 'slash', glyph: '劍', targeting: 'single' },
  alchemy: { element: 'hỏa', vfx: 'flame', glyph: '炎', targeting: 'support' },
  merchant: { element: 'kim', vfx: 'talisman', glyph: '符', targeting: 'none' },
  formation: { element: 'thổ', vfx: 'array', glyph: '陣', targeting: 'aoe' },
  forging: { element: 'hỏa', vfx: 'halberd', glyph: '戟', targeting: 'single' },
  talisman: { element: 'lôi', vfx: 'talisman', glyph: '符', targeting: 'aoe' },
  beast: { element: 'mộc', vfx: 'palm', glyph: '掌', targeting: 'cleave' },
  body: { element: 'kim', vfx: 'halberd', glyph: '戟', targeting: 'support' },
};

const ATTR_LABELS_VI = {
  war: 'Chiến',
  ldr: 'Thống',
  int: 'Trí',
  pol: 'Chính',
  com: 'Mị',
  wil: 'Ý chí',
  con: 'Căn cốt',
  lck: 'Khí vận',
};

export { ELEMENT_COUNTERS, GATE_ELEMENT_MAP, ATTR_LABELS_VI };

export function hash32(text) {
  const s = String(text ?? '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function findBasicSkill(code) {
  return BASIC_SKILL_BY_CODE.get(String(code ?? '').trim()) ?? null;
}

export function skillTargeting(code) {
  const raw = String(code ?? '').trim();
  if (raw.startsWith('dao:')) {
    const path = raw.slice(4);
    return DAO_VFX_MAP[path]?.targeting ?? 'single';
  }
  return SKILL_TARGETING[raw] ?? 'single';
}

export function daoVfx(path) {
  return DAO_VFX_MAP[String(path ?? '')] ?? { element: 'hư', vfx: 'palm', glyph: '掌', targeting: 'single' };
}

function skillVisual(skill) {
  const code = String(skill?.code ?? '').trim();
  const basic = BASIC_SKILL_BY_CODE.get(code);
  if (basic) {
    return { element: basic.element, vfx: basic.vfx, glyph: basic.glyph };
  }
  const lower = code.toLowerCase();
  const teacher = skill?.teacherId != null ? findHero(skill.teacherId) : null;
  const element = HERO_SKILL_ELEMENT_OVERRIDE[code] || String(teacher?.element ?? '').toLowerCase();

  if (/(sword|crescent|blade|ki[eê]m|tr[aả]m)/.test(lower)) return { element: element || 'kim', vfx: 'slash', glyph: '劍' };
  if (/(flame|fire|zither|phoenix|h[oỏ]a)/.test(lower)) return { element: element || 'hỏa', vfx: 'flame', glyph: '炎' };
  if (/(array|bagua|formation|tr[aậ]n)/.test(lower)) return { element: element || 'thổ', vfx: 'array', glyph: '陣' };
  if (/(thunder|lightning|l[oô]i)/.test(lower)) return { element: element || 'lôi', vfx: 'thunder', glyph: '雷' };
  if (/(moon|lunar|nguy[eệ]t)/.test(lower)) return { element: element || 'nguyệt', vfx: 'moon', glyph: '月' };
  if (/(halberd|spear|k[ií]ch|th[uươ]ng)/.test(lower)) return { element: element || 'kim', vfx: 'halberd', glyph: '戟' };
  if (/(talisman|seal|ph[uù])/.test(lower)) return { element: element || 'thổ', vfx: 'talisman', glyph: '符' };

  if (element === 'hỏa') return { element, vfx: 'flame', glyph: '炎' };
  if (element === 'lôi') return { element, vfx: 'thunder', glyph: '雷' };
  if (element === 'nguyệt') return { element, vfx: 'moon', glyph: '月' };
  if (element === 'kim') return { element, vfx: 'slash', glyph: '劍' };
  if (element === 'thổ') return { element, vfx: 'array', glyph: '陣' };
  return { element: element || 'mộc', vfx: 'palm', glyph: '掌' };
}

function formatSupportSummary(supportEffect, effectMult = 1.0) {
  if (!supportEffect) return '';
  const mult = Number(effectMult) || 1.0;
  const parts = [];
  if (supportEffect.fatigueRelief) parts.push(`-${Math.round(supportEffect.fatigueRelief * mult)} mệt`);
  if (supportEffect.staminaGain) parts.push(`+${Math.round(supportEffect.staminaGain * mult)} thể lực`);
  if (supportEffect.stressRelief) parts.push(`-${Math.round(supportEffect.stressRelief * mult)} tâm ma`);
  if (supportEffect.qiGain) parts.push(`+${Math.round(supportEffect.qiGain * mult)} linh khí`);
  if (supportEffect.guardCutRatio) parts.push(`-${Math.round(Math.min(0.22, supportEffect.guardCutRatio * mult) * 100)}% uy áp`);
  return parts.join(', ');
}

export function getSkillMeta(skillOrCode, effectMult = 1.0) {
  const skill = typeof skillOrCode === 'string'
    ? (BASIC_SKILL_BY_CODE.get(skillOrCode) || { code: skillOrCode })
    : (skillOrCode || {});
  const code = String(skill?.code ?? '').trim();
  const isCustom = Boolean(skill?.isCustom) || code.startsWith('custom_');
  const basic = isCustom ? null : BASIC_SKILL_BY_CODE.get(code);
  const targeting = isCustom ? (skill?.targeting || 'aoe') : skillTargeting(code);
  const vis = isCustom
    ? { element: skill?.element || 'hư', vfx: skill?.vfx || 'slash', glyph: skill?.glyph || '創' }
    : skillVisual(basic || skill);
  const element = vis.element || 'mộc';
  const secondaryElement = isCustom ? (skill?.secondaryElement || null) : null;
  const supportEffect = isCustom
    ? (skill?.supportEffect ?? null)
    : (basic?.supportEffect ?? HERO_SKILL_SUPPORT[code] ?? null);
  const grade = isCustom ? 'dia' : (basic?.grade ?? (code.startsWith('dao:') ? 'dao' : 'huyen'));
  const gradeVi = isCustom ? 'Tự Sáng · Địa giai' : (basic?.gradeVi ?? (code.startsWith('dao:') ? 'Đạo lộ' : 'Tuyệt kỹ'));
  const mult = Number(effectMult) || 1.0;

  let effectSummaryVi = '';
  if (targeting === 'aoe') effectSummaryVi = `Quần công: -${Math.round(Math.min(0.55, 0.3 * mult) * 100)}% lực bầy yêu`;
  else if (targeting === 'cleave') effectSummaryVi = `Quét ngang: -${Math.round(Math.min(0.45, 0.2 * mult) * 100)}% lực 2 phụ`;
  else if (targeting === 'single') effectSummaryVi = `Đơn thể: -${Math.round(Math.min(0.35, 0.15 * mult) * 100)}% lực Thủ Lĩnh`;
  else if (targeting === 'support') effectSummaryVi = formatSupportSummary(supportEffect, mult) || 'Hộ thể điều tức';
  if (isCustom && supportEffect && targeting !== 'support') {
    const hybrid = formatSupportSummary(supportEffect, mult);
    if (hybrid) effectSummaryVi = `${effectSummaryVi} · ${hybrid}`;
  }

  return {
    code,
    nameVi: basic?.nameVi || skill?.nameVi || code,
    descVi: basic?.descVi || skill?.descVi || '',
    grade,
    gradeVi,
    targeting,
    roleLabelVi: ROLE_LABELS_VI[targeting] || 'Chiêu thức',
    element,
    elementLabelVi: ELEMENT_LABELS_VI[element] || element,
    secondaryElement,
    secondaryElementLabelVi: secondaryElement ? (ELEMENT_LABELS_VI[secondaryElement] || secondaryElement) : null,
    isCustom,
    vfx: vis.vfx,
    glyph: vis.glyph,
    supportEffect,
    matchAttrs: basic?.matchAttrs ?? ['war', 'int'],
    effectSummaryVi,
  };
}

