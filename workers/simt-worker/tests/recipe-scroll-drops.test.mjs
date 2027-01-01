import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { RECIPES } from '../src/modules/economy-data.js';
import { hash32 } from '../src/modules/skills/catalog.js';
import {
  ensureRecipeScrollMeta,
  heldRecipeScrollQty,
  rollRecipeScrollDrop,
} from '../src/modules/recipe-scrolls.js';
import { recipeScrollItemId } from '../src/modules/recipe-scroll-catalog.js';
import { executeWorldCommand } from '../src/modules/world/cultivation.js';

function fresh(seed = 71) {
  return SimEngine.createNew({ campaignId: `scroll_drop_${seed}`, name: 'Tester', scenarioCode: '184', seed }).state;
}

test('recipe scroll rolls use deterministic hash32 and leave rngState unchanged', () => {
  const state = fresh(202);
  const beforeRng = structuredClone(state.rngState);
  const beforeMeta = ensureRecipeScrollMeta(state).dryStreak;
  const result = rollRecipeScrollDrop(state, { source: 'wild', sourceKey: 'test:1', sourceTier: 0 });
  assert.equal(result.roll, hash32(`recipe_scroll_drop:${state.meta.seed}:wild:test:1:${beforeMeta}`) % 1000);
  assert.deepEqual(state.rngState, beforeRng);
});

test('dry streak increases on misses and empty pools, then resets after a drop', () => {
  const state = fresh(303);
  const meta = ensureRecipeScrollMeta(state);
  const empty = rollRecipeScrollDrop(state, { source: 'wild', sourceKey: 'empty', sourceTier: 0 });
  assert.equal(empty.dropped, false);
  assert.equal(meta.dryStreak, 1);

  const seed = Array.from({ length: 2000 }, (_, i) => i + 1)
    .find((n) => hash32(`recipe_scroll_drop:${n}:rift:guaranteed:1`) % 1000 < 950);
  state.meta.seed = seed;
  const drop = rollRecipeScrollDrop(state, {
    source: 'rift', sourceKey: 'guaranteed', sourceTier: 5, bonusPermille: 950,
  });
  assert.equal(drop.dropped, true);
  assert.equal(meta.dryStreak, 0);
});

test('empty eligible pool is safe and all world drops are tier 1 or higher', () => {
  const state = fresh(404);
  const empty = rollRecipeScrollDrop(state, { source: 'wild', sourceKey: 'tier_zero', sourceTier: 0, bonusPermille: 950 });
  assert.equal(empty.dropped, false);
  assert.equal(empty.recipeId, null);

  const seed = Array.from({ length: 2000 }, (_, i) => i + 1)
    .find((n) => hash32(`recipe_scroll_drop:${n}:rift:high_tier:0`) % 1000 < 950);
  state.meta.seed = seed;
  state.player.recipeScrollMeta.dryStreak = 0;
  const drop = rollRecipeScrollDrop(state, { source: 'rift', sourceKey: 'high_tier', sourceTier: 5, bonusPermille: 950 });
  assert.equal(drop.dropped, true);
  assert.ok(RECIPES.find((recipe) => recipe.id === drop.recipeId).minRealmTier >= 1);
});

test('teleport carries recipe scrolls from the old city bag', () => {
  const state = fresh(505);
  state.cultivation.realmTier = 1;
  state.cultivation.spiritQi = 100;
  state.ledger.liquid = 1000;
  const fromCityId = state.player.currentCityId;
  const toCityId = fromCityId === 15 ? 14 : 15;
  const scrollId = recipeScrollItemId(1);
  state.bag[fromCityId][scrollId] = 3;

  const result = executeWorldCommand(state, `mystic:teleport:${toCityId}`);

  assert.equal(state.player.currentCityId, toCityId);
  assert.equal(heldRecipeScrollQty(state, 1), 3);
  assert.equal(state.bag[fromCityId][scrollId] ?? 0, 0);
  assert.match(result.message, /Thần hành/);
});
