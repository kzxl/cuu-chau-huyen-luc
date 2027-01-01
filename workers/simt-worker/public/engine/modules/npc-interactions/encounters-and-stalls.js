/** Split from npc-interactions.js — encounters-and-stalls. */
import { chargeLiquid } from '../../core/ledger.js';
import { SimError, ensureCultivationState, ensureWorldSimState, syncSubStage } from '../../core/state.js';
import { citiesNear, findCity } from '../../core/world-data.js';
import { HERO_NPCS, findHero, getNpcPersona } from '../character-data.js';
import { findItem } from '../economy-data.js';
import { scaleFatigueGain } from '../constitutions.js';
import { computeCombatBreakdown } from '../character-power.js';
import { adjustNpcGrudge, ensureNpcStates, getNpcDynamicState } from '../world-sim.js';
import { pushSessionBeat } from '../event-beats.js';
import { evaluateNpcBond, getNpcTradePreference, npcAskMultiplier, npcBidMultiplier, sellDirectToNpc } from '../social-dynamics.js';
import { STALL_STOCK_BY_PATH, int, roll, addBagItem, adjustAffinity, adjustFavor, recordNpcMemory, pushWorldFeed, applyNpcRipple, npcCityOf, reconcileNpcOutreach } from './shared.js';
import { previewSpar, startSpar } from '../sparring.js';
import { CURIO_ITEM_IDS, getCurioFacadeView } from '../curios.js';
import { actCoopSession, actRescueSession, actSparSession, executeProposalAction } from './sessions.js';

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
      const p = computeCombatBreakdown(state).total;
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

/** One dusty curio per stall, rotated by day and stall owner; only the mundane facade, and only when affordable. */
function curioStallOffer(state, npcId) {
  const dayIndex = int(state.clock?.dayIndex, 0);
  const curioId = CURIO_ITEM_IDS[Math.abs(dayIndex + int(npcId, 0)) % CURIO_ITEM_IDS.length];
  const facade = getCurioFacadeView(curioId);
  if (!facade) return null;
  const unitPrice = Math.max(10, Math.round(facade.basePrice * npcAskMultiplier(state, npcId, facade.category)));
  if (int(state.ledger?.liquid, 0) < unitPrice) return null;
  return {
    itemId: facade.itemId,
    nameVi: facade.nameVi,
    rarity: facade.rarity,
    basePrice: facade.basePrice,
    unitPrice,
    discountPct: Math.round((1 - unitPrice / facade.basePrice) * 100),
    descVi: facade.descVi,
    isOddity: true
  };
}

