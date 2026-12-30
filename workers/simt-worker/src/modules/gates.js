/** Solo Leveling-style dynamic Rift Gates (Rank E..S, Red Gate, Double Dungeon, Dungeon Break & NPC Clears). */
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
import { CITIES, CULTIVATION_TIERS, GATE_RANKS, WORLD_CANVAS, findCity } from '../core/world-data.js';
import { HERO_NPCS } from './character-data.js';
import { findItem } from './economy-data.js';
import { awardGuildXp } from './guilds.js';
import { computeCombatBreakdown } from './character-power.js';
import { ensureNpcStates, recordKarmaAction } from './world-sim.js';
import { pushSessionBeat } from './event-beats.js';

const MIN_GATES = 5;
const MAX_GATES = 7;
const WARD_TALISMAN_ID = 28;
const RANK_ORDER = ['E', 'D', 'C', 'B', 'A', 'S'];
const GATE_ELEMENTS = ['jade', 'azure', 'violet', 'gold', 'crimson'];

const GATE_NAME_POOL = {
  E: ['Thanh Lang Huyệt', 'Thạch Yêu Liệt Phùng', 'U Trạch Thú Động', 'Mộc Linh Khe Nứt'],
  D: ['Thiết Giáp Thử Huyệt', 'Hàn Băng Địa Quật', 'Xích Xà Khe Núi', 'Phế Tích Tán Tu'],
  C: ['Huyền Thủy Mê Trận', 'Huyết Ảnh Ma Môn', 'Cổ Kiếm Mộ Khẩu', 'Thanh Lôi Trận Huyệt'],
  B: ['Vạn Cốt Ma Quật', 'Viêm Long Địa Mạch', 'Bắc Minh Hàn Phùng', 'Thiên Sát Cổ Mộ'],
  A: ['Thần Ma Đoạn Giới', 'Cửu U Ma Môn', 'Lôi Đình Cấm Huyệt', 'Huyết Hải Thần Đàn'],
  S: ['Thái Cổ Hư Không Môn', 'Hỗn Độn Ma Uyên', 'Vạn Kiếp Long Mộ', 'Thiên Đạo Đoạn Mạch']
};

const GATE_OFFSETS = [
  [-74, -52], [78, -46], [-66, 62], [72, 58], [0, -82], [90, 8], [-88, 12], [28, 84]
];

