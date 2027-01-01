/** Economy command preview/execution and daily caravan/farm/bank ticks. */
import { formatInt } from '@kzxl/zerojs/text';
import { createRng } from '../../core/rng.js';
import { addDays, formatDateLong, formatDateShort, fromDayIndex, getSeason, toDayIndex } from '../../core/clock.js';
import { chargeLiquid, payLiquid, transferToSafe, withdrawFromSafe } from '../../core/ledger.js';
import { SimError, ensureCultivationState, ensureWorldSimState, getEffectiveLifespan, syncSubStage } from '../../core/state.js';
import { pillRefinementDays } from '../../core/time-balance.js';
import { clampFinite as clamp, logChronicle } from '../../core/state-utils.js';
import { CITIES, CULTIVATION_TIERS, ROUTES, findCity, findShortestPath, getCelestialPhenomenon, getConnectedCityIds } from '../../core/world-data.js';
import { findHero } from '../character-data.js';
import { CATEGORY_VI, ITEMS, RARITY_VI, RECIPES, SEEDS, findItem, isSoldAt, itemGroup } from '../economy-data.js';
import { awardGuildXp, getGuildRank } from '../guilds.js';
import { computeHeavenlyBoardBonuses } from '../heavenly-board.js';
import { scaleFatigueGain, scaleHeartDemonGain, scalePillToxicity } from '../constitutions.js';
import { findDish } from '../cooking-data.js';
import { NON_PILL_ALCHEMY_IDS, consumePillQualityBonus, ensureAlchemyState, isPillRecipe, isRecipeKnown } from '../alchemy-furnace.js';
import { craftWorkshopRecipe, ensureWorkshopState, previewWorkshopCommand } from '../crafting-workshop.js';
import { afterGearRemoved, gearSaleQuote } from '../equipment.js';

import {
  CHORE_PAY,
  CHRONICLE_CAP,
  DEBT_CEILING,
  INTEREST_CAP,
  MAX_PLOTS_PER_CITY,
  MAX_SHIPS,
  PLOT_FEE,
  SAFE_INTEREST_CAP,
  VAULT_CAPACITY,
  VAULT_FEE,
  addQty,
  bagOf,
  cityItemQty,
  cityOf,
  effectHint,
  farmList,
  findRecipe,
  findSeed,
  ingredientText,
  isVaultOpen,
  mealBuffText,
  measurePlot,
  requireItem,
  resolveMoney,
  resolveQty,
  setQty,
  shipFee,
  sideText,
  sink,
  source,
  storedQty,
  storedTotal,
  warehouseOf,
} from './shared.js';
import { getCityItemPrice, marketPressureLineVi } from './pricing.js';

function advanceClock(state, days) {
  const span = Math.trunc(days);
  if (span <= 0) return 0;
  const next = addDays(state.clock, span);
  state.clock.year = next.year;
  state.clock.month = next.month;
  state.clock.day = next.day;
  state.clock.dayIndex = toDayIndex(next);
  state.clock.turn = (state.clock.turn || 1) + span;
  tickEconomyDays(state, span);
  return span;
}




function effectRoom(state, effect) {
  const c = ensureCultivationState(state);
  const room = { exp: 0, qi: 0, stamina: 0, fatigueRelief: 0, heartDemonRelief: 0, toxicityRelief: 0 };
  if (!effect) return room;
  if (effect.exp) room.exp = Math.min(effect.exp, Math.max(0, 2500 - c.cultivationExp));
  const maxQi = qiCap(state);
  if (effect.qi) room.qi = Math.min(effect.qi, Math.max(0, maxQi - c.spiritQi));
  const maxStamina = state.player?.maxStamina || 120;
  if (effect.stamina) room.stamina = Math.min(effect.stamina, Math.max(0, maxStamina - (state.player?.stamina || 0)));
  if (effect.fatigueRelief) room.fatigueRelief = Math.min(effect.fatigueRelief, state.player?.fatigue || 0);
  if (effect.heartDemonRelief) room.heartDemonRelief = Math.min(effect.heartDemonRelief, c.heartDemon || 0);
  if (effect.toxicityRelief) room.toxicityRelief = Math.min(effect.toxicityRelief, c.pillToxicity || 0);
  return room;
}

function qiCap(state) {
  const c = ensureCultivationState(state);
  const tier = c.realmTier ?? 0;
  return ([30, 60, 100, 150, 220, 300][tier] ?? 30)
    + Math.max(0, Math.trunc(c.maxQiBonus || 0))
    + Math.max(0, Math.trunc(c.methodQiBonus || 0))
    + Math.max(0, Math.trunc(c.workshopQiBonus || 0));
}

function scaledEffect(effect, mult) {
  if (!effect || mult === 1) return effect;
  const out = {};
  for (const [k, v] of Object.entries(effect)) {
    out[k] = typeof v === 'number' ? Math.round(v * mult) : v;
  }
  return out;
}

function roomSum(room) {
  return room.exp + room.qi + room.stamina + room.fatigueRelief + room.heartDemonRelief + room.toxicityRelief;
}

/** Foundation recovers with the poison actually cleared, one point per 4 and at most 6 per item. */
function foundationFromRelief(relieved) {
  return Math.min(6, Math.ceil(relieved / 4));
}

function applyRoom(state, room, item = null, toxMult = 1) {
  const c = ensureCultivationState(state);
  c.cultivationExp = clamp(c.cultivationExp + room.exp, 0, 2500);
  c.spiritQi = clamp(c.spiritQi + room.qi, 0, qiCap(state));
  state.player.stamina = clamp((state.player.stamina || 0) + room.stamina, 0, state.player.maxStamina || 120);
  state.player.fatigue = clamp((state.player.fatigue || 0) - room.fatigueRelief, 0, 100);
  c.heartDemon = clamp((c.heartDemon || 0) - room.heartDemonRelief, 0, 100);
  if (room.toxicityRelief > 0) {
    c.pillToxicity = clamp((c.pillToxicity || 0) - room.toxicityRelief, 0, 100);
    c.foundation = clamp((c.foundation || 80) + foundationFromRelief(room.toxicityRelief), 0, 100);
  }
  let toxAdded = 0;
  if (item && item.category === 'pill' && item.effect?.exp) {
    const baseTox = scalePillToxicity(state, c.daoPath === 'alchemy' ? 5 : 10);
    toxAdded = Math.max(0, Math.round(baseTox * toxMult));
    c.pillToxicity = clamp((c.pillToxicity || 0) + toxAdded, 0, 100);
    if (c.pillToxicity >= 40) {
      c.foundation = clamp((c.foundation || 80) - 3, 20, 100);
    }
  }
  syncSubStage(state, CULTIVATION_TIERS);
  return toxAdded;
}

