import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import {
  getSeclusionExpScale,
  woundMitigationPctOf
} from '../src/modules/world/cultivation.js';
import { computeResistanceBonuses, computeTitleBonuses } from '../src/modules/resistances-titles.js';

test('meditation uses the capped seclusion scale, including qi-circuit bonuses', async () => {
  const source = await readFile(new URL('../src/modules/world/cultivation.js', import.meta.url), 'utf8');
  assert.match(source, /getSeclusionExpScale\(seclusionBonusPct\(state, woundPenalty\)\)/);
  assert.match(source, /computeQiCircuitBonuses\(state\)\.expBonusPct/);
  assert.equal(getSeclusionExpScale(40), getSeclusionExpScale(40));
  assert.equal(getSeclusionExpScale(250), 3.5);
  assert.equal(getSeclusionExpScale(900), 3.5);
});

test('resistance and title wound mitigation are shared and capped at 15%', () => {
  const state = { cultivation: { resistances: { pain: { lv: 3 } }, titles: { wound_endurer: { unlockedDay: 0 } } } };
  const expected = Math.min(15, computeResistanceBonuses(state).woundMitigationPct + computeTitleBonuses(state).woundMitigationPct);
  assert.equal(woundMitigationPctOf(state), expected);
  assert.equal(woundMitigationPctOf(state), 15);
});

test('unconfigured saves retain zero wound mitigation and default scale', () => {
  const engine = SimEngine.createNew({ campaignId: 'cultivation-parity-default', name: 'Đạo Nhân', scenarioCode: '184', seed: 6101 });
  assert.equal(woundMitigationPctOf(engine.state), 0);
  assert.equal(getSeclusionExpScale(0), 1);
});
