/** Ngũ hành biome matchup, smart auto-skill selection, tactical threshold cuts, support effects, and clash DTO builder. */
import { ensureCultivationState, getPlayerHp, setPlayerHp } from '../../core/state.js';
import { CULTIVATION_TIERS } from '../../core/world-data.js';
import { findItem } from '../economy-data.js';
import { ensureEquipment } from '../equipment.js';
import { playerPortrait } from '../local-npcs.js';
import {
  ELEMENT_COUNTERS,
  ELEMENT_LABELS_VI,
  EQUIPPED_SKILL_CLASH_BONUS,
  GATE_ELEMENT_MAP,
  daoVfx,
  getSkillMeta,
  hash32,
  skillTargeting,
} from './catalog.js';
import { computeEquippedSkillCombos, getEquippedSkillDetails } from './mastery.js';
import { simulateTurnBattle } from './battle-sim.js';
import { getAllSkillSupportSeals } from './support-seals.js';
import { computeMethodBonuses } from '../cultivation-methods.js';
import { getQiCircuitSkillOverride } from '../qi-circuit.js';

export function deriveBattleAllies(state) {
  const out = [];
  const companionId = String(state?.companion?.npcId ?? '');
  for (const member of Array.isArray(state?.party?.members) ? state.party.members : []) {
    if (!member || member.alive === false || Number(member.hp ?? 1) <= 0) continue;
    out.push({ ...member, isDaoCompanion: Boolean(companionId && String(member.npcId ?? member.id ?? '') === companionId) });
  }
  for (const beast of Array.isArray(state?.spiritBeasts) ? state.spiritBeasts : []) {
    if (beast && (beast.deployed || beast.active)) out.push({ ...beast, isSpiritBeast: true });
  }
  for (const puppet of [...(Array.isArray(state?.player?.puppets) ? state.player.puppets : []), ...(Array.isArray(state?.player?.soulPuppets) ? state.player.soulPuppets : [])]) {
    if (puppet && (puppet.deployed || puppet.active)) out.push({ ...puppet, isPuppet: true });
  }
  return out;
}

export function derivePlayerCombatPassives(state) {
  const values = [state?.player?.constitution, state?.cultivation?.daoPath, ...(Array.isArray(state?.player?.qiCircuit?.lanes) ? state.player.qiCircuit.lanes : [])];
  const text = values.map((v) => typeof v === 'string' ? v : (v?.id ?? v?.code ?? v?.key ?? '')).join(' ').toLowerCase();
  return ['thunder_body', 'immortal_body', 'sword_heart', 'water_meridian', 'flame_blood'].filter((code) => text.includes(code));
}

export function computeSealPowerEdge(state) {
  const progress = state?.player?.sealProgress;
  const seals = Array.isArray(progress) ? progress : Object.values(progress || {}).flatMap((v) => Array.isArray(v) ? v : [v]);
  const edge = seals.reduce((sum, item) => sum + (Number(item?.level ?? item?.upgradeLevel ?? 0) > 0 ? 2 : 0) + (item?.corrupted ? 1 : 0), 0);
  return Math.max(0, Math.min(18, edge));
}

export function resolveBiomeElement(city, gateElement = null) {
  const gateMapped = gateElement ? GATE_ELEMENT_MAP[String(gateElement).toLowerCase()] : null;
  if (gateMapped) return gateMapped;
  const hay = `${city?.regionVi ?? ''} ${city?.nameVi ?? ''}`;
  if (/Lôi/.test(hay)) return 'lôi';
  if (/Viêm|Hỏa|Sa|Tu La|Tây Vực/.test(hay)) return 'hỏa';
  if (/Đông Hải|Giang|Thủy|Bắc Cương|Tuyết|Băng|Cửu U/.test(hay)) return 'thủy';
  if (/Nam Hoang|Thục|Lâm|Trúc|Thảo/.test(hay)) return 'mộc';
  if (/Kiếm|Thiết|Thái Hành/.test(hay)) return 'kim';
  return 'thổ';
}

