import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => readFile(path.resolve(here, p), 'utf8');

test('dao renderer wires the qi circuit panel only in dao-phap layout', async () => {
  const source = await read('../public/js/screen-renderer.js');
  assert.match(source, /import\s*\{\s*renderQiCircuitPanel\s*\}\s*from\s*['"]\.\/qi-circuit-panel\.js['"]/);
  assert.match(source, /screen\.layout\s*===\s*['"]dao-phap['"][\s\S]*?renderQiCircuitPanel\(screen\.qiCircuit,\s*screen\.skills/);
  assert.match(source, /this\.renderDaoSkills\(screen\.skills\),\s*this\.renderDaoMethods\(screen\.methods\)/);
});

test('panel uses el and exposes every qi circuit command verb and v2 teasers', async () => {
  const source = await read('../public/js/qi-circuit-panel.js');
  assert.match(source, /import\s*\{\s*el\s*\}\s*from\s*['"]\.\/dom-utils\.js['"]/);
  for (const verb of ['place', 'remove', 'swap', 'keystone', 'heal_scar', 'origin']) assert.ok(source.includes(`qi_circuit:${verb}:`), `missing ${verb}`);
  assert.match(source, /v2Teasers/);
  assert.match(source, /qi-meridian-graph\.js/);
  assert.match(source, /setAttribute\(\s*['"]role['"]\s*,\s*['"]radiogroup['"]\s*\)/);
  assert.match(source, /aria-pressed/);
  assert.doesNotMatch(source, /innerHTML|⇄/);
  assert.match(source, /Đại Chu Thiên/);
  assert.match(source, /qi-resonance-line/);
  const graphSource = await read('../public/js/qi-meridian-graph.js');
  assert.match(graphSource, /qi-temper-badge/);
  assert.doesNotMatch(source, /#[\da-f]{3,8}\b/i);
});

test('qi circuit styles include focus, reduced motion, and mobile tap target contract', async () => {
  const app = await read('../public/styles/app.css');
  const mobile = await read('../public/styles/mobile.css');
  assert.match(app, /:focus-visible/);
  assert.match(app, /prefers-reduced-motion/);
  assert.match(mobile, /:focus-visible/);
  assert.match(mobile, /prefers-reduced-motion/);
  assert.match(mobile, /min-height:\s*44px/);
  assert.doesNotMatch(app + mobile, /#[\da-f]{3,8}\b/i);
});
