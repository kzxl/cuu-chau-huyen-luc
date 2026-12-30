import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { CITIES } from '../src/core/world-data.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import {
  PORTRAIT_ARCHETYPES,
  allLocalNpcs,
  findLocalNpc,
  localNpcsForCity,
  portraitForHero,
  portraitVariant,
} from '../src/modules/local-npcs.js';

function newGame() {
  return SimEngine.createNew({ campaignId: 'local-npc', name: 'Lâm Trần', scenarioCode: '184', seed: 77 });
}

test('Every city has local people, with stable names and shared portraits', () => {
  const people = allLocalNpcs();
  assert.ok(people.length >= CITIES.length * 3);
  for (const city of CITIES) {
    const locals = localNpcsForCity(city.id);
    assert.ok(locals.length >= 3, `${city.nameVi} has too few people`);
    assert.equal(new Set(locals.map((p) => p.nameVi)).size, locals.length);
    assert.equal(new Set(locals.map((p) => p.portrait)).size, locals.length);
    for (const person of locals) {
      assert.equal(person.cityId, city.id);
      assert.equal(findLocalNpc(person.id)?.nameVi, person.nameVi);
      const base = person.portrait.replace(/_[bc]$/, '');
      assert.ok(PORTRAIT_ARCHETYPES.includes(base), person.portrait);
    }
  }
  const again = localNpcsForCity(CITIES[0].id);
  assert.deepEqual(again.map((p) => p.nameVi), localNpcsForCity(CITIES[0].id).map((p) => p.nameVi));
});

test('Named heroes reuse the shared portrait set instead of a unique drawing', () => {
  const codes = new Set(HERO_NPCS.map((hero) => portraitForHero(hero)));
  for (const hero of HERO_NPCS) {
    const code = portraitForHero(hero);
    assert.ok(PORTRAIT_ARCHETYPES.includes(code.replace(/_[bc]$/, '')), code);
  }
  assert.ok(codes.size < HERO_NPCS.length);
  assert.equal(portraitVariant('lady', 1), 'lady_b');
  assert.equal(portraitVariant('lady', 2), 'lady_c');
});

test('The hero list defaults to people in the current city, including locals', () => {
  const engine = newGame();
  const cityId = engine.state.player.currentCityId;
  const screen = engine.getScreen('social.heroes');
  const locals = localNpcsForCity(cityId);
  assert.equal(screen.defaultChip, 'here');
  const here = screen.sections[0].rows.filter((row) => row.isHere);
  assert.ok(here.length >= locals.length);
  for (const person of locals) {
    const row = screen.sections[0].rows.find((item) => item.key === `local:${person.id}`);
    assert.ok(row, person.nameVi);
    assert.equal(row.portrait, person.portrait);
    assert.equal(row.isHere, true);
  }
  const distantLocal = allLocalNpcs().find((person) => person.cityId !== cityId);
  assert.equal(screen.sections[0].rows.some((row) => row.key === `local:${distantLocal.id}`), false);
});

test('Talking with a local in the current city raises affinity once a day', () => {
  const engine = newGame();
  const person = localNpcsForCity(engine.state.player.currentCityId)[0];
  const first = engine.executeCommand('social.heroes', `local_chat:${person.id}`);
  assert.equal(first.ok, true);
  assert.equal(engine.state.social.affinity[String(person.id)], 3);
  const again = engine.executeCommand('social.heroes', `local_chat:${person.id}`);
  assert.equal(again.ok, false);
});

test('A local from another city cannot be chatted with from here', () => {
  const engine = newGame();
  const stranger = allLocalNpcs().find((person) => person.cityId !== engine.state.player.currentCityId);
  const result = engine.executeCommand('social.heroes', `local_chat:${stranger.id}`);
  assert.equal(result.ok, false);
});
