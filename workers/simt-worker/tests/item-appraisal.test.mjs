import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { findItem } from '../src/modules/economy-data.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { APPRAISAL_LEVEL_POINTS, appraisalProgress } from '../src/modules/appraisal.js';
import { revealCurio } from '../src/modules/curios.js';
import { CRAFT_DISCIPLINES, computeCraftRenown, spawnCraftRequest, tickCraftGravity } from '../src/modules/craft-renown.js';
import { COMMAND_ROUTES, ENGINE_COMMAND_HANDLERS, resolveCommandRoute } from '../src/modules/engine/command-registry.js';
import {
  HIDDEN_TRAIT_DEFS,
  MAX_APPRAISED_ITEMS,
  appraiseItemByNpc,
  appraiseItemSelf,
  appraisalLevelForPoints,
  ensureItemAppraisalState,
  executeItemAppraisalCommand,
  getItemAppraisalValueMult,
  getItemAppraisalView,
  isItemAppraisable,
  previewItemAppraisalCommand,
  rollHiddenTraitCode,
} from '../src/modules/item-appraisal.js';

const COMMON = 1, UNCOMMON = 2, RARE = 6, EPIC = 9, LEGENDARY = 19, CURIO = 115;
const SECRET_STRINGS = [
  'traitCode', 'valueModPct', 'titleVi', 'effectVi',
  ...Object.values(HIDDEN_TRAIT_DEFS).flatMap((d) => [d.code, d.titleVi, d.effectVi]),
];

function fresh(seed = 7301) {
  const engine = SimEngine.createNew({ campaignId: `item_appraise_${seed}`, name: 'Hàn Lập', scenarioCode: '184', seed });
  const { state } = engine;
  state.cultivation.realmTier = 1;
  state.cultivation.spiritQi = 60;
  state.ledger.liquid = 5000;
  state.player.appraisal = { people: [], learned: true };
  return state;
}

function give(state, itemId, qty = 1) {
  const cityId = state.player.currentCityId;
  state.bag[cityId] ??= {};
  state.bag[cityId][itemId] = (Number(state.bag[cityId][itemId]) || 0) + qty;
}

function assertNoLeak(payload, label) {
  const text = JSON.stringify(payload);
  for (const secret of SECRET_STRINGS) assert.ok(!text.includes(secret), `${label} leaks "${secret}"`);
}

test('(a) only rare+ items, curios and flagged masterworks are appraisable', () => {
  assert.equal(isItemAppraisable(findItem(COMMON)), false);
  assert.equal(isItemAppraisable(findItem(UNCOMMON)), false);
  assert.equal(isItemAppraisable(null), false);
  for (const id of [RARE, EPIC, LEGENDARY, CURIO]) assert.equal(isItemAppraisable(findItem(id)), true, `item ${id}`);
  assert.equal(isItemAppraisable({ ...findItem(COMMON), unappraised: true }), true);
  const state = fresh();
  assert.equal(getItemAppraisalView(state, COMMON), null);
  assert.equal(getItemAppraisalView(state, 999999), null);
  assert.equal(getItemAppraisalValueMult(state, COMMON), 1);
  give(state, COMMON);
  const res = appraiseItemSelf(state, COMMON, { appraisalLevel: 5 });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'item_appraise.not_eligible');
});

test('(b) views and previews never leak the trait before appraisal', () => {
  const state = fresh(7302);
  give(state, RARE);
  const before = structuredClone(state);
  const view = getItemAppraisalView(state, RARE);
  assert.equal(view.appraised, false);
  assert.equal(view.hintVi, 'Chưa giám định — tiềm ẩn khí tức ẩn.');
  assert.deepEqual(view.commands, [`item_appraise:self:${RARE}`, `item_appraise:npc:${RARE}`]);
  assert.equal(view.npcFee, 40);
  assert.equal(getItemAppraisalView(state, EPIC).npcFee, 90);
  assert.equal(getItemAppraisalView(state, LEGENDARY).npcFee, 180);
  assert.equal(getItemAppraisalView(state, CURIO).npcFee, 35);
  assertNoLeak(view, 'view');
  for (const action of ['inspect', 'self', 'npc']) assertNoLeak(previewItemAppraisalCommand(state, `item_appraise:${action}:${RARE}`), `preview ${action}`);
  assertNoLeak(executeItemAppraisalCommand(state, `item_appraise:inspect:${RARE}`), 'inspect');
  assert.equal(getItemAppraisalValueMult(state, RARE), 1);
  assert.deepEqual(state, before, 'reads stay read-only');
});

