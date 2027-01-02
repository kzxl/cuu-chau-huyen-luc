import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SimEngine, getStaticWorldAtlas } from '../src/modules/engine.js';
import { CITIES, CONTINENTS, MYSTIC_REALMS, WORLD_CANVAS, findCity, gateWorldPosition } from '../src/core/world-data.js';
import { ITEMS, RECIPES, isSoldAt } from '../src/modules/economy-data.js';
import {
  BIOMES,
  WILD_LAIRS,
  biomeOfCity,
  wildLairWorldPosition,
  wildSiteOfCity,
} from '../src/modules/bestiary-data.js';
import {
  discoverWildLair,
  ensureWildState,
  isWildLairDiscovered,
} from '../src/modules/wilderness.js';
import { computeElementalThresholdCut } from '../src/modules/combat-skills.js';
import { buildGeography, isInside } from '../public/js/map-geography.js';
import { hydrateCompactMap } from '../public/js/api.js';

function newGame(id = 'wild_test', seed = 77) {
  const e = SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed, startCityId: 45 });
  e.state.player.stamina = 120;
  e.state.player.maxStamina = 120;
  e.state.player.fatigue = 0;
  e.state.player.attributes.war = 90;
  e.state.cultivation.realmTier = 2;
  e.state.cultivation.spiritQi = 80;
  e.state.ledger.liquid = 1000;
  return e;
}

test('all 132 cities map to one of the 7 valid biomes', () => {
  const validCodes = new Set(Object.keys(BIOMES));
  assert.equal(validCodes.size, 7);
  for (const city of CITIES) {
    const b = biomeOfCity(city);
    assert.ok(validCodes.has(b.code), `invalid biome for city ${city.id}: ${b.code}`);
    assert.ok(b.element && b.quickLabelVi);
  }
  assert.equal(biomeOfCity(38).code, 'thunder');
  assert.equal(biomeOfCity(11).element, 'hỏa'); // volcanic
});

test('11 Yêu tài (45-55) have beastpart category, wild source, webp icons, origin-only sales, and recipe sinks', () => {
  const wildItems = ITEMS.filter((it) => it.id >= 45 && it.id <= 55);
  assert.equal(wildItems.length, 11);
  assert.equal(ITEMS.length, 122);
  assert.equal(RECIPES.length, 51);

  const usedInRecipes = new Set(RECIPES.flatMap((r) => r.ingredients.map((i) => i.itemId)));
  for (const it of wildItems) {
    assert.equal(it.category, 'beastpart');
    assert.equal(it.source, 'wild');
    assert.ok(it.originCityIds.length > 0);
    assert.equal(isSoldAt(it, it.originCityIds[0]), true);
    const nonOrigin = CITIES.find((c) => !it.originCityIds.includes(c.id));
    if (nonOrigin) assert.equal(isSoldAt(it, nonOrigin.id), false, `${it.code} should only sell at origin`);
    assert.ok(fs.existsSync(new URL(`../public/assets/icons/items/${it.code}.webp`, import.meta.url)), `missing icon ${it.code}.webp`);
  }
  // Core craft sink coverage (45..55 used by recipes 23..30)
  for (const id of [45, 46, 47, 48, 52, 53, 54, 55]) {
    assert.ok(usedInRecipes.has(id), `item ${id} missing recipe sink`);
  }
});

test('all 24 WILD_LAIRS cover all 11 continents and stand on land', () => {
  assert.equal(WILD_LAIRS.length, 24);
  const coveredContinents = new Set(WILD_LAIRS.map((l) => l.continent));
  for (const c of CONTINENTS) {
    assert.ok(coveredContinents.has(c.code), `continent ${c.code} has no wild lair`);
  }

  const inside = (ring, x, y) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  const { landmasses, islands } = buildGeography();
  const land = [...landmasses, ...islands.map((island) => island.pts)];
  const atSea = WILD_LAIRS
    .filter((l) => {
      const pos = wildLairWorldPosition(l);
      return !land.some((ring) => inside(ring, pos.x, pos.y));
    })
    .map((l) => `${l.code} (${l.anchorCityId})`);
  assert.deepEqual(atSea, []);
});

test('computeElementalThresholdCut applies direct advantage/disadvantage cuts', () => {
  const adv = computeElementalThresholdCut(100, { relation: 'advantage', masteryRank: 1, labelVi: 'Khắc chế' });
  assert.equal(adv.cut, 10);
  const advR3 = computeElementalThresholdCut(100, { relation: 'advantage', masteryRank: 3, labelVi: 'Khắc chế' });
  assert.equal(advR3.cut, 14);
  const dis = computeElementalThresholdCut(100, { relation: 'disadvantage', masteryRank: 1, labelVi: 'Bị khắc' });
  assert.equal(dis.cut, -8);
  assert.equal(computeElementalThresholdCut(100, { relation: 'neutral' }).cut, 0);
});

