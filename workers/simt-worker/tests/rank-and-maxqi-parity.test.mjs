import test from 'node:test';
import assert from 'node:assert/strict';
import { rankFor, realmNameVi } from '../src/core/rank-ladder.js';
import { effectiveMaxQi } from '../src/core/player-stats.js';
import { MYSTIC_REALMS } from '../src/core/world-data.js';
import { qiCap } from '../src/modules/world/shared.js';
import { addProgress } from '../src/modules/character/shared.js';
import { cityFinds } from '../src/modules/city-finds.js';
import { treasureView } from '../src/modules/treasures.js';

test('rankFor uses a custom threshold key while retaining the minXp default', () => {
  const ranks = [{ minXp: 0, minFame: 0 }, { minXp: 100, minFame: 50 }, { minXp: 300, minFame: 150 }];
  assert.equal(rankFor(150, ranks).current, ranks[1]);
  assert.deepEqual(rankFor(100, ranks, 'minFame'), {
    current: ranks[1], next: ranks[2], index: 1, progressPct: 50,
  });
});

test('effectiveMaxQi is read-only and matches world qiCap and character progression', () => {
  const state = { cultivation: { realmTier: 2, maxQiBonus: 7, methodQiBonus: 5, workshopQiBonus: 3, spiritQi: 0 } };
  const before = structuredClone(state);
  const expected = effectiveMaxQi(state);
  assert.equal(qiCap(state), expected);
  assert.deepEqual(state, before);
  addProgress(state, 0, expected + 20);
  assert.equal(state.cultivation.spiritQi, expected);
});

test('realm labels used by city finds and treasure locks match the core ladder', () => {
  const realmData = MYSTIC_REALMS[0];
  const find = cityFinds(Number(realmData.anchorCitadelId)).chances.find((entry) => entry.titleVi === `Huyền cảnh: ${realmData.nameVi}`);
  assert.ok(find);
  assert.ok(find.noteVi.includes(`Cần cảnh giới ${realmNameVi(realmData.minRealmTier)}.`));
  const locked = treasureView({ cultivation: { realmTier: 0 }, player: { treasures: [] } });
  assert.ok(JSON.stringify(locked).includes(`Cần ${realmNameVi(3)}`));
});
