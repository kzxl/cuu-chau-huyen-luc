/** Deterministic combat skill loadout, auto-skill selection, and enriched clash DTO builder. */
import { SimError, ensureCultivationState } from '../core/state.js';
import { CULTIVATION_TIERS } from '../core/world-data.js';
import { findHero } from './character-data.js';
import { findItem } from './economy-data.js';
import { ensureEquipment } from './equipment.js';
import { playerPortrait } from './local-npcs.js';

export const MAX_EQUIPPED_SKILLS = 3;
export const EQUIPPED_SKILL_CLASH_BONUS = 4;

const DAO_VFX_MAP = {
  sword: { element: 'kim', vfx: 'slash', glyph: '劍' },
  alchemy: { element: 'hỏa', vfx: 'flame', glyph: '炎' },
  merchant: { element: 'kim', vfx: 'talisman', glyph: '符' },
  formation: { element: 'thổ', vfx: 'array', glyph: '陣' },
  forging: { element: 'hỏa', vfx: 'halberd', glyph: '戟' },
  talisman: { element: 'lôi', vfx: 'talisman', glyph: '符' },
  beast: { element: 'mộc', vfx: 'palm', glyph: '掌' },
  body: { element: 'kim', vfx: 'halberd', glyph: '戟' },
};

function hash32(text) {
  const s = String(text ?? '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function daoVfx(path) {
  return DAO_VFX_MAP[String(path ?? '')] ?? { element: 'hư', vfx: 'palm', glyph: '掌' };
}

function skillVisual(skill) {
  const code = String(skill?.code ?? '').toLowerCase();
  const teacher = skill?.teacherId != null ? findHero(skill.teacherId) : null;
  const element = String(teacher?.element ?? '').toLowerCase();

  if (/(sword|crescent|blade|ki[eê]m|tr[aả]m)/.test(code)) return { element: element || 'kim', vfx: 'slash', glyph: '劍' };
  if (/(flame|fire|zither|phoenix|h[oỏ]a)/.test(code)) return { element: element || 'hỏa', vfx: 'flame', glyph: '炎' };
  if (/(array|bagua|formation|tr[aậ]n)/.test(code)) return { element: element || 'thổ', vfx: 'array', glyph: '陣' };
  if (/(thunder|lightning|l[oô]i)/.test(code)) return { element: element || 'lôi', vfx: 'thunder', glyph: '雷' };
  if (/(moon|lunar|nguy[eệ]t)/.test(code)) return { element: element || 'nguyệt', vfx: 'moon', glyph: '月' };
  if (/(halberd|spear|k[ií]ch|th[uươ]ng)/.test(code)) return { element: element || 'kim', vfx: 'halberd', glyph: '戟' };
  if (/(talisman|seal|ph[uù])/.test(code)) return { element: element || 'thổ', vfx: 'talisman', glyph: '符' };

  if (element === 'hỏa') return { element, vfx: 'flame', glyph: '炎' };
  if (element === 'lôi') return { element, vfx: 'thunder', glyph: '雷' };
  if (element === 'nguyệt') return { element, vfx: 'moon', glyph: '月' };
  if (element === 'kim') return { element, vfx: 'slash', glyph: '劍' };
  if (element === 'thổ') return { element, vfx: 'array', glyph: '陣' };
  return { element: element || 'mộc', vfx: 'palm', glyph: '掌' };
}

function ensureSocial(state) {
  if (!state.social) {
    state.social = { affinity: {}, retainers: [], learnedSkills: [], equippedSkills: [], lastChatDay: {}, favors: {} };
  }
  if (!Array.isArray(state.social.learnedSkills)) state.social.learnedSkills = [];
  if (!Array.isArray(state.social.equippedSkills)) state.social.equippedSkills = [];
  return state.social;
}

export function ensureEquippedSkills(state) {
  const social = ensureSocial(state);
  const learnedSet = new Set(social.learnedSkills.map((s) => String(s?.code ?? '')).filter(Boolean));
  const seen = new Set();
  const next = [];
  for (const raw of social.equippedSkills) {
    const code = String(raw ?? '').trim();
    if (!code || !learnedSet.has(code) || seen.has(code)) continue;
    seen.add(code);
    next.push(code);
    if (next.length >= MAX_EQUIPPED_SKILLS) break;
  }
  social.equippedSkills = next;
  return next;
}

export function autoEquipIfSlotFree(state, skillCode) {
  const code = String(skillCode ?? '').trim();
  if (!code) return false;
  const equipped = ensureEquippedSkills(state);
  const learned = state.social.learnedSkills.some((s) => String(s?.code ?? '') === code);
  if (!learned || equipped.includes(code) || equipped.length >= MAX_EQUIPPED_SKILLS) return false;
  equipped.push(code);
  return true;
}

export function getEquippedSkillDetails(state) {
  const equipped = ensureEquippedSkills(state);
  const byCode = new Map(state.social.learnedSkills.map((s) => [String(s?.code ?? ''), s]));
  return equipped
    .map((code) => byCode.get(code))
    .filter(Boolean)
    .map((skill) => ({
      code: skill.code,
      nameVi: skill.nameVi || skill.code,
      descVi: skill.descVi || '',
      teacherNameVi: skill.teacherNameVi || '',
      ...skillVisual(skill),
    }));
}

export function previewSkillEquipCommand(state, commandId) {
  const [verb, ...rest] = String(commandId ?? '').split(':');
  const code = rest.join(':').trim();
  const social = ensureSocial(state);
  const skill = social.learnedSkills.find((s) => String(s?.code ?? '') === code);
  if (!skill) return 'Không tìm thấy tuyệt kỹ này.';
  if (verb === 'equip_skill') {
    const count = ensureEquippedSkills(state).length;
    return `Trang bị ${skill.nameVi} vào ô kỹ năng chiến đấu (${count}/${MAX_EQUIPPED_SKILLS}). Tự động thi triển +${EQUIPPED_SKILL_CLASH_BONUS} lực khi giao chiến.`;
  }
  if (verb === 'unequip_skill') {
    return `Tháo ${skill.nameVi} khỏi ô kỹ năng chiến đấu.`;
  }
  return `Thao tác tuyệt kỹ ${skill.nameVi}.`;
}

export function executeSkillEquipCommand(state, commandId) {
  const [verb, ...rest] = String(commandId ?? '').split(':');
  const code = rest.join(':').trim();
  const social = ensureSocial(state);
  const equipped = ensureEquippedSkills(state);
  const skill = social.learnedSkills.find((s) => String(s?.code ?? '') === code);

  if (verb === 'equip_skill') {
    if (!skill) throw new SimError('skill.not_learned', 'Bạn chưa lĩnh hội tuyệt kỹ này.');
    if (equipped.includes(code)) throw new SimError('skill.already_equipped', `${skill.nameVi} đã được trang bị sẵn.`);
    if (equipped.length >= MAX_EQUIPPED_SKILLS) {
      throw new SimError('skill.slots_full', `Đã trang bị đủ ${MAX_EQUIPPED_SKILLS} tuyệt kỹ chiến đấu. Hãy tháo bớt 1 kỹ năng trước.`);
    }
    equipped.push(code);
    return { message: `Đã trang bị ${skill.nameVi} (${equipped.length}/${MAX_EQUIPPED_SKILLS}). Tự động tung chiêu khi giao chiến (+${EQUIPPED_SKILL_CLASH_BONUS} lực).`, daysAdvanced: 0 };
  }

  if (verb === 'unequip_skill') {
    const idx = equipped.indexOf(code);
    if (idx < 0) throw new SimError('skill.not_equipped', 'Tuyệt kỹ này hiện chưa được trang bị.');
    equipped.splice(idx, 1);
    return { message: `Đã tháo ${skill?.nameVi || code} khỏi ô kỹ năng chiến đấu (${equipped.length}/${MAX_EQUIPPED_SKILLS}).`, daysAdvanced: 0 };
  }

  throw new SimError('skill.command', `Lệnh tuyệt kỹ không hợp lệ: ${commandId}.`);
}

export function selectCombatSkill(state, { contextKey = '', floor = 1, preferredDaoTech = null, allowAuto = true } = {}) {
  if (!allowAuto) return null;
  const equipped = getEquippedSkillDetails(state);
  const equippedCodes = equipped.map((s) => s.code).join(',');
  const baseSeed = hash32(`${state?.meta?.seed ?? 1}:${state?.clock?.dayIndex ?? 0}:${contextKey}:${floor}:${equippedCodes}`);

  if (equipped.length > 0) {
    const idx = (baseSeed + Math.max(0, Math.trunc(Number(floor) || 1) - 1)) % equipped.length;
    return {
      ...equipped[idx],
      source: 'equipped_skill',
      powerBonus: EQUIPPED_SKILL_CLASH_BONUS,
    };
  }

  if (preferredDaoTech?.nameVi && (preferredDaoTech?.path || state?.cultivation?.daoPath)) {
    const path = preferredDaoTech.path || state.cultivation.daoPath;
    return {
      code: `dao:${path}`,
      nameVi: preferredDaoTech.nameVi,
      descVi: preferredDaoTech.costVi || '',
      source: 'dao_path',
      ...daoVfx(path),
      powerBonus: 0,
    };
  }

  const learned = state?.social?.learnedSkills ?? [];
  if (learned.length > 0) {
    const idx = baseSeed % learned.length;
    const skill = learned[idx];
    return {
      code: skill.code,
      nameVi: skill.nameVi || skill.code,
      descVi: skill.descVi || '',
      source: 'learned_skill',
      ...skillVisual(skill),
      powerBonus: 0,
    };
  }

  return null;
}

export function buildCombatClash(state, {
  kind = 'gate',
  action = 'advance',
  isSkillAction = false,
  floor = 1,
  titleVi = 'Giao chiến',
  stanceLabelVi = '',
  enemyName = 'Yêu vật',
  enemyGlyph = '妖',
  playerPower = 0,
  enemyPower = 0,
  win = false,
  daoEffect = null,
  autoSkill = null,
} = {}) {
  const cult = ensureCultivationState(state);
  const tier = CULTIVATION_TIERS.find((t) => t.tier === (cult.realmTier ?? 0)) ?? CULTIVATION_TIERS[0];
  const eq = ensureEquipment(state);
  const swordItem = eq.sword ? findItem(eq.sword) : null;
  const equipped = getEquippedSkillDetails(state);

  return {
    kind,
    action,
    skill: Boolean(isSkillAction || autoSkill),
    floor,
    titleVi,
    stanceLabelVi,
    playerName: state?.player?.name || 'Ngươi',
    playerPortrait: playerPortrait(state?.player?.gender),
    playerRealmVi: tier?.nameVi || 'Phàm Nhân',
    enemyName,
    enemyGlyph: enemyGlyph || '妖',
    playerPower,
    enemyPower,
    win: Boolean(win),
    autoSkill: autoSkill
      ? {
        code: autoSkill.code,
        nameVi: autoSkill.nameVi,
        descVi: autoSkill.descVi || '',
        source: autoSkill.source || 'equipped_skill',
        element: autoSkill.element || 'hư',
        vfx: autoSkill.vfx || 'palm',
        glyph: autoSkill.glyph || '掌',
        powerBonus: autoSkill.powerBonus ?? 0,
      }
      : null,
    daoTech: daoEffect?.nameVi
      ? {
        path: daoEffect.path,
        nameVi: daoEffect.nameVi,
        ...daoVfx(daoEffect.path),
      }
      : null,
    equippedSkills: equipped.map((s) => ({
      code: s.code,
      nameVi: s.nameVi,
      glyph: s.glyph,
      vfx: s.vfx,
    })),
    weaponTagVi: swordItem?.nameVi || '',
  };
}
