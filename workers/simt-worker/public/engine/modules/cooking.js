/** Cooking skill: turning bag ingredients into dishes. Nobody starts with it; plain rice is learned by trial,
 * then slow daily practice opens harder dishes. Previews and rendering never touch state or randomness.
 */
import { createRng } from '../core/rng.js';
import { SimError } from '../core/state.js';
import { COOKING_COST, COOKING_LEVEL_VI, COOKING_LEVEL_XP, COOKING_XP, DISHES, cookingLevel, findDish } from './cooking-data.js';
import { findItem } from './economy-data.js';
import { MAX_STACK, addQty, cityItemQty, effectHint, mealBuffText, resolveQty, sink } from './economy/shared.js';

const TEA_IDS = new Set([61, 62]);

export function cookingChance(level, dish) {
  return Math.max(0, Math.min(100, 55 + 20 * (level - dish.level)));
}

/** Experience and the amount still needed for the next level; `nextXp` is null at the top. */
export function cookingProgress(state) {
  const xp = Number(state?.player?.cooking?.xp) || 0;
  const level = cookingLevel(state);
  return { xp, level, nameVi: COOKING_LEVEL_VI[level], nextXp: COOKING_LEVEL_XP[level] ?? null };
}

function cookingLabel(state) {
  const { xp, level, nameVi, nextXp } = cookingProgress(state);
  return nextXp === null ? `${nameVi} (tối đa)` : `${nameVi} · ${xp}/${nextXp} kinh nghiệm tới cấp ${level + 1}`;
}

function today(state) {
  return Number(state?.clock?.dayIndex ?? 0);
}

/** Batches that still teach something today. */
function xpBatchesLeft(state) {
  const cooking = state?.player?.cooking;
  const used = cooking && Number(cooking.xpDay) === today(state) ? Number(cooking.xpBatches) || 0 : 0;
  return Math.max(0, COOKING_XP.batchesPerDay - used);
}

function cityIdOf(state) {
  return state.player?.currentCityId ?? 1;
}

function verbVi(dish) {
  return TEA_IDS.has(dish.itemId) ? 'Pha' : 'Nấu';
}

function levelText(dish) {
  return dish.level === 0 ? 'Tự tập được' : `Cấp ${dish.level} · ${COOKING_LEVEL_VI[dish.level]}`;
}

function costText(quantity = 1) {
  return `${COOKING_COST.fuel * quantity} linh thạch · ${COOKING_COST.stamina * quantity} thể lực`;
}

/** Validates a command without changing anything; throws SimError with a plain reason. */
function planCook(state, commandId, quantity) {
  const [, rawId] = String(commandId ?? '').split(':');
  const dish = findDish(rawId);
  const item = dish ? findItem(dish.itemId) : null;
  if (!dish || !item) throw new SimError('cooking.no_dish', 'Không có món này.');
  const qty = resolveQty(quantity, 1);
  if (qty > COOKING_COST.maxBatch) throw new SimError('cooking.bad_quantity', `Mỗi lần nấu tối đa ${COOKING_COST.maxBatch} mẻ.`);
  const level = cookingLevel(state);
  if (level < dish.level) {
    throw new SimError('cooking.level_low', level === 0
      ? `Ngươi chưa biết nấu. Hãy tập nấu ${findItem(57)?.nameVi ?? 'cơm'} trước.`
      : `${item.nameVi} cần tay nghề cấp ${dish.level} (${COOKING_LEVEL_VI[dish.level]}).`);
  }
  const cityId = cityIdOf(state);
  for (const part of dish.ingredients) {
    const need = part.qty * qty;
    const have = cityItemQty(state, cityId, part.itemId);
    if (have < need) throw new SimError('cooking.ingredients', `Thiếu ${findItem(part.itemId)?.nameVi ?? 'nguyên liệu'}: có ${have}, cần ${need}.`);
  }
  const fuel = COOKING_COST.fuel * qty;
  const stamina = COOKING_COST.stamina * qty;
  if ((state.ledger?.liquid ?? 0) < fuel) throw new SimError('cooking.cash_low', `Cần ${fuel} linh thạch mua củi lửa.`);
  if ((state.player?.stamina ?? 0) < stamina) throw new SimError('cooking.stamina_low', `Cần ${stamina} thể lực để đứng bếp.`);
  if (cityItemQty(state, cityId, dish.itemId) + qty > MAX_STACK) throw new SimError('bag.full', 'Túi thành đã chất đầy món này.');
  return { dish, item, qty, level, cityId, fuel, stamina, chance: cookingChance(level, dish) };
}

export function previewCookingCommand(state, commandId, quantity) {
  const plan = planCook(state, commandId, quantity);
  const left = xpBatchesLeft(state);
  const practice = left > 0 ? `Hôm nay còn ${left} mẻ luyện tay.` : 'Hôm nay luyện tay đã đủ, nấu thêm không học được gì.';
  return `${verbVi(plan.dish)} ${plan.qty} mẻ ${plan.item.nameVi}: tốn ${costText(plan.qty)}, mỗi mẻ thành ${plan.chance}%. Hỏng thì mất nguyên liệu và củi. ${practice}`;
}

