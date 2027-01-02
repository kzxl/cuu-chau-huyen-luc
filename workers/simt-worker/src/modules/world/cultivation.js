/** Breakthrough evaluation, realm explore/meditate, purify, teleport, seclusion, and world command router. */
import { createRng } from '../../core/rng.js';
import { addDays, formatDateLong, formatDateShort, getSeason, toDayIndex } from '../../core/clock.js';
import { chargeLiquid, payLiquid } from '../../core/ledger.js';
import { SimError } from '../../core/state.js';
import {
  CELESTIAL_PHENOMENA,
  CITIES,
  CULTIVATION_TIERS,
  FACTIONS,
  GATE_RANKS,
  LEY_LINES,
  MYSTIC_REALMS,
  ROUTES,
  WORLD_CANVAS,
  citiesNear,
  findCity,
  findFaction,
  findContinent,
  findMysticRealm,
  findRoute,
  findShortestPath,
  gateWorldPosition,
  getCelestialPhenomenon,
  getCityFactionForScenario,
  getConnectedCityIds,
  wonderOfCity
} from '../../core/world-data.js';
import { ensureCultivationState, ensureWorldSimState, getEffectiveLifespan, syncSubStage } from '../../core/state.js';
import {
  ACTION_DAYS,
  BREAKTHROUGH_PREP_DAYS,
  DAYS_PER_YEAR,
  SECLUSION_MAX_DAYS,
  accrueCultivationExp,
  baseExpPerDayForTier,
  estimateYearsToBreakthrough,
  poolDrainPerDayForTier
} from '../../core/time-balance.js';
import { clampFinite as clamp, logChronicle } from '../../core/state-utils.js';
import { HERO_NPCS, SUB_STAGE_NAMES, getSpiritRootTier } from '../character-data.js';
import { localNpcsForCity } from '../local-npcs.js';
import { wornGearStat } from '../equipment.js';
import { computeSocketBonuses } from '../talisman-socketing.js';
import { computeCompanionAbodeAura, computeCompanionAssistBonuses } from '../companion/sanctuary.js';
import { treasureStat } from '../treasures.js';
import { computeHeavenlyBoardBonuses } from '../heavenly-board.js';
import { computeWoundPenalties } from '../soul-puppets-wounds.js';
import { advanceEquippedMethodsXp, computeMethodBonuses, tryDiscoverCultivationMethod } from '../cultivation-methods.js';
import { carryRecipeScrolls } from '../recipe-scroll-catalog.js';
import { rollRecipeScrollDrop } from '../recipe-scrolls.js';
import { computeWorkshopArtifactBonuses } from '../crafting-workshop.js';
import { getLeisureBlessingBonuses } from '../leisure.js';
import { computeQiCircuitBonuses } from '../qi-circuit.js';
import { constitutionEffects, constitutionExpMult, scaleFatigueGain, scaleHeartDemonGain, scalePillToxicity } from '../constitutions.js';
import { ITEMS, findItem } from '../economy-data.js';
import { buildCityBestTradeHintsMap, getCityItemPrice, tickEconomyDays } from '../economy.js';
import { awardGuildXp, getGuildRank } from '../guilds.js';
import { computeResistanceBonuses, computeTitleBonuses, evaluateAndUnlockTitles, recordResistanceXp, recordTitleProgress } from '../resistances-titles.js';
import { gateFit, gateGrade } from '../gates.js';
import { BIOMES, WILD_LAIRS, biomeOfCity, wildLairWorldPosition } from '../bestiary-data.js';
import { ELEMENT_LABELS_VI } from '../combat-skills.js';
import { getWildLairsMapData, leaveWildSite } from '../wilderness.js';
import { buildMapTravellers, getActiveRouteHazard, getCityOwnerFaction, recordKarmaAction } from '../world-sim.js';
import {
  addLead,
  certainFind,
  checkChance,
  cityNameOf,
  continentProgress,
  countDiscoveries,
  ensureStrollLore,
  fillPlace,
  findRelic,
  findStory,
  isFound,
  leadSignals,
  loreRank,
  markFound,
  openChoices,
  pickAmbient,
  pickStory,
  storyPlace
} from '../stroll-lore/index.js';

import {
  EXP_CAP,
  EXPLORE_COOLDOWN,
  FAME_CAP,
  addExp,
  realmTierName,
  addFame,
  addFatigue,
  addQi,
  addQty,
  addStamina,
  addStress,
  advanceClock,
  celestialBoostVi,
  cityOf,
  commitRng,
  cooldownDays,
  dropPoolForTier,
  gainExperiencePoints,
  qiCap,
  qtyAt,
  readVisit,
  recommendedBreakthroughPillId,
  resolveRealm,
  revealAroundCity,
  rollRng,
  sink,
  source,
  tierDef,
} from './shared.js';
import { doTravel, teleportOffer } from './travel.js';
import { computeAbodeSynergies, getActiveSpiritDiskBonus } from '../tactics-avatar-queue.js';
import { getActiveAbodeWard } from '../artifact-abode-wards.js';

export const SECLUSION_BONUS_CAP_PCT = 250;

export function woundMitigationPctOf(state) {
  const board = computeHeavenlyBoardBonuses(state).woundMitigationPct || 0;
  const resistance = computeResistanceBonuses(state).woundMitigationPct || 0;
  const title = computeTitleBonuses(state).woundMitigationPct || 0;
  return Math.min(15, board + resistance + title);
}

