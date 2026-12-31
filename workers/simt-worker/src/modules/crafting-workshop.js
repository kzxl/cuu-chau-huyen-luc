/**
 * Forging & Talisman Workshop (Xưởng Luyện Khí & Đài Chế Phù), Salvage (Dung Luyện),
 * Artifact Affixes (Khí Văn + Tẩy Luyện pity), and Natal Artifact Spirit (Bản Mệnh Khí Linh).
 * Pure ES2022 (Web runtime). Deterministic hash32 for all 0-day rolls (never mutates rngState).
 */
import { treasureStat } from './treasures.js';
import { formatInt } from '@kzxl/zerojs/text';
import { chargeLiquid } from '../core/ledger.js';
import { createRng } from '../core/rng.js';
import { SimError, ensureCultivationState, syncSubStage } from '../core/state.js';
import { clampFinite as clamp, logChronicle } from '../core/state-utils.js';
import { CULTIVATION_TIERS } from '../core/world-data.js';
import { isPillRecipe, isRecipeKnown } from './alchemy-furnace.js';
import { ensureArtifactState } from './artifact-abode-wards.js';
import { buildCultivationMethodsView } from './cultivation-methods.js';
import { ITEMS, RECIPES, findItem } from './economy-data.js';
import { EQUIP_SLOTS } from './equipment.js';
import { computeThunderTemperedBonus } from './flame-tribulation.js';
import { awardGuildXp, getGuildRank } from './guilds.js';
import { computeHeavenlyBoardBonuses } from './heavenly-board.js';
import { hash32 } from './skills/catalog.js';

const REALM_NAMES = ['Phàm Nhân', 'Luyện Khí', 'Trúc Cơ', 'Kim Đan', 'Nguyên Anh', 'Hóa Thần'];
const TALISMAN_OUTPUT_IDS = new Set([17, 28, 39, 40, 41, 42, 43, 44]);
const SALVAGE_CATEGORIES = new Set(['weapon', 'armor', 'talisman', 'ring', 'belt', 'treasure']);

export const FORGE_TIERS = Object.freeze([
  { tier: 0, code: 'iron_furnace', nameVi: 'Thiết Lô', upgradeCost: 0, minRealmTier: 0, masterworkBonus: 0, feeDiscountPct: 0, descVi: 'Lò rèn sắt thường, đủ nung phôi khí và giáp sơ cấp.' },
  { tier: 1, code: 'dark_iron_furnace', nameVi: 'Huyền Thiết Dung Lô', upgradeCost: 180, minRealmTier: 0, masterworkBonus: 8, feeDiscountPct: 10, descVi: 'Dung lô huyền thiết giữ nhiệt đều, dễ ra khí vật tinh luyện.' },
  { tier: 2, code: 'earth_fire_furnace', nameVi: 'Địa Hỏa Thần Lô', upgradeCost: 420, minRealmTier: 2, masterworkBonus: 16, feeDiscountPct: 20, descVi: 'Dẫn địa hỏa tôi thép, tăng mạnh xác suất tuyệt phẩm và Khí Tinh Hoa.' },
  { tier: 3, code: 'heaven_work_furnace', nameVi: 'Thiên Công Bảo Đỉnh', upgradeCost: 880, minRealmTier: 3, masterworkBonus: 24, feeDiscountPct: 28, descVi: 'Thần đỉnh cổ truyền, lò lửa bất diệt hỗ trợ Khí Văn thượng đẳng.' },
]);

export const FORGE_RANKS = Object.freeze([
  { rank: 1, nameVi: 'Khí Đồ', minXp: 0, masterworkBonus: 0, affixWeightBonus: 0 },
  { rank: 2, nameVi: 'Nhất Phẩm Khí Sư', minXp: 40, masterworkBonus: 6, affixWeightBonus: 6 },
  { rank: 3, nameVi: 'Nhị Phẩm Khí Sư', minXp: 120, masterworkBonus: 12, affixWeightBonus: 12 },
  { rank: 4, nameVi: 'Tam Phẩm Khí Tông', minXp: 260, masterworkBonus: 18, affixWeightBonus: 18 },
  { rank: 5, nameVi: 'Thần Tượng', minXp: 480, masterworkBonus: 24, affixWeightBonus: 24 },
]);

export const TALISMAN_DESK_TIERS = Object.freeze([
  { tier: 0, code: 'wood_desk', nameVi: 'Mộc Án Phù Bút', upgradeCost: 0, minRealmTier: 0, masterworkBonus: 0, feeDiscountPct: 0, descVi: 'Án gỗ bút lông cơ bản, vẽ phù hộ thân nhập môn.' },
  { tier: 1, code: 'bamboo_cinnabar', nameVi: 'Thanh Trúc Chu Sa Đài', upgradeCost: 160, minRealmTier: 0, masterworkBonus: 8, feeDiscountPct: 10, descVi: 'Phù đài thanh trúc pha chu sa, nét bút tụ linh hơn.' },
  { tier: 2, code: 'mysterious_brush', nameVi: 'Thái Huyền Linh Bút Đài', upgradeCost: 380, minRealmTier: 1, masterworkBonus: 16, feeDiscountPct: 20, descVi: 'Linh bút ngưng trận ý, phù ấn chế ra dễ thành tuyệt phẩm.' },
  { tier: 3, code: 'heavenly_jade_seal', nameVi: 'Thiên Cơ Ngọc Triện Đài', upgradeCost: 820, minRealmTier: 3, masterworkBonus: 24, feeDiscountPct: 28, descVi: 'Ngọc triện khắc ấn thiên đạo, tiết kiệm linh mực và nâng sản lượng.' },
]);

export const TALISMAN_RANKS = Object.freeze([
  { rank: 1, nameVi: 'Phù Đồ', minXp: 0, masterworkBonus: 0 },
  { rank: 2, nameVi: 'Nhất Phẩm Phù Sư', minXp: 40, masterworkBonus: 6 },
  { rank: 3, nameVi: 'Nhị Phẩm Phù Sư', minXp: 120, masterworkBonus: 12 },
  { rank: 4, nameVi: 'Tam Phẩm Phù Tông', minXp: 260, masterworkBonus: 18 },
  { rank: 5, nameVi: 'Thiên Sư', minXp: 480, masterworkBonus: 24 },
]);

export const SALVAGE_ESSENCE_BY_RARITY = Object.freeze({
  common: 3,
  uncommon: 6,
  rare: 12,
  epic: 22,
  legendary: 35,
});

export const WORKSHOP_CAPS = Object.freeze({
  affixCombatBonus: 55,
  spiritCombatBonus: 18,
  totalCombatBonus: 105,
  carryBonus: 35,
  maxQiBonus: 35,
  daoHeartBonus: 18,
  delveBonusPct: 25,
  fatigueReductionPct: 18,
  expBonusPct: 15,
});

