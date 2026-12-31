import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createBootLoader, nextPaint } from '../public/js/boot-loader.js';

const read = (file) => readFile(new URL(`../public/${file}`, import.meta.url), 'utf8');
const [html, app, css] = await Promise.all([read('index.html'), read('js/app.js'), read('styles/app.css')]);

function setup({ hidden = false } = {}) {
  const classes = new Set(hidden ? ['is-hidden'] : []);
  const timers = new Map();
  let nextId = 0; // starts at 0 on purpose: 0 is a valid timer id for the loader
  const textEl = { textContent: '' };
  const loader = createBootLoader({
    root: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } },
    textEl,
    setTimer: (cb, ms) => { timers.set(nextId, { cb, ms }); return nextId++; },
    clearTimer: (id) => timers.delete(id)
  });
  return { loader, textEl, timers, isVisible: () => !classes.has('is-hidden') };
}

test('a delayed cover appears only after the delay', () => {
  const { loader, textEl, timers, isVisible } = setup({ hidden: true });
  loader.show('Khai mở', { delay: 150 });
  assert.equal(isVisible(), false);
  const [timer] = timers.values();
  assert.equal(timer.ms, 150);
  timer.cb();
  assert.equal(isVisible(), true);
  assert.equal(textEl.textContent, 'Khai mở');
});

test('hiding before the delay ends cancels the cover', () => {
  const { loader, timers, isVisible } = setup({ hidden: true });
  loader.show('Khai mở', { delay: 150 });
  loader.hide();
  assert.equal(timers.size, 0);
  assert.equal(isVisible(), false);
});

test('without a delay the cover shows at once, and steps change only the text', () => {
  const { loader, textEl, isVisible } = setup({ hidden: true });
  loader.show('Một');
  loader.step('Hai');
  assert.equal(isVisible(), true);
  assert.equal(textEl.textContent, 'Hai');
});

test('nextPaint waits two frames and still resolves when no frame ever comes', async () => {
  let frames = 0;
  await nextPaint({ setTimeout: () => {}, requestAnimationFrame: (cb) => { frames += 1; cb(); } });
  assert.equal(frames, 2);
  await nextPaint({ setTimeout: (cb) => cb(), requestAnimationFrame: () => {} });
});

test('the page ships the cover visible with a reload link that needs no script', () => {
  const block = html.match(/<div id="boot-loader"[\s\S]*?<!-- Toast/)?.[0] ?? '';
  assert.match(block, /^<div id="boot-loader" class="boot-loader">/);
  assert.match(block, /role="status"/);
  assert.match(block, /<a [^>]*href="">Tải lại<\/a>/);
  assert.match(css, /html\[data-motion="reduce"\] \.boot-loader:not\(\.is-hidden\) \.boot-loader-retry \{\s*animation: bootRetryReveal 1ms 15s forwards !important/);
});

test('boot and campaign entry always lift the cover, and the map is drawn before the HUD shows', () => {
  const enter = app.match(/async function enterCampaign[\s\S]*?\n\}/)[0];
  const boot = app.match(/async function boot\(\)[\s\S]*?\n\}/)[0];
  const show = app.match(/async function showCampaign[\s\S]*?\n\}/)[0];
  assert.match(enter, /finally \{\s*bootLoader\.hide\(\)/);
  assert.match(boot, /finally \{\s*bootLoader\.hide\(\)/);
  assert.ok(show.indexOf('mapCanvas.render') < show.indexOf('updateHud(hud)'));
  assert.ok(show.indexOf('updateHud(hud)') < show.indexOf('mapCanvas.showHome'));
});