function seclusionBonusPct(state, woundPenalty = null) {
  const socketBonuses = computeSocketBonuses(state);
  const boardBonuses = computeHeavenlyBoardBonuses(state);
  const methodBonuses = computeMethodBonuses(state);
  const workshopBonuses = computeWorkshopArtifactBonuses(state);
  const abodeWard = getActiveAbodeWard(state);
  const spiritDisk = getActiveSpiritDiskBonus(state);
  const penalty = woundPenalty ?? computeWoundPenalties(state, { mitigationPct: woundMitigationPctOf(state) }).expPenaltyPct;
  const abodeWardExpPct = Math.round((abodeWard.expMultBonus || 0) * 100);
  const leisureExpPct = getLeisureBlessingBonuses(state).expBonusPct;
  const spiritOrWardExpPct = Math.max(spiritDisk.expBonusPct, abodeWardExpPct);
  return socketBonuses.expBonusPct + boardBonuses.expBonusPct + methodBonuses.expBonusPct
    + workshopBonuses.expBonusPct + treasureStat(state, 'expPct') + spiritOrWardExpPct + leisureExpPct
    + (computeQiCircuitBonuses(state).expBonusPct || 0)
    + (computeCompanionAssistBonuses(state).expPct || 0) + (computeCompanionAbodeAura(state).expBonusPct || 0) - penalty;
}

export function getSeclusionExpScale(rawBonusPct) {
  const cappedBonusPct = Math.max(-50, Math.min(SECLUSION_BONUS_CAP_PCT, Number(rawBonusPct) || 0));
  return Math.max(0.5, Math.min(3.5, 1 + cappedBonusPct / 100));
}

function cappedSeclusionBonus(rawBonusPct) {
  return Math.max(-50, Math.min(SECLUSION_BONUS_CAP_PCT, Number(rawBonusPct) || 0));
}

export function getCultivationPacingSummary(state) {
  const c = ensureCultivationState(state);
  const realmTier = Math.max(0, Math.trunc(Number(c.realmTier) || 0));
  const isSummit = realmTier >= 5;
  const lifespan = getEffectiveLifespan(state);
  const rawBonusPct = seclusionBonusPct(state);
  const cappedBonusPct = cappedSeclusionBonus(rawBonusPct);
  const expScale = getSeclusionExpScale(rawBonusPct);
  const abodeBonus = state.abode?.founded ? 1 + (state.abode.facilities?.spiritArray || 1) * 0.12 : 1;
  const effectiveExpPerYear = baseExpPerDayForTier(realmTier) * DAYS_PER_YEAR * getSpiritRootTier(c.rootGrade).expMult
    * constitutionExpMult(state) * expScale * abodeBonus * (lifespan.pressure?.expMult ?? 1);
  const projection = estimateYearsToBreakthrough({ cultivation: c, lifespan }, effectiveExpPerYear / DAYS_PER_YEAR);
  return {
    realmTier,
    isSummit,
    rawBonusPct,
    cappedBonusPct,
    capPct: SECLUSION_BONUS_CAP_PCT,
    expScale,
    effectiveExpPerYear,
    neededExp: isSummit ? 0 : projection.neededExp,
    yearsToBreakthrough: isSummit ? 0 : projection.yearsNeeded,
    remainingYears: lifespan.remainingYears,
    atRisk: isSummit ? false : projection.atRisk,
    warningLevel: lifespan.pressure?.warningLevel ?? 'none',
    endgameStatusVi: isSummit
      ? 'Đã đạt Hóa Thần: khám phá các Huyền Cảnh Tier-5, chinh phục Cổng S, sáng lập và bảo vệ tông môn, hoặc chuẩn bị Luân Hồi để mở hành trình mới.'
      : ''
  };
}

