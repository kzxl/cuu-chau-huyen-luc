/** Gear breakdown, combat power calculation, Dao combat techniques, arena screen, and fights. */
import { formatInt } from '@kzxl/zerojs/text';
import { createRng } from '../../core/rng.js';
import { formatDateShort, fromDayIndex, getSeason, getSolarTerm } from '../../core/clock.js';
import { buildFinancialReport, chargeLiquid, payLiquid, recentEntries } from '../../core/ledger.js';
import { SimError, ensureCultivationState, ensureGuildAndFavorState, ensureWorldSimState, syncSubStage } from '../../core/state.js';
import { CULTIVATION_TIERS, FACTIONS, findCity, findFaction, getCelestialPhenomenon } from '../../core/world-data.js';
import { CATEGORY_VI, findItem } from '../economy-data.js';
import { getGuildRank } from '../guilds.js';
import { getNpcDynamicState, recordKarmaAction } from '../world-sim.js';
import {
  ARENA_CHALLENGES,
  COURT_OFFICES,
  DAO_PATHS,
  DESTINY_PERKS,
  HERO_NPCS,
  REPUTATION_TIERS,
  SUB_STAGE_NAMES,
  findDaoPath,
  findHero,
  getReputationTitle,
  getSpiritRootTier,
} from '../character-data.js';
import { chatWithLocal, playerPortrait, portraitForHero, previewLocalChat } from '../local-npcs.js';
import { buildNpcChatDialogue, saveNpcChatLog } from '../npc-dialogue.js';
import {
  applyLoseFatigueCut,
  applySupportSkillEffect,
  autoEquipIfSlotFree,
  buildCombatClash,
  buildEnemyDefenseProfile,
  buildMatchupOptions,
  buildPlayerDefenseProfile,
  computeElementalMatchup,
  computeEquippedSkillCombos,
  formatEnemyDefenseVi,
  recordSkillUse,
  resolveCombatMitigation,
  selectCombatSkill,
} from '../combat-skills.js';
import { constitutionEffects, constitutionExpMult, ensurePlayerConstitution, scaleFatigueGain } from '../constitutions.js';
import { ensureEquipment, isEquipped } from '../equipment.js';
import { computeSocketBonuses } from '../talisman-socketing.js';
import { computeArtifactBonuses } from '../artifact-abode-wards.js';
import { computePuppetCombatBonus, computeWoundPenalties, inflictDaoWound, recordDefeatedBossSoul, renderPuppetsSection } from '../soul-puppets-wounds.js';
import { computeHeavenlyBoardBonuses } from '../heavenly-board.js';
import { computeMethodBonuses } from '../cultivation-methods.js';
import { WORKSHOP_CAPS, computeWorkshopArtifactBonuses } from '../crafting-workshop.js';
import { computeFlameCombatBonus } from '../flame-tribulation.js';
import { computeWorkshopEvolutionBonuses, recordGearCombatUse } from '../workshop-evolution.js';
import { ensureSocialDynamicsState, propagateFavorRipple, redeemExtendedFavor, swornBondWithNpc } from '../social-dynamics.js';
import { resolveBeastThreatCut } from '../skills/combat.js';
import {
  awardBeastBattleXp,
  computeBeastCombatBonus,
  computeBeastTacticalSupport,
  interceptWoundWithBeast,
  renderSpiritBeastsSection,
} from '../spirit-beasts.js';
import {
  applyPerseveranceWoundGuard,
  computeResistanceBonuses,
  computeTitleBonuses,
  evaluateAndUnlockTitles,
  recordResistanceXp,
  recordTitleProgress,
} from '../resistances-titles.js';

import {
  addFame,
  addFatigue,
  addProgress,
  addStress,
  assertCanExert,
  chronicleNow,
  command,
  detail,
  earnLinhThach,
  ensureCharacter,
  linhThach,
  metric,
  
  row,
  screenDto,
  section,
  spendStamina,
  syncReputation,
} from './shared.js';

