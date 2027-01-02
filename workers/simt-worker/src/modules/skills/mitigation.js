/** Scaling armor & elemental resistance mitigation engine (pure ES2022, zero RNG mutation). */
import { ELEMENT_COUNTERS, ELEMENT_LABELS_VI } from './catalog.js';
import * as craftingAffixes from '../crafting-affixes.js';
import { deriveOpponentSeals, findSupportSeal } from './support-seals.js';

export const COMBAT_ELEMENTS = Object.freeze(['kim', 'mộc', 'thủy', 'hỏa', 'thổ', 'lôi']);

const ENEMY_ARMOR_BY_DANGER = Object.freeze([0, 55, 220, 560, 1150, 2100, 3400]);
const ARMOR_DR_CAP = 0.75;
const PLAYER_ARMOR_DR_CAP = 0.70;
const RES_MAX = 75;
const RES_MIN = -50;
const PLAYER_RES_MIN = -25;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const positivePct = (value) => {
  const pct = Number(value);
  return Number.isFinite(pct) ? Math.max(0, pct) : 0;
};
const normEl = (el) => {
  const s = String(el ?? '').trim().toLowerCase();
  return COMBAT_ELEMENTS.includes(s) ? s : '';
};

/**
 * Armor physical damage reduction formula: DR = Armor / (Armor + 5 * Hit).
 * Big hits pierce armor more effectively than small hits.
 */
export function armorDamageReduction(armor, rawHit, cap = ARMOR_DR_CAP) {
  const a = Math.max(0, Number(armor) || 0);
  const hit = Math.max(1, Number(rawHit) || 1);
  if (a <= 0) return 0;
  return Math.min(cap, a / (a + 5 * hit));
}

/**
 * Build enemy defense profile from danger tier (1..6), element, boss/Red Gate flags.
 */
export function buildEnemyDefenseProfile({
  danger = 1,
  element = 'thổ',
  isBoss = false,
  isRedGate = false,
  monsterMods = null,
} = {}) {
  const d = clamp(Math.trunc(Number(danger) || 1), 1, 6);
  const el = normEl(element) || 'thổ';
  let armor = ENEMY_ARMOR_BY_DANGER[d];
  if (isBoss) armor *= 1.2;
  if (isRedGate) armor *= 1.25;
  if (el === 'thổ' || el === 'kim') armor *= 1.25;
  armor = Math.round(armor);

  const baseAllRes = (d <= 1 ? 0 : (d - 1) * 9) + (isBoss ? 10 : 0) + (isRedGate ? 10 : 0);
  const resists = {};
  const weaknessElements = [];
  for (const e of COMBAT_ELEMENTS) {
    let val = baseAllRes;
    if (e === el) val += 28;
    if ((ELEMENT_COUNTERS[e] || []).includes(el)) {
      val -= 25;
      weaknessElements.push(e);
    }
    resists[e] = clamp(val, -40, RES_MAX);
  }
  let flatPdrPct = d >= 3 ? (isBoss ? (d - 2) * 5 : (d - 2) * 2) + (isRedGate ? 5 : 0) : 0;
  const result = { armor, flatPdrPct, element: el, resists, weaknessElements };
  if (monsterMods != null) {
    result.monsterMods = monsterMods;
    if (Number(monsterMods.count) > 0) {
      result.armor = Math.round(result.armor * clamp(Number(monsterMods.armorMult) || 1, 1, 1.75));
      result.flatPdrPct += clamp(Number(monsterMods.flatPdrBonus) || 0, 0, 18);
      for (const e of COMBAT_ELEMENTS) {
        const bonus = (Number(monsterMods.allResBonus) || 0) + (e === 'hỏa' ? (Number(monsterMods.fireResBonus) || 0) : 0);
        result.resists[e] = clamp(result.resists[e] + bonus, RES_MIN, RES_MAX);
      }
    }
  }
  return result;
}

/**
 * Build player defense & penetration profile from existing cultivation, gear, dao path,
 * resistances, flames, spirit beasts, and field formations.
 */