/** Extract matchup modifier flags from a selected auto-skill for computeElementalMatchup(). */
export function buildMatchupOptions(autoSkill) {
  if (!autoSkill) return {};
  return {
    secondaryElement: autoSkill.secondaryElement || null,
    extraAdvBonus: Number(autoSkill.evolution?.elementalBonus) || 0,
    negateDisadvantage: Boolean(autoSkill.negateElementalDisadvantage),
  };
}

/** Reduce defeat fatigue by combo loseFatigueCutPct when active. */
export function applyLoseFatigueCut(baseFatigue, autoSkill) {
  const cutPct = Math.max(0, Math.min(60, Number(autoSkill?.comboExtras?.loseFatigueCutPct) || 0));
  if (cutPct <= 0) return baseFatigue;
  return Math.max(1, Math.round(baseFatigue * (1 - cutPct / 100)));
}

export function computeElementalMatchup(skillElement, targetElement, masteryRank = 1, options = {}) {
  const sEl = String(skillElement || '').toLowerCase();
  const sEl2 = String(options?.secondaryElement || '').toLowerCase();
  const tEl = String(targetElement || '').toLowerCase();
  if (!sEl || !tEl || sEl === 'hư' || tEl === 'hư') {
    return { skillElement: sEl, targetElement: tEl, relation: 'neutral', powerDelta: 0, labelVi: '' };
  }
  const tName = ELEMENT_LABELS_VI[tEl] || tEl;
  const advEl = (ELEMENT_COUNTERS[sEl] || []).includes(tEl)
    ? sEl
    : (sEl2 && sEl2 !== 'hư' && (ELEMENT_COUNTERS[sEl2] || []).includes(tEl) ? sEl2 : null);
  if (advEl) {
    const sName = ELEMENT_LABELS_VI[advEl] || advEl;
    const bonus = 6 + Math.max(0, Math.trunc(Number(masteryRank) || 1) - 1) * 2 + Math.max(0, Math.trunc(Number(options?.extraAdvBonus) || 0));
    return {
      skillElement: advEl,
      targetElement: tEl,
      relation: 'advantage',
      powerDelta: bonus,
      masteryRank: Math.max(1, Math.trunc(Number(masteryRank) || 1)),
      labelVi: `Ngũ hành khắc chế (${sName} khắc ${tName})`,
    };
  }
  if ((ELEMENT_COUNTERS[tEl] || []).includes(sEl)) {
    if (options?.negateDisadvantage) {
      return {
        skillElement: sEl,
        targetElement: tEl,
        relation: 'neutral',
        powerDelta: 0,
        masteryRank: Math.max(1, Math.trunc(Number(masteryRank) || 1)),
        labelVi: 'Ngũ Hành Luân Chuyển hóa giải khắc chế',
      };
    }
    const sName = ELEMENT_LABELS_VI[sEl] || sEl;
    return {
      skillElement: sEl,
      targetElement: tEl,
      relation: 'disadvantage',
      powerDelta: -4,
      masteryRank: Math.max(1, Math.trunc(Number(masteryRank) || 1)),
      labelVi: `Bị khắc chế (${tName} khắc ${sName})`,
    };
  }
  return { skillElement: sEl, targetElement: tEl, relation: 'neutral', powerDelta: 0, labelVi: '' };
}

/** Direct threshold reduction/increase for Ngũ hành advantage/disadvantage in Wilderness, Delve, and Thú Triều. */
export function computeElementalThresholdCut(baseThreshold, elemental) {
  const base = Math.max(1, Math.trunc(Number(baseThreshold) || 1));
  if (!elemental || elemental.relation === 'neutral') {
    return { cut: 0, labelVi: '' };
  }
  if (elemental.relation === 'advantage') {
    const rankBonus = Math.max(0, (Math.trunc(Number(elemental.masteryRank) || 1) - 1)) * 0.02;
    const ratio = Math.min(0.18, 0.1 + rankBonus);
    return { cut: Math.max(3, Math.round(base * ratio)), labelVi: elemental.labelVi };
  }
  if (elemental.relation === 'disadvantage') {
    return { cut: -Math.max(2, Math.round(base * 0.08)), labelVi: elemental.labelVi };
  }
  return { cut: 0, labelVi: '' };
}


