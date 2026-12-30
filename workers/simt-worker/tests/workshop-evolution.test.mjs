import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignState } from '../src/core/state.js';
import {
  APPRAISAL_RELICS,
  DECONSTRUCT_TABLE,
  ESSENCE_TYPES,
  GEAR_GROWTH_FORKS,
  NAMED_BLUEPRINTS,
  TRANSMUTE_CHAINS,
  appraiseRelic,
  chooseGearFork,
  computeWorkshopEvolutionBonuses,
  deconstructItem,
  ensureWorkshopEvoState,
  executeCraftEvoCommand,
  forgeNamedBlueprint,
  previewCraftEvoCommand,
  recordGearCombatUse,
  renderWorkshopEvolutionSection,
  resetGearFork,
  transmuteChain,
} from '../src/modules/workshop-evolution.js';

function freshState() {
  return createCampaignState({ campaignId: 'evo-test', name: 'Tester', seed: 12345, startCityId: 1 });
}

function bag(state) {
  return state.bag[state.player.currentCityId];
}

test('exports fixed essence, deconstruction, chain, blueprint, fork, and relic data', () => {
  assert.deepEqual(Object.keys(ESSENCE_TYPES), ['metal', 'wood', 'water', 'fire', 'earth', 'thunder', 'void']);
  assert.equal(Object.isFrozen(ESSENCE_TYPES), true);
  assert.deepEqual(DECONSTRUCT_TABLE[14], { fire: 2 });
  assert.deepEqual(DECONSTRUCT_TABLE[16], { metal: 3, fire: 1 });
  assert.equal(Object.keys(DECONSTRUCT_TABLE).length >= 14, true);
  assert.equal(Object.keys(TRANSMUTE_CHAINS).length, 8);
  assert.deepEqual(Object.keys(NAMED_BLUEPRINTS).length, 6);
  assert.deepEqual(Object.keys(GEAR_GROWTH_FORKS), ['fortified', 'counter_burst']);
  assert.equal(APPRAISAL_RELICS.length, 8);
});

test('initializes evolution state safely and leaves fresh section hidden', () => {
  const state = freshState();
  assert.deepEqual(ensureWorkshopEvoState(state), {
    essences: {}, deconstructedCount: 0, transmutedCount: 0,
    slotBlueprints: {}, slotUses: {}, slotForks: {}, appraisals: {},
  });
  assert.deepEqual(renderWorkshopEvolutionSection(state), {
    heading: 'Phân Giải, Cổ Phương & Giám Định',
    columns: ['Hạng mục', 'Chi tiết', 'Trạng thái'], rows: [],
    viewMode: 'DefaultTable', isHiddenWhenEmpty: true,
  });
});

test('deconstruction consumes current city items, supports string keys, and does not touch rngState', () => {
  const state = freshState();
  bag(state)['14'] = 3;
  const rngBefore = state.rngState;
  assert.deepEqual(deconstructItem(state, 14, 2), { itemId: 14, qty: 2, essences: { fire: 4 } });
  assert.equal(bag(state)[14], 1);
  assert.equal(state.player.craftEvo.essences.fire, 4);
  assert.equal(state.player.craftEvo.deconstructedCount, 2);
  assert.equal(state.rngState, rngBefore);
  assert.throws(() => deconstructItem(state, 14, 2), { code: 'evo.item_insufficient' });
});

test('transmute validates and consumes inputs, charges exact fee, grants output, and preserves rngState', () => {
  const state = freshState();
  const chain = TRANSMUTE_CHAINS[Object.keys(TRANSMUTE_CHAINS)[0]];
  state.player.craftEvo = { essences: { ...chain.essences }, deconstructedCount: 0, transmutedCount: 0, slotBlueprints: {}, slotUses: {}, slotForks: {}, appraisals: {} };
  for (const [id, qty] of Object.entries(chain.reqItems)) bag(state)[id] = qty;
  const liquid = state.ledger.liquid;
  const rngBefore = state.rngState;
  const result = transmuteChain(state, chain.code);
  assert.equal(result.outputItemId, chain.outputItemId);
  assert.equal(bag(state)[chain.outputItemId], chain.outputQty);
  assert.equal(state.ledger.liquid, liquid - chain.fee);
  assert.equal(state.player.craftEvo.transmutedCount, 1);
  assert.equal(state.rngState, rngBefore);
});

test('failed transmute leaves essence, bag, and currency unchanged', () => {
  const state = freshState();
  const recipe = TRANSMUTE_CHAINS.tribulation_ward;
  state.player.craftEvo = { essences: { ...recipe.essences }, deconstructedCount: 0, transmutedCount: 0, slotBlueprints: {}, slotUses: {}, slotForks: {}, appraisals: {} };
  const beforeEssences = structuredClone(state.player.craftEvo.essences);
  const beforeLiquid = state.ledger.liquid;
  assert.throws(() => transmuteChain(state, recipe.code), { code: 'evo.item_insufficient' });
  assert.deepEqual(state.player.craftEvo.essences, beforeEssences);
  assert.equal(state.ledger.liquid, beforeLiquid);
  assert.equal(bag(state)[recipe.outputItemId] ?? 0, 0);
});

