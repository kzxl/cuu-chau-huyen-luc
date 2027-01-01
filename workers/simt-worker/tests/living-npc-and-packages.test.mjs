import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { clearMemoryStores } from '../src/storage.js';
import { SimEngine } from '../src/modules/engine.js';
import { getEffectiveLifespan } from '../src/core/state.js';
import { evaluateBreakthrough } from '../src/modules/world-mystic.js';
import { adjustNpcGrudge, getNpcDynamicState } from '../src/modules/world-sim.js';
import { openAuction } from '../src/modules/auction-nemesis.js';

function req(urlPath, method = 'GET', body = null, clientId = 'pkg_abcd_01') {
  const headers = { 'X-SimT-Client': clientId };
  let payload;
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return new Request(`https://simt.workers.dev${urlPath}`, { method, headers, body: payload });
}

test('Living NPC simulator evolves states, issues escort request, helps breakthrough (+35 favor), and updates rankings', () => {
  const engine = SimEngine.createNew({ campaignId: 'npc_sim_1', scenarioCode: '184', seed: 101 });
  const before = getNpcDynamicState(engine.state, 1);
  assert.ok(before && before.daoPath && before.goal);

  engine.advanceDays(30);
  engine.advanceDays(30);

  const after = getNpcDynamicState(engine.state, 1);
  assert.ok(after.exp !== before.exp || (after.expCarry ?? 0) !== (before.expCarry ?? 0) || after.subStage !== before.subStage || after.realmTier !== before.realmTier);

  // Force NPC 2 into escort-pending state and redeem help_npc_bt
  const st2 = engine.state.worldSim.npcStates[2];
  const prevTier = st2.realmTier;
  st2.realmTier = Math.min(4, prevTier);
  st2.escortExpiresDay = engine.state.clock.dayIndex + 10;
  engine.state.worldSim.npcLocations[2] = engine.state.player.currentCityId;
  engine.state.player.stamina = 80;

  const res = engine.executeCommand('social.heroes', 'help_npc_bt:2');
  assert.equal(res.ok, true, res.message);
  assert.equal(engine.state.worldSim.npcStates[2].realmTier, Math.min(4, prevTier) + 1);
  assert.ok((engine.state.social.favors[2] ?? 0) >= 35);

  const rankings = engine.getScreen('society.rankings');
  assert.ok(rankings.sections[0].rows.some((r) => r.cells[2].includes('·')));
});

test('Package A: 3-wave tribulation promotes realm and raises lifespan; 3-floor delve supports retreat and full clear', () => {
  const e = SimEngine.createNew({ campaignId: 'pkg_a_1', scenarioCode: '184', seed: 202 });
  const cityId = e.state.player.currentCityId;
  e.state.cultivation.cultivationExp = 120;
  e.state.cultivation.spiritQi = 30;
  e.state.cultivation.foundation = 95;
  e.state.cultivation.heartDemon = 0;
  e.state.player.attributes.wil = 80;
  e.state.player.attributes.int = 80;
  e.state.player.attributes.con = 80;
  e.state.bag[cityId][28] = 2; // Hộ Mạch Phù

  const start = e.executeCommand('self.cultivation', 'tribulation:start:steady');
  assert.equal(start.ok, true, start.message);
  assert.equal(start.session?.kind, 'tribulation');
  assert.equal(start.session?.step, 1);

  const w1 = e.executeCommand('self.cultivation', 'tribulation:act:ward_talisman');
  assert.equal(w1.ok, true, w1.message);
  assert.equal(w1.session?.step, 2);

  const w2 = e.executeCommand('self.cultivation', 'tribulation:act:channel_qi');
  assert.equal(w2.ok, true, w2.message);
  assert.equal(w2.session?.step, 3);

  const w3 = e.executeCommand('self.cultivation', 'tribulation:act:deflect_array');
  assert.equal(w3.ok, true, w3.message);
  assert.equal(w3.session, null);
  assert.equal(e.state.cultivation.realmTier, 1);
  assert.equal(getEffectiveLifespan(e.state).maxYears, 150);

  // 3-floor delve with ward talisman full clear
  const startDelve = e.executeCommand('world.realms', 'delve:start:eastern_peak_altar');
  assert.equal(startDelve.ok, true, startDelve.message);
  assert.equal(startDelve.session?.kind, 'delve');
  const d2 = e.executeCommand('world.realms', 'delve:act:use_ward');
  assert.equal(d2.ok, true, d2.message);
  assert.equal(d2.session?.step, 2);
  e.state.bag[cityId][28] = 1;
  const d3 = e.executeCommand('world.realms', 'delve:act:use_ward');
  assert.equal(d3.ok, true, d3.message);
  assert.equal(d3.session, null);
  assert.ok(e.state.cultivation.daoInsights >= 3);
});