export function evaluateBreakthrough(state) {
  const c = ensureCultivationState(state);
  const current = tierDef(state);
  const next = CULTIVATION_TIERS.find((t) => t.tier === current.tier + 1) ?? current;
  const ready = current.tier < 5 && c.cultivationExp >= current.expMax;
  const attrs = state.player?.attributes || {};
  const cityId = state.player?.currentCityId ?? 1;
  const sim = ensureWorldSimState(state);
  const baseScore = Math.floor(((attrs.wil ?? 50) + (attrs.int ?? 50) + (attrs.con ?? 50)) / 3) + (constitutionEffects(state).breakthrough || 0);
  const foundationMod = Math.round(((c.foundation ?? 80) - 60) * 0.35);
  const qiMod = Math.floor((c.spiritQi ?? 0) / 12);
  const protectorMod = Math.min(12, (state.social?.retainers?.length ?? 0) * 4)
    + (sim.lineage?.spouseNpcId ? 8 : 0)
    + Math.min(12, (state.social?.learnedSkills?.length ?? 0) * 3);
  const celestial = getCelestialPhenomenon(state.clock?.dayIndex ?? 0);
  const atAnchor = MYSTIC_REALMS.some((r) => r.anchorCitadelId === cityId && Boolean(readVisit(state, r.id)));
  const locationMod = (atAnchor || celestial.code === 'nine_stars' || celestial.code === 'purple_qi') ? 8 : 0;
  const insightMod = Math.min(12, (c.daoInsights ?? 0) * 4);
  const pathMod = c.daoPath === 'formation' ? 12 : c.daoPath === 'body' ? 10 : 0;
  const abodeMod = state.abode?.founded ? Math.max(0, Math.trunc(state.abode.facilities?.spiritArray || 0)) * 4 : 0;
  const hiredMod = Math.max(0, Math.trunc(c.hiredProtectorBonus || 0));
  const guildMod = getGuildRank(state, 'formation_guild') * 3;
  const methodMod = computeMethodBonuses(state).daoHeartBonus || 0;
  const treasureMod = treasureStat(state, 'daoHeart');
  const abodeSynergyMod = computeAbodeSynergies(state).daoHeartBonus;
  const workshopMod = computeWorkshopArtifactBonuses(state).daoHeartBonus || 0;
  const attemptMod = (c.breakthroughAttempts ?? 0) * 14;
  const companionShieldMod = Math.round(computeCompanionAssistBonuses(state).breakthroughPct || 0);
  const demonPenalty = Math.floor((c.heartDemon ?? 0) * 0.4);
  const toxicityPenalty = Math.floor((c.pillToxicity ?? 0) * 0.3);
  const trialMod = Math.max(0, (computeResistanceBonuses(state).breakthroughBonus || 0) + (computeTitleBonuses(state).breakthroughBonus || 0));
  // Lifespan pressure (<20% remaining): a wavering dao heart (-5).
  const lifespanMod = Math.min(0, getEffectiveLifespan(state).pressure?.mindPenalty || 0);
  const pacing = getCultivationPacingSummary(state);
  const pacingNote = pacing.isSummit
    ? pacing.endgameStatusVi
    : `Dự kiến đột phá ${Number.isFinite(pacing.yearsToBreakthrough) ? `${pacing.yearsToBreakthrough.toFixed(1)} năm` : 'không đủ tốc độ'}; thọ nguyên còn ${pacing.remainingYears} năm${pacing.atRisk ? ' · nguy cơ không kịp đột phá' : ''}.`;
  const totalScore = baseScore + foundationMod + qiMod + protectorMod + locationMod + insightMod + pathMod + abodeMod + abodeSynergyMod + hiredMod + guildMod + methodMod + treasureMod + workshopMod + attemptMod + trialMod + lifespanMod + companionShieldMod - demonPenalty - toxicityPenalty;
  const target = next.tribulationTarget || (48 + current.tier * 16);
  const pillId = recommendedBreakthroughPillId(next.tier);
  const pillItem = findItem(pillId);
  const hasRecommendedPill = qtyAt(state, cityId, pillId) > 0 || qtyAt(state, cityId, 24) > 0;
  const hasWardTalisman = qtyAt(state, cityId, 28) > 0;
  const margin = totalScore - target;
  const projectedQuality = (margin >= 20 && (c.foundation ?? 80) >= 85 && (c.heartDemon ?? 0) <= 20)
    ? 'Thiên Đạo Phẩm'
    : (margin >= 8 && (c.foundation ?? 80) >= 65)
      ? 'Địa Phẩm'
      : 'Phàm Phẩm';
  return {
    ready,
    currentTier: current.tier,
    nextTier: next.tier,
    nextNameVi: next.nameVi,
    target,
    baseScore,
    foundationMod,
    qiMod,
    protectorMod,
    locationMod,
    insightMod,
    pathMod,
    abodeMod,
    abodeSynergyMod,
    hiredMod,
    hiredProtectorLabel: c.hiredProtectorLabel || '',
    guildMod,
    attemptMod,
    trialMod,
    companionShieldMod,
    lifespanMod,
    demonPenalty,
    toxicityPenalty,
    totalScore,
    recommendedPillId: pillId,
    recommendedPillNameVi: pillItem?.nameVi ?? 'Phá Cảnh Đan',
    hasRecommendedPill,
    hasWardTalisman,
    projectedQuality,
    breakdownVi: `Đạo tâm ${totalScore}/${target} (Nền ${baseScore} · Căn cơ ${foundationMod >= 0 ? '+' : ''}${foundationMod} · Khí +${qiMod} · Hộ pháp +${protectorMod}${abodeMod ? ` · Động phủ +${abodeMod}` : ''}${abodeSynergyMod ? ` · Cộng hưởng động phủ +${abodeSynergyMod}` : ''}${hiredMod ? ` · Trợ thủ +${hiredMod}` : ''}${guildMod ? ` · Trận minh +${guildMod}` : ''} · Địa linh +${locationMod} · Ngộ đạo +${insightMod}${pathMod ? ` · Đạo +${pathMod}` : ''}${attemptMod ? ` · Thử +${attemptMod}` : ''}${treasureMod ? ` · Kỳ trân +${treasureMod}` : ''}${trialMod > 0 ? ` · Kháng tính & Đạo hiệu +${trialMod}` : ''}${lifespanMod < 0 ? ` · Thọ nguyên cạn ${lifespanMod}` : ''}${demonPenalty ? ` · Tâm ma -${demonPenalty}` : ''}${toxicityPenalty ? ` · Đan độc -${toxicityPenalty}` : ''}) · ${pacingNote}`
  };
}


function ensureVisit(state, realm, finishDay) {
  if (!state.mysticVisits) state.mysticVisits = {};
  if (!state.mysticVisits[realm.id]) {
    state.mysticVisits[realm.id] = { discoveredDay: finishDay, lastExploredDay: null, exploreCount: 0 };
  }
  return state.mysticVisits[realm.id];
}

