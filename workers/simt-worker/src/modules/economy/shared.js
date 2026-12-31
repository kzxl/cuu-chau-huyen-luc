/** Shared economy constants, bag/money/DTO helpers, and item/warehouse/farm utilities. */
import { formatInt } from '@kzxl/zerojs/text';
import { createRng } from '../../core/rng.js';
import { addDays, formatDateLong, formatDateShort, fromDayIndex, getSeason, toDayIndex } from '../../core/clock.js';
import { chargeLiquid, payLiquid, transferToSafe, withdrawFromSafe } from '../../core/ledger.js';
import { SimError, ensureCultivationState, ensureWorldSimState, syncSubStage } from '../../core/state.js';
import { clampFinite as clamp, logChronicle } from '../../core/state-utils.js';
import { CITIES, CULTIVATION_TIERS, ROUTES, findCity, findShortestPath, getCelestialPhenomenon, getConnectedCityIds } from '../../core/world-data.js';
import { findHero } from '../character-data.js';
import { CATEGORY_VI, ITEMS, RARITY_VI, RECIPES, REFINE_HINT_VI, SEEDS, findItem, isSoldAt, itemGroup } from '../economy-data.js';
import { findDish } from '../cooking-data.js';
import { awardGuildXp, getGuildRank } from '../guilds.js';
import { scaleFatigueGain, scalePillToxicity } from '../constitutions.js';


export const MAX_STACK = 9999;
export const MAX_QTY = 99;
export const MAX_MONEY = 1_000_000;
export const SELL_PERCENT = 82;
export const PRICE_CAP_MULT = 3;
export const VAULT_FEE = 80;
export const VAULT_CAPACITY = 200;
export const PLOT_FEE = 120;
export const MAX_PLOTS_PER_CITY = 4;
export const MAX_SHIPS = 3;
export const SHOWN_DESTINATIONS = 5;
export const CHORE_PAY = 55;
export const DEBT_CEILING = 50_000;
export const INTEREST_CAP = 400;
export const SAFE_INTEREST_CAP = 80;
export const CHRONICLE_CAP = 120;

export function cityOf(state) {
  const city = findCity(state.player?.currentCityId);
  if (!city) throw new SimError('world.city', 'Không rõ thành đang đứng.');
  return city;
}

export function bagOf(state, cityId) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  return state.bag[cityId];
}

export function cityItemQty(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  const qty = bag[itemId] ?? bag[String(itemId)] ?? 0;
  return qty > 0 ? qty : 0;
}

export function setQty(bag, itemId, qty) {
  if (qty <= 0) {
    delete bag[itemId];
    delete bag[String(itemId)];
    return;
  }
  if (qty > MAX_STACK) throw new SimError('bag.full', 'Túi thành đã chất đầy món này.');
  setQtyRaw(bag, itemId, qty);
}

export function setQtyRaw(bag, itemId, qty) {
  bag[itemId] = qty;
}

export function addQty(state, cityId, itemId, delta) {
  const bag = bagOf(state, cityId);
  const next = cityItemQty(state, cityId, itemId) + delta;
  if (next < 0) throw new SimError('bag.insufficient', 'Trong túi không đủ hàng.');
  setQty(bag, itemId, next);
}

export function sink(state, amount, journalCode, description) {
  const n = Math.round(amount);
  if (n <= 0) return;
  try {
    chargeLiquid(state, n, journalCode, description, 'economy');
  } catch (error) {
    throw new SimError(error.code || 'ledger.insufficient', error.message || 'Không đủ linh thạch.');
  }
}

export function source(state, amount, journalCode, description) {
  const n = Math.round(amount);
  if (n <= 0) return;
  payLiquid(state, n, journalCode, description, 'economy');
}


export function resolveQty(quantity, fallback = 1) {
  if (quantity == null || quantity === '') return fallback;
  const n = Number(quantity);
  if (!Number.isInteger(n) || n < 1 || n > MAX_QTY) {
    throw new SimError('economy.bad_quantity', 'Số lượng phải là số nguyên từ 1 đến 99.');
  }
  return n;
}

