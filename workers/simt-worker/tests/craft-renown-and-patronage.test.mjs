import test from 'node:test';
import assert from 'node:assert/strict';
import { CRAFT_DISCIPLINES, computeCraftRenown, ensureCraftRenownState, executeCraftRequestCommand, previewCraftRequestCommand } from '../src/modules/craft-renown.js';
import { registerCraftedProvenance, transferProvenanceToNpc, recordNpcWieldedDeed, getNpcWieldedCombatBonus, renderWeaponLegendsSection } from '../src/modules/gear-provenance.js';
import { renderCraftsHub } from '../src/modules/hubs/trade-hubs.js';
import { SimEngine } from '../src/modules/engine.js';

test('craft renown initializes and computes all four disciplines', () => {
  const state = { player: { fame: 600 }, bag: {} };
  ensureCraftRenownState(state);
  for (const discipline of CRAFT_DISCIPLINES) {
    const result = computeCraftRenown(state, discipline);
    assert.equal(typeof result.score, 'number');
    assert.ok(result.score >= 0 && result.score <= 100);
  }
});

test('abandoning an escrow request never grants material to the player', () => {
  const state = { clock: { dayIndex: 10 }, bag: {}, ledger: { cash: 1000 }, player: {} };
  const c = ensureCraftRenownState(state);
  c.requests.push({ id: 'cr_test', npcId: 1, npcNameVi: 'Khách', discipline: 'forging', status: 'active', escrowMaterial: { itemId: 7, qty: 3, refValue: 50 } });
  executeCraftRequestCommand(state, 'craft_req:abandon:cr_test');
  assert.equal(state.bag[7], undefined);
});

test('accept, haggle, decline, flawed delivery and escrow resolution keep bounded state', () => {
  const state = { clock: { dayIndex: 20 }, rngState: 123, bag: {}, ledger: { cash: 1000 }, player: { fame: 100, attributes: { cha: 80 } }, social: { affinity: {} } };
  const c = ensureCraftRenownState(state);
  const seed = (id, status = 'pending') => c.requests.push({ id, npcId: 1, npcNameVi: 'Khách', patronTier: 'elder', discipline: 'cooking', itemId: 60, qty: 1, status, rewardCash: 100, rewardFame: 8, rewardGuildXp: 5, escrowMaterial: { itemId: 7, qty: 3, refValue: 50 }, isDemonic: true });
  seed('accept'); executeCraftRequestCommand(state, 'craft_req:accept:accept');
  assert.equal(c.requests[0].status, 'active'); assert.equal(state.bag[7], undefined);
  executeCraftRequestCommand(state, 'craft_req:haggle:accept'); assert.ok(c.requests[0].rewardCash >= 100);
  seed('flawed', 'active'); executeCraftRequestCommand(state, 'craft_req:deliver_flawed:flawed'); assert.equal(c.requests[1].status, 'failed');
  seed('decline'); executeCraftRequestCommand(state, 'craft_req:decline:decline'); assert.equal(c.requests[2].status, 'declined');
  seed('comp', 'active'); const before = state.ledger.cash; executeCraftRequestCommand(state, 'craft_req:compensate:comp'); assert.equal(state.ledger.cash, before - 75); assert.equal(state.bag[7], undefined);
});

test('NPC wielded legend deed grants half tier fame and appears in hall', () => {
  const state = { player: { name: 'Thợ Rèn', fame: 0 }, clock: { dayIndex: 1 }, bag: {} };
  const record = registerCraftedProvenance(state, { itemId: 36, masterSeal: true, makerName: 'Thợ Rèn' });
  record.fameScore = 59;
  transferProvenanceToNpc(state, record, { npcId: 1, npcNameVi: 'Kiếm Khách' });
  recordNpcWieldedDeed(state, 1, { summary: 'Chiến thắng', fameDelta: 3 });
  assert.equal(state.player.fame, 7);
  assert.ok(getNpcWieldedCombatBonus(state, 1) > 0);
  assert.ok(JSON.stringify(renderWeaponLegendsSection(state)).includes('Đang ở tay Kiếm Khách'));
});

test('trade.crafts retains exactly six category chips', () => {
  const engine = SimEngine.createNew({ campaignId: 'renown_chips', scenarioCode: '184', seed: 11 });
  const screen = renderCraftsHub(engine.state);
  assert.equal(screen.filterChips.filter((chip) => chip.key !== 'all').length, 6);
  assert.equal(screen.filterChips.length, 7);
  assert.ok(screen.filterChips.some(c => c.key === 'commission'));
});

test('craft_req commands route through SimEngine preview and execute', () => {
  const engine = SimEngine.createNew({ campaignId: 'renown_routes', scenarioCode: '184', seed: 11 });
  const c = ensureCraftRenownState(engine.state);
  c.requests.push({ id: 'cr_route', npcId: 1, npcNameVi: 'Khách', discipline: 'forging', itemId: 36, qty: 1, status: 'pending', rewardCash: 50, rewardFame: 2, rewardGuildXp: 1 });
  const preview = engine.previewCommand('trade.crafts', 'craft_req:accept:cr_route');
  assert.equal(typeof preview, 'string');
  assert.equal(preview, previewCraftRequestCommand(engine.state, 'craft_req:accept:cr_route'));
  const missing = engine.executeCommand('trade.crafts', 'craft_req:accept:missing');
  assert.equal(missing.ok, false);
  assert.equal(missing.errorCode, 'craft_request.invalid');
  const accepted = engine.executeCommand('trade.crafts', 'craft_req:accept:cr_route');
  assert.equal(accepted.ok, true, accepted.message);
  assert.equal(accepted.daysAdvanced, 0);
  assert.equal(c.requests.find((r) => r.id === 'cr_route').status, 'active');
});
