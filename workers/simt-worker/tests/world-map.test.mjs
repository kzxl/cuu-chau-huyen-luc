import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CITIES, CONTINENTS, FACTIONS, MYSTIC_REALMS, ROUTES, WONDERS, WORLD_CANVAS,
  citiesNear, findCity, findFaction, findShortestPath, gateWorldPosition, realmsNear
} from '../src/core/world-data.js';
import { HOME_SHIFT } from '../src/core/world-regions.js';
import { ITEMS } from '../src/modules/economy-data.js';
import { SimEngine, getStaticWorldAtlas } from '../src/modules/engine.js';
import { hydrateCompactMap } from '../public/js/api.js';
import { HOME_SHIFT as GEOGRAPHY_HOME_SHIFT, boundsOf, buildGeography, clipRing } from '../public/js/map-geography.js';

const HOME_COUNT = 60;
const HOME_FACTIONS = 8;
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const ids = (list) => list.map((entry) => entry.id);
const worldX = (city) => city.x + WORLD_CANVAS.offsetX;
const worldY = (city) => city.y + WORLD_CANVAS.offsetY;

function newGame(options = {}) {
  return SimEngine.createNew({ campaignId: 'world_map', name: 'Lữ Khách', scenarioCode: '184', seed: 1840502, ...options });
}

function screenIds(engine) {
  return engine.getHudState().navGroups.flatMap((group) => group.screens.map((screen) => screen.id));
}

test('World ids are contiguous, codes are unique and every reference resolves', () => {
  for (const [name, list] of Object.entries({ CITIES, MYSTIC_REALMS, FACTIONS })) {
    assert.deepEqual(ids(list), range(1, list.length), `${name}: ids must be contiguous and in order`);
    assert.equal(new Set(list.map((entry) => entry.code)).size, list.length, `${name}: codes must be unique`);
  }
  assert.equal(CONTINENTS.length, 11);
  assert.equal(new Set(CONTINENTS.map((c) => c.code)).size, CONTINENTS.length);
  assert.equal(WONDERS.length, 28);
  assert.equal(new Set(WONDERS.map((w) => w.code)).size, WONDERS.length);
  assert.equal(new Set(WONDERS.map((w) => w.cityId)).size, WONDERS.length, 'A city owns at most one wonder');

  const continentCodes = new Set(CONTINENTS.map((c) => c.code));
  const itemIds = new Set(ids(ITEMS));
  for (const city of CITIES) {
    assert.ok(continentCodes.has(city.continent), `City ${city.id}: unknown continent ${city.continent}`);
    assert.ok(findFaction(city.factionId), `City ${city.id}: unknown faction ${city.factionId}`);
    for (const itemId of city.resourceNodes) assert.ok(itemIds.has(itemId), `City ${city.id}: unknown item ${itemId}`);
  }
  for (const realm of MYSTIC_REALMS) assert.ok(findCity(realm.anchorCitadelId), `Realm ${realm.id}: unknown anchor city`);
  for (const route of ROUTES) assert.ok(findCity(route.fromId) && findCity(route.toId), `Route ${route.fromId}-${route.toId}: unknown city`);
  for (const wonder of WONDERS) assert.ok(findCity(wonder.cityId), `Wonder ${wonder.code}: unknown city`);
});

test('Every city is reachable and journeys between home cities never leave the home continent', () => {
  for (const city of CITIES) {
    assert.ok(findShortestPath(1, city.id).pathNodeIds.includes(city.id), `City ${city.id} (${city.nameVi}) is unreachable`);
  }
  const detours = [];
  for (const from of range(1, HOME_COUNT)) {
    for (const to of range(1, HOME_COUNT)) {
      if (findShortestPath(from, to).pathNodeIds.some((id) => id > HOME_COUNT)) detours.push(`${from}-${to}`);
    }
  }
  assert.deepEqual(detours, []);
});

