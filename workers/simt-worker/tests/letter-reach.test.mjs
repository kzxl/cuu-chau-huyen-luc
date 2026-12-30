import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { npcMayReachPlayer, reconcileNpcOutreach, tickNpcInteractions } from '../src/modules/npc-interactions.js';

function fresh(seed = 90125) {
  return SimEngine.createNew({ campaignId: `reach_${seed}`, name: 'Thanh Vân', scenarioCode: '184', seed, startCityId: 45 });
}

function sendersReach(state) {
  for (const proposal of state.worldSim.npcProposals || []) {
    assert.equal(npcMayReachPlayer(state, proposal.npcId), true, `${proposal.npcNameVi} gửi lời mời khi còn lạ và ở thành khác`);
  }
  for (const letter of state.worldSim.letters || []) {
    if (!letter.senderNpcId) continue;
    assert.equal(npcMayReachPlayer(state, letter.senderNpcId), true, `${letter.senderNameVi} gửi thư khi còn lạ và ở thành khác`);
  }
}

test('A new player only hears from someone familiar or standing in the same city', () => {
  const engine = fresh();
  sendersReach(engine.state);
  const screen = engine.getScreen('social.letters');
  const proposalRows = screen.sections.find((s) => String(s.heading).includes('Đề Nghị Chủ Động'))?.rows ?? [];
  for (const row of proposalRows) {
    const npc = HERO_NPCS.find((h) => h.nameVi === row.cells[0]);
    if (!npc) continue;
    assert.equal(npcMayReachPlayer(engine.state, npc.id), true, row.cells[0]);
  }
});

test('Stranger proposals already in an old save are cleared from the mailbox', () => {
  const engine = fresh(7);
  const stranger = HERO_NPCS.find((h) => engine.state.worldSim.npcLocations[h.id] !== engine.state.player.currentCityId) ?? HERO_NPCS[0];
  engine.state.social.affinity = {};
  engine.state.social.favors = {};
  engine.state.worldSim.npcProposals = [{
    id: 77,
    kind: 'spar_challenge',
    npcId: stranger.id,
    npcNameVi: stranger.nameVi,
    personaLabelVi: 'Cuồng Võ',
    cityId: stranger.cityId,
    createdDay: engine.state.clock.dayIndex,
    expiresDay: engine.state.clock.dayIndex + 8,
    titleVi: `Chiến thư luận đạo: ${stranger.nameVi}`,
    bodyVi: '...',
    rewardHintVi: '...'
  }];
  engine.state.worldSim.letters = [{
    id: 3,
    dayIndex: engine.state.clock.dayIndex,
    senderNpcId: stranger.id,
    senderNameVi: stranger.nameVi,
    subjectVi: 'Thư lạ',
    bodyVi: '...',
    giftCash: 20,
    claimed: false,
    read: false
  }];

  const screen = engine.getScreen('social.letters');
  assert.equal(engine.state.worldSim.npcProposals.some((p) => p.id === 77), false);
  assert.equal(engine.state.worldSim.letters.some((l) => l.id === 3), false);
  assert.equal(screen.filterChips.find((c) => c.key === 'proposal').count, 0);
  assert.doesNotMatch(JSON.stringify(screen.sections), new RegExp(stranger.nameVi));
});

test('A stranger in the player city may send a request; a familiar NPC may write from afar', () => {
  const local = fresh(11);
  local.state.worldSim.npcProposals = [];
  local.state.social.affinity = {};
  const here = HERO_NPCS[0];
  local.state.worldSim.npcLocations[here.id] = local.state.player.currentCityId;
  assert.equal(npcMayReachPlayer(local.state, here.id), true);

  const afar = fresh(12);
  const friend = HERO_NPCS[1];
  afar.state.social.affinity[friend.id] = 8;
  afar.state.worldSim.npcLocations[friend.id] = friend.cityId === afar.state.player.currentCityId ? 1 : friend.cityId;
  assert.notEqual(afar.state.worldSim.npcLocations[friend.id], afar.state.player.currentCityId);
  assert.equal(npcMayReachPlayer(afar.state, friend.id), true);

  const stranger = HERO_NPCS[2];
  afar.state.social.affinity[stranger.id] = 0;
  afar.state.worldSim.npcLocations[stranger.id] = stranger.cityId === afar.state.player.currentCityId ? 2 : stranger.cityId;
  assert.equal(npcMayReachPlayer(afar.state, stranger.id), false);
});

test('Days passing never add a request from a stranger in another city', () => {
  const engine = fresh(21);
  for (const hero of HERO_NPCS) {
    engine.state.worldSim.npcLocations[hero.id] = hero.cityId === 45 ? 1 : hero.cityId;
  }
  engine.state.social.affinity = {};
  engine.state.social.favors = {};
  engine.state.worldSim.npcProposals = [];
  engine.state.worldSim.letters = [];
  tickNpcInteractions(engine.state, 6);
  reconcileNpcOutreach(engine.state);
  assert.equal(engine.state.worldSim.npcProposals.length, 0);
  engine.advanceDays(5);
  sendersReach(engine.state);
});