function describeRoom(room) {
  const parts = [];
  if (room.exp) parts.push(`+${room.exp} Tu Vi`);
  if (room.qi) parts.push(`+${room.qi} linh khí`);
  if (room.stamina) parts.push(`+${room.stamina} thể lực`);
  if (room.fatigueRelief) parts.push(`-${room.fatigueRelief} mệt`);
  if (room.heartDemonRelief) parts.push(`-${room.heartDemonRelief} tâm ma`);
  if (room.toxicityRelief) parts.push(`-${room.toxicityRelief} đan độc`);
  return parts.join(', ');
}

function useItems(state, item, qty) {
  let used = 0;
  let toxTotal = 0;
  let perfectUsed = 0;
  let superiorUsed = 0;
  let mealBuff = null;
  const sideTotal = { stamina: 0, fatigue: 0, heartDemon: 0, toxicity: 0 };
  const dish = findDish(item.id);
  const total = { exp: 0, qi: 0, stamina: 0, fatigueRelief: 0, heartDemonRelief: 0, toxicityRelief: 0 };
  const foundationBefore = ensureCultivationState(state).foundation || 80;
  const isExpPill = item.category === 'pill' && Boolean(item.effect?.exp);
  const tierBefore = Math.max(0, Math.trunc(state.cultivation?.realmTier || 0));
  // Lifespan pressure dulls how much of a cultivation pill the meridians can absorb.
  const expPressureMult = isExpPill ? (getEffectiveLifespan(state).pressure?.expMult ?? 1) : 1;
  for (let i = 0; i < qty; i += 1) {
    const roomCheck = effectRoom(state, item.effect);
    const hasRoom = roomSum(roomCheck) > 0;
    // A dish with nothing left to restore is still worth one serving for its lasting effect.
    const buffOnly = !hasRoom && used === 0 && Boolean(dish?.buff);
    if (!hasRoom && !buffOnly) break;
    const q = item.category === 'pill'
      ? consumePillQualityBonus(state, item.id)
      : { tier: 'standard', effectMult: 1, toxMult: 1 };
    const room = effectRoom(state, scaledEffect(item.effect, q.effectMult));
    if (expPressureMult !== 1 && room.exp > 0) room.exp = Math.max(1, Math.round(room.exp * expPressureMult));
    if (hasRoom && roomSum(room) <= 0) break;
    if (hasRoom && q.tier === 'perfect') perfectUsed += 1;
    else if (hasRoom && q.tier === 'superior') superiorUsed += 1;
    if (hasRoom) {
      toxTotal += applyRoom(state, room, item, q.toxMult);
      total.exp += room.exp;
      total.qi += room.qi;
      total.stamina += room.stamina;
      total.fatigueRelief += room.fatigueRelief;
      total.heartDemonRelief += room.heartDemonRelief;
      total.toxicityRelief += room.toxicityRelief;
    }
    const side = item.sideEffect || {};
    if (side.stamina) {
      const lost = Math.min(state.player.stamina || 0, Math.max(0, Math.round(side.stamina)));
      state.player.stamina = Math.max(0, (state.player.stamina || 0) - lost);
      sideTotal.stamina += lost;
    }
    if (side.fatigue) {
      const before = state.player.fatigue || 0;
      state.player.fatigue = clamp(before + scaleFatigueGain(state, side.fatigue), 0, 100);
      sideTotal.fatigue += state.player.fatigue - before;
    }
    if (side.heartDemon) {
      const c = ensureCultivationState(state);
      const before = c.heartDemon || 0;
      c.heartDemon = clamp(before + scaleHeartDemonGain(state, side.heartDemon), 0, 100);
      sideTotal.heartDemon += c.heartDemon - before;
    }
    if (side.toxicity) {
      const c = ensureCultivationState(state);
      const before = c.pillToxicity || 0;
      c.pillToxicity = clamp(before + scalePillToxicity(state, side.toxicity), 0, 100);
      sideTotal.toxicity += c.pillToxicity - before;
    }
    if (dish?.buff) {
      state.player.meal = { dishId: dish.itemId, untilDay: Number(state.clock?.dayIndex ?? 0) + dish.buff.days };
      mealBuff = dish.buff;
    }
    used += 1;
    if (buffOnly) break;
  }
  if (used <= 0) throw new SimError('economy.cannot_use', `${item.nameVi} không còn chỗ để ngấm thêm.`);
  addQty(state, state.player.currentCityId, item.id, -used);
  let summary = describeRoom(total);
  const foundationGain = (state.cultivation.foundation || 80) - foundationBefore;
  if (foundationGain > 0) summary += `, +${foundationGain} căn cơ`;
  if (perfectUsed > 0 || superiorUsed > 0) {
    const qParts = [];
    if (perfectUsed > 0) qParts.push(`${perfectUsed} Cực Phẩm`);
    if (superiorUsed > 0) qParts.push(`${superiorUsed} Thượng Phẩm`);
    summary += ` [${qParts.join(' · ')}]`;
  }
  if (toxTotal > 0) {
    summary += `, +${toxTotal} đan độc`;
    if ((state.cultivation?.pillToxicity ?? 0) >= 40) {
      summary += ' (Cảnh báo: đan độc tích tụ, cần Tẩy Tủy hoặc Thanh Tâm Đan!)';
    }
  }
  const suffered = sideText(sideTotal);
  if (suffered) summary += `; tác dụng phụ ${suffered} (${item.sideVi})`;
  if (mealBuff) summary += `${summary ? '; ' : ''}${mealBuffText(mealBuff)}`;
  // Cultivation pills are not free time-skips: refining their essence takes days (clamped 1..90).
  const refineDays = isExpPill && total.exp > 0 ? pillRefinementDays(total.exp, tierBefore) : 0;
  if (refineDays > 0) summary += `; luyện hóa dược lực ${refineDays} ngày`;
  return { used, summary, refineDays };
}

const SESSION_USE_CATEGORIES = new Set(['pill', 'dish']);