export function getCityNpcStalls(state, cityId = null) {
  const sim = ensureWorldSimState(state);
  ensureNpcStates(sim);
  const cid = cityId ?? state.player?.currentCityId ?? 1;
  const present = HERO_NPCS.filter((h) => npcCityOf(sim, h) === cid);
  const stalls = [];
  for (const hero of present) {
    const dyn = getNpcDynamicState(state, hero.id);
    const bond = evaluateNpcBond(state, hero.id, { grudge: dyn?.grudge || 0 });
    if (bond.isBloodFeud) continue;
    const stockIds = STALL_STOCK_BY_PATH[dyn?.daoPath] ?? [25, 11];
    const items = stockIds
      .map((itemId) => {
        const item = findItem(itemId);
        if (!item) return null;
        const askMult = npcAskMultiplier(state, hero.id, item.category);
        const unitPrice = Math.max(10, Math.round(item.basePrice * askMult));
        const discountPct = Math.round((1 - askMult) * 100);
        return { itemId: item.id, nameVi: item.nameVi, rarity: item.rarity, unitPrice, discountPct, descVi: item.descVi || '' };
      })
      .filter(Boolean);
    const avgDiscount = items.length > 0 ? Math.round(items.reduce((sum, i) => sum + i.discountPct, 0) / items.length) : 0;
    const oddity = curioStallOffer(state, hero.id);
    if (oddity) items.push(oddity);
    const pref = getNpcTradePreference(hero, 'weapon', dyn?.daoPath);
    stalls.push({
      npcId: hero.id,
      npcNameVi: hero.nameVi,
      daoPath: dyn?.daoPath || 'alchemy',
      bondLabelVi: bond.labelVi,
      likesVi: pref.likesVi,
      discountPct: avgDiscount,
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
  if (verb === 'npc_spar' && action === 'challenge') return previewSpar(state, arg1);
  if (verb === 'npc_spar') return 'Chọn thế chiêu trong trận luận đạo 3 hiệp.';
  if (verb === 'npc_enc') {
    if (action === 'meet') return `Chủ động gặp gỡ ${findHero(int(arg1, 0))?.nameVi ?? 'danh sĩ'} ngay tại thành.`;
    return 'Chọn cách ứng xử trong cuộc chạm trán với danh sĩ.';
  }
  if (verb === 'npc_stall') {
    if (action === 'sell') {
      return `Bán trực tiếp ${Math.max(1, int(quantity, 1))} món cho danh sĩ theo giá quan hệ & sở thích (+2 Hảo Cảm, +1 Kính Trọng).`;
    }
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
  if (verb === 'npc_spar' && action === 'challenge') return startSpar(state, arg1);
  if (verb === 'npc_spar' && action === 'act') return actSparSession(state, arg1);
  if (verb === 'npc_enc') {
    if (action === 'meet') return startCityEncounter(state, int(arg1, 0), 'auto');
    if (action === 'act') return actCityEncounter(state, arg1);
  }
  if (verb === 'npc_stall' && action === 'buy') return buyFromNpcStall(state, arg1, arg2, quantity);
  if (verb === 'npc_stall' && action === 'sell') return sellDirectToNpc(state, arg1, arg2, quantity);
  throw new SimError('npc.unknown_command', `Lệnh tương tác NPC không hợp lệ: ${commandId}`);
}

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
      } else if (p.kind === 'courtship_gift') {
        cmds.push({ id: `npc_prop:accept:${p.id}`, label: 'Nhận tâm ý', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '+12 Hảo Cảm' });
      } else if (p.kind === 'courtship_propose') {
        cmds.push({ id: `npc_prop:accept:${p.id}`, label: 'Đồng ý kết duyên', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: 'Kết đạo lữ' });
      } else {
        cmds.push({ id: `npc_prop:accept:${p.id}`, label: p.kind === 'gate_coop' ? 'Nhận lời' : p.kind === 'rescue_sos' ? 'Ứng cứu ngay' : 'Nhận chiến thư', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '3 hồi' });
      }
      const declineLabel = p.kind === 'courtship_gift' ? 'Từ chối khéo' : p.kind === 'courtship_propose' ? 'Chưa thể nhận lời' : 'Từ chối';
      cmds.push({ id: `npc_prop:decline:${p.id}`, label: declineLabel, kind: 'Ghost', requiresQuantity: false, hasPreview: true, cost: 'Đóng' });
      return {
        cells: [p.npcNameVi, p.titleVi, p.rewardHintVi, `Còn ${left} ngày`],
        commands: cmds,
        title: `${p.titleVi} (${p.personaLabelVi})`,
        details: [
          { label: 'Lời nhắn', value: p.bodyVi },
          { label: 'Tính cách', value: p.personaLabelVi },
          { label: 'Phần thưởng', value: p.rewardHintVi }
        ],
        rarityHint: p.kind === 'courtship_propose' ? 'legendary'
          : p.kind === 'courtship_gift' ? 'epic'
            : p.kind === 'rescue_sos' ? 'legendary' : p.kind === 'gate_coop' ? 'epic' : 'rare',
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
  const cityId = state.player?.currentCityId ?? 1;
  const bag = state.bag?.[cityId] ?? {};
  const carriedItems = Object.entries(bag)
    .filter(([, q]) => Number(q) > 0)
    .map(([id, q]) => ({ item: findItem(Number(id)), qty: Number(q) }))
    .filter((x) => x.item);
  const rows = [];
  for (const s of stalls) {
    for (const item of s.items) {
      const pctTag = item.discountPct > 0 ? ` (-${item.discountPct}%)` : item.discountPct < 0 ? ` (+${-item.discountPct}%)` : '';
      rows.push({
        cells: [
          s.npcNameVi,
          item.nameVi,
          `${item.unitPrice} linh thạch${pctTag}`,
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
          { label: 'Chủ sạp', value: `${s.npcNameVi} · ${s.bondLabelVi || 'Quen biết'}${pctTag}` },
          { label: 'Chuộng thu mua', value: s.likesVi || 'Linh vật thông dụng' },
          { label: 'Mô tả', value: item.descVi || '—' }
        ],
        rarityHint: item.rarity,
        tags: ['stall'],
        isMuted: false
      });
    }
    const preferredCarry = carriedItems
      .map((entry) => ({
        ...entry,
        mult: npcBidMultiplier(state, s.npcId, entry.item.category),
        unitPrice: Math.max(5, Math.round(Math.round(entry.item.basePrice * 0.82) * npcBidMultiplier(state, s.npcId, entry.item.category)))
      }))
      .sort((a, b) => b.mult - a.mult || b.unitPrice - a.unitPrice)[0];
    if (preferredCarry) {
      const pctBonus = Math.round((preferredCarry.mult - 1) * 100);
      rows.push({
        cells: [
          `${s.npcNameVi} (Thu mua)`,
          `${preferredCarry.item.nameVi} (×${preferredCarry.qty})`,
          `${preferredCarry.unitPrice} linh thạch${pctBonus !== 0 ? ` (${pctBonus > 0 ? '+' : ''}${pctBonus}%)` : ''}`,
          'Bán thẳng'
        ],
        commands: [{
          id: `npc_stall:sell:${s.npcId}:${preferredCarry.item.id}`,
          label: 'Bán cho danh sĩ',
          kind: 'Secondary',
          requiresQuantity: true,
          maxQuantity: Math.min(5, preferredCarry.qty),
          hasPreview: true,
          cost: `Tối đa 5/ngày`
        }],
        title: `Bán ${preferredCarry.item.nameVi} cho ${s.npcNameVi}`,
        details: [
          { label: 'Quan hệ & định giá', value: `${s.bondLabelVi || 'Quen biết'} · hệ số ×${preferredCarry.mult.toFixed(2)}` },
          { label: 'Thưởng quan hệ', value: '+2 Hảo Cảm · +1 Kính Trọng mỗi lượt giao dịch.' }
        ],
        rarityHint: preferredCarry.item.rarity,
        tags: ['stall'],
        isMuted: false
      });
    }
  }
  return {
    heading: `Sạp Dã Ngoại Của Danh Sĩ Tại Thành (${rows.length})`,
    columns: ['Danh sĩ', 'Đặc sản', 'Giá định theo quan hệ', 'Phẩm'],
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