function isPlayerStrained(state) {
  const fatigue = Number(state?.player?.fatigue ?? 0);
  const stamina = getPlayerHp(state);
  const maxStamina = Math.max(1, Number(state?.player?.maxHp ?? state?.player?.maxStamina ?? 120));
  return fatigue >= 45 || stamina <= Math.round(maxStamina * 0.45);
}

function targetingScoreTable(enemies, state) {
  const strained = isPlayerStrained(state);
  const bossCount = enemies.filter((e) => e?.isBoss).length;
  const addCount = enemies.length - bossCount;
  if (bossCount >= 1 && addCount <= 1) {
    return { single: 3, cleave: 2, aoe: 1, support: strained ? 4 : 0, none: 0 };
  }
  if (bossCount >= 1 && addCount >= 2) {
    return { aoe: 3, single: 2, cleave: 1, support: strained ? 4 : 0, none: 0 };
  }
  return { aoe: 3, cleave: 2, single: 1, support: strained ? 4 : 0, none: 0 };
}

export function selectCombatSkill(state, {
  contextKey = '',
  floor = 1,
  preferredDaoTech = null,
  allowAuto = true,
  enemies = null,
} = {}) {
  if (!allowAuto) return null;
  const equipped = getEquippedSkillDetails(state);
  const equippedCodes = equipped.map((s) => s.code).join(',');
  const baseSeed = hash32(`${state?.meta?.seed ?? 1}:${state?.clock?.dayIndex ?? 0}:${contextKey}:${floor}:${equippedCodes}`);
  const floorOffset = Math.max(0, Math.trunc(Number(floor) || 1) - 1);

  if (equipped.length > 0) {
    const combos = computeEquippedSkillCombos(state);
    const strained = isPlayerStrained(state);
    const pinnedCode = state?.social?.pinnedSkill || null;
    const pinnedSkill = pinnedCode ? equipped.find((s) => s.code === pinnedCode) : null;
    let chosen = null;
    let pinnedFocus = false;

    if (pinnedSkill && (!strained || pinnedSkill.targeting === 'support')) {
      chosen = pinnedSkill;
      pinnedFocus = true;
    } else {
      let pool = equipped;
      if (Array.isArray(enemies) && enemies.length >= 2) {
        const scores = targetingScoreTable(enemies, state);
        let bestScore = -1;
        for (const s of equipped) {
          bestScore = Math.max(bestScore, scores[s.targeting] ?? 0);
        }
        const top = equipped.filter((s) => (scores[s.targeting] ?? 0) === bestScore);
        if (top.length > 0) pool = top;
      } else if (strained) {
        const supports = equipped.filter((s) => s.targeting === 'support');
        if (supports.length > 0) pool = supports;
      }
      const idx = (baseSeed + floorOffset) % pool.length;
      chosen = pool[idx];
    }

    const primaryEl = computeMethodBonuses(state).primaryDef?.element || null;
    const methodMatch = Boolean(
      primaryEl && primaryEl !== 'hư' && (chosen.element === primaryEl || chosen.secondaryElement === primaryEl)
    );
    let totalPowerBonus = (chosen.powerBonus ?? EQUIPPED_SKILL_CLASH_BONUS) + (pinnedFocus ? 3 : 0) + (methodMatch ? 5 : 0);
    let totalEffectMult = Number(((chosen.effectMult ?? 1.0) + (combos.effectMultBonus || 0)).toFixed(2));

    // Chu Thiên Khí Đồ: the meridian lane feeding this skill slot may convert its element and add power.
    // Null for saves without a configured circuit, so the result stays identical.
    const slotCodes = Array.isArray(state?.social?.equippedSkills) ? state.social.equippedSkills : [];
    let slotIdx = slotCodes.indexOf(chosen.code);
    if (slotIdx < 0) slotIdx = equipped.findIndex((s) => s.code === chosen.code);
    const qiOverride = slotIdx >= 0 ? getQiCircuitSkillOverride(state, slotIdx) : null;
    const qiFields = {};
    if (qiOverride) {
      if (qiOverride.transformed && qiOverride.elementLegacy && qiOverride.elementLegacy !== 'hư') {
        qiFields.originalElement = chosen.element;
        qiFields.element = qiOverride.elementLegacy;
        qiFields.meridianTransformedVi = qiOverride.noteVi;
      }
      totalPowerBonus += Number(qiOverride.powerBonus) || 0;
      totalEffectMult = Number((totalEffectMult + (Number(qiOverride.effectMultBonus) || 0)).toFixed(2));
      qiFields.qiCircuitLane = qiOverride.laneKey;
    }

    return {
      ...chosen,
      ...qiFields,
      source: 'equipped_skill',
      powerBonus: totalPowerBonus,
      effectMult: totalEffectMult,
      pinnedFocus,
      methodSynergyVi: methodMatch ? 'Tâm Pháp Tương Thông' : '',
      activeCombos: combos.activeCombos,
      comboExtras: {
        extraStamina: combos.extraStamina,
        extraFatigueRelief: combos.extraFatigueRelief,
        loseFatigueCutPct: combos.loseFatigueCutPct || 0,
      },
      negateElementalDisadvantage: combos.negateElementalDisadvantage,
    };
  }

  if (preferredDaoTech?.nameVi && (preferredDaoTech?.path || state?.cultivation?.daoPath)) {
    const path = preferredDaoTech.path || state.cultivation.daoPath;
    const vfx = daoVfx(path);
    return {
      code: `dao:${path}`,
      nameVi: preferredDaoTech.nameVi,
      descVi: preferredDaoTech.costVi || '',
      source: 'dao_path',
      ...vfx,
      effectMult: 1.0,
      powerBonus: 0,
    };
  }

  const learned = state?.social?.learnedSkills ?? [];
  if (learned.length > 0) {
    const idx = baseSeed % learned.length;
    const skill = learned[idx];
    const meta = getSkillMeta(skill, 1.0);
    return {
      code: skill.code,
      nameVi: skill.nameVi || meta.nameVi,
      descVi: skill.descVi || meta.descVi,
      source: 'learned_skill',
      targeting: meta.targeting,
      roleLabelVi: meta.roleLabelVi,
      element: meta.element,
      elementLabelVi: meta.elementLabelVi,
      vfx: meta.vfx,
      glyph: meta.glyph,
      supportEffect: meta.supportEffect,
      effectMult: 1.0,
      powerBonus: 0,
    };
  }

  return null;
}