export const ARTIFACT_AFFIX_POOL = Object.freeze([
  // Khuyết (Flaw / Trade-off)
  { id: 'flaw_blood_edge', tier: 'flaw', tierVi: 'Khuyết', nameVi: 'Thị Huyết', summaryVi: '+8 lực, +4% mệt', bonuses: { combat: 8, fatigueRed: -4 } },
  { id: 'flaw_qi_leak', tier: 'flaw', tierVi: 'Khuyết', nameVi: 'Lậu Khí', summaryVi: '+6 lực, -6 khí tối đa', bonuses: { combat: 6, maxQi: -6 } },
  { id: 'flaw_dull_vein', tier: 'flaw', tierVi: 'Khuyết', nameVi: 'Khí Mạch Trệ', summaryVi: '-3 lực', bonuses: { combat: -3 } },
  { id: 'flaw_heavy_core', tier: 'flaw', tierVi: 'Khuyết', nameVi: 'Trọng Phách', summaryVi: '+5 lực, -4 sức mang', bonuses: { combat: 5, carry: -4 } },
  { id: 'flaw_shaken_heart', tier: 'flaw', tierVi: 'Khuyết', nameVi: 'Tâm Bất An', summaryVi: '-3 Đạo Tâm', bonuses: { daoHeart: -3 } },
  // Phàm (Mortal)
  { id: 'mortal_keen', tier: 'mortal', tierVi: 'Phàm', nameVi: 'Sắc Bén', summaryVi: '+2 chiến lực', bonuses: { combat: 2 } },
  { id: 'mortal_space', tier: 'mortal', tierVi: 'Phàm', nameVi: 'Dung Nạp', summaryVi: '+3 sức mang', bonuses: { carry: 3 } },
  { id: 'mortal_vessel', tier: 'mortal', tierVi: 'Phàm', nameVi: 'Tụ Khí', summaryVi: '+3 khí tối đa', bonuses: { maxQi: 3 } },
  { id: 'mortal_steady', tier: 'mortal', tierVi: 'Phàm', nameVi: 'Ổn Tâm', summaryVi: '+2 Đạo Tâm', bonuses: { daoHeart: 2 } },
  { id: 'mortal_seeker', tier: 'mortal', tierVi: 'Phàm', nameVi: 'Tầm Linh', summaryVi: '+3% bí cảnh', bonuses: { delvePct: 3 } },
  // Linh (Spirit)
  { id: 'spirit_cleaver', tier: 'spirit', tierVi: 'Linh', nameVi: 'Phá Giáp', summaryVi: '+5 chiến lực', bonuses: { combat: 5 } },
  { id: 'spirit_void_fold', tier: 'spirit', tierVi: 'Linh', nameVi: 'Hư Không Văn', summaryVi: '+6 sức mang', bonuses: { carry: 6 } },
  { id: 'spirit_spirit_pool', tier: 'spirit', tierVi: 'Linh', nameVi: 'Tụ Nguyên', summaryVi: '+6 khí tối đa', bonuses: { maxQi: 6 } },
  { id: 'spirit_iron_will', tier: 'spirit', tierVi: 'Linh', nameVi: 'Kiên Định', summaryVi: '+4 Đạo Tâm', bonuses: { daoHeart: 4 } },
  { id: 'spirit_relic_eye', tier: 'spirit', tierVi: 'Linh', nameVi: 'Trảm Yêu', summaryVi: '+6% bí cảnh', bonuses: { delvePct: 6 } },
  { id: 'spirit_feather', tier: 'spirit', tierVi: 'Linh', nameVi: 'Khinh Thân', summaryVi: '-4% mệt', bonuses: { fatigueRed: 4 } },
  // Cực Phẩm (Supreme)
  { id: 'supreme_immortal_edge', tier: 'supreme', tierVi: 'Cực Phẩm', nameVi: 'Tru Tiên Phong', summaryVi: '+9 chiến lực', bonuses: { combat: 9 } },
  { id: 'supreme_cosmos_pocket', tier: 'supreme', tierVi: 'Cực Phẩm', nameVi: 'Nạp Tu Di', summaryVi: '+10 sức mang', bonuses: { carry: 10 } },
  { id: 'supreme_origin_core', tier: 'supreme', tierVi: 'Cực Phẩm', nameVi: 'Đạo Nguyên Hạch', summaryVi: '+10 khí tối đa', bonuses: { maxQi: 10 } },
  { id: 'supreme_dao_guard', tier: 'supreme', tierVi: 'Cực Phẩm', nameVi: 'Hộ Đạo Ấn', summaryVi: '+7 Đạo Tâm', bonuses: { daoHeart: 7 } },
  { id: 'supreme_realm_breaker', tier: 'supreme', tierVi: 'Cực Phẩm', nameVi: 'Phá Cấm Văn', summaryVi: '+10% bí cảnh', bonuses: { delvePct: 10 } },
  { id: 'supreme_cloud_step', tier: 'supreme', tierVi: 'Cực Phẩm', nameVi: 'Đạp Vân', summaryVi: '-7% mệt', bonuses: { fatigueRed: 7 } },
  { id: 'supreme_enlighten', tier: 'supreme', tierVi: 'Cực Phẩm', nameVi: 'Ngộ Đạo Khí', summaryVi: '+5% tốc tu', bonuses: { expPct: 5 } },
]);

const AFFIX_BY_ID = new Map(ARTIFACT_AFFIX_POOL.map((a) => [a.id, a]));
const AFFIXES_BY_TIER = Object.freeze({
  flaw: ARTIFACT_AFFIX_POOL.filter((a) => a.tier === 'flaw'),
  mortal: ARTIFACT_AFFIX_POOL.filter((a) => a.tier === 'mortal'),
  spirit: ARTIFACT_AFFIX_POOL.filter((a) => a.tier === 'spirit'),
  supreme: ARTIFACT_AFFIX_POOL.filter((a) => a.tier === 'supreme'),
});
const VALID_ELEMENTS = new Set(['kim', 'mộc', 'thủy', 'hỏa', 'thổ', 'lôi']);
let _slotMap = null;
function slotMap() {
  return (_slotMap ??= new Map(EQUIP_SLOTS.map((s) => [s.key, s])));
}

export function findArtifactAffix(id) {
  return AFFIX_BY_ID.get(String(id ?? '').trim()) ?? null;
}

export function isTalismanRecipe(recipe) {
  if (!recipe) return false;
  return recipe.category === 'talisman' || TALISMAN_OUTPUT_IDS.has(recipe.outputItemId);
}

export function isWorkshopRecipe(recipe) {
  return Boolean(recipe && !isPillRecipe(recipe));
}

export function studyWorkshopRecipe(state, recipeId) {
  const id = Math.trunc(Number(recipeId));
  const recipe = RECIPES.find((r) => r.id === id && isWorkshopRecipe(r));
  if (!recipe) throw new SimError('workshop.recipe', 'Không tìm thấy đồ phổ/phù phương này.');
  const tier = Math.max(0, Math.trunc(Number(state.cultivation?.realmTier) || 0));
  if (tier < (recipe.minRealmTier ?? 0)) {
    throw new SimError('workshop.realm_locked', `Cần cảnh giới ${REALM_NAMES[recipe.minRealmTier] ?? `Bậc ${recipe.minRealmTier}`} để lĩnh ngộ ${recipe.nameVi}.`);
  }
  const ws = ensureWorkshopState(state);
  if (isRecipeKnown(state, recipe)) throw new SimError('workshop.already_known', `Đã lĩnh ngộ ${recipe.nameVi} rồi.`);
  const c = ensureCultivationState(state);
  const qiCost = 8 + (recipe.minRealmTier ?? 0) * 4;
  const fee = Math.max(20, Math.round(recipe.fee * 1.4));
  if ((c.spiritQi ?? 0) >= qiCost) c.spiritQi -= qiCost;
  else chargeLiquid(state, fee, 'WORKSHOP.STUDY', `Tham ngộ ${recipe.nameVi}`, 'economy');
  ws.learnedRecipeIds.push(recipe.id);
  const isTal = isTalismanRecipe(recipe);
  if (isTal) {
    ws.deskXp += 10 + (recipe.minRealmTier ?? 0) * 5;
    awardGuildXp(state, 'formation_guild', 14);
  } else {
    ws.forgeXp += 10 + (recipe.minRealmTier ?? 0) * 5;
    awardGuildXp(state, 'forger_guild', 14);
  }
  logChronicle(state, `Lĩnh ngộ ${recipe.nameVi}`, `Đã hiểu ${recipe.nameVi}, từ nay có thể ${isTal ? 'chế phù tại Phù Đài' : 'luyện khí tại Lò Rèn'}.`);
  return { ok: true, recipeId: recipe.id, message: `Lĩnh ngộ ${recipe.nameVi} thành công.`, daysAdvanced: 1 };
}

