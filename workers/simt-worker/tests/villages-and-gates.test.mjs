import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { clearMemoryStores } from '../src/storage.js';
import { SimEngine } from '../src/modules/engine.js';
import { CITIES, GATE_RANKS, STARTER_VILLAGE_IDS } from '../src/core/world-data.js';
import { ITEMS, RECIPES } from '../src/modules/economy-data.js';
import { tickGateDays } from '../src/modules/gates.js';

function req(urlPath, method = 'GET', body = null, clientId = 'vg_test_01') {
  const headers = { 'X-SimT-Client': clientId };
  let payload;
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return new Request(`https://simt.workers.dev${urlPath}`, { method, headers, body: payload });
}

test('gate attack returns a clash for the fight screen', () => {
  const e = SimEngine.createNew({ campaignId: 'gate_clash', scenarioCode: '184', seed: 88, startCityId: 45 });
  e.state.player.stamina = 120;
  e.state.cultivation.spiritQi = 40;
  const gate = e.state.worldSim.gates.find((g) => g.anchorCityId === 45 && g.rank === 'E') || e.state.worldSim.gates[0];
  assert.equal(e.executeCommand('world.realms', `gate:enter:${gate.id}`).ok, true);

  const retreatProbe = SimEngine.createNew({ campaignId: 'gate_clash_retreat', scenarioCode: '184', seed: 88, startCityId: 45 });
  retreatProbe.state.player.stamina = 120;
  const retreatGate = retreatProbe.state.worldSim.gates.find((g) => g.anchorCityId === 45 && g.rank === 'E') || retreatProbe.state.worldSim.gates[0];
  assert.equal(retreatProbe.executeCommand('world.realms', `gate:enter:${retreatGate.id}`).ok, true);
  if (!retreatProbe.state.activeSession.isRedGate) {
    const left = retreatProbe.executeCommand('world.realms', 'gate:act:retreat');
    assert.equal(left.ok, true, left.message);
    assert.equal(left.clash, null);
  }

  const strike = e.executeCommand('world.realms', 'gate:act:advance');
  assert.equal(strike.ok, true, strike.message);
  assert.equal(strike.clash?.kind, 'gate');
  assert.equal(strike.clash.action, 'advance');
  assert.equal(strike.clash.floor, 1);
  assert.equal(typeof strike.clash.win, 'boolean');
  assert.ok(strike.clash.playerPower > 0);
  assert.ok(strike.clash.enemyPower > 0);
  assert.ok(strike.clash.playerName);
  assert.ok(strike.clash.enemyName);

  if (e.state.activeSession?.kind === 'gate' && e.state.activeSession.step <= 3) {
    const skill = e.executeCommand('world.realms', 'gate:act:skill');
    assert.equal(skill.ok, true, skill.message);
    assert.equal(skill.clash?.action, 'skill');
    assert.equal(skill.clash.skill, true);
  }
});

test('6 Starter Villages distribute spawns randomly across seeds while staying deterministic per seed', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed += 1) {
    const e = SimEngine.createNew({ campaignId: `s_${seed}`, scenarioCode: '184', seed: seed * 9973 });
    assert.ok(STARTER_VILLAGE_IDS.includes(e.state.player.currentCityId));
    seen.add(e.state.player.currentCityId);
  }
  assert.ok(seen.size >= 4, `Expected multiple starter villages across seeds, saw ${seen.size}`);

  const a = SimEngine.createNew({ campaignId: 'det', scenarioCode: '184', seed: 123456, gender: 'female' });
  const b = SimEngine.createNew({ campaignId: 'det', scenarioCode: '184', seed: 123456, gender: 'female' });
  assert.equal(a.state.player.currentCityId, b.state.player.currentCityId);
  assert.equal(a.state.player.gender, 'female');
  assert.equal(a.state.player.honorificVi, 'Tiên Tử');
});