function clamp(v, min, max) {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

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

function logChronicle(state, title, narrative, cityId = null) {
  if (!Array.isArray(state.chronicle)) state.chronicle = [];
  const cid = cityId ?? state.player?.currentCityId ?? 1;
  state.chronicle.push({
    dayIndex: state.clock?.dayIndex ?? 0,
    dateShort: formatDateShort(state.clock),
    title,
    narrative,
    cityId: cid,
    nameVi: findCity(cid)?.nameVi ?? ''
  });
  if (state.chronicle.length > 120) state.chronicle.splice(0, state.chronicle.length - 120);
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

  const anchor = (anchorCityId && findCity(anchorCityId))
    ? findCity(anchorCityId)
    : CITIES[roll(state, 0, CITIES.length - 1)];

  const usedOffsets = GATE_OFFSETS[id % GATE_OFFSETS.length];
  const wx = clamp(anchor.x + WORLD_CANVAS.offsetX + usedOffsets[0], 100, WORLD_CANVAS.width - 100);
  const wy = clamp(anchor.y + WORLD_CANVAS.offsetY + usedOffsets[1], 100, WORLD_CANVAS.height - 100);

  const pool = GATE_NAME_POOL[meta.rank] ?? GATE_NAME_POOL.E;
  const baseName = pool[roll(state, 0, pool.length - 1)];
  const isRedGate = forceRed || (['C', 'B', 'A', 'S'].includes(meta.rank) && roll(state, 1, 100) <= 14);
  const hasDoubleDungeon = forceDouble || roll(state, 1, 100) <= 16;

  const gate = {
    id,
    rank: meta.rank,
    minRealmTier: meta.minRealmTier,
    danger: meta.danger,
    titleVi: isRedGate ? `[Huyết] ${baseName}` : baseName,
    anchorCityId: anchor.id,
    anchorCityNameVi: anchor.nameVi,
    x: wx,
    y: wy,
    spawnDay: dayNow,
    expiresDay: dayNow + meta.durationDays,
    isRedGate,
    hasDoubleDungeon,
    element: isRedGate ? 'crimson' : GATE_ELEMENTS[roll(state, 0, GATE_ELEMENTS.length - 1)],
    loreVi: isRedGate
      ? `Huyết Môn cấp ${meta.rank} khóa chặt lối thoát gần ${anchor.nameVi}. Phải hạ Yêu Vương hoặc dùng Hộ Mạch Phù phá không!`
      : `Liệt phùng không gian cấp ${meta.rank} nứt mở gần ${anchor.nameVi}. Dọn sạch trước hạn kẻo xảy ra Bạo Động Yêu Triều!`,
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
  for (const r of presets) {
    const candidate = CITIES[roll(state, 0, CITIES.length - 1)];
    spawnSingleGate(state, sim, { rank: r, anchorCityId: candidate.id === startId ? 1 : candidate.id, forceRed: false });
  }
  return sim.gates;
}

function pickWeightedRank(state) {
  const tier = clamp(Math.trunc(state.cultivation?.realmTier || 0), 0, 5);
  const sim = ensureWorldSimState(state);
  const hasEasy = sim.gates.some((g) => g.rank === 'E' || g.rank === 'D');
  if (!hasEasy) return roll(state, 0, 1) === 0 ? 'E' : 'D';
  const spread = roll(state, -1, 1);
  const idx = clamp(tier + spread, 0, RANK_ORDER.length - 1);
  return RANK_ORDER[idx];
}

export function tickGateDays(state, days) {
  const span = Math.max(0, Math.trunc(Number(days) || 0));
  if (span <= 0) return;
  const sim = ensureWorldSimState(state);
  ensureInitialGates(state);
  ensureNpcStates(sim);
  const dayNow = state.clock?.dayIndex ?? 0;

  // 1. Check Dungeon Break (expired gates)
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
        reasonVi: `Bạo động Liệt Phùng cấp ${g.rank} (${g.titleVi})`,
        expiresDay: dayNow + 8
      };
      logChronicle(
        state,
        `BẠO ĐỘNG CỔNG CẤP ${g.rank}`,
        `${g.titleVi} gần ${g.anchorCityNameVi} không ai dọn kịp, yêu triều tràn ra! Giá vật tư tăng mạnh 8 ngày.`,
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
        titleVi: `Bạo động cổng ${g.rank} tại ${g.anchorCityNameVi}`,
        bodyVi: `${g.titleVi} quá hạn phát sinh yêu triều, giá vật tư tăng vọt.`,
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
        return loc === g.anchorCityId && (st?.realmTier ?? 1) >= (g.minRealmTier ?? 0);
      });
      if (candidate && roll(state, 1, 100) <= 35) {
        const st = sim.npcStates?.[candidate.id] ?? sim.npcStates?.[String(candidate.id)];
        if (st) st.exp = (st.exp || 0) + 20;
        logChronicle(
          state,
          `${candidate.nameVi} dọn Cổng Cấp ${g.rank}`,
          `${candidate.nameVi} đã tiêu diệt Yêu Vương bên trong ${g.titleVi} gần ${g.anchorCityNameVi}.`,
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
          titleVi: `${candidate.nameVi} dọn ${g.titleVi}`,
          bodyVi: `Tiêu diệt Yêu Vương cấp ${g.rank} gần ${g.anchorCityNameVi}.`,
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
    spawnSingleGate(state, sim, { rank: pickWeightedRank(state) });
  }
  if (sim.gates.length < MAX_GATES && roll(state, 1, 100) <= Math.min(45, span * 8)) {
    spawnSingleGate(state, sim, { rank: pickWeightedRank(state) });
  }
}

function refreshGateView(state, session) {
  const cityId = state.player?.currentCityId ?? 1;
  const hasWard = qtyAt(state, cityId, WARD_TALISMAN_ID) > 0;
  const power = computeCombatBreakdown(state).total;

  if (session.step === 4) {
    session.subtitleVi = 'Song Trọng Bí Cảnh · Tế Đàn Cổ Thần';
    session.metrics = [
      { label: 'Chiến lợi phẩm', value: `${session.loot.cash} quan`, tone: 'Positive' },
      { label: 'Tu Vi gom', value: `+${session.loot.exp}`, tone: 'Positive' },
      { label: 'Bí Ẩn', value: 'Tế Đàn Cổ', tone: 'Warning' }
    ];
    session.choices = [
      { commandId: 'gate:act:altar_accept', label: 'Tiếp nhận Khảo Nghiệm', desc: 'Tốn 15 thể lực & +12 mệt -> +2 Ngộ đạo, kỳ bảo hiếm, cơ hội +1 bậc Linh Căn!', tone: 'Primary', screenId: 'world.realms' },
      { commandId: 'gate:act:altar_leave', label: 'Đóng Cổng Rút Lui', desc: 'Giữ trọn 100% chiến lợi phẩm Yêu Vương an toàn.', tone: 'Secondary', screenId: 'world.realms' }
    ];
    return;
  }

  const floorLabels = ['', 'Tầng 1: Cửa Khẩu Yêu Huyệt', 'Tầng 2: Hành Lang Liệt Phùng', 'Tầng 3: Yêu Vương Đàn Chủ'];
  session.subtitleVi = `${floorLabels[session.step] || ''} · Cấp ${session.rank}${session.isRedGate ? ' (Huyết Môn)' : ''}`;
  session.metrics = [
    { label: 'Chiến lực bạn', value: String(power), tone: power >= session.threat ? 'Positive' : 'Warning' },
    { label: 'Uy áp Cổng', value: String(session.threat), tone: 'Warning' },
    { label: 'Thưởng tạm giữ', value: `${session.loot.cash}q`, tone: 'Positive' }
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
    desc: session.isRedGate ? 'Huyết Môn đã khóa lối ra! Cần thắng Yêu Vương hoặc dùng Hộ Mạch Phù.' : 'Giữ 50% thưởng hiện tại và rời cổng.',
    tone: 'Danger',
    screenId: 'world.realms'
  });
  session.choices = choices;
}

