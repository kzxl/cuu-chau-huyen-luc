import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyDomTranslations, getLocale, setLocale, tr } from '../src/core/i18n.js';
import { getLocale as getPublicLocale, setLocale as setPublicLocale } from '../public/engine/core/i18n.js';
import { localizeAtlas, localizeCommandResult, localizeHud, localizeMapScene, localizeSaveSummaries, localizeScreen, localizeText } from '../src/core/localize-dto.js';
import { SimEngine } from '../src/modules/engine.js';
import { createLocalApi } from '../public/js/local-store.js';
import worker from '../src/worker.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('tr helper interpolates and falls back cleanly', () => {
  assert.equal(tr('hud.turn', 'Lượt {turn}', { turn: 5 }, 'en'), 'Turn 5');
  assert.equal(tr('hud.turn', 'Lượt {turn}', { turn: 5 }, 'zh'), '第5回合');
  assert.equal(tr('no.such.key', 'Fallback {x}', { x: 42 }, 'en'), 'Fallback 42');
});

test('applyDomTranslations translates text, title, placeholder, aria, and optgroup label', () => {
  const nodes = [
    { dataset: { i18n: 'hud.seclude' }, textContent: '' },
    { dataset: { i18nTitle: 'hud.secludeTip' }, title: '' },
    { dataset: { i18nPlaceholder: 'search.placeholder' }, placeholder: '' },
    { dataset: { i18nAria: 'title.langAria' }, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } },
    { dataset: { i18nLabel: 'hud.groupContinents' }, label: '' },
  ];
  const fakeDoc = {
    documentElement: { lang: 'vi' },
    querySelectorAll: () => nodes,
  };
  applyDomTranslations(fakeDoc, 'en');
  assert.equal(fakeDoc.documentElement.lang, 'en');
  assert.equal(nodes[0].textContent, 'Seclude');
  assert.ok(nodes[1].title.includes('Experience'));
  assert.ok(nodes[2].placeholder.includes('Search'));
  assert.equal(nodes[3].attrs['aria-label'], 'Choose language');
  assert.equal(nodes[4].label, 'Continents');

  applyDomTranslations(fakeDoc, 'zh');
  assert.equal(fakeDoc.documentElement.lang, 'zh');
  assert.equal(nodes[0].textContent, '闭关');
  assert.equal(nodes[4].label, '大陆');
});

test('index.html has unified ?v= key, start screen language toggle, and data-i18n-label optgroups', () => {
  const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  const versions = new Set([...html.matchAll(/\?v=(\d+)/g)].map((m) => m[1]));
  assert.equal(versions.size, 1, `Expected single shared ?v= version, got ${[...versions]}`);
  assert.match(html, /id="title-locale-toggle"/);
  assert.match(html, /data-i18n-label="hud\.groupContinents"/);
  assert.match(html, /data-i18n-label="hud\.groupCentralRegions"/);
  assert.match(html, /data-i18n="title\.verse"/);
  assert.match(html, /data-i18n="boot\.opening"/);
});

test('localizeHud, localizeMapScene, and localizeScreen pass vi untouched and localize en/zh across all 15 screens', () => {
  const engine = SimEngine.createNew({ campaignId: 'loc-test', name: 'Tester', scenarioCode: '184', seed: 123 });
  const hud = engine.getHudState();
  const map = engine.getMapScene();

  // vi is O(1) pass-through (same reference)
  assert.strictEqual(localizeHud(hud, 'vi'), hud);
  assert.strictEqual(localizeMapScene(map, 'vi'), map);

  const hudEn = localizeHud(hud, 'en');
  const hudZh = localizeHud(hud, 'zh');
  assert.notEqual(hudEn.navGroups[0].title, hud.navGroups[0].title);
  assert.notEqual(hudEn.navGroups[0].subtitle, hud.navGroups[0].subtitle);
  assert.match(hudZh.navGroups[0].title, /^[\u4e00-\u9fff]+$/);
  assert.notEqual(hudEn.starterGuide.hintVi, hud.starterGuide.hintVi);
  assert.match(hudZh.starterGuide.hintVi, /[\u4e00-\u9fff]/);
  assert.notEqual(hudEn.seasonLabel, hud.seasonLabel);

  const mapEn = localizeMapScene(map, 'en');
  const mapZh = localizeMapScene(map, 'zh');
  assert.notEqual(mapEn.cities[0].nameVi, map.cities[0].nameVi);
  assert.match(mapZh.cities[0].nameVi, /[\u4e00-\u9fff]/);
  assert.notEqual(mapEn.cities[0].regionVi, map.cities[0].regionVi);

  for (const g of hud.navGroups) {
    for (const s of g.screens) {
      const screen = engine.getScreen(s.id);
      assert.strictEqual(localizeScreen(screen, 'vi'), screen);
      const enScreen = localizeScreen(screen, 'en');
      const zhScreen = localizeScreen(screen, 'zh');
      assert.notEqual(enScreen.title, screen.title, `${s.id} title in en`);
      assert.match(zhScreen.title, /[\u4e00-\u9fff]/, `${s.id} title in zh`);
      if (enScreen.filterChips?.length) {
        assert.notEqual(enScreen.filterChips[0].label, screen.filterChips[0].label, `${s.id} first chip in en`);
      }
      if (enScreen.sections?.length) {
        assert.notEqual(enScreen.sections[0].heading, screen.sections[0].heading, `${s.id} first heading in en`);
      }
    }
  }
});

