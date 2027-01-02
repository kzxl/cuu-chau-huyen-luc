import test from 'node:test';
import assert from 'node:assert/strict';
import { RECIPE_SCROLL_ITEMS, ensureRecipeScrollMeta, grantRecipeScroll, heldRecipeScrollQty, recipeScrollItemForRecipe, executeRecipeScrollCommand } from '../src/modules/recipe-scrolls.js';
import { ITEMS, RECIPES } from '../src/modules/economy-data.js';
import { recipeScrollItemId, recipeIdFromScrollItemId, isRecipeScrollItemId, carryRecipeScrolls } from '../src/modules/recipe-scroll-catalog.js';
import { SimEngine } from '../src/modules/engine.js';
import { studyPillRecipe } from '../src/modules/alchemy-furnace.js';
import { studyWorkshopRecipe, isWorkshopRecipe } from '../src/modules/crafting-workshop.js';
import { bagLoad } from '../src/modules/equipment.js';
import { moveLuggage } from '../src/modules/world/travel.js';
import { executeEconomyCommand, useBagConsumable } from '../src/modules/economy.js';

test('scroll catalog has 51 isolated IDs and leaves ITEMS unchanged', () => {
  assert.equal(RECIPE_SCROLL_ITEMS.length, 57);
  assert.equal(ITEMS.length, 140);
  assert.deepEqual(RECIPE_SCROLL_ITEMS.map(x => x.id), Array.from({length:57}, (_,i)=>1001+i));
  assert.equal(new Set(RECIPE_SCROLL_ITEMS.map(x=>x.id)).size, 57);
  assert.ok(RECIPE_SCROLL_ITEMS.every(x => !ITEMS.some(i => i.id === x.id)));
  assert.equal(recipeIdFromScrollItemId(recipeScrollItemId(1)), 1);
  assert.equal(isRecipeScrollItemId(1001), true);
});
function fresh(seed=71) { return SimEngine.createNew({campaignId:`scroll_${seed}`,name:'Tester',scenarioCode:'184',seed}); }
test('starter scroll is granted once to legacy saves', () => {
  const e=fresh(); const s=e.state;
  delete s.player.recipeScrollMeta;
  ensureRecipeScrollMeta(s); ensureRecipeScrollMeta(s);
  assert.equal(s.player.recipeScrollMeta.starterGranted, true);
  assert.equal(heldRecipeScrollQty(s,1),1);
});
test('study checks realm and scroll before mutation, then consumes one', () => {
  const e=fresh(); const s=e.state; const r=RECIPES.find(x=>x.id===3);
  s.cultivation.realmTier=r.minRealmTier; s.cultivation.spiritQi=100; s.ledger.liquid=9999;
  const cash=s.ledger.liquid, qi=s.cultivation.spiritQi;
  assert.throws(()=>studyPillRecipe(s,r.id), x=>x.code==='recipe.scroll_missing');
  assert.equal(s.ledger.liquid,cash); assert.equal(s.cultivation.spiritQi,qi);
  grantRecipeScroll(s,r.id,2); studyPillRecipe(s,r.id);
  assert.equal(heldRecipeScrollQty(s,r.id),1);
});
test('T0 master sells scroll and rejects higher tier', () => {
  const e=fresh(); const s=e.state; s.ledger.liquid=10000;
  const t0Other = RECIPES.find((r) => r.minRealmTier === 0 && r.id !== 1);
  assert.equal(executeRecipeScrollCommand(s,`recipe_scroll:buy:${t0Other.id}`).ok,true);
  const high=RECIPES.find(r=>r.minRealmTier>0);
  assert.throws(()=>executeRecipeScrollCommand(s,`recipe_scroll:buy:${high.id}`),x=>x.code==='recipe_scroll.not_master_tier');
});
test('scrolls weigh nothing and travel beyond luggage capacity', () => {
  const e=fresh(); const s=e.state, from=s.player.currentCityId, to=from+1;
  const before = heldRecipeScrollQty(s, 1);
  const load = bagLoad(s);
  grantRecipeScroll(s,1,3);
  assert.equal(bagLoad(s), load);
  moveLuggage(s,from,to,0);
  assert.equal(s.bag[to][1001], before + 3);
});
