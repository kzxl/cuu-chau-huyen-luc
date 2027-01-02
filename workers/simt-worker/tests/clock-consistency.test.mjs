import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { fromDayIndex } from '../src/core/clock.js';

const fresh = (campaignId) => SimEngine.createNew({ campaignId, name: 'Clock Test', scenarioCode: '184', seed: 314159 });

function assertReplayParity(days, label) {
  const daily = fresh(`${label}-daily`);
  const span = fresh(`${label}-span`);
  for (let i = 0; i < days; i += 1) daily.advanceDays(1, { includeMap: false });
  span.advanceDays(days, { includeMap: false });

  assert.equal(daily.state.clock.dayIndex, span.state.clock.dayIndex);
  assert.equal(daily.state.worldSim.gates.length, span.state.worldSim.gates.length);
  assert.equal(daily.state.lastCommissionRefreshDay, span.state.lastCommissionRefreshDay);
  assert.deepEqual(daily.state.commissions, span.state.commissions);
  assert.deepEqual(daily.state.tournament, span.state.tournament);
  assert.equal(daily.state.rngState, span.state.rngState);
  const startDay = fresh('clock-origin').state.clock.dayIndex;
  assert.deepEqual(daily.state.worldSim.auction, span.state.worldSim.auction);
  return { daily, span, startDay };
}

test('sampled world cadence agrees across two daily advances and one 2-day advance', () => {
  assertReplayParity(2, 'clock-two');
});

test('sampled world cadence agrees across 30 daily advances and one 30-day advance', () => {
  const { span, startDay } = assertReplayParity(30, 'clock-thirty');
  assert.ok(span.state.worldSim.gates.every((g) => g.expiresDay > span.state.clock.dayIndex));
  assert.ok(new Set(span.state.worldSim.gates.map((g) => g.spawnDay)).size > 1, 'gates must spawn across days, not all on the final day');
  assert.ok(span.state.worldSim.gates.some((g) => g.spawnDay > startDay && g.spawnDay < span.state.clock.dayIndex));
});

test('3600-day advance preserves the exact clock and calendar fields', () => {
  const engine = fresh('clock-long');
  const start = engine.state.clock.dayIndex;
  for (let left = 3600; left > 0; left -= 30) engine.advanceDays(30, { includeMap: false });

  assert.equal(engine.state.clock.dayIndex, start + 3600);
  assert.deepEqual(
    { year: engine.state.clock.year, month: engine.state.clock.month, day: engine.state.clock.day },
    fromDayIndex(start + 3600),
  );
});
