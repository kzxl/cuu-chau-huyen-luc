/** Package B: Grand Auction House, Post-Auction Ambush, Favor Rescue & Nemesis Showdowns. */
import { createRng } from '../core/rng.js';
import { formatDateShort } from '../core/clock.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import {
  SimError,
  ensureAbodeAndEventsState,
  ensureCultivationState,
  ensureGuildAndFavorState,
  ensureInteractiveState,
  ensureWorldSimState
} from '../core/state.js';
import { findCity } from '../core/world-data.js';
import { logChronicle } from '../core/state-utils.js';
import { HERO_NPCS, findHero } from './character-data.js';
import { computeCombatBreakdown } from './character-power.js';
import { adjustNpcGrudge, ensureNpcStates, getNpcDynamicState } from './world-sim.js';
import { scaleFatigueGain } from './constitutions.js';
import { pushSessionBeat } from './event-beats.js';
import { AUCTION_CITIES, findItem } from './economy-data.js';
import { ensureNpcWealth } from './intel-auction.js';
import { queueAcquiredArtifactProvenance } from './world-sim/npc-legacy.js';

const PROXY_FEE = 40;
const WARD_TALISMAN_ID = 28;

export const AUCTION_CATALOG = [
  { code: 'heaven_fire_seed', nameVi: 'Thiên Hỏa Tinh Chủng', basePrice: 320, paths: ['alchemy', 'forging'], descVi: '+1 Ngộ đạo, +45 Tu Vi, +8 Căn cơ.', effect: 'fire' },
  { code: 'nine_turn_pill', nameVi: 'Cửu Chuyển Kim Đan', basePrice: 380, paths: ['alchemy', 'body'], descVi: '+80 Tu Vi, +30 linh khí, -20 Tâm ma & Đan độc.', effect: 'pill' },
  { code: 'hidden_realm_map', nameVi: 'Tàn Đồ Bí Cảnh Ẩn', basePrice: 280, paths: ['formation', 'beast'], descVi: '+2 Ngộ đạo, +30 Danh vọng, +1 Hộ Mạch Phù.', effect: 'map' },
  { code: 'chaos_purify_pill', nameVi: 'Hỗn Độn Tẩy Tủy Đan', basePrice: 460, paths: ['body', 'sword'], descVi: 'Thăng +1 bậc Linh Căn (tối đa Hỗn Độn), +10 Căn cơ.', effect: 'root' },
  { code: 'primordial_sword', nameVi: 'Thái Cổ Kiếm Phôi', basePrice: 360, paths: ['sword', 'forging'], descVi: '+1 Kiếm Phôi, +5 Võ lực, +20 Danh vọng.', effect: 'sword' },
  { code: 'spirit_array_disc', nameVi: 'Tụ Linh Trận Bàn', basePrice: 340, paths: ['formation', 'merchant'], descVi: 'Tăng +1 cấp Tụ Linh Trận Động Phủ (hoặc +30 linh khí).', effect: 'array' },
  { code: 'tenk_spirit_milk', nameVi: 'Vạn Năm Linh Nhũ', basePrice: 300, paths: ['beast', 'alchemy'], descVi: '+40 Tu Vi, +15 thể lực tối đa, -25 mệt.', effect: 'milk' },
  { code: 'golden_ward_armor', nameVi: 'Hộ Thân Kim Giáp', basePrice: 350, paths: ['body', 'merchant'], descVi: '+1 Huyền Thiết Giáp, +1 Hộ Mạch Phù, +4 Thể chất.', effect: 'armor' }
];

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

function addBagItem(state, cityId, itemId, qty) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const next = qtyAt(state, cityId, itemId) + qty;
  if (next <= 0) {
    delete state.bag[cityId][itemId];
    delete state.bag[cityId][String(itemId)];
  } else {
    state.bag[cityId][itemId] = next;
  }
}

function pickBiddersForLot(state, sim, lotSpec, usedNpcIds) {
  ensureNpcStates(sim);
  const candidates = HERO_NPCS.filter((npc) => !usedNpcIds.has(npc.id));
  const preferred = candidates.filter((npc) => {
    const st = sim.npcStates[npc.id] ?? sim.npcStates[String(npc.id)];
    return lotSpec.paths.includes(st?.daoPath);
  });
  const pool = preferred.length >= 2 ? preferred : candidates;
  const bidders = [];
  const chosen = new Set();
  for (let i = 0; i < 2 && pool.length > chosen.size; i += 1) {
    const pick = pool[(lotSpec.basePrice + i * 7 + (sim.auction?.id || 1) * 3) % pool.length];
    if (chosen.has(pick.id)) continue;
    chosen.add(pick.id);
    const dyn = getNpcDynamicState(state, pick.id);
    const maxWilling = Math.round(lotSpec.basePrice * (1.35 + (dyn?.realmTier || 1) * 0.16));
    bidders.push({
      npcId: pick.id,
      nameVi: pick.nameVi,
      realmNameVi: dyn?.realmNameVi || pick.realmNameVi,
      maxWilling
    });
  }
  return bidders;
}

