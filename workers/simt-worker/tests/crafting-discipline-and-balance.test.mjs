import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { CraftingDiscipline, CRAFT_BALANCE, computeBalancedOdds, grantsMasterSeal, resolveTwoStage, stationGate } from '../src/modules/crafting/crafting-discipline.js';
import { DISCIPLINES, getDiscipline } from '../src/modules/crafting/registry.js';
import { FORGE } from '../src/modules/crafting/forge-discipline.js';
import { TALISMAN } from '../src/modules/crafting/talisman-discipline.js';
import { findItem } from '../src/modules/economy-data.js';

test('four crafting disciplines inherit the shared template and are registered singletons', () => {
  assert.deepEqual(Object.keys(DISCIPLINES).sort(), ['alchemy', 'cooking', 'forge', 'talisman']);
  for (const [code, discipline] of Object.entries(DISCIPLINES)) {
    assert.ok(discipline instanceof CraftingDiscipline, code);
    assert.equal(getDiscipline(code), discipline);
  }
  assert.equal(getDiscipline('missing'), null);
});

test('workshop modes trade success for masterwork and cap masterwork odds', () => {
  // Params stay below both success caps (98 / tier-3 cap 92) so the full -16 mode swing is visible.
  const steady = computeBalancedOdds({ minRealmTier: 3, stationTier: 2, rank: 2, guildRank: 1, masterworkBase: 52, mode: 'steady' });
  const infuse = computeBalancedOdds({ minRealmTier: 3, stationTier: 2, rank: 2, guildRank: 1, masterworkBase: 52, mode: 'infuse' });
  assert.ok(steady.successPct < CRAFT_BALANCE.highTierSuccessCap);
  assert.equal(infuse.successPct, steady.successPct - 16);
  assert.equal(infuse.masterworkPct, Math.min(60, steady.masterworkPct + 12));
  assert.ok(steady.masterworkPct <= CRAFT_BALANCE.masterworkCap);
  assert.ok(infuse.masterworkPct <= 60);
});

test('station gate blocks two tiers below and penalizes exactly one tier below', () => {
  assert.deepEqual(stationGate(0, 3), { blocked: true, penalty: 0, requiredTier: 2 });
  assert.equal(stationGate(0, 2).blocked, true);
  const blocked = computeBalancedOdds({ minRealmTier: 2, stationTier: 0 });
  assert.equal(blocked.stationBlocked, true);
  assert.equal(blocked.stationPenalty, 0);
  const odds = computeBalancedOdds({ minRealmTier: 2, stationTier: 1 });
  assert.equal(odds.stationBlocked, false);
  assert.equal(odds.stationPenalty, 12);
  // base 74 + station 5 + rank(1) 0 + steady 8 - penalty 12
  assert.equal(odds.successPct, 75);
  assert.equal(computeBalancedOdds({ minRealmTier: 1, stationTier: 0 }).stationPenalty, 12);
  assert.equal(computeBalancedOdds({ minRealmTier: 0, stationTier: 0 }).stationPenalty, 0);
  assert.equal(TALISMAN.code, 'talisman');
});

test('failure is Phế Khí with no item, reduced XP and a 30 percent essence roll; seals require masterwork', () => {
  assert.deepEqual(resolveTwoStage({ successPct: 60, masterworkPct: 60 }, { successRoll: 61, masterworkRoll: 1 }), { success: false, isMasterwork: false });
  assert.equal(FORGE.resolveOutcome({}, { odds: { successPct: 60, masterworkPct: 60, forgeTier: 3, guildRank: 4 } }, { successRoll: 61, salvageRoll: 20 }).xpRatio, 0.3);
  assert.equal(grantsMasterSeal({ isMasterwork: false, forgeTier: 3, guildRank: 5 }), false);
  assert.equal(grantsMasterSeal({ isMasterwork: true, forgeTier: 2, guildRank: 3 }), true);
  assert.equal(grantsMasterSeal({ isMasterwork: true, forgeTier: 2, guildRank: 1 }), false);
});

test('rare items are sold only at origin and epic/legendary purchases obey rolling caps', () => {
  const e = SimEngine.createNew({ campaignId: 'craft_scarcity', name: 'Hàn Lập', scenarioCode: '184', seed: 515 });
  const item = findItem(19); // legendary, origin cities are explicit in economy data
  e.state.player.currentCityId = item.originCityIds[0];
  e.state.ledger.liquid = 100000;
  const buy = (id, qty = 1) => e.executeCommand('market.stall', `buy:${id}`, qty);
  assert.equal(buy(item.id, 2).ok, false);
  assert.equal(buy(item.id).ok, true);
  assert.equal(buy(item.id).ok, false);
  const epic = findItem(9);
  e.state.player.currentCityId = epic.originCityIds[0];
  assert.equal(buy(epic.id, 2).ok, true);
  assert.equal(buy(epic.id).ok, false);
  e.state.clock.dayIndex += 10;
  assert.equal(buy(epic.id, 2).ok, true);
  e.state.player.currentCityId = 1;
  assert.equal(buy(item.id).ok, false);
});
