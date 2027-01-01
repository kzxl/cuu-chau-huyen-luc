/** Split from npc-interactions.js — proposals. */
import { CITIES, citiesNear, findCity } from '../../core/world-data.js';
import { HERO_NPCS, getNpcPersona } from '../character-data.js';
import { findItem } from '../economy-data.js';
import { ensureNpcStates } from '../world-sim.js';
import { gateGrade } from '../gates.js';
import { MAX_PROPOSALS, int, roll, qtyAt, pushWorldFeed, npcCityOf, npcMayReachPlayer, reconcileNpcOutreach } from './shared.js';
import { buildCourtshipProposal, isCourtshipKind, pickCourtshipCandidate } from './courtship.js';

function allocProposalId(sim) {
  const id = Math.max(1, int(sim.nextProposalId, 1));
  sim.nextProposalId = id + 1;
  return id;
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
    const near = citiesNear(state.player?.currentCityId ?? npcLoc).filter((c) => c.id !== (state.player?.currentCityId ?? npcLoc));
    const pool = near.length ? near : CITIES.slice(0, Math.min(25, CITIES.length));
    const trapCity = pool[roll(state, 0, pool.length - 1)];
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

/** At most one courtship proposal is pending at a time; only eligible (reachable, fond) heroes court. */
function maybeSpawnCourtship(state, sim) {
  if ((sim.npcProposals || []).some((p) => isCourtshipKind(p.kind))) return;
  if (sim.npcProposals.length >= MAX_PROPOSALS) return;
  const usedNpcs = new Set(sim.npcProposals.map((p) => p.npcId));
  const npc = pickCourtshipCandidate(state, sim, usedNpcs);
  if (!npc || roll(state, 1, 100) > 35) return;
  const prop = buildCourtshipProposal(state, sim, npc, allocProposalId);
  sim.npcProposals.push(prop);
  pushWorldFeed(state, {
    kind: 'proposal',
    cityId: prop.cityId,
    npcId: prop.npcId,
    titleVi: `${prop.npcNameVi} gửi gắm tâm tư`,
    bodyVi: prop.titleVi,
    tone: 'info'
  });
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

  maybeSpawnCourtship(state, sim);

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

export function findProposal(sim, proposalId) {
  const id = int(proposalId, 0);
  return (sim.npcProposals || []).find((p) => p.id === id) ?? null;
}

export function removeProposal(sim, proposalId) {
  const id = int(proposalId, 0);
  sim.npcProposals = (sim.npcProposals || []).filter((p) => p.id !== id);
}