export function computeActiveGear(state) {
  ensureEquipment(state);
  const has = (id) => isEquipped(state, id);
  const gear = {
    hasSword: has(16),
    hasArmor: has(6),
    hasWarhorse: has(7),
    hasIncense: has(8),
    hasPearl: has(9),
    hasRing: has(37),
    hasBelt: has(38),
    combatBonus: 0,
    activeNames: [],
  };
  if (gear.hasSword) { gear.combatBonus += 12; gear.activeNames.push('Kiếm Phôi (+12 lực)'); }
  if (gear.hasArmor) { gear.combatBonus += 10; gear.activeNames.push('Huyền Thiết Giáp (+10 lực, giảm mệt)'); }
  if (gear.hasWarhorse) { gear.activeNames.push('Chiến Mã (+15 mang, -20% ngày)'); }
  if (gear.hasIncense) { gear.activeNames.push('Trầm Hương (+4 khí tĩnh tọa)'); }
  if (gear.hasPearl) { gear.activeNames.push('Dạ Minh Châu (+20% thưởng bí cảnh)'); }
  if (gear.hasRing) { gear.activeNames.push('Nhẫn Trữ Vật (+20 mang)'); }
  if (gear.hasBelt) { gear.activeNames.push('Đai Trữ Vật (+30 mang)'); }
  if (state?.cultivation?.daoPath === 'forging' && gear.combatBonus > 0) {
    gear.combatBonus = Math.round(gear.combatBonus * 1.5);
    gear.activeNames.push('Khí Tu (pháp bảo ×1.5)');
  }
  const forgerRank = getGuildRank(state, 'forger_guild');
  if (forgerRank > 0) {
    gear.combatBonus += forgerRank * 3;
    gear.activeNames.push(`Thần Binh Hội (+${forgerRank * 3} lực)`);
  }
  const artifactBonuses = computeArtifactBonuses(state);
  if (artifactBonuses.combatBonus > 0) {
    gear.combatBonus += artifactBonuses.combatBonus;
    gear.activeNames.push(...artifactBonuses.activeLabels);
  }
  const socketBonuses = computeSocketBonuses(state);
  if (socketBonuses.combatBonus > 0) {
    gear.combatBonus += socketBonuses.combatBonus;
    gear.activeNames.push(`Phù khảm (+${socketBonuses.combatBonus} lực)`);
  }
  if (socketBonuses.hasResonance && socketBonuses.resonanceCombatBonus > 0) {
    gear.combatBonus += socketBonuses.resonanceCombatBonus;
    gear.activeNames.push(`${socketBonuses.resonanceNameVi} (+${socketBonuses.resonanceCombatBonus} lực)`);
  }
  for (const rw of socketBonuses.activeRunewords) {
    gear.activeNames.push(`Trận: ${rw.nameVi}`);
  }
  return gear;
}

export function computeCombatBreakdown(state) {
  const war = state?.player?.attributes?.war ?? 0;
  const tier = state?.cultivation?.realmTier ?? 0;
  const realmBonus = tier * 14;
  const retainerScores = [];
  for (const r of state?.social?.retainers || []) {
    const hero = findHero(r.npcId);
    const hWar = hero?.stats?.war ?? 50;
    const hLdr = hero?.stats?.ldr ?? 50;
    const loyaltyScale = Math.max(0.5, (r.loyalty ?? 70) / 70);
    retainerScores.push(Math.max(4, Math.round((hWar * 0.14 + hLdr * 0.06) * loyaltyScale)));
  }
  retainerScores.sort((a, b) => b - a);
  const retainerBonus = retainerScores.slice(0, 3).reduce((sum, n) => sum + n, 0);
  const skillBonus = Math.min(5, state?.social?.learnedSkills?.length ?? 0) * 6;
  const gear = computeActiveGear(state);
  const rawTotal = war + realmBonus + retainerBonus + skillBonus + gear.combatBonus;
  const daoPath = state?.cultivation?.daoPath;
  const swordBonus = daoPath === 'sword' ? Math.round(rawTotal * 0.18) : 0;
  const bodyBonus = daoPath === 'body' ? Math.round(rawTotal * 0.12) : 0;
  const constitutionBonus = constitutionEffects(state).combat || 0;
  const puppetBonus = computePuppetCombatBonus(state).combatBonus || 0;
  const boardBonuses = computeHeavenlyBoardBonuses(state);
  const boardBonus = boardBonuses.combatBonus || 0;
  const methodBonus = computeMethodBonuses(state).combatBonus || 0;
  // Named blueprints / growth forks / appraisals fold into the workshop line under the same hard cap.
  // Read-only for saves that never touched workshop evolution.
  const workshopEvoBonus = state?.player?.craftEvo ? (computeWorkshopEvolutionBonuses(state).combatBonus || 0) : 0;
  const workshopBonus = Math.min(WORKSHOP_CAPS.totalCombatBonus, (computeWorkshopArtifactBonuses(state).combatBonus || 0) + workshopEvoBonus);
  const comboBonus = computeEquippedSkillCombos(state).combatBonus || 0;
  const tb = computeTitleBonuses(state);
  const resBonuses = computeResistanceBonuses(state);
  const beastInfo = readBeastCombatBonus(state, tb.petPowerPct);
  const beastBonus = beastInfo.combatBonus || 0;
  const titleBonus = tb.combatBonus || 0;
  const woundInfo = computeWoundPenalties(state, {
    mitigationPct: (boardBonuses.woundMitigationPct || 0) + (resBonuses.woundMitigationPct || 0) + (tb.woundMitigationPct || 0),
  });
  const preWoundTotal = rawTotal + swordBonus + bodyBonus + constitutionBonus + puppetBonus + boardBonus + methodBonus + workshopBonus + comboBonus + beastBonus + titleBonus;
  const total = woundInfo.combatPenaltyPct > 0
    ? Math.max(1, Math.round(preWoundTotal * (1 - woundInfo.combatPenaltyPct / 100)))
    : preWoundTotal;
  return {
    war,
    realmBonus,
    retainerBonus,
    skillBonus,
    gearBonus: gear.combatBonus,
    swordBonus,
    bodyBonus,
    constitutionBonus,
    puppetBonus,
    boardBonus,
    methodBonus,
    workshopBonus,
    workshopEvoBonus,
    comboBonus,
    beastBonus,
    beastDuoSynergy: beastInfo.duoSynergy || 0,
    beastDeployedCount: beastInfo.deployedCount || 0,
    titleBonus,
    woundPenaltyPct: woundInfo.combatPenaltyPct,
    gear,
    total,
  };
}

