/** Liệt Phùng: rifts that open near cities, can be sealed by the player or an NPC, and flood the city with beasts when left alone. */
import { createRng } from '../core/rng.js';
import { addDays, formatDateShort, toDayIndex } from '../core/clock.js';
import { payLiquid } from '../core/ledger.js';
import {
  SimError,
  ensureCultivationState,
  ensureInteractiveState,
  ensureWorldSimState,
  syncSubStage
} from '../core/state.js';
import { CULTIVATION_TIERS, GATE_RANKS, citiesNear, findCity, gateWorldPosition } from '../core/world-data.js';
import { bloodMetric, clampFinite as clamp, logChronicle } from '../core/state-utils.js';
import { HERO_NPCS } from './character-data.js';
import { findItem } from './economy-data.js';
import { awardGuildXp } from './guilds.js';
import { riskCompanion, sharePartyLoot } from './party.js';
import { rollRecipeScrollDrop } from './recipe-scrolls.js';
import { applyDaoCombatTechnique, computeCombatBreakdown, daoCombatTechnique, formatDaoCombatNote, scaleDaoCombatFatigue } from './character-power.js';
import { computeCombatAffixModifiers } from './crafting-affixes.js';
import { computeMonsterLootScaling, rollMonsterMods } from './monster-mods.js';
import { grantSealDrop } from './skills/support-seals.js';
import {
  applyLoseFatigueCut,
  applySupportSkillEffect,
  buildCombatClash,
  buildEnemyDefenseProfile,
  buildFoeSight,
  buildMatchupOptions,
  buildPlayerDefenseProfile,
  computeElementalMatchup,
  computeTacticalThresholdCut,
  hash32,
  learnBasicSkill,
  pickGateSkillDrop,
  recordSkillUse,
  resolveBiomeElement,
  resolveCombatMitigation,
  selectCombatSkill,
  skillTargeting,
  combatBeatDelta,
  combatProgressNotes,
  tidyCombatBeats,
} from './combat-skills.js';
import { appraisalProgress } from './appraisal.js';
import { scaleFatigueGain } from './constitutions.js';
import { ensureNpcStates, recordKarmaAction } from './world-sim.js';
import { endingRewardVi, pushSessionBeat } from './event-beats.js';
import { computeHeavenlyBoardBonuses } from './heavenly-board.js';
import { applyAbodeThreat } from './abode-events.js';
import { computeSocketBonuses } from './talisman-socketing.js';
import { computeWorkshopArtifactBonuses } from './crafting-workshop.js';
import { recordDefeatedBossSoul } from './soul-puppets-wounds.js';
import { tryDiscoverCultivationMethod } from './cultivation-methods.js';
import { applyFightHeartDemon, formatUnlockedTitlesNote, resolveDefeatWound } from './character/combat.js';
import { computeFlameCombatBonus } from './flame-tribulation.js';
import { resolveBeastThreatCut } from './skills/combat.js';
import { awardBeastBattleXp, computeBeastTacticalSupport, recordTameableBeast } from './spirit-beasts.js';
import { computeResistanceBonuses, computeTitleBonuses, recordResistanceXp, recordTitleProgress } from './resistances-titles.js';
import { consumeFieldFormationForCombat } from './tactics-avatar-queue.js';
import { listSessionConsumables, useBagConsumable } from './economy/commands.js';
import { recordAncientKill } from './wanderers-easter.js';
import { consumeFarmJuiceForRun, getCelestialMutation, computePushDeeperScaling } from './farm-systems.js';

const GATE_ELEMENT_RESISTANCE = Object.freeze({ 'lôi': 'thunder', 'thủy': 'poison' });

const MIN_GATES = 5;
const MAX_GATES = 7;
const WARD_TALISMAN_ID = 28;
const URGENT_DAYS = 3;
const RANK_ORDER = ['E', 'D', 'C', 'B', 'A', 'S'];
/** Player-facing grades. The codes E..S stay in saves and in the API. */
const GRADE_NAMES = { E: 'Phàm giai', D: 'Hoàng giai', C: 'Huyền giai', B: 'Địa giai', A: 'Thiên giai', S: 'Tiên giai' };
export const GATE_GRADES = Object.fromEntries(RANK_ORDER.map((rank) => {
  const realmTier = GATE_RANKS[rank].minRealmTier;
  const realmVi = CULTIVATION_TIERS.find((t) => t.tier === realmTier).nameVi;
  return [rank, { rank, rankVi: GRADE_NAMES[rank], realmTier, realmVi, titleVi: `${GRADE_NAMES[rank]}, hợp ${realmVi}` }];
}));

export function gateGrade(rank) {
  return GATE_GRADES[rank] ?? GATE_GRADES.E;
}

/** How a gate compares with the player's realm. */
export function gateFit(rank, playerTier) {
  const gap = gateGrade(rank).realmTier - playerTier;
  if (gap <= 0) return { code: 'fit', text: 'Vừa sức', tone: 'good' };
  return gap === 1
    ? { code: 'stretch', text: 'Hơi quá sức', tone: 'warn' }
    : { code: 'beyond', text: 'Quá sức', tone: 'danger' };
}

const GATE_ELEMENTS = ['jade', 'azure', 'violet', 'gold', 'crimson'];

const GATE_NAME_POOL = {
  E: ['Thanh Lang Huyệt', 'Thạch Yêu Liệt Phùng', 'U Trạch Thú Động', 'Mộc Linh Khe Nứt'],
  D: ['Thiết Giáp Thử Huyệt', 'Hàn Băng Địa Quật', 'Xích Xà Khe Núi', 'Phế Tích Tán Tu'],
  C: ['Huyền Thủy Mê Trận', 'Huyết Ảnh Ma Môn', 'Cổ Kiếm Mộ Khẩu', 'Thanh Lôi Trận Huyệt'],
  B: ['Vạn Cốt Ma Quật', 'Viêm Long Địa Mạch', 'Bắc Minh Hàn Phùng', 'Thiên Sát Cổ Mộ'],
  A: ['Thần Ma Đoạn Giới', 'Cửu U Ma Môn', 'Lôi Đình Cấm Huyệt', 'Huyết Hải Thần Đàn'],
  S: ['Thái Cổ Hư Không Môn', 'Hỗn Độn Ma Uyên', 'Vạn Kiếp Long Mộ', 'Thiên Đạo Đoạn Mạch']
};

function roll(state, min, max) {
  const rng = createRng((state.rngState ?? 1) >>> 0 || 1);
  const val = rng.nextInt(min, max);
  state.rngState = rng.getSeed();
  return val;
}

function qtyAt(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  return Math.max(0, bag[itemId] ?? bag[String(itemId)] ?? 0);
}

function addBagItem(state, cityId, itemId, delta) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const next = qtyAt(state, cityId, itemId) + delta;
  if (next < 0) throw new SimError('bag.insufficient', 'Hành trang không đủ vật phẩm.');
  if (next === 0) {
    delete state.bag[cityId][itemId];
    delete state.bag[cityId][String(itemId)];
  } else {
    state.bag[cityId][itemId] = next;
  }
}



function advanceClockLocal(state, days) {
  const span = Math.max(0, Math.trunc(days));
  if (span <= 0) return;
  const next = addDays(state.clock, span);
  state.clock.year = next.year;
  state.clock.month = next.month;
  state.clock.day = next.day;
  state.clock.dayIndex = toDayIndex(next);
  state.clock.turn = (state.clock.turn || 1) + span;
}

function gateMeta(rank) {
  return GATE_RANKS[rank] ?? GATE_RANKS.E;
}

