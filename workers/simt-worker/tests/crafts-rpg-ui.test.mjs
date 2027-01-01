import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../public/', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('trade.crafts wires the dedicated RPG header and recipe sections', async () => {
  const source = await read('js/screen-renderer.js');
  assert.match(source, /import \{ renderCraftsRpgHeader, renderCraftsRpgSection \} from '\.\/crafts-rpg-panel\.js'/);
  assert.match(source, /screen\.screenId === 'trade\.crafts'/);
  assert.match(source, /recommendationCollapsible/);
  assert.match(source, /renderCraftsRpgHeader\(/);
  assert.match(source, /renderCraftsRpgSection\(/);
  assert.match(source, /workshop:\(upgrade\|craft\|study\)\|alchemy:\(brew\|study\)/);
});

test('Bách Nghệ cards use safe DOM, quiet unavailable actions and station action rows', async () => {
  const source = await read('js/crafts-rpg-panel.js');
  assert.doesNotMatch(source, /innerHTML/);
  assert.match(source, /crafts-guide/);
  assert.match(source, /craftable \? 'btn-seal' : 'cr-secondary'/);
  assert.match(source, /cr-station-actions/);
  assert.match(source, /createCraftStationGlyph/);
  assert.match(source, /cr-reagent/);
  assert.match(source, /cr-source-hint/);
  assert.match(source, /actionCommands/);
  assert.match(source, /renderCraftsRpgSection/);
  const renderer = await read('js/screen-renderer.js');
  assert.match(renderer, /renderWeaponChronicleCard/);
});

test('RPG workshop styles use token colors and accessible mobile targets', async () => {
  const [app, mobile] = await Promise.all([read('styles/app.css'), read('styles/mobile.css')]);
  assert.doesNotMatch(app, /#[\da-f]{3,8}\b/i);
  assert.doesNotMatch(mobile, /#[\da-f]{3,8}\b/i);
  assert.match(app, /:focus-visible/);
  assert.match(app, /prefers-reduced-motion/);
  assert.match(mobile, /min-height:\s*44px/);
});