/** Lot for an NPC consignment (pill or weapon); bidders exclude the seller and lots 0-1 bidders. */
function buildConsignedLot(state, sim, c, lots) {
  if (!c || !(Number(c.itemId) > 0)) return null;
  const basePrice = Math.max(c.reservePrice || 0, Math.ceil((c.basePrice || 100) * 1.3));
  const usedNpcIds = new Set([c.sellerId]);
  for (const lot of lots.slice(0, 2)) for (const b of lot.bidders || []) usedNpcIds.add(b.npcId);
  const bidders = pickBiddersForLot(state, sim, { basePrice, paths: ['alchemy', 'forging', 'merchant'] }, usedNpcIds);
  const lot = {
    code: 'npc_consign_' + c.id,
    nameVi: findItem(c.itemId)?.nameVi ?? 'Đan dược quý',
    descVi: 'Ký gửi bởi ' + (c.sellerNameVi || 'Danh sư') + ' · nguồn gốc bảo chứng.',
    effect: 'npc_item',
    sourceType: 'npc_consignment',
    sourceId: c.id,
    itemId: c.itemId,
    qty: c.qty || 1,
    sellerId: c.sellerId,
    sellerNameVi: c.sellerNameVi,
    sellerIsHero: Boolean(c.sellerIsHero),
    makerNpcId: c.makerNpcId,
    makerNameVi: c.makerNameVi,
    basePrice,
    currentBid: basePrice,
    highestBidderType: 'npc',
    highestBidderNpcId: bidders[0]?.npcId ?? HERO_NPCS[0].id,
    highestBidderNameVi: bidders[0]?.nameVi ?? 'Tán Tu Bí Ẩn',
    bidders,
    resolved: false,
    winnerNameVi: ''
  };
  if (c.instanceId != null) lot.instanceId = c.instanceId;
  return lot;
}

/** Credits the consigning NPC with the hammer price (wealth capped at 8000). */
function creditConsignmentSeller(state, lot) {
  const price = Math.max(0, Number(lot.currentBid || lot.basePrice) || 0);
  if (!price || lot.sellerId == null) return;
  const sim = state.worldSim;
  const hero = findHero(lot.sellerId);
  if (hero) {
    const current = ensureNpcWealth(state, hero.id);
    state.worldSim.npcStates[hero.id].wealth = Math.min(8000, (Number(current) || 0) + price);
    return;
  }
  const dyn = Array.isArray(sim?.dynamicNpcs) ? sim.dynamicNpcs.find((n) => n?.id === lot.sellerId) : null;
  if (dyn) dyn.wealth = Math.min(8000, (Number(dyn.wealth) || 0) + price);
}

export function openAuction(state, sim, dayIndex) {
  const auctionId = (sim.auction?.id || 0) + 1;
  const cityId = AUCTION_CITIES[(auctionId - 1) % AUCTION_CITIES.length];
  const shuffled = [...AUCTION_CATALOG];
  const lots = [];
  const usedNpcIds = new Set();
  for (let i = 0; i < 3; i += 1) {
    const idx = (auctionId * 3 + i * 2 + roll(state, 0, shuffled.length - 1)) % shuffled.length;
    const spec = shuffled.splice(idx, 1)[0];
    const bidders = pickBiddersForLot(state, sim, spec, usedNpcIds);
    for (const b of bidders) usedNpcIds.add(b.npcId);
    lots.push({
      code: spec.code,
      nameVi: spec.nameVi,
      descVi: spec.descVi,
      effect: spec.effect,
      basePrice: spec.basePrice,
      currentBid: spec.basePrice,
      highestBidderType: 'npc',
      highestBidderNpcId: bidders[0]?.npcId ?? HERO_NPCS[0].id,
      highestBidderNameVi: bidders[0]?.nameVi ?? 'Tán Tu Bí Ẩn',
      bidders,
      resolved: false,
      winnerNameVi: ''
    });
  }
  if (Array.isArray(sim.npcConsignments) && sim.npcConsignments.length > 0) {
    const consigned = buildConsignedLot(state, sim, sim.npcConsignments.shift(), lots);
    if (!sim.npcConsignments.length) delete sim.npcConsignments;
    if (consigned) lots[2] = consigned;
  }
  sim.auction = {
    active: true,
    id: auctionId,
    cityId,
    startDay: dayIndex,
    endDay: dayIndex + 10,
    nextAuctionDay: dayIndex + 30,
    lots,
    currentLotIdx: 0,
    wonLots: []
  };
  logChronicle(
    state,
    'Hội Đấu Giá Cửu Châu khai mạc',
    `Kỳ ${auctionId} mở cửa tại ${findCity(cityId)?.nameVi ?? ''} trong 10 ngày với 3 kiện bảo vật độc bản.`,
    cityId
  );
}

export function tickAuctionDays(state, days) {
  const span = Math.max(0, Math.trunc(Number(days) || 0));
  if (span <= 0) return;
  const sim = ensureWorldSimState(state);
  const dayNow = state.clock?.dayIndex ?? 0;
  if (sim.auction.active) {
    if (dayNow > (sim.auction.endDay ?? 0)) {
      sim.auction.active = false;
      sim.auction.nextAuctionDay = dayNow + 30;
    }
    return;
  }
  if (dayNow >= (sim.auction.nextAuctionDay ?? 12)) {
    openAuction(state, sim, dayNow);
  }
}

