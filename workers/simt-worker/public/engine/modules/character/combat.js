/** Gear breakdown, combat power calculation, Dao combat techniques, arena screen, and fights. */
import { formatInt } from '@kzxl/zerojs/text';
import { createRng } from '../../core/rng.js';
import { formatDateShort, fromDayIndex, getSeason, getSolarTerm } from '../../core/clock.js';
import { buildFinancialReport, chargeLiquid, payLiquid, recentEntries } from '../../core/ledger.js';
import { SimError, ensureCultivationState, ensureGuildAndFavorState, ensureWorldSimState, getPlayerHp, setPlayerHp, syncSubStage } from '../../core/state.js';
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
  buildFoeSight,
  recordSkillUse,
  resolveCombatMitigation,
  selectCombatSkill,
} from '../combat-skills.js';
import { constitutionEffects, constitutionExpMult, ensurePlayerConstitution, scaleFatigueGain } from '../constitutions.js';
import { hasSwiftMount, wornGear } from '../equipment.js';
import { wornTreasures } from '../treasures.js';
import { computeSocketBonuses } from '../talisman-socketing.js';
import { computeCompanionAssistBonuses } from '../companion/sanctuary.js';
import { partyPower, riskCompanion, sharePartyLoot } from '../party.js';
import { computeArtifactBonuses } from '../artifact-abode-wards.js';
import { computePuppetCombatBonus, computeWoundPenalties, inflictDaoWound, recordDefeatedBossSoul, renderPuppetsSection } from '../soul-puppets-wounds.js';
import { computeHeavenlyBoardBonuses } from '../heavenly-board.js';
import { computeMethodBonuses } from '../cultivation-methods.js';
import { WORKSHOP_CAPS, computeWorkshopArtifactBonuses } from '../crafting-workshop.js';
import { computeFlameCombatBonus } from '../flame-tribulation.js';
import { computeWorkshopEvolutionBonuses, recordGearCombatUse } from '../workshop-evolution.js';
import { computeProvenanceBonuses } from '../gear-provenance.js';
import { recordGearDeed } from '../gear-memory.js';
import { displayName as weaponDisplayName } from '../weapon-chronicle.js';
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
import { appraisalProgress } from '../appraisal.js';
import { computeQiCircuitBonuses } from '../qi-circuit.js';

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
  const worn = wornGear(state);
  const carried = [...worn, ...wornTreasures(state)];
  const wears = (slotKey) => worn.some((piece) => piece.slot === slotKey);
  const gear = {
    hasSword: wears('sword'),
    hasArmor: wears('armor'),
    hasWarhorse: hasSwiftMount(state),
    combatBonus: carried.reduce((sum, piece) => sum + (piece.combat ?? 0), 0),
    activeNames: carried.map((piece) => `${findItem(piece.itemId)?.nameVi ?? piece.label} (${piece.effect})`),
  };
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

