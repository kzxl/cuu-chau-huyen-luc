/** Living NPC 2.0: 2-way interactive proposals, VKTT multi-beat encounters, memory, ally/rival ripple, roaming specialty stalls, and world feed. */
import { createRng } from '../core/rng.js';
import { formatDateShort } from '../core/clock.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import {
  SimError,
  ensureCultivationState,
  ensureGuildAndFavorState,
  ensureWorldSimState,
  syncSubStage
} from '../core/state.js';
import { CITIES, CULTIVATION_TIERS, GATE_RANKS, citiesNear, findCity } from '../core/world-data.js';
import { clampFinite as clamp, logChronicle } from '../core/state-utils.js';
import {
  HERO_NPCS,
  findHero,
  getNpcPersona,
  getNpcRelations
} from './character-data.js';
import { findItem } from './economy-data.js';
import { scaleFatigueGain } from './constitutions.js';
import { awardGuildXp } from './guilds.js';
import { computeCombatBreakdown } from './character-power.js';
import { adjustNpcGrudge, ensureNpcStates, getNpcDynamicState } from './world-sim.js';
import { gateGrade } from './gates.js';
import { pushSessionBeat } from './event-beats.js';

const MAX_PROPOSALS = 4;
const MAX_WORLD_FEED = 24;
const MAX_MEMORIES = 5;
const WARD_TALISMAN_ID = 28;

const STALL_STOCK_BY_PATH = {
  alchemy: [25, 11],
  forging: [16, 31],
  beast: [33, 29],
  sword: [16, 34],
  formation: [28, 30],
  merchant: [12, 32],
  talisman: [17, 28],
  body: [11, 34]
};

function int(value, fallback = 0) {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? n : fallback;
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
  return Math.max(0, int(bag[itemId] ?? bag[String(itemId)], 0));
}

function addBagItem(state, cityId, itemId, delta) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const next = qtyAt(state, cityId, itemId) + int(delta, 0);
  if (next < 0) throw new SimError('bag.insufficient', 'Hành trang không đủ vật phẩm.');
  if (next === 0) {
    delete state.bag[cityId][itemId];
    delete state.bag[cityId][String(itemId)];
  } else {
    state.bag[cityId][itemId] = next;
  }
}

function adjustAffinity(state, npcId, delta) {
  ensureGuildAndFavorState(state);
  const cur = int(state.social.affinity[npcId] ?? state.social.affinity[String(npcId)], 0);
  const next = clamp(cur + int(delta, 0), 0, 100);
  state.social.affinity[npcId] = next;
  return next;
}

function adjustFavor(state, npcId, delta) {
  ensureGuildAndFavorState(state);
  const cur = int(state.social.favors[npcId] ?? state.social.favors[String(npcId)], 0);
  const next = clamp(cur + int(delta, 0), 0, 100);
  state.social.favors[npcId] = next;
  return next;
}



export function recordNpcMemory(state, npcId, tag, textVi) {
  const sim = ensureWorldSimState(state);
  ensureNpcStates(sim);
  const st = sim.npcStates[npcId] ?? sim.npcStates[String(npcId)];
  if (!st) return;
  if (!Array.isArray(st.memories)) st.memories = [];
  st.memories.push({
    dayIndex: state.clock?.dayIndex ?? 0,
    tag: String(tag || 'event'),
    textVi: String(textVi || '').slice(0, 140)
  });
  if (st.memories.length > MAX_MEMORIES) {
    st.memories.splice(0, st.memories.length - MAX_MEMORIES);
  }
}

export function pushWorldFeed(state, { kind = 'news', cityId = 0, npcId = 0, titleVi = '', bodyVi = '', tone = 'info' } = {}) {
  const sim = ensureWorldSimState(state);
  if (!Array.isArray(sim.worldFeed)) sim.worldFeed = [];
  const id = Math.max(1, int(sim.nextFeedId, 1));
  sim.nextFeedId = id + 1;
  sim.worldFeed.push({
    id,
    dayIndex: state.clock?.dayIndex ?? 0,
    dateShort: formatDateShort(state.clock),
    kind: String(kind || 'news'),
    cityId: int(cityId, 0),
    npcId: int(npcId, 0),
    titleVi: String(titleVi || 'Tin Cửu Châu').slice(0, 80),
    bodyVi: String(bodyVi || '').slice(0, 180),
    tone: String(tone || 'info')
  });
  if (sim.worldFeed.length > MAX_WORLD_FEED) {
    sim.worldFeed.splice(0, sim.worldFeed.length - MAX_WORLD_FEED);
  }
}

export function applyNpcRipple(state, npcId, affinityDelta, reasonVi = '') {
  const hero = findHero(npcId);
  if (!hero) return { alliesAffected: [], rivalsAffected: [] };
  const cleanReason = String(reasonVi || 'hành sự nghĩa hiệp');
  recordNpcMemory(state, hero.id, affinityDelta >= 0 ? 'bond' : 'slight', cleanReason);

  const alliesAffected = [];
  const rivalsAffected = [];
  if (int(affinityDelta, 0) >= 10) {
    const rel = getNpcRelations(hero.id);
    for (const allyId of rel.allyIds) {
      const ally = findHero(allyId);
      if (!ally) continue;
      adjustAffinity(state, allyId, 5);
      recordNpcMemory(state, allyId, 'ally_ripple', `Nghe tin ngươi giúp ${hero.nameVi}: ${cleanReason}`);
      alliesAffected.push(ally.nameVi);
    }
    for (const rivalId of rel.rivalIds) {
      const rival = findHero(rivalId);
      if (!rival) continue;
      adjustNpcGrudge(state, rivalId, 5, `Thân cận đối thủ ${hero.nameVi}`);
      recordNpcMemory(state, rivalId, 'rival_ripple', `Để mắt vì ngươi giao hảo ${hero.nameVi}.`);
      rivalsAffected.push(rival.nameVi);
    }
    if (alliesAffected.length > 0 || rivalsAffected.length > 0) {
      pushWorldFeed(state, {
        kind: 'ripple',
        cityId: state.player?.currentCityId ?? hero.cityId,
        npcId: hero.id,
        titleVi: `Dư chấn nhân mạch quanh ${hero.nameVi}`,
        bodyVi: `Đồng hữu (${alliesAffected.join(', ') || 'không'}) nảy thiện cảm; đối thủ (${rivalsAffected.join(', ') || 'không'}) bắt đầu dè chừng.`,
        tone: 'info'
      });
    }
  }
  return { alliesAffected, rivalsAffected };
}

function allocProposalId(sim) {
  const id = Math.max(1, int(sim.nextProposalId, 1));
  sim.nextProposalId = id + 1;
  return id;
}

function npcCityOf(sim, npc) {
  const stored = int(sim.npcLocations?.[npc.id], 0);
  if (stored > 0 && findCity(stored)) return stored;
  return npc.cityId || 1;
}

function bookValue(book, npcId) {
  if (!book || typeof book !== 'object') return 0;
  return int(book[npcId] ?? book[String(npcId)], 0);
}

function npcIsFamiliar(state, npcId) {
  const id = int(npcId, 0);
  if (id <= 0) return false;
  if (bookValue(state.social?.affinity, id) > 0 || bookValue(state.social?.favors, id) > 0) return true;
  if ((state.social?.retainers || []).some((r) => int(r?.npcId, 0) === id)) return true;
  const sim = state.worldSim;
  if (int(sim?.lineage?.spouseNpcId, 0) === id) return true;
  const dyn = getNpcDynamicState(state, id);
  return Boolean(dyn?.isNemesis);
}

/** A letter or request may come from someone already known, or from someone standing in the player's city. */
export function npcMayReachPlayer(state, npcId) {
  const npc = findHero(int(npcId, 0));
  if (!npc) return false;
  if (npcIsFamiliar(state, npc.id)) return true;
  const sim = ensureWorldSimState(state);
  return npcCityOf(sim, npc) === int(state.player?.currentCityId, 1);
}

/** Drop outreach that a stranger in another city should never have sent, including leftovers from older saves. */
export function reconcileNpcOutreach(state) {
  const sim = ensureWorldSimState(state);
  if (!Array.isArray(sim.npcProposals)) sim.npcProposals = [];
  if (!Array.isArray(sim.letters)) sim.letters = [];
  sim.npcProposals = sim.npcProposals.filter((p) => npcMayReachPlayer(state, p?.npcId));
  sim.letters = sim.letters.filter((letter) => !letter?.senderNpcId || npcMayReachPlayer(state, letter.senderNpcId));
  return sim;
}

function reachableHeroes(state, sim, usedNpcs) {
  const eligible = HERO_NPCS.filter((h) => npcMayReachPlayer(state, h.id));
  const unused = eligible.filter((h) => !usedNpcs.has(h.id));
  return unused.length > 0 ? unused : eligible;
}

