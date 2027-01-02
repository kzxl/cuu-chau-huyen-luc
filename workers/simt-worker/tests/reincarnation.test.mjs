import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  PATH_MULTIPLIERS, REINCARNATION_BOONS, LIFE_ACHIEVEMENTS, PAST_LIVES_CAP, DEATH_CAUSES,
  ensureReincarnationState, buildLifeSummary, triggerLifeEnd, confirmReincarnation, getPastLivesView,
  previewReincarnationCommand, executeReincarnationCommand, renderReincarnationSection, evaluateLifeAchievements
} from '../src/modules/reincarnation.js';

const SRC_PATH = fileURLToPath(new URL('../src/modules/reincarnation.js', import.meta.url));

function makeState(overrides = {}) {
  return {
    meta: { campaignId: 'c1', name: 'Lâm Phong' },
    clock: { year: 184, month: 1, day: 1, dayIndex: 100 },
    player: { name: 'Lâm Phong', currentCityId: 1, stamina: 40, maxStamina: 150, fatigue: 30, stress: 20, fame: 50, wounds: [{ id: 1 }], destinyPoints: 1 },
    cultivation: {
      realmTier: 0, subStage: 0, cultivationExp: 0, spiritQi: 30, foundation: 80, heartDemon: 0, pillToxicity: 0,
      breakthroughAttempts: 0, realmQualities: [], daoPath: null, rootGrade: 1, daoInsights: 0, ageYears: 60, ageDayCarry: 0,
      lifespanPenalty: 0, generation: 1, experiencePoints: 100
    },
    ledger: { liquid: 5000, safe: 0, nextId: 1, entries: [] },
    social: { retainers: [], learnedSkills: [], equippedSkills: [], skillMastery: {} },
    court: { sectId: 1, officeRank: 0 },
    arena: { wins: 0, challengeCooldowns: { a: 5 } },
    worldSim: { lineage: { spouseNpcId: null } },
    chronicle: [],
    activeSession: { kind: 'x' },
    rngState: 987654321,
    ...overrides
  };
}

const itemByCode = (summary, code) => summary.scoreItems.find((i) => i.code === code);

test('PATH_MULTIPLIERS, boons, and achievements catalogs match spec', () => {
  assert.deepEqual(PATH_MULTIPLIERS.obey_heaven, { labelVi: 'Thuận Thiên', mult: 0.75 });
  assert.equal(PATH_MULTIPLIERS.default.mult, 1.0);
  assert.equal(PATH_MULTIPLIERS.sword.mult, 1.1);
  assert.equal(Object.keys(PATH_MULTIPLIERS).length, 10);
  assert.equal(REINCARNATION_BOONS.length, 11);
  assert.ok(Object.isFrozen(REINCARNATION_BOONS));
  assert.ok(REINCARNATION_BOONS.every((b) => Object.isFrozen(b)));
  const costs = Object.fromEntries(REINCARNATION_BOONS.map((b) => [b.code, b.cost]));
  assert.deepEqual(costs, {
    boon_root_plus: 60, boon_destiny_pts: 40, boon_wealth: 35, boon_keep_method: 80,
    boon_keep_skill: 60, boon_dao_insight: 50, boon_beast_egg: 70, boon_lifespan: 55,
    boon_heirloom_weapon: 75, boon_meridian_imprint: 65, boon_ascended_dao: 90
  });
  assert.ok(LIFE_ACHIEVEMENTS.length >= 16);
  assert.equal(new Set(LIFE_ACHIEVEMENTS.map((a) => a.code)).size, LIFE_ACHIEVEMENTS.length);
});