export function executeCookingCommand(state, commandId, quantity) {
  const plan = planCook(state, commandId, quantity);
  const { dish, item, qty, cityId } = plan;
  const rng = createRng((state.rngState ?? 1) >>> 0 || 1);
  const rolls = Array.from({ length: qty }, () => rng.nextInt(1, 100));

  sink(state, plan.fuel, 'COOKING.FUEL', `Củi lửa ${verbVi(dish).toLowerCase()} ${item.nameVi}`);
  state.rngState = rng.getSeed();
  state.player.stamina = (state.player.stamina ?? 0) - plan.stamina;
  for (const part of dish.ingredients) addQty(state, cityId, part.itemId, -part.qty * qty);

  const before = plan.level;
  const prev = state.player.cooking ?? {};
  const day = today(state);
  const cooking = { xp: Number(prev.xp) || 0, xpDay: day, xpBatches: Number(prev.xpDay) === day ? Number(prev.xpBatches) || 0 : 0 };
  let made = 0;
  let burnt = 0;
  let raw = 0;
  for (const roll of rolls) {
    const isDone = roll <= plan.chance;
    if (isDone) made += 1;
    else if (roll % 2 === 0) burnt += 1;
    else raw += 1;
    if (cooking.xpBatches < COOKING_XP.batchesPerDay) {
      cooking.xp += isDone ? COOKING_XP.success : COOKING_XP.failure;
      cooking.xpBatches += 1;
    }
  }
  state.player.cooking = cooking;
  if (made > 0) addQty(state, cityId, dish.itemId, made);

  const isTea = TEA_IDS.has(dish.itemId);
  const parts = [made > 0 ? `${verbVi(dish)} được ${made} phần ${item.nameVi}.` : `${verbVi(dish)} ${item.nameVi} không thành.`];
  if (burnt > 0) parts.push(`${burnt} mẻ ${isTea ? 'nước sôi quá, trà đắng chát' : 'lửa to, cháy khét'}.`);
  if (raw > 0) parts.push(`${raw} mẻ ${isTea ? 'nước chưa tới, trà nhạt thếch' : 'lửa nhỏ, còn sống'}.`);
  if (burnt + raw > 0) parts.push('Nguyên liệu và củi đã mất.');
  const level = cookingLevel(state);
  if (level > before) parts.push(`Tay nghề nấu nướng lên ${COOKING_LEVEL_VI[level]}!`);
  if (cooking.xpBatches >= COOKING_XP.batchesPerDay) parts.push('Hôm nay luyện tay đã đủ, nấu thêm không học được gì.');
  return { message: parts.join(' '), made, failed: burnt + raw, level, daysAdvanced: 0 };
}

function dishRow(state, dish, level) {
  const item = findItem(dish.itemId);
  const cityId = cityIdOf(state);
  const stock = dish.ingredients.map((part) => ({
    nameVi: findItem(part.itemId)?.nameVi ?? `#${part.itemId}`,
    have: cityItemQty(state, cityId, part.itemId),
    need: part.qty,
  }));
  const isOpen = level >= dish.level;
  const isReady = isOpen
    && stock.every((p) => p.have >= p.need)
    && (state.ledger?.liquid ?? 0) >= COOKING_COST.fuel
    && (state.player?.stamina ?? 0) >= COOKING_COST.stamina;
  const chance = cookingChance(level, dish);
  return {
    key: `dish:${dish.itemId}`,
    cells: [
      item.nameVi,
      stock.map((p) => `${p.nameVi} ${p.have}/${p.need}`).join(', '),
      isOpen ? `Thành ${chance}%` : 'Chưa đủ tay nghề',
      levelText(dish),
    ],
    commands: isReady
      ? [{ id: `cook:${dish.itemId}`, label: verbVi(dish), kind: 'Primary', requiresQuantity: true, hasPreview: true, cost: costText(1) }]
      : [],
    title: item.nameVi,
    details: [
      { label: 'Công hiệu', value: effectHint(item) },
      ...(dish.buff ? [{ label: 'Dư vị', value: mealBuffText(dish.buff) }] : []),
      { label: 'Cần tay nghề', value: levelText(dish) },
      { label: 'Mô tả', value: item.descVi },
    ],
    icon: item.code,
    iconHint: item.category,
    rarityHint: item.rarity,
    flag: isReady ? { text: `${verbVi(dish)} được`, tone: 'good' } : null,
    tags: ['cook'],
    isMuted: !isReady,
    isMore: !isOpen,
    order: isReady ? 0 : isOpen ? 1 : 2,
  };
}

export function renderCookingSection(state) {
  const { level } = cookingProgress(state);
  const left = xpBatchesLeft(state);
  const skillRow = {
    key: 'skill:cooking',
    cells: ['Nấu Nướng', cookingLabel(state), left > 0 ? `Hôm nay còn ${left} mẻ luyện tay` : 'Hôm nay luyện tay đã đủ', costText(1)],
    commands: [],
    title: 'Tay nghề nấu nướng',
    details: [
      { label: 'Tiến độ', value: cookingLabel(state) },
      { label: 'Rèn luyện', value: `Mỗi ngày chỉ ${COOKING_XP.batchesPerDay} mẻ đầu dạy được: thành +${COOKING_XP.success}, hỏng +${COOKING_XP.failure} kinh nghiệm.` },
      { label: 'Mỗi mẻ', value: `${costText(1)}, không tốn ngày.` },
    ],
    tags: ['cook'],
    isMuted: false,
    isMore: false,
  };
  const rows = DISHES.map((dish) => dishRow(state, dish, level)).sort((a, b) => a.order - b.order);
  return {
    heading: 'Nấu Nướng',
    columns: ['Món', 'Nguyên liệu', 'Thành công', 'Tay nghề'],
    rows: [skillRow, ...rows],
    moreLabel: 'Món cần tay nghề cao hơn',
    viewMode: 'DefaultTable',
  };
}