function pickTradeItem(state, cityId) {
  const priorityIds = [36, 35, 34, 33, 32, 31, 30, 29, 25, 12, 10, 5, 2, 1];
  for (const id of priorityIds) {
    if (qtyAt(state, cityId, id) > 0) {
      return { mode: 'buy', item: findItem(id) };
    }
  }
  return { mode: 'sell', item: findItem(25) || findItem(11) };
}

function spawnProposal(state, sim, preferredKind = null) {
  ensureNpcStates(sim);
  const dayNow = state.clock?.dayIndex ?? 0;
  const cityId = state.player?.currentCityId ?? 1;
  const existingKinds = new Set((sim.npcProposals || []).map((p) => p.kind));
  const usedNpcs = new Set((sim.npcProposals || []).map((p) => p.npcId));

  let kind = preferredKind;
  if (!kind) {
    const candidates = ['trade_offer', 'spar_challenge', 'rescue_sos'];
    if ((sim.gates || []).length > 0) candidates.unshift('gate_coop');
    const available = candidates.filter((k) => !existingKinds.has(k));
    kind = available.length > 0 ? available[roll(state, 0, available.length - 1)] : candidates[roll(state, 0, candidates.length - 1)];
  }

  const sourcePool = reachableHeroes(state, sim, usedNpcs);
  if (sourcePool.length === 0) return null;
  const npc = sourcePool[roll(state, 0, sourcePool.length - 1)];
  const persona = getNpcPersona(npc.id);
  const npcLoc = npcCityOf(sim, npc);

  if (kind === 'gate_coop' && (sim.gates || []).length > 0) {
    const gate = sim.gates[roll(state, 0, sim.gates.length - 1)];
    const ttl = Math.max(3, Math.min(6, (gate.expiresDay ?? dayNow + 5) - dayNow));
    return {
      id: allocProposalId(sim),
      kind: 'gate_coop',
      npcId: npc.id,
      npcNameVi: npc.nameVi,
      personaLabelVi: persona.labelVi,
      cityId: gate.anchorCityId ?? npcLoc,
      gateId: gate.id,
      gateTitleVi: gate.titleVi,
      gateRank: gate.rank,
      gateRankVi: gateGrade(gate.rank).rankVi,
      createdDay: dayNow,
      expiresDay: dayNow + ttl,
      titleVi: `Mời đồng hành: ${gate.titleVi} (${gateGrade(gate.rank).rankVi})`,
      bodyVi: `${npc.nameVi} (${persona.labelVi}) phát truyền âm: "${gate.titleVi} đang rò yêu khí gần ${findCity(gate.anchorCityId)?.nameVi ?? ''}. Đạo hữu có dám đồng hành phong ấn, cùng chia chiến lợi phẩm?"`,
      rewardHintVi: 'Yêu Hạch, 65% thưởng liệt phùng, +18 Hảo cảm'
    };
  }

  if (kind === 'rescue_sos') {
    const trapCity = CITIES[roll(state, 0, Math.min(25, CITIES.length - 1))];
    return {
      id: allocProposalId(sim),
      kind: 'rescue_sos',
      npcId: npc.id,
      npcNameVi: npc.nameVi,
      personaLabelVi: persona.labelVi,
      cityId: trapCity.id,
      createdDay: dayNow,
      expiresDay: dayNow + 7,
      titleVi: `Ngọc giản cầu viện: ${npc.nameVi}`,
      bodyVi: `${npc.nameVi} bị kẻ thù phục kích gần ${trapCity.nameVi}, ngọc giản vỡ nứt truyền tin cầu viện khẩn cấp!`,
      rewardHintVi: '+40 Ân Tình, +22 Hảo Cảm, +35 Danh & Yêu Hạch'
    };
  }

  if (kind === 'spar_challenge') {
    const martialPool = sourcePool.filter((h) => ['martial', 'proud', 'righteous'].includes(getNpcPersona(h.id).code));
    const challenger = martialPool.length > 0 ? martialPool[roll(state, 0, martialPool.length - 1)] : npc;
    const cPersona = getNpcPersona(challenger.id);
    return {
      id: allocProposalId(sim),
      kind: 'spar_challenge',
      npcId: challenger.id,
      npcNameVi: challenger.nameVi,
      personaLabelVi: cPersona.labelVi,
      cityId: npcCityOf(sim, challenger),
      createdDay: dayNow,
      expiresDay: dayNow + 8,
      titleVi: `Chiến thư luận đạo: ${challenger.nameVi}`,
      bodyVi: `${challenger.nameVi} (${cPersona.labelVi}) gửi kiếm thiếp: "Nghe danh đạo hữu gần đây tiến cảnh thần tốc, kính mời luận đạo ba chiêu!"`,
      rewardHintVi: '+25 Tu Vi, +1 Ngộ Đạo, +25 Danh & +15 Hảo Cảm'
    };
  }

  // trade_offer fallback
  const picked = pickTradeItem(state, cityId);
  const basePrice = picked.item?.basePrice ?? 60;
  const isBuy = picked.mode === 'buy';
  const offerPrice = isBuy
    ? Math.max(15, Math.round(basePrice * 1.3))
    : Math.max(15, Math.round(basePrice * 0.8));
  return {
    id: allocProposalId(sim),
    kind: 'trade_offer',
    tradeMode: picked.mode,
    npcId: npc.id,
    npcNameVi: npc.nameVi,
    personaLabelVi: persona.labelVi,
    cityId: npcLoc,
    itemId: picked.item?.id ?? 25,
    itemNameVi: picked.item?.nameVi ?? 'Thanh Tâm Đan',
    qty: 1,
    offerPrice,
    haggled: false,
    createdDay: dayNow,
    expiresDay: dayNow + 7,
    titleVi: isBuy
      ? `Gạ mua ${picked.item?.nameVi ?? 'bảo vật'}`
      : `Nhượng lại ${picked.item?.nameVi ?? 'linh đan'} giá mềm`,
    bodyVi: isBuy
      ? `${npc.nameVi} (${persona.labelVi}) nhìn thấy ${picked.item?.nameVi} trong túi đạo hữu, ra giá ${offerPrice} linh thạch (+30% giá gốc). Có thể mặc cả!`
      : `${npc.nameVi} (${persona.labelVi}) dư 1 ${picked.item?.nameVi}, muốn nhượng hữu nghị giá ${offerPrice} linh thạch (-20%).`,
    rewardHintVi: isBuy ? `+${offerPrice} linh thạch & +6 Hảo Cảm` : `Nhận ${picked.item?.nameVi} (-20% giá)`
  };
}

export function ensureInitialProposal(state) {
  const sim = reconcileNpcOutreach(state);
  ensureNpcStates(sim);
  if (sim.npcProposals.length === 0) {
    const firstKind = (sim.gates || []).length > 0 ? 'gate_coop' : 'trade_offer';
    const first = spawnProposal(state, sim, firstKind);
    if (first) sim.npcProposals.push(first);
    const second = spawnProposal(state, sim, 'trade_offer');
    if (second) {
      sim.npcProposals.push(second);
      pushWorldFeed(state, {
        kind: 'proposal',
        cityId: second.cityId,
        npcId: second.npcId,
        titleVi: `${second.npcNameVi} gửi lời mời`,
        bodyVi: second.titleVi,
        tone: 'info'
      });
    }
  }
  return sim.npcProposals;
}

export function tickNpcInteractions(state, days) {
  const span = Math.max(0, int(days, 0));
  if (span <= 0) return;
  const sim = reconcileNpcOutreach(state);
  ensureNpcStates(sim);
  const dayNow = state.clock?.dayIndex ?? 0;
  const gateIds = new Set((sim.gates || []).map((g) => g.id));

  sim.npcProposals = sim.npcProposals.filter((p) => {
    if (int(p.expiresDay, dayNow) < dayNow) return false;
    if (p.kind === 'gate_coop' && !gateIds.has(p.gateId)) return false;
    return true;
  });

  const targetCount = Math.min(MAX_PROPOSALS, 2 + (dayNow >= 10 ? 1 : 0) + (dayNow >= 25 ? 1 : 0));
  const spawns = Math.min(span, Math.max(0, targetCount - sim.npcProposals.length));
  for (let i = 0; i < spawns; i += 1) {
    if (roll(state, 1, 100) <= 65 || sim.npcProposals.length === 0) {
      const prop = spawnProposal(state, sim);
      if (!prop) break;
      sim.npcProposals.push(prop);
      pushWorldFeed(state, {
        kind: 'proposal',
        cityId: prop.cityId,
        npcId: prop.npcId,
        titleVi: `${prop.npcNameVi} phát truyền âm`,
        bodyVi: prop.titleVi,
        tone: prop.kind === 'rescue_sos' ? 'warn' : 'info'
      });
    }
  }
}

