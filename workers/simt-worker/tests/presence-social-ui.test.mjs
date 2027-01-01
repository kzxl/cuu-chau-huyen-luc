import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignState } from '../src/core/state.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { findCity } from '../src/core/world-data.js';
import { renderHeroesHub, renderLettersHub } from '../src/modules/hubs/social-hubs.js';

function makeState() {
  return createCampaignState({ campaignId: 'presence_social_ui', seed: 73, startCityId: 1 });
}

function heroRow(state, hero) {
  return renderHeroesHub(state, { personId: hero.id }).sections[0].rows[0];
}

test('remote heroes keep remote actions and focus their city while physical actions are hidden', () => {
  const state = makeState();
  const hero = HERO_NPCS.find(h => h.cityId !== 1) ?? HERO_NPCS[1];
  state.worldSim.npcLocations[hero.id] = hero.cityId === 1 ? 2 : hero.cityId;
  state.social.affinity[hero.id] = 90;
  state.social.favors[hero.id] = 40;
  state.worldSim.npcStates[hero.id] = { ...(state.worldSim.npcStates[hero.id] ?? {}), isNemesis: true, escortPending: true };
  const row = heroRow(state, hero);
  const ids = row.commands.map(c => c.id);
  for (const prefix of ['duel_nemesis:', 'favor_pill:', 'learn:', 'sworn_bond:', 'recruit:', 'help_npc_bt:', 'npc_enc:meet:']) assert.equal(ids.some(id => id.startsWith(prefix)), false, prefix);
  for (const prefix of ['chat:', 'gift:', 'favor_fund:', 'call_favor:', 'appease_nemesis:']) assert.equal(ids.some(id => id.startsWith(prefix)), true, prefix);
  assert.equal(row.focusCityId, state.worldSim.npcLocations[hero.id]);
});

test('remote escort letter points to sender city and does not expose help command', () => {
  const state = makeState();
  const hero = HERO_NPCS.find(h => h.cityId !== 1) ?? HERO_NPCS[1];
  const cityId = hero.cityId === 1 ? 2 : hero.cityId;
  state.worldSim.npcLocations[hero.id] = cityId;
  state.worldSim.npcStates[hero.id] = { ...(state.worldSim.npcStates[hero.id] ?? {}), escortExpiresDay: 10 };
  state.worldSim.letters = [{ id: 991, kind: 'escort_request', senderNpcId: hero.id, claimed: true, dayIndex: 0, subjectVi: 'Cầu hộ pháp' }];
  const row = renderLettersHub(state).sections.find(s => s.heading === 'Hộp thư cố nhân').rows.find(r => r.key === 'letter:991');
  assert.equal(row.commands.some(c => c.id === `help_npc_bt:${hero.id}`), false);
  assert.equal(row.focusCityId, cityId);
  assert.ok(row.details.some(d => d.value.includes(`Cần tới ${row.details.find(x => x.label === 'Người gửi') && findCity(cityId).nameVi} để hộ pháp`)));
});

test('same-city hero exposes physical commands', () => {
  const state = makeState();
  const hero = HERO_NPCS[0];
  state.player.currentCityId = hero.cityId;
  state.worldSim.npcLocations[hero.id] = hero.cityId;
  state.social.affinity[hero.id] = 90;
  state.worldSim.npcStates[hero.id] = { ...(state.worldSim.npcStates[hero.id] ?? {}), isNemesis: true, escortPending: true };
  const ids = heroRow(state, hero).commands.map(c => c.id);
  for (const prefix of ['duel_nemesis:', 'favor_pill:', 'learn:', 'sworn_bond:', 'recruit:', 'help_npc_bt:', 'npc_enc:meet:']) assert.equal(ids.some(id => id.startsWith(prefix)), true, prefix);
});

