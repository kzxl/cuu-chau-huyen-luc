import { grantRecipeScroll } from '../src/modules/recipe-scrolls.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { RECIPES } from '../src/modules/economy-data.js';
import { ensureAlchemyState, isPillRecipe, isPillRecipeKnown, isRecipeKnown } from '../src/modules/alchemy-furnace.js';
import { ensureWorkshopState, isWorkshopRecipe, isTalismanRecipe } from '../src/modules/crafting-workshop.js';

test('fresh saves require learning even tier-zero pill recipes', () => {
  const engine = SimEngine.createNew({ campaignId: 'recipe_learning_repro', name: 'Hàn Lập', scenarioCode: '184', seed: 7001 });
  assert.equal(isPillRecipeKnown(engine.state, RECIPES.find((recipe) => recipe.id === 1)), false);
  for (const recipe of RECIPES) assert.equal(isRecipeKnown(engine.state, recipe), false, `${recipe.nameVi} starts unknown`);
});

function fresh(seed) {
  const engine = SimEngine.createNew({ campaignId: `recipe_learning_${seed}`, name: 'Hàn Lập', scenarioCode: '184', seed });
  engine.state.cultivation.realmTier = 3;
  engine.state.cultivation.spiritQi = 120;
  engine.state.ledger.liquid = 10000;
  return engine;
}

function addIngredients(state, recipe) {
  const cityId = state.player.currentCityId;
  state.bag[cityId] ??= {};
  for (const part of recipe.ingredients) state.bag[cityId][part.itemId] = (state.bag[cityId][part.itemId] ?? 0) + part.qty;
}

test('all craft routes reject unknown recipes without spending bag, cash, or a day', () => {
  const engine = fresh(7002);
  const state = engine.state;
  const pill = RECIPES.find((recipe) => recipe.id === 1);
  const forge = RECIPES.find((recipe) => recipe.category === 'forging' && recipe.minRealmTier === 0);
  const talisman = RECIPES.find((recipe) => isWorkshopRecipe(recipe) && isTalismanRecipe(recipe));
  for (const recipe of [pill, forge, talisman]) addIngredients(state, recipe);
  state.abode = { founded: true, cityId: state.player.currentCityId, facilities: {}, assignedRetainerIds: [], craftQueue: [] };
  const beforeBag = JSON.stringify(state.bag);
  const beforeCash = state.ledger.liquid;
  const beforeDay = state.clock.dayIndex;

  for (const [screen, command] of [
    ['trade.crafts', 'alchemy:brew:1:gentle'],
    ['trade.crafts', `workshop:craft:${forge.id}:steady`],
    ['professions.trades', `craft:${forge.id}`],
    ['trade.estate', `tactics:queue_craft:${talisman.id}`],
  ]) {
    const result = engine.executeCommand(screen, command);
    assert.equal(result.ok, false, command);
    assert.equal(result.errorCode, 'recipe.unknown', command);
    assert.match(result.message, /Bách Nghệ/);
  }
  assert.equal(JSON.stringify(state.bag), beforeBag);
  assert.equal(state.ledger.liquid, beforeCash);
  assert.equal(state.clock.dayIndex, beforeDay);
  assert.match(engine.previewCommand('trade.crafts', 'alchemy:brew:1:gentle'), /Bách Nghệ/);
  assert.match(engine.previewCommand('trade.crafts', `workshop:craft:${forge.id}:steady`), /Bách Nghệ/);
  assert.match(engine.previewCommand('trade.estate', `tactics:queue_craft:${talisman.id}`), /Bách Nghệ/);
});

test('study preview and execution unlock pill, forging, and talisman crafting', () => {
  const engine = fresh(7003);
  const state = engine.state;
  const pill = RECIPES.find((recipe) => recipe.id === 1);
  const forge = RECIPES.find((recipe) => recipe.category === 'forging' && recipe.minRealmTier === 0);
  const talisman = RECIPES.find((recipe) => isWorkshopRecipe(recipe) && isTalismanRecipe(recipe));
  for (const recipe of [pill, forge, talisman]) addIngredients(state, recipe);
  for (const recipe of [pill, forge, talisman]) grantRecipeScroll(state, recipe.id, 1, 'test');

  assert.match(engine.previewCommand('trade.crafts', `workshop:study:${forge.id}`), /1 ngày/);
  for (const [id, craft] of [
    [pill.id, 'alchemy:brew:1:gentle'],
    [forge.id, `workshop:craft:${forge.id}:steady`],
    [talisman.id, `workshop:craft:${talisman.id}:steady`],
  ]) {
    const screen = 'trade.crafts';
    const study = id === pill.id ? `alchemy:study:${id}` : `workshop:study:${id}`;
    assert.equal(engine.executeCommand(screen, study).ok, true);
    assert.equal(isRecipeKnown(state, RECIPES.find((recipe) => recipe.id === id)), true);
    assert.equal(engine.executeCommand(screen, craft).ok, true);
  }
  assert.equal(isTalismanRecipe(talisman), true);
});

