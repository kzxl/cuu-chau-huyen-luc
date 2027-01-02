/** Package C: Cave Abode, Guild Commissions & 3-Round Alchemy/Martial Grand Tournament. */
import { addBagItem as addBagItemCore, bagQty } from '../core/inventory-bag.js';
import { applyDailyGainCap, clampAffinity } from '../core/anti-spam.js';
import { addCultivationExp, realmTierOf } from '../core/player-stats.js';
import { rollInt } from '../core/rng-roll.js';
import { formatDateShort } from '../core/clock.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import {
  SimError,
  ensureAbodeAndEventsState,
  ensureCultivationState,
  ensureGuildAndFavorState,
  ensureInteractiveState,
  ensureWorldSimState,
  syncSubStage
} from '../core/state.js';
import { CULTIVATION_TIERS, MYSTIC_REALMS, findCity } from '../core/world-data.js';
import { logChronicle } from '../core/state-utils.js';
import { getActiveFormationBonuses } from './formations.js';
import { HERO_NPCS } from './character-data.js';
import { findItem } from './economy-data.js';
import { awardGuildXp, findGuild, getGuildRank } from './guilds.js';
import { pushSessionBeat } from './event-beats.js';
import { computeCombatBreakdown } from './character-power.js';
import { computeCompanionAbodeAura } from './companion/sanctuary.js';
import { ensureNpcStates, getNpcDynamicState } from './world-sim.js';
import { readSpiritVein } from './spirit-vein.js';
import { getActiveAbodeWard } from './artifact-abode-wards.js';
import { computeAbodeSynergies } from './tactics-avatar-queue.js';

const ABODE_FOUND_FEE = 600;
const MAX_FACILITY_LV = 5;
const MAX_ASSIGNED_RETAINERS = 2;

const FACILITY_META = {
  spiritArray: { nameVi: 'Tụ Linh Trận', matId: 13, descVi: '+8 Tu Vi & +4 linh khí/ngày/tầng · +4 Đạo tâm độ kiếp/tầng.' },
  herbGarden: { nameVi: 'Linh Dược Viên', matId: 5, descVi: '+1 Dược Thảo mỗi 4 ngày/tầng (tích trữ chờ thu hoạch).' },
  pillRoom: { nameVi: 'Địa Hỏa Đan Phòng', matId: 13, descVi: '-6% phí luyện & +10% tỷ lệ ra thêm thành phẩm/tầng.' },
  wardArray: { nameVi: 'Hộ Sơn Đại Trận', matId: 13, descVi: '-25% xác suất bị phục kích sau Đấu Giá, +5 thủ lực/tầng và chống Yêu triều.' },
  beastPen: { nameVi: 'Linh Thú Viên', matId: 45, descVi: '+2 ô chứa Linh Thú, +6 EXP thú/ngày & tích trữ Yêu Tài mỗi 4 ngày/tầng.' }
};
const RARE_ABODE_CATALYST_ID = 36;

function facilityUpgradeCost(nextLv) {
  if (nextLv <= 3) return { fee: 200 * nextLv, matNeed: 2, catalystNeed: 0 };
  return {
    fee: (nextLv === 4 ? 350 : 500) * nextLv,
    matNeed: nextLv === 4 ? 3 : 4,
    catalystNeed: nextLv === 4 ? 1 : 2
  };
}

const COMMISSION_TEMPLATES = [
  { guildCode: 'alchemist_guild', titleVi: 'Cung cấp Linh Đan', itemId: 20, qty: 2, rewardCash: 260, rewardXp: 45, rewardFame: 15 },
  { guildCode: 'alchemist_guild', titleVi: 'Dâng Thanh Tâm Đan', itemId: 25, qty: 1, rewardCash: 290, rewardXp: 50, rewardFame: 18 },
  { guildCode: 'forger_guild', titleVi: 'Rèn Kiếm Phôi tinh luyện', itemId: 16, qty: 1, rewardCash: 310, rewardXp: 48, rewardFame: 18 },
  { guildCode: 'forger_guild', titleVi: 'Giao Hộ Mạch Phù', itemId: 28, qty: 1, rewardCash: 280, rewardXp: 45, rewardFame: 15 },
  { guildCode: 'gatherer_guild', titleVi: 'Thu mua Dược Thảo', itemId: 5, qty: 4, rewardCash: 220, rewardXp: 42, rewardFame: 12 },
  { guildCode: 'gatherer_guild', titleVi: 'Khai thác Linh Khoáng', itemId: 13, qty: 3, rewardCash: 240, rewardXp: 44, rewardFame: 14 },
  { guildCode: 'formation_guild', titleVi: 'Tiếp nhận Trầm Hương', itemId: 8, qty: 2, rewardCash: 270, rewardXp: 45, rewardFame: 15 },
  { guildCode: 'formation_guild', titleVi: 'Tìm Huyền Băng', itemId: 15, qty: 1, rewardCash: 320, rewardXp: 50, rewardFame: 20 },
  { guildCode: 'gatherer_guild', titleVi: 'Thu gom Yêu Bì dã ngoại', itemId: 45, qty: 4, rewardCash: 230, rewardXp: 44, rewardFame: 14 },
  { guildCode: 'forger_guild', titleVi: 'Nộp Nham Giáp Phiến', itemId: 48, qty: 2, rewardCash: 290, rewardXp: 48, rewardFame: 16 },
  { guildCode: 'alchemist_guild', titleVi: 'Tinh luyện Độc Nang', itemId: 47, qty: 2, rewardCash: 270, rewardXp: 46, rewardFame: 15 },
  { guildCode: 'formation_guild', titleVi: 'Tìm Lôi Vũ dẫn trận', itemId: 54, qty: 1, rewardCash: 340, rewardXp: 54, rewardFame: 22 }
];

