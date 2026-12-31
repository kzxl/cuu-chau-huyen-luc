import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { RECIPES } from '../src/modules/economy-data.js';
import { getEffectiveLifespan } from '../src/core/state.js';
import fs from 'node:fs';
import { WILD_LAIRS } from '../src/modules/bestiary-data.js';
import { discoverWildLair } from '../src/modules/wilderness.js';
import {
  computeAbodeSynergies,
  consumeFieldFormationForCombat,
  getActiveSpiritDiskBonus,
  renderAbodeQueueSynergySection,
  renderTacticsAvatarSection
} from '../src/modules/tactics-avatar-queue.js';
import { buildLifeSummary, getPastLivesView, renderReincarnationSection } from '../src/modules/reincarnation.js';

function engine(name = 'Kiểm Định') {
  return SimEngine.createNew({ campaignId: `tier-a-${name}`, name, scenarioCode: '184', seed: 73, startCityId: 1 });
}

test('Tier A wiring: portable disks route through SimEngine and preserve duplicate flags', () => {
  const e = engine();
  e.state.bag[1][43] = 2;
  assert.equal(e.executeCommand('self.cultivation', 'tactics:arm:spirit_disk').ok, true);
  assert.equal(e.state.bag[1][43], undefined);
  assert.equal(e.state.player.tactics.spiritDiskExpiresDay, e.state.clock.dayIndex + 7);
  assert.equal(e.executeCommand('self.cultivation', 'tactics:disarm').ok, true);
  assert.equal(e.state.bag[1][43], 2);
  e.state.bag[1][39] = 1; e.state.bag[1][40] = 1;
  e.state.cultivation.realmTier = 1;
  assert.equal(e.executeCommand('self.cultivation', 'tactics:arm:kill_array').ok, true);
  assert.equal(e.state.player.tactics.activeFormation, 'kill_array');
  const gate = e.state.worldSim.gates[0];
  assert.equal(e.executeCommand('world.realms', `gate:enter:${gate.id}`).ok, true);
  const clash = e.executeCommand('world.realms', 'gate:act:advance');
  assert.equal(clash.ok, true, clash.message);
  assert.equal(e.state.player.tactics.activeFormation, null);
  assert.match(clash.message, /Xích Lôi Sát Trận/);
});

test('Tier A wiring: all abode synergies and queued production are visible and ticked', () => {
  const e = engine();
  e.state.abode = {
    founded: true, cityId: 1, nameVi: 'Động Phủ Kiểm Định', assignedRetainerIds: [],
    facilities: { pillRoom: 2, herbGarden: 2, spiritArray: 2, wardArray: 2, beastPen: 2 }
  };
  e.state.bag[1] = Object.fromEntries(RECIPES.flatMap((recipe) => (recipe.ingredients || []).map((part) => [part.itemId, 99])));
  const recipe = RECIPES[0];
  e.state.player.alchemy = { ...(e.state.player.alchemy ?? {}), learnedRecipeIds: [recipe.id], mustLearn: true };
  assert.equal(e.executeCommand('trade.estate', `tactics:queue_craft:${recipe.id}`).ok, true);
  const screen = e.getScreen('trade.estate');
  assert.deepEqual(screen.filterChips.map((chip) => chip.key), ['all', 'abode', 'vein', 'farm', 'vault']);
  const synergy = screen.sections.find((section) => section.heading.includes('Linh Phường'));
  assert.equal(synergy.isHiddenWhenEmpty, true);
  assert.ok(synergy.rows.some((row) => row.key === 'synergy:grand_abode'));
  e.advanceDays(2);
  assert.equal(e.state.abode.craftQueue[0].daysLeft, 0);
  assert.equal(e.executeCommand('trade.estate', 'tactics:collect_queue').ok, true);
});