function doExplore(state, codeOrId) {
  const realm = resolveRealm(codeOrId);
  if (!realm) throw new SimError('mystic.realm', 'Không có bí cảnh này.');
  const tier = state.cultivation?.realmTier ?? 0;
  if (tier < realm.minRealmTier) throw new SimError('mystic.tier', `${realm.nameVi} chỉ mở với tu sĩ ${realmTierName(realm)} trở lên.`);
  if ((state.player?.fatigue ?? 0) >= 92) throw new SimError('mystic.fatigue', 'Mệt từ 92 trở lên, chưa đủ sức vào bí cảnh.');
  if ((state.player?.stamina ?? 0) < 8) throw new SimError('mystic.stamina', 'Thể lực không đủ để tham ngộ.');
  if (cooldownDays(state, realm) > 0) throw new SimError('mystic.cooldown', `${realm.nameVi} còn ${cooldownDays(state, realm)} ngày phong ấn sau lần khai mở trước.`);
  const days = Math.max(1, Math.ceil(realm.dangerLevel / 2));
  const finish = state.clock.dayIndex + days;
  const celestial = getCelestialPhenomenon(state.clock.dayIndex);
  const attrs = state.player?.attributes || {};
  let exp = Math.min(80, 12 + realm.dangerLevel * 8);
  let qi = Math.min(40, 8 + realm.dangerLevel * 3);
  let cash = Math.min(200, 20 + realm.dangerLevel * 15);
  let fame = 2 + Math.min(3, realm.dangerLevel);
  const bonusNotes = [];
  if (celestial.code === 'nine_stars') {
    exp = Math.min(100, Math.floor(exp * 5 / 4));
    bonusNotes.push('Cửu Tinh +25% Tu Vi');
  }
  if (celestial.code === 'qi_tide') {
    exp = Math.min(100, Math.floor(exp * 5 / 4));
    qi = Math.min(50, Math.floor(qi * 5 / 4));
    bonusNotes.push('Linh Triều +25% Tu Vi & Linh khí');
  }
  if (celestial.code === 'blood_moon') {
    cash *= 2;
    bonusNotes.push('Huyết Nguyệt x2 linh thạch');
  }
  if (celestial.code === 'azure_dragon') {
    if (realm.code === 'eastern_sea_dragon_palace' || realm.code === 'immortal_mist_isle') {
      fame += 40;
      bonusNotes.push('Thanh Long +40 danh vọng');
    } else {
      fame += 6;
    }
  }
  if (celestial.code === 'heavenly_thunder') {
    if (realm.code === 'starfall_desert' || realm.code === 'jade_sword_pavilion') {
      attrs.war = Math.min(150, (attrs.war ?? 50) + 2);
      attrs.wil = Math.min(150, (attrs.wil ?? 50) + 2);
      state.player.attributes = attrs;
      bonusNotes.push('Thiên Lôi tôi luyện: Võ +2, Ý chí +2');
    } else {
      exp = Math.min(100, exp + 10);
    }
  }
  if (celestial.code === 'purple_qi') {
    if (realm.code === 'southern_ridge_grotto' || realm.code === 'eastern_peak_altar') {
      state.player.stress = 0;
      attrs.int = Math.min(150, (attrs.int ?? 50) + 2);
      state.player.attributes = attrs;
      bonusNotes.push('Tử Khí Đông Lai: hết căng thẳng, Trí +2');
    } else {
      qi = Math.min(50, qi + 8);
    }
  }
  const gearDelvePct = wornGearStat(state, 'delvePct');
  if (gearDelvePct > 0) {
    cash = Math.round(cash * (1 + gearDelvePct / 100));
    bonusNotes.push(`Pháp bảo +${gearDelvePct}% linh thạch`);
  }
  if ((attrs.lck ?? 50) >= 60) {
    cash = Math.round(cash * 1.15);
    bonusNotes.push('Khí vận +15% linh thạch');
  }
  const pool = dropPoolForTier(realm.minRealmTier);
  const rng = rollRng(state, realm.id, 11);
  const drop = findItem(pool[rng.nextInt(0, pool.length - 1)]);
  commitRng(state, rng);
  const c = ensureCultivationState(state);
  const rootMult = getSpiritRootTier(c.rootGrade).expMult * constitutionExpMult(state);
  exp = Math.round(exp * rootMult);
  c.foundation = clamp((c.foundation ?? 80) + 4, 0, 100);
  c.daoInsights = clamp((c.daoInsights ?? 0) + 1, 0, 99);
  c.experiencePoints = Math.min(100, Math.trunc(c.experiencePoints ?? 100) + 12);
  addExp(state, exp);
  addQi(state, qi);
  addFame(state, fame);
  source(state, cash, 'mystic.explore', `Cơ duyên tại ${realm.nameVi}`);
  if (drop) addQty(state, state.player.currentCityId, drop.id, 1);
  const exploreFatigue = c.daoPath === 'body' ? Math.max(2, Math.round(6 * days * 0.65)) : 6 * days;
  addFatigue(state, exploreFatigue);
  addStamina(state, -6);
  const visit = ensureVisit(state, realm, finish);
  visit.discoveredDay = visit.discoveredDay ?? finish;
  visit.lastExploredDay = finish;
  visit.exploreCount = (visit.exploreCount || 0) + 1;
  advanceClock(state, days);
  const discoveredMethod = tryDiscoverCultivationMethod(state, { source: 'explore', sourceLabelVi: `Kỳ ngộ ${realm.nameVi}` });
  const recipeDrop = rollRecipeScrollDrop(state, {
    source: 'realm_explore',
    sourceKey: realm.id,
    sourceTier: realm.minRealmTier + 1,
  });
  const methodText = discoveredMethod?.learned ? ` Đốn ngộ tâm pháp ${discoveredMethod.method.nameVi}!` : '';
  const dropText = drop ? ` Nhặt được ${drop.nameVi}.` : '';
  const extraText = bonusNotes.length ? ` (${bonusNotes.join(' · ')})` : '';
  logChronicle(state, 'Khai mở bí cảnh', `${realm.nameVi}: +${exp} Tu Vi, +${qi} linh khí, +4 căn cơ, +1 ngộ đạo, ${cash} linh thạch.`);
  return { message: `Từ ${realm.nameVi} trở về với ${exp} Tu Vi, ${qi} linh khí, +4 căn cơ, +1 ngộ đạo và ${cash} linh thạch.${dropText}${methodText}${recipeDrop.noteVi ?? ''}${extraText} Phong ấn ${EXPLORE_COOLDOWN} ngày.`, daysAdvanced: days };
}