function findProposal(sim, proposalId) {
  const id = int(proposalId, 0);
  return (sim.npcProposals || []).find((p) => p.id === id) ?? null;
}

function removeProposal(sim, proposalId) {
  const id = int(proposalId, 0);
  sim.npcProposals = (sim.npcProposals || []).filter((p) => p.id !== id);
}

// --- Multi-beat VKTT Proposal Sessions ---

function refreshCoopChoices(session) {
  session.choices = [
    { commandId: 'npc_coop:act:combo', label: 'Hợp Kích Trảm Phá', desc: 'Phối hợp sát chiêu với đồng đạo (+điểm lớn, tốn 12 thể lực).', tone: 'Primary', screenId: 'social.letters' },
    { commandId: 'npc_coop:act:shield', label: 'Dựng Trận Hộ Thế', desc: 'Bọc lót cho đồng đội phản công (+điểm ổn, ít hao tổn).', tone: 'Secondary', screenId: 'social.letters' },
    { commandId: 'npc_coop:act:flank', label: 'Tập Kích Sườn Địch', desc: 'Dùng thân pháp phá hạch yêu thú (+cơ hội thưởng cao).', tone: 'Secondary', screenId: 'social.letters' },
    { commandId: 'npc_coop:act:retreat', label: 'Thu Quân Bảo Toàn', desc: 'Chủ động rút lui giữ tính mạng và hảo cảm.', tone: 'Danger', screenId: 'social.letters' }
  ];
}

function refreshRescueChoices(session) {
  session.choices = [
    { commandId: 'npc_rescue:act:charge', label: 'Trực Diện Phá Vây', desc: 'Dốc toàn lực mở đường máu (tốn 14 thể lực, hiệu quả cao).', tone: 'Primary', screenId: 'social.letters' },
    { commandId: 'npc_rescue:act:array', label: 'Bày Mê Trận Chắn Địch', desc: 'Tiêu 10 linh khí ngăn truy binh mà không tổn thể lực.', tone: 'Secondary', screenId: 'social.letters' },
    { commandId: 'npc_rescue:act:decoy', label: 'Dương Đông Kích Tây', desc: 'Đánh lạc hướng địch thủ bằng mưu trí.', tone: 'Secondary', screenId: 'social.letters' }
  ];
}

function refreshSparChoices(session) {
  session.choices = [
    { commandId: 'npc_spar:act:fierce', label: 'Cương Mãnh Phá Chiêu', desc: 'Dùng uy lực trực diện áp đảo thế công.', tone: 'Primary', screenId: 'social.letters' },
    { commandId: 'npc_spar:act:fluid', label: 'Nhu Trung Hữu Cương', desc: 'Hóa giải kình lực rồi mượn đà phản kích.', tone: 'Secondary', screenId: 'social.letters' },
    { commandId: 'npc_spar:act:break', label: 'Nhắm Sơ Hở Luận Đạo', desc: 'Tìm khe hở trong đạo ý đối phương (tăng Ngộ Đạo).', tone: 'Secondary', screenId: 'social.letters' }
  ];
}

function startCoopSession(state, prop) {
  const sim = ensureWorldSimState(state);
  const gate = (sim.gates || []).find((g) => g.id === prop.gateId);
  const meta = GATE_RANKS[prop.gateRank] ?? GATE_RANKS.E;
  const { rankVi } = gateGrade(prop.gateRank);
  const session = {
    kind: 'npc_coop',
    titleVi: `Đồng Hành Phong Ấn · ${prop.gateTitleVi}`,
    subtitleVi: `Đồng hành cùng ${prop.npcNameVi} · ${rankVi}`,
    step: 1,
    totalSteps: 3,
    proposalId: prop.id,
    gateId: prop.gateId,
    gateRank: prop.gateRank,
    gateRankVi: rankVi,
    gateTitleVi: prop.gateTitleVi,
    anchorCityId: prop.cityId,
    npcId: prop.npcId,
    npcNameVi: prop.npcNameVi,
    score: 0,
    hp: 100,
    rewardCash: Math.round((meta.baseCash ?? 120) * 0.65),
    rewardExp: Math.round((meta.baseExp ?? 40) * 0.65),
    coreItemId: meta.coreItemId,
    metrics: [
      { label: 'Tiến độ tầng', value: '1/3', tone: 'Neutral' },
      { label: 'Sinh lực', value: '100%', tone: 'Positive' },
      { label: 'Chiến ý', value: '0/60', tone: 'Neutral' }
    ],
    narrativeVi: `${prop.npcNameVi} đã chờ sẵn trước khe nứt ${prop.gateTitleVi}. Hai luồng linh lực hợp nhất xé toạc màn sương mở lối tầng 1.`,
    log: [],
    beats: []
  };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: 'Hồi 1 · Qua Khe Nứt',
    actorVi: prop.npcNameVi,
    tone: 'info',
    textVi: `"Đạo hữu đúng hẹn lắm! Trận nhãn nằm ở tầng thứ ba, theo sát ta!"`,
    deltaVi: 'Song hành khai chiến'
  });
  refreshCoopChoices(session);
  state.activeSession = session;
  return { message: `Đã cùng ${prop.npcNameVi} tiến vào ${prop.gateTitleVi}!`, daysAdvanced: 0 };
}

function actCoopSession(state, action) {
  const session = state.activeSession;
  if (!session || session.kind !== 'npc_coop') throw new SimError('npc.no_session', 'Hiện không có chuyến đồng hành phong ấn liệt phùng nào.');
  const sim = ensureWorldSimState(state);
  const npc = findHero(session.npcId);

  if (action === 'retreat') {
    adjustAffinity(state, session.npcId, 4);
    recordNpcMemory(state, session.npcId, 'coop_retreat', `Cùng rút lui bảo toàn trước ${session.gateTitleVi}.`);
    removeProposal(sim, session.proposalId);
    state.activeSession = null;
    return {
      message: `Bạn và ${session.npcNameVi} bình an rút khỏi ${session.gateTitleVi}. (+4 Hảo Cảm)`,
      rewardVi: '+4 Hảo Cảm',
      verdictTone: 'warn',
      daysAdvanced: 1
    };
  }

  let gain = 20;
  let dmg = 10;
  let moveText = '';
  if (action === 'combo') {
    state.player.stamina = Math.max(0, (state.player.stamina || 0) - 12);
    gain = 26 + roll(state, 0, 8);
    dmg = 12;
    moveText = `Bạn và ${session.npcNameVi} tung hợp kích song tuyệt, ép lùi đàn yêu thú canh tầng ${session.step}.`;
  } else if (action === 'shield') {
    gain = 19 + roll(state, 0, 6);
    dmg = 5;
    moveText = `Bạn dựng trận hộ thế che chở cho ${session.npcNameVi} rảnh tay kết ấn phản công.`;
  } else {
    gain = 23 + roll(state, 0, 9);
    dmg = 9;
    moveText = `Bạn luồn ra sườn địch chặt đứt yêu mạch, ${session.npcNameVi} cười lớn khen hay rồi thu ấn.`;
  }

  session.score = int(session.score, 0) + gain;
  session.hp = Math.max(0, int(session.hp, 100) - dmg);
  pushSessionBeat(session, {
    step: session.step,
    phaseVi: `Tầng ${session.step}/3`,
    actorVi: 'Ngươi & ' + session.npcNameVi,
    tone: dmg <= 8 ? 'positive' : 'info',
    textVi: moveText,
    deltaVi: `+${gain} Chiến ý · -${dmg}% sinh lực`
  });

  if (session.step >= session.totalSteps || session.hp <= 0) {
    const won = session.hp > 0 && session.score >= 50;
    removeProposal(sim, session.proposalId);
    if (won) {
      sim.gates = (sim.gates || []).filter((g) => g.id !== session.gateId);
      const cityId = state.player?.currentCityId ?? 1;
      payLiquid(state, session.rewardCash, 'NPC.COOP_GATE', `Đồng hành phá ${session.gateTitleVi}`, 'adventure');
      const c = ensureCultivationState(state);
      c.cultivationExp = Math.min(2500, (c.cultivationExp || 0) + session.rewardExp);
      c.experiencePoints = Math.min(100, (c.experiencePoints ?? 100) + 18);
      syncSubStage(state);
      addBagItem(state, cityId, session.coreItemId, 1);
      adjustAffinity(state, session.npcId, 18);
      adjustFavor(state, session.npcId, 15);
      state.player.fame = Math.min(99999, (state.player.fame || 0) + 28);
      applyNpcRipple(state, session.npcId, 18, `Cùng phá ${session.gateTitleVi}`);
      pushWorldFeed(state, {
        kind: 'gate_coop',
        cityId: session.anchorCityId,
        npcId: session.npcId,
        titleVi: `Hợp kích phá ${session.gateTitleVi}`,
        bodyVi: `${state.player.name} cùng ${session.npcNameVi} quét sạch Liệt Phùng ${gateGrade(session.gateRank).rankVi}!`,
        tone: 'epic'
      });
      logChronicle(state, `Hợp kích phá ${session.gateTitleVi}`, `Cùng ${session.npcNameVi} phong ấn liệt phùng ${gateGrade(session.gateRank).rankVi}.`, session.anchorCityId);
      state.activeSession = null;
      return {
        message: `Thắng lợi rực rỡ! Cùng ${session.npcNameVi} phá tan ${session.gateTitleVi}, nhận ${session.rewardCash} linh thạch, +${session.rewardExp} Tu Vi, 1 ${findItem(session.coreItemId)?.nameVi ?? 'Yêu Hạch'}, +18 Hảo Cảm & +15 Ân Tình!`,
        rewardVi: `+${session.rewardCash} linh thạch · +${session.rewardExp} TV · +18 Hảo`,
        verdictTone: 'epic',
        daysAdvanced: 1
      };
    }
    state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, 18));
    adjustAffinity(state, session.npcId, 6);
    state.activeSession = null;
    return {
      message: `Trận thế trong ${session.gateTitleVi} quá hiểm ác, ${npc?.nameVi ?? session.npcNameVi} kéo bạn thoát thân trong gang tấc. (+6 Hảo Cảm, +18 mệt)`,
      rewardVi: '+6 Hảo Cảm · Thoát hiểm',
      verdictTone: 'warn',
      daysAdvanced: 1
    };
  }

  session.step += 1;
  session.metrics = [
    { label: 'Tiến độ tầng', value: `${session.step}/3`, tone: 'Neutral' },
    { label: 'Sinh lực', value: `${session.hp}%`, tone: session.hp < 45 ? 'Warning' : 'Positive' },
    { label: 'Chiến ý', value: `${session.score}/60`, tone: session.score >= 50 ? 'Positive' : 'Neutral' }
  ];
  session.narrativeVi = `Tiếng gầm vang dội từ tầng ${session.step}. ${session.npcNameVi} ra hiệu giữ đội hình trước đợt phản công kế tiếp.`;
  refreshCoopChoices(session);
  return { message: `Vượt qua tầng ${session.step - 1}! Chuẩn bị bước vào tầng ${session.step}/3.`, daysAdvanced: 0 };
}

