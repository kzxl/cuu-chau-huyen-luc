/**
 * Dusty curios (items 115..122): cheap, mundane-looking oddities sold at peddler stalls. Each hides one secret
 * that only opens on reveal (appraisal skill or a Qi cleanse). Before reveal, every public payload shows the
 * mundane facade only. Pure ES2022, browser-safe; imports stay on the leaf side of the module graph.
 */
import { payLiquid } from '../core/ledger.js';
import { SimError, ensureCultivationState, ensureGuildAndFavorState, ensureWorldSimState, syncSubStage } from '../core/state.js';
import { clampFinite as clamp, logChronicle, pushBounded } from '../core/state-utils.js';
import { addBagItem, bagQty, takeBagItem } from '../core/inventory-bag.js';
import { CULTIVATION_TIERS, continentOfCityId, findCity } from '../core/world-data.js';
import { EXP_CAP } from '../core/time-balance.js';
import { findItem } from './economy-data.js';
import { HERO_NPCS } from './character-data.js';
import { findCultivationMethod, ensureCultivationMethodsState, learnCultivationMethod } from './cultivation-methods.js';
import { ensureAlchemyState, getPillRecipes, isPillRecipeKnown } from './alchemy-furnace.js';
import { linkUnlockedClueToChain } from './world/quest-chains.js';

export const CURIO_ITEM_IDS = Object.freeze([115, 116, 117, 118, 119, 120, 121, 122]);

const MAX_HISTORY = 24;
const MAX_REVEALED_KEYS = 32;
const QUEST_CLUE_CAP = 32;
const MAX_RUMORS = 12;
const INSIGHT_CAP = 99;
const FAME_CAP = 99999;
/** Mirror of appraisal.js level thresholds; used only when the caller does not pass `appraisalLevel`. */
const APPRAISAL_LEVEL_POINTS = Object.freeze([0, 15, 45, 100, 180]);
const RELIC_STAGE_POINTS = Object.freeze({ examined: 1, understood: 2 });
/** Methods a jade slip may hold, in preference order. */
const SLIP_METHOD_CODES = Object.freeze(['clear_heart_mantra', 'green_wood_longevity', 'basic_qi_breath', 'tai_xuan_sword']);
/** A remnant yields this core when the bearer can hold it; otherwise the raw essence. */
const REMNANT_CORE_ITEM_ID = 36;
const RARE_HERB_ITEM_ID = 100;

const curio = (o) => Object.freeze({
  ...o,
  revealRule: Object.freeze({ cleanse: true, minRealmTier: 0, ...o.revealRule }),
  auctionValueRange: Object.freeze([...o.auctionValueRange]),
});

/** Internal secret table. Never returned as a whole; facades read only the public rule and the item row. */
export const CURIO_DEFS = Object.freeze({
  115: curio({ itemId: 115, code: 'dusty_bundle', secretKind: 'quest_clue', revealedTitleVi: 'Tàn Đồ Dẫn Lối', revealRule: { appraisalLv: 1, qiCost: 15 }, auctionValueRange: [36, 66] }),
  116: curio({ itemId: 116, code: 'rusty_bronze_key', secretKind: 'lore_mystery', revealedTitleVi: 'Khóa Ấn Cổ Điện', revealRule: { appraisalLv: 2, qiCost: 20 }, auctionValueRange: [40, 72] }),
  117: curio({ itemId: 117, code: 'cracked_jade_slip', secretKind: 'hidden_method', revealedTitleVi: 'Tâm Pháp Thất Truyền', revealRule: { appraisalLv: 2, qiCost: 25, cleanse: false }, auctionValueRange: [50, 96] }),
  118: curio({ itemId: 118, code: 'soot_sealed_scroll', secretKind: 'lost_recipe', revealedTitleVi: 'Đan Phương Thất Lạc', revealRule: { appraisalLv: 1, qiCost: 18 }, auctionValueRange: [44, 84] }),
  119: curio({ itemId: 119, code: 'chipped_incense_urn', secretKind: 'curse_trap', revealedTitleVi: 'Oán Hương Phong Ấn', revealRule: { appraisalLv: 2, qiCost: 20 }, auctionValueRange: [42, 80] }),
  120: curio({ itemId: 120, code: 'stained_bamboo_token', secretKind: 'npc_recognition', revealedTitleVi: 'Tín Vật Cố Nhân', revealRule: { appraisalLv: 1, qiCost: 10, cleanse: false }, auctionValueRange: [38, 70] }),
  121: curio({ itemId: 121, code: 'cloudy_glass_bead', secretKind: 'counterfeit', revealedTitleVi: 'Thủy Tinh Nhuộm Màu', revealRule: { appraisalLv: 1, qiCost: 8 }, auctionValueRange: [30, 52] }),
  122: curio({ itemId: 122, code: 'ash_wrapped_bone', secretKind: 'spirit_remnant', revealedTitleVi: 'Tàn Hồn Cổ Tu', revealRule: { appraisalLv: 3, qiCost: 35, minRealmTier: 1 }, auctionValueRange: [60, 118] }),
});