const EMPTY_BEAST_BONUS = Object.freeze({ combatBonus: 0, duoSynergy: 0, deployedCount: 0, travelCutPct: 0 });

// Read-only for saves that never touched beasts: computeBeastCombatBonus() lazily
// creates state.player.beasts, which a breakdown/render path must not do.
function readBeastCombatBonus(state, petPowerPct = 0) {
  if (!state?.player?.beasts) return EMPTY_BEAST_BONUS;
  return computeBeastCombatBonus(state, { petPowerPct });
}

const SONG_THU_LABEL_VI = 'Song Thú Hợp Kích';

export function basePower(state) {
  return computeCombatBreakdown(state).total;
}

export function threatOf(challenge) {
  return challenge.recommendedWar + challenge.dangerLevel * 4;
}

export function rollInt(state, min, max) {
  const rng = createRng(state.rngState ?? 1);
  const value = rng.nextInt(min, max);
  state.rngState = rng.getSeed();
  return value;
}

export function findChallenge(challengeId) {
  const key = String(challengeId ?? '').trim();
  const asNumber = Number(key);
  return ARENA_CHALLENGES.find((challenge) => challenge.code === key || challenge.id === asNumber) ?? null;
}

/** One readable combat technique per Dao path. Costs mutate state; power/threshold deltas do not roll. */
const DAO_COMBAT_TECHNIQUES = {
  sword: { nameVi: 'Nhất Kiếm Phá Yêu', costVi: '+14 lực, thua thì mệt thêm' },
  alchemy: { nameVi: 'Đan Hộ Mạch', costVi: '1 đan hồi/trúc cơ' },
  merchant: { nameVi: 'Kim Tiền Khai Lộ', costVi: '-6 lực, thắng thêm tiền' },
  formation: { nameVi: 'Kỳ Môn Trấn Yêu', costVi: 'hạ ngưỡng 10' },
  forging: { nameVi: 'Khí Linh Gia Trì', costVi: 'cần kiếm hoặc giáp' },
  talisman: { nameVi: 'Nhất Phù Trấn Sát', costVi: '10 khí' },
  beast: { nameVi: 'Ngự Thú Xuất Trận', costVi: 'môn đồ hoặc chiến mã' },
  body: { nameVi: 'Kim Cang Hộ Thể', costVi: 'giảm mệt thắng/thua' },
};

const ALCHEMY_FIGHT_PILL_IDS = [11, 12]; // Hồi Nguyên Đan, Trúc Cơ Đan
const TALISMAN_FIGHT_QI = 10;

function bagQtyAt(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  return Math.max(0, Math.trunc(Number(bag[itemId] ?? bag[String(itemId)] ?? 0)));
}

function spendBagItem(state, itemId) {
  const cityId = state.player?.currentCityId ?? 1;
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const qty = bagQtyAt(state, cityId, itemId);
  if (qty < 1) return false;
  const next = qty - 1;
  if (next <= 0) {
    delete state.bag[cityId][itemId];
    delete state.bag[cityId][String(itemId)];
  } else {
    state.bag[cityId][itemId] = next;
    if (state.bag[cityId][String(itemId)] != null) state.bag[cityId][String(itemId)] = next;
  }
  return true;
}

export function daoCombatTechnique(state) {
  return DAO_COMBAT_TECHNIQUES[state?.cultivation?.daoPath] ?? null;
}

/**
 * Apply the player's Dao-path combat technique.
 * Mutates pills, qi, and a little recovery. Does not roll RNG so fights stay seeded.
 */