function doMeditate(state, codeOrId) {
  const realm = resolveRealm(codeOrId);
  if (!realm) throw new SimError('mystic.realm', 'Không có bí cảnh này để tĩnh tọa.');
  const c = ensureCultivationState(state);
  const tier = c.realmTier ?? 0;
  if (tier < realm.minRealmTier) throw new SimError('mystic.tier', `Tĩnh tọa ${realm.nameVi} cần cảnh giới ${realmTierName(realm)}.`);
  const isAtAnchor = realm.anchorCitadelId === state.player.currentCityId;
  const celestial = getCelestialPhenomenon(state.clock.dayIndex);
  const expPoolBefore = Math.max(0, Math.min(100, Math.trunc(c.experiencePoints ?? 100)));
  const meditateDays = ACTION_DAYS.meditate;
  const pressure = getEffectiveLifespan(state).pressure;
  // A month of still-sitting: base tier pace × 30 days, leyline anchor ×1.4, lifespan pressure.
  let expRaw = baseExpPerDayForTier(tier) * meditateDays * (isAtAnchor ? 1.4 : 1) * (pressure?.expMult ?? 1);
  if (celestial.code === 'nine_stars') expRaw *= 1.5;
  if (expPoolBefore <= 0) expRaw *= 0.45;
  c.experiencePoints = Math.max(0, expPoolBefore - 4);
  const socketBonuses = computeSocketBonuses(state);
  const methodBonuses = computeMethodBonuses(state);
  const woundPenalty = computeWoundPenalties(state, { mitigationPct: woundMitigationPctOf(state) }).expPenaltyPct;
  const expScale = getSeclusionExpScale(seclusionBonusPct(state, woundPenalty));
  expRaw *= getSpiritRootTier(c.rootGrade).expMult * constitutionExpMult(state) * expScale;
  let qi = isAtAnchor ? 25 : 16;
  const gearQi = wornGearStat(state, 'meditationQi');
  qi += gearQi;
  if (socketBonuses.qiRegenBonus > 0) qi += socketBonuses.qiRegenBonus;
  const finish = state.clock.dayIndex + meditateDays;
  if (!readVisit(state, realm.id)) ensureVisit(state, realm, finish);
  c.foundation = clamp((c.foundation ?? 80) + 3, 0, 100);
  c.heartDemon = clamp((c.heartDemon ?? 0) - 6 - (methodBonuses.heartDemonRelief || 0), 0, 100);
  c.pillToxicity = clamp((c.pillToxicity ?? 0) - 5 - (methodBonuses.toxicityRelief || 0), 0, 100);
  const exp = accrueCultivationExp(c, expRaw, EXP_CAP);
  addExp(state, 0); // sync sub-stage + chronicle through the shared path
  addQi(state, qi);
  addFatigue(state, -15);
  addStress(state, -22);
  advanceClock(state, meditateDays);
  const methodUps = advanceEquippedMethodsXp(state, 10);
  const discoveredMethod = tryDiscoverCultivationMethod(state, { source: 'meditate', sourceLabelVi: `Tĩnh tọa ${realm.nameVi}` });
  const modeNote = isAtAnchor ? 'trực tiếp tại long mạch' : 'cảm ứng từ xa';
  const incenseNote = gearQi > 0 ? ` · Pháp bảo +${gearQi} linh khí` : '';
  const methodNote = [
    discoveredMethod?.learned ? `Đốn ngộ tâm pháp ${discoveredMethod.method.nameVi}!` : '',
    methodUps.length > 0 ? `Tâm pháp tinh tiến: ${methodUps.join(', ')}` : '',
  ].filter(Boolean).join(' · ');
  return { message: `Tĩnh tọa ${meditateDays} ngày (${modeNote}) tại ${realm.nameVi}, Tu Vi +${exp}, linh khí +${qi}, căn cơ +3, giảm tâm ma/đan độc${incenseNote}${methodNote ? ` · ${methodNote}` : ''}.`, daysAdvanced: meditateDays };
}

const HIGH_TOXICITY_TRIAL = 60;

function formatTrialNote(resResults, titles) {
  const parts = resResults.filter((r) => r?.leveledUp).map((r) => `${r.nameVi} tầng ${r.lv}`);
  const allTitles = [...resResults.flatMap((r) => r?.newlyUnlockedTitles ?? []), ...(titles ?? [])];
  if (allTitles.length) parts.push(`Đắc đạo hiệu: ${allTitles.map((t) => t.nameVi).join(', ')}`);
  return parts.length ? ` (${parts.join(' · ')})` : '';
}

/** Purify / seclusion temper the mind; enduring heavy pill toxicity tempers poison resistance. */
function recordInnerTrial(state, toxicityBefore) {
  const results = [recordResistanceXp(state, 'mind', 6)];
  const titles = [];
  if ((Number(toxicityBefore) || 0) >= HIGH_TOXICITY_TRIAL) {
    titles.push(...recordTitleProgress(state, 'highToxSurvived', 1));
    results.push(recordResistanceXp(state, 'poison', 8));
  }
  return formatTrialNote(results, titles);
}

function doPurify(state) {
  const c = ensureCultivationState(state);
  if ((state.player?.fatigue ?? 0) >= 90) throw new SimError('mystic.fatigue', 'Mệt mỏi quá nặng để tẩy tủy. Hãy nghỉ trước.');
  if ((state.player?.stamina ?? 0) < 10) throw new SimError('mystic.stamina', 'Cần tối thiểu 10 thể lực để tẩy tủy củng cố căn cơ.');
  const purifyTrialNote = recordInnerTrial(state, c.pillToxicity ?? 0);
  c.pillToxicity = clamp((c.pillToxicity ?? 0) - 25, 0, 100);
  c.heartDemon = clamp((c.heartDemon ?? 0) - 20, 0, 100);
  c.foundation = clamp((c.foundation ?? 80) + 12, 0, 100);
  addQi(state, 12);
  addExp(state, 10);
  addStamina(state, -10);
  addStress(state, -25);
  advanceClock(state, 2);
  logChronicle(state, 'Tẩy tủy củng cố', `Căn cơ đạt ${c.foundation}%, tâm ma ${c.heartDemon}, đan độc ${c.pillToxicity}.`);
  return {
    message: `Tẩy tủy 2 ngày: -25 đan độc, -20 tâm ma, +12 căn cơ (${c.foundation}%), +12 linh khí, +10 Tu Vi.${purifyTrialNote}`,
    daysAdvanced: 2
  };
}

