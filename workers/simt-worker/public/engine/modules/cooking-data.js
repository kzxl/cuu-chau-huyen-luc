/** Cooking tables: dishes, skill levels, and lasting meal effects. Pure data and read-only helpers, no imports. */

/** Experience needed to reach level 1, 2, 3, and 4. Level 0 means the player cannot cook yet. */
export const COOKING_LEVEL_XP = Object.freeze([12, 60, 180, 400]);
export const COOKING_LEVEL_VI = Object.freeze(['Chưa biết nấu', 'Nhập môn', 'Thuần thục', 'Tinh thông', 'Đại thành']);
/** Only the first batches of a day teach anything, so the skill takes months of practice. */
export const COOKING_XP = Object.freeze({ success: 2, failure: 1, batchesPerDay: 3 });
export const COOKING_COST = Object.freeze({ fuel: 2, stamina: 3, maxBatch: 5 });

/** `level` is the skill needed; at level 0 a novice can only try plain rice. `buff` multipliers scale future gains. */
export const DISHES = Object.freeze([
  { itemId: 57, level: 0, ingredients: [{ itemId: 1, qty: 1 }] },
  { itemId: 58, level: 1, ingredients: [{ itemId: 1, qty: 1 }, { itemId: 5, qty: 1 }], buff: { nameVi: 'Dược khí ấm bụng', days: 3, toxicity: 0.8 } },
  { itemId: 59, level: 1, ingredients: [{ itemId: 56, qty: 1 }, { itemId: 4, qty: 1 }], buff: { nameVi: 'No bụng chắc dạ', days: 3, fatigue: 0.85 } },
  { itemId: 61, level: 1, ingredients: [{ itemId: 2, qty: 1 }], buff: { nameVi: 'Trà hương tĩnh thần', days: 2, demon: 0.8 } },
  { itemId: 60, level: 2, ingredients: [{ itemId: 1, qty: 2 }, { itemId: 29, qty: 1 }], buff: { nameVi: 'Lương khô đường dài', days: 5, fatigue: 0.75 } },
  { itemId: 62, level: 3, ingredients: [{ itemId: 22, qty: 1 }], buff: { nameVi: 'Tâm lặng như hồ', days: 4, demon: 0.7 } },
  { itemId: 63, level: 3, ingredients: [{ itemId: 33, qty: 1 }, { itemId: 56, qty: 1 }], buff: { nameVi: 'Ngọc lộ dưỡng thân', days: 5, fatigue: 0.9, toxicity: 0.7 } },
]);

export function findDish(itemId) {
  return DISHES.find((dish) => dish.itemId === Number(itemId)) ?? null;
}

/** The lasting effect of the last meal, or null once it has worn off. `state.player.meal` is `{ dishId, untilDay }`. */
export function activeMeal(state) {
  const meal = state?.player?.meal;
  const buff = findDish(meal?.dishId)?.buff;
  const daysLeft = Number(meal?.untilDay) - Number(state?.clock?.dayIndex ?? 0);
  return buff && daysLeft > 0 ? { ...buff, dishId: Number(meal.dishId), daysLeft } : null;
}

/** Multiplier for a future gain of `fatigue`, `toxicity`, or `demon`; 1 when no meal applies. */
export function mealMultiplier(state, key) {
  return activeMeal(state)?.[key] ?? 1;
}

/** Skill level from experience. `state.player.cooking` is `{ xp, xpDay, xpBatches }` and exists only after the first try. */
export function cookingLevel(state) {
  const xp = Number(state?.player?.cooking?.xp) || 0;
  return COOKING_LEVEL_XP.filter((needed) => xp >= needed).length;
}