export function applyDaoCombatTechnique(state) {
  const path = state?.cultivation?.daoPath;
  const tech = DAO_COMBAT_TECHNIQUES[path];
  if (!tech) return null;

  const effect = {
    path,
    nameVi: tech.nameVi,
    powerDelta: 0,
    threatDelta: 0,
    failFatigueDelta: 0,
    failFatigueMult: 1,
    winFatigueMult: 1,
    extraCashMult: 1,
    notes: [],
  };

  if (path === 'sword') {
    effect.powerDelta = 14;
    effect.failFatigueDelta = 8;
    effect.notes.push('+14 lực, nếu thua mệt thêm 8');
  } else if (path === 'alchemy') {
    const pillId = ALCHEMY_FIGHT_PILL_IDS.find((id) => bagQtyAt(state, state.player?.currentCityId ?? 1, id) > 0);
    if (pillId && spendBagItem(state, pillId)) {
      const pill = findItem(pillId);
      state.player.stamina = Math.min(state.player.maxStamina ?? 120, Math.trunc((state.player.stamina ?? 0) + 8));
      state.player.fatigue = Math.max(0, Math.trunc((state.player.fatigue ?? 0) - 4));
      effect.powerDelta = 6;
      effect.failFatigueMult = 0.75;
      effect.notes.push(`dùng 1 ${pill?.nameVi ?? 'đan'}, hồi 8 thể lực, giảm 4 mệt, +6 lực`);
    } else {
      effect.powerDelta = -4;
      effect.notes.push('không có Hồi Nguyên Đan hay Trúc Cơ Đan, đan khí hụt, -4 lực');
    }
  } else if (path === 'merchant') {
    effect.powerDelta = -6;
    effect.extraCashMult = 1.35;
    effect.notes.push('-6 lực, thắng thì linh thạch ×1.35');
  } else if (path === 'formation') {
    effect.threatDelta = -10;
    effect.notes.push('hạ ngưỡng yêu 10');
  } else if (path === 'forging') {
    const gear = computeActiveGear(state);
    if (gear.hasSword || gear.hasArmor) {
      effect.powerDelta = 12;
      effect.notes.push('kiếm hoặc giáp đang mang, +12 lực');
    } else {
      effect.notes.push('không mang kiếm hoặc giáp, không cộng lực');
    }
  } else if (path === 'talisman') {
    const qi = Math.trunc(state.cultivation?.spiritQi ?? 0);
    if (qi >= TALISMAN_FIGHT_QI) {
      state.cultivation.spiritQi = qi - TALISMAN_FIGHT_QI;
      effect.powerDelta = 8;
      effect.failFatigueMult = 0.7;
      effect.notes.push(`tiêu ${TALISMAN_FIGHT_QI} linh khí, +8 lực, thua ít mệt hơn`);
    } else {
      effect.notes.push(`thiếu ${TALISMAN_FIGHT_QI} linh khí, phù chưa khai`);
    }
  } else if (path === 'beast') {
    const hasRetainer = (state.social?.retainers?.length ?? 0) > 0;
    const hasHorse = computeActiveGear(state).hasWarhorse;
    const hasBeast = readBeastCombatBonus(state).deployedCount > 0;
    if (hasBeast) {
      effect.powerDelta = 14;
      effect.notes.push('Linh thú trợ trận, +14 lực');
    } else if (hasRetainer || hasHorse) {
      effect.powerDelta = 12;
      effect.notes.push(hasRetainer && hasHorse ? 'môn đồ và chiến mã trợ trận, +12 lực' : hasRetainer ? 'môn đồ trợ trận, +12 lực' : 'chiến mã trợ trận, +12 lực');
    } else {
      effect.notes.push('không có linh thú, môn đồ hay chiến mã, không cộng lực');
    }
  } else if (path === 'body') {
    effect.winFatigueMult = 0.55;
    effect.failFatigueMult = 0.55;
    effect.notes.push('giảm mệt cả khi thắng lẫn thua');
  }
  return effect;
}

export function formatDaoCombatNote(effect) {
  if (!effect) return '';
  return ` [${effect.nameVi}: ${effect.notes.join('; ')}]`;
}

export function scaleDaoCombatFatigue(base, effect, won) {
  const amount = Math.trunc(Number(base) || 0);
  if (!effect) return amount;
  const mult = won ? effect.winFatigueMult : effect.failFatigueMult;
  const extra = won ? 0 : effect.failFatigueDelta;
  return Math.max(1, Math.round(amount * mult) + extra);
}


