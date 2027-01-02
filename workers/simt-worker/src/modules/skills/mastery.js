/** Combat skill loadout slots, mastery progression, C#-style awakening, bazaar purchase, and gate drops. */
import { chargeLiquid } from '../../core/ledger.js';
import { SimError, ensureCultivationState } from '../../core/state.js';
import { logChronicle } from '../../core/state-utils.js';
import { applyDailyGainCap } from '../../core/anti-spam.js';
import { CULTIVATION_TIERS } from '../../core/world-data.js';
import {
  ATTR_LABELS_VI,
  BASIC_SKILLS,
  ELEMENT_LABELS_VI,
  EQUIPPED_SKILL_CLASH_BONUS,
  MASTERY_RANKS,
  TRAIN_RANKS,
  MAX_CUSTOM_SKILLS,
  MAX_EQUIPPED_SKILLS,
  maxSkillSlotsForRealm,
  SKILL_COMBOS,
  SKILL_EVOLUTIONS,
  findBasicSkill,
  getSkillMeta,
  hash32,
} from './catalog.js';
import { findSupportSeal, getSkillSupportSeals, maxSealSlotsForRank } from './support-seals.js';

function ensureSocial(state) {
  if (!state.social) {
    state.social = {
      affinity: {},
      retainers: [],
      learnedSkills: [],
      equippedSkills: [],
      skillMastery: {},
      skillAttempts: {},
      skillInsight: {},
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
  if (!state.social.skillInsight || typeof state.social.skillInsight !== 'object') state.social.skillInsight = {};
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

function trainEntryForRank(rank) {
  const clamped = Math.max(1, Math.min(TRAIN_RANKS.length, Math.trunc(Number(rank) || 1)));
  return TRAIN_RANKS[clamped - 1];
}

function readTrack(raw, rankKey, xpKey, table) {
  const rank = Math.max(1, Math.min(table.length, Math.trunc(Number(raw?.[rankKey]) || 1)));
  const info = table[rank - 1];
  const isMax = rank >= table.length;
  const xp = isMax ? info.maxXp : Math.max(0, Math.min(info.maxXp, Math.trunc(Number(raw?.[xpKey]) || 0)));
  return { rank, info, isMax, xp, atBottleneck: !isMax && xp >= info.maxXp };
}

function readMasteryRecord(state, code) {
  const raw = state?.social?.skillMastery?.[code] ?? {};
  const mastery = readTrack(raw, 'rank', 'xp', MASTERY_RANKS);
  const train = readTrack(raw, 'trainRank', 'trainXp', TRAIN_RANKS);
  return {
    rank: mastery.rank,
    xp: mastery.xp,
    uses: Math.max(0, Math.trunc(Number(raw?.uses) || 0)),
    breakAttempts: Math.max(0, Math.trunc(Number(raw?.breakAttempts) || 0)),
    trainRank: train.rank,
    trainXp: train.xp,
    trainBreakAttempts: Math.max(0, Math.trunc(Number(raw?.trainBreakAttempts) || 0)),
    mastery,
    train,
  };
}

function writeMasteryRecord(social, code, rec) {
  social.skillMastery[code] = {
    rank: rec.rank,
    xp: rec.xp,
    uses: rec.uses,
    breakAttempts: rec.breakAttempts,
    trainRank: rec.trainRank,
    trainXp: rec.trainXp,
    trainBreakAttempts: rec.trainBreakAttempts,
  };
}

const BREAK_BASE_PERMILLE = Object.freeze({
  mastery: Object.freeze([0, 700, 560, 420, 300]),
  train: Object.freeze([0, 760, 620, 480, 340]),
});

function breakthroughChancePermille(state, rec, track) {
  const lane = track === 'train' ? rec.train : rec.mastery;
  if (!lane.atBottleneck) return 0;
  const attempts = track === 'train' ? rec.trainBreakAttempts : rec.breakAttempts;
  const attrs = state?.player?.attributes ?? {};
  const wil = Number(attrs.wil ?? 50);
  const lck = Number(attrs.lck ?? 50);
  const base = BREAK_BASE_PERMILLE[track === 'train' ? 'train' : 'mastery'][lane.rank] ?? 280;
  return Math.max(80, Math.min(920, Math.round(base + (wil - 50) * 4 + (lck - 50) * 3 + attempts * 70)));
}

function requirePracticeVigor(state) {
  if ((state.player?.fatigue ?? 0) >= 92 || (state.player?.stamina ?? 0) < 10) {
    throw new SimError('skill.exhausted', 'Khí huyết suy kiệt (cần ≥10 thể lực, mệt <92%). Hãy nghỉ ngơi trước khi lĩnh ngộ.');
  }
}

function spendPracticeVigor(state) {
  state.player.stamina = Math.max(0, (state.player.stamina ?? 0) - 10);
  state.player.fatigue = Math.min(100, (state.player.fatigue ?? 0) + 4);
}

export function getSkillMastery(state, code) {
  const key = String(code ?? '').trim();
  const rec = readMasteryRecord(state, key);
  const info = rec.mastery.info;
  const trainInfo = rec.train.info;
  const masteryChance = breakthroughChancePermille(state, rec, 'mastery');
  const trainChance = breakthroughChancePermille(state, rec, 'train');
  return {
    rank: info.rank,
    nameVi: info.nameVi,
    xp: rec.xp,
    maxXp: info.maxXp,
    uses: rec.uses,
    isMax: rec.mastery.isMax,
    atBottleneck: rec.mastery.atBottleneck,
    breakthroughPct: Math.round(masteryChance / 10),
    powerBonus: info.powerBonus,
    effectMult: info.effectMult,
    trainRank: trainInfo.rank,
    trainNameVi: trainInfo.nameVi,
    trainXp: rec.trainXp,
    trainMaxXp: trainInfo.maxXp,
    trainIsMax: rec.train.isMax,
    trainAtBottleneck: rec.train.atBottleneck,
    trainBreakthroughPct: Math.round(trainChance / 10),
    trainSpeedPct: trainInfo.speedPct,
  };
}

/** Permille breakthrough chance for a bottlenecked track. 0 when the bar is not full. */
export function getSkillBreakthroughChancePermille(state, code, track = 'mastery') {
  const key = String(code ?? '').trim();
  const learned = state?.social?.learnedSkills?.some((s) => String(s?.code ?? '') === key);
  if (!key || !learned) return 0;
  return breakthroughChancePermille(state, readMasteryRecord(state, key), track === 'train' ? 'train' : 'mastery');
}

export function recordSkillUse(state, code, xpGain = 10) {
  const key = String(code ?? '').trim();
  const rawGain = Math.max(0, Math.trunc(Number(xpGain) || 0));
  const social = ensureSocial(state);
  const learned = social.learnedSkills.some((s) => String(s?.code ?? '') === key);
  if (!key || !learned) return null;

  const rec = readMasteryRecord(state, key);
  const evo = SKILL_EVOLUTIONS[social.skillEvolutions[key]] ?? null;
  const comboXpPct = computeEquippedSkillCombos(state).masteryXpPct || 0;
  const xpPctBonus = rec.train.info.speedPct + (evo?.masteryXpPct || 0) + comboXpPct;
  const requestedGain = xpPctBonus > 0 ? Math.max(rawGain, Math.round(rawGain * (1 + xpPctBonus / 100))) : rawGain;
  const gain = applyDailyGainCap(state, 'skillMastery', key, requestedGain, { fullCap: 24, halfCap: 48, hardCap: 72 }).applied;

  const wasBelow = rec.xp < rec.mastery.info.maxXp;
  rec.uses += 1;
  if (!rec.mastery.isMax) rec.xp = Math.min(rec.mastery.info.maxXp, rec.xp + gain);
  else rec.xp = rec.mastery.info.maxXp;
  writeMasteryRecord(social, key, rec);
  const insightGained = grantSameElementInsight(state, key, rec.uses);

  const info = masteryEntryForRank(rec.rank);
  const reachedBottleneck = !rec.mastery.isMax && wasBelow && rec.xp >= info.maxXp;
  return {
    code: key,
    xpGain: gain,
    leveledUp: false,
    reachedBottleneck,
    atBottleneck: !rec.mastery.isMax && rec.xp >= info.maxXp,
    insightGained,
    rank: info.rank,
    nameVi: info.nameVi,
    xp: rec.xp,
    maxXp: info.maxXp,
    isMax: rec.mastery.isMax,
    powerBonus: info.powerBonus,
    effectMult: info.effectMult,
  };
}

const INSIGHT_CAP = 8;
const INSIGHT_CHANCE_PCT = 30;
const INSIGHT_PERMILLE = 40;

function skillElementsOf(state, code) {
  const social = state?.social;
  const skill = social?.learnedSkills?.find((s) => String(s?.code ?? '') === code) ?? findBasicSkill(code);
  if (!skill) return [];
  const meta = getSkillMeta(skill, 1);
  return [...new Set([meta.element, meta.secondaryElement].filter((el) => el && el !== 'hư'))];
}

/** Using a learned skill can raise insight for unlearned manuals of the same element. */
function grantSameElementInsight(state, usedCode, uses) {
  const social = ensureSocial(state);
  const elements = new Set(skillElementsOf(state, usedCode));
  if (elements.size === 0) return [];
  const learned = new Set(social.learnedSkills.map((s) => String(s?.code ?? '')));
  const gained = [];
  for (const basic of BASIC_SKILLS) {
    if (learned.has(basic.code) || !elements.has(basic.element)) continue;
    const current = Math.max(0, Math.min(INSIGHT_CAP, Math.trunc(Number(social.skillInsight[basic.code]) || 0)));
    if (current >= INSIGHT_CAP) continue;
    const roll = hash32(`insight:${state.meta?.seed ?? 1}:${state.clock?.dayIndex ?? 0}:${usedCode}:${basic.code}:${uses}`) % 100;
    if (roll >= INSIGHT_CHANCE_PCT) continue;
    social.skillInsight[basic.code] = current + 1;
    gained.push({ code: basic.code, nameVi: basic.nameVi, insight: current + 1 });
  }
  return gained;
}

function learnedSkillOrThrow(state, code) {
  const social = ensureSocial(state);
  const skill = social.learnedSkills.find((s) => String(s?.code ?? '') === code);
  if (!skill) throw new SimError('skill.not_learned', 'Bạn chưa lĩnh hội tuyệt kỹ này.');
  return { social, skill };
}

function attemptTrackBreakthrough(state, code, track) {
  const { social, skill } = learnedSkillOrThrow(state, code);
  const rec = readMasteryRecord(state, code);
  const lane = track === 'train' ? rec.train : rec.mastery;
  if (lane.isMax) {
    throw new SimError('skill.max_rank', `${skill.nameVi} đã đạt ${lane.info.nameVi}.`);
  }
  if (!lane.atBottleneck) {
    throw new SimError('skill.not_bottleneck', `${skill.nameVi} chưa tới bình cảnh ${track === 'train' ? 'luyện' : 'thông thạo'}.`);
  }

  const attempts = track === 'train' ? rec.trainBreakAttempts : rec.breakAttempts;
  const chance = breakthroughChancePermille(state, rec, track);
  const roll = (hash32(`break:${track}:${state.meta?.seed ?? 1}:${state.clock?.dayIndex ?? 0}:${code}:${lane.rank}:${attempts}`) % 1000) + 1;
  const nextInfo = track === 'train' ? trainEntryForRank(lane.rank + 1) : masteryEntryForRank(lane.rank + 1);

  if (roll <= chance) {
    if (track === 'train') {
      rec.trainRank = nextInfo.rank;
      rec.trainXp = 0;
      rec.trainBreakAttempts = 0;
    } else {
      rec.rank = nextInfo.rank;
      rec.xp = 0;
      rec.breakAttempts = 0;
    }
    writeMasteryRecord(social, code, rec);
    const speedNote = track === 'train' ? ` Tốc độ thông thạo +${nextInfo.speedPct}%.` : '';
    return {
      message: `${skill.nameVi} đột phá ${track === 'train' ? 'luyện' : 'thông thạo'} ${nextInfo.nameVi} (Bậc ${nextInfo.rank})!${speedNote}`,
      daysAdvanced: 0,
      leveledUp: track !== 'train',
      trainLeveledUp: track === 'train',
      mastery: getSkillMastery(state, code),
    };
  }

  if (track === 'train') rec.trainBreakAttempts = attempts + 1;
  else rec.breakAttempts = attempts + 1;
  writeMasteryRecord(social, code, rec);
  const nextPct = Math.round(breakthroughChancePermille(state, readMasteryRecord(state, code), track) / 10);
  return {
    message: `${skill.nameVi} chưa qua bình cảnh ${track === 'train' ? 'luyện' : 'thông thạo'}. Lần sau ${nextPct}%.`,
    daysAdvanced: 0,
    leveledUp: false,
    trainLeveledUp: false,
    mastery: getSkillMastery(state, code),
  };
}

export function breakthroughSkillMastery(state, skillCode) {
  const code = String(skillCode ?? '').trim();
  const { skill } = learnedSkillOrThrow(state, code);
  const mastery = getSkillMastery(state, code);
  if (mastery.isMax) throw new SimError('skill.max_rank', `${skill.nameVi} đã Hóa Cảnh.`);
  if (!mastery.atBottleneck) {
    throw new SimError('skill.not_bottleneck', `${skill.nameVi} chưa tới bình cảnh thông thạo.`);
  }
  requirePracticeVigor(state);
  spendPracticeVigor(state);
  return attemptTrackBreakthrough(state, code, 'mastery');
}

export function ensureEquippedSkills(state) {
  const maxSlots = maxSkillSlotsForRealm(state?.cultivation?.realmTier ?? 0);
  const social = ensureSocial(state);
  const learnedSet = new Set(social.learnedSkills.map((s) => String(s?.code ?? '')).filter(Boolean));
  const seen = new Set();
  const next = [];
  for (const raw of social.equippedSkills) {
    const code = String(raw ?? '').trim();
    if (!code || !learnedSet.has(code) || seen.has(code)) continue;
    seen.add(code);
    next.push(code);
    if (next.length >= maxSlots) break;
  }
  social.equippedSkills = next;
  return next;
}

export function autoEquipIfSlotFree(state, skillCode) {
  const code = String(skillCode ?? '').trim();
  if (!code) return false;
  const equipped = ensureEquippedSkills(state);
  const learned = state.social.learnedSkills.some((s) => String(s?.code ?? '') === code);
  if (!learned || equipped.includes(code) || equipped.length >= maxSkillSlotsForRealm(state?.cultivation?.realmTier ?? 0)) return false;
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
    .map((skill) => {
      const detail = hydrateSkillDetail(state, skill);
      return {
        ...detail,
        supportSeals: getSkillSupportSeals(state, detail.code).map((id) => {
          const found = findSupportSeal(id);
          return found ? { id: found.id, nameVi: found.nameVi, shortVi: found.shortVi, descVi: found.descVi } : { id, nameVi: id, shortVi: id, descVi: '' };
        }),
        maxSealSlots: maxSealSlotsForRank(detail.mastery?.rank ?? 1),
      };
    });
}

export function getLearnedUnequippedDetails(state) {
  const equippedSet = new Set(ensureEquippedSkills(state));
  return ensureSocial(state).learnedSkills
    .filter((s) => s?.code && !equippedSet.has(String(s.code)))
    .map((skill) => hydrateSkillDetail(state, skill));
}

/** Awakening chance in permille (50..950). Failed tries do not raise it; same-element insight does. */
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
  const insight = Math.max(0, Math.min(INSIGHT_CAP, Math.trunc(Number(social?.skillInsight?.[code]) || 0)));

  const baseChance = 250;
  const primaryBonus = (pVal - 50) * 12;
  const secondaryBonus = (sVal - 50) * 8;
  const lckBonus = (lckVal - 50) * 5;
  const insightBonus = insight * INSIGHT_PERMILLE;
  return Math.max(50, Math.min(950, Math.round(baseChance + primaryBonus + secondaryBonus + lckBonus + insightBonus)));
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
      const insight = Math.max(0, Math.min(INSIGHT_CAP, Math.trunc(Number(social.skillInsight[s.code]) || 0)));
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
        insight,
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

  requirePracticeVigor(state);

  if (learned) {
    const mastery = getSkillMastery(state, code);
    if (mastery.trainIsMax) {
      throw new SimError('skill.train_max', `${learned.nameVi} đã Luyện Hóa.`);
    }
    spendPracticeVigor(state);
    if (mastery.trainAtBottleneck) return { ...attemptTrackBreakthrough(state, code, 'train'), daysAdvanced: 1 };

    const rec = readMasteryRecord(state, code);
    const before = rec.trainXp;
    rec.trainXp = Math.min(rec.train.info.maxXp, rec.trainXp + 15);
    writeMasteryRecord(social, code, rec);
    const next = getSkillMastery(state, code);
    const bottleNote = before < next.trainMaxXp && next.trainAtBottleneck
      ? ` Chạm bình cảnh luyện, đột phá ${next.trainBreakthroughPct}%.`
      : ` (${next.trainXp}/${next.trainMaxXp} ${next.trainNameVi}).`;
    return {
      message: `Khổ luyện ${learned.nameVi} (+15 luyện).${bottleNote}`,
      daysAdvanced: 1,
      awakened: false,
      leveledUp: false,
      mastery: next,
    };
  }

  const realmTier = state?.cultivation?.realmTier ?? 0;
  if (realmTier < basic.minRealmTier) {
    const reqName = CULTIVATION_TIERS.find((t) => t.tier === basic.minRealmTier)?.nameVi ?? `bậc ${basic.minRealmTier}`;
    throw new SimError('skill.realm_locked', `Công pháp ${basic.nameVi} (${basic.gradeVi}) yêu cầu cảnh giới ${reqName}.`);
  }

  spendPracticeVigor(state);

  const chance = getAwakeningChancePermille(state, code);
  const attempts = Math.max(0, Math.trunc(Number(social.skillAttempts[code]) || 0));
  const roll = (hash32(`awake:${state.meta?.seed ?? 1}:${state.clock?.dayIndex ?? 0}:${code}:${attempts}`) % 1000) + 1;

  if (roll <= chance) {
    learnBasicSkill(state, code, 'Tự lĩnh ngộ');
    delete social.skillAttempts[code];
    const update = recordSkillUse(state, code, 10);
    return {
      message: `Đốn ngộ thành công! Tự lĩnh hội ${basic.nameVi} (${basic.gradeVi}) — ${getSkillMeta(basic).roleLabelVi}.`,
      daysAdvanced: 1,
      awakened: true,
      leveledUp: Boolean(update?.leveledUp),
      mastery: update,
    };
  }

  social.skillAttempts[code] = attempts + 1;
  addConsolationExp(state, 4);
  const pct = Math.round(getAwakeningChancePermille(state, code) / 10);
  return {
    message: `Chưa thể đốn ngộ ${basic.nameVi}. Tỉ lệ vẫn ${pct}% (+4 Tu Vi). Dùng chiêu cùng hệ ${ELEMENT_LABELS_VI[basic.element] || basic.element} để tăng cảm ngộ.`,
    daysAdvanced: 1,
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
  if (verb === 'breakthrough_skill') {
    const learned = social.learnedSkills.find((s) => String(s?.code ?? '') === code);
    if (!learned) return 'Không tìm thấy kỹ năng để đột phá.';
    const m = getSkillMastery(state, code);
    if (m.isMax) return `${learned.nameVi} đã Hóa Cảnh.`;
    if (!m.atBottleneck) return `${learned.nameVi} chưa tới bình cảnh thông thạo (${m.xp}/${m.maxXp}).`;
    return `Đột phá thông thạo ${learned.nameVi} (-10 thể lực, +4 mệt): tỉ lệ ${m.breakthroughPct}%. Thành công lên ${masteryEntryForRank(m.rank + 1).nameVi}.`;
  }
  if (verb === 'practice_skill') {
    const learned = social.learnedSkills.find((s) => String(s?.code ?? '') === code);
    if (learned) {
      const m = getSkillMastery(state, code);
      if (m.trainIsMax) return `${learned.nameVi} đã Luyện Hóa. Thông thạo tăng khi thi triển chiêu.`;
      if (m.trainAtBottleneck) {
        return `Đột phá luyện ${learned.nameVi} (-10 thể lực, +4 mệt): tỉ lệ ${m.trainBreakthroughPct}%. Thành công lên ${trainEntryForRank(m.trainRank + 1).nameVi}.`;
      }
      return `Khổ luyện ${learned.nameVi} (-10 thể lực, +4 mệt): +15 luyện (hiện ${m.trainNameVi} ${m.trainXp}/${m.trainMaxXp}, tốc độ thông thạo +${m.trainSpeedPct}%).`;
    }
    const basic = findBasicSkill(code);
    if (!basic) return 'Không tìm thấy công pháp này.';
    const pct = Math.round(getAwakeningChancePermille(state, code) / 10);
    return `Thử lĩnh ngộ ${basic.nameVi} (-10 thể lực, +4 mệt): tỉ lệ hiện tại ${pct}%. Thất bại vẫn +4 Tu Vi. Dùng chiêu cùng hệ mới tăng cảm ngộ.`;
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
    const maxSlots = maxSkillSlotsForRealm(state?.cultivation?.realmTier ?? 0);
    const m = getSkillMastery(state, code);
    return `Trang bị ${skill.nameVi} vào ô kỹ năng chiến đấu (${count}/${maxSlots}). Tự động thi triển +${m.powerBonus} lực (${m.nameVi}).`;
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
  if (verb === 'breakthrough_skill') return breakthroughSkillMastery(state, code);
  if (verb === 'evolve_skill') return evolveSkill(state, rest[0], rest[1]);
  if (verb === 'pin_skill') return pinCombatSkill(state, rest[0]);
  if (verb === 'fuse_skill') return fuseSkills(state, rest[0], rest[1]);

  const social = ensureSocial(state);
  const equipped = ensureEquippedSkills(state);
  const maxSlots = maxSkillSlotsForRealm(state?.cultivation?.realmTier ?? 0);
  const skill = social.learnedSkills.find((s) => String(s?.code ?? '') === code);

  if (verb === 'equip_skill') {
    if (!skill) throw new SimError('skill.not_learned', 'Bạn chưa lĩnh hội tuyệt kỹ này.');
    if (equipped.includes(code)) throw new SimError('skill.already_equipped', `${skill.nameVi} đã được trang bị sẵn.`);
    if (equipped.length >= maxSlots) {
      throw new SimError('skill.slots_full', `Đã trang bị đủ ${maxSlots} tuyệt kỹ chiến đấu. Hãy tháo bớt 1 kỹ năng trước.`);
    }
    equipped.push(code);
    const m = getSkillMastery(state, code);
    return { message: `Đã trang bị ${skill.nameVi} (${equipped.length}/${maxSlots}). Tự động tung chiêu khi giao chiến (+${m.powerBonus} lực · ${m.nameVi}).`, daysAdvanced: 0 };
  }

  if (verb === 'unequip_skill') {
    const idx = equipped.indexOf(code);
    if (idx < 0) throw new SimError('skill.not_equipped', 'Tuyệt kỹ này hiện chưa được trang bị.');
    equipped.splice(idx, 1);
    if (social.pinnedSkill === code) social.pinnedSkill = null;
    return { message: `Đã tháo ${skill?.nameVi || code} khỏi ô kỹ năng chiến đấu (${equipped.length}/${maxSlots}).`, daysAdvanced: 0 };
  }

  throw new SimError('skill.command', `Lệnh tuyệt kỹ không hợp lệ: ${commandId}.`);
}