const HIGH_TIER_COMMISSIONS = [
  { minRealmTier: 1, guildCode: 'alchemist_guild', titleVi: 'Dâng Trúc Cơ Đan', itemId: 12, qty: 1, rewardCash: 420, rewardXp: 65, rewardFame: 24 },
  { minRealmTier: 1, guildCode: 'forger_guild', titleVi: 'Đúc Huyền Thiết Giáp', itemId: 6, qty: 1, rewardCash: 380, rewardXp: 60, rewardFame: 22 },
  { minRealmTier: 1, guildCode: 'formation_guild', titleVi: 'Khắc Ly Hỏa Phù Ấn', itemId: 39, qty: 1, rewardCash: 360, rewardXp: 58, rewardFame: 22 },
  { minRealmTier: 1, guildCode: 'formation_guild', titleVi: 'Chế Tụ Linh Trận Phù', itemId: 43, qty: 1, rewardCash: 430, rewardXp: 66, rewardFame: 26 },
  { minRealmTier: 1, guildCode: 'gatherer_guild', titleVi: 'Nộp Hàn Băng Lân', itemId: 53, qty: 1, rewardCash: 390, rewardXp: 62, rewardFame: 24 },
  { minRealmTier: 2, guildCode: 'alchemist_guild', titleVi: 'Dâng Kết Kim Đan', itemId: 26, qty: 1, rewardCash: 680, rewardXp: 95, rewardFame: 40 },
  { minRealmTier: 2, guildCode: 'forger_guild', titleVi: 'Khắc Cửu Tiêu Lôi Phù', itemId: 40, qty: 1, rewardCash: 520, rewardXp: 78, rewardFame: 32 },
  { minRealmTier: 2, guildCode: 'gatherer_guild', titleVi: 'Hiến Vương Thú Tinh Huyết', itemId: 55, qty: 1, rewardCash: 620, rewardXp: 88, rewardFame: 36 },
  { minRealmTier: 2, guildCode: 'formation_guild', titleVi: 'Tìm Ngũ Hành Linh Châu', itemId: 44, qty: 1, rewardCash: 650, rewardXp: 90, rewardFame: 38 },
];

const MANUAL_REFRESH_COST = 30;
const MANUAL_REFRESH_COOLDOWN = 5;

const roll = (state, min, max) => rollInt(state, min, max);
const qtyAt = (state, cityId, itemId) => bagQty(state, cityId, itemId);

function addBagItem(state, cityId, itemId, delta) {
  addBagItemCore(state, cityId, itemId, delta, 'Không đủ vật phẩm trong hành trang.');
}



function refreshCommissions(state, dayIndex) {
  ensureAbodeAndEventsState(state);
  const realmTier = realmTierOf(state);
  const pool = [
    ...COMMISSION_TEMPLATES,
    ...HIGH_TIER_COMMISSIONS.filter((tpl) => realmTier >= tpl.minRealmTier),
  ];
  const keepActive = state.commissions.filter((c) => c.status === 'active' || c.status === 'avatar_running');
  const fresh = [...keepActive];
  const usedGuilds = new Set(keepActive.map((c) => c.guildCode));
  let idx = Math.abs(dayIndex) % pool.length;
  let guard = 0;
  while (fresh.length < 3 && guard < pool.length * 2) {
    const tpl = pool[idx % pool.length];
    idx += 1;
    guard += 1;
    if (usedGuilds.has(tpl.guildCode) && guard < pool.length) continue;
    usedGuilds.add(tpl.guildCode);
    fresh.push({
      id: state.nextCommissionId++,
      guildCode: tpl.guildCode,
      titleVi: tpl.titleVi,
      itemId: tpl.itemId,
      qty: tpl.qty,
      rewardCash: tpl.rewardCash,
      rewardXp: tpl.rewardXp,
      rewardFame: tpl.rewardFame,
      status: 'open'
    });
  }
  state.commissions = fresh;
  state.lastCommissionRefreshDay = dayIndex;
}

export function refreshCommissionsManual(state) {
  ensureAbodeAndEventsState(state);
  const today = state.clock?.dayIndex ?? 0;
  const last = state.lastManualCommissionRefreshDay ?? -999;
  if (today - last < MANUAL_REFRESH_COOLDOWN) {
    throw new SimError('commission.refresh_cooldown', `Chờ ${MANUAL_REFRESH_COOLDOWN - (today - last)} ngày nữa mới đổi bảng ủy thác được.`);
  }
  chargeLiquid(state, MANUAL_REFRESH_COST, 'COMMISSION.REFRESH', 'Đổi bảng ủy thác công hội', 'economy');
  refreshCommissions(state, today + 3);
  state.lastManualCommissionRefreshDay = today;
  return { ok: true, message: `Đã làm mới bảng ủy thác (-${MANUAL_REFRESH_COST} linh thạch).`, daysAdvanced: 0 };
}

export function tickTournamentDay(state) {
  ensureAbodeAndEventsState(state);
  const dayNow = state.clock?.dayIndex ?? 0;
  // Grand Tournament lifecycle
  const t = state.tournament;
  if (t.active) {
    if (dayNow > (t.endDay ?? 0)) {
      t.active = false;
      t.nextDay = dayNow + 45;
    }
  } else if (dayNow >= (t.nextDay ?? 20)) {
    const nextId = (t.id || 0) + 1;
    const kind = nextId % 2 === 1 ? 'alchemy' : 'martial';
    const cities = [1, 15, 13, 12, 9, 90, 70, 65, 76, 81, 96, 61, 108, 103, 113];
    const cityId = cities[(nextId - 1) % cities.length];
    t.active = true;
    t.id = nextId;
    t.kind = kind;
    t.cityId = cityId;
    t.startDay = dayNow;
    t.endDay = dayNow + 12;
    t.nextDay = dayNow + 45;
    t.participated = false;
    logChronicle(
      state,
      kind === 'alchemy' ? 'Đại Hội Đấu Đan khai mạc' : 'Cửu Châu Luận Kiếm khai mạc',
      `Tổ chức tại ${findCity(cityId)?.nameVi ?? ''} trong 12 ngày! Quán quân nhận 450 linh thạch, +80 EXP hội & +60 Danh.`,
      cityId
    );
  }
}

export function tickCommissionRefreshDay(state) {
  ensureAbodeAndEventsState(state);
  const dayNow = state.clock?.dayIndex ?? 0;
  if (!state.commissions.length || dayNow - (state.lastCommissionRefreshDay ?? -999) >= 15) {
    refreshCommissions(state, dayNow);
  }
}