function spawnSingleGate(state, sim, { rank = 'E', anchorCityId = null, forceRed = false, forceDouble = false } = {}) {
  const meta = gateMeta(rank);
  const dayNow = state.clock?.dayIndex ?? 0;
  const id = Math.max(1, Math.trunc(sim.nextGateId || 1));
  sim.nextGateId = id + 1;

  const nearby = citiesNear(state.player?.currentCityId);
  const anchor = (anchorCityId && findCity(anchorCityId))
    ? findCity(anchorCityId)
    : nearby[roll(state, 0, nearby.length - 1)];
  const position = gateWorldPosition(anchor.id, id);

  const pool = GATE_NAME_POOL[meta.rank] ?? GATE_NAME_POOL.E;
  const baseName = pool[roll(state, 0, pool.length - 1)];
  const isRedGate = forceRed || (['C', 'B', 'A', 'S'].includes(meta.rank) && roll(state, 1, 100) <= 14);
  const rankVi = gateGrade(meta.rank).rankVi;
  const hasDoubleDungeon = forceDouble || roll(state, 1, 100) <= 16;

  const gate = {
    id,
    rank: meta.rank,
    minRealmTier: meta.minRealmTier,
    danger: meta.danger,
    titleVi: isRedGate ? `Huyết Môn · ${baseName}` : baseName,
    anchorCityId: anchor.id,
    anchorCityNameVi: anchor.nameVi,
    x: position.x,
    y: position.y,
    spawnDay: dayNow,
    expiresDay: dayNow + meta.durationDays,
    isRedGate,
    hasDoubleDungeon,
    element: isRedGate ? 'crimson' : GATE_ELEMENTS[roll(state, 0, GATE_ELEMENTS.length - 1)],
    loreVi: isRedGate
      ? `Huyết Môn ${rankVi} khóa chặt lối thoát gần ${anchor.nameVi}. Phải hạ Yêu Vương hoặc dùng Hộ Mạch Phù phá không!`
      : `Liệt phùng ${rankVi} nứt ra gần ${anchor.nameVi}. Không phong ấn kịp hạn, yêu triều sẽ tràn ra ngoài!`,
    cleared: false
  };
  sim.gates.push(gate);
  return gate;
}

export function ensureInitialGates(state) {
  const sim = ensureWorldSimState(state);
  if (sim.gates.length > 0) return sim.gates;
  const startId = state.player?.currentCityId ?? 45;
  // Always spawn 1 accessible Rank E Gate near the player's starting village
  spawnSingleGate(state, sim, { rank: 'E', anchorCityId: startId, forceRed: false });
  // Scatter 4 more Gates across E/D/C/B ranks around the continent
  const presets = ['E', 'D', 'C', 'B'];
  const nearby = citiesNear(startId);
  for (const r of presets) {
    const candidate = nearby[roll(state, 0, nearby.length - 1)];
    spawnSingleGate(state, sim, { rank: r, anchorCityId: candidate.id === startId ? nearby[0].id : candidate.id, forceRed: false });
  }
  return sim.gates;
}

function pickWeightedRank(state, anchorCityId = null) {
  const tier = clamp(Math.trunc(state.cultivation?.realmTier || 0), 0, 5);
  const sim = ensureWorldSimState(state);
  const hasEasy = sim.gates.some((g) => g.rank === 'E' || g.rank === 'D');
  if (!hasEasy) return roll(state, 0, 1) === 0 ? 'E' : 'D';
  const spread = roll(state, -1, 1);
  const city = anchorCityId == null ? null : findCity(anchorCityId);
  const cityDanger = clamp(Math.trunc(Number(city?.dangerLevel) || 1), 1, 5);
  const idx = city
    ? clamp(Math.round((cityDanger - 1) * 0.7 + tier * 0.4) + spread, 0, RANK_ORDER.length - 1)
    : clamp(tier + spread, 0, RANK_ORDER.length - 1);
  return RANK_ORDER[idx];
}

export function tickGateDays(state, days) {
  const span = Math.max(0, Math.trunc(Number(days) || 0));
  if (span <= 0) return;
  const sim = ensureWorldSimState(state);
  ensureInitialGates(state);
  ensureNpcStates(sim);
  const dayNow = state.clock?.dayIndex ?? 0;

  // 1. Expired gates let the beasts out
  const survivors = [];
  for (const g of sim.gates) {
    if (g.cleared) continue;
    if (dayNow >= (g.expiresDay ?? dayNow + 1)) {
      const ownerId = sim.cityOwners?.[g.anchorCityId] ?? findCity(g.anchorCityId)?.factionId ?? 1;
      const stats = sim.factionStats?.[ownerId] ?? sim.factionStats?.[String(ownerId)];
      if (stats) stats.morale = Math.max(15, (stats.morale ?? 75) - 10);
      if (!state.cityMarketShocks) state.cityMarketShocks = {};
      state.cityMarketShocks[g.anchorCityId] = {
        factorPermilleDelta: 140,
        reasonVi: `Yêu triều từ ${g.titleVi} (${gateGrade(g.rank).rankVi})`,
        expiresDay: dayNow + 8
      };
      const abodeThreatNote = (state.abode?.founded && Number(state.abode.cityId) === Number(g.anchorCityId))
        ? (() => {
          const rankSeverity = { E: 1, D: 1, C: 2, B: 2, A: 3, S: 4 }[g.rank] ?? 1;
          const res = applyAbodeThreat(state, { severity: rankSeverity, sourceLabel: `Yêu triều ${g.titleVi}` });
          return res?.message ? ` ${res.message}` : '';
        })()
        : '';
      logChronicle(
        state,
        `Yêu triều tràn khỏi ${g.titleVi}`,
        `Liệt phùng ${gateGrade(g.rank).rankVi} gần ${g.anchorCityNameVi} không ai phong ấn kịp, yêu triều tràn ra! Giá vật tư tăng mạnh 8 ngày.${abodeThreatNote}`,
        g.anchorCityId
      );
      if (!Array.isArray(sim.worldFeed)) sim.worldFeed = [];
      const bfid = Math.max(1, Math.trunc(sim.nextFeedId || 1));
      sim.nextFeedId = bfid + 1;
      sim.worldFeed.push({
        id: bfid,
        dayIndex: dayNow,
        dateShort: formatDateShort(state.clock),
        kind: 'gate_break',
        cityId: g.anchorCityId,
        npcId: 0,
        titleVi: `Yêu triều tràn tới ${g.anchorCityNameVi}`,
        bodyVi: `${g.titleVi} (${gateGrade(g.rank).rankVi}) quá hạn không ai phong ấn, giá vật tư tăng vọt.`,
        tone: 'danger'
      });
      if (sim.worldFeed.length > 24) sim.worldFeed.splice(0, sim.worldFeed.length - 24);
      continue;
    }
    survivors.push(g);
  }
  sim.gates = survivors;

  // 2. NPC Autonomous Gate Clearing (every 4-day rhythm)
  if (dayNow % 4 === 0 && sim.gates.length > 0) {
    const remaining = [];
    for (const g of sim.gates) {
      const candidate = HERO_NPCS.find((npc) => {
        const loc = Number(sim.npcLocations?.[npc.id] ?? sim.npcLocations?.[String(npc.id)] ?? npc.cityId ?? 0);
        const st = sim.npcStates?.[npc.id] ?? sim.npcStates?.[String(npc.id)];
        return loc === g.anchorCityId && st?.alive !== false && st?.dead !== true
          && (st?.realmTier ?? 1) >= (g.minRealmTier ?? 0);
      });
      if (candidate && roll(state, 1, 100) <= 35) {
        const st = sim.npcStates?.[candidate.id] ?? sim.npcStates?.[String(candidate.id)];
        if (st) st.exp = (st.exp || 0) + 20;
        logChronicle(
          state,
          `${candidate.nameVi} phong ấn ${g.titleVi}`,
          `${candidate.nameVi} đã trảm Yêu Vương trong liệt phùng ${gateGrade(g.rank).rankVi} gần ${g.anchorCityNameVi}.`,
          g.anchorCityId
        );
        if (!Array.isArray(sim.worldFeed)) sim.worldFeed = [];
        const cfid = Math.max(1, Math.trunc(sim.nextFeedId || 1));
        sim.nextFeedId = cfid + 1;
        sim.worldFeed.push({
          id: cfid,
          dayIndex: dayNow,
          dateShort: formatDateShort(state.clock),
          kind: 'gate_clear_npc',
          cityId: g.anchorCityId,
          npcId: candidate.id,
          titleVi: `${candidate.nameVi} phong ấn ${g.titleVi}`,
          bodyVi: `Trảm Yêu Vương ${gateGrade(g.rank).rankVi} gần ${g.anchorCityNameVi}.`,
          tone: 'positive'
        });
        if (sim.worldFeed.length > 24) sim.worldFeed.splice(0, sim.worldFeed.length - 24);
        continue;
      }
      remaining.push(g);
    }
    sim.gates = remaining;
  }

  // 3. Refill gates up to MIN_GATES (and occasionally up to MAX_GATES)
  while (sim.gates.length < MIN_GATES) {
    const nearby = citiesNear(state.player?.currentCityId);
    const anchor = nearby[roll(state, 0, nearby.length - 1)];
    spawnSingleGate(state, sim, { rank: pickWeightedRank(state, anchor.id), anchorCityId: anchor.id });
  }
  for (let dayOffset = 0; dayOffset < span && sim.gates.length < MAX_GATES; dayOffset += 1) {
    if (roll(state, 1, 100) > 8) continue;
    const nearby = citiesNear(state.player?.currentCityId);
    const anchor = nearby[roll(state, 0, nearby.length - 1)];
    spawnSingleGate(state, sim, { rank: pickWeightedRank(state, anchor.id), anchorCityId: anchor.id });
  }
}