function applyLotEffect(state, lot) {
  const c = ensureCultivationState(state);
  ensureAbodeAndEventsState(state);
  const cityId = state.player?.currentCityId ?? 1;
  switch (lot.effect) {
    case 'fire':
      c.daoInsights = Math.min(99, (c.daoInsights || 0) + 1);
      c.cultivationExp = Math.min(2500, (c.cultivationExp || 0) + 45);
      c.foundation = Math.min(100, (c.foundation || 80) + 8);
      break;
    case 'pill':
      c.cultivationExp = Math.min(2500, (c.cultivationExp || 0) + 80);
      c.spiritQi = (c.spiritQi || 0) + 30;
      c.heartDemon = Math.max(0, (c.heartDemon || 0) - 20);
      c.pillToxicity = Math.max(0, (c.pillToxicity || 0) - 20);
      break;
    case 'map':
      c.daoInsights = Math.min(99, (c.daoInsights || 0) + 2);
      state.player.fame = Math.min(99999, (state.player.fame || 0) + 30);
      addBagItem(state, cityId, WARD_TALISMAN_ID, 1);
      break;
    case 'root':
      c.rootGrade = Math.min(5, (c.rootGrade || 1) + 1);
      c.foundation = Math.min(100, (c.foundation || 80) + 10);
      break;
    case 'sword':
      addBagItem(state, cityId, 16, 1);
      if (state.player?.attributes) state.player.attributes.war = Math.min(150, (state.player.attributes.war || 50) + 5);
      state.player.fame = Math.min(99999, (state.player.fame || 0) + 20);
      break;
    case 'array':
      if (state.abode?.founded && (state.abode.facilities.spiritArray || 1) < 3) {
        state.abode.facilities.spiritArray += 1;
      } else {
        c.spiritQi = (c.spiritQi || 0) + 30;
      }
      break;
    case 'milk':
      c.cultivationExp = Math.min(2500, (c.cultivationExp || 0) + 40);
      state.player.maxStamina = (state.player.maxStamina || 120) + 15;
      state.player.fatigue = Math.max(0, (state.player.fatigue || 0) - 25);
      break;
    case 'armor':
      addBagItem(state, cityId, 6, 1);
      addBagItem(state, cityId, WARD_TALISMAN_ID, 1);
      if (state.player?.attributes) state.player.attributes.con = Math.min(150, (state.player.attributes.con || 50) + 4);
      break;
    case 'npc_item': {
      if (!(Number(lot.itemId) > 0)) break;
      addBagItem(state, cityId, Number(lot.itemId), lot.qty || 1);
      creditConsignmentSeller(state, lot);
      if (lot.instanceId != null) {
        const artifact = (state.worldSim?.npcArtifacts ?? []).find((a) => a?.i === lot.instanceId);
        if (artifact) {
          artifact.st = 'bag';
          queueAcquiredArtifactProvenance(state, artifact);
        }
      }
      break;
    }
    default:
      break;
  }
}

function refreshAuctionView(state, session) {
  const sim = ensureWorldSimState(state);
  const lots = sim.auction.lots || [];
  const idx = Math.min(lots.length - 1, Math.max(0, session.step - 1));
  const lot = lots[idx];
  if (!lot) {
    session.choices = [{ commandId: 'auction:pass', label: 'Rời Hội Đấu Giá', desc: 'Kết thúc phiên đấu giá.', tone: 'Primary', screenId: 'trade.bazaar' }];
    return;
  }
  const smallBid = Math.round(lot.currentBid * 1.15);
  const largeBid = Math.round(lot.currentBid * 1.35);
  const intBid = Math.round(lot.currentBid * 1.2);
  session.subtitleVi = `Kiện ${idx + 1}/${lots.length}: ${lot.nameVi} · ${findCity(sim.auction.cityId)?.nameVi ?? ''}`;
  session.metrics = [
    { label: 'Giá hiện tại', value: `${lot.currentBid} linh thạch`, tone: 'Warning' },
    { label: 'Dẫn đầu', value: lot.highestBidderNameVi, tone: lot.highestBidderType === 'player' ? 'Positive' : 'Neutral' },
    { label: 'Túi hiện có', value: `${state.ledger?.liquid ?? 0} linh thạch`, tone: 'Neutral' }
  ];
  session.narrativeVi = `${lot.nameVi}: ${lot.descVi} — Đối thủ: ${(lot.bidders || []).map((b) => `${b.nameVi} (${b.realmNameVi})`).join(' · ')}.`;
  if (lot.highestBidderType === 'player') {
    session.choices = [
      { commandId: 'auction:next', label: `Chốt mua (${lot.currentBid} linh thạch)`, desc: `Thanh toán & nhận ngay ${lot.nameVi}!`, tone: 'Primary', screenId: 'trade.bazaar' },
      { commandId: 'auction:pass', label: 'Nhường kiện này', desc: 'Bỏ qua để giữ linh thạch cho kiện sau.', tone: 'Secondary', screenId: 'trade.bazaar' }
    ];
  } else {
    session.choices = [
      { commandId: 'auction:bid:small', label: `Trả giá (${smallBid} linh thạch)`, desc: 'Tăng +15% giá hiện tại.', tone: 'Primary', screenId: 'trade.bazaar' },
      { commandId: 'auction:bid:large', label: `Đấu mạnh (${largeBid} linh thạch)`, desc: 'Tăng +35% để át vía đối thủ.', tone: 'Primary', screenId: 'trade.bazaar' },
      { commandId: 'auction:bid:intimidate', label: `Uy áp (${intBid} linh thạch)`, desc: 'Lấy cảnh giới/danh vọng ép NPC (+18 oán hận đối thủ).', tone: 'Danger', screenId: 'trade.bazaar' },
      { commandId: 'auction:pass', label: 'Bỏ qua kiện này', desc: 'Chuyển sang kiện tiếp theo / rời hội.', tone: 'Secondary', screenId: 'trade.bazaar' }
    ];
  }
}