export function tickAbodeAndEventsDays(state, days, options = {}) {
  ensureAbodeAndEventsState(state);
  const span = Math.max(0, Math.trunc(Number(days) || 0));
  const dayNow = state.clock?.dayIndex ?? 0;

  if (!options?.skipCommissions) tickCommissionRefreshDay(state);

  // Passive Cave Abode yield
  const abode = state.abode;
  if (abode.founded && span > 0) {
    const anchorsRealm = MYSTIC_REALMS.some((r) => r.anchorCitadelId === abode.cityId);
    const leyMult = anchorsRealm ? 1.25 : 1.0;
    const retainerMult = 1 + (abode.assignedRetainerIds?.length ?? 0) * 0.4;
    const ward = getActiveAbodeWard(state);
    const synergies = computeAbodeSynergies(state);
    const yieldMult = 1 + synergies.yieldBonusPct / 100;
    const mult = leyMult * retainerMult * (1 + readSpiritVein(state).abodeBonusPct / 100) * (1 + (ward.expMultBonus || 0)) * (1 + synergies.abodeExpBonusPct / 100) * yieldMult;
    const spiritLv = Math.max(0, Math.trunc(abode.facilities.spiritArray || 0));
    const gardenLv = Math.max(0, Math.trunc(abode.facilities.herbGarden || 0));
    abode.storedExp = Math.min(800 + Math.max(0, spiritLv - 3) * 400, Math.round((abode.storedExp || 0) + spiritLv * 8 * span * mult));
    abode.storedQi = Math.min(300 + Math.max(0, spiritLv - 3) * 150, Math.round((abode.storedQi || 0) + spiritLv * 4 * span * mult));
    if (gardenLv > 0) {
      const prevCarry = abode.gardenDayCarry || 0;
      const totalDays = prevCarry + span;
      const ticks = Math.floor(totalDays / 4);
      abode.gardenDayCarry = totalDays % 4;
      if (ticks > 0) {
        abode.storedHerbs = Math.min(60 + Math.max(0, gardenLv - 3) * 30, (abode.storedHerbs || 0) + Math.round(gardenLv * ticks * retainerMult * (1 + (ward.herbMultBonus || 0)) * yieldMult) + ticks * synergies.bonusHerbs);
      }
    }
    const penLv = Math.max(0, Math.trunc(abode.facilities.beastPen || 0));
    if (penLv > 0) {
      const totalPenDays = (abode.beastPenDayCarry || 0) + span;
      const penTicks = Math.floor(totalPenDays / 4);
      abode.beastPenDayCarry = totalPenDays % 4;
      if (penTicks > 0) {
        abode.storedBeastMats = Math.min(40 + Math.max(0, penLv - 3) * 20, (abode.storedBeastMats || 0) + Math.round(penLv * penTicks * yieldMult) + penTicks * synergies.bonusBeastMats);
      }
    }
    abode.lastTickDay = dayNow;
  }

  if (!options?.skipTournament) tickTournamentDay(state);
}

/** Resolve a deterministic abode defense and apply bounded losses to passive stores. */
export function applyAbodeThreat(state, { severity = 1, sourceLabel = 'Yêu triều' } = {}) {
  ensureAbodeAndEventsState(state);
  const abode = state.abode;
  const threat = Math.max(1, Math.min(5, Math.trunc(Number(severity) || 1)));
  const formationDefensePct = Math.max(0, Number(getActiveFormationBonuses(state).abodeDefensePct) || 0);
  const companionAbodeDefensePct = Math.max(0, Number(computeCompanionAbodeAura(state).abodeDefensePct) || 0);
  const wardLevel = abode.founded ? Math.max(0, Math.min(5, Math.trunc(Number(abode.facilities?.wardArray) || 0))) : 0;
  const activeWard = getActiveAbodeWard(state);
  const wardBonus = activeWard?.active ? Math.max(0, Number(activeWard.ambushReductionPct) || 0) * 0.2 : 0;
  const retainers = state.social?.retainers || [];
  const retainerMitigationPct = Math.min(30, (abode.assignedRetainerIds || []).reduce((total, npcId) => {
    const npcState = state.worldSim?.npcStates?.[npcId] ?? state.worldSim?.npcStates?.[String(npcId)];
    if (npcState?.alive === false || npcState?.dead === true) return total;
    const hero = HERO_NPCS.find((candidate) => Number(candidate.id) === Number(npcId));
    if (!hero) return total;
    const war = Math.max(0, Number(hero.stats?.war) || 0);
    const ldr = Math.max(0, Number(hero.stats?.ldr) || 0);
    return total + Math.round(Math.max(4, ((war + ldr) / 2) * 0.16));
  }, 0));
  const mitigationPct = Math.min(100, wardLevel * 18 + wardBonus + retainerMitigationPct + formationDefensePct + companionAbodeDefensePct);
  const defended = mitigationPct >= threat * 20;
  const lossPct = defended ? 0 : Math.max(0, Math.round((threat * 8) * (1 - mitigationPct / 100)));
  const lostExp = Math.min(Math.max(0, Math.trunc(Number(abode.storedExp) || 0)), Math.floor((Number(abode.storedExp) || 0) * lossPct / 100));
  const lostHerbs = Math.min(Math.max(0, Math.trunc(Number(abode.storedHerbs) || 0)), Math.floor((Number(abode.storedHerbs) || 0) * lossPct / 100));
  const lostBeastMats = Math.min(Math.max(0, Math.trunc(Number(abode.storedBeastMats) || 0)), Math.floor((Number(abode.storedBeastMats) || 0) * lossPct / 100));
  abode.storedExp = Math.max(0, (Number(abode.storedExp) || 0) - lostExp);
  abode.storedHerbs = Math.max(0, (Number(abode.storedHerbs) || 0) - lostHerbs);
  abode.storedBeastMats = Math.max(0, (Number(abode.storedBeastMats) || 0) - lostBeastMats);
  const defenderNames = retainerMitigationPct > 0
    ? (abode.assignedRetainerIds || []).flatMap((npcId) => {
      const npcState = state.worldSim?.npcStates?.[npcId] ?? state.worldSim?.npcStates?.[String(npcId)];
      if (npcState?.alive === false || npcState?.dead === true) return [];
      const retainer = retainers.find((candidate) => Number(candidate.npcId) === Number(npcId));
      return retainer?.nameVi ? [retainer.nameVi] : [];
    })
    : [];
  const defenderNote = defenderNames.length ? ` Môn đồ ${defenderNames.join(', ')} cùng trấn thủ.` : '';
  const message = defended
    ? `${abode.nameVi || 'Động Phủ'} đẩy lui ${sourceLabel} (cấp ${threat}); Hộ Sơn Đại Trận bảo toàn kho tàng và môn đồ.${defenderNote}`
    : `${sourceLabel} (cấp ${threat}) làm thất thoát ${lostExp} Tu Vi, ${lostHerbs} Dược Thảo và ${lostBeastMats} Yêu Tài; nguy cơ môn đồ bị thương đã giảm ${mitigationPct}%.${defenderNote}`;
  const previousDefenseStats = abode.defenseStats && typeof abode.defenseStats === 'object' ? abode.defenseStats : {};
  abode.defenseStats = {
    repelled: Math.max(0, Math.trunc(Number(previousDefenseStats.repelled) || 0)) + (defended ? 1 : 0),
    breached: Math.max(0, Math.trunc(Number(previousDefenseStats.breached) || 0)) + (defended ? 0 : 1),
    lastThreatDay: state.clock?.dayIndex ?? 0,
    lastSourceLabel: String(sourceLabel || 'Yêu triều')
  };
  logChronicle(state, defended ? 'Hộ Sơn Đại Trận đẩy lui yêu triều' : 'Động Phủ chịu yêu triều', message, abode.cityId);
  return { defended, mitigationPct, retainerMitigationPct, formationDefensePct, companionAbodeDefensePct, defenderNames, lostExp, lostHerbs, lostBeastMats, message };
}

