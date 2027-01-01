/**
 * Physical recipe scrolls (Đồ Phổ): one bag item per recipe (item id `1000 + recipeId`, see recipe-scroll-catalog.js).
 * Studying a recipe at Bách Nghệ consumes one scroll. Tier-0 scrolls are sold by the master (Tàng Kinh Các);
 * higher tiers only drop from the world. Scrolls are NOT part of `ITEMS`: markets, selling, using and weight
 * never see them. Pure ES2022; every roll is a deterministic hash32 and never touches `state.rngState`.
 */
import { chargeLiquid } from '../core/ledger.js';
import { addBagItem, bagQty, takeBagItem } from '../core/inventory-bag.js';
import { realmTierOf } from '../core/player-stats.js';
import { realmNameVi } from '../core/rank-ladder.js';
import { SimError } from '../core/state.js';
import { clampFinite as clamp, logChronicle } from '../core/state-utils.js';
import { RECIPES, findItem } from './economy-data.js';
import { ensureAlchemyState, isPillRecipe, isRecipeKnown } from './alchemy-furnace.js';
import { hash32 } from './skills/catalog.js';
import { isRecipeScrollItemId, recipeIdFromScrollItemId, recipeScrollItemId } from './recipe-scroll-catalog.js';

/** Recipes whose scroll every new cultivator receives once (Luyện Khí Đan Phương). */
export const STARTER_SCROLL_RECIPE_IDS = Object.freeze([1]);
/** Highest recipe tier the master sells; everything above must be found in the world. */
export const MASTER_SCROLL_MAX_TIER = 0;

/** Where scrolls come from. `basePermille` is the per-roll drop chance before pity and bonuses. */
export const RECIPE_SCROLL_SOURCES = Object.freeze({
  master: Object.freeze({ code: 'master', nameVi: 'Tàng Kinh Các', basePermille: 0 }),
  curio: Object.freeze({ code: 'curio', nameVi: 'Vật lạ giám định', basePermille: 1000 }),
  rift: Object.freeze({ code: 'rift', nameVi: 'Bí cảnh', basePermille: 80 }),
  realm_explore: Object.freeze({ code: 'realm_explore', nameVi: 'Thám hiểm bí cảnh', basePermille: 180 }),
  hunt: Object.freeze({ code: 'hunt', nameVi: 'Săn yêu', basePermille: 60 }),
  hunt_notice: Object.freeze({ code: 'hunt_notice', nameVi: 'Cáo thị săn yêu', basePermille: 120 }),
  wild: Object.freeze({ code: 'wild', nameVi: 'Dã ngoại', basePermille: 60 }),
  wild_lair: Object.freeze({ code: 'wild_lair', nameVi: 'Hang ổ yêu thú', basePermille: 250 }),
  gate_boss: Object.freeze({ code: 'gate_boss', nameVi: 'Thủ lĩnh Liệt Phùng', basePermille: 350 }),
  stroll_find: Object.freeze({ code: 'stroll_find', nameVi: 'Kỳ ngộ du ngoạn', basePermille: 150 }),
});

const PITY_STEP_PERMILLE = 30;
const PITY_MAX_PERMILLE = 300;
const DROP_MAX_PERMILLE = 950;

const cityNow = (state) => Number(state?.player?.currentCityId ?? 1);
const recipeTier = (recipe) => Math.max(0, Math.trunc(Number(recipe?.minRealmTier) || 0));
const findRecipe = (recipeId) => RECIPES.find((r) => r.id === Math.trunc(Number(recipeId))) ?? null;

let _scrollItems = null;
let _scrollById = null;

/** The 51 scroll items (ids 1001..1051), built once on first use so import order never matters. */
export function recipeScrollItems() {
  if (_scrollItems) return _scrollItems;
  _scrollItems = Object.freeze(RECIPES.map((recipe) => {
    const output = findItem(recipe.outputItemId);
    return Object.freeze({
      id: recipeScrollItemId(recipe.id),
      code: `scroll_${recipe.code}`,
      recipeId: recipe.id,
      nameVi: `Đồ Phổ · ${recipe.nameVi}`,
      category: 'recipe_scroll',
      rarity: output?.rarity ?? 'common',
      tier: recipeTier(recipe),
      basePrice: 0,
      weight: 0,
      source: 'recipe_scroll',
      descVi: `Quyển đồ phổ ghi trọn cách làm ${recipe.nameVi}. Mang tới Bách Nghệ để lĩnh ngộ; không tính vào sức mang.`,
    });
  }));
  _scrollById = new Map(_scrollItems.map((item) => [item.id, item]));
  return _scrollItems;
}

