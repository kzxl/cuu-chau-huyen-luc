/**
 * Social dynamics: respect, sworn brotherhood, faction vouches, grudge/favor ripples,
 * NPC bond tiers, and relationship-aware direct NPC trading. Pure ES2022 (Web runtime).
 */
import { formatInt } from '@kzxl/zerojs/text';
import { payLiquid } from '../core/ledger.js';
import { SimError, ensureGuildAndFavorState } from '../core/state.js';
import { logChronicle } from '../core/state-utils.js';
import { findFaction } from '../core/world-data.js';
import { HERO_NPCS, findHero, getNpcRelations } from './character-data.js';
import { CATEGORY_VI, findItem } from './economy-data.js';
import { getItemAppraisalValueMult } from './item-appraisal.js';

const NPC_DAILY_BUY_CAP = 5;
const VOUCH_DAYS = 10;
const MEDIATE_COST = 25;
const VOUCH_COST = 20;
const MEDIATE_GRUDGE_RELIEF = 35;

const BOND_TIERS = {
  sworn_brothers: { labelVi: 'Đạo Minh Tri Kỷ', tone: 'good' },
  blood_feud: { labelVi: 'Huyết Thù', tone: 'danger' },
  nemesis: { labelVi: 'Tử Địch', tone: 'danger' },
  arch_rival: { labelVi: 'Túc Địch', tone: 'warn' },
  confidant: { labelVi: 'Tri Kỷ', tone: 'good' },
  friend: { labelVi: 'Thân Thiết', tone: 'good' },
  known: { labelVi: 'Quen Biết', tone: 'neutral' },
  stranger: { labelVi: 'Lạ Mặt', tone: 'neutral' }
};

const ITEM_ELEMENT_BY_ID = {
  6: 'kim', 16: 'kim', 31: 'kim', 49: 'kim',
  5: 'mộc', 8: 'mộc', 22: 'mộc', 29: 'mộc', 33: 'mộc', 51: 'mộc',
  9: 'thủy', 15: 'thủy', 30: 'thủy', 41: 'thủy', 50: 'thủy', 53: 'thủy',
  7: 'hỏa', 14: 'hỏa', 39: 'hỏa', 52: 'hỏa',
  36: 'lôi', 40: 'lôi', 54: 'lôi',
  44: 'all', 55: 'all'
};

const TRADE_PROFILES = [
  { matches: (s, d) => s.war >= 85 || d === 'sword' || d === 'body', likes: ['weapon', 'armor', 'talisman'], bid: 1.12, ask: 0.94 },
  { matches: (s, d) => s.int >= 85 || d === 'talisman' || d === 'formation', likes: ['talisman', 'gem', 'scripture', 'ore'], bid: 1.12, ask: 0.94 },
  { matches: (s, d) => s.pol >= 80 || d === 'alchemy', likes: ['herb', 'pill', 'tea'], bid: 1.10, ask: 0.95 },
  { matches: (s, d) => s.com >= 82 || d === 'merchant', likes: ['silk', 'gem', 'relic', 'treasure', 'tea', 'wine'], bid: 1.10, ask: 0.96 }
];

const clampInt = (value, min, max) => Math.max(min, Math.min(max, Math.trunc(Number(value) || 0)));
const round4 = (value) => Math.round(value * 10000) / 10000;
const dayOf = (state) => state.clock?.dayIndex ?? 0;
const heroKey = (npcId) => findHero(npcId)?.id ?? npcId;

function readBook(book, id) {
  if (!book || typeof book !== 'object') return undefined;
  return book[id] ?? book[String(id)];
}

function affinityOf(state, npcId) {
  return clampInt(readBook(state.social?.affinity, heroKey(npcId)) ?? 0, 0, 100);
}

function addAffinity(state, npcId, delta) {
  state.social.affinity ??= {};
  const next = clampInt(affinityOf(state, npcId) + delta, 0, 100);
  state.social.affinity[String(heroKey(npcId))] = next;
  return next;
}

function favorOf(state, npcId) {
  return clampInt(readBook(state.social?.favors, heroKey(npcId)) ?? 0, 0, 100);
}

function spendFavor(state, heroId, cost) {
  ensureGuildAndFavorState(state);
  state.social.favors[heroId] = clampInt(favorOf(state, heroId) - cost, 0, 100);
}

function grudgeOf(state, npcId) {
  return clampInt(readBook(state.worldSim?.npcStates, heroKey(npcId))?.grudge ?? 0, 0, 100);
}

function npcCityId(state, hero) {
  return Number(readBook(state.worldSim?.npcLocations, hero.id) ?? hero.cityId);
}

