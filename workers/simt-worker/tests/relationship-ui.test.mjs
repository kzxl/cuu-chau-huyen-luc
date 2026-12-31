import test from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { localNpcsForCity, PORTRAIT_ARCHETYPES, portraitForHero, portraitVariant } from '../src/modules/local-npcs.js';

function newGame() {
  return SimEngine.createNew({ campaignId: 'rel', name: 'Lâm Trần', scenarioCode: '184', seed: 77 });
}

function withRelations() {
  const e = newGame();
  const { social, worldSim } = e.state;
  social.affinity = { 1: 12, 2: 45, 3: 72, 4: 50, 5: 65, 6: 90 };
  social.favors = { 7: 10 };
  social.retainers = [{ npcId: 3, code: 'x', nameVi: 'Môn Đồ', titleVi: '', skillCode: '', recruitedDay: 0, loyalty: 70 }];
  worldSim.npcStates[4].grudge = 70;
  worldSim.npcStates[6].grudge = 80;
  worldSim.lineage.spouseNpcId = 6;
  worldSim.lineage.spouseNameVi = HERO_NPCS.find((h) => h.id === 6).nameVi;
  return e;
}

function groupingsOf(engine) {
  const [section] = engine.getScreen('social.heroes').sections;
  return { rows: section.rows, root: section.root, by: Object.fromEntries(section.groupings.map((g) => [g.key, g.groups])) };
}

test('Every hero sits in exactly one group on both axes and the counts match', () => {
  for (const engine of [newGame(), withRelations()]) {
    const { rows, by } = groupingsOf(engine);
    const localCount = localNpcsForCity(engine.state.player.currentCityId).length;
    assert.equal(rows.length, HERO_NPCS.length + localCount);
    assert.equal(rows.filter((r) => r.key.startsWith('hero:')).length, HERO_NPCS.length);
    for (const axis of ['relation', 'faction']) {
      const keys = by[axis].map((g) => g.key);
      assert.equal(new Set(keys).size, keys.length);
      assert.equal(by[axis].reduce((sum, g) => sum + g.count, 0), rows.length);
      for (const row of rows) assert.ok(keys.includes(row.groupKeys[axis]), `${row.title} has no ${axis} group`);
      for (const g of by[axis]) assert.equal(rows.filter((r) => r.groupKeys[axis] === g.key).length, g.count);
    }
  }
});

test('The strongest relation decides the group', () => {
  const { rows } = groupingsOf(withRelations());
  const groupOf = (id) => rows.find((r) => r.key === `hero:${id}`).groupKeys.relation;
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map(groupOf), ['known', 'friend', 'disciple', 'nemesis', 'friend', 'family', 'known', 'stranger']);
});

test('Strangers start open only while the player knows nobody', () => {
  const fresh = groupingsOf(newGame());
  assert.deepEqual(fresh.by.relation.map((g) => [g.key, g.isOpen]), [['stranger', true]]);
  assert.equal(fresh.root.name, 'Lâm Trần');
  const known = groupingsOf(withRelations()).by.relation;
  assert.deepEqual(known.filter((g) => !g.isOpen).map((g) => g.key), ['stranger']);
});

test('Factions group heroes by their own faction', () => {
  const { rows, by } = groupingsOf(newGame());
  assert.ok(by.faction.length > 1);
  for (const hero of HERO_NPCS) {
    assert.equal(rows.find((r) => r.key === `hero:${hero.id}`).groupKeys.faction, `faction:${hero.factionId}`);
  }
});

test('Every shared portrait code has a picture and a half-body bust', async () => {
  const codes = PORTRAIT_ARCHETYPES.flatMap((code) => [0, 1, 2].map((variant) => portraitVariant(code, variant)));
  for (const code of codes) {
    await access(new URL(`../public/assets/scenes/portraits/${code}.webp`, import.meta.url));
    await access(new URL(`../public/assets/scenes/portraits/bust/${code}.webp`, import.meta.url));
  }
});

test('Every named hero has a unique face and bust', async () => {
  for (const hero of HERO_NPCS) {
    await access(new URL(`../public/assets/scenes/portraits/${hero.code}.webp`, import.meta.url));
    await access(new URL(`../public/assets/scenes/portraits/bust/${hero.code}.webp`, import.meta.url));
  }
});

test('NPC detail panel shows the half-body bust while lists keep the round face', async () => {
  const renderer = await import('node:fs/promises').then((fs) => fs.readFile(new URL('../public/js/screen-renderer.js', import.meta.url), 'utf8'));
  const utils = await import('node:fs/promises').then((fs) => fs.readFile(new URL('../public/js/dom-utils.js', import.meta.url), 'utf8'));
  assert.match(utils, /export function bustPortrait/);
  assert.match(utils, /portraits\/bust\//);
  assert.match(renderer, /bustPortrait\(row\.portrait, row\.title\)/);
  assert.match(renderer, /portrait\(row\.portrait, row\.title\)/);
});

test('Family tree shows only people from the save, at most four below the player', () => {
  const alone = newGame().getScreen('lineage.family').familyTree;
  assert.equal(alone.spouse, null);
  assert.deepEqual(alone.below, []);
  assert.ok(alone.emptyText);

  const e = withRelations();
  e.state.worldSim.lineage.heirs = [1, 2, 3].map((id) => ({ id, nameVi: `Đệ Tử ${id}`, age: 12, talent: 60, realmExp: 10 }));
  e.state.social.retainers.push({ npcId: 8, nameVi: 'Người Thứ Năm', titleVi: '' });
  const tree = e.getScreen('lineage.family').familyTree;
  assert.equal(tree.spouse.portrait, portraitForHero(HERO_NPCS.find((h) => h.id === 6)));
  assert.equal(tree.below.length + tree.hiddenCount, 5);
  assert.ok(tree.below.length <= 4);
});

test('Ranking marks exactly one row as the player, in rank order, also inside the chronicle hub', () => {
  const e = newGame();
  for (const id of ['society.rankings', 'world.chronicle']) {
    const section = e.getScreen(id).sections.find((s) => s.viewMode === 'RankingBoard');
    assert.deepEqual(section.rows.map((r) => r.rank), section.rows.map((_, i) => i + 1));
    const own = section.rows.filter((r) => r.isSelf);
    assert.equal(own.length, 1);
    assert.equal(own[0].title, 'Lâm Trần');
  }
});
