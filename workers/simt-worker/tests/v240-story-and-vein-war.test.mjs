import test from 'node:test';
import assert from 'node:assert/strict';
import { LEY_LINES } from '../src/core/world-data.js';
import { STORY_ARCS, getStoryArcsView, previewStoryCommand, executeStoryCommand } from '../src/modules/story-arcs.js';
import { getSectVeinWarView, previewVeinWarCommand, executeVeinWarCommand } from '../src/modules/sect-vein-war.js';

const makeState = () => ({
  meta: { seed: 44 },
  clock: { dayIndex: 3 },
  ledger: { liquid: 0, safe: 0, nextId: 1, entries: [] },
  player: { name: 'Người thử', maxStamina: 6000, stamina: 6000, heartDemonTension: 20, karma: 50, attributes: { war: 1000 }, equippedSkills: ['slash'], skillSeals: {}, sealProgress: {}, workshop: { artifactEssence: 0 } },
  cultivation: { realmTier: 5, daoPath: 'sword', cultivationExp: 0, spiritQi: 20, maxQi: 100 },
});

test('five story arcs expose five chapters and branch consequences', () => {
  assert.equal(STORY_ARCS.length, 5);
  assert.deepEqual(STORY_ARCS.map((arc) => arc.id), ['sword_tomb', 'blood_moon_palace', 'alchemy_schism', 'thunder_sea_secret', 'heavenly_samsara']);
  for (const arc of STORY_ARCS) assert.equal(arc.chapters.length, 5);
  const readState = makeState();
  const beforeView = structuredClone(readState);
  assert.equal(getStoryArcsView(readState).length, 5);
  assert.deepEqual(readState, beforeView);
  const branches = {
    righteous: { cash: 80, exp: 12, tension: 15, karma: 60 },
    demonic: { cash: 120, exp: 20, tension: 32, karma: 40 },
    free: { cash: 95, exp: 15, qi: 4, essence: 2 },
  };
  for (const [branch, expected] of Object.entries(branches)) {
    const state = makeState();
    const command = `story:advance:sword_tomb:${branch}`;
    assert.match(previewStoryCommand(state, command), /Kiếm Trủng Bách Niên/);
    executeStoryCommand(state, command);
    assert.equal(state.ledger.liquid, expected.cash);
    assert.equal(state.cultivation.cultivationExp, expected.exp);
    if ('tension' in expected) assert.equal(state.player.heartDemonTension, expected.tension);
    if ('karma' in expected) assert.equal(state.player.karma, expected.karma);
    if ('qi' in expected) assert.equal(state.cultivation.spiritQi, 24);
    if ('essence' in expected) assert.equal(state.player.workshop.artifactEssence, 2);
  }
  const state = makeState();
  for (let i = 0; i < 5; i++) executeStoryCommand(state, 'story:advance:heavenly_samsara:free');
  assert.equal(getStoryArcsView(state).find((arc) => arc.id === 'heavenly_samsara').completed, true);
  assert.equal(state.cultivation.cultivationExp, 120);
  assert.equal(Object.values(state.player.sealProgress).reduce((n, item) => n + item.copies, 0), 1);
  assert.throws(() => executeStoryCommand(state, 'story:advance:heavenly_samsara:righteous'), /hoàn tất/);
  assert.throws(() => executeStoryCommand(state, 'story:advance:missing:righteous'));
  assert.throws(() => executeStoryCommand(state, 'story:advance:sword_tomb:chaotic'));
});

test('thirteen ley lines deploy, collect once per day, and never draw campaign RNG', () => {
  const state = makeState();
  const initialRng = state.rngState;
  const beforeView = structuredClone(state);
  const view = getSectVeinWarView(state);
  assert.deepEqual(state, beforeView);
  assert.equal(LEY_LINES.length, 13);
  assert.equal(view.totalVeins, 13);
  assert.equal(view.veins.length, 13);
  assert.equal(view.controlledCount, 0);
  const id = view.veins[0].id;
  assert.match(previewVeinWarCommand(state, `vein_war:deploy:${id}`), new RegExp(view.veins[0].nameVi));
  const deploy = executeVeinWarCommand(state, `vein_war:deploy:${id}`);
  assert.ok(deploy.clash);
  assert.equal(deploy.clash.win, true);
  assert.deepEqual(Object.keys(state.sectVeinWar.controlled[id]).sort(), ['capturedDay', 'garrisonPower']);
  const controlled = getSectVeinWarView(state);
  assert.equal(controlled.controlledCount, 1);
  assert.equal(controlled.canCollect, true);
  assert.equal(executeVeinWarCommand(state, 'vein_war:collect').daysAdvanced, 0);
  assert.equal(state.ledger.liquid, controlled.dailyCashYield);
  assert.equal(state.cultivation.spiritQi, Math.min(100, 20 + controlled.dailyQiYield));
  assert.equal(state.sectVeinWar.lastCollectDay, state.clock.dayIndex);
  assert.throws(() => executeVeinWarCommand(state, 'vein_war:collect'), /hôm nay/);
  assert.equal(state.rngState, initialRng);
});

test('module and test text contain no standalone banned currency term', async () => {
  const fs = await import('node:fs/promises');
  for (const file of ['../src/modules/story-arcs.js', '../src/modules/sect-vein-war.js', './v240-story-and-vein-war.test.mjs']) {
    const source = await fs.readFile(new URL(file, import.meta.url), 'utf8');
    const forbiddenToken = ['q', 'u', 'a', 'n'].join('');
    assert.doesNotMatch(source, new RegExp(`(^|[^\\p{L}\\p{N}_])${forbiddenToken}([^\\p{L}\\p{N}_]|$)`, 'iu'));
  }
});
