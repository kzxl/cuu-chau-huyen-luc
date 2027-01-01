import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { formatSignedPctVi } from '../public/js/modals/breakthrough-modal.js';

const css = await readFile(new URL('../public/styles/breakthrough-modal.css', import.meta.url), 'utf8');
const jsPath = new URL('../public/js/modals/breakthrough-modal.js', import.meta.url);
test('formats signed percentages with Vietnamese decimal comma', () => {
  assert.equal(formatSignedPctVi(5, { signed: false }), '5%');
  assert.equal(formatSignedPctVi(6.91), '+6,91%');
  assert.equal(formatSignedPctVi(-46.81), '-46,81%');
  assert.equal(formatSignedPctVi(0), '0%');
});
test('styles use semantic tokens and accessibility guards', () => {
  for (const token of ['--surface', '--seal', '--ink', '--font-display']) assert.match(css, new RegExp(token));
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(css, /:focus-visible/);
});
test('modal files contain no banned Vietnamese currency words', async () => {
  const js = await readFile(jsPath, 'utf8');
  const banned = /\b(?:linh thạch|nguyên thạch|tiên thạch|đồng vàng)\b/i;
  assert.doesNotMatch(js, banned);
  assert.doesNotMatch(css, banned);
});
