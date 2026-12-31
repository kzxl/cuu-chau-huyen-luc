import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const PHENOMENA = [
  'nine_stars',
  'qi_tide',
  'blood_moon',
  'azure_dragon',
  'heavenly_thunder',
  'purple_qi',
];

const engineSrc = await readFile(new URL('../public/js/map-engine.js', import.meta.url), 'utf8');
const simSrc = await readFile(new URL('../src/modules/engine.js', import.meta.url), 'utf8');
const canvasSrc = await readFile(new URL('../public/js/map-canvas.js', import.meta.url), 'utf8');

function extractBlock(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, `missing ${signature}`);
  const open = source.indexOf('{', start);
  assert.notEqual(open, -1, `missing body for ${signature}`);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  assert.fail(`unclosed body for ${signature}`);
}

test('each celestial phenomenon code has a map wash', () => {
  const washTable = extractBlock(engineSrc, 'const CELESTIAL_WASHES =');
  const washDraw = extractBlock(engineSrc, 'drawCelestialWashScreen(ctx) {');
  const draw = extractBlock(engineSrc, 'draw() {');

  for (const code of PHENOMENA) {
    assert.match(washTable, new RegExp(`\\b${code}\\b`), `${code} needs a wash entry`);
  }

  assert.match(washDraw, /mystic\?\.celestial|mystic\.celestial/);
  assert.match(draw, /drawCelestialWashScreen/);
  assert.ok(
    draw.indexOf('ctx.restore()') < draw.indexOf('drawCelestialWashScreen'),
    'wash is drawn in screen space after the world transform',
  );
  assert.ok(
    draw.indexOf('drawCelestialWashScreen') < draw.indexOf('drawCitiesScreen'),
    'wash sits under city names so labels stay readable',
  );
});

test('celestial wash is not baked into the geography tile cache', () => {
  const cached = extractBlock(engineSrc, 'drawGeographyCached(');
  const paint = extractBlock(engineSrc, 'paintGeography(');
  const world = extractBlock(engineSrc, 'drawGeographyWorld(');
  const addTile = extractBlock(engineSrc, 'addTile(');

  for (const [name, body] of [
    ['drawGeographyCached', cached],
    ['paintGeography', paint],
    ['drawGeographyWorld', world],
    ['addTile', addTile],
  ]) {
    assert.doesNotMatch(body, /CELESTIAL_WASHES|drawCelestialWashScreen|mystic\?\.celestial|blood_moon|azure_dragon|heavenly_thunder|purple_qi|nine_stars|qi_tide/, `${name} must not paint the daily wash into cached tiles`);
  }
});

test('the phenomenon is named in the bell instead of a strip over the map', () => {
  assert.doesNotMatch(canvasSrc, /mystic-banner|mystic-cel/);
  assert.match(simSrc, /group: 'sky', message: `\$\{sky\.nameVi\}/);
});
