import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../src/worker.js';
import { clearMemoryStores } from '../src/storage.js';
import { createCampaignState } from '../src/core/state.js';
import { getCityItemPrice } from '../src/modules/economy.js';
import { buildMapTravellers } from '../src/modules/world-sim.js';
import { findItem } from '../src/modules/economy-data.js';
import { CITIES, MYSTIC_REALMS } from '../src/core/world-data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(__dirname, '..', 'src');

function req(urlPath, method = 'GET', body = null, clientId = 'test_client_01') {
  const headers = { 'X-SimT-Client': clientId };
  let payload;
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return new Request(`https://simt.workers.dev${urlPath}`, { method, headers, body: payload });
}

test('Worker runtime modules contain zero Node built-ins, process, or Buffer leaks', async () => {
  const files = [];
  async function walk(dir) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.name.endsWith('.js') && entry.name !== 'dev-server.js') files.push(full);
    }
  }
  await walk(srcRoot);
  assert.ok(files.length >= 12);
  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');
    assert.doesNotMatch(content, /from\s+['"]node:|require\(['"]node:|from\s+['"](fs|path|http)['"]|\bprocess\.|\bBuffer\./, `Purity violation in ${file}`);
  }
});

test('Full Worker API lifecycle: saves CRUD, HUD, map mystic overlay, all 17 screens, errors', async () => {
  clearMemoryStores();

  const health = await worker.fetch(req('/api/health'));
  assert.equal(health.status, 200);
  const healthJson = await health.json();
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.runtime, 'cloudflare-workers-es2022');

  const scenariosRes = await worker.fetch(req('/api/scenarios'));
  const scenarios = await scenariosRes.json();
  assert.equal(scenarios.length, 4);

  const emptyState = await (await worker.fetch(req('/api/state'))).json();
  assert.equal(emptyState.hasActiveSave, false);

  const created = await (await worker.fetch(req('/api/saves', 'POST', { name: 'Vô Danh Kiếm', scenarioCode: '184' }))).json();
  assert.equal(created.hasActiveSave, true);
  assert.equal(created.campaignName, 'Vô Danh Kiếm');
  assert.equal(created.navGroups.length, 5);

  const saves = await (await worker.fetch(req('/api/saves'))).json();
  assert.equal(saves.length, 1);
  const saveId = saves[0].campaignId;

  const dup = await (await worker.fetch(req(`/api/saves/${saveId}/duplicate`, 'POST'))).json();
  assert.notEqual(dup.campaignId, saveId);
  assert.equal((await (await worker.fetch(req('/api/saves'))).json()).length, 2);

  await worker.fetch(req(`/api/saves/${dup.campaignId}`, 'DELETE'));
  assert.equal((await (await worker.fetch(req('/api/saves'))).json()).length, 1);

  const map = await (await worker.fetch(req('/api/map'))).json();
  assert.equal(map.cities.length, CITIES.length);
  assert.equal(map.mystic.canvasWidth, 7200);
  assert.equal(map.mystic.canvasHeight, 4200);
  assert.equal(map.mystic.realms.length, MYSTIC_REALMS.length);
  assert.equal(map.mystic.leyLines.length, 13);
  assert.ok(Array.isArray(map.travellers) && map.travellers.length > 0);

  // Every registered screen renders cleanly
  for (const group of created.navGroups) {
    for (const s of group.screens) {
      if (s.id === 'world.map') continue;
      const res = await worker.fetch(req(`/api/screens/${encodeURIComponent(s.id)}`));
      assert.equal(res.status, 200, `Screen ${s.id} failed`);
      const screen = await res.json();
      assert.equal(screen.screenId, s.id);
      assert.ok(Array.isArray(screen.sections));
    }
  }

  const badScreen = await worker.fetch(req('/api/screens/does.not.exist'));
  assert.equal(badScreen.status, 400);
  const badJson = await badScreen.json();
  assert.equal(badJson.ok, false);
  assert.equal(badJson.code, 'screen.not_found');

  const nullBodyRes = await worker.fetch(new Request('https://simt.workers.dev/api/saves', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-SimT-Client': 'test_client_01' },
    body: 'null'
  }));
  assert.equal(nullBodyRes.status, 400);
  const nullBodyJson = await nullBodyRes.json();
  assert.equal(nullBodyJson.code, 'bad_json');
});