const PACK_MINION_TEMPLATES = [
  { nameVi: 'Tiểu Yêu', glyph: '妖' },
  { nameVi: 'Yêu Binh', glyph: '卒' },
  { nameVi: 'Linh Thú Dữ', glyph: '獸' },
  { nameVi: 'Ám Khôi', glyph: '傀' },
];

function apportionPowers(total, weights) {
  const n = weights.length;
  const safeTotal = Math.max(n, Math.trunc(Number(total) || n));
  const wSum = weights.reduce((s, w) => s + w, 0) || n;
  const raw = weights.map((w) => (safeTotal * w) / wSum);
  const floors = raw.map((v) => Math.max(1, Math.floor(v)));
  let diff = safeTotal - floors.reduce((s, v) => s + v, 0);

  if (diff > 0) {
    const order = raw
      .map((v, idx) => ({ idx, rem: v - Math.floor(v) }))
      .sort((a, b) => b.rem - a.rem || a.idx - b.idx);
    for (let i = 0; i < diff; i += 1) {
      floors[order[i % n].idx] += 1;
    }
  } else if (diff < 0) {
    const order = floors
      .map((v, idx) => ({ idx, v }))
      .sort((a, b) => b.v - a.v || a.idx - b.idx);
    let cursor = 0;
    while (diff < 0 && cursor < n * 4) {
      const slot = order[cursor % n];
      if (floors[slot.idx] > 1) {
        floors[slot.idx] -= 1;
        diff += 1;
      }
      cursor += 1;
    }
  }
  return floors;
}

/** Pure deterministic 1-vs-N gate encounter generator (zero RNG mutation, never persisted in session). */
export function buildGateEncounter(state, session, baseThreshold) {
  const danger = Math.max(1, Math.trunc(Number(session?.danger) || 1));
  const step = Math.max(1, Math.trunc(Number(session?.step) || 1));
  const isRed = Boolean(session?.isRedGate);
  const h = hash32(`${state?.meta?.seed ?? 1}:${session?.gateId ?? 0}:${step}:${session?.rank ?? 'E'}:${isRed ? 1 : 0}`);

  const units = [];
  if (step >= 3) {
    units.push({ id: 'boss', nameVi: 'Yêu Vương', glyph: '王', role: 'boss', isBoss: true, weight: 3.0 });
    const adds = Math.min(3, 1 + (h % 2) + (isRed ? 1 : 0));
    for (let i = 0; i < adds; i += 1) {
      const tpl = PACK_MINION_TEMPLATES[(h + i) % PACK_MINION_TEMPLATES.length];
      units.push({
        id: `m${i + 1}`,
        nameVi: i === 0 ? 'Hộ Vệ Yêu' : tpl.nameVi,
        glyph: tpl.glyph,
        role: 'minion',
        isBoss: false,
        weight: 1.0,
      });
    }
  } else {
    const count = Math.max(2, Math.min(4, 2 + (h % Math.min(3, 1 + danger)) + (isRed ? 1 : 0)));
    const hasElite = step === 2 || danger >= 2;
    for (let i = 0; i < count; i += 1) {
      if (hasElite && i === 0) {
        units.push({
          id: 'e1',
          nameVi: isRed ? 'Huyết Yêu Vệ' : 'Tinh Anh Yêu',
          glyph: '煞',
          role: 'elite',
          isBoss: false,
          weight: 1.6,
        });
      } else {
        const tpl = PACK_MINION_TEMPLATES[(h + i) % PACK_MINION_TEMPLATES.length];
        units.push({
          id: `m${i + 1}`,
          nameVi: tpl.nameVi,
          glyph: tpl.glyph,
          role: 'minion',
          isBoss: false,
          weight: 1.0,
        });
      }
    }
  }

  const powers = apportionPowers(baseThreshold, units.map((u) => u.weight));
  return units.map((u, idx) => ({
    id: u.id,
    nameVi: u.nameVi,
    glyph: u.glyph,
    role: u.role,
    isBoss: u.isBoss,
    power: powers[idx],
    maxHp: powers[idx],
  }));
}

function gateFoeName(session) {
  return session.step >= 3 ? 'Yêu Vương' : 'Yêu vật';
}