export function buildPlayerDefenseProfile(state, {
  targetElement = 'thổ',
  autoSkill = null,
  elemental = null,
  flameBonus = 0,
  beastSupport = null,
  fieldFormation = null,
  resistances = null,
  gear = null,
  armorGrade = 0,
  isBoss = false,
  primaryMethodElement = null,
} = {}) {
  const attackMods = (() => { try { return craftingAffixes.computeCombatAffixModifiers?.(state) ?? null; } catch { return null; } })();
  const con = Number(state?.player?.attributes?.con) || 50;
  const tier = Math.max(0, Math.trunc(Number(state?.cultivation?.realmTier) || 0));
  const daoPath = state?.cultivation?.daoPath || null;
  const hasArmor = Boolean(gear?.hasArmor ?? state?.player?.equipment?.armor != null);
  const hasSword = Boolean(gear?.hasSword ?? state?.player?.equipment?.sword != null);
  const grade = Math.max(0, Math.trunc(Number(armorGrade) || 0));
  const armor = Math.round(
    30
    + Math.floor(con * 1.2)
    + tier * 65
    + (hasArmor ? 160 + grade * 95 : 0)
    + (daoPath === 'body' ? 260 : 0)
    + (fieldFormation?.active ? 140 : 0)
    + (beastSupport?.hasGuardian ? 130 : 0)
  );

  const resMap = resistances ?? state?.cultivation?.resistances ?? {};
  const poisonLv = Math.max(0, Math.trunc(Number(resMap?.poison?.lv) || 0));
  const thunderLv = Math.max(0, Math.trunc(Number(resMap?.thunder?.lv) || 0));
  const painLv = Math.max(0, Math.trunc(Number(resMap?.pain?.lv) || 0));
  const mindLv = Math.max(0, Math.trunc(Number(resMap?.mind?.lv) || 0));
  const allRes = painLv * 4 + mindLv * 3 + (daoPath === 'body' ? 15 : 0);
  const hasWildFlame = Boolean(flameBonus > 0 || state?.player?.flameTrib?.activeWildFlame);
  const tEl = normEl(targetElement) || 'thổ';
  const methodEl = normEl(primaryMethodElement);
  const beastMatch = Boolean(Array.isArray(beastSupport?.deployedElements) && beastSupport.deployedElements.includes(tEl));
  const armorGeoRes = hasArmor ? 10 + grade * 6 : 0;

  const resists = {};
  for (const e of COMBAT_ELEMENTS) {
    let val = allRes;
    if (e === 'kim' || e === 'thổ') val += armorGeoRes;
    if (e === 'thủy' || e === 'mộc') val += poisonLv * 10;
    if (e === 'lôi') val += thunderLv * 12;
    if (e === 'hỏa' && hasWildFlame) val += 25;
    if (daoPath === 'forging' && (e === 'kim' || e === 'hỏa')) val += 12;
    if (daoPath === 'formation' && (e === 'thổ' || e === 'lôi')) val += 12;
    if (daoPath === 'alchemy' && (e === 'mộc' || e === 'hỏa')) val += 12;
    if (methodEl && e === methodEl) val += 15;
    if (e === tEl && beastMatch) val += 18;
    resists[e] = clamp(val, PLAYER_RES_MIN, RES_MAX);
  }

  const masteryRank = Math.max(1, Math.trunc(Number(autoSkill?.mastery?.rank) || 1));
  const armorPenPct = clamp(
    (daoPath === 'sword' ? 20 : 0)
    + (daoPath === 'forging' && hasSword ? 12 : 0)
    + (isBoss && autoSkill?.targeting === 'single' ? 12 : 0)
    + (fieldFormation?.active ? 10 : 0)
    + (masteryRank - 1) * 4 + (Number(attackMods?.armorPenBonusPct) || 0),
    0,
    60
  );

  const skillEl = normEl(autoSkill?.element);
  const skillEl2 = normEl(autoSkill?.secondaryElement);
  const elemPenPct = clamp(
    (elemental?.relation === 'advantage'
      ? 15 + Math.max(0, (Math.trunc(Number(elemental.masteryRank) || masteryRank) - 1)) * 4 + (Number(autoSkill?.evolution?.elementalBonus) > 0 ? 10 : 0)
      : 0)
    + (flameBonus > 0 && (skillEl === 'hỏa' || skillEl2 === 'hỏa') ? 15 : 0)
    + (beastSupport?.counterMatch ? 12 : 0)
    + (daoPath === 'talisman' ? 10 : 0) + (Number(attackMods?.elemPenBonusPct) || 0),
    0,
    65
  );

  return { armor, resists, armorPenPct, elemPenPct, attackMods };
}

