import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFile(path.join(root, file), 'utf8');

test('Wave B styles use semantic tokens and accessible interaction rules', async () => {
  for (const file of ['public/styles/realm-gate-deck.css', 'public/styles/abode-diorama.css']) {
    const css = await read(file);
    assert.doesNotMatch(css, /#[\da-f]{3,8}\b/i, `${file} has no raw hex colors`);
    assert.match(css, /:focus-visible/);
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
    assert.match(css, /@media\s*\(max-width:[^)]+\)[\s\S]*?min-height:\s*44px/);
  }
  const abodeCss = await read('public/styles/abode-diorama.css');
  assert.doesNotMatch(abodeCss, /\.is-(?:disc|medallion)\s*\{[^}]*border-radius:\s*50%/);
  assert.match(abodeCss, /\.abode-diorama-actions\b/);
});

test('Wave B modules render with DOM APIs only', async () => {
  for (const file of ['public/js/realm-gate-deck.js', 'public/js/abode-diorama.js']) {
    assert.doesNotMatch(await read(file), /\b(?:innerHTML|outerHTML)\b/);
  }
});

test('Wave B styles are linked with a single shared cache key', async () => {
  const html = await read('public/index.html');
  assert.match(html, /styles\/realm-gate-deck\.css\?v=\d+/);
  assert.match(html, /styles\/abode-diorama\.css\?v=\d+/);
  const versions = [...html.matchAll(/["']([^"']+)\?v=(\d+)["']/g)].map((match) => match[2]);
  assert.ok(versions.length > 0);
  assert.equal(new Set(versions).size, 1);
});

test('renderer dispatch remains additive to existing specialized renderers', async () => {
  const renderer = await read('public/js/screen-renderer.js');
  assert.match(renderer, /screen\.layout === 'realm-atlas'[\s\S]*?renderRealmGateDeck\.call\(this, sec, items, sIdx\)/);
  assert.match(renderer, /\['SpiritFieldPlots', 'VeinGauge', 'FormationDiscs'\][\s\S]*?renderAbodeDioramaSection\.call\(this, sec, items, sIdx\)/);
  assert.match(renderer, /screen\.screenId === 'trade\.crafts'/);
  assert.match(renderer, /sec\.viewMode === 'RankingBoard'/);
  assert.match(renderer, /sec\.viewMode === 'DestinyWheel'/);
  assert.match(renderer, /renderWeaponChronicleCard/);
});