function toId(itemId) {
  const id = Math.trunc(Number(itemId));
  return Number.isFinite(id) ? id : 0;
}

export function isCurioItem(itemId) {
  return CURIO_ITEM_IDS.includes(toId(itemId));
}

const keyOf = (itemId) => `curio:${itemId}`;
const cityNow = (state) => Number(state?.player?.currentCityId) || 1;
const dayNow = (state) => Number(state?.clock?.dayIndex) || 0;

export function ensureCurioState(state) {
  if (!state.curios || typeof state.curios !== 'object' || Array.isArray(state.curios)) {
    state.curios = { revealedKeys: [], history: [], auctionCount: 0 };
  }
  const store = state.curios;
  const keys = Array.isArray(store.revealedKeys) ? store.revealedKeys : [];
  store.revealedKeys = [...new Set(keys.filter((k) => typeof k === 'string' && k.startsWith('curio:')))].slice(-MAX_REVEALED_KEYS);
  store.history = (Array.isArray(store.history) ? store.history : []).filter((h) => h && typeof h === 'object').slice(-MAX_HISTORY);
  store.auctionCount = Math.max(0, Math.trunc(Number(store.auctionCount) || 0));
  return store;
}

function isRevealed(state, itemId) {
  const keys = state?.curios?.revealedKeys;
  return Array.isArray(keys) && keys.includes(keyOf(itemId));
}

function appraisalLevelOf(state) {
  const people = state?.player?.appraisal?.people;
  if (!state?.player?.appraisal?.learned) return 0;
  const relicPoints = Object.values(state?.player?.craftEvo?.appraisals ?? {})
    .reduce((sum, record) => sum + (RELIC_STAGE_POINTS[record?.stage] ?? 0), 0);
  const points = (Array.isArray(people) ? people.length : 0) + relicPoints;
  return APPRAISAL_LEVEL_POINTS.filter((needed) => points >= needed).length;
}

function revealHintVi(rule) {
  const cleanse = rule.cleanse ? 'gột bụi' : 'dò xét';
  const realm = rule.minRealmTier > 0 ? ` (cần cảnh giới ${CULTIVATION_TIERS.find((t) => t.tier === rule.minRealmTier)?.nameVi ?? rule.minRealmTier} trở lên)` : '';
  return `Thẩm định cấp ${rule.appraisalLv} hoặc vận ${rule.qiCost} linh khí ${cleanse} để khai mở${realm}.`;
}

/**
 * Public facade of a curio. Accepts `(state, itemId)` or `(itemId)`. Never carries the secret kind or its reward;
 * after the player revealed that curio once, only the revealed title is added.
 */