function startRescueSession(state, prop) {
  const session = {
    kind: 'npc_rescue',
    titleVi: `Giải Cứu · ${prop.npcNameVi}`,
    subtitleVi: `Gần ${findCity(prop.cityId)?.nameVi ?? 'biên ải'}`,
    step: 1,
    totalSteps: 3,
    proposalId: prop.id,
    npcId: prop.npcId,
    npcNameVi: prop.npcNameVi,
    cityId: prop.cityId,
    progress: 0,
    hp: 100,
    metrics: [
      { label: 'Giai đoạn', value: '1/3', tone: 'Neutral' },
      { label: 'Sinh lực', value: '100%', tone: 'Positive' },
      { label: 'Độ an toàn', value: '0/60', tone: 'Warning' }
    ],
    narrativeVi: `Ngọc giản phát ánh sáng đỏ rực dẫn đường tới hẻm đá gần ${findCity(prop.cityId)?.nameVi ?? ''}, nơi ${prop.npcNameVi} đang bị vây khốn!`,
    log: [],
    beats: []
  };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: 'Hồi 1 · Ứng Cứu',
    actorVi: prop.npcNameVi,
    tone: 'warn',
    textVi: `"Đạo hữu cuối cùng cũng tới! Vòng vây còn 3 lớp, phải phá nhanh trước khi viện binh địch áp sát!"`,
    deltaVi: 'Bắt đầu giải vây'
  });
  refreshRescueChoices(session);
  state.activeSession = session;
  return { message: `Lập tức lên đường cứu viện ${prop.npcNameVi}!`, daysAdvanced: 0 };
}

function actRescueSession(state, action) {
  const session = state.activeSession;
  if (!session || session.kind !== 'npc_rescue') throw new SimError('npc.no_session', 'Hiện không có nhiệm vụ cứu viện.');
  const sim = ensureWorldSimState(state);
  let gain = 20;
  let dmg = 10;
  let textVi = '';
  if (action === 'charge') {
    state.player.stamina = Math.max(0, (state.player.stamina || 0) - 14);
    gain = 27 + roll(state, 0, 8);
    dmg = 12;
    textVi = 'Bạn phóng thẳng qua vòng vây, chém tan lá cờ chỉ huy khiến đối phương rối loạn.';
  } else if (action === 'array') {
    const c = ensureCultivationState(state);
    if ((c.spiritQi || 0) >= 10) {
      c.spiritQi -= 10;
      gain = 24 + roll(state, 0, 6);
      dmg = 4;
      textVi = 'Bạn rải trận kỳ dựng màn sương dày, cắt đứt tầm nhìn của truy binh.';
    } else {
      gain = 16;
      dmg = 10;
      textVi = 'Linh khí cạn nên trận màn mỏng manh, vẫn kịp đẩy lùi một toán địch.';
    }
  } else {
    gain = 22 + roll(state, 0, 8);
    dmg = 8;
    textVi = 'Bạn ném phù hỏa dương đông kích tây, kéo chủ lực địch lệch khỏi lối thoát.';
  }

  session.progress = int(session.progress, 0) + gain;
  session.hp = Math.max(0, int(session.hp, 100) - dmg);
  pushSessionBeat(session, {
    step: session.step,
    phaseVi: `Lớp vây ${session.step}/3`,
    actorVi: 'Ngươi',
    tone: dmg <= 8 ? 'positive' : 'info',
    textVi,
    deltaVi: `+${gain} Độ an toàn · -${dmg}% sinh lực`
  });

  if (session.step >= session.totalSteps || session.hp <= 0) {
    removeProposal(sim, session.proposalId);
    const cityId = state.player?.currentCityId ?? 1;
    const saved = session.hp > 0 && session.progress >= 45;
    if (saved) {
      adjustFavor(state, session.npcId, 40);
      adjustAffinity(state, session.npcId, 22);
      const cRescue = ensureCultivationState(state);
      cRescue.experiencePoints = Math.min(100, (cRescue.experiencePoints ?? 100) + 18);
      state.player.fame = Math.min(99999, (state.player.fame || 0) + 35);
      addBagItem(state, cityId, 34, 1);
      applyNpcRipple(state, session.npcId, 22, 'Cứu mạng khỏi vòng vây hiểm nghèo');
      pushWorldFeed(state, {
        kind: 'rescue',
        cityId: session.cityId,
        npcId: session.npcId,
        titleVi: `Ân cứu mạng: ${session.npcNameVi}`,
        bodyVi: `${state.player.name} phá vây cứu sống ${session.npcNameVi} tại ${findCity(session.cityId)?.nameVi ?? ''}!`,
        tone: 'epic'
      });
      logChronicle(state, `Giải cứu ${session.npcNameVi}`, `Liều mình phá 3 lớp vây, kết sâu đại ân tình.`, session.cityId);
      state.activeSession = null;
      return {
        message: `Cứu viện thành công! ${session.npcNameVi} khắc cốt ghi tâm. Nhận +40 Ân Tình, +22 Hảo Cảm, +35 Danh & 1 Yêu Hạch Hạ Phẩm!`,
        rewardVi: '+40 Ân Tình · +22 Hảo · +35 Danh',
        verdictTone: 'epic',
        daysAdvanced: 1
      };
    }
    adjustAffinity(state, session.npcId, 8);
    adjustFavor(state, session.npcId, 12);
    state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, 15));
    state.activeSession = null;
    return {
      message: `${session.npcNameVi} nhờ bạn cầm chân mà tự thoát thân được, dù cả hai đều bị thương nhẹ. (+12 Ân Tình, +8 Hảo Cảm)`,
      rewardVi: '+12 Ân Tình · +8 Hảo Cảm',
      verdictTone: 'warn',
      daysAdvanced: 1
    };
  }

  session.step += 1;
  session.metrics = [
    { label: 'Giai đoạn', value: `${session.step}/3`, tone: 'Neutral' },
    { label: 'Sinh lực', value: `${session.hp}%`, tone: session.hp < 45 ? 'Warning' : 'Positive' },
    { label: 'Độ an toàn', value: `${session.progress}/60`, tone: session.progress >= 45 ? 'Positive' : 'Warning' }
  ];
  session.narrativeVi = `${session.npcNameVi} dựa sát lưng bạn chuẩn bị phá lớp vây thứ ${session.step}.`;
  refreshRescueChoices(session);
  return { message: `Phá xong lớp vây ${session.step - 1}! Còn ${3 - session.step + 1} lớp nữa.`, daysAdvanced: 0 };
}

