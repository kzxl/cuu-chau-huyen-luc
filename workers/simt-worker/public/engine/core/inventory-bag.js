/**
 * Per-city inventory bag helpers (`state.bag[cityId][itemId] = qty`). Pure ES2022, stateless.
 * Every write normalizes ids to numbers, removes the twin string key, drops empty stacks, and
 * caps stacks at MAX_BAG_STACK. Multi-item checks aggregate repeated item ids first.
 */
import { SimError } from './state.js';

export const MAX_BAG_STACK = 9999;

const DEFAULT_INSUFFICIENT_VI = 'Trong túi không đủ vật phẩm.';

function cityKey(cityId) {
  const id = Number(cityId);
  return Number.isFinite(id) ? id : cityId;
}

function itemKey(itemId) {
  return Math.trunc(Number(itemId));
}

function readQty(bag, itemId, rawItemId) {
  if (!bag || typeof bag !== 'object') return 0;
  const value = Number(bag[itemId] ?? bag[String(rawItemId)] ?? 0);
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
}

function cityBag(state, cityId, create) {
  const key = cityKey(cityId);
  if (!create) {
    const bag = state?.bag?.[key];
    return bag && typeof bag === 'object' ? bag : null;
  }
  if (!state.bag || typeof state.bag !== 'object') state.bag = {};
  if (!state.bag[key] || typeof state.bag[key] !== 'object') state.bag[key] = {};
  return state.bag[key];
}

function writeQty(bag, itemId, rawItemId, qty) {
  delete bag[String(rawItemId)];
  delete bag[String(itemId)];
  if (qty > 0) bag[itemId] = qty;
}

function insufficient(options, fallbackVi) {
  const opts = typeof options === 'string' ? { message: options } : (options ?? {});
  return new SimError(opts.code || 'bag.insufficient', opts.message || fallbackVi || DEFAULT_INSUFFICIENT_VI);
}

/** Quantity of one item in a city bag (integer, never negative). */
export function bagQty(state, cityId, itemId) {
  return readQty(cityBag(state, cityId, false), itemKey(itemId), itemId);
}

/** Add `qty` (>= 0) of an item, capped at MAX_BAG_STACK. A negative qty takes instead. Returns the new stack size. */
export function addBagItem(state, cityId, itemId, qty, options) {
  const delta = Math.trunc(Number(qty) || 0);
  if (delta < 0) return takeBagItem(state, cityId, itemId, -delta, options);
  const id = itemKey(itemId);
  const bag = cityBag(state, cityId, true);
  const next = Math.min(MAX_BAG_STACK, readQty(bag, id, itemId) + delta);
  writeQty(bag, id, itemId, next);
  return next;
}

/** Remove `qty` of an item; throws SimError('bag.insufficient') (or `options.code`/`options.message`) when short. */
export function takeBagItem(state, cityId, itemId, qty, options) {
  const need = Math.max(0, Math.trunc(Number(qty) || 0));
  const id = itemKey(itemId);
  const have = readQty(cityBag(state, cityId, false), id, itemId);
  if (have < need) throw insufficient(options);
  const bag = cityBag(state, cityId, true);
  const next = have - need;
  writeQty(bag, id, itemId, next);
  return next;
}

/** Collapse `[{ itemId, qty }]` into a Map of itemId -> total qty (repeated ids are summed). */
export function aggregateNeeds(needs) {
  const totals = new Map();
  for (const part of needs ?? []) {
    if (!part) continue;
    const id = itemKey(part.itemId);
    const qty = Math.max(0, Math.trunc(Number(part.qty) || 0));
    if (!Number.isFinite(id) || qty <= 0) continue;
    totals.set(id, (totals.get(id) ?? 0) + qty);
  }
  return totals;
}

/** Aggregated shortfalls as `[{ itemId, need, have }]`, in first-seen order. Empty when everything is present. */
export function missingBagItems(state, cityId, needs) {
  const missing = [];
  for (const [itemId, need] of aggregateNeeds(needs)) {
    const have = bagQty(state, cityId, itemId);
    if (have < need) missing.push({ itemId, need, have });
  }
  return missing;
}

/** True when the bag holds every (aggregated) requirement. */
export function hasBagItems(state, cityId, needs) {
  return missingBagItems(state, cityId, needs).length === 0;
}

/** Check all aggregated requirements first, then deduct them; nothing is deducted when any item is short. */
export function takeBagItems(state, cityId, needs, options) {
  const totals = aggregateNeeds(needs);
  for (const [itemId, need] of totals) {
    if (bagQty(state, cityId, itemId) < need) throw insufficient(options);
  }
  for (const [itemId, need] of totals) takeBagItem(state, cityId, itemId, need, options);
  return totals;
}

/** Stateless facade over the bag helpers. */
export class InventoryBag {
  static MAX_STACK = MAX_BAG_STACK;
  static qty(state, cityId, itemId) { return bagQty(state, cityId, itemId); }
  static add(state, cityId, itemId, qty, options) { return addBagItem(state, cityId, itemId, qty, options); }
  static take(state, cityId, itemId, qty, options) { return takeBagItem(state, cityId, itemId, qty, options); }
  static has(state, cityId, itemId, qty = 1) { return bagQty(state, cityId, itemId) >= qty; }
  static hasAll(state, cityId, needs) { return hasBagItems(state, cityId, needs); }
  static takeAll(state, cityId, needs, options) { return takeBagItems(state, cityId, needs, options); }
  static missing(state, cityId, needs) { return missingBagItems(state, cityId, needs); }
  static aggregate(needs) { return aggregateNeeds(needs); }
}