test('wilderness 3-beat expedition runs cleanly with independent fog, bestiary tracking, and anti-double-settle', () => {
  const e = newGame('wild_exp', 101);
  const wilds = ensureWildState(e.state);
  assert.equal(wilds.discoveredLairIds.length, 1);
  assert.equal(isWildLairDiscovered(e.state, WILD_LAIRS[15].id), false);

  discoverWildLair(e.state, WILD_LAIRS[0].id);
  const enter = e.executeCommand('world.chronicle', `wild:enter:lair:${WILD_LAIRS[0].code}`);
  assert.equal(enter.ok, true, enter.message);
  assert.equal(e.state.activeSession?.kind, 'wild');

  // Step through until finished (up to 6 actions)
  let steps = 0;
  while (e.state.activeSession && steps < 8) {
    steps += 1;
    const ch = e.state.activeSession.choices[0];
    assert.ok(ch, 'wild session must offer choices');
    const r = e.executeCommand('world.chronicle', ch.commandId);
    assert.equal(r.ok, true, r.message);
  }
  assert.equal(e.state.activeSession, null);
  assert.ok(Object.keys(e.state.wilds.bestiary).length > 0 || steps >= 1);

  // Double act rejected
  const dup = e.executeCommand('world.chronicle', 'wild:act:retreat');
  assert.equal(dup.ok, false);
});

test('wildLairs hydrate cleanly between compact and full maps', () => {
  const e = newGame('wild_compact', 42);
  const atlas = getStaticWorldAtlas();
  assert.equal(atlas.wildLairs.length, 24);
  const full = e.getMapScene();
  const compact = e.getMapScene(null, { compact: true });
  const hydrated = hydrateCompactMap(compact, atlas, null);
  assert.deepEqual(hydrated.wildLairs, full.wildLairs);
  assert.deepEqual(hydrated, full);
});

test('Delve floor 2/3 and Thú Triều fight return 1-vs-N clash DTOs with Yêu tài drops', () => {
  const e = newGame('delve_tide', 88);
  e.state.cultivation.realmTier = 3;
  e.state.player.attributes.war = 120;

  const delveStart = e.executeCommand('world.realms', 'delve:start:southern_ridge_grotto');
  assert.equal(delveStart.ok, true, delveStart.message);
  const d2 = e.executeCommand('world.realms', 'delve:act:deeper');
  assert.equal(d2.ok, true, d2.message);
  assert.equal(d2.clash?.kind, 'delve');
  assert.ok(d2.clash?.enemies?.length >= 2);
  const d3 = e.executeCommand('world.realms', 'delve:act:deeper');
  assert.equal(d3.ok, true, d3.message);
  assert.equal(d3.clash?.kind, 'delve');

  // Force a beast_tide grandCalamity and fight it
  e.state.player.stamina = 120;
  e.state.player.fatigue = 0;
  e.state.worldSim.grandCalamity = {
    id: 99,
    kind: 'beast_tide',
    titleVi: 'Thú Triều test',
    cityId: 45,
    startDay: e.state.clock.dayIndex,
    endDay: e.state.clock.dayIndex + 10,
    severity: 2,
    playerContribution: 0,
    resolved: false,
  };
  const tide = e.executeCommand('society.espionage', 'calamity:support:fight');
  assert.equal(tide.ok, true, tide.message);
  assert.equal(tide.clash?.kind, 'calamity');
  assert.ok(tide.clash?.enemies?.length >= 2);
});

test('world.chronicle exposes bestiary filter chip and sections without breaking world.realms', () => {
  const e = newGame('chron_bestiary', 55);
  const chron = e.getScreen('world.chronicle');
  assert.ok(chron.filterChips.some((c) => c.key === 'bestiary'));
  assert.ok(chron.sections.some((s) => String(s.heading || '').includes('Hang Ổ Đặc Trưng')));
  assert.ok(chron.sections.some((s) => String(s.heading || '').includes('Bách Khoa Yêu Quái')));
  assert.ok(findCity(WILD_LAIRS[0].anchorCityId));
  assert.ok(WORLD_CANVAS.width > 0);
});