test('(c) self-appraisal reveals a deterministic trait, trains the skill and appraisal renown', () => {
  const state = fresh(7303);
  give(state, RARE);
  give(state, EPIC);
  give(state, LEGENDARY);
  const rng = structuredClone(state.rngState);
  const progressBefore = appraisalProgress(state);
  const renownBefore = computeCraftRenown(state, 'appraisal').score;
  const clone = structuredClone(state);

  const res = appraiseItemSelf(state, RARE, { appraisalLevel: 1 });
  assert.equal(res.ok, true);
  assert.equal(res.qiSpent, 0);
  assert.equal(state.player.appraisal.items[RARE].appraisedBy, 'player');
  assert.equal(res.traitCode, rollHiddenTraitCode(state.meta.seed, RARE, findItem(RARE).code));
  assert.equal(appraiseItemSelf(clone, RARE, { appraisalLevel: 1 }).traitCode, res.traitCode, 'same trait on a cloned state');
  assert.deepEqual(state.rngState, rng, 'rngState untouched');
  assert.equal(appraisalProgress(state).points, progressBefore.points + 2);
  assert.ok(computeCraftRenown(state, 'appraisal').score > renownBefore);
  assert.equal(state.player.craftRenown.rep.appraisal, 2);
  assert.ok(state.chronicle.some((e) => e.title.includes(findItem(RARE).nameVi)));

  const view = getItemAppraisalView(state, RARE);
  assert.equal(view.appraised, true);
  assert.equal(view.traitCode, res.traitCode);
  assert.equal(view.appraisedBy, 'player');
  assert.equal(getItemAppraisalValueMult(state, RARE), 1 + HIDDEN_TRAIT_DEFS[res.traitCode].valueModPct / 100);
  assert.equal(appraiseItemSelf(state, RARE, { appraisalLevel: 5 }).code, 'item_appraise.already');

  // One level short: Qi pays the gap; two levels short fails cleanly.
  state.cultivation.spiritQi = 0;
  const broke = structuredClone(state);
  assert.equal(appraiseItemSelf(state, EPIC, { appraisalLevel: 1 }).code, 'item_appraise.qi_low');
  assert.equal(appraiseItemSelf(state, LEGENDARY, { appraisalLevel: 1 }).code, 'item_appraise.level_low');
  assert.deepEqual(state, broke, 'failures leave state untouched');
  state.cultivation.spiritQi = 60;
  const epic = appraiseItemSelf(state, EPIC, { appraisalLevel: 1 });
  assert.equal(epic.ok, true);
  assert.equal(epic.qiSpent, 20);
  assert.equal(state.cultivation.spiritQi, 40);
});

test('(c) appraisal progress stays read-only and the record store is bounded', () => {
  const state = fresh(7304);
  const snapshot = structuredClone(state);
  appraisalProgress(state);
  computeCraftRenown(state, 'appraisal');
  assert.deepEqual(state, snapshot);
  assert.deepEqual([...APPRAISAL_LEVEL_POINTS], [0, 15, 45, 100, 180]);
  assert.equal(appraisalLevelForPoints(0), 1);
  assert.equal(appraisalLevelForPoints(999), 5);

  state.curios = { revealedKeys: ['curio:115', 'curio:116'], history: [], auctionCount: 0 };
  assert.equal(appraisalProgress(state).points, 4);
  const items = {};
  for (let i = 1; i <= MAX_APPRAISED_ITEMS + 6; i += 1) items[i] = { traitCode: 'maker_mark', appraisedBy: 'npc', dayIndex: i, source: '' };
  items[500] = { traitCode: 'not_a_trait', appraisedBy: 'player', dayIndex: 1 };
  state.player.appraisal.items = items;
  const kept = ensureItemAppraisalState(state);
  assert.equal(Object.keys(kept).length, MAX_APPRAISED_ITEMS);
  assert.equal(kept[1], undefined, 'oldest evicted');
  assert.equal(kept[500], undefined, 'invalid record dropped');
});

test('(d) NPC appraiser charges the fee through the ledger and fails cleanly when broke', () => {
  const state = fresh(7305);
  give(state, RARE);
  const liquid = state.ledger.liquid;
  const entries = state.ledger.entries.length;
  const res = appraiseItemByNpc(state, RARE);
  assert.equal(res.ok, true);
  assert.equal(res.fee, 40);
  assert.equal(state.ledger.liquid, liquid - 40);
  assert.equal(state.ledger.entries.length, entries + 1);
  assert.equal(state.ledger.entries.at(-1).journalCode, 'APPRAISE.FEE');
  assert.equal(state.player.appraisal.items[RARE].appraisedBy, 'npc');
  assert.equal(getItemAppraisalView(state, RARE).appraisedBy, 'npc');
  assert.equal(state.player.craftRenown?.rep?.appraisal ?? 0, 0, 'paid appraisal earns no renown');

  const poor = fresh(7306);
  give(poor, LEGENDARY);
  poor.ledger.liquid = 100;
  const before = structuredClone(poor);
  const fail = appraiseItemByNpc(poor, LEGENDARY);
  assert.equal(fail.ok, false);
  assert.equal(fail.code, 'item_appraise.cash_low');
  assert.deepEqual(poor, before);
  const empty = fresh(7307);
  if (empty.bag[empty.player.currentCityId]) delete empty.bag[empty.player.currentCityId][RARE];
  assert.equal(appraiseItemByNpc(empty, RARE).code, 'item_appraise.missing');

  const legacy = { player: { currentCityId: 1 }, bag: { 1: { [CURIO]: 1 } }, ledger: { cash: 50 }, clock: { dayIndex: 3 }, meta: { seed: 1 } };
  assert.equal(appraiseItemByNpc(legacy, CURIO).ok, true);
  assert.equal(legacy.ledger.cash, 15);
});

