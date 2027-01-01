import test from 'node:test';
import assert from 'node:assert/strict';
import { CITIES } from '../src/core/world-data.js';
import { getAtmosphereModifiers, REGIONAL_PROFILES } from '../src/modules/world/regional-profiles.js';
import { CLUE_SOURCES, QUEST_CHAINS, ensureQuestChainsState, unlockClue, advanceQuestChainAct, getActiveMapClues } from '../src/modules/world/quest-chains.js';

const makeState = () => ({ clock: { dayIndex: 10 }, player: { currentCityId: 1 }, cultivation: { heartDemon: 0 }, worldSim: {}, chronicle: [] });

test('regional profiles cover all eleven continents and atmosphere is deterministic and capped', () => {
  assert.equal(Object.keys(REGIONAL_PROFILES).length, 11);
  for (const city of CITIES) {
    const state = { worldSim: {}, clock: { dayIndex: 42 } };
    assert.deepEqual(getAtmosphereModifiers(state, city), getAtmosphereModifiers(state, city));
    const result = getAtmosphereModifiers(state, city);
    for (const value of Object.values(result)) if (typeof value === 'number') assert.ok(Number.isFinite(value) && Math.abs(value) <= 100);
  }
});

test('curated clue chains progress across cities, persist, expire, cap, and archive cleanly', () => {
  assert.equal(Object.keys(CLUE_SOURCES).length, 4);
  assert.ok(QUEST_CHAINS.length >= 11);
  for (const id of ['ancient_tomb_map', 'fallen_sword_saint', 'forbidden_alchemy_vault', 'heavenly_star_relic']) assert.ok(QUEST_CHAINS.some((c) => c.id === id), id);
  const cityIds = new Set(CITIES.map((c) => c.id));
  assert.ok(QUEST_CHAINS.every((c) => c.acts.every((a) => cityIds.has(a.cityId))));
  assert.ok(QUEST_CHAINS.every((c) => c.acts.length >= 3 && c.acts.length <= 5 && new Set(c.acts.map((a) => a.cityId)).size > 1));
  const s = makeState(); const store = ensureQuestChainsState(s);
  assert.deepEqual(store.active, []);
  const first = unlockClue(s, { chainId: 'ancient_tomb_map' });
  assert.ok(['low', 'mid', 'high'].includes(first.reliability));
  assert.equal(first.verified, false); assert.ok(first.expiresDay > s.clock.dayIndex);
  assert.equal(getActiveMapClues(s)[0].cityId, first.cityId);
  const restored = JSON.parse(JSON.stringify(s));
  assert.equal(getActiveMapClues(restored)[0].id, first.id);
  let result;
  while (true) {
    result = advanceQuestChainAct(restored, 'ancient_tomb_map', 'study');
    assert.equal(result.ok, true);
    if (result.completed) break;
  }
  assert.equal(restored.worldSim.questChains.active.length, 0);
  assert.equal(restored.worldSim.questChains.archived.length, 1);
  assert.match(restored.chronicle.at(-1).title, /Địa Đồ Cổ Mộ/);
  assert.equal(advanceQuestChainAct(restored, 'ancient_tomb_map', 'study').ok, false);
  const capped = makeState();
  for (const c of QUEST_CHAINS) unlockClue(capped, { chainId: c.id });
  assert.equal(capped.worldSim.questChains.active.length, 6);
  capped.clock.dayIndex = 999;
  assert.deepEqual(getActiveMapClues(capped), []);
  capped.worldSim.questChains.active.push(...Array.from({ length: 8 }, (_, i) => ({ chainId: `extra${i}`, clues: [] })));
  capped.worldSim.questChains.archived = Array.from({ length: 20 }, (_, i) => ({ id: i }));
  assert.equal(ensureQuestChainsState(capped).active.length, 6);
  assert.equal(capped.worldSim.questChains.archived.length, 12);
});
