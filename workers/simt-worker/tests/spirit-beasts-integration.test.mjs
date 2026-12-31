import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { payLiquid } from '../src/core/ledger.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import { WILD_LAIRS } from '../src/modules/bestiary-data.js';
import {
  ensureBeastsState,
  evolveBeast,
  feedBeast,
  recordTameableBeast,
  tamePendingBeast,
} from '../src/modules/spirit-beasts.js';
import { evaluateAndUnlockTitles, recordResistanceXp } from '../src/modules/resistances-titles.js';

const BEAST_HEADING = 'Linh Thú Ngự Linh';
const TRIALS_HEADING = 'Kháng Tính & Đạo Hiệu';

function newGame(id, seed = 23) {
  return SimEngine.createNew({ campaignId: id, scenarioCode: '184', seed, startCityId: 5 });
}

function cityBag(e) {
  const cityId = e.state.player.currentCityId ?? 1;
  if (!e.state.bag) e.state.bag = {};
  if (!e.state.bag[cityId]) e.state.bag[cityId] = {};
  return e.state.bag[cityId];
}

function bagQty(e, itemId) {
  const bag = cityBag(e);
  return Number(bag[itemId] ?? bag[String(itemId)] ?? 0);
}

function giveItem(e, itemId, qty) {
  const bag = cityBag(e);
  bag[itemId] = bagQty(e, itemId) + qty;
}

function freshen(e) {
  e.state.player.stamina = e.state.player.maxStamina ?? 100;
  e.state.player.fatigue = 0;
}

function injectPending(e, species, element = 'mộc') {
  const beasts = ensureBeastsState(e.state);
  beasts.pendingEncounter = {
    sourceKey: `test:${species}`,
    familyCode: null,
    biomeCode: 'forest',
    element,
    species,
    expiresDay: (e.state.clock.dayIndex ?? 0) + 5,
  };
}

function run(e, screenId, commandId) {
  const r = e.executeCommand(screenId, commandId);
  assert.equal(r.ok, true, `${commandId}: ${r.message}`);
  return r;
}

function beastSectionsOf(screen) {
  return (screen.sections || []).filter((s) => s.heading === BEAST_HEADING || s.heading === TRIALS_HEADING);
}

test('fresh mortal keeps beast/resistance/title sections hidden and Dao Than invariants intact', () => {
  const e = newGame('beast_declutter');
  const cult = e.getScreen('self.cultivation');
  assert.deepEqual(cult.filterChips.map((c) => c.key), ['tu', 'path', 'destiny']);
  const tuRows = cult.sections.flatMap((s) => s.rows || []).filter((r) => (r.tags || []).includes('tu'));
  assert.ok(tuRows.length >= 4 && tuRows.length <= 6, `tu rows ${tuRows.length}`);

  const trials = cult.sections.find((s) => s.heading === TRIALS_HEADING);
  assert.ok(trials, 'cultivation hub carries the resistances/titles section');
  assert.equal(trials.rows.length, 0);
  assert.equal(trials.isHiddenWhenEmpty, true);

  const sheet = cult.characterSheet;
  assert.equal(sheet.attributes.length, 8);
  assert.equal(sheet.bars.length, 5);
  assert.equal(sheet.vitals.length, 3);
  assert.equal(sheet.gear.length, 7);
  assert.ok(sheet.root);
  assert.equal(sheet.beasts.hasAny, false);
  assert.equal(sheet.resistancesTitles.hasAny, false);

  for (const screenId of ['military.arena', 'trade.estate']) {
    const screen = e.getScreen(screenId);
    for (const sec of beastSectionsOf(screen)) {
      assert.equal(sec.rows.length, 0, `${screenId} ${sec.heading}`);
      assert.equal(sec.isHiddenWhenEmpty, true);
    }
  }
  const arenaBeasts = e.getScreen('military.arena').sections.find((s) => s.heading === BEAST_HEADING);
  assert.ok(arenaBeasts, 'arena carries the hidden beast section');
});

