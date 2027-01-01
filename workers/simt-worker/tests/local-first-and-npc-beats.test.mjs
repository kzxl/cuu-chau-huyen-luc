import test from 'node:test';
import assert from 'node:assert/strict';
import { hashCanonical } from '@kzxl/zerojs/hash';
import { SimEngine, getScenariosDto } from '../src/modules/engine.js';
import { getNpcPersona, getNpcRelations, HERO_NPCS } from '../src/modules/character-data.js';
import {
  applyNpcRipple,
  checkProactiveCityEncounter,
  getCityNpcStalls,
  tickNpcInteractions,
} from '../src/modules/npc-interactions.js';
import { createLocalApi, SAVE_FILE_FORMAT } from '../public/js/local-store.js';
import { openAuction } from '../src/modules/auction-nemesis.js';

function makeMockStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    size: () => map.size,
  };
}

test('Local-First createLocalApi supports full save lifecycle, reload persistence, and .simt.json export/import', async () => {
  const storage = makeMockStorage();
  const api1 = createLocalApi({ SimEngine, getScenariosDto, storage });
  assert.equal(api1.mode, 'local');

  const scenarios = await api1.getScenarios();
  assert.ok(scenarios.length >= 1);

  const hud = await api1.createSave('Tiên Hạc', '184', 'female');
  assert.equal(hud.hasActiveSave, true);
  assert.equal(hud.honorificVi, 'Tiên Tử');
  const startCash = hud.liquidCash;

  const buy = await api1.executeCommand('trade.bazaar', 'buy:1', 1);
  assert.equal(buy.ok, true, buy.message);
  assert.ok(buy.state.liquidCash < startCash);

  const adv = await api1.advance(2);
  assert.equal(adv.ok, true, adv.message);

  // Fresh instance backed by same storage mimics page reload
  const api2 = createLocalApi({ SimEngine, getScenariosDto, storage });
  const reloadedHud = await api2.getState();
  assert.equal(reloadedHud.hasActiveSave, true);
  assert.equal(reloadedHud.playerName, 'Tiên Hạc');
  assert.equal(reloadedHud.liquidCash, buy.state.liquidCash);

  // Export & import round-trip
  const exported = await api2.exportSave();
  assert.match(exported.filename, /\.simt\.json$/);
  assert.equal(exported.payload.format, SAVE_FILE_FORMAT);
  assert.equal(exported.payload.version, 1);

  const importedMeta = await api2.importSave(exported.json);
  assert.ok(importedMeta.campaignId.startsWith('cmp_imp_'));
  assert.equal(importedMeta.name, 'Tiên Hạc');
  assert.equal(importedMeta.liquidCash, buy.state.liquidCash);

  const saves = await api2.listSaves();
  assert.equal(saves.length, 2);

  // Invalid import throws cleanly
  await assert.rejects(() => api2.importSave('not-json'), /JSON/);
  await assert.rejects(() => api2.importSave('{"hello":"world"}'), /thiếu dữ liệu/);

  // Duplicate & delete
  const dup = await api2.duplicateSave(importedMeta.campaignId);
  assert.notEqual(dup.campaignId, importedMeta.campaignId);
  await api2.deleteSave(dup.campaignId);
  assert.equal((await api2.listSaves()).length, 2);
});