export function foundAbode(state) {
  ensureAbodeAndEventsState(state);
  if (state.abode.founded) throw new SimError('abode.exists', 'Đạo hữu đã khai lập Động Phủ.');
  if ((state.cultivation?.realmTier ?? 0) < 1) {
    throw new SimError('abode.realm', 'Cần đạt cảnh giới Luyện Khí (bậc 1) để khai lập Động Phủ cá nhân.');
  }
  const cityId = state.player?.currentCityId ?? 1;
  const city = findCity(cityId);
  chargeLiquid(state, ABODE_FOUND_FEE, 'ABODE.FOUND', `Khai lập Động Phủ tại ${city?.nameVi ?? ''}`, 'economy');
  state.abode.founded = true;
  state.abode.cityId = cityId;
  state.abode.nameVi = `${city?.nameVi ?? 'Vân'} Động Phủ`;
  state.abode.level = 1;
  state.abode.facilities = { spiritArray: 1, herbGarden: 0, pillRoom: 0, wardArray: 0, beastPen: 0 };
  state.abode.lastTickDay = state.clock?.dayIndex ?? 0;
  logChronicle(state, 'Khai lập Động Phủ', `Chính thức dựng ${state.abode.nameVi}.`);
  return { message: `Khai lập ${state.abode.nameVi} thành công (-${ABODE_FOUND_FEE} linh thạch)! Tụ Linh Trận cấp 1 đã vận hành.`, daysAdvanced: 0 };
}

export function upgradeAbodeFacility(state, key) {
  ensureAbodeAndEventsState(state);
  if (!state.abode.founded) throw new SimError('abode.none', 'Hãy khai lập Động Phủ trước.');
  const meta = FACILITY_META[key];
  if (!meta) throw new SimError('abode.facility', `Không rõ công trình Động Phủ '${key}'.`);
  const curLv = Math.max(0, Math.trunc(state.abode.facilities[key] || 0));
  if (curLv >= MAX_FACILITY_LV) throw new SimError('abode.max', `${meta.nameVi} đã đạt cấp tối đa ${MAX_FACILITY_LV}.`);
  const nextLv = curLv + 1;
  const { fee, matNeed, catalystNeed } = facilityUpgradeCost(nextLv);
  const cityId = state.player?.currentCityId ?? 1;
  const matNameVi = findItem(meta.matId).nameVi;
  const catalyst = findItem(RARE_ABODE_CATALYST_ID);
  if (qtyAt(state, cityId, meta.matId) < matNeed) {
    throw new SimError('abode.material', `Cần ${matNeed} ${matNameVi} tại thành hiện tại để nâng cấp ${meta.nameVi}.`);
  }
  if (catalystNeed > 0 && qtyAt(state, cityId, RARE_ABODE_CATALYST_ID) < catalystNeed) {
    throw new SimError('abode.catalyst', `Cần ${catalystNeed} ${catalyst.nameVi} làm chất dẫn để nâng cấp ${meta.nameVi}.`);
  }
  chargeLiquid(state, fee, 'ABODE.UPGRADE', `Nâng cấp ${meta.nameVi} lên cấp ${nextLv}`, 'economy');
  addBagItem(state, cityId, meta.matId, -matNeed);
  if (catalystNeed > 0) addBagItem(state, cityId, RARE_ABODE_CATALYST_ID, -catalystNeed);
  state.abode.facilities[key] = nextLv;
  state.abode.level = Math.max(1, Math.round(
    (state.abode.facilities.spiritArray + state.abode.facilities.herbGarden + state.abode.facilities.pillRoom + state.abode.facilities.wardArray + (state.abode.facilities.beastPen || 0)) / 2
  ));
  return { message: `Nâng cấp ${meta.nameVi} lên cấp ${nextLv} (-${fee} linh thạch, -${matNeed} ${matNameVi})!`, daysAdvanced: 0 };
}

export function assignRetainerToAbode(state, npcIdRaw) {
  ensureAbodeAndEventsState(state);
  if (!state.abode.founded) throw new SimError('abode.none', 'Hãy khai lập Động Phủ trước.');
  const npcId = Number(npcIdRaw);
  const retainer = (state.social?.retainers || []).find((r) => Number(r.npcId) === npcId);
  if (!retainer) throw new SimError('abode.not_retainer', 'Danh sĩ này chưa phải môn đồ của bạn.');
  if (state.abode.assignedRetainerIds.includes(npcId)) {
    throw new SimError('abode.already_assigned', `${retainer.nameVi} đã đang trấn giữ Động Phủ.`);
  }
  if (state.abode.assignedRetainerIds.length >= MAX_ASSIGNED_RETAINERS) {
    throw new SimError('abode.full', `Tối đa ${MAX_ASSIGNED_RETAINERS} môn đồ trấn giữ Động Phủ.`);
  }
  state.abode.assignedRetainerIds.push(npcId);
  return { message: `Đã giao ${retainer.nameVi} trấn giữ Động Phủ (+40% sản lượng thụ động)!`, daysAdvanced: 0 };
}

export function unassignRetainerFromAbode(state, npcIdRaw) {
  ensureAbodeAndEventsState(state);
  const npcId = Number(npcIdRaw);
  state.abode.assignedRetainerIds = (state.abode.assignedRetainerIds || []).filter((id) => id !== npcId);
  return { message: 'Đã rút môn đồ khỏi vị trí trấn giữ Động Phủ.', daysAdvanced: 0 };
}

export function collectAbodeYield(state) {
  ensureAbodeAndEventsState(state);
  if (!state.abode.founded) throw new SimError('abode.none', 'Chưa khai lập Động Phủ.');
  const abode = state.abode;
  const exp = Math.trunc(abode.storedExp || 0);
  const qi = Math.trunc(abode.storedQi || 0);
  const herbs = Math.trunc(abode.storedHerbs || 0);
  const beastMats = Math.trunc(abode.storedBeastMats || 0);
  if (exp <= 0 && qi <= 0 && herbs <= 0 && beastMats <= 0) {
    throw new SimError('abode.empty', 'Động Phủ chưa tích tụ thêm linh khí hay linh thảo để thu hoạch.');
  }
  const c = ensureCultivationState(state);
  addCultivationExp(state, exp);
  syncSubStage(state, CULTIVATION_TIERS);
  const tier = CULTIVATION_TIERS.find((t) => t.tier === c.realmTier) ?? CULTIVATION_TIERS[0];
  c.spiritQi = Math.min(tier.maxQi + Math.max(0, c.maxQiBonus || 0) + Math.max(0, c.methodQiBonus || 0) + Math.max(0, c.workshopQiBonus || 0), (c.spiritQi || 0) + qi);
  const bagCityId = state.player?.currentCityId ?? abode.cityId ?? 1;
  if (herbs > 0) addBagItem(state, bagCityId, 5, herbs);
  let venomSacs = 0;
  if (beastMats > 0) {
    addBagItem(state, bagCityId, 45, beastMats);
    if (Math.trunc(abode.facilities.beastPen || 0) >= 2) {
      venomSacs = Math.max(1, Math.floor(beastMats / 4));
      addBagItem(state, bagCityId, 47, venomSacs);
    }
  }
  abode.storedExp = 0;
  abode.storedQi = 0;
  abode.storedHerbs = 0;
  abode.storedBeastMats = 0;
  const beastNote = beastMats > 0 ? `, +${beastMats} Yêu Bì${venomSacs > 0 ? `, +${venomSacs} Độc Nang` : ''}` : '';
  return { message: `Thu hoạch Động Phủ: +${exp} Tu Vi, +${qi} linh khí${herbs > 0 ? `, +${herbs} Dược Thảo` : ''}${beastNote}!`, daysAdvanced: 0 };
}

