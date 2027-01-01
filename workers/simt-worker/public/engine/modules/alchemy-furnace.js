/** Xianxia Alchemy Furnace (Lò Luyện Đan): cauldrons, fire stances, pill quality, Dan Master rank, and recipe comprehension. Pure ES2022. */
import { treasureStat } from './treasures.js';
import { formatInt } from '@kzxl/zerojs/text';
import { chargeLiquid } from '../core/ledger.js';
import { assertRecipeScrollHeld, consumeRecipeScroll, recipeStudyCost, recipeScrollRowState } from './recipe-scrolls.js';
import { applyDailyGainCap } from '../core/anti-spam.js';
import { ELEMENT, elementLabel, normalizeElement } from '../core/elements.js';
import { InventoryBag, bagQty } from '../core/inventory-bag.js';
import { addCultivationExp, realmTierOf } from '../core/player-stats.js';
import { REALM_NAMES_VI as REALM_NAMES, StationLadder, rankFor, realmNameVi } from '../core/rank-ladder.js';
import { withRng } from '../core/rng-roll.js';
import { SimError, ensureCultivationState, syncSubStage } from '../core/state.js';
import { clampFinite as clamp, logChronicle } from '../core/state-utils.js';
import { CULTIVATION_TIERS } from '../core/world-data.js';
import { RECIPES, findItem } from './economy-data.js';
import { awardGuildXp, getGuildRank } from './guilds.js';
import { computeHeavenlyBoardBonuses } from './heavenly-board.js';
import { buildCultivationMethodsView } from './cultivation-methods.js';
import { computeFlameCombatBonus, queuePillTribulation } from './flame-tribulation.js';
import { ALCHEMY, bindAlchemyDiscipline } from './crafting/alchemy-discipline.js';

export const CAULDRON_TIERS = Object.freeze([
  { tier: 0, code: 'clay', nameVi: 'Đất Nung Đan Lô', upgradeCost: 0, minRealmTier: 0, successBonus: 0, qualityBonus: 0, feeDiscountPct: 0, descVi: 'Lò gốm sơ khai, lửa không đều nhưng đủ luyện đan nhập môn.' },
  { tier: 1, code: 'bronze', nameVi: 'Thanh Đồng Dược Đỉnh', upgradeCost: 180, minRealmTier: 0, successBonus: 8, qualityBonus: 10, feeDiscountPct: 10, descVi: 'Đỉnh đồng khắc văn tụ hỏa, ổn định hỏa hầu và tăng tỷ lệ Thượng phẩm.' },
  { tier: 2, code: 'purple_gold', nameVi: 'Tử Kim Linh Đỉnh', upgradeCost: 420, minRealmTier: 2, successBonus: 16, qualityBonus: 20, feeDiscountPct: 20, descVi: 'Linh đỉnh tử kim giữ trọn dược tính, dễ ngưng Đan Văn.' },
  { tier: 3, code: 'nine_dragon', nameVi: 'Cửu Long Tiên Đỉnh', upgradeCost: 900, minRealmTier: 3, successBonus: 24, qualityBonus: 32, feeDiscountPct: 30, descVi: 'Cổ đỉnh cửu long hộ hỏa, đan thành thường kèm thiên hương và cực phẩm Đan Văn.' },
]);

export const ALCHEMY_RANKS = Object.freeze([
  { rank: 1, nameVi: 'Đan Đồ', minXp: 0, successBonus: 0, qualityBonus: 0 },
  { rank: 2, nameVi: 'Nhất Phẩm Đan Sư', minXp: 40, successBonus: 6, qualityBonus: 8 },
  { rank: 3, nameVi: 'Nhị Phẩm Đan Sư', minXp: 120, successBonus: 12, qualityBonus: 16 },
  { rank: 4, nameVi: 'Tam Phẩm Đan Tông', minXp: 260, successBonus: 18, qualityBonus: 26 },
  { rank: 5, nameVi: 'Đan Đế', minXp: 480, successBonus: 25, qualityBonus: 38 },
]);

export const FIRE_MODES = Object.freeze({
  gentle: {
    code: 'gentle',
    labelVi: 'Văn Hỏa',
    successDelta: 15,
    qualityDelta: -5,
    qiMult: 0,
    fatigueDelta: 2,
    extraOutputOnMasterwork: 1,
    descVi: 'Lửa dịu an toàn (+15% thành đan, không tốn linh khí).',
  },
  fierce: {
    code: 'fierce',
    labelVi: 'Vũ Hỏa',
    successDelta: -10,
    qualityDelta: 18,
    qiMult: 0,
    fatigueDelta: 6,
    extraOutputOnMasterwork: 1,
    descVi: 'Lửa gắt tăng +18% cơ hội Thượng/Cực phẩm nhưng dễ cháy lò (-10% thành đan, +6 mệt).',
  },
  spirit: {
    code: 'spirit',
    labelVi: 'Linh Hỏa',
    successDelta: 10,
    qualityDelta: 28,
    qiMult: 1,
    fatigueDelta: 3,
    extraOutputOnMasterwork: 1,
    descVi: 'Dẫn chân nguyên làm đan hỏa (+10% thành đan, +28% Thượng/Cực phẩm, giảm đan độc & +1 Trí).',
  },
});

const BAG_SHORT_VI = 'Hành trang không đủ dược liệu.';
export const NON_PILL_ALCHEMY_IDS = new Set([6, 8, 14]); // Talismans & Dragon Pearl shard use alchemy category in legacy table
/** Lifespan pills are exposed through the same alchemy recipe registry as other pills. */
export const LIFESPAN_ELIXIR_RECIPES = Object.freeze(RECIPES.filter((recipe) => [112, 113, 114].includes(recipe.outputItemId)));