test('citiesNear and realmsNear stay on the continent of the given city', () => {
  assert.deepEqual(ids(citiesNear(1)), range(1, HOME_COUNT));
  assert.deepEqual(ids(realmsNear(1)), range(1, 24));
  assert.deepEqual(ids(citiesNear(61)), [...range(61, 64), 114, ...range(133, 137)]);
  for (const city of CITIES) {
    const near = citiesNear(city.id);
    assert.ok(near.includes(city), `City ${city.id} is missing from its own continent`);
    assert.ok(near.every((other) => other.continent === city.continent), `City ${city.id}: a neighbour is on another continent`);
    assert.ok(realmsNear(city.id).every((realm) => findCity(realm.anchorCitadelId).continent === city.continent));
  }
});

test('Specialties of overseas cities are goods that exist in the catalog', () => {
  const itemNames = new Set(ITEMS.map((item) => item.nameVi));
  const unknown = CITIES.filter((city) => city.id > HOME_COUNT).flatMap((city) => (
    [city.primarySpecialtyVi, city.secondarySpecialtyVi].filter((name) => !itemNames.has(name)).map((name) => `${city.id}: ${name}`)
  ));
  assert.deepEqual(unknown, []);
});

test('Every city stands on land', () => {
  const inside = (ring, x, y) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  assert.deepEqual(GEOGRAPHY_HOME_SHIFT, HOME_SHIFT, 'Coasts and cities must be moved by the same amount');
  const { landmasses, islands } = buildGeography();
  const land = [...landmasses, ...islands.map((island) => island.pts)];
  const atSea = CITIES
    .filter((city) => !land.some((ring) => inside(ring, worldX(city), worldY(city))))
    .map((city) => `${city.id} ${city.nameVi} (${worldX(city)}, ${worldY(city)})`);
  assert.deepEqual(atSea, []);
});

test('Every city and wonder picture exists', () => {
  const codes = new Set([...CITIES.map((c) => c.art), ...WONDERS.map((w) => w.code), ...CONTINENTS.map((c) => c.art)]);
  const missing = [...codes].filter((code) => !fs.existsSync(new URL(`../public/assets/scenes/art/${code}.webp`, import.meta.url)));
  assert.deepEqual(missing, []);
});

test('Full and hydrated compact maps carry the picture and wonder of each city', () => {
  const engine = newGame();
  const compact = engine.getMapScene(null, { compact: true });
  const maps = { full: engine.getMapScene(), hydrated: hydrateCompactMap(compact, getStaticWorldAtlas(), null) };
  const wonderNames = new Map(WONDERS.map((wonder) => [wonder.cityId, wonder.nameVi]));
  for (const [name, map] of Object.entries(maps)) {
    assert.equal(map.cities.length, CITIES.length);
    for (const entry of map.cities) {
      assert.equal(entry.art, findCity(entry.id).art, `${name} map: picture of city ${entry.id}`);
      assert.equal(entry.wonderVi, wonderNames.get(entry.id) ?? '', `${name} map: wonder of city ${entry.id}`);
    }
  }
});

test('The first stroll at a wonder pays once and is remembered across reloads', () => {
  for (const wonder of WONDERS) {
    const engine = newGame({ startCityId: wonder.cityId });
    delete engine.state.wonders;
    const fame = engine.state.player.fame ?? 0;
    const exp = engine.state.cultivation.cultivationExp ?? 0;
    const day = engine.state.clock.dayIndex;

    const first = engine.stroll();
    assert.equal(first.eventType, 'Wonder', wonder.code);
    assert.equal(first.art, wonder.code);
    assert.equal(first.title, wonder.nameVi);
    assert.equal(engine.state.wonders[wonder.code], day);
    assert.ok(engine.state.player.fame > fame, `${wonder.code}: fame reward`);
    assert.ok(engine.state.cultivation.cultivationExp > exp, `${wonder.code}: cultivation reward`);

    const reloaded = SimEngine.fromSnapshot(engine.serialize());
    for (let i = 0; i < 3; i += 1) assert.notEqual(reloaded.stroll().eventType, 'Wonder', `${wonder.code}: paid twice`);
    assert.deepEqual(reloaded.state.wonders, { [wonder.code]: day });
  }
});

