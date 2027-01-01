import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { CATEGORY_VI, ITEMS, findItem, isSoldAt } from '../src/modules/economy-data.js';
import { CITIES } from '../src/core/world-data.js';
import {
  CURIO_DEFS,
  CURIO_ITEM_IDS,
  auctionUnappraisedCurio,
  curioAuctionPayout,
  ensureCurioState,
  executeCurioCommand,
  getCurioFacadeView,
  isCurioItem,
  previewCurioCommand,
  revealCurio,
} from '../src/modules/curios.js';
import { getCityNpcStalls } from '../src/modules/npc-interactions.js';
import { COMMAND_ROUTES, ENGINE_COMMAND_HANDLERS, resolveCommandRoute } from '../src/modules/engine/command-registry.js';

const SECRET_KINDS = ['quest_clue', 'lore_mystery', 'hidden_method', 'lost_recipe', 'curse_trap', 'npc_recognition', 'counterfeit', 'spirit_remnant'];
const SECRET_STRINGS = [
  ...SECRET_KINDS,
  ...Object.values(CURIO_DEFS).map((d) => d.revealedTitleVi),
  'secretKind', 'outcome', 'revealedTitleVi', 'thủy tinh', 'Tàn hồn', 'Oán', 'tâm pháp', 'đan phương',
];
const BANNED = new RegExp(`\\b${'qu' + 'an'}\\b|đồng vàng|\\bNaN\\b|\\bundefined\\b`, 'iu');

function fresh(seed = 9101) {
  const engine = SimEngine.createNew({ campaignId: `curios_${seed}`, name: 'Hàn Lập', scenarioCode: '184', seed });
  const state = engine.state;
  state.cultivation.realmTier = 1;
  state.cultivation.spiritQi = 60;
  state.cultivation.heartDemon = 0;
  state.ledger.liquid = 5000;
  return engine;
}

function giveCurio(state, itemId, qty = 1) {
  const cityId = state.player.currentCityId;
  state.bag[cityId] ??= {};
  state.bag[cityId][itemId] = (Number(state.bag[cityId][itemId]) || 0) + qty;
}

const qtyOf = (state, itemId) => Number(state.bag[state.player.currentCityId]?.[itemId] ?? 0);

function assertNoLeak(payload, label) {
  const text = JSON.stringify(payload);
  for (const secret of SECRET_STRINGS) assert.ok(!text.includes(secret), `${label} leaks "${secret}"`);
}

test('(a) catalog appends exactly eight curios 115..122 with valid codes and the curio category', () => {
  assert.equal(ITEMS.length, 122);
  assert.equal(CATEGORY_VI.curio, 'Vật lạ');
  assert.deepEqual([...CURIO_ITEM_IDS], [115, 116, 117, 118, 119, 120, 121, 122]);
  assert.equal(new Set(ITEMS.map((i) => i.id)).size, ITEMS.length);
  assert.equal(new Set(ITEMS.map((i) => i.code)).size, ITEMS.length);
  const expectedCodes = ['dusty_bundle', 'rusty_bronze_key', 'cracked_jade_slip', 'soot_sealed_scroll', 'chipped_incense_urn', 'stained_bamboo_token', 'cloudy_glass_bead', 'ash_wrapped_bone'];
  CURIO_ITEM_IDS.forEach((id, index) => {
    const item = findItem(id);
    assert.ok(item, `item ${id}`);
    assert.equal(item.code, expectedCodes[index]);
    assert.match(item.code, /^[a-z][a-z0-9_]*$/);
    assert.equal(item.category, 'curio');
    assert.ok(['common', 'uncommon'].includes(item.rarity));
    assert.ok(item.basePrice >= 36 && item.basePrice <= 78, `${item.code} price`);
    assert.ok(item.originCityIds.length > 0 && item.originCityIds.some((cid) => isSoldAt(item, cid)));
    assert.ok(isCurioItem(id));
    assertNoLeak({ nameVi: item.nameVi, descVi: item.descVi }, `catalog ${id}`);
  });
  assert.equal(findItem(115).basePrice, 44);
  assert.match(findItem(115).descVi, /linh khí ẩn giấu/);
  assert.equal(isCurioItem(114), false);
  assert.equal(findItem(114).code, 'lifespan_elixir_high');
});