export function getCurioFacadeView(stateOrItemId, maybeItemId) {
  const hasState = stateOrItemId && typeof stateOrItemId === 'object';
  const state = hasState ? stateOrItemId : null;
  const id = toId(hasState ? maybeItemId : stateOrItemId);
  if (!isCurioItem(id)) return null;
  const item = findItem(id);
  const def = CURIO_DEFS[id];
  if (!item || !def) return null;
  const revealed = state ? isRevealed(state, id) : false;
  const view = {
    itemId: id,
    code: item.code,
    nameVi: item.nameVi,
    category: item.category,
    rarity: item.rarity,
    basePrice: item.basePrice,
    descVi: item.descVi,
    revealed,
    revealHintVi: revealHintVi(def.revealRule),
    auctionHintVi: `Đem bán nguyên trạng ở đấu giá được khoảng ${def.auctionValueRange[0]}–${def.auctionValueRange[1]} linh thạch.`,
    owned: state ? bagQty(state, cityNow(state), id) : 0,
    commands: [`curio:reveal:${id}`, `curio:auction:${id}`],
  };
  if (revealed) view.revealedTitleVi = def.revealedTitleVi;
  return view;
}

// ---------------------------------------------------------------------------
// Reward primitives (bounded, idempotent per call).
// ---------------------------------------------------------------------------

function addExp(state, amount) {
  const c = ensureCultivationState(state);
  const before = Number(c.cultivationExp) || 0;
  c.cultivationExp = clamp(before + amount, 0, EXP_CAP);
  syncSubStage(state, CULTIVATION_TIERS);
  return c.cultivationExp - before;
}

function maxQiOf(state) {
  const c = ensureCultivationState(state);
  const tier = CULTIVATION_TIERS.find((t) => t.tier === (c.realmTier ?? 0)) ?? CULTIVATION_TIERS[0];
  return (tier.maxQi ?? 30)
    + Math.max(0, Math.trunc(c.maxQiBonus || 0))
    + Math.max(0, Math.trunc(c.methodQiBonus || 0))
    + Math.max(0, Math.trunc(c.workshopQiBonus || 0));
}

function addQi(state, amount) {
  const c = ensureCultivationState(state);
  const before = Math.max(0, Number(c.spiritQi) || 0);
  c.spiritQi = Math.max(before, Math.min(maxQiOf(state), before + amount));
  return c.spiritQi - before;
}

function addInsight(state, amount) {
  const c = ensureCultivationState(state);
  const before = Math.max(0, Number(c.daoInsights) || 0);
  c.daoInsights = Math.min(INSIGHT_CAP, before + amount);
  return c.daoInsights - before;
}

function addHeartDemon(state, amount) {
  const c = ensureCultivationState(state);
  const before = Math.max(0, Number(c.heartDemon) || 0);
  c.heartDemon = clamp(before + amount, 0, 100);
  return c.heartDemon - before;
}

function adjustBond(state, npcId, field, delta) {
  ensureGuildAndFavorState(state);
  const map = state.social[field] && typeof state.social[field] === 'object' ? state.social[field] : (state.social[field] = {});
  const cur = Math.trunc(Number(map[npcId] ?? map[String(npcId)]) || 0);
  const next = clamp(cur + delta, 0, 100);
  delete map[String(npcId)];
  map[npcId] = next;
  return next - cur;
}

function pushCurioRumor(state, titleVi, bodyVi) {
  const sim = ensureWorldSimState(state);
  if (!Array.isArray(sim.rumors)) sim.rumors = [];
  if (sim.rumors.length >= MAX_RUMORS) return null;
  const used = new Set(sim.rumors.map((r) => Math.trunc(Number(r?.id) || 0)));
  let id = Math.max(1, Math.trunc(Number(sim.nextRumorId) || 1));
  while (used.has(id)) id += 1;
  sim.nextRumorId = id + 1;
  const today = dayNow(state);
  const entry = { id, dayIndex: today, cityId: cityNow(state), kind: 'tomb', titleVi, bodyVi, impactHint: '', expiresDay: today + 20 };
  sim.rumors.push(entry);
  return entry;
}

