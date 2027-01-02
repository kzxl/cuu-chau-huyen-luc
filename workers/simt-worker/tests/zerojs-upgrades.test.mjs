import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contrastRatio, meetsWcagAA, parseHexColor } from '@kzxl/zerojs/color';
import { uiEvents } from '../public/js/ui-kit.js';
import { makePatchNoise } from '../public/js/map-geography.js';
import { parseRgb } from '../public/js/map-world-layers.js';
import { localizeText } from '../src/core/localize-dto.js';
import { LEGAL_CREDITS } from '../public/js/legal-content.js';
import worker from '../src/worker.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function parseTokenHexMap(css) {
  const map = new Map();
  for (const [, name, value] of css.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-f]{3,8})\s*;/gi)) {
    map.set(name, value);
  }
  return map;
}

test('tokens.css semantic pairs meet WCAG 2.1 AA contrast via @kzxl/zerojs/color', () => {
  const tokens = parseTokenHexMap(read('public/styles/tokens.css'));
  const pairs = [
    ['--ink', '--surface', false],
    ['--ink', '--surface-elevated', false],
    ['--ink', '--surface-sunk', false],
    ['--ink-secondary', '--surface', false],
    ['--ink-secondary', '--surface-elevated', false],
    ['--seal-ink', '--seal', false],
    ['--jade', '--surface', false],
    ['--mystic-gold', '--surface', false],
    ['--amber', '--surface', false],
    ['--gold', '--surface', true],
  ];
  for (const [fgKey, bgKey, largeText] of pairs) {
    const fgHex = tokens.get(fgKey);
    const bgHex = tokens.get(bgKey);
    assert.ok(fgHex && bgHex, `missing hex token pair ${fgKey} / ${bgKey}`);
    const fg = parseHexColor(fgHex);
    const bg = parseHexColor(bgHex);
    const ratio = contrastRatio(fg, bg);
    assert.ok(
      meetsWcagAA(fg, bg, largeText),
      `${fgKey} (${fgHex}) on ${bgKey} (${bgHex}) contrast=${ratio.toFixed(2)} failed WCAG AA (large=${largeText})`
    );
  }
});

test('worker supports ETag 304 on static atlas/scenarios and RateLimit headers on writes', async () => {
  const atlasRes = await worker.fetch(new Request('https://example.test/api/world-atlas', { headers: { 'X-SimT-Locale': 'en' } }), {});
  assert.equal(atlasRes.status, 200);
  const etag = atlasRes.headers.get('ETag');
  assert.ok(etag, 'world-atlas exposes ETag');
  const atlas304 = await worker.fetch(
    new Request('https://example.test/api/world-atlas', { headers: { 'X-SimT-Locale': 'en', 'If-None-Match': etag } }),
    {}
  );
  assert.equal(atlas304.status, 304);

  const scenariosRes = await worker.fetch(new Request('https://example.test/api/scenarios'), {});
  assert.equal(scenariosRes.status, 200);
  assert.ok(scenariosRes.headers.get('ETag'), 'scenarios exposes ETag');

  const writeRes = await worker.fetch(new Request('https://example.test/api/saves/close', { method: 'POST' }), {});
  assert.equal(writeRes.status, 200);
  assert.ok(writeRes.headers.get('X-RateLimit-Limit'), 'write response exposes X-RateLimit-Limit');
  assert.ok(writeRes.headers.get('X-RateLimit-Remaining') !== null, 'write response exposes X-RateLimit-Remaining');
});

test('map noise, color parsing, LRU cache, event bus, and ZeroJs v0.8.0 wiring work cleanly', () => {
  const n1 = makePatchNoise(42);
  const n2 = makePatchNoise(42);
  assert.equal(n1(1.5, 2.7), n2(1.5, 2.7));
  const val = n1(3.2, 4.9);
  assert.ok(val >= 0 && val <= 1, `noise value ${val} within [0, 1]`);

  assert.deepEqual(parseRgb('#fff'), [255, 255, 255]);
  assert.deepEqual(parseRgb('#9a2e25'), [154, 46, 37]);
  assert.equal(parseRgb('#nothex'), null);

  assert.equal(localizeText('Ngày 2 Tháng 5 Năm 184', 'en'), 'Day 2, Month 5, Year 184');
  assert.match(read('src/core/localize-dto.js'), /@kzxl\/zerojs\/collections/);

  const seen = [];
  const off = uiEvents.on('test-ping', (payload) => seen.push(payload));
  uiEvents.emit('test-ping', 'ok');
  off();
  uiEvents.emit('test-ping', 'ignored');
  assert.deepEqual(seen, ['ok']);

  assert.match(read('public/js/screen-renderer.js'), /@kzxl\/zerojs\/search/);
  assert.match(read('public/js/map-engine.js'), /@kzxl\/zerojs\/spatial/);
  assert.match(read('public/js/qi-circuit-panel.js'), /@kzxl\/zerojs\/sync/);
  assert.ok(LEGAL_CREDITS.some((c) => c.name === '@kzxl/zerojs (v0.8.0)'));
});