test('(b) facades and peddler stalls never leak the secret before reveal', () => {
  const { state } = fresh(9102);
  for (const id of CURIO_ITEM_IDS) {
    assertNoLeak(getCurioFacadeView(id), `facade ${id}`);
    assertNoLeak(getCurioFacadeView(state, id), `state facade ${id}`);
    assert.equal(getCurioFacadeView(state, id).revealed, false);
  }
  assert.equal(getCurioFacadeView(state, 5), null);

  let oddities = 0;
  for (const city of CITIES) {
    for (const stall of getCityNpcStalls(state, city.id)) {
      const curioOffers = stall.items.filter((i) => isCurioItem(i.itemId));
      assert.ok(curioOffers.length <= 1, 'at most one oddity per stall');
      for (const offer of curioOffers) {
        oddities += 1;
        const expected = CURIO_ITEM_IDS[((state.clock.dayIndex ?? 0) + stall.npcId) % CURIO_ITEM_IDS.length];
        assert.equal(offer.itemId, expected, 'rotation is deterministic');
        assert.equal(offer.basePrice, findItem(offer.itemId).basePrice);
        assertNoLeak(offer, `stall ${stall.npcId}`);
      }
    }
  }
  assert.ok(oddities > 0, 'some stall offers an oddity when affordable');

  state.ledger.liquid = 0;
  for (const city of CITIES) {
    for (const stall of getCityNpcStalls(state, city.id)) {
      assert.ok(stall.items.every((i) => !isCurioItem(i.itemId)), 'no oddity when unaffordable');
    }
  }
});

test('(c) every curio reveals once with a real outcome', () => {
  const { state } = fresh(9103);
  const results = {};
  for (const id of CURIO_ITEM_IDS) {
    giveCurio(state, id);
    state.cultivation.spiritQi = 60;
    const before = {
      qty: qtyOf(state, id),
      insight: state.cultivation.daoInsights ?? 0,
      heartDemon: state.cultivation.heartDemon ?? 0,
      liquid: state.ledger.liquid,
    };
    const res = revealCurio(state, id, { method: 'qi' });
    assert.equal(res.ok, true, `${id}: ${res.message}`);
    assert.equal(res.itemId, id);
    assert.equal(res.secretKind, CURIO_DEFS[id].secretKind);
    assert.equal(res.revealedTitleVi, CURIO_DEFS[id].revealedTitleVi);
    assert.equal(qtyOf(state, id), before.qty - 1, `${id} consumed`);
    assert.doesNotMatch(res.message, BANNED);
    results[id] = { res, before };
  }
  assert.equal(new Set(Object.values(results).map((r) => r.res.secretKind)).size, 8, 'eight distinct secrets');

  // 115: persistent quest chain.
  const chainId = results[115].res.rewards.chainId;
  assert.ok(chainId, 'quest chain linked');
  assert.ok(state.worldSim.questChains.active.some((run) => run.chainId === chainId));
  assert.ok(state.questClues.unlocked.some((c) => c.source === 'curio' && c.chainId === chainId));
  // 116: dao insight and a logged mystery.
  assert.ok(results[116].res.rewards.daoInsights >= 1);
  // 117 / 118: method or recipe, else the fallback reward.
  assert.ok(results[117].res.rewards.methodCode || results[117].res.rewards.exp === 40);
  assert.ok(results[118].res.rewards.recipeId || results[118].res.rewards.exp === 30);
  if (results[118].res.rewards.recipeId) {
    const rid = results[118].res.rewards.recipeId;
    assert.equal(state.bag[state.player.currentCityId][1000 + rid], 1);
  }
  // 119: heart demon spike with a faint Qi reward.
  assert.equal(results[119].res.rewards.heartDemon, 12);
  assert.ok(results[119].res.rewards.qi > 0);
  assert.ok(state.chronicle.some((e) => /Thanh Tâm Đan/.test(e.narrative)));
  // 120: affinity and favor with a hero.
  const npcId = results[120].res.rewards.npcId;
  assert.ok(npcId);
  assert.ok(results[120].res.rewards.affinity > 0 && results[120].res.rewards.favor > 0);
  assert.ok((state.social.affinity[npcId] ?? 0) >= results[120].res.rewards.affinity);
  // 121: counterfeit consolation through the ledger.
  assert.equal(results[121].res.rewards.exp, 6);
  assert.equal(results[121].res.rewards.liquid, 12);
  assert.ok(state.ledger.entries.some((e) => e.journalCode === 'CURIO.SCRAP' && e.amount === 12));
  // 122: spirit remnant reward and an eerie chronicle.
  assert.ok(results[122].res.rewards.exp === 65 || results[122].res.rewards.itemId === 36);
  assert.ok(state.chronicle.some((e) => e.title === 'Tàn hồn trong xương tro'));

  const store = ensureCurioState(state);
  assert.equal(store.revealedKeys.length, 8);
  assert.ok(store.history.length <= 24);
  assert.ok(getCurioFacadeView(state, 121).revealed);
  assert.equal(getCurioFacadeView(state, 121).secretKind, undefined);

  // A second copy only echoes; the secret does not apply twice.
  giveCurio(state, 119);
  state.cultivation.spiritQi = 60;
  const heartBefore = state.cultivation.heartDemon;
  const again = revealCurio(state, 119);
  assert.equal(again.ok, true);
  assert.equal(again.repeat, true);
  assert.equal(state.cultivation.heartDemon, heartBefore);
  assert.equal(ensureCurioState(state).revealedKeys.length, 8);
});

