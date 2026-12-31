import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { SimEngine } from '../src/modules/engine.js';
import * as socialCourt from '../src/modules/character/social-court.js';

const FACADE_URL = new URL('../src/modules/character/social-court.js', import.meta.url);
const SOCIAL_DIR = new URL('../src/modules/social/', import.meta.url);
const SUBMODULES = ['npc-directory.js', 'founded-sect.js', 'npc-favor.js', 'sect-office.js'];

const FACADE_EXPORTS = [
  'alignSect', 'callNpcFavor', 'chatWith', 'contributeToSect', 'enlistDisciple', 'favorOf',
  'foundSect', 'foundedSectChoices', 'giftHero', 'grantNpcFavor', 'learnSkill', 'promoteOffice',
  'recruitHero', 'renderCourtScreen', 'renderNpcDirectoryScreen', 'renderSocialNetworkScreen',
  'sectUpkeepCost', 'sendDiscipleHunting', 'sendDiscipleToGate', 'serveSect', 'teachDisciple',
  'tickSectDisciples', 'tickSectDuties', 'tickSectUpkeep', 'upgradeSect', 'withdrawFromSect',
];

const newGame = (id) => SimEngine.createNew({ campaignId: id, name: 'Thử', scenarioCode: '184', seed: 7 });

function localImports(source) {
  return [...source.matchAll(/^\s*(?:import|export)\s[^;]*?from\s*'(\.[^']+)'/gms)].map((m) => m[1]);
}

function assertCleanScreen(screen, screenId) {
  assert.ok(screen, `${screenId} returned nothing`);
  assert.equal(screen.screenId, screenId);
  assert.ok(Array.isArray(screen.sections) && screen.sections.length > 0, `${screenId} has no sections`);
  const dump = JSON.stringify(screen);
  assert.doesNotMatch(dump, /\bNaN\b|\bundefined\b|\[object Object\]/, `${screenId} leaked a broken value`);
  assert.doesNotMatch(dump, /\d[\d.,]*\s*quan\b/i, `${screenId} uses the legacy currency word`);
}

test('social-court.js is a thin facade under 150 lines', () => {
  const lines = readFileSync(FACADE_URL, 'utf8').split('\n').length;
  assert.ok(lines < 150, `social-court.js has ${lines} lines`);
  const body = readFileSync(FACADE_URL, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(body, /\bfunction\b|\bconst\b|\blet\b/, 'facade must only re-export');
});

test('all four social submodules exist', () => {
  for (const name of SUBMODULES) {
    assert.ok(existsSync(new URL(name, SOCIAL_DIR)), `missing src/modules/social/${name}`);
  }
});

test('facade keeps every previous export', () => {
  for (const name of FACADE_EXPORTS) {
    assert.equal(typeof socialCourt[name], 'function', `social-court.js lost export ${name}`);
  }
  assert.deepEqual(Object.keys(socialCourt).sort(), [...FACADE_EXPORTS].sort());
});

test('social submodules never import the facade or each other in a cycle', () => {
  const graph = new Map();
  for (const name of SUBMODULES) {
    const source = readFileSync(new URL(name, SOCIAL_DIR), 'utf8');
    const deps = localImports(source);
    assert.ok(!deps.some((dep) => dep.includes('social-court')), `${name} imports the facade`);
    graph.set(name, deps.filter((dep) => dep.startsWith('./')).map((dep) => dep.slice(2)));
  }
  const visiting = new Set();
  const done = new Set();
  const visit = (node, trail) => {
    if (done.has(node)) return;
    assert.ok(!visiting.has(node), `circular import: ${[...trail, node].join(' -> ')}`);
    visiting.add(node);
    for (const dep of graph.get(node) ?? []) visit(dep, [...trail, node]);
    visiting.delete(node);
    done.add(node);
  };
  for (const name of SUBMODULES) visit(name, []);
});

test('social and court screens render cleanly through SimEngine', () => {
  const engine = newGame('god_split_social');
  for (const screenId of ['npc.directory', 'social.network', 'politics.court']) {
    assertCleanScreen(engine.getScreen(screenId), screenId);
  }
});

test('court screen renders cleanly after founding a personal sect', () => {
  const engine = newGame('god_split_court');
  engine.state.cultivation.realmTier = 3;
  engine.state.player.fame = 450;
  engine.state.ledger.liquid = 5000;
  const ready = engine.getScreen('politics.court');
  assertCleanScreen(ready, 'politics.court');
  assert.ok(ready.founding, 'founding view should be offered when requirements are met');
  const cityId = engine.state.player.currentCityId;
  const result = engine.executeCommand('politics.court', `found:${cityId}:Thanh Vân Tông`);
  assert.equal(result.ok, true, result.message);
  const court = engine.getScreen('politics.court');
  assertCleanScreen(court, 'politics.court');
  assert.ok(court.sections.some((sec) => sec.heading === 'Sơn môn'));
});
