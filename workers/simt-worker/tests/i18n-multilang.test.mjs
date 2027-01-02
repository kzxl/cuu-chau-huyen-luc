import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLocale, resolveLocale, t, setMissingKeyHandler, catalogText } from '../src/core/i18n.js';
import { createCampaignState } from '../src/core/state.js';
import { MESSAGES as viMessages } from '../src/locales/vi/messages.js';
import { MESSAGES as enMessages } from '../src/locales/en/messages.js';
import { MESSAGES as zhMessages } from '../src/locales/zh/messages.js';

test('locale normalization and precedence', () => {
  assert.equal(normalizeLocale('vi-VN'), 'vi'); assert.equal(normalizeLocale('en-US'), 'en'); assert.equal(normalizeLocale('zh-TW'), 'zh');
  assert.equal(resolveLocale({ queryLang: 'en-US', saveLocale: 'zh', storedLocale: 'vi' }), 'en');
  assert.equal(resolveLocale({ saveLocale: 'zh', storedLocale: 'en' }), 'zh'); assert.equal(resolveLocale({ storedLocale: 'en' }), 'en'); assert.equal(resolveLocale(), 'vi');
});
test('translation interpolation, fallback, plural and missing handler', () => {
  assert.equal(t('app.title', {}, 'vi'), 'Tu Tiên Ký'); assert.equal(t('app.title', {}, 'en'), 'Path of Cultivation'); assert.equal(t('app.title', {}, 'zh'), '修仙纪');
  assert.equal(t('x', {}, 'en'), 'x'); let called = false; setMissingKeyHandler(() => { called = true; throw Error('ignored'); }); assert.doesNotThrow(() => t('missing')); assert.equal(called, true); setMissingKeyHandler(null);
  assert.equal(t('currency.stones', {}, 'vi'), 'linh thạch');
});
test('catalog fallback and state locale default', () => {
  const item = { code: 'sample', nameVi: 'Vật thử' }; assert.equal(catalogText(item, 'name', 'en'), 'Vật thử');
  const state = createCampaignState({ campaignId: 'i18n-test' }); assert.equal(state.meta.locale, 'vi');
});
test('world title verse uses the current settlement count in every locale', () => {
  for (const messages of [viMessages, enMessages, zhMessages]) {
    assert.match(messages.title.verse, /164/);
    assert.doesNotMatch(messages.title.verse, /132/);
  }
});
