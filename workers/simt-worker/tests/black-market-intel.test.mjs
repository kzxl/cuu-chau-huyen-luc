import test from 'node:test';
import assert from 'node:assert/strict';
import { TRADE_POLICIES, getCityTradePolicy, getBlackMarketUnitPrice, computeSmuggleRisk, executeSmuggleRun, previewSmuggleCommand, executeSmuggleCommand, renderBlackMarketSection, enrichRumorIntel, previewVerifyIntel, verifyIntelRumor } from '../src/modules/black-market-intel.js';

test('black market exports and policy pricing are available', () => {
  assert.equal(TRADE_POLICIES.embargo.tariffRate, 0.45);
  const state = { player: { currentCityId: 1 }, worldSim: { wars: [{ targetCityId: 2 }] } };
  assert.equal(getCityTradePolicy(state, 2).code, 'embargo');
  assert.deepEqual(getBlackMarketUnitPrice(state, 2, { basePrice: 100 }), { unitPrice: 250, policy: getCityTradePolicy(state, 2), tariffEvaded: 45 });
});

test('smuggle command previews and executes deterministically', () => {
  const state = { player: { currentCityId: 1, fame: 0 }, ledger: { liquid: 0, safe: 0, nextId: 1, entries: [] }, clock: { dayIndex: 0, year: 184, month: 1, day: 1 }, bag: { 1: { 1: 2 } }, worldSim: { wars: [{ targetCityId: 2 }], karma: { sin: 0 }, spies: {} }, rngState: 1, chronicle: [] };
  assert.match(previewSmuggleCommand(state, 'smuggle:2:1', 1), /linh thạch/);
  const result = executeSmuggleCommand(state, 'smuggle:2:1', 1);
  assert.equal(result.daysAdvanced, 1);
  assert.equal(state.bag[1][1], 1);
});

test('rumor enrichment and verification support true and false intel', () => {
  const rumor = enrichRumorIntel({ rngState: 2 }, { id: 1, kind: 'price', cityId: 2, claimDeltaPermille: 180 });
  assert.equal(typeof rumor.isTrue, 'boolean');
  const state = { ledger: { liquid: 100, safe: 0, nextId: 1, entries: [] }, clock: { dayIndex: 0, year: 184, month: 1, day: 1 }, player: { fame: 0 }, worldSim: { rumors: [{ id: 1, cityId: 2, kind: 'price', isTrue: false, claimDeltaPermille: 180, actualDeltaPermille: -40 }], spies: {}, karma: { sin: 0 } }, cityMarketShocks: {}, chronicle: [] };
  assert.equal(previewVerifyIntel(state, 1), '25 linh thạch, 1 ngày');
  const result = verifyIntelRumor(state, 1);
  assert.equal(result.verified, true);
  assert.equal(result.isTrue, false);
});