export const ALCHEMY_FLAMES = Object.freeze([
  {
    code: 'ordinary',
    nameVi: 'Phàm Hỏa',
    cost: 0,
    minCauldronTier: 0,
    minMasteryXp: 0,
    minRealmTier: 0,
    reqItems: [],
    successBonus: 0,
    qualityBonus: 0,
    perfectBonus: 0,
    feeDiscountPct: 0,
    qiDiscountPct: 0,
    toxReliefBonus: 0,
    descVi: 'Ngọn lửa thường của đan lô, ổn định nhưng không có dị hiệu.',
  },
  {
    code: 'earth_core',
    nameVi: 'Địa Tâm Thanh Hỏa',
    cost: 240,
    minCauldronTier: 1,
    minMasteryXp: 0,
    minRealmTier: 0,
    reqItems: [{ itemIds: [14], qty: 1 }],
    successBonus: 8,
    qualityBonus: 4,
    perfectBonus: 0,
    feeDiscountPct: 15,
    qiDiscountPct: 0,
    toxReliefBonus: 0,
    descVi: 'Thanh hỏa lấy từ lòng đất (+8% thành đan, +4% phẩm chất, -15% phí lò).',
  },
  {
    code: 'frost_lotus',
    nameVi: 'U Minh Hàn Diễm',
    cost: 380,
    minCauldronTier: 0,
    minMasteryXp: 120,
    minRealmTier: 0,
    reqItems: [{ itemIds: [15], qty: 1 }],
    successBonus: 4,
    qualityBonus: 12,
    perfectBonus: 4,
    feeDiscountPct: 0,
    qiDiscountPct: 0,
    toxReliefBonus: 4,
    descVi: 'Hàn diễm tinh lọc tạp chất (+12% phẩm chất, +4% Đan Văn, -4 Đan Độc khi thành đan).',
  },
  {
    code: 'heaven_thunder',
    nameVi: 'Thiên Lôi Đan Hỏa',
    cost: 520,
    minCauldronTier: 0,
    minMasteryXp: 0,
    minRealmTier: 2,
    reqItems: [{ itemIds: [54, 36], qty: 1 }],
    successBonus: 6,
    qualityBonus: 16,
    perfectBonus: 8,
    feeDiscountPct: 0,
    qiDiscountPct: 20,
    toxReliefBonus: 2,
    descVi: 'Lôi hỏa tôi luyện linh đan (+16% phẩm chất, +8% Đan Văn, -20% linh khí Linh Hỏa).',
  },
]);

export const ALCHEMY_CATALYSTS = Object.freeze({
  33: {
    itemId: 33,
    nameVi: 'Ngọc Lộ Linh Hoa',
    shortVi: 'Ngọc Lộ',
    successBonus: 10,
    qualityBonus: 12,
    perfectBonus: 4,
    toxRelief: 6,
    fatigueDelta: 0,
    minRecipeTier: 0,
    descVi: 'Dẫn dược thanh thuần (+10% thành đan, +12% phẩm chất, -6 Đan Độc).',
  },
  8: {
    itemId: 8,
    nameVi: 'Trầm Hương',
    shortVi: 'Trầm Hương',
    successBonus: 12,
    qualityBonus: 4,
    perfectBonus: 0,
    toxRelief: 2,
    fatigueDelta: -3,
    minRecipeTier: 0,
    descVi: 'Trấn thần ổn hỏa (+12% thành đan, -3 mệt mỏi khi khai lò).',
  },
  55: {
    itemId: 55,
    nameVi: 'Vương Thú Tinh Huyết',
    shortVi: 'Tinh Huyết',
    successBonus: 0,
    qualityBonus: 22,
    perfectBonus: 10,
    toxRelief: 0,
    fatigueDelta: 1,
    minRecipeTier: 1,
    descVi: 'Huyết dược cường hóa (+22% phẩm chất, +10% Đan Văn Cực Phẩm).',
  },
});

const FLAME_BY_CODE = new Map(ALCHEMY_FLAMES.map((f) => [f.code, f]));
const CATALYST_IDS = Object.keys(ALCHEMY_CATALYSTS).map(Number);

export function findAlchemyFlame(code) {
  return FLAME_BY_CODE.get(String(code ?? '').trim()) ?? ALCHEMY_FLAMES[0];
}

export function isPillRecipe(recipe) {
  if (!recipe || recipe.category !== 'alchemy') return false;
  if (NON_PILL_ALCHEMY_IDS.has(recipe.id)) return false;
  const out = findItem(recipe.outputItemId);
  return out?.category === 'pill';
}

export function getPillRecipes() {
  return RECIPES.filter(isPillRecipe);
}

function cityIdNow(state) {
  return Number(state.player?.currentCityId ?? 1);
}

/** Comprehension cost shared by preview and execute. */
export function pillStudyCost(recipe) {
  return recipeStudyCost(recipe);
}

export function ensureAlchemyState(state) {
  if (!state.player || typeof state.player !== 'object') state.player = {};
  const raw = state.player.alchemy;
  if (!raw || typeof raw !== 'object') {
    state.player.alchemy = {
      cauldronTier: 0,
      masteryXp: 0,
      learnedRecipeIds: [],
      totalBrewed: 0,
      mustLearn: true,
      perfectCount: 0,
      unlockedFlames: ['ordinary'],
      activeFlame: 'ordinary',
      perfectStock: {},
      superiorStock: {},
    };
  }
  const al = state.player.alchemy;
  const needsLearningUpgrade = !Object.hasOwn(al, 'mustLearn');
  al.cauldronTier = Math.max(0, Math.min(CAULDRON_TIERS.length - 1, Math.trunc(Number(al.cauldronTier) || 0)));
  al.masteryXp = Math.max(0, Math.trunc(Number(al.masteryXp) || 0));
  if (!Array.isArray(al.learnedRecipeIds)) al.learnedRecipeIds = [];
  al.learnedRecipeIds = [...new Set(al.learnedRecipeIds.map((id) => Math.trunc(Number(id))).filter((id) => id > 0))];
  al.totalBrewed = Math.max(0, Math.trunc(Number(al.totalBrewed) || 0));
  if (needsLearningUpgrade && al.totalBrewed > 0) {
    for (const recipe of getPillRecipes()) {
      if ((recipe.minRealmTier ?? 0) === 0 && !al.learnedRecipeIds.includes(recipe.id)) al.learnedRecipeIds.push(recipe.id);
    }
  }
  al.mustLearn = true;
  al.perfectCount = Math.max(0, Math.trunc(Number(al.perfectCount) || 0));
  if (!Array.isArray(al.unlockedFlames)) al.unlockedFlames = ['ordinary'];
  al.unlockedFlames = [...new Set(['ordinary', ...al.unlockedFlames.filter((c) => FLAME_BY_CODE.has(c))])];
  if (!FLAME_BY_CODE.has(al.activeFlame) || !al.unlockedFlames.includes(al.activeFlame)) al.activeFlame = 'ordinary';
  if (!al.perfectStock || typeof al.perfectStock !== 'object') al.perfectStock = {};
  if (!al.superiorStock || typeof al.superiorStock !== 'object') al.superiorStock = {};
  return al;
}

