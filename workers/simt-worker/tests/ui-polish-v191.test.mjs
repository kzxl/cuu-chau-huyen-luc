import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('v1.9.1 UI polish wires PoE combat/build strips, mobile mod toggles, focus trap, and busy lock', async () => {
  const [appJs, rendererJs, strollJs, uiCss] = await Promise.all([
    read('public/js/app.js'),
    read('public/js/screen-renderer.js'),
    read('public/js/modals/stroll-event-modals.js'),
    read('public/styles/ui-cohesion.css'),
  ]);
  assert.match(appJs, /clash-mod-strip/);
  assert.match(appJs, /lastModalFocus/);
  assert.match(appJs, /lastDrawerFocus/);
  assert.match(appJs, /aria-busy/);
  assert.doesNotMatch(appJs, /⚔/);

  assert.match(rendererJs, /renderPoEBuildStrip/);
  assert.match(rendererJs, /combatAffixSummary/);
  assert.match(rendererJs, /ArrowLeft/);
  assert.match(rendererJs, /empty-reset-btn/);
  assert.match(rendererJs, /section-fold-count/);

  assert.match(strollJs, /monster-mod-detail/);
  assert.match(strollJs, /aria-expanded/);
  assert.match(strollJs, /button\.disabled = true/);

  for (const selector of ['.clash-mod-strip', '.poe-build-strip', '.monster-mod-detail', '.empty-reset-btn']) {
    assert.ok(uiCss.includes(selector), `Expected ${selector} in ui-cohesion.css`);
  }
});

test('v1.9.1 legacy CSS cleanup satisfies flat surface and motion invariants', async () => {
  const [appCss, gateCss, qiCss, changelogJs] = await Promise.all([
    read('public/styles/app.css'),
    read('public/styles/realm-gate-deck.css'),
    read('public/styles/qi-meridian.css'),
    read('public/js/changelog-content.js'),
  ]);
  assert.doesNotMatch(appCss, /gradient\(/);
  assert.doesNotMatch(appCss, /transition\s*:\s*width/);
  assert.doesNotMatch(gateCss, /gradient\(/);
  assert.doesNotMatch(gateCss, /text-shadow/);
  assert.doesNotMatch(qiCss, /gradient\(/);
  assert.doesNotMatch(qiCss, /infinite/);
  assert.doesNotMatch(changelogJs, /⚠/);
});
