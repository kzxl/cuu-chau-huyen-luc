import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workerRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const itemIcons = [
  'lure_incense_tier1', 'blood_lure_talisman', 'beast_tracking_mirror', 'void_beast_marrow',
  'thunder_kirin_horn', 'abyssal_kraken_ink', 'crimson_moon_core', 'black_iron_greatsword',
  'azure_bamboo_cloud_sword', 'sun_emblem_ring', 'mirror_of_kalandra_jade', 'green_spirit_bottle',
  'spring_autumn_cicada_charm', 'gray_fog_mantle', 'shadow_monarch_dagger', 'seven_color_immortal_pill',
  'thunder_fire_bomb_pill', 'crimson_lotus_tea',
];
const wandererIcons = [
  'han_green_bottle', 'bai_alchemist', 'fang_cicada', 'old_ring_sage',
  'black_iron_swordsman', 'sun_daoist', 'void_merchant', 'bald_fist_hermit',
];
const modIcons = ['synergy_seal', 'easter_seal'];

test('v2.0.0 WebP art assets (18 items, 8 wanderers, 2 seals) are valid, compact, and required for sync', async () => {
  const syncSource = await fs.readFile(path.join(workerRoot, 'scripts', 'sync-assets.mjs'), 'utf8');
  const checks = [
    ...itemIcons.map((n) => [`assets/icons/items/${n}.webp`, n]),
    ...wandererIcons.map((n) => [`assets/icons/wanderers/${n}.webp`, n]),
    ...modIcons.map((n) => [`assets/icons/mods/${n}.webp`, n]),
  ];
  for (const [relPath, name] of checks) {
    const fullPath = path.join(workerRoot, 'public', ...relPath.split('/'));
    const bytes = await fs.readFile(fullPath);
    assert.ok(bytes.length > 12, `${relPath} must be non-empty`);
    assert.ok(bytes.length < 25 * 1024, `${relPath} must be under 25 KB`);
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', `${relPath} must start with RIFF`);
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', `${relPath} must identify as WEBP`);
    assert.ok(syncSource.includes(`'${name}'`) || syncSource.includes(`'${relPath}'`), `${relPath} must be registered in sync-assets.mjs`);
  }
});