test('World catalog holds every settlement, 111 items, 48 recipes, and village regional gathering works', () => {
  assert.equal(CITIES.length, 132);
  assert.equal(ITEMS.length, 111);
  assert.equal(RECIPES.length, 48);
  assert.ok(GATE_RANKS.E && GATE_RANKS.S);

  const e = SimEngine.createNew({ campaignId: 'reg_g', scenarioCode: '184', seed: 77, startCityId: 46 }); // Trúc Khê Thôn (29: Thanh Trúc Linh Mộc)
  e.state.player.stamina = 100;
  const res = e.executeCommand('trade.estate', 'gather:herb');
  assert.equal(res.ok, true, res.message);
  assert.ok((e.state.bag[46][29] ?? 0) >= 1, 'Expected regional specialty Thanh Trúc Linh Mộc from village 46');
});

test('Dynamic Gates spawn Day 1 near village, clear in 3 floors, drop Gate Core, lock Red Gate retreat, trigger Double Dungeon & Dungeon Break', () => {
  const e = SimEngine.createNew({ campaignId: 'gate_1', scenarioCode: '184', seed: 88, startCityId: 45 });
  const gates = e.state.worldSim.gates;
  assert.ok(gates.length >= 5);
  const starterGate = gates.find((g) => g.anchorCityId === 45 && g.rank === 'E');
  assert.ok(starterGate, 'Expected Rank E Gate near starter village on Day 1');

  // Force Double Dungeon + high combat power for clean full clear
  starterGate.hasDoubleDungeon = true;
  e.state.player.attributes.war = 120;
  e.state.cultivation.realmTier = 2;
  e.state.cultivation.spiritQi = 80;
  e.state.player.stamina = 120;

  assert.equal(e.executeCommand('world.realms', `gate:enter:${starterGate.id}`).ok, true);
  assert.equal(e.executeCommand('world.realms', 'gate:act:advance').ok, true);
  assert.equal(e.executeCommand('world.realms', 'gate:act:skill').ok, true);
  const boss = e.executeCommand('world.realms', 'gate:act:advance');
  assert.equal(boss.ok, true, boss.message);
  assert.equal(boss.session?.step, 4, 'Expected Double Dungeon hidden Step 4');
  const finish = e.executeCommand('world.realms', 'gate:act:altar_accept');
  assert.equal(finish.ok, true, finish.message);
  assert.equal(finish.session, null);
  assert.ok((e.state.bag[45][34] ?? 0) >= 1, 'Expected Gate Core drop (item 34)');
  assert.ok(e.state.cultivation.daoInsights >= 2);

  // Red Gate blocks normal retreat
  const redGate = e.state.worldSim.gates[0];
  redGate.isRedGate = true;
  assert.equal(e.executeCommand('world.realms', `gate:enter:${redGate.id}`).ok, true);
  const blocked = e.executeCommand('world.realms', 'gate:act:retreat');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.errorCode, 'gate.red_locked');
  e.state.activeSession = null;

  // Dungeon Break expiry creates market shock & refills gate count
  const expGate = e.state.worldSim.gates[0];
  expGate.expiresDay = e.state.clock.dayIndex;
  tickGateDays(e.state, 1);
  assert.ok(e.state.cityMarketShocks[expGate.anchorCityId], 'Expected market shock after Dungeon Break');
  assert.ok(e.state.worldSim.gates.length >= 5);
});

test('Worker API /api/map returns gates[] and village tier metadata', async () => {
  clearMemoryStores();
  const cr = await worker.fetch(req('/api/saves', 'POST', { name: 'Lục Vân', scenarioCode: '184', gender: 'male' }), {});
  assert.equal(cr.status, 200);
  const mapRes = await worker.fetch(req('/api/map'), {});
  assert.equal(mapRes.status, 200);
  const map = await mapRes.json();
  assert.equal(map.cities.length, CITIES.length);
  assert.ok(map.cities.some((c) => c.tier === 'village' && c.isStarterVillage));
  assert.ok(Array.isArray(map.gates) && map.gates.length >= 5);
  assert.ok(map.gates[0].rank && map.gates[0].daysRemaining > 0);
});
