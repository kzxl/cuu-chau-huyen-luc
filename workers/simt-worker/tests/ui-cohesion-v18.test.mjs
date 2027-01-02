import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const renderer = await readFile(new URL('../public/js/screen-renderer.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../public/styles/ui-cohesion.css', import.meta.url), 'utf8');
const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');

test('renderer exposes accessible tabs, guarded counts, arts panels, and persistent section folds', () => {
  assert.match(renderer, /setAttribute\?\.\('role', 'tablist'\)/);
  assert.match(renderer, /setAttribute\('role', 'tab'\)/);
  assert.match(renderer, /setAttribute\('aria-selected', String\(/);
  assert.match(renderer, /filter-chip-count tabular/);
  assert.match(renderer, /!\/\\\(\\d\+\(\?:\\\/\\d\+\)\?\\\)\$\/\.test/);
  assert.match(renderer, /arts-tabbar/);
  for (const key of ['skills', 'circuit', 'passives']) assert.match(renderer, new RegExp(`'${key}'`));
  assert.match(renderer, /visibleSections\.length >= 4/);
  assert.match(renderer, /fold:\$\{screen\.screenId\}:\$\{sIdx\}/);
  assert.doesNotMatch(renderer, /\binnerHTML\b/);
});

test('cohesion stylesheet is linked with a cache-bust version and follows token and motion rules', () => {
  assert.match(html, /styles\/ui-cohesion\.css\?v=\d+/);
  assert.doesNotMatch(css, /#[\da-f]{3,8}\b/i);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /@media\s*\(max-width:\s*900px\),\s*\(max-height:\s*480px\)[\s\S]*?min-height:\s*44px/);
  assert.doesNotMatch(css, /(?:rgb|hsl)a?\s*\(/i);
  assert.doesNotMatch(css, /999px/i);
});
