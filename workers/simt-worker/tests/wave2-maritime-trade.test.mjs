import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { CITIES, findCity } from '../src/core/world-data.js';
import { travelQuote, pathSeaDays, doTravel } from '../src/modules/world/travel.js';
import {
  SHIP_TIERS,
  SEA_VOYAGE_EVENTS,
  getCrossContinentBonusPct,
  getShipProfile,
  listMaritimeContracts,
  rollSeaVoyageEvent,
} from '../src/modules/maritime-trade.js';

const newGame = (id = 'wave2-test', seed = 902) =>
  SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed });

test('shipLevel 0 stays read-only and backwards compatible on boat quotes', () => {
  const engine = newGame('wave2-compat');
  const state = engine.state;
  const origin = findCity(41); // Đông Hải port
  const dest = CITIES.find((c) => c.continent !== origin.continent);
  assert.ok(origin && dest);
  assert.equal(state.maritime, undefined);
  const profile = getShipProfile(state);
  assert.equal(profile.level, 0);
  assert.equal(state.maritime, undefined, 'getShipProfile must not mutate state');

  const quote = travelQuote(state, origin.id, dest.id, 'boat');
  assert.equal(quote.modeKey, 'boat');
  assert.equal(state.maritime, undefined, 'travelQuote must not mutate state');
  assert.equal(quote.noteVi.includes('Thanh Vân Phảng'), false);
});

test('upgrading Linh Chu improves boat speed, carry capacity, and fee discount', () => {
  const engine = newGame('wave2-upgrade');
  const state = engine.state;
  state.ledger.liquid = 10000;
  state.cultivation.realmTier = 2;

  const origin = findCity(41);
  const dest = CITIES.find((c) => c.continent !== origin.continent && pathSeaDays({ pathNodeIds: travelQuote(state, origin.id, c.id, 'boat').pathNodeIds, baseDays: travelQuote(state, origin.id, c.id, 'boat').baseDays }) >= 3)
    ?? CITIES.find((c) => c.continent !== origin.continent);

  const q0 = travelQuote(state, origin.id, dest.id, 'boat');
  const r1 = engine.executeCommand('trade.bazaar', 'maritime:upgrade_ship');
  assert.equal(r1.ok, true);
  assert.equal(state.maritime.shipLevel, 1);
  const q1 = travelQuote(state, origin.id, dest.id, 'boat');
  assert.ok(q1.carryCapacity > q0.carryCapacity);
  assert.ok(q1.fee <= q0.fee);
  assert.match(q1.noteVi, new RegExp(SHIP_TIERS[1].nameVi));

  const r2 = engine.executeCommand('trade.bazaar', 'maritime:upgrade_ship');
  assert.equal(r2.ok, true);
  assert.equal(state.maritime.shipLevel, 2);
  const q2 = travelQuote(state, origin.id, dest.id, 'boat');
  assert.ok(q2.carryCapacity > q1.carryCapacity);
  assert.ok(q2.actualDays <= q0.actualDays);
  assert.match(q2.noteVi, new RegExp(SHIP_TIERS[2].nameVi));
});

test('cross-continent maritime contracts accept, deliver at destination, and abandon cleanly', () => {
  const engine = newGame('wave2-contracts');
  const state = engine.state;
  state.player.currentCityId = 41;
  const contracts = listMaritimeContracts(state);
  assert.equal(contracts.length, 3);
  for (const c of contracts) {
    assert.ok(c.bonusPct >= 15 && c.bonusPct <= 60);
    assert.ok(c.totalReward > c.baseReward);
  }
  assert.equal(getCrossContinentBonusPct(findCity(1), findCity(2)), 0);

  const picked = contracts[0];
  const acc = engine.executeCommand('trade.bazaar', `maritime:accept:${picked.id}`);
  assert.equal(acc.ok, true);
  assert.equal(state.maritime.activeContract.id, picked.id);

  // Wrong city delivery must fail.
  assert.equal(engine.executeCommand('trade.bazaar', 'maritime:deliver').ok, false);

  // Deliver at destination pays reward.
  const cashBefore = state.ledger.liquid;
  state.player.currentCityId = picked.toCityId;
  const del = engine.executeCommand('trade.bazaar', 'maritime:deliver');
  assert.equal(del.ok, true);
  assert.equal(state.ledger.liquid, cashBefore + picked.totalReward);
  assert.equal(state.maritime.activeContract, null);
  assert.equal(state.maritime.completedCount, 1);

  // Accept another and abandon.
  const next = listMaritimeContracts(state)[0];
  assert.equal(engine.executeCommand('trade.bazaar', `maritime:accept:${next.id}`).ok, true);
  assert.equal(engine.executeCommand('trade.bazaar', 'maritime:abandon').ok, true);
  assert.equal(state.maritime.activeContract, null);
});

test('sea voyage events trigger deterministically on overseas sea trips without banned currency word', () => {
  assert.equal(SEA_VOYAGE_EVENTS.length, 8);
  for (const e of SEA_VOYAGE_EVENTS) {
    assert.equal(/\bquan\b/i.test(`${e.titleVi} ${e.noteVi}`), false);
  }

  const engine = newGame('wave2-sea-event');
  const state = engine.state;
  const origin = findCity(41);
  const dest = CITIES.find((c) => c.continent !== origin.continent);
  state.player.currentCityId = origin.id;
  state.ledger.liquid = 5000;
  state.player.stamina = 100;
  state.player.fatigue = 0;

  const ev = rollSeaVoyageEvent(state, origin, dest, { modeKey: 'boat', seaDays: 4 });
  assert.ok(ev && ev.code && ev.titleVi && ev.noteVi);
  assert.equal(state.maritime.lastEventDay, state.clock.dayIndex);

  // Same-day repeat returns null.
  assert.equal(rollSeaVoyageEvent(state, origin, dest, { modeKey: 'boat', seaDays: 4 }), null);

  // Real doTravel integrates seaEvent on next day.
  state.clock.dayIndex += 1;
  const res = doTravel(state, dest.id, 'boat');
  assert.ok(res.daysAdvanced >= 1);
  if (res.seaEvent) {
    assert.match(res.message, /Hải trình:/);
  }
});

test('trade.bazaar renders the maritime section cleanly with canonical row shape', () => {
  const engine = newGame('wave2-ui');
  const screen = engine.getScreen('trade.bazaar');
  const sec = screen.sections.find((s) => s.heading === 'Hải Trình & Linh Chu Viễn Dương');
  assert.ok(sec, 'missing maritime section in trade.bazaar');
  assert.ok(sec.rows.length >= 2);
  assert.ok(Array.isArray(sec.rows[0].cells));
  assert.ok(Array.isArray(sec.rows[0].commands));
  assert.ok(Array.isArray(sec.rows[0].details));
});
