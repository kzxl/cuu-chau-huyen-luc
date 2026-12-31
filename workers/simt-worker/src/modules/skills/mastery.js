/** Combat skill loadout slots, mastery progression, C#-style awakening, bazaar purchase, and gate drops. */
import { chargeLiquid } from '../../core/ledger.js';
import { SimError, ensureCultivationState } from '../../core/state.js';
import { logChronicle } from '../../core/state-utils.js';
import { CULTIVATION_TIERS } from '../../core/world-data.js';
import {
  ATTR_LABELS_VI,
  BASIC_SKILLS,
  ELEMENT_LABELS_VI,
  EQUIPPED_SKILL_CLASH_BONUS,
  MASTERY_RANKS,
  MAX_CUSTOM_SKILLS,
  MAX_EQUIPPED_SKILLS,
  SKILL_COMBOS,
  SKILL_EVOLUTIONS,
  findBasicSkill,
  getSkillMeta,
  hash32,
} from './catalog.js';

function ensureSocial(state) {
  if (!state.social) {
    state.social = {
      affinity: {},
      retainers: [],
      learnedSkills: [],
      equippedSkills: [],
      skillMastery: {},
      skillAttempts: {},
      skillEvolutions: {},
      pinnedSkill: null,
      lastChatDay: {},
      favors: {},
    };
  }
  if (!Array.isArray(state.social.learnedSkills)) state.social.learnedSkills = [];
  if (!Array.isArray(state.social.equippedSkills)) state.social.equippedSkills = [];
  if (!state.social.skillMastery || typeof state.social.skillMastery !== 'object') state.social.skillMastery = {};
  if (!state.social.skillAttempts || typeof state.social.skillAttempts !== 'object') state.social.skillAttempts = {};
  if (!state.social.skillEvolutions || typeof state.social.skillEvolutions !== 'object') state.social.skillEvolutions = {};
  if (state.social.pinnedSkill && !state.social.equippedSkills.includes(state.social.pinnedSkill)) {
    state.social.pinnedSkill = null;
  }
  return state.social;
}

function masteryEntryForRank(rank) {
  const clamped = Math.max(1, Math.min(MASTERY_RANKS.length, Math.trunc(Number(rank) || 1)));
  return MASTERY_RANKS[clamped - 1];
}

export function getSkillMastery(state, code) {
  const key = String(code ?? '').trim();
  const raw = state?.social?.skillMastery?.[key];
  const rank = Math.max(1, Math.min(MASTERY_RANKS.length, Math.trunc(Number(raw?.rank) || 1)));
  const info = masteryEntryForRank(rank);
  const isMax = rank >= MASTERY_RANKS.length;
  const xp = isMax ? info.maxXp : Math.max(0, Math.min(info.maxXp, Math.trunc(Number(raw?.xp) || 0)));
  const uses = Math.max(0, Math.trunc(Number(raw?.uses) || 0));
  return {
    rank: info.rank,
    nameVi: info.nameVi,
    xp,
    maxXp: info.maxXp,
    uses,
    isMax,
    powerBonus: info.powerBonus,
    effectMult: info.effectMult,
  };
}