test('(e) appraisal is the fifth renown discipline with commissions and NPC gravity', () => {
  assert.deepEqual([...CRAFT_DISCIPLINES], ['forging', 'alchemy', 'talisman', 'cooking', 'appraisal']);
  assert.equal(computeCraftRenown({ player: {} }, 'appraisal').score, 0, 'untouched skill earns no renown');
  const npc = HERO_NPCS[0];
  const state = { clock: { dayIndex: 50 }, player: { fame: 0, currentCityId: 1, craftRenown: { rep: { appraisal: 15 } } }, worldSim: {} };
  const req = spawnCraftRequest(state, npc.id, 'appraisal');
  assert.ok(req);
  assert.equal(req.discipline, 'appraisal');
  assert.equal(req.itemId, 115);
  assert.equal(req.qty, 1);
  assert.equal(req.depositFee, 15);
  assert.equal(req.requireMasterSeal, false);
  assert.equal(req.requireSuperiorPill, false);
  assert.equal(req.escrowMaterial, null);

  const npcStates = Object.fromEntries(HERO_NPCS.map((h) => [h.id, { alive: true }]));
  npcStates[HERO_NPCS[0].id].alive = false;
  const world = { clock: { dayIndex: 90 }, player: { fame: 0, currentCityId: 7, craftRenown: { rep: { appraisal: 20 }, requests: [], npcCooldowns: {} } }, worldSim: { npcStates } };
  tickCraftGravity(world);
  assert.equal(npcStates[HERO_NPCS[0].id].goal, undefined, 'dead hero never seeks');
  const seeker = Object.values(npcStates).find((st) => st.goal === 'seek_craft');
  assert.ok(seeker);
  assert.equal(seeker.craftDiscipline, 'appraisal');
  assert.equal(seeker.goalTargetId, 7);
});

test('(e) revealing a curio with the skill raises appraisal renown; Qi reveals do not', () => {
  const state = fresh(7308);
  give(state, CURIO, 2);
  assert.equal(revealCurio(state, CURIO, { method: 'appraise', appraisalLevel: 1 }).ok, true);
  assert.equal(state.player.craftRenown.rep.appraisal, 2);
  assert.equal(revealCurio(state, CURIO, { method: 'qi', appraisalLevel: 0 }).ok, true);
  assert.equal(state.player.craftRenown.rep.appraisal, 2);
});

test('(f) engine routes item_appraise inspect, self and npc', () => {
  assert.equal(COMMAND_ROUTES[0].verbs[0], 'craft_req');
  assert.ok(COMMAND_ROUTES.some((route) => route.handler === 'item_appraise'));
  for (const action of ['inspect', 'self', 'npc']) assert.equal(resolveCommandRoute(COMMAND_ROUTES, `item_appraise:${action}:${RARE}`).handler, 'item_appraise');
  const handler = ENGINE_COMMAND_HANDLERS.item_appraise;
  const state = fresh(7309);
  give(state, RARE);
  give(state, EPIC);
  assertNoLeak(handler.preview(`item_appraise:inspect:${RARE}`, { state }), 'handler preview');
  const inspect = handler.execute(`item_appraise:inspect:${RARE}`, { state });
  assert.equal(inspect.ok, true);
  assertNoLeak(inspect, 'handler inspect');
  assert.equal(handler.execute(`item_appraise:self:${RARE}`, { state }).appraisedBy, 'player');
  assert.equal(handler.execute(`item_appraise:npc:${EPIC}`, { state }).appraisedBy, 'npc');
  assert.throws(() => handler.execute(`item_appraise:npc:${EPIC}`, { state }), (error) => error.code === 'item_appraise.already');
  assert.throws(() => handler.execute(`item_appraise:npc:${COMMON}`, { state }), (error) => error.code === 'item_appraise.not_eligible');
});

test('(g) item-appraisal module is browser-safe, a leaf, and uses the game currency wording', async () => {
  const source = await readFile(new URL('../src/modules/item-appraisal.js', import.meta.url), 'utf8');
  assert.ok(!/from\s+['"]node:/.test(source));
  assert.ok(!/\b(process|require|Buffer)\b/.test(source));
  assert.ok(!/Math\.random|rngState/.test(source));
  assert.ok(!/from '\.\/(appraisal|curios|craft-renown)\.js'/.test(source), 'stays on the leaf side');
  const text = source.replace(/quan trọng|quan hệ|bế quan/giu, '');
  assert.ok(!new RegExp(`\\b${'qu' + 'an'}\\b`, 'iu').test(text));
  assert.ok(!/đồng vàng/iu.test(text));
});