function npcDaoPath(state, hero) {
  return readBook(state.worldSim?.npcStates, hero.id)?.daoPath ?? null;
}

function requireHero(npcId) {
  const hero = findHero(npcId);
  if (!hero) throw new SimError('npc.not_found', 'Không tìm thấy danh sĩ này trong Cửu Châu.');
  return hero;
}

function setGrudgeDirect(state, heroId, delta) {
  state.worldSim ??= {};
  const world = state.worldSim;
  if (!world.npcStates || typeof world.npcStates !== 'object') world.npcStates = {};
  const st = readBook(world.npcStates, heroId) ?? (world.npcStates[heroId] = { grudge: 0, memories: [] });
  st.grudge = clampInt((Number(st.grudge) || 0) + delta, 0, 100);
  world.nemesisIds = HERO_NPCS.filter((h) => grudgeOf(state, h.id) >= 50).map((h) => h.id);
  return st.grudge;
}

function applyGrudge(state, heroId, delta, reasonVi, callbacks) {
  if (typeof callbacks.adjustGrudgeFn === 'function') {
    const result = callbacks.adjustGrudgeFn(state, heroId, delta, reasonVi);
    return Number.isFinite(Number(result)) ? clampInt(result, 0, 100) : grudgeOf(state, heroId);
  }
  return setGrudgeDirect(state, heroId, delta);
}

export function ensureSocialDynamicsState(state) {
  ensureGuildAndFavorState(state);
  const social = state.social;
  if (!social.affinity || typeof social.affinity !== 'object') social.affinity = {};
  if (!social.respect || typeof social.respect !== 'object') social.respect = {};
  if (!Array.isArray(social.swornIds)) social.swornIds = [];
  if (!social.vouches || typeof social.vouches !== 'object') social.vouches = {};
  if (!social.npcBuyLimit || typeof social.npcBuyLimit !== 'object') social.npcBuyLimit = {};
  return social;
}

export function respectOf(state, npcId) {
  const stored = readBook(state.social?.respect, heroKey(npcId));
  if (stored === undefined || stored === null) return Math.min(40, Math.floor(affinityOf(state, npcId) / 2));
  return clampInt(stored, 0, 100);
}

export function adjustRespect(state, npcId, delta) {
  const social = ensureSocialDynamicsState(state);
  const next = clampInt(respectOf(state, npcId) + (Number(delta) || 0), 0, 100);
  social.respect[String(heroKey(npcId))] = next;
  return next;
}

export function isSwornBrother(state, npcId) {
  const ids = state.social?.swornIds;
  if (!Array.isArray(ids)) return false;
  const key = String(heroKey(npcId));
  return ids.some((id) => String(id) === key);
}

export function hasActiveVouch(state, factionId) {
  const until = readBook(state.social?.vouches, factionId);
  return Number.isFinite(Number(until)) && until !== null && Number(until) >= dayOf(state);
}

export function evaluateNpcBond(state, npcId, { grudge = 0, isSpouse = false, isRetainer = false } = {}) {
  const affinity = affinityOf(state, npcId);
  const respect = respectOf(state, npcId);
  const favor = favorOf(state, npcId);
  const g = clampInt(grudge, 0, 100);
  const isSworn = isSwornBrother(state, npcId);
  let tier = 'stranger';
  if (isSworn) tier = 'sworn_brothers';
  else if (g >= 80) tier = 'blood_feud';
  else if (g >= 50) tier = 'nemesis';
  else if (g >= 30 && respect >= 40) tier = 'arch_rival';
  else if (affinity >= 60) tier = 'confidant';
  else if (affinity >= 40) tier = 'friend';
  else if (affinity > 0 || favor > 0 || isSpouse || isRetainer) tier = 'known';
  return {
    tier,
    labelVi: BOND_TIERS[tier].labelVi,
    tone: BOND_TIERS[tier].tone,
    isSworn,
    isBloodFeud: g >= 80,
    isNemesis: g >= 50,
    affinity,
    respect,
    grudge: g
  };
}