function getStockMapCount(map, itemId) {
  if (!map) return 0;
  return Math.max(0, Math.trunc(Number(map[itemId] ?? map[String(itemId)] ?? 0)));
}

function setStockMapCount(map, itemId, val) {
  const next = Math.max(0, Math.trunc(Number(val) || 0));
  delete map[itemId];
  delete map[String(itemId)];
  if (next > 0) map[itemId] = next;
}

/** Consume one quality charge when the player uses a brewed pill (perfect -> superior -> standard). */
export function consumePillQualityBonus(state, itemId) {
  const al = ensureAlchemyState(state);
  const perf = getStockMapCount(al.perfectStock, itemId);
  if (perf > 0) {
    setStockMapCount(al.perfectStock, itemId, perf - 1);
    return { tier: 'perfect', labelVi: 'Cực Phẩm', effectMult: 1.3, toxMult: 0.4 };
  }
  const sup = getStockMapCount(al.superiorStock, itemId);
  if (sup > 0) {
    setStockMapCount(al.superiorStock, itemId, sup - 1);
    return { tier: 'superior', labelVi: 'Thượng Phẩm', effectMult: 1.15, toxMult: 0.7 };
  }
  return { tier: 'standard', labelVi: 'Trung Phẩm', effectMult: 1, toxMult: 1 };
}

function flameEligibleToUnlock(state, al, flame) {
  if (!flame || flame.code === 'ordinary' || al.unlockedFlames.includes(flame.code)) return false;
  const tier = realmTierOf(state);
  if (al.cauldronTier < flame.minCauldronTier) return false;
  if (al.masteryXp < flame.minMasteryXp) return false;
  if (tier < flame.minRealmTier) return false;
  return true;
}

