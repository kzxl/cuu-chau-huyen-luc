import test from 'node:test';
import assert from 'node:assert/strict';
import { CITIES } from '../src/core/world-data.js';
import { SimEngine } from '../src/modules/engine.js';
import { CITY_INTROS } from '../src/modules/city-intros.js';
import { dangerNotes } from '../src/modules/city-board.js';
import { cityFinds } from '../src/modules/city-finds.js';
import { ITEMS, isSoldAt } from '../src/modules/economy-data.js';
import { WILD_LAIRS } from '../src/modules/bestiary-data.js';
import { governorOf, localNpcsForCity } from '../src/modules/local-npcs.js';
import { hydrateCompactMap } from '../public/js/api.js';
import { getStaticWorldAtlas } from '../src/modules/world-mystic.js';

const newGame = () => SimEngine.createNew({ campaignId: 'board', name: 'Lâm Trần', scenarioCode: '184', seed: 5 });

test('every city has its own description', () => {
  const intros = CITIES.map((city) => CITY_INTROS[city.id]);
  assert.ok(intros.every(Boolean));
  assert.equal(new Set(intros).size, CITIES.length);
});

test('every city is run by the governor its data names, and that person can be viewed', () => {
  for (const city of CITIES) {
    const governor = governorOf(city.id);
    assert.equal(governor.aliasVi, city.governorNameVi);
    assert.notEqual(governor.nameVi, governor.aliasVi);
    assert.ok(governor.portrait, city.nameVi);
    const portraits = localNpcsForCity(city.id).map((person) => person.portrait);
    assert.equal(new Set(portraits).size, portraits.length, city.nameVi);
  }
  const engine = newGame();
  const { id } = governorOf(engine.state.player.currentCityId);
  const keys = engine.getScreen('social.heroes').sections[0].rows.map((row) => row.key);
  assert.ok(keys.includes(`local:${id}`) || keys.includes(`hero:${id}`));
});

test('the full map and the compact map carry the same city board', () => {
  const engine = newGame();
  const full = engine.getMapScene();
  const compact = hydrateCompactMap(engine.getMapScene({ compact: true }), getStaticWorldAtlas());
  for (const key of ['tierVi', 'introVi', 'landmarksVi', 'governor', 'climateVi']) {
    assert.deepEqual(compact.cities.map((c) => c[key]), full.cities.map((c) => c[key]), key);
  }
  assert.deepEqual(compact.dangerNotes, full.dangerNotes);
  assert.deepEqual(compact.facesHere, full.facesHere);
  const here = full.cities.find((c) => c.id === full.currentCityId);
  assert.ok(here.presentHeroes.every((p) => full.facesHere[p.id]));
  assert.ok(here.presentHeroes.every((p) => p.id !== here.governor.id || p.id < 1000));
});

test('a stronger character finds the same wilds safer', () => {
  const engine = newGame();
  const order = ['deadly', 'risky', 'fair', 'safe'];
  const before = dangerNotes(engine.state);
  engine.state.cultivation.realmTier = 5;
  const after = dangerNotes(engine.state);
  for (const level of [1, 2, 3, 4, 5]) assert.ok(order.indexOf(after[level].tone) >= order.indexOf(before[level].tone));
  assert.equal(after[1].tone, 'safe');
});

test('the list of finds promises only what the market and the wilds of that city really give', () => {
  for (const city of CITIES) {
    const finds = cityFinds(city.id);
    const names = finds.steady.flatMap((part) => part.groups).flatMap((group) => group.items).map((item) => item.nameVi);
    const onSale = ITEMS.filter((item) => isSoldAt(item, city.id));
    assert.ok(onSale.every((item) => names.includes(item.nameVi)), city.nameVi);
    assert.ok(finds.steady.every((part) => part.groups.length > 0) && finds.chances.length > 0);
    assert.doesNotMatch(JSON.stringify(finds), /undefined|NaN|null/);
  }
  const lair = WILD_LAIRS[0];
  assert.doesNotMatch(JSON.stringify(cityFinds(lair.anchorCityId)), new RegExp(lair.nameVi), 'an unknown lair stays unnamed');
  assert.match(JSON.stringify(cityFinds(lair.anchorCityId, { discoveredLairIds: [lair.id] })), new RegExp(lair.nameVi));
});

test('anyone on the map can be opened, wherever they are', () => {
  const engine = newGame();
  const people = engine.getMapScene().cities.filter((city) => city.id !== engine.state.player.currentCityId).flatMap((city) => city.presentHeroes);
  assert.ok(people.length > 0);
  const before = JSON.stringify(engine.state);
  for (const person of people) {
    const [row] = engine.getScreen(`social.person:${person.id}`).sections[0].rows;
    assert.equal(row.title, person.nameVi);
  }
  assert.equal(JSON.stringify(engine.state), before);
});
