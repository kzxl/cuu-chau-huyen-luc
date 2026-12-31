import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteUrl } from '../public/js/site-url.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'public');
const repoRoot = path.resolve(root, '..', '..');

const ROOT_ASSET = /(?:href|src)\s*=\s*["'`]\/(?:js|styles|engine|assets)\b|url\(\s*["'`]?\/(?:js|styles|engine|assets)\b|import\(\s*["'`]\/(?:js|engine)\b|["'`]\/(?:js|styles|engine|assets)\//;

async function clientFiles() {
  const files = [
    path.join(publicDir, 'index.html'),
    path.join(publicDir, 'styles', 'tokens.css'),
    path.join(publicDir, 'styles', 'app.css'),
    path.join(publicDir, 'styles', 'mobile.css')
  ];
  for (const name of await readdir(path.join(publicDir, 'js'))) {
    if (name.endsWith('.js')) files.push(path.join(publicDir, 'js', name));
  }
  return files;
}

test('browser assets resolve from the site folder, including a GitHub Pages subdirectory', async () => {
  const offenders = [];
  for (const file of await clientFiles()) {
    const source = await readFile(file, 'utf8');
    if (ROOT_ASSET.test(source)) offenders.push(path.relative(publicDir, file));
  }
  assert.deepEqual(offenders, []);
});

test('siteUrl stays inside the folder that contains the page', () => {
  const href = siteUrl('assets/icons/items/spirit_rice.webp');
  const pagesBase = new URL('./', 'https://kzxl.github.io/cuu-chau-huyen-luc/index.html');
  const resolved = new URL('assets/icons/items/spirit_rice.webp', pagesBase);
  assert.equal(resolved.pathname, '/cuu-chau-huyen-luc/assets/icons/items/spirit_rice.webp');
  assert.match(href, /\/assets\/icons\/items\/spirit_rice\.webp$/);
  assert.equal(new URL(href).pathname.endsWith('/public/assets/icons/items/spirit_rice.webp'), true);
});

test('the published site disables Jekyll and the Pages workflow uploads only the game folder', async () => {
  const nojekyll = await readFile(path.join(publicDir, '.nojekyll'), 'utf8');
  assert.equal(nojekyll, '');
  const workflow = await readFile(path.join(repoRoot, '.github', 'workflows', 'pages.yml'), 'utf8');
  assert.match(workflow, /workers\/simt-worker\/public/);
  assert.match(workflow, /portraits\/_\*/);
  assert.match(workflow, /actions\/deploy-pages/);
});