/** Records the clue in `state.questClues.unlocked` (same shape as stroll clues) and links its continent chain. */
function recordCurioClue(state, code, titleVi) {
  if (!state.questClues || typeof state.questClues !== 'object' || Array.isArray(state.questClues)) state.questClues = { unlocked: [] };
  if (!Array.isArray(state.questClues.unlocked)) state.questClues.unlocked = [];
  const list = state.questClues.unlocked;
  const existing = list.find((entry) => entry?.code === code);
  if (existing) return { ...existing, isNew: false };
  const cityId = cityNow(state);
  const stored = {
    code, source: 'curio', kind: 'map', continent: String(continentOfCityId(cityId) || '').slice(0, 32),
    cityId, titleVi: String(titleVi).slice(0, 80), dayIndex: dayNow(state), act: 1,
  };
  const link = linkUnlockedClueToChain(state, stored);
  if (link) stored.chainId = link.chainId;
  list.push(stored);
  while (list.length > QUEST_CLUE_CAP) list.shift();
  return { ...stored, isNew: true, link };
}

function pickHero(state) {
  const cityId = cityNow(state);
  const present = HERO_NPCS.filter((h) => Number(h.cityId) === cityId);
  if (present.length) return present[0];
  const seed = Math.abs(Math.trunc(Number(state.meta?.seed) || 0)) + dayNow(state);
  return HERO_NPCS[seed % HERO_NPCS.length] ?? null;
}

// ---------------------------------------------------------------------------
// Secret outcomes, applied once per curio kind.
// ---------------------------------------------------------------------------