function startSparSession(state, prop) {
  const dyn = getNpcDynamicState(state, prop.npcId);
  const combat = computeCombatBreakdown(state);
  const session = {
    kind: 'npc_spar',
    titleVi: `Luận Đạo Tỷ Thí · ${prop.npcNameVi}`,
    subtitleVi: `${dyn?.realmNameVi ?? ''} · Ba chiêu định cao thấp`,
    step: 1,
    totalSteps: 3,
    proposalId: prop.id,
    npcId: prop.npcId,
    npcNameVi: prop.npcNameVi,
    cityId: prop.cityId,
    playerScore: 0,
    npcScore: 0,
    playerEdge: combat.totalPower >= 85 ? 4 : 0,
    metrics: [
      { label: 'Hiệp', value: '1/3', tone: 'Neutral' },
      { label: 'Điểm ngươi', value: '0', tone: 'Positive' },
      { label: 'Đối thủ', value: '0', tone: 'Warning' }
    ],
    narrativeVi: `${prop.npcNameVi} chắp tay trước võ đài đá xanh: "Mời đạo hữu ra chiêu, thắng bại chỉ tính đạo tâm!"`,
    log: [],
    beats: []
  };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: 'Khai Đài',
    actorVi: prop.npcNameVi,
    tone: 'info',
    textVi: `Khí cơ ${dyn?.realmNameVi ?? ''} trải rộng khắp đài, gió cuốn lá khô xoáy tròn.`,
    deltaVi: 'Luận đạo 3 hiệp'
  });
  refreshSparChoices(session);
  state.activeSession = session;
  return { message: `Nhận lời luận đạo cùng ${prop.npcNameVi}!`, daysAdvanced: 0 };
}

function actSparSession(state, action) {
  const session = state.activeSession;
  if (!session || session.kind !== 'npc_spar') throw new SimError('npc.no_session', 'Hiện không có trận luận đạo.');
  const sim = ensureWorldSimState(state);
  let pRoll = roll(state, 10, 26) + int(session.playerEdge, 0);
  const nRoll = roll(state, 10, 24);
  let moveText = '';
  let bonusInsight = 0;

  if (action === 'fierce') {
    pRoll += 3;
    moveText = 'Bạn xuất chiêu cương mãnh dứt khoát, bức đối phương lùi nửa bước.';
  } else if (action === 'fluid') {
    pRoll += 2;
    moveText = 'Bạn dẫn kình lực xoay vòng hóa giải mũi nhọn rồi trả đòn tinh xảo.';
  } else {
    bonusInsight = 1;
    moveText = 'Bạn nhắm thẳng chỗ giao chuyển trong đạo ý đối thủ, tia ngộ đạo chợt lóe!';
  }

  session.playerScore = int(session.playerScore, 0) + pRoll;
  session.npcScore = int(session.npcScore, 0) + nRoll;
  const roundWin = pRoll >= nRoll;
  pushSessionBeat(session, {
    step: session.step,
    phaseVi: `Hiệp ${session.step}/3`,
    actorVi: roundWin ? 'Chiếm ưu thế' : session.npcNameVi,
    tone: roundWin ? 'positive' : 'warn',
    textVi: `${moveText} (${session.npcNameVi} đáp trả đạt ${nRoll} thế lực).`,
    deltaVi: `Ngươi ${pRoll} vs ${nRoll}`
  });

  if (session.step >= session.totalSteps) {
    removeProposal(sim, session.proposalId);
    const won = session.playerScore >= session.npcScore;
    const c = ensureCultivationState(state);
    if (won) {
      c.cultivationExp = Math.min(2500, (c.cultivationExp || 0) + 25);
      c.daoInsights = Math.min(99, (c.daoInsights || 0) + 1 + bonusInsight);
      c.experiencePoints = Math.min(100, (c.experiencePoints ?? 100) + 18);
      syncSubStage(state);
      state.player.fame = Math.min(99999, (state.player.fame || 0) + 25);
      adjustAffinity(state, session.npcId, 15);
      applyNpcRipple(state, session.npcId, 15, 'Thắng thuyết phục trong trận luận đạo');
      pushWorldFeed(state, {
        kind: 'spar',
        cityId: session.cityId,
        npcId: session.npcId,
        titleVi: `Luận đạo thắng ${session.npcNameVi}`,
        bodyVi: `${state.player.name} vượt qua ${session.npcNameVi} (${session.playerScore}-${session.npcScore}), được giới tu sĩ tán thưởng.`,
        tone: 'positive'
      });
      state.activeSession = null;
      return {
        message: `Thắng trận luận đạo (${session.playerScore} - ${session.npcScore})! Nhận +25 Tu Vi, +${1 + bonusInsight} Ngộ Đạo, +25 Danh & +15 Hảo Cảm!`,
        rewardVi: `+25 TV · +${1 + bonusInsight} Ngộ Đạo · +15 Hảo`,
        verdictTone: 'positive',
        daysAdvanced: 1
      };
    }
    c.cultivationExp = Math.min(2500, (c.cultivationExp || 0) + 10);
    if (bonusInsight > 0) c.daoInsights = Math.min(99, (c.daoInsights || 0) + bonusInsight);
    syncSubStage(state);
    adjustAffinity(state, session.npcId, 6);
    recordNpcMemory(state, session.npcId, 'spar_win', 'Từng giao đấu luận đạo bất phân thắng bại.');
    state.activeSession = null;
    return {
      message: `Kém đôi chút (${session.playerScore} - ${session.npcScore}) nhưng lĩnh ngộ sâu sắc. Nhận +10 Tu Vi & +6 Hảo Cảm.`,
      rewardVi: '+10 Tu Vi · +6 Hảo Cảm',
      verdictTone: 'info',
      daysAdvanced: 1
    };
  }

  session.step += 1;
  session.metrics = [
    { label: 'Hiệp', value: `${session.step}/3`, tone: 'Neutral' },
    { label: 'Điểm ngươi', value: String(session.playerScore), tone: session.playerScore >= session.npcScore ? 'Positive' : 'Warning' },
    { label: 'Đối thủ', value: String(session.npcScore), tone: 'Neutral' }
  ];
  session.narrativeVi = `${propNameFallback(session)} thu thế chuẩn bị xuất tuyệt chiêu ở hiệp ${session.step}.`;
  refreshSparChoices(session);
  return { message: `Hết hiệp ${session.step - 1}: tỷ số ${session.playerScore} - ${session.npcScore}.`, daysAdvanced: 0 };
}

function propNameFallback(session) {
  return session.npcNameVi || 'Danh sĩ';
}

// --- Proposal Decision Actions ---

function executeProposalAction(state, propId, action) {
  const sim = ensureWorldSimState(state);
  const prop = findProposal(sim, propId);
  if (!prop) throw new SimError('npc.proposal_missing', 'Lời mời này đã hết hạn hoặc đã xử lý.');
  const persona = getNpcPersona(prop.npcId);
  const cityId = state.player?.currentCityId ?? 1;

  if (action === 'decline') {
    removeProposal(sim, prop.id);
    recordNpcMemory(state, prop.npcId, 'decline', `Từng từ chối lời mời "${prop.titleVi}".`);
    if (persona.code === 'proud' || persona.code === 'scheming') {
      adjustNpcGrudge(state, prop.npcId, 4, `Bị khước từ lời mời ${prop.titleVi}`);
    }
    return { message: `Đã uyển chuyển từ chối lời mời từ ${prop.npcNameVi}.`, daysAdvanced: 0 };
  }

  if (prop.kind === 'trade_offer') {
    if (action === 'haggle') {
      if (prop.haggled) throw new SimError('npc.already_haggled', 'Đã mặc cả một lần rồi.');
      prop.haggled = true;
      const cha = int(state.player?.attributes?.com, 50);
      const score = cha + persona.haggleBias + roll(state, 0, 30);
      if (score >= 70) {
        prop.offerPrice = prop.tradeMode === 'buy'
          ? Math.round(prop.offerPrice * 1.15)
          : Math.max(10, Math.round(prop.offerPrice * 0.85));
        return {
          message: `Mặc cả thành công! ${prop.npcNameVi} (${persona.labelVi}) gật đầu đổi giá thành ${prop.offerPrice} linh thạch.`,
          daysAdvanced: 0
        };
      }
      if (persona.code === 'proud' || persona.code === 'scheming') {
        adjustNpcGrudge(state, prop.npcId, 5, 'Mặc cả quá đà');
      }
      return {
        message: `${prop.npcNameVi} lắc đầu giữ nguyên giá ${prop.offerPrice} linh thạch.`,
        daysAdvanced: 0
      };
    }

    // accept trade_offer
    if (prop.tradeMode === 'buy') {
      if (qtyAt(state, cityId, prop.itemId) < prop.qty) {
        throw new SimError('bag.insufficient', `Cần có ${prop.qty} ${prop.itemNameVi} tại thành hiện tại để giao dịch.`);
      }
      addBagItem(state, cityId, prop.itemId, -prop.qty);
      payLiquid(state, prop.offerPrice, 'NPC.TRADE_OFFER', `Bán ${prop.itemNameVi} cho ${prop.npcNameVi}`, 'trade');
      adjustAffinity(state, prop.npcId, 6);
      recordNpcMemory(state, prop.npcId, 'trade', `Mua được ${prop.itemNameVi} với giá ${prop.offerPrice} linh thạch.`);
      removeProposal(sim, prop.id);
      return { message: `Giao dịch xong! Bán ${prop.itemNameVi} cho ${prop.npcNameVi} thu ${prop.offerPrice} linh thạch (+6 Hảo Cảm).`, daysAdvanced: 0 };
    }

    chargeLiquid(state, prop.offerPrice, 'NPC.TRADE_OFFER', `Mua ${prop.itemNameVi} từ ${prop.npcNameVi}`, 'trade');
    addBagItem(state, cityId, prop.itemId, prop.qty);
    adjustAffinity(state, prop.npcId, 6);
    recordNpcMemory(state, prop.npcId, 'trade', `Nhượng lại ${prop.itemNameVi} hữu nghị giá ${prop.offerPrice} linh thạch.`);
    removeProposal(sim, prop.id);
    return { message: `Mua hữu nghị thành công! Nhận ${prop.qty} ${prop.itemNameVi} với giá ${prop.offerPrice} linh thạch (+6 Hảo Cảm).`, daysAdvanced: 0 };
  }

  if (action !== 'accept') {
    throw new SimError('npc.invalid_action', 'Hành động không hợp lệ cho lời mời này.');
  }

  if (prop.kind === 'gate_coop') return startCoopSession(state, prop);
  if (prop.kind === 'rescue_sos') return startRescueSession(state, prop);
  if (prop.kind === 'spar_challenge') return startSparSession(state, prop);
  throw new SimError('npc.invalid_kind', 'Loại lời mời không hợp lệ.');
}