test('Tier A wiring: avatar commissions tick for three days and Thế Kiếp consumes the avatar', () => {
  const e = engine();
  e.state.player.puppets = { active: [{ id: 8, nameVi: 'Hồn Khôi · Huyền Lang', rank: 'B', power: 20, deployed: true }] };
  e.state.bag[1][19] = 1;
  e.state.cultivation.methods = { primary: 'basic_qi_breath', aux: [], learned: { basic_qi_breath: { code: 'basic_qi_breath', layer: 1, xp: 0 } } };
  assert.equal(e.executeCommand('self.cultivation', 'tactics:promote_avatar:8:19').ok, true);
  const method = e.executeCommand('self.cultivation', 'tactics:avatar_method:basic_qi_breath');
  assert.equal(method.ok, true, method.message);
  e.state.commissions = [{ id: 91, titleVi: 'Thử Nghiệm', status: 'open', rewardCash: 20, rewardFame: 2 }];
  assert.equal(e.executeCommand('self.cultivation', 'tactics:avatar_commission:91').ok, true);
  e.advanceDays(3);
  assert.equal(e.state.commissions[0].status, 'done');
  assert.equal(e.state.cultivation.methods.learned.basic_qi_breath.xp, 12);
  e.state.cultivation.cultivationExp = 1000;
  assert.equal(e.executeCommand('self.cultivation', 'tribulation:start:steady').ok, true);
  const scoreBefore = e.state.activeSession.accumulatedScore;
  assert.equal(e.executeCommand('self.cultivation', 'tribulation:act:sacrifice_avatar').ok, true);
  assert.equal(e.state.player.avatar, null);
  assert.equal(e.state.activeSession.accumulatedScore, scoreBefore + 26);
});

test('Tier A wiring: life summary records a life and rebirth spends boons while preserving history', () => {
  const e = engine('Lâm Phong');
  e.state.cultivation.realmTier = 5;
  e.state.player.destinyPoints = 3;
  const preview = e.executeCommand('self.cultivation', 'reincarnate:preview_life');
  assert.equal(preview.ok, true);
  assert.equal(preview.lifeSummary.nameVi, 'Lâm Phong');
  const ended = e.executeCommand('self.cultivation', 'reincarnate:end_life');
  assert.equal(ended.ok, true);
  assert.equal(ended.reincarnationView.pastLives.length, 1);
  const pointsBefore = e.state.reincarnation.points;
  assert.ok(pointsBefore >= 95);
  const reborn = e.executeCommand('self.cultivation', `reincarnate:rebirth:boon_destiny_pts,boon_destiny_pts,boon_lifespan|name=${encodeURIComponent('Minh Đạo')}`);
  assert.equal(reborn.ok, true);
  assert.equal(e.state.reincarnation.lifeNumber, 2);
  assert.equal(e.state.reincarnation.pastLives.length, 1);
  assert.equal(e.state.player.destinyPoints, 5);
  assert.equal(e.state.player.name, 'Minh Đạo');
  assert.equal(getEffectiveLifespan(e.state).maxYears, 95);
  assert.equal(e.state.reincarnation.points, pointsBefore - 95);
  assert.equal(e.executeCommand('self.cultivation', 'reincarnate:rebirth:boon_lifespan').ok, false);
  assert.equal(e.state.reincarnation.lifeNumber, 2);
});

test('Tier A screen invariants stay fixed on a fresh mortal save', () => {
  const e = engine();
  const cultivation = e.getScreen('self.cultivation');
  assert.deepEqual(cultivation.filterChips.map((chip) => chip.key), ['tu', 'path', 'destiny']);
  const tuRows = cultivation.sections.flatMap((section) => section.rows || []).filter((row) => (row.tags || []).includes('tu'));
  assert.ok(tuRows.length >= 4 && tuRows.length <= 6, `found ${tuRows.length} tu rows`);
  const estate = e.getScreen('trade.estate');
  assert.deepEqual(estate.filterChips.map((chip) => chip.key), ['all', 'abode', 'vein', 'farm', 'vault']);
  assert.equal(cultivation.sections.find((section) => section.heading === 'Trận Bàn & Phân Thân')?.isHiddenWhenEmpty, true);
  assert.equal(cultivation.sections.find((section) => section.heading === 'Luân Hồi & Phù Sinh Lục')?.isHiddenWhenEmpty, true);
  assert.equal(estate.sections.find((section) => section.heading.includes('Linh Phường'))?.isHiddenWhenEmpty, true);
});

test('Lifespan expiry opens reincarnation without heirs and keeps forced inheritance with heirs', () => {
  const alone = engine('Độc Hành');
  alone.state.cultivation.ageYears = getEffectiveLifespan(alone.state).maxYears - 1;
  alone.state.cultivation.ageDayCarry = 359;
  const expired = alone.advanceDays(1);
  assert.ok(alone.state.reincarnation.pendingDeath);
  assert.equal(expired.lifeSummary.causeVi, 'Thọ nguyên đã tận');

  const lineage = engine('Có Truyền Nhân');
  lineage.state.worldSim.lineage.heirs = [{ id: 5, nameVi: 'Người Kế Thừa', talent: 70, realmExp: 20, age: 18 }];
  lineage.state.cultivation.ageYears = getEffectiveLifespan(lineage.state).maxYears - 1;
  lineage.state.cultivation.ageDayCarry = 359;
  lineage.advanceDays(1);
  assert.equal(lineage.state.reincarnation?.pendingDeath ?? null, null);
  assert.equal(lineage.state.player.name, 'Người Kế Thừa');
});