/**
 * Resolve offense (player -> enemy armor/resist) and defense (enemy -> player armor/resist).
 * Returns effectivePlayerDamage, effectiveEnemyThreat, win, and concise Vietnamese breakdown.
 */
export function resolveCombatMitigation({
  rawPlayerPower,
  rawEnemyThreat,
  enemyDefense,
  playerDefense,
  skillElement = null,
  secondaryElement = null,
  attackMods = null,
  monsterMods = null,
} = {}) {
  const rawPower = Math.max(1, Math.round(Number(rawPlayerPower) || 1));
  const rawThreat = Math.max(1, Math.round(Number(rawEnemyThreat) || 1));
  const eDef = enemyDefense ?? buildEnemyDefenseProfile();
  const pDef = playerDefense ?? { armor: 15, resists: {}, armorPenPct: 0, elemPenPct: 0 };
  const effAttackMods = attackMods ?? pDef?.attackMods ?? null;
  const effMonsterMods = monsterMods ?? eDef?.monsterMods ?? null;
  const conversions = effAttackMods?.conversions || {};
  const extraDamage = effAttackMods?.extraDamage || {};
  const hasConversions = COMBAT_ELEMENTS.some((el) => positivePct(conversions[el]) > 0);
  const hasExtra = [...COMBAT_ELEMENTS, 'hư'].some((el) => positivePct(extraDamage[el]) > 0);
  const hasMonsterMods = Number(effMonsterMods?.count) > 0;

  // Dual-element skills automatically strike with whichever element faces lower enemy resistance.
  const candidates = [normEl(skillElement), normEl(secondaryElement)].filter(Boolean);
  let attackEl = '';
  let bestRawRes = Infinity;
  for (const cand of candidates) {
    const r = Number(eDef.resists?.[cand] ?? 0);
    if (r < bestRawRes) {
      bestRawRes = r;
      attackEl = cand;
    }
  }

  const physShare = attackEl ? 0.35 : 1.0;
  const elemShare = attackEl ? 0.65 : 0.0;

  const effEnemyArmor = Math.max(0, (Number(eDef.armor) || 0) * (1 - (Number(pDef.armorPenPct) || 0) / 100));
  const physHit = Math.max(1, rawPower * physShare);
  const effFlatPdr = Math.max(0, ((Number(eDef.flatPdrPct) || 0) * (1 - (Number(pDef.armorPenPct) || 0) / 100)) / 100);
  const enemyArmorDr = Math.min(ARMOR_DR_CAP, armorDamageReduction(effEnemyArmor, physHit, ARMOR_DR_CAP) + effFlatPdr);
  const rawEnemyRes = attackEl ? Number(eDef.resists?.[attackEl] ?? 0) : 0;
  const effEnemyResPct = attackEl ? clamp(Math.round(rawEnemyRes - (Number(pDef.elemPenPct) || 0)), RES_MIN, RES_MAX) : 0;
  let offenseMult = Number((physShare * (1 - enemyArmorDr) + elemShare * (1 - effEnemyResPct / 100)).toFixed(3));
  const conversionNotesVi = [];
  const elLabel = (el) => ELEMENT_LABELS_VI[el] || el;
  const extraNotesVi = [];
  if (hasConversions || hasExtra || hasMonsterMods) {
    const effElemPen = clamp((Number(pDef.elemPenPct) || 0) - (Number(effMonsterMods?.elemPenResistPct) || 0), 0, 65);
    const convTotal = COMBAT_ELEMENTS.reduce((sum, el) => sum + positivePct(conversions[el]), 0);
    const convScale = convTotal > 100 ? 100 / convTotal : 1;
    let converted = 0;
    for (const el of COMBAT_ELEMENTS) {
      const pct = positivePct(conversions[el]) * convScale;
      if (!pct) continue;
      const res = clamp(Math.round((Number(eDef.resists?.[el]) || 0) - effElemPen), RES_MIN, RES_MAX);
      converted += physShare * pct / 100 * (1 - res / 100);
      conversionNotesVi.push(`Vật→${elLabel(el)} ${Math.round(pct)}%`);
    }
    const remainingPhysShare = physShare * (1 - Math.min(100, convTotal) / 100);
    const voidPct = positivePct(extraDamage.hư);
    let extraMult = voidPct / 100;
    for (const el of COMBAT_ELEMENTS) {
      const pct = positivePct(extraDamage[el]);
      if (!pct) continue;
      const res = clamp(Math.round((Number(eDef.resists?.[el]) || 0) - effElemPen), RES_MIN, RES_MAX);
      extraMult += pct / 100 * (1 - res / 100);
      extraNotesVi.push(`${elLabel(el)} +${Math.round(pct)}%`);
    }
    if (voidPct) extraNotesVi.push(`Hư +${Math.round(voidPct)}%`);
    offenseMult = Number((remainingPhysShare * (1 - enemyArmorDr) + converted + elemShare * (1 - effEnemyResPct / 100) + extraMult).toFixed(3));
  }
  const effectivePlayerDamage = Math.max(1, Math.round(rawPower * offenseMult));

  const enemyPhysHit = Math.max(1, rawThreat * 0.5);
  const scaledThreat = rawThreat * (hasMonsterMods ? clamp(Number(effMonsterMods.threatMult) || 1, 1, 1.65) : 1);
  const armorBreakPct = hasMonsterMods ? clamp(Number(effMonsterMods.armorBreakPct) || 0, 0, 100) : 0;
  const playerArmorDr = armorDamageReduction((Number(pDef.armor) || 0) * (1 - armorBreakPct / 100), enemyPhysHit, PLAYER_ARMOR_DR_CAP);
  const enemyEl = normEl(eDef.element) || 'thổ';
  const playerElemResPct = clamp(Math.round(Number(pDef.resists?.[enemyEl] ?? 0)), PLAYER_RES_MIN, RES_MAX);
  const physToVoidPct = hasMonsterMods ? clamp(Number(effMonsterMods.physToVoidPct) || 0, 0, 100) : 0;
  const extraElemental = effMonsterMods?.extraElemental || {};
  const defenseBase = 0.5 * ((1 - physToVoidPct / 100) * (1 - playerArmorDr) + physToVoidPct / 100) + 0.5 * (1 - playerElemResPct / 100);
  let defenseMult = defenseBase;
  for (const el of ['hỏa', 'lôi', 'thủy']) defenseMult += positivePct(extraElemental[el]) / 100 * (1 - clamp(Math.round(Number(pDef.resists?.[el]) || 0), PLAYER_RES_MIN, RES_MAX) / 100);
  defenseMult = Number(clamp(defenseMult, 0.50, hasMonsterMods ? 1.45 : 1.25).toFixed(3));
  const effectiveEnemyThreat = Math.max(1, Math.round(scaledThreat * defenseMult));

  const enemyResLabel = attackEl ? `${elLabel(attackEl)} ${effEnemyResPct >= 0 ? '+' : ''}${effEnemyResPct}%` : 'thuần vật lý';
  const summaryVi = `Giáp địch -${Math.round(enemyArmorDr * 100)}% · Kháng địch (${enemyResLabel}) -> ST ${effectivePlayerDamage} | Giáp ta -${Math.round(playerArmorDr * 100)}% · Kháng ${elLabel(enemyEl)} ${playerElemResPct >= 0 ? '+' : ''}${playerElemResPct}% -> Áp ${effectiveEnemyThreat}`;

  return {
    win: effectivePlayerDamage >= effectiveEnemyThreat,
    rawEnemyThreat: rawThreat,
    effectivePlayerDamage,
    effectiveEnemyThreat,
    enemyArmor: Math.round(Number(eDef.armor) || 0),
    enemyArmorDrPct: Math.round(enemyArmorDr * 100),
    enemyElement: enemyEl,
    enemyElemResPct: effEnemyResPct,
    attackElement: attackEl || 'vật',
    armorPenPct: Math.round(Number(pDef.armorPenPct) || 0),
    elemPenPct: Math.round(Number(pDef.elemPenPct) || 0),
    offenseMult,
    playerArmor: Math.round(Number(pDef.armor) || 0),
    playerArmorDrPct: Math.round(playerArmorDr * 100),
    playerElemResPct,
    defenseMult,
    summaryVi,
    conversionNotesVi,
    extraNotesVi,
    monsterMods: effMonsterMods,
  };
}

