import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  LEGAL_CREDITS,
  LEGAL_LICENSE_NOTES,
  LEGAL_META,
  LEGAL_ORIGINAL_ASSETS,
  LEGAL_TABS,
} from '../public/js/legal-content.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('LEGAL_META provides complete Vietnamese header and footer strings', () => {
  for (const key of ['titleVi', 'subtitleVi', 'footerNoteVi', 'ossFooterNoteVi', 'ackLabelVi']) {
    assert.equal(typeof LEGAL_META[key], 'string', `LEGAL_META.${key} should be a string`);
    assert.ok(LEGAL_META[key].trim().length > 0, `LEGAL_META.${key} should be non-empty`);
  }
});

test('LEGAL_TABS defines terms, privacy, and oss tabs with complete content', () => {
  assert.deepEqual(
    LEGAL_TABS.map((t) => t.id),
    ['terms', 'privacy', 'oss'],
  );

  for (const tab of LEGAL_TABS.filter((t) => t.id === 'terms' || t.id === 'privacy')) {
    assert.equal(tab.kind, 'clauses');
    assert.equal(typeof tab.labelVi, 'string');
    assert.ok(tab.labelVi.trim().length > 0);
    assert.ok(Array.isArray(tab.items) && tab.items.length >= 5, `${tab.id} should have >= 5 clauses`);

    tab.items.forEach((item, idx) => {
      assert.equal(item.number, idx + 1, `${tab.id} clause numbering should be sequential`);
      assert.ok(typeof item.headingVi === 'string' && item.headingVi.trim().length > 0);
      assert.ok(typeof item.bodyVi === 'string' && item.bodyVi.trim().length > 20);
    });
  }

  const ossTab = LEGAL_TABS.find((t) => t.id === 'oss');
  assert.equal(ossTab.kind, 'credits');
  assert.equal(ossTab.labelVi, 'Mã nguồn mở');
  assert.equal(ossTab.items, LEGAL_CREDITS);
});

test('LEGAL_CREDITS covers all self-hosted fonts, core library, and icon reference with valid licenses', () => {
  const byName = new Map(LEGAL_CREDITS.map((c) => [c.name, c]));

  for (const fontName of ['Noto Serif', 'Be Vietnam Pro', 'Ma Shan Zheng']) {
    const entry = byName.get(fontName);
    assert.ok(entry, `Expected font credit for ${fontName}`);
    assert.equal(entry.license, 'SIL OFL 1.1');
    assert.equal(entry.category, 'font');
  }

  const zeroJs = LEGAL_CREDITS.find((c) => c.id === 'zerojs');
  assert.ok(zeroJs, 'Expected @kzxl/zerojs credit');
  assert.equal(zeroJs.license, 'MIT');

  const icons = LEGAL_CREDITS.find((c) => c.id === 'feather-lucide');
  assert.ok(icons, 'Expected Feather Icons / Lucide credit');
  assert.match(icons.license, /MIT|ISC/);

  for (const entry of LEGAL_CREDITS) {
    assert.match(entry.url, /^https:\/\//, `Credit ${entry.id} must use an https:// URL`);
    assert.ok(typeof entry.author === 'string' && entry.author.trim().length > 0);
    assert.ok(typeof entry.license === 'string' && entry.license.trim().length > 0);
    assert.ok(typeof entry.roleVi === 'string' && entry.roleVi.trim().length > 0);
  }

  assert.ok(LEGAL_ORIGINAL_ASSETS.length >= 2);
  assert.ok(LEGAL_LICENSE_NOTES.length >= 3);
});

test('legal content contains zero standalone legacy currency word "quan"', () => {
  const allTexts = [
    ...Object.values(LEGAL_META),
    ...LEGAL_TABS.flatMap((t) => [t.labelVi, t.footerNoteVi || '']),
    ...LEGAL_TABS
      .filter((t) => t.kind === 'clauses')
      .flatMap((t) => t.items.flatMap((item) => [item.headingVi, item.bodyVi])),
    ...LEGAL_CREDITS.flatMap((c) => [c.name, c.author, c.license, c.roleVi]),
    ...LEGAL_ORIGINAL_ASSETS.flatMap((a) => [a.labelVi, a.detailVi]),
    ...LEGAL_LICENSE_NOTES.flatMap((n) => [n.license, n.summaryVi]),
  ];

  for (const text of allTexts) {
    assert.doesNotMatch(text, /\bquan\b/iu, `Unexpected standalone "quan" in: ${text}`);
  }
});

test('app-modals.js, app.js, index.html, and sync-assets.mjs wire legal modal and OSS tab cleanly', () => {
  const modalsSrc = [
    fs.readFileSync(path.join(rootDir, 'public/js/app-modals.js'), 'utf8'),
    fs.readFileSync(path.join(rootDir, 'public/js/modals/utility-modals.js'), 'utf8'),
  ].join('\n');
  const appSrc = fs.readFileSync(path.join(rootDir, 'public/js/app.js'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(rootDir, 'public/index.html'), 'utf8');
  const syncSrc = fs.readFileSync(path.join(rootDir, 'scripts/sync-assets.mjs'), 'utf8');

  assert.match(modalsSrc, /from '\.\.?\/legal-content\.js'/);
  assert.match(modalsSrc, /function showLegalModal\(/);
  assert.match(modalsSrc, /btn-legal-terms/);
  assert.match(modalsSrc, /btn-legal-privacy/);
  assert.match(modalsSrc, /btn-legal-oss/);
  assert.match(modalsSrc, /btn-legal-ack/);
  assert.match(modalsSrc, /showLegalModal\('terms'/);
  assert.match(modalsSrc, /showLegalModal\('privacy'/);
  assert.match(modalsSrc, /showLegalModal\('oss'/);
  assert.match(modalsSrc, /rel = 'noopener noreferrer'/);
  assert.match(appSrc, /classList\.remove\([^)]*'is-legal'/);
  assert.match(htmlSrc, /"\.\/js\/legal-content\.js": "\.\/js\/legal-content\.js\?v=\d+"/);
  assert.match(syncSrc, /'js\/legal-content\.js'/);
});

test('app.css defines semantic-token legal and OSS credit styles without hardcoded hex colors', () => {
  const cssSrc = fs.readFileSync(path.join(rootDir, 'public/styles/app.css'), 'utf8');
  const start = cssSrc.indexOf('.settings-legal-row');
  assert.ok(start !== -1, 'Expected .settings-legal-row in app.css');
  const end = cssSrc.indexOf('html[data-font="lg"]', start);
  assert.ok(end > start, 'Expected end marker after legal styles in app.css');

  const block = cssSrc.slice(start, end);
  for (const selector of [
    '.modal-card.is-legal',
    '.legal-tabs',
    '.legal-tab.is-active',
    '.legal-clause',
    '.legal-credits-list',
    '.legal-credit-link',
    '.legal-original-box',
    '.legal-license-details',
    '.legal-footer',
  ]) {
    assert.ok(block.includes(selector), `Expected ${selector} in legal CSS block`);
  }

  assert.doesNotMatch(block, /#[0-9a-fA-F]{3,8}\b/, 'Legal CSS block must use tokens, not hex colors');
});
