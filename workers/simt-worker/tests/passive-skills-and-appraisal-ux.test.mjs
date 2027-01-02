import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { localNpcsForCity } from '../src/modules/local-npcs.js';
import { LEARN_ALONE, LEARN_FROM_FRIEND } from '../src/modules/appraisal.js';
import { appraiseItemSelf, isItemAppraisable } from '../src/modules/item-appraisal.js';
import { ITEMS } from '../src/modules/economy-data.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFile(path.join(root, file), 'utf8');
const newGame = (id = 'passive-ux', seed = 404) =>
  SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed });

test('self.arts exposes read-only passivesOverview with appraisal learning paths and lifeSkills', () => {
  const engine = newGame('arts-readonly');
  const rngBefore = engine.state.rngState;
  const arts = engine.getScreen('self.arts');
  assert.equal('appraisal' in engine.state.player, false, 'must not mutate state.player.appraisal');
  assert.equal(engine.state.rngState, rngBefore, 'must not advance state.rngState');

  const ov = arts.passivesOverview;
  assert.ok(ov, 'missing passivesOverview on self.arts');
  assert.equal(ov.appraisal.learned, false);
  assert.equal(ov.appraisal.level, 0);
  assert.ok(ov.appraisal.benefitsVi.length >= 3);
  assert.equal(ov.appraisal.learnAlone.ready, false);
  assert.ok(ov.appraisal.learnAlone.missingReasonVi.length > 0);
  assert.equal(ov.appraisal.learnAlone.command.id, 'appraise:learn:alone');
  assert.ok(Array.isArray(ov.appraisal.learnFromFriend.teachersHere));
  assert.ok(Array.isArray(ov.summaryChips) && ov.summaryChips.length === 4);
  assert.ok(ov.passives.length >= 10);
  assert.ok(ov.lifeSkills.some((s) => s.code === 'appraisal'));
  assert.match(arts.statusLine, /bị động/);
  assert.match(arts.statusLine, /Giám Định/);

  // Once enough insights and qi exist, learnAlone flips ready=true and works from self.arts.
  engine.state.cultivation.daoInsights = LEARN_ALONE.insights;
  engine.state.cultivation.spiritQi = LEARN_ALONE.qi;
  const readyOv = engine.getScreen('self.arts').passivesOverview;
  assert.equal(readyOv.appraisal.learnAlone.ready, true);

  const res = engine.executeCommand('self.arts', 'appraise:learn:alone');
  assert.equal(res.ok, true);
  const after = engine.getScreen('self.arts').passivesOverview;
  assert.equal(after.appraisal.learned, true);
  assert.equal(after.appraisal.level, 1);
});

test('passivesOverview reacts dynamically to active Dao Path, titles, and destiny perks', () => {
  const engine = newGame('arts-dynamic');
  const before = engine.getScreen('self.arts').passivesOverview;
  engine.state.cultivation.daoPath = 'sword';
  engine.state.player.destinyPerks = ['metal_root'];
  const after = engine.getScreen('self.arts').passivesOverview;
  assert.ok(after.activeCount >= before.activeCount);
  assert.equal(after.passives.find((p) => p.code === 'dao_path')?.active, true);
  assert.equal(after.passives.find((p) => p.code === 'destiny_perks')?.active, true);
});

test('social.heroes surfaces direct Xin học Giám Định command on friendly same-city NPCs', () => {
  const engine = newGame('heroes-learn');
  const cityId = engine.state.player.currentCityId;
  const [local] = localNpcsForCity(cityId);
  const hero = HERO_NPCS[0];
  engine.state.worldSim.npcLocations[hero.id] = cityId;

  // Before reaching affinity 40, shows guidance detail without direct command.
  engine.state.social.affinity[local.id] = 10;
  engine.state.social.affinity[hero.id] = 15;
  let heroes = engine.getScreen('social.heroes');
  let localRow = heroes.sections[0].rows.find((r) => r.key === `local:${local.id}`);
  let heroRow = heroes.sections[0].rows.find((r) => r.key === `hero:${hero.id}`);
  assert.equal(localRow.commands.some((c) => c.id === `appraise:learn:${local.id}`), false);
  assert.equal(heroRow.commands.some((c) => c.id === `appraise:learn:${hero.id}`), false);
  assert.ok(localRow.details.some((d) => d.label === 'Học Giám Định'));
  assert.ok(heroRow.details.some((d) => d.label === 'Học Giám Định'));

  // At affinity >= 40, direct command appears on both hero and local NPC.
  engine.state.social.affinity[local.id] = LEARN_FROM_FRIEND.affinity;
  engine.state.social.affinity[hero.id] = LEARN_FROM_FRIEND.affinity;
  heroes = engine.getScreen('social.heroes');
  localRow = heroes.sections[0].rows.find((r) => r.key === `local:${local.id}`);
  heroRow = heroes.sections[0].rows.find((r) => r.key === `hero:${hero.id}`);
  assert.equal(localRow.commands.some((c) => c.id === `appraise:learn:${local.id}`), true);
  assert.equal(heroRow.commands.some((c) => c.id === `appraise:learn:${hero.id}`), true);

  // After learning, direct commands disappear.
  engine.state.ledger.liquid = 1000;
  assert.equal(engine.executeCommand('social.heroes', `appraise:learn:${local.id}`).ok, true);
  heroes = engine.getScreen('social.heroes');
  localRow = heroes.sections[0].rows.find((r) => r.key === `local:${local.id}`);
  heroRow = heroes.sections[0].rows.find((r) => r.key === `hero:${hero.id}`);
  assert.equal(localRow.commands.some((c) => c.id.startsWith('appraise:learn:')), false);
  assert.equal(heroRow.commands.some((c) => c.id.startsWith('appraise:learn:')), false);
});

test('item-appraisal level 0 error guides players to learning paths while preserving code', () => {
  const engine = newGame('item-guide');
  const state = engine.state;
  const cityId = state.player.currentCityId;
  const appraisable = ITEMS.find((item) => isItemAppraisable(item) && !item.curio);
  assert.ok(appraisable, 'expected an appraisable non-curio item');
  state.bag[cityId] = { ...(state.bag[cityId] ?? {}), [appraisable.id]: 1 };
  const res = appraiseItemSelf(state, appraisable.id, { appraisalLevel: 0 });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'item_appraise.level_low');
  assert.match(res.message, /Đạo Pháp/);
  assert.match(res.message, /40/);
});

test('dao-passives panel is DOM-safe and stylesheet follows semantic token hygiene', async () => {
  const js = await read('public/js/dao-passives-panel.js');
  const css = await read('public/styles/dao-passives.css');
  assert.doesNotMatch(js, /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/);
  assert.match(js, /export function renderDaoPassivesPanel\(/);
  assert.doesNotMatch(css, /#[\da-f]{3,8}\b/i);
  assert.doesNotMatch(css, /999px/i);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});