test('Package A: Generational inheritance transfers abode, bag, 75% wealth, and boosts generation + rootGrade', () => {
  const e = SimEngine.createNew({ campaignId: 'pkg_a_inh', scenarioCode: '184', seed: 303 });
  e.state.cultivation.realmTier = 1;
  e.state.ledger.liquid = 2000;
  e.state.ledger.safe = 400;
  assert.equal(e.executeCommand('trade.estate', 'abode:found').ok, true);
  assert.equal(e.executeCommand('lineage.family', 'adopt_heir').ok, true);
  const heirId = e.state.worldSim.lineage.heirs[0].id;
  e.state.worldSim.lineage.heirs[0].realmExp = 65;
  e.state.cultivation.ageYears = 130; // near maxYears 150 -> remaining 20 <= 30

  const cashBefore = e.state.ledger.liquid + e.state.ledger.safe;
  const rootBefore = e.state.cultivation.rootGrade;
  const res = e.executeCommand('lineage.family', `succession:inherit:${heirId}`);
  assert.equal(res.ok, true, res.message);
  assert.equal(e.state.cultivation.generation, 2);
  assert.equal(e.state.cultivation.ageYears, 18);
  assert.equal(e.state.abode.founded, true);
  assert.equal(e.state.cultivation.rootGrade, rootBefore + 1);
  assert.equal(e.state.ledger.liquid + e.state.ledger.safe, Math.round(cashBefore * 0.75));
});

test('Package B: Grand Auction bidding, Nemesis grudge, ambush rescue by favor, and duel/appease', () => {
  const e = SimEngine.createNew({ campaignId: 'pkg_b_1', scenarioCode: '184', seed: 404 });
  e.state.ledger.liquid = 5000;
  openAuction(e.state, e.state.worldSim, e.state.clock.dayIndex);
  e.state.player.currentCityId = e.state.worldSim.auction.cityId;

  const join = e.executeCommand('trade.bazaar', 'auction:join');
  assert.equal(join.ok, true, join.message);
  assert.equal(join.session?.kind, 'auction');

  // Intimidate bid guarantees player takes the lead and raises NPC grudge
  const bid = e.executeCommand('trade.bazaar', 'auction:bid:intimidate');
  assert.equal(bid.ok, true, bid.message);
  const win = e.executeCommand('trade.bazaar', 'auction:next');
  assert.equal(win.ok, true, win.message);
  assert.equal(e.state.worldSim.auction.wonLots.length, 1);

  // Nemesis grudge crossing 50 triggers Nemesis status and map traveller
  const afterGrudge = adjustNpcGrudge(e.state, 3, 60, 'đoạt bảo');
  assert.equal(afterGrudge, 60);
  assert.ok(e.state.worldSim.nemesisIds.includes(3));
  const mapScene = e.getMapScene();
  assert.ok(mapScene.travellers.some((t) => t.kind === 'nemesis'));

  // Test ambush favor rescue
  e.state.social.favors[1] = 40;
  e.state.activeSession = {
    kind: 'ambush',
    titleVi: 'Phục Kích',
    step: 1,
    totalSteps: 1,
    attackerNpcId: 3,
    attackerNameVi: 'Hư Không Đạo Tôn',
    attackerPower: 999,
    treasureValue: 400,
    choices: []
  };
  const rescued = e.executeCommand('trade.bazaar', 'ambush:act:call_favor');
  assert.equal(rescued.ok, true, rescued.message);
  assert.equal(e.state.activeSession, null);
  assert.equal(e.state.social.favors[1], 15);

  const appeased = e.executeCommand('social.heroes', 'appease_nemesis:3');
  assert.equal(appeased.ok, true, appeased.message);
  assert.ok(!e.state.worldSim.nemesisIds.includes(3));
});