const OUTCOMES = {
  quest_clue(state, def) {
    const clue = recordCurioClue(state, `curio:${def.code}:${cityNow(state)}`, 'Tàn đồ giấu trong lớp bụi');
    if (clue?.chainId) {
      const title = clue.link?.started ? 'mở ra một chuỗi cổ tích mới' : 'nối tiếp chuỗi cổ tích đang dở';
      return { rewards: { chainId: clue.chainId, clueCode: clue.code }, messageVi: `Lớp bụi bong ra, lộ tấm tàn đồ vẽ tay: ${title}. Xem manh mối trên bản đồ.` };
    }
    const exp = addExp(state, 30);
    pushCurioRumor(state, 'Tàn đồ vô chủ', 'Có kẻ nhặt được tàn đồ cổ nhưng dấu vết đã nguội từ lâu.');
    return { rewards: { exp }, messageVi: `Bên trong là tàn đồ cổ, nhưng con đường đã có người đi hết. Chiêm nghiệm lại thu +${exp} Tu Vi.` };
  },
  lore_mystery(state) {
    const insight = addInsight(state, 1);
    const exp = addExp(state, 25);
    const cityName = findCity(cityNow(state))?.nameVi ?? 'thành cổ';
    pushCurioRumor(state, 'Khóa ấn cổ điện', `Chiếc chìa gỉ mở ra ký ức một tòa điện đã chìm dưới đất ${cityName}.`);
    logChronicle(state, 'Bí ẩn cổ điện', `Chìa đồng gỉ hé ra hoa văn của một tông môn đã mất, gợi dấu vết cổ điện quanh ${cityName}.`);
    return { rewards: { daoInsights: insight, exp }, messageVi: `Gỉ sét tróc ra, răng chìa khắc ấn văn một tòa cổ điện đã mất (+${insight} Ngộ Đạo, +${exp} Tu Vi).` };
  },
  hidden_method(state) {
    const c = ensureCultivationState(state);
    const m = ensureCultivationMethodsState(state);
    const tier = Number(c.realmTier) || 0;
    const code = SLIP_METHOD_CODES.find((k) => {
      const def = findCultivationMethod(k);
      return def && !m.learned[def.code] && (def.minRealmTier ?? 0) <= tier;
    });
    if (code) {
      const res = learnCultivationMethod(state, code, 'Ngọc giản sứt góc');
      if (res?.learned) return { rewards: { methodCode: code }, messageVi: `Thần thức chạm vào ngọc giản, một bộ tâm pháp chảy vào thức hải: ${res.method.nameVi}!` };
    }
    const exp = addExp(state, 40);
    const insight = addInsight(state, 2);
    return { rewards: { exp, daoInsights: insight }, messageVi: `Tâm pháp trong ngọc giản ngươi đã thông, đối chiếu lại vẫn ngộ thêm (+${exp} Tu Vi, +${insight} Ngộ Đạo).` };
  },
  lost_recipe(state) {
    const c = ensureCultivationState(state);
    const al = ensureAlchemyState(state);
    const tier = Number(c.realmTier) || 0;
    const recipe = getPillRecipes()
      .filter((r) => (r.minRealmTier ?? 0) <= tier && !isPillRecipeKnown(state, r))
      .sort((a, b) => a.id - b.id)[0];
    if (recipe) {
      al.learnedRecipeIds.push(recipe.id);
      logChronicle(state, `Đan phương thất lạc: ${recipe.nameVi}`, `Dưới lớp khói ám là nét chữ của một đan sư, ghi trọn ${recipe.nameVi}.`);
      return { rewards: { recipeId: recipe.id }, messageVi: `Khói ám tan đi, lộ nguyên một đan phương: ${recipe.nameVi}. Đã mở trên Lò Luyện Đan.` };
    }
    const exp = addExp(state, 30);
    addBagItem(state, cityNow(state), RARE_HERB_ITEM_ID, 1);
    return { rewards: { exp, itemId: RARE_HERB_ITEM_ID, qty: 1 }, messageVi: `Đan phương trong cuộn giấy ngươi đều đã biết, nhưng kẹp giữa trang có một cây ${findItem(RARE_HERB_ITEM_ID)?.nameVi ?? 'linh thảo'} khô (+${exp} Tu Vi).` };
  },
  curse_trap(state) {
    const heartDemon = addHeartDemon(state, 12);
    const qi = addQi(state, 18);
    logChronicle(state, 'Oán hương trong lư cũ', 'Tro trong lư bùng lên một luồng oán khí bám vào tâm cảnh. Nên tĩnh tọa, uống Thanh Tâm Đan hoặc linh trà để gột rửa.');
    return { rewards: { heartDemon, qi }, messageVi: `Oán khí phong trong lư xộc lên (+${heartDemon} Tâm Ma)! Tàn hương còn sót chút linh khí (+${qi} linh khí). Hãy gột tâm bằng Thanh Tâm Đan hoặc tĩnh tọa.` };
  },
  npc_recognition(state) {
    const hero = pickHero(state);
    if (!hero) {
      const exp = addExp(state, 15);
      return { rewards: { exp }, messageVi: `Lệnh bài không còn ai nhận, chỉ để lại chút cảm ngộ (+${exp} Tu Vi).` };
    }
    const affinity = adjustBond(state, hero.id, 'affinity', 10);
    const favor = adjustBond(state, hero.id, 'favors', 8);
    logChronicle(state, `Tín vật của ${hero.nameVi}`, `Lệnh bài trúc mang ấn ký cũ của sư môn ${hero.nameVi}; người nhận ra tín vật, nhắc chuyện xưa về dòng truyền thừa đã tản mát.`);
    return { rewards: { npcId: hero.id, affinity, favor }, messageVi: `Vết son trên lệnh bài là ấn ký sư môn của ${hero.nameVi}. Người cảm kích nhận lại tín vật (+${affinity} Hảo Cảm, +${favor} Ân Tình).` };
  },
  counterfeit(state) {
    const exp = addExp(state, 6);
    payLiquid(state, 12, 'CURIO.SCRAP', 'Bán vụn hạt thủy tinh nhuộm màu', 'trade');
    return { rewards: { exp, liquid: 12 }, messageVi: `Hạt châu chỉ là thủy tinh nhuộm màu! Bài học nhìn hàng (+${exp} Tu Vi), bán vụn được 12 linh thạch.` };
  },
  spirit_remnant(state) {
    const c = ensureCultivationState(state);
    let rewards;
    let gainVi;
    if ((Number(c.realmTier) || 0) >= 3) {
      addBagItem(state, cityNow(state), REMNANT_CORE_ITEM_ID, 1);
      rewards = { itemId: REMNANT_CORE_ITEM_ID, qty: 1 };
      gainVi = `nhận 1 ${findItem(REMNANT_CORE_ITEM_ID)?.nameVi ?? 'tinh hạch'}`;
    } else {
      const exp = addExp(state, 65);
      const qi = addQi(state, 18);
      const insight = addInsight(state, 1);
      rewards = { exp, qi, daoInsights: insight };
      gainVi = `+${exp} Tu Vi, +${qi} linh khí, +${insight} Ngộ Đạo`;
    }
    if (state.player && typeof state.player === 'object') state.player.fame = clamp((Number(state.player.fame) || 0) + 4, 0, FAME_CAP);
    logChronicle(state, 'Tàn hồn trong xương tro', `Đêm ấy tro tàn tản ra, một tàn hồn cổ tu thì thầm lời trăn trối rồi tan vào gió ${findCity(cityNow(state))?.nameVi ?? ''}.`);
    pushCurioRumor(state, 'Tiếng gõ trong đêm', 'Người trong thành kể đêm qua nghe tiếng gõ xương và một tiếng thở dài rất cổ.');
    return { rewards, messageVi: `Tàn hồn cổ tu trong xương tro trao lại chút đạo hạnh cuối cùng (${gainVi}).` };
  },
};