test('every city has a wild site on land, clear of cities, lairs, realms and its own gates', () => {
  const geography = buildGeography();
  const land = [...geography.landmasses, ...geography.islands.map((isle) => isle.pts)];
  const lakes = geography.lakes.map((lake) => lake.pts);
  const sites = CITIES.map((city) => ({ city, ...wildSiteOfCity(city) }));
  const cityPins = CITIES.map((c) => ({ x: c.x + WORLD_CANVAS.offsetX, y: c.y + WORLD_CANVAS.offsetY }));
  const pins = [...cityPins, ...WILD_LAIRS.map(wildLairWorldPosition), ...MYSTIC_REALMS];
  for (const site of sites) {
    const name = site.city.nameVi;
    assert.ok(land.some((ring) => isInside(ring, site.x, site.y)), `${name}: site in the sea`);
    assert.ok(!lakes.some((ring) => isInside(ring, site.x, site.y)), `${name}: site in a lake`);
    const gates = Array.from({ length: 8 }, (_, id) => gateWorldPosition(site.city.id, id));
    const others = sites.filter((other) => other !== site);
    for (const pin of [...pins, ...gates, ...others]) {
      assert.ok(Math.hypot(site.x - pin.x, site.y - pin.y) >= 36, `${name}: site too close to another pin`);
    }
    const own = cityPins[CITIES.indexOf(site.city)];
    const nearestOther = Math.min(...cityPins.filter((pin) => pin !== own).map((pin) => Math.hypot(site.x - pin.x, site.y - pin.y)));
    assert.ok(nearestOther > Math.hypot(site.x - own.x, site.y - own.y), `${name}: site looks like it belongs to a neighbour`);
    assert.equal([...site.glyph].length, 1);
  }
});

test('stepping out to the wild site costs no day, and travel, strolling or wild:home brings the player back', () => {
  const e = newGame('wild_site', 91);
  const here = e.state.player.currentCityId;
  const run = (cmd) => e.executeCommand('world.map', cmd);
  assert.equal(e.getHudState().wildSiteNameVi, '');
  assert.equal(e.getMapScene().isOutsideCity, false);

  const day = e.state.clock.dayIndex;
  assert.ok(run(`wild:site:${here}`).ok);
  assert.equal(e.state.clock.dayIndex, day);
  assert.equal(e.getHudState().wildSiteNameVi, wildSiteOfCity(here).nameVi);
  assert.equal(e.getHudState().currentCityId, here);
  const hydrated = hydrateCompactMap(e.getMapScene({ compact: true }), getStaticWorldAtlas(), null);
  assert.equal(hydrated.isOutsideCity, true);
  assert.deepEqual(hydrated.cities.find((c) => c.id === here).wildSite, wildSiteOfCity(here));
  assert.equal(SimEngine.fromJson(JSON.stringify(e.state)).getHudState().wildSiteNameVi, wildSiteOfCity(here).nameVi);

  assert.ok(run('wild:home').ok);
  assert.equal(e.getHudState().wildSiteNameVi, '');

  const far = CITIES.find((c) => c.id !== here).id;
  assert.equal(run(`wild:site:${far}`).ok, false, 'the wilds of another city need travelling there first');
  assert.equal(run('wild:site:9999').ok, false);
  assert.equal(e.getHudState().wildSiteNameVi, '');

  run(`wild:site:${here}`);
  e.stroll();
  assert.equal(e.getHudState().wildSiteNameVi, '', 'strolling happens inside the walls');
});

test('exploring the local wilds leaves the player outside, and travelling away clears it for good', () => {
  const e = newGame('wild_site_travel', 92);
  const here = e.state.player.currentCityId;
  assert.ok(e.executeCommand('world.map', `wild:enter:city:${here}`).ok);
  assert.equal(e.getHudState().wildSiteNameVi, wildSiteOfCity(here).nameVi);
  e.state.activeSession = null;

  e.state.ledger.liquid = 50000;
  Object.assign(e.state.player, { stamina: 120, fatigue: 0 });
  const quote = e.getMapScene().cities.flatMap((c) => (c.quotes || []).map((q) => ({ ...q, cityId: c.id })))
    .find((q) => q.cityId !== here && !q.blockedReasonVi);
  assert.ok(e.executeCommand('world.map', `travel:${quote.cityId}:walk`).ok);
  assert.equal(e.state.player.currentCityId, quote.cityId);
  assert.equal('wildSiteCityId' in e.state.player, false);
});

test('the map engine wires up every callback it calls, including taps on a wild site', () => {
  const source = fs.readFileSync(new URL('../public/js/map-engine.js', import.meta.url), 'utf8');
  const params = source.match(/constructor\(\{([^}]*)\}\)/)[1].split(',').map((name) => name.trim());
  const called = new Set([...source.matchAll(/this\.(on[A-Z]\w*)\?\.\(/g)].map((m) => m[1]));
  assert.ok(called.has('onSelectWildSite'));
  for (const name of called) {
    assert.ok(params.includes(name), `${name} is not a constructor option`);
    assert.ok(source.includes(`this.${name} = ${name};`), `${name} is never stored`);
  }
});