test('Living NPC 2.0: personas, relations, ripple, 2-way proposals, multi-beat coop/rescue/spar, stalls & encounters', () => {
  const engine = SimEngine.createNew({ campaignId: 'npc_v2', name: 'Thanh Vân', scenarioCode: '184', seed: 90125 });
  const state = engine.state;

  // Deterministic personas & relations
  const p1 = getNpcPersona(1);
  assert.ok(p1.labelVi && p1.code);
  assert.deepEqual(getNpcPersona(1), p1);
  const rel1 = getNpcRelations(1);
  assert.ok(rel1.allyIds.length >= 1 && rel1.rivalIds.length >= 1);

  // Day 1 requests, if any, come only from a familiar NPC or one in the same city.
  const letters = engine.getScreen('social.letters');
  assert.ok(letters.filterChips.some((c) => c.key === 'proposal'));
  assert.match(letters.sections[0].heading, /Đề Nghị Chủ Động/);
  for (const proposal of state.worldSim.npcProposals) {
    const here = state.worldSim.npcLocations[proposal.npcId] === state.player.currentCityId
      || (HERO_NPCS.find((h) => h.id === proposal.npcId)?.cityId === state.player.currentCityId);
    const known = (state.social.affinity[proposal.npcId] || 0) > 0 || (state.social.favors?.[proposal.npcId] || 0) > 0;
    assert.ok(here || known, `${proposal.npcNameVi} should not petition a stranger in another city`);
  }

  // Verify Ally/Rival Ripple & NPC Memory
  const allyId = rel1.allyIds[0];
  const rivalId = rel1.rivalIds[0];
  const affBefore = state.social.affinity[allyId] || 0;
  const ripple = applyNpcRipple(state, 1, 15, 'Cứu nguy giữa bí cảnh');
  assert.ok(ripple.alliesAffected.length >= 1);
  assert.equal(state.social.affinity[allyId], affBefore + 5);
  assert.ok((state.worldSim.npcStates[rivalId]?.grudge || 0) >= 5);
  assert.ok((state.worldSim.npcStates[1]?.memories?.length || 0) >= 1);

  // Force all 3 interactive proposal types and play through multi-beat sessions
  const gate = state.worldSim.gates[0];
  state.social.affinity[1] = 12;
  state.social.affinity[2] = 12;
  state.social.affinity[4] = 12;
  state.worldSim.npcProposals.push(
    {
      id: 9001, kind: 'gate_coop', npcId: 1, npcNameVi: HERO_NPCS[0].nameVi, personaLabelVi: 'Chính Trực',
      cityId: gate.anchorCityId, gateId: gate.id, gateTitleVi: gate.titleVi, gateRank: gate.rank,
      createdDay: state.clock.dayIndex, expiresDay: state.clock.dayIndex + 5,
      titleVi: 'Rủ phá cổng', bodyVi: '...', rewardHintVi: '...'
    },
    {
      id: 9002, kind: 'rescue_sos', npcId: 2, npcNameVi: HERO_NPCS[1].nameVi, personaLabelVi: 'Kiêu Ngạo',
      cityId: 1, createdDay: state.clock.dayIndex, expiresDay: state.clock.dayIndex + 5,
      titleVi: 'Cầu viện', bodyVi: '...', rewardHintVi: '...'
    },
    {
      id: 9003, kind: 'spar_challenge', npcId: 4, npcNameVi: HERO_NPCS[3].nameVi, personaLabelVi: 'Cuồng Võ',
      cityId: 1, createdDay: state.clock.dayIndex, expiresDay: state.clock.dayIndex + 5,
      titleVi: 'Chiến thư', bodyVi: '...', rewardHintVi: '...'
    }
  );

  // 1) Co-op Gate 3-beat session
  const coopStart = engine.executeCommand('social.letters', 'npc_prop:accept:9001');
  assert.equal(coopStart.ok, true, coopStart.message);
  assert.equal(coopStart.session?.kind, 'npc_coop');
  assert.ok(coopStart.session.beats.length >= 1);
  assert.equal(engine.executeCommand('social.letters', 'npc_coop:act:combo').ok, true);
  assert.equal(engine.executeCommand('social.letters', 'npc_coop:act:shield').ok, true);
  const coopEnd = engine.executeCommand('social.letters', 'npc_coop:act:flank');
  assert.equal(coopEnd.ok, true, coopEnd.message);
  assert.equal(coopEnd.session, null);
  assert.ok(coopEnd.completedSession?.beats.length >= 4);

  // 2) Rescue SOS 3-beat session
  const rescueProp = engine.state.worldSim.npcProposals.find((p) => p.id === 9002);
  if (rescueProp) engine.state.player.currentCityId = rescueProp.cityId || engine.state.worldSim.npcLocations[rescueProp.npcId] || engine.state.player.currentCityId;
  const resStart = engine.executeCommand('social.letters', 'npc_prop:accept:9002');
  assert.equal(resStart.ok, true, resStart.message);
  assert.equal(resStart.session?.kind, 'npc_rescue');
  assert.equal(engine.executeCommand('social.letters', 'npc_rescue:act:charge').ok, true);
  assert.equal(engine.executeCommand('social.letters', 'npc_rescue:act:array').ok, true);
  const resEnd = engine.executeCommand('social.letters', 'npc_rescue:act:decoy');
  assert.equal(resEnd.ok, true, resEnd.message);
  assert.ok(resEnd.completedSession?.beats.length >= 4);

  // 3) Spar Challenge 3-beat session
  const sparStart = engine.executeCommand('social.letters', 'npc_prop:accept:9003');
  assert.equal(sparStart.ok, true, sparStart.message);
  assert.equal(sparStart.session?.kind, 'npc_spar');
  assert.equal(engine.executeCommand('social.letters', 'npc_spar:act:fierce').ok, true);
  assert.equal(engine.executeCommand('social.letters', 'npc_spar:act:fluid').ok, true);
  const sparEnd = engine.executeCommand('social.letters', 'npc_spar:act:break');
  assert.equal(sparEnd.ok, true, sparEnd.message);
  assert.ok(sparEnd.completedSession?.beats.length >= 4);

  // Trade offer haggle & accept/decline
  const tradeProp = state.worldSim.npcProposals.find((p) => p.kind === 'trade_offer');
  if (tradeProp) {
    const haggle = engine.executeCommand('social.letters', `npc_prop:haggle:${tradeProp.id}`);
    assert.equal(haggle.ok, true, haggle.message);
    const dec = engine.executeCommand('social.letters', `npc_prop:decline:${tradeProp.id}`);
    assert.equal(dec.ok, true, dec.message);
  }

  // Roaming NPC Specialty Stall at player city
  const cityId = state.player.currentCityId;
  state.worldSim.npcLocations[1] = cityId;
  const stalls = getCityNpcStalls(state, cityId);
  assert.ok(stalls.some((s) => s.npcId === 1 && s.items.length >= 2));
  const itemId = stalls.find((s) => s.npcId === 1).items[0].itemId;
  const buyRes = engine.executeCommand('trade.bazaar', `npc_stall:buy:1:${itemId}`, 1);
  assert.equal(buyRes.ok, true, buyRes.message);

  // Explicit city encounter (Event 2-beat)
  const encStart = engine.executeCommand('social.heroes', 'npc_enc:meet:1');
  assert.equal(encStart.ok, true, encStart.message);
  assert.equal(encStart.session?.kind, 'npc_encounter');
  assert.ok(encStart.session.beats.length >= 1);
  const firstChoice = encStart.session.choices[0].commandId;
  const encEnd = engine.executeCommand('social.heroes', firstChoice);
  assert.equal(encEnd.ok, true, encEnd.message);
  assert.equal(encEnd.session, null);
  assert.ok(encEnd.completedSession?.beats.length >= 2);

  // World Feed populated in HUD, Map, and Chronicle
  const hud = engine.getHudState();
  assert.ok(Array.isArray(hud.worldFeed) && hud.worldFeed.length > 0);
  const map = engine.getMapScene();
  assert.ok(Array.isArray(map.worldFeed) && map.worldFeed.length > 0);
  const chron = engine.getScreen('world.chronicle');
  assert.ok(chron.sections.some((s) => s.heading.includes('Bảng Tin Cửu Châu')));

  // Heroes screen exposes persona, relations & memory in details
  const heroes = engine.getScreen('social.heroes');
  assert.equal(heroes.sections[0].rows.filter((row) => String(row.key).startsWith('hero:')).length, 20);
  const heroRow = heroes.sections[0].rows.find((row) => String(row.key).startsWith('hero:'));
  assert.ok(heroRow.details.some((d) => d.label === 'Tính cách'));
  assert.ok(heroRow.details.some((d) => d.label === 'Quan hệ'));
  assert.ok(heroRow.details.some((d) => d.label === 'Trí nhớ gần nhất'));
  assert.ok(heroRow.details.some((d) => d.label === 'Thể chất'));

  // Passive Nemesis encounter check does not throw
  assert.doesNotThrow(() => checkProactiveCityEncounter(state, { trigger: 'day' }));
  tickNpcInteractions(state, 5);
  assert.ok(state.worldSim.npcProposals.length <= 4);
});

