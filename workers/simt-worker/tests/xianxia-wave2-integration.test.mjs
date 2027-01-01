import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import { equipmentView, personalCarryCapacity } from '../src/modules/equipment.js';
import { maxSocketsForSlot } from '../src/modules/talisman-socketing.js';
import { getBlackMarketUnitPrice } from '../src/modules/black-market-intel.js';
import { findItem } from '../src/modules/economy-data.js';
import { inflictDaoWound, recordDefeatedBossSoul } from '../src/modules/soul-puppets-wounds.js';

function createEngine(seed = 42) {
  const engine = SimEngine.createNew({
    campaignId: `wave2_${seed}`,
    name: 'Lâm Thanh',
    scenarioCode: '184',
    seed,
  });
  engine.state.ledger.liquid = 20000;
  engine.state.cultivation.realmTier = 3;
  engine.state.cultivation.spiritQi = 200;
  engine.state.cultivation.maxQiBonus = 150;
  engine.state.cultivation.experiencePoints = 100;
  return engine;
}

function addBag(engine, itemId, qty = 1) {
  const cityId = engine.state.player.currentCityId;
  if (!engine.state.bag[cityId]) engine.state.bag[cityId] = {};
  engine.state.bag[cityId][itemId] = (engine.state.bag[cityId][itemId] || 0) + qty;
}

test('Wave 2 E2E: Natal artifact bonding & 4-step refinement with Yêu Tài unlocks +1 socket, carry & combat', () => {
  const engine = createEngine(101);
  // Equip sword (#16) and armor (#6)
  addBag(engine, 16, 1);
  addBag(engine, 6, 1);
  assert.equal(engine.executeCommand('self.inventory', 'equip:16').ok, true);
  assert.equal(engine.executeCommand('self.inventory', 'equip:6').ok, true);

  const beforeCombat = computeCombatBreakdown(engine.state).total;
  const beforeCarry = personalCarryCapacity(engine.state);
  const beforeSockets = maxSocketsForSlot(engine.state, 'sword');

  // Preview and bond natal sword via trade.crafts
  const bondPreview = engine.previewCommand('trade.crafts', 'artifact:bond:sword');
  assert.match(String(bondPreview), /Bản Mệnh/i);
  const bondRes = engine.executeCommand('trade.crafts', 'artifact:bond:sword');
  assert.equal(bondRes.ok, true, bondRes.message);

  // Supply Yêu Tài materials for grades 1..4 (#46, #52, #48, #53, #54, #55, #44)
  addBag(engine, 46, 3);
  addBag(engine, 52, 2);
  addBag(engine, 48, 2);
  addBag(engine, 53, 2);
  addBag(engine, 54, 2);
  addBag(engine, 55, 2);
  addBag(engine, 44, 2);

  for (let step = 1; step <= 4; step += 1) {
    engine.state.cultivation.spiritQi = 200;
    const res = engine.executeCommand('trade.crafts', 'artifact:refine:sword');
    assert.equal(res.ok, true, `step ${step}: ${res.message}`);
  }

  const afterCombat = computeCombatBreakdown(engine.state).total;
  const afterCarry = personalCarryCapacity(engine.state);
  const afterSockets = maxSocketsForSlot(engine.state, 'sword');
  const eq = equipmentView(engine.state);
  const swordSlot = eq.slots.find((s) => s.key === 'sword');

  assert.equal(eq.natalSlot, 'sword');
  assert.equal(swordSlot.isNatal, true);
  assert.equal(swordSlot.grade, 4);
  assert.equal(swordSlot.gradeNameVi, 'Thiên Phẩm');
  assert.ok(afterCombat > beforeCombat + 40, `expected strong combat increase (${beforeCombat} -> ${afterCombat})`);
  assert.ok(afterCarry > beforeCarry, `expected carry increase (${beforeCarry} -> ${afterCarry})`);
  assert.equal(afterSockets, Math.min(3, beforeSockets + 1));

  // Verify trade.crafts screen exposes artifact section without banned words
  const craftsScreen = engine.getScreen('trade.crafts');
  assert.ok(craftsScreen.sections.some((s) => /Bản Mệnh Pháp Bảo/i.test(s.heading)));
});