export function refreshGateView(state, session) {
  tidyCombatBeats(session);
  const cityId = state.player?.currentCityId ?? 1;
  const hasWard = qtyAt(state, cityId, WARD_TALISMAN_ID) > 0;
  const power = computeCombatBreakdown(state, { withParty: true }).total;
  session.rankVi = gateGrade(session.rank).rankVi;
  session.foeSight = null;
  session.bagUses = listSessionConsumables(state);

  if (session.step === 4) {
    session.subtitleVi = 'Cảnh Trung Cảnh · Tế Đàn Cổ Thần';
    session.metrics = [
      bloodMetric(state),
      { label: 'Chiến lợi phẩm', value: `${session.loot.cash} linh thạch`, tone: 'Positive' },
      { label: 'Tu Vi gom', value: `+${session.loot.exp}`, tone: 'Positive' },
      { label: 'Bí Ẩn', value: 'Tế Đàn Cổ', tone: 'Warning' }
    ];
    session.choices = [
      { commandId: 'gate:act:altar_accept', label: 'Tiếp nhận Khảo Nghiệm', desc: 'Tốn 15 thể lực & +12 mệt -> +2 Ngộ đạo, kỳ bảo hiếm, cơ hội +1 bậc Linh Căn!', tone: 'Primary', screenId: 'world.realms' },
      { commandId: 'gate:act:altar_leave', label: 'Phong Ấn Rời Đi', desc: 'Giữ trọn 100% chiến lợi phẩm Yêu Vương an toàn.', tone: 'Secondary', screenId: 'world.realms' }
    ];
    return;
  }

  const floorLabels = ['', 'Tầng 1: Cửa Động Yêu Huyệt', 'Tầng 2: Hành Lang Liệt Phùng', 'Tầng 3: Yêu Vương Đàn Chủ'];
  session.subtitleVi = `${floorLabels[session.step] || ''} · ${session.rankVi}${session.isRedGate ? ' (Huyết Môn)' : ''}`;
  session.metrics = [
    bloodMetric(state),
    { label: 'Chiến lực bạn', value: String(power), tone: power >= session.threat ? 'Positive' : 'Warning' },
    { label: 'Uy áp yêu khí', value: String(session.threat), tone: 'Warning' },
    { label: 'Thưởng tạm giữ', value: `${session.loot.cash} linh thạch`, tone: 'Positive' }
  ];
  const choices = [
    { commandId: 'gate:act:advance', label: 'Tiến Công Trực Diện', desc: `Đọ chiến lực với yêu vật tầng ${session.step}.`, tone: 'Primary', screenId: 'world.realms' },
    { commandId: 'gate:act:skill', label: 'Ngự Khí Tuyệt Sát', desc: 'Dùng 15 linh khí: +22 lực chiến (+10 nếu đúng Đạo Tu).', tone: 'Primary', screenId: 'world.realms' }
  ];
  if (hasWard) {
    choices.push({
      commandId: 'gate:act:ward',
      label: session.isRedGate ? 'Dùng Hộ Mạch Phù (Phá Không)' : 'Kích Hộ Mạch Phù',
      desc: session.isRedGate ? 'Đảm bảo vượt tầng hoặc phá phong ấn thoát Huyết Môn.' : 'Dùng 1 Hộ Mạch Phù vượt tầng an toàn 100%.',
      tone: 'Secondary',
      screenId: 'world.realms'
    });
  }
  choices.push({
    commandId: 'gate:act:retreat',
    label: session.isRedGate ? 'Rút Lui (Bị Phong Ấn)' : 'Thu Bảo Rút Lui',
    desc: session.isRedGate ? 'Huyết Môn đã khóa lối ra! Cần thắng Yêu Vương hoặc dùng Hộ Mạch Phù.' : 'Giữ 50% thưởng hiện tại và rời liệt phùng.',
    tone: 'Danger',
    screenId: 'world.realms'
  });
  session.choices = choices;
  const biomeElement = resolveBiomeElement(findCity(session.anchorCityId), session.element) || 'thổ';
  const sightThreat = Math.max(1, session.threat + (session.step - 1) * 8);
  const sightEnemies = buildGateEncounter(state, session, sightThreat);
  const modSeed = `${state?.meta?.seed ?? 1}:gate:${session.gateId ?? 0}:${session.step}:${session.rank ?? 'E'}:${session.isRedGate ? 1 : 0}`;
  const monsterMods = rollMonsterMods({
    seed: modSeed,
    danger: session.danger,
    isBoss: session.step >= 3,
    isElite: sightEnemies.some((e) => e.role === 'elite'),
    isRedGate: session.isRedGate,
  });
  const lootScaling = computeMonsterLootScaling(monsterMods, computeCombatAffixModifiers(state));
  session.foeSight = buildFoeSight({
    enemies: sightEnemies,
    defense: buildEnemyDefenseProfile({
      danger: session.danger,
      element: biomeElement,
      isBoss: session.step >= 3,
      isRedGate: session.isRedGate,
      monsterMods,
    }),
    threat: sightThreat,
    appraisalLevel: appraisalProgress(state).level,
    estimatePower: power,
    eyeOpened: computeTitleBonuses(state).appraisalCutPct > 0,
    titleVi: session.step >= 3 ? 'Yêu Vương' : `Yêu vật tầng ${session.step}`,
    monsterMods,
    lootScaling,
  });
}

