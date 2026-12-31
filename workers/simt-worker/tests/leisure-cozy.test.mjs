import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SimEngine } from '../src/modules/engine.js';
import { WONDERS } from '../src/core/world-data.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import {
  MAX_FISH_CASTS_PER_DAY,
  TEA_CATALOG,
  brewSpiritTea,
  castFishingLine,
  celebrateFestival,
  drawSolarFortune,
  feedPondFishToBeast,
  getActiveFestival,
  getLeisureBlessingBonuses,
  playWithSpiritBeast,
  previewLeisureCommand,
  renderLeisureJournalSection,
  sellPondFish,
  stampWonderSketch,
} from '../src/modules/leisure.js';
import { normalizeSettings } from '../public/js/settings.js';
import { createAmbienceController } from '../public/js/ambience-audio.js';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const workerRoot = path.resolve(testDir, '..');

function makeEngine(name, seed = 202) {
  return SimEngine.createNew({ campaignId: name, name: 'Nhàn Khách', scenarioCode: 'yellow_turban', seed });
}

test('Spirit Tea: daily cooldown, seasonal 1.5x bonus, and guest invitation without rngState mutation', () => {
  const e = makeEngine('tea_test');
  const rngBefore = e.state.rngState;
  e.state.player.stress = 60;
  e.state.cultivation.heartDemon = 20;
  e.state.clock.month = 5; // summer
  e.state.bag[e.state.player.currentCityId][2] = 1; // tea leaves for summer_jade_dew

  const brewed = e.executeCommand('trade.estate', 'leisure:tea:summer_jade_dew');
  assert.equal(brewed.ok, true, brewed.message);
  assert.equal(brewed.daysAdvanced, 0);
  assert.match(brewed.message, /Hạ Lộ Bích Trà.*Hợp mùa/);
  assert.equal(e.state.player.stress, 36); // 60 - round(16 * 1.5)
  assert.equal(e.state.cultivation.heartDemon, 8); // 20 - round(8 * 1.5)
  assert.equal(e.state.bag[e.state.player.currentCityId][2], undefined);
  e.state.bag[e.state.player.currentCityId][2] = 1;
  e.state.bag[e.state.player.currentCityId][22] = 1;
  assert.equal(e.executeCommand('trade.estate', 'leisure:tea:mountain_spring').ok, false);

  const hero = HERO_NPCS[0];
  e.state.social.affinity[hero.id] = 15;
  const invite = e.executeCommand('trade.estate', `leisure:tea_invite:${hero.id}`);
  assert.equal(invite.ok, true, invite.message);
  assert.equal(e.state.social.affinity[hero.id], 21);
  assert.equal(e.state.bag[e.state.player.currentCityId][2], undefined);
  assert.equal(e.state.rngState, rngBefore);
});

test('Spirit Tea costs the catalog ingredient and refuses atomically when it is missing', () => {
  const e = makeEngine('tea_cost_test');
  const cityId = e.state.player.currentCityId;
  const expected = new Map([['mountain_spring', 2], ['spring_lotus', 33], ['summer_jade_dew', 2], ['autumn_osmanthus', 5], ['winter_plum', 22]]);
  for (const tea of TEA_CATALOG) assert.equal(tea.herbId, expected.get(tea.code));
  e.state.clock.month = 5;
  e.state.bag[cityId][2] = 1;
  const brewed = e.executeCommand('trade.estate', 'leisure:tea:summer_jade_dew');
  assert.equal(brewed.ok, true, brewed.message);
  assert.equal(e.state.bag[cityId][2], undefined);
  e.state.clock.dayIndex += 1;
  const before = structuredClone(e.state);
  const refused = e.executeCommand('trade.estate', 'leisure:tea:mountain_spring');
  assert.equal(refused.ok, false);
  assert.match(refused.message, /Trúc Lộ Linh Trà/);
  assert.equal(e.state.leisure.lastTeaDay, before.leisure.lastTeaDay);
  assert.equal(e.state.player.stress, before.player.stress);
  assert.equal(e.state.cultivation.foundation, before.cultivation.foundation);
});