export function renderArenaScreen(state) {
  ensureCharacter(state);
  const b = computeCombatBreakdown(state);
  const power = b.total;
  const cleared = new Set((state.arena.clearedIds ?? []).map((id) => Number(id)));
  const cooldowns = state.arena.challengeCooldowns ?? {};
  const today = state.clock?.dayIndex ?? 0;
  const qiReady = (state.cultivation?.spiritQi ?? 0) >= 20;
  const technique = daoCombatTechnique(state);
  const rows = ARENA_CHALLENGES.map((challenge) => {
    const done = cleared.has(challenge.id);
    const cdEnd = Number(cooldowns[challenge.id] ?? cooldowns[String(challenge.id)] ?? -999);
    const cdLeft = Math.max(0, cdEnd - today);
    const threat = threatOf(challenge);
    const enemyDef = buildEnemyDefenseProfile({ danger: challenge.dangerLevel, element: challenge.element || 'thổ', isBoss: true });
    const estWinPct = (bonus) => {
      // Combat rolls 1..20 for player vs 1..15 for foe (deterministic midpoint approximation)
      const diff = (power + bonus) - threat;
      return Math.max(5, Math.min(95, Math.round(50 + diff * 2.2)));
    };
    // The row offers the best stance the player can pay for, and says how likely it is to win.
    const bestPct = estWinPct(qiReady ? 18 : 0);
    const fit = bestPct < 20 ? { text: 'Quá sức', tone: 'danger' } : bestPct < 60 ? { text: 'Hiểm', tone: 'warn' } : { text: 'Vừa sức', tone: 'good' };
    const bestKind = bestPct < 20 ? 'Secondary' : 'Primary';
    const commands = cdLeft > 0
      ? []
      : [
        { ...command(`fight:${challenge.id}:steady`, 'Trảm (Vững)', qiReady ? 'Secondary' : bestKind, '1 ngày'), isQuick: !qiReady },
        command(`fight:${challenge.id}:fierce`, 'Cường Công (+10)', 'Danger', '+6 mệt'),
        { ...command(`fight:${challenge.id}:qi`, 'Ngự Khí Trảm', qiReady ? bestKind : 'Secondary', '20 khí'), isQuick: qiReady },
        ...(technique ? [command(`fight:${challenge.id}:path`, technique.nameVi, bestKind, technique.costVi)] : []),
      ];
    const oddsLine = `Vững ~${estWinPct(0)}% · Cường ~${estWinPct(10)}% · Ngự Khí ${qiReady ? `~${estWinPct(18)}%` : '(thiếu khí)'}`;
    return { ...row([
      challenge.nameVi,
      challenge.realmVi,
      String(challenge.dangerLevel),
      String(threat),
      cdLeft > 0 ? `Hồi ${cdLeft} ngày` : done ? 'Đã trừ, thưởng nửa' : 'Còn động',
    ], commands, {
      title: challenge.nameVi,
      rarityHint: challenge.dangerLevel >= 5 ? 'legendary' : challenge.dangerLevel >= 3 ? 'epic' : 'rare',
      isMuted: cdLeft > 0,
      details: [
        detail('Tích', challenge.loreVi),
        detail('Phòng ngự địch', formatEnemyDefenseVi(enemyDef)),
        detail('Tỷ lệ ước tính', oddsLine),
        detail('Thưởng', `${linhThach(challenge.rewardCash)} · ${challenge.rewardExp} tu vi · ${challenge.rewardFame} danh · ${challenge.rewardQi} linh khí`),
        detail('Chiến thuật', technique
          ? `Vững (giảm mệt thua) · Cường Công (+10 lực, +6 mệt) · Ngự Khí (20 linh khí đổi bạo phát lực) · ${technique.nameVi} (${technique.costVi})`
          : 'Vững (giảm mệt thua) · Cường Công (+10 lực, +6 mệt) · Ngự Khí (20 linh khí đổi bạo phát lực)'),
        detail('Hồi đài', cdLeft > 0 ? `Còn ${cdLeft} ngày` : 'Sẵn sàng'),
      ],
    }),
    flag: cdLeft > 0 ? null : { text: `${fit.text} · thắng ~${bestPct}%`, tone: fit.tone },
    };
  });
  return screenDto({
    screenId: 'military.arena',
    title: 'Trừ Yêu',
    statusLine: `Chiến lực ${power} = Võ ${b.war} + Cảnh ${b.realmBonus} + Môn đồ ${b.retainerBonus} + Kỹ ${b.skillBonus} + Pháp bảo ${b.gearBonus}`,
    recommendation: 'Chọn thế đánh phù hợp. Phá yêu đài bậc 3 & 6 lần đầu nhận thêm +1 điểm mệnh!',
    metrics: [
      metric('Chiến lực nền', power, `Võ ${b.war} · Cảnh ${b.realmBonus} · Đồ ${b.gearBonus}`, power >= 50 ? 'Positive' : 'Warning'),
      metric('Môn đồ & Kỹ', `+${b.retainerBonus + b.skillBonus}`, `Môn đồ +${b.retainerBonus} · Kỹ +${b.skillBonus}`, 'Positive'),
      metric('Trận thắng', state.arena.wins ?? 0, `${state.arena.clearedIds.length}/${ARENA_CHALLENGES.length} yêu đã trừ`, 'Positive'),
      metric('Linh khí', `${state.cultivation?.spiritQi ?? 0}`, 'Ngự Khí Trảm cần 20 khí', (state.cultivation?.spiritQi ?? 0) >= 20 ? 'Positive' : 'Neutral'),
    ],
    sections: [
      section('Yêu đài', ['Yêu', 'Cảnh', 'Hiểm', 'Ngưỡng', 'Sổ'], rows),
      renderPuppetsSection(state),
      renderSpiritBeastsSection(state, { unlockedTitles: computeTitleBonuses(state).unlockedCodes }),
    ],
  });
}

const HEART_DEMON_CAP = 100;

