import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  DRAWER_SEARCH_ROW_LIMIT,
  ScreenRenderer,
  commandsForChip,
  shouldHideDrawerSearch,
  visibleMetrics
} from '../public/js/screen-renderer.js';

const rendererSrc = await readFile(new URL('../public/js/screen-renderer.js', import.meta.url), 'utf8');

test('visibleMetrics keeps the first two boxes unless metricsCompact is false', () => {
  const metrics = [
    { label: 'A', value: '1' },
    { label: 'B', value: '2' },
    { label: 'C', value: '3' },
    { label: 'D', value: '4' }
  ];
  assert.deepEqual(visibleMetrics({ metrics }).map((m) => m.label), ['A', 'B']);
  assert.deepEqual(visibleMetrics({ metrics, metricsCompact: true }).map((m) => m.label), ['A', 'B']);
  assert.deepEqual(visibleMetrics({ metrics, metricsCompact: false }).map((m) => m.label), ['A', 'B', 'C', 'D']);
  assert.deepEqual(visibleMetrics({ metrics: metrics.slice(0, 1) }).map((m) => m.label), ['A']);
  assert.deepEqual(visibleMetrics({}), []);
});

test('commandsForChip keeps untagged commands and hides tagged ones on other chips', () => {
  const commands = [
    { id: 'seclude', tags: ['tu'] },
    { id: 'train', tags: ['destiny'] },
    { id: 'plain' },
  ];
  assert.deepEqual(commandsForChip(commands, 'tu').map((c) => c.id), ['seclude', 'plain']);
  assert.deepEqual(commandsForChip(commands, 'destiny').map((c) => c.id), ['train', 'plain']);
  assert.deepEqual(commandsForChip(commands, 'all').map((c) => c.id), ['seclude', 'train', 'plain']);
});

test('shouldHideDrawerSearch hides short unfiltered lists and keeps an active query', () => {
  assert.equal(DRAWER_SEARCH_ROW_LIMIT, 8);
  assert.equal(shouldHideDrawerSearch(0), true);
  assert.equal(shouldHideDrawerSearch(7), true);
  assert.equal(shouldHideDrawerSearch(8), false);
  assert.equal(shouldHideDrawerSearch(3, 'linh'), false);
  assert.equal(shouldHideDrawerSearch(3, '   '), true);
});

test('screen-renderer source compact metrics, search hide, qty, and trade side folding exist', () => {
  assert.match(rendererSrc, /export function visibleMetrics/);
  assert.match(rendererSrc, /metricsCompact === false/);
  assert.match(rendererSrc, /metrics\.slice\(0,\s*2\)/);
  assert.match(rendererSrc, /getElementById\('drawer-search'\)/);
  assert.match(rendererSrc, /\.drawer-toolbar/);
  assert.match(rendererSrc, /\.toolbar-left/);
  assert.match(rendererSrc, /shouldHideDrawerSearch/);
  assert.match(rendererSrc, /syncDrawerSearchChrome/);
  assert.doesNotMatch(rendererSrc, /QTY_PRESETS/);
  assert.match(rendererSrc, /placeTradeSideSections/);
  assert.match(rendererSrc, /layout === 'dao-than'/);
  assert.match(rendererSrc, /renderCharacterSheet/);
  assert.match(rendererSrc, /trade-side-more/);
  assert.match(rendererSrc, /extraQty/);
});

function fakeClassList() {
  const set = new Set();
  return {
    add: (...names) => names.forEach((name) => set.add(name)),
    remove: (...names) => names.forEach((name) => set.delete(name)),
    contains: (name) => set.has(name),
    toggle: (name, force) => {
      const on = force === undefined ? !set.has(name) : Boolean(force);
      if (on) set.add(name);
      else set.delete(name);
      return on;
    }
  };
}

test('drawer search and toolbar hide from screen-renderer when a short list has no query', () => {
  const search = { classList: fakeClassList(), hidden: false, closest: () => toolbar };
  const toolbarLeft = { classList: fakeClassList() };
  const toolbar = {
    classList: fakeClassList(),
    hidden: false,
    querySelector: (sel) => (sel === '.toolbar-left' ? toolbarLeft : null)
  };
  search.closest = (sel) => (sel === '.drawer-toolbar' ? toolbar : null);

  const previous = globalThis.document;
  globalThis.document = {
    getElementById: (id) => (id === 'drawer-search' ? search : null),
    querySelector: (sel) => (sel === '.drawer-toolbar' ? toolbar : sel === '.toolbar-left' ? toolbarLeft : null)
  };

  try {
    const renderer = new ScreenRenderer({
      bodyEl: {},
      appraisalEl: { classList: fakeClassList() },
      filterChipsEl: { classList: fakeClassList(), childElementCount: 0 }
    });
    renderer.query = '';
    renderer.syncDrawerSearchChrome(4);
    assert.equal(search.hidden, true);
    assert.equal(search.classList.contains('hidden'), true);
    assert.equal(toolbar.hidden, true);
    assert.equal(toolbar.classList.contains('hidden'), true);

    renderer.syncDrawerSearchChrome(12);
    assert.equal(search.hidden, false);
    assert.equal(toolbar.hidden, false);

    renderer.query = 'ngoc';
    renderer.syncDrawerSearchChrome(2);
    assert.equal(search.hidden, false);
    assert.equal(toolbar.hidden, false);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});
