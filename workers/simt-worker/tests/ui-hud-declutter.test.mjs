import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');

function buttonTag(id) {
  return html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))?.[0] ?? '';
}

test('camp replaces Tĩnh tọa on the quick bar', () => {
  assert.equal(buttonTag('btn-rest'), '');
  assert.match(buttonTag('btn-camp'), /\bbtn-seal\b/);
});

test('the quick bar holds roaming, resting, and seclusion; trade opens from Cơ Nghiệp', () => {
  const bar = html.match(/<div id="city-quickbar"[\s\S]*?<div class="hud-corner-bottom-right"/)?.[0] ?? '';
  for (const id of ['day-split', 'btn-advance-1', 'btn-advance-7']) assert.doesNotMatch(bar, new RegExp(`id="${id}"`));
  for (const id of ['btn-stroll', 'btn-camp', 'btn-quick-seclude']) assert.match(bar, new RegExp(`id="${id}"`));
});

test('index.html serves every versioned asset with a single version', () => {
  const versions = new Set([...html.matchAll(/\?v=(\d+)/g)].map((m) => m[1]));
  assert.equal(versions.size, 1);
});

test('toasts sit at the top of the screen', async () => {
  const css = await readFile(new URL('../public/styles/app.css', import.meta.url), 'utf8');
  const mobile = await readFile(new URL('../public/styles/mobile.css', import.meta.url), 'utf8');
  const desktop = css.match(/\.toast-stack \{[^}]+\}/)?.[0] ?? '';
  const phone = mobile.match(/\.toast-stack \{[^}]+\}/)?.[0] ?? '';
  assert.match(desktop, /\btop:\s*12px/);
  assert.match(desktop, /\bbottom:\s*auto/);
  assert.match(phone, /\btop:\s*calc\(8px \+ var\(--safe-t\)\)/);
  assert.match(phone, /\bbottom:\s*auto/);
});

test('hero card still has stamina and fatigue controls', () => {
  assert.match(html, /id="bar-stamina"/);
  assert.match(html, /id="val-stamina"/);
  assert.match(html, /id="bar-fatigue"/);
  assert.match(html, /id="val-fatigue"/);
  assert.match(html, /id="btn-seclude"/);
  assert.match(html, /id="btn-quick-cult"/);
});

test('the map toolbar has a clearly named button and key that return to the player', async () => {
  assert.match(buttonTag('btn-map-home'), /aria-label="Về vị trí nhân vật"/);
  assert.match(html, /class="map-zoom-row">[\s\S]*?id="btn-map-home"[\s\S]*?id="btn-zoom-reset"[\s\S]*?<\/div>/);
  const app = await readFile(new URL('../public/js/app.js', import.meta.url), 'utf8');
  assert.match(app, /e\.key === 'h'[^}]*mapCanvas\.focusPlayer\(\)/);
});