/** Recovery goods a cultivator can swallow inside a rift or a wild trip. Breakthrough pills stay for seclusion. */
export function listSessionConsumables(state) {
  const cityId = Number(state.player?.currentCityId ?? 1);
  const bag = bagOf(state, cityId) || {};
  const rows = [];
  for (const [rawId, rawQty] of Object.entries(bag)) {
    const item = findItem(Number(rawId));
    const qty = Math.max(0, Math.trunc(Number(rawQty) || 0));
    if (!item?.effect || qty < 1) continue;
    if (!SESSION_USE_CATEGORIES.has(item.category)) continue;
    if (item.breakthroughTier != null) continue;
    const effect = item.effect;
    if (!(effect.stamina || effect.qi || effect.fatigueRelief || effect.heartDemonRelief || effect.toxicityRelief)) continue;
    rows.push({
      id: item.id,
      nameVi: item.nameVi,
      qty,
      hintVi: describeRoom(effect) || item.descVi || '',
    });
  }
  return rows.sort((a, b) => a.nameVi.localeCompare(b.nameVi, 'vi'));
}

/** Swallow one bag consumable immediately. Same rules as the bag's Dùng action. */
export function useBagConsumable(state, itemId) {
  const item = findItem(Number(itemId));
  if (!item?.effect) throw new SimError('economy.cannot_use', 'Món này không nuốt được.');
  if (!SESSION_USE_CATEGORIES.has(item.category) || item.breakthroughTier != null) {
    throw new SimError('economy.cannot_use', `${item.nameVi} không dùng giữa trận.`);
  }
  const cityId = Number(state.player?.currentCityId ?? 1);
  if (cityItemQty(state, cityId, item.id) < 1) throw new SimError('bag.insufficient', `Trong túi không còn ${item.nameVi}.`);
  const used = useItems(state, item, 1);
  return { message: `Đã dùng ${used.used} ${item.nameVi}: ${used.summary}.`, daysAdvanced: 0 };
}

export function bestCargo(state, fromId, toId) {
  let best = null;
  for (const item of ITEMS) {
    const owned = cityItemQty(state, fromId, item.id);
    if (owned <= 0) continue;
    const send = Math.min(5, owned);
    const revenue = getCityItemPrice(state, toId, item).sellPrice * send;
    const margin = revenue - getCityItemPrice(state, fromId, item).buyPrice * send;
    if (margin <= 0) continue;
    if (!best || margin > best.margin) best = { item, send, margin, revenue };
  }
  return best;
}

function plotById(state, plotId) {
  const plot = farmList(state, false).find((entry) => entry.id === Number(plotId));
  if (!plot) throw new SimError('farm.plot', 'Không có thửa ruộng này.');
  if (plot.cityId !== state.player.currentCityId) throw new SimError('farm.plot', 'Thửa ấy không nằm ở thành đang đứng.');
  return plot;
}

function bumpFatigue(state, delta) {
  state.player.fatigue = clamp((state.player.fatigue || 0) + scaleFatigueGain(state, delta), 0, 100);
}

/** Pays, puts the goods in the bag, and spends the two days any deal at the market takes. */
function scarcePurchase(state, item, cityId, qty) {
  const rarity = item?.rarity;
  if (rarity !== 'epic' && rarity !== 'legendary') return null;
  const period = rarity === 'epic' ? 10 : 30;
  const cap = rarity === 'epic' ? 2 : 1;
  const cycle = Math.floor(Math.max(0, Number(state?.clock?.dayIndex) || 0) / period);
  const stock = state.marketStock && typeof state.marketStock === 'object' ? state.marketStock : (state.marketStock = {});
  for (const key of Object.keys(stock)) {
    const keyCycle = Number(key.split(':', 1)[0]);
    if (Number.isFinite(keyCycle) && keyCycle < cycle) delete stock[key];
  }
  const key = `${cycle}:${cityId}:${item.id}`;
  const bought = Math.max(0, Number(stock[key]) || 0);
  if (bought + qty > cap) {
    throw new SimError('market.scarce', rarity === 'epic'
      ? 'Lô Địa tài kỳ này tại thành đã bán hết; hãy tìm ở dã ngoại, săn yêu hoặc chờ kỳ nhập hàng sau.'
      : 'Thiên tài cực hiếm tại thành đã hết phần; chỉ có thể tìm ở bí cảnh, yêu vương hoặc đấu giá.');
  }
  return { key, bought: bought + qty };
}

export function buyGoods(state, { city, item, qty, total }) {
  const scarce = scarcePurchase(state, item, city.id, qty);
  sink(state, total, 'market.buy', `Mua ${qty} ${item.nameVi}`);
  if (scarce) state.marketStock[scarce.key] = scarce.bought;
  addQty(state, city.id, item.id, qty);
  const c = ensureCultivationState(state);
  c.experiencePoints = Math.min(100, (c.experiencePoints ?? 100) + 6);
  advanceClock(state, 2);
  return { message: `Đã mua ${qty} ${item.nameVi}, trừ ${total} linh thạch.`, daysAdvanced: 2 };
}