function settleGateRewards(state, sim, session, clearedBoss, extraNote = '') {
  const c = ensureCultivationState(state);
  const cityId = state.player?.currentCityId ?? 1;
  const loot = session.loot;
  const rewardPct = clearedBoss
    ? (computeHeavenlyBoardBonuses(state).gateRewardPct || 0) + (computeSocketBonuses(state).delveBonusPct || 0) + (computeWorkshopArtifactBonuses(state).delveBonusPct || 0)
    : 0;
  const grossCash = Math.round(loot.cash * (1 + rewardPct / 100));
  const share = sharePartyLoot(state, grossCash, { isWin: clearedBoss });
  const finalCash = share.cash;
  const finalExp = Math.round(loot.exp * (1 + rewardPct / 100));
  c.cultivationExp = clamp((c.cultivationExp || 0) + finalExp, 0, 2500);
  syncSubStage(state, CULTIVATION_TIERS);
  if (finalCash > 0) {
    payLiquid(state, finalCash, 'GATE.CLEAR', `Chiến lợi phẩm ${session.titleVi}`, 'world');
  }
  for (const item of loot.items) {
    addBagItem(state, cityId, item.id, item.qty);
  }
  if (clearedBoss) {
    sim.gates = sim.gates.filter((g) => g.id !== session.gateId);
    state.player.fame = Math.min(99999, (state.player.fame || 0) + 15 * session.danger);
    c.experiencePoints = Math.min(100, (c.experiencePoints ?? 100) + 22);
    awardGuildXp(state, 'forger_guild', 25);
    awardGuildXp(state, 'gatherer_guild', 25);
    recordKarmaAction(state, { virtueDelta: 6, delayDays: 6, reasonVi: `Phong ấn ${session.titleVi}` });
    recordDefeatedBossSoul(state, {
      sourceKey: `gate:${session.gateId}`,
      nameVi: `Yêu Vương ${session.titleVi}`,
      rank: session.rank || 'E',
      basePower: session.threat || 45,
    });
  }
  let dropNote = '';
  if (clearedBoss) {
    const dropSkill = pickGateSkillDrop(state, { gateId: session.gateId, rank: session.rank });
    if (dropSkill) {
      const learnedRes = learnBasicSkill(state, dropSkill.code, `Rơi từ ${session.titleVi}`);
      if (learnedRes.learned) {
        dropNote = ` Nhặt bí kíp ${dropSkill.nameVi} (${dropSkill.gradeVi})${learnedRes.autoEquipped ? ' · đã tự lắp' : ''}`;
      }
    }
    const discoveredMethod = tryDiscoverCultivationMethod(state, { source: 'gate', sourceLabelVi: `Phong ấn ${session.titleVi}` });
    if (discoveredMethod?.learned) {
      dropNote += ` · Đốn ngộ ${discoveredMethod.method.nameVi}`;
    }
    const gateTier = ({ E: 0, D: 1, C: 2, B: 3, A: 4, S: 4 })[session.rank] ?? 0;
    const recipeDrop = rollRecipeScrollDrop(state, {
      source: 'gate_boss',
      sourceKey: session.gateId,
      sourceTier: gateTier,
      bonusPermille: Math.max(0, Math.min(350, session.maxScrollBonusPermille || 0)),
    });
    dropNote += recipeDrop.noteVi ?? '';
    if ((session.maxRarityBonusPct || 0) >= 25
      && (hash32(`${state.meta?.seed ?? 1}:gate_iir:${session.gateId}:${session.step}`) % 100) < Math.min(55, Math.round(session.maxRarityBonusPct * 0.4))) {
      const bonusIirEssence = (session.isRedGate || session.maxRarityBonusPct >= 80) ? 2 : 1;
      state.player.workshop = { ...(state.player.workshop || {}), artifactEssence: (Number(state.player.workshop?.artifactEssence) || 0) + bonusIirEssence };
      dropNote += ` · Cơ duyên +${bonusIirEssence} Khí Tinh Hoa`;
    }
    const tb = computeTitleBonuses(state);
    const gateTitles = recordTitleProgress(state, 'gatesCleared', 1);
    const tame = recordTameableBeast(state, {
      sourceKey: `gate:${session.gateId}`,
      element: session.element || 'mộc',
      isBoss: true,
      tameBonusPct: tb.tameBonusPct,
    });
    if (tame.egg) dropNote += ' · Nhặt được một Linh thú noãn';
    else if (tame.encountered) dropNote += ' · Phát hiện dấu vết linh thú có thể kết khế';
    dropNote += formatUnlockedTitlesNote(gateTitles);
  }
  advanceClockLocal(state, 1);
  state.activeSession = null;
  const itemLabels = loot.items.map((it) => `${it.qty} ${findItem(it.id)?.nameVi || `#${it.id}`}`);
  const itemText = itemLabels.join(', ');
  const combinedExtra = `${share.noteVi}${extraNote ? ` ${extraNote}` : ''}${dropNote}`;
  const rewardVi = endingRewardVi({
    cash: finalCash,
    exp: finalExp,
    itemLabels,
    shareNote: share.noteVi,
    extras: `${extraNote || ''}${dropNote}`,
  });
  logChronicle(
    state,
    clearedBoss ? `Phong ấn ${session.titleVi}` : `Rời ${session.titleVi}`,
    `Thu +${finalCash} linh thạch, +${finalExp} Tu Vi${itemText ? `, ${itemText}` : ''}.${combinedExtra}`,
    session.anchorCityId
  );
  return {
    message: clearedBoss ? `Đã phong ấn ${session.titleVi}.` : `Đã rút khỏi ${session.titleVi}.`,
    rewardVi,
    verdictTone: clearedBoss ? 'positive' : 'warn',
    daysAdvanced: 1
  };
}

export function enterGate(state, gateIdRaw) {
  ensureInteractiveState(state);
  if (state.activeSession?.kind === 'gate' && String(state.activeSession.gateId) === String(gateIdRaw)) {
    refreshGateView(state, state.activeSession);
    return { message: `Tiếp tục ${state.activeSession.titleVi}.`, daysAdvanced: 0, resumed: true };
  }
  if (state.activeSession) {
    throw new SimError('session.active', `Hãy hoàn tất '${state.activeSession.titleVi}' trước.`);
  }
  const sim = ensureWorldSimState(state);
  const gate = sim.gates.find((g) => String(g.id) === String(gateIdRaw));
  if (!gate) throw new SimError('gate.not_found', 'Liệt phùng này đã khép hoặc được danh sĩ khác phong ấn.');
  if ((state.player?.fatigue ?? 0) >= 92) throw new SimError('gate.fatigue', 'Mệt ≥92%, hãy nghỉ trước khi vào Liệt Phùng.');
  if ((state.player?.stamina ?? 0) < 12) throw new SimError('gate.stamina', 'Cần tối thiểu 12 thể lực để tiến vào Liệt Phùng.');

  const meta = gateMeta(gate.rank);
  const juice = consumeFarmJuiceForRun(state);
  const celestial = getCelestialMutation(state);
  const { rankVi } = gateGrade(gate.rank);
  const cashMult = gate.isRedGate ? 1.6 : 1.0;
  const expMult = gate.isRedGate ? 1.5 : 1.0;
  const session = {
    kind: 'gate',
    titleVi: gate.titleVi,
    subtitleVi: '',
    step: 1,
    juiceTier: juice.code, juiceExtraMods: juice.extraMods, juiceIiqPct: juice.iiqBonusPct, juiceIirPct: juice.iirBonusPct,
    celestialExtraMods: celestial.extraMods, celestialIiqPct: celestial.iiqBonusPct, celestialBonusDropId: celestial.bonusDropId,
    totalSteps: 3,
    gateId: gate.id,
    rank: gate.rank,
    rankVi,
    danger: gate.danger,
    isRedGate: Boolean(gate.isRedGate),
    hasDoubleDungeon: Boolean(gate.hasDoubleDungeon),
    element: gate.element || null,
    anchorCityId: gate.anchorCityId,
    threat: 30 + gate.danger * 32 + (gate.isRedGate ? 55 : 0),
    loot: {
      cash: Math.round(meta.baseCash * 0.35 * cashMult),
      exp: Math.round(meta.baseExp * 0.35 * expMult),
      items: []
    },
    coreItemId: meta.coreItemId,
    baseCash: Math.round(meta.baseCash * cashMult),
    baseExp: Math.round(meta.baseExp * expMult),
    narrativeVi: gate.isRedGate
      ? `Vừa bước qua, khe nứt đỏ rực như máu rồi khép kín sau lưng! Huyết Môn ${rankVi} không cho đường lui!`
      : `Tiến vào ${gate.titleVi} (${rankVi}). Yêu khí cuồn cuộn trước mặt — hạ Yêu Vương ở tầng 3 để phong ấn khe nứt!`,
    log: [],
    beats: [],
    metrics: [],
    choices: []
  };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: gate.isRedGate ? 'Huyết Môn' : 'Qua Khe Nứt',
    actorVi: gate.titleVi,
    tone: gate.isRedGate ? 'danger' : 'info',
    textVi: gate.isRedGate
      ? `Huyết quang khép kín khe nứt sau lưng! Đường lui bị phong ấn hoàn toàn trong ${gate.titleVi}.`
      : `Vượt khe nứt vào ${gate.titleVi} gần ${gate.anchorCityNameVi}. Tiếng yêu gào vọng từ sâu bên trong.`,
    deltaVi: `${rankVi} · Uy áp ${session.threat}`
  });
  refreshGateView(state, session);
  state.activeSession = session;
  return { message: `Đã bước vào ${gate.titleVi}!`, daysAdvanced: 0 };
}

