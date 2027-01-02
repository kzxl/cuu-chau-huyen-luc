import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workerRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const names = [
  'magic_seal',
  'rare_seal',
  'ancient_seal',
  'convert_dmg',
  'extra_dmg',
  'nemesis_defense',
  'loot_hoarder'
];

test('mod emblem WebP files are valid, compact, and required for sync', async () => {
  const syncSource = await fs.readFile(path.join(workerRoot, 'scripts', 'sync-assets.mjs'), 'utf8');

  for (const name of names) {
    const relPath = `assets/icons/mods/${name}.webp`;
    const fullPath = path.join(workerRoot, 'public', ...relPath.split('/'));
    const bytes = await fs.readFile(fullPath);
    assert.ok(bytes.length > 12, `${relPath} must be non-empty`);
    assert.ok(bytes.length < 25 * 1024, `${relPath} must be under 25 KB`);
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', `${relPath} must start with RIFF`);
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', `${relPath} must identify as WEBP`);
    assert.ok(syncSource.includes(`'${relPath}'`), `${relPath} must be listed for sync`);
  }
});