function commandPlan(state, screenId, commandId, quantity) {
  const parts = String(commandId || '').split(':');
  const verb = parts[0];
  const city = cityOf(state);
  if (screenId === 'market.stall' || screenId === 'content.item_hub') {
    const item = requireItem(parts[1]);
    const qty = resolveQty(quantity);
    const price = getCityItemPrice(state, city.id, item);
    if (verb === 'buy' && screenId === 'market.stall') {
      if (!isSoldAt(item, city.id)) {
        const origins = item.originCityIds.slice(0, 3).map((id) => findCity(id)?.nameVi).join(', ');
        throw new SimError('market.not_sold', `${item.nameVi} là trân bảo, chỉ bán ở sản địa (${origins}…).`);
      }
      scarcePurchase(state, item, city.id, qty);
      const total = price.buyPrice * qty;
      const pressureLine = marketPressureLineVi(state, city);
      return { text: `Mua ${qty} ${item.nameVi} tại ${city.nameVi}, ${price.buyPrice} linh thạch mỗi món, tổng ${total} linh thạch, tốn 2 ngày.${pressureLine ? ` ${pressureLine}` : ''}`, apply: () => buyGoods(state, { city, item, qty, total }) };
    }
    if (verb === 'sell' && screenId === 'market.stall') {
      const owned = cityItemQty(state, city.id, item.id);
      if (owned < qty) throw new SimError('bag.insufficient', `Túi chỉ còn ${owned} ${item.nameVi}.`);
      // Upgraded, master-sealed or renowned copies sell above the plain price (plain copies go first).
      const quote = gearSaleQuote(state, item.id, qty, price.sellPrice);
      const total = quote.total;
      const bonusVi = quote.bonus > 0 ? ` (gồm +${quote.bonus} linh thạch nhờ tế luyện/lưu danh)` : '';
      return { text: `Bán ${qty} ${item.nameVi} ở phường thị ${city.nameVi}, thu ${total} linh thạch${bonusVi}, tốn 2 ngày. Cùng quầy này giá bán thấp hơn giá mua.${quote.warnVi}`, apply: () => {
        addQty(state, city.id, item.id, -qty);
        afterGearRemoved(state, item.id, { preferFresh: true });
        source(state, total, 'market.sell', `Bán ${qty} ${item.nameVi}`);
        const cSell = ensureCultivationState(state);
        cSell.experiencePoints = Math.min(100, (cSell.experiencePoints ?? 100) + 6);
        let merchantNote = '';
        if (state.cultivation?.daoPath === 'merchant') {
          const expGain = Math.min(12, Math.max(1, Math.floor(total / 35)));
          const c = ensureCultivationState(state);
          c.cultivationExp = clamp(c.cultivationExp + expGain, 0, 2500);
          syncSubStage(state, CULTIVATION_TIERS);
          merchantNote = ` (Tài Đạo +${expGain} Tu Vi)`;
        }
        advanceClock(state, 2);
        return { message: `Đã bán ${qty} ${item.nameVi}, thu ${total} linh thạch${bonusVi}${merchantNote}.${quote.warnVi}`, daysAdvanced: 2 };
      } };
    }
    if (verb === 'use') {
      if (!item.effect) throw new SimError('economy.cannot_use', `${item.nameVi} không phải thứ nuốt hay đốt được.`);
      const owned = cityItemQty(state, city.id, item.id);
      if (owned < 1) throw new SimError('bag.insufficient', `Trong túi ${city.nameVi} không có ${item.nameVi}.`);
      const take = Math.min(qty, owned);
      const side = item.sideEffect ? ` Tác dụng phụ: ${sideText(item.sideEffect)} (${item.sideVi}).` : '';
      const buff = findDish(item.id)?.buff;
      const after = buff ? ` Dư vị: ${mealBuffText(buff)}.` : '';
      return { text: `Dùng tối đa ${take} ${item.nameVi}. ${effectHint(item)}.${side}${after} Phần dư nếu đã đầy sẽ không bị nuốt.`, apply: () => {
        const used = useItems(state, item, take);
        return { message: `Đã dùng ${used.used} ${item.nameVi}: ${used.summary}.`, daysAdvanced: used.refineDays || 0 };
      } };
    }
  }
  if (screenId === 'market.warehouse') {
    if (verb === 'rent') {
      return { text: `Mở Tàng Bảo Các tại ${city.nameVi}, ${VAULT_FEE} linh thạch, 1 ngày, chứa được ${VAULT_CAPACITY} món.`, apply: () => {
        const warehouse = warehouseOf(state, city.id, true);
        if (isVaultOpen(state, city.id)) throw new SimError('warehouse.rented', 'Tàng Bảo Các ở thành này đã mở rồi.');
        sink(state, VAULT_FEE, 'warehouse.rent', `Mở Tàng Bảo Các ${city.nameVi}`);
        warehouse.rented = true;
        advanceClock(state, 1);
        return { message: `Đã mở Tàng Bảo Các ở ${city.nameVi}.`, daysAdvanced: 1 };
      } };
    }
    const item = requireItem(parts[1]);
    const isOpen = isVaultOpen(state, city.id);
    const warehouse = warehouseOf(state, city.id, isOpen);
    if (verb === 'store') {
      if (!isOpen) throw new SimError('warehouse.not_rented', 'Hãy mở Tàng Bảo Các trước khi cất đồ.');
      const qty = Math.min(resolveQty(quantity), cityItemQty(state, city.id, item.id));
      if (qty < 1) throw new SimError('bag.insufficient', `Không có ${item.nameVi} để cất.`);
      const free = (warehouse.capacity || VAULT_CAPACITY) - storedTotal(warehouse);
      const moved = Math.min(qty, free);
      if (moved < 1) throw new SimError('warehouse.full', 'Tàng Bảo Các đã đầy.');
      return { text: `Cất ${moved} ${item.nameVi} vào Tàng Bảo Các ${city.nameVi}. Còn ${free} chỗ.`, apply: () => {
        if (!warehouse.items) warehouse.items = {};
        addQty(state, city.id, item.id, -moved);
        const next = storedQty(warehouse, item.id) + moved;
        warehouse.items[item.id] = next;
        return { message: `Đã cất ${moved} ${item.nameVi} vào Tàng Bảo Các.`, daysAdvanced: 0 };
      } };
    }
    if (verb === 'take') {
      if (!warehouse) throw new SimError('warehouse.not_rented', 'Thành này chưa mở Tàng Bảo Các.');
      const qty = Math.min(resolveQty(quantity), storedQty(warehouse, item.id));
      if (qty < 1) throw new SimError('warehouse.empty', `Tàng Bảo Các không có ${item.nameVi}.`);
      return { text: `Lấy ${qty} ${item.nameVi} từ Tàng Bảo Các về túi.`, apply: () => {
        warehouse.items[item.id] = storedQty(warehouse, item.id) - qty;
        if (warehouse.items[item.id] <= 0) delete warehouse.items[item.id];
        addQty(state, city.id, item.id, qty);
        return { message: `Đã lấy ${qty} ${item.nameVi} ra túi.`, daysAdvanced: 0 };
      } };
    }
  }
  if (screenId === 'market.bank') {
    const bank = state.bank || { debt: 0, creditLimit: 1500, lastInterestDayIndex: state.clock?.dayIndex ?? 0 };
    if (verb === 'deposit') {
      const amount = Math.min(parts[1] === 'all' ? Infinity : resolveMoney(quantity, 100), state.ledger?.liquid ?? 0);
      if (amount < 1) throw new SimError('ledger.insufficient', 'Túi không còn linh thạch để cất.');
      return { text: `Cất ${amount} linh thạch vào linh khố.`, apply: () => {
        try { transferToSafe(state, amount); }
        catch (error) { throw new SimError(error.code || 'ledger.insufficient', error.message || 'Không đủ linh thạch.'); }
        return { message: `Đã cất ${amount} linh thạch vào linh khố.`, daysAdvanced: 0 };
      } };
    }
    if (verb === 'withdraw') {
      const amount = Math.min(parts[1] === 'all' ? Infinity : resolveMoney(quantity, 100), state.ledger?.safe ?? 0);
      if (amount < 1) throw new SimError('ledger.insufficient', 'Linh khố không còn linh thạch.');
      return { text: `Lấy ${amount} linh thạch từ linh khố về túi.`, apply: () => {
        try { withdrawFromSafe(state, amount); }
        catch (error) { throw new SimError(error.code || 'ledger.insufficient', error.message || 'Linh khố không đủ.'); }
        return { message: `Đã lấy ${amount} linh thạch về túi.`, daysAdvanced: 0 };
      } };
    }
    if (verb === 'borrow') {
      const creditLimit = bank.creditLimit ?? 1500;
      if ((bank.debt ?? 0) > creditLimit) {
        throw new SimError('bank.delinquent', 'Nợ quá hạn mức Vạn Bảo Lâu, hãy trả bớt trước khi vay thêm.');
      }
      const room = Math.max(0, creditLimit - (bank.debt ?? 0));
      const amount = Math.min(resolveMoney(quantity, 100), room);
      if (amount < 1) throw new SimError('bank.credit', 'Vạn Bảo Lâu không cho mượn thêm.');
      return { text: `Mượn Vạn Bảo Lâu ${amount} linh thạch, thành nợ ${(bank.debt ?? 0) + amount}. Mỗi đầu tháng cộng thêm 2% lãi.`, apply: () => {
        if (!state.bank) state.bank = { debt: 0, creditLimit: 1500, lastInterestDayIndex: state.clock.dayIndex };
        source(state, amount, 'bank.borrow', `Mượn Vạn Bảo Lâu ${amount} linh thạch`);
        state.bank.debt = (state.bank.debt || 0) + amount;
        return { message: `Đã mượn ${amount} linh thạch. Nợ hiện là ${state.bank.debt}.`, daysAdvanced: 0 };
      } };
    }
    if (verb === 'repay') {
      const amount = Math.min(parts[1] === 'all' ? Infinity : resolveMoney(quantity, 100), bank.debt || 0, state.ledger?.liquid ?? 0);
      if ((bank.debt || 0) <= 0) throw new SimError('bank.debt', 'Không có nợ để trả.');
      if (amount < 1) throw new SimError('ledger.insufficient', 'Không đủ linh thạch để trả nợ.');
      return { text: `Trả Vạn Bảo Lâu ${amount} linh thạch. Nợ còn ${Math.max(0, (state.bank.debt || 0) - amount)}.`, apply: () => {
        sink(state, amount, 'bank.repay', `Trả nợ ${amount} linh thạch`);
        state.bank.debt = Math.max(0, (state.bank.debt || 0) - amount);
        return { message: `Đã trả ${amount} linh thạch. Nợ còn ${state.bank.debt}.`, daysAdvanced: 0 };
      } };
    }
  }
  if (screenId === 'caravan.routes' && verb === 'dispatch') {
    const dest = findCity(Number(parts[1]));
    if (!dest) throw new SimError('world.city', 'Không có thành này để phái linh chu.');
    if (dest.id === city.id) throw new SimError('caravan.same_city', 'Linh chu không bay vòng trong cùng một thành.');
    const path = findShortestPath(city.id, dest.id);
    if (path.pathNodeIds.length < 2 || path.baseDays <= 0) throw new SimError('caravan.blocked', 'Chưa có đường bay cho linh chu.');
    const enroute = (state.caravans || []).filter((caravan) => caravan.status === 'enroute');
    if (enroute.length >= MAX_SHIPS) throw new SimError('caravan.limit', `Chỉ có ${MAX_SHIPS} linh chu, hãy đợi một chiếc về.`);
    const fee = shipFee(path);
    const cargo = bestCargo(state, city.id, dest.id);
    const cargoText = cargo ? `${cargo.send} ${cargo.item.nameVi}` : 'thư từ, tiền công ít';
    return { text: `Phái linh chu tới ${dest.nameVi}, bay ${path.baseDays} ngày, phí ${fee} linh thạch, chở ${cargoText}. Linh thạch về khi tới nơi.`, apply: () => {
      sink(state, fee, 'caravan.fee', `Phí linh chu tới ${dest.nameVi}`);
      if (cargo) addQty(state, city.id, cargo.item.id, -cargo.send);
      advanceClock(state, 1);
      if (!Array.isArray(state.caravans)) state.caravans = [];
      const id = state.caravans.reduce((max, caravan) => Math.max(max, caravan.id || 0), 0) + 1;
      state.caravans.push({
        id,
        fromCityId: city.id,
        toCityId: dest.id,
        departDayIndex: state.clock.dayIndex,
        arriveDayIndex: state.clock.dayIndex + path.baseDays,
        cargoItemId: cargo?.item.id ?? null,
        cargoQty: cargo?.send ?? 0,
        danger: path.danger,
        status: 'enroute'
      });
      return { message: `Linh chu ${id} đã bay tới ${dest.nameVi}, dự tới sau ${path.baseDays} ngày.`, daysAdvanced: 1 };
    } };
  }
  if (screenId === 'cultivation.farm' && verb === 'harvest_all') {
    const plots = farmList(state, false).filter((p) => p.cityId === city.id);
    const readyPlots = plots.filter((p) => measurePlot(p, state.clock.dayIndex, state).ready);
    if (!readyPlots.length) throw new SimError('farm.none_ready', 'Chưa có thửa linh điền nào chín để thu hoạch.');
    const isBeast = state.cultivation?.daoPath === 'beast';
    return { text: `Thu hoạch đồng loạt ${readyPlots.length} thửa chín tại ${city.nameVi}, tốn 2 ngày.`, apply: () => {
      const gainedMap = new Map();
      for (const plot of readyPlots) {
        const progress = measurePlot(plot, state.clock.dayIndex, state);
        const yieldQty = progress.seed.outputQty + (isBeast ? 1 : 0);
        addQty(state, city.id, progress.seed.outputItemId, yieldQty);
        const itemName = findItem(progress.seed.outputItemId)?.nameVi || 'hoa lợi';
        gainedMap.set(itemName, (gainedMap.get(itemName) || 0) + yieldQty);
        plot.seedId = null;
        plot.plantedDayIndex = null;
        plot.waterCount = 0;
        plot.growthDays = 0;
        if (isBeast) {
          const c = ensureCultivationState(state);
          c.cultivationExp = clamp(c.cultivationExp + 12, 0, 2500);
          c.foundation = clamp((c.foundation || 80) + 3, 0, 100);
          syncSubStage(state, CULTIVATION_TIERS);
          awardGuildXp(state, 'gatherer_guild', 14);
        } else {
          awardGuildXp(state, 'gatherer_guild', 8);
        }
      }
      advanceClock(state, 2);
      const summary = [...gainedMap.entries()].map(([n, q]) => `${q} ${n}`).join(', ');
      logChronicle(state, 'Thu hoạch hàng loạt', `Gặt ${readyPlots.length} thửa tại ${city.nameVi}: ${summary}.`);
      return { message: `Đã thu hoạch ${readyPlots.length} thửa chín: ${summary}${isBeast ? ' (Linh Thực bonus!)' : ''}.`, daysAdvanced: 2 };
    } };
  }
  if (screenId === 'cultivation.farm') {
    if (verb === 'rent_plot') {
      const plots = farmList(state, false).filter((plot) => plot.cityId === city.id);
      if (plots.filter((plot) => plot.rented).length >= MAX_PLOTS_PER_CITY) {
        throw new SimError('farm.limit', `Mỗi thành chỉ khai khẩn được ${MAX_PLOTS_PER_CITY} thửa.`);
      }
      return { text: `Khai khẩn một thửa linh điền tại ${city.nameVi}, ${PLOT_FEE} linh thạch, 1 ngày.`, apply: () => {
        sink(state, PLOT_FEE, 'farm.rent', `Khai khẩn linh điền ${city.nameVi}`);
        const open = farmList(state, true).find((plot) => plot.cityId === city.id && plot.rented !== true && !plot.seedId);
        if (open) open.rented = true;
        else {
          const id = farmList(state, true).reduce((max, plot) => Math.max(max, plot.id || 0), 0) + 1;
          state.farms.push({ id, cityId: city.id, items: {}, rented: true, seedId: null, plantedDayIndex: null, waterCount: 0, growthDays: 0 });
        }
        advanceClock(state, 1);
        return { message: `Đã khai khẩn một thửa linh điền tại ${city.nameVi}.`, daysAdvanced: 1 };
      } };
    }
    if (verb === 'plant') {
      const plot = plotById(state, parts[1]);
      const seed = findSeed(parts[2]);
      if (!seed) throw new SimError('farm.seed', 'Không có giống này.');
      if (plot.rented !== true) throw new SimError('farm.plot', 'Thửa chưa khai khẩn, chưa gieo được.');
      if (plot.seedId) throw new SimError('farm.plot', 'Thửa đang có cây.');
      return { text: `Gieo ${seed.nameVi} trên thửa ${plot.id}, ${seed.cost} linh thạch, 2 ngày. Chín sau ${seed.growDays} ngày, tưới rút bớt.`, apply: () => {
        sink(state, seed.cost, 'farm.plant', `Gieo ${seed.nameVi}`);
        const finish = state.clock.dayIndex + 2;
        plot.seedId = seed.id;
        plot.plantedDayIndex = finish;
        plot.waterCount = 0;
        plot.growthDays = 0;
        advanceClock(state, 2);
        return { message: `Đã gieo ${seed.nameVi} trên thửa ${plot.id}.`, daysAdvanced: 2 };
      } };
    }
    if (verb === 'water') {
      const plot = plotById(state, parts[1]);
      const progress = measurePlot(plot, state.clock.dayIndex, state);
      if (!progress.seed) throw new SimError('farm.plot', 'Thửa chưa có giống để tưới.');
      if (progress.ready) throw new SimError('farm.ready', 'Thửa đã chín, hãy thu hoạch.');
      if ((plot.waterCount || 0) >= 3) throw new SimError('farm.water', 'Thửa đã tưới đủ ba lượt.');
      return { text: `Tưới linh thủy thửa ${plot.id}, 5 linh thạch. Mỗi lượt rút một ngày chín, tối đa ba lượt.`, apply: () => {
        sink(state, 5, 'farm.water', `Tưới thửa ${plot.id}`);
        plot.waterCount = (plot.waterCount || 0) + 1;
        return { message: `Đã tưới thửa ${plot.id}. Lượt tưới: ${plot.waterCount}.`, daysAdvanced: 0 };
      } };
    }
    if (verb === 'harvest') {
      const plot = plotById(state, parts[1]);
      const progress = measurePlot(plot, state.clock.dayIndex, state);
      if (!progress.seed) throw new SimError('farm.plot', 'Thửa không có gì để gặt.');
      if (!progress.ready) throw new SimError('farm.not_ready', `Còn ${progress.need - progress.grown} ngày nữa mới chín.`);
      const output = findItem(progress.seed.outputItemId);
      const isBeast = state.cultivation?.daoPath === 'beast';
      const yieldQty = progress.seed.outputQty + (isBeast ? 1 : 0);
      return { text: `Gặt thửa ${plot.id}, nhận ${yieldQty} ${output?.nameVi || 'hàng'}, tốn 2 ngày.`, apply: () => {
        addQty(state, city.id, progress.seed.outputItemId, yieldQty);
        const name = output?.nameVi || 'hoa lợi';
        plot.seedId = null;
        plot.plantedDayIndex = null;
        plot.waterCount = 0;
        plot.growthDays = 0;
        let bonusNote = '';
        if (isBeast) {
          const c = ensureCultivationState(state);
          c.cultivationExp = clamp(c.cultivationExp + 12, 0, 2500);
          c.foundation = clamp((c.foundation || 80) + 3, 0, 100);
          syncSubStage(state, CULTIVATION_TIERS);
          awardGuildXp(state, 'gatherer_guild', 14);
          bonusNote = ' (Linh Thực: +1 sản lượng, +12 Tu Vi, +3 căn cơ)';
        } else {
          awardGuildXp(state, 'gatherer_guild', 8);
        }
        advanceClock(state, 2);
        logChronicle(state, 'Thu hoạch linh điền', `Gặt được ${yieldQty} ${name} tại ${city.nameVi}.`);
        return { message: `Thu ${yieldQty} ${name} từ thửa ${plot.id}${bonusNote}.`, daysAdvanced: 2 };
      } };
    }
  }
  if (screenId === 'professions.trades') {
    if (verb === 'work_labor') {
      if ((state.player?.fatigue ?? 0) >= 90) throw new SimError('profession.fatigue', 'Quá mệt, không làm tạp dịch được.');
      if ((state.player?.stamina ?? 0) < 15) throw new SimError('profession.stamina', 'Thể lực không đủ một ngày công. Hãy dùng hồi nguyên đan hoặc nghỉ.');
      return { text: `Làm tạp dịch một ngày ở ${city.nameVi}, nhận ${CHORE_PAY} linh thạch, mệt +8, thể lực -15.`, apply: () => {
        source(state, CHORE_PAY, 'profession.labor', 'Công tạp dịch');
        bumpFatigue(state, 8);
        state.player.stamina = clamp((state.player.stamina || 0) - 15, 0, state.player.maxStamina || 120);
        advanceClock(state, 1);
        return { message: `Làm xong một ngày tạp dịch, nhận ${CHORE_PAY} linh thạch.`, daysAdvanced: 1 };
      } };
    }
    if (verb === 'craft') {
      const recipe = findRecipe(parts[1]);
      if (!recipe) throw new SimError('recipe.missing', 'Không có phương này.');
      if (!isPillRecipe(recipe)) {
        // One canonical forging path: legacy craft:<id> runs the workshop (guild rank, flame, provenance, XP).
        ensureWorkshopState(state);
        if (!isRecipeKnown(state, recipe)) throw new SimError('recipe.unknown', `${recipe.nameVi} chưa được học; hãy lĩnh ngộ tại Bách Nghệ.`);
        return { text: previewWorkshopCommand(state, `workshop:craft:${recipe.id}:steady`), apply: () => craftWorkshopRecipe(state, recipe.id, 'steady') };
      }
      ensureAlchemyState(state);
      if (!isRecipeKnown(state, recipe)) throw new SimError('recipe.unknown', `${recipe.nameVi} chưa được học; hãy lĩnh ngộ tại Bách Nghệ.`);
      if ((state.cultivation?.realmTier ?? 0) < recipe.minRealmTier) {
        throw new SimError('recipe.tier', `Cần cảnh giới bậc ${recipe.minRealmTier} mới luyện được.`);
      }
      for (const part of recipe.ingredients) {
        const have = cityItemQty(state, city.id, part.itemId);
        if (have < part.qty) {
          const missing = findItem(part.itemId);
          throw new SimError('recipe.ingredients', `Thiếu ${part.qty - have} ${missing?.nameVi || 'nguyên liệu'}.`);
        }
      }
      const output = findItem(recipe.outputItemId);
      const c = ensureCultivationState(state);
      const isAlchemyRecipe = recipe.category === 'alchemy' && !NON_PILL_ALCHEMY_IDS.has(recipe.id);
      const isTalismanRecipe = recipe.category === 'talisman' || recipe.outputItemId === 17 || recipe.outputItemId === 28 || NON_PILL_ALCHEMY_IDS.has(recipe.id);
      const guildCode = isAlchemyRecipe ? 'alchemist_guild' : 'forger_guild';
      const gRank = getGuildRank(state, guildCode);
      const isAlchemyPath = c.daoPath === 'alchemy';
      const isForgingPath = c.daoPath === 'forging' && !isAlchemyRecipe;
      const isTalismanPath = c.daoPath === 'talisman' && isTalismanRecipe;
      const qiCost = 5 + (recipe.minRealmTier ?? 0) * 4;
      const canChannelQi = c.spiritQi >= qiCost;
      const pillRoomLv = state.abode?.founded ? Math.max(0, Math.trunc(state.abode.facilities?.pillRoom || 0)) : 0;
      const boardBonuses = computeHeavenlyBoardBonuses(state);
      let feeMult = canChannelQi ? 0.7 : 1.0;
      if (isAlchemyPath && isAlchemyRecipe) feeMult *= 0.8;
      if (isForgingPath) feeMult *= 0.75;
      if (isTalismanPath) feeMult *= 0.75;
      if (gRank > 0) feeMult *= Math.max(0.65, 1 - gRank * 0.05);
      if (pillRoomLv > 0) feeMult *= Math.max(0.7, 1 - pillRoomLv * 0.06);
      if (boardBonuses.craftFeeDiscountPct > 0) feeMult *= Math.max(0.7, 1 - boardBonuses.craftFeeDiscountPct / 100);
      const actualFee = Math.max(1, Math.round(recipe.fee * feeMult));
      let expGain = canChannelQi ? (12 + (recipe.minRealmTier ?? 0) * 8) : 5;
      if (isAlchemyPath && isAlchemyRecipe) expGain = Math.round(expGain * 1.4);
      if (isTalismanPath) expGain = Math.round(expGain * 1.4);
      const talismanBonus = isTalismanPath ? 1 : 0;
      const previewOutQty = recipe.outputQty + talismanBonus;
      const qiNote = canChannelQi
        ? ` (dẫn ${qiCost} linh khí${isAlchemyPath ? ', Đan Tu' : ''}${isForgingPath ? ', Khí Tu' : ''}${isTalismanPath ? ', Phù Tu' : ''}${gRank ? `, Hội bậc ${gRank}` : ''}: +${expGain} Tu Vi, +1 Trí)`
        : ` (+${expGain} Tu Vi)`;
      return { text: `Luyện ${recipe.nameVi}: phí ${actualFee} linh thạch, nguyên liệu ${ingredientText(recipe)}, ra ${previewOutQty} ${output?.nameVi || 'thành phẩm'}, 1 ngày${qiNote}.`, apply: () => {
        sink(state, actualFee, 'profession.craft', `Phí luyện ${recipe.nameVi}`);
        for (const part of recipe.ingredients) addQty(state, city.id, part.itemId, -part.qty);
        let finalQty = previewOutQty;
        let masterworkNote = '';
        if (gRank > 0 || pillRoomLv > 0 || boardBonuses.craftMasterworkPct > 0) {
          const rng = createRng((state.rngState ?? 1) >>> 0 || 1);
          const procChance = Math.min(95, gRank * 15 + pillRoomLv * 10 + boardBonuses.craftMasterworkPct);
          const proc = rng.nextInt(1, 100) <= procChance;
          state.rngState = rng.getSeed();
          if (proc) {
            finalQty += 1;
            masterworkNote = pillRoomLv > 0 && gRank === 0 ? ' · Đan Phòng tuyệt phẩm (+1)' : ' · Công hội tuyệt phẩm (+1)';
          }
        }
        addQty(state, city.id, recipe.outputItemId, finalQty);
        c.cultivationExp = clamp(c.cultivationExp + expGain, 0, 2500);
        syncSubStage(state, CULTIVATION_TIERS);
        const gXp = awardGuildXp(state, guildCode, 16 + (recipe.minRealmTier ?? 0) * 8)
          + (isTalismanRecipe ? awardGuildXp(state, 'formation_guild', 10 + (recipe.minRealmTier ?? 0) * 4) : 0);
        if (canChannelQi) {
          c.spiritQi = Math.max(0, c.spiritQi - qiCost);
          if (state.player?.attributes) {
            state.player.attributes.int = Math.min(150, (state.player.attributes.int ?? 50) + 1);
          }
        }
        advanceClock(state, 1);
        const xpNote = gXp ? ` · +${gXp} EXP công hội` : '';
        return { message: `Luyện xong ${finalQty} ${output?.nameVi || 'thành phẩm'}${masterworkNote}${xpNote}${qiNote}.`, daysAdvanced: 1 };
      } };
    }
  }
  throw new SimError('economy.unknown_command', 'Lệnh không hợp lệ.');
}

