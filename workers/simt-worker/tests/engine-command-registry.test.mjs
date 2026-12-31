import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  COMMAND_ROUTES,
  ENGINE_COMMAND_HANDLERS,
  ENGINE_COMMAND_REGISTRY,
  createCommandRegistry,
  dispatchRegisteredExecute,
  dispatchRegisteredPreview,
  resolveCommandRoute,
} from '../src/modules/engine/command-registry.js';
import * as engineModule from '../src/modules/engine.js';
import { SimEngine } from '../src/modules/engine.js';

test('registered verbs resolve exactly and preserve declared precedence', () => {
  const routes = createCommandRegistry({ first: {}, second: {} });
  assert.equal(resolveCommandRoute(routes, 'tactics:act').preview, undefined);
  assert.equal(resolveCommandRoute(COMMAND_ROUTES, 'socket:put').handler, 'socket');
  assert.equal(resolveCommandRoute(COMMAND_ROUTES, 'socket_extra:put'), null);
  assert.equal(resolveCommandRoute(COMMAND_ROUTES, 'smuggle_bribe:go').handler, 'smuggle');
  assert.equal(resolveCommandRoute(COMMAND_ROUTES, 'craft_req:accept:x').handler, 'craft_request');
  assert.equal(COMMAND_ROUTES[0].verbs[0], 'craft_req');
  assert.equal(COMMAND_ROUTES[1].verbs[0], 'tactics');
});

test('registered preview and execute use the same first matching route', () => {
  const calls = [];
  const routes = createCommandRegistry({ tactics: {
    preview: (id) => { calls.push(['preview', id]); return 'preview'; },
    execute: (id) => { calls.push(['execute', id]); return 'execute'; },
  } });
  assert.equal(dispatchRegisteredPreview(routes, 'tactics:act'), 'preview');
  assert.equal(dispatchRegisteredExecute(routes, 'tactics:act'), 'execute');
  assert.deepEqual(calls, [['preview', 'tactics:act'], ['execute', 'tactics:act']]);
});

test('every route is wired to an engine handler with an executor, verbs never overlap', () => {
  const seen = new Set();
  for (const route of COMMAND_ROUTES) {
    assert.equal(typeof ENGINE_COMMAND_HANDLERS[route.handler]?.execute, 'function', route.handler);
    for (const verb of route.verbs) {
      assert.ok(!seen.has(verb), `duplicate verb ${verb}`);
      seen.add(verb);
    }
  }
  assert.equal(ENGINE_COMMAND_REGISTRY.length, COMMAND_ROUTES.length);
  // Screen-scoped verbs keep falling through to their screen preview.
  for (const handler of ['place', 'haggle', 'espionage']) assert.equal(ENGINE_COMMAND_HANDLERS[handler].preview, undefined);
});

test('engine routes preview and execute through the wired registry', async () => {
  const engine = SimEngine.createNew({ campaignId: 'registry_wiring', scenarioCode: '184', seed: 5 });
  assert.equal(engine.previewCommand('trade.crafts', 'gate:enter:x'), ENGINE_COMMAND_HANDLERS.gate.preview());
  assert.equal(engine.previewCommand('city.hub', 'auction:bid'), ENGINE_COMMAND_HANDLERS.auction.preview());
  const failed = engine.executeCommand('trade.crafts', 'craft_req:accept:missing');
  assert.equal(failed.ok, false);
  assert.equal(failed.errorCode, 'craft_request.invalid');

  const src = await readFile(new URL('../src/modules/engine.js', import.meta.url), 'utf8');
  assert.match(src, /ENGINE_COMMAND_REGISTRY/);
  assert.doesNotMatch(src, /if \(verb === 'tactics'\)/);
  assert.ok(src.split('\n').length < 900, 'engine.js stays below 900 lines');
  const lines = src.split('\n');
  const lastImport = lines.findLastIndex((line) => /^import\s/.test(line));
  const firstCode = lines.findIndex((line) => /^(function|const|class|export (function|class|const))\s/.test(line));
  assert.ok(lastImport < firstCode, 'imports are grouped at the top');
});

test('engine retains its public exports', () => {
  assert.equal(typeof SimEngine, 'function');
  assert.equal(typeof engineModule.getScenariosDto, 'function');
  assert.equal(typeof engineModule.getStaticWorldAtlas, 'function');
});