test('ensureReincarnationState lazily initializes and repairs corrupt data', () => {
  const s = {};
  assert.deepEqual(ensureReincarnationState(s), { lifeNumber: 1, points: 0, totalPointsEarned: 0, pathRecords: {}, pastLives: [], pendingDeath: null });
  const same = ensureReincarnationState(s);
  assert.equal(same, s.reincarnation);

  for (const bad of [null, 42, 'x', [1, 2]]) {
    const t = { reincarnation: bad };
    assert.equal(ensureReincarnationState(t).lifeNumber, 1);
  }

  const corrupt = {
    reincarnation: {
      lifeNumber: -3, points: 'NaN', totalPointsEarned: -1,
      pathRecords: { sword: { realmVi: 'Kim Đan', ageYears: 90, score: 'bad', lifeNumber: 2 }, bogus: { score: 9 }, alchemy: 5 },
      pastLives: [null, { lifeNumber: 1 }, 'x', ...Array.from({ length: 40 }, (_, i) => ({ lifeNumber: i + 2 }))],
      pendingDeath: 'oops'
    }
  };
  const r = ensureReincarnationState(corrupt);
  assert.equal(r.lifeNumber, 1);
  assert.equal(r.points, 0);
  assert.equal(r.totalPointsEarned, 0);
  assert.deepEqual(Object.keys(r.pathRecords), ['sword']);
  assert.equal(r.pathRecords.sword.score, 0);
  assert.equal(r.pastLives.length, PAST_LIVES_CAP);
  assert.equal(r.pastLives.at(-1).lifeNumber, 41);
  assert.equal(r.pendingDeath, null);
});