test('study rejects duplicates and realm-locked recipes before charging', () => {
  const engine = fresh(7004);
  const recipe = RECIPES.find((entry) => isWorkshopRecipe(entry) && entry.minRealmTier > 0);
  engine.state.cultivation.realmTier = recipe.minRealmTier - 1;
  const cash = engine.state.ledger.liquid;
  const qi = engine.state.cultivation.spiritQi;
  const locked = engine.executeCommand('trade.crafts', `workshop:study:${recipe.id}`);
  assert.equal(locked.ok, false);
  assert.equal(locked.errorCode, 'workshop.realm_locked');
  assert.equal(engine.state.ledger.liquid, cash);
  assert.equal(engine.state.cultivation.spiritQi, qi);

  engine.state.cultivation.realmTier = recipe.minRealmTier;
  engine.state.cultivation.spiritQi = 0;
  grantRecipeScroll(engine.state, recipe.id, 1, 'test');
  const beforePaidStudy = engine.state.ledger.liquid;
  const paidStudy = engine.executeCommand('trade.crafts', `workshop:study:${recipe.id}`);
  assert.equal(paidStudy.ok, true);
  assert.equal(paidStudy.daysAdvanced, 1);
  assert.equal(engine.state.ledger.liquid, beforePaidStudy - Math.max(20, Math.round(recipe.fee * 1.4)));
  const afterStudyCash = engine.state.ledger.liquid;
  const afterStudyQi = engine.state.cultivation.spiritQi;
  const duplicate = engine.executeCommand('trade.crafts', `workshop:study:${recipe.id}`);
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.errorCode, 'workshop.already_known');
  assert.equal(engine.state.ledger.liquid, afterStudyCash);
  assert.equal(engine.state.cultivation.spiritQi, afterStudyQi);
});

test('recipe screens show learning state and hide alternate craft routes', () => {
  const engine = fresh(7006);
  const state = engine.state;
  const forge = RECIPES.find((recipe) => recipe.category === 'forging' && recipe.minRealmTier === 0);
  const pill = RECIPES.find((recipe) => recipe.id === 1);
  addIngredients(state, forge);
  addIngredients(state, pill);
  const workshopRows = engine.getScreen('trade.crafts').sections.find((section) => section.heading === 'Rèn Khí & Chế Phù').rows;
  const forgeRow = workshopRows.find((row) => row.key === `recipe:${forge.id}`);
  assert.equal(forgeRow.flag.text, 'Chưa học');
  assert.deepEqual(forgeRow.commands.map((command) => command.id), [`recipe_scroll:buy:${forge.id}`]);
  assert.match(forgeRow.commands[0].label, /Mua đồ phổ/);
  assert.match(engine.getScreen('trade.crafts').statusLine, /0 đan phương · 0 khí/, 'a recipe still to learn is not ready to make');

  const professionRow = engine.getScreen('professions.trades').sections[0].rows.find((row) => row.key === `recipe:${forge.id}`);
  assert.equal(professionRow.flag.text, 'Chưa học');
  assert.deepEqual(professionRow.commands, []);

  state.abode = { founded: true, cityId: state.player.currentCityId, facilities: {}, assignedRetainerIds: [], craftQueue: [] };
  const abodeRows = engine.getScreen('trade.estate').sections.find((section) => section.heading.includes('Linh Phường')).rows;
  assert.equal(abodeRows.some((row) => row.key === `craft_option:${forge.id}`), false);
});

test('legacy learning upgrades run once and save round trips preserve learned ids', () => {
  const pillIds = RECIPES.filter((recipe) => isPillRecipe(recipe) && recipe.minRealmTier === 0).map((recipe) => recipe.id);
  const oldAlchemy = { player: { alchemy: { totalBrewed: 1, learnedRecipeIds: [] } }, cultivation: { realmTier: 3 } };
  const upgradedAlchemy = ensureAlchemyState(oldAlchemy);
  assert.deepEqual([...upgradedAlchemy.learnedRecipeIds].sort((a, b) => a - b), [...pillIds].sort((a, b) => a - b));
  upgradedAlchemy.totalBrewed = 2;
  upgradedAlchemy.learnedRecipeIds = [];
  ensureAlchemyState(oldAlchemy);
  assert.deepEqual(upgradedAlchemy.learnedRecipeIds, []);

  const oldWorkshop = { player: { workshop: { totalForged: 1, totalTalismans: 0 } }, cultivation: { realmTier: 1 } };
  const upgradedWorkshop = ensureWorkshopState(oldWorkshop);
  const expected = RECIPES.filter((recipe) => isWorkshopRecipe(recipe) && recipe.minRealmTier <= 1).map((recipe) => recipe.id);
  assert.deepEqual([...upgradedWorkshop.learnedRecipeIds].sort((a, b) => a - b), [...expected].sort((a, b) => a - b));
  oldWorkshop.cultivation.realmTier = 4;
  ensureWorkshopState(oldWorkshop);
  assert.deepEqual([...upgradedWorkshop.learnedRecipeIds].sort((a, b) => a - b), [...expected].sort((a, b) => a - b));

  const newWorkshop = { player: { workshop: { totalForged: 0, totalTalismans: 0 } }, cultivation: { realmTier: 3 } };
  assert.deepEqual(ensureWorkshopState(newWorkshop).learnedRecipeIds, []);
  assert.deepEqual(ensureAlchemyState({ player: { alchemy: { totalBrewed: 0 } }, cultivation: { realmTier: 3 } }).learnedRecipeIds, []);

  const engine = fresh(7005);
  const recipe = RECIPES.find((entry) => entry.id === 1);
  engine.executeCommand('trade.crafts', `alchemy:study:${recipe.id}`);
  const restored = SimEngine.fromSnapshot(engine.serialize());
  assert.equal(isRecipeKnown(restored.state, recipe), true);
  assert.equal(ensureAlchemyState(restored.state).mustLearn, true);
});
