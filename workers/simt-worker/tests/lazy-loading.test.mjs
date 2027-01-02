import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createLocalApi } from '../public/js/local-store.js';
import { SimEngine, getScenariosDto } from '../src/modules/engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '..', 'public');
const vendorDir = path.join(publicDir, 'engine', 'vendor', 'zerojs');

async function collectJavaScriptFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectJavaScriptFiles(entryPath));
    else if (entry.isFile() && entry.name.endsWith('.js')) files.push(entryPath);
  }
  return files;
}

test('index importmap covers every public JavaScript module with cache version 95', async () => {
  const html = await readFile(path.join(publicDir, 'index.html'), 'utf8');
  const importMapText = html.match(/<script type="importmap">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(importMapText, 'index.html must contain an importmap');
  const imports = JSON.parse(importMapText).imports;
  const files = await collectJavaScriptFiles(path.join(publicDir, 'js'));

  for (const file of files) {
    const modulePath = `./js/${path.relative(path.join(publicDir, 'js'), file).split(path.sep).join('/')}`;
    assert.equal(imports[modulePath], `${modulePath}?v=95`, `${modulePath} must be mapped with cache version 95`);
  }
});

test('Vendored browser ZeroJs lazy.js resolves rewritten relative imports cleanly', async () => {
  const url = new URL(`file://${path.join(vendorDir, 'lazy.js').replace(/\\/g, '/')}`).href;
  const mod = await import(url);
  assert.equal(typeof mod.createLazy, 'function');
  assert.equal(typeof mod.createLazyRegistry, 'function');
  assert.equal(typeof mod.createIdlePrefetcher, 'function');
  assert.equal(typeof mod.createResourceLoader, 'function');
  assert.equal(typeof mod.computeVirtualWindow, 'function');

  let calls = 0;
  const cell = mod.createLazy(async () => {
    calls += 1;
    return { ready: true };
  });
  const [a, b] = await Promise.all([cell.get(), cell.get()]);
  assert.equal(a, b);
  assert.equal(calls, 1);
  assert.equal(cell.isLoaded(), true);
});

test('createLocalApi with lazy loadEngine skips loading SimEngine on title screen and loads once on create/open', async () => {
  let engineLoads = 0;
  const api = createLocalApi({
    loadEngine: async () => {
      engineLoads += 1;
      return { SimEngine, getScenariosDto };
    },
  });

  // Title screen operations must NOT load SimEngine
  const state0 = await api.getState();
  assert.equal(state0.hasActiveSave, false);
  const saves0 = await api.listSaves();
  assert.deepEqual(saves0, []);
  assert.equal(engineLoads, 0, 'Title screen must not trigger SimEngine load');

  // Creating a campaign loads SimEngine exactly once
  const hud = await api.createSave('Lâm Tĩnh', '184', 'female');
  assert.equal(hud.hasActiveSave, true);
  assert.equal(engineLoads, 1);

  // Subsequent operations reuse cached engine module
  const saves1 = await api.listSaves();
  assert.equal(saves1.length, 1);
  await api.openSave(hud.campaignId);
  assert.equal(engineLoads, 1);
});

test('SimT frontend enforces true lazy loading across index.html, app.js, api.js, and images', async () => {
  const [html, app, api, domUtils, sections] = await Promise.all([
    readFile(path.join(publicDir, 'index.html'), 'utf8'),
    readFile(path.join(publicDir, 'js', 'app.js'), 'utf8'),
    readFile(path.join(publicDir, 'js', 'api.js'), 'utf8'),
    readFile(path.join(publicDir, 'js', 'dom-utils.js'), 'utf8'),
    readFile(path.join(publicDir, 'js', 'screen-sections.js'), 'utf8'),
  ]);

  // 1. index.html maps @kzxl/zerojs/lazy and does NOT eagerly modulepreload heavy game chunks
  assert.match(html, /"@kzxl\/zerojs\/lazy":\s*"\.\/engine\/vendor\/zerojs\/lazy\.js"/);
  assert.doesNotMatch(html, /<link\s+rel="modulepreload"[^>]*screen-renderer\.js/);
  assert.doesNotMatch(html, /<link\s+rel="modulepreload"[^>]*map-canvas\.js/);
  assert.doesNotMatch(html, /<link\s+rel="modulepreload"[^>]*map-engine\.js/);
  assert.doesNotMatch(html, /<link\s+rel="modulepreload"[^>]*\/engine\/modules\/engine\.js/);

  // 2. app.js dynamically lazy-loads MapCanvas, ScreenRenderer, and app-modals via @kzxl/zerojs/lazy
  assert.match(app, /from\s+['"]@kzxl\/zerojs\/lazy['"]/);
  assert.doesNotMatch(app, /^import\s+.*from\s+['"]\.\/map-canvas\.js['"]/m);
  assert.doesNotMatch(app, /^import\s+.*from\s+['"]\.\/screen-renderer\.js['"]/m);
  assert.doesNotMatch(app, /^import\s+.*from\s+['"]\.\/app-modals\.js['"]/m);
  assert.match(app, /import\(['"]\.\/map-canvas\.js['"]\)/);
  assert.match(app, /import\(['"]\.\/screen-renderer\.js['"]\)/);
  assert.match(app, /import\(['"]\.\/app-modals\.js['"]\)/);
  assert.match(app, /createIdlePrefetcher/);

  // 3. api.js uses createLazy and SingleFlight.do (not flight.run)
  assert.match(api, /from\s+['"]@kzxl\/zerojs\/lazy['"]/);
  assert.match(api, /flight\.do\(/);
  assert.doesNotMatch(api, /flight\.run\(/);

  // 4. All dynamic images set loading = 'lazy'
  assert.equal((domUtils.match(/img\.loading\s*=\s*'lazy'/g) || []).length, 5);
  assert.match(sections, /img\.loading\s*=\s*'lazy'/);
});