export function resolveMoney(quantity, fallback) {
  if (quantity == null || quantity === '') return fallback;
  const n = Math.round(Number(quantity));
  if (!Number.isFinite(n) || n < 1 || n > MAX_MONEY) {
    throw new SimError('economy.bad_quantity', 'Số linh thạch phải là số nguyên dương, không quá một triệu.');
  }
  return n;
}

export function requireItem(itemId) {
  const item = findItem(itemId);
  if (!item) throw new SimError('economy.no_item', 'Không có mặt hàng này trên giang hồ.');
  return item;
}

export function findRecipe(recipeId) {
  const id = Number(recipeId);
  return RECIPES.find((recipe) => recipe.id === id) ?? null;
}

export function findSeed(seedId) {
  const id = Number(seedId);
  return SEEDS.find((seed) => seed.id === id) ?? null;
}


export function cmd(id, label, kind, extra = {}) {
  return {
    id,
    label,
    kind,
    requiresQuantity: extra.requiresQuantity ?? false,
    hasPreview: extra.hasPreview ?? true,
    cost: extra.cost ?? null
  };
}

export function row(partial) {
  return {
    cells: partial.cells.map((cell) => String(cell)),
    commands: partial.commands ?? [],
    title: partial.title,
    details: partial.details ?? [],
    iconHint: partial.iconHint ?? null,
    rarityHint: partial.rarityHint ?? null,
    isMuted: partial.isMuted ?? false,
    tags: partial.tags ?? []
  };
}

export function screen(partial) {
  return {
    screenId: partial.screenId,
    title: partial.title,
    statusLine: partial.statusLine,
    recommendation: partial.recommendation,
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: partial.metrics ?? [],
    alerts: partial.alerts ?? [],
    commands: partial.commands ?? [],
    sections: partial.sections ?? []
  };
}

export function metric(label, value, hint, tone = 'Neutral') {
  return { label, value: String(value), hint, tone };
}

export function statusLine(state, city) {
  return `${city.nameVi} · ${formatDateLong(state.clock)} · Túi ${state.ledger?.liquid ?? 0} linh thạch · Mệt ${state.player?.fatigue ?? 0}`;
}

export function fatigueAlerts(state) {
  const alerts = [];
  if ((state.player?.fatigue ?? 0) >= 80) {
    alerts.push({ message: 'Thể xác đã nặng mệt. Hãy nghỉ hoặc dùng bùa, trà trước khi gánh thêm việc.', level: 'Warning', screenId: 'city.hub' });
  }
  if ((state.bank?.debt ?? 0) > (state.bank?.creditLimit ?? 1500)) {
    alerts.push({ message: 'Nợ Vạn Bảo Lâu đã vượt hạn mức, đầu tháng còn cộng thêm lãi.', level: 'Warning', screenId: 'trade.bazaar' });
  }
  return alerts;
}

export function effectHint(item) {
  if (!item.effect) return 'Không dùng trực tiếp.';
  const parts = [];
  if (item.effect.exp) parts.push(`+${item.effect.exp} Tu Vi`);
  if (item.effect.qi) parts.push(`+${item.effect.qi} linh khí`);
  if (item.effect.stamina) parts.push(`+${item.effect.stamina} thể lực`);
  if (item.effect.fatigueRelief) parts.push(`-${item.effect.fatigueRelief} mệt`);
  if (item.effect.heartDemonRelief) parts.push(`-${item.effect.heartDemonRelief} tâm ma`);
  if (item.effect.toxicityRelief) parts.push(`-${item.effect.toxicityRelief} đan độc`);
  return parts.join(', ');
}

export function kindOf(item) {
  return `${CATEGORY_VI[item.category]} · ${RARITY_VI[item.rarity]}`;
}