/** Pure tactical threshold reduction for 1-vs-N encounters (zero RNG, always 0 for solo enemies). */
export function computeTacticalThresholdCut(enemies, {
  targetingMode = 'none',
  effectMult = 1.0,
  guardCutRatio = 0,
} = {}) {
  const mode = String(targetingMode || 'none');
  if (!Array.isArray(enemies) || enemies.length < 2) {
    return { mode, cut: 0, labelVi: '' };
  }
  const mult = Math.max(0.5, Number(effectMult) || 1.0);
  let bossShare = 0;
  let totalPower = 0;
  const addPowers = [];
  for (const e of enemies) {
    const p = Math.max(0, Math.trunc(Number(e?.power) || 0));
    totalPower += p;
    if (e?.isBoss) bossShare += p;
    else addPowers.push(p);
  }
  addPowers.sort((a, b) => b - a);
  const addShare = addPowers.reduce((sum, n) => sum + n, 0);
  const top2Adds = (addPowers[0] || 0) + (addPowers[1] || 0);

  if (mode === 'aoe' && addShare > 0) {
    return { mode, cut: Math.round(addShare * Math.min(0.55, 0.3 * mult)), labelVi: 'Quần công phá bầy' };
  }
  if (mode === 'cleave' && top2Adds > 0) {
    return { mode, cut: Math.round(top2Adds * Math.min(0.45, 0.2 * mult)), labelVi: 'Quét ngang bầy yêu' };
  }
  if (mode === 'single' && bossShare > 0) {
    return { mode, cut: Math.round(bossShare * Math.min(0.35, 0.15 * mult)), labelVi: 'Đơn thể phá thủ lĩnh' };
  }
  if (mode === 'support' && guardCutRatio > 0 && totalPower > 0) {
    return { mode, cut: Math.round(totalPower * Math.min(0.22, guardCutRatio * mult)), labelVi: 'Hộ trận giảm uy áp' };
  }
  return { mode, cut: 0, labelVi: '' };
}

