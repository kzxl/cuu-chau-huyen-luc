/** Route hazard checks, travel quotes, luggage transfer, teleport offer, and road encounters. */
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
import { ensureCultivationState, ensureWorldSimState, syncSubStage } from '../../core/state.js';
import { clampFinite as clamp, logChronicle } from '../../core/state-utils.js';
import { HERO_NPCS, SUB_STAGE_NAMES, getSpiritRootTier } from '../character-data.js';
import { localNpcsForCity } from '../local-npcs.js';
import { hasSwiftMount, storageCarryBonus } from '../equipment.js';
import { computeSocketBonuses } from '../talisman-socketing.js';
import { constitutionEffects, constitutionExpMult, scaleFatigueGain, scaleHeartDemonGain, scalePillToxicity } from '../constitutions.js';
import { ITEMS, findItem } from '../economy-data.js';
import { buildCityBestTradeHintsMap, getCityItemPrice, tickEconomyDays } from '../economy.js';
import { awardGuildXp, getGuildRank } from '../guilds.js';
import { gateFit, gateGrade } from '../gates.js';
import { BIOMES, WILD_LAIRS, biomeOfCity, wildLairWorldPosition } from '../bestiary-data.js';
import { ELEMENT_LABELS_VI } from '../combat-skills.js';
import { getWildLairsMapData, leaveWildSite } from '../wilderness.js';
import { computeBeastCombatBonus } from '../spirit-beasts.js';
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
  addFatigue,
  addQty,
  addStamina,
  addStress,
  advanceClock,
  bagEntries,
  cityOf,
  commitRng,
  gainExperiencePoints,
  qtyAt,
  revealAroundCity,
  rollRng,
  setQty,
  sink,
  summaryVi,
  tierDef,
} from './shared.js';

export function hazardFor(state, fromId, toId) {
  const warHazard = getActiveRouteHazard(state, fromId, toId);
  if (warHazard && (warHazard.dangerDelta > 0 || warHazard.blockedReasonVi)) {
    return {
      dangerDelta: warHazard.dangerDelta || 0,
      blocked: Boolean(warHazard.blockedReasonVi),
      reasonVi: warHazard.blockedReasonVi || ''
    };
  }
  const hazards = state.routeHazards;
  if (!hazards) return null;
  const hazard = hazards[`${fromId}-${toId}`] || hazards[`${toId}-${fromId}`] || null;
  if (!hazard) return null;
  if (hazard.untilDayIndex != null && hazard.untilDayIndex < state.clock.dayIndex) return null;
  return hazard;
}

export function routeEdgeKey(a, b) {
  const na = Number(a);
  const nb = Number(b);
  return na < nb ? `${na}-${nb}` : `${nb}-${na}`;
}

export function edgeDanger(state, fromId, toId, hazardMap = null) {
  const route = findRoute(fromId, toId);
  const hazard = hazardMap ? (hazardMap.get(routeEdgeKey(fromId, toId)) ?? null) : hazardFor(state, fromId, toId);
  return clamp((route?.danger ?? 1) + (hazard?.dangerDelta || 0), 1, 5);
}

export function modeProfile(modeKey, baseDays) {
  if (modeKey === 'horse') {
    const actualDays = Math.max(1, Math.ceil(baseDays * 0.65));
    return { modeKey, nameVi: 'Dịch mã', noteVi: 'Nhanh nhất · Mang 20 đv', actualDays, fee: baseDays * 15, rations: actualDays, fatigue: actualDays * 4, carryCapacity: 20 };
  }
  if (modeKey === 'caravan') {
    return { modeKey, nameVi: 'Tiêu cục', noteVi: 'Không gặp cướp · Mang 120 đv', actualDays: baseDays, fee: baseDays * 25, rations: baseDays, fatigue: baseDays * 3, carryCapacity: 120 };
  }
  return { modeKey: 'walk', nameVi: 'Bộ hành', noteVi: 'Không tốn tiền · Mang 40 đv', actualDays: baseDays, fee: 0, rations: baseDays, fatigue: baseDays * 7, carryCapacity: 40 };
}