// --- Proactive City Encounters (VKTT 2-beat) ---

export function startCityEncounter(state, npcId, forcedMode = 'auto') {
  const sim = ensureWorldSimState(state);
  ensureNpcStates(sim);
  const hero = findHero(int(npcId, 0));
  if (!hero) throw new SimError('npc.not_found', 'Không tìm thấy danh sĩ này.');
  const dyn = getNpcDynamicState(state, hero.id);
  const persona = getNpcPersona(hero.id);
  const aff = int(state.social?.affinity?.[hero.id] ?? state.social?.affinity?.[String(hero.id)], 0);
  const mode = forcedMode === 'auto'
    ? (dyn?.isNemesis ? 'nemesis' : aff >= 45 ? 'confidant' : 'wanderer')
    : forcedMode;
  const cityName = findCity(state.player?.currentCityId ?? hero.cityId)?.nameVi ?? '';

  sim.lastEncounterDay = state.clock?.dayIndex ?? 0;

  let introText = '';
  let choices = [];
  if (mode === 'nemesis') {
    introText = `Giữa phố lớn ${cityName}, ${hero.nameVi} (${persona.labelVi}) đột ngột chặn đường, sát ý lạnh lẽo tràn ra!`;
    choices = [
      { commandId: 'npc_enc:act:fight', label: 'Nghênh Chiến Định Thị Phi', desc: 'Giao thủ giải quyết oán cừu (+Danh vọng, giảm Hận nếu thắng).', tone: 'Danger', screenId: 'social.heroes' },
      { commandId: 'npc_enc:act:aura', label: 'Uy Danh Áp Chế', desc: 'Dùng danh vọng và đạo tâm trấn áp đối thủ.', tone: 'Primary', screenId: 'social.heroes' },
      { commandId: 'npc_enc:act:bribe', label: 'Lễ Vật Hóa Giải', desc: 'Chi 120 linh thạch dàn xếp mâu thuẫn (-25 Oán Hận).', tone: 'Secondary', screenId: 'social.heroes' }
    ];
  } else if (mode === 'confidant') {
    introText = `Cố nhân ${hero.nameVi} (${persona.labelVi}) nhận ra ngươi giữa chợ ${cityName}, tươi cười vẫy vào trà lâu trò chuyện.`;
    choices = [
      { commandId: 'npc_enc:act:dao', label: 'Luận Đạo Ngộ Cơ', desc: 'Nhận +1 Ngộ Đạo, +20 Tu Vi & +5 Hảo Cảm.', tone: 'Primary', screenId: 'social.heroes' },
      { commandId: 'npc_enc:act:rumor', label: 'Hỏi Cơ Mật Giá Chợ', desc: 'Gợi mở cơ hội buôn lời +20% tại thành kế cận.', tone: 'Secondary', screenId: 'social.heroes' },
      { commandId: 'npc_enc:act:tea', label: 'Uống Linh Trà Thư Giãn', desc: '-22 Mệt mỏi, +25 Thể lực & +4 Hảo Cảm.', tone: 'Secondary', screenId: 'social.heroes' }
    ];
  } else {
    introText = `Ngươi tình cờ chạm mặt ${hero.nameVi} (${persona.labelVi}) đang xem xét cổ khí và thảo dược tại ${cityName}.`;
    choices = [
      { commandId: 'npc_enc:act:help', label: 'Giúp Thẩm Định Kỳ Vật', desc: 'Kết thiện duyên (+12 Hảo Cảm, +10 Ân Tình).', tone: 'Primary', screenId: 'social.heroes' },
      { commandId: 'npc_enc:act:swap', label: 'Trao Đổi Đan Dược', desc: 'Chi 80 linh thạch đổi 1 Thanh Tâm Đan (+10 Hảo Cảm).', tone: 'Secondary', screenId: 'social.heroes' },
      { commandId: 'npc_enc:act:greet', label: 'Chắp Tay Xã Giao', desc: 'Nhẹ nhàng trò chuyện (+6 Hảo Cảm).', tone: 'Secondary', screenId: 'social.heroes' }
    ];
  }

  const session = {
    kind: 'npc_encounter',
    mode,
    titleVi: mode === 'nemesis'
      ? `Chạm Trán Tử Địch · ${hero.nameVi}`
      : mode === 'confidant'
        ? `Cố Nhân Hội Ngộ · ${hero.nameVi}`
        : `Tình Cờ Gặp Gỡ · ${hero.nameVi}`,
    subtitleVi: `${cityName} · ${persona.labelVi}`,
    step: 1,
    totalSteps: 2,
    npcId: hero.id,
    npcNameVi: hero.nameVi,
    cityId: state.player?.currentCityId ?? 1,
    metrics: [
      { label: 'Tính cách', value: persona.labelVi, tone: 'Neutral' },
      { label: 'Hảo cảm', value: `${aff}/100`, tone: aff >= 45 ? 'Positive' : 'Neutral' },
      { label: 'Oán hận', value: `${dyn?.grudge || 0}/100`, tone: (dyn?.grudge || 0) >= 50 ? 'Warning' : 'Neutral' }
    ],
    narrativeVi: introText,
    choices,
    log: [],
    beats: []
  };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: 'Hồi 1 · Chạm Mặt',
    actorVi: hero.nameVi,
    tone: mode === 'nemesis' ? 'danger' : mode === 'confidant' ? 'positive' : 'info',
    textVi: introText,
    deltaVi: persona.voiceVi
  });
  state.activeSession = session;
  return { message: `Chạm trán ${hero.nameVi} tại ${cityName}!`, daysAdvanced: 0 };
}

