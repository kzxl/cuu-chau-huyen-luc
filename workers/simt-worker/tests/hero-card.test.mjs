import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { countAlerts, groupAlerts } from '../public/js/settings.js';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../public/js/app.js', import.meta.url), 'utf8');
const mobile = await readFile(new URL('../public/styles/mobile.css', import.meta.url), 'utf8');

test('hero card shows stacked vitals and remaining lifespan', () => {
  assert.match(html, /Khí huyết/);
  assert.match(html, /Mệt mỏi/);
  assert.match(html, /hud-stat-label">Thọ/);
  assert.match(html, /id="btn-alerts"/);
  assert.doesNotMatch(html + app, /resume-session|btnResumeSession/, 'the bell and the realms screen lead back to an unfinished trip');
  assert.doesNotMatch(html, /top-utility-bar/);
  assert.match(app, /còn \$\{left\} năm/);
  assert.match(app, /is-calm/);
  assert.match(app, /btn-settings/);
  assert.match(mobile, /repeat\(6, minmax\(0, 1fr\)\)/);
});

test('the hero card carries realm progress itself, with no second strip', () => {
  for (const id of ['bar-exp', 'val-exp', 'bar-qi', 'val-qi', 'hud-foundation', 'hud-realms', 'btn-breakthrough']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.doesNotMatch(html + app, /mystic-banner/);
  assert.match(html, /id="btn-breakthrough"[^>]*hero-ready-btn/);
  const tuViRow = html.match(/<div class="vital-row">\s*<span class="vital-label">Tu vi<\/span>[\s\S]*?<\/div>/)?.[0] ?? '';
  assert.doesNotMatch(tuViRow, /btn-breakthrough/);
  assert.doesNotMatch(app, /valExp\.classList\.toggle\('hidden'/);

  const e = SimEngine.createNew({ campaignId: 'hero_card', name: 'Lâm Trần', scenarioCode: '184', seed: 5, startCityId: 45 });
  const { cultivation } = e.getHudState();
  assert.equal(cultivation.foundation, e.state.cultivation.foundation);
  assert.equal(cultivation.realmsVisited, 0);
  assert.ok(cultivation.totalRealms > 0);
});

test('alerts carry a group, keep every item, and the sky is not counted as a call for attention', () => {
  const e = SimEngine.createNew({ campaignId: 'alert_groups', name: 'Lâm Trần', scenarioCode: '184', seed: 5, startCityId: 45 });
  e.state.player.fatigue = 80;
  e.state.player.stamina = 20;
  e.state.cultivation.heartDemon = 40;
  const { alerts } = e.getHudState();
  assert.ok(alerts.every((alert) => alert.group), 'every alert names its group');
  assert.equal(alerts.at(-1).group, 'sky');
  assert.match(alerts.at(-1).message, /còn \d+ ngày/);
  assert.ok(alerts.some((alert) => alert.message.startsWith('Tâm ma đã lên 40')));

  const groups = groupAlerts([{ level: 'Info', group: 'self' }, ...alerts, { level: 'Info', message: 'no group' }]);
  assert.equal(groups.flatMap((group) => group.items).length, alerts.length + 2, 'nothing is dropped');
  assert.equal(groups.at(-1).key, 'sky');
  const self = groups.find((group) => group.key === 'self').items;
  assert.equal(self[0].level, 'Warning');
  assert.equal(self.at(-1).level, 'Info');
  assert.equal(countAlerts(alerts), alerts.length - 1);
});