export function startAuctionSession(state) {
  ensureInteractiveState(state);
  const sim = ensureWorldSimState(state);
  if (!sim.auction?.active) {
    throw new SimError('auction.inactive', 'Hội Đấu Giá Cửu Châu hiện chưa mở. Vui lòng xem lịch đếm ngược.');
  }
  const cityId = state.player?.currentCityId ?? 1;
  if (cityId !== sim.auction.cityId) {
    chargeLiquid(state, PROXY_FEE, 'AUCTION.PROXY', `Phí ủy thác tham gia Đấu Giá Hội tại ${findCity(sim.auction.cityId)?.nameVi}`, 'economy');
  }
  const nextIdx = (sim.auction.lots || []).findIndex((l) => !l.resolved);
  if (nextIdx < 0) {
    throw new SimError('auction.finished', 'Cả 3 kiện bảo vật của kỳ này đều đã chốt chủ.');
  }
  const session = {
    kind: 'auction',
    titleVi: 'Hội Đấu Giá Cửu Châu',
    subtitleVi: '',
    step: nextIdx + 1,
    totalSteps: sim.auction.lots.length,
    narrativeVi: '',
    log: [],
    beats: [],
    metrics: [],
    choices: []
  };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: 'Khai Mạc',
    actorVi: 'Chủ Trì Đấu Giá',
    tone: 'info',
    textVi: `Tiếng chuông ngân vang tại ${findCity(sim.auction.cityId)?.nameVi ?? ''}! Kỳ đấu giá #${sim.auction.id} chính thức mở màn.`,
    deltaVi: `${sim.auction.lots.length} kiện bảo vật`
  });
  refreshAuctionView(state, session);
  state.activeSession = session;
  return { message: `Đã vào Hội Đấu Giá Cửu Châu! Đang đấu kiện ${nextIdx + 1}/${sim.auction.lots.length}.`, daysAdvanced: 0 };
}

export function startAmbushSession(state, attackerNpcId, treasureValue = 300, reasonVi = 'Sát nhân đoạt bảo sau Hội Đấu Giá') {
  ensureInteractiveState(state);
  ensureGuildAndFavorState(state);
  const npc = findHero(attackerNpcId) ?? HERO_NPCS[0];
  const dyn = getNpcDynamicState(state, npc.id);
  const cityId = state.player?.currentCityId ?? 1;
  const bribe = Math.max(40, Math.min(state.ledger?.liquid ?? 0, Math.round(treasureValue * 0.2)));
  const hasWard = qtyAt(state, cityId, WARD_TALISMAN_ID) > 0;
  let rescueNpc = null;
  let bestFavor = 24;
  for (const h of HERO_NPCS) {
    if (h.id === npc.id) continue;
    const f = Math.trunc(state.social?.favors?.[h.id] ?? state.social?.favors?.[String(h.id)] ?? 0);
    if (f > bestFavor) { bestFavor = f; rescueNpc = h; }
  }
  const choices = [
    { commandId: 'ambush:act:fight', label: 'Nghênh Chiến Trực Diện', desc: `Đọ chiến lực với ${npc.nameVi} (${dyn?.realmNameVi}). Thắng cướp +180 linh thạch!`, tone: 'Danger', screenId: 'trade.bazaar' },
    { commandId: 'ambush:act:flee', label: hasWard ? 'Đốt Hộ Mạch Phù Độn Chạy' : 'Vận Khí Độn Tẩu', desc: hasWard ? 'Dùng 1 Hộ Mạch Phù thoát an toàn 100%.' : 'Hao 20 khí & 18 thể lực để thoát thân.', tone: 'Secondary', screenId: 'trade.bazaar' },
    { commandId: 'ambush:act:bribe', label: `Nộp ${bribe} linh thạch mua lộ`, desc: 'Phá tài tiêu tai, giữ nguyên bảo vật.', tone: 'Secondary', screenId: 'trade.bazaar' }
  ];
  if (rescueNpc) {
    choices.unshift({
      commandId: 'ambush:act:call_favor',
      label: `Gọi ${rescueNpc.nameVi} Cứu Viện`,
      desc: `Dùng 25 Ân Tình (${bestFavor} hiện có) nhờ giải vây an toàn 100%!`,
      tone: 'Primary',
      screenId: 'trade.bazaar'
    });
  }
  state.activeSession = {
    kind: 'ambush',
    titleVi: 'Phục Kích · Sát Nhân Đoạt Bảo',
    subtitleVi: `${npc.nameVi} (${dyn?.realmNameVi}) chặn đường!`,
    step: 1,
    totalSteps: 1,
    attackerNpcId: npc.id,
    attackerNameVi: npc.nameVi,
    attackerPower: Math.round(50 + (dyn?.realmTier || 1) * 20 + (npc.stats?.war || 60) * 0.5 + (dyn?.powerBonus || 0)),
    treasureValue,
    narrativeVi: `${reasonVi}! ${npc.nameVi} tỏa sát khí khóa lối rời ${findCity(cityId)?.nameVi ?? ''}. Ngươi tính đối phó ra sao?`,
    log: [],
    beats: [],
    metrics: [
      { label: 'Chiến lực bạn', value: String(computeCombatBreakdown(state).total), tone: 'Positive' },
      { label: 'Địch thủ', value: `${npc.nameVi}`, tone: 'Warning' },
      { label: 'Ân tình gọi được', value: rescueNpc ? rescueNpc.nameVi : 'Chưa đủ 25', tone: rescueNpc ? 'Positive' : 'Neutral' }
    ],
    choices
  };
}