export function propagateGrudgeRipple(state, npcId, grudgeDelta, reasonVi = '', callbacks = {}) {
  const alliesAffected = [];
  const delta = Number(grudgeDelta) || 0;
  const hero = findHero(npcId);
  if (!hero || delta <= 0) return { alliesAffected };
  if (!(delta >= 12 || Number(callbacks.afterGrudge) >= 50)) return { alliesAffected };
  const rippleDelta = Math.min(25, Math.max(8, Math.round(delta * 0.5)));
  const reason = `Đồng đạo của ${hero.nameVi} ghi hận lây${reasonVi ? `: ${reasonVi}` : ''}`;
  for (const allyId of getNpcRelations(hero.id).allyIds) {
    const ally = findHero(allyId);
    if (!ally) continue;
    const after = applyGrudge(state, ally.id, rippleDelta, reason, callbacks);
    alliesAffected.push({ id: ally.id, nameVi: ally.nameVi, grudgeDelta: rippleDelta, after });
    callbacks.recordMemoryFn?.(state, ally.id, 'grudge_ripple', `Nghe tin ${hero.nameVi} bị đạo hữu xúc phạm, lòng sinh oán (+${rippleDelta} thù hận).`);
  }
  if (alliesAffected.length) {
    callbacks.pushFeedFn?.(state, {
      kind: 'grudge',
      npcId: hero.id,
      cityId: npcCityId(state, hero),
      titleVi: `Thù lan đồng đạo: ${hero.nameVi}`,
      bodyVi: `${alliesAffected.map((a) => a.nameVi).join(', ')} đứng về phía ${hero.nameVi}, ghi hận đạo hữu.`,
      tone: 'warn'
    });
  }
  return { alliesAffected };
}

export function propagateFavorRipple(state, npcId, favorDelta, reasonVi = '', callbacks = {}) {
  const delta = Number(favorDelta) || 0;
  const hero = findHero(npcId);
  if (!hero || delta <= 0) return { alliesAffected: [], respectGain: 0 };
  ensureSocialDynamicsState(state);
  const respectGain = Math.max(4, Math.min(16, Math.round(delta * 0.35)));
  adjustRespect(state, hero.id, respectGain);
  const alliesAffected = [];
  if (delta >= 15) {
    for (const allyId of getNpcRelations(hero.id).allyIds) {
      const ally = findHero(allyId);
      if (!ally) continue;
      adjustRespect(state, ally.id, 5);
      addAffinity(state, ally.id, 4);
      alliesAffected.push(ally.nameVi);
      callbacks.recordMemoryFn?.(state, ally.id, 'favor_ripple', `Nghe ${hero.nameVi} kể đạo hữu trọng nghĩa${reasonVi ? ` (${reasonVi})` : ''}, thêm phần kính nể.`);
    }
  }
  return { alliesAffected, respectGain };
}

export function swornBondWithNpc(state, npcId) {
  const hero = requireHero(npcId);
  const social = ensureSocialDynamicsState(state);
  if (isSwornBrother(state, hero.id)) {
    throw new SimError('sworn.already', `Đạo hữu và ${hero.nameVi} đã lập Đạo Minh sinh tử.`);
  }
  const affinity = affinityOf(state, hero.id);
  const respect = respectOf(state, hero.id);
  const grudge = grudgeOf(state, hero.id);
  if (affinity < 85 || respect < 75 || grudge >= 20) {
    throw new SimError('sworn.requirements', `${hero.nameVi} chưa đủ tin cậy để kết bái Đạo Minh (cần giao tình ≥85, kính trọng ≥75, thù hận <20; hiện ${affinity}/${respect}/${grudge}).`);
  }
  social.swornIds.push(hero.id);
  state.player.fame = (Number(state.player.fame) || 0) + 20;
  logChronicle(state, `Kết Bái Đạo Minh: ${hero.nameVi}`, `Đạo hữu cùng ${hero.nameVi} đối thiên lập thệ, kết thành Đạo Minh hộ đạo trên con đường trường sinh.`);
  return { message: `Kết bái Đạo Minh với ${hero.nameVi}! Danh vọng +20, hộ đạo khi độ kiếp (+5 Đạo Tâm) và ưu đãi giao dịch.`, daysAdvanced: 0 };
}

/** Karmic resonance for Heavenly Tribulation: Sworn Dao Oath bolsters Dao Heart; active Blood Feuds stir Heart Demons. */
export function computeKarmicTribulationDelta(state) {
  const swornCount = Array.isArray(state.social?.swornIds) ? state.social.swornIds.length : 0;
  const npcStates = state.worldSim?.npcStates ?? {};
  let bloodFeudCount = 0;
  for (const st of Object.values(npcStates)) {
    if (st && Number(st.grudge) >= 80) bloodFeudCount += 1;
  }
  const swornBonus = swornCount > 0 ? Math.min(10, 5 + (swornCount - 1) * 2) : 0;
  const bloodFeudPenalty = bloodFeudCount > 0 ? Math.min(12, bloodFeudCount * 6) : 0;
  return {
    swornCount,
    bloodFeudCount,
    swornBonus,
    bloodFeudPenalty,
    netDaoHeartDelta: swornBonus - bloodFeudPenalty
  };
}