test('named blueprint unlocks through dossier or evolution progress and stamps equipped slot', () => {
  const state = freshState();
  const bp = NAMED_BLUEPRINTS.crimson_sky_blade;
  state.player.equipment.sword = 16;
  state.player.craftEvo = { essences: { ...bp.essences }, deconstructedCount: 3, transmutedCount: 0, slotBlueprints: {}, slotUses: {}, slotForks: {}, appraisals: {} };
  const fame = state.player.fame;
  forgeNamedBlueprint(state, bp.code);
  assert.deepEqual(state.player.craftEvo.slotBlueprints.sword, {
    blueprintCode: bp.code, nameVi: bp.nameVi, creatorMark: 'Tester', forgedDay: state.clock.dayIndex,
  });
  assert.equal(state.player.fame, fame + 12);
});

test('gear fork requires ten equipped uses, applies chosen branch, and reset costs 200', () => {
  const state = freshState();
  state.player.equipment.sword = 16;
  assert.throws(() => chooseGearFork(state, 'sword', 'fortified'), { code: 'evo.fork_not_ready' });
  recordGearCombatUse(state, 10);
  chooseGearFork(state, 'sword', 'fortified');
  assert.equal(state.player.craftEvo.slotForks.sword, 'fortified');
  assert.throws(() => chooseGearFork(state, 'sword', 'counter_burst'), { code: 'evo.fork_exists' });
  const liquid = state.ledger.liquid;
  resetGearFork(state, 'sword');
  assert.equal(state.ledger.liquid, liquid - 200);
  assert.equal('sword' in state.player.craftEvo.slotForks, false);
});

test('appraisal advances through examined and understood with title, scripture, and capped bonuses', () => {
  const state = freshState();
  bag(state)[9] = 1;
  state.cultivation.spiritQi = 10;
  appraiseRelic(state, 9);
  assert.equal(state.cultivation.spiritQi, 0);
  assert.equal(state.player.craftEvo.appraisals[9].stage, 'examined');
  bag(state)[18] = 1;
  appraiseRelic(state, 9);
  assert.equal(state.player.craftEvo.appraisals[9].stage, 'understood');
  assert.throws(() => appraiseRelic(state, 9), { code: 'evo.appraisal_complete' });
  for (const relic of APPRAISAL_RELICS) state.player.craftEvo.appraisals[relic.itemId] = { stage: 'examined' };
  assert.equal(computeWorkshopEvolutionBonuses(state).masterworkBonus, 12);
});

test('bonus aggregation clamps every axis and ignores unequipped gear', () => {
  const state = freshState();
  state.player.equipment = { sword: 16, armor: 6, ring: 37, pearl: 9, belt: 38, incense: 8 };
  state.player.craftEvo = {
    essences: {}, deconstructedCount: 0, transmutedCount: 0,
    slotBlueprints: Object.fromEntries(Object.entries(NAMED_BLUEPRINTS).map(([code, bp]) => [bp.slot, { blueprintCode: code }])),
    slotUses: {}, slotForks: { sword: 'counter_burst', armor: 'fortified' },
    appraisals: Object.fromEntries(APPRAISAL_RELICS.map((r) => [r.itemId, { stage: 'examined' }])),
  };
  const bonuses = computeWorkshopEvolutionBonuses(state);
  assert.deepEqual(bonuses, { combatBonus: 30, delveBonusPct: 16, fatigueReductionPct: 12, daoHeartBonus: 12, masterworkBonus: 12 });
});

test('command router previews and executes supported commands; source stays web-pure and excludes banned currency word', async () => {
  const state = freshState();
  bag(state)[14] = 1;
  assert.match(previewCraftEvoCommand(state, 'craft_evo:deconstruct:14'), /Hỏa Linh Ngọc/);
  assert.match(previewCraftEvoCommand(state, 'craft_evo:transmute:fire_spirit_jade'), /linh thạch/);
  assert.match(previewCraftEvoCommand(state, 'craft_evo:forge_bp:crimson_sky_blade'), /Xích Tiêu Danh Kiếm/);
  assert.match(previewCraftEvoCommand(state, 'craft_evo:fork:sword:fortified'), /Bất Hoại Khí Hồn/);
  assert.match(previewCraftEvoCommand(state, 'craft_evo:reset_fork:sword'), /200 linh thạch/);
  assert.match(previewCraftEvoCommand(state, 'craft_evo:appraise:9'), /Dạ Minh Châu/);
  assert.equal(executeCraftEvoCommand(state, 'craft_evo:deconstruct:14').daysAdvanced, 0);
  const source = await (await import('node:fs/promises')).readFile(new URL('../src/modules/workshop-evolution.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\b(?:node:|process|Buffer)\b/);
  assert.doesNotMatch(source.toLowerCase(), /\bquan\b/);
});