function advanceAuctionOrAmbush(state, sim, session) {
  const nextIdx = (sim.auction.lots || []).findIndex((l) => !l.resolved);
  if (nextIdx >= 0) {
    session.step = nextIdx + 1;
    refreshAuctionView(state, session);
    return { message: `Chuyển sang kiện ${nextIdx + 1}/${sim.auction.lots.length}: ${sim.auction.lots[nextIdx].nameVi}.`, daysAdvanced: 0 };
  }
  const wonCount = (sim.auction.wonLots || []).length;
  const lastWon = sim.auction.wonLots?.[wonCount - 1];
  const wardLv = state.abode?.founded ? (state.abode.facilities?.wardArray || 0) : 0;
  const triggerChance = Math.max(0, 75 - wardLv * 25);
  state.activeSession = null;
  if (wonCount > 0 && roll(state, 1, 100) <= triggerChance) {
    const rivalId = lastWon?.outbidNpcId ?? sim.nemesisIds?.[0] ?? HERO_NPCS[0].id;
    startAmbushSession(state, rivalId, lastWon?.price || 350, `Rời Đấu Giá Hội mang theo ${lastWon?.nameVi || 'bảo vật'}`);
    return { message: `Kết thúc phiên đấu giá! Nhưng vừa bước ra khỏi thành đã gặp phục kích đoạt bảo!`, daysAdvanced: 0 };
  }
  return { message: `Kết thúc Hội Đấu Giá Cửu Châu (thắng ${wonCount} kiện bảo vật)!`, daysAdvanced: 0 };
}

