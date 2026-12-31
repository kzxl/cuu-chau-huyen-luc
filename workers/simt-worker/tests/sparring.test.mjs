import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { localNpcsForCity } from '../src/modules/local-npcs.js';
import { sparTerms } from '../src/modules/sparring.js';

const newGame = (seed = 3) => {
  const engine = SimEngine.createNew({ campaignId: 'spar', name: 'Lâm Trần', scenarioCode: '184', seed, startCityId: 5 });
  engine.state.player.stamina = 100;
  return engine;
};
const guard = localNpcsForCity(5).find((p) => p.role === 'guard');
const spar = (engine, command) => engine.executeCommand('social.heroes', `npc_spar:${command}`);
function bout(engine, npcId, move = 'fierce') {
  const start = spar(engine, `challenge:${npcId}`);
  assert.equal(start.ok, true, start.message);
  assert.equal(start.session.kind, 'npc_spar');
  spar(engine, `act:${move}`);
  spar(engine, `act:${move}`);
  return spar(engine, `act:${move}`);
}

test('someone in town who can fight has a spar button and tells the odds', () => {
  const engine = newGame();
  const row = engine.getScreen(`social.person:${guard.id}`).sections[0].rows[0];
  assert.ok(row.commands.some((c) => c.id === `npc_spar:challenge:${guard.id}`));
  assert.match(row.details.find((d) => d.label === 'Tỷ thí').value, /thắng khoảng \d+%/);
});

test('those who cannot fight, are at work, or live elsewhere say why', () => {
  const { state } = newGame();
  const people = localNpcsForCity(5);
  assert.match(sparTerms(state, people.find((p) => p.placeKind).id).refusalVi, /trông quán/);
  const quiet = [5, 6, 7, 8].flatMap(localNpcsForCity).find((p) => ['scholar', 'merchant', 'healer'].includes(p.role) && !p.placeKind);
  state.player.currentCityId = quiet.cityId;
  assert.match(sparTerms(state, quiet.id).refusalVi, /Không biết võ/);
  state.player.currentCityId = 1;
  assert.match(sparTerms(state, guard.id).refusalVi, /Không ở thành này/);
});

test('a bout takes a day and stamina, pays a little, wounds nobody, and cannot be repeated at once', () => {
  const engine = newGame();
  const { state } = engine;
  const { clock: { dayIndex }, player: { fame } } = state;
  const wounds = state.player.wounds?.length ?? 0;
  const end = bout(engine, guard.id);
  assert.equal(end.ok, true, end.message);
  assert.equal(state.activeSession, null);
  assert.equal(state.clock.dayIndex, dayIndex + 1);
  assert.ok(state.player.fame - fame <= 12);
  assert.equal(state.player.wounds?.length ?? 0, wounds);
  assert.ok(state.social.affinity[guard.id] >= 3 && state.social.affinity[guard.id] <= 6);
  assert.equal(spar(engine, `challenge:${guard.id}`).errorCode, 'spar.refused');
  engine.advanceDays(10);
  assert.equal(sparTerms(state, guard.id).refusalVi, '');
});

test('the odds shown match the bouts fought, for a weak and a strong player', () => {
  for (const war of [30, 52, 75]) {
    let won = 0;
    let shown = 0;
    const rounds = 150;
    for (let seed = 1; seed <= rounds; seed += 1) {
      const engine = newGame(seed);
      engine.state.player.attributes.war = war;
      engine.state.rngState = seed * 7919;
      shown = sparTerms(engine.state, guard.id).chance;
      if (bout(engine, guard.id).message.startsWith('Thắng')) won += 1;
    }
    assert.ok(Math.abs((100 * won) / rounds - shown) < 14, `war ${war}: shown ${shown}, won ${(100 * won) / rounds}`);
  }
});

test('a hero far above asks for goodwill first, a sworn enemy only duels', () => {
  const { state } = newGame();
  const hero = HERO_NPCS[0];
  state.worldSim.npcLocations[hero.id] = 5;
  sparTerms(state, hero.id);
  Object.assign(state.worldSim.npcStates[hero.id], { realmTier: 4, grudge: 0 });
  assert.match(sparTerms(state, hero.id).refusalVi, /hảo cảm 30/);
  state.social.affinity[hero.id] = 40;
  assert.equal(sparTerms(state, hero.id).refusalVi, '');
  state.worldSim.npcStates[hero.id].grudge = 60;
  assert.match(sparTerms(state, hero.id).refusalVi, /quyết đấu/);
});