test('buildLifeSummary: base realm score, qualities, chronicle, and default path', () => {
  const s = makeState();
  s.cultivation.realmTier = 1;
  s.cultivation.subStage = 2;
  s.cultivation.realmQualities = [{ tier: 1, nameVi: 'Luyện Khí', quality: 'Thiên Đạo Phẩm' }, 'Cực Phẩm', 'Thượng Phẩm', { quality: 'Phàm Phẩm' }];
  s.chronicle = Array.from({ length: 25 }, (_, i) => ({ dayIndex: i, title: `T${i}`, narrative: `N${i}` }));
  const sum = buildLifeSummary(s);
  assert.equal(itemByCode(sum, 'realm').delta, 22 + 12);
  assert.deepEqual([0, 1, 2, 3].map((i) => itemByCode(sum, `quality:${i}`).delta), [8, 12, 4, 2]);
  const chron = itemByCode(sum, 'chronicle');
  assert.equal(chron.labelVi, 'Chuyện xưa ×20');
  assert.equal(chron.delta, 60);
  const path = itemByCode(sum, 'path:default');
  assert.equal(path.delta, 0);
  assert.equal(path.tone, 'meta');
  assert.equal(path.labelVi, 'Đạo lộ Phàm Trần (×1)');
  assert.equal(sum.totalScore, 34 + 26 + 60);
  assert.equal(sum.titleVi, 'Một đời của Lâm Phong đã hết');
  assert.equal(sum.causeVi, 'Thọ nguyên đã tận');
  assert.equal(sum.realmFullVi, 'Luyện Khí Hậu Kỳ');
  assert.equal(sum.ageYears, 60);
  assert.equal(sum.lifeNumber, 1);
  assert.equal(sum.recordComparisonVi, 'Kỷ lục đầu tiên của đạo lộ này.');
  assert.equal(sum.previousRecord, null);
  assert.deepEqual(sum.stamp, { pathCode: 'default', pathLabelVi: 'Phàm Trần', isNewRecord: true });
  assert.equal(sum.highlights.length, 5);
  assert.deepEqual(sum.highlights[0], { title: 'T24', text: 'N24' });
  assert.match(sum.worldTitleVi, /^Thiên hạ gọi ngươi: Vô Danh Tán Tu \(/);
  assert.ok(Number.isInteger(sum.totalScore) && sum.totalScore >= 0);
  assert.ok(sum.scoreItems.every((i) => ['gain', 'loss', 'meta'].includes(i.tone)));
});

test('buildLifeSummary: random mode +20% then Thuận Thiên ×0,75 shows explicit loss delta', () => {
  const s = makeState();
  s.cultivation.realmTier = 5;
  s.cultivation.subStage = 3;
  s.cultivation.daoPath = 'obey_heaven';
  const plain = buildLifeSummary(s, { pathMode: 'default' });
  const sub = plain.totalScore;
  const rnd = buildLifeSummary(s, { isRandomMode: true });
  const bonus = itemByCode(rnd, 'random_mode');
  assert.equal(bonus.delta, Math.round(sub * 0.2));
  const path = itemByCode(rnd, 'path:obey_heaven');
  assert.equal(path.labelVi, 'Đạo lộ Thuận Thiên (×0,75)');
  assert.equal(path.tone, 'loss');
  const afterBonus = sub + bonus.delta;
  assert.equal(path.delta, Math.round(afterBonus * 0.75) - afterBonus);
  assert.ok(path.delta < 0);
  assert.equal(rnd.totalScore, afterBonus + path.delta);

  const sword = buildLifeSummary(s, { pathMode: 'sword' });
  const sp = itemByCode(sword, 'path:sword');
  assert.equal(sp.labelVi, 'Đạo lộ Kiếm Tu (×1,1)');
  assert.equal(sp.tone, 'gain');
  assert.equal(buildLifeSummary(s, { pathMode: 'nonsense' }).stamp.pathCode, 'default');
});

test('achievements unlock deterministically from state', () => {
  const s = makeState();
  assert.deepEqual(evaluateLifeAchievements(s), []);
  Object.assign(s.cultivation, { realmTier: 5, breakthroughAttempts: 2, heartDemon: 5, titles: { a: 1, b: 1, c: 1 }, titleStats: { gatesCleared: 2 } });
  s.player.fame = 500;
  s.player.alchemy = { masteryXp: 40 };
  s.player.workshop = { forgeXp: 41 };
  s.player.beasts = { roster: [{ id: 1 }] };
  s.player.puppets = { active: [{ id: 1 }] };
  s.social.retainers = [{ id: 1 }];
  s.court.officeRank = 5;
  s.worldSim.lineage.spouseNpcId = 7;
  const codes = evaluateLifeAchievements(s, { causeVi: 'Đột phá thất bại' }).map((a) => a.code);
  for (const code of ['foundation_city', 'core_forming', 'nascent_soul', 'spirit_severing', 'slay_heart_demon', 'gate_breaker',
    'top_prodigy', 'dao_title_master', 'has_disciple', 'sect_elder', 'sect_ancestor', 'has_spouse', 'dan_master',
    'artifact_master', 'beast_tamer', 'soul_puppeteer', 'dao_perish']) {
    assert.ok(codes.includes(code), `missing ${code}`);
  }
  const sum = buildLifeSummary(s, { causeVi: 'Bỏ mạng dưới thiên kiếp' });
  assert.equal(itemByCode(sum, 'ach:spirit_severing').delta, 45);
  assert.equal(itemByCode(sum, 'ach:dao_perish').delta, 2);
  assert.match(itemByCode(sum, 'ach:foundation_city').labelVi, /^Trúc cơ ở /);

  // Thresholds: heart demon above 10 blocks slay_heart_demon; arena wins alone unlock gate_breaker.
  const t = makeState();
  Object.assign(t.cultivation, { realmTier: 2, breakthroughAttempts: 1, heartDemon: 11 });
  t.arena.wins = 3;
  const tc = evaluateLifeAchievements(t).map((a) => a.code);
  assert.ok(!tc.includes('slay_heart_demon'));
  assert.ok(tc.includes('gate_breaker'));
  assert.ok(!evaluateLifeAchievements(t, { causeVi: 'Thọ nguyên đã tận' }).some((a) => a.code === 'dao_perish'));
});

test('triggerLifeEnd updates path records, points, pendingDeath, chronicle', () => {
  const s = makeState();
  s.cultivation.realmTier = 2;
  const res = triggerLifeEnd(s, { causeVi: 'Đột phá thất bại', deathPlaceVi: 'Thiên Kinh' });
  assert.equal(res.ok, true);
  assert.equal(res.daysAdvanced, 0);
  const r = s.reincarnation;
  assert.equal(res.lifeSummary.stamp.isNewRecord, true);
  assert.equal(res.lifeSummary.deathPlaceVi, 'Thiên Kinh');
  assert.deepEqual(r.pathRecords.default, { realmVi: 'Trúc Cơ Sơ Kỳ', ageYears: 60, score: res.lifeSummary.totalScore, lifeNumber: 1 });
  assert.equal(r.points, res.lifeSummary.totalScore);
  assert.equal(r.totalPointsEarned, res.lifeSummary.totalScore);
  assert.equal(r.pendingDeath, res.lifeSummary);
  assert.equal(r.pastLives.length, 1);
  assert.notEqual(r.pastLives[0], res.lifeSummary);
  assert.equal(s.chronicle.at(-1).title, 'Một đời của Lâm Phong đã hết');
  // Second end while pending is rejected.
  assert.equal(triggerLifeEnd(s).ok, false);
  assert.equal(r.pastLives.length, 1);
});

test('path record only replaced on strictly higher score; comparison line reflects it', () => {
  const s = makeState();
  s.cultivation.realmTier = 3;
  const first = triggerLifeEnd(s).lifeSummary.totalScore;
  assert.equal(confirmReincarnation(s).ok, true);
  // Life 2: weaker (realm 0) => no record.
  const weak = buildLifeSummary(s);
  assert.equal(weak.stamp.isNewRecord, false);
  assert.match(weak.recordComparisonVi, /^Chưa vượt kỷ lục/);
  const second = triggerLifeEnd(s);
  assert.equal(second.lifeSummary.stamp.isNewRecord, false);
  assert.equal(s.reincarnation.pathRecords.default.score, first);
  assert.equal(s.reincarnation.pathRecords.default.lifeNumber, 1);
  confirmReincarnation(s);
  // Life 3: stronger => new record with previous mention.
  s.cultivation.realmTier = 5;
  const strong = triggerLifeEnd(s);
  assert.equal(strong.lifeSummary.stamp.isNewRecord, true);
  assert.deepEqual(strong.lifeSummary.previousRecord, { realmVi: 'Kim Đan Sơ Kỳ', ageYears: 60, score: first, lifeNumber: 1 });
  assert.match(strong.lifeSummary.recordComparisonVi, /^Kỷ lục mới của đạo lộ này \(trước đó: Kim Đan Sơ Kỳ/);
  assert.equal(s.reincarnation.pathRecords.default.lifeNumber, 3);
});

test('pastLives is capped at 24', () => {
  const s = makeState();
  for (let i = 0; i < 30; i += 1) {
    assert.equal(triggerLifeEnd(s).ok, true);
    assert.equal(confirmReincarnation(s).ok, true);
  }
  assert.equal(s.reincarnation.pastLives.length, 24);
  assert.equal(s.reincarnation.pastLives[0].lifeNumber, 7);
  assert.equal(s.reincarnation.lifeNumber, 31);
});

test('chronicle bonus only counts entries from the current life', () => {
  const s = makeState();
  s.chronicle = [{ dayIndex: 10, title: 'A', narrative: 'a' }, { dayIndex: 20, title: 'B', narrative: 'b' }];
  triggerLifeEnd(s);
  confirmReincarnation(s);
  const sum = buildLifeSummary(s);
  assert.equal(itemByCode(sum, 'chronicle'), undefined);
  s.clock.dayIndex = 150;
  s.chronicle.push({ dayIndex: 150, title: 'C', narrative: 'c' });
  assert.equal(itemByCode(buildLifeSummary(s), 'chronicle').labelVi, 'Chuyện xưa ×1');
});

test('confirmReincarnation free rebirth resets life state and preserves reincarnation archive', () => {
  const s = makeState();
  Object.assign(s.cultivation, { realmTier: 4, subStage: 2, cultivationExp: 2000, heartDemon: 40, pillToxicity: 30, daoPath: 'sword', rootGrade: 4, daoInsights: 9, ageYears: 300, realmQualities: ['Thiên'] });
  assert.equal(confirmReincarnation(s).ok, false, 'requires a finished life');
  triggerLifeEnd(s);
  const pts = s.reincarnation.points;
  const res = confirmReincarnation(s, { boonCodes: [], newName: 'Diệp Vân' });
  assert.equal(res.ok, true);
  assert.equal(res.lifeNumber, 2);
  assert.deepEqual(res.appliedBoons, []);
  assert.equal(res.remainingPoints, pts);
  assert.equal(res.daysAdvanced, 0);
  const c = s.cultivation;
  assert.deepEqual(
    { t: c.realmTier, ss: c.subStage, e: c.cultivationExp, f: c.foundation, hd: c.heartDemon, pt: c.pillToxicity, ba: c.breakthroughAttempts, age: c.ageYears, adc: c.ageDayCarry, lp: c.lifespanPenalty, g: c.generation, dp: c.daoPath, rg: c.rootGrade, di: c.daoInsights, hpb: c.hiredProtectorBonus, hpl: c.hiredProtectorLabel, xp: c.experiencePoints, qi: c.spiritQi },
    { t: 0, ss: 0, e: 0, f: 80, hd: 0, pt: 0, ba: 0, age: 18, adc: 0, lp: 0, g: 2, dp: null, rg: 1, di: 0, hpb: 0, hpl: '', xp: 100, qi: 30 }
  );
  assert.equal(s.player.stamina, 150);
  assert.deepEqual([s.player.fatigue, s.player.stress, s.player.fame], [0, 0, 0]);
  assert.deepEqual(s.player.wounds, []);
  assert.equal(s.player.name, 'Diệp Vân');
  assert.equal(s.ledger.liquid, 120);
  assert.deepEqual(s.arena.challengeCooldowns, {});
  assert.equal(s.activeSession, null);
  assert.equal(s.reincarnation.pendingDeath, null);
  assert.equal(s.reincarnation.pastLives.length, 1);
  assert.ok(s.reincarnation.pathRecords.sword);
  assert.equal(s.chronicle.at(-1).title, 'Kiếp thứ 2 · Tái nhập hồng trần');
  assert.equal(res.message, 'Kiếp thứ 2 · Tái nhập hồng trần');
});

test('ascension boon, cause, and achievement are available', () => {
  const s = makeState();
  triggerLifeEnd(s);
  s.reincarnation.points = 90;
  const res = confirmReincarnation(s, { boonCodes: ['boon_ascended_dao'] });
  assert.equal(res.ok, true);
  assert.equal(s.cultivation.daoInsights, 3);
  assert.equal(s.cultivation.foundation, 95);
  assert.equal(s.cultivation.ascendedDaoMark, true);
  assert.equal(DEATH_CAUSES.ascension, 'Phi thăng tiên giới, lưu danh vạn cổ');
  s.ascension = { ascended: true };
  assert.deepEqual(evaluateLifeAchievements(s).filter((a) => a.code === 'ascended_immortal'), [
    { code: 'ascended_immortal', labelVi: 'Phi Thăng Tiên Giới', points: 80 }
  ]);
});

test('confirmReincarnation validates boons: unknown, duplicates, insufficient points', () => {
  const s = makeState();
  triggerLifeEnd(s);
  s.reincarnation.points = 100;
  assert.equal(confirmReincarnation(s, { boonCodes: ['nope'] }).ok, false);
  assert.equal(confirmReincarnation(s, { boonCodes: ['boon_root_plus', 'boon_destiny_pts', 'boon_wealth'] }).ok, false);
  assert.equal(s.reincarnation.lifeNumber, 1, 'failed attempts do not mutate');
  assert.equal(s.reincarnation.points, 100);
  const res = confirmReincarnation(s, { boonCodes: ['boon_root_plus', 'boon_root_plus', ' boon_destiny_pts '] });
  assert.equal(res.ok, true);
  assert.deepEqual(res.appliedBoons.map((b) => b.code), ['boon_root_plus', 'boon_destiny_pts']);
  assert.equal(res.remainingPoints, 0);
  assert.equal(s.cultivation.rootGrade, 2);
  assert.equal(s.player.destinyPoints, 3);
});

test('confirmReincarnation applies all boons with carryover snapshots and stacking lifespan', () => {
  const s = makeState();
  s.cultivation.methods = {
    primary: 'm_a', aux: ['m_b'], discoveryAttempts: 4,
    learned: { m_a: { layer: 7, xp: 50, comprehensionPct: 88, affixes: [1, 2], reforgeCount: 3 }, m_b: { layer: 2 } }
  };
  s.social.learnedSkills = [{ code: 'sk_fire', nameVi: 'Hỏa Long' }, { code: 'sk_ice', nameVi: 'Băng Phong' }];
  s.social.equippedSkills = ['sk_ice', 'sk_fire'];
  s.social.skillMastery = { sk_ice: { rank: 4, xp: 9, uses: 20 } };
  s.player.beasts = { roster: [
    { id: 1, speciesCode: 'wolf', element: 'mộc', basePower: 10, level: 2, tier: 1 },
    { id: 2, speciesCode: 'dragon', element: 'hỏa', basePower: 40, level: 5, tier: 2 }
  ], eggs: [], nextId: 3, pendingEncounter: null };
  s.cultivation.reincarnationLifespanBonus = 15;
  triggerLifeEnd(s);
  s.reincarnation.points = 1000;
  const all = REINCARNATION_BOONS.map((b) => b.code);
  const res = confirmReincarnation(s, { boonCodes: all });
  assert.equal(res.ok, true);
  const totalCost = REINCARNATION_BOONS.reduce((n, b) => n + b.cost, 0);
  assert.equal(res.remainingPoints, 1000 - totalCost);
  const c = s.cultivation;
  assert.equal(c.rootGrade, 2);
  assert.equal(c.daoInsights, 5);
  assert.equal(c.foundation, 100);
  assert.equal(c.reincarnationLifespanBonus, 30, 'lifespan bonus stacks across lives');
  assert.equal(s.player.destinyPoints, 3);
  assert.equal(s.ledger.liquid, 520);
  assert.equal(c.methods.primary, 'm_a');
  assert.deepEqual(Object.keys(c.methods.learned), ['m_a']);
  assert.equal(c.methods.learned.m_a.layer, 1);
  assert.equal(c.methods.learned.m_a.xp, 0);
  assert.equal(c.methods.learned.m_a.comprehensionPct, 88);
  assert.deepEqual(c.methods.aux, []);
  assert.deepEqual(s.social.learnedSkills, [{ code: 'sk_ice', nameVi: 'Băng Phong' }]);
  assert.deepEqual(s.social.equippedSkills, ['sk_ice']);
  assert.equal(s.social.skillMastery.sk_ice.rank, 1);
  assert.deepEqual(s.player.beasts.roster, []);
  assert.equal(s.player.beasts.eggs.length, 1);
  assert.equal(s.player.beasts.eggs[0].species, 'dragon');
  assert.equal(s.player.beasts.eggs[0].element, 'hỏa');

  // Root grade caps at 5.
  s.cultivation.rootGrade = 5;
  triggerLifeEnd(s);
  s.reincarnation.points = 60;
  confirmReincarnation(s, { boonCodes: ['boon_root_plus'] });
  assert.equal(s.cultivation.rootGrade, 2, 'reset to 1 then +1');
});

test('carryover boons fail cleanly when nothing to carry', () => {
  const s = makeState();
  triggerLifeEnd(s);
  s.reincarnation.points = 500;
  for (const code of ['boon_keep_method', 'boon_keep_skill', 'boon_beast_egg']) {
    const res = confirmReincarnation(s, { boonCodes: [code] });
    assert.equal(res.ok, false, code);
  }
  assert.equal(s.reincarnation.points, 500);
  assert.notEqual(s.reincarnation.pendingDeath, null);
});

test('getPastLivesView exposes archive and boon affordability', () => {
  const s = makeState();
  const v = getPastLivesView(s);
  assert.deepEqual(Object.keys(v).sort(), ['availableBoons', 'lifeNumber', 'pastLives', 'pathRecords', 'pendingDeath', 'points', 'totalPointsEarned'].sort());
  assert.equal(v.availableBoons.length, 11);
  assert.ok(v.availableBoons.every((b) => b.affordable === false));
  s.reincarnation.points = 40;
  assert.equal(getPastLivesView(s).availableBoons.find((b) => b.code === 'boon_destiny_pts').affordable, true);
});

test('command router preview/execute', () => {
  const s = makeState();
  s.cultivation.realmTier = 3;
  assert.equal(previewReincarnationCommand(s, 'bogus:x').ok, false);
  assert.equal(executeReincarnationCommand(s, 'reincarnate:unknown').ok, false);
  const pv = previewReincarnationCommand(s, 'reincarnate:preview_life');
  assert.equal(pv.ok, true);
  assert.ok(pv.lifeSummary.totalScore > 0);
  assert.equal(pv.lifeSummary.isPreview, true);
  assert.match(pv.lifeSummary.epitaphVi, /^Đang ở tuổi \d+, thọ nguyên còn \d+ năm\./);
  assert.doesNotMatch(JSON.stringify(pv.lifeSummary), /đã hết|đã tận|bỏ mạng|đạo tiêu|mới của/i, 'a living character is never described as dead');
  assert.equal(pv.lifeSummary.stamp.isNewRecord, false);
  assert.equal(executeReincarnationCommand(s, 'reincarnate:preview_life').ok, true);
  assert.equal(s.reincarnation.pendingDeath, null, 'preview does not mutate');
  assert.equal(previewReincarnationCommand(s, 'reincarnate:rebirth').ok, false);
  assert.equal(previewReincarnationCommand(s, 'reincarnate:dismiss_summary').ok, false);

  const pe = previewReincarnationCommand(s, 'reincarnate:end_life:tribulation');
  assert.equal(pe.lifeSummary.causeVi, DEATH_CAUSES.tribulation);
  const end = executeReincarnationCommand(s, 'reincarnate:end_life:tribulation');
  assert.equal(end.ok, true);
  assert.equal(end.lifeSummary.causeVi, 'Bỏ mạng dưới thiên kiếp');
  assert.ok(end.lifeSummary.scoreItems.some((i) => i.code === 'ach:dao_perish'));
  assert.equal(previewReincarnationCommand(s, 'reincarnate:end_life').ok, false);

  assert.equal(executeReincarnationCommand(s, 'reincarnate:dismiss_summary').ok, true);
  assert.equal(s.reincarnation.pendingDeath.isDismissed, true);

  s.reincarnation.points = 100;
  const pr = previewReincarnationCommand(s, 'reincarnate:rebirth:boon_wealth,boon_destiny_pts');
  assert.deepEqual([pr.ok, pr.cost, pr.remainingPoints], [true, 75, 25]);
  assert.equal(previewReincarnationCommand(s, 'reincarnate:rebirth:boon_root_plus,boon_keep_method').ok, false);
  const rb = executeReincarnationCommand(s, 'reincarnate:rebirth:boon_wealth,boon_destiny_pts');
  assert.equal(rb.ok, true);
  assert.equal(rb.lifeNumber, 2);
  assert.equal(s.ledger.liquid, 520);

  // Unknown cause code falls back to old age.
  assert.equal(executeReincarnationCommand(s, 'reincarnate:end_life:weird').lifeSummary.causeVi, 'Thọ nguyên đã tận');
});

test('renderReincarnationSection hidden on fresh save, populated afterwards', () => {
  const s = makeState();
  const fresh = renderReincarnationSection(s);
  assert.deepEqual(fresh, {
    heading: 'Luân Hồi & Phù Sinh Lục',
    columns: ['Kiếp số / Hạng mục', 'Thành tựu & Đạo lộ', 'Điểm luân hồi'],
    rows: [], viewMode: 'DefaultTable', isHiddenWhenEmpty: true
  });
  s.cultivation.realmTier = 2;
  triggerLifeEnd(s);
  const pending = renderReincarnationSection(s);
  assert.ok(pending.rows.some((r) => r.id === 'pending'));
  assert.ok(pending.rows.some((r) => r.id === 'life:1'));
  confirmReincarnation(s);
  const after = renderReincarnationSection(s);
  assert.equal(after.rows[0].cells[0], 'Kiếp thứ 2 (hiện tại)');
  assert.ok(after.rows.every((r) => r.cells.length === 3));
});

test('never touches state.rngState', () => {
  const s = makeState();
  s.cultivation.realmTier = 4;
  s.player.beasts = { roster: [{ id: 1, speciesCode: 'wolf', basePower: 5, level: 1 }], eggs: [], nextId: 2 };
  const before = s.rngState;
  buildLifeSummary(s, { isRandomMode: true });
  previewReincarnationCommand(s, 'reincarnate:end_life');
  triggerLifeEnd(s);
  s.reincarnation.points = 999;
  confirmReincarnation(s, { boonCodes: ['boon_beast_egg', 'boon_lifespan'] });
  renderReincarnationSection(s);
  getPastLivesView(s);
  assert.equal(s.rngState, before);
});

test('summary is deterministic for identical input', () => {
  const a = buildLifeSummary(makeState({ cultivation: { realmTier: 3, subStage: 1, ageYears: 120, realmQualities: ['Thiên'] } }));
  const b = buildLifeSummary(makeState({ cultivation: { realmTier: 3, subStage: 1, ageYears: 120, realmQualities: ['Thiên'] } }));
  assert.deepEqual(a, b);
});

test('handles minimal/empty state without throwing', () => {
  const s = {};
  const sum = buildLifeSummary(s);
  assert.equal(sum.realmTier, 0);
  assert.ok(sum.totalScore >= 0);
  assert.equal(triggerLifeEnd(s).ok, true);
  assert.equal(confirmReincarnation(s).ok, true);
  assert.equal(s.ledger.liquid, 120);
});

test('web purity: only allowed imports, no Node globals, no RNG', () => {
  const src = readFileSync(SRC_PATH, 'utf8');
  const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  const allowed = new Set(['../core/state.js', '../core/state-utils.js', '../core/world-data.js', './character-data.js', './skills/catalog.js', './companion/core.js', './gear-memory.js', './weapon-chronicle.js', './qi-circuit.js']);
  assert.ok(imports.length > 0);
  for (const i of imports) assert.ok(allowed.has(i), `disallowed import ${i}`);
  assert.doesNotMatch(src, /node:|\bprocess\b|\bBuffer\b|\brequire\(|__dirname|Math\.random|rngState|createRng/);
});

test('zero banned currency word', () => {
  const files = [SRC_PATH, fileURLToPath(import.meta.url)];
  const banned = new RegExp(`\\b${'qu' + 'an'}\\b`, 'iu');
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    for (const word of text.split(/[^\p{L}]+/u)) assert.ok(!banned.test(word), `${f}: ${word}`);
  }
  const s = makeState();
  s.cultivation.realmTier = 5;
  const end = triggerLifeEnd(s);
  const reb = confirmReincarnation(s, { boonCodes: [] });
  const blob = JSON.stringify([end, reb, getPastLivesView(s), renderReincarnationSection(s), REINCARNATION_BOONS]);
  for (const word of blob.split(/[^\p{L}]+/u)) assert.ok(!banned.test(word), word);
});

test('ending a life early is recorded as a choice, and reading the scroll afterwards shows the real ending', () => {
  const s = makeState();
  const ended = executeReincarnationCommand(s, 'reincarnate:end_life:voluntary');
  assert.equal(ended.lifeSummary.causeVi, DEATH_CAUSES.voluntary);
  assert.equal(ended.lifeSummary.scoreItems.some((item) => item.code === 'ach:dao_perish'), false);
  const reread = executeReincarnationCommand(s, 'reincarnate:preview_life').lifeSummary;
  assert.equal(reread.isPreview, undefined);
  assert.match(reread.titleVi, /đã hết$/);

  const modals = readFileSync(new URL('../public/js/modals/reincarnation-modals.js', import.meta.url), 'utf8');
  assert.ok(modals.indexOf('if (!isArmed)') > 0 && modals.indexOf('if (!isArmed)') < modals.indexOf('reincarnate:end_life:voluntary'), 'ending a life asks twice');
});
