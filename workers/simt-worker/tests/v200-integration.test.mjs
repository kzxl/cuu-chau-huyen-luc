import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { MONSTER_MODS } from '../src/modules/monster-mods.js';

const root = new URL('../', import.meta.url);
const read = (p) => readFile(new URL(p, root), 'utf8');

test('v2.0.0 origin name Easter Egg unlocks deterministically on campaign creation', () => {
  const e = SimEngine.createNew({ campaignId: 'v200-origin', name: 'Hàn Lập', scenarioCode: '184', seed: 2027 });
  assert.ok(e.state.player.wandererState?.unlocked?.includes('origin_name'));
  const journal = e.getScreen('self.journal');
  assert.ok(journal.sections.some((s) => s.heading === 'Bí Mật & Cơ Duyên Ẩn'));
});

test('v2.0.0 integrates wanderers, homage events, farm mastery, and Dao Than combatProfile', () => {
  const e = SimEngine.createNew({ campaignId: 'v200-hubs', name: 'Tán Tu', scenarioCode: '184', seed: 1001 });
  const heroes = e.getScreen('social.heroes');
  const wanderSec = heroes.sections.find((s) => s.heading === 'Kỳ Nhân Du Hiệp');
  assert.ok(wanderSec?.rows?.length >= 1);
  const wCmd = wanderSec.rows[0].commands[0].id;
  assert.equal(e.executeCommand('social.heroes', wCmd).ok, true);

  const chronicle = e.getScreen('world.chronicle');
  assert.ok(chronicle.sections.some((s) => s.heading === 'Tế Đàn Dẫn Yêu & Đồ Giám Tinh Thông'));
  assert.ok(chronicle.sections.some((s) => s.heading === 'Kỳ Ngộ & Dị Sự'));
  assert.equal(e.executeCommand('world.chronicle', 'farm:juice:provoke').ok, true);
  assert.equal(e.executeCommand('world.chronicle', 'homage_event:act:midnight_auction:observe').ok, true);

  const cult = e.getScreen('self.cultivation');
  const cp = cult.characterSheet?.combatProfile;
  assert.ok(cp);
  assert.ok(cp.effectiveDamage >= 1);
  assert.ok(Array.isArray(cp.equippedSkills));
  assert.ok(Array.isArray(cp.upgradeHints) && cp.upgradeHints.length >= 1);
});

test('monster mod descriptions show exact numeric effects and mobile UI fixes are wired', async () => {
  for (const mod of MONSTER_MODS) {
    assert.ok(!mod.descVi.includes('tăng áp lực chiến đấu và chiến lợi phẩm'), mod.id);
    assert.match(mod.descVi, /\d+%/, mod.id);
  }
  const [strollJs, rendererJs, mobileCss, uiCss] = await Promise.all([
    read('public/js/modals/stroll-event-modals.js'),
    read('public/js/screen-renderer.js'),
    read('public/styles/mobile.css'),
    read('public/styles/ui-cohesion.css'),
  ]);
  assert.match(strollJs, /modBadges\.lootLineVi/);
  assert.match(rendererJs, /dao-combat-cell/);
  assert.match(mobileCss, /\.modal-body > \* \{ flex-shrink: 0; \}/);
  assert.match(mobileCss, /\.session-metrics \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(uiCss, /\.dao-combat-cell/);
});