test('wilderness win -> tame -> feed -> venom_immune -> Hidden Mythic void_dream_spider; Song Thu Hop Kich', () => {
  const e = newGame('beast_chain', 31);
  e.state.cultivation.realmTier = 5;
  e.state.cultivation.daoPath = 'beast';
  e.state.cultivation.spiritQi = 200;
  e.state.player.attributes.war = 500;

  const lair = WILD_LAIRS[0];
  let found = false;
  for (let trip = 0; trip < 14 && !found; trip += 1) {
    freshen(e);
    run(e, 'world.chronicle', `wild:enter:lair:${lair.code}`);
    let steps = 0;
    while (e.state.activeSession && steps < 10) {
      steps += 1;
      freshen(e);
      const choice = e.state.activeSession.choices[0];
      assert.ok(choice, 'wild session must offer choices');
      run(e, 'world.chronicle', choice.commandId);
    }
    found = Boolean(e.state.player.beasts?.pendingEncounter);
    if (!found) e.advanceDays(1);
  }
  assert.ok(found, 'a wilderness victory records a tameable beast');
  assert.ok((e.state.cultivation.titleStats?.wildWins ?? 0) >= 1);

  e.state.cultivation.spiritQi = 200;
  const tame = run(e, 'self.cultivation', 'beast:tame');
  assert.match(tame.message, /kết khế/i);
  const beasts = e.state.player.beasts;
  assert.equal(beasts.roster.length, 1);
  assert.equal(beasts.roster[0].deployed, true);
  assert.equal(e.state.cultivation.titleStats.beastsTamed, 1);

  giveItem(e, 21, 1);
  injectPending(e, 'spider');
  run(e, 'self.cultivation', 'beast:tame_amber');
  const spider = beasts.roster.find((b) => b.speciesCode === 'spider');
  assert.ok(spider);
  assert.equal(spider.deployed, true, 'beast path deploys a second beast');

  const duo = computeCombatBreakdown(e.state);
  assert.equal(duo.beastDeployedCount, 2);
  assert.equal(duo.beastDuoSynergy, 10);
  assert.ok(duo.beastBonus > 0);
  freshen(e);
  e.state.player.currentCityId = 5; // the king's city
  const duel = run(e, 'military.arena', 'fight:1:steady');
  assert.match(duel.message, /Song Thú Hợp Kích/);
  assert.equal(duel.clash.beasts.length, 2);
  freshen(e);
  e.state.player.currentCityId = 25; // the king's city
  const pathFight = run(e, 'military.arena', 'fight:2:path');
  assert.match(pathFight.message, /Linh thú trợ trận, \+14 lực/);

  giveItem(e, 47, 16);
  giveItem(e, 44, 17);
  for (let i = 0; i < 16; i += 1) run(e, 'self.cultivation', `beast:feed:${spider.id}:47`);
  for (let i = 0; i < 4; i += 1) run(e, 'self.cultivation', `beast:feed:${spider.id}:44`);
  assert.equal(spider.level, 10);
  assert.ok(spider.traits.includes('venom_fang'));
  assert.equal(spider.voidCatalyst, true);
  assert.ok(e.state.cultivation.resistances.poison.lv >= 3);
  assert.ok(e.state.cultivation.titles.venom_immune, 'venom_immune unlocked from poison resistance');

  run(e, 'self.cultivation', `beast:evolve:${spider.id}:shadow_venom_spider`);
  assert.equal(spider.formCode, 'shadow_venom_spider');
  assert.equal(spider.level, 1);
  assert.equal(e.state.cultivation.titleStats.evolutionsDone, 1);
  for (let i = 0; i < 13; i += 1) run(e, 'self.cultivation', `beast:feed:${spider.id}:44`);
  assert.equal(spider.level, 15);

  const powerBefore = spider.basePower;
  const bonusBefore = computeCombatBreakdown(e.state).beastBonus;
  const evolved = run(e, 'self.cultivation', `beast:evolve:${spider.id}:void_dream_spider`);
  assert.match(evolved.message, /tiến hóa/i);
  assert.equal(spider.formCode, 'void_dream_spider');
  assert.equal(spider.nameVi, 'Hư Không Mộng Chu');
  assert.equal(spider.level, 1);
  assert.ok(spider.traits.includes('venom_fang'), 'traits survive evolution');
  assert.equal(spider.basePower, powerBefore + 28);
  assert.ok(computeCombatBreakdown(e.state).beastBonus >= bonusBefore);

  const sheet = e.getScreen('self.cultivation').characterSheet;
  assert.equal(sheet.beasts.hasAny, true);
  assert.equal(sheet.beasts.beasts.length, 2);
  assert.equal(sheet.resistancesTitles.hasAny, true);
  assert.ok(sheet.resistancesTitles.titles.some((t) => t.code === 'venom_immune'));
  const trials = e.getScreen('self.cultivation').sections.find((s) => s.heading === TRIALS_HEADING);
  assert.ok(trials.rows.length > 0);
  assert.ok(trials.rows.every((r) => (r.tags || []).includes('destiny')));
});

