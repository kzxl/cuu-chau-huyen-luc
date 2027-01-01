import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('recipe DTOs expose station, output icon, and material counts from cells[1] source data', async () => {
  const [workshop, alchemy] = await Promise.all([
    read('src/modules/crafting-workshop.js'), read('src/modules/alchemy-furnace.js'),
  ]);
  for (const source of [workshop, alchemy]) {
    assert.match(source, /station:\s*(?:steady\.isTal \? 'talisman' : 'forge'|'alchemy')/);
    assert.match(source, /icon:\s*out\?\.code/);
    assert.match(source, /materials:\s*stock\.map\(\(p\) => \(\{ name: p\.nameVi, have: p\.have, need: p\.need \}\)\)/);
    assert.match(source, /stock\.map\(\(p\) => `\$\{p\.nameVi\} \$\{p\.have\}\/\$\{p\.need\}`\)/);
  }
});

test('craft glyph SVG uses DOM creation and currentColor only', async () => {
  const glyphs = await read('public/js/craft-station-glyphs.js');
  for (const name of ['cauldron', 'anvil', 'talisman-brush', 'wok', 'scroll', 'herb', 'guild-banner', 'flame', 'relic']) assert.ok(glyphs.includes(name));
  assert.doesNotMatch(glyphs, /innerHTML|#[\da-f]{3,8}\b/i);
  assert.match(glyphs, /createElementNS/);
  assert.match(glyphs, /currentColor/);
});