/** Compact enemy defense summary for pre-combat UI inspection. */
export function formatEnemyDefenseVi(enemyDefense) {
  if (!enemyDefense) return '';
  const elLabel = (el) => ELEMENT_LABELS_VI[el] || el;
  const weak = (enemyDefense.weaknessElements || []).map(elLabel).join(', ');
  const nativeRes = enemyDefense.resists?.[enemyDefense.element] ?? 0;
  return `Hệ ${elLabel(enemyDefense.element)} (kháng +${nativeRes}%) · Giáp ${enemyDefense.armor}${weak ? ` · Yếu ${weak}` : ''}`;
}

const elLabel = (el) => ELEMENT_LABELS_VI[el] || el;

/**
 * What a cultivator can read before a fight. Level 0 already senses count, element,
 * threat, and native resistance. Appraisal ranks open armor, weakness, the full
 * resistance sheet, lineage, then a rough power estimate.
 */
export function buildFoeSight({
  enemies = [],
  defense = null,
  threat = 0,
  appraisalLevel = 0,
  estimatePower = null,
  eyeOpened = false,
  titleVi = 'Yêu vật',
  monsterMods = null,
  lootScaling = null,
} = {}) {
  const level = Math.max(0, Math.trunc(Number(appraisalLevel) || 0));
  const profile = defense || buildEnemyDefenseProfile();
  const element = profile.element || 'thổ';
  const label = elLabel(element);
  const native = Number(profile.resists?.[element] ?? 0);
  const list = Array.isArray(enemies) ? enemies : [];
  const boss = list.find((enemy) => enemy?.isBoss);
  const elite = list.find((enemy) => enemy?.role === 'elite');
  const lines = [];
  const opponentSeals = Number(monsterMods?.count) >= 2 || Boolean(boss)
    ? deriveOpponentSeals({ seed: titleVi, monsterMods, isBoss: Boolean(boss), realmTier: Math.max(0, Math.floor((threat || 0) / 40)) })
    : [];
  if (opponentSeals.length) lines.push(`Phụ ấn địch: ${opponentSeals.map((id) => findSupportSeal(id)?.shortVi || findSupportSeal(id)?.nameVi || id).join(' · ')}`);
  if (list.length > 1) {
    const marks = [elite ? `có ${elite.nameVi}` : '', boss ? boss.nameVi : ''].filter(Boolean);
    lines.push(`${list.length} yêu${marks.length ? ` · ${marks.join(' · ')}` : ''}`);
  } else {
    lines.push(list[0]?.nameVi || titleVi);
  }
  lines.push(`Hệ ${label}`);
  lines.push(`Uy áp ${Math.max(1, Math.trunc(Number(threat) || 1))}`);
  lines.push(`Kháng ${label} ${native >= 0 ? '+' : ''}${native}%`);
  let modBadges = null;
  if (Number(monsterMods?.count) > 0) {
    const rarityVi = monsterMods.rarityVi || monsterMods.rarity || 'Hiếm';
    const mods = Array.isArray(monsterMods.mods) ? monsterMods.mods.map((mod) => ({
      id: mod.id, nameVi: mod.nameVi, category: mod.category, iconCode: mod.iconCode, descVi: mod.descVi,
    })) : [];
    lines.push(`${rarityVi} (${Number(monsterMods.count)} mod): ${mods.map((mod) => mod.nameVi).filter(Boolean).join(' · ')}`);
    let lootLineVi = '';
    if (lootScaling) {
      const quantity = Number(lootScaling.quantityPct ?? lootScaling.iiqPct) || 0;
      const rarity = Number(lootScaling.rarityPct ?? lootScaling.iirPct) || 0;
      lootLineVi = `Rơi +${Math.round(quantity)}% lượng · +${Math.round(rarity)}% hiếm`;
      lines.push(lootLineVi);
    }
    modBadges = { rarity: monsterMods.rarity || 'rare', rarityVi, iconCode: monsterMods.iconCode || null, mods, lootLineVi };
  }
  if (level >= 1) lines.push(`Giáp ${Math.max(0, Math.trunc(Number(profile.armor) || 0))}`);
  if (level >= 2) {
    const weak = (profile.weaknessElements || []).map(elLabel).join(', ');
    lines.push(weak ? `Yếu ${weak}` : 'Không lộ điểm yếu');
  }
  if (level >= 3) {
    lines.push(COMBAT_ELEMENTS.map((el) => {
      const value = Number(profile.resists?.[el] ?? 0);
      return `${elLabel(el)} ${value >= 0 ? '+' : ''}${value}%`;
    }).join(' · '));
  }
  if (level >= 4) {
    if (boss) lines.push(`Thủ lĩnh: ${boss.nameVi}`);
    else if (elite) lines.push(`Tinh anh: ${elite.nameVi}`);
    lines.push(`Huyết mạch hệ ${label}`);
  }
  if (level >= 5 && estimatePower != null) {
    lines.push(`Ước lượng giao chiến: ${Math.max(0, Math.trunc(Number(estimatePower) || 0))} đối ${Math.max(1, Math.trunc(Number(threat) || 1))}`);
  }
  if (eyeOpened) lines.push('Thiên Nhãn đã nhìn ra nhược điểm');
  return { titleVi, level, lines, modBadges, opponentSealPreview: opponentSeals.map((id) => ({ id, nameVi: findSupportSeal(id)?.nameVi || id, shortVi: findSupportSeal(id)?.shortVi || '' })) };
}