export function acceptCommission(state, idRaw) {
  ensureAbodeAndEventsState(state);
  const job = state.commissions.find((c) => String(c.id) === String(idRaw));
  if (!job) throw new SimError('commission.not_found', 'Không tìm thấy ủy thác công hội.');
  if (job.status !== 'open') throw new SimError('commission.taken', 'Ủy thác này đã được tiếp nhận.');
  job.status = 'active';
  return { message: `Đã tiếp nhận ủy thác: ${job.titleVi} (${job.qty} ${findItem(job.itemId)?.nameVi}).`, daysAdvanced: 0 };
}

export function completeCommission(state, idRaw) {
  ensureAbodeAndEventsState(state);
  ensureGuildAndFavorState(state);
  const idx = state.commissions.findIndex((c) => String(c.id) === String(idRaw));
  if (idx < 0) throw new SimError('commission.not_found', 'Không tìm thấy ủy thác công hội.');
  const job = state.commissions[idx];
  if (job.status === 'done') throw new SimError('commission.done', 'Ủy thác này đã hoàn thành.');
  const cityId = state.player?.currentCityId ?? 1;
  const item = findItem(job.itemId);
  if (qtyAt(state, cityId, job.itemId) < job.qty) {
    throw new SimError('bag.insufficient', `Thiếu ${item?.nameVi ?? job.itemId} (cần ${job.qty}).`);
  }
  addBagItem(state, cityId, job.itemId, -job.qty);
  payLiquid(state, job.rewardCash, 'GUILD.COMMISSION', `Hoàn tất ủy thác ${job.titleVi}`, 'economy');
  const gXp = awardGuildXp(state, job.guildCode, job.rewardXp);
  state.player.fame = Math.min(99999, (state.player.fame || 0) + job.rewardFame);
  state.commissions.splice(idx, 1);
  return {
    message: `Giao ủy thác ${job.titleVi}! Nhận +${job.rewardCash} linh thạch, +${job.rewardFame} Danh vọng${gXp ? `, +${gXp} EXP công hội` : ''}!`,
    daysAdvanced: 0
  };
}

function refreshTournamentView(state, session) {
  if (session.mode === 'alchemy') {
    session.subtitleVi = `Vòng ${session.step}/3 · Đấu Đan Đại Hội (đối thủ: ${session.rivalNameVi})`;
    session.metrics = [
      { label: 'Dược Lực', value: String(session.potency), tone: 'Positive' },
      { label: 'Ổn Định Lô', value: `${session.stability}%`, tone: session.stability <= 25 ? 'Danger' : 'Positive' },
      { label: 'Điểm Đối Thủ', value: String(session.rivalScore), tone: 'Warning' }
    ];
    session.choices = [
      { commandId: 'tournament:act:gentle_fire', label: 'Văn Hỏa Ổn Đỉnh', desc: '+18 Dược Lực · +16 Ổn Định.', tone: 'Secondary', screenId: 'world.chronicle' },
      { commandId: 'tournament:act:fierce_fire', label: 'Võ Hỏa Thúc Dược', desc: '+32 Dược Lực (+8 nếu Đan/Khí Tu) · -18 Ổn Định.', tone: 'Danger', screenId: 'world.chronicle' },
      { commandId: 'tournament:act:qi_infuse', label: 'Linh Khí Ngưng Đan', desc: 'Tốn 12 linh khí: +28 Dược Lực · +8 Ổn Định.', tone: 'Primary', screenId: 'world.chronicle' }
    ];
  } else {
    session.subtitleVi = `Hiệp ${session.step}/3 · Cửu Châu Luận Kiếm (${session.rivalNameVi})`;
    session.metrics = [
      { label: 'Sinh lực bạn', value: String(session.playerHp), tone: 'Positive' },
      { label: `Sinh lực ${session.rivalNameVi}`, value: String(session.rivalHp), tone: 'Warning' },
      { label: 'Chiến lực', value: String(session.playerPower), tone: 'Neutral' }
    ];
    session.choices = [
      { commandId: 'tournament:act:sword_strike', label: 'Kiếm Khí Xung Thiên', desc: 'Khắc chế Trận Pháp · Bị Thể Phách chặn.', tone: 'Primary', screenId: 'world.chronicle' },
      { commandId: 'tournament:act:formation_counter', label: 'Trận Pháp Hóa Giải', desc: 'Khắc chế Thể Phách · Bị Kiếm Khí phá.', tone: 'Secondary', screenId: 'world.chronicle' },
      { commandId: 'tournament:act:body_guard', label: 'Thể Phách Ngạnh Kháng', desc: 'Khắc chế Kiếm Khí · Bị Trận Pháp giam.', tone: 'Secondary', screenId: 'world.chronicle' }
    ];
  }
}