/** Scroll catalog as a stable array; kept separate from `ITEMS` on purpose. */
export const RECIPE_SCROLL_ITEMS = recipeScrollItems();

export function findRecipeScrollItem(itemId) {
  recipeScrollItems();
  return isRecipeScrollItemId(itemId) ? (_scrollById.get(Number(itemId)) ?? null) : null;
}

export function recipeScrollItemForRecipe(recipeId) {
  const itemId = recipeScrollItemId(recipeId);
  return itemId == null ? null : findRecipeScrollItem(itemId);
}

function knows(state, recipe) {
  if (isPillRecipe(recipe)) ensureAlchemyState(state);
  return isRecipeKnown(state, recipe);
}

/** Scrolls of this recipe held in any city bag (used to avoid duplicate drops). */
function heldAnywhereQty(state, recipeId) {
  const itemId = recipeScrollItemId(recipeId);
  if (itemId == null || !state?.bag || typeof state.bag !== 'object') return 0;
  let total = 0;
  for (const cityId of Object.keys(state.bag)) total += bagQty(state, cityId, itemId);
  return total;
}

/**
 * Lazily creates `player.recipeScrollMeta` and, once per save, puts the starter scroll(s) in the current bag
 * unless that recipe is already learned or its scroll is already held somewhere.
 */
export function ensureRecipeScrollMeta(state) {
  if (!state?.player || typeof state.player !== 'object') return null;
  let meta = state.player.recipeScrollMeta;
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    meta = { dryStreak: 0, starterGranted: false };
    state.player.recipeScrollMeta = meta;
  }
  meta.dryStreak = Math.max(0, Math.trunc(Number(meta.dryStreak) || 0));
  if (meta.starterGranted !== true) {
    meta.starterGranted = true;
    for (const recipeId of STARTER_SCROLL_RECIPE_IDS) {
      const recipe = findRecipe(recipeId);
      if (!recipe || knows(state, recipe) || heldAnywhereQty(state, recipeId) > 0) continue;
      addBagItem(state, cityNow(state), recipeScrollItemId(recipeId), 1);
    }
  }
  return meta;
}

/** Scrolls of this recipe in the current city bag. */
export function heldRecipeScrollQty(state, recipeId) {
  const itemId = recipeScrollItemId(recipeId);
  return itemId == null ? 0 : bagQty(state, cityNow(state), itemId);
}

/** Puts `qty` scrolls of a recipe into the current bag. Returns `{ recipeId, itemId, qty, held }`. */
export function grantRecipeScroll(state, recipeId, qty = 1, sourceVi) {
  const recipe = findRecipe(recipeId);
  if (!recipe) throw new SimError('recipe_scroll.recipe', 'Không tìm thấy đồ phổ này.');
  const n = Math.max(1, Math.trunc(Number(qty) || 1));
  const itemId = recipeScrollItemId(recipe.id);
  const held = addBagItem(state, cityNow(state), itemId, n);
  if (sourceVi) logChronicle(state, `Đắc Đồ Phổ: ${recipe.nameVi}`, `${sourceVi}: thu được đồ phổ ${recipe.nameVi}. Mang tới Bách Nghệ để lĩnh ngộ.`);
  return { recipeId: recipe.id, itemId, qty: n, held };
}

/** Throws `recipe.scroll_missing` (no mutation besides the one-time starter grant) when no scroll is at hand. */
export function assertRecipeScrollHeld(state, recipe) {
  ensureRecipeScrollMeta(state);
  if (heldRecipeScrollQty(state, recipe?.id) >= 1) return true;
  throw new SimError('recipe.scroll_missing', `Cần Đồ Phổ ${recipe?.nameVi ?? ''} trong hành trang mới lĩnh ngộ được. ${recipeScrollSourceHintVi(recipe)}`);
}

/** Removes one scroll of the recipe from the current bag. */
export function consumeRecipeScroll(state, recipe) {
  return takeBagItem(state, cityNow(state), recipeScrollItemId(recipe?.id), 1, {
    code: 'recipe.scroll_missing',
    message: `Cần Đồ Phổ ${recipe?.nameVi ?? ''} trong hành trang mới lĩnh ngộ được.`,
  });
}

/** Comprehension cost shared by every study preview, render and execute (pills and workshop alike). */
export function recipeStudyCost(recipe) {
  const tier = recipe?.minRealmTier ?? 0;
  return { qiCost: 8 + tier * 4, fee: Math.max(20, Math.round((recipe?.fee ?? 0) * 1.4)) };
}

/** Linh thạch the master asks for a tier-0 scroll. */
export function recipeScrollPrice(recipe) {
  return Math.max(60, Math.trunc(Number(recipe?.fee) || 0) * 4);
}