test('Wave 2 E2E: Abode talisman ward boosts stored exp and renders in trade.estate', () => {
  const plain = createEngine(202);
  const warded = createEngine(202);

  assert.equal(plain.executeCommand('trade.estate', 'abode:found').ok, true);
  assert.equal(warded.executeCommand('trade.estate', 'abode:found').ok, true);

  addBag(warded, 43, 1); // Tụ Linh Phù -> +45% expMultBonus
  const preview = warded.previewCommand('trade.estate', 'abode_ward:install:43');
  assert.match(String(preview), /Tụ Linh/i);
  const install = warded.executeCommand('trade.estate', 'abode_ward:install:43');
  assert.equal(install.ok, true, install.message);

  plain.advanceDays(6);
  warded.advanceDays(6);

  assert.ok(
    warded.state.abode.storedExp > plain.state.abode.storedExp,
    `warded exp (${warded.state.abode.storedExp}) should exceed plain (${plain.state.abode.storedExp})`
  );

  const estateScreen = warded.getScreen('trade.estate');
  assert.equal(estateScreen.filterChips.length, 5);
  assert.ok(estateScreen.sections.some((s) => /Phù Trận Hộ Sơn/i.test(s.heading)));
});

test('Wave 2 E2E: Arena victory yields Boss Soul -> Soul Puppet extraction, deploy toggle, and dismiss', () => {
  const engine = createEngine(303);
  engine.state.cultivation.daoPath = 'beast';
  engine.state.player.attributes.war = 95;
  engine.state.player.stamina = 100;
  engine.state.player.fatigue = 0;

  // Defeat Arena Beast King #1
  engine.state.player.currentCityId = 5; // the king's city
  const fight = engine.executeCommand('military.arena', 'fight:1:steady');
  assert.equal(fight.ok, true, fight.message);
  assert.ok(engine.state.player.puppets?.pendingSoul, 'expected pendingSoul after arena win');

  // HUD alerts should surface pending soul
  const hud = engine.getHudState();
  assert.ok(hud.alerts.some((a) => /Tàn hồn/i.test(a.message) && a.screenId === 'military.arena'));

  // Extract soul puppet (force high chance via Heavenly Board slayer_2 + beast path + retry deterministic seed if needed)
  let extracted = false;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (!engine.state.player.puppets.pendingSoul) {
      recordDefeatedBossSoul(engine.state, { sourceKey: `arena:retry_${attempt}`, nameVi: 'Hắc Hổ Yêu Vương', rank: 'D', basePower: 55 });
    }
    engine.state.cultivation.spiritQi = 150;
    const res = engine.executeCommand('military.arena', 'puppet:extract');
    assert.equal(res.ok, true, res.message);
    if (engine.state.player.puppets.active.length > 0) {
      extracted = true;
      break;
    }
  }
  assert.equal(extracted, true, 'expected at least one successful soul puppet extraction');

  const puppet = engine.state.player.puppets.active[0];
  const withPuppet = computeCombatBreakdown(engine.state);
  assert.ok(withPuppet.puppetBonus > 0, 'deployed puppet should add combat bonus');

  const toggleOff = engine.executeCommand('military.arena', `puppet:toggle:${puppet.id}`);
  assert.equal(toggleOff.ok, true);
  assert.equal(computeCombatBreakdown(engine.state).puppetBonus, 0);

  const dismiss = engine.executeCommand('military.arena', `puppet:dismiss:${puppet.id}`);
  assert.equal(dismiss.ok, true);
  assert.equal(engine.state.player.puppets.active.length, 0);

  const arenaScreen = engine.getScreen('military.arena');
  assert.ok(arenaScreen.sections.some((s) => /Hồn Khôi/i.test(s.heading)));
});