test('localizeSaveSummaries, localizeCommandResult, and localizeAtlas work cleanly', () => {
  const saves = [{ campaignId: 'a', name: 'Hero', realmNameVi: 'Luyện Khí', startCityNameVi: 'Thanh Ngưu Thôn' }];
  const enSaves = localizeSaveSummaries(saves, 'en');
  const zhSaves = localizeSaveSummaries(saves, 'zh');
  assert.equal(enSaves[0].realmNameVi, 'Qi Refining');
  assert.equal(zhSaves[0].realmNameVi, '炼气');
  assert.equal(zhSaves[0].startCityNameVi, '青牛村');

  const cmd = localizeCommandResult({ ok: true, message: 'Chưa mở bản lưu nào.' }, 'en');
  assert.equal(cmd.message, 'No active save open.');
  const atlas = localizeAtlas({ cities: [{ id: 1, nameVi: 'Thiên Kinh Tiên Thành', regionVi: 'Trung Nguyên' }], realms: [] }, 'zh');
  assert.equal(atlas.cities[0].nameVi, '天京仙城');
  assert.equal(localizeText('Ngày 2 Tháng 5 Năm 184', 'en'), 'Day 2, Month 5, Year 184');
  assert.equal(localizeText('Ngày 2 Tháng 5 Năm 184', 'zh'), '184年5月2日');
});

test('createLocalApi respects active locale and restores default vi cleanly', async () => {
  const prev = getPublicLocale();
  try {
    setPublicLocale('en');
    const api = createLocalApi({ SimEngine, getScenariosDto: () => [] });
    const hud = await api.createSave('Cloud', '184', 'male');
    assert.equal(hud.navGroups[0].title, 'Self');
    assert.equal(hud.meta, undefined);
    const screen = await api.getScreen('self.cultivation');
    assert.equal(screen.title, 'Cultivation');
    const map = await api.getMap();
    assert.notEqual(map.cities[0].nameVi, 'Thiên Kinh Tiên Thành');
    const saves = await api.listSaves();
    assert.equal(saves[0].realmNameVi, 'Mortal');

    setPublicLocale('zh');
    const hudZh = await api.getState();
    assert.equal(hudZh.navGroups[0].title, '修行');
    const screenZh = await api.getScreen('trade.crafts');
    assert.equal(screenZh.title, '百艺');
  } finally {
    setPublicLocale(prev);
  }
});

test('worker.js isolates locale per request via X-SimT-Locale without leaking global state', async () => {
  const resEn = await worker.fetch(new Request('https://example.test/api/world-atlas', { headers: { 'X-SimT-Locale': 'en' } }), {});
  const atlasEn = await resEn.json();
  const resZh = await worker.fetch(new Request('https://example.test/api/world-atlas', { headers: { 'X-SimT-Locale': 'zh' } }), {});
  const atlasZh = await resZh.json();
  const resVi = await worker.fetch(new Request('https://example.test/api/world-atlas', { headers: { 'X-SimT-Locale': 'vi' } }), {});
  const atlasVi = await resVi.json();

  assert.equal(atlasVi.cities[0].nameVi, 'Thiên Kinh Tiên Thành');
  assert.notEqual(atlasEn.cities[0].nameVi, 'Thiên Kinh Tiên Thành');
  assert.equal(atlasZh.cities[0].nameVi, '天京仙城');
  assert.equal(getLocale(), 'vi');
});

test('applyDomTranslations preserves fallback DOM text and engine i18n modules are cache-busted', () => {
  const nodes = [
    { dataset: { i18n: 'hud.nonExistentKey' }, textContent: 'Năm' },
    { dataset: { i18nTitle: 'hud.nonExistentTip' }, title: 'Gợi ý gốc' },
    { dataset: { i18nPlaceholder: 'hud.nonExistentPh' }, placeholder: 'Tìm...' },
    { dataset: { i18nAria: 'hud.nonExistentAria' }, attrs: { 'aria-label': 'Nhãn gốc' }, setAttribute(k, v) { this.attrs[k] = v; } },
    { dataset: { i18nLabel: 'hud.nonExistentLbl' }, label: 'Đại lục' },
  ];
  applyDomTranslations({ documentElement: { lang: 'vi' }, querySelectorAll: () => nodes }, 'vi');
  assert.equal(nodes[0].textContent, 'Năm');
  assert.equal(nodes[1].title, 'Gợi ý gốc');
  assert.equal(nodes[2].placeholder, 'Tìm...');
  assert.equal(nodes[3].attrs['aria-label'], 'Nhãn gốc');
  assert.equal(nodes[4].label, 'Đại lục');

  const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  const appVersion = html.match(/\.\/js\/app\.js\?v=(\d+)/)?.[1];
  assert.ok(appVersion, 'app.js has ?v= version');
  for (const mod of [
    './engine/core/i18n.js',
    './engine/core/localize-dto.js',
    './engine/locales/vi/messages.js',
    './engine/locales/en/messages.js',
    './engine/locales/zh/messages.js',
  ]) {
    assert.ok(html.includes(`"${mod}": "${mod}?v=${appVersion}"`), `importmap versions ${mod}?v=${appVersion}`);
  }
  const headers = fs.readFileSync(path.join(root, 'public/_headers'), 'utf8');
  assert.match(headers, /\/engine\/\*\s*\r?\n\s*Cache-Control:\s*no-cache/);
});
