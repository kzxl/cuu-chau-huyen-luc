// Non-destructive asset verifier & browser Local-First engine mirror for SimT Worker.
// The C# branch (src/SimT.*) is frozen; this script NEVER deletes public/.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workerRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(workerRoot, '..', '..');
const publicDir = path.join(workerRoot, 'public');

const REQUIRED_PUBLIC_FILES = [
  'index.html',
  'js/app.js',
  'js/site-url.js',
  'js/api.js',
  'js/dom-utils.js',
  'js/ui-kit.js',
  'styles/ui-kit.css',
  'js/local-store.js',
  'js/idb-store.js',
  'js/map-canvas.js',
  'js/map-engine.js',
  'js/map-geography.js',
  'js/map-events.js',
  'js/screen-renderer.js',
  'assets/icons/crafting/master_seal.webp',
  'assets/icons/crafting/weapon_legends_emblem.webp',
  'assets/icons/crafting/craft_patron_badge.webp',
  'assets/icons/crafting/scrap_artifact.webp',
  'assets/icons/crafting/legend_tier_divine.webp',
  'assets/icons/crafting/escrow_chest.webp',
  'assets/icons/mods/magic_seal.webp',
  'assets/icons/mods/rare_seal.webp',
  'assets/icons/mods/ancient_seal.webp',
  'assets/icons/mods/convert_dmg.webp',
  'assets/icons/mods/extra_dmg.webp',
  'assets/icons/mods/nemesis_defense.webp',
  'assets/icons/mods/loot_hoarder.webp',
  'assets/icons/mods/synergy_seal.webp',
  'assets/icons/mods/easter_seal.webp',
  ...['lure_incense_tier1', 'blood_lure_talisman', 'beast_tracking_mirror', 'void_beast_marrow', 'thunder_kirin_horn', 'abyssal_kraken_ink', 'crimson_moon_core', 'black_iron_greatsword', 'azure_bamboo_cloud_sword', 'sun_emblem_ring', 'mirror_of_kalandra_jade', 'green_spirit_bottle', 'spring_autumn_cicada_charm', 'gray_fog_mantle', 'shadow_monarch_dagger', 'seven_color_immortal_pill', 'thunder_fire_bomb_pill', 'crimson_lotus_tea'].map((name) => `assets/icons/items/${name}.webp`),
  ...['han_green_bottle', 'bai_alchemist', 'fang_cicada', 'old_ring_sage', 'black_iron_swordsman', 'sun_daoist', 'void_merchant', 'bald_fist_hermit'].map((name) => `assets/icons/wanderers/${name}.webp`),
  ...['farewell', 'moon', 'rain', 'bamboo', 'storm'].map((name) => `assets/scenes/dao-companion/letter-${name}.webp`),
  'assets/scenes/breakthrough/tribulation-banner.webp',
  ...['low', 'mid', 'high'].map((tier) => `assets/icons/items/lifespan_elixir_${tier}.webp`),
  'js/legal-content.js',
  'styles/app.css',
  'styles/mobile.css',
  'styles/tokens.css',
  '.nojekyll'
];

const ZEROJS_VENDOR_MODS = ['math', 'text', 'rng', 'result', 'graph', 'geom', 'async', 'bytes', 'resilience', 'storage', 'collections', 'lazy', 'hash', 'codec', 'spatial', 'noise', 'color', 'search', 'events', 'sync'];

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function copyIfChanged(src, dst) {
  await fs.mkdir(path.dirname(dst), { recursive: true });
  const srcBuf = await fs.readFile(src);
  if (await exists(dst)) {
    const dstBuf = await fs.readFile(dst);
    if (srcBuf.equals(dstBuf)) return false;
  }
  await fs.writeFile(dst, srcBuf);
  return true;
}

const missing = [];
for (const rel of REQUIRED_PUBLIC_FILES) {
  const full = path.join(publicDir, rel);
  if (!(await exists(full))) missing.push(rel);
}

if (missing.length > 0) {
  console.error(`Missing required standalone public assets: ${missing.join(', ')}`);
  process.exit(1);
}