function requireFavor(state, hero, cost) {
  const favor = favorOf(state, hero.id);
  if (favor < cost) {
    throw new SimError('favor.insufficient', `Ân tình với ${hero.nameVi} chưa đủ (cần ${cost}, hiện ${favor}).`);
  }
}

export function redeemExtendedFavor(state, npcId, use, callbacks = {}) {
  const hero = requireHero(npcId);
  ensureSocialDynamicsState(state);
  if (use === 'mediate') {
    requireFavor(state, hero, MEDIATE_COST);
    const relations = getNpcRelations(hero.id);
    const linked = new Set([...relations.allyIds, ...relations.rivalIds]);
    const candidates = HERO_NPCS
      .filter((h) => h.id !== hero.id && grudgeOf(state, h.id) >= 50)
      .map((h) => ({ h, grudge: grudgeOf(state, h.id), preferred: h.factionId === hero.factionId || linked.has(h.id) }))
      .sort((a, b) => Number(b.preferred) - Number(a.preferred) || b.grudge - a.grudge || a.h.id - b.h.id);
    if (!candidates.length) {
      throw new SimError('favor.no_nemesis', 'Đạo hữu hiện không có tử địch nào cần hòa giải.');
    }
    const target = candidates[0].h;
    spendFavor(state, hero.id, MEDIATE_COST);
    const after = applyGrudge(state, target.id, -MEDIATE_GRUDGE_RELIEF, `${hero.nameVi} đứng ra hòa giải`, callbacks);
    return {
      message: `${hero.nameVi} đứng ra hòa giải: thù hận của ${target.nameVi} giảm ${MEDIATE_GRUDGE_RELIEF} (còn ${after}/100). Tiêu hao ${MEDIATE_COST} ân tình.`,
      daysAdvanced: 0
    };
  }
  if (use === 'vouch') {
    requireFavor(state, hero, VOUCH_COST);
    spendFavor(state, hero.id, VOUCH_COST);
    const until = dayOf(state) + VOUCH_DAYS;
    state.social.vouches[hero.factionId] = until;
    const factionVi = findFaction(hero.factionId)?.nameVi ?? 'thế lực của người';
    return {
      message: `${hero.nameVi} ban lệnh bài bảo lãnh: trong ${VOUCH_DAYS} ngày, đạo hữu được ${factionVi} che chở khi qua lại Quỷ Thị và linh lộ trong lãnh địa. Tiêu hao ${VOUCH_COST} ân tình.`,
      daysAdvanced: 0
    };
  }
  throw new SimError('favor.invalid_use', 'Cách dùng ân tình không hợp lệ.');
}

export function getNpcTradePreference(hero, category, daoPath = null) {
  const s = { war: 0, int: 0, com: 0, pol: 0, ldr: 0, ...(hero?.stats ?? {}) };
  const matched = TRADE_PROFILES.filter((p) => p.matches(s, daoPath));
  const liked = [...new Set(matched.flatMap((p) => p.likes))];
  const likesVi = liked.map((c) => CATEGORY_VI[c] ?? c).join(', ');
  const hit = matched.find((p) => p.likes.includes(category));
  return hit
    ? { bidMultiplier: hit.bid, askMultiplier: hit.ask, likesVi }
    : { bidMultiplier: 1, askMultiplier: 1, likesVi };
}

export function npcAskMultiplier(state, npcId, category) {
  const hero = findHero(npcId);
  const affinity = affinityOf(state, npcId);
  const respect = respectOf(state, npcId);
  const grudge = grudgeOf(state, npcId);
  let m = 1 - (affinity / 100) * 0.12 - (respect / 100) * 0.06;
  if (isSwornBrother(state, npcId)) m -= 0.08;
  if (grudge >= 80) m += 0.35;
  else if (grudge >= 50) m += 0.20;
  m *= getNpcTradePreference(hero, category, hero ? npcDaoPath(state, hero) : null).askMultiplier;
  return round4(Math.max(0.72, Math.min(1.35, m)));
}

export function itemMatchesHeroElement(hero, itemId) {
  if (!hero || !itemId) return false;
  const el = ITEM_ELEMENT_BY_ID[Number(itemId)];
  if (!el) return false;
  return el === 'all' || el === hero.element;
}

