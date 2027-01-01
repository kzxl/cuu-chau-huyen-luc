import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignState } from '../src/core/state.js';
import { SimEngine } from '../src/modules/engine.js';
import { applyAbodeThreat } from '../src/modules/abode-events.js';
import { tickCityEconomyDay } from '../src/modules/world-sim/city-economy.js';

test('breed harvest and demand commands route through the engine', () => {
  const engine = SimEngine.createNew({ campaignId: 'v14_breed_route', scenarioCode: '184', seed: 17 });
  const state = engine.state;
  state.player.beasts ??= { roster: [], pendingEncounter: null, eggs: [], nextId: 2 };
  state.player.beasts.roster = [{ id: 1, nameVi: 'Thanh Lang', speciesCode: 'wolf', bond: 40, tier: 1, injuredUntilDay: 0 }];
  const preview = engine.previewCommand('trade.crafts', 'breed:harvest:1');
  assert.equal(preview.beastId, 1);
  assert.equal(preview.canHarvest, true);
  const harvested = engine.executeCommand('trade.crafts', 'breed:harvest:1');
  assert.equal(harvested.ok, true);
  assert.equal(engine.previewCommand('trade.crafts', 'breed:demand').cityId, state.player.currentCityId);
  assert.equal(engine.executeCommand('trade.crafts', 'breed:demand').ok, true);
  const invalid = engine.executeCommand('trade.crafts', 'breed:harvest:999');
  assert.equal(invalid.ok, false);
  assert.equal(invalid.errorCode, 'breed.invalid');
});

test('daily city economy replay is deterministic and does not consume rngState', () => {
  const make = () => SimEngine.createNew({ campaignId: 'v14_city_economy', scenarioCode: '184', seed: 29 });
  const isolated = make();
  const rngBefore = isolated.state.rngState;
  tickCityEconomyDay(isolated.state);
  assert.equal(isolated.state.rngState, rngBefore, 'tickCityEconomyDay leaves rngState untouched');
  const daily = make();
  const monthly = make();
  for (let i = 0; i < 30; i += 1) daily.advanceDays(1);
  monthly.advanceDays(30);
  assert.deepEqual(daily.state.worldSim.cityEconomy.cities, monthly.state.worldSim.cityEconomy.cities);
  assert.ok(Object.keys(daily.state.worldSim.cityEconomy.cities).length > 0);
});

test('active Hộ Sơn Trận improves abode mitigation and reduces losses', () => {
  const make = () => {
    const state = createCampaignState({ campaignId: 'v14_formation_defense', seed: 31, startCityId: 1 });
    state.abode.founded = true;
    state.abode.facilities = { spiritArray: 0, herbGarden: 0, pillRoom: 0, wardArray: 0, beastPen: 0 };
    Object.assign(state.abode, { storedExp: 1000, storedHerbs: 100, storedBeastMats: 100 });
    return state;
  };
  const exposed = make();
  const guarded = make();
  const today = guarded.clock?.dayIndex ?? 0;
  guarded.player.formations = {
    stock: { ho_son_tran: 1 },
    active: { code: 'ho_son_tran', deployedDay: today, expiresDay: today + 30, bonus: { abodeDefensePct: 20 } },
  };
  const baseline = applyAbodeThreat(exposed, { severity: 3 });
  const defended = applyAbodeThreat(guarded, { severity: 3 });
  assert.equal(defended.formationDefensePct, 20);
  assert.ok(defended.mitigationPct > baseline.mitigationPct);
  assert.ok(defended.lostExp < baseline.lostExp);
  assert.ok(defended.lostHerbs < baseline.lostHerbs);
});
