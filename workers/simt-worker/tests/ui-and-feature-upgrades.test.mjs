import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { clearMemoryStores } from '../src/storage.js';
import { SimEngine } from '../src/modules/engine.js';
import { STARTER_VILLAGE_IDS } from '../src/core/world-data.js';
import { getBestExportHint, getCityBestTradeHint } from '../src/modules/economy.js';
import { ITEMS } from '../src/modules/economy-data.js';

function req(urlPath, method = 'GET', body = null, clientId = 'ui_upg_01') {
  const headers = { 'X-SimT-Client': clientId };
  let payload;
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return new Request(`https://simt.workers.dev${urlPath}`, { method, headers, body: payload });
}

test('Name + Gender start spawns randomly in a Starter Village and Worker saves list returns enriched metadata', async () => {
  const male = SimEngine.createNew({ campaignId: 'g_m', scenarioCode: '184', seed: 10, gender: 'male' });
  assert.equal(male.state.player.gender, 'male');
  assert.equal(male.state.player.honorificVi, 'Đạo Hữu');
  assert.ok(STARTER_VILLAGE_IDS.includes(male.state.player.currentCityId));

  const female = SimEngine.createNew({ campaignId: 'g_f', scenarioCode: '184', seed: 11, gender: 'female' });
  assert.equal(female.state.player.gender, 'female');
  assert.equal(female.state.player.honorificVi, 'Tiên Tử');
  assert.ok(STARTER_VILLAGE_IDS.includes(female.state.player.currentCityId));

  clearMemoryStores();
  const createRes = await worker.fetch(req('/api/saves', 'POST', { name: 'Thanh Liên', scenarioCode: '184', gender: 'female' }), {});
  assert.equal(createRes.status, 200);
  const hud = await createRes.json();
  assert.equal(hud.gender, 'female');
  assert.equal(hud.honorificVi, 'Tiên Tử');

  const savesRes = await worker.fetch(req('/api/saves'), {});
  const saves = await savesRes.json();
  assert.equal(saves.length, 1);
  assert.equal(saves[0].gender, 'female');
  assert.ok(saves[0].startCityNameVi);
  assert.equal(saves[0].generation, 1);
  assert.ok(saves[0].realmNameVi);
});

test('trade.bazaar puts Market first, exposes arbitrage export hints, and includes filterChips', () => {
  const e = SimEngine.createNew({ campaignId: 'baz_fix', scenarioCode: '184', seed: 22 });
  const bazaar = e.getScreen('trade.bazaar');
  assert.equal(bazaar.layout, 'trade-workspace');
  assert.equal(bazaar.sections[0].viewMode, 'ItemGrid');
  assert.ok(Array.isArray(bazaar.filterChips) && bazaar.filterChips.length === 4);

  const hint = getBestExportHint(e.state, e.state.player.currentCityId, ITEMS[2]);
  assert.ok(hint === null || (hint.marginPct > 0 && hint.destCityNameVi));
  const cityHint = getCityBestTradeHint(e.state, e.state.player.currentCityId);
  assert.equal(typeof cityHint, 'string');

  const map = e.getMapScene();
  assert.ok('bestTradeHintVi' in map.cities[0]);
  const withHeroes = map.cities.find((c) => c.presentHeroes.length > 0);
  assert.ok(withHeroes);
  assert.ok(withHeroes.presentHeroes[0].nameVi);
  assert.ok(withHeroes.presentHeroes[0].id);
});

test('Batch QoL: harvest_all, claim_all_letters, claim_starter_reward, arena odds, and screen filterChips', () => {
  const e = SimEngine.createNew({ campaignId: 'qol_1', scenarioCode: '184', seed: 33 });
  const cityId = e.state.player.currentCityId;

  // harvest_all harvests multiple ready plots in 1 action
  e.state.farms[0].cityId = cityId;
  e.state.farms[0].rented = true;
  e.state.farms[0].seedId = 1;
  e.state.farms[0].plantedDayIndex = e.state.clock.dayIndex - 10;
  e.state.farms[1].cityId = cityId;
  e.state.farms[1].rented = true;
  e.state.farms[1].seedId = 3;
  e.state.farms[1].plantedDayIndex = e.state.clock.dayIndex - 12;

  const estateBefore = e.getScreen('trade.estate');
  assert.ok(estateBefore.commands.some((c) => c.id === 'harvest_all'));
  const hRes = e.executeCommand('trade.estate', 'harvest_all');
  assert.equal(hRes.ok, true, hRes.message);
  assert.equal(e.state.farms[0].seedId, null);
  assert.equal(e.state.farms[1].seedId, null);

  // claim_all_letters claims multiple gift letters at once
  e.state.social.affinity[1] = 40;
  e.state.social.affinity[2] = 40;
  e.state.worldSim.letters.push(
    { id: 101, dayIndex: e.state.clock.dayIndex, senderNpcId: 1, senderNameVi: 'A', subjectVi: 'S1', bodyVi: 'B1', giftCash: 50, claimed: false, read: false },
    { id: 102, dayIndex: e.state.clock.dayIndex, senderNpcId: 2, senderNameVi: 'B', subjectVi: 'S2', bodyVi: 'B2', giftCash: 70, claimed: false, read: false }
  );
  const lettersScreen = e.getScreen('social.letters');
  assert.ok(lettersScreen.commands.some((c) => c.id === 'claim_all_letters'));
  const cashBefore = e.state.ledger.liquid;
  const cRes = e.executeCommand('social.letters', 'claim_all_letters');
  assert.equal(cRes.ok, true, cRes.message);
  assert.equal(e.state.ledger.liquid, cashBefore + 120);

  // claim_starter_reward works once 3/3 steps are done
  assert.equal(e.executeCommand('trade.bazaar', 'buy:1', 1).ok, true);
  e.state.cultivation.cultivationExp = 10;
  e.state.social.affinity[1] = 5;
  const cashPreStarter = e.state.ledger.liquid;
  const sRes = e.executeCommand('self.journal', 'claim_starter_reward');
  assert.equal(sRes.ok, true, sRes.message);
  assert.equal(e.state.ledger.liquid, cashPreStarter + 150);
  assert.equal(e.state.starterRewardClaimed, true);

  // Arena shows win odds
  const arena = e.getScreen('military.arena');
  const kings = arena.sections.find((s) => s.heading === 'Yêu Vương các phương');
  assert.ok(kings.rows.every((row) => row.details.some((d) => d.label === 'Tỷ lệ thắng')));

  // Filter chips present across upgraded hubs
  assert.deepEqual(e.getScreen('self.cultivation').filterChips.map((c) => c.key), ['tu', 'path', 'destiny']);
  assert.ok(e.getScreen('self.inventory').filterChips.length >= 4);
  assert.ok(e.getScreen('trade.estate').filterChips.length >= 5);
  assert.ok(e.getScreen('social.heroes').filterChips.length === 6);
  assert.ok(e.getScreen('world.realms').filterChips.length === 6);
  assert.deepEqual(
    e.getScreen('world.chronicle').filterChips.map((c) => c.key),
    ['all', 'bestiary', 'lore', 'wonder', 'tournament', 'ranking', 'chronicle']
  );
});
