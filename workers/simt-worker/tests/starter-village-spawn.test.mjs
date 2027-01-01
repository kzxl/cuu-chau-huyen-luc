import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCampaignState } from '../src/core/state.js';
import { createRng } from '../src/core/rng.js';
import { STARTER_VILLAGE_IDS } from '../src/core/world-data.js';
import { confirmReincarnation, triggerLifeEnd } from '../src/modules/reincarnation.js';

test('createCampaignState excludes the requested starter village across seeds', () => {
  for (const seed of Array.from({ length: 50 }, (_, index) => index + 1)) {
    const state = createCampaignState({ campaignId: `excluded-${seed}`, seed, excludeCityId: STARTER_VILLAGE_IDS[0] });
    assert.notEqual(state.player.currentCityId, STARTER_VILLAGE_IDS[0]);
  }
});

test('createCampaignState keeps the existing deterministic starter selection without exclusion', () => {
  for (let seed = 1; seed <= 50; seed += 1) {
    const state = createCampaignState({ campaignId: `same-${seed}`, seed });
    assert.equal(state.player.currentCityId, createRng(seed).pick(STARTER_VILLAGE_IDS));
  }
});

test('confirmReincarnation moves the player to a different starter village', () => {
  const previousCityId = STARTER_VILLAGE_IDS[0];
  const state = createCampaignState({ campaignId: 'rebirth', seed: 1840502, startCityId: previousCityId });
  triggerLifeEnd(state);
  assert.equal(confirmReincarnation(state).ok, true);
  assert.ok(STARTER_VILLAGE_IDS.includes(state.player.currentCityId));
  assert.notEqual(state.player.currentCityId, previousCityId);
  assert.equal(state.meta.startCityId, state.player.currentCityId);
});

test('city name placeholders do not hardcode a starter village', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="hud-city-name">—</);
  assert.match(html, /id="quick-city-name"[^>]*>—</);
  assert.doesNotMatch(html, /id="(?:hud-city-name|quick-city-name)"[^>]*>Thanh Ngưu Thôn</);
});