function doBreakthrough(state, modeRaw = 'steady') {
  const mode = ['steady', 'pill', 'dao', 'force'].includes(modeRaw) ? modeRaw : 'steady';
  const c = ensureCultivationState(state);
  const f = evaluateBreakthrough(state);
  if (f.currentTier >= 5) throw new SimError('mystic.breakthrough', 'Hóa Thần đã là đỉnh cảnh hiện tại.');
  if (!f.ready) {
    throw new SimError('mystic.breakthrough', `Tu Vi còn thiếu. Cần ${tierDef(state).expMax}, đang có ${c.cultivationExp}.`);
  }
  const cityId = state.player.currentCityId;
  let score = f.totalScore;
  let usedNote = '';
  let wardUsed = false;

  if (mode === 'pill') {
    const pillId = qtyAt(state, cityId, f.recommendedPillId) > 0
      ? f.recommendedPillId
      : (qtyAt(state, cityId, 24) > 0 ? 24 : 0);
    if (!pillId) {
      throw new SimError('mystic.pill_missing', `Cần ${f.recommendedPillNameVi} hoặc Phá Cảnh Đan tại thành hiện tại để Phục Đan Độ Kiếp.`);
    }
    const pillItem = findItem(pillId);
    addQty(state, cityId, pillId, -1);
    score += 24;
    c.foundation = clamp((c.foundation ?? 80) + 10, 0, 100);
    const toxGain = scalePillToxicity(state, c.daoPath === 'alchemy' ? 3 : 6);
    c.pillToxicity = clamp((c.pillToxicity ?? 0) + toxGain, 0, 100);
    usedNote = ` · Phục ${pillItem?.nameVi ?? 'đan dược'} (+24 đạo tâm, +10 căn cơ, +${toxGain} đan độc)`;
  } else if (mode === 'dao') {
    if ((c.foundation ?? 80) < 80 || (c.heartDemon ?? 0) > 25 || (c.daoInsights ?? 0) < 2) {
      throw new SimError('mystic.dao_requirements', `Ngộ Đạo Hợp Thiên cần Căn cơ ≥ 80 (${c.foundation}), Tâm ma ≤ 25 (${c.heartDemon}) và Ngộ đạo ≥ 2 (${c.daoInsights}).`);
    }
    c.daoInsights -= 2;
    score += 16;
    usedNote = ' · Ngộ Đạo Hợp Thiên (+16 đạo tâm, chắc chắn Thiên Đạo Phẩm nếu thành)';
  } else if (mode === 'force') {
    score += 10;
    c.lifespanPenalty = (c.lifespanPenalty || 0) + 10;
    usedNote = ' · Cưỡng Hành Độ Kiếp (+10 đạo tâm, -10 năm thọ nguyên, rủi ro Tẩu Hỏa Nhập Ma cao)';
  } else if (f.hasWardTalisman) {
    addQty(state, cityId, 28, -1);
    score += 10;
    wardUsed = true;
    usedNote = ' · Tự kích hoạt Hộ Mạch Độ Kiếp Phù (+10 đạo tâm, giảm 50% phản phệ)';
    if (c.daoPath === 'talisman') {
      score += 10;
      usedNote += ' · Phù Tu gia trì (+10 đạo tâm)';
    }
  }

  // Consume one-shot hired/favor protector after attempting tribulation
  if (c.hiredProtectorBonus > 0) {
    usedNote += ` · ${c.hiredProtectorLabel || 'Hộ pháp'} ra tay (+${c.hiredProtectorBonus})`;
    c.hiredProtectorBonus = 0;
    c.hiredProtectorLabel = '';
  }

  // Preparation (sealing the chamber, settling qi) scales with the realm being broken.
  const prepDays = BREAKTHROUGH_PREP_DAYS[f.currentTier] || 7;
  advanceClock(state, prepDays);
  const tribulationRes = recordResistanceXp(state, 'thunder', 12);
  const trialNote = formatTrialNote([tribulationRes], evaluateAndUnlockTitles(state));

  if (score < f.target) {
    c.breakthroughAttempts = (c.breakthroughAttempts || 0) + 1;
    let backlashMult = 1.0;
    if (wardUsed) backlashMult *= 0.5;
    if (c.daoPath === 'formation') backlashMult *= 0.65;

    if (mode === 'force') {
      const expLoss = Math.round(c.cultivationExp * 0.15 * backlashMult);
      c.cultivationExp = Math.max(tierDef(state).minExp, c.cultivationExp - expLoss);
      c.spiritQi = Math.max(0, c.spiritQi - Math.round(20 * backlashMult));
      c.heartDemon = clamp(c.heartDemon + scaleHeartDemonGain(state, Math.round(18 * backlashMult)), 0, 100);
      c.foundation = clamp(c.foundation - Math.round(8 * backlashMult), 20, 100);
      addFatigue(state, Math.round(24 * backlashMult));
      return {
        message: `Tẩu Hỏa Nhập Ma! (${score}/${f.target})${usedNote} Mất ${expLoss} Tu Vi, tăng tâm ma, tổn hại căn cơ. Hãy tẩy tủy trước khi thử lại!${trialNote}`,
        daysAdvanced: prepDays
      };
    }

    const qiLoss = Math.round(10 * backlashMult);
    const fatGain = scaleFatigueGain(state, Math.round(12 * backlashMult));
    const demonGain = scaleHeartDemonGain(state, Math.round(10 * backlashMult));
    c.spiritQi = Math.max(0, c.spiritQi - qiLoss);
    c.heartDemon = clamp(c.heartDemon + demonGain, 0, 100);
    addFatigue(state, Math.round(12 * backlashMult));
    addStress(state, demonGain);
    return {
      message: `Độ kiếp chưa thành (${score}/${f.target})${usedNote}. Hao ${qiLoss} linh khí, mệt +${fatGain}, tâm ma +${demonGain}; lần sau +14 đạo tâm.${trialNote}`,
      daysAdvanced: prepDays
    };
  }

  const margin = score - f.target;
  const quality = (mode === 'dao' || (margin >= 20 && c.foundation >= 85 && c.heartDemon <= 20))
    ? 'Thiên Đạo Phẩm'
    : (margin >= 8 && c.foundation >= 65)
      ? 'Địa Phẩm'
      : 'Phàm Phẩm';
  const statGain = quality === 'Thiên Đạo Phẩm' ? 4 : quality === 'Địa Phẩm' ? 2 : 1;
  const qiBonusGain = quality === 'Thiên Đạo Phẩm' ? 25 : quality === 'Địa Phẩm' ? 10 : 0;
  const dpGain = quality === 'Thiên Đạo Phẩm' ? 2 : 1;

  c.realmTier = f.nextTier;
  c.subStage = 0;
  c.breakthroughAttempts = 0;
  c.maxQiBonus = (c.maxQiBonus || 0) + qiBonusGain;
  c.heartDemon = clamp(c.heartDemon - 15, 0, 100);
  const next = tierDef(state);
  c.spiritQi = qiCap(state);
  c.realmQualities.push({ tier: next.tier, nameVi: next.nameVi, quality });

  if (state.player?.attributes) {
    for (const k of ['war', 'int', 'wil', 'con']) {
      state.player.attributes[k] = Math.min(150, (state.player.attributes[k] ?? 50) + statGain);
    }
  }
  state.player.destinyPoints = Math.trunc((state.player?.destinyPoints ?? 0) + dpGain);
  addFame(state, 20 * next.tier + (quality === 'Thiên Đạo Phẩm' ? 40 : 0));
  logChronicle(state, `Đột phá ${quality}`, `Ngưng thành ${next.nameVi} (${quality}) · Đạo tâm ${score}/${f.target}. +${dpGain} điểm mệnh.`);
  return {
    message: `Thiên kiếp tiêu tan! Phá cảnh lên ${next.nameVi} [${quality}] (${score}/${f.target})${usedNote}. +${statGain} tứ duy, linh khí đầy ${c.spiritQi}, +${dpGain} điểm mệnh!${trialNote}`,
    daysAdvanced: prepDays
  };
}

