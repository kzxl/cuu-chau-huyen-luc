import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../public/', import.meta.url);
const moduleSource = await readFile(new URL('js/bazaar-shelf.js', root), 'utf8');
const cssSource = await readFile(new URL('styles/bazaar-shelf.css', root), 'utf8');

test('Bazaar Shelf exports all three renderers and avoids unsafe HTML insertion', () => {
  for (const name of ['renderBazaarHeader', 'renderBazaarSellStrip', 'renderBazaarBuyGrid']) {
    assert.match(moduleSource, new RegExp(`export function ${name}\\b`));
  }
  assert.doesNotMatch(moduleSource, /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/);
});

test('Bazaar Shelf CSS uses tokens and accessible responsive motion rules', () => {
  assert.doesNotMatch(cssSource, /#[\da-f]{3,8}\b/i);
  assert.match(cssSource, /:focus-visible/);
  assert.match(cssSource, /prefers-reduced-motion\s*:\s*reduce/);
  assert.match(cssSource, /grid-template-columns\s*:\s*repeat\(3\s*,/);
  assert.match(cssSource, /max-width\s*:\s*900px/);
  assert.match(cssSource, /max-width\s*:\s*560px/);
  assert.match(cssSource, /tabular-nums/);
  assert.match(cssSource, /max-width\s*:\s*640px[\s\S]*?min-height\s*:\s*44px/);
});