export function maxAffixesForGrade(grade) {
  if (grade >= 4) return 3;
  if (grade >= 2) return 2;
  if (grade >= 1) return 1;
  return 0;
}

function cityIdNow(state) {
  return Number(state.player?.currentCityId ?? 1);
}

function bagQty(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  return Math.max(0, Math.trunc(Number(bag[itemId] ?? bag[String(itemId)] ?? 0)));
}

function addBagQty(state, cityId, itemId, delta) {
  if (!state.bag || typeof state.bag !== 'object') state.bag = {};
  if (!state.bag[cityId] || typeof state.bag[cityId] !== 'object') state.bag[cityId] = {};
  const next = bagQty(state, cityId, itemId) + delta;
  if (next < 0) throw new SimError('bag.insufficient', 'Hành trang không đủ nguyên liệu.');
  delete state.bag[cityId][itemId];
  delete state.bag[cityId][String(itemId)];
  if (next > 0) state.bag[cityId][itemId] = next;
}

export function ensureWorkshopState(state) {
  if (!state.player || typeof state.player !== 'object') state.player = {};
  const raw = state.player.workshop;
  if (!raw || typeof raw !== 'object') {
    state.player.workshop = {
      forgeTier: 0,
      forgeXp: 0,
      deskTier: 0,
      deskXp: 0,
      artifactEssence: 0,
      totalForged: 0,
      totalTalismans: 0,
      learnedRecipeIds: [],
      masterworkCount: 0,
      slotAffixes: {},
      reforgeCounts: {},
      natalSpiritLevel: 0,
      natalSpiritXp: 0,
      natalSpiritElement: null,
    };
  }
  const ws = state.player.workshop;
  const needsLearningUpgrade = !Array.isArray(ws.learnedRecipeIds);
  ws.forgeTier = clamp(Math.trunc(Number(ws.forgeTier) || 0), 0, FORGE_TIERS.length - 1);
  ws.forgeXp = Math.max(0, Math.trunc(Number(ws.forgeXp) || 0));
  ws.deskTier = clamp(Math.trunc(Number(ws.deskTier) || 0), 0, TALISMAN_DESK_TIERS.length - 1);
  ws.deskXp = Math.max(0, Math.trunc(Number(ws.deskXp) || 0));
  ws.artifactEssence = Math.max(0, Math.trunc(Number(ws.artifactEssence) || 0));
  ws.totalForged = Math.max(0, Math.trunc(Number(ws.totalForged) || 0));
  ws.totalTalismans = Math.max(0, Math.trunc(Number(ws.totalTalismans) || 0));
  if (needsLearningUpgrade) {
    ws.learnedRecipeIds = (ws.totalForged + ws.totalTalismans > 0)
      ? RECIPES.filter((recipe) => isWorkshopRecipe(recipe) && (recipe.minRealmTier ?? 0) <= Math.max(0, Math.trunc(Number(state.cultivation?.realmTier) || 0))).map((recipe) => recipe.id)
      : [];
  } else {
    ws.learnedRecipeIds = [...new Set(ws.learnedRecipeIds.map((id) => Math.trunc(Number(id))).filter((id) => id > 0))];
  }
  ws.masterworkCount = Math.max(0, Math.trunc(Number(ws.masterworkCount) || 0));
  if (!ws.slotAffixes || typeof ws.slotAffixes !== 'object') ws.slotAffixes = {};
  for (const key of Object.keys(ws.slotAffixes)) {
    if (!slotMap().has(key) || !Array.isArray(ws.slotAffixes[key])) {
      delete ws.slotAffixes[key];
      continue;
    }
    const arr = ws.slotAffixes[key];
    if (arr.length > 3 || arr.some((id) => !AFFIX_BY_ID.has(id))) {
      ws.slotAffixes[key] = arr.filter((id) => AFFIX_BY_ID.has(id)).slice(0, 3);
    }
  }
  if (!ws.reforgeCounts || typeof ws.reforgeCounts !== 'object') ws.reforgeCounts = {};
  ws.natalSpiritLevel = clamp(Math.trunc(Number(ws.natalSpiritLevel) || 0), 0, 5);
  ws.natalSpiritXp = Math.max(0, Math.trunc(Number(ws.natalSpiritXp) || 0));
  if (!VALID_ELEMENTS.has(ws.natalSpiritElement)) ws.natalSpiritElement = null;
  return ws;
}

export function addWorkshopEssence(state, amount) {
  const ws = ensureWorkshopState(state);
  const gain = Math.max(0, Math.trunc(Number(amount) || 0));
  ws.artifactEssence += gain;
  return gain;
}

export function getForgeRank(state) {
  const ws = ensureWorkshopState(state);
  let cur = FORGE_RANKS[0];
  for (const r of FORGE_RANKS) {
    if (ws.forgeXp >= r.minXp) cur = r;
  }
  const next = FORGE_RANKS.find((r) => r.rank === cur.rank + 1) ?? null;
  return { ...cur, xp: ws.forgeXp, nextMinXp: next?.minXp ?? null };
}

export function getTalismanRank(state) {
  const ws = ensureWorkshopState(state);
  let cur = TALISMAN_RANKS[0];
  for (const r of TALISMAN_RANKS) {
    if (ws.deskXp >= r.minXp) cur = r;
  }
  const next = TALISMAN_RANKS.find((r) => r.rank === cur.rank + 1) ?? null;
  return { ...cur, xp: ws.deskXp, nextMinXp: next?.minXp ?? null };
}