export function applySupportSkillEffect(state, autoSkill) {
  if (!autoSkill) return null;
  const eff = autoSkill.targeting === 'support' || autoSkill.supportEffect ? (autoSkill.supportEffect ?? null) : null;
  const evo = autoSkill.evolution ?? null;
  const comboExtras = autoSkill.comboExtras ?? null;
  const hasEvoEffect = Boolean(evo?.fatigueRelief || evo?.qiGain || evo?.fatigueDelta);
  const hasComboSupport = Boolean(eff && (comboExtras?.extraStamina || comboExtras?.extraFatigueRelief));
  if (!eff && !hasEvoEffect) return null;

  const mult = Math.max(0.5, Number(autoSkill.effectMult) || 1.0);
  const fatigueRelief = (eff?.fatigueRelief ? Math.round(eff.fatigueRelief * mult) : 0)
    + (evo?.fatigueRelief || 0)
    + (hasComboSupport ? (comboExtras.extraFatigueRelief || 0) : 0);
  const fatigueGain = evo?.fatigueDelta || 0;
  const staminaGain = (eff?.staminaGain ? Math.round(eff.staminaGain * mult) : 0)
    + (hasComboSupport ? (comboExtras.extraStamina || 0) : 0);
  const stressRelief = eff?.stressRelief ? Math.round(eff.stressRelief * mult) : 0;
  const qiGain = (eff?.qiGain ? Math.round(eff.qiGain * mult) : 0) + (evo?.qiGain || 0);

  if (state.player) {
    if (fatigueRelief > 0) state.player.fatigue = Math.max(0, (state.player.fatigue ?? 0) - fatigueRelief);
    if (fatigueGain > 0) state.player.fatigue = Math.min(100, (state.player.fatigue ?? 0) + fatigueGain);
    if (staminaGain > 0) {
      const cap = state.player.maxHp ?? state.player.maxStamina ?? 120;
      setPlayerHp(state, getPlayerHp(state) + staminaGain, cap);
    }
    if (stressRelief > 0) state.player.stress = Math.max(0, (state.player.stress ?? 0) - stressRelief);
  }
  if (qiGain > 0 && state.cultivation) {
    const tier = CULTIVATION_TIERS.find((t) => t.tier === (state.cultivation.realmTier ?? 0)) ?? CULTIVATION_TIERS[0];
    const maxQi = (tier.maxQi ?? 30) + Math.max(0, Math.trunc(state.cultivation.maxQiBonus || 0)) + Math.max(0, Math.trunc(state.cultivation.methodQiBonus || 0));
    state.cultivation.spiritQi = Math.min(maxQi, (state.cultivation.spiritQi ?? 0) + qiGain);
  }

  const parts = [];
  if (fatigueRelief > 0) parts.push(`-${fatigueRelief} mệt`);
  if (fatigueGain > 0) parts.push(`+${fatigueGain} mệt`);
  if (staminaGain > 0) parts.push(`+${staminaGain} thể lực`);
  if (stressRelief > 0) parts.push(`-${stressRelief} tâm ma`);
  if (qiGain > 0) parts.push(`+${qiGain} linh khí`);
  return { fatigueRelief, fatigueGain, staminaGain, stressRelief, qiGain, summaryVi: parts.join(', ') };
}

