import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { recordGearDeed } from '../src/modules/gear-memory.js';

const sourcePaths = [
  '../src/modules/adventures.js',
  '../src/modules/world/adventures.js',
  '../src/modules/wilderness.js',
];

test('adventure and wilderness deeds use valid equipment slots', async () => {
  for (const relativePath of sourcePaths) {
    let source;
    try {
      source = await readFile(new URL(relativePath, import.meta.url), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    assert.doesNotMatch(source, /recordGearDeed\s*\(\s*state\s*,\s*['"](?:weapon|tool)['"]/,
      `${relativePath} passes an invalid slot to recordGearDeed`);
  }
});

test('wilderness and secret realm deeds update sword provenance and tolerate an empty slot', () => {
  const engine = SimEngine.createNew({ campaignId: 'gear-deed-slot', scenarioCode: '184', seed: 123 });
  const { state } = engine;
  state.player.equipment.sword = 16;

  const deed = recordGearDeed(state, 'sword', {
    kind: 'battle',
    summary: 'Thắng trận bí cảnh và hoang dã',
    killDelta: 2,
    battleDelta: 1,
  });
  assert.ok(deed.record);
  assert.equal(deed.record.killCount, 2);
  assert.equal(deed.record.battleCount, 1);
  assert.match(deed.record.history.at(-1).text, /bí cảnh và hoang dã/);

  state.player.equipment.sword = null;
  assert.doesNotThrow(() => recordGearDeed(state, 'sword', { kind: 'tribulation', summary: 'Pháp bảo trống' }));
});