function primaryMethodElement(state) {
  try {
    const primary = buildCultivationMethodsView(state).primary;
    const raw = String(primary?.elementVi ?? '').trim().toLowerCase();
    return VALID_ELEMENTS.has(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function computeWorkshopArtifactBonuses(state) {
  const ws = ensureWorkshopState(state);
  const artifacts = ensureArtifactState(state);
  const eq = state.player?.equipment ?? {};

  let affixCombat = 0;
  let carry = 0;
  let maxQi = 0;
  let daoHeart = 0;
  let delvePct = 0;
  let fatigueRed = 0;
  let expPct = 0;
  const activeLabels = [];

  for (const slot of EQUIP_SLOTS) {
    if (eq[slot.key] == null) continue;
    const list = ws.slotAffixes[slot.key] ?? [];
    for (const id of list) {
      const a = AFFIX_BY_ID.get(id);
      if (!a) continue;
      const b = a.bonuses;
      affixCombat += b.combat ?? 0;
      carry += b.carry ?? 0;
      maxQi += b.maxQi ?? 0;
      daoHeart += b.daoHeart ?? 0;
      delvePct += b.delvePct ?? 0;
      fatigueRed += b.fatigueRed ?? 0;
      expPct += b.expPct ?? 0;
    }
  }

  let spiritCombat = 0;
  let spiritResonance = false;
  const natalEquipped = artifacts.natalSlot != null && eq[artifacts.natalSlot] != null;
  if (natalEquipped && ws.natalSpiritLevel > 0) {
    spiritCombat = ws.natalSpiritLevel * 3;
    const pElem = primaryMethodElement(state);
    if (pElem && ws.natalSpiritElement === pElem) {
      spiritResonance = true;
      spiritCombat += 3;
      daoHeart += 3;
      activeLabels.push(`Khí Tâm Hợp Nhất (${pElem})`);
    }
  }

  // Thunder-tempered slots (artifact mini-tribulation). Read-only for saves that never touched flame tribulation.
  const thunderCombat = state.player?.flameTrib ? (computeThunderTemperedBonus(state).combatBonus || 0) : 0;
  if (thunderCombat > 0) activeLabels.push(`Lôi kiếp tôi luyện (+${thunderCombat})`);

  affixCombat = clamp(affixCombat, 0, WORKSHOP_CAPS.affixCombatBonus);
  spiritCombat = clamp(spiritCombat, 0, WORKSHOP_CAPS.spiritCombatBonus);
  const combatBonus = clamp(affixCombat + spiritCombat + thunderCombat, 0, WORKSHOP_CAPS.totalCombatBonus);
  const carryBonus = clamp(carry, 0, WORKSHOP_CAPS.carryBonus);
  const maxQiBonus = clamp(maxQi, 0, WORKSHOP_CAPS.maxQiBonus);
  const daoHeartBonus = clamp(daoHeart, 0, WORKSHOP_CAPS.daoHeartBonus);
  const delveBonusPct = clamp(delvePct, 0, WORKSHOP_CAPS.delveBonusPct);
  const fatigueReductionPct = clamp(fatigueRed, 0, WORKSHOP_CAPS.fatigueReductionPct);
  const expBonusPct = clamp(expPct, 0, WORKSHOP_CAPS.expBonusPct);

  return {
    affixCombatBonus: affixCombat,
    spiritCombatBonus: spiritCombat,
    thunderTemperedBonus: thunderCombat,
    spiritResonance,
    combatBonus,
    carryBonus,
    maxQiBonus,
    daoHeartBonus,
    delveBonusPct,
    fatigueReductionPct,
    expBonusPct,
    activeLabels,
  };
}

export function syncWorkshopCachedBonuses(state) {
  const bonuses = computeWorkshopArtifactBonuses(state);
  const c = ensureCultivationState(state);
  c.workshopQiBonus = bonuses.maxQiBonus;
  return bonuses;
}

export function upgradeForge(state) {
  const ws = ensureWorkshopState(state);
  const next = FORGE_TIERS[ws.forgeTier + 1];
  if (!next) throw new SimError('workshop.max_forge', 'Lò Rèn đã đạt đỉnh Thiên Công Bảo Đỉnh.');
  const tier = Math.max(0, Math.trunc(Number(state.cultivation?.realmTier) || 0));
  if (tier < next.minRealmTier) {
    throw new SimError('workshop.forge_realm', `Cần cảnh giới ${REALM_NAMES[next.minRealmTier] ?? `Bậc ${next.minRealmTier}`} để ngự ${next.nameVi}.`);
  }
  chargeLiquid(state, next.upgradeCost, 'WORKSHOP.FORGE', `Nâng cấp ${next.nameVi}`, 'economy');
  ws.forgeTier = next.tier;
  awardGuildXp(state, 'forger_guild', 20);
  logChronicle(state, `Nâng Lò Rèn: ${next.nameVi}`, `Lò rèn thăng lên ${next.nameVi} (+${next.masterworkBonus}% tuyệt phẩm, -${next.feeDiscountPct}% phí).`);
  return { ok: true, forgeTier: next.tier, message: `Đã nâng cấp lên ${next.nameVi}!`, daysAdvanced: 1 };
}

export function upgradeDesk(state) {
  const ws = ensureWorkshopState(state);
  const next = TALISMAN_DESK_TIERS[ws.deskTier + 1];
  if (!next) throw new SimError('workshop.max_desk', 'Phù Đài đã đạt đỉnh Thiên Cơ Ngọc Triện Đài.');
  const tier = Math.max(0, Math.trunc(Number(state.cultivation?.realmTier) || 0));
  if (tier < next.minRealmTier) {
    throw new SimError('workshop.desk_realm', `Cần cảnh giới ${REALM_NAMES[next.minRealmTier] ?? `Bậc ${next.minRealmTier}`} để lập ${next.nameVi}.`);
  }
  chargeLiquid(state, next.upgradeCost, 'WORKSHOP.DESK', `Nâng cấp ${next.nameVi}`, 'economy');
  ws.deskTier = next.tier;
  awardGuildXp(state, 'formation_guild', 20);
  logChronicle(state, `Nâng Phù Đài: ${next.nameVi}`, `Phù đài thăng lên ${next.nameVi} (+${next.masterworkBonus}% tuyệt phẩm, -${next.feeDiscountPct}% phí).`);
  return { ok: true, deskTier: next.tier, message: `Đã nâng cấp lên ${next.nameVi}!`, daysAdvanced: 1 };
}

export function computeWorkshopCraftOdds(state, recipe, mode = 'steady') {
  const ws = ensureWorkshopState(state);
  const isTal = isTalismanRecipe(recipe);
  const station = isTal ? (TALISMAN_DESK_TIERS[ws.deskTier] ?? TALISMAN_DESK_TIERS[0]) : (FORGE_TIERS[ws.forgeTier] ?? FORGE_TIERS[0]);
  const rank = isTal ? getTalismanRank(state) : getForgeRank(state);
  const c = ensureCultivationState(state);
  const isPath = isTal ? c.daoPath === 'talisman' : c.daoPath === 'forging';
  const gRank = getGuildRank(state, 'forger_guild');
  const pillRoomLv = state.abode?.founded ? Math.max(0, Math.trunc(state.abode.facilities?.pillRoom || 0)) : 0;
  const board = computeHeavenlyBoardBonuses(state);
  const pElem = primaryMethodElement(state);
  const methodResBonus = (isTal && (pElem === 'lôi' || pElem === 'mộc')) || (!isTal && (pElem === 'hỏa' || pElem === 'kim')) ? 8 : 0;
  const intStat = Number(state.player?.attributes?.int ?? 50);
  const intBonus = Math.max(0, Math.min(14, Math.round((intStat - 45) * 0.25)));

  const isInfuse = mode === 'infuse';
  const qiCost = isInfuse ? (6 + (recipe.minRealmTier ?? 0) * 4) : 0;
  const fatigueDelta = isInfuse ? 4 : 1;
  const masterworkPct = clamp(
    12 + station.masterworkBonus + rank.masterworkBonus + intBonus + methodResBonus
      + (isInfuse ? 22 : 0) + (isPath ? 12 : 0) + gRank * 6 + pillRoomLv * 6 + (board.craftMasterworkPct || 0)
      + treasureStat(state, 'masterworkPct'),
    5,
    92
  );

  let feeMult = 1 - station.feeDiscountPct / 100;
  if (isPath) feeMult *= 0.75;
  if (gRank > 0) feeMult *= Math.max(0.65, 1 - gRank * 0.05);
  if (pillRoomLv > 0) feeMult *= Math.max(0.7, 1 - pillRoomLv * 0.06);
  if (board.craftFeeDiscountPct > 0) feeMult *= Math.max(0.7, 1 - board.craftFeeDiscountPct / 100);
  const fee = Math.max(1, Math.round(recipe.fee * feeMult));

  return { isTal, isInfuse, station, rank, masterworkPct, qiCost, fatigueDelta, fee, methodResBonus };
}

export function craftWorkshopRecipe(state, recipeId, mode = 'steady') {
  const id = Math.trunc(Number(recipeId));
  const recipe = RECIPES.find((r) => r.id === id && isWorkshopRecipe(r));
  if (!recipe) throw new SimError('workshop.recipe', 'Không tìm thấy đồ phổ/phù phương này.');
  ensureWorkshopState(state);
  if (!isRecipeKnown(state, recipe)) throw new SimError('recipe.unknown', `${recipe.nameVi} chưa được học; hãy lĩnh ngộ tại Bách Nghệ.`);
  const cleanMode = mode === 'infuse' ? 'infuse' : 'steady';
  const tier = Math.max(0, Math.trunc(Number(state.cultivation?.realmTier) || 0));
  if (tier < (recipe.minRealmTier ?? 0)) {
    throw new SimError('workshop.realm_locked', `Cần cảnh giới ${REALM_NAMES[recipe.minRealmTier] ?? `Bậc ${recipe.minRealmTier}`} mới luyện được ${recipe.nameVi}.`);
  }
  const cityId = cityIdNow(state);
  for (const part of recipe.ingredients) {
    const have = bagQty(state, cityId, part.itemId);
    if (have < part.qty) {
      throw new SimError('workshop.ingredients', `Thiếu ${part.qty - have} ${findItem(part.itemId)?.nameVi || 'nguyên liệu'}.`);
    }
  }
  const odds = computeWorkshopCraftOdds(state, recipe, cleanMode);
  const c = ensureCultivationState(state);
  if (odds.qiCost > 0 && (c.spiritQi ?? 0) < odds.qiCost) {
    throw new SimError('workshop.qi', `Dung tinh cần ${odds.qiCost} linh khí (hiện có ${c.spiritQi ?? 0}).`);
  }
  chargeLiquid(state, odds.fee, 'WORKSHOP.CRAFT', `Luyện ${recipe.nameVi}`, 'economy');
  for (const part of recipe.ingredients) addBagQty(state, cityId, part.itemId, -part.qty);
  if (odds.qiCost > 0) c.spiritQi = Math.max(0, (c.spiritQi ?? 0) - odds.qiCost);
  state.player.fatigue = clamp((state.player.fatigue ?? 0) + odds.fatigueDelta, 0, 100);

  const rng = createRng((state.rngState ?? 1) >>> 0 || 1);
  const roll = rng.nextInt(1, 100);
  state.rngState = rng.getSeed();
  const isMasterwork = roll <= odds.masterworkPct;

  const ws = ensureWorkshopState(state);
  const talPathBonus = odds.isTal && c.daoPath === 'talisman' ? 1 : 0;
  const qty = recipe.outputQty + talPathBonus + (isMasterwork ? 1 : 0);
  const essenceGain = isMasterwork ? (3 + (recipe.minRealmTier ?? 0) * 1) : (odds.isInfuse ? 2 : 0);
  if (essenceGain > 0) ws.artifactEssence += essenceGain;

  addBagQty(state, cityId, recipe.outputItemId, qty);
  if (odds.isTal) {
    ws.totalTalismans += qty;
    ws.deskXp += (isMasterwork ? 20 : 12) + (recipe.minRealmTier ?? 0) * 6;
  } else {
    ws.totalForged += qty;
    ws.forgeXp += (isMasterwork ? 20 : 12) + (recipe.minRealmTier ?? 0) * 6;
  }
  if (isMasterwork) ws.masterworkCount += 1;

  const expGain = (odds.isInfuse ? 12 : 6) + (recipe.minRealmTier ?? 0) * 8;
  c.cultivationExp = clamp((c.cultivationExp ?? 0) + expGain, 0, 2500);
  if (odds.isInfuse && state.player?.attributes) {
    state.player.attributes.int = Math.min(150, (state.player.attributes.int ?? 50) + 1);
  }
  syncSubStage(state, CULTIVATION_TIERS);
  const gXp = awardGuildXp(state, 'forger_guild', 16 + (recipe.minRealmTier ?? 0) * 8)
    + (odds.isTal ? awardGuildXp(state, 'formation_guild', 10 + (recipe.minRealmTier ?? 0) * 4) : 0);

  const output = findItem(recipe.outputItemId);
  const tags = [
    isMasterwork ? 'Tuyệt Phẩm (+1)' : '',
    essenceGain > 0 ? `+${essenceGain} Khí Tinh Hoa` : '',
    `+${expGain} Tu Vi`,
    odds.isInfuse ? '+1 Trí' : '',
    gXp ? `+${gXp} cống hiến` : '',
  ].filter(Boolean).join(', ');
  return {
    ok: true,
    isMasterwork,
    quantity: qty,
    essenceGain,
    message: `${odds.isTal ? 'Chế phù' : 'Rèn khí'} xong ${qty} ${output?.nameVi || 'thành phẩm'} (${tags}).`,
    daysAdvanced: 1,
  };
}

/** Salvage excess crafted gear/talismans into non-tradable Khí Tinh Hoa ONLY (zero liquid linh thạch). */
export function salvageItemToEssence(state, itemId) {
  const item = findItem(Number(itemId));
  if (!item || (!SALVAGE_CATEGORIES.has(item.category) && item.id !== 44)) {
    throw new SimError('workshop.salvage_invalid', 'Món này không thể dung luyện lấy Khí Tinh Hoa.');
  }
  const cityId = cityIdNow(state);
  if (bagQty(state, cityId, item.id) < 1) {
    throw new SimError('bag.insufficient', `Trong túi không có ${item.nameVi} để dung luyện.`);
  }
  addBagQty(state, cityId, item.id, -1);
  const gain = SALVAGE_ESSENCE_BY_RARITY[item.rarity] ?? 6;
  const ws = ensureWorkshopState(state);
  ws.artifactEssence += gain;
  if (item.category === 'talisman' || item.id === 44) ws.deskXp += 4;
  else ws.forgeXp += 4;
  return {
    ok: true,
    essenceGain: gain,
    message: `Dung luyện 1 ${item.nameVi} thu +${gain} Khí Tinh Hoa (tích trữ: ${ws.artifactEssence}).`,
    daysAdvanced: 0,
  };
}

function rollArtifactAffix(state, slotKey, slotIdx, grade, forgeRank, { attempt = 0, existingIds = [], forbidFlaw = false } = {}) {
  const bonus = Math.min(24, forgeRank.affixWeightBonus || 0) + Math.max(0, grade - 1) * 6;
  let flawW = Math.max(4, 28 - bonus);
  let mortalW = Math.max(15, 38 - Math.floor(bonus * 0.5));
  let spiritW = 24 + Math.floor(bonus * 0.7);
  let supremeW = 10 + Math.floor(bonus * 0.8);
  if (forbidFlaw) {
    spiritW += Math.ceil(flawW * 0.6);
    mortalW += Math.floor(flawW * 0.4);
    flawW = 0;
  }
  const total = flawW + mortalW + spiritW + supremeW;
  const baseKey = `art_affix:${state?.meta?.seed ?? 1}:${slotKey}:${slotIdx}:${attempt}`;
  const roll = hash32(`${baseKey}:tier`) % total;
  let tier = 'supreme';
  if (roll < flawW) tier = 'flaw';
  else if (roll < flawW + mortalW) tier = 'mortal';
  else if (roll < flawW + mortalW + spiritW) tier = 'spirit';
  // Flaw-purify pity: a purified slot can never land on a flaw tier, whatever the weights produce.
  if (forbidFlaw && tier === 'flaw') tier = 'spirit';

  const existingSet = new Set(existingIds);
  const fullPool = AFFIXES_BY_TIER[tier];
  const available = fullPool.filter((a) => !existingSet.has(a.id));
  const pool = available.length > 0 ? available : fullPool;
  return pool[hash32(`${baseKey}:pick`) % pool.length];
}

export function imprintArtifactAffix(state, slotKey) {
  const slot = slotMap().get(String(slotKey ?? '').trim());
  if (!slot) throw new SimError('workshop.slot', 'Ô trang bị không hợp lệ.');
  if (state.player?.equipment?.[slot.key] == null) {
    throw new SimError('workshop.not_equipped', `Ô ${slot.label} chưa trang bị pháp khí.`);
  }
  const artifacts = ensureArtifactState(state);
  const grade = artifacts.grades[slot.key] ?? 0;
  const cap = maxAffixesForGrade(grade);
  if (cap <= 0) {
    throw new SimError('workshop.grade_low', `Cần tế luyện ${slot.label} lên tối thiểu Hoàng Phẩm để khắc Khí Văn.`);
  }
  const ws = ensureWorkshopState(state);
  const list = (ws.slotAffixes[slot.key] ??= []);
  if (list.length >= cap) {
    throw new SimError('workshop.affix_full', `Ô ${slot.label} đã khắc đủ ${list.length}/${cap} dòng Khí Văn ở phẩm giai hiện tại.`);
  }
  const essenceCost = 10;
  const fee = 80;
  const qiCost = 8;
  const c = ensureCultivationState(state);
  if (ws.artifactEssence < essenceCost) {
    throw new SimError('workshop.essence_short', `Cần ${essenceCost} Khí Tinh Hoa (hiện có ${ws.artifactEssence}).`);
  }
  if ((c.spiritQi ?? 0) < qiCost) {
    throw new SimError('workshop.qi', `Cần ${qiCost} linh khí để khắc Khí Văn.`);
  }
  chargeLiquid(state, fee, 'WORKSHOP.IMPRINT', `Khắc Khí Văn ô ${slot.label}`, 'economy');
  ws.artifactEssence -= essenceCost;
  c.spiritQi -= qiCost;

  const picked = rollArtifactAffix(state, slot.key, list.length, grade, getForgeRank(state), {
    attempt: 0,
    existingIds: list,
  });
  list.push(picked.id);
  ws.slotAffixes[slot.key] = list;
  ws.forgeXp += 10;
  syncWorkshopCachedBonuses(state);
  return {
    ok: true,
    affix: picked,
    message: `Khắc thành công Khí Văn [${picked.tierVi}] ${picked.nameVi} (${picked.summaryVi}) lên ô ${slot.label}.`,
    daysAdvanced: 0,
  };
}

export function reforgeArtifactAffix(state, slotKey, affixIdxRaw) {
  const slot = slotMap().get(String(slotKey ?? '').trim());
  if (!slot) throw new SimError('workshop.slot', 'Ô trang bị không hợp lệ.');
  if (state.player?.equipment?.[slot.key] == null) {
    throw new SimError('workshop.not_equipped', `Ô ${slot.label} chưa trang bị pháp khí.`);
  }
  const ws = ensureWorkshopState(state);
  const list = ws.slotAffixes[slot.key] ?? [];
  const idx = Math.trunc(Number(affixIdxRaw));
  if (!Number.isInteger(idx) || idx < 0 || idx >= list.length) {
    throw new SimError('workshop.affix_idx', 'Vị trí dòng Khí Văn cần tẩy không hợp lệ.');
  }
  const current = AFFIX_BY_ID.get(list[idx]);
  if (!current) throw new SimError('workshop.affix_idx', 'Không tìm thấy dòng Khí Văn.');
  const essenceCost = 8;
  const fee = 60;
  if (ws.artifactEssence < essenceCost) {
    throw new SimError('workshop.essence_short', `Cần ${essenceCost} Khí Tinh Hoa để tẩy Khí Văn (hiện có ${ws.artifactEssence}).`);
  }
  chargeLiquid(state, fee, 'WORKSHOP.REFORGE', `Tẩy Khí Văn ô ${slot.label}`, 'economy');
  ws.artifactEssence -= essenceCost;
  const nextAttempt = (ws.reforgeCounts[slot.key] || 0) + 1;
  ws.reforgeCounts[slot.key] = nextAttempt;

  const artifacts = ensureArtifactState(state);
  const grade = artifacts.grades[slot.key] ?? 1;
  const otherIds = list.filter((_, i) => i !== idx);
  const forbidFlaw = current.tier === 'flaw';
  const picked = rollArtifactAffix(state, slot.key, idx, grade, getForgeRank(state), {
    attempt: nextAttempt,
    existingIds: otherIds,
    forbidFlaw,
  });
  list[idx] = picked.id;
  ws.slotAffixes[slot.key] = list;
  ws.forgeXp += 8;
  syncWorkshopCachedBonuses(state);
  const pityNote = forbidFlaw ? ' (Tẩy khuyết đảm bảo không ra Khuyết)' : '';
  return {
    ok: true,
    oldAffix: current,
    newAffix: picked,
    message: `Tẩy Khí Văn ${slot.label} #${idx + 1}: ${current.nameVi} → [${picked.tierVi}] ${picked.nameVi} (${picked.summaryVi})${pityNote}.`,
    daysAdvanced: 0,
  };
}

export function temperNatalSpirit(state, slotKey) {
  const slot = slotMap().get(String(slotKey ?? '').trim());
  if (!slot) throw new SimError('workshop.slot', 'Ô trang bị không hợp lệ.');
  const artifacts = ensureArtifactState(state);
  if (artifacts.natalSlot !== slot.key || state.player?.equipment?.[slot.key] == null) {
    throw new SimError('workshop.not_natal', `Ô ${slot.label} không phải Bản Mệnh Pháp Bảo đang trang bị.`);
  }
  const ws = ensureWorkshopState(state);
  if (ws.natalSpiritLevel >= 5) {
    throw new SimError('workshop.spirit_max', 'Bản Mệnh Khí Linh đã đạt cấp 5 viên mãn.');
  }
  const nextLv = ws.natalSpiritLevel + 1;
  const essenceCost = 12 + nextLv * 6;
  const fee = 120 * nextLv;
  const qiCost = 15 + nextLv * 5;
  const c = ensureCultivationState(state);
  if (ws.artifactEssence < essenceCost) {
    throw new SimError('workshop.essence_short', `Cần ${essenceCost} Khí Tinh Hoa (hiện có ${ws.artifactEssence}).`);
  }
  if ((c.spiritQi ?? 0) < qiCost) {
    throw new SimError('workshop.qi', `Cần ${qiCost} linh khí để ôn dưỡng Khí Linh.`);
  }
  chargeLiquid(state, fee, 'WORKSHOP.SPIRIT', `Ôn dưỡng Khí Linh cấp ${nextLv}`, 'economy');
  ws.artifactEssence -= essenceCost;
  c.spiritQi -= qiCost;
  ws.natalSpiritLevel = nextLv;
  ws.natalSpiritXp += 20;
  const pElem = primaryMethodElement(state);
  if (pElem) ws.natalSpiritElement = pElem;
  awardGuildXp(state, 'forger_guild', 18);
  syncWorkshopCachedBonuses(state);
  const resNote = pElem ? ` · Cộng hưởng Khí Tâm Hợp Nhất (${pElem}: +3 lực, +3 Đạo Tâm)` : '';
  logChronicle(state, `Ôn dưỡng Khí Linh cấp ${nextLv}`, `Bản mệnh ${slot.label} thăng Khí Linh cấp ${nextLv}${resNote}.`);
  return {
    ok: true,
    level: nextLv,
    message: `Ôn dưỡng Bản Mệnh Khí Linh đạt cấp ${nextLv}/5 (+${nextLv * 3} chiến lực)${resNote}.`,
    daysAdvanced: 1,
  };
}

export function previewWorkshopCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':');
  if (parts[0] !== 'workshop') return 'Lệnh xưởng chế tác không hợp lệ.';
  const [, action, arg1, arg2] = parts;
  const ws = ensureWorkshopState(state);
  if (action === 'upgrade_forge') {
    const next = FORGE_TIERS[ws.forgeTier + 1];
    return next ? `Nâng cấp ${next.nameVi}: ${formatInt(next.upgradeCost)} linh thạch, 1 ngày (+${next.masterworkBonus}% tuyệt phẩm, -${next.feeDiscountPct}% phí).` : 'Lò Rèn đã đạt bậc tối đa.';
  }
  if (action === 'upgrade_desk') {
    const next = TALISMAN_DESK_TIERS[ws.deskTier + 1];
    return next ? `Nâng cấp ${next.nameVi}: ${formatInt(next.upgradeCost)} linh thạch, 1 ngày (+${next.masterworkBonus}% tuyệt phẩm, -${next.feeDiscountPct}% phí).` : 'Phù Đài đã đạt bậc tối đa.';
  }
  if (action === 'study') {
    const recipe = RECIPES.find((r) => r.id === Number(arg1) && isWorkshopRecipe(r));
    if (!recipe) return 'Không tìm thấy đồ phổ/phù phương này.';
    if (isRecipeKnown(state, recipe)) return `${recipe.nameVi} đã được lĩnh ngộ.`;
    const qiCost = 8 + (recipe.minRealmTier ?? 0) * 4;
    const fee = Math.max(20, Math.round(recipe.fee * 1.4));
    return `Lĩnh ngộ ${recipe.nameVi}: tốn ${qiCost} linh khí (hoặc ${fee} linh thạch), 1 ngày.`;
  }
  if (action === 'craft') {
    const recipe = RECIPES.find((r) => r.id === Number(arg1) && isWorkshopRecipe(r));
    if (!recipe) return 'Không tìm thấy đồ phổ này.';
    if (!isRecipeKnown(state, recipe)) return `${recipe.nameVi} chưa được học; hãy lĩnh ngộ tại Bách Nghệ.`;
    const odds = computeWorkshopCraftOdds(state, recipe, arg2 || 'steady');
    const modeLabel = odds.isInfuse ? (odds.isTal ? 'Huyết Mặc' : 'Dung Tinh') : (odds.isTal ? 'Tĩnh Tâm' : 'Bách Luyện');
    return `${modeLabel} ${recipe.nameVi}: tuyệt phẩm ${odds.masterworkPct}%, phí ${odds.fee} linh thạch${odds.qiCost ? ` · ${odds.qiCost} linh khí` : ''}, 1 ngày.`;
  }
  if (action === 'salvage') {
    const item = findItem(Number(arg1));
    if (!item) return 'Không tìm thấy vật phẩm.';
    const gain = SALVAGE_ESSENCE_BY_RARITY[item.rarity] ?? 6;
    return `Dung luyện 1 ${item.nameVi} lấy +${gain} Khí Tinh Hoa (0 ngày, không hoàn linh thạch).`;
  }
  if (action === 'imprint') {
    const slot = slotMap().get(arg1);
    return slot ? `Khắc 1 dòng Khí Văn lên ô ${slot.label}: 10 Khí Tinh Hoa, 80 linh thạch, 8 linh khí (0 ngày).` : 'Ô trang bị không hợp lệ.';
  }
  if (action === 'reforge') {
    const slot = slotMap().get(arg1);
    return slot ? `Tẩy Khí Văn #${Number(arg2) + 1} trên ô ${slot.label}: 8 Khí Tinh Hoa, 60 linh thạch (0 ngày; nếu đang Khuyết thì chắc chắn xóa Khuyết).` : 'Ô trang bị không hợp lệ.';
  }
  if (action === 'temper_spirit') {
    const nextLv = ws.natalSpiritLevel + 1;
    if (nextLv > 5) return 'Khí Linh đã đạt cấp tối đa.';
    return `Ôn dưỡng Khí Linh cấp ${nextLv}/5: ${12 + nextLv * 6} Khí Tinh Hoa, ${120 * nextLv} linh thạch, ${15 + nextLv * 5} linh khí, 1 ngày (+3 chiến lực/cấp).`;
  }
  return 'Lệnh xưởng chế tác không hợp lệ.';
}

export function executeWorkshopCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':');
  if (parts[0] !== 'workshop') throw new SimError('workshop.command', 'Lệnh xưởng chế tác không hợp lệ.');
  const [, action, arg1, arg2] = parts;
  if (action === 'upgrade_forge') return upgradeForge(state);
  if (action === 'upgrade_desk') return upgradeDesk(state);
  if (action === 'study') return studyWorkshopRecipe(state, arg1);
  if (action === 'craft') return craftWorkshopRecipe(state, arg1, arg2 || 'steady');
  if (action === 'salvage') return salvageItemToEssence(state, arg1);
  if (action === 'imprint') return imprintArtifactAffix(state, arg1);
  if (action === 'reforge') return reforgeArtifactAffix(state, arg1, arg2);
  if (action === 'temper_spirit') return temperNatalSpirit(state, arg1);
  throw new SimError('workshop.command', 'Lệnh xưởng chế tác không hợp lệ.');
}