function pushHistory(state, entry) {
  const store = ensureCurioState(state);
  pushBounded(store.history, { dayIndex: dayNow(state), cityId: cityNow(state), ...entry }, MAX_HISTORY);
}

function fail(code, message, itemId) {
  return { ok: false, code, itemId, message, rewards: {} };
}

/**
 * Reveal one curio from the current city bag. `method`: 'auto' (appraisal first, then Qi), 'appraise', or 'qi'.
 * Checks all rules before consuming. The secret outcome applies once per curio kind; later copies give a small echo.
 */
export function revealCurio(state, itemId, { method = 'auto', appraisalLevel = null } = {}) {
  const id = toId(itemId);
  if (!isCurioItem(id)) return fail('curio.unknown', 'Vật này không phải vật lạ.', id);
  const def = CURIO_DEFS[id];
  const item = findItem(id);
  const cityId = cityNow(state);
  if (bagQty(state, cityId, id) < 1) return fail('curio.missing', `Hành trang tại thành này không có ${item.nameVi}.`, id);
  const c = ensureCultivationState(state);
  const rule = def.revealRule;
  if ((Number(c.realmTier) || 0) < rule.minRealmTier) return fail('curio.realm_low', `Cảnh giới còn thấp, chưa chịu nổi khí tức trong ${item.nameVi}.`, id);
  const level = Number.isFinite(Number(appraisalLevel)) && appraisalLevel !== null ? Number(appraisalLevel) : appraisalLevelOf(state);
  const qi = Math.max(0, Number(c.spiritQi) || 0);
  const canAppraise = level >= rule.appraisalLv;
  const canQi = qi >= rule.qiCost;
  let path = null;
  if (method === 'appraise') path = canAppraise ? 'appraise' : null;
  else if (method === 'qi') path = canQi ? 'qi' : null;
  else path = canAppraise ? 'appraise' : canQi ? 'qi' : null;
  if (!path) {
    return fail('curio.cannot_reveal', `Chưa đủ sức khai mở ${item.nameVi}: cần Thẩm định cấp ${rule.appraisalLv} hoặc ${rule.qiCost} linh khí (hiện có ${Math.trunc(qi)}).`, id);
  }

  takeBagItem(state, cityId, id, 1);
  if (path === 'qi') c.spiritQi = qi - rule.qiCost;
  const store = ensureCurioState(state);
  const key = keyOf(id);
  const firstTime = !store.revealedKeys.includes(key);
  let outcome;
  if (firstTime) {
    outcome = OUTCOMES[def.secretKind](state, def);
    pushBounded(store.revealedKeys, key, MAX_REVEALED_KEYS);
  } else {
    const exp = addExp(state, 8);
    outcome = { rewards: { exp }, messageVi: `${item.nameVi} này cùng loại với món ngươi từng khai mở, chỉ còn dư âm nhạt (+${exp} Tu Vi).` };
  }
  const pathVi = path === 'appraise' ? 'Thẩm định' : (rule.cleanse ? `Vận ${rule.qiCost} linh khí gột bụi` : `Vận ${rule.qiCost} linh khí dò xét`);
  logChronicle(state, `Khai mở vật lạ: ${def.revealedTitleVi}`, `${pathVi} ${item.nameVi}. ${outcome.messageVi}`, cityId);
  pushHistory(state, { kind: 'reveal', itemId: id, secretKind: def.secretKind, repeat: !firstTime });
  return {
    ok: true,
    itemId: id,
    revealedTitleVi: def.revealedTitleVi,
    secretKind: def.secretKind,
    method: path,
    repeat: !firstTime,
    message: `${pathVi}: ${outcome.messageVi}`,
    rewards: outcome.rewards,
    daysAdvanced: 0,
  };
}

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic auction payout inside `auctionValueRange` for the given state snapshot. */
export function curioAuctionPayout(state, itemId) {
  const id = toId(itemId);
  const def = CURIO_DEFS[id];
  if (!def) return 0;
  const [lo, hi] = def.auctionValueRange;
  const seed = Math.trunc(Number(state?.meta?.seed) || 0);
  const count = Math.trunc(Number(state?.curios?.auctionCount) || 0);
  const h = hashString(`curio_auc:${seed}:${dayNow(state)}:${id}:${count}`);
  return lo + (h % (hi - lo + 1));
}