export function actGate(state, choiceKeyRaw) {
  ensureInteractiveState(state);
  const sim = ensureWorldSimState(state);
  const session = state.activeSession;
  if (!session || session.kind !== 'gate') throw new SimError('gate.none', 'Không có trận Liệt Phùng nào đang mở.');
  const key = String(choiceKeyRaw || '').trim();
  const cityId = state.player?.currentCityId ?? 1;
  const c = ensureCultivationState(state);

  if (key.startsWith('pill:')) {
    const used = useBagConsumable(state, key.slice(5));
    refreshGateView(state, session);
    return { message: used.message, daysAdvanced: 0 };
  }

  if (session.step === 4) {
    if (key === 'altar_accept') {
      state.player.stamina = Math.max(0, (state.player.stamina || 0) - 15);
      state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, 12));
      c.daoInsights = clamp((c.daoInsights || 0) + 2, 0, 99);
      const giftId = roll(state, 0, 1) === 0 ? 18 : 24;
      session.loot.items.push({ id: giftId, qty: 1 });
      let rootNote = '';
      if ((c.rootGrade || 1) < 4) {
        c.rootGrade += 1;
        rootNote = ' · Linh căn tiến hóa +1 bậc!';
      }
      return settleGateRewards(state, sim, session, true, `Khảo nghiệm Cảnh Trung Cảnh: +2 Ngộ đạo, +1 ${findItem(giftId)?.nameVi}${rootNote}`);
    }
    return settleGateRewards(state, sim, session, true, 'An toàn rút lui khỏi Tế Đàn Cổ Thần.');
  }

  if (key === 'retreat') {
    if (session.isRedGate) {
      throw new SimError('gate.red_locked', 'Huyết Môn đã phong ấn lối ra! Phải đánh bại Yêu Vương hoặc dùng Hộ Mạch Phù.');
    }
    session.loot.cash = Math.round(session.loot.cash * 0.5);
    session.loot.exp = Math.round(session.loot.exp * 0.5);
    return settleGateRewards(state, sim, session, false, 'Liệt phùng vẫn mở.');
  }

  let powerBonus = 0;
  let guaranteed = false;
  if (key === 'ward') {
    if (qtyAt(state, cityId, WARD_TALISMAN_ID) < 1) throw new SimError('bag.insufficient', 'Không có Hộ Mạch Phù.');
    addBagItem(state, cityId, WARD_TALISMAN_ID, -1);
    guaranteed = true;
    pushSessionBeat(session, {
      step: session.step,
      phaseVi: `Tầng ${session.step}`,
      actorVi: 'Ngươi',
      tone: 'positive',
      textVi: 'Kích hoạt Hộ Mạch Phù! Kim quang bừng sáng xua tan yêu khí cản lối.',
      deltaVi: '-1 Hộ Mạch Phù'
    });
  } else if (key === 'skill') {
    const spend = Math.min(15, c.spiritQi || 0);
    c.spiritQi = Math.max(0, (c.spiritQi || 0) - spend);
    const pathBoost = ['sword', 'body', 'talisman', 'formation'].includes(c.daoPath) ? 10 : 0;
    powerBonus = (spend >= 15 ? 22 : 10) + pathBoost;
    pushSessionBeat(session, {
      step: session.step,
      phaseVi: `Tầng ${session.step}`,
      actorVi: 'Ngươi',
      tone: 'info',
      textVi: `Ngưng tụ ${spend} linh khí phóng ra tuyệt chiêu xé rách trận yêu!`,
      deltaVi: `+${powerBonus} lực chiến`
    });
  } else if (key !== 'advance') {
    throw new SimError('gate.choice', `Lựa chọn không hợp lệ: ${key}`);
  }

  // Same Dao-path technique as the arena, applied on combat clashes without extra RNG.
  const isCombatAction = !guaranteed && (key === 'advance' || key === 'skill');
  const fieldFormation = isCombatAction ? consumeFieldFormationForCombat(state) : null;
  const daoEffect = isCombatAction ? applyDaoCombatTechnique(state) : null;
  const baseThreshold = Math.max(1, session.threat + (session.step - 1) * 8 + (daoEffect?.threatDelta ?? 0));
  const enemies = isCombatAction ? buildGateEncounter(state, session, baseThreshold) : null;
  const autoSkill = isCombatAction
    ? selectCombatSkill(state, {
      contextKey: `gate:${session.gateId}`,
      floor: session.step,
      preferredDaoTech: daoEffect ?? daoCombatTechnique(state),
      allowAuto: true,
      enemies,
    })
    : null;
  const autoSkillBonus = autoSkill?.source === 'equipped_skill' ? (autoSkill.powerBonus ?? 0) : 0;
  const effectiveMode = autoSkill?.targeting && autoSkill.targeting !== 'none'
    ? autoSkill.targeting
    : (key === 'skill' ? 'aoe' : (daoEffect ? skillTargeting(`dao:${daoEffect.path}`) : 'none'));
  const tacticalCut = enemies
    ? computeTacticalThresholdCut(enemies, {
      targetingMode: effectiveMode,
      effectMult: autoSkill?.effectMult ?? 1.0,
      guardCutRatio: autoSkill?.supportEffect?.guardCutRatio ?? 0,
    })
    : { mode: 'none', cut: 0, labelVi: '' };
  const biomeElement = isCombatAction ? resolveBiomeElement(findCity(session.anchorCityId), session.element) : null;
  const tb = computeTitleBonuses(state);
  const resBonuses = computeResistanceBonuses(state);
  const beastSupport = isCombatAction
    ? computeBeastTacticalSupport(state, { skillElement: autoSkill?.element ?? null, targetElement: biomeElement, baseThreshold })
    : null;
  const beastCut = beastSupport ? resolveBeastThreatCut(beastSupport, baseThreshold, { isBoss: session.step >= 3 }) : 0;
  if (beastSupport) beastSupport.cutAmount = beastCut;
  const resElementCut = isCombatAction ? Math.max(0, Math.trunc(Number(resBonuses.elementCuts?.[biomeElement]) || 0)) : 0;
  const appraisalCut = isCombatAction && tb.appraisalCutPct > 0 ? Math.round((baseThreshold * tb.appraisalCutPct) / 100) : 0;
  const formationThreshold = fieldFormation?.active ? Math.max(1, Math.round(baseThreshold * (1 - fieldFormation.thresholdCutPct / 100))) : baseThreshold;
  const formationCut = baseThreshold - formationThreshold;
  const threshold = Math.max(1, formationThreshold - tacticalCut.cut - beastCut - resElementCut - appraisalCut);
  const elemental = (isCombatAction && autoSkill?.element)
    ? computeElementalMatchup(autoSkill.element, biomeElement, autoSkill.mastery?.rank ?? 1, buildMatchupOptions(autoSkill))
    : null;
  const elementalDelta = elemental?.powerDelta ?? 0;
  const flameBonus = (isCombatAction && state.player?.flameTrib)
    ? (computeFlameCombatBonus(state, autoSkill?.element ?? null).combatBonus || 0)
    : 0;
  const myPower = computeCombatBreakdown(state, { withParty: true }).total + powerBonus + (fieldFormation?.active ? fieldFormation.combatBonus : 0) + (daoEffect?.powerDelta ?? 0) + autoSkillBonus + elementalDelta + (beastSupport?.synergyPower || 0) + flameBonus + roll(state, 1, 20);
  const gateModSeed = `${state?.meta?.seed ?? 1}:gate:${session.gateId ?? 0}:${session.step}:${session.rank ?? 'E'}:${session.isRedGate ? 1 : 0}`;
  const monsterMods = rollMonsterMods({
    seed: gateModSeed,
    danger: session.danger,
    isBoss: session.step >= 3,
    isElite: enemies.some((e) => e.role === 'elite'),
    isRedGate: session.isRedGate,
    ...(session.juiceExtraMods + session.celestialExtraMods > 0 ? { countOverride: Math.min(4, Math.floor(session.danger / 3) + (enemies.some((e) => e.role === 'elite') ? 1 : 0) + (session.step >= 3 ? 1 : 0) + (session.isRedGate ? 1 : 0) + session.juiceExtraMods + session.celestialExtraMods + (session.step >= 4 ? computePushDeeperScaling(session.step).extraMods : 0)) } : {}),
  });
  const playerAttackMods = computeCombatAffixModifiers(state);
  const baseLootScaling = computeMonsterLootScaling(monsterMods, playerAttackMods);
  const bonusIiq = (session.juiceIiqPct || 0) + (session.celestialIiqPct || 0);
  const lootScaling = { ...baseLootScaling, iiqPct: baseLootScaling.iiqPct + bonusIiq, quantityMult: Math.min(2.8, baseLootScaling.quantityMult + bonusIiq / 100) };
  const mitigation = isCombatAction
    ? resolveCombatMitigation({
      rawPlayerPower: myPower,
      rawEnemyThreat: threshold,
      enemyDefense: buildEnemyDefenseProfile({ danger: session.danger, element: biomeElement || 'thổ', isBoss: session.step >= 3, isRedGate: session.isRedGate, monsterMods }),
      playerDefense: buildPlayerDefenseProfile(state, {
        targetElement: biomeElement || 'thổ',
        autoSkill,
        elemental,
        flameBonus,
        beastSupport,
        fieldFormation,
        armorGrade: state?.player?.artifacts?.grades?.armor ?? 0,
        isBoss: session.step >= 3,
      }),
      skillElement: autoSkill?.element ?? null,
      secondaryElement: autoSkill?.secondaryElement ?? null,
      attackMods: playerAttackMods,
      monsterMods,
    })
    : null;
  const win = guaranteed || (mitigation ? mitigation.win : myPower >= threshold);
  const effectiveThreshold = mitigation?.effectiveEnemyThreat ?? threshold;
  const progressNotes = [];
  if (isCombatAction) {
    const heartDemonGain = applyFightHeartDemon(state, tb);
    awardBeastBattleXp(state, { won: win });
    const elementRes = GATE_ELEMENT_RESISTANCE[biomeElement];
    const resTitles = [];
    if (!win) resTitles.push(...(recordResistanceXp(state, 'pain', 10)?.newlyUnlockedTitles ?? []));
    if (elementRes) resTitles.push(...(recordResistanceXp(state, elementRes, 6)?.newlyUnlockedTitles ?? []));
    if (heartDemonGain > 0) progressNotes.push(`Sát nghiệp +${heartDemonGain} tâm ma`);
    const titleNote = formatUnlockedTitlesNote(resTitles).replace(/^ · /, '');
    if (titleNote) progressNotes.push(titleNote);
  }
  const supportResult = (autoSkill?.source === 'equipped_skill') ? applySupportSkillEffect(state, autoSkill) : null;
  const masteryUpdate = (autoSkill?.source === 'equipped_skill') ? recordSkillUse(state, autoSkill.code, win ? 10 : 6) : null;
  progressNotes.unshift(...combatProgressNotes(masteryUpdate));
  const daoNote = `${formatDaoCombatNote(daoEffect)}${progressNotes.length ? ` · ${progressNotes.join(' · ')}` : ''}`;
  const spendNotes = [];
  if (supportResult?.summaryVi) spendNotes.push(`Hộ thể: ${supportResult.summaryVi}`);
  if (fieldFormation?.active && fieldFormation.nameVi) spendNotes.push(fieldFormation.nameVi);
  if ((beastSupport?.synergyPower || 0) > 0) spendNotes.push(`Linh thú cộng hưởng +${beastSupport.synergyPower} lực`);
  if (beastCut > 0) spendNotes.push(`Linh thú kiềm chế -${beastCut} uy áp`);
  const fightTail = `${daoNote}${spendNotes.length ? ` · ${spendNotes.join(' · ')}` : ''}`;
  const clash = key === 'ward' ? null : buildCombatClash(state, {
    kind: 'gate',
    action: key,
    isSkillAction: key === 'skill',
    floor: session.step,
    titleVi: session.titleVi,
    stanceLabelVi: key === 'skill' ? 'Ngự Khí Tuyệt Sát' : 'Tiến Công Trực Diện',
    enemyName: gateFoeName(session),
    enemyGlyph: session.step >= 3 ? '王' : '妖',
    playerPower: myPower,
    enemyPower: effectiveThreshold,
    baseEnemyPower: baseThreshold,
    win,
    daoEffect,
    autoSkill,
    enemies,
    tacticalCut,
    elemental,
    supportResult,
    masteryUpdate,
    beastSupport,
    mitigation,
  });
  const withClash = (result) => (clash ? { ...result, clash } : result);

  if (!win) {
    let failFatigue = scaleDaoCombatFatigue(18, daoEffect, false);
    failFatigue = applyLoseFatigueCut(failFatigue, autoSkill);
    if (resBonuses.defeatFatigueCut > 0) failFatigue = Math.max(1, failFatigue - resBonuses.defeatFatigueCut);
    if (fieldFormation?.active) failFatigue = Math.max(0, failFatigue - fieldFormation.defeatFatigueCut);
    state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, failFatigue));
    const staminaLoss = Math.max(1, Math.round(16 * (1 - Math.max(0, Math.min(45, Number(clash?.battleSim?.staminaMitigationPct) || 0)) / 100)));
    state.player.stamina = Math.max(0, (state.player.stamina || 0) - staminaLoss);
    const partyNote = riskCompanion(state, session.titleVi);
    if (session.step === 3 && !session.isRedGate) {
      if (!fieldFormation?.woundDowngrade) resolveDefeatWound(state, 'minor', `bại trận tại ${session.titleVi}`);
      session.loot.cash = Math.round(session.loot.cash * 0.45);
      session.loot.exp = Math.round(session.loot.exp * 0.45);
      return withClash(settleGateRewards(state, sim, session, false, `Bị Yêu Vương đẩy lui.${partyNote}${fightTail}`));
    }
    pushSessionBeat(session, {
      step: session.step,
      phaseVi: `Tầng ${session.step} · Phản Kích`,
      actorVi: session.step === 3 ? 'Yêu Vương' : 'Yêu Vật',
      tone: 'danger',
      textVi: `Bị sát khí tầng ${session.step} đánh trúng, khí huyết chấn động mạnh.${partyNote}`,
      deltaVi: combatBeatDelta({
        win: false,
        stamina: state.player.stamina,
        maxStamina: state.player.maxStamina,
        fatigue: failFatigue,
        notes: progressNotes,
      }),
    });
    if (session.step < 3) {
      session.step += 1;
      session.narrativeVi = `Vết thương rát buốt nhưng ngươi đã đột phá sang tầng ${session.step}!`;
      refreshGateView(state, session);
      return withClash({ message: `Chịu phản kích ở tầng ${session.step - 1}, gắng tiến sang tầng ${session.step}!${partyNote}${fightTail}`, daysAdvanced: 0 });
    }
    resolveDefeatWound(state, fieldFormation?.woundDowngrade ? 'minor' : 'major', `thất thủ trong Huyết Môn ${session.titleVi}`);
    return withClash(settleGateRewards(state, sim, session, false, `Thất bại trước Yêu Vương Huyết Môn, bị hất văng ra ngoài!${partyNote}${fightTail}`));
  }

  // Floor victory!
  const victoryModNotes = [];
  if (monsterMods?.rarity === 'rare' || monsterMods?.rarity === 'ancient' || session.step >= 3) {
    const sealDrop = grantSealDrop(state, `${state?.meta?.seed ?? 1}:gate:${session.id ?? session.step}`, { rarity: monsterMods?.rarity, isBoss: session.step >= 3 });
    if (sealDrop?.noteVi) victoryModNotes.push(sealDrop.noteVi);
  }
  if (isCombatAction) {
    session.maxScrollBonusPermille = Math.max(session.maxScrollBonusPermille || 0, Math.round((lootScaling.scrollChanceMult - 1) * 1000));
    session.maxRarityBonusPct = Math.max(session.maxRarityBonusPct || 0, Math.round((lootScaling.rarityMult - 1) * 100));
    if (monsterMods.count > 0) victoryModNotes.push(`[${monsterMods.rarityVi} · Rơi ×${lootScaling.quantityMult.toFixed(2)}]`);
  if (monsterMods.rarity === 'ancient') { const ancient = recordAncientKill(state); if (ancient.unlocked) victoryModNotes.push('Mở khóa Sát Yêu Cổ Đại'); }
    if (lootScaling.bonusEssence > 0) {
      state.player.workshop = { ...(state.player.workshop || {}), artifactEssence: (Number(state.player.workshop?.artifactEssence) || 0) + lootScaling.bonusEssence };
      victoryModNotes.push(`+${lootScaling.bonusEssence} Khí Tinh Hoa`);
    }
    if (playerAttackMods.leechHpPct > 0) {
      const maxStamina = Math.max(1, Number(state.player?.maxStamina ?? 120));
      const curStamina = Math.max(0, Number(state.player?.stamina ?? maxStamina));
      const heal = Math.max(1, Math.round((mitigation?.effectivePlayerDamage ?? myPower) * playerAttackMods.leechHpPct / 100));
      const nextStamina = Math.min(maxStamina, curStamina + heal);
      state.player.stamina = nextStamina;
      if (typeof state.player?.hp === 'number') {
        const maxHp = Math.max(1, Number(state.player?.maxHp ?? maxStamina));
        state.player.hp = Math.min(maxHp, Math.max(0, state.player.hp) + heal);
      }
      if (nextStamina > curStamina) victoryModNotes.push(`Hấp huyết +${nextStamina - curStamina}`);
    }
    if (playerAttackMods.qiOnKill > 0 && state.cultivation) {
      const maxQi = Math.max(1, Number(state.cultivation.maxSpiritQi ?? 30));
      const curQi = Math.max(0, Number(state.cultivation.spiritQi) || 0);
      const nextQi = Math.min(maxQi, curQi + playerAttackMods.qiOnKill);
      state.cultivation.spiritQi = nextQi;
      if (nextQi > curQi) victoryModNotes.push(`+${nextQi - curQi} linh khí`);
    }
  }
  const victoryTail = `${fightTail}${victoryModNotes.length ? ` · ${victoryModNotes.join(' · ')}` : ''}`;
  session.loot.cash += Math.round(session.baseCash * 0.25 * (daoEffect?.extraCashMult ?? 1) * (isCombatAction ? lootScaling.quantityMult : 1));
  session.loot.exp += Math.round(session.baseExp * 0.25);
  if (session.step < 3) {
    pushSessionBeat(session, {
      step: session.step,
      phaseVi: `Tầng ${session.step} · Phá Trận`,
      actorVi: 'Ngươi',
      tone: 'positive',
      textVi: `Quét sạch yêu vật tầng ${session.step}, tiếp tục tiến sâu vào lõi Liệt Phùng.`,
      deltaVi: guaranteed ? 'Phù ấn' : combatBeatDelta({
        win: true,
        stamina: state.player.stamina,
        maxStamina: state.player.maxStamina,
        notes: [...progressNotes, ...victoryModNotes],
      }),
    });
    session.step += 1;
    session.narrativeVi = session.step === 3
      ? `Chạm trán Yêu Vương Đàn Chủ của ${session.titleVi}! Trảm hạ nó để phong ấn khe nứt!`
      : `Tiến sâu vào Hành Lang Liệt Phùng. Uy áp yêu khí đậm đặc hơn!`;
    refreshGateView(state, session);
    return withClash({ message: `Vượt tầng ${session.step - 1}, tiến sang tầng ${session.step}!${victoryTail}`, daysAdvanced: 0 });
  }

  // Boss defeated!
  const coreQty = session.isRedGate ? 2 : 1;
  session.loot.items.push({ id: session.coreItemId, qty: coreQty });
  const anchor = findCity(session.anchorCityId);
  if (anchor?.resourceNodes?.[0]) {
    const extraBonus = isCombatAction && lootScaling.extraDropChance > 0 && ((hash32(`${gateModSeed}|extra_drop`) % 1000) / 1000) < lootScaling.extraDropChance ? 1 : 0;
    session.loot.items.push({ id: anchor.resourceNodes[0], qty: 1 + extraBonus });
    if (extraBonus) victoryModNotes.push(`Rơi thêm +1 ${findItem(anchor.resourceNodes[0])?.nameVi || 'vật liệu'}`);
  }
  const finalTail = `${fightTail}${victoryModNotes.length ? ` · ${victoryModNotes.join(' · ')}` : ''}`;

  if (session.hasDoubleDungeon) {
    session.step = 4;
    session.totalSteps = 4;
    session.narrativeVi = 'Tường đá nứt toác phía sau Yêu Vương — một Tế Đàn Cổ Thần hiện ra! Đây là Cảnh Trung Cảnh cực hiếm!';
    pushSessionBeat(session, {
      step: 3,
      phaseVi: 'Dị Biến · Cảnh Trung Cảnh',
      actorVi: 'Tế Đàn Cổ Thần',
      tone: 'epic',
      textVi: 'Vách đá sau lưng Yêu Vương vỡ toác, để lộ Tế Đàn Cổ Thần ẩn chứa khảo nghiệm thượng cổ!',
      deltaVi: `+${coreQty} ${findItem(session.coreItemId)?.nameVi}`
    });
    refreshGateView(state, session);
    return withClash({ message: `Hạ gục Yêu Vương! Bất ngờ phát hiện Cảnh Trung Cảnh!${finalTail}`, daysAdvanced: 0 });
  }

  return withClash(settleGateRewards(state, sim, session, true, `Thu ${coreQty} ${findItem(session.coreItemId)?.nameVi}!${finalTail}`));
}