export function previewEconomyCommand(state, screenId, commandId, quantity) {
  try {
    return commandPlan(state, screenId, commandId, quantity).text;
  } catch (error) {
    return error.message || 'Không thể thực hiện.';
  }
}

export function executeEconomyCommand(state, screenId, commandId, quantity) {
  const plan = commandPlan(state, screenId, commandId, quantity);
  return plan.apply();
}

function settleCaravans(state, start, end) {
  for (const caravan of state.caravans || []) {
    if (caravan.status !== 'enroute') continue;
    if (caravan.arriveDayIndex <= start || caravan.arriveDayIndex > end) continue;
    const dest = findCity(caravan.toCityId);
    let payout = 0;
    if (caravan.cargoItemId && caravan.cargoQty > 0) {
      const item = findItem(caravan.cargoItemId);
      if (item) {
        const rng = createRng((caravan.arriveDayIndex * 17 + caravan.id * 13 + caravan.toCityId) >>> 0 || 1);
        const spyLevel = (state.worldSim?.spies?.[caravan.toCityId]?.level ?? 0) + (state.worldSim?.spies?.[caravan.fromCityId]?.level ?? 0);
        const lck = state.player?.attributes?.lck ?? 50;
        let bestLdr = 50;
        for (const r of state.social?.retainers || []) {
          const hero = findHero(r.npcId);
          if (hero?.stats?.ldr > bestLdr) bestLdr = hero.stats.ldr;
        }
        const riskPct = clamp(Math.min(35, (caravan.danger || 1) * 5) - spyLevel * 6 - Math.floor(Math.max(0, lck - 50) / 6) - Math.floor(Math.max(0, bestLdr - 50) / 10), 2, 35);
        const loss = rng.nextInt(1, 100) <= riskPct;
        const unit = getCityItemPrice(state, caravan.toCityId, item).sellPrice;
        payout = unit * caravan.cargoQty;
        if (loss) payout = Math.floor(payout * 70 / 100);
      }
    } else {
      const travelDays = Math.max(1, caravan.arriveDayIndex - caravan.departDayIndex);
      payout = Math.min(24, travelDays * 4);
    }
    if (payout > 0) source(state, payout, 'caravan.sale', `Linh chu ${caravan.id} bán hàng ở ${dest?.nameVi || 'thành'}`);
    state.player.fame = clamp((state.player?.fame || 0) + 1, 0, 99999);
    caravan.status = 'settled';
    caravan.payout = payout;
    logChronicle(state, 'Linh chu cập bến', `Linh chu ${caravan.id} tới ${dest?.nameVi || 'nơi hẹn'}, thu ${payout} linh thạch.`);
  }
  const settled = (state.caravans || []).filter((caravan) => caravan.status === 'settled');
  if (settled.length > 24) {
    const drop = new Set(settled.slice(0, settled.length - 24).map((caravan) => caravan.id));
    state.caravans = state.caravans.filter((caravan) => caravan.status === 'enroute' || !drop.has(caravan.id));
  }
}