test('A stroll refused for exhaustion does not use up the wonder', () => {
  const engine = newGame({ startCityId: 1 });
  engine.state.player.fatigue = 100;
  assert.equal(engine.stroll().ok, false);
  engine.state.player.fatigue = 0;
  assert.equal(engine.stroll().eventType, 'Wonder');
});

test('The chronicle lists every wonder with a filter chip and a destination', () => {
  const engine = newGame({ startCityId: 1 });
  const wonderRows = () => engine.getScreen('world.chronicle').sections.flatMap((s) => s.rows).filter((r) => r.tags?.includes('wonder'));
  assert.ok(engine.getScreen('world.chronicle').filterChips.some((chip) => chip.key === 'wonder'));
  assert.ok(engine.getScreen('world.chronicle').sections.some((s) => s.heading.includes('Du ngoạn ký')));
  assert.deepEqual(wonderRows().map((r) => r.focusCityId), WONDERS.map((w) => w.cityId));
  assert.equal(wonderRows().filter((r) => !r.isMuted).length, 0);
  engine.stroll();
  assert.deepEqual(wonderRows().filter((r) => !r.isMuted).map((r) => r.focusCityId), [1]);
});

test('A save from the 60-city world loads, plays on and shows its gates next to their anchor city', () => {
  const snapshot = newGame().serialize();
  delete snapshot.wonders;
  const sim = snapshot.worldSim;
  sim.cityOwners = Object.fromEntries(Object.entries(sim.cityOwners).filter(([id]) => Number(id) <= HOME_COUNT));
  sim.factionStats = Object.fromEntries(Object.entries(sim.factionStats).filter(([id]) => Number(id) <= HOME_FACTIONS));
  assert.ok(sim.gates.length > 0);
  for (const gate of sim.gates) {
    gate.x -= HOME_SHIFT.x;
    gate.y -= HOME_SHIFT.y;
  }

  const engine = SimEngine.fromSnapshot(snapshot);
  const checkMap = (label) => {
    const map = engine.getMapScene();
    assert.equal(map.cities.length, CITIES.length);
    assert.ok(map.gates.length > 0, `${label}: expected open gates`);
    for (const gate of map.gates) {
      const anchor = findCity(gate.anchorCityId);
      const distance = Math.hypot(gate.x - worldX(anchor), gate.y - worldY(anchor));
      assert.ok(distance < 130, `${label}: gate ${gate.id} is ${Math.round(distance)} from ${anchor.nameVi}`);
      assert.deepEqual({ x: gate.x, y: gate.y }, gateWorldPosition(gate.anchorCityId, gate.id));
    }
  };

  checkMap('on load');
  for (let i = 0; i < 40; i += 1) assert.equal(engine.advanceDays(1, { includeMap: false }).ok, true);
  checkMap('after 40 days');
  assert.equal(Object.keys(engine.state.worldSim.cityOwners).length, CITIES.length);
  for (const id of screenIds(engine)) {
    assert.doesNotMatch(JSON.stringify(engine.getScreen(id)), /\bNaN\b|\bundefined\b/, `Screen ${id}`);
  }
});