/** 6 bespoke ink-wash gate portal archetypes in public/assets/scenes/realms/. */
export const GATE_ART_CODES = Object.freeze([
  'gate_beast_den',
  'gate_frost_cavern',
  'gate_ancient_tomb',
  'gate_thunder_rift',
  'gate_red_portal',
  'gate_void_abyss',
]);

export function gateArtCode(gate) {
  const title = String(gate?.titleVi ?? '');
  if (gate?.isRedGate || /Huyết|Viêm Long/i.test(title)) return 'gate_red_portal';
  if (gate?.rank === 'S' || /Hư Không|Hỗn Độn|Thần Ma|Thiên Đạo|Vạn Cốt/i.test(title)) return 'gate_void_abyss';
  if (/Băng|Hàn|Thủy/i.test(title) || gate?.element === 'azure') return 'gate_frost_cavern';
  if (/Lôi|Cửu U/i.test(title) || gate?.element === 'violet') return 'gate_thunder_rift';
  if (/Kiếm|Mộ|Phế Tích|Đàn/i.test(title) || gate?.element === 'gold') return 'gate_ancient_tomb';
  return 'gate_beast_den';
}

/** Open gates: red ones first, then by days left; among equals the ones within the player's strength. */
export function renderGatesSection(state) {
  const sim = ensureWorldSimState(state);
  ensureInitialGates(state);
  const dayNow = state.clock?.dayIndex ?? 0;
  const tier = state.cultivation?.realmTier ?? 0;
  const daysLeft = (g) => Math.max(0, (g.expiresDay ?? dayNow) - dayNow);
  const reach = (g) => Math.max(0, gateGrade(g.rank).realmTier - tier); // gates the player can handle come first
  const gates = [...sim.gates].sort((a, b) => reach(a) - reach(b)
    || Number(Boolean(b.isRedGate)) - Number(Boolean(a.isRedGate))
    || daysLeft(a) - daysLeft(b)
    || gateGrade(a.rank).realmTier - gateGrade(b.rank).realmTier
    || a.id - b.id);
  const rows = gates.map((g) => {
    const meta = gateMeta(g.rank);
    const grade = gateGrade(g.rank);
    const fit = gateFit(g.rank, tier);
    const left = daysLeft(g);
    const title = g.titleVi.replace('[Huyết] ', 'Huyết Môn · '); // saves made before the rename
    const core = findItem(meta.coreItemId)?.nameVi || 'Yêu Hạch';
    return {
      key: `gate:${g.id}`,
      cells: [
        title,
        grade.titleVi,
        g.anchorCityNameVi,
        left <= URGENT_DAYS ? `Gấp: còn ${left} ngày` : `Còn ${left} ngày`,
        `${Math.round(meta.baseCash * (g.isRedGate ? 1.6 : 1))} linh thạch`
      ],
      commands: [{ id: `gate:enter:${g.id}`, label: 'Tiến vào', kind: fit.code === 'fit' ? 'Primary' : 'Secondary', requiresQuantity: false, hasPreview: true, cost: null }],
      title,
      art: gateArtCode(g),
      flag: { text: fit.text, tone: fit.tone },
      details: [
        { label: 'Yêu hạch', value: `${g.isRedGate ? 2 : 1} ${core}` },
        { label: 'Dị tượng', value: g.isRedGate ? 'Huyết Môn, vào rồi không có đường lui' : g.hasDoubleDungeon ? 'Khí tức lạ, có thể ẩn cơ duyên kép' : 'Không có' },
        { label: 'Mô tả', value: g.loreVi }
      ],
      rarityHint: g.rank === 'S' || g.isRedGate ? 'legendary' : g.rank === 'A' || g.rank === 'B' ? 'epic' : g.rank === 'C' ? 'rare' : 'uncommon',
      isMuted: false,
      isMore: fit.code === 'beyond',
      focusCityId: g.anchorCityId,
      focusGateId: g.id,
      tags: ['gate'],
      progress: { value: Math.max(0, meta.durationDays - left), max: Math.max(1, meta.durationDays), label: 'Yêu triều tích tụ (ngày)' }
    };
  });
  return {
    heading: 'Liệt phùng đang mở',
    columns: ['Liệt phùng', 'Phẩm giai', 'Gần thành', 'Thời hạn', 'Thưởng'],
    rows,
    moreLabel: 'Liệt phùng quá sức',
    emptyText: rows.length > 0 ? 'Chưa có liệt phùng nào vừa sức.' : 'Thiên hạ tạm yên, chưa có liệt phùng nào mở.',
    viewMode: 'DefaultTable'
  };
}

export function executeGateCommand(state, commandId) {
  const parts = String(commandId || '').split(':');
  if (parts[0] === 'gate' && parts[1] === 'enter') return enterGate(state, parts[2]);
  if (parts[0] === 'gate' && parts[1] === 'act') return actGate(state, parts.slice(2).join(':'));
  throw new SimError('gate.unknown', `Lệnh Liệt Phùng không hợp lệ: ${commandId}`);
}