function doTeleport(state, cityId) {
  const offer = teleportOffer(state);
  if (!offer.unlocked) throw new SimError('mystic.teleport', offer.requirementVi);
  const dest = findCity(Number(cityId));
  if (!dest) throw new SimError('world.city', 'Không có thành để thần hành tới.');
  if (dest.id === state.player.currentCityId) throw new SimError('travel.same_city', 'Ngươi đang ở thành ấy.');
  if ((state.cultivation?.spiritQi ?? 0) < offer.qiCost) throw new SimError('mystic.qi', `Cần ${offer.qiCost} linh khí để xé không.`);
  if ((state.ledger?.liquid ?? 0) < offer.feeCost) throw new SimError('ledger.insufficient', `Cần ${offer.feeCost} linh thạch cống phù.`);
  sink(state, offer.feeCost, 'mystic.teleport', `Phù phí thần hành tới ${dest.nameVi}`);
  state.cultivation.spiritQi = clamp((state.cultivation.spiritQi || 0) - offer.qiCost, 0, qiCap(state));
  const fromCityId = state.player.currentCityId;
  state.player.currentCityId = dest.id;
  carryRecipeScrolls(state, fromCityId, dest.id);
  leaveWildSite(state);
  revealAroundCity(state, dest.id, 1);
  gainExperiencePoints(state, 10);
  addFatigue(state, 2);
  awardGuildXp(state, 'formation_guild', 10);
  advanceClock(state, 1);
  logChronicle(state, 'Thần hành', `Xé không tới ${dest.nameVi}, tốn ${offer.qiCost} linh khí.`);
  return { message: `Thần hành tới ${dest.nameVi}. Tốn ${offer.qiCost} linh khí${offer.feeCost ? ` và ${offer.feeCost} linh thạch` : ''}. Hành lý để lại kho thành cũ.`, daysAdvanced: 1 };
}

