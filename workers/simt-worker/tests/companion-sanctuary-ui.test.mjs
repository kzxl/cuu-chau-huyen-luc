import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const component = fs.readFileSync(path.join(root, 'public/js/companion-sanctuary-card.js'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'public/styles/companion-sanctuary.css'), 'utf8');

test('sanctuary component uses DOM APIs without HTML string sinks', () => {
  assert.doesNotMatch(component, /\b(?:innerHTML|outerHTML)\b/);
  assert.match(component, /export\s+function\s+renderCompanionSanctuary\s*\(/);
  assert.match(component, /document\.createElement\(/);
  assert.match(component, /textContent\s*=/);
});

test('sanctuary stylesheet uses theme tokens and accessible motion and focus rules', () => {
  assert.doesNotMatch(styles, /#[\da-f]{3,8}\b/i);
  assert.match(styles, /:focus-visible/);
  assert.match(styles, /prefers-reduced-motion:\s*reduce/);
  assert.match(styles, /min-height:\s*44px/);
  assert.match(styles, /@media\s*\(max-width:[^)]+\)[\s\S]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(styles, /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.doesNotMatch(styles, /#[\da-f]{3,8}\b/i);
});

test('component exports the requested standalone renderer', async () => {
  const module = await import('../public/js/companion-sanctuary-card.js');
  assert.equal(typeof module.renderCompanionSanctuary, 'function');
  assert.deepEqual(Object.keys(module), ['renderCompanionSanctuary']);
});
