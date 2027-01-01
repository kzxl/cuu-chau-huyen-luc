import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { createCampaignState, ensureCultivationState, getPlayerHp, setPlayerHp } from '../src/core/state.js';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../public/js/app.js', import.meta.url), 'utf8');

test('day controls expose quick seclusion without split advance buttons', () => {
  for (const id of ['day-split', 'btn-advance-1', 'btn-advance-7']) assert.doesNotMatch(html, new RegExp(`id=["']${id}["']`));
  assert.match(html, /id=["']btn-quick-seclude["']/);
  assert.match(app, /const presets = \[\[30,/);
  assert.match(app, /\[90,/);
  assert.match(app, /\[360,/);
  assert.match(app, /\[1800,/);
  assert.match(app, /\[3600,/);
});

test('new and legacy player vitals initialize and mirror compatibly', () => {
  const fresh = createCampaignState({ campaignId: 'hp-new', name: 'Test', scenarioCode: '184', seed: 1 });
  assert.equal(fresh.player.hp, 120);
  assert.equal(fresh.player.maxHp, 120);
  const legacy = { player: { stamina: 73, maxStamina: 91 }, cultivation: {} };
  ensureCultivationState(legacy);
  assert.equal(legacy.player.hp, 73);
  assert.equal(legacy.player.maxHp, 91);
  assert.equal(getPlayerHp(legacy), 73);
  setPlayerHp(legacy, 44, 105);
  assert.deepEqual([legacy.player.hp, legacy.player.maxHp, legacy.player.stamina, legacy.player.maxStamina], [44, 105, 44, 105]);
});

test('HUD includes independent HP and lifespan breakthrough pressure', () => {
  const engine = SimEngine.createNew({ campaignId: 'hp-hud', name: 'Test', scenarioCode: '184', seed: 2 });
  engine.state.player.hp = 64;
  engine.state.player.maxHp = 140;
  engine.state.cultivation.ageYears = engine.state.cultivation.ageYears + 100;
  const hud = engine.getHudState();
  assert.equal(hud.hp, 64);
  assert.equal(hud.maxHp, 140);
  assert.ok(hud.lifespan.pressure);
  assert.ok(hud.lifespan.yearsToBreakthrough);
  assert.equal(hud.lifespan.yearsToBreakthrough.atRisk, true);
});