/** Short combat chips: outcome, remaining blood, fatigue, then cultivation notes. */
export function combatBeatDelta({ win, stamina, maxStamina, fatigue = 0, notes = [] } = {}) {
  const parts = [
    win ? 'Thắng' : 'Bị đẩy lui',
    `khí huyết ${Math.max(0, Math.trunc(Number(stamina) || 0))}/${Math.max(1, Math.trunc(Number(maxStamina) || 1))}`,
  ];
  const tired = Math.max(0, Math.trunc(Number(fatigue) || 0));
  if (tired > 0) parts.push(`+${tired} mệt`);
  for (const note of notes) {
    const text = String(note || '').trim();
    if (text) parts.push(text);
  }
  return parts.join(' · ');
}

export function combatProgressNotes(masteryUpdate) {
  const notes = [];
  if (masteryUpdate?.reachedBottleneck && masteryUpdate.nameVi) notes.push(`${masteryUpdate.nameVi} chạm bình cảnh`);
  if (masteryUpdate?.insightGained?.length) {
    notes.push(`Cảm ngộ ${masteryUpdate.insightGained.map((skill) => skill.nameVi).join(', ')}`);
  }
  return notes;
}

/** Old fight beats stored the armor formula. Keep the outcome and cultivation notes. */
export function tidyCombatBeat(beat) {
  if (!beat || typeof beat !== 'object') return beat;
  const delta = String(beat.deltaVi || '');
  if (beat.textVi) beat.textVi = String(beat.textVi).replace(/\s*\(\d+ vs \d+\)\.?/g, '').trim();
  if (!/Giáp địch|-> ST | vs /.test(delta)) return beat;
  const notes = [];
  const bottleneck = delta.match(/([^·\[]+?) chạm bình cảnh/);
  if (bottleneck) notes.push(`${bottleneck[1].trim()} chạm bình cảnh`);
  const insight = delta.match(/Cảm ngộ ([^·]+)/);
  if (insight) notes.push(`Cảm ngộ ${insight[1].trim()}`);
  const tired = delta.match(/\+(\d+) mệt/);
  const lost = /Phản Kích|Bại/.test(String(beat.phaseVi || ''));
  const parts = [lost ? 'Bị đẩy lui' : 'Thắng'];
  if (tired) parts.push(`+${tired[1]} mệt`);
  parts.push(...notes);
  beat.deltaVi = parts.join(' · ');
  return beat;
}

export function tidyCombatBeats(session) {
  if (!Array.isArray(session?.beats)) return session;
  for (const beat of session.beats) tidyCombatBeat(beat);
  return session;
}