/** Replaces legacy flat crafting rows under exact heading 'Rèn Khí & Chế Phù'. */
export function renderWorkshopRecipesSection(state) {
  const ws = ensureWorkshopState(state);
  const forge = FORGE_TIERS[ws.forgeTier] ?? FORGE_TIERS[0];
  const nextForge = FORGE_TIERS[ws.forgeTier + 1] ?? null;
  const desk = TALISMAN_DESK_TIERS[ws.deskTier] ?? TALISMAN_DESK_TIERS[0];
  const nextDesk = TALISMAN_DESK_TIERS[ws.deskTier + 1] ?? null;
  const forgeRank = getForgeRank(state);
  const talRank = getTalismanRank(state);
  const cityId = cityIdNow(state);
  const tier = Math.max(0, Math.trunc(Number(state.cultivation?.realmTier) || 0));
  const qi = Math.max(0, Math.trunc(Number(state.cultivation?.spiritQi) || 0));

  const statusCmds = [];
  if (nextForge && tier >= nextForge.minRealmTier) {
    statusCmds.push({
      id: 'workshop:upgrade_forge',
      label: `Nâng ${nextForge.nameVi}`,
      kind: 'Secondary',
      requiresQuantity: false,
      hasPreview: true,
      cost: `${formatInt(nextForge.upgradeCost)} linh thạch`,
    });
  }
  if (nextDesk && tier >= nextDesk.minRealmTier) {
    statusCmds.push({
      id: 'workshop:upgrade_desk',
      label: `Nâng ${nextDesk.nameVi}`,
      kind: 'Secondary',
      requiresQuantity: false,
      hasPreview: true,
      cost: `${formatInt(nextDesk.upgradeCost)} linh thạch`,
    });
  }

  const rows = [{
    key: 'workshop:status',
    cells: [
      `${forge.nameVi} · ${desk.nameVi}`,
      `${forgeRank.nameVi} / ${talRank.nameVi}`,
      `Khí Tinh Hoa: ${ws.artifactEssence}`,
      `Tuyệt phẩm: ${ws.masterworkCount}`,
    ],
    commands: statusCmds,
    title: 'Xưởng Luyện Khí & Đài Chế Phù',
    details: [
      { label: 'Lò Rèn', value: `${forge.nameVi} — ${forge.descVi}` },
      { label: 'Phù Đài', value: `${desk.nameVi} — ${desk.descVi}` },
      { label: 'Khí Tinh Hoa', value: `${ws.artifactEssence} (dùng khắc & tẩy Khí Văn, ôn dưỡng Bản Mệnh Khí Linh).` },
    ],
    rarityHint: ws.forgeTier >= 3 || ws.deskTier >= 3 ? 'legendary' : ws.forgeTier >= 2 || ws.deskTier >= 2 ? 'epic' : 'rare',
    tags: ['craft'],
    isMuted: false,
    isMore: false,
  }];

  const recipeRows = RECIPES.filter((r) => isWorkshopRecipe(r) && tier >= (r.minRealmTier ?? 0)).map((recipe) => {
    const out = findItem(recipe.outputItemId);
    const stock = recipe.ingredients.map((part) => ({
      nameVi: findItem(part.itemId)?.nameVi || `#${part.itemId}`,
      need: part.qty,
      have: bagQty(state, cityId, part.itemId),
    }));
    const isReady = stock.every((p) => p.have >= p.need);
    const known = isRecipeKnown(state, recipe);
    const steady = computeWorkshopCraftOdds(state, recipe, 'steady');
    const infuse = computeWorkshopCraftOdds(state, recipe, 'infuse');
    const studyQiCost = 8 + (recipe.minRealmTier ?? 0) * 4;
    const commands = !known
      ? [{ id: `workshop:study:${recipe.id}`, label: 'Lĩnh ngộ đồ phổ', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${qi >= studyQiCost ? `${studyQiCost} khí` : `${Math.max(20, Math.round(recipe.fee * 1.4))} LT`} · 1 ngày` }]
      : isReady
      ? [
        { id: `workshop:craft:${recipe.id}:steady`, label: steady.isTal ? 'Tĩnh Tâm' : 'Bách Luyện', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${steady.fee} LT · 1 ngày` },
        ...(qi >= infuse.qiCost ? [{ id: `workshop:craft:${recipe.id}:infuse`, label: infuse.isTal ? 'Huyết Mặc' : 'Dung Tinh', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${infuse.qiCost} khí · +tuyệt phẩm` }] : []),
      ]
      : [];
    return {
      key: `recipe:${recipe.id}`,
      cells: [
        recipe.nameVi,
        stock.map((p) => `${p.nameVi} ${p.have}/${p.need}`).join(', '),
        `${out?.nameVi || '?'} ×${recipe.outputQty}`,
        !known ? 'Chưa học' : isReady ? `Tuyệt ${steady.masterworkPct}% · Phí ${steady.fee}` : `Phí lò ${steady.fee}`,
      ],
      commands,
      title: recipe.nameVi,
      details: [
        { label: 'Phân loại', value: steady.isTal ? 'Chế Phù (Phù Đài)' : 'Luyện Khí (Lò Rèn)' },
        { label: 'Cách luyện', value: recipe.descVi },
      ],
      iconHint: recipe.category,
      rarityHint: out?.rarity ?? 'common',
      flag: !known ? { text: 'Chưa học', tone: 'warn' } : isReady ? { text: 'Đủ nguyên liệu', tone: 'good' } : null,
      tags: ['craft'],
      isMuted: !known || !isReady,
      isMore: false,
      order: known && isReady ? 0 : 1,
    };
  }).sort((a, b) => a.order - b.order);

  const salvageRows = ITEMS
    .filter((it) => (SALVAGE_CATEGORIES.has(it.category) || it.id === 44) && bagQty(state, cityId, it.id) > 0)
    .map((it) => {
      const qty = bagQty(state, cityId, it.id);
      const gain = SALVAGE_ESSENCE_BY_RARITY[it.rarity] ?? 6;
      return {
        key: `salvage:${it.id}`,
        cells: [`Dung luyện · ${it.nameVi}`, `Đang có ×${qty}`, `+${gain} Khí Tinh Hoa`, '0 ngày'],
        commands: [{ id: `workshop:salvage:${it.id}`, label: 'Dung luyện', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `1 ${it.nameVi}` }],
        title: `Dung luyện ${it.nameVi}`,
        details: [{ label: 'Ghi chú', value: 'Nung chảy đồ thừa thành Khí Tinh Hoa (không hoàn linh thạch).' }],
        rarityHint: it.rarity,
        tags: ['craft'],
        isMuted: false,
        isMore: true,
      };
    });

  rows.push(...recipeRows, ...salvageRows);
  return {
    heading: 'Rèn Khí & Chế Phù',
    columns: ['Phương', 'Nguyên liệu', 'Thành phẩm', 'Điều kiện'],
    rows,
    moreLabel: 'Dung luyện đồ thừa lấy Khí Tinh Hoa',
    viewMode: 'DefaultTable',
  };
}

/** Affix imprinting, reforging (with flaw-purify pity), and Natal Spirit tempering. Hidden when empty. */
export function renderArtifactCraftSection(state) {
  const ws = ensureWorkshopState(state);
  const artifacts = ensureArtifactState(state);
  const eq = state.player?.equipment ?? {};
  const bonuses = computeWorkshopArtifactBonuses(state);
  const rows = [];

  for (const slot of EQUIP_SLOTS) {
    if (eq[slot.key] == null) continue;
    const grade = artifacts.grades[slot.key] ?? 0;
    const isNatal = artifacts.natalSlot === slot.key;
    const cap = maxAffixesForGrade(grade);
    if (cap <= 0 && !isNatal) continue;

    const item = findItem(eq[slot.key]);
    const list = ws.slotAffixes[slot.key] ?? [];
    const affixes = list.map((id, i) => ({ ...AFFIX_BY_ID.get(id), index: i })).filter((a) => a.id);
    const flawIdx = affixes.findIndex((a) => a.tier === 'flaw');
    const commands = [];
    if (list.length < cap) {
      commands.push({ id: `workshop:imprint:${slot.key}`, label: 'Khắc Khí Văn', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '10 Tinh Hoa · 80 LT' });
    }
    if (flawIdx >= 0) {
      commands.push({ id: `workshop:reforge:${slot.key}:${flawIdx}`, label: 'Tẩy khuyết', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '8 Tinh Hoa · 60 LT' });
    } else if (affixes.length > 0) {
      commands.push({ id: `workshop:reforge:${slot.key}:0`, label: 'Tẩy Khí Văn', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '8 Tinh Hoa · 60 LT' });
    }
    if (isNatal && ws.natalSpiritLevel < 5) {
      const nextLv = ws.natalSpiritLevel + 1;
      commands.push({ id: `workshop:temper_spirit:${slot.key}`, label: `Ôn dưỡng Khí Linh ${nextLv}`, kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${12 + nextLv * 6} Tinh Hoa` });
    }
    const affixText = affixes.length > 0
      ? affixes.map((a) => `[${a.tierVi}] ${a.nameVi}`).join(' · ')
      : 'Chưa khắc Khí Văn';
    rows.push({
      key: `art_craft:${slot.key}`,
      cells: [
        `${item?.nameVi ?? slot.label}${isNatal ? ' ★' : ''}`,
        `${list.length}/${cap} dòng`,
        affixText,
        isNatal ? `Khí Linh ${ws.natalSpiritLevel}/5${bonuses.spiritResonance ? ' (Hợp Nhất)' : ''}` : `Tinh Hoa: ${ws.artifactEssence}`,
      ],
      commands,
      title: `Khí Văn · ${item?.nameVi ?? slot.label}`,
      details: [
        ...affixes.map((a, idx) => ({ label: `Khí Văn #${idx + 1} [${a.tierVi}]`, value: `${a.nameVi} (${a.summaryVi})` })),
        ...(isNatal ? [{ label: 'Khí Linh', value: `Cấp ${ws.natalSpiritLevel}/5 (+${ws.natalSpiritLevel * 3} lực)${ws.natalSpiritElement ? ` · Hệ ${ws.natalSpiritElement}` : ''}` }] : []),
      ],
      rarityHint: grade >= 4 ? 'legendary' : grade >= 3 ? 'epic' : grade >= 1 ? 'rare' : 'uncommon',
      tags: ['craft'],
      isMuted: false,
    });
  }

  return {
    heading: `Khí Văn & Khí Linh Pháp Bảo (Tinh Hoa: ${ws.artifactEssence})`,
    columns: ['Pháp bảo', 'Khí Văn', 'Từ tố', 'Khí Linh'],
    rows,
    isHiddenWhenEmpty: true,
    viewMode: 'DefaultTable',
  };
}