test('No text shown to the player uses the old currency word "quan"', () => {
  // "quan" is also part of ordinary words and place names, so only a money context counts:
  // an amount or a cost verb right before it, or the bare word as a unit label.
  const MONEY = /(?:\d|không đủ|thiếu|tốn|mất|trả|phí)\s*quan(?![\p{L}])(?!\s+(?:hệ|sát|trọng|tài|ải|viên)(?![\p{L}]))|^\s*quan\s*$/iu;
  for (const text of ['120 quan', 'Không đủ quan để trả', 'Tốn quan', 'Quan']) assert.match(text, MONEY);
  for (const text of ['Bế quan 7 ngày', 'Kỳ quan (0/24)', 'cơ quan', 'liên quan', 'Tây Đô Huyền Quan', '3 quan hệ']) assert.doesNotMatch(text, MONEY);

  const found = new Set();
  const scan = (value, where) => {
    if (typeof value === 'string') {
      if (MONEY.test(value.normalize('NFC'))) found.add(`${where}: ${value.slice(0, 120)}`);
    } else if (value && typeof value === 'object') {
      for (const child of Object.values(value)) scan(child, where);
    }
  };
  const legacyScreens = [
    'city.hub', 'market.stall', 'market.warehouse', 'market.bank', 'market.player_stall', 'market.player_bank',
    'caravan.routes', 'cultivation.farm', 'professions.trades', 'content.item_hub', 'lineage.family',
    'player.destiny', 'player.reputation', 'core.ledger', 'npc.directory', 'social.network',
    'society.rankings', 'society.chronicle', 'politics.court', 'military.arena'
  ];
  const scanScreens = (engine) => {
    scan(engine.getHudState(), 'HUD');
    scan(engine.getMapScene(), 'map');
    for (const id of [...screenIds(engine), ...legacyScreens]) scan(engine.getScreen(id), id);
  };

  scan({ ITEMS, CITIES, WONDERS, FACTIONS, MYSTIC_REALMS }, 'catalog');

  for (const startCityId of [1, 45, 78]) {
    const engine = newGame({ startCityId });
    scanScreens(engine);
    for (let day = 0; day < 30; day += 1) {
      engine.state.player.fatigue = 0;
      const outcome = engine.stroll({ includeMap: false });
      scan(outcome, 'stroll');
      if (outcome.requiresChoice) {
        const pick = outcome.choices[day % outcome.choices.length];
        scan(engine.resolveStrollChoice(pick.key, null, { includeMap: false }), 'stroll choice');
      }
      scan(engine.rest({ includeMap: false }), 'rest');
      if (day % 10 === 9) scanScreens(engine);
    }
    scan(engine.serialize(), 'save');

    // Each command once with a full purse and once with an empty one, so refusals are read as well.
    for (const liquid of [1_000_000, 0]) {
      engine.state.ledger.liquid = liquid;
      const snapshot = engine.serialize();
      for (const id of [...screenIds(engine), ...legacyScreens]) {
        const screen = engine.getScreen(id);
        const commands = [...(screen.commands ?? []), ...(screen.sections ?? []).flatMap((s) => s.rows.flatMap((r) => r.commands ?? []))];
        const seenVerbs = new Map();
        for (const command of commands) {
          const verb = command.id.replace(/\d+/g, '#');
          if ((seenVerbs.get(verb) ?? 0) >= 2) continue;
          seenVerbs.set(verb, (seenVerbs.get(verb) ?? 0) + 1);
          const trial = SimEngine.fromSnapshot(snapshot);
          scan(trial.previewCommand(id, command.id, 1), `${id} preview ${command.id}`);
          scan(trial.executeCommand(id, command.id, 1, { includeMap: false }), `${id} ${command.id}`);
        }
      }
    }
  }
  assert.deepEqual([...found], []);
});

test('Coast clipping keeps the land inside a tile and drops rings that miss it', () => {
  const ring = [[0, 0], [10, 0], [10, 10], [0, 10]];
  assert.deepEqual(boundsOf(ring), { x0: 0, y0: 0, x1: 10, y1: 10 });

  const clipped = clipRing(ring, { x0: 4, y0: 4, x1: 12, y1: 12 });
  assert.ok(clipped.length >= 4);
  for (const [x, y] of clipped) {
    assert.ok(x >= 4 && x <= 10 && y >= 4 && y <= 10, `${x},${y}`);
  }
  assert.ok(clipped.some(([x, y]) => x === 10 && y === 10));
  assert.ok(clipped.some(([x, y]) => x === 4 && y === 4));

  assert.deepEqual(clipRing(ring, { x0: 20, y0: 20, x1: 30, y1: 30 }), []);
  assert.deepEqual(clipRing(ring, { x0: -1, y0: -1, x1: 11, y1: 11 }), ring);
});
