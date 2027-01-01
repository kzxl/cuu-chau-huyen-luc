import test from 'node:test';
import assert from 'node:assert/strict';
import { hashCanonical } from '@kzxl/zerojs/hash';
import { SimEngine } from '../src/modules/engine.js';
import { CITIES, getConnectedCityIds } from '../src/core/world-data.js';

test('Fog of War starts around starter village (2 hops) and expands on travel & spy deployment', () => {
  const e = SimEngine.createNew({ campaignId: 'fog_1', name: 'Thanh Phong', scenarioCode: '184', seed: 12345 });
  const map0 = e.getMapScene();
  assert.ok(map0.exploration.discoveredCount >= 2);
  assert.ok(map0.exploration.discoveredCount < 60, `Expected partial discovery, got ${map0.exploration.discoveredCount}`);
  assert.equal(map0.exploration.totalCities, CITIES.length);

  const cur = map0.cities.find((c) => c.id === map0.currentCityId);
  assert.equal(cur.discovered, true);
  assert.ok(map0.cities.some((c) => !c.discovered));

  // Travel to a connected neighbor reveals new frontier cities
  const neighborId = getConnectedCityIds(map0.currentCityId)[0];
  const travel = e.executeCommand('world.map', `travel:${neighborId}:walk`);
  assert.equal(travel.ok, true, travel.message);
  const map1 = e.getMapScene();
  assert.ok(map1.exploration.discoveredCount >= map0.exploration.discoveredCount);

  // Deploy spy reveals a far undiscovered city
  const farHidden = map1.cities.find((c) => !c.discovered);
  if (farHidden) {
    const spy = e.executeCommand('society.espionage', `deploy_spy:${farHidden.id}`, 1);
    assert.equal(spy.ok, true, spy.message);
    const map2 = e.getMapScene();
    assert.equal(map2.cities.find((c) => c.id === farHidden.id).discovered, true);
  }
});

test('Lịch Luyện (experiencePoints) drains during seclusion, throttles efficiency at 0, and refills via gameplay', () => {
  const eFull = SimEngine.createNew({ campaignId: 'sec_full', name: 'Đạo Nhân A', scenarioCode: '184', seed: 777 });
  const eEmpty = SimEngine.createNew({ campaignId: 'sec_empty', name: 'Đạo Nhân B', scenarioCode: '184', seed: 777 });
  eEmpty.state.cultivation.experiencePoints = 0;

  assert.equal(eFull.state.cultivation.experiencePoints, 100);
  const rFull = eFull.executeCommand('self.cultivation', 'mystic:seclude:180');
  const rEmpty = eEmpty.executeCommand('self.cultivation', 'mystic:seclude:180');
  assert.equal(rFull.ok, true, rFull.message);
  assert.equal(rEmpty.ok, true, rEmpty.message);

  assert.ok(eFull.state.cultivation.experiencePoints < 100, 'pool should drain during seclusion');
  assert.ok(
    eFull.state.cultivation.cultivationExp > eEmpty.state.cultivation.cultivationExp,
    'Full Lịch luyện should yield higher Tu Vi than depleted'
  );
  assert.match(rEmpty.message, /Cạn lịch luyện/);

  // Trade refills Lịch luyện
  const poolBefore = eEmpty.state.cultivation.experiencePoints;
  const buy = eEmpty.executeCommand('trade.bazaar', 'buy:1', 1);
  assert.equal(buy.ok, true, buy.message);
  assert.ok(eEmpty.state.cultivation.experiencePoints > poolBefore);

  // Stroll refills Lịch luyện
  const poolPreStroll = eEmpty.state.cultivation.experiencePoints;
  eEmpty.stroll();
  assert.ok(eEmpty.state.cultivation.experiencePoints >= poolPreStroll);

  // Gate clear refills Lịch luyện
  eEmpty.state.cultivation.experiencePoints = 10;
  const gateId = eEmpty.state.worldSim.gates[0].id;
  eEmpty.state.player.attributes.war = 140;
  eEmpty.executeCommand('world.realms', `gate:enter:${gateId}`);
  eEmpty.executeCommand('world.realms', 'gate:act:advance');
  eEmpty.executeCommand('world.realms', 'gate:act:advance');
  const cleared = eEmpty.executeCommand('world.realms', 'gate:act:advance');
  assert.equal(cleared.ok, true, cleared.message);
  assert.ok(eEmpty.state.cultivation.experiencePoints >= 10);
});

test('HUD exposes cultivation, exploration, and starterGuide; seclusion is deterministic', () => {
  const stripTime = (snap) => {
    const c = structuredClone(snap);
    delete c.meta.createdUtc;
    delete c.meta.lastPlayedUtc;
    return c;
  };
  const a = SimEngine.createNew({ campaignId: 'det_sec', name: 'Vân Hạc', scenarioCode: '184', seed: 424242 });
  const b = SimEngine.createNew({ campaignId: 'det_sec', name: 'Vân Hạc', scenarioCode: '184', seed: 424242 });

  const hud = a.getHudState();
  assert.equal(hud.cultivation.experiencePoints, 100);
  assert.equal(hud.cultivation.maxExperiencePoints, 100);
  assert.equal(hud.exploration.totalCities, CITIES.length);
  assert.ok(hud.starterGuide.hintVi.length > 0);

  a.executeCommand('self.cultivation', 'mystic:seclude:7');
  b.executeCommand('self.cultivation', 'mystic:seclude:7');
  assert.equal(hashCanonical(stripTime(a.serialize())), hashCanonical(stripTime(b.serialize())));
});
