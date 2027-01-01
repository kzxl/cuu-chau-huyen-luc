import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const base = new URL('../public/', import.meta.url);

test('equipped renderer imports and wires the weapon chronicle card', async () => {
  const source = await readFile(new URL('js/screen-renderer.js', base), 'utf8');
  assert.match(source, /import\s*\{\s*renderWeaponChronicleCard\s*\}/);
  assert.match(source, /renderWeaponChronicleCard\(slot,\s*\(command\)\s*=>\s*this\.triggerCommand\(command\)\)/);
  assert.match(source, /slot\.provenance/);
  assert.match(source, /rem\.addEventListener\('click', \(\) => this\.triggerCommand\(gem\.command\)\)/);
});

test('card uses safe DOM construction and routes refine and mend commands', async () => {
  const source = await readFile(new URL('js/weapon-chronicle-card.js', base), 'utf8');
  assert.doesNotMatch(source, /innerHTML/);
  assert.match(source, /artifact:refine:/);
  assert.match(source, /artifact:mend:/);
});

test('weapon card styles use tokens, focus states, reduced motion, and mobile targets', async () => {
  const [app, mobile] = await Promise.all([
    readFile(new URL('styles/app.css', base), 'utf8'),
    readFile(new URL('styles/mobile.css', base), 'utf8'),
  ]);
  const addedCss = `${app.slice(app.indexOf('/* Compact sumi-e weapon chronicle */'))}\n${mobile.slice(mobile.lastIndexOf('.wk-card button'))}`;
  assert.doesNotMatch(addedCss, /#[\da-f]{3,8}\b/i);
  assert.match(addedCss, /:focus-visible/);
  assert.match(addedCss, /prefers-reduced-motion/);
  assert.match(addedCss, /min-height:\s*44px/);
});