export function actAuction(state, action, subArg = '') {
  const sim = ensureWorldSimState(state);
  const session = state.activeSession;
  if (!session || session.kind !== 'auction') throw new SimError('auction.none', 'Bạn chưa vào phiên đấu giá.');
  const lotIdx = Math.max(0, session.step - 1);
  const lot = sim.auction.lots[lotIdx];
  if (!lot) {
    state.activeSession = null;
    return { message: 'Phiên đấu giá đã khép lại.', daysAdvanced: 0 };
  }

  if (action === 'pass') {
    lot.resolved = true;
    lot.winnerNameVi = lot.highestBidderType === 'npc' ? lot.highestBidderNameVi : 'Bỏ cuộc';
    pushSessionBeat(session, { step: session.step, phaseVi: `Kiện ${session.step}`, actorVi: 'Ngươi', tone: 'info', textVi: `Lặng lẽ hạ bài, nhường ${lot.nameVi} cho đối thủ.`, deltaVi: 'Bỏ qua' });
    return advanceAuctionOrAmbush(state, sim, session);
  }

  if (action === 'next') {
    if (lot.highestBidderType !== 'player') throw new SimError('auction.not_leading', 'Bạn chưa phải người trả giá cao nhất.');
    chargeLiquid(state, lot.currentBid, 'AUCTION.WIN', `Đấu giá thành công ${lot.nameVi}`, 'economy');
    lot.resolved = true;
    lot.winnerNameVi = state.player?.name || 'Bạn';
    applyLotEffect(state, lot);
    const outbidNpc = lot.bidders?.[0]?.npcId;
    if (outbidNpc) {
      adjustNpcGrudge(state, outbidNpc, 12, `bị đoạt ${lot.nameVi} ở Hội Đấu Giá`);
      const st = sim.npcStates?.[outbidNpc] ?? sim.npcStates?.[String(outbidNpc)];
      if (st) {
        if (!Array.isArray(st.memories)) st.memories = [];
        st.memories.push({ dayIndex: state.clock?.dayIndex ?? 0, tag: 'auction_outbid', textVi: `Bị hớt tay trên ${lot.nameVi} với giá ${lot.currentBid} linh thạch.` });
        if (st.memories.length > 5) st.memories.splice(0, st.memories.length - 5);
      }
    }
    sim.auction.wonLots.push({ code: lot.code, nameVi: lot.nameVi, price: lot.currentBid, outbidNpcId: outbidNpc });
    logChronicle(state, `Đoạt bảo ${lot.nameVi}`, `Chiến thắng ở Hội Đấu Giá với giá ${lot.currentBid} linh thạch!`, sim.auction.cityId);
    pushSessionBeat(session, { step: session.step, phaseVi: `Chốt Giá`, actorVi: 'Chủ Trì Đấu Giá', tone: 'epic', textVi: `Búa gỗ gõ xuống! ${lot.nameVi} thuộc về ngươi.`, deltaVi: `-${lot.currentBid} linh thạch` });
    return advanceAuctionOrAmbush(state, sim, session);
  }

  if (action === 'bid') {
    const mode = subArg || 'small';
    const mult = mode === 'large' ? 1.35 : mode === 'intimidate' ? 1.2 : 1.15;
    const bid = Math.round(lot.currentBid * mult);
    if ((state.ledger?.liquid ?? 0) < bid) {
      throw new SimError('ledger.insufficient', `Cần ${bid} linh thạch trong túi để trả giá kiện ${lot.nameVi}.`);
    }
    const prevNpcId = lot.highestBidderNpcId;
    lot.currentBid = bid;
    lot.highestBidderType = 'player';
    lot.highestBidderNpcId = null;
    lot.highestBidderNameVi = state.player?.name || 'Bạn';

    if (mode === 'intimidate' && prevNpcId) {
      adjustNpcGrudge(state, prevNpcId, 18, `bị uy áp khi tranh ${lot.nameVi}`);
      pushSessionBeat(session, { step: session.step, phaseVi: `Uy Áp`, actorVi: 'Ngươi', tone: 'danger', textVi: `Phóng sát khí áp đảo khán phòng khi hô giá ${bid} linh thạch! Đối thủ biến sắc lùi bước.`, deltaVi: '+18 Oán hận' });
    } else {
      const challenger = (lot.bidders || []).find((b) => {
        const pressure = mode === 'large' ? 0.85 : 1.0;
        return Math.round(b.maxWilling * pressure) > Math.round(bid * 1.12);
      });
      if (challenger) {
        const npcBid = Math.round(bid * 1.1);
        lot.currentBid = npcBid;
        lot.highestBidderType = 'npc';
        lot.highestBidderNpcId = challenger.npcId;
        lot.highestBidderNameVi = challenger.nameVi;
        pushSessionBeat(session, { step: session.step, phaseVi: `Tranh Giá`, actorVi: challenger.nameVi, tone: 'warn', textVi: `Vừa hô ${bid} linh thạch, ${challenger.nameVi} lập tức giơ bài đè lại!`, deltaVi: `${npcBid} linh thạch` });
      } else {
        pushSessionBeat(session, { step: session.step, phaseVi: `Dẫn Đầu`, actorVi: 'Ngươi', tone: 'positive', textVi: `Mức giá ${bid} linh thạch khiến cả khán phòng im bặt — có thể chốt mua ngay!`, deltaVi: `${bid} linh thạch` });
      }
    }
    refreshAuctionView(state, session);
    return { message: lot.highestBidderType === 'player' ? `Bạn đang dẫn đầu giá ${lot.currentBid} linh thạch!` : `${lot.highestBidderNameVi} vừa nâng giá lên ${lot.currentBid} linh thạch.`, daysAdvanced: 0 };
  }

  throw new SimError('auction.invalid', `Hành động đấu giá không hợp lệ: ${action}`);
}