test('(c) reveal fails cleanly when the curio is missing or Qi is short without appraisal', () => {
  const { state } = fresh(9104);
  const missing = revealCurio(state, 115);
  assert.equal(missing.ok, false);
  assert.equal(missing.code, 'curio.missing');

  giveCurio(state, 122);
  state.cultivation.spiritQi = 5;
  const snap = () => JSON.stringify({ bag: state.bag, qi: state.cultivation.spiritQi, curios: state.curios ?? null });
  const snapshot = snap();
  const short = revealCurio(state, 122);
  assert.equal(short.ok, false);
  assert.equal(short.code, 'curio.cannot_reveal');
  assert.equal(short.secretKind, undefined);
  assertNoLeak(short, 'failure');
  assert.equal(snap(), snapshot, 'nothing consumed');

  // Appraisal opens it without Qi.
  giveCurio(state, 121);
  state.player.appraisal = { learned: true, people: [] };
  state.cultivation.spiritQi = 0;
  const appraised = revealCurio(state, 121);
  assert.equal(appraised.ok, true);
  assert.equal(appraised.method, 'appraise');
  assert.equal(state.cultivation.spiritQi >= 0, true);
  assert.equal(revealCurio(state, 999).ok, false);
});

test('(d) sealed auction consumes one curio and pays deterministically inside the range', () => {
  const { state } = fresh(9105);
  giveCurio(state, 121, 2);
  const [lo, hi] = CURIO_DEFS[121].auctionValueRange;
  const clone = JSON.parse(JSON.stringify(state));
  const expected = curioAuctionPayout(state, 121);
  assert.equal(curioAuctionPayout(clone, 121), expected);
  const liquidBefore = state.ledger.liquid;
  const res = auctionUnappraisedCurio(state, 121);
  assert.equal(res.ok, true);
  assert.equal(res.payout, expected);
  assert.ok(res.payout >= lo && res.payout <= hi);
  assert.equal(state.ledger.liquid, liquidBefore + res.payout);
  assert.equal(state.ledger.entries.at(-1).journalCode, 'CURIO.AUCTION');
  assert.equal(qtyOf(state, 121), 1);
  assertNoLeak(res, 'auction');
  assert.equal(ensureCurioState(state).revealedKeys.length, 0);
  const second = auctionUnappraisedCurio(state, 121);
  assert.ok(second.payout >= lo && second.payout <= hi);
  assert.equal(auctionUnappraisedCurio(state, 121).ok, false, 'empty bag refuses');
});

test('(e) the engine routes curio:reveal and curio:auction', () => {
  const engine = fresh(9106);
  const { state } = engine;
  assert.equal(resolveCommandRoute(COMMAND_ROUTES, 'curio:reveal:115').handler, 'curio');
  assert.equal(resolveCommandRoute(COMMAND_ROUTES, 'curio:auction:121').handler, 'curio');
  assert.equal(typeof ENGINE_COMMAND_HANDLERS.curio.execute, 'function');
  assertNoLeak(previewCurioCommand(state, 'curio:reveal:115'), 'preview reveal');
  assertNoLeak(engine.previewCommand('trade.bazaar', 'curio:auction:121'), 'preview auction');

  giveCurio(state, 115);
  giveCurio(state, 121);
  state.cultivation.spiritQi = 60;
  const reveal = engine.executeCommand('trade.bazaar', 'curio:reveal:115');
  assert.equal(reveal.ok, true, reveal.message);
  assert.equal(qtyOf(state, 115), 0);
  const liquidBefore = state.ledger.liquid;
  const auction = engine.executeCommand('trade.bazaar', 'curio:auction:121');
  assert.equal(auction.ok, true, auction.message);
  assert.ok(state.ledger.liquid > liquidBefore);
  const refused = engine.executeCommand('trade.bazaar', 'curio:auction:121');
  assert.equal(refused.ok, false);
  assert.equal(executeCurioCommand(state, 'curio:bogus:115').ok, false);
});

test('(f) module is browser-safe and free of banned currency wording', async () => {
  const src = await readFile(new URL('../src/modules/curios.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /from ['"]node:|require\(|process\.|Buffer\b|__dirname/);
  assert.doesNotMatch(src, BANNED);
  const data = await readFile(new URL('../src/modules/economy-data.js', import.meta.url), 'utf8');
  assert.doesNotMatch(data, new RegExp(`\\b${'qu' + 'an'}\\b`, 'iu'));
  const { state } = fresh(9107);
  assert.doesNotMatch(JSON.stringify(CURIO_ITEM_IDS.map((id) => getCurioFacadeView(state, id))), BANNED);
});