/** Taboo `slaughter_path` title: every fight stirs the heart demon. Returns the applied delta. */
export function applyFightHeartDemon(state, titleBonuses) {
  const delta = Math.trunc(Number(titleBonuses?.fightHeartDemonDelta) || 0);
  if (delta <= 0 || !state?.cultivation) return 0;
  const before = Math.max(0, Math.trunc(Number(state.cultivation.heartDemon) || 0));
  state.cultivation.heartDemon = Math.min(HEART_DEMON_CAP, before + delta);
  return state.cultivation.heartDemon - before;
}

export function formatUnlockedTitlesNote(defs) {
  const list = (defs || []).filter(Boolean);
  return list.length ? ` · Đắc đạo hiệu: ${list.map((t) => t.nameVi).join(', ')}` : '';
}

/** Defeat wound pipeline: guardian beast intercept -> Perseverance seal -> inflict. */
export function resolveDefeatWound(state, rawSeverity, causeVi) {
  const intercept = interceptWoundWithBeast(state, rawSeverity);
  let severity = intercept.nextSeverity;
  let guard = { downgraded: false, nextSeverity: severity, noteVi: '' };
  if (severity) {
    guard = applyPerseveranceWoundGuard(state, severity);
    severity = guard.nextSeverity;
  }
  const woundRes = severity ? inflictDaoWound(state, severity, causeVi) : null;
  const notes = [intercept.intercepted ? intercept.noteVi : '', guard.downgraded ? guard.noteVi : ''].filter(Boolean);
  return {
    wounded: Boolean(woundRes?.wound),
    severity,
    intercepted: intercept.intercepted,
    perseverance: guard.downgraded,
    messageVi: [woundRes?.message ?? (intercept.intercepted ? 'Tránh được Đạo thương.' : ''), ...notes].filter(Boolean).join(' '),
  };
}


function arenaEnemyGlyph(challenge) {
  const code = String(challenge?.code || '').toLowerCase();
  if (code.includes('puppet')) return '傀';
  if (code.includes('beast') || code.includes('jiao')) return '獸';
  if (code.includes('general') || code.includes('overlord')) return '魔';
  return '妖';
}

