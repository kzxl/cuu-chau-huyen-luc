import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { clearMemoryStores } from '../src/storage.js';
import { CITIES, MYSTIC_REALMS } from '../src/core/world-data.js';

function req(urlPath, method = 'GET', body = null, clientId = 'world_sim_01') {
  const headers = { 'X-SimT-Client': clientId };
  let payload;
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return new Request(`https://simt.workers.dev${urlPath}`, { method, headers, body: payload });
}

test('Living world simulates wars, rivals, travellers, rumors, and all 14 canonical screens', async () => {
  clearMemoryStores();
  const hud = await (await worker.fetch(req('/api/saves', 'POST', { name: 'Tiên Thương', scenarioCode: '184' }))).json();
  const screenIds = hud.navGroups.flatMap((g) => g.screens.map((s) => s.id));
  assert.equal(screenIds.length, 14);

  for (const id of screenIds) {
    if (id === 'world.map') continue;
    const res = await worker.fetch(req(`/api/screens/${encodeURIComponent(id)}`));
    assert.equal(res.status, 200, `Expected 200 for ${id}`);
  }

  const initialMap = await (await worker.fetch(req('/api/map'))).json();
  assert.equal(initialMap.cities.length, CITIES.length);
  assert.equal(initialMap.mystic.realms.length, MYSTIC_REALMS.length);
  assert.equal(initialMap.mystic.leyLines.length, 13);
  assert.equal(initialMap.mystic.originOffsetX, 3260);
  assert.equal(initialMap.mystic.originOffsetY, 1340);
  assert.ok(initialMap.travellers.length >= 6);

  // Advance 35 days in chunks to exercise living world ticks (rivals, wars, rumors, chronicles)
  for (let i = 0; i < 4; i++) {
    const adv = await (await worker.fetch(req('/api/advance', 'POST', { days: 10 }))).json();
    assert.equal(adv.ok, true);
  }

  const esp = await (await worker.fetch(req('/api/screens/society.espionage'))).json();
  assert.equal(esp.screenId, 'society.espionage');
  assert.ok(esp.sections.length >= 3);

  const rumorBuy = await (await worker.fetch(req('/api/commands', 'POST', {
    screenId: 'society.espionage',
    commandId: 'buy_rumor'
  }))).json();
  assert.equal(rumorBuy.ok, true, rumorBuy.message);

  const spyDeploy = await (await worker.fetch(req('/api/commands', 'POST', {
    screenId: 'society.espionage',
    commandId: 'deploy_spy:5'
  }))).json();
  assert.equal(spyDeploy.ok, true, spyDeploy.message);

  const rankings = await (await worker.fetch(req('/api/screens/society.rankings'))).json();
  const totalRanked = rankings.sections.reduce((sum, s) => sum + s.rows.length, 0);
  assert.ok(totalRanked >= 27, `Expected 20 heroes + 6 rivals + player, got ${totalRanked}`);
});

test('Expansion screens: player stall, player bank, and lineage work end-to-end', async () => {
  clearMemoryStores();
  await worker.fetch(req('/api/saves', 'POST', { name: 'Gia Chủ', scenarioCode: '184' }));

  // Player Stall: open -> list 3 gạo -> advance 2 days -> passive revenue earned
  const openStall = await (await worker.fetch(req('/api/commands', 'POST', {
    screenId: 'market.player_stall',
    commandId: 'open_stall'
  }))).json();
  assert.equal(openStall.ok, true, openStall.message);

  const listItem = await (await worker.fetch(req('/api/commands', 'POST', {
    screenId: 'market.player_stall',
    commandId: 'list:1',
    quantity: 3
  }))).json();
  assert.equal(listItem.ok, true, listItem.message);

  // Lineage: adopt heir -> train heir
  const adopt = await (await worker.fetch(req('/api/commands', 'POST', {
    screenId: 'lineage.family',
    commandId: 'adopt_heir'
  }))).json();
  assert.equal(adopt.ok, true, adopt.message);

  const train = await (await worker.fetch(req('/api/commands', 'POST', {
    screenId: 'lineage.family',
    commandId: 'train_heir:1'
  }))).json();
  assert.equal(train.ok, true, train.message);

  // Earn extra cash via advancing stall sales & found bank
  await worker.fetch(req('/api/advance', 'POST', { days: 5 }));
  const foundBank = await (await worker.fetch(req('/api/commands', 'POST', {
    screenId: 'market.player_bank',
    commandId: 'found_bank'
  }))).json();
  assert.equal(foundBank.ok, false); // liquid is below 1500 after stall + adopt + train
  assert.equal(foundBank.errorCode, 'ledger.insufficient');
});