function growFarms(state, endDay) {
  for (const plot of state.farms || []) {
    const before = plot.growthDays || 0;
    const progress = measurePlot(plot, endDay, state);
    if (!progress.seed) continue;
    plot.growthDays = progress.grown;
    const wasReady = before >= progress.need && before > 0;
    if (progress.ready && !wasReady) {
      logChronicle(state, 'Linh điền chín', `${progress.seed.nameVi} trên thửa ${plot.id} đã đủ ngày thu hoạch.`);
    }
  }
}

function compoundInterest(state, start, end) {
  if (!state.bank) return;
  for (let dayIndex = start + 1; dayIndex <= end; dayIndex += 1) {
    if (fromDayIndex(dayIndex).day !== 1) continue;
    if (dayIndex <= (state.bank.lastInterestDayIndex ?? -1)) continue;
    state.bank.lastInterestDayIndex = dayIndex;
    const debt = Math.max(0, Math.round(state.bank.debt || 0));
    const creditLimit = Math.max(1, Math.round(state.bank.creditLimit || 1500));
    if (debt > 0 && debt < DEBT_CEILING) {
      const interest = Math.min(INTEREST_CAP, Math.max(1, Math.floor(debt * 2 / 100)));
      state.bank.debt = Math.min(DEBT_CEILING, debt + interest);
      if (interest >= 20) logChronicle(state, 'Lãi Vạn Bảo Lâu', `Nợ cộng thêm ${interest} linh thạch lãi, thành ${state.bank.debt}.`);
    }
    const safe = Math.max(0, Math.round(state.ledger?.safe || 0));
    if (state.bank.debt > creditLimit) {
      const garnish = Math.min(safe, Math.round(safe * 0.15));
      if (garnish > 0 && state.ledger) {
        state.ledger.safe = safe - garnish;
        state.bank.debt = Math.max(0, state.bank.debt - garnish);
        logChronicle(state, 'Vạn Bảo Lâu xiết nợ', `Trích ${garnish} linh thạch từ Linh Khố trả nợ quá hạn (còn ${state.bank.debt}).`);
      }
      if (state.player) state.player.fame = Math.max(0, Math.trunc(state.player.fame || 0) - 2);
    } else if (state.bank.debt <= 0) {
      const bonus = Math.min(SAFE_INTEREST_CAP, Math.floor(safe * 5 / 1000));
      if (bonus > 0) source(state, bonus, 'bank.interest', 'Linh khố dưỡng linh');
    }
  }
}

/** Settle the closed interval (clock.dayIndex - days, clock.dayIndex]. Idempotent for the same window. */
export function tickEconomyDays(state, days) {
  const span = Math.max(0, Math.trunc(Number(days) || 0));
  if (!span || !state?.clock) return;
  const end = state.clock.dayIndex;
  const start = end - span;
  settleCaravans(state, start, end);
  growFarms(state, end);
  compoundInterest(state, start, end);
}