test('Package C: Cave Abode bonus wiring, Guild Commissions, 3-round Tournament, and Grand Calamity', () => {
  const e = SimEngine.createNew({ campaignId: 'pkg_c_1', scenarioCode: '184', seed: 505 });
  e.state.cultivation.realmTier = 1;
  e.state.ledger.liquid = 4000;
  const cityId = e.state.player.currentCityId;
  e.state.bag[cityId][13] = 6; // Linh Thiết
  e.state.social.retainers.push({ npcId: 1, nameVi: 'Vân Tiêu Chân Nhân', titleVi: 'Bát Quái Tiên Sư', loyalty: 80 });

  assert.equal(e.executeCommand('trade.estate', 'abode:found').ok, true);
  assert.equal(evaluateBreakthrough(e.state).abodeMod, 4);
  assert.equal(e.executeCommand('trade.estate', 'abode:upgrade:pillRoom').ok, true);
  assert.equal(e.executeCommand('trade.estate', 'abode:assign:1').ok, true);

  e.advanceDays(5);
  assert.ok(e.state.abode.storedExp > 0);
  const col = e.executeCommand('trade.estate', 'abode:collect');
  assert.equal(col.ok, true, col.message);

  // Commissions
  assert.ok(e.state.commissions.length >= 1);
  const job = e.state.commissions[0];
  e.state.bag[cityId][job.itemId] = (e.state.bag[cityId][job.itemId] ?? 0) + job.qty;
  assert.equal(e.executeCommand('trade.estate', `commission:accept:${job.id}`).ok, true);
  assert.equal(e.executeCommand('trade.estate', `commission:complete:${job.id}`).ok, true);

  // Tournament (3 rounds)
  e.state.tournament.active = true;
  e.state.tournament.participated = false;
  e.state.tournament.kind = 'alchemy';
  const enter = e.executeCommand('world.chronicle', 'tournament:enter');
  assert.equal(enter.ok, true, enter.message);
  assert.equal(enter.session?.kind, 'tournament');
  assert.equal(e.executeCommand('world.chronicle', 'tournament:act:gentle_fire').ok, true);
  assert.equal(e.executeCommand('world.chronicle', 'tournament:act:qi_infuse').ok, true);
  const doneT = e.executeCommand('world.chronicle', 'tournament:act:gentle_fire');
  assert.equal(doneT.ok, true, doneT.message);
  assert.equal(doneT.session, null);

  // Grand Calamity
  e.state.worldSim.grandCalamity = {
    id: 1,
    kind: 'beast_tide',
    titleVi: 'Thú Triều Nam Hoang',
    cityId: 32,
    startDay: e.state.clock.dayIndex,
    endDay: e.state.clock.dayIndex + 20,
    severity: 2,
    playerContribution: 70,
    resolved: false
  };
  e.state.player.currentCityId = 32;
  e.state.player.stamina = 80;
  const calRes = e.executeCommand('society.espionage', 'calamity:support:fight');
  assert.equal(calRes.ok, true, calRes.message);
  assert.equal(e.state.worldSim.grandCalamity.resolved, true);
});

test('Package D: Worker API returns interactive session and live map signals', async () => {
  clearMemoryStores();
  const createRes = await worker.fetch(req('/api/saves', 'POST', { name: 'Lục Đạo', scenarioCode: '184' }), {});
  assert.equal(createRes.status, 200);
  const hud = await createRes.json();
  assert.ok(hud.lifespan && hud.lifespan.maxYears >= 80);

  const mapRes = await worker.fetch(req('/api/map'), {});
  assert.equal(mapRes.status, 200);
  const map = await mapRes.json();
  assert.ok(map.signals && 'auction' in map.signals && 'tournament' in map.signals && 'calamity' in map.signals && 'abode' in map.signals);

  const cmdRes = await worker.fetch(req('/api/commands', 'POST', { screenId: 'world.realms', commandId: 'delve:start:eastern_peak_altar' }), {});
  assert.equal(cmdRes.status, 200);
  const cmdData = await cmdRes.json();
  assert.equal(cmdData.ok, true, cmdData.message);
  assert.equal(cmdData.session?.kind, 'delve');
});