function doSeclude(state, daysRaw) {
  const days = Math.max(1, Math.min(SECLUSION_MAX_DAYS, Math.trunc(Number(daysRaw) || 7)));
  if ((state.player?.fatigue ?? 0) >= 95) {
    throw new SimError('mystic.fatigue', 'Kinh mạch đang quá mệt mỏi (≥95%), hãy tĩnh tọa nghỉ ngắn trước.');
  }
  const c = ensureCultivationState(state);
  const secludeTrialNote = recordInnerTrial(state, c.pillToxicity ?? 0);
  const socketBonuses = computeSocketBonuses(state);
  const methodBonuses = computeMethodBonuses(state);
  const woundPenalty = computeWoundPenalties(state, { mitigationPct: woundMitigationPctOf(state) }).expPenaltyPct;
  const rawBonusPct = seclusionBonusPct(state, woundPenalty);
  const cappedBonusPct = cappedSeclusionBonus(rawBonusPct);
  const expScale = getSeclusionExpScale(rawBonusPct);
  const rootMult = getSpiritRootTier(c.rootGrade).expMult * constitutionExpMult(state) * expScale;
  const abodeBonus = state.abode?.founded ? 1 + (state.abode.facilities?.spiritArray || 1) * 0.12 : 1;
  const tier = Math.max(0, Math.trunc(c.realmTier || 0));
  const pressure = getEffectiveLifespan(state).pressure;
  const poolStart = Math.max(0, Math.min(100, Math.trunc(c.experiencePoints ?? 100)));
  const drain = poolDrainPerDayForTier(tier);
  // O(1) pool phases. Pool at the start of day d is poolStart - d*drain.
  //   full  (pool >= 20): eff 1.00 · thin (0 < pool < 20): eff 0.60 · dry (pool <= 0): eff 0.30
  const fullDays = poolStart >= 20 ? Math.min(days, Math.floor((poolStart - 20) / drain) + 1) : 0;
  const wetDays = poolStart > 0 ? Math.min(days, Math.ceil(poolStart / drain)) : 0;
  const thinDays = Math.max(0, wetDays - fullDays);
  const lowDays = Math.max(0, days - wetDays);
  const effDays = fullDays * 1.0 + thinDays * 0.60 + lowDays * 0.30;
  const totalExp = baseExpPerDayForTier(tier) * rootMult * abodeBonus * (pressure?.expMult ?? 1) * effDays;
  const totalQi = (2.2 * abodeBonus + socketBonuses.qiRegenBonus * 0.25) * effDays;
  // Drain rounds up so repeated 1-day seclusions cannot dodge the pool cost.
  const pool = Math.max(0, Math.floor(poolStart - drain * days));

  const gainedQi = Math.max(1, Math.round(totalQi) + (methodBonuses.primaryDef?.code === 'basic_qi_breath' ? 3 : 0));
  c.experiencePoints = pool;
  const gainedExp = accrueCultivationExp(c, totalExp, EXP_CAP);
  c.spiritQi = clamp((c.spiritQi || 0) + gainedQi, 0, qiCap(state));
  const demonDelta = -Math.floor(days / 5) - (socketBonuses.heartDemonRelief || 0) - (methodBonuses.heartDemonRelief || 0) - Math.floor(computeCompanionAssistBonuses(state).heartDemonRelief || 0) + (methodBonuses.heartDemonGain || 0);
  c.heartDemon = clamp((c.heartDemon || 0) + demonDelta, 0, 100);
  if (methodBonuses.toxicityRelief > 0) {
    c.pillToxicity = clamp((c.pillToxicity || 0) - methodBonuses.toxicityRelief, 0, 100);
  }
  syncSubStage(state, CULTIVATION_TIERS);
  addStamina(state, 4 * days);
  addFatigue(state, -3 * days);
  advanceClock(state, days);

  // First month trains methods at full pace; beyond that, diminishing (3600 days ≈ 982 XP, not 10800).
  const methodXp = Math.max(8, Math.min(days, 30) * 3 + Math.round(Math.max(0, days - 30) * 0.25));
  const methodUps = advanceEquippedMethodsXp(state, methodXp);
  const discoveredMethod = tryDiscoverCultivationMethod(state, { source: 'seclude', days });
  const city = cityOf(state);
  const warnNote = lowDays > 0
    ? ` (Cạn lịch luyện ${lowDays} ngày nên tu chậm — hãy du hành, buôn bán hoặc phong ấn Liệt Phùng để làm đầy!)`
    : '';
  const methodNote = [
    discoveredMethod?.learned ? ` Đốn ngộ tâm pháp ${discoveredMethod.method.nameVi}!` : '',
    methodUps.length > 0 ? ` Tâm pháp tinh tiến: ${methodUps.join(', ')}.` : '',
  ].join('');
  const capNote = rawBonusPct > SECLUSION_BONUS_CAP_PCT
    ? ` Hiệu suất bế quan chạm trần +${cappedBonusPct}% (bonus gốc +${Math.round(rawBonusPct)}%), lợi ích cộng thêm đã giảm dần.`
    : '';
  logChronicle(state, `Bế quan ${days} ngày`, `Bế quan tại ${city.nameVi}: +${gainedExp} Tu Vi, +${gainedQi} linh khí. Lịch luyện còn ${pool}/100.`);
  return {
    message: `Bế quan ${days} ngày tại ${city.nameVi}: +${gainedExp} Tu Vi, +${gainedQi} linh khí, Lịch luyện còn ${pool}/100.${capNote}${methodNote}${warnNote}${secludeTrialNote}`,
    daysAdvanced: days
  };
}

export function executeWorldCommand(state, commandId) {
  const parts = String(commandId || '').split(':');
  if (parts[0] === 'travel') return doTravel(state, parts[1], parts[2]);
  if (parts[0] === 'mystic' && parts[1] === 'explore') return doExplore(state, parts[2]);
  if (parts[0] === 'mystic' && parts[1] === 'meditate') return doMeditate(state, parts[2]);
  if (parts[0] === 'mystic' && parts[1] === 'seclude') return doSeclude(state, parts[2]);
  if (parts[0] === 'mystic' && parts[1] === 'breakthrough') return doBreakthrough(state, parts[2] || 'steady');
  if (parts[0] === 'mystic' && parts[1] === 'purify') return doPurify(state);
  if (parts[0] === 'mystic' && parts[1] === 'teleport') return doTeleport(state, parts[2]);
  throw new SimError('world.unknown_command', 'Lệnh thiên hạ không hợp.');
}

