import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../src/worker.js';
import { clearMemoryStores } from '../src/storage.js';
import { createCampaignState } from '../src/core/state.js';
import { SimEngine } from '../src/modules/engine.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import { getCityItemPrice } from '../src/modules/economy.js';
import { ITEMS, findItem } from '../src/modules/economy-data.js';
import { ARENA_CHALLENGES, HERO_NPCS } from '../src/modules/character-data.js';
import { CITIES, FACTIONS, SCENARIOS } from '../src/core/world-data.js';
import { getEraTitle } from '../src/core/clock.js';
import { evaluateBreakthrough } from '../src/modules/world-mystic.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workerRoot = path.resolve(__dirname, '..');

function req(urlPath, method = 'GET', body = null, clientId = 'synergy_01') {
  const headers = { 'X-SimT-Client': clientId };
  let payload;
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return new Request(`https://simt.workers.dev${urlPath}`, { method, headers, body: payload });
}

test('sync-assets.mjs is non-destructive and decoupled from C# host', async () => {
  const script = await fs.readFile(path.join(workerRoot, 'scripts', 'sync-assets.mjs'), 'utf8');
  const codeOnly = script.replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(codeOnly, /SimT\.Host\.Web/);
  assert.doesNotMatch(codeOnly, /fs\.rm\s*\(/);
  assert.doesNotMatch(codeOnly, /thien_ha\.webp/);

  const html = await fs.readFile(path.join(workerRoot, 'public', 'index.html'), 'utf8');
  assert.match(html, /Cửu Châu Huyền Lục/);
  assert.doesNotMatch(html, /Một Ngày Ở Tam Quốc/);
});

test('Stroll merchant offer uses offer/leave cleanly and returns updated map', async () => {
  const engine = SimEngine.createNew({ campaignId: 'cmp_stroll', name: 'Đạo Nhân', scenarioCode: '184', seed: 42 });
  const state = engine.state;
  state.pendingStroll = {
    eventType: 'MarketBargain',
    locationName: 'Đông Thị',
    cityId: state.player.currentCityId,
    offers: [{ itemId: 1, itemName: 'Gạo Linh Điền', quantity: 2, unitPrice: 10, marketPrice: 12 }],
    choices: [{ key: 'offer:1', label: 'Mua', description: '', costSummary: '20 linh thạch', isRecommended: true }]
  };

  const bought = engine.resolveStrollChoice('offer', '1');
  assert.equal(bought.ok, true);
  assert.ok(bought.map && Array.isArray(bought.map.cities));
  assert.equal(state.pendingStroll, null);

  state.pendingStroll = {
    eventType: 'MarketBargain',
    locationName: 'Đông Thị',
    cityId: state.player.currentCityId,
    offers: [],
    choices: []
  };
  const left = engine.resolveStrollChoice('leave', null);
  assert.equal(left.ok, true);
  assert.ok(left.map);
  assert.equal(state.pendingStroll, null);
});

test('Breakthrough uses tribulationTarget, awards destinyPoint, and applies backlash on failure', () => {
  const engine = SimEngine.createNew({ campaignId: 'cmp_bt', name: 'Tu Sĩ', scenarioCode: '184', seed: 99 });
  const state = engine.state;
  // Advance to tier 1 first (target 48)
  state.cultivation.cultivationExp = 120;
  state.player.attributes.wil = 55;
  state.player.attributes.int = 55;
  state.player.attributes.con = 55;
  const dpBefore = state.player.destinyPoints;
  const okRes = engine.executeCommand('world.map', 'mystic:breakthrough');
  assert.equal(okRes.ok, true);
  assert.equal(state.cultivation.realmTier, 1);
  assert.equal(state.player.destinyPoints, dpBefore + 1);

  // Set low stats + low foundation + high heart demon for tier 1 -> 2 (target 64) to confirm real tribulation failure + backlash
  state.cultivation.cultivationExp = 320;
  state.cultivation.spiritQi = 20;
  state.cultivation.foundation = 50;
  state.cultivation.heartDemon = 40;
  state.player.attributes.wil = 40;
  state.player.attributes.int = 40;
  state.player.attributes.con = 40;
  const failRes = engine.executeCommand('world.map', 'mystic:breakthrough');
  assert.equal(failRes.ok, true);
  assert.equal(state.cultivation.realmTier, 1);
  assert.equal(state.cultivation.breakthroughAttempts, 1);
  assert.equal(state.cultivation.spiritQi, 10);
  assert.ok(state.player.fatigue >= 12);
});

test('Combat reflects retainer stats, learned skills, gear, qi stance, and arena cooldown', () => {
  const lowHero = HERO_NPCS.reduce((a, b) => (a.stats.war + a.stats.ldr < b.stats.war + b.stats.ldr ? a : b));
  const highHero = HERO_NPCS.reduce((a, b) => (a.stats.war + a.stats.ldr > b.stats.war + b.stats.ldr ? a : b));

  const sLow = createCampaignState({ campaignId: 'c1', scenarioCode: '184' });
  sLow.social.retainers.push({ npcId: lowHero.id, loyalty: 70 });
  const sHigh = createCampaignState({ campaignId: 'c2', scenarioCode: '184' });
  sHigh.social.retainers.push({ npcId: highHero.id, loyalty: 70 });
  assert.ok(computeCombatBreakdown(sHigh).retainerBonus > computeCombatBreakdown(sLow).retainerBonus);

  // Gear + learned skills boost power
  const base = computeCombatBreakdown(sLow).total;
  const cityId = sLow.player.currentCityId;
  sLow.bag[cityId][16] = 1; // sword_blank +12
  sLow.bag[cityId][6] = 1;  // dark_iron_armor +10
  const geared = SimEngine.fromSnapshot(sLow);
  assert.equal(geared.executeCommand('self.inventory', 'equip:16').ok, true);
  assert.equal(geared.executeCommand('self.inventory', 'equip:6').ok, true);
  geared.state.social.learnedSkills.push({ code: 'test_skill', nameVi: 'Kiếm Pháp' }); // +6
  assert.equal(computeCombatBreakdown(geared.state).total, base + 28);
  Object.assign(sLow, geared.state);

  // Qi stance spends 20 qi and sets 3-day cooldown on that boss
  const engine = SimEngine.fromSnapshot(sLow);
  engine.state.cultivation.spiritQi = 25;
  const fight = engine.executeCommand('military.arena', 'fight:1:qi');
  assert.equal(fight.ok, true, fight.message);
  // 25 starting Qi - 20 Ngự Khí cost + 6 first-clear reward = 11
  assert.equal(engine.state.cultivation.spiritQi, 11);

  const retry = engine.executeCommand('military.arena', 'fight:1:steady');
  assert.equal(retry.ok, false);
  assert.equal(retry.errorCode, 'arena.cooldown');

  // crimson_spirit_horse reduces travel days and increases carry capacity
  const travelBase = engine.getMapScene().cities.find((c) => c.id === 1).quotes.find((q) => q.modeKey === 'walk');
  engine.state.bag[cityId][7] = 1;
  assert.equal(engine.executeCommand('self.inventory', 'equip:7').ok, true);
  const travelHorse = engine.getMapScene().cities.find((c) => c.id === 1).quotes.find((q) => q.modeKey === 'walk');
  assert.ok(travelHorse.carryCapacity > travelBase.carryCapacity);
  assert.ok(travelHorse.actualDays <= travelBase.actualDays);
});

test('Crafting channels qi for fee discount, frontier origins discount, spies & rumors wire to economy', () => {
  const engine = SimEngine.createNew({ campaignId: 'cmp_econ', scenarioCode: '184', seed: 7 });
  const state = engine.state;
  const cityId = state.player.currentCityId;

  // Frontier city #30 (Doanh Châu) has origin discount on foundation_pill (12)
  const trucCo = findItem(12);
  assert.ok(trucCo.originCityIds.includes(30));

  // Spies level 2+ raise sell price and discount sabotage
  const basePrice = getCityItemPrice(state, cityId, findItem(1));
  state.worldSim.spies[cityId] = { level: 3, placedDay: state.clock.dayIndex };
  const spyPrice = getCityItemPrice(state, cityId, findItem(1));
  assert.ok(spyPrice.sellPrice >= basePrice.sellPrice);

  // Crafting spends qi and grants cultivationExp
  state.bag[cityId][5] = 1;
  state.bag[cityId][13] = 1;
  state.cultivation.spiritQi = 20;
  const expBefore = state.cultivation.cultivationExp;
  state.player.alchemy = { ...(state.player.alchemy ?? {}), learnedRecipeIds: [1], mustLearn: true };
  const craftRes = engine.executeCommand('professions.trades', 'craft:1');
  assert.equal(craftRes.ok, true, craftRes.message);
  assert.ok(state.cultivation.cultivationExp > expBefore);
  assert.equal(state.cultivation.spiritQi, 15);

  // Negative room.exp guard when cultivationExp > 2500
  state.cultivation.cultivationExp = 2600;
  state.bag[cityId][10] = 1; // qi_refining_pill (exp only)
  const useRes = engine.executeCommand('market.stall', 'use:10', 1);
  assert.equal(useRes.ok, false);
  assert.equal(useRes.errorCode, 'economy.cannot_use');
  assert.equal(state.cultivation.cultivationExp, 2600);
});

test('Exploit guards: chat cooldown, train_root exertion, playerStall no arbitrage, ambitions visible', async () => {
  clearMemoryStores();
  await worker.fetch(req('/api/saves', 'POST', { name: 'Kiểm Sát', scenarioCode: '184' }));

  const chat1 = await (await worker.fetch(req('/api/commands', 'POST', { screenId: 'social.heroes', commandId: 'chat:1' }))).json();
  assert.equal(chat1.ok, true);
  const chat2 = await (await worker.fetch(req('/api/commands', 'POST', { screenId: 'social.heroes', commandId: 'chat:1' }))).json();
  assert.equal(chat2.ok, false);
  assert.equal(chat2.errorCode, 'social.chat_cooldown');

  // train_root advances at least 1 day when paid
  const train = await (await worker.fetch(req('/api/commands', 'POST', { screenId: 'self.cultivation', commandId: 'train_root', quantity: 1 }))).json();
  assert.equal(train.ok, true);
  assert.equal(train.daysAdvanced, 1);

  // self.cultivation includes the 4 Endgame Ambitions
  const cultScreen = await (await worker.fetch(req('/api/screens/self.cultivation'))).json();
  const ambitionRows = cultScreen.sections.flatMap((s) => s.rows || []).filter((r) => /Tiên Đạo Phi Thăng|Linh Mạch Thông Thiên|Tông Môn Chí Tôn|Vạn Yêu Chinh Phạt/.test(r.title || r.cells?.[0] || ''));
  assert.equal(ambitionRows.length, 4);

  // self.journal includes the 3-step Starter Guide
  const journal = await (await worker.fetch(req('/api/screens/self.journal'))).json();
  assert.ok(journal.sections.some((s) => s.heading.includes('Đạo Lộ Tân Thủ')));

  // Rumors produce actionable cityMarketShocks
  const rumor = await (await worker.fetch(req('/api/commands', 'POST', { screenId: 'society.espionage', commandId: 'buy_rumor', quantity: 3 }))).json();
  assert.equal(rumor.ok, true);

  // Player stall list price stays below buy price for same-city goods
  const stall = await (await worker.fetch(req('/api/screens/market.player_stall'))).json();
  const bagRow = stall.sections[1].rows[0];
  assert.ok(bagRow && bagRow.details[1].value.includes('giá thu mua'));

  // Player bank exposes every settlement for branch expansion
  const bank = await (await worker.fetch(req('/api/screens/market.player_bank'))).json();
  assert.equal(bank.sections[0].rows.length, CITIES.length);
});

test('100% Xuanhuan lore sync: zero Three Kingdoms names in catalogs', () => {
  const forbidden = ['Gia Cát', 'Quan Vũ', 'Tào Tháo', 'Lưu Bị', 'Lữ Bố', 'Điêu Thuyền', 'Tôn Quyền', 'Lạc Dương', 'Hoàng Cân', 'Tào Mạnh Đức', 'Lưu Huyền Đức', 'Tôn Trọng Mưu', 'Cam Ninh', 'Lục Tốn', 'Chu Thái', 'Khương Bá Ước'];
  const corpus = JSON.stringify({
    factions: FACTIONS,
    cities: CITIES,
    scenarios: SCENARIOS,
    heroes: HERO_NPCS,
    arena: ARENA_CHALLENGES,
    items: ITEMS,
    eras: [getEraTitle(184), getEraTitle(190), getEraTitle(208), getEraTitle(220)]
  });
  for (const term of forbidden) {
    assert.ok(!corpus.includes(term), `Found legacy Three Kingdoms name '${term}' in Xuanhuan catalogs`);
  }
});

test('Sub-stage progression, spirit root evolution, pill toxicity, purify, and 4-mode breakthrough', () => {
  const engine = SimEngine.createNew({ campaignId: 'cmp_xianxia', scenarioCode: '184', seed: 101 });
  const state = engine.state;
  const cityId = state.player.currentCityId;

  // Spirit root upgrades via destiny perk
  const rootBefore = state.cultivation.rootGrade;
  const unlock = engine.executeCommand('player.destiny', 'unlock:heavenly_root');
  assert.equal(unlock.ok, true, unlock.message);
  assert.equal(state.cultivation.rootGrade, 4);
  assert.ok(state.cultivation.rootGrade > rootBefore);

  // Sub-stage advances from 0 -> 2+ and boosts maxStamina
  const maxStamBefore = state.player.maxStamina;
  state.bag[cityId][10] = 2; // qi_refining_pill (+45 exp, adds toxicity)
  const use1 = engine.executeCommand('market.stall', 'use:10', 2);
  assert.equal(use1.ok, true, use1.message);
  assert.ok(state.cultivation.subStage >= 2);
  assert.ok(state.player.maxStamina > maxStamBefore);
  assert.ok(state.cultivation.pillToxicity >= 20);

  // Purify reduces toxicity and heart demon, increases foundation
  state.cultivation.heartDemon = 30;
  state.cultivation.foundation = 70;
  const purify = engine.executeCommand('world.map', 'mystic:purify');
  assert.equal(purify.ok, true, purify.message);
  assert.ok(state.cultivation.pillToxicity < 20);
  assert.equal(state.cultivation.heartDemon, 10);
  assert.equal(state.cultivation.foundation, 82);

  // clear_mind_pill purges heart demon and toxicity
  state.bag[cityId][25] = 1;
  state.cultivation.heartDemon = 20;
  state.cultivation.pillToxicity = 20;
  const clean = engine.executeCommand('market.stall', 'use:25', 1);
  assert.equal(clean.ok, true, clean.message);
  assert.equal(state.cultivation.heartDemon, 0);
  assert.equal(state.cultivation.pillToxicity, 0);

  // Dao breakthrough guarantees Thiên Đạo Phẩm & +2 destinyPoints
  state.cultivation.cultivationExp = 120;
  state.cultivation.foundation = 90;
  state.cultivation.heartDemon = 0;
  state.cultivation.daoInsights = 3;
  const dpBefore = state.player.destinyPoints;
  const forecast = evaluateBreakthrough(state);
  assert.equal(forecast.ready, true);
  const btDao = engine.executeCommand('world.map', 'mystic:breakthrough:dao');
  assert.equal(btDao.ok, true, btDao.message);
  assert.equal(state.cultivation.realmTier, 1);
  assert.equal(state.cultivation.realmQualities[0].quality, 'Thiên Đạo Phẩm');
  assert.equal(state.player.destinyPoints, dpBefore + 2);

  // Pill breakthrough consumes foundation_pill (12)
  state.cultivation.cultivationExp = 320;
  state.bag[cityId][12] = 1;
  const btPill = engine.executeCommand('world.map', 'mystic:breakthrough:pill');
  assert.equal(btPill.ok, true, btPill.message);
  assert.equal(state.cultivation.realmTier, 2);
  assert.equal(state.bag[cityId][12] || 0, 0);
});

test('4 Dao paths unlock at realmTier >= 1 and apply real mechanical effects', () => {
  const eSword = SimEngine.createNew({ campaignId: 'p_sword', scenarioCode: '184', seed: 1 });
  // Locked at Phàm Nhân
  const locked = eSword.executeCommand('self.cultivation', 'choose_path:sword');
  assert.equal(locked.ok, false);
  assert.equal(locked.errorCode, 'dao.locked');

  eSword.state.cultivation.realmTier = 1;
  const baseCombat = computeCombatBreakdown(eSword.state).total;
  const picked = eSword.executeCommand('self.cultivation', 'choose_path:sword');
  assert.equal(picked.ok, true, picked.message);
  assert.ok(computeCombatBreakdown(eSword.state).total > baseCombat);
  // Cannot choose twice
  assert.equal(eSword.executeCommand('self.cultivation', 'choose_path:alchemy').ok, false);

  // Alchemy halves pill toxicity
  const eAlch = SimEngine.createNew({ campaignId: 'p_alch', scenarioCode: '184', seed: 2 });
  eAlch.state.cultivation.realmTier = 1;
  assert.equal(eAlch.executeCommand('self.cultivation', 'choose_path:alchemy').ok, true);
  eAlch.state.bag[eAlch.state.player.currentCityId][10] = 1;
  assert.equal(eAlch.executeCommand('market.stall', 'use:10', 1).ok, true);
  assert.equal(eAlch.state.cultivation.pillToxicity, 5);

  // Formation discounts teleport Qi cost
  const eForm = SimEngine.createNew({ campaignId: 'p_form', scenarioCode: '184', seed: 3 });
  eForm.state.cultivation.realmTier = 1;
  const tpBefore = eForm.getMapScene().mystic.teleport.qiCost;
  assert.equal(eForm.executeCommand('self.cultivation', 'choose_path:formation').ok, true);
  assert.ok(eForm.getMapScene().mystic.teleport.qiCost < tpBefore);
});
