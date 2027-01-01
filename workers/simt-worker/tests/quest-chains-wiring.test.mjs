import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { QUEST_CLUE_CAP, recordClueUnlocked } from '../src/modules/world/stroll.js';
import {
  QUEST_CHAINS,
  getActiveMapClues,
  linkUnlockedClueToChain,
  matchChainForClue,
  resolveQuestChainAtCity
} from '../src/modules/world/quest-chains.js';

const newGame = () => SimEngine.createNew({ campaignId: 'qc-wiring', name: 'Lâm Trần', scenarioCode: '184', seed: 7 });
const CONTINENTS = ['central_earth', 'far_north', 'sacred_chant', 'myriad_isles', 'star_sands', 'mist_hidden', 'crimson_sun', 'thunder_plain', 'feathered_serpent', 'primordial_wilds', 'endless_night'];

test('every continent maps to exactly one chain, deterministically', () => {
  assert.equal(QUEST_CLUE_CAP, 32);
  assert.deepEqual([...new Set(QUEST_CHAINS.map((c) => c.continent))].sort(), [...CONTINENTS].sort());
  for (const continent of CONTINENTS) {
    const a = matchChainForClue({ continent, kind: 'ruin' });
    assert.equal(a.continent, continent);
    assert.equal(matchChainForClue({ continent, kind: 'map' }).id, a.id);
  }
  assert.equal(matchChainForClue({ cityId: 129 }).continent, 'endless_night');
  assert.equal(matchChainForClue({ kind: 'map' }).id, 'ancient_tomb_map');
  assert.equal(matchChainForClue({ kind: 'unknown' }), null);
  assert.equal(matchChainForClue(null), null);
});

test('recordClueUnlocked links a continent clue into worldSim.questChains.active', () => {
  const { state } = newGame();
  const out = recordClueUnlocked(state, { code: 'stroll.test_north', source: 'stroll', kind: 'ruin', continent: 'endless_night', cityId: 113, titleVi: 'Dấu băng' });
  assert.equal(out.isNew, true);
  assert.equal(out.chainId, 'whale_song_seal');
  const active = state.worldSim.questChains.active;
  assert.equal(active.length, 1);
  assert.equal(active[0].chainId, 'whale_song_seal');
  const def = QUEST_CHAINS.find((c) => c.id === 'whale_song_seal');
  assert.equal(active[0].clues[0].cityId, def.acts[0].cityId);
  assert.ok(getActiveMapClues(state).some((c) => c.cityId === def.acts[0].cityId));
});

test('duplicate clue codes stay idempotent and do not spawn extra runs', () => {
  const { state } = newGame();
  const clue = { code: 'trace.dup', kind: 'map', continent: 'sacred_chant', cityId: 65, titleVi: 'Dấu lặp' };
  assert.equal(recordClueUnlocked(state, clue).isNew, true);
  const snapshot = JSON.stringify(state.worldSim.questChains);
  const again = recordClueUnlocked(state, clue);
  assert.equal(again.isNew, false);
  assert.equal(again.chainId, 'palm_leaf_pilgrimage');
  assert.equal(state.questClues.unlocked.length, 1);
  assert.equal(JSON.stringify(state.worldSim.questChains), snapshot);
  // A different code on the same continent keeps the one run alive instead of starting another.
  const other = recordClueUnlocked(state, { ...clue, code: 'trace.dup2' });
  assert.equal(other.isNew, true);
  assert.equal(state.worldSim.questChains.active.filter((r) => r.chainId === 'palm_leaf_pilgrimage').length, 1);
  assert.equal(recordClueUnlocked(state, { code: '' }), null);
});

test('map scene exposes signals.questClues in compact and full payloads', () => {
  const engine = newGame();
  recordClueUnlocked(engine.state, { code: 'stroll.map_sig', kind: 'ruin', continent: 'mist_hidden', cityId: 84 });
  const full = engine.getMapScene();
  const compact = engine.getMapScene({ compact: true });
  for (const payload of [full, compact]) {
    assert.ok(Array.isArray(payload.signals.questClues));
    assert.equal(payload.signals.questClues.length, 1);
    assert.equal(payload.signals.questClues[0].cityId, 84);
    for (const key of ['auction', 'tournament', 'calamity', 'abode', 'sect', 'escortCityIds', 'urgentGate', 'letters', 'hunts', 'wounded', 'jobs', 'leads', 'proposalCount']) {
      assert.ok(key in payload.signals, key);
    }
  }
});

test('resolveQuestChainAtCity advances acts, archives completion, and pays a reward', () => {
  const { state } = newGame();
  assert.deepEqual(resolveQuestChainAtCity(state, 108), { ok: false, reason: 'no_clue_at_city' });
  const link = linkUnlockedClueToChain(state, { continent: 'primordial_wilds' });
  assert.equal(link.chainId, 'dreamtime_songline');
  const def = QUEST_CHAINS.find((c) => c.id === 'dreamtime_songline');
  assert.deepEqual(resolveQuestChainAtCity(state, def.acts[1].cityId), { ok: false, reason: 'no_clue_at_city' });
  const fameBefore = state.player.fame || 0;
  const expBefore = state.cultivation.cultivationExp || 0;
  const virtueBefore = state.worldSim.karma?.virtue || 0;
  let result;
  for (let i = 0; i < def.acts.length; i += 1) {
    result = resolveQuestChainAtCity(state, def.acts[i].cityId, 'study');
    assert.equal(result.ok, true);
    assert.equal(result.completed, i === def.acts.length - 1);
  }
  assert.ok(result.reward.fame > 0 && result.reward.exp > 0 && result.reward.virtue > 0);
  assert.equal(state.player.fame, fameBefore + result.reward.fame);
  assert.ok(state.cultivation.cultivationExp > expBefore);
  assert.ok(state.worldSim.karma.virtue > virtueBefore);
  const store = state.worldSim.questChains;
  assert.equal(store.active.some((r) => r.chainId === 'dreamtime_songline'), false);
  assert.ok(store.archived.some((r) => r.chainId === 'dreamtime_songline' && r.completed));
  assert.match(state.chronicle.at(-1).title, /Lối Ca Mộng Thời/);
  // A completed chain is not restarted by a later clue from the same continent.
  assert.equal(linkUnlockedClueToChain(state, { continent: 'primordial_wilds' }), null);
  assert.deepEqual(resolveQuestChainAtCity(state, def.acts[0].cityId), { ok: false, reason: 'no_clue_at_city' });
});
