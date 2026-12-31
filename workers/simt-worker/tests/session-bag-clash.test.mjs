import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { listSessionConsumables } from '../src/modules/economy/commands.js';

function fresh(name) {
  const engine = SimEngine.createNew({ campaignId: name, name: 'Lữ Khách', scenarioCode: '184', seed: 21 });
  engine.state.player.stamina = 40;
  engine.state.player.maxStamina = 120;
  engine.state.player.fatigue = 0;
  engine.state.cultivation.spiritQi = 40;
  return engine;
}

function bagOfCity(engine) {
  const cityId = engine.state.player.currentCityId;
  if (!engine.state.bag[cityId]) engine.state.bag[cityId] = {};
  return engine.state.bag[cityId];
}

test('a rift lists recovery pills and leaves breakthrough pills in the bag', () => {
  const engine = fresh('session_bag_list');
  const bag = bagOfCity(engine);
  bag[11] = 2;
  bag[24] = 1;
  const gate = engine.state.worldSim.gates.find((item) => item.rank === 'E') || engine.state.worldSim.gates[0];
  engine.state.player.currentCityId = gate.anchorCityId;
  bagOfCity(engine)[11] = 2;
  bagOfCity(engine)[24] = 1;
  const entered = engine.executeCommand('world.realms', `gate:enter:${gate.id}`);
  assert.equal(entered.ok, true, entered.message);
  const uses = entered.session.bagUses;
  assert.ok(uses.some((item) => item.id === 11 && item.qty === 2));
  assert.equal(uses.some((item) => item.id === 24), false);
  assert.equal(listSessionConsumables(engine.state).some((item) => item.id === 24), false);
});

test('using a recovery pill inside a rift restores stamina and a floor win offers the next fight', () => {
  const engine = fresh('session_bag_use');
  const gate = engine.state.worldSim.gates.find((item) => item.rank === 'E') || engine.state.worldSim.gates[0];
  engine.state.player.currentCityId = gate.anchorCityId;
  bagOfCity(engine)[11] = 1;
  bagOfCity(engine)[24] = 1;
  assert.equal(engine.executeCommand('world.realms', `gate:enter:${gate.id}`).ok, true);

  const blocked = engine.executeCommand('world.realms', 'gate:act:pill:24');
  assert.equal(blocked.ok, false);
  assert.equal(bagOfCity(engine)[24], 1);

  const before = engine.state.player.stamina;
  const used = engine.executeCommand('world.realms', 'gate:act:pill:11');
  assert.equal(used.ok, true, used.message);
  assert.ok(engine.state.player.stamina > before);
  assert.equal(bagOfCity(engine)[11] ?? 0, 0);
  assert.equal(used.session.bagUses.some((item) => item.id === 11), false);

  engine.state.player.stamina = Math.max(engine.state.player.stamina, 90);
  const hit = engine.executeCommand('world.realms', 'gate:act:advance');
  assert.equal(hit.ok, true, hit.message);
  assert.ok(hit.clash);
  if (engine.state.activeSession?.kind === 'gate' && engine.state.activeSession.step <= 3) {
    assert.equal(hit.clash.againCommand, 'gate:act:advance');
    assert.ok(Array.isArray(hit.clash.bagUses));
  } else {
    assert.equal(hit.clash.againCommand, null);
  }
});