// 1. Mirror ZeroJs browser-pure modules into public/engine/vendor/zerojs/
const zeroJsRoots = [
  path.join(workerRoot, 'node_modules', '@kzxl', 'zerojs', 'src'),
  path.resolve(workerRoot, '..', '..', '..', 'ZeroUniverse', 'ZeroJs', 'src')
];
let zeroJsRoot = null;
for (const candidate of zeroJsRoots) {
  if (await exists(path.join(candidate, 'math', 'index.js'))) {
    zeroJsRoot = candidate;
    break;
  }
}
if (!zeroJsRoot) {
  console.error('Could not locate @kzxl/zerojs/src for browser engine mirror.');
  process.exit(1);
}

let syncedVendor = 0;
const vendorDir = path.join(publicDir, 'engine', 'vendor', 'zerojs');
const mirrorCandidates = [
  path.join(workerRoot, 'node_modules', '@kzxl', 'zerojs', 'scripts', 'vendor-mirror.mjs'),
  path.resolve(workerRoot, '..', '..', '..', 'ZeroUniverse', 'ZeroJs', 'scripts', 'vendor-mirror.mjs')
];
let vendorMirrorPath = null;
for (const candidate of mirrorCandidates) {
  if (await exists(candidate)) {
    vendorMirrorPath = candidate;
    break;
  }
}

if (vendorMirrorPath) {
  const { mirrorZeroJs } = await import(new URL(`file://${vendorMirrorPath.replace(/\\/g, '/')}`).href);
  const res = await mirrorZeroJs({
    zeroJsRoot,
    destDir: vendorDir,
    modules: ZEROJS_VENDOR_MODS,
    prune: true
  });
  syncedVendor = res.updated;
} else {
  const relImportRe = /(from\s+['"])\.\.\/([a-z0-9-]+)\/index\.js(['"])/gi;
  await fs.mkdir(vendorDir, { recursive: true });
  for (const mod of ZEROJS_VENDOR_MODS) {
    const src = path.join(zeroJsRoot, mod, 'index.js');
    const dst = path.join(vendorDir, `${mod}.js`);
    const raw = await fs.readFile(src, 'utf8');
    const rewritten = raw.replace(relImportRe, '$1./$2.js$3');
    let changed = true;
    if (await exists(dst)) {
      const existing = await fs.readFile(dst, 'utf8');
      if (existing === rewritten) changed = false;
    }
    if (changed) {
      await fs.writeFile(dst, rewritten, 'utf8');
      syncedVendor += 1;
    }
  }
}

// 2. Mirror pure-JS core and modules into public/engine/ and prune stale .js files
let syncedEngine = 0;
let syncedLocales = 0;
let prunedEngine = 0;
for (const sub of ['core', 'modules', 'locales']) {
  const srcDir = path.join(workerRoot, 'src', sub);
  const dstDir = path.join(publicDir, 'engine', sub);
  await fs.mkdir(dstDir, { recursive: true });
  const expected = new Set();
  for (const name of await fs.readdir(srcDir, { recursive: true })) {
    if (!name.endsWith('.js')) continue;
    expected.add(name);
    const changed = await copyIfChanged(path.join(srcDir, name), path.join(dstDir, name));
    if (changed) { syncedEngine += 1; if (sub === 'locales') syncedLocales += 1; }
  }
  for (const name of await fs.readdir(dstDir, { recursive: true })) {
    if (!name.endsWith('.js') || expected.has(name)) continue;
    await fs.unlink(path.join(dstDir, name));
    prunedEngine += 1;
  }
}

// 3. Ensure self-hosted .woff2 fonts exist in public/assets/scenes/fonts/ without overwriting existing files.
const fontsSrc = path.join(repoRoot, 'assets', 'scenes', 'fonts');
const fontsDst = path.join(publicDir, 'assets', 'scenes', 'fonts');
await fs.mkdir(fontsDst, { recursive: true });
let copiedFonts = 0;

if (await exists(fontsSrc)) {
  for (const name of await fs.readdir(fontsSrc)) {
    if (!name.endsWith('.woff2')) continue;
    const dstPath = path.join(fontsDst, name);
    if (!(await exists(dstPath))) {
      await fs.copyFile(path.join(fontsSrc, name), dstPath);
      copiedFonts += 1;
    }
  }
}

console.log(`Verified standalone worker assets in ${publicDir} (${copiedFonts} missing font(s) restored, ${syncedVendor} vendor file(s) updated, ${syncedEngine} engine file(s) updated, ${syncedLocales} locale file(s) updated).`);