function settleGateRewards(state, sim, session, clearedBoss, extraNote = '') {
  const c = ensureCultivationState(state);
  const cityId = state.player?.currentCityId ?? 1;
  const loot = session.loot;
  c.cultivationExp = clamp((c.cultivationExp || 0) + Math.round(loot.exp), 0, 2500);
  syncSubStage(state, CULTIVATION_TIERS);
  if (loot.cash > 0) {
    payLiquid(state, Math.round(loot.cash), 'GATE.CLEAR', `Chiến lợi phẩm ${session.titleVi}`, 'world');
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
    recordKarmaAction(state, { virtueDelta: 6, delayDays: 6, reasonVi: `Dọn sạch ${session.titleVi}` });
  }
  advanceClockLocal(state, 1);
  state.activeSession = null;
  const itemText = loot.items.map((it) => `${it.qty} ${findItem(it.id)?.nameVi || `#${it.id}`}`).join(', ');
  logChronicle(
    state,
    clearedBoss ? `Chinh phục ${session.titleVi}` : `Rời ${session.titleVi}`,
    `Thu +${Math.round(loot.cash)} quan, +${Math.round(loot.exp)} Tu Vi${itemText ? `, ${itemText}` : ''}.${extraNote ? ` ${extraNote}` : ''}`,
    session.anchorCityId
  );
  return {
    message: `${clearedBoss ? `Đã dọn sạch ${session.titleVi}!` : `Đã rút khỏi ${session.titleVi}.`} +${Math.round(loot.cash)} quan, +${Math.round(loot.exp)} Tu Vi${itemText ? `, ${itemText}` : ''}.${extraNote ? ` ${extraNote}` : ''}`,
    daysAdvanced: 1
  };
}

export function enterGate(state, gateIdRaw) {
  ensureInteractiveState(state);
  if (state.activeSession) {
    throw new SimError('session.active', `Hãy hoàn tất '${state.activeSession.titleVi}' trước.`);
  }
  const sim = ensureWorldSimState(state);
  const gate = sim.gates.find((g) => String(g.id) === String(gateIdRaw));
  if (!gate) throw new SimError('gate.not_found', 'Liệt phùng này đã đóng hoặc được danh sĩ khác dọn sạch.');
  if ((state.player?.fatigue ?? 0) >= 92) throw new SimError('gate.fatigue', 'Mệt ≥92%, hãy nghỉ trước khi vào Cổng.');
  if ((state.player?.stamina ?? 0) < 12) throw new SimError('gate.stamina', 'Cần tối thiểu 12 thể lực để tiến vào Liệt Phùng.');

  const meta = gateMeta(gate.rank);
  const cashMult = gate.isRedGate ? 1.6 : 1.0;
  const expMult = gate.isRedGate ? 1.5 : 1.0;
  const session = {
    kind: 'gate',
    titleVi: gate.titleVi,
    subtitleVi: '',
    step: 1,
    totalSteps: 3,
    gateId: gate.id,
    rank: gate.rank,
    danger: gate.danger,
    isRedGate: Boolean(gate.isRedGate),
    hasDoubleDungeon: Boolean(gate.hasDoubleDungeon),
    anchorCityId: gate.anchorCityId,
    threat: 28 + gate.danger * 18 + (gate.isRedGate ? 14 : 0),
    loot: {
      cash: Math.round(meta.baseCash * 0.35 * cashMult),
      exp: Math.round(meta.baseExp * 0.35 * expMult),
      items: []
    },
    coreItemId: meta.coreItemId,
    baseCash: Math.round(meta.baseCash * cashMult),
    baseExp: Math.round(meta.baseExp * expMult),
    narrativeVi: gate.isRedGate
      ? `Vừa bước qua khe nứt, cổng đỏ sầm đóng kín sau lưng! Huyết Môn cấp ${gate.rank} không cho đường lui!`
      : `Tiến vào ${gate.titleVi} (Cấp ${gate.rank}). Yêu khí cuồn cuộn trước mặt — hạ Yêu Vương ở tầng 3 để đóng cổng!`,
    log: [],
    beats: [],
    metrics: [],
    choices: []
  };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: gate.isRedGate ? 'Huyết Môn' : 'Nhập Cổng',
    actorVi: gate.titleVi,
    tone: gate.isRedGate ? 'danger' : 'info',
    textVi: gate.isRedGate
      ? `Cổng đỏ đóng sập sau lưng! Đường lui bị phong ấn hoàn toàn trong ${gate.titleVi}.`
      : `Vượt khe nứt vào ${gate.titleVi} gần ${gate.anchorCityNameVi}. Tiếng yêu gào vọng từ sâu bên trong.`,
    deltaVi: `Cấp ${gate.rank} · Uy áp ${session.threat}`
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

  if (session.step === 4) {
    if (key === 'altar_accept') {
      state.player.stamina = Math.max(0, (state.player.stamina || 0) - 15);
      state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + 12);
      c.daoInsights = clamp((c.daoInsights || 0) + 2, 0, 99);
      const giftId = roll(state, 0, 1) === 0 ? 18 : 24;
      session.loot.items.push({ id: giftId, qty: 1 });
      let rootNote = '';
      if ((c.rootGrade || 1) < 4) {
        c.rootGrade += 1;
        rootNote = ' · Linh căn tiến hóa +1 bậc!';
      }
      return settleGateRewards(state, sim, session, true, `Khảo nghiệm Song Trọng Bí Cảnh: +2 Ngộ đạo, +1 ${findItem(giftId)?.nameVi}${rootNote}`);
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

  const myPower = computeCombatBreakdown(state).total + powerBonus + roll(state, 1, 20);
  const threshold = session.threat + (session.step - 1) * 8;
  const win = guaranteed || myPower >= threshold;

  if (!win) {
    state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + 18);
    state.player.stamina = Math.max(0, (state.player.stamina || 0) - 16);
    if (session.step === 3 && !session.isRedGate) {
      session.loot.cash = Math.round(session.loot.cash * 0.45);
      session.loot.exp = Math.round(session.loot.exp * 0.45);
      return settleGateRewards(state, sim, session, false, `Bị Yêu Vương đẩy lui (${myPower} vs ${threshold}).`);
    }
    pushSessionBeat(session, {
      step: session.step,
      phaseVi: `Tầng ${session.step} · Phản Kích`,
      actorVi: session.step === 3 ? 'Yêu Vương' : 'Yêu Vật',
      tone: 'danger',
      textVi: `Bị sát khí tầng ${session.step} đánh trúng, khí huyết chấn động mạnh.`,
      deltaVi: `${myPower} vs ${threshold} · +18 mệt`
    });
    if (session.step < 3) {
      session.step += 1;
      session.narrativeVi = `Vết thương rát buốt nhưng ngươi đã đột phá sang tầng ${session.step}!`;
      refreshGateView(state, session);
      return { message: `Chịu phản kích ở tầng ${session.step - 1}, gắng tiến sang tầng ${session.step}!`, daysAdvanced: 0 };
    }
    return settleGateRewards(state, sim, session, false, 'Thất bại trước Yêu Vương Huyết Môn, bị hất văng ra ngoài!');
  }

  // Floor victory!
  session.loot.cash += Math.round(session.baseCash * 0.25);
  session.loot.exp += Math.round(session.baseExp * 0.25);
  if (session.step < 3) {
    pushSessionBeat(session, {
      step: session.step,
      phaseVi: `Tầng ${session.step} · Phá Trận`,
      actorVi: 'Ngươi',
      tone: 'positive',
      textVi: `Dọn sạch yêu vật tầng ${session.step}, tiếp tục tiến sâu vào lõi Liệt Phùng.`,
      deltaVi: guaranteed ? 'Phù ấn' : `${myPower} vs ${threshold}`
    });
    session.step += 1;
    session.narrativeVi = session.step === 3
      ? `Chạm trán Yêu Vương Đàn Chủ của ${session.titleVi}! Trảm hạ nó để đóng cổng!`
      : `Tiến sâu vào Hành Lang Liệt Phùng. Uy áp yêu khí đậm đặc hơn!`;
    refreshGateView(state, session);
    return { message: `Vượt tầng ${session.step - 1}, tiến sang tầng ${session.step}!`, daysAdvanced: 0 };
  }

  // Boss defeated!
  const coreQty = session.isRedGate ? 2 : 1;
  session.loot.items.push({ id: session.coreItemId, qty: coreQty });
  const anchor = findCity(session.anchorCityId);
  if (anchor?.resourceNodes?.[0]) {
    session.loot.items.push({ id: anchor.resourceNodes[0], qty: 1 });
  }

  if (session.hasDoubleDungeon) {
    session.step = 4;
    session.totalSteps = 4;
    session.narrativeVi = 'Tường đá nứt toác phía sau Yêu Vương — một Tế Đàn Cổ Thần hiện ra! Đây là Song Trọng Bí Cảnh cực hiếm!';
    pushSessionBeat(session, {
      step: 3,
      phaseVi: 'Dị Biến · Song Trọng',
      actorVi: 'Tế Đàn Cổ Thần',
      tone: 'epic',
      textVi: 'Vách đá sau lưng Yêu Vương vỡ toác, để lộ Tế Đàn Cổ Thần ẩn chứa khảo nghiệm thượng cổ!',
      deltaVi: `+${coreQty} ${findItem(session.coreItemId)?.nameVi}`
    });
    refreshGateView(state, session);
    return { message: 'Hạ gục Yêu Vương! Bất ngờ phát hiện Song Trọng Bí Cảnh!', daysAdvanced: 0 };
  }

  return settleGateRewards(state, sim, session, true, `Thu ${coreQty} ${findItem(session.coreItemId)?.nameVi}!`);
}

export function renderGatesSection(state) {
  const sim = ensureWorldSimState(state);
  ensureInitialGates(state);
  const dayNow = state.clock?.dayIndex ?? 0;
  const tier = state.cultivation?.realmTier ?? 0;
  const rows = sim.gates.map((g) => {
    const meta = gateMeta(g.rank);
    const left = Math.max(0, (g.expiresDay ?? dayNow) - dayNow);
    const ready = tier >= (g.minRealmTier ?? 0);
    return {
      cells: [
        `${g.titleVi} (Cấp ${g.rank})`,
        g.anchorCityNameVi,
        left <= 3 ? `KHẨN: ${left} ngày` : `Còn ${left} ngày`,
        `${meta.baseCash}q · ${findItem(meta.coreItemId)?.nameVi || 'Yêu Hạch'}`
      ],
      commands: [{ id: `gate:enter:${g.id}`, label: 'Vào Cổng', kind: g.isRedGate ? 'Danger' : 'Primary', requiresQuantity: false, hasPreview: true, cost: `Cấp ${g.rank}` }],
      title: g.titleVi,
      details: [
        { label: 'Xếp hạng', value: meta.titleVi },
        { label: 'Mô tả', value: g.loreVi },
        { label: 'Biến dị', value: g.isRedGate ? 'Huyết Môn (khóa đường lui)' : g.hasDoubleDungeon ? 'Bí ẩn (có thể chứa cơ duyên kép)' : 'Liệt phùng thường' }
      ],
      rarityHint: g.rank === 'S' || g.isRedGate ? 'legendary' : g.rank === 'A' || g.rank === 'B' ? 'epic' : g.rank === 'C' ? 'rare' : 'uncommon',
      isMuted: false,
      focusCityId: g.anchorCityId,
      focusGateId: g.id,
      tags: ['gate', ...(ready ? ['ready'] : [])],
      progress: { value: Math.max(0, meta.durationDays - left), max: Math.max(1, meta.durationDays), label: 'Áp lực bạo động' }
    };
  });
  return {
    heading: `Liệt Phùng Bí Cảnh Đang Mở (${sim.gates.length})`,
    columns: ['Cổng / Cấp', 'Gần Thành', 'Hạn Bạo Động', 'Phần Thưởng'],
    rows,
    viewMode: 'DefaultTable'
  };
}

export function executeGateCommand(state, commandId) {
  const parts = String(commandId || '').split(':');
  if (parts[0] === 'gate' && parts[1] === 'enter') return enterGate(state, parts[2]);
  if (parts[0] === 'gate' && parts[1] === 'act') return actGate(state, parts[2]);
  throw new SimError('gate.unknown', `Lệnh Liệt Phùng không hợp lệ: ${commandId}`);
}