test('Tea guest invitation consumes a current-city leaf and refuses without mutation', () => {
  const e = makeEngine('tea_guest_cost_test');
  const hero = HERO_NPCS[0];
  e.state.social.affinity[hero.id] = 15;
  const cityId = e.state.player.currentCityId;
  e.state.bag[cityId][22] = 1;
  const invited = e.executeCommand('trade.estate', `leisure:tea_invite:${hero.id}`);
  assert.equal(invited.ok, true, invited.message);
  assert.equal(e.state.bag[cityId][22], undefined);

  e.state.clock.dayIndex += 1;
  e.state.bag[cityId][2] = 1;
  e.state.player.currentCityId = cityId + 1;
  const before = structuredClone(e.state);
  const refused = e.executeCommand('trade.estate', `leisure:tea_invite:${hero.id}`);
  assert.equal(refused.ok, false);
  assert.match(refused.message, /Trúc Lộ Linh Trà.*Linh Trà Vân Vụ/);
  assert.equal(e.state.clock.dayIndex, before.clock.dayIndex);
  assert.equal(e.state.social.affinity[hero.id], before.social.affinity[hero.id]);
  assert.equal(e.state.leisure.lastInviteDay, before.leisure.lastInviteDay);
});

test('Fishing: 3/day cap, Lịch luyện refill, feed pond fish to beast, and sell pond fish', () => {
  const e = makeEngine('fish_test');
  const rngBefore = e.state.rngState;
  e.state.cultivation.experiencePoints = 80;
  e.state.player.beasts = {
    roster: [{ id: 1, nameVi: 'Bạch Hổ', speciesCode: 'tiger', element: 'kim', level: 1, xp: 0, bond: 10, traits: [] }],
    pendingEncounter: null,
    eggs: [],
    nextId: 2,
  };
  for (let i = 0; i < MAX_FISH_CASTS_PER_DAY; i += 1) {
    const res = e.executeCommand('self.journal', 'leisure:fish');
    assert.equal(res.ok, true, res.message);
  }
  assert.equal(e.state.leisure.pond.length, 3);
  assert.equal(e.state.cultivation.experiencePoints, 89);
  assert.equal(e.executeCommand('self.journal', 'leisure:fish').ok, false);

  const fed = e.executeCommand('self.journal', 'leisure:fish_feed:1');
  assert.equal(fed.ok, true, fed.message);
  assert.ok(e.state.player.beasts.roster[0].bond > 10);
  assert.equal(e.state.leisure.pond.length, 2);

  const cashBefore = e.state.ledger.liquid;
  const sold = e.executeCommand('self.journal', 'leisure:fish_sell');
  assert.equal(sold.ok, true, sold.message);
  assert.ok(e.state.ledger.liquid > cashBefore);
  assert.equal(e.state.leisure.pond.length, 0);
  assert.equal(e.state.rngState, rngBefore);
});

test('Beast Pen Care: daily limit per beast boosts bond and eases stress', () => {
  const e = makeEngine('pet_play_test');
  e.state.player.stress = 40;
  e.state.player.fatigue = 20;
  e.state.player.beasts = {
    roster: [{ id: 3, nameVi: 'Linh Miêu', speciesCode: 'cat', element: 'mộc', level: 1, xp: 0, bond: 5, traits: [] }],
    pendingEncounter: null,
    eggs: [],
    nextId: 4,
  };
  const play = e.executeCommand('trade.estate', 'leisure:pet_play:3');
  assert.equal(play.ok, true, play.message);
  assert.equal(e.state.player.beasts.roster[0].bond, 13);
  assert.equal(e.state.player.stress, 34);
  assert.equal(e.state.player.fatigue, 16);
  assert.equal(e.executeCommand('trade.estate', 'leisure:pet_play:3').ok, false);
});

test('Beast play costs five stamina and refuses before marking the day', () => {
  const e = makeEngine('pet_play_cost_test');
  e.state.player.stamina = 4;
  e.state.player.beasts = { roster: [{ id: 3, nameVi: 'Linh Miêu', bond: 5 }], pendingEncounter: null, eggs: [], nextId: 4 };
  const refused = e.executeCommand('trade.estate', 'leisure:pet_play:3');
  assert.equal(refused.ok, false);
  assert.match(refused.message, /5 thể lực/);
  assert.equal(e.state.player.stamina, 4);
  assert.equal(e.state.player.beasts.roster[0].bond, 5);
  assert.equal(e.state.leisure, undefined);
});

