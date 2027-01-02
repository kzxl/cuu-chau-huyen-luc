import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { GAME_VERSION, GAME_RELEASE_DATE, GAME_VERSION_LABEL, CHANGELOG_ENTRIES } from '../public/js/changelog-content.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('package version matches the browser changelog source', async () => {
  assert.equal(JSON.parse(await read('package.json')).version, GAME_VERSION);
  assert.equal(GAME_VERSION, '2.4.0');
  assert.equal(GAME_RELEASE_DATE, '2027-01-02');
  assert.equal(GAME_VERSION_LABEL, 'v2.4.0');
});

test('English changelog documents all supported releases', async () => {
  const text = await read('CHANGELOG.md');
  for (const version of ['2.4.0', '2.3.0', '2.2.0', '2.1.0', '2.0.0', '1.9.1', '1.9.0', '1.8.1', '1.8.0', '1.7.0', '1.6.0', '1.5.2', '1.5.1', '1.5.0', '1.4.0', '1.3.0', '1.2.0', '1.1.0', '1.0.0', '0.5.0']) assert.match(text, new RegExp(version.replaceAll('.', '\\.')));
});

test('browser changelog entries are newest-first and use permitted language', () => {
  assert.deepEqual(CHANGELOG_ENTRIES.map(({ version }) => version), ['2.4.0', '2.3.0', '2.2.0', '2.1.0', '2.0.0', '1.9.1', '1.9.0', '1.8.1', '1.8.0', '1.7.0', '1.6.0', '1.5.2', '1.5.1', '1.5.0', '1.4.0', '1.3.0', '1.2.0', '1.1.0', '1.0.0', '0.5.0']);
  const content = JSON.stringify(CHANGELOG_ENTRIES).toLocaleLowerCase('vi');
  assert.doesNotMatch(content, /đồng vàng/);
  assert.doesNotMatch(content, /(?<!bế\s)\bquan\b(?!\s+(?:trọng|hệ))/iu);
  for (const entry of CHANGELOG_ENTRIES) assert.ok(entry.version && entry.date && entry.titleVi && entry.summaryVi && entry.categories);
});

test('UI references and browser modules remain browser-pure', async () => {
  const html = await read('public/index.html');
  assert.match(html, /btn-version-badge/);
  assert.match(html, /changelog-modal\.css/);
  for (const file of ['public/js/changelog-content.js', 'public/js/modals/changelog-modal.js']) {
    assert.doesNotMatch(await read(file), /node:/);
  }
});

test('app-modals.js remains untouched by the changelog feature', async () => {
  assert.doesNotMatch(await read('public/js/app-modals.js'), /changelog/);
});