export function resolveTargetingHits(enemies, mode = 'single') {
  const list = Array.isArray(enemies) ? enemies : [];
  if (list.length === 0) return { mode, hitIds: [] };
  const primary = list.find((e) => e?.isBoss)
    ?? list.reduce((best, cur) => ((Number(cur?.power) || 0) > (Number(best?.power) || 0) ? cur : best), list[0]);

  if (mode === 'aoe') {
    return { mode, hitIds: list.map((e) => e.id) };
  }
  if (mode === 'cleave') {
    const others = list.filter((e) => e.id !== primary.id).slice(0, 2);
    return { mode, hitIds: [primary.id, ...others.map((e) => e.id)] };
  }
  return { mode, hitIds: [primary.id] };
}

function normalizeEnemies(enemies, { enemyName, enemyGlyph, enemyPower }) {
  if (!Array.isArray(enemies) || enemies.length === 0) {
    const p = Math.max(1, Math.trunc(Number(enemyPower) || 0));
    return [{
      id: 'e0',
      nameVi: enemyName || 'Yêu vật',
      glyph: enemyGlyph || '妖',
      role: 'solo',
      power: p,
      maxHp: Math.max(1, p || 100),
      isBoss: false,
      art: '',
    }];
  }
  return enemies.slice(0, 4).map((e, idx) => {
    const p = Math.max(1, Math.trunc(Number(e?.power) || 1));
    const isBoss = Boolean(e?.isBoss);
    return {
      id: String(e?.id || `e${idx}`),
      code: e?.code ? String(e.code) : '',
      art: String(e?.art || ''),
      nameVi: String(e?.nameVi || enemyName || 'Yêu vật'),
      glyph: String(e?.glyph || (isBoss ? '王' : (enemyGlyph || '妖'))),
      role: String(e?.role || (isBoss ? 'boss' : 'minion')),
      power: p,
      maxHp: Math.max(1, Math.trunc(Number(e?.maxHp) || p)),
      isBoss,
    };
  });
}

// computeBeastTacticalSupport() reports `cut` as role shares in percent
// ({ bossShare, addShare, totalPower }). Callers convert it to a flat threat cut
// with resolveBeastThreatCut(); the clash DTO always carries that flat number.
const BEAST_THREAT_CUT_CAP_PCT = 30;

export function resolveBeastThreatCut(beastSupport, baseThreshold, { isBoss = false } = {}) {
  const cut = beastSupport?.cut;
  const base = Math.max(0, Number(baseThreshold) || 0);
  if (!cut || typeof cut !== 'object' || base <= 0) return 0;
  const roleShare = isBoss ? (Number(cut.bossShare) || 0) : (Number(cut.addShare) || 0);
  const pct = Math.min(BEAST_THREAT_CUT_CAP_PCT, Math.max(0, (Number(cut.totalPower) || 0) + Math.round(roleShare / 2)));
  return Math.round((base * pct) / 100);
}