function actCityEncounter(state, action) {
  const session = state.activeSession;
  if (!session || session.kind !== 'npc_encounter') throw new SimError('npc.no_session', 'Không có cuộc chạm trán nào đang mở.');
  const npcId = session.npcId;
  const npcName = session.npcNameVi;
  const cityId = state.player?.currentCityId ?? 1;
  let message = '';
  let rewardVi = '';
  let verdictTone = 'positive';

  if (session.mode === 'nemesis') {
    if (action === 'fight') {
      const p = computeCombatBreakdown(state).totalPower;
      const win = p >= 70 || roll(state, 1, 100) <= 60;
      if (win) {
        adjustNpcGrudge(state, npcId, -22, 'Bị đánh phục tại phố thị');
        state.player.fame = Math.min(99999, (state.player.fame || 0) + 22);
        message = `Đánh lui ${npcName}! Đối phương ôm ngực rút lui, uy danh ngươi vang xa (+22 Danh, -22 Oán Hận).`;
        rewardVi = '+22 Danh · -22 Oán Hận';
        verdictTone = 'positive';
      } else {
        state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, 18));
        adjustNpcGrudge(state, npcId, -8, 'Hai bên đều bị thương');
        message = `Giao thủ kịch liệt bất phân thắng bại, tiêu hao sinh lực (+18 mệt, -8 Oán Hận).`;
        rewardVi = '+18 mệt · -8 Oán Hận';
        verdictTone = 'warn';
      }
    } else if (action === 'aura') {
      if ((state.player?.fame || 0) >= 120) {
        adjustNpcGrudge(state, npcId, -18, 'Kiêng dè uy danh');
        message = `Uy danh chấn nhiếp khiến ${npcName} phải thu kiếm rời đi (-18 Oán Hận).`;
        rewardVi = '-18 Oán Hận';
      } else {
        adjustNpcGrudge(state, npcId, 5, 'Uy danh chưa đủ trấn áp');
        state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, 8));
        message = `Uy danh chưa đủ, ${npcName} cười khẩy bỏ đi (+5 Oán Hận, +8 mệt).`;
        rewardVi = '+5 Oán Hận';
        verdictTone = 'warn';
      }
    } else {
      chargeLiquid(state, 120, 'NPC.APPEASE', `Hòa giải với ${npcName}`, 'social');
      adjustNpcGrudge(state, npcId, -25, 'Nhận lễ vật dàn xếp');
      message = `Chi 120 linh thạch tặng hậu lễ hóa giải ân oán cùng ${npcName} (-25 Oán Hận).`;
      rewardVi = '-120 linh thạch · -25 Oán Hận';
    }
    recordNpcMemory(state, npcId, 'encounter_nemesis', message);
  } else if (session.mode === 'confidant') {
    if (action === 'dao') {
      const c = ensureCultivationState(state);
      c.daoInsights = Math.min(99, (c.daoInsights || 0) + 1);
      c.cultivationExp = Math.min(2500, (c.cultivationExp || 0) + 20);
      syncSubStage(state);
      adjustAffinity(state, npcId, 5);
      message = `Đàm đạo thâu canh cùng ${npcName}: +1 Ngộ Đạo, +20 Tu Vi & +5 Hảo Cảm!`;
      rewardVi = '+1 Ngộ Đạo · +20 TV';
    } else if (action === 'rumor') {
      const nearby = citiesNear(cityId);
      const targetCity = nearby[(cityId + roll(state, 1, 8)) % nearby.length];
      if (!state.cityMarketShocks) state.cityMarketShocks = {};
      state.cityMarketShocks[targetCity.id] = {
        factorPermilleDelta: 200,
        reasonVi: `Cơ mật từ ${npcName}: ${targetCity.primarySpecialtyVi} tăng mạnh`,
        expiresDay: (state.clock?.dayIndex ?? 0) + 10
      };
      adjustAffinity(state, npcId, 4);
      message = `${npcName} hé lộ cơ mật: ${targetCity.nameVi} đang khan hiếm hàng (+20% giá trong 10 ngày)!`;
      rewardVi = `Cơ mật ${targetCity.nameVi}`;
    } else {
      state.player.fatigue = Math.max(0, (state.player.fatigue || 0) - 22);
      state.player.stamina = Math.min(state.player.maxStamina || 120, (state.player.stamina || 0) + 25);
      adjustAffinity(state, npcId, 4);
      message = `Chén linh trà cùng ${npcName} giúp thần trí thanh sảng (-22 mệt, +25 thể lực, +4 Hảo Cảm).`;
      rewardVi = '-22 mệt · +25 thể lực';
    }
    recordNpcMemory(state, npcId, 'encounter_confidant', message);
  } else {
    if (action === 'help') {
      adjustAffinity(state, npcId, 12);
      adjustFavor(state, npcId, 10);
      applyNpcRipple(state, npcId, 12, 'Giúp thẩm định kỳ vật giữa phố thị');
      message = `${npcName} mừng rỡ khi được ngươi chỉ điểm. Nhận +12 Hảo Cảm & +10 Ân Tình!`;
      rewardVi = '+12 Hảo · +10 Ân Tình';
    } else if (action === 'swap') {
      chargeLiquid(state, 80, 'NPC.SWAP', `Đổi Thanh Tâm Đan từ ${npcName}`, 'social');
      addBagItem(state, cityId, 25, 1);
      adjustAffinity(state, npcId, 10);
      message = `Chi 80 linh thạch trao đổi 1 Thanh Tâm Đan từ ${npcName} (+10 Hảo Cảm).`;
      rewardVi = '+1 Thanh Tâm Đan · +10 Hảo';
    } else {
      adjustAffinity(state, npcId, 6);
      message = `Trò chuyện đôi câu kết thiện duyên với ${npcName} (+6 Hảo Cảm).`;
      rewardVi = '+6 Hảo Cảm';
    }
  }

  pushSessionBeat(session, {
    step: 2,
    phaseVi: 'Hồi 2 · Đáp Lời',
    actorVi: 'Ngươi',
    tone: verdictTone,
    textVi: message,
    deltaVi: rewardVi
  });
  const cEnc = ensureCultivationState(state);
  cEnc.experiencePoints = Math.min(100, (cEnc.experiencePoints ?? 100) + 12);
  state.activeSession = null;
  return { message, rewardVi, verdictTone, daysAdvanced: 0 };
}

export function checkProactiveCityEncounter(state, { trigger = 'travel' } = {}) {
  if (state.activeSession) return null;
  const sim = ensureWorldSimState(state);
  ensureNpcStates(sim);
  const dayNow = state.clock?.dayIndex ?? 0;
  if (dayNow < 5 || dayNow - int(sim.lastEncounterDay, -10) < 3) return null;
  const cityId = state.player?.currentCityId ?? 1;
  const present = HERO_NPCS.filter((h) => npcCityOf(sim, h) === cityId);
  if (present.length === 0) return null;

  const nemesis = present.find((h) => (getNpcDynamicState(state, h.id)?.isNemesis));
  if (trigger === 'day') {
    if (!nemesis) return null;
    if (roll(state, 1, 100) > 35) return null;
    return startCityEncounter(state, nemesis.id, 'nemesis');
  }

  const confidant = present.find((h) => int(state.social?.affinity?.[h.id] ?? state.social?.affinity?.[String(h.id)], 0) >= 45);
  const target = nemesis || confidant || present[0];
  const chance = nemesis ? 80 : 45;
  if (roll(state, 1, 100) > chance) return null;
  return startCityEncounter(state, target.id, 'auto');
}

// --- Roaming NPC Specialty Stalls ---

export function getCityNpcStalls(state, cityId = null) {
  const sim = ensureWorldSimState(state);
  ensureNpcStates(sim);
  const cid = cityId ?? state.player?.currentCityId ?? 1;
  const present = HERO_NPCS.filter((h) => npcCityOf(sim, h) === cid);
  const stalls = [];
  for (const hero of present) {
    const dyn = getNpcDynamicState(state, hero.id);
    const aff = int(state.social?.affinity?.[hero.id] ?? state.social?.affinity?.[String(hero.id)], 0);
    const discountPct = Math.min(20, Math.floor(aff / 5));
    const stockIds = STALL_STOCK_BY_PATH[dyn?.daoPath] ?? [25, 11];
    const items = stockIds
      .map((itemId) => {
        const item = findItem(itemId);
        if (!item) return null;
        const unitPrice = Math.max(10, Math.round(item.basePrice * (1 - discountPct / 100)));
        return { itemId: item.id, nameVi: item.nameVi, rarity: item.rarity, unitPrice, discountPct, descVi: item.descVi || '' };
      })
      .filter(Boolean);
    stalls.push({
      npcId: hero.id,
      npcNameVi: hero.nameVi,
      daoPath: dyn?.daoPath || 'alchemy',
      discountPct,
      items
    });
  }
  return stalls;
}

function buyFromNpcStall(state, npcId, itemId, quantity = 1) {
  const qty = Math.max(1, Math.min(10, int(quantity, 1)));
  const cityId = state.player?.currentCityId ?? 1;
  const stalls = getCityNpcStalls(state, cityId);
  const stall = stalls.find((s) => s.npcId === int(npcId, 0));
  if (!stall) throw new SimError('npc.stall_absent', 'Danh sĩ này không còn bày sạp tại thành hiện tại.');
  const offer = stall.items.find((i) => i.itemId === int(itemId, 0));
  if (!offer) throw new SimError('npc.stall_item', 'Sạp này không có món đồ đó.');
  const totalCost = offer.unitPrice * qty;
  chargeLiquid(state, totalCost, 'NPC.STALL_BUY', `Mua ${qty} ${offer.nameVi} tại sạp ${stall.npcNameVi}`, 'trade');
  addBagItem(state, cityId, offer.itemId, qty);
  adjustAffinity(state, stall.npcId, 3);
  recordNpcMemory(state, stall.npcId, 'stall_buy', `Mua ${qty} ${offer.nameVi} tại sạp dã ngoại.`);
  if (offer.rarity === 'rare' || offer.rarity === 'epic' || offer.rarity === 'legendary') {
    pushWorldFeed(state, {
      kind: 'trade',
      cityId,
      npcId: stall.npcId,
      titleVi: `Giao dịch hiếm tại ${findCity(cityId)?.nameVi ?? ''}`,
      bodyVi: `${state.player.name} mua ${qty} ${offer.nameVi} từ sạp của ${stall.npcNameVi}.`,
      tone: 'info'
    });
  }
  return {
    message: `Mua ${qty} ${offer.nameVi} từ sạp ${stall.npcNameVi} hết ${totalCost} linh thạch${stall.discountPct > 0 ? ` (giảm ${stall.discountPct}% thân thiết)` : ''} · +3 Hảo Cảm.`,
    daysAdvanced: 0
  };
}

