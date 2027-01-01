import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const jsDir = new URL('../public/js/', import.meta.url);
const MODAL_FILES = [
  'modals/place-npc-modals.js',
  'modals/stroll-event-modals.js',
  'modals/reincarnation-modals.js',
  'modals/utility-modals.js',
];
const ALL_FILES = ['app-modals.js', ...MODAL_FILES];
const PUBLIC_KEYS = [
  'showCompletedSessionModal',
  'showInteractiveModal',
  'showStrollModal',
  'showNpcChatModal',
  'showPlaceModal',
  'showHaggleModal',
  'showNoticeModal',
  'showJobsModal',
  'showCityFindsModal',
  'showPersonModal',
  'showSettingsModal',
  'showLegalModal',
  'showAlertsModal',
  'showLifeSummaryModal',
  'showReincarnationModal',
  'showPastLivesModal',
];

const read = (name) => readFile(new URL(name, jsDir), 'utf8');

test('app-modals.js stays a thin assembler under 180 lines', async () => {
  const src = await read('app-modals.js');
  const lines = src.split(/\r?\n/).length;
  assert.ok(lines < 180, `app-modals.js has ${lines} lines`);
  assert.match(src, /export function createAppModals\(ctx\)/);
  assert.match(src, /export \{ downloadJsonFile, downloadBinaryFile \} from '\.\/modals\/utility-modals\.js';/);
  assert.match(src, /const modals = \{\};/);
  for (const factory of ['createPlaceNpcModals', 'createStrollEventModals', 'createReincarnationModals', 'createUtilityModals']) {
    assert.match(src, new RegExp(`${factory}\\(shared\\)`), factory);
  }
});

test('all four modal modules exist and export their factory', async () => {
  const factories = {
    'modals/place-npc-modals.js': 'createPlaceNpcModals',
    'modals/stroll-event-modals.js': 'createStrollEventModals',
    'modals/reincarnation-modals.js': 'createReincarnationModals',
    'modals/utility-modals.js': 'createUtilityModals',
  };
  for (const [file, factory] of Object.entries(factories)) {
    await access(new URL(file, jsDir));
    const src = await read(file);
    assert.match(src, new RegExp(`export function ${factory}\\(shared\\)`), file);
  }
});

test('modal modules are browser-pure and keep the new currency wording', async () => {
  for (const file of ALL_FILES) {
    const src = await read(file);
    assert.doesNotMatch(src, /from ['"]node:/, `${file} imports a node: builtin`);
    assert.doesNotMatch(src, /import\(['"]node:/, `${file} imports a node: builtin`);
    // "quan trọng" (important) and "quan hệ" (relationship) are ordinary Vietnamese, not the retired currency word.
    assert.doesNotMatch(src, /\bquan\b(?!\s+(?:trọng|hệ))/iu, `${file} uses the old currency word`);
  }
});

test('every modal file passes node --check', () => {
  for (const file of ALL_FILES) {
    const res = spawnSync(process.execPath, ['--check', fileURLToPath(new URL(file, jsDir))], { encoding: 'utf8' });
    assert.equal(res.status, 0, `${file}: ${res.stderr}`);
  }
});

test('createAppModals returns exactly the same method keys as before the split', async () => {
  const mod = await import(new URL('app-modals.js', jsDir).href);
  assert.equal(typeof mod.createAppModals, 'function');
  assert.equal(typeof mod.downloadJsonFile, 'function');
  assert.equal(typeof mod.downloadBinaryFile, 'function');

  let mapReads = 0;
  const ctx = {
    state: { settings: {} },
    dom: {},
    get mapCanvas() { mapReads += 1; return null; },
    get screenRenderer() { return null; },
  };
  const modals = mod.createAppModals(ctx);
  assert.deepEqual(Object.keys(modals).sort(), [...PUBLIC_KEYS].sort());
  for (const key of PUBLIC_KEYS) assert.equal(typeof modals[key], 'function', key);
  assert.equal(mapReads, 0, 'lazy ctx getters must not be read while assembling');
});
