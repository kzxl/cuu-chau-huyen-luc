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
  brewSpiritTea,
  castFishingLine,
  celebrateFestival,
  drawSolarFortune,
  feedPondFishToBeast,
  getActiveFestival,
  getLeisureBlessingBonuses,
  playWithSpiritBeast,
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
  e.state.bag[e.state.player.currentCityId][4] = 1; // herb for summer_jade_dew

  const brewed = e.executeCommand('trade.estate', 'leisure:tea:summer_jade_dew');
  assert.equal(brewed.ok, true, brewed.message);
  assert.equal(brewed.daysAdvanced, 0);
  assert.match(brewed.message, /Hạ Lộ Bích Trà.*Hợp mùa/);
  assert.equal(e.state.player.stress, 36); // 60 - round(16 * 1.5)
  assert.equal(e.state.cultivation.heartDemon, 8); // 20 - round(8 * 1.5)
  assert.equal(e.executeCommand('trade.estate', 'leisure:tea:mountain_spring').ok, false);

  const hero = HERO_NPCS[0];
  e.state.social.affinity[hero.id] = 15;
  const invite = e.executeCommand('trade.estate', `leisure:tea_invite:${hero.id}`);
  assert.equal(invite.ok, true, invite.message);
  assert.equal(e.state.social.affinity[hero.id], 21);
  assert.equal(e.state.rngState, rngBefore);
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
