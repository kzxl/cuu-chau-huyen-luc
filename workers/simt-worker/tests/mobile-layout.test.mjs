import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { COMPACT_LAYOUT_QUERY } from '../public/js/dom-utils.js';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');

test('mobile.css media attribute matches the query used by the map code', () => {
  const link = html.match(/<link[^>]+mobile\.css[^>]*>/)?.[0] ?? '';
  assert.equal(link.match(/media="([^"]+)"/)?.[1], COMPACT_LAYOUT_QUERY);
});

test('index.html serves every versioned asset with a single version', () => {
  const versions = new Set([...html.matchAll(/\?v=(\d+)/g)].map((m) => m[1]));
  assert.equal(versions.size, 1);
});

test('The UI has a single theme with no leftover switch', async () => {
  const read = (path) => readFile(new URL(`../public/${path}`, import.meta.url), 'utf8');
  const sources = [html, ...await Promise.all(['styles/tokens.css', 'styles/app.css', 'styles/mobile.css', 'js/app.js', 'js/map-engine.js'].map(read))];
  for (const source of sources) assert.doesNotMatch(source, /data-theme|dataset\.theme|lacquer|btn-(title-)?theme/);
});