export function enterTournament(state) {
  ensureAbodeAndEventsState(state);
  ensureInteractiveState(state);
  const t = state.tournament;
  if (!t.active) throw new SimError('tournament.inactive', 'Hiện chưa có Đại Hội nào đang diễn ra.');
  if (t.participated) throw new SimError('tournament.done', 'Đạo hữu đã tham dự kỳ Đại Hội này.');
  if (state.activeSession) throw new SimError('session.active', `Hãy hoàn tất '${state.activeSession.titleVi}' trước.`);
  const sim = ensureWorldSimState(state);
  ensureNpcStates(sim);
  const rival = HERO_NPCS[(t.id * 5) % HERO_NPCS.length];
  const dyn = getNpcDynamicState(state, rival.id);
  const session = t.kind === 'alchemy'
    ? {
      kind: 'tournament',
      mode: 'alchemy',
      titleVi: 'Đại Hội Đấu Đan',
      step: 1,
      totalSteps: 3,
      potency: 20,
      stability: 60,
      rivalNpcId: rival.id,
      rivalNameVi: rival.nameVi,
      rivalScore: 68 + (dyn?.realmTier || 1) * 7,
      narrativeVi: `Khai hỏa luyện đan trước ${rival.nameVi}! Giữ độ ổn định > 0 qua 3 vòng để luyện tuyệt phẩm đan.`,
      log: [],
      beats: [],
      metrics: [],
      choices: []
    }
    : {
      kind: 'tournament',
      mode: 'martial',
      titleVi: 'Cửu Châu Luận Kiếm',
      step: 1,
      totalSteps: 3,
      playerHp: 100,
      rivalHp: 100,
      playerPower: computeCombatBreakdown(state).total,
      rivalPower: 55 + (dyn?.realmTier || 1) * 16 + Math.round((rival.stats?.war || 60) * 0.4),
      rivalNpcId: rival.id,
      rivalNameVi: rival.nameVi,
      narrativeVi: `Lên đài luận kiếm với ${rival.nameVi} (${dyn?.realmNameVi})! 3 hiệp tương khắc Kiếm – Trận – Thể.`,
      log: [],
      beats: [],
      metrics: [],
      choices: []
    };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: 'Khai Màn',
    actorVi: rival.nameVi,
    tone: 'info',
    textVi: t.kind === 'alchemy'
      ? `Chào sân Đấu Đan cùng ${rival.nameVi} (${dyn?.realmNameVi}). Khói dược thảo cuộn quanh đan đỉnh!`
      : `Lên đài luận kiếm đối mặt ${rival.nameVi} (${dyn?.realmNameVi}). Khán giả reo hò dậy sóng!`,
    deltaVi: '3 vòng định cao thấp'
  });
  refreshTournamentView(state, session);
  state.activeSession = session;
  return { message: `Bước lên khán đài ${session.titleVi}!`, daysAdvanced: 0 };
}

export function actTournament(state, moveRaw) {
  const session = state.activeSession;
  if (!session || session.kind !== 'tournament') throw new SimError('tournament.none', 'Không có trận Đại Hội nào đang mở.');
  const move = String(moveRaw || '').trim();
  const c = ensureCultivationState(state);

  if (session.mode === 'alchemy') {
    const guildRank = getGuildRank(state, 'alchemist_guild');
    if (move === 'gentle_fire') {
      session.potency += 18;
      session.stability = Math.min(100, session.stability + 16);
      pushSessionBeat(session, { step: session.step, phaseVi: `Vòng ${session.step}`, actorVi: 'Ngươi', tone: 'positive', textVi: 'Thu nhỏ ngọn lửa giữ văn hỏa ôn nhuận, hương đan dịu dàng lan tỏa.', deltaVi: '+18 Dược · +16 Ổn' });
    } else if (move === 'fierce_fire') {
      const bonus = (c.daoPath === 'alchemy' || c.daoPath === 'forging' || guildRank >= 2) ? 8 : 0;
      session.potency += 32 + bonus;
      session.stability -= 18;
      pushSessionBeat(session, { step: session.step, phaseVi: `Vòng ${session.step}`, actorVi: 'Ngươi', tone: 'warn', textVi: 'Thúc võ hỏa rực cháy nung chảy dược chất thần tốc!', deltaVi: `+${32 + bonus} Dược · -18 Ổn` });
    } else if (move === 'qi_infuse') {
      const spend = Math.min(12, c.spiritQi || 0);
      c.spiritQi = Math.max(0, (c.spiritQi || 0) - spend);
      const gain = spend >= 12 ? 28 : 14;
      session.potency += gain;
      session.stability = Math.min(100, session.stability + 8);
      pushSessionBeat(session, { step: session.step, phaseVi: `Vòng ${session.step}`, actorVi: 'Ngươi', tone: 'epic', textVi: `Rót ${spend} linh khí hóa đan vân lấp lánh quanh đỉnh.`, deltaVi: `+${gain} Dược · +8 Ổn` });
    } else {
      throw new SimError('tournament.move', `Nước đi đấu đan không hợp lệ: ${move}`);
    }
    if (session.stability <= 0) {
      session.stability = 0;
      session.potency = Math.max(0, session.potency - 25);
      pushSessionBeat(session, { step: session.step, phaseVi: 'Chấn Lô', actorVi: 'Đan Đỉnh', tone: 'danger', textVi: 'Lô đan chấn nổ! Tro dược văng khắp đài.', deltaVi: '-25 Dược Lực' });
    }
  } else {
    const moves = ['sword_strike', 'formation_counter', 'body_guard'];
    if (!moves.includes(move)) throw new SimError('tournament.move', `Chiêu thức luận kiếm không hợp lệ: ${move}`);
    const rivalMove = moves[roll(state, 0, 2)];
    const beats = { sword_strike: 'formation_counter', formation_counter: 'body_guard', body_guard: 'sword_strike' };
    const ratio = Math.max(0.6, Math.min(1.6, session.playerPower / Math.max(30, session.rivalPower)));
    const pDmg = Math.round((beats[move] === rivalMove ? 42 : move === rivalMove ? 26 : 16) * ratio);
    const rDmg = Math.round((beats[rivalMove] === move ? 38 : move === rivalMove ? 24 : 14) / ratio);
    session.rivalHp = Math.max(0, session.rivalHp - pDmg);
    session.playerHp = Math.max(0, session.playerHp - rDmg);
    pushSessionBeat(session, {
      step: session.step,
      phaseVi: `Hiệp ${session.step}`,
      actorVi: pDmg >= rDmg ? 'Ngươi chiếm ưu' : session.rivalNameVi,
      tone: pDmg >= rDmg ? 'positive' : 'warn',
      textVi: `Chiêu thức giao nhau vang rền võ đài (${move} vs ${rivalMove}).`,
      deltaVi: `Gây ${pDmg} · Nhận ${rDmg}`
    });
  }

  if (session.step < 3) {
    session.step += 1;
    refreshTournamentView(state, session);
    return { message: `Hết hiệp ${session.step - 1}, tiến sang hiệp ${session.step}!`, daysAdvanced: 0 };
  }

  // Conclude tournament
  const won = session.mode === 'alchemy'
    ? session.potency >= session.rivalScore
    : session.playerHp >= session.rivalHp;
  state.tournament.participated = true;
  state.activeSession = null;
  if (won) {
    payLiquid(state, 450, 'TOURNAMENT.WIN', `Quán quân ${session.titleVi}`, 'world');
    state.player.fame = Math.min(99999, (state.player.fame || 0) + 60);
    const gCode = session.mode === 'alchemy' ? 'alchemist_guild' : 'forger_guild';
    const gXp = awardGuildXp(state, gCode, 80);
    addBagItem(state, state.player?.currentCityId ?? 1, session.mode === 'alchemy' ? 25 : 28, 1);
    const affinityKey = String(session.rivalNpcId);
    const affinityBefore = clampAffinity(state.social.affinity[affinityKey] ?? 0);
    const affinityGain = applyDailyGainCap(state, 'npcAffinity', affinityKey, 15, { fullCap: 12, halfCap: 24, hardCap: 32 }).applied;
    state.social.affinity[affinityKey] = clampAffinity(affinityBefore + affinityGain);
    state.tournament.lastWinnerVi = state.player?.name || 'Đạo Hữu';
    state.tournament.lastResultVi = `Quán quân (${session.titleVi})`;
    logChronicle(state, `Quán quân ${session.titleVi}`, `Vượt qua ${session.rivalNameVi}! Nhận 450 linh thạch, +60 Danh & +${gXp} EXP hội.`);
    return { message: `Quán quân ${session.titleVi}! Đánh bại ${session.rivalNameVi}, nhận +450 linh thạch, +60 Danh vọng, +1 bảo vật & +15 hảo cảm!`, daysAdvanced: 1 };
  }
  payLiquid(state, 120, 'TOURNAMENT.PARTICIPATE', `Khuyến khích ${session.titleVi}`, 'world');
  state.player.fame = Math.min(99999, (state.player.fame || 0) + 15);
  state.tournament.lastWinnerVi = session.rivalNameVi;
  state.tournament.lastResultVi = `Á quân sau ${session.rivalNameVi}`;
  return { message: `Á quân ${session.titleVi} (thua sát nút ${session.rivalNameVi}). Nhận +120 linh thạch & +15 Danh vọng.`, daysAdvanced: 1 };
}