/** `withParty` adds companions: for fights in the field. Duels, tournaments and the like are fought alone. */
export function computeCombatBreakdown(state, { withParty = false } = {}) {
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
  const companionAssistPct = computeCompanionAssistBonuses(state).combatPct || 0;
  const companionBonus = companionAssistPct > 0 ? Math.max(1, Math.round(rawTotal * companionAssistPct / 100)) : 0;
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
  // Renowned / master-sealed worn pieces (Thần Binh Phổ). Read-only: absent provenance gives zero.
  const provenanceBonus = computeProvenanceBonuses(state).combat || 0;
  const comboBonus = computeEquippedSkillCombos(state).combatBonus || 0;
  const tb = computeTitleBonuses(state);
  const resBonuses = computeResistanceBonuses(state);
  const beastInfo = readBeastCombatBonus(state, tb.petPowerPct);
  const beastBonus = beastInfo.combatBonus || 0;
  const titleBonus = tb.combatBonus || 0;
  // Chu Thiên Khí Đồ: zero for saves without a configured circuit.
  const qiCircuitBonus = computeQiCircuitBonuses(state).combatBonus || 0;
  const woundInfo = computeWoundPenalties(state, {
    mitigationPct: (boardBonuses.woundMitigationPct || 0) + (resBonuses.woundMitigationPct || 0) + (tb.woundMitigationPct || 0),
  });
  // Flaw affixes may push the workshop line negative; the player's own total never drops below 1.
  const preWoundTotal = Math.max(1, rawTotal + swordBonus + bodyBonus + constitutionBonus + puppetBonus + boardBonus + methodBonus + workshopBonus + provenanceBonus + comboBonus + beastBonus + titleBonus + qiCircuitBonus + companionBonus);
  const partyBonus = withParty ? partyPower(state) : 0;
  const total = partyBonus + (woundInfo.combatPenaltyPct > 0
    ? Math.max(1, Math.round(preWoundTotal * (1 - woundInfo.combatPenaltyPct / 100)))
    : preWoundTotal);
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
    provenanceBonus,
    comboBonus,
    beastBonus,
    beastDuoSynergy: beastInfo.duoSynergy || 0,
    beastDeployedCount: beastInfo.deployedCount || 0,
    titleBonus,
    qiCircuitBonus,
    companionBonus,
    partyBonus,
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
      setPlayerHp(state, Math.trunc(getPlayerHp(state) + 8));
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


// Every additive part of computeCombatBreakdown (workshopEvoBonus is already inside workshopBonus).
const BREAKDOWN_PARTS_VI = [
  ['war', 'Võ'], ['realmBonus', 'Cảnh'], ['retainerBonus', 'Môn đồ'], ['skillBonus', 'Kỹ'], ['gearBonus', 'Pháp bảo'],
  ['swordBonus', 'Kiếm đạo'], ['bodyBonus', 'Thể đạo'], ['constitutionBonus', 'Thể chất'], ['puppetBonus', 'Khôi lỗi'],
  ['boardBonus', 'Thiên bảng'], ['methodBonus', 'Công pháp'], ['workshopBonus', 'Xưởng'], ['provenanceBonus', 'Thần binh'], ['comboBonus', 'Tổ hợp chiêu'],
  ['beastBonus', 'Linh thú'], ['titleBonus', 'Danh hiệu'], ['companionBonus', 'Đạo lữ'], ['partyBonus', 'Đồng hành'],
];

/** "Chiến lực N = Võ a + Cảnh b - ..." listing every non-zero part, so the line adds up. */
function formatCombatBreakdownVi(b) {
  const parts = BREAKDOWN_PARTS_VI.map(([key, label]) => [label, Math.trunc(Number(b[key]) || 0)]).filter(([, value]) => value !== 0);
  const sum = parts.reduce((acc, [, value]) => acc + value, 0);
  const text = parts.map(([label, value], index) => `${index === 0 ? (value < 0 ? '-' : '') : value < 0 ? ' - ' : ' + '}${label} ${Math.abs(value)}`).join('');
  const woundCut = sum - b.total;
  const wound = woundCut > 0 ? ` - Thương ${woundCut} (${b.woundPenaltyPct}%)` : '';
  return `Chiến lực ${b.total} = ${text || '0'}${wound}`;
}

export function renderArenaScreen(state) {
  state = structuredClone(state);
  const b = computeCombatBreakdown(state, { withParty: true });
  const power = b.total;
  const arena = state.arena ?? {};
  const cleared = new Set((arena.clearedIds ?? []).map((id) => Number(id)));
  const cooldowns = arena.challengeCooldowns ?? {};
  const today = state.clock?.dayIndex ?? 0;
  const technique = daoCombatTechnique(state);
  const rows = ARENA_CHALLENGES.map((challenge) => {
    const done = cleared.has(challenge.id);
    const cdEnd = Number(cooldowns[challenge.id] ?? cooldowns[String(challenge.id)] ?? -999);
    const cdLeft = Math.max(0, cdEnd - today);
    const enemyDef = buildEnemyDefenseProfile({ danger: challenge.dangerLevel, element: challenge.element || 'thổ', isBoss: true });
    const odds = foeOdds(state, challenge);
    const bestPct = Math.max(...Object.values(odds).filter((n) => n != null));
    const fit = bestPct < 20 ? { text: 'Quá sức', tone: 'danger' } : bestPct < 60 ? { text: 'Hiểm', tone: 'warn' } : { text: 'Vừa sức', tone: 'good' };
    const away = Number(state.player?.currentCityId) !== Number(challenge.cityId);
    const cityName = findCity(challenge.cityId)?.nameVi ?? `thành ${challenge.cityId}`;
    const commands = cdLeft > 0 || away ? [] : stanceCommands(state, `fight:${challenge.id}`, odds);
    const oddsLine = `Vững ${odds.steady}% · Cường Công ${odds.fierce}% · Ngự Khí ${odds.qi == null ? '(thiếu khí)' : `${odds.qi}%`}${odds.path == null ? '' : ` · ${technique?.nameVi} ${odds.path}%`}`;
    return { ...row([
      challenge.nameVi,
      challenge.realmVi,
      String(challenge.dangerLevel),
      away ? cityName : `${cityName} (tại đây)`,
      cdLeft > 0 ? `Hồi ${cdLeft} ngày` : done ? 'Đã trừ, thưởng nửa' : 'Còn động',
    ], commands, {
      title: challenge.nameVi,
      art: challenge.code,
      rarityHint: challenge.dangerLevel >= 5 ? 'legendary' : challenge.dangerLevel >= 3 ? 'epic' : 'rare',
      isMuted: cdLeft > 0,
      details: [
        detail('Tích', challenge.loreVi),
        detail('Yêu vật', buildFoeSight({
          enemies: [{ nameVi: challenge.nameVi, isBoss: true }],
          defense: enemyDef,
          threat: threatOf(challenge),
          appraisalLevel: appraisalProgress(state).level,
          estimatePower: power,
          eyeOpened: computeTitleBonuses(state).appraisalCutPct > 0,
          titleVi: challenge.nameVi,
        }).lines.join(' · ')),
        detail('Tỷ lệ thắng', oddsLine),
        detail('Thưởng', `${linhThach(challenge.rewardCash)} · ${challenge.rewardExp} tu vi · ${challenge.rewardFame} danh · ${challenge.rewardQi} linh khí`),
        detail('Chiến thuật', technique
          ? `Vững (giảm mệt thua) · Cường Công (+10 lực, +6 mệt) · Ngự Khí (20 linh khí đổi bạo phát lực) · ${technique.nameVi} (${technique.costVi})`
          : 'Vững (giảm mệt thua) · Cường Công (+10 lực, +6 mệt) · Ngự Khí (20 linh khí đổi bạo phát lực)'),
        detail('Trở lại', cdLeft > 0 ? `Còn ${cdLeft} ngày` : 'Sẵn sàng'),
      ],
    }),
      focusCityId: away ? challenge.cityId : undefined,
      flag: cdLeft > 0 ? null : { text: `${fit.text} · thắng ~${bestPct}%`, tone: fit.tone },
    };
  });
  return screenDto({
    screenId: 'military.arena',
    title: 'Trừ Yêu',
    statusLine: `Chiến lực ${b.total}`,
    statusTip: [formatCombatBreakdownVi(b)],
    recommendation: 'Lệnh truy nã đổi theo ngày, yêu vương thì mỗi con giữ một thành. Hạ Giang Hồ Giao Yêu và La Sát Vạn Yêu Chủ lần đầu được +1 điểm mệnh.',
    adviceNotes: [formatCombatBreakdownVi(b)],
    metrics: [
      { ...metric('Chiến lực nền', power, '', power >= 50 ? 'Positive' : 'Warning'), tip: [`Võ ${b.war} · Cảnh ${b.realmBonus} · Đồ ${b.gearBonus}${b.partyBonus > 0 ? ` · Đồng hành ${b.partyBonus}` : ''}`] },
      { ...metric('Môn đồ & Kỹ', `+${b.retainerBonus + b.skillBonus}`, '', 'Positive'), tip: [`Môn đồ +${b.retainerBonus} · Kỹ +${b.skillBonus}`] },
      metric('Trận thắng', arena.wins ?? 0, `${(arena.clearedIds ?? []).length}/${ARENA_CHALLENGES.length} yêu đã trừ`, 'Positive'),
      metric('Linh khí', `${state.cultivation?.spiritQi ?? 0}`, 'Ngự Khí Trảm cần 20 khí', (state.cultivation?.spiritQi ?? 0) >= 20 ? 'Positive' : 'Neutral'),
    ],
    sections: [
      { ...section('Yêu Vương các phương', ['Yêu', 'Cảnh', 'Hiểm', 'Trấn tại', 'Sổ'], rows), viewMode: 'BountyBoard' },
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

function stanceLabel(state, stance) {
  if (stance === 'fierce') return 'Cường Công';
  if (stance === 'qi') return 'Ngự Khí Trảm';
  if (stance === 'path') return daoCombatTechnique(state)?.nameVi ?? 'Tuyệt kỹ đạo lộ';
  return 'Vững';
}

const FIGHT_STANCES = ['steady', 'fierce', 'qi', 'path'];
const QI_STANCE_COST = 20;

/** Highest fate roll of a fight: grows with base power so close fights stay uncertain. */
export function fightRollMax(basePowerTotal) {
  return Math.max(15, Math.round((Number(basePowerTotal) || 0) * 0.25));
}

/**
 * Everything a fight computes before its single roll. Applies the Dao technique cost when the
 * stance is 'path' (mutates state); never touches the RNG.
 */
function prepareFoeFight(state, foe, stance) {
  const tier = state.cultivation?.realmTier ?? 0;
  const stanceBonus = stance === 'fierce' ? 10 : stance === 'qi' ? 18 + tier * 4 : 0;
  const daoEffect = stance === 'path' ? applyDaoCombatTechnique(state) : null;
  const gear = computeActiveGear(state);
  const autoSkill = selectCombatSkill(state, {
    contextKey: foe.contextKey ?? `arena:${foe.code ?? foe.id}`,
    floor: 1,
    preferredDaoTech: daoEffect ?? (stance === 'path' ? daoCombatTechnique(state) : null),
    allowAuto: true,
  });
  const autoSkillBonus = autoSkill?.source === 'equipped_skill' ? (autoSkill.powerBonus ?? 0) : 0;
  const tb = computeTitleBonuses(state);
  const resBonuses = computeResistanceBonuses(state);
  const preFight = computeCombatBreakdown(state, { withParty: true });
  const rawThreat = Math.max(1, threatOf(foe) + (daoEffect?.threatDelta ?? 0));
  const enemyElement = foe.element || 'thổ';
  const beastSupport = computeBeastTacticalSupport(state, { skillElement: autoSkill?.element ?? null, targetElement: enemyElement, baseThreshold: rawThreat });
  const beastCut = resolveBeastThreatCut(beastSupport, rawThreat, { isBoss: true });
  beastSupport.cutAmount = beastCut;
  // Wild flame (Dị Hỏa) only empowers fire-element clashes; read-only when no flame was ever tamed.
  const flameBonus = state.player?.flameTrib ? (computeFlameCombatBonus(state, autoSkill?.element ?? null).combatBonus || 0) : 0;
  const powerBeforeRoll = preFight.total + stanceBonus + (daoEffect?.powerDelta ?? 0) + autoSkillBonus + (beastSupport.synergyPower || 0) + flameBonus;
  const threat = Math.max(1, rawThreat - beastCut);
  const elemental = autoSkill?.element
    ? computeElementalMatchup(autoSkill.element, enemyElement, autoSkill.mastery?.rank ?? 1, buildMatchupOptions(autoSkill))
    : null;
  const enemyDefense = buildEnemyDefenseProfile({ danger: foe.dangerLevel, element: enemyElement, isBoss: true });
  const playerDefense = buildPlayerDefenseProfile(state, {
    targetElement: enemyElement,
    autoSkill,
    elemental,
    flameBonus,
    beastSupport,
    gear,
    armorGrade: state?.player?.artifacts?.grades?.armor ?? 0,
    isBoss: true,
    primaryMethodElement: computeMethodBonuses(state).primaryDef?.element ?? null,
  });
  return {
    daoEffect, gear, autoSkill, autoSkillBonus, tb, resBonuses, preFight, rawThreat, threat,
    beastSupport, beastCut, flameBonus, elemental, enemyDefense, playerDefense, powerBeforeRoll,
    maxRoll: fightRollMax(preFight.total),
  };
}

/** Pure: the outcome of one roll of a prepared fight. Shared by fightFoe and foeOdds. */
function resolvePreparedRoll(prep, roll) {
  const power = prep.powerBeforeRoll + roll;
  const mitigation = resolveCombatMitigation({
    rawPlayerPower: power,
    rawEnemyThreat: prep.threat,
    enemyDefense: prep.enemyDefense,
    playerDefense: prep.playerDefense,
    skillElement: prep.autoSkill?.element ?? null,
    secondaryElement: prep.autoSkill?.secondaryElement ?? null,
  });
  return { won: mitigation.win, power, mitigation };
}

function stanceUnavailable(state, stance) {
  if (stance === 'qi') return (state.cultivation?.spiritQi ?? 0) < QI_STANCE_COST;
  if (stance === 'path') return !daoCombatTechnique(state);
  return false;
}

/**
 * Exact win chance (0..100) per stance: the share of all rolls that win, computed through the
 * same preparation and resolution as fightFoe. null when the stance cannot be used now.
 * Works on clones only, so the caller's state is never touched.
 */
export function foeOdds(state, foe) {
  const odds = {};
  let shared = null;
  // Order matters: steady and fierce leave the clone as a real fight would before its roll, qi then
  // pays its cost on the same clone, and path (whose technique spends items) gets a fresh one.
  for (const stance of FIGHT_STANCES) {
    if (stanceUnavailable(state, stance)) {
      odds[stance] = null;
      continue;
    }
    const trial = stance === 'path' || !shared ? structuredClone(state) : shared;
    if (stance !== 'path') shared = trial;
    ensureCharacter(trial);
    if (stance === 'qi') trial.cultivation.spiritQi -= QI_STANCE_COST;
    const prep = prepareFoeFight(trial, foe, stance);
    let wins = 0;
    for (let roll = 0; roll <= prep.maxRoll; roll += 1) {
      if (resolvePreparedRoll(prep, roll).won) wins += 1;
    }
    odds[stance] = Math.round((wins * 100) / (prep.maxRoll + 1));
  }
  return odds;
}

const STANCE_COMMAND_DEFS = {
  steady: { label: 'Trảm (Vững)', cost: '1 ngày' },
  fierce: { label: 'Cường Công (+10)', cost: '+6 mệt' },
  qi: { label: 'Ngự Khí Trảm', cost: `${QI_STANCE_COST} khí` },
};

/** Command DTOs of one foe row: `${prefix}:steady|fierce|qi|path`; quick = best affordable stance. */
export function stanceCommands(state, prefix, odds) {
  const technique = daoCombatTechnique(state);
  const keys = technique ? FIGHT_STANCES : FIGHT_STANCES.filter((key) => key !== 'path');
  const usable = keys.filter((key) => odds?.[key] != null);
  const best = usable.reduce((top, key) => (odds[key] > odds[top] ? key : top), usable[0] ?? 'steady');
  const bestKind = (odds?.[best] ?? 0) < 20 ? 'Secondary' : 'Primary';
  return keys.map((key) => {
    const def = key === 'path' ? { label: technique.nameVi, cost: technique.costVi } : STANCE_COMMAND_DEFS[key];
    const kind = key === best ? bestKind : key === 'fierce' ? 'Danger' : 'Secondary';
    return { ...command(`${prefix}:${key}`, def.label, kind, def.cost), isQuick: key === best };
  });
}

// recommendedWar of an earth-element foe at dangerLevel realmTier+1 that gives a character at that
// realm, with starting attributes and no gear, about even odds with the steady stance.
// Enemy armor grows much faster than raw threat (see skills/mitigation.js), so from danger 4 on the
// armor cap decides the fight and the threshold dips before it rises again; it is not monotonic.
const WAR_FOR_TIER = [54, 47, 29, 25, 27, 30];

export function warForTier(realmTier) {
  const tier = Math.max(0, Math.min(WAR_FOR_TIER.length - 1, Math.trunc(Number(realmTier) || 0)));
  return WAR_FOR_TIER[tier];
}

/**
 * Fight one foe: exertion checks, stance costs, the roll, mitigation, clash, and everything the
 * fight costs or teaches. Pays no rewards, sets no cooldowns, writes no clearedIds.
 * foe = { code, nameVi, dangerLevel, element, recommendedWar, glyph?, contextKey?, isMajor? }.
 */
export function fightFoe(state, foe, stance = 'steady') {
  ensureCharacter(state);
  stance = FIGHT_STANCES.includes(stance) ? stance : 'steady';
  assertCanExert(state);
  if (getPlayerHp(state) < 12) throw new SimError('character.exhausted', 'Thể lực không đủ để rút kiếm.');
  if (stance === 'qi') {
    const curQi = state.cultivation?.spiritQi ?? 0;
    if (curQi < QI_STANCE_COST) throw new SimError('arena.insufficient_qi', `Ngự Khí Trảm cần ${QI_STANCE_COST} linh khí (hiện có ${curQi}).`);
    state.cultivation.spiritQi = curQi - QI_STANCE_COST;
  }
  if (stance === 'path' && !daoCombatTechnique(state)) throw new SimError('dao.no_path', 'Chưa định đạo nên chưa dùng được tuyệt kỹ đạo lộ.');
  const label = stanceLabel(state, stance);
  const prep = prepareFoeFight(state, foe, stance);
  const roll = rollInt(state, 0, prep.maxRoll);
  const { won, power, mitigation } = resolvePreparedRoll(prep, roll);
  const { daoEffect, gear, autoSkill, autoSkillBonus, tb, resBonuses, preFight, rawThreat, beastSupport, beastCut, flameBonus, elemental } = prep;
  recordGearCombatUse(state, 1);
  const heartDemonGain = applyFightHeartDemon(state, tb);
  const beastNote = (preFight.beastDuoSynergy > 0 ? ` · ${SONG_THU_LABEL_VI} (+${preFight.beastDuoSynergy} lực)` : '')
    + (beastSupport.synergyPower > 0 ? ` · Linh thú cộng hưởng +${beastSupport.synergyPower} lực` : '')
    + (beastCut > 0 ? ` · Linh thú kiềm chế -${beastCut} ngưỡng` : '')
    + (heartDemonGain > 0 ? ` · Sát nghiệp +${heartDemonGain} tâm ma` : '');
  const daoNote = formatDaoCombatNote(daoEffect);
  const supportResult = autoSkill?.source === 'equipped_skill' ? applySupportSkillEffect(state, autoSkill) : null;
  const masteryUpdate = autoSkill?.source === 'equipped_skill' ? recordSkillUse(state, autoSkill.code, won ? 10 : 6) : null;
  const skillExtraNote = (supportResult?.summaryVi ? ` · Hộ thể: ${supportResult.summaryVi}` : '')
    + (masteryUpdate?.reachedBottleneck ? ` · ${autoSkill.nameVi} chạm bình cảnh` : '')
    + ((masteryUpdate?.insightGained?.length) ? ` · Cảm ngộ ${masteryUpdate.insightGained.map((s) => s.nameVi).join(', ')}` : '');
  const clash = buildCombatClash(state, { kind: 'arena', action: stance,
    isSkillAction: stance === 'qi' || stance === 'path', floor: 1, titleVi: foe.nameVi,
    stanceLabelVi: label, enemyName: foe.nameVi, enemyGlyph: foe.glyph ?? arenaEnemyGlyph(foe),
    enemies: [{ id: 'e0', code: foe.code, art: foe.art || foe.code, nameVi: foe.nameVi, glyph: foe.glyph ?? arenaEnemyGlyph(foe), isBoss: true }],
    playerPower: power, enemyPower: mitigation.effectiveEnemyThreat, baseEnemyPower: rawThreat,
    win: won, daoEffect, autoSkill, elemental, supportResult, masteryUpdate, beastSupport, mitigation });
  let fatigue;
  let woundNote = '';
  let titleNote = '';
  if (!won) {
    fatigue = stance === 'fierce' ? 22 : stance === 'qi' ? 16 : 12;
    if (gear.hasArmor) fatigue = Math.max(4, Math.round(fatigue * 0.7));
    if (!daoEffect && state.cultivation?.daoPath === 'body') fatigue = Math.max(3, Math.round(fatigue * 0.65));
    fatigue = scaleDaoCombatFatigue(fatigue, daoEffect, false);
    fatigue = applyLoseFatigueCut(fatigue, autoSkill);
    if (resBonuses.defeatFatigueCut > 0) fatigue = Math.max(1, fatigue - resBonuses.defeatFatigueCut);
    addFatigue(state, fatigue); spendStamina(state, 18); addStress(state, 12);
    const wound = resolveDefeatWound(state, foe.isMajor ? 'major' : 'minor', `thất bại trước ${foe.nameVi}`);
    woundNote = wound.messageVi;
    const painXp = recordResistanceXp(state, 'pain', 10);
    const endured = wound.wounded ? recordTitleProgress(state, 'woundsEndured', 1) : [];
    awardBeastBattleXp(state, { won: false });
    titleNote = riskCompanion(state, findCity(state.player.currentCityId).nameVi) + formatUnlockedTitlesNote([...(painXp?.newlyUnlockedTitles ?? []), ...endured]);
  } else {
    if (!state.arena) state.arena = { wins: 0, clearedIds: [], challengeCooldowns: {} };
    state.arena.wins = Math.trunc((state.arena.wins ?? 0) + 1);
    fatigue = stance === 'fierce' ? (state.cultivation?.daoPath === 'sword' ? 10 : 14) : 8;
    if (!daoEffect && state.cultivation?.daoPath === 'body') fatigue = Math.max(2, Math.round(fatigue * 0.65));
    fatigue = scaleDaoCombatFatigue(fatigue, daoEffect, true);
    addFatigue(state, fatigue); spendStamina(state, 6);
    const underdog = preFight.total < prep.threat ? recordTitleProgress(state, 'underdogWins', 1) : [];
    awardBeastBattleXp(state, { won: true });
    titleNote = formatUnlockedTitlesNote([...underdog, ...evaluateAndUnlockTitles(state)])
      + recordVictoryDeed(state, foe, { margin: mitigation.effectivePlayerDamage - mitigation.effectiveEnemyThreat });
  }
  const head = won ? `[${label}] Hạ ${foe.nameVi}!` : `[${label}] ${foe.nameVi} áp đảo.`;
  const summaryVi = won
    ? `${head} Khí huyết ${getPlayerHp(state)}/${state.player.maxHp ?? state.player.maxStamina}.`
    : `${head} Mệt +${fatigue}, rút lui 1 ngày. ${woundNote}`;
  return { won, stance, stanceLabelVi: label, roll, power, threat: mitigation.effectiveEnemyThreat, clash,
    extraCashMult: daoEffect?.extraCashMult ?? 1,
    noteVi: `${daoNote}${skillExtraNote}${beastNote}${titleNote}`,
    summaryVi };
}

/** Elite, boss, named-hero and arena-champion foes weigh more in a weapon's renown. */
function isEliteFoe(foe) {
  return Boolean(foe?.isMajor || foe?.isBoss || foe?.isElite || foe?.isHero || foe?.isChampion);
}

/** Victory margin below which a win counts as narrow (Hộ Chủ). */
const NEAR_DEATH_MARGIN = 15;
/** Remaining HP share at or below which a win counts as near death (Hộ Chủ). */
const NEAR_DEATH_HP_RATIO = 0.25;

/** A win with a narrow margin or with HP at or below a quarter of max HP. */
function isNearDeathWin(state, margin) {
  const player = state.player ?? {};
  const maxHp = Number(player.maxHp ?? player.maxStamina);
  const lowHp = Number.isFinite(maxHp) && maxHp > 0 && getPlayerHp(state) <= maxHp * NEAR_DEATH_HP_RATIO;
  const narrow = margin != null && Number.isFinite(Number(margin)) && Number(margin) < NEAR_DEATH_MARGIN;
  return lowHp || narrow;
}

/**
 * A confirmed victory is written into the worn weapon's provenance (armor when no weapon is worn).
 * Only called on a win: defeats and retreats never count kills.
 * A boss foe records `boss_kill` (Diệt Vương); a narrow or low-HP win records `near_death` (Hộ Chủ).
 * `options.margin` is the fight's power minus effective threat; `options.nearDeath` overrides the check.
 */
export function recordVictoryDeed(state, foe, options = {}) {
  const eq = state.player?.equipment ?? {};
  const slotKey = eq.sword != null ? 'sword' : eq.armor != null ? 'armor' : null;
  if (!slotKey) return '';
  const elite = isEliteFoe(foe);
  const isBoss = Boolean(foe?.isBoss);
  const nearDeath = typeof options?.nearDeath === 'boolean' ? options.nearDeath : isNearDeathWin(state, options?.margin);
  const name = foe?.nameVi ?? 'đối thủ';
  const { record, crossedTier } = recordGearDeed(state, slotKey, {
    kind: elite ? 'elite_kill' : 'kill',
    ...(isBoss ? { type: 'boss_kill', isBoss: true } : {}),
    ...(nearDeath ? { nearDeath: true } : {}),
    summary: elite ? `Trảm cường địch ${name}` : `Hạ ${name}`,
    killDelta: 1,
    battleDelta: 1,
    fameDelta: elite ? 15 : 4,
    opponentName: elite ? name : null,
  });
  if (!record) return '';
  const baseName = findItem(record.itemId)?.nameVi ?? 'Pháp khí';
  const grade = Number(state.player?.artifacts?.grades?.[slotKey]) || 0;
  const itemName = slotKey === 'sword'
    ? weaponDisplayName(record, grade, baseName)
    : (record.customName ? `「${record.customName}」` : baseName);
  return crossedTier ? ` · ${itemName} vang danh Thần Binh Phổ (danh vọng khí ${record.fameScore})` : '';
}

export function fightChallenge(state, rawArg) {
  const [challengeId, rawStance] = String(rawArg ?? '').split(':');
  const stance = ['fierce', 'qi', 'path'].includes(rawStance) ? rawStance : 'steady';
  const challenge = findChallenge(challengeId);
  if (!challenge) throw new SimError('arena.unknown', 'Yêu đài không có trận này.');
  ensureCharacter(state);
  assertCanExert(state);
  if (Number(state.player.currentCityId) !== Number(challenge.cityId)) {
    const cityName = findCity(challenge.cityId)?.nameVi ?? `thành ${challenge.cityId}`;
    throw new SimError('arena.away', `${challenge.nameVi} trấn ở ${cityName}. Hãy tới đó trước.`);
  }
  const today = state.clock.dayIndex ?? 0;
  const cdEnd = Number(state.arena.challengeCooldowns?.[challenge.id] ?? -999);
  if (cdEnd > today) throw new SimError('arena.cooldown', `${challenge.nameVi} đang hồi phục sát khí (còn ${cdEnd - today} ngày). Hãy chọn yêu đài khác.`);
  const out = fightFoe(state, { ...challenge, contextKey: `arena:${challenge.id}`, isMajor: challenge.id >= 4 }, stance);
  if (!state.arena.challengeCooldowns) state.arena.challengeCooldowns = {};
  state.arena.lastChallengeDay = today;
  state.arena.challengeCooldowns[challenge.id] = today + (out.won ? 60 : 3);
  if (!out.won) return { message: `${out.summaryVi}${out.noteVi}`, daysAdvanced: 1, clash: out.clash };
  const repeat = (state.arena.clearedIds ?? []).map(Number).includes(challenge.id);
  const factor = repeat ? 0.5 : 1;
  const c = ensureCultivationState(state);
  const isSword = c.daoPath === 'sword';
  const boardBonuses = computeHeavenlyBoardBonuses(state);
  const delveMult = 1 + ((computeSocketBonuses(state).delveBonusPct || 0) + (boardBonuses.gateRewardPct || 0)) / 100;
  const prize = sharePartyLoot(state, Math.max(1, Math.round(challenge.rewardCash * factor * out.extraCashMult * delveMult)));
  const { cash } = prize;
  const exp = Math.max(1, Math.round(challenge.rewardExp * factor * (isSword ? 1.15 : 1) * delveMult));
  const fame = Math.max(1, Math.round(challenge.rewardFame * factor));
  const qi = Math.max(1, Math.round(challenge.rewardQi * factor));
  earnLinhThach(state, cash, 'arena.prize', `Thưởng trừ ${challenge.nameVi}`);
  addProgress(state, exp, qi);
  recordDefeatedBossSoul(state, { sourceKey: `arena:${challenge.id}`, nameVi: challenge.nameVi,
    rank: challenge.id >= 5 ? 'A' : challenge.id >= 3 ? 'B' : 'D', basePower: out.threat });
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
    chronicleNow(state, `arena:${challenge.id}`, 'Trừ yêu', `${challenge.nameVi} gục dưới thế ${out.stanceLabelVi}. ${challenge.loreVi}`);
  }
  return { message: `${out.summaryVi} +${linhThach(cash)}, +${exp} tu vi, +${qi} linh khí, +${fame} danh${destinyNote}${swordNote}.${prize.noteVi}${out.noteVi} Danh hiệu: ${title.titleVi}.`, daysAdvanced: 1, clash: out.clash };
}

