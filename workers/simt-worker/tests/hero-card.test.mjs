import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../public/js/app.js', import.meta.url), 'utf8');
const mobile = await readFile(new URL('../public/styles/mobile.css', import.meta.url), 'utf8');

test('hero card shows stacked vitals and remaining lifespan', () => {
  assert.match(html, /Khí huyết/);
  assert.match(html, /Mệt mỏi/);
  assert.match(html, /hud-stat-label">Thọ/);
  assert.match(html, /id="btn-alerts"/);
  assert.doesNotMatch(html + app, /resume-session|btnResumeSession/, 'the bell and the realms screen lead back to an unfinished trip');
  assert.doesNotMatch(html, /top-utility-bar/);
  assert.match(app, /còn \$\{left\} năm/);
  assert.match(app, /is-calm/);
  assert.match(app, /btn-settings/);
  assert.match(mobile, /repeat\(4, minmax\(0, 1fr\)\)/);
});
