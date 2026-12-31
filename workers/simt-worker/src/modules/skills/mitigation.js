/** Scaling armor & elemental resistance mitigation engine (pure ES2022, zero RNG mutation). */
import { ELEMENT_COUNTERS, ELEMENT_LABELS_VI } from './catalog.js';

export const COMBAT_ELEMENTS = Object.freeze(['kim', 'mộc', 'thủy', 'hỏa', 'thổ', 'lôi']);

const ENEMY_ARMOR_BY_DANGER = Object.freeze([0, 55, 220, 560, 1150, 2100, 3400]);
const ARMOR_DR_CAP = 0.75;
const PLAYER_ARMOR_DR_CAP = 0.70;
const RES_MAX = 75;
const RES_MIN = -50;
const PLAYER_RES_MIN = -25;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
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
  const flatPdrPct = d >= 3 ? (isBoss ? (d - 2) * 5 : (d - 2) * 2) + (isRedGate ? 5 : 0) : 0;
  return { armor, flatPdrPct, element: el, resists, weaknessElements };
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
    + (masteryRank - 1) * 4,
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
    + (daoPath === 'talisman' ? 10 : 0),
    0,
    65
  );

  return { armor, resists, armorPenPct, elemPenPct };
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
} = {}) {
  const rawPower = Math.max(1, Math.round(Number(rawPlayerPower) || 1));
  const rawThreat = Math.max(1, Math.round(Number(rawEnemyThreat) || 1));
  const eDef = enemyDefense ?? buildEnemyDefenseProfile();
  const pDef = playerDefense ?? { armor: 15, resists: {}, armorPenPct: 0, elemPenPct: 0 };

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
  const offenseMult = Number((physShare * (1 - enemyArmorDr) + elemShare * (1 - effEnemyResPct / 100)).toFixed(3));
  const effectivePlayerDamage = Math.max(1, Math.round(rawPower * offenseMult));

  const enemyPhysHit = Math.max(1, rawThreat * 0.5);
  const playerArmorDr = armorDamageReduction(pDef.armor, enemyPhysHit, PLAYER_ARMOR_DR_CAP);
  const enemyEl = normEl(eDef.element) || 'thổ';
  const playerElemResPct = clamp(Math.round(Number(pDef.resists?.[enemyEl] ?? 0)), PLAYER_RES_MIN, RES_MAX);
  const defenseMult = Number(clamp(0.5 * (1 - playerArmorDr) + 0.5 * (1 - playerElemResPct / 100), 0.50, 1.25).toFixed(3));
  const effectiveEnemyThreat = Math.max(1, Math.round(rawThreat * defenseMult));

  const elLabel = (el) => ELEMENT_LABELS_VI[el] || el;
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