// --- Command Router & Preview ---

export function previewNpcInteractionCommand(state, commandId, quantity = 1) {
  const parts = String(commandId || '').split(':');
  const [verb, action, arg1] = parts;
  if (verb === 'npc_prop') {
    if (action === 'accept') return 'Chấp nhận lời mời tương tác 2 chiều của danh sĩ.';
    if (action === 'haggle') return 'Mặc cả thêm +15% giá (phụ thuộc Mị lực và tính cách danh sĩ).';
    if (action === 'decline') return 'Từ chối lời mời (danh sĩ kiêu ngạo/âm hiểm có thể tăng nhẹ oán hận).';
  }
  if (verb === 'npc_coop') return 'Ra chiêu cùng danh sĩ trong Liệt Phùng.';
  if (verb === 'npc_rescue') return 'Hành động phá vây giải cứu danh sĩ (+40 Ân Tình khi thành công).';
  if (verb === 'npc_spar') return 'Chọn thế chiêu trong trận luận đạo 3 hiệp.';
  if (verb === 'npc_enc') {
    if (action === 'meet') return `Chủ động gặp gỡ ${findHero(int(arg1, 0))?.nameVi ?? 'danh sĩ'} ngay tại thành.`;
    return 'Chọn cách ứng xử trong cuộc chạm trán với danh sĩ.';
  }
  if (verb === 'npc_stall') {
    return `Mua ${Math.max(1, int(quantity, 1))} món đặc sản trực tiếp từ sạp dã ngoại của danh sĩ (+3 Hảo Cảm).`;
  }
  return 'Tương tác với danh sĩ Cửu Châu.';
}

export function executeNpcInteractionCommand(state, commandId, quantity = 1) {
  const parts = String(commandId || '').split(':');
  const [verb, action, arg1, arg2] = parts;
  if (verb === 'npc_prop') return executeProposalAction(state, arg1, action);
  if (verb === 'npc_coop' && action === 'act') return actCoopSession(state, arg1);
  if (verb === 'npc_rescue' && action === 'act') return actRescueSession(state, arg1);
  if (verb === 'npc_spar' && action === 'act') return actSparSession(state, arg1);
  if (verb === 'npc_enc') {
    if (action === 'meet') return startCityEncounter(state, int(arg1, 0), 'auto');
    if (action === 'act') return actCityEncounter(state, arg1);
  }
  if (verb === 'npc_stall' && action === 'buy') return buyFromNpcStall(state, arg1, arg2, quantity);
  throw new SimError('npc.unknown_command', `Lệnh tương tác NPC không hợp lệ: ${commandId}`);
}

// --- Screen Section Renderers ---

export function renderNpcProposalsSection(state) {
  const sim = reconcileNpcOutreach(state);
  const dayNow = state.clock?.dayIndex ?? 0;
  const proposals = (sim.npcProposals || []).filter((p) => int(p.expiresDay, dayNow) >= dayNow);
  const rows = proposals.length > 0
    ? proposals.map((p) => {
      const left = Math.max(0, int(p.expiresDay, dayNow) - dayNow);
      const cmds = [];
      if (p.kind === 'trade_offer') {
        cmds.push({ id: `npc_prop:accept:${p.id}`, label: p.tradeMode === 'buy' ? 'Đồng ý bán' : 'Mua hữu nghị', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${p.offerPrice} linh thạch` });
        if (!p.haggled) {
          cmds.push({ id: `npc_prop:haggle:${p.id}`, label: 'Mặc cả', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '±15%' });
        }
      } else {
        cmds.push({ id: `npc_prop:accept:${p.id}`, label: p.kind === 'gate_coop' ? 'Nhận lời' : p.kind === 'rescue_sos' ? 'Ứng cứu ngay' : 'Nhận chiến thư', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '3 hồi' });
      }
      cmds.push({ id: `npc_prop:decline:${p.id}`, label: 'Từ chối', kind: 'Ghost', requiresQuantity: false, hasPreview: true, cost: 'Đóng' });
      return {
        cells: [p.npcNameVi, p.titleVi, p.rewardHintVi, `Còn ${left} ngày`],
        commands: cmds,
        title: `${p.titleVi} (${p.personaLabelVi})`,
        details: [
          { label: 'Lời nhắn', value: p.bodyVi },
          { label: 'Tính cách', value: p.personaLabelVi },
          { label: 'Phần thưởng', value: p.rewardHintVi }
        ],
        rarityHint: p.kind === 'rescue_sos' ? 'legendary' : p.kind === 'gate_coop' ? 'epic' : 'rare',
        focusCityId: p.cityId || null,
        tags: ['proposal'],
        isMuted: false
      };
    })
    : [{
      cells: ['—', 'Chưa có lời mời chủ động nào', '—', '—'],
      commands: [],
      title: 'Tạm yên ắng',
      details: [{ label: 'Gợi ý', value: 'Chỉ danh sĩ đã quen, hoặc đang ở cùng thành, mới gửi truyền âm.' }],
      tags: ['proposal'],
      isMuted: true
    }];

  return {
    heading: `Đề Nghị Chủ Động Từ Danh Sĩ (${proposals.length})`,
    columns: ['Danh sĩ', 'Đề nghị', 'Thưởng', 'Thời hạn'],
    rows,
    viewMode: 'DefaultTable'
  };
}

export function renderNpcStallSection(state) {
  const stalls = getCityNpcStalls(state);
  if (stalls.length === 0) return null;
  const rows = [];
  for (const s of stalls) {
    for (const item of s.items) {
      rows.push({
        cells: [
          s.npcNameVi,
          item.nameVi,
          `${item.unitPrice} linh thạch${item.discountPct > 0 ? ` (-${item.discountPct}%)` : ''}`,
          item.rarity
        ],
        commands: [{
          id: `npc_stall:buy:${s.npcId}:${item.itemId}`,
          label: 'Mua ngay',
          kind: 'Primary',
          requiresQuantity: true,
          hasPreview: true,
          cost: `${item.unitPrice} linh thạch`
        }],
        title: `${item.nameVi} · Sạp ${s.npcNameVi}`,
        details: [
          { label: 'Chủ sạp', value: `${s.npcNameVi} (ưu đãi thân thiết -${s.discountPct}%)` },
          { label: 'Mô tả', value: item.descVi || '—' }
        ],
        rarityHint: item.rarity,
        tags: ['stall'],
        isMuted: false
      });
    }
  }
  return {
    heading: `Sạp Dã Ngoại Của Danh Sĩ Tại Thành (${rows.length})`,
    columns: ['Danh sĩ', 'Đặc sản', 'Giá hữu nghị', 'Phẩm'],
    rows,
    viewMode: 'DefaultTable'
  };
}

export function renderWorldFeedSection(state) {
  const sim = ensureWorldSimState(state);
  const feed = Array.isArray(sim.worldFeed) ? [...sim.worldFeed].slice(-12).reverse() : [];
  const rows = feed.length > 0
    ? feed.map((item) => ({
      cells: [item.dateShort || '—', item.titleVi, item.bodyVi],
      commands: [],
      title: item.titleVi,
      details: [{ label: 'Chi tiết', value: item.bodyVi }],
      rarityHint: item.tone === 'epic' ? 'legendary' : item.tone === 'warn' ? 'epic' : 'rare',
      focusCityId: item.cityId || null,
      tags: ['chronicle'],
      isMuted: false
    }))
    : [{
      cells: ['—', 'Chưa có tin nóng Cửu Châu', 'Tiếp tục du hành để nghe phong thanh bốn phương.'],
      commands: [],
      title: 'Bảng tin yên ắng',
      details: [],
      tags: ['chronicle'],
      isMuted: true
    }];

  return {
    heading: 'Bảng Tin Cửu Châu (Nhịp Sống Thế Giới)',
    columns: ['Ngày', 'Tin tức', 'Diễn biến'],
    rows,
    viewMode: 'DefaultTable'
  };
}