export function unlockAlchemyFlame(state, flameCode) {
  const code = String(flameCode ?? '').trim();
  const flame = FLAME_BY_CODE.get(code);
  if (!flame || code === 'ordinary') throw new SimError('alchemy.flame', 'Không tìm thấy Dị Hỏa này.');
  const al = ensureAlchemyState(state);
  if (al.unlockedFlames.includes(code)) throw new SimError('alchemy.flame_owned', `Đã thu phục ${flame.nameVi} rồi.`);
  const tier = realmTierOf(state);
  if (al.cauldronTier < flame.minCauldronTier) {
    throw new SimError('alchemy.flame_req', `Cần nâng Đan Lô lên ${CAULDRON_TIERS[flame.minCauldronTier].nameVi} để dẫn ${flame.nameVi}.`);
  }
  if (al.masteryXp < flame.minMasteryXp) {
    throw new SimError('alchemy.flame_req', `Cần đạt ${flame.minMasteryXp} Đan Đạo (hiện có ${al.masteryXp}) để dung ${flame.nameVi}.`);
  }
  if (tier < flame.minRealmTier) {
    throw new SimError('alchemy.flame_req', `Cần cảnh giới ${realmNameVi(flame.minRealmTier)} để ngự ${flame.nameVi}.`);
  }
  const cityId = cityIdNow(state);
  const picks = [];
  for (const req of flame.reqItems) {
    const pick = req.itemIds.find((id) => bagQty(state, cityId, id) >= req.qty);
    if (pick == null) {
      throw new SimError('alchemy.flame_mat', `Cần ${req.qty} ${req.itemIds.map((id) => findItem(id)?.nameVi || `#${id}`).join(' / ')} để thu phục ${flame.nameVi}.`);
    }
    picks.push({ itemId: pick, qty: req.qty });
  }
  chargeLiquid(state, flame.cost, 'ALCHEMY.FLAME', `Thu phục ${flame.nameVi}`, 'economy');
  InventoryBag.takeAll(state, cityId, picks, BAG_SHORT_VI);
  al.unlockedFlames.push(code);
  al.activeFlame = code;
  al.masteryXp += applyDailyGainCap(state, 'alchemyMastery', 'global', 15, { fullCap: 20, halfCap: 40, hardCap: 60 }).applied;
  awardGuildXp(state, 'alchemist_guild', 22);
  logChronicle(state, `Thu phục ${flame.nameVi}`, `Dẫn thành công ${flame.nameVi} vào Đan Lô. ${flame.descVi}`);
  return {
    ok: true,
    flameCode: code,
    message: `Đã thu phục và kích hoạt ${flame.nameVi}! (${flame.descVi})`,
    daysAdvanced: 1,
  };
}

export function equipAlchemyFlame(state, flameCode) {
  const code = String(flameCode ?? '').trim();
  const flame = FLAME_BY_CODE.get(code);
  if (!flame) throw new SimError('alchemy.flame', 'Không tìm thấy Dị Hỏa này.');
  const al = ensureAlchemyState(state);
  if (!al.unlockedFlames.includes(code)) {
    throw new SimError('alchemy.flame_locked', `Chưa thu phục ${flame.nameVi}.`);
  }
  al.activeFlame = code;
  return { ok: true, flameCode: code, message: `Đã chuyển lửa lò sang ${flame.nameVi}.`, daysAdvanced: 0 };
}

export function getAlchemyRank(state) {
  const al = ensureAlchemyState(state);
  const { current, next } = rankFor(al.masteryXp, ALCHEMY_RANKS);
  return { ...current, xp: al.masteryXp, nextMinXp: next?.minXp ?? null, nextNameVi: next?.nameVi ?? null };
}

export function isPillRecipeKnown(state, recipe) {
  return isPillRecipe(recipe) && isRecipeKnown(state, recipe);
}

/** Pills and workshop recipes alike; run the matching ensure...State first so old saves are upgraded. */
export function isRecipeKnown(state, recipe) {
  if (!recipe) return false;
  const learned = isPillRecipe(recipe)
    ? state.player?.alchemy?.learnedRecipeIds
    : state.player?.workshop?.learnedRecipeIds;
  return Array.isArray(learned) && learned.includes(recipe.id);
}

export function studyPillRecipe(state, recipeId) {
  const id = Math.trunc(Number(recipeId));
  const recipe = getPillRecipes().find((r) => r.id === id);
  if (!recipe) throw new SimError('alchemy.recipe', 'Không tìm thấy đan phương này.');
  if (realmTierOf(state) < recipe.minRealmTier) {
    throw new SimError('alchemy.realm_locked', `Cần cảnh giới ${realmNameVi(recipe.minRealmTier)} để lĩnh ngộ ${recipe.nameVi}.`);
  }
  const al = ensureAlchemyState(state);
  if (isPillRecipeKnown(state, recipe)) {
    throw new SimError('alchemy.already_known', `Ngươi đã lĩnh ngộ ${recipe.nameVi} rồi.`);
  }
  assertRecipeScrollHeld(state, recipe);
  const c = ensureCultivationState(state);
  const { qiCost, fee } = pillStudyCost(recipe);
  if ((c.spiritQi ?? 0) >= qiCost) {
    c.spiritQi -= qiCost;
  } else {
    chargeLiquid(state, fee, 'ALCHEMY.STUDY', `Tham ngộ ${recipe.nameVi}`, 'economy');
  }
  consumeRecipeScroll(state, recipe);
  al.learnedRecipeIds.push(recipe.id);
  al.masteryXp += applyDailyGainCap(state, 'alchemyMastery', 'global', 10 + recipe.minRealmTier * 5, { fullCap: 20, halfCap: 40, hardCap: 60 }).applied;
  awardGuildXp(state, 'alchemist_guild', 14);
  logChronicle(state, `Lĩnh ngộ ${recipe.nameVi}`, `Tham thấu dược lý ${recipe.nameVi}, từ nay có thể khai lò luyện đan này.`);
  return {
    ok: true,
    recipeId: recipe.id,
    message: `Lĩnh ngộ thành công ${recipe.nameVi}! Đã mở khóa trên Lò Luyện Đan.`,
    daysAdvanced: 1,
  };
}

export function upgradeCauldron(state) {
  const al = ensureAlchemyState(state);
  const next = StationLadder.upgrade(state, {
    getTier: () => al.cauldronTier,
    setTier: (tier) => { al.cauldronTier = tier; },
    tiers: CAULDRON_TIERS,
    maxErrorCode: 'alchemy.max_cauldron',
    maxErrorVi: 'Đan Lô đã đạt phẩm cấp Cửu Long Tiên Đỉnh cao nhất.',
    realmErrorCode: 'alchemy.cauldron_realm',
    realmVerbVi: 'ngự',
    ledgerCode: 'ALCHEMY.CAULDRON',
    labelVi: (t) => `Đúc nâng cấp ${t.nameVi}`,
    guildCode: 'alchemist_guild',
    guildXp: 20,
    awardGuildXp,
    chronicleTitle: (t) => `Nâng Đan Lô: ${t.nameVi}`,
    chronicleBody: (t) => `Đổi sang ${t.nameVi} (+${t.successBonus}% thành đan, +${t.qualityBonus}% phẩm đan).`,
  });
  return {
    ok: true,
    cauldronTier: next.tier,
    message: `Đã nâng cấp lên ${next.nameVi}! (+${next.successBonus}% thành đan, +${next.qualityBonus}% tỷ lệ Thượng/Cực phẩm).`,
    daysAdvanced: 1,
  };
}

/** Fire/Wood primary methods resonate with the cauldron. Elements are compared as canonical codes, never display text. */
export function methodAlchemyResonance(state) {
  try {
    const primary = buildCultivationMethodsView(state).primary;
    const element = normalizeElement(primary?.elementVi ?? primary?.element);
    if (element === ELEMENT.FIRE || element === ELEMENT.WOOD) {
      return { active: true, element, elementVi: elementLabel(element), methodNameVi: primary.nameVi, successBonus: 6, qualityBonus: 8 };
    }
  } catch {
    // Graceful fallback if method view unavailable
  }
  return { active: false, element: null, elementVi: '', methodNameVi: '', successBonus: 0, qualityBonus: 0 };
}

/** Pure brew odds; delegates to the Lò Luyện Đan discipline (same numbers as execution). */
export function computeBrewOdds(state, recipe, fireCode = 'gentle', catalystId = null) {
  return ALCHEMY.computeOdds(state, recipe, { fire: fireCode, catalystId });
}

function brewOdds(state, recipe, { fire: fireCode = 'gentle', catalystId = null } = {}) {
  const fire = FIRE_MODES[fireCode] ?? FIRE_MODES.gentle;
  const al = ensureAlchemyState(state);
  const cauldron = CAULDRON_TIERS[al.cauldronTier] ?? CAULDRON_TIERS[0];
  const flame = findAlchemyFlame(al.activeFlame);
  const cat = catalystId != null && catalystId !== '' ? (ALCHEMY_CATALYSTS[Math.trunc(Number(catalystId))] ?? null) : null;
  const rank = getAlchemyRank(state);
  const c = ensureCultivationState(state);
  const isAlchemyPath = c.daoPath === 'alchemy';
  const gRank = getGuildRank(state, 'alchemist_guild');
  const pillRoomLv = state.abode?.founded ? Math.max(0, Math.trunc(state.abode.facilities?.pillRoom || 0)) : 0;
  const board = computeHeavenlyBoardBonuses(state);
  const methodRes = methodAlchemyResonance(state);
  const intStat = Number(state.player?.attributes?.int ?? 50);
  const intBonus = Math.max(-5, Math.min(18, Math.round((intStat - 45) * 0.35)));
  // Wild flame (Dị Hỏa) quality bonus; read-only for saves that never tamed one.
  const wildFlameQualityBonus = state.player?.flameTrib ? (computeFlameCombatBonus(state).alchemyQualityBonus || 0) : 0;

  const baseSuccess = 76 - (recipe.minRealmTier ?? 0) * 6;
  const successPct = clamp(
    baseSuccess + fire.successDelta + cauldron.successBonus + flame.successBonus + rank.successBonus + intBonus
      + methodRes.successBonus + (cat?.successBonus || 0) + treasureStat(state, 'brewPct')
      + (isAlchemyPath ? 12 : 0) + gRank * 4 + pillRoomLv * 4,
    25,
    99
  );
  const qualityPct = clamp(
    12 + fire.qualityDelta + cauldron.qualityBonus + flame.qualityBonus + rank.qualityBonus + Math.max(0, intBonus)
      + methodRes.qualityBonus + (cat?.qualityBonus || 0) + treasureStat(state, 'brewQualityPct') + wildFlameQualityBonus
      + (isAlchemyPath ? 18 : 0) + gRank * 8 + pillRoomLv * 8 + (board.craftMasterworkPct || 0),
    5,
    95
  );
  const perfectPct = clamp(
    Math.round(qualityPct * 0.35) + (flame.perfectBonus || 0) + (cat?.perfectBonus || 0),
    2,
    55
  );

  const rawQiCost = fire.qiMult > 0 ? (6 + (recipe.minRealmTier ?? 0) * 5) : 0;
  const qiCost = rawQiCost > 0 ? Math.max(1, Math.round(rawQiCost * (1 - (flame.qiDiscountPct || 0) / 100))) : 0;
  let feeMult = (1 - cauldron.feeDiscountPct / 100) * (1 - (flame.feeDiscountPct || 0) / 100);
  if (isAlchemyPath) feeMult *= 0.8;
  if (gRank > 0) feeMult *= Math.max(0.65, 1 - gRank * 0.05);
  if (pillRoomLv > 0) feeMult *= Math.max(0.7, 1 - pillRoomLv * 0.06);
  if (board.craftFeeDiscountPct > 0) feeMult *= Math.max(0.7, 1 - board.craftFeeDiscountPct / 100);
  const fee = Math.max(1, Math.round(recipe.fee * feeMult));

  return { fire, cauldron, flame, catalyst: cat, methodResonance: methodRes, rank, wildFlameQualityBonus, successPct, qualityPct, perfectPct, qiCost, fee };
}

export function brewPill(state, recipeId, fireCode = 'gentle', catalystId = null) {
  const id = Math.trunc(Number(recipeId));
  const recipe = getPillRecipes().find((r) => r.id === id);
  if (!recipe) throw new SimError('alchemy.recipe', 'Không tìm thấy đan phương này.');
  // plan -> ingredients & qi -> fee & bag -> success / quality rolls -> mastery; see CraftingDiscipline.
  return ALCHEMY.executeCraft(state, recipe, { fire: fireCode, catalystId });
}

/** State side of the Lò Luyện Đan discipline (brewPill keeps its exact legacy behavior and RNG order). */
const ALCHEMY_HOST = Object.freeze({
  computeOdds: brewOdds,

  prepare(state, recipe, { fire: fireCode, catalystId } = {}) {
    ensureAlchemyState(state);
    if (!isRecipeKnown(state, recipe)) {
      throw new SimError('recipe.unknown', `${recipe.nameVi} chưa được học; hãy lĩnh ngộ tại Bách Nghệ.`);
    }
    const fire = FIRE_MODES[fireCode];
    if (!fire) throw new SimError('alchemy.fire', 'Hỏa hầu không hợp lệ (chọn Văn Hỏa, Vũ Hỏa hoặc Linh Hỏa).');
    if (realmTierOf(state) < recipe.minRealmTier) {
      throw new SimError('alchemy.realm_locked', `Cần cảnh giới ${realmNameVi(recipe.minRealmTier)} mới luyện được ${recipe.nameVi}.`);
    }
    if ((state.player?.fatigue ?? 0) >= 92) {
      throw new SimError('alchemy.fatigue', 'Tâm lực quá mệt (≥92%), dễ nổ lò. Hãy nghỉ ngơi trước.');
    }
    let catalyst = null;
    if (catalystId != null && catalystId !== '') {
      const cid = Math.trunc(Number(catalystId));
      catalyst = ALCHEMY_CATALYSTS[cid] ?? null;
      if (!catalyst) throw new SimError('alchemy.catalyst', 'Phụ dược dẫn đan không hợp lệ.');
      if ((recipe.minRealmTier ?? 0) < catalyst.minRecipeTier) {
        throw new SimError('alchemy.catalyst_tier', `${catalyst.nameVi} chỉ dùng cho đan phương bậc ${catalyst.minRecipeTier} trở lên.`);
      }
    }
    const cityId = cityIdNow(state);
    const needs = catalyst ? [...recipe.ingredients, { itemId: catalyst.itemId, qty: 1 }] : recipe.ingredients;
    return { fire, catalyst, cityId, needs, oddsOpts: { fire: fire.code, catalystId: catalyst?.itemId ?? null } };
  },

  assertResources(state, { odds, ctx }) {
    const [short] = InventoryBag.missing(state, ctx.cityId, ctx.needs);
    if (short) {
      throw new SimError('alchemy.ingredients', `Thiếu ${short.need - short.have} ${findItem(short.itemId)?.nameVi || 'dược liệu'}.`);
    }
    const c = ensureCultivationState(state);
    if (odds.qiCost > 0 && (c.spiritQi ?? 0) < odds.qiCost) {
      throw new SimError('alchemy.qi', `Linh Hỏa cần ${odds.qiCost} linh khí (hiện có ${c.spiritQi ?? 0}).`);
    }
  },

  consume(state, { recipe, odds, ctx }) {
    const { fire, catalyst } = ctx;
    const c = ensureCultivationState(state);
    chargeLiquid(state, odds.fee, 'ALCHEMY.BREW', `Khai lò ${fire.labelVi} luyện ${recipe.nameVi}`, 'economy');
    InventoryBag.takeAll(state, ctx.cityId, ctx.needs, BAG_SHORT_VI);
    if (odds.qiCost > 0) c.spiritQi = Math.max(0, (c.spiritQi ?? 0) - odds.qiCost);
    state.player.fatigue = clamp((state.player.fatigue ?? 0) + Math.max(0, fire.fatigueDelta + (catalyst?.fatigueDelta || 0)), 0, 100);
  },

  rollDice(state) {
    const [successRoll, qualityRoll] = withRng(state, (rng) => [rng.nextInt(1, 100), rng.nextInt(1, 100)]);
    return { successRoll, qualityRoll };
  },

  /** Pure: burned, or the quality band of a successful brew. */
  resolveOutcome(state, { odds }, { successRoll, qualityRoll }) {
    if (successRoll > odds.successPct) return { success: false, qualityCode: 'burned', qualityVi: 'Phế Đan' };
    if (qualityRoll <= odds.perfectPct) return { success: true, qualityCode: 'perfect', qualityVi: 'Cực Phẩm Đan Văn' };
    if (qualityRoll <= odds.qualityPct) return { success: true, qualityCode: 'superior', qualityVi: 'Thượng Phẩm' };
    return { success: true, qualityCode: 'standard', qualityVi: 'Trung Phẩm' };
  },

  awardMastery(state, plan, outcome) {
    return outcome.success ? settleBrew(state, plan, outcome) : settleBurned(state, plan);
  },

  report(state, { recipe, odds, ctx }, outcome, m) {
    const { fire, catalyst } = ctx;
    if (!outcome.success) {
      return {
        ok: true,
        outcome: 'burned',
        qualityVi: 'Phế Đan',
        quantity: 0,
        message: `Hỏa hầu quá độ, lò luyện ${recipe.nameVi} (${fire.labelVi}) bốc khói thành Phế Đan! Rút được +${m.masteryGain} kinh nghiệm Đan Sư.`,
        daysAdvanced: 1,
      };
    }
    const bonusBits = [
      `+${m.baseExp} Tu Vi`,
      `+${m.masteryGain} Đan Đạo`,
      m.toxRelief > 0 ? `-${m.toxRelief} Đan Độc` : '',
      fire.code === 'spirit' ? '+1 Trí' : '',
      catalyst ? `Phụ dược ${catalyst.shortVi}` : '',
      odds.methodResonance.active ? `Cộng hưởng ${odds.methodResonance.elementVi}` : '',
    ].filter(Boolean).join(', ');
    const tribNote = m.pillTrib ? ' Đan kiếp giáng xuống! Hộ kiếp để đan hóa linh, bỏ qua sẽ hạ phẩm.' : '';
    return {
      ok: true,
      outcome: outcome.qualityCode,
      qualityVi: outcome.qualityVi,
      quantity: m.qty,
      pillTribulation: m.pillTrib,
      message: `Khai lò ${fire.labelVi} thành công [${outcome.qualityVi}]! Thu ${m.qty} ${m.output?.nameVi || 'linh đan'} (${bonusBits}).${tribNote}`,
      daysAdvanced: 1,
    };
  },
});

function settleBurned(state, { recipe }) {
  const al = ensureAlchemyState(state);
  const masteryGain = 8 + (recipe.minRealmTier ?? 0) * 3;
  al.masteryXp += applyDailyGainCap(state, 'alchemyMastery', 'global', masteryGain, { fullCap: 20, halfCap: 40, hardCap: 60 }).applied;
  awardGuildXp(state, 'alchemist_guild', 8);
  return { masteryGain };
}

function settleBrew(state, { recipe, odds, ctx }, { qualityCode }) {
  const { fire, catalyst, cityId } = ctx;
  const c = ensureCultivationState(state);
  const al = ensureAlchemyState(state);
  const output = findItem(recipe.outputItemId);
  const baseExp = 10 + (recipe.minRealmTier ?? 0) * 8 + (c.daoPath === 'alchemy' ? 8 : 0);
  let qty = recipe.outputQty;
  let toxRelief = (odds.flame.toxReliefBonus || 0) + (catalyst?.toxRelief || 0);
  let masteryGain = 14 + (recipe.minRealmTier ?? 0) * 8;

  if (qualityCode === 'perfect') {
    qty += (c.daoPath === 'alchemy' || al.cauldronTier >= 3) ? 2 : 1;
    toxRelief += 8;
    masteryGain += 16;
    al.perfectCount += 1;
    logChronicle(state, `Thành đan Cực Phẩm: ${output?.nameVi}`, `Dùng ${odds.cauldron.nameVi} (${fire.labelVi}) ngưng thành ${qty} ${output?.nameVi} mang Đan Văn.`);
  } else if (qualityCode === 'superior') {
    qty += 1;
    toxRelief += 4;
    masteryGain += 8;
  }

  InventoryBag.add(state, cityId, recipe.outputItemId, qty);
  const ownedNow = bagQty(state, cityId, recipe.outputItemId);
  if (qualityCode === 'perfect') {
    setStockMapCount(al.perfectStock, recipe.outputItemId, Math.min(ownedNow, getStockMapCount(al.perfectStock, recipe.outputItemId) + 1));
  } else if (qualityCode === 'superior') {
    setStockMapCount(al.superiorStock, recipe.outputItemId, Math.min(ownedNow, getStockMapCount(al.superiorStock, recipe.outputItemId) + 1));
  }
  al.totalBrewed += qty;
  al.masteryXp += applyDailyGainCap(state, 'alchemyMastery', 'global', masteryGain, { fullCap: 20, halfCap: 40, hardCap: 60 }).applied;
  addCultivationExp(state, baseExp);
  if (toxRelief > 0) c.pillToxicity = Math.max(0, (c.pillToxicity ?? 0) - toxRelief);
  if (fire.code === 'spirit' && state.player?.attributes) {
    state.player.attributes.int = Math.min(150, (state.player.attributes.int ?? 50) + 1);
  }
  syncSubStage(state, CULTIVATION_TIERS);
  awardGuildXp(state, 'alchemist_guild', 18 + (recipe.minRealmTier ?? 0) * 8);

  const recipeTier = Math.max(0, Math.trunc(Number(recipe.minRealmTier) || 0));
  const pillTrib = qualityCode === 'perfect' && recipeTier >= 2
    ? queuePillTribulation(state, { recipeId: recipe.id, itemId: recipe.outputItemId, itemNameVi: output?.nameVi || recipe.nameVi, recipeTier })
    : null;
  return { qty, baseExp, masteryGain, toxRelief, output, pillTrib };
}

bindAlchemyDiscipline(ALCHEMY_HOST);

export function previewAlchemyCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':');
  if (parts[0] !== 'alchemy') return 'Lệnh luyện đan không hợp lệ.';
  if (parts[1] === 'upgrade_cauldron') {
    const al = ensureAlchemyState(state);
    const next = CAULDRON_TIERS[al.cauldronTier + 1];
    if (!next) return 'Đan Lô đã đạt bậc cao nhất.';
    return `Nâng cấp lên ${next.nameVi}: ${formatInt(next.upgradeCost)} linh thạch, 1 ngày (+${next.successBonus}% thành đan, +${next.qualityBonus}% Thượng/Cực phẩm).`;
  }
  if (parts[1] === 'unlock_flame') {
    const flame = FLAME_BY_CODE.get(parts[2]);
    if (!flame || flame.code === 'ordinary') return 'Không tìm thấy Dị Hỏa.';
    const mats = flame.reqItems.map((r) => `${r.qty} ${r.itemIds.map((id) => findItem(id)?.nameVi || `#${id}`).join(' / ')}`).join(', ');
    return `Thu phục ${flame.nameVi}: ${formatInt(flame.cost)} linh thạch, ${mats}, 1 ngày. ${flame.descVi}`;
  }
  if (parts[1] === 'equip_flame') {
    const flame = FLAME_BY_CODE.get(parts[2]);
    if (!flame) return 'Không tìm thấy Dị Hỏa.';
    return `Chuyển lửa lò sang ${flame.nameVi} (0 ngày). ${flame.descVi}`;
  }
  if (parts[1] === 'study') {
    const recipe = getPillRecipes().find((r) => r.id === Number(parts[2]));
    if (!recipe) return 'Không tìm thấy đan phương.';
    const { qiCost, fee } = pillStudyCost(recipe);
    return `Lĩnh ngộ ${recipe.nameVi}: tốn ${qiCost} linh khí (hoặc ${fee} linh thạch), 1 ngày.`;
  }
  if (parts[1] === 'brew') {
    const recipe = getPillRecipes().find((r) => r.id === Number(parts[2]));
    if (!recipe) return 'Không tìm thấy đan phương.';
    ensureAlchemyState(state);
    if (!isRecipeKnown(state, recipe)) return `${recipe.nameVi} chưa được học; hãy lĩnh ngộ tại Bách Nghệ.`;
    const catId = parts[4] != null && parts[4] !== '' ? Number(parts[4]) : null;
    const odds = computeBrewOdds(state, recipe, parts[3] || 'gentle', catId);
    const catNote = odds.catalyst ? ` · Phụ dược ${odds.catalyst.nameVi}` : '';
    return `Khai lò ${odds.fire.labelVi}${catNote} luyện ${recipe.nameVi}: thành công ${odds.successPct}%, Thượng/Cực phẩm ${odds.qualityPct}% (Đan Văn ${odds.perfectPct}%), phí ${odds.fee} linh thạch${odds.qiCost ? ` · ${odds.qiCost} linh khí` : ''}, 1 ngày.`;
  }
  return 'Lệnh luyện đan không hợp lệ.';
}

