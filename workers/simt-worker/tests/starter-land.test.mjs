import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';

test('new campaign must rent a starter plot before planting; saved rented plots remain rented', () => {
  const engine = SimEngine.createNew({ campaignId: 'starter_land_test', scenarioCode: '184', seed: 73 });
  const cityId = engine.state.player.currentCityId;
  assert.deepEqual(engine.state.farms.map((plot) => plot.rented), [false, false]);
  const screen = engine.getScreen('cultivation.farm');
  assert.equal(screen.sections[0].rows[0].commands.length, 0);
  assert.equal(screen.sections[0].rows[0].isMuted, true);

  const cash = engine.state.ledger.liquid;
  const rented = engine.executeCommand('cultivation.farm', 'rent_plot');
  assert.equal(rented.ok, true, rented.message);
  assert.equal(engine.state.ledger.liquid, cash - 120);
  assert.equal(engine.state.farms.find((plot) => plot.cityId === cityId && plot.rented).rented, true);
  const plotId = engine.state.farms.find((plot) => plot.cityId === cityId && plot.rented).id;
  const planted = engine.executeCommand('cultivation.farm', `plant:${plotId}:1`);
  assert.equal(planted.ok, true, planted.message);
  assert.equal(engine.state.farms.find((plot) => plot.id === plotId).seedId, 1);

  const oldSave = engine.serialize();
  oldSave.farms.forEach((plot) => { plot.rented = true; });
  const loaded = SimEngine.fromSnapshot(oldSave);
  assert.deepEqual(loaded.state.farms.map((plot) => plot.rented), [true, true]);
});
