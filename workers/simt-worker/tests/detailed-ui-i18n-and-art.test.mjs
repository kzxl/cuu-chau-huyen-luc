import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MESSAGES as vi } from '../src/locales/vi/messages.js';
import { MESSAGES as en } from '../src/locales/en/messages.js';
import { MESSAGES as zh } from '../src/locales/zh/messages.js';
import { CATALOG as viCatalog } from '../src/locales/vi/catalog.js';
import { CATALOG as enCatalog } from '../src/locales/en/catalog.js';
import { CATALOG as zhCatalog } from '../src/locales/zh/catalog.js';
import { translateNavLabel, translateScreenHeading } from '../src/core/i18n.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const flatten = (value, prefix = '') => Object.entries(value).flatMap(([key, item]) => {
  const full = prefix ? `${prefix}.${key}` : key;
  return item && typeof item === 'object' && !Array.isArray(item) ? flatten(item, full) : [[full, item]];
});
const parity = (label, locales) => {
  const entries = locales.map((locale) => flatten(locale));
  const baseline = new Map(entries[0]);
  for (let index = 1; index < entries.length; index += 1) {
    const actual = new Map(entries[index]);
    assert.deepEqual([...actual.keys()].sort(), [...baseline.keys()].sort(), `${label} locale key parity`);
  }
  for (const [key, value] of entries.flat()) assert.equal(typeof value === 'string' && value.trim().length > 0, true, `${label}.${key} must be a non-empty string`);
};

test('crafting emblems are non-empty WebP files', () => {
  for (const file of ['master_seal', 'weapon_legends_emblem', 'craft_patron_badge', 'scrap_artifact', 'legend_tier_divine', 'escrow_chest']) {
    const bytes = fs.readFileSync(path.join(root, 'public/assets/icons/crafting', `${file}.webp`));
    assert.ok(bytes.length > 12, `${file} is non-empty`);
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', `${file} has RIFF header`);
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', `${file} has WebP signature`);
  }
});

test('message dictionaries have full locale parity and Vietnamese avoids legacy currency spelling', () => {
  parity('messages', [vi, en, zh]);
  const legacyCurrencyQuan = /(?:\d+\s*quan\b|\bquan\s*tiền\b)/iu;
  assert.equal(legacyCurrencyQuan.test(flatten(vi).map(([, value]) => value).join(' ')), false);
});

test('catalog dictionaries cover every locale key with non-empty labels', () => {
  parity('catalog', [viCatalog, enCatalog, zhCatalog]);
  for (const key of ['items', 'recipes', 'realms', 'elements', 'slots', 'legendTiers', 'qualityTiers', 'guilds', 'daoPaths']) {
    assert.ok(Object.keys(viCatalog[key]).length > 0, `${key} has entries`);
  }
  assert.ok(['metal', 'wood', 'water', 'fire', 'earth', 'thunder', 'moon', 'void'].every((key) => key in viCatalog.elements));
});

test('navigation and screen heading helpers translate English and Chinese while preserving Vietnamese', () => {
  assert.equal(translateNavLabel('group.self', 'Bản thân', 'vi'), 'Bản thân');
  assert.equal(translateNavLabel('group.self', 'Bản thân', 'en'), 'Self');
  assert.equal(translateNavLabel('group.self', 'Bản thân', 'zh'), '修行');
  assert.equal(translateScreenHeading('Luyện khí', 'vi'), 'Luyện khí');
  assert.equal(translateScreenHeading('Luyện khí', 'en'), 'Weapon Forging');
  assert.equal(translateScreenHeading('Luyện khí', 'zh'), '炼器');
  assert.equal(translateNavLabel('trade.crafts', 'Bách Nghệ', 'en'), 'Hundred Crafts');
  assert.equal(translateNavLabel('trade.crafts', 'Bách Nghệ', 'zh'), '百艺');
  assert.equal(translateNavLabel('trade.crafts', 'Bách Nghệ', 'vi'), 'Bách Nghệ');
  assert.equal(translateScreenHeading('Động Phủ', 'zh'), '洞府');
  assert.equal(translateScreenHeading('Tu Luyện · Kim Đan', 'en'), 'Cultivation · Kim Đan');
  assert.equal(translateScreenHeading('Unmapped heading', 'zh'), 'Unmapped heading');
  assert.equal(translateNavLabel('unknown.screen', 'Màn lạ', 'en'), 'Màn lạ');
});