test('Leisure previews and rows disclose costs and hide unaffordable actions', () => {
  const e = makeEngine('leisure_cost_ui_test');
  e.state.player.stamina = 4;
  e.state.player.beasts = { roster: [{ id: 1, nameVi: 'Bạch Hổ', bond: 10 }], pendingEncounter: null, eggs: [], nextId: 2 };
  assert.match(previewLeisureCommand(e.state, 'leisure:tea:mountain_spring'), /1 Trúc Lộ Linh Trà/);
  assert.match(previewLeisureCommand(e.state, 'leisure:pet_play:1'), /5 thể lực/);
  const section = renderLeisureJournalSection(e.state);
  const teaRows = section.rows.filter((r) => r.title === r.cells[0] && r.title.includes('Trà'));
  assert.ok(teaRows.every((r) => r.commands.length === 0 && r.isMuted === true));
  const petRow = section.rows.find((r) => r.title === 'Chăm sóc Bạch Hổ');
  assert.equal(petRow.commands.length, 0);
  assert.equal(petRow.isMuted, true);

  e.state.bag[e.state.player.currentCityId][2] = 1;
  const payableSection = renderLeisureJournalSection(e.state);
  const mountainTea = payableSection.rows.find((r) => r.title === 'Suối Trúc Thanh Trà');
  assert.equal(mountainTea.cells[1], 'Pha được quanh năm');
  assert.equal(mountainTea.commands[0].cost, '1 Trúc Lộ Linh Trà');
});

test('Festivals, Solar Fortune, and Wonder Sketchbook seals', () => {
  const e = makeEngine('fest_seal_test');
  e.state.clock.month = 8;
  e.state.clock.day = 15; // Trung Thu
  const fest = getActiveFestival(e.state.clock);
  assert.equal(fest?.code, 'mid_autumn');
  const celeb = e.executeCommand('self.journal', 'leisure:festival:harvest');
  assert.equal(celeb.ok, true, celeb.message);
  assert.equal(getLeisureBlessingBonuses(e.state).expBonusPct, 10);
  assert.equal(e.executeCommand('self.journal', 'leisure:festival:peace').ok, false);

  const fort = e.executeCommand('self.journal', 'leisure:fortune');
  assert.equal(fort.ok, true, fort.message);
  assert.equal(e.executeCommand('self.journal', 'leisure:fortune').ok, false);

  const wonder = WONDERS[0];
  assert.equal(e.executeCommand('world.chronicle', `leisure:stamp:${wonder.code}`).ok, false, 'unvisited wonder cannot be stamped');
  e.state.wonders = { [wonder.code]: 1 };
  const stamped = e.executeCommand('world.chronicle', `leisure:stamp:${wonder.code}`);
  assert.equal(stamped.ok, true, stamped.message);
  assert.equal(e.executeCommand('world.chronicle', `leisure:stamp:${wonder.code}`).ok, false);

  const chronicle = e.getScreen('world.chronicle');
  const sketch = chronicle.sections.find((s) => s.heading.startsWith('Du Ký Họa Quyển'));
  assert.ok(sketch && sketch.rows.length === 1);
});

test('Ambience audio setting defaults false, normalizes true, and controller is Node-safe', () => {
  assert.equal(normalizeSettings(null, false).ambienceAudio, false);
  assert.equal(normalizeSettings({ ambienceAudio: true }).ambienceAudio, true);
  const ctrl = createAmbienceController();
  ctrl.setEnabled(true, 'autumn');
  ctrl.setSeason('winter');
  ctrl.playChime('tea');
  ctrl.playChime('breakthrough');
  ctrl.stop();
});

test('leisure.js stays web-pure and contains zero banned currency wording', async () => {
  const src = await fs.readFile(path.join(workerRoot, 'src', 'modules', 'leisure.js'), 'utf8');
  assert.doesNotMatch(src, /from\s+['"]node:|process\.|Buffer\./);
  const e = makeEngine('wording_check');
  const dump = JSON.stringify([
    e.getScreen('self.journal'),
    e.getScreen('trade.estate'),
    e.getScreen('world.chronicle'),
  ]);
  assert.doesNotMatch(dump, /\d+\s*quan\b/i);
});
