import test from 'node:test';
import assert from 'node:assert/strict';
import {
  executeWorldCommand,
  getCultivationPacingSummary,
  getSeclusionExpScale,
  SECLUSION_BONUS_CAP_PCT
} from '../src/modules/world/cultivation.js';
import { SimEngine } from '../src/modules/engine.js';

test('extreme additive seclusion bonuses stop at the +250% cap', () => {
  assert.equal(SECLUSION_BONUS_CAP_PCT, 250);
  assert.equal(getSeclusionExpScale(250), 3.5);
  assert.equal(getSeclusionExpScale(100_000), 3.5);
  assert.ok(getSeclusionExpScale(100_000) <= 3.5);
});

test('pacing summary warns when breakthrough projection exceeds remaining lifespan', () => {
  const engine = SimEngine.createNew({ campaignId: 'pacing-risk', name: 'Đạo Nhân', scenarioCode: '184', seed: 5101 });
  engine.state.cultivation.realmTier = 0;
  engine.state.cultivation.cultivationExp = 0;
  engine.state.cultivation.ageYears = 79;
  const summary = getCultivationPacingSummary(engine.state);
  assert.equal(summary.atRisk, true);
  assert.ok(summary.yearsToBreakthrough > summary.remainingYears);
});

test('Hóa Thần pacing summary marks the summit and provides endgame guidance', () => {
  const engine = SimEngine.createNew({ campaignId: 'pacing-summit', name: 'Đạo Nhân', scenarioCode: '184', seed: 5102 });
  engine.state.cultivation.realmTier = 5;
  const summary = getCultivationPacingSummary(engine.state);
  assert.equal(summary.isSummit, true);
  assert.equal(summary.yearsToBreakthrough, 0);
  assert.equal(summary.atRisk, false);
  assert.match(summary.endgameStatusVi, /Tier-5.*Cổng S.*tông môn.*Luân Hồi/);
});

test('seclusion is deterministic and honors full, thin, and depleted pool phases', () => {
  const full = SimEngine.createNew({ campaignId: 'pacing-full', name: 'Đạo Nhân', scenarioCode: '184', seed: 5103 });
  const repeat = SimEngine.createNew({ campaignId: 'pacing-full', name: 'Đạo Nhân', scenarioCode: '184', seed: 5103 });
  const depleted = SimEngine.createNew({ campaignId: 'pacing-empty', name: 'Đạo Nhân', scenarioCode: '184', seed: 5103 });
  full.state.cultivation.experiencePoints = 30;
  repeat.state.cultivation.experiencePoints = 30;
  depleted.state.cultivation.experiencePoints = 0;

  const fullResult = executeWorldCommand(full.state, 'mystic:seclude:100');
  const repeatResult = executeWorldCommand(repeat.state, 'mystic:seclude:100');
  const depletedResult = executeWorldCommand(depleted.state, 'mystic:seclude:100');
  assert.deepEqual(fullResult, repeatResult);
  assert.equal(full.state.cultivation.cultivationExp, repeat.state.cultivation.cultivationExp);
  assert.ok(full.state.cultivation.cultivationExp > depleted.state.cultivation.cultivationExp);
  assert.match(depletedResult.message, /Cạn lịch luyện/);
});