export function recordSkillUse(state, code, xpGain = 10) {
  const key = String(code ?? '').trim();
  const rawGain = Math.max(0, Math.trunc(Number(xpGain) || 0));
  const social = ensureSocial(state);
  const learned = social.learnedSkills.some((s) => String(s?.code ?? '') === key);
  if (!key || !learned) return null;

  const evo = SKILL_EVOLUTIONS[social.skillEvolutions[key]] ?? null;
  const comboXpPct = computeEquippedSkillCombos(state).masteryXpPct || 0;
  const xpPctBonus = (evo?.masteryXpPct || 0) + comboXpPct;
  const gain = xpPctBonus > 0 ? Math.max(rawGain, Math.round(rawGain * (1 + xpPctBonus / 100))) : rawGain;

  const prev = social.skillMastery[key];
  let rank = Math.max(1, Math.min(MASTERY_RANKS.length, Math.trunc(Number(prev?.rank) || 1)));
  let xp = Math.max(0, Math.trunc(Number(prev?.xp) || 0)) + gain;
  const uses = Math.max(0, Math.trunc(Number(prev?.uses) || 0)) + 1;
  let leveledUp = false;

  while (rank < MASTERY_RANKS.length) {
    const needed = masteryEntryForRank(rank).maxXp;
    if (xp >= needed) {
      xp -= needed;
      rank += 1;
      leveledUp = true;
    } else {
      break;
    }
  }
  const info = masteryEntryForRank(rank);
  const isMax = rank >= MASTERY_RANKS.length;
  if (isMax) xp = info.maxXp;

  social.skillMastery[key] = { rank, xp, uses };
  return {
    code: key,
    xpGain: gain,
    leveledUp,
    rank: info.rank,
    nameVi: info.nameVi,
    xp,
    maxXp: info.maxXp,
    isMax,
    powerBonus: info.powerBonus,
    effectMult: info.effectMult,
  };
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

export function learnBasicSkill(state, code, sourceLabelVi = 'Cơ duyên') {
  const basic = findBasicSkill(code);
  if (!basic) return { learned: false, skill: null, autoEquipped: false };
  const social = ensureSocial(state);
  if (social.learnedSkills.some((s) => String(s?.code ?? '') === basic.code)) {
    return { learned: false, skill: basic, autoEquipped: false };
  }
  social.learnedSkills.push({
    code: basic.code,
    nameVi: basic.nameVi,
    descVi: basic.descVi,
    grade: basic.grade,
    gradeVi: basic.gradeVi,
    teacherId: null,
    teacherNameVi: sourceLabelVi,
    learnedDay: state.clock?.dayIndex ?? 0,
  });
  if (!social.skillMastery[basic.code]) {
    social.skillMastery[basic.code] = { rank: 1, xp: 0, uses: 0 };
  }
  const autoEquipped = autoEquipIfSlotFree(state, basic.code);
  return { learned: true, skill: basic, autoEquipped };
}

function hydrateSkillDetail(state, skill) {
  const social = ensureSocial(state);
  const mastery = getSkillMastery(state, skill.code);
  const evoCode = social.skillEvolutions[skill.code];
  const evolution = evoCode && SKILL_EVOLUTIONS[evoCode] ? SKILL_EVOLUTIONS[evoCode] : null;
  const effectMult = Number((mastery.effectMult + (evolution?.effectMultBonus || 0)).toFixed(2));
  const meta = getSkillMeta(skill, effectMult);
  return {
    code: skill.code,
    nameVi: skill.nameVi || meta.nameVi,
    descVi: skill.descVi || meta.descVi,
    teacherNameVi: skill.teacherNameVi || '',
    grade: skill.grade || meta.grade,
    gradeVi: skill.gradeVi || meta.gradeVi,
    targeting: meta.targeting,
    roleLabelVi: meta.roleLabelVi,
    element: meta.element,
    elementLabelVi: meta.elementLabelVi,
    secondaryElement: meta.secondaryElement,
    secondaryElementLabelVi: meta.secondaryElementLabelVi,
    isCustom: Boolean(meta.isCustom),
    vfx: meta.vfx,
    glyph: meta.glyph,
    supportEffect: meta.supportEffect,
    effectSummaryVi: meta.effectSummaryVi,
    mastery,
    evolution,
    canEvolve: mastery.rank >= 3,
    isPinned: social.pinnedSkill === skill.code,
    effectMult,
    powerBonus: mastery.powerBonus + (evolution?.powerBonus || 0),
  };
}

export function computeEquippedSkillCombos(state) {
  const equipped = ensureEquippedSkills(state);
  const social = ensureSocial(state);
  const byCode = new Map(social.learnedSkills.map((s) => [String(s?.code ?? ''), s]));
  const skills = equipped
    .map((code) => byCode.get(code))
    .filter(Boolean)
    .map((skill) => {
      const meta = getSkillMeta(skill, 1.0);
      return { code: skill.code, element: meta.element, targeting: meta.targeting, secondaryElement: meta.secondaryElement };
    });

  const result = {
    activeCombos: [],
    combatBonus: 0,
    effectMultBonus: 0,
    extraStamina: 0,
    extraFatigueRelief: 0,
    loseFatigueCutPct: 0,
    masteryXpPct: 0,
    negateElementalDisadvantage: false,
  };
  for (const combo of SKILL_COMBOS) {
    if (!combo.check(skills)) continue;
    result.activeCombos.push({ code: combo.code, nameVi: combo.nameVi, summaryVi: combo.summaryVi });
    const b = combo.bonuses;
    if (b.combatBonus) result.combatBonus += b.combatBonus;
    if (b.effectMultBonus) result.effectMultBonus = Number((result.effectMultBonus + b.effectMultBonus).toFixed(2));
    if (b.extraStamina) result.extraStamina += b.extraStamina;
    if (b.extraFatigueRelief) result.extraFatigueRelief += b.extraFatigueRelief;
    if (b.loseFatigueCutPct) result.loseFatigueCutPct += b.loseFatigueCutPct;
    if (b.masteryXpPct) result.masteryXpPct += b.masteryXpPct;
    if (b.negateElementalDisadvantage) result.negateElementalDisadvantage = true;
  }
  return result;
}

export function evolveSkill(state, skillCode, branchCode) {
  const code = String(skillCode ?? '').trim();
  const branch = SKILL_EVOLUTIONS[String(branchCode ?? '').trim()];
  if (!branch) throw new SimError('skill.evolution', 'Nhánh ý cảnh không hợp lệ.');
  const social = ensureSocial(state);
  const skill = social.learnedSkills.find((s) => String(s?.code ?? '') === code);
  if (!skill) throw new SimError('skill.not_learned', 'Bạn chưa học kỹ năng này.');
  const mastery = getSkillMastery(state, code);
  if (mastery.rank < 3) {
    throw new SimError('skill.rank_required', `Cần đạt Đại Thành (Bậc 3) để thức tỉnh ý cảnh cho ${skill.nameVi}.`);
  }
  const prev = social.skillEvolutions[code] ?? null;
  if (prev === branch.code) {
    throw new SimError('skill.same_evolution', `${skill.nameVi} đã theo ${branch.nameVi} rồi.`);
  }
  if (prev) {
    const c = ensureCultivationState(state);
    if ((c.daoInsights ?? 0) < 1) {
      throw new SimError('skill.evolve_cost', 'Chuyển đổi nhánh ý cảnh cần 1 Ngộ Đạo.');
    }
    c.daoInsights -= 1;
  }
  social.skillEvolutions[code] = branch.code;
  logChronicle(state, `Thức tỉnh ý cảnh: ${skill.nameVi}`, `${skill.nameVi} lĩnh ngộ ${branch.nameVi} (${branch.descVi}).`);
  return {
    ok: true,
    code,
    branch,
    message: `${skill.nameVi} ${prev ? 'chuyển sang' : 'thức tỉnh'} ${branch.nameVi}! ${branch.descVi}`,
    daysAdvanced: 0,
  };
}

export function pinCombatSkill(state, skillCode) {
  const code = String(skillCode ?? '').trim();
  const social = ensureSocial(state);
  if (!code || code === 'none' || social.pinnedSkill === code) {
    social.pinnedSkill = null;
    return { ok: true, pinnedSkill: null, message: 'Đã bỏ ghim chiêu chủ lực, quay về tự chọn thông minh.', daysAdvanced: 0 };
  }
  const equipped = ensureEquippedSkills(state);
  if (!equipped.includes(code)) {
    throw new SimError('skill.not_equipped', 'Chỉ có thể ghim tuyệt kỹ đang trang bị trong 3 ô chiến đấu.');
  }
  const skill = social.learnedSkills.find((s) => String(s?.code ?? '') === code);
  social.pinnedSkill = code;
  return {
    ok: true,
    pinnedSkill: code,
    message: `Đã ghim ${skill?.nameVi || code} làm chiêu chủ lực (+3 lực tụ thần khi xuất chiêu).`,
    daysAdvanced: 0,
  };
}

const FUSION_ROLE_NOUNS = {
  aoe: 'Trận',
  cleave: 'Trảm',
  single: 'Kiếm',
  support: 'Quyết',
};

const FUSION_MIDDLES = ['Phá Thiên', 'Phần Nguyên', 'Diệt Yêu', 'Hỗn Nguyên', 'Chấn Cửu Tiêu', 'Quy Nhất'];

export function getFusionCandidates(state) {
  const c = ensureCultivationState(state);
  if ((c.realmTier ?? 0) < 2) return [];
  const social = ensureSocial(state);
  const customCount = social.learnedSkills.filter((s) => s?.isCustom || String(s?.code ?? '').startsWith('custom_')).length;
  if (customCount >= MAX_CUSTOM_SKILLS) return [];
  const eligible = social.learnedSkills
    .filter((s) => s?.code && !s.isCustom && !String(s.code).startsWith('custom_') && getSkillMastery(state, s.code).rank >= 2);
  if (eligible.length < 2) return [];
  const pairs = [];
  for (let i = 0; i < eligible.length && pairs.length < 6; i += 1) {
    for (let j = i + 1; j < eligible.length && pairs.length < 6; j += 1) {
      const a = eligible[i];
      const b = eligible[j];
      const ma = getSkillMeta(a, 1.0);
      const mb = getSkillMeta(b, 1.0);
      pairs.push({
        codeA: a.code,
        codeB: b.code,
        labelVi: `${a.nameVi} + ${b.nameVi}`,
        previewVi: `${ma.elementLabelVi}${mb.element !== ma.element ? `/${mb.elementLabelVi}` : ''} · ${ma.roleLabelVi}`,
      });
    }
  }
  return pairs;
}

export function fuseSkills(state, codeA, codeB) {
  const aCode = String(codeA ?? '').trim();
  const bCode = String(codeB ?? '').trim();
  const c = ensureCultivationState(state);
  if ((c.realmTier ?? 0) < 2) {
    throw new SimError('skill.fuse_realm', 'Cần đạt Trúc Cơ (bậc 2) mới có thể dung hợp tự sáng tuyệt kỹ.');
  }
  if (!aCode || !bCode || aCode === bCode) {
    throw new SimError('skill.fuse_pair', 'Cần chọn hai tuyệt kỹ khác nhau để dung hợp.');
  }
  const social = ensureSocial(state);
  const skillA = social.learnedSkills.find((s) => String(s?.code ?? '') === aCode);
  const skillB = social.learnedSkills.find((s) => String(s?.code ?? '') === bCode);
  if (!skillA || !skillB) {
    throw new SimError('skill.not_learned', 'Chưa học đủ hai tuyệt kỹ cần dung hợp.');
  }
  if (skillA.isCustom || skillB.isCustom || aCode.startsWith('custom_') || bCode.startsWith('custom_')) {
    throw new SimError('skill.fuse_custom', 'Không thể dung hợp tiếp từ tuyệt kỹ tự sáng.');
  }
  if (getSkillMastery(state, aCode).rank < 2 || getSkillMastery(state, bCode).rank < 2) {
    throw new SimError('skill.fuse_rank', 'Cả hai tuyệt kỹ cần đạt Tiểu Thành (Bậc 2) trở lên.');
  }
  const customCount = social.learnedSkills.filter((s) => s?.isCustom || String(s?.code ?? '').startsWith('custom_')).length;
  if (customCount >= MAX_CUSTOM_SKILLS) {
    throw new SimError('skill.fuse_limit', `Mỗi tu sĩ chỉ có thể tự sáng tối đa ${MAX_CUSTOM_SKILLS} tuyệt kỹ.`);
  }
  if ((c.daoInsights ?? 0) < 2 || (c.spiritQi ?? 0) < 25) {
    throw new SimError('skill.fuse_cost', 'Dung hợp tự sáng tuyệt kỹ cần 2 Ngộ Đạo và 25 linh khí.');
  }

  c.daoInsights -= 2;
  c.spiritQi -= 25;

  const metaA = getSkillMeta(skillA, 1.0);
  const metaB = getSkillMeta(skillB, 1.0);
  const sigHash = hash32(`${aCode}:${bCode}:${customCount}:${state.meta?.seed ?? 1}`);
  const newCode = `custom_${sigHash.toString(16).slice(0, 8)}`;
  const middle = FUSION_MIDDLES[sigHash % FUSION_MIDDLES.length];
  const noun = FUSION_ROLE_NOUNS[metaA.targeting] || 'Quyết';
  const secEl = metaB.element && metaB.element !== metaA.element ? metaB.element : null;
  const nameVi = `${metaA.elementLabelVi}${secEl ? ` ${ELEMENT_LABELS_VI[secEl]}` : ''} ${middle} ${noun}`;
  const hybridSupport = (metaB.targeting === 'support' || metaB.supportEffect)
    ? (metaA.targeting === 'support'
      ? { fatigueRelief: 8, staminaGain: 10, stressRelief: 3 }
      : { fatigueRelief: 4, staminaGain: 5 })
    : metaA.supportEffect;

  const created = {
    code: newCode,
    nameVi,
    descVi: `Tuyệt kỹ tự sáng dung hợp từ ${skillA.nameVi} và ${skillB.nameVi}.`,
    grade: 'dia',
    gradeVi: 'Tự Sáng · Địa giai',
    isCustom: true,
    targeting: metaA.targeting,
    element: metaA.element,
    secondaryElement: secEl,
    vfx: metaA.vfx,
    glyph: metaA.glyph,
    supportEffect: hybridSupport,
    teacherId: null,
    teacherNameVi: 'Tự sáng dung hợp',
    learnedDay: state.clock?.dayIndex ?? 0,
  };
  social.learnedSkills.push(created);
  social.skillMastery[newCode] = { rank: 1, xp: 0, uses: 0 };
  const autoEquipped = autoEquipIfSlotFree(state, newCode);
  logChronicle(state, `Tự sáng tuyệt kỹ: ${nameVi}`, `Dung hợp ${skillA.nameVi} + ${skillB.nameVi} thành tuyệt kỹ Địa giai ${nameVi}.`);
  return {
    ok: true,
    skill: created,
    autoEquipped,
    message: `Dung hợp thành công! Tự sáng tuyệt kỹ Địa giai [${nameVi}]${autoEquipped ? ' (đã tự lắp vào ô chiến đấu)' : ''}.`,
    daysAdvanced: 1,
  };
}

export function getEquippedSkillDetails(state) {
  const equipped = ensureEquippedSkills(state);
  const byCode = new Map(state.social.learnedSkills.map((s) => [String(s?.code ?? ''), s]));
  return equipped
    .map((code) => byCode.get(code))
    .filter(Boolean)
    .map((skill) => hydrateSkillDetail(state, skill));
}

export function getLearnedUnequippedDetails(state) {
  const equippedSet = new Set(ensureEquippedSkills(state));
  return ensureSocial(state).learnedSkills
    .filter((s) => s?.code && !equippedSet.has(String(s.code)))
    .map((skill) => hydrateSkillDetail(state, skill));
}

/** Exact C# PlayerModule.cs:845 awakening formula in permille (50..950). */
export function getAwakeningChancePermille(state, skillCode) {
  const code = String(skillCode ?? '').trim();
  const social = state?.social;
  if (social?.learnedSkills?.some((s) => String(s?.code ?? '') === code)) return 1000;
  const basic = findBasicSkill(code);
  const [pKey, sKey] = basic?.matchAttrs ?? ['war', 'int'];
  const attrs = state?.player?.attributes ?? {};
  const pVal = Number(attrs[pKey] ?? 50);
  const sVal = Number(attrs[sKey] ?? 50);
  const lckVal = Number(attrs.lck ?? 50);
  const attempts = Math.max(0, Math.trunc(Number(social?.skillAttempts?.[code]) || 0));

  const baseChance = 250;
  const primaryBonus = (pVal - 50) * 12;
  const secondaryBonus = (sVal - 50) * 8;
  const lckBonus = (lckVal - 50) * 5;
  const attemptBonus = attempts * 150;
  return Math.max(50, Math.min(950, Math.round(baseChance + primaryBonus + secondaryBonus + lckBonus + attemptBonus)));
}

export function getComprehendableBasicSkills(state) {
  const social = ensureSocial(state);
  const learnedSet = new Set(social.learnedSkills.map((s) => String(s?.code ?? '')));
  const realmTier = state?.cultivation?.realmTier ?? 0;
  return BASIC_SKILLS
    .filter((s) => !learnedSet.has(s.code))
    .map((s) => {
      const chancePermille = getAwakeningChancePermille(state, s.code);
      const attempts = Math.max(0, Math.trunc(Number(social.skillAttempts[s.code]) || 0));
      const meta = getSkillMeta(s, 1.0);
      return {
        code: s.code,
        nameVi: s.nameVi,
        descVi: s.descVi,
        grade: s.grade,
        gradeVi: s.gradeVi,
        targeting: s.targeting,
        roleLabelVi: meta.roleLabelVi,
        element: s.element,
        elementLabelVi: meta.elementLabelVi,
        glyph: meta.glyph,
        price: s.price,
        minRealmTier: s.minRealmTier,
        unlocked: realmTier >= s.minRealmTier,
        chancePermille,
        chancePct: Math.round(chancePermille / 10),
        attempts,
        matchAttrsLabelVi: s.matchAttrs.map((k) => ATTR_LABELS_VI[k] || k).join(' + '),
        effectSummaryVi: meta.effectSummaryVi,
      };
    });
}

function addConsolationExp(state, expGain) {
  const cult = ensureCultivationState(state);
  cult.cultivationExp = Math.min(2500, Math.max(0, Math.trunc((cult.cultivationExp ?? 0) + expGain)));
}

export function practiceSkill(state, skillCode) {
  const code = String(skillCode ?? '').trim();
  const social = ensureSocial(state);
  const learned = social.learnedSkills.find((s) => String(s?.code ?? '') === code);
  const basic = findBasicSkill(code);
  if (!learned && !basic) throw new SimError('skill.not_found', 'Không tìm thấy công pháp này.');

  if ((state.player?.fatigue ?? 0) >= 92 || (state.player?.stamina ?? 0) < 10) {
    throw new SimError('skill.exhausted', 'Khí huyết suy kiệt (cần ≥10 thể lực, mệt <92%). Hãy nghỉ ngơi trước khi lĩnh ngộ.');
  }

  if (learned) {
    state.player.stamina = Math.max(0, (state.player.stamina ?? 0) - 10);
    state.player.fatigue = Math.min(100, (state.player.fatigue ?? 0) + 4);
    const update = recordSkillUse(state, code, 15);
    const rankNote = update?.leveledUp ? ` Đột phá ${update.nameVi} (Bậc ${update.rank})!` : ` (${update.xp}/${update.maxXp} ${update.nameVi})`;
    return {
      message: `Khổ luyện ${learned.nameVi} (+15 thuần thục).${rankNote}`,
      daysAdvanced: 0,
      awakened: false,
      leveledUp: Boolean(update?.leveledUp),
      mastery: update,
    };
  }

  const realmTier = state?.cultivation?.realmTier ?? 0;
  if (realmTier < basic.minRealmTier) {
    const reqName = CULTIVATION_TIERS.find((t) => t.tier === basic.minRealmTier)?.nameVi ?? `bậc ${basic.minRealmTier}`;
    throw new SimError('skill.realm_locked', `Công pháp ${basic.nameVi} (${basic.gradeVi}) yêu cầu cảnh giới ${reqName}.`);
  }

  state.player.stamina = Math.max(0, (state.player.stamina ?? 0) - 10);
  state.player.fatigue = Math.min(100, (state.player.fatigue ?? 0) + 4);

  const chance = getAwakeningChancePermille(state, code);
  const attempts = Math.max(0, Math.trunc(Number(social.skillAttempts[code]) || 0));
  const roll = (hash32(`awake:${state.meta?.seed ?? 1}:${state.clock?.dayIndex ?? 0}:${code}:${attempts}`) % 1000) + 1;

  if (roll <= chance) {
    learnBasicSkill(state, code, 'Tự lĩnh ngộ');
    delete social.skillAttempts[code];
    const update = recordSkillUse(state, code, 10);
    return {
      message: `Đốn ngộ thành công! Tự lĩnh hội ${basic.nameVi} (${basic.gradeVi}) — ${getSkillMeta(basic).roleLabelVi}.`,
      daysAdvanced: 0,
      awakened: true,
      leveledUp: Boolean(update?.leveledUp),
      mastery: update,
    };
  }

  social.skillAttempts[code] = attempts + 1;
  addConsolationExp(state, 4);
  const nextPct = Math.round(getAwakeningChancePermille(state, code) / 10);
  return {
    message: `Chưa thể đốn ngộ ${basic.nameVi}. Tích lũy cảm ngộ (+4 Tu Vi, lần sau ${nextPct}%).`,
    daysAdvanced: 0,
    awakened: false,
    leveledUp: false,
    mastery: null,
  };
}

export function buyBasicSkill(state, skillCode) {
  const code = String(skillCode ?? '').trim();
  const basic = findBasicSkill(code);
  if (!basic) throw new SimError('skill.not_found', 'Sạp bí kíp không có công pháp này.');
  const social = ensureSocial(state);
  if (social.learnedSkills.some((s) => String(s?.code ?? '') === basic.code)) {
    throw new SimError('skill.already_learned', `Bạn đã học ${basic.nameVi} rồi.`);
  }
  const realmTier = state?.cultivation?.realmTier ?? 0;
  if (realmTier < basic.minRealmTier) {
    const reqName = CULTIVATION_TIERS.find((t) => t.tier === basic.minRealmTier)?.nameVi ?? `bậc ${basic.minRealmTier}`;
    throw new SimError('skill.realm_locked', `${basic.nameVi} (${basic.gradeVi}) cần cảnh giới ${reqName}.`);
  }
  chargeLiquid(state, basic.price, 'SKILL.BUY', `Mua bí kíp ${basic.nameVi}`, 'skills');
  const res = learnBasicSkill(state, basic.code, 'Phường Thị');
  const equipNote = res.autoEquipped ? ' Đã tự lắp vào ô kỹ năng chiến đấu!' : '';
  return {
    message: `Đã mua và lĩnh hội ${basic.nameVi} (${basic.gradeVi}) với giá ${basic.price} linh thạch.${equipNote}`,
    daysAdvanced: 0,
  };
}

/** Deterministic basic manual drop on Gate boss clear (never mutates rngState). */
export function pickGateSkillDrop(state, { gateId = 0, rank = 'E' } = {}) {
  const social = ensureSocial(state);
  const learnedSet = new Set(social.learnedSkills.map((s) => String(s?.code ?? '')));
  const allowHoang = String(rank || 'E') !== 'E';
  const pool = BASIC_SKILLS.filter((s) => !learnedSet.has(s.code) && (s.grade === 'pham' || (allowHoang && s.grade === 'hoang')));
  if (pool.length === 0) return null;

  const h = hash32(`gate_drop:${state?.meta?.seed ?? 1}:${gateId}:${state?.clock?.dayIndex ?? 0}:${social.learnedSkills.length}`);
  const guaranteedEarly = social.learnedSkills.length < 2;
  if (!guaranteedEarly && (h % 100) >= 40) return null;
  return pool[h % pool.length];
}


export function previewSkillEquipCommand(state, commandId) {
  const [verb, ...rest] = String(commandId ?? '').split(':');
  const code = rest.join(':').trim();
  const social = ensureSocial(state);

  if (verb === 'buy_skill') {
    const basic = findBasicSkill(code);
    if (!basic) return 'Không tìm thấy bí kíp này.';
    return `Mua ${basic.nameVi} (${basic.gradeVi}) giá ${basic.price} linh thạch. Học ngay và tự lắp nếu còn ô trống.`;
  }
  if (verb === 'practice_skill') {
    const learned = social.learnedSkills.find((s) => String(s?.code ?? '') === code);
    if (learned) {
      const m = getSkillMastery(state, code);
      return `Khổ luyện ${learned.nameVi} (-10 thể lực, +4 mệt): +15 thuần thục (hiện ${m.nameVi} ${m.xp}/${m.maxXp}).`;
    }
    const basic = findBasicSkill(code);
    if (!basic) return 'Không tìm thấy công pháp này.';
    const pct = Math.round(getAwakeningChancePermille(state, code) / 10);
    return `Thử lĩnh ngộ ${basic.nameVi} (-10 thể lực, +4 mệt): tỉ lệ đốn ngộ ${pct}% (thất bại vẫn +4 Tu Vi & tăng +15% lần sau).`;
  }

  if (verb === 'evolve_skill') {
    const [skillCode, branchCode] = rest;
    const skill = social.learnedSkills.find((s) => String(s?.code ?? '') === skillCode);
    const branch = SKILL_EVOLUTIONS[branchCode];
    if (!skill || !branch) return 'Lệnh thức tỉnh ý cảnh không hợp lệ.';
    const hasPrev = Boolean(social.skillEvolutions[skillCode]);
    return `Thức tỉnh ${branch.nameVi} cho ${skill.nameVi} (${hasPrev ? '1 Ngộ Đạo' : 'miễn phí lần đầu'}): ${branch.descVi}`;
  }
  if (verb === 'pin_skill') {
    if (code === 'none' || social.pinnedSkill === code) return 'Bỏ ghim chiêu chủ lực, trở về tự chọn thông minh.';
    const skill = social.learnedSkills.find((s) => String(s?.code ?? '') === code);
    if (!skill) return 'Không tìm thấy kỹ năng để ghim.';
    return `Ghim ${skill.nameVi} làm chiêu chủ lực (+3 lực tụ thần khi không bị mệt mỏi).`;
  }
  if (verb === 'fuse_skill') {
    const [aCode, bCode] = rest;
    const a = social.learnedSkills.find((s) => String(s?.code ?? '') === aCode);
    const b = social.learnedSkills.find((s) => String(s?.code ?? '') === bCode);
    if (!a || !b) return 'Lệnh dung hợp không hợp lệ.';
    return `Dung hợp ${a.nameVi} + ${b.nameVi} (2 Ngộ Đạo, 25 linh khí, 1 ngày) → 1 tuyệt kỹ Địa giai song hệ.`;
  }

  const skill = social.learnedSkills.find((s) => String(s?.code ?? '') === code);
  if (!skill) return 'Không tìm thấy tuyệt kỹ này.';
  if (verb === 'equip_skill') {
    const count = ensureEquippedSkills(state).length;
    const m = getSkillMastery(state, code);
    return `Trang bị ${skill.nameVi} vào ô kỹ năng chiến đấu (${count}/${MAX_EQUIPPED_SKILLS}). Tự động thi triển +${m.powerBonus} lực (${m.nameVi}).`;
  }
  if (verb === 'unequip_skill') {
    return `Tháo ${skill.nameVi} khỏi ô kỹ năng chiến đấu.`;
  }
  return `Thao tác kỹ năng ${skill.nameVi}.`;
}

export function executeSkillEquipCommand(state, commandId) {
  const [verb, ...rest] = String(commandId ?? '').split(':');
  const code = rest.join(':').trim();

  if (verb === 'buy_skill') return buyBasicSkill(state, code);
  if (verb === 'practice_skill') return practiceSkill(state, code);
  if (verb === 'evolve_skill') return evolveSkill(state, rest[0], rest[1]);
  if (verb === 'pin_skill') return pinCombatSkill(state, rest[0]);
  if (verb === 'fuse_skill') return fuseSkills(state, rest[0], rest[1]);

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
    const m = getSkillMastery(state, code);
    return { message: `Đã trang bị ${skill.nameVi} (${equipped.length}/${MAX_EQUIPPED_SKILLS}). Tự động tung chiêu khi giao chiến (+${m.powerBonus} lực · ${m.nameVi}).`, daysAdvanced: 0 };
  }

  if (verb === 'unequip_skill') {
    const idx = equipped.indexOf(code);
    if (idx < 0) throw new SimError('skill.not_equipped', 'Tuyệt kỹ này hiện chưa được trang bị.');
    equipped.splice(idx, 1);
    if (social.pinnedSkill === code) social.pinnedSkill = null;
    return { message: `Đã tháo ${skill?.nameVi || code} khỏi ô kỹ năng chiến đấu (${equipped.length}/${MAX_EQUIPPED_SKILLS}).`, daysAdvanced: 0 };
  }

  throw new SimError('skill.command', `Lệnh tuyệt kỹ không hợp lệ: ${commandId}.`);
}