function matchesCategory(recipe, category) {
  if (!category) return true;
  if (category === 'pill') return isPillRecipe(recipe);
  if (category === 'workshop') return !isPillRecipe(recipe);
  return recipe.category === category;
}

/**
 * Deterministically picks a recipe whose scroll could drop here: not learned, not already held in any city,
 * tier <= maxTier, and tier >= 1 unless the source is the master. Returns the recipe or null.
 */
export function pickRecipeScrollFor(state, { source = 'rift', maxTier = realmTierOf(state), seedKey = '', category = null } = {}) {
  const cap = Math.max(0, Math.trunc(Number(maxTier) || 0));
  const isMaster = source === 'master';
  const pool = RECIPES.filter((recipe) => {
    const tier = recipeTier(recipe);
    if (isMaster ? tier > MASTER_SCROLL_MAX_TIER : tier < 1) return false;
    if (tier > cap || !matchesCategory(recipe, category)) return false;
    return !knows(state, recipe) && heldAnywhereQty(state, recipe.id) === 0;
  });
  if (!pool.length) return null;
  const seed = state?.meta?.seed ?? 1;
  return pool[hash32(`recipe_scroll_pick:${seed}:${source}:${seedKey}`) % pool.length];
}

/**
 * One deterministic drop roll. Chance = base + bonus + pity (min(300, dryStreak * 30)), clamped to [0, 950] per mille.
 * A hit grants the scroll and resets the dry streak; a miss (or an empty pool) grows it. Never mutates rngState.
 */
export function rollRecipeScrollDrop(state, { source, sourceKey = '', sourceTier = 0, bonusPermille = 0 } = {}) {
  const def = RECIPE_SCROLL_SOURCES[source];
  if (!def || def.code === 'master') return { dropped: false, chancePermille: 0, roll: null, recipeId: null };
  const meta = ensureRecipeScrollMeta(state);
  const pity = Math.min(PITY_MAX_PERMILLE, meta.dryStreak * PITY_STEP_PERMILLE);
  const chancePermille = clamp(Math.round(def.basePermille + (Number(bonusPermille) || 0) + pity), 0, DROP_MAX_PERMILLE);
  const seed = state?.meta?.seed ?? 1;
  const roll = hash32(`recipe_scroll_drop:${seed}:${def.code}:${sourceKey}:${meta.dryStreak}`) % 1000;
  const recipe = roll < chancePermille
    ? pickRecipeScrollFor(state, { source: def.code, maxTier: sourceTier, seedKey: `${sourceKey}:${meta.dryStreak}` })
    : null;
  if (!recipe) {
    meta.dryStreak += 1;
    return { dropped: false, chancePermille, roll, recipeId: null };
  }
  meta.dryStreak = 0;
  const grant = grantRecipeScroll(state, recipe.id, 1, def.nameVi);
  const scrollName = findRecipeScrollItem(grant.itemId)?.nameVi || recipe.nameVi;
  const noteVi = `Nhặt được ${scrollName} (${def.nameVi}).`;
  return { dropped: true, chancePermille, roll, recipeId: recipe.id, itemId: grant.itemId, noteVi };
}

/** Where a player should look for this recipe's scroll. */
export function recipeScrollSourceHintVi(recipe) {
  if (!recipe) return '';
  const tier = recipeTier(recipe);
  if (tier <= MASTER_SCROLL_MAX_TIER) return `Mua đồ phổ tại Bách Nghệ (${recipeScrollPrice(recipe)} linh thạch).`;
  const kindVi = isPillRecipe(recipe) ? 'Đan phương' : 'Đồ phổ';
  return `${kindVi} bậc ${realmNameVi(tier)}: tìm trong bí cảnh, khi săn yêu hoặc dã ngoại, hay giám định vật lạ.`;
}

/**
 * Study-gate view of an unknown recipe for Bách Nghệ rows: commands, flag and extra details.
 * `studyCommand` is the ready-made Primary study command used when a scroll is at hand.
 */