test('Gameplay loop: mystic meditate -> breakthrough -> teleport, market, arena, stroll, advance, rest', async () => {
  clearMemoryStores();
  await worker.fetch(req('/api/saves', 'POST', { name: 'Đạo Hữu', scenarioCode: '184' }));

  // Meditate remains available and advances 30 days; a year of seclusion supplies Option B breakthrough EXP.
  let lastMap = null;
  const meditate = await (await worker.fetch(req('/api/commands', 'POST', {
      screenId: 'world.map',
      commandId: 'mystic:meditate:southern_ridge_grotto'
  }))).json();
  assert.equal(meditate.ok, true, meditate.message);
  assert.equal(meditate.daysAdvanced, 30);
  let secluded = await (await worker.fetch(req('/api/commands', 'POST', {
    screenId: 'world.map',
    commandId: 'mystic:seclude:3600'
  }))).json();
  assert.equal(secluded.ok, true, secluded.message);
  if (!secluded.map.mystic.cultivation.canBreakthrough) {
    secluded = await (await worker.fetch(req('/api/commands', 'POST', {
      screenId: 'world.map',
      commandId: 'mystic:seclude:3600'
    }))).json();
    assert.equal(secluded.ok, true, secluded.message);
  }
  lastMap = secluded.map;
  assert.equal(lastMap.mystic.cultivation.canBreakthrough, true);

  let promoted = false;
  for (let i = 0; i < 3; i++) {
    const bt = await (await worker.fetch(req('/api/commands', 'POST', {
      screenId: 'world.map',
      commandId: 'mystic:breakthrough'
    }))).json();
    assert.equal(bt.ok, true);
    if (bt.map.mystic.cultivation.realmTier >= 1) {
      promoted = true;
      break;
    }
  }
  assert.equal(promoted, true, 'Expected breakthrough to Luyện Khí');

  // Ley-line teleport to Thành Đô (city 15) in 1 day
  const tp = await (await worker.fetch(req('/api/commands', 'POST', {
    screenId: 'world.map',
    commandId: 'mystic:teleport:15'
  }))).json();
  assert.equal(tp.ok, true, tp.message);
  assert.equal(tp.state.currentCityId, 15);
  assert.equal(tp.daysAdvanced, 1);

  // Market preview & buy
  const prev = await (await worker.fetch(req('/api/screens/market.stall/preview', 'POST', {
    commandId: 'buy:1',
    quantity: 2
  }))).json();
  assert.equal(prev.ok, true);
  assert.ok(prev.preview.length > 0);

  const buy = await (await worker.fetch(req('/api/commands', 'POST', {
    screenId: 'market.stall',
    commandId: 'buy:1',
    quantity: 2
  }))).json();
  assert.equal(buy.ok, true, buy.message);

  // Advance, rest, arena, stroll
  const adv = await (await worker.fetch(req('/api/advance', 'POST', { days: 3 }))).json();
  assert.equal(adv.ok, true);
  assert.equal(adv.daysAdvanced, 3);
  assert.ok(adv.report);

  const rest = await (await worker.fetch(req('/api/rest', 'POST'))).json();
  assert.equal(rest.ok, true);
  assert.equal(rest.daysAdvanced, 1);

  const arena = await (await worker.fetch(req('/api/screens/military.arena'))).json();
  const hunt = arena.sections[0].rows.find((row) => row.commands.length > 0);
  const fight = await (await worker.fetch(req('/api/commands', 'POST', {
    screenId: 'military.arena',
    commandId: hunt.commands[0].id
  }))).json();
  assert.equal(fight.ok, true, fight.message);

  const stroll = await (await worker.fetch(req('/api/stroll', 'POST'))).json();
  assert.equal(stroll.ok, true);
  assert.ok(stroll.state.hasActiveSave);
});