test('Event beats populate across Gate, Tribulation, Delve, Auction, Tournament, and Stroll', () => {
  const e = SimEngine.createNew({ campaignId: 'beats_all', name: 'Mạc Trần', scenarioCode: '184', seed: 5566 });

  // Stroll beats
  const stroll = e.stroll();
  assert.ok(Array.isArray(stroll.beats) && stroll.beats.length >= 1);

  // Gate beats
  const gId = e.state.worldSim.gates[0].id;
  const gStart = e.executeCommand('world.realms', `gate:enter:${gId}`);
  assert.equal(gStart.ok, true, gStart.message);
  assert.ok(gStart.session.beats.length >= 1);
  e.executeCommand('world.realms', 'gate:act:retreat');

  // Delve beats
  const dStart = e.executeCommand('world.realms', 'delve:start:southern_ridge_grotto');
  assert.equal(dStart.ok, true, dStart.message);
  assert.ok(dStart.session.beats.length >= 1);
  const dEnd = e.executeCommand('world.realms', 'delve:act:retreat');
  assert.ok(dEnd.completedSession?.beats.length >= 2);

  // Auction beats
  openAuction(e.state, e.state.worldSim, e.state.clock.dayIndex);
  const aStart = e.executeCommand('trade.bazaar', 'auction:join');
  assert.equal(aStart.ok, true, aStart.message);
  assert.ok(aStart.session.beats.length >= 1);
  const aBid = e.executeCommand('trade.bazaar', 'auction:bid:small');
  assert.equal(aBid.ok, true, aBid.message);
  assert.ok(aBid.session.beats.length >= 2);
  e.executeCommand('trade.bazaar', 'auction:pass');
  e.executeCommand('trade.bazaar', 'auction:pass');
  e.executeCommand('trade.bazaar', 'auction:pass');

  // Tournament beats
  e.state.tournament = { active: true, id: 1, kind: 'alchemy', cityId: 1, endDay: 99, participated: false };
  const tStart = e.executeCommand('world.chronicle', 'tournament:enter');
  assert.equal(tStart.ok, true, tStart.message);
  assert.ok(tStart.session.beats.length >= 1);
  e.executeCommand('world.chronicle', 'tournament:act:gentle_fire');
  e.executeCommand('world.chronicle', 'tournament:act:gentle_fire');
  const tEnd = e.executeCommand('world.chronicle', 'tournament:act:gentle_fire');
  assert.equal(tEnd.ok, true, tEnd.message);
  assert.ok(tEnd.completedSession?.beats.length >= 4);

  // Tribulation beats
  e.state.cultivation.realmTier = 0;
  e.state.cultivation.cultivationExp = 200;
  const btStart = e.executeCommand('self.cultivation', 'tribulation:start:steady');
  assert.equal(btStart.ok, true, btStart.message);
  assert.ok(btStart.session.beats.length >= 1);
  e.executeCommand('self.cultivation', 'tribulation:act:steady_mind');
  e.executeCommand('self.cultivation', 'tribulation:act:endure');
  const btEnd = e.executeCommand('self.cultivation', 'tribulation:act:brace');
  assert.equal(btEnd.ok, true, btEnd.message);
  assert.ok(btEnd.completedSession?.beats.length >= 4);
});

test('Seeded Living NPC 2.0 runs produce identical canonical state hashes', () => {
  const stripTime = (snap) => {
    const c = structuredClone(snap);
    delete c.meta.createdUtc;
    delete c.meta.lastPlayedUtc;
    return c;
  };
  const a = SimEngine.createNew({ campaignId: 'det_npc2', name: 'Vô Cực', scenarioCode: '184', seed: 778899 });
  const b = SimEngine.createNew({ campaignId: 'det_npc2', name: 'Vô Cực', scenarioCode: '184', seed: 778899 });
  a.advanceDays(15);
  b.advanceDays(15);
  assert.equal(hashCanonical(stripTime(a.serialize())), hashCanonical(stripTime(b.serialize())));
});