export function npcBidMultiplier(state, npcId, category, itemId = null) {
  const hero = findHero(npcId);
  const affinity = affinityOf(state, npcId);
  const respect = respectOf(state, npcId);
  const grudge = grudgeOf(state, npcId);
  let m = 1 + (affinity / 100) * 0.10 + (respect / 100) * 0.06;
  if (isSwornBrother(state, npcId)) m += 0.08;
  if (grudge >= 50) m -= 0.15;
  if (itemId != null && itemMatchesHeroElement(hero, itemId)) m += 0.10;
  m *= getNpcTradePreference(hero, category, hero ? npcDaoPath(state, hero) : null).bidMultiplier;
  return round4(Math.max(0.85, Math.min(1.35, m)));
}

export function sellDirectToNpc(state, npcId, itemId, quantity = 1, baseSellPrice = null) {
  const hero = requireHero(npcId);
  const social = ensureSocialDynamicsState(state);
  const cityId = Number(state.player?.currentCityId);
  if (npcCityId(state, hero) !== cityId) {
    throw new SimError('npc.not_present', `${hero.nameVi} hiện không có mặt tại đây.`);
  }
  if (grudgeOf(state, hero.id) >= 80) {
    throw new SimError('npc.blood_feud', `${hero.nameVi} mang huyết thù với đạo hữu, không đời nào chịu giao dịch.`);
  }
  const qty = Math.trunc(Number(quantity));
  if (!Number.isFinite(qty) || qty < 1) throw new SimError('trade.invalid_quantity', 'Số lượng bán không hợp lệ.');
  const item = findItem(itemId);
  if (!item) throw new SimError('item.not_found', 'Không tìm thấy vật phẩm này.');
  const bag = state.bag?.[cityId];
  const owned = Math.max(0, Math.trunc(Number(readBook(bag, item.id)) || 0));
  if (owned < qty) throw new SimError('bag.insufficient', `Trong túi chỉ có ${owned} ${item.nameVi}.`);

  const dayIndex = dayOf(state);
  const limitKey = `${dayIndex}:${hero.id}`;
  for (const key of Object.keys(social.npcBuyLimit)) {
    if (!key.startsWith(`${dayIndex}:`)) delete social.npcBuyLimit[key];
  }
  const soldToday = Math.max(0, Math.trunc(Number(social.npcBuyLimit[limitKey]) || 0));
  if (soldToday + qty > NPC_DAILY_BUY_CAP) {
    throw new SimError('npc.buy_limit', `${hero.nameVi} hôm nay chỉ thu thêm ${Math.max(0, NPC_DAILY_BUY_CAP - soldToday)} món (tối đa ${NPC_DAILY_BUY_CAP} món mỗi ngày).`);
  }

  const base = baseSellPrice ?? Math.round(item.basePrice * 0.82);
  const elementMatch = itemMatchesHeroElement(hero, item.id);
  const appMult = getItemAppraisalValueMult(state, item.id);
  const unitPrice = Math.max(5, Math.round(base * npcBidMultiplier(state, hero.id, item.category, item.id) * appMult));
  const totalEarned = unitPrice * qty;

  const remaining = owned - qty;
  delete bag[item.id];
  delete bag[String(item.id)];
  if (remaining > 0) bag[item.id] = remaining;
  social.npcBuyLimit[limitKey] = soldToday + qty;
  payLiquid(state, totalEarned, 'NPC.STALL_SELL', `Bán ${qty} ${item.nameVi} cho ${hero.nameVi}`, 'social');
  addAffinity(state, hero.id, 2);
  adjustRespect(state, hero.id, 1);
  const elNote = elementMatch ? ' (hợp mệnh Ngũ Hành +10%!)' : '';
  const appPct = Math.round((appMult - 1) * 100);
  const appNote = appMult !== 1 ? ` (giám định ${appPct >= 0 ? '+' : ''}${appPct}%)` : '';
  return {
    message: `Bán ${qty} ${item.nameVi} cho ${hero.nameVi} giá ${formatInt(unitPrice)} linh thạch/món${elNote}${appNote}, thu ${formatInt(totalEarned)} linh thạch. Giao tình +2, kính trọng +1.`,
    totalEarned,
    unitPrice,
    daysAdvanced: 0
  };
}

export function pickNpcBuyerForPlayerStall(state, cityId, item) {
  if (!item) return null;
  const target = Number(cityId);
  let best = null;
  for (const hero of HERO_NPCS) {
    if (npcCityId(state, hero) !== target || grudgeOf(state, hero.id) >= 80) continue;
    const multiplier = npcBidMultiplier(state, hero.id, item.category, item.id);
    if (!best || multiplier > best.multiplier) best = { npcId: hero.id, npcNameVi: hero.nameVi, multiplier };
  }
  return best;
}
