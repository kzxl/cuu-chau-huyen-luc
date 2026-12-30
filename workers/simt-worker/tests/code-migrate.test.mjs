import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { CODE_MAP, migrateSaveCodes } from '../src/core/code-migrate.js';
import { createCampaignState } from '../src/core/state.js';

test('An old wonder key such as thien_kinh becomes heaven_capital and keeps its day', () => {
  const state = { wonders: { thien_kinh: 42, unknown_wonder: 7 } };
  migrateSaveCodes(state);
  assert.equal(state.wonders.heaven_capital, 42);
  assert.equal(state.wonders.thien_kinh, undefined);
  assert.equal(state.wonders.unknown_wonder, 7);
});

test('An old constitution code pham_the becomes mortal_body', () => {
  const state = { player: { constitutionCode: 'pham_the' } };
  migrateSaveCodes(state);
  assert.equal(state.player.constitutionCode, 'mortal_body');
});

test('A current English code is unchanged', () => {
  const state = {
    wonders: { heaven_capital: 9 },
    player: { constitutionCode: 'mortal_body' },
    activeSession: { realmCode: 'jade_pool_peak' },
  };
  migrateSaveCodes(state);
  assert.equal(state.wonders.heaven_capital, 9);
  assert.equal(state.player.constitutionCode, 'mortal_body');
  assert.equal(state.activeSession.realmCode, 'jade_pool_peak');
  assert.equal(CODE_MAP.heaven_capital, undefined);
  assert.equal(CODE_MAP.mortal_body, undefined);
});

test('fromSnapshot applies the migration', () => {
  const snapshot = createCampaignState({ campaignId: 'migrate-old', name: 'Lữ Khách', scenarioCode: '184', seed: 11, startCityId: 1 });
  snapshot.wonders = { thien_kinh: 18 };
  snapshot.player.constitutionCode = 'pham_the';
  const engine = SimEngine.fromSnapshot(snapshot);
  assert.equal(engine.state.wonders.heaven_capital, 18);
  assert.equal(engine.state.wonders.thien_kinh, undefined);
  assert.equal(engine.state.player.constitutionCode, 'mortal_body');
  assert.equal(snapshot.wonders.thien_kinh, 18);
  assert.equal(snapshot.player.constitutionCode, 'pham_the');
});