export function executeAlchemyCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':');
  if (parts[0] !== 'alchemy') throw new SimError('alchemy.command', 'Lệnh luyện đan không hợp lệ.');
  if (parts[1] === 'upgrade_cauldron') return upgradeCauldron(state);
  if (parts[1] === 'unlock_flame') return unlockAlchemyFlame(state, parts[2]);
  if (parts[1] === 'equip_flame') return equipAlchemyFlame(state, parts[2]);
  if (parts[1] === 'study') return studyPillRecipe(state, parts[2]);
  if (parts[1] === 'brew') return brewPill(state, parts[2], parts[3] || 'gentle', parts[4] != null && parts[4] !== '' ? Number(parts[4]) : null);
  throw new SimError('alchemy.command', 'Lệnh luyện đan không hợp lệ.');
}

function pickQuickCatalyst(state, cityId, recipe) {
  for (const cid of [55, 33, 8]) {
    const cat = ALCHEMY_CATALYSTS[cid];
    if (!cat || (recipe.minRealmTier ?? 0) < cat.minRecipeTier) continue;
    const extraNeed = recipe.ingredients.filter((p) => p.itemId === cid).reduce((s, p) => s + p.qty, 0);
    if (bagQty(state, cityId, cid) >= extraNeed + 1) return cat;
  }
  return null;
}

