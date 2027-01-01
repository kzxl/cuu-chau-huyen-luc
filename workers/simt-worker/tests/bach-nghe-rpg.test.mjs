import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { computeCraftRenown, getCraftStanding, renderCraftPatronageSection } from '../src/modules/craft-renown.js';
import { renderCraftsHub } from '../src/modules/hubs/trade-hubs.js';
import { renderWorkshopRecipesSection } from '../src/modules/crafting-workshop.js';

const fresh = (id) => SimEngine.createNew({ campaignId: id, scenarioCode: '184', seed: 90210 });

test('Bách Nghệ rounds fractional renown and explains the leading discipline', () => {
  const e = fresh('bach-nghe-renown-rounding');
  e.state.player.craftRenown = {
    rep: { forging: 7.016666666666667, alchemy: 0, talisman: 0, cooking: 0, appraisal: 0 },
    requests: [{ id: 'test', status: 'active', npcNameVi: 'Khách thử', discipline: 'forging' }],
  };

  const screen = renderCraftsHub(e.state);
  const metric = screen.metrics.find((entry) => entry.label === 'Danh Nghệ');
  const score = computeCraftRenown(e.state, 'forging').score;
  assert.notEqual(score, Math.round(score));
  assert.match(metric.value, /^\d+$/);
  assert.equal(metric.value, String(Math.round(score)));
  const standing = getCraftStanding(e.state, 'forging');
  assert.equal(metric.hint, `${standing.titleVi} · Rèn Khí`);
  assert.equal(screen.recommendationCollapsible, true);
  assert.ok(screen.recommendation);
  assert.equal(screen.filterChips.filter((chip) => chip.key !== 'all').length, 6);

  const patronage = renderCraftPatronageSection(e.state);
  const forging = patronage.rows.find((row) => row.key === 'craft_renown:forging');
  assert.match(forging.cells[1], new RegExp(`${Math.round(score)} Danh Nghệ$`));
  assert.match(forging.cells[1], /^.+ · \d+ Danh Nghệ$/);
});

test('unlearned workshop recipes show study cost without repeating the flag text', () => {
  const e = fresh('bach-nghe-unlearned-recipe');
  const rows = renderWorkshopRecipesSection(e.state).rows.filter((row) => row.key?.startsWith('recipe:'));
  const unlearned = rows.find((row) => row.flag?.text === 'Chưa học');
  assert.ok(unlearned);
  assert.ok(unlearned.cells.every((cell) => !cell.includes('Chưa học')));
  assert.ok(unlearned.cells.some((cell) => /\d/.test(cell)));
});