test('all 15 canonical engine screens have a translated title in every locale', () => {
  const engine = read('src/modules/engine.js');
  const ids = [...engine.matchAll(/navScreen\('([\w.]+)', '([^']+)'/g)].map((match) => [match[1], match[2]]);
  assert.equal(ids.length, 15);
  for (const [id, titleVi] of ids) {
    assert.equal(translateNavLabel(id, titleVi, 'vi'), titleVi);
    const enTitle = translateNavLabel(id, titleVi, 'en');
    const zhTitle = translateNavLabel(id, titleVi, 'zh');
    assert.notEqual(enTitle, titleVi, `${id} has an English title`);
    assert.match(zhTitle, /^[\u4e00-\u9fff]+$/, `${id} has a Chinese title`);
  }
  for (const group of ['self', 'trade', 'social', 'adventure', 'world']) {
    assert.ok(en.nav.group[group] && zh.nav.group[group], `nav.group.${group} translated`);
  }
});

test('static HTML chrome keeps default Vietnamese text identical to the vi dictionary', () => {
  const html = read('public/index.html');
  const lookup = (key) => key.split('.').reduce((node, part) => node?.[part], vi);
  const textNodes = [...html.matchAll(/<(\w+)[^>]*\sdata-i18n="([\w.]+)"[^>]*>([^<]*)</g)];
  assert.ok(textNodes.length >= 20, 'static chrome is annotated');
  for (const [, , key, text] of textNodes) assert.equal(lookup(key), text.trim().replaceAll('&amp;', '&'), `data-i18n ${key}`);
  for (const [, key] of html.matchAll(/data-i18n-(?:title|aria|placeholder)="([\w.]+)"/g)) assert.equal(typeof lookup(key), 'string', `${key} exists`);
});

test('Chinese catalog transliterates Sino-Vietnamese names into authentic Hanzi', () => {
  const hanzi = /^[\u4e00-\u9fff]+$/;
  const byCode = (catalog, code) => catalog.items[code]?.name;
  assert.equal(byCode(zhCatalog, 'bamboo_dew_tea'), '竹露灵茶');
  assert.equal(byCode(zhCatalog, 'spirit_rice'), '灵田米');
  const items = Object.values(zhCatalog.items);
  const authentic = items.filter((item) => hanzi.test(item.name)).length;
  assert.ok(authentic / items.length >= 0.95, `zh item names are Hanzi (${authentic}/${items.length})`);
  assert.ok(Object.values(zhCatalog.realms).every((realm) => hanzi.test(realm.name)));
  assert.equal(zhCatalog.legendTiers.divine.name, '天下神兵');
  assert.equal(enCatalog.realms[1].name, 'Qi Refining');
});

test('map layers and inspectors retain seeker traveller support', () => {
  assert.match(read('public/js/map-screen-layers.js'), /seeker/);
  assert.match(read('public/js/map-inspectors.js'), /seeker/);
});

test('screen renderer wires inscription commands and master seal art', () => {
  const source = read('public/js/screen-renderer.js');
  assert.match(source, /workshop:inscribe:/);
  assert.match(source, /crafting\/master_seal/);
});

test('app persists locale changes, updates document chrome, and re-renders active UI', () => {
  const source = read('public/js/app.js');
  assert.match(source, /simt\.web\.locale/);
  assert.match(source, /simt:locale-changed/);
  assert.match(source, /applyDomTranslations\(globalThis\.document, locale\)/);
  assert.match(source, /if \(state\.hud\) updateHud\(state\.hud\)/);
  assert.match(source, /if \(state\.activeScreenId\) await openScreen\(state\.activeScreenId\)/);
  assert.match(source, /translateNavLabel/);
  assert.doesNotMatch(source, /langSelect/);
});

test('locale switcher lives in both the Start Screen and Settings and emits one locale change event', () => {
  const html = read('public/index.html');
  const app = read('public/js/app.js');
  const modal = read('public/js/modals/utility-modals.js');
  const css = read('public/styles/app.css');
  assert.doesNotMatch(html, /id=["']langSelect|class=["'][^"']*language-switcher/);
  assert.match(html, /id=["']title-locale-toggle["']/);
  for (const code of ['vi', 'en', 'zh']) {
    assert.match(html, new RegExp(`data-locale=["']${code}["']`));
  }
  assert.match(app, /simt:locale-changed/);
  assert.match(app, /syncTitleLocaleToggle/);
  assert.match(modal, /function settingsLanguage\(\)/);
  assert.match(modal, /settingsLanguage\(\)/);
  assert.match(modal, /dispatchEvent\(new CustomEvent\('simt:locale-changed', \{ detail: \{ locale: code \} \}\)\)/);
  assert.match(modal, /showSettingsModal\(\);/);
  assert.doesNotMatch(modal, /langSelect/);
  const localeSection = css.slice(css.indexOf('.locale-toggle {'), css.indexOf('.locale-btn:focus-visible {') + 120);
  assert.ok(localeSection.length > 0, 'locale toggle style exists');
  assert.doesNotMatch(localeSection, /#[0-9a-f]{3,8}\b/i);
});

test('crafting and provenance style additions use semantic color tokens', () => {
  const css = read('public/styles/app.css');
  const section = css.slice(css.indexOf('/* Crafting provenance, inscription, and patronage emblems'));
  assert.ok(section.length > 0, 'crafting/provenance style section exists');
  assert.doesNotMatch(section, /#[0-9a-f]{3,8}\b/i);
});
