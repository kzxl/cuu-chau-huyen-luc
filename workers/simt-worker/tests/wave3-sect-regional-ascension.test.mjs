import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { CITIES, continentOfCityId } from '../src/core/world-data.js';
import { ensureNpcPopulationState } from '../src/modules/world-sim/npc-population.js';
import {
  REGIONAL_WORLD_EVENTS,
  getActiveRegionalEvent,
  renderAscensionSection,
} from '../src/modules/ascension-endgame.js';
import { DEATH_CAUSES, REINCARNATION_BOONS, evaluateLifeAchievements } from '../src/modules/reincarnation.js';

const newGame = (id = 'wave3-test', seed = 903) =>
  SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed });

test('sect expansion supports founding overseas branches, tribute cooldown, and continental tournaments', () => {
  const engine = newGame('wave3-sect');
  const state = engine.state;
  ensureNpcPopulationState(state, 0);
  state.cultivation.realmTier = 3;
  state.ledger.liquid = 5000;
  const homeContinent = continentOfCityId(state.player?.homeCityId ?? state.cultivation?.foundationCityId ?? 1);
  const overseas = CITIES.find((c) => c.continent !== homeContinent);
  assert.ok(overseas);

  // Same continent rejected.
  const sameCity = CITIES.find((c) => c.continent === homeContinent);
  assert.equal(engine.executeCommand('politics.court', `sect_exp:found_branch:${sameCity.id}`).ok, false);

  // Overseas branch founded.
  const foundRes = engine.executeCommand('politics.court', `sect_exp:found_branch:${overseas.id}`);
  assert.equal(foundRes.ok, true);
  assert.equal(state.sectExpansion.branches.length, 1);

  // First tribute works, immediate repeat blocked by 5-day cooldown.
  const collect1 = engine.executeCommand('politics.court', 'sect_exp:collect_branches');
  assert.equal(collect1.ok, true);
  assert.equal(engine.executeCommand('politics.court', 'sect_exp:collect_branches').ok, false);
  state.clock.dayIndex += 5;
  assert.equal(engine.executeCommand('politics.court', 'sect_exp:collect_branches').ok, true);

  // Continental tournament runs 3 deterministic rounds against living continental dynamic NPCs.
  const rngBefore = state.rngState;
  state.player.currentCityId = overseas.id;
  const tourney = engine.executeCommand('politics.court', 'sect_exp:tourney_enter');
  assert.equal(tourney.ok, true);
  assert.equal(state.sectExpansion.tourneyHistory.at(-1).rounds.length, 3);
  assert.equal(state.rngState, rngBefore);

  // politics.court renders the section with canonical row shapes.
  const screen = engine.getScreen('politics.court');
  const sec = screen.sections.find((s) => s.heading === 'Mở Rộng Tông Môn · Phân Đàn & Đại Hội');
  assert.ok(sec);
  assert.ok(Array.isArray(sec.rows[0].cells) && Array.isArray(sec.rows[0].commands));
});

test('regional world events rotate deterministically every 15 days and appear in world.chronicle', () => {
  assert.equal(REGIONAL_WORLD_EVENTS.length, 6);
  const seenIds = new Set();
  for (let i = 0; i < 6; i += 1) {
    const ev = getActiveRegionalEvent(i * 15);
    seenIds.add(ev.id);
    assert.equal(ev.daysRemaining, 15);
    assert.equal(getActiveRegionalEvent(i * 15 + 14).id, ev.id);
    assert.equal(getActiveRegionalEvent(i * 15 + 14).daysRemaining, 1);
  }
  assert.equal(seenIds.size, 6);
  assert.equal(getActiveRegionalEvent(90).id, getActiveRegionalEvent(0).id);

  const engine = newGame('wave3-regional');
  const screen = engine.getScreen('world.chronicle');
  const sec = screen.sections.find((s) => s.heading === 'Thiên Tượng Hải Ngoại (15 Ngày)');
  assert.ok(sec);
  assert.equal(sec.rows.length, 2);
  assert.ok(Array.isArray(sec.rows[0].cells) && Array.isArray(sec.rows[0].details));
});

test('ascension endgame hides below tier 3, executes full ascent flow, and supports guardian vow', () => {
  const engine = newGame('wave3-ascend');
  const state = engine.state;
  state.cultivation.realmTier = 2;
  assert.equal(renderAscensionSection(state), null);
  assert.equal(engine.getScreen('self.cultivation').sections.some((s) => s.heading === 'Phi Thăng Tiên Lộ'), false);

  // Visible preview at tier 3, not executable until tier 5.
  state.cultivation.realmTier = 3;
  assert.ok(renderAscensionSection(state));
  assert.equal(engine.getScreen('self.cultivation').sections.some((s) => s.heading === 'Phi Thăng Tiên Lộ'), true);
  assert.equal(engine.executeCommand('self.cultivation', 'ascend:attune').ok, false);

  // Full ascension flow at Hóa Thần (tier 5).
  state.cultivation.realmTier = 5;
  state.cultivation.spiritQi = 200;
  state.cultivation.heartDemon = 20;
  for (let i = 0; i < 4; i += 1) {
    assert.equal(engine.executeCommand('self.cultivation', 'ascend:attune').ok, true);
  }
  assert.equal(state.ascension.attunement, 100);
  assert.equal(engine.executeCommand('self.cultivation', 'ascend:face_demon').ok, true);
  assert.equal(state.ascension.heartDemonCleared, true);

  const ptsBefore = state.reincarnation?.points ?? 0;
  const ascendRes = engine.executeCommand('self.cultivation', 'ascend:ascend_heaven');
  assert.equal(ascendRes.ok, true);
  assert.equal(state.ascension.ascended, true);
  assert.equal(state.reincarnation.points, ptsBefore + 80);

  // Reincarnation integration.
  assert.equal(REINCARNATION_BOONS.length, 11);
  assert.ok(DEATH_CAUSES.ascension);
  assert.ok(evaluateLifeAchievements(state).some((a) => a.code === 'ascended_immortal' && a.points === 80));

  // Guardian vow alternate path.
  const e2 = newGame('wave3-guard');
  e2.state.cultivation.realmTier = 5;
  e2.state.cultivation.spiritQi = 200;
  for (let i = 0; i < 3; i += 1) {
    assert.equal(e2.executeCommand('self.cultivation', 'ascend:attune').ok, true);
  }
  const fameBefore = e2.state.player.fame ?? 0;
  const guardRes = e2.executeCommand('self.cultivation', 'ascend:guard_mortal');
  assert.equal(guardRes.ok, true);
  assert.equal(e2.state.ascension.guardianVow, true);
  assert.equal(e2.state.player.fame, fameBefore + 100);
});