export function actAmbush(state, choiceKey) {
  ensureInteractiveState(state);
  ensureGuildAndFavorState(state);
  const session = state.activeSession;
  if (!session || session.kind !== 'ambush') throw new SimError('ambush.none', 'Không có trận phục kích nào.');
  const key = String(choiceKey || '').trim();
  const cityId = state.player?.currentCityId ?? 1;
  const wardBonus = state.abode?.founded ? (state.abode.facilities?.wardArray || 0) * 5 : 0;

  if (key === 'call_favor') {
    let bestNpc = null;
    let bestFavor = 24;
    for (const h of HERO_NPCS) {
      if (h.id === session.attackerNpcId) continue;
      const f = Math.trunc(state.social?.favors?.[h.id] ?? state.social?.favors?.[String(h.id)] ?? 0);
      if (f > bestFavor) { bestFavor = f; bestNpc = h; }
    }
    if (!bestNpc) throw new SimError('ambush.no_favor', 'Không có danh sĩ nào nợ ≥25 Ân Tình để gọi cứu viện.');
    state.social.favors[bestNpc.id] = bestFavor - 25;
    state.player.fame = Math.min(99999, (state.player.fame || 0) + 15);
    state.activeSession = null;
    logChronicle(state, `${bestNpc.nameVi} giải vây`, `Dùng 25 Ân Tình gọi ${bestNpc.nameVi} đẩy lui ${session.attackerNameVi}!`);
    return { message: `${bestNpc.nameVi} giáng lâm đẩy lui ${session.attackerNameVi}! (-25 Ân Tình, +15 Danh vọng, an toàn tuyệt đối!)`, daysAdvanced: 0 };
  }

  if (key === 'flee') {
    if (qtyAt(state, cityId, WARD_TALISMAN_ID) > 0) {
      addBagItem(state, cityId, WARD_TALISMAN_ID, -1);
      state.activeSession = null;
      return { message: `Đốt Hộ Mạch Phù phá vòng vây, thoát khỏi ${session.attackerNameVi} an toàn!`, daysAdvanced: 0 };
    }
    state.cultivation.spiritQi = Math.max(0, (state.cultivation.spiritQi || 0) - 20);
    state.player.stamina = Math.max(0, (state.player.stamina || 0) - 18);
    state.activeSession = null;
    return { message: `Vận khí độn tẩu thoát khỏi ${session.attackerNameVi} (-20 linh khí, -18 thể lực).`, daysAdvanced: 0 };
  }

  if (key === 'bribe') {
    const bribe = Math.max(40, Math.min(state.ledger?.liquid ?? 0, Math.round((session.treasureValue || 300) * 0.2)));
    if (bribe > 0) chargeLiquid(state, bribe, 'AMBUSH.BRIBE', `Mua đường thoát khỏi ${session.attackerNameVi}`, 'world');
    state.activeSession = null;
    return { message: `Nộp ${bribe} linh thạch mua đường, ${session.attackerNameVi} hừ lạnh rời đi.`, daysAdvanced: 0 };
  }

  if (key === 'fight') {
    const myPower = computeCombatBreakdown(state).total + wardBonus + roll(state, 1, 18);
    state.activeSession = null;
    if (myPower >= session.attackerPower) {
      payLiquid(state, 180, 'AMBUSH.LOOT', `Phản sát đẩy lui ${session.attackerNameVi}`, 'world');
      state.player.fame = Math.min(99999, (state.player.fame || 0) + 25);
      adjustNpcGrudge(state, session.attackerNpcId, 15, 'bị đánh bại trong trận phục kích');
      logChronicle(state, `Phá phục kích ${session.attackerNameVi}`, `Giữ trọn bảo vật, thu 180 linh thạch chiến lợi phẩm.`);
      return { message: `Đại thắng ${session.attackerNameVi} (${myPower} vs ${session.attackerPower})! Giữ bảo vật, thu +180 linh thạch & +25 Danh vọng!`, daysAdvanced: 1 };
    }
    const loss = Math.min(300, Math.round((state.ledger?.liquid ?? 0) * 0.2));
    if (loss > 0) chargeLiquid(state, loss, 'AMBUSH.LOSS', `Bị ${session.attackerNameVi} ép cướp lộ phí`, 'world');
    state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, 22));
    state.player.stamina = Math.max(0, (state.player.stamina || 0) - 20);
    return { message: `Bị ${session.attackerNameVi} đánh lui (${myPower} vs ${session.attackerPower})! Mất ${loss} linh thạch, mệt +22.`, daysAdvanced: 1 };
  }

  throw new SimError('ambush.choice', `Lựa chọn phục kích không hợp lệ: ${key}`);
}

export function duelNemesis(state, npcIdRaw) {
  const npc = findHero(Number(npcIdRaw));
  if (!npc) throw new SimError('npc.not_found', 'Không tìm thấy tử địch.');
  const dyn = getNpcDynamicState(state, npc.id);
  if (!dyn || !dyn.isNemesis) throw new SimError('nemesis.not_active', `${npc.nameVi} chưa phải Tử Địch.`);
  const myPower = computeCombatBreakdown(state).total + roll(state, 1, 20);
  const foePower = Math.round(48 + dyn.realmTier * 20 + (npc.stats?.war || 60) * 0.45 + dyn.powerBonus);
  if (myPower >= foePower) {
    payLiquid(state, 200, 'NEMESIS.WIN', `Hóa giải ân oán bằng kiếm với ${npc.nameVi}`, 'world');
    state.player.fame = Math.min(99999, (state.player.fame || 0) + 25);
    adjustNpcGrudge(state, npc.id, -35);
    let message = `Chiến thắng Tử Địch ${npc.nameVi} (${myPower} vs ${foePower})! +200 linh thạch, +25 Danh vọng, oán hận -35!`;
    const artifact = (Array.isArray(state.worldSim?.npcArtifacts) ? state.worldSim.npcArtifacts : [])
      .filter((a) => a?.st === 'wielded' && Number(a.w) === npc.id)
      .sort((a, b) => Number(b.f) - Number(a.f))[0];
    if (artifact) {
      artifact.st = 'bag';
      const itemId = Number(artifact.t);
      addBagItem(state, state.player?.currentCityId ?? 1, itemId, 1);
      queueAcquiredArtifactProvenance(state, artifact);
      const itemName = findItem(itemId)?.nameVi ?? artifact.l ?? 'Thần binh';
      logChronicle(state, `Đoạt thần binh từ ${npc.nameVi}`);
      message += ` Đoạt được thần binh ${itemName}!`;
    }
    return { message, daysAdvanced: 1 };
  }
  const fine = Math.min(120, state.ledger?.liquid ?? 0);
  if (fine > 0) chargeLiquid(state, fine, 'NEMESIS.LOSS', `Thất thế trước Tử Địch ${npc.nameVi}`, 'world');
  state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, 18));
  return { message: `Thất thế trước ${npc.nameVi} (${myPower} vs ${foePower}). Mất ${fine} linh thạch, mệt +18.`, daysAdvanced: 1 };
}

