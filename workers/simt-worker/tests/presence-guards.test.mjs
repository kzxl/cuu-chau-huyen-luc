import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { helpNpcBreakthrough } from '../src/modules/world-sim/npcs.js';
import { supportGrandCalamity } from '../src/modules/world-sim/politics.js';
import { executeProposalAction } from '../src/modules/npc-interactions/sessions.js';

function fresh(seed = 8201) {
  const state = SimEngine.createNew({ campaignId: `presence_${seed}`, name: 'Lâm Phong', scenarioCode: '184', seed }).state;
  state.worldSim.npcProposals = [];
  return state;
}

function errorCode(fn, code) {
  assert.throws(fn, (error) => error?.code === code);
}

test('breakthrough requires same city and leaves resources unchanged on rejection', () => {
  const npc = HERO_NPCS[0];
  const s = fresh();
  const st = s.worldSim.npcStates[npc.id];
  st.escortExpiresDay = s.clock.dayIndex + 10;
  s.worldSim.npcLocations[npc.id] = (s.player.currentCityId % 132) + 1;
  const stamina = s.player.stamina, fatigue = s.player.fatigue;
  errorCode(() => helpNpcBreakthrough(s, npc.id), 'location.different_city');
  assert.equal(s.player.stamina, stamina); assert.equal(s.player.fatigue, fatigue);
  s.worldSim.npcLocations[npc.id] = s.player.currentCityId;
  s.player.wildSiteCityId = s.player.currentCityId;
  errorCode(() => helpNpcBreakthrough(s, npc.id), 'location.in_wilds');
  assert.equal(s.player.stamina, stamina); assert.equal(s.player.fatigue, fatigue);
  delete s.player.wildSiteCityId; s.activeSession = { kind: 'test' };
  errorCode(() => helpNpcBreakthrough(s, npc.id), 'session.active');
  assert.equal(s.player.stamina, stamina); assert.equal(s.player.fatigue, fatigue);
});

test('breakthrough succeeds in same city', () => {
  const npc = HERO_NPCS[0], s = fresh(8202), st = s.worldSim.npcStates[npc.id];
  st.escortExpiresDay = s.clock.dayIndex + 10; s.worldSim.npcLocations[npc.id] = s.player.currentCityId;
  const before = s.player.stamina;
  helpNpcBreakthrough(s, npc.id);
  assert.equal(s.player.stamina, before - 15);
});

test('grand calamity fight is local while remote donations remain allowed', () => {
  const s = fresh(8203); s.worldSim.grandCalamity = { id: 1, cityId: s.player.currentCityId + 1, resolved: false, kind: 'beast_tide', severity: 1 };
  const before = s.player.stamina;
  errorCode(() => supportGrandCalamity(s, 'fight'), 'location.different_city');
  assert.equal(s.player.stamina, before);
  assert.doesNotThrow(() => supportGrandCalamity(s, 'supply'));
});

test('proposal accepts require local presence; letters and decline remain remote', () => {
  const kinds = ['gate_coop', 'rescue_sos', 'spar_challenge'];
  for (const kind of kinds) {
    const s = fresh(8300 + kinds.indexOf(kind));
    const id = 990 + kinds.indexOf(kind);
    s.worldSim.npcProposals.push({ id, kind, npcId: HERO_NPCS[0].id, npcNameVi: HERO_NPCS[0].nameVi, cityId: s.player.currentCityId + 1 });
    errorCode(() => executeProposalAction(s, id, 'accept'), 'location.different_city');
  }
  {
    const s = fresh(8401);
    const id = 991;
    s.worldSim.npcProposals.push({ id, kind: 'trade_offer', npcId: HERO_NPCS[0].id, npcNameVi: HERO_NPCS[0].nameVi, cityId: s.player.currentCityId + 1,
      tradeMode: 'buy', itemId: 1, itemNameVi: 'vật phẩm', qty: 1, offerPrice: 1 });
    assert.doesNotThrow(() => executeProposalAction(s, id, 'decline'));
  }
  {
    const s = fresh(8402), id = 992;
    s.worldSim.npcProposals.push({ id, kind: 'trade_offer', npcId: HERO_NPCS[0].id, npcNameVi: HERO_NPCS[0].nameVi, cityId: s.player.currentCityId + 1,
      tradeMode: 'sell', itemId: 1, itemNameVi: 'vật phẩm', qty: 1, offerPrice: 1 });
    assert.doesNotThrow(() => executeProposalAction(s, id, 'accept'));
  }
  {
    const s = fresh(8403), id = 993;
    s.worldSim.npcProposals.push({ id, kind: 'rescue_sos', npcId: HERO_NPCS[0].id, npcNameVi: HERO_NPCS[0].nameVi, cityId: s.player.currentCityId });
    assert.doesNotThrow(() => executeProposalAction(s, id, 'accept'));
    assert.equal(s.activeSession?.kind, 'npc_rescue');
  }
});