test('P1/P2 fixes: cityMarketShocks separated from marketShocks, invalid traveller IDs skipped', () => {
  const state = createCampaignState({ campaignId: 'cmp_shock', name: 'Kiểm Định', scenarioCode: '184' });
  const item = findItem(1);
  assert.ok(item);

  const baseline = getCityItemPrice(state, 1, item).buyPrice;
  state.marketShocks[1] = 1100; // +10% item shock on itemId 1
  const itemOnly = getCityItemPrice(state, 1, item).buyPrice;
  assert.ok(itemOnly > baseline, `Expected item shock to raise price (${itemOnly} vs ${baseline})`);

  state.cityMarketShocks[1] = {
    factorPermilleDelta: 200,
    reasonVi: 'Chiến sự phong tỏa',
    expiresDay: (state.clock?.dayIndex ?? 0) + 10
  };
  const both = getCityItemPrice(state, 1, item).buyPrice;
  assert.ok(both > itemOnly, `Expected cityMarketShocks[1] to stack with marketShocks[1] (${both} vs ${itemOnly})`);

  // P2: invalid war/rival entries without positive numeric IDs must be skipped
  state.worldSim.wars.push({ id: undefined, attackerId: 1, defenderId: 2, fromCityId: 1, targetCityId: 2, startDay: 0, resolveDay: 5 });
  state.worldSim.rivals.push({ id: null, nameVi: 'Hỏng', guildVi: 'X', cityId: 1, targetCityId: 3, progress: 0.4 });
  const travellers = buildMapTravellers(state);
  for (const t of travellers) {
    assert.ok(!t.id.includes('undefined') && !t.id.includes('NaN'), `Invalid traveller id: ${t.id}`);
  }
});

test('Standardized 5-pillar / 15-screen IA, hub commands, and legacy screen aliases', async () => {
  clearMemoryStores();
  const created = await (await worker.fetch(req('/api/saves', 'POST', { name: 'Tái Cấu Trúc', scenarioCode: '184' }))).json();
  assert.equal(created.navGroups.length, 5);
  const totalScreens = created.navGroups.reduce((sum, g) => sum + g.screens.length, 0);
  assert.equal(totalScreens, 15);
  for (const g of created.navGroups) {
    assert.ok(g.screens.length <= 4, `Group ${g.id} exceeds 4 screens (${g.screens.length})`);
  }

  // Enriched map scene
  const map = await (await worker.fetch(req('/api/map'))).json();
  assert.ok(Array.isArray(map.cities[0].presentHeroes));

  // Canonical hub workspaces
  const bazaar = await (await worker.fetch(req('/api/screens/trade.bazaar'))).json();
  assert.equal(bazaar.layout, 'trade-workspace');
  assert.ok(bazaar.sections.length >= 3);

  const realms = await (await worker.fetch(req('/api/screens/world.realms'))).json();
  const realmRows = realms.sections.flatMap((s) => s.rows).filter((r) => r.focusRealmCode);
  assert.equal(realmRows.length, MYSTIC_REALMS.length, `Expected all ${MYSTIC_REALMS.length} mythic realms`);
  assert.ok(Array.isArray(realms.filterChips) && realms.filterChips.length === 6);

  const heroes = await (await worker.fetch(req('/api/screens/social.heroes'))).json();
  assert.equal(heroes.sections[0].rows.filter((row) => String(row.key).startsWith('hero:')).length, 20);
  assert.ok(heroes.sections[0].rows.length >= 20);
  assert.ok(Array.isArray(heroes.filterChips) && heroes.filterChips.length === 6);

  // Hub command execution
  const buy = await (await worker.fetch(req('/api/commands', 'POST', { screenId: 'trade.bazaar', commandId: 'buy:1', quantity: 1 }))).json();
  assert.equal(buy.ok, true, buy.message);
  const openStall = await (await worker.fetch(req('/api/commands', 'POST', { screenId: 'trade.bazaar', commandId: 'open_stall' }))).json();
  assert.equal(openStall.ok, true, openStall.message);
  const listStall = await (await worker.fetch(req('/api/commands', 'POST', { screenId: 'trade.bazaar', commandId: 'list:1', quantity: 1 }))).json();
  assert.equal(listStall.ok, true, listStall.message);
  const med = await (await worker.fetch(req('/api/commands', 'POST', { screenId: 'world.realms', commandId: 'mystic:meditate:southern_ridge_grotto' }))).json();
  assert.equal(med.ok, true, med.message);
  const chat = await (await worker.fetch(req('/api/commands', 'POST', { screenId: 'social.heroes', commandId: 'chat:1' }))).json();
  assert.equal(chat.ok, true, chat.message);

  // Legacy aliases stay intact
  for (const legacy of ['city.hub', 'market.stall', 'npc.directory', 'social.network', 'core.ledger']) {
    const res = await worker.fetch(req(`/api/screens/${encodeURIComponent(legacy)}`));
    assert.equal(res.status, 200, `Legacy alias ${legacy} failed`);
  }
});