export function renderAbodeSection(state) {
  ensureAbodeAndEventsState(state);
  const abode = state.abode;
  const rows = [];
  if (!abode.founded) {
    const canFound = (state.cultivation?.realmTier ?? 0) >= 1;
    rows.push({
      cells: ['Chưa có động phủ', canFound ? 'Dựng ngay tại thành này' : 'Cần cảnh giới Luyện Khí', 'Nơi tụ linh, trồng thảo, luyện đan'],
      commands: canFound ? [{ id: 'abode:found', label: 'Khai lập động phủ', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${ABODE_FOUND_FEE} linh thạch` }] : [],
      title: 'Chưa có động phủ',
      key: 'abode',
      details: [
        { label: 'Lợi ích', value: 'Tụ Linh Trận, Linh Dược Viên, Địa Hỏa Đan Phòng và Hộ Sơn Đại Trận làm việc mỗi ngày, Tàng Bảo Các ở thành này miễn phí.' },
        { label: 'Phí khai lập', value: `${ABODE_FOUND_FEE} linh thạch` }
      ],
      rarityHint: 'epic',
      isMuted: !canFound
    });
  } else {
    const gains = [
      abode.storedExp > 0 ? `+${abode.storedExp} Tu Vi` : '',
      abode.storedQi > 0 ? `+${abode.storedQi} linh khí` : '',
      abode.storedHerbs > 0 ? `+${abode.storedHerbs} Dược Thảo` : '',
      abode.storedBeastMats > 0 ? `+${abode.storedBeastMats} Yêu Bì` : ''
    ].filter(Boolean);
    rows.push({
      cells: [abode.nameVi, gains.length > 0 ? `Đã tụ ${gains.join(', ')}` : 'Đang tụ linh', `Môn đồ trấn giữ ${(abode.assignedRetainerIds || []).length}/${MAX_ASSIGNED_RETAINERS}`],
      commands: gains.length > 0 ? [{ id: 'abode:collect', label: 'Thu linh khí', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: 'Tức thì' }] : [],
      title: abode.nameVi,
      key: 'abode',
      details: [
        { label: 'Nơi dựng', value: findCity(abode.cityId)?.nameVi ?? '' },
        { label: 'Môn đồ trấn giữ', value: 'Mỗi người giúp tụ linh nhanh thêm 40%.' }
      ],
      rarityHint: 'legendary',
      isMuted: false,
      focusCityId: abode.cityId
    });
    for (const [key, meta] of Object.entries(FACILITY_META)) {
      const lv = Math.max(0, Math.trunc(abode.facilities[key] || 0));
      const nextLv = lv + 1;
      rows.push({
        cells: [meta.nameVi, lv > 0 ? `Tầng ${lv}/${MAX_FACILITY_LV}` : 'Chưa dựng', meta.descVi],
        commands: lv < MAX_FACILITY_LV
          ? (() => {
            const cost = facilityUpgradeCost(nextLv);
            const catalyst = cost.catalystNeed > 0 ? ` + ${cost.catalystNeed} ${findItem(RARE_ABODE_CATALYST_ID).nameVi}` : '';
            return [{ id: `abode:upgrade:${key}`, label: lv > 0 ? `Lên tầng ${nextLv}` : 'Dựng', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${cost.fee} linh thạch + ${cost.matNeed} ${findItem(meta.matId).nameVi}${catalyst}` }];
          })()
          : [],
        title: meta.nameVi,
        key: `facility:${key}`,
        details: [{ label: 'Hiệu quả', value: meta.descVi }],
        rarityHint: lv >= 2 ? 'rare' : 'common',
        isMuted: false
      });
    }
    for (const r of (state.social?.retainers || [])) {
      const isAssigned = (abode.assignedRetainerIds || []).includes(Number(r.npcId));
      rows.push({
        cells: [r.nameVi, isAssigned ? 'Đang trấn giữ' : 'Môn đồ đang rảnh', isAssigned ? 'Tụ linh +40%' : ''],
        commands: [isAssigned
          ? { id: `abode:unassign:${r.npcId}`, label: 'Gọi về', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: null }
          : { id: `abode:assign:${r.npcId}`, label: 'Giao trấn giữ', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: null }],
        title: r.nameVi,
        key: `keeper:${r.npcId}`,
        details: [{ label: 'Danh hiệu', value: r.titleVi }],
        rarityHint: isAssigned ? 'epic' : 'common',
        isMuted: false,
        isMore: !isAssigned && (abode.assignedRetainerIds || []).length >= MAX_ASSIGNED_RETAINERS
      });
    }
  }
  return { heading: 'Động phủ', columns: ['Công trình', 'Tình trạng', 'Hiệu quả'], rows, moreLabel: 'Môn đồ khác', viewMode: 'DefaultTable' };
}

