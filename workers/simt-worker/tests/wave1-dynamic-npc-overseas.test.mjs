import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { CONTINENTS, continentOfCityId, findCity } from '../src/core/world-data.js';
import {
  dynamicNpcPortrait,
  dynamicNpcPower,
  findDynamicNpc,
  livingDynamicNpcsAtCity,
  renderDynamicNpcsSection,
} from '../src/modules/dynamic-npc-interactions.js';
import { QUEST_CHAINS } from '../src/modules/world/quest-chains.js';
import { WILD_LAIRS } from '../src/modules/bestiary-data.js';
import { STROLL_LORE } from '../src/modules/stroll-lore/index.js';
import { ensureNpcPopulationState } from '../src/modules/world-sim/npc-population.js';

const newGame = (id = 'wave1-test', seed = 901) =>
  SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed });

test('dynamic NPC preview/execute supports chat, gift, spar, recruit and presence guards', () => {
  const engine = newGame('wave1-dyn');
  const state = engine.state;
  ensureNpcPopulationState(state, 0);

  const npc = state.worldSim.dynamicNpcs.find((n) => n.alive);
  assert.ok(npc, 'expected at least one living dynamic NPC');
  const rngBefore = state.rngState;

  // Move player away to verify presence guard rejects.
  const farCity = findCity(npc.cityId === 1 ? 2 : 1);
  state.player.currentCityId = farCity.id;
  assert.throws(() => engine.previewCommand('social.heroes', `dyn_npc:chat:${npc.id}`), /không ở thành/);
  const rejected = engine.executeCommand('social.heroes', `dyn_npc:chat:${npc.id}`);
  assert.equal(rejected.ok, false);

  // Move player to NPC city and exercise all 4 interactions.
  state.player.currentCityId = npc.cityId;
  state.player.stamina = 100;
  state.player.fatigue = 0;
  state.ledger.liquid = 2000;
  npc.affinity = 0;

  assert.equal(livingDynamicNpcsAtCity(state, npc.cityId).some((n) => n.id === npc.id), true);
  assert.equal(findDynamicNpc(state, npc.id)?.id, npc.id);
  assert.ok(dynamicNpcPortrait(npc));
  assert.ok(dynamicNpcPower(npc) >= 12);

  const previewText = engine.previewCommand('social.heroes', `dyn_npc:chat:${npc.id}`);
  assert.match(String(previewText?.message ?? previewText), /Trò chuyện/);

  const chatRes = engine.executeCommand('social.heroes', `dyn_npc:chat:${npc.id}`);
  assert.equal(chatRes.ok, true);
  assert.equal(npc.affinity, 5);
  assert.equal(state.rngState, rngBefore);

  // Once-per-day chat cap.
  const dupChat = engine.executeCommand('social.heroes', `dyn_npc:chat:${npc.id}`);
  assert.equal(dupChat.ok, false);

  const giftRes = engine.executeCommand('social.heroes', `dyn_npc:gift:${npc.id}`);
  assert.equal(giftRes.ok, true);
  assert.equal(npc.affinity, 17);

  // Recruit fails below 35 affinity.
  const earlyRecruit = engine.executeCommand('social.heroes', `dyn_npc:recruit:${npc.id}`);
  assert.equal(earlyRecruit.ok, false);

  // Gift twice more -> 41 affinity -> recruit succeeds.
  assert.equal(engine.executeCommand('social.heroes', `dyn_npc:gift:${npc.id}`).ok, true);
  assert.equal(engine.executeCommand('social.heroes', `dyn_npc:gift:${npc.id}`).ok, true);
  assert.ok(npc.affinity >= 35);

  const sparRes = engine.executeCommand('social.heroes', `dyn_npc:spar:${npc.id}`);
  assert.equal(sparRes.ok, true);
  assert.equal(state.rngState, rngBefore);

  const recruitRes = engine.executeCommand('social.heroes', `dyn_npc:recruit:${npc.id}`);
  assert.equal(recruitRes.ok, true);
  assert.equal(state.social.retainers.some((r) => r.npcId === npc.id && r.isDynamic === true), true);

  // Dead NPC must be rejected.
  npc.alive = false;
  assert.equal(engine.executeCommand('social.heroes', `dyn_npc:gift:${npc.id}`).ok, false);

  // social.heroes appends dynamic NPC section without displacing existing primary deck.
  const aliveOther = state.worldSim.dynamicNpcs.find((n) => n.alive);
  state.player.currentCityId = aliveOther.cityId;
  const heroes = engine.getScreen('social.heroes');
  assert.equal(heroes.sections[0].viewMode, 'NpcDirectoryDeck');
  const dynSection = renderDynamicNpcsSection(state);
  assert.equal(dynSection.heading, 'Tu Sĩ Lưu Lạc & Đệ Tử Tại Thành');
  assert.ok(Array.isArray(dynSection.rows[0].details));
  assert.ok(heroes.sections.some((s) => s.heading === dynSection.heading));
});

test('fixed overseas quest chains stay inside their own continents with valid cities', () => {
  const targets = ['fallen_sword_saint', 'forbidden_alchemy_vault', 'heavenly_star_relic'];
  for (const id of targets) {
    const chain = QUEST_CHAINS.find((c) => c.id === id);
    assert.ok(chain, `missing chain ${id}`);
    assert.ok(chain.acts.length >= 4, `${id} expected >= 4 acts`);
    for (const act of chain.acts) {
      assert.ok(findCity(act.cityId), `invalid city ${act.cityId} in ${id}`);
      assert.equal(continentOfCityId(act.cityId), chain.continent, `${id} city ${act.cityId} outside ${chain.continent}`);
    }
  }
});

test('24 wild lairs span all continents and include frontier lairs 17..24', () => {
  assert.equal(WILD_LAIRS.length, 24);
  for (const id of [17, 18, 19, 20, 21, 22, 23, 24]) {
    assert.ok(WILD_LAIRS.some((l) => l.id === id), `missing wild lair ${id}`);
  }
  const covered = new Set(WILD_LAIRS.map((l) => l.continent));
  for (const c of CONTINENTS) {
    assert.ok(covered.has(c.code), `continent ${c.code} missing wild lair`);
  }
});

test('six overseas stroll-lore modules contain enriched frontier tales and ambient lines', () => {
  const expected = {
    sacred_chant: [159, 160],
    myriad_isles: [163, 164],
    star_sands: [156, 157],
    mist_hidden: [143, 145],
    crimson_sun: [148, 150],
    thunder_plain: [138, 141],
  };
  for (const [continent, cityIds] of Object.entries(expected)) {
    const lore = STROLL_LORE.find((entry) => entry.continent === continent);
    assert.ok(lore, `missing stroll lore for ${continent}`);
    for (const cityId of cityIds) {
      assert.ok(lore.tales.some((t) => t.cityId === cityId), `${continent} missing tale for city ${cityId}`);
    }
    assert.ok(lore.ambient.every((line) => line.includes('{place}')), `${continent} ambient missing {place}`);
  }
});