test('guardian beast intercepts an arena defeat wound; Perseverance turns major into minor for 12 qi', () => {
  const e = newGame('beast_guard', 41);
  e.state.player.attributes.war = 0;
  e.state.cultivation.realmTier = 0;
  giveItem(e, 21, 1);
  injectPending(e, 'stone_guardian', 'thổ');
  run(e, 'self.cultivation', 'beast:tame_amber');
  const guard = e.state.player.beasts.roster[0];
  assert.equal(guard.role, 'guardian');
  assert.equal(guard.deployed, true);

  freshen(e);
  const woundsBefore = (e.state.player.wounds || []).length;
  e.state.player.currentCityId = 19; // the king's city
  const loss = run(e, 'military.arena', 'fight:5:steady');
  assert.match(loss.message, /áp đảo/);
  assert.match(loss.message, /chắn thương thay chủ/);
  const wounds = e.state.player.wounds || [];
  assert.equal(wounds.length, woundsBefore + 1);
  assert.equal(wounds[wounds.length - 1].severity, 'minor', 'major wound downgraded by guardian');
  assert.equal(e.state.cultivation.resistances.pain.xp, 10);
  assert.equal(e.state.cultivation.titleStats.woundsEndured, 1);

  guard.injuredUntilDay = 0; // isolate the Perseverance check from guardian recovery timing
  run(e, 'self.cultivation', `beast:deploy:${guard.id}`);
  assert.equal(guard.deployed, false);
  e.state.cultivation.titles = { ...e.state.cultivation.titles, wound_endurer: { unlockedDay: 0 } };
  e.state.cultivation.spiritQi = 40;
  freshen(e);
  e.state.player.currentCityId = 42; // the king's city
  const loss2 = run(e, 'military.arena', 'fight:6:steady');
  assert.match(loss2.message, /Nhẫn Nại Đạo Ấn/);
  assert.equal(e.state.cultivation.spiritQi, 28);
  const after = e.state.player.wounds || [];
  assert.equal(after[after.length - 1].severity, 'minor');
});

test('Dong Phu beastPen grants passive beast EXP and harvests Yeu Bi / Doc Nang', () => {
  const e = newGame('beast_pen', 53);
  e.state.cultivation.realmTier = 1;
  payLiquid(e.state, 20000, 'TEST.FUND', 'Quỹ thử nghiệm', 'core');
  giveItem(e, 45, 10);
  run(e, 'trade.estate', 'abode:found');
  assert.equal(e.state.abode.facilities.beastPen, 0);
  assert.equal(e.state.abode.storedBeastMats, 0);
  run(e, 'trade.estate', 'abode:upgrade:beastPen');
  run(e, 'trade.estate', 'abode:upgrade:beastPen');
  assert.equal(e.state.abode.facilities.beastPen, 2);
  assert.equal(bagQty(e, 45), 6);

  giveItem(e, 21, 1);
  injectPending(e, 'wolf');
  run(e, 'self.cultivation', 'beast:tame_amber');
  const wolf = e.state.player.beasts.roster[0];
  const xpBefore = wolf.level * 100 + wolf.xp;

  e.advanceDays(8);
  assert.equal(e.state.abode.storedBeastMats, 4);
  assert.equal(wolf.level * 100 + wolf.xp - xpBefore, 6 * 2 * 8);

  const hideBefore = bagQty(e, 45);
  const sacBefore = bagQty(e, 47);
  const collect = run(e, 'trade.estate', 'abode:collect');
  assert.match(collect.message, /Yêu Bì/);
  assert.equal(bagQty(e, 45) - hideBefore, 4);
  assert.equal(bagQty(e, 47) - sacBefore, 1);
  assert.equal(e.state.abode.storedBeastMats, 0);
});

test('domain helpers never touch state.rngState', () => {
  const e = newGame('beast_rng', 67);
  const s = e.state;
  s.cultivation.realmTier = 3;
  s.cultivation.spiritQi = 100;
  const rngBefore = s.rngState;

  const enc = recordTameableBeast(s, { sourceKey: 'rng:test', familyCode: 'venom_spider', biomeCode: 'forest', element: 'mộc', isBoss: true, tameBonusPct: 100 });
  assert.equal(enc.encountered, true);
  giveItem(e, 21, 1);
  const tamed = tamePendingBeast(s, { useAmber: true });
  assert.equal(tamed.succeeded, true);
  giveItem(e, 47, 1);
  assert.equal(feedBeast(s, tamed.beast.id, 47).ok, true);
  tamed.beast.level = 10;
  assert.equal(evolveBeast(s, tamed.beast.id, 'sky_web_spider').ok, true);
  recordResistanceXp(s, 'poison', 30);
  evaluateAndUnlockTitles(s);

  assert.equal(s.rngState, rngBefore);
});

test('new modules stay web-pure and avoid the banned currency word', async () => {
  const banned = new RegExp(`(^|[^\\p{L}])${'qu'}${'an'}([^\\p{L}]|$)`, 'iu');
  for (const rel of ['../src/modules/spirit-beasts.js', '../src/modules/resistances-titles.js', '../src/modules/skills/combat.js']) {
    const src = await readFile(new URL(rel, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /from\s+['"]node:/, rel);
    assert.doesNotMatch(src, /\bprocess\./, rel);
    assert.doesNotMatch(src, /\bBuffer\b/, rel);
    assert.doesNotMatch(src, banned, rel);
  }
  const renderer = await readFile(new URL('../public/js/screen-renderer.js', import.meta.url), 'utf8');
  assert.match(renderer, /sheet\.beasts\?\.hasAny/);
  assert.match(renderer, /sheet\.resistancesTitles\?\.hasAny/);
  assert.doesNotMatch(renderer, banned);
});