export function evaluatePathHazards(state, path, hazardMap = null) {
  let blockedReasonVi = '';
  let danger = 0;
  if (path.pathNodeIds.length < 2 || path.baseDays <= 0) {
    blockedReasonVi = 'Không có đường bộ thông thương đến thành này.';
  } else {
    for (let index = 0; index < path.pathNodeIds.length - 1; index += 1) {
      const from = path.pathNodeIds[index];
      const to = path.pathNodeIds[index + 1];
      const hazard = hazardMap ? (hazardMap.get(routeEdgeKey(from, to)) ?? null) : hazardFor(state, from, to);
      if (!blockedReasonVi && (hazard?.blocked || hazard?.isBlocked)) {
        blockedReasonVi = hazard.reasonVi || hazard.blockedReasonVi || 'Con đường đang bị phong ấn.';
      }
      const d = edgeDanger(state, from, to, hazardMap);
      if (d > danger) danger = d;
    }
    if (!danger) danger = path.danger || 1;
  }
  return { danger, blockedReasonVi };
}

export function buildQuoteFromPath(modeKey, path, danger, blockedReasonVi, hasWarhorse, storageBonus = 0, beastTravelCutPct = 0) {
  const profile = modeProfile(modeKey, blockedReasonVi ? 0 : path.baseDays);
  if (!blockedReasonVi && hasWarhorse) {
    profile.actualDays = Math.max(1, Math.floor(profile.actualDays * 0.8));
    profile.carryCapacity += 15;
    profile.noteVi = `${profile.noteVi} · Chiến Mã (+15 đv, nhanh 20%)`;
  }
  if (!blockedReasonVi && beastTravelCutPct > 0) {
    profile.actualDays = Math.max(1, Math.floor(profile.actualDays * (1 - beastTravelCutPct / 100)));
    profile.noteVi = `${profile.noteVi} · Linh thú dẫn đường (nhanh ${beastTravelCutPct}%)`;
  }
  if (!blockedReasonVi && storageBonus > 0) {
    profile.carryCapacity += storageBonus;
    profile.noteVi = `${profile.noteVi} · Trữ vật (+${storageBonus} đv)`;
  }
  if (blockedReasonVi) {
    profile.actualDays = 0;
    profile.fee = 0;
    profile.rations = 0;
    profile.fatigue = 0;
  }
  return {
    modeKey: profile.modeKey,
    nameVi: profile.nameVi,
    noteVi: profile.noteVi,
    baseDays: path.baseDays,
    actualDays: profile.actualDays,
    fee: profile.fee,
    rations: profile.rations,
    fatigue: profile.fatigue,
    pathNodeIds: path.pathNodeIds,
    carryCapacity: profile.carryCapacity,
    danger,
    blockedReasonVi
  };
}

export function travelQuote(state, fromId, toId, modeKey, hazardMap = null) {
  const path = findShortestPath(fromId, toId);
  const { danger, blockedReasonVi } = evaluatePathHazards(state, path, hazardMap);
  const hasWarhorse = hasSwiftMount(state);
  const storageBonus = storageCarryBonus(state) - (hasWarhorse ? 15 : 0);
  // Read-only: skip saves that never kept beasts so quoting never lazily creates beast state.
  const beastTravelCutPct = state?.player?.beasts ? (computeBeastCombatBonus(state).travelCutPct || 0) : 0;
  return buildQuoteFromPath(modeKey, path, danger, blockedReasonVi, hasWarhorse, storageBonus, beastTravelCutPct);
}

export function moveLuggage(state, fromId, toId, capacity) {
  const entries = bagEntries(state, fromId).sort((a, b) => b.basePrice - a.basePrice || a.itemId - b.itemId);
  let room = capacity;
  for (const entry of entries) {
    if (room <= 0) break;
    const moved = Math.min(room, entry.quantity);
    addQty(state, fromId, entry.itemId, -moved);
    addQty(state, toId, entry.itemId, moved);
    room -= moved;
  }
}


export function teleportOffer(state) {
  const c = ensureCultivationState(state);
  const tier = c.realmTier ?? 0;
  const celestial = getCelestialPhenomenon(state.clock.dayIndex);
  const tide = celestial.code === 'qi_tide';
  let qiCost = tide ? 10 : 20;
  if (c.daoPath === 'formation') qiCost = Math.max(4, Math.round(qiCost * 0.65));
  return {
    unlocked: tier >= 1,
    qiCost,
    feeCost: tier >= 4 ? 0 : tide ? 18 : 35,
    requirementVi: tier >= 1
      ? `Thần hành đã mở${c.daoPath === 'formation' ? ' (Trận Tu giảm 35% linh khí)' : ''}. Trên Linh Triều phí giảm; từ Nguyên Anh miễn linh thạch.`
      : 'Cần đột phá tới Luyện Khí mới có thể thần hành giữa các thành.'
  };
}

let STATIC_WORLD_ATLAS_CACHE = null;