export function appeaseNemesis(state, npcIdRaw) {
  const npc = findHero(Number(npcIdRaw));
  if (!npc) throw new SimError('npc.not_found', 'Không tìm thấy danh sĩ.');
  const dyn = getNpcDynamicState(state, npc.id);
  const isBloodFeud = (dyn?.grudge || 0) >= 80;
  const fee = isBloodFeud ? 500 : 250;
  chargeLiquid(state, fee, 'NEMESIS.APPEASE', `Lễ tạ hóa giải oán hận với ${npc.nameVi}`, 'society');
  const after = adjustNpcGrudge(state, npc.id, -40);
  return {
    message: isBloodFeud
      ? `Huyết thù sâu nặng! Phải chi trọng lễ ${fee} linh thạch mới nguôi bớt oán khí với ${npc.nameVi} (còn ${after}/100).`
      : `Đã dâng lễ ${fee} linh thạch hóa giải ân oán với ${npc.nameVi} (oán hận còn ${after}/100).`,
    daysAdvanced: 0
  };
}

export function renderAuctionSection(state) {
  const sim = ensureWorldSimState(state);
  const auction = sim.auction;
  const dayNow = state.clock?.dayIndex ?? 0;
  if (!auction?.active) {
    const left = Math.max(0, (auction?.nextAuctionDay ?? dayNow + 12) - dayNow);
    return {
      heading: 'Hội Đấu Giá Cửu Châu',
      columns: ['Trạng thái', 'Kỳ kế tiếp', 'Mô tả'],
      rows: [{
        cells: ['Chưa khai mạc', `Còn ${left} ngày`, 'Đấu giá 3 kiện bảo vật độc bản cùng danh sĩ Cửu Châu.'],
        commands: [],
        title: 'Lịch Hội Đấu Giá',
        details: [{ label: 'Cảnh báo', value: 'Thắng đấu giá rời thành có nguy cơ gặp phục kích đoạt bảo.' }],
        rarityHint: 'rare',
        isMuted: true
      }],
      viewMode: 'DefaultTable'
    };
  }
  const city = findCity(auction.cityId);
  const curCity = state.player?.currentCityId ?? 1;
  const feeText = curCity === auction.cityId ? 'Tại thành · Miễn phí' : `Từ xa · ${PROXY_FEE} linh thạch`;
  const rows = (auction.lots || []).map((lot, idx) => ({
    cells: [
      `Kiện ${idx + 1}: ${lot.nameVi}`,
      `${lot.currentBid} linh thạch`,
      lot.resolved ? `Đã chốt: ${lot.winnerNameVi}` : `Dẫn đầu: ${lot.highestBidderNameVi}`
    ],
    commands: !lot.resolved && idx === (auction.lots.findIndex((l) => !l.resolved))
      ? [{ id: 'auction:join', label: 'Vào Đấu Giá', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: feeText }]
      : [],
    title: lot.nameVi,
    details: [
      { label: 'Công hiệu', value: lot.descVi },
      { label: 'Địa điểm', value: `${city?.nameVi ?? ''} (hết hạn sau ${Math.max(0, auction.endDay - dayNow)} ngày)` }
    ],
    rarityHint: 'legendary',
    isMuted: lot.resolved,
    focusCityId: auction.cityId
  }));
  return {
    heading: `Hội Đấu Giá Cửu Châu · ${city?.nameVi ?? ''} (Đang mở)`,
    columns: ['Kiện bảo vật', 'Giá hiện tại', 'Trạng thái'],
    rows,
    viewMode: 'DefaultTable'
  };
}

export function executeAuctionCommand(state, commandId) {
  const parts = String(commandId || '').split(':');
  if (parts[0] === 'auction' && parts[1] === 'join') return startAuctionSession(state);
  if (parts[0] === 'auction' && parts[1] === 'bid') return actAuction(state, 'bid', parts[2] || 'small');
  if (parts[0] === 'auction' && parts[1] === 'pass') return actAuction(state, 'pass');
  if (parts[0] === 'auction' && parts[1] === 'next') return actAuction(state, 'next');
  if (parts[0] === 'ambush' && parts[1] === 'act') return actAmbush(state, parts[2]);
  if (parts[0] === 'duel_nemesis') return duelNemesis(state, parts[1]);
  if (parts[0] === 'appease_nemesis') return appeaseNemesis(state, parts[1]);
  throw new SimError('auction.unknown', `Lệnh đấu giá/tử địch không hợp lệ: ${commandId}`);
}