test('Tier A wiring: kill_array is consumed by a Wilderness pack clash and spirit_disk needs a duplicated flag', () => {
  const e = engine('Dã Ngoại');
  e.state.bag[1][43] = 1;
  assert.equal(e.executeCommand('self.cultivation', 'tactics:arm:spirit_disk').ok, false, 'spirit_disk needs [43, 43]');
  e.state.bag[1][43] = 2;
  assert.equal(e.executeCommand('self.cultivation', 'tactics:arm:spirit_disk').ok, true);
  assert.equal(getActiveSpiritDiskBonus(e.state).expBonusPct, 18);

  e.state.bag[1][39] = 1; e.state.bag[1][40] = 1;
  e.state.cultivation.realmTier = 1;
  assert.equal(e.executeCommand('self.cultivation', 'tactics:arm:kill_array').ok, true);
  discoverWildLair(e.state, WILD_LAIRS[0].id);
  const enter = e.executeCommand('world.chronicle', `wild:enter:lair:${WILD_LAIRS[0].code}`);
  assert.equal(enter.ok, true, enter.message);
  e.state.activeSession.encounter = { kind: 'pack', resolved: false };
  const fight = e.executeCommand('world.chronicle', 'wild:act:fight');
  assert.equal(fight.ok, true, fight.message);
  assert.equal(e.state.player.tactics.activeFormation, null);
  assert.match(fight.message, /Xích Lôi Sát Trận/);
});

test('Tier A fresh mortal hides empty tactics, reincarnation and abode queue sections', () => {
  const e = engine('Phàm Nhân');
  for (const id of [39, 40, 41, 42, 43]) delete e.state.bag[1][id];
  assert.equal(renderTacticsAvatarSection(e.state).rows.length, 0);
  assert.equal(renderReincarnationSection(e.state).rows.length, 0);
  assert.equal(renderAbodeQueueSynergySection(e.state).rows.length, 0);
  const cultivation = e.getScreen('self.cultivation');
  for (const heading of ['Trận Bàn & Phân Thân', 'Luân Hồi & Phù Sinh Lục']) {
    const section = cultivation.sections.find((s) => s.heading === heading);
    if (!section) continue; // empty hidden sections may be pruned before reaching the client
    assert.equal(section.isHiddenWhenEmpty, true);
    assert.equal(section.rows.length, 0);
  }
  const journal = e.getScreen('self.journal');
  assert.ok(journal.commands.some((c) => c.id === 'reincarnate:preview_life'));
});

test('Tier A pure helpers never touch rngState; modules stay web-pure and free of the banned currency word', () => {
  const e = engine('Thuần Tịnh');
  e.state.abode = { founded: true, cityId: 1, nameVi: 'Động Phủ', assignedRetainerIds: [], facilities: { pillRoom: 2, herbGarden: 2, spiritArray: 2, wardArray: 1, beastPen: 1 } };
  e.state.bag[1][39] = 1; e.state.bag[1][40] = 1;
  e.state.cultivation.realmTier = 1;
  assert.equal(e.executeCommand('self.cultivation', 'tactics:arm:kill_array').ok, true);
  const before = JSON.stringify(e.state.rngState);
  const synergies = computeAbodeSynergies(e.state);
  assert.deepEqual(synergies.activeSynergies.map((s) => s.code), ['alchemy_garden', 'spirit_ward', 'beast_garden', 'grand_abode']);
  getActiveSpiritDiskBonus(e.state);
  renderTacticsAvatarSection(e.state);
  renderAbodeQueueSynergySection(e.state);
  const summary = buildLifeSummary(e.state);
  getPastLivesView(e.state);
  assert.equal(consumeFieldFormationForCombat(e.state).active, true);
  assert.equal(JSON.stringify(e.state.rngState), before);

  for (const file of ['../src/modules/tactics-avatar-queue.js', '../src/modules/reincarnation.js']) {
    const src = fs.readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /from\s+['"]node:|\bprocess\.|\bBuffer\b|require\(/);
    assert.doesNotMatch(src, /\bquan\b/i);
  }
  const rendered = JSON.stringify([summary, renderAbodeQueueSynergySection(e.state), getPastLivesView(e.state)]);
  assert.doesNotMatch(rendered, /\bquan\b|\bNaN\b|\bundefined\b/i);
});