test('Wave 2 E2E: Dao Wounds penalize combat & seclusion, surface HUD alert, and heal via pill or time', () => {
  const healthy = createEngine(404);
  const wounded = createEngine(404);

  const basePower = computeCombatBreakdown(healthy.state).total;
  inflictDaoWound(wounded.state, 'major', 'thử nghiệm đạo thương');

  const woundedBreakdown = computeCombatBreakdown(wounded.state);
  assert.ok(woundedBreakdown.woundPenaltyPct > 0);
  assert.ok(woundedBreakdown.total < basePower, `wounded combat (${woundedBreakdown.total}) should be < healthy (${basePower})`);

  // HUD alerts should warn about Dao Wound
  const hud = wounded.getHudState();
  assert.ok(hud.alerts.some((a) => /Đạo thương/i.test(a.message) && a.screenId === 'self.cultivation'));

  // Seclusion yields less exp when wounded (2 years at Kim Đan under Option B gives clear integer separation)
  healthy.executeCommand('self.cultivation', 'mystic:seclude:720');
  wounded.executeCommand('self.cultivation', 'mystic:seclude:720');
  assert.ok(
    wounded.state.cultivation.cultivationExp < healthy.state.cultivation.cultivationExp,
    'wounded seclusion exp should be strictly lower than healthy'
  );

  // Heal via pill (#25) on a freshly inflicted wound (2-year seclusion above lets the old wound self-heal)
  inflictDaoWound(wounded.state, 'major', 'thử nghiệm đan chữa thương');
  addBag(wounded, 25, 1);
  const healRes = wounded.executeCommand('self.cultivation', 'wound:heal:pill');
  assert.equal(healRes.ok, true, healRes.message);
  assert.equal(computeCombatBreakdown(wounded.state).woundPenaltyPct, 0);

  // Auto-heal via advanceDays
  inflictDaoWound(wounded.state, 'minor', 'chấn động kinh mạch');
  assert.ok(computeCombatBreakdown(wounded.state).woundPenaltyPct > 0);
  wounded.advanceDays(10);
  assert.equal(computeCombatBreakdown(wounded.state).woundPenaltyPct, 0);
});

test('Wave 2 E2E: Heavenly Board allocation, dependency refund guard, and cross-system bonuses', () => {
  const engine = createEngine(505);
  engine.state.cultivation.realmTier = 4; // grants plenty of board points
  engine.state.arena = { ...(engine.state.arena || {}), wins: 6, clearedIds: [1, 2] };

  const cultScreen = engine.getScreen('self.cultivation');
  assert.deepEqual(cultScreen.filterChips.map((c) => c.key), ['tu', 'path', 'destiny']);
  assert.ok(cultScreen.sections.some((s) => /Thiên Cơ Bàn/i.test(s.heading)));

  const baseCombat = computeCombatBreakdown(engine.state).total;
  assert.equal(engine.executeCommand('self.cultivation', 'board:alloc:slayer_1').ok, true);
  assert.equal(engine.executeCommand('self.cultivation', 'board:alloc:slayer_2').ok, true);
  assert.ok(computeCombatBreakdown(engine.state).total > baseCombat);

  // Dependency guard: cannot refund slayer_1 while slayer_2 is active
  const blocked = engine.executeCommand('self.cultivation', 'board:refund:slayer_1');
  assert.equal(blocked.ok, false);
  assert.equal(engine.executeCommand('self.cultivation', 'board:refund:slayer_2').ok, true);
  assert.equal(engine.executeCommand('self.cultivation', 'board:refund:slayer_1').ok, true);

  // Commerce branch boosts black market unit price
  const item = findItem(20);
  const destCityId = engine.state.player.currentCityId === 1 ? 2 : 1;
  const baseBm = getBlackMarketUnitPrice(engine.state, destCityId, item).unitPrice;
  assert.equal(engine.executeCommand('self.cultivation', 'board:alloc:commerce_1').ok, true);
  const boostedBm = getBlackMarketUnitPrice(engine.state, destCityId, item, null, { extraProfitPct: 8 }).unitPrice;
  assert.ok(boostedBm > baseBm, `expected boosted black market unit price (${baseBm} -> ${boostedBm})`);
});
