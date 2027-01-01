import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignState } from '../src/core/state.js';
import { ensureInitialGates, tickGateDays } from '../src/modules/gates.js';
import { resolveQuestChainAtCity, unlockClue } from '../src/modules/world/quest-chains.js';
import { COMMAND_ROUTES, ENGINE_COMMAND_HANDLERS, resolveCommandRoute } from '../src/modules/engine/command-registry.js';
import { renderCultivationHub } from '../src/modules/hubs/self-hubs.js';

function makeAbodeState(wardLv) {
  const state = createCampaignState({ campaignId: 'gate-threat', name: 'Test', scenarioCode: '184', seed: 101 });
  state.abode = {
    founded: true,
    cityId: 1,
    nameVi: 'Thiên Kinh Động Phủ',
    level: Math.max(1, wardLv),
    facilities: { spiritArray: 3, herbGarden: 3, pillRoom: 1, wardArray: wardLv, beastPen: 2 },
    assignedRetainerIds: [],
    storedExp: 400,
    storedQi: 150,
    storedHerbs: 20,
    storedBeastMats: 16,
    lastTickDay: state.clock.dayIndex,
  };
  ensureInitialGates(state);
  const g = state.worldSim.gates[0];
  g.anchorCityId = 1;
  g.anchorCityNameVi = 'Thiên Kinh';
  g.rank = 'C';
  g.expiresDay = state.clock.dayIndex;
  return state;
}

test('expired gate breaking at abode city triggers abode threat and wardArray repels damage', () => {
  const unwarded = makeAbodeState(0);
  const warded = makeAbodeState(5);

  tickGateDays(unwarded, 1);
  tickGateDays(warded, 1);

  assert.ok(unwarded.abode.storedExp < 400, 'unwarded abode should lose storedExp on Gate Break');
  assert.ok(unwarded.abode.storedHerbs < 20, 'unwarded abode should lose storedHerbs on Gate Break');
  assert.equal(warded.abode.storedExp, 400, 'Lv 5 wardArray should repel rank-C Gate Break');
  assert.equal(warded.abode.storedHerbs, 20);
  assert.ok(unwarded.chronicle.some((entry) => /Yêu triều/.test(entry.title)));
});

test('command registry routes quest_chain:resolve to resolveQuestChainAtCity', () => {
  const state = createCampaignState({ campaignId: 'qc-cmd', name: 'Test', scenarioCode: '184', seed: 202 });
  const clue = unlockClue(state, { chainId: 'ancient_tomb_map' });
  assert.ok(clue);
  assert.equal(resolveCommandRoute(COMMAND_ROUTES, `quest_chain:resolve:${clue.cityId}:study`)?.handler, 'quest_chain');
  const out = ENGINE_COMMAND_HANDLERS.quest_chain.execute(`quest_chain:resolve:${clue.cityId}:study`, { state });
  assert.equal(out.ok, true);
  assert.equal(state.worldSim.questChains.active[0].act, 2);

  const missing = ENGINE_COMMAND_HANDLERS.quest_chain.execute('quest_chain:resolve:999:study', { state });
  assert.equal(missing.ok, false);
});

test('command registry routes ritual_bt:view cleanly', () => {
  const state = createCampaignState({ campaignId: 'ritual-cmd', name: 'Test', scenarioCode: '184', seed: 404 });
  assert.equal(resolveCommandRoute(COMMAND_ROUTES, 'ritual_bt:view:none:any:')?.handler, 'ritual_bt');
  const viewRes = ENGINE_COMMAND_HANDLERS.ritual_bt.execute('ritual_bt:view:none:any:', { state });
  assert.equal(viewRes.ok, true);
  assert.ok(viewRes.ritualView && Array.isArray(viewRes.ritualView.rows));
});

test('self.cultivation surfaces pacing summary notes and Hoa Than summit guidance', () => {
  const state = createCampaignState({ campaignId: 'pacing-ui', name: 'Test', scenarioCode: '184', seed: 303 });
  state.cultivation.realmTier = 0;
  state.cultivation.cultivationExp = 10;
  const early = renderCultivationHub(state);
  assert.equal(early.filterChips.length, 3);
  assert.ok(early.adviceNotes.some((n) => /bế quan/.test(n)));

  state.cultivation.realmTier = 5;
  state.cultivation.cultivationExp = 2500;
  const summit = renderCultivationHub(state);
  assert.ok(summit.alerts.some((a) => /Hóa Thần|Luân Hồi|Phi Thăng|Bí Cảnh|S/.test(a.message)));
});