export function renderAlchemyFurnaceSection(state) {
  const al = ensureAlchemyState(state);
  const cauldron = CAULDRON_TIERS[al.cauldronTier] ?? CAULDRON_TIERS[0];
  const nextCauldron = CAULDRON_TIERS[al.cauldronTier + 1] ?? null;
  const activeFlame = findAlchemyFlame(al.activeFlame);
  const methodRes = methodAlchemyResonance(state);
  const rank = getAlchemyRank(state);
  const cityId = cityIdNow(state);
  const tier = realmTierOf(state);
  const qi =Math.max(0, Math.trunc(Number(state.cultivation?.spiritQi) || 0));

  const rows = [];
  // Cauldron & Dan Master status row
  const cauldronCmds = [];
  if (nextCauldron && tier >= nextCauldron.minRealmTier) {
    cauldronCmds.push({
      id: 'alchemy:upgrade_cauldron',
      label: `Nâng ${nextCauldron.nameVi}`,
      kind: 'Secondary',
      requiresQuantity: false,
      hasPreview: true,
      cost: `${formatInt(nextCauldron.upgradeCost)} linh thạch`,
    });
  }
  for (const flame of ALCHEMY_FLAMES) {
    if (flame.code === al.activeFlame) continue;
    if (al.unlockedFlames.includes(flame.code)) {
      cauldronCmds.push({
        id: `alchemy:equip_flame:${flame.code}`,
        label: `Dùng ${flame.nameVi}`,
        kind: 'Secondary',
        requiresQuantity: false,
        hasPreview: true,
        cost: '0 ngày',
      });
    } else if (flameEligibleToUnlock(state, al, flame)) {
      cauldronCmds.push({
        id: `alchemy:unlock_flame:${flame.code}`,
        label: `Thu ${flame.nameVi}`,
        kind: 'Secondary',
        requiresQuantity: false,
        hasPreview: true,
        cost: `${formatInt(flame.cost)} LT`,
      });
    }
  }
  const totalSuccess = cauldron.successBonus + rank.successBonus + activeFlame.successBonus + methodRes.successBonus + treasureStat(state, 'brewPct');
  const totalQuality = cauldron.qualityBonus + rank.qualityBonus + activeFlame.qualityBonus + methodRes.qualityBonus;
  const perfStored = Object.values(al.perfectStock).reduce((s, n) => s + Math.max(0, Math.trunc(Number(n) || 0)), 0);
  const supStored = Object.values(al.superiorStock).reduce((s, n) => s + Math.max(0, Math.trunc(Number(n) || 0)), 0);
  rows.push({
    key: 'alchemy:cauldron',
    cells: [
      `${cauldron.nameVi} · ${activeFlame.nameVi}`,
      `${rank.nameVi} (${rank.xp}${rank.nextMinXp ? `/${rank.nextMinXp}` : ''})`,
      `+${totalSuccess}% thành · +${totalQuality}% phẩm`,
      `Đã luyện ${al.totalBrewed} viên`,
    ],
    commands: cauldronCmds,
    title: `${cauldron.nameVi} · ${rank.nameVi} · ${activeFlame.nameVi}`,
    details: [
      { label: 'Đan Lô', value: cauldron.descVi },
      { label: 'Dị Hỏa hiện dùng', value: activeFlame.descVi },
      { label: 'Đan Ấn tích trữ', value: `${perfStored} Cực Phẩm (+30% hiệu lực, -60% độc) · ${supStored} Thượng Phẩm (+15%, -30% độc)` },
      { label: 'Đan Văn cực phẩm', value: `${al.perfectCount} lần thành đan cực phẩm` },
      ...(methodRes.active ? [{ label: 'Cộng hưởng Tâm Pháp', value: `${methodRes.methodNameVi} (${methodRes.elementVi}): +6% thành, +8% phẩm` }] : []),
      ...(nextCauldron ? [{ label: 'Bậc Đan Lô kế', value: `${nextCauldron.nameVi} (${formatInt(nextCauldron.upgradeCost)} linh thạch, cần ${REALM_NAMES[nextCauldron.minRealmTier]})` }] : []),
    ],
    rarityHint: al.cauldronTier >= 3 ? 'legendary' : al.cauldronTier >= 2 ? 'epic' : al.cauldronTier >= 1 ? 'rare' : 'uncommon',
    tags: ['alchemy'],
    isMuted: false,
  });

  // Only show recipes matching player's current realmTier (hide higher-realm locked recipes to keep menu clean!)
  const eligible = getPillRecipes().filter((recipe) => tier >= recipe.minRealmTier);
  const recipeRows = eligible.map((recipe) => {
    const out = findItem(recipe.outputItemId);
    const known = isRecipeKnown(state, recipe);
    const stock = recipe.ingredients.map((part) => ({
      nameVi: findItem(part.itemId)?.nameVi || `#${part.itemId}`,
      need: part.qty,
      have: bagQty(state, cityId, part.itemId),
    }));
    const hasIngredients = stock.every((p) => p.have >= p.need);
    const commands = [];
    if (!known) {
      const { qiCost, fee } = pillStudyCost(recipe);
      const studyCommand = {
        id: `alchemy:study:${recipe.id}`,
        label: 'Lĩnh ngộ đan phương',
        kind: 'Primary',
        requiresQuantity: false,
        hasPreview: true,
        cost: `${qi >= qiCost ? `${qiCost} khí` : `${fee} LT`} · 1 ngày`,
      };
      commands.push(...recipeScrollRowState(state, recipe, studyCommand).commands);
    } else if (hasIngredients) {
      const gentle = computeBrewOdds(state, recipe, 'gentle');
      const fierce = computeBrewOdds(state, recipe, 'fierce');
      const spirit = computeBrewOdds(state, recipe, 'spirit');
      commands.push(
        { id: `alchemy:brew:${recipe.id}:gentle`, label: 'Văn Hỏa', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${gentle.successPct}% · ${gentle.fee} LT` },
        { id: `alchemy:brew:${recipe.id}:fierce`, label: 'Vũ Hỏa', kind: 'Danger', requiresQuantity: false, hasPreview: true, cost: `${fierce.successPct}% · +phẩm` },
        ...(qi >= spirit.qiCost ? [{ id: `alchemy:brew:${recipe.id}:spirit`, label: 'Linh Hỏa', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${spirit.qiCost} khí · Đan Văn` }] : [])
      );
      const quickCat = pickQuickCatalyst(state, cityId, recipe);
      if (quickCat) {
        const useSpirit = qi >= spirit.qiCost;
        const catFire = useSpirit ? 'spirit' : 'gentle';
        commands.push({
          id: `alchemy:brew:${recipe.id}:${catFire}:${quickCat.itemId}`,
          label: `${useSpirit ? 'Linh Hỏa' : 'Văn Hỏa'} + ${quickCat.shortVi}`,
          kind: 'Primary',
          requiresQuantity: false,
          hasPreview: true,
          cost: `1 ${quickCat.shortVi}`,
        });
      }
    }

    const gentleOdds = computeBrewOdds(state, recipe, 'gentle');
    const perfHere = getStockMapCount(al.perfectStock, recipe.outputItemId);
    const supHere = getStockMapCount(al.superiorStock, recipe.outputItemId);
    return {
      key: `alchemy_recipe:${recipe.id}`,
      cells: [
        recipe.nameVi,
        stock.map((p) => `${p.nameVi} ${p.have}/${p.need}`).join(', '),
        `${out?.nameVi || '?'} ×${recipe.outputQty}${perfHere ? ` (${perfHere} cực)` : supHere ? ` (${supHere} thượng)` : ''}`,
        !known ? 'Chưa học' : hasIngredients ? `Thành ${gentleOdds.successPct}% · Phí ${gentleOdds.fee}` : 'Thiếu dược liệu',
      ],
      commands,
      title: recipe.nameVi,
      station: 'alchemy',
      icon: out?.code,
      materials: stock.map((p) => ({ name: p.nameVi, have: p.have, need: p.need })),
      details: [
        { label: 'Đan phương', value: recipe.descVi },
        { label: 'Hỏa hầu', value: 'Văn Hỏa (an toàn) · Vũ Hỏa (+Thượng phẩm) · Linh Hỏa (tốn khí, dễ ra Cực Phẩm Đan Văn & giảm đan độc)' },
        { label: 'Phụ dược', value: 'Ngọc Lộ Linh Hoa (+phẩm, -độc) · Trầm Hương (+thành, -mệt) · Vương Thú Tinh Huyết (+Cực Phẩm)' },
      ],
      iconHint: 'alchemy',
      rarityHint: out?.rarity ?? 'uncommon',
      flag: known && hasIngredients ? { text: 'Khai lò được', tone: 'good' } : (!known ? { text: 'Chưa học', tone: 'warn' } : null),
      tags: ['alchemy'],
      isMuted: known && !hasIngredients,
      isMore: !known,
      order: known && hasIngredients ? 0 : known ? 1 : 2,
    };
  }).sort((a, b) => a.order - b.order);

  rows.push(...recipeRows);

  return {
    heading: `Lò Luyện Đan · ${cauldron.nameVi} (${rank.nameVi})`,
    columns: ['Đan phương', 'Dược liệu', 'Thành đan', 'Hỏa hầu'],
    rows,
    moreLabel: 'Đan phương có thể lĩnh ngộ',
    viewMode: 'DefaultTable',
  };
}