function beastCutValue(beastSupport) {
  const raw = beastSupport?.cutAmount ?? (typeof beastSupport?.cut === 'number' ? beastSupport.cut : 0);
  return Math.max(0, Math.trunc(Number(raw) || 0));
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
  baseEnemyPower = null,
  win = false,
  daoEffect = null,
  autoSkill = null,
  enemies = null,
  tacticalCut = null,
  elemental = null,
  supportResult = null,
  masteryUpdate = null,
  beastSupport = null,
  mitigation = null,
  playerBlood = null,
} = {}) {
  const cult = ensureCultivationState(state);
  const tier = CULTIVATION_TIERS.find((t) => t.tier === (cult.realmTier ?? 0)) ?? CULTIVATION_TIERS[0];
  const eq = ensureEquipment(state);
  const swordItem = eq.sword ? findItem(eq.sword) : null;
  const equipped = getEquippedSkillDetails(state);
  const normalized = normalizeEnemies(enemies, { enemyName, enemyGlyph, enemyPower });
  const hasBoss = normalized.some((e) => e.isBoss);
  const formation = normalized.length <= 1 ? 'solo' : (hasBoss ? 'boss_adds' : 'pack');
  const primary = normalized.find((e) => e.isBoss)
    ?? normalized.reduce((best, cur) => (cur.power > best.power ? cur : best), normalized[0]);

  const effectiveMode = tacticalCut?.mode && tacticalCut.mode !== 'none'
    ? tacticalCut.mode
    : (autoSkill?.targeting || (isSkillAction ? 'aoe' : 'single'));
  const targetInfo = resolveTargetingHits(normalized, effectiveMode);
  const battleSim = simulateTurnBattle({
    seed: `${state?.meta?.seed ?? 1}:${kind}:${floor ?? 1}:${titleVi ?? ''}`,
    playerName: state?.player?.name || 'Ngươi',
    playerPower,
    playerMaxHp: Math.max(1, Number(playerBlood?.max ?? state?.player?.maxStamina ?? 120)),
    playerStartHp: Math.max(0, Number(playerBlood?.before ?? state?.player?.stamina ?? state?.player?.maxStamina ?? 120)),
    playerEndHpHint: playerBlood?.after ?? null,
    equippedSkills: equipped,
    skillSeals: getAllSkillSupportSeals(state),
    sealProgress: state?.player?.sealProgress || {},
    allies: deriveBattleAllies(state),
    playerPassives: derivePlayerCombatPassives(state),
    tacticalPlan: state?.player?.tacticalPlan || null,
    daoPath: state?.cultivation?.daoPath || '',
    enemies: normalized,
    monsterMods: mitigation?.monsterMods || null,
    isBoss: Boolean(floor >= 3 || normalized.some((e) => e.isBoss)),
    isNpc: kind === 'arena' || kind === 'spar',
    realmTier: Number(state?.cultivation?.realmTier) || 0,
    legacyWin: win,
  });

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
    effectivePlayerDamage: mitigation?.effectivePlayerDamage ?? playerPower,
    enemyPower,
    baseEnemyPower: baseEnemyPower ?? enemyPower,
    mitigation: mitigation || null,
    battleSim,
    win: Boolean(win),
    formation,
    enemyCount: normalized.length,
    primaryEnemyId: primary?.id || 'e0',
    enemies: normalized,
    targeting: {
      mode: targetInfo.mode,
      hitIds: targetInfo.hitIds,
      cut: Math.max(0, Math.trunc(Number(tacticalCut?.cut) || 0)),
      labelVi: String(tacticalCut?.labelVi || ''),
    },
    elemental: elemental?.relation && elemental.relation !== 'neutral' ? elemental : null,
    supportResult: supportResult?.summaryVi ? supportResult : null,
    beasts: beastSupport?.deployedSummary || [],
    beastCut: beastCutValue(beastSupport),
    masteryUpdate: masteryUpdate ? {
      code: masteryUpdate.code,
      rank: masteryUpdate.rank,
      nameVi: masteryUpdate.nameVi,
      xp: masteryUpdate.xp,
      maxXp: masteryUpdate.maxXp,
      leveledUp: Boolean(masteryUpdate.leveledUp),
    } : null,
    autoSkill: autoSkill
      ? {
        code: autoSkill.code,
        nameVi: autoSkill.nameVi,
        descVi: autoSkill.descVi || '',
        source: autoSkill.source || 'equipped_skill',
        element: autoSkill.element || 'hư',
        vfx: autoSkill.vfx || 'palm',
        glyph: autoSkill.glyph || '掌',
        targeting: autoSkill.targeting || skillTargeting(autoSkill.code),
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
      targeting: s.targeting,
      element: s.element,
      masteryRank: s.mastery?.rank ?? 1,
    })),
    weaponTagVi: swordItem?.nameVi || '',
  };
}