/** Sell one curio as-is (still sealed). Pays through the ledger; never reveals or records the secret. */
export function auctionUnappraisedCurio(state, itemId) {
  const id = toId(itemId);
  if (!isCurioItem(id)) return fail('curio.unknown', 'Vật này không phải vật lạ.', id);
  const item = findItem(id);
  const cityId = cityNow(state);
  if (bagQty(state, cityId, id) < 1) return fail('curio.missing', `Hành trang tại thành này không có ${item.nameVi}.`, id);
  const payout = curioAuctionPayout(state, id);
  takeBagItem(state, cityId, id, 1);
  payLiquid(state, payout, 'CURIO.AUCTION', `Đấu giá nguyên trạng ${item.nameVi}`, 'trade');
  const store = ensureCurioState(state);
  store.auctionCount += 1;
  pushHistory(state, { kind: 'auction', itemId: id, payout });
  return {
    ok: true,
    itemId: id,
    payout,
    message: `Đem ${item.nameVi} ra đấu giá nguyên trạng, có người trả ${payout} linh thạch.`,
    rewards: { liquid: payout },
    daysAdvanced: 0,
  };
}

function parseCommand(commandId) {
  const [verb, action, raw, methodRaw] = String(commandId ?? '').split(':');
  return { verb, action, itemId: toId(raw), method: ['appraise', 'qi'].includes(methodRaw) ? methodRaw : 'auto' };
}

/** `curio:reveal:<itemId>[:<auto|appraise|qi>]` and `curio:auction:<itemId>`. Returns `{ ok, message, ... }`. */
export function executeCurioCommand(state, commandId, options = {}) {
  const { verb, action, itemId, method } = parseCommand(commandId);
  if (verb !== 'curio') return fail('curio.invalid', 'Lệnh vật lạ không hợp lệ.', itemId);
  if (action === 'reveal') return revealCurio(state, itemId, { method, appraisalLevel: options.appraisalLevel ?? null });
  if (action === 'auction') return auctionUnappraisedCurio(state, itemId);
  return fail('curio.invalid', 'Lệnh vật lạ không hợp lệ.', itemId);
}

export function previewCurioCommand(state, commandId) {
  const { action, itemId } = parseCommand(commandId);
  const view = getCurioFacadeView(state, itemId);
  if (!view) return 'Lệnh vật lạ không hợp lệ.';
  if (action === 'reveal') return `Khai mở ${view.nameVi}: ${view.revealHintVi} Tiêu hao 1 món trong hành trang.`;
  if (action === 'auction') return `Bán nguyên trạng ${view.nameVi}, chưa biết bên trong có gì. ${view.auctionHintVi}`;
  return 'Lệnh vật lạ không hợp lệ.';
}

/** Throws a domain error for engine callers that need failures as exceptions. */
export function requireCurioOk(result) {
  if (!result?.ok) throw new SimError(result?.code || 'curio.invalid', result?.message || 'Lệnh vật lạ không thành.');
  return result;
}