export function fightChallenge(state, rawArg) {
  const [challengeId, rawStance] = String(rawArg ?? '').split(':');
  const stance = rawStance === 'fierce' || rawStance === 'qi' || rawStance === 'path' ? rawStance : 'steady';
  const challenge = findChallenge(challengeId);
  if (!challenge) throw new SimError('arena.unknown', 'Yêu đài không có trận này.');
  assertCanExert(state);
  if ((state.player.stamina ?? 0) < 12) throw new SimError('character.exhausted', 'Thể lực không đủ để rút kiếm.');
  if (!state.arena.challengeCooldowns) state.arena.challengeCooldowns = {};
  const today = state.clock.dayIndex ?? 0;
  const cdEnd = Number(state.arena.challengeCooldowns[challenge.id] ?? -999);
  if (cdEnd > today) {
    throw new SimError('arena.cooldown', `${challenge.nameVi} đang hồi phục sát khí (còn ${cdEnd - today} ngày). Hãy chọn yêu đài khác.`);
  }
  const tier = state.cultivation?.realmTier ?? 0;
  let stanceBonus = 0;
  let stanceLabel = 'Vững';
  let daoEffect = null;
  if (stance === 'fierce') {
    stanceBonus = 10;
    stanceLabel = 'Cường Công';
  } else if (stance === 'qi') {
    const curQi = state.cultivation?.spiritQi ?? 0;
    if (curQi < 20) throw new SimError('arena.insufficient_qi', `Ngự Khí Trảm cần 20 linh khí (hiện có ${curQi}).`);
    state.cultivation.spiritQi = curQi - 20;
    stanceBonus = 18 + tier * 4;
    stanceLabel = 'Ngự Khí Trảm';
  } else if (stance === 'path') {
    const technique = daoCombatTechnique(state);
    if (!technique) throw new SimError('dao.no_path', 'Chưa định đạo nên chưa dùng được tuyệt kỹ đạo lộ.');
    stanceLabel = technique.nameVi;
    daoEffect = applyDaoCombatTechnique(state);
  }
  const gear = computeActiveGear(state);
  const roll = rollInt(state, 0, 15);
  const autoSkill = selectCombatSkill(state, {
    contextKey: `arena:${challenge.id}`,
    floor: 1,
    preferredDaoTech: daoEffect ?? (stance === 'path' ? daoCombatTechnique(state) : null),
    allowAuto: true,
  });
  const autoSkillBonus = autoSkill?.source === 'equipped_skill' ? (autoSkill.powerBonus ?? 0) : 0;
  const tb = computeTitleBonuses(state);
  const resBonuses = computeResistanceBonuses(state);
  const preFight = computeCombatBreakdown(state);
  const preFightBase = preFight.total;
  const rawThreat = Math.max(1, threatOf(challenge) + (daoEffect?.threatDelta ?? 0));
  const enemyElement = challenge.element || 'thổ';
  const beastSupport = computeBeastTacticalSupport(state, { skillElement: autoSkill?.element ?? null, targetElement: enemyElement, baseThreshold: rawThreat });
  const beastCut = resolveBeastThreatCut(beastSupport, rawThreat, { isBoss: true });
  beastSupport.cutAmount = beastCut;
  // Wild flame (Dị Hỏa) only empowers fire-element clashes; read-only when no flame was ever tamed.
  const flameBonus = state.player?.flameTrib ? (computeFlameCombatBonus(state, autoSkill?.element ?? null).combatBonus || 0) : 0;
  const power = preFightBase + stanceBonus + roll + (daoEffect?.powerDelta ?? 0) + autoSkillBonus + (beastSupport.synergyPower || 0) + flameBonus;
  const threat = Math.max(1, rawThreat - beastCut);
  const elemental = autoSkill?.element
    ? computeElementalMatchup(autoSkill.element, enemyElement, autoSkill.mastery?.rank ?? 1, buildMatchupOptions(autoSkill))
    : null;
  const enemyDefense = buildEnemyDefenseProfile({ danger: challenge.dangerLevel, element: enemyElement, isBoss: true });
  const armorGrade = state?.player?.artifacts?.grades?.armor ?? 0;
  const playerDefense = buildPlayerDefenseProfile(state, {
    targetElement: enemyElement,
    autoSkill,
    elemental,
    flameBonus,
    beastSupport,
    gear,
    armorGrade,
    isBoss: true,
    primaryMethodElement: computeMethodBonuses(state).primaryDef?.element ?? null,
  });
  const mitigation = resolveCombatMitigation({
    rawPlayerPower: power,
    rawEnemyThreat: threat,
    enemyDefense,
    playerDefense,
    skillElement: autoSkill?.element ?? null,
    secondaryElement: autoSkill?.secondaryElement ?? null,
  });
  const won = mitigation.win;
  recordGearCombatUse(state, 1);
  const heartDemonGain = applyFightHeartDemon(state, tb);
  const beastNote = (preFight.beastDuoSynergy > 0 ? ` · ${SONG_THU_LABEL_VI} (+${preFight.beastDuoSynergy} lực)` : '')
    + (beastSupport.synergyPower > 0 ? ` · Linh thú cộng hưởng +${beastSupport.synergyPower} lực` : '')
    + (beastCut > 0 ? ` · Linh thú kiềm chế -${beastCut} ngưỡng` : '')
    + (heartDemonGain > 0 ? ` · Sát nghiệp +${heartDemonGain} tâm ma` : '');
  const daoNote = formatDaoCombatNote(daoEffect);
  const autoSkillNote = (autoSkillBonus > 0 ? ` · Tự tung ${autoSkill.nameVi} (+${autoSkillBonus} lực)` : '')
    + (flameBonus > 0 ? ` · Dị hỏa trợ chiêu (+${flameBonus} lực)` : '')
    + (elemental?.labelVi ? ` · ${elemental.labelVi}` : '');
  const mitigationNote = ` · [${mitigation.summaryVi}]`;
  const supportResult = autoSkill?.source === 'equipped_skill' ? applySupportSkillEffect(state, autoSkill) : null;
  const masteryUpdate = autoSkill?.source === 'equipped_skill' ? recordSkillUse(state, autoSkill.code, won ? 10 : 6) : null;
  const skillExtraNote = (supportResult?.summaryVi ? ` · Hộ thể: ${supportResult.summaryVi}` : '')
    + (masteryUpdate?.leveledUp ? ` · ${autoSkill.nameVi} lên ${masteryUpdate.nameVi}!` : '');
  const clash = buildCombatClash(state, {
    kind: 'arena',
    action: stance,
    isSkillAction: stance === 'qi' || stance === 'path',
    floor: 1,
    titleVi: challenge.nameVi,
    stanceLabelVi: stanceLabel,
    enemyName: challenge.nameVi,
    enemyGlyph: arenaEnemyGlyph(challenge),
    playerPower: power,
    enemyPower: mitigation.effectiveEnemyThreat,
    baseEnemyPower: rawThreat,
    win: won,
    daoEffect,
    autoSkill,
    elemental,
    supportResult,
    masteryUpdate,
    beastSupport,
    mitigation,
  });
  state.arena.lastChallengeDay = today;
  state.arena.challengeCooldowns[challenge.id] = today + 3;
  if (!won) {
    let failFatigue = stance === 'fierce' ? 22 : stance === 'qi' ? 16 : 12;
    if (gear.hasArmor) failFatigue = Math.max(4, Math.round(failFatigue * 0.7));
    // The body path already eases fatigue; the path technique replaces that cut instead of stacking on it.
    if (!daoEffect && state.cultivation?.daoPath === 'body') failFatigue = Math.max(3, Math.round(failFatigue * 0.65));
    failFatigue = scaleDaoCombatFatigue(failFatigue, daoEffect, false);
    failFatigue = applyLoseFatigueCut(failFatigue, autoSkill);
    if (resBonuses.defeatFatigueCut > 0) failFatigue = Math.max(1, failFatigue - resBonuses.defeatFatigueCut);
    addFatigue(state, failFatigue);
    spendStamina(state, 18);
    addStress(state, 12);
    const woundRes = resolveDefeatWound(state, challenge.id >= 4 ? 'major' : 'minor', `thất bại trước ${challenge.nameVi}`);
    const painXp = recordResistanceXp(state, 'pain', 10);
    const endured = woundRes.wounded ? recordTitleProgress(state, 'woundsEndured', 1) : [];
    awardBeastBattleXp(state, { won: false });
    const titleNote = formatUnlockedTitlesNote([...(painXp?.newlyUnlockedTitles ?? []), ...endured]);
    return {
      message: `[${stanceLabel}] ${challenge.nameVi} áp đảo. Chiến lực ${power} không qua ngưỡng ${mitigation.effectiveEnemyThreat} (quẻ +${roll}). Mệt +${failFatigue}, rút lui 1 ngày. ${woundRes.messageVi}${mitigationNote}${daoNote}${autoSkillNote}${skillExtraNote}${beastNote}${titleNote}`,
      daysAdvanced: 1,
      clash,
    };
  }
  const repeat = (state.arena.clearedIds ?? []).map(Number).includes(challenge.id);
  const factor = repeat ? 0.5 : 1;
  const c = ensureCultivationState(state);
  const isSword = c.daoPath === 'sword';
  const boardBonuses = computeHeavenlyBoardBonuses(state);
  const delveMult = 1 + ((computeSocketBonuses(state).delveBonusPct || 0) + (boardBonuses.gateRewardPct || 0)) / 100;
  const cash = Math.max(1, Math.round(challenge.rewardCash * factor * (daoEffect?.extraCashMult ?? 1) * delveMult));
  const exp = Math.max(1, Math.round(challenge.rewardExp * factor * (isSword ? 1.15 : 1) * delveMult));
  const fame = Math.max(1, Math.round(challenge.rewardFame * factor));
  const qi = Math.max(1, Math.round(challenge.rewardQi * factor));
  earnLinhThach(state, cash, 'arena.prize', `Thưởng trừ ${challenge.nameVi}`);
  addProgress(state, exp, qi);
  recordDefeatedBossSoul(state, {
    sourceKey: `arena:${challenge.id}`,
    nameVi: challenge.nameVi,
    rank: challenge.id >= 5 ? 'A' : challenge.id >= 3 ? 'B' : 'D',
    basePower: threat,
  });
  let swordNote = '';
  if (isSword) {
    c.foundation = Math.min(100, (c.foundation ?? 80) + 5);
    c.daoInsights = Math.min(99, (c.daoInsights ?? 0) + 1);
    c.heartDemon = Math.max(0, (c.heartDemon ?? 0) - 6);
    swordNote = ' (Kiếm Tu: +5 căn cơ, +1 ngộ đạo, -6 tâm ma)';
  }
  const title = addFame(state, fame);
  let destinyNote = '';
  if (!repeat) {
    state.arena.clearedIds.push(challenge.id);
    if (challenge.id === 3 || challenge.id === 6) {
      state.player.destinyPoints = Math.trunc((state.player?.destinyPoints ?? 0) + 1);
      destinyNote = ' (+1 điểm mệnh!)';
    }
  }
  state.arena.wins = Math.trunc((state.arena.wins ?? 0) + 1);
  let winFatigue = stance === 'fierce' ? (isSword ? 10 : 14) : 8;
  if (!daoEffect && c.daoPath === 'body') winFatigue = Math.max(2, Math.round(winFatigue * 0.65));
  winFatigue = scaleDaoCombatFatigue(winFatigue, daoEffect, true);
  addFatigue(state, winFatigue);
  spendStamina(state, 6);
  if (!repeat) chronicleNow(state, `arena:${challenge.id}`, 'Trừ yêu', `${challenge.nameVi} gục dưới thế ${stanceLabel}. ${challenge.loreVi}`);
  const underdogTitles = preFightBase < threat ? recordTitleProgress(state, 'underdogWins', 1) : [];
  awardBeastBattleXp(state, { won: true });
  const winTitleNote = formatUnlockedTitlesNote([...underdogTitles, ...evaluateAndUnlockTitles(state)]);
  return {
    message: `[${stanceLabel}] Hạ ${challenge.nameVi}! Chiến lực ${power}/${mitigation.effectiveEnemyThreat} (quẻ +${roll}). +${linhThach(cash)}, +${exp} tu vi, +${qi} linh khí, +${fame} danh${destinyNote}${swordNote}.${mitigationNote}${daoNote}${autoSkillNote}${skillExtraNote}${beastNote}${winTitleNote} Danh hiệu: ${title.titleVi}.`,
    daysAdvanced: 1,
    clash,
  };
}