export function renderCommissionSection(state) {
  ensureAbodeAndEventsState(state);
  const commRows = (state.commissions || []).map((job) => {
    const guild = findGuild(job.guildCode);
    const item = findItem(job.itemId);
    const have = qtyAt(state, state.player?.currentCityId ?? 1, job.itemId);
    const isReady = have >= job.qty;
    const cmds = [];
    if (isReady) {
      cmds.push({ id: `commission:complete:${job.id}`, label: 'Giao nộp', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${job.qty} ${item?.nameVi}` });
    } else if (job.status === 'open') {
      cmds.push({ id: `commission:accept:${job.id}`, label: 'Nhận việc', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: null });
    }
    return {
      cells: [
        job.titleVi,
        guild?.nameVi ?? '',
        `${have}/${job.qty} ${item?.nameVi ?? ''}`,
        `+${job.rewardCash} linh thạch, +${job.rewardXp} cống hiến`
      ],
      commands: cmds,
      title: job.titleVi,
      details: [{ label: 'Thưởng', value: `${job.rewardCash} linh thạch, ${job.rewardXp} cống hiến, +${job.rewardFame} danh vọng.` }],
      rarityHint: 'rare',
      isMuted: false
    };
  });

  const today = state.clock?.dayIndex ?? 0;
  const canRefresh = today - (state.lastManualCommissionRefreshDay ?? -999) >= MANUAL_REFRESH_COOLDOWN;
  if (canRefresh) {
    commRows.push({
      cells: ['Làm mới bảng ủy thác', 'Tứ Đại Công Hội', 'Giữ việc đang nhận', `${MANUAL_REFRESH_COST} linh thạch`],
      commands: [{ id: 'commission:refresh', label: 'Đổi bảng ủy thác', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${MANUAL_REFRESH_COST} LT · hồi 5 ngày` }],
      title: 'Đổi bảng ủy thác',
      details: [{ label: 'Ghi chú', value: 'Tạo lại các đơn chưa nhận theo cảnh giới hiện tại.' }],
      rarityHint: 'common',
      isMuted: false,
    });
  }

  return { heading: 'Ủy thác của các hội', columns: ['Việc', 'Hội', 'Vật phẩm', 'Thưởng'], rows: commRows, emptyText: 'Các hội chưa có việc mới.', viewMode: 'DefaultTable' };
}

export function renderTournamentSection(state) {
  ensureAbodeAndEventsState(state);
  const t = state.tournament;
  const dayNow = state.clock?.dayIndex ?? 0;
  const title = t.kind === 'alchemy' ? 'Đại Hội Đấu Đan' : 'Cửu Châu Luận Kiếm';
  if (!t.active) {
    const left = Math.max(0, (t.nextDay ?? dayNow + 20) - dayNow);
    return {
      heading: 'Đại Hội Đấu Đan / Luận Kiếm',
      columns: ['Trạng thái', 'Kỳ tới', 'Kết quả gần nhất'],
      rows: [{
        cells: ['Chưa khai mạc', `Còn ${left} ngày`, t.lastResultVi || 'Chưa có'],
        commands: [],
        title: 'Lịch Đại Hội Cửu Châu',
        details: [{ label: 'Thể thức', value: '3 vòng tương tác: Đấu Đan (Văn Hỏa / Võ Hỏa / Linh Khí) hoặc Luận Kiếm (Kiếm / Trận / Thể).' }],
        isMuted: true
      }],
      viewMode: 'DefaultTable'
    };
  }
  return {
    heading: `${title} · ${findCity(t.cityId)?.nameVi ?? ''} (Đang mở)`,
    columns: ['Đại hội', 'Hạn chót', 'Phần thưởng quán quân'],
    rows: [{
      cells: [title, `Còn ${Math.max(0, t.endDay - dayNow)} ngày`, '450 linh thạch · +80 EXP hội · +60 Danh'],
      commands: t.participated
        ? []
        : [{ id: 'tournament:enter', label: 'Đăng Đài Tranh Tài', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '3 vòng' }],
      title,
      details: [{ label: 'Địa điểm', value: findCity(t.cityId)?.nameVi ?? '' }],
      rarityHint: 'legendary',
      isMuted: Boolean(t.participated),
      focusCityId: t.cityId
    }],
    viewMode: 'DefaultTable'
  };
}

export function previewAbodeEventCommand(state, commandId) {
  const parts = String(commandId || '').split(':');
  if (parts[0] === 'commission') {
    if (parts[1] === 'refresh') return `Làm mới bảng ủy thác theo cảnh giới: ${MANUAL_REFRESH_COST} linh thạch (0 ngày, hồi ${MANUAL_REFRESH_COOLDOWN} ngày).`;
    if (parts[1] === 'accept') return 'Tiếp nhận ủy thác công hội để thu thập và giao nộp.';
    if (parts[1] === 'complete') return 'Giao nộp vật phẩm ủy thác để nhận linh thạch, danh vọng và cống hiến hội.';
  }
  if (parts[0] === 'abode') {
    if (parts[1] === 'found') return `Khai lập Động Phủ cá nhân: ${ABODE_FOUND_FEE} linh thạch (cần Luyện Khí).`;
    if (parts[1] === 'upgrade') return 'Nâng cấp công trình Động Phủ (tốn linh thạch và vật liệu tại thành).';
    if (parts[1] === 'assign') return 'Giao môn đồ trấn giữ Động Phủ (+40% sản lượng thụ động).';
    if (parts[1] === 'unassign') return 'Rút môn đồ khỏi vị trí trấn giữ Động Phủ.';
    if (parts[1] === 'collect') return 'Thu hoạch toàn bộ Tu Vi, linh khí và dược thảo đã tích tụ tại Động Phủ.';
  }
  if (parts[0] === 'tournament') return 'Tham dự Đại Hội Đấu Đan / Cửu Châu Luận Kiếm (3 vòng).';
  return 'Thực hiện thao tác Động Phủ / Ủy Thác / Đại Hội.';
}

export function executeAbodeEventCommand(state, commandId) {
  const parts = String(commandId || '').split(':');
  if (parts[0] === 'abode') {
    if (parts[1] === 'found') return foundAbode(state);
    if (parts[1] === 'upgrade') return upgradeAbodeFacility(state, parts[2]);
    if (parts[1] === 'assign') return assignRetainerToAbode(state, parts[2]);
    if (parts[1] === 'unassign') return unassignRetainerFromAbode(state, parts[2]);
    if (parts[1] === 'collect') return collectAbodeYield(state);
  }
  if (parts[0] === 'commission') {
    if (parts[1] === 'accept') return acceptCommission(state, parts[2]);
    if (parts[1] === 'complete') return completeCommission(state, parts[2]);
    if (parts[1] === 'refresh') return refreshCommissionsManual(state);
  }
  if (parts[0] === 'tournament') {
    if (parts[1] === 'enter') return enterTournament(state);
    if (parts[1] === 'act') return actTournament(state, parts[2]);
  }
  throw new SimError('abode.unknown', `Lệnh Động Phủ/Đại Hội không hợp lệ: ${commandId}`);
}
