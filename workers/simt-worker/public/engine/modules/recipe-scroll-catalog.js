/**
 * Recipe scroll item-id space and luggage carry. Leaf module: imports only the bag helpers, so any module
 * (equipment, travel, economy) can ask "is this a recipe scroll?" without pulling in the crafting graph.
 * Scroll item ids live in [1000, 1999]: `1000 + recipeId`. They are weightless and follow the player.
 */
import { addBagItem, bagQty } from '../core/inventory-bag.js';

export const RECIPE_SCROLL_ITEM_ID_BASE = 1000;
export const RECIPE_SCROLL_ITEM_ID_MAX = 1999;

/** Item id of the physical scroll that teaches `recipeId`, or null for an invalid recipe id. */
export function recipeScrollItemId(recipeId) {
  const id = Math.trunc(Number(recipeId));
  if (!Number.isFinite(id) || id < 1 || id > RECIPE_SCROLL_ITEM_ID_MAX - RECIPE_SCROLL_ITEM_ID_BASE) return null;
  return RECIPE_SCROLL_ITEM_ID_BASE + id;
}

/** True when the id falls inside the recipe-scroll id space (1001..1999). */
export function isRecipeScrollItemId(itemId) {
  const id = Number(itemId);
  return Number.isInteger(id) && id > RECIPE_SCROLL_ITEM_ID_BASE && id <= RECIPE_SCROLL_ITEM_ID_MAX;
}

/** Recipe id taught by a scroll item id, or null when the id is not a recipe scroll. */
export function recipeIdFromScrollItemId(itemId) {
  return isRecipeScrollItemId(itemId) ? Number(itemId) - RECIPE_SCROLL_ITEM_ID_BASE : null;
}

/**
 * Moves every recipe scroll from one city bag to another (scrolls never count against carry capacity).
 * Returns the number of scrolls moved. No-op when both ids are the same or the source bag is empty.
 */
export function carryRecipeScrolls(state, fromCityId, toCityId) {
  if (!state || fromCityId == null || toCityId == null || Number(fromCityId) === Number(toCityId)) return 0;
  const bag = state.bag?.[fromCityId] ?? state.bag?.[Number(fromCityId)];
  if (!bag || typeof bag !== 'object') return 0;
  const ids = [...new Set(Object.keys(bag).map(Number).filter(isRecipeScrollItemId))];
  let moved = 0;
  for (const id of ids) {
    const qty = bagQty(state, fromCityId, id);
    if (qty <= 0) continue;
    addBagItem(state, fromCityId, id, -qty);
    addBagItem(state, toCityId, id, qty);
    moved += qty;
  }
  return moved;
}