export function recipeScrollRowState(state, recipe, studyCommand) {
  if (heldRecipeScrollQty(state, recipe.id) >= 1) {
    return { held: true, commands: [studyCommand], flag: { text: 'Có đồ phổ', tone: 'good' }, details: [], conditionVi: null };
  }
  const missingFlag = { text: 'Thiếu đồ phổ', tone: 'warn' };
  if (recipeTier(recipe) <= MASTER_SCROLL_MAX_TIER) {
    const price = recipeScrollPrice(recipe);
    return {
      held: false,
      commands: [{ id: `recipe_scroll:buy:${recipe.id}`, label: 'Mua đồ phổ', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${price} LT · 0 ngày` }],
      flag: missingFlag,
      details: [],
      conditionVi: `Thiếu đồ phổ · mua ${price} LT`,
    };
  }
  return {
    held: false,
    commands: [],
    flag: missingFlag,
    details: [{ label: 'Nơi tìm', value: recipeScrollSourceHintVi(recipe) }],
    conditionVi: 'Thiếu đồ phổ',
  };
}

/** Read-only inventory rows for the scrolls in the current bag. */
export function recipeScrollBagRows(state) {
  const cityId = cityNow(state);
  const bag = state?.bag?.[cityId];
  if (!bag || typeof bag !== 'object') return [];
  const ids = [...new Set(Object.keys(bag).map(Number).filter(isRecipeScrollItemId))].sort((a, b) => a - b);
  return ids.flatMap((itemId) => {
    const qty = bagQty(state, cityId, itemId);
    const item = findRecipeScrollItem(itemId);
    const recipe = findRecipe(recipeIdFromScrollItemId(itemId));
    if (qty <= 0 || !item || !recipe) return [];
    const known = isRecipeKnown(state, recipe);
    return [{
      key: `recipe_scroll:${itemId}`,
      cells: [item.nameVi, `×${qty}`, isPillRecipe(recipe) ? 'Đan phương' : 'Luyện khí / Chế phù', known ? 'Đã lĩnh ngộ' : 'Chưa lĩnh ngộ'],
      commands: [],
      title: item.nameVi,
      details: [
        { label: 'Lĩnh ngộ', value: known ? `Đã lĩnh ngộ ${recipe.nameVi}; quyển này chỉ còn để lưu giữ.` : `Mở Bách Nghệ để lĩnh ngộ ${recipe.nameVi} (tiêu 1 đồ phổ, 1 ngày).` },
        { label: 'Sức mang', value: 'Không tính vào sức mang, luôn theo người khi đi đường.' },
      ],
      iconHint: 'recipe_scroll',
      rarityHint: item.rarity,
      tags: ['recipe_scroll'],
      isMuted: known,
    }];
  });
}

function parseBuy(commandId) {
  const [verb, action, arg] = String(commandId ?? '').split(':');
  if (verb !== 'recipe_scroll' || action !== 'buy') return null;
  return { recipe: findRecipe(arg) };
}

function assertBuyable(state, recipe) {
  if (!recipe) throw new SimError('recipe_scroll.recipe', 'Không tìm thấy đồ phổ này.');
  if (recipeTier(recipe) > MASTER_SCROLL_MAX_TIER) {
    throw new SimError('recipe_scroll.not_master_tier', `Tàng Kinh Các không bán đồ phổ ${recipe.nameVi}. ${recipeScrollSourceHintVi(recipe)}`);
  }
  if (knows(state, recipe)) throw new SimError('recipe_scroll.already_known', `Đã lĩnh ngộ ${recipe.nameVi} rồi.`);
  if (heldRecipeScrollQty(state, recipe.id) > 0) throw new SimError('recipe_scroll.already_held', `Trong hành trang đã có Đồ Phổ ${recipe.nameVi}.`);
}

export function previewRecipeScrollCommand(state, commandId) {
  const parsed = parseBuy(commandId);
  if (!parsed) return 'Lệnh đồ phổ không hợp lệ.';
  try {
    ensureRecipeScrollMeta(state);
    assertBuyable(state, parsed.recipe);
  } catch (error) {
    if (error instanceof SimError) return error.message;
    throw error;
  }
  return `Mua Đồ Phổ ${parsed.recipe.nameVi}: ${recipeScrollPrice(parsed.recipe)} linh thạch, 0 ngày. Lĩnh ngộ sau tại Bách Nghệ.`;
}

export function executeRecipeScrollCommand(state, commandId) {
  const parsed = parseBuy(commandId);
  if (!parsed) throw new SimError('recipe_scroll.command', 'Lệnh đồ phổ không hợp lệ.');
  ensureRecipeScrollMeta(state);
  const { recipe } = parsed;
  assertBuyable(state, recipe);
  const price = recipeScrollPrice(recipe);
  chargeLiquid(state, price, 'RECIPE_SCROLL.BUY', `Mua Đồ Phổ ${recipe.nameVi}`, 'economy');
  const grant = grantRecipeScroll(state, recipe.id, 1);
  return {
    ok: true,
    recipeId: recipe.id,
    itemId: grant.itemId,
    message: `Mua Đồ Phổ ${recipe.nameVi} (${price} linh thạch). Lĩnh ngộ tại Bách Nghệ.`,
    daysAdvanced: 0,
  };
}