export function roadEncounter(state, modeKey, danger, destId) {
  const rng = rollRng(state, destId, modeKey === 'horse' ? 2 : modeKey === 'caravan' ? 3 : 1);
  const roll = rng.nextInt(1, 100);
  commitRng(state, rng);
  const lck = state.player?.attributes?.lck ?? 50;
  const spyDest = state.worldSim?.spies?.[destId]?.level ?? 0;
  let ambushChance = clamp(Math.min(40, danger * 7) - Math.floor(Math.max(0, lck - 50) / 5) - spyDest * 5, 5, 40);
  if (state.cultivation?.daoPath === 'beast') ambushChance = Math.max(3, Math.round(ambushChance * 0.6));
  if (modeKey !== 'caravan' && roll <= ambushChance) {
    const loss = Math.min(state.ledger?.liquid ?? 0, danger * 12);
    if (loss > 0) sink(state, loss, 'travel.bandit', 'Sát khí trên đường cướp mất linh thạch');
    addFatigue(state, 4);
    return loss > 0 ? `Gặp dư đảng yêu khấu, mất ${loss} linh thạch.` : 'Yêu khấu chặn đường nhưng túi đã rỗng.';
  }
  if (roll >= 88) {
    const before = state.cultivation?.spiritQi ?? 0;
    addQi(state, 8);
    const gained = (state.cultivation?.spiritQi ?? 0) - before;
    return gained > 0 ? `Linh quang vụt hiện bên đường, thu ${gained} linh khí.` : 'Đường vắng, linh cơ lướt qua không vào được khí hải.';
  }
  return 'Lộ trình bình an, gió núi không nổi sát khí.';
}

export function assertTravelReady(state) {
  if ((state.player?.fatigue ?? 0) >= 95) throw new SimError('travel.fatigue', 'Mệt từ 95 trở lên, hãy nghỉ trước khi lên đường.');
  if ((state.player?.stamina ?? 0) < 5) throw new SimError('travel.stamina', 'Thể lực quá yếu. Dùng hồi nguyên đan hoặc nghỉ ngơi.');
}

export function doTravel(state, cityId, modeKey) {
  const origin = cityOf(state);
  const dest = findCity(Number(cityId));
  if (!dest) throw new SimError('world.city', 'Không có thành này trên bản đồ.');
  if (dest.id === origin.id) throw new SimError('travel.same_city', 'Ngươi đang đứng ở thành ấy.');
  if (!['walk', 'horse', 'caravan'].includes(modeKey)) throw new SimError('travel.mode', 'Chỉ đi bộ, dịch mã hoặc theo tiêu cục.');
  assertTravelReady(state);
  const quote = travelQuote(state, origin.id, dest.id, modeKey);
  if (quote.blockedReasonVi) throw new SimError('travel.blocked', quote.blockedReasonVi);
  if ((state.ledger?.liquid ?? 0) < quote.fee) throw new SimError('ledger.insufficient', `Cần ${quote.fee} linh thạch lộ phí.`);
  sink(state, quote.fee, 'travel.fee', `Lộ phí ${quote.nameVi} tới ${dest.nameVi}`);
  const eaten = Math.min(qtyAt(state, origin.id, 1), quote.rations);
  if (eaten > 0) addQty(state, origin.id, 1, -eaten);
  const missing = quote.rations - eaten;
  moveLuggage(state, origin.id, dest.id, quote.carryCapacity);
  state.player.currentCityId = dest.id;
  leaveWildSite(state);
  revealAroundCity(state, dest.id, 1);
  const expPoolAfter = gainExperiencePoints(state, Math.min(25, Math.max(8, quote.actualDays * 4)));
  addFatigue(state, quote.fatigue + Math.min(20, missing * 2));
  addStamina(state, -4 * quote.actualDays);
  advanceClock(state, quote.actualDays);
  const encounter = roadEncounter(state, modeKey, quote.danger, dest.id);
  const rationNote = missing > 0 ? ` Thiếu ${missing} phần gạo linh, mệt thêm.` : eaten > 0 ? ` Đã dùng ${eaten} gạo linh.` : '';
  logChronicle(state, 'Lên đường', `${quote.nameVi} từ ${origin.nameVi} tới ${dest.nameVi}. ${encounter}`);
  return { message: `Đến ${dest.nameVi} vào ${formatDateLong(state.clock)} bằng ${quote.nameVi}.${rationNote} (Lịch luyện ${expPoolAfter}/100) ${encounter}`, daysAdvanced: quote.actualDays };
}