const SIDE_VI = { stamina: 'thể lực', fatigue: 'mệt', heartDemon: 'tâm ma', toxicity: 'đan độc' };
const BUFF_VI = { fatigue: 'mệt tích lũy', toxicity: 'đan độc tích lũy', demon: 'tâm ma tích lũy' };

/** Amounts of a side effect in words; stamina is the only one that goes down. */
export function sideText(amounts) {
  return Object.keys(SIDE_VI).filter((key) => amounts?.[key] > 0)
    .map((key) => `${key === 'stamina' ? '-' : '+'}${amounts[key]} ${SIDE_VI[key]}`).join(', ');
}

export function mealBuffText(buff) {
  const effects = Object.keys(BUFF_VI).filter((key) => buff[key] < 1)
    .map((key) => `giảm ${Math.round((1 - buff[key]) * 100)}% ${BUFF_VI[key]}`);
  return `${buff.nameVi}, ${buff.days} ngày: ${effects.join(', ')}`;
}

/** What a raw item costs the body, how to avoid it, and what a dish leaves behind. */
export function itemSideRows(item) {
  const rows = [];
  if (item.sideEffect) {
    rows.push({ label: 'Tác dụng phụ', value: `${sideText(item.sideEffect)} (${item.sideVi})` });
    rows.push({ label: 'Chế biến', value: REFINE_HINT_VI[item.refineBy] });
  }
  const buff = findDish(item.id)?.buff;
  if (buff) rows.push({ label: 'Dư vị', value: mealBuffText(buff) });
  return rows;
}

export function itemDetails(item, extra = []) {
  return [
    { label: 'Mô tả', value: item.descVi },
    { label: 'Loại', value: kindOf(item) },
    { label: 'Công hiệu', value: effectHint(item) },
    ...itemSideRows(item),
    ...extra
  ];
}


export function warehouseOf(state, cityId, create) {
  if (!state.warehouses) {
    if (!create) return null;
    state.warehouses = {};
  }
  if (!state.warehouses[cityId] && create) state.warehouses[cityId] = { rented: false, capacity: VAULT_CAPACITY, items: {} };
  return state.warehouses[cityId] ?? null;
}

/** The vault is free in the city of the player's own cave abode. */
export function isVaultOpen(state, cityId) {
  return Boolean(warehouseOf(state, cityId, false)?.rented) || (Boolean(state.abode?.founded) && state.abode.cityId === cityId);
}

export function storedQty(warehouse, itemId) {
  if (!warehouse?.items) return 0;
  const qty = warehouse.items[itemId] ?? warehouse.items[String(itemId)] ?? 0;
  return qty > 0 ? qty : 0;
}

export function storedTotal(warehouse) {
  if (!warehouse?.items) return 0;
  return Object.values(warehouse.items).reduce((sum, qty) => sum + (qty > 0 ? qty : 0), 0);
}


export function farmList(state, create) {
  if (!Array.isArray(state.farms)) {
    if (!create) return [];
    state.farms = [];
  }
  return state.farms;
}

export function measurePlot(plot, dayIndex, state = null) {
  if (!plot?.seedId || plot.plantedDayIndex == null) return { seed: null, grown: 0, need: 0, ready: false };
  const seed = findSeed(plot.seedId);
  if (!seed) return { seed: null, grown: 0, need: 0, ready: false };
  const grown = Math.max(0, dayIndex - plot.plantedDayIndex);
  const beastFast = state?.cultivation?.daoPath === 'beast' ? 2 : 0;
  const need = Math.max(2, seed.growDays - beastFast - Math.min(3, plot.waterCount || 0));
  return { seed, grown, need, ready: grown >= need };
}


export function ingredientText(recipe) {
  return recipe.ingredients.map((part) => `${findItem(part.itemId)?.nameVi || part.itemId} ×${part.qty}`).join(', ');
}

export function realmName(tier) {
  return CULTIVATION_TIERS.find((entry) => entry.tier === tier)?.nameVi ?? `Bậc ${tier}`;
}


export function shipFee(path) {
  return Math.max(20, path.baseDays * 12);
}

