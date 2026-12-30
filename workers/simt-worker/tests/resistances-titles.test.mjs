import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as rt from '../src/modules/resistances-titles.js';

const MODULE_PATH = fileURLToPath(new URL('../src/modules/resistances-titles.js', import.meta.url));

function makeState(overrides = {}) {
  return {
    player: { currentCityId: 1 },
    clock: { year: 184, month: 1, day: 5, dayIndex: 42 },
    cultivation: { realmTier: 0, spiritQi: 30, daoInsights: 0 },
    rngState: 123456789,
    chronicle: [],
    ...overrides
  };
}

test('constants and definitions match specification', () => {
  assert.deepEqual([...rt.RESISTANCE_XP_THRESHOLDS], [0, 20, 50, 90, 140, 200]);
  assert.ok(Object.isFrozen(rt.RESISTANCE_XP_THRESHOLDS));
  assert.deepEqual(Object.keys(rt.RESISTANCE_DEFS), ['poison', 'thunder', 'pain', 'mind']);
  assert.equal(rt.RESISTANCE_DEFS.poison.nameVi, 'Kháng Độc');
  assert.equal(rt.RESISTANCE_DEFS.poison.apexVi, 'Bách Độc Bất Xâm');
  assert.equal(rt.RESISTANCE_DEFS.thunder.apexVi, 'Lôi Kiếp Bất Diệt');
  assert.equal(rt.RESISTANCE_DEFS.pain.nameVi, 'Nhẫn Thống');
  assert.equal(rt.RESISTANCE_DEFS.mind.apexVi, 'Thái Sơn Bất Động');
  assert.equal(rt.TITLE_DEFS.length, 8);
  for (const def of rt.TITLE_DEFS) {
    for (const key of ['code', 'nameVi', 'descVi', 'summaryVi']) assert.equal(typeof def[key], 'string', `${def.code}.${key}`);
    assert.equal(typeof def.isTaboo, 'boolean');
    assert.equal(typeof def.check, 'function');
    assert.equal(typeof def.bonuses, 'object');
  }
  assert.deepEqual(rt.TITLE_DEFS.filter((d) => d.isTaboo).map((d) => d.code), ['slaughter_path']);
  assert.deepEqual(rt.TITLE_DEFS.filter((d) => d.unlocksHiddenBeast).map((d) => d.code).sort(),
    ['beast_sovereign', 'underdog_slayer', 'venom_immune']);
});

test('lazy init creates defaults on fresh and missing cultivation', () => {
  const s = makeState();
  const out = rt.ensureResistancesTitlesState(s);
  assert.deepEqual(s.cultivation.resistances, {
    poison: { lv: 0, xp: 0 }, thunder: { lv: 0, xp: 0 }, pain: { lv: 0, xp: 0 }, mind: { lv: 0, xp: 0 }
  });
  assert.deepEqual(s.cultivation.titles, {});
  assert.deepEqual(s.cultivation.titleStats, {
    underdogWins: 0, highToxSurvived: 0, woundsEndured: 0, beastsTamed: 0, evolutionsDone: 0, wildWins: 0, gatesCleared: 0
  });
  assert.equal(out.resistances, s.cultivation.resistances);

  const bare = { clock: { dayIndex: 0 }, rngState: 1 };
  rt.ensureResistancesTitlesState(bare);
  assert.ok(bare.cultivation.resistances.mind);
});

test('init preserves valid data and repairs corruption', () => {
  const s = makeState();
  s.cultivation.resistances = { poison: { lv: 2, xp: 60 }, thunder: 'junk', pain: { lv: 99, xp: -5 }, mind: { lv: 'x', xp: NaN } };
  s.cultivation.titles = { underdog_slayer: { unlockedDay: 7 } };
  s.cultivation.titleStats = { underdogWins: 3, wildWins: -2, gatesCleared: 'abc', customKey: 4 };
  rt.ensureResistancesTitlesState(s);
  assert.deepEqual(s.cultivation.resistances.poison, { lv: 2, xp: 60 });
  assert.deepEqual(s.cultivation.resistances.thunder, { lv: 0, xp: 0 });
  assert.deepEqual(s.cultivation.resistances.pain, { lv: 5, xp: 0 });
  assert.deepEqual(s.cultivation.resistances.mind, { lv: 0, xp: 0 });
  assert.deepEqual(s.cultivation.titles, { underdog_slayer: { unlockedDay: 7 } });
  assert.equal(s.cultivation.titleStats.underdogWins, 3);
  assert.equal(s.cultivation.titleStats.wildWins, 0);
  assert.equal(s.cultivation.titleStats.gatesCleared, 0);
  assert.equal(s.cultivation.titleStats.customKey, 4);

  const a = makeState();
  a.cultivation.titles = ['abyss_walker', { code: 'venom_immune', unlockedDay: 3 }, 42, null];
  rt.ensureResistancesTitlesState(a);
  assert.deepEqual(a.cultivation.titles, { abyss_walker: { unlockedDay: 0 }, venom_immune: { unlockedDay: 3 } });

  const b = makeState();
  b.cultivation.titles = 'corrupt';
  b.cultivation.titleStats = [1, 2];
  b.cultivation.resistances = null;
  rt.ensureResistancesTitlesState(b);
  assert.deepEqual(b.cultivation.titles, {});
  assert.equal(b.cultivation.titleStats.beastsTamed, 0);
  assert.deepEqual(b.cultivation.resistances.poison, { lv: 0, xp: 0 });
});

test('resistance XP ranks up 0 -> 5 and caps XP', () => {
  const s = makeState();
  const levels = [];
  for (let i = 0; i < 25; i++) levels.push(rt.recordResistanceXp(s, 'pain', 10).lv);
  assert.deepEqual(levels.slice(0, 5), [0, 1, 1, 1, 2]);
  assert.equal(levels.at(-1), 5);
  const last = rt.recordResistanceXp(s, 'pain', 500);
  assert.equal(last.lv, 5);
  assert.equal(last.xp, 200);
  assert.equal(last.maxXp, 200);
  assert.equal(last.leveledUp, false);
  assert.equal(last.nameVi, 'Nhẫn Thống');

  const jump = makeState();
  const r = rt.recordResistanceXp(jump, 'thunder', 95);
  assert.equal(r.lv, 3);
  assert.equal(r.leveledUp, true);
  assert.equal(r.maxXp, 140);
  assert.ok(jump.chronicle.some((e) => e.title.includes('Kháng Lôi')));
});

test('recordResistanceXp handles invalid input safely', () => {
  const s = makeState();
  assert.equal(rt.recordResistanceXp(s, 'fire', 10), null);
  assert.equal(rt.recordResistanceXp(s, '__proto__', 10), null);
  const zero = rt.recordResistanceXp(s, 'poison', 0);
  assert.deepEqual(zero, { kind: 'poison', nameVi: 'Kháng Độc', lv: 0, xp: 0, maxXp: 20, leveledUp: false, newlyUnlockedTitles: [] });
  assert.equal(rt.recordResistanceXp(s, 'poison', -5).xp, 0);
  assert.equal(rt.recordResistanceXp(s, 'poison', NaN).xp, 0);
  assert.equal(rt.recordResistanceXp(s, 'poison').xp, 10);
});

test('title: underdog_slayer', () => {
  const s = makeState();
  const got = rt.recordTitleProgress(s, 'underdogWins');
  assert.deepEqual(got.map((d) => d.code), ['underdog_slayer']);
  assert.deepEqual(s.cultivation.titles.underdog_slayer, { unlockedDay: 42 });
  assert.ok(rt.hasTitle(s, 'underdog_slayer'));
  assert.ok(s.chronicle.some((e) => e.title.includes('Nghịch Cảnh Trảm Yêu')));
  assert.deepEqual(rt.recordTitleProgress(s, 'underdogWins'), [], 'no duplicate unlock');
});

test('title: venom_immune via resistance or high toxicity survival', () => {
  const a = makeState();
  const r = rt.recordResistanceXp(a, 'poison', 90);
  assert.deepEqual(r.newlyUnlockedTitles.map((d) => d.code), ['venom_immune']);
  const b = makeState();
  assert.deepEqual(rt.recordTitleProgress(b, 'highToxSurvived').map((d) => d.code), ['venom_immune']);
});

test('title: wound_endurer via pain resistance or wounds endured', () => {
  const a = makeState();
  assert.deepEqual(rt.recordResistanceXp(a, 'pain', 90).newlyUnlockedTitles.map((d) => d.code), ['wound_endurer']);
  const b = makeState();
  assert.deepEqual(rt.recordTitleProgress(b, 'woundsEndured'), []);
  assert.deepEqual(rt.recordTitleProgress(b, 'woundsEndured').map((d) => d.code), ['wound_endurer']);
});

test('title: thunder_tempered via thunder resistance or realm tier', () => {
  const a = makeState();
  assert.deepEqual(rt.recordResistanceXp(a, 'thunder', 90).newlyUnlockedTitles.map((d) => d.code), ['thunder_tempered']);
  const b = makeState();
  b.cultivation.realmTier = 2;
  assert.deepEqual(rt.evaluateAndUnlockTitles(b).map((d) => d.code), ['thunder_tempered']);
});

test('title: beast_sovereign via tames or evolutions', () => {
  const a = makeState();
  rt.recordTitleProgress(a, 'beastsTamed');
  assert.ok(!rt.hasTitle(a, 'beast_sovereign'));
  rt.recordTitleProgress(a, 'beastsTamed');
  assert.ok(rt.hasTitle(a, 'beast_sovereign'));
  const b = makeState();
  assert.deepEqual(rt.recordTitleProgress(b, 'evolutionsDone').map((d) => d.code), ['beast_sovereign']);
});

test('title: slaughter_path via arena+wild wins or karma sin', () => {
  const a = makeState({ arena: { wins: 10 } });
  assert.deepEqual(rt.recordTitleProgress(a, 'wildWins'), []);
  assert.deepEqual(rt.recordTitleProgress(a, 'wildWins').map((d) => d.code), ['slaughter_path']);
  const b = makeState({ worldSim: { karma: { sin: 40 } } });
  assert.deepEqual(rt.evaluateAndUnlockTitles(b).map((d) => d.code), ['slaughter_path']);
});

test('title: abyss_walker via gates cleared', () => {
  const s = makeState();
  assert.deepEqual(rt.recordTitleProgress(s, 'gatesCleared', 2), []);
  assert.deepEqual(rt.recordTitleProgress(s, 'gatesCleared').map((d) => d.code), ['abyss_walker']);
});

test('title: dao_insight_sage via dao insights or mind resistance', () => {
  const a = makeState();
  a.cultivation.daoInsights = 3;
  assert.deepEqual(rt.evaluateAndUnlockTitles(a).map((d) => d.code), ['dao_insight_sage']);
  const b = makeState();
  assert.deepEqual(rt.recordResistanceXp(b, 'mind', 90).newlyUnlockedTitles.map((d) => d.code), ['dao_insight_sage']);
});

test('recordTitleProgress ignores bad keys and deltas', () => {
  const s = makeState();
  assert.deepEqual(rt.recordTitleProgress(s, '__proto__', 5), []);
  assert.deepEqual(rt.recordTitleProgress(s, 'gatesCleared', -3), []);
  assert.deepEqual(rt.recordTitleProgress(s, 'gatesCleared', 'x'), []);
  assert.equal(s.cultivation.titleStats.gatesCleared, 0);
  assert.equal(Object.prototype.polluted, undefined);
});

test('Perseverance downgrades major wound when qi is enough', () => {
  const s = makeState();
  s.cultivation.spiritQi = 20;
  rt.recordTitleProgress(s, 'woundsEndured', 2);
  const res = rt.applyPerseveranceWoundGuard(s, 'major');
  assert.deepEqual(res, {
    downgraded: true,
    nextSeverity: 'minor',
    noteVi: 'Nhẫn Nại Đạo Ấn tiêu 12 linh khí hóa giải trọng thương thành khinh thương.'
  });
  assert.equal(s.cultivation.spiritQi, 8);
  assert.deepEqual(rt.applyPerseveranceWoundGuard(s, 'minor'), { downgraded: false, nextSeverity: 'minor', noteVi: '' });
  assert.equal(s.cultivation.spiritQi, 8);
});

test('Perseverance does nothing with insufficient qi or without title', () => {
  const s = makeState();
  rt.recordTitleProgress(s, 'woundsEndured', 2);
  s.cultivation.spiritQi = 11;
  assert.deepEqual(rt.applyPerseveranceWoundGuard(s, 'major'), { downgraded: false, nextSeverity: 'major', noteVi: '' });
  assert.equal(s.cultivation.spiritQi, 11);

  const n = makeState();
  n.cultivation.spiritQi = 100;
  assert.equal(rt.applyPerseveranceWoundGuard(n, 'major').downgraded, false);
  assert.equal(n.cultivation.spiritQi, 100);
});

test('slaughter_path taboo trade-off: strong combat but heart demon per fight', () => {
  const s = makeState({ worldSim: { karma: { sin: 50 } } });
  rt.evaluateAndUnlockTitles(s);
  const b = rt.computeTitleBonuses(s);
  assert.equal(b.combatBonus, 12);
  assert.equal(b.masteryXpPct, 15);
  assert.equal(b.fightHeartDemonDelta, 1);
  const view = rt.buildResistancesTitlesView(s);
  assert.deepEqual(view.titles, [{ code: 'slaughter_path', nameVi: 'Sát Lục Hung Danh', summaryVi: rt.TITLE_DEFS[5].summaryVi, isTaboo: true }]);
  const section = rt.renderResistancesTitlesSection(s);
  assert.equal(section.rows[0].cells[2], 'Cấm kỵ');
});

test('computeResistanceBonuses aggregates and clamps', () => {
  const fresh = rt.computeResistanceBonuses(makeState());
  assert.deepEqual(fresh, {
    toxicityMult: 1, heartDemonMult: 1, breakthroughBonus: 0, woundMitigationPct: 0, defeatFatigueCut: 0,
    elementCuts: { 'thủy': 0, 'lôi': 0 }, activeCount: 0, items: []
  });

  const s = makeState();
  for (const kind of rt.RESISTANCE_KINDS) rt.recordResistanceXp(s, kind, 200);
  const max = rt.computeResistanceBonuses(s);
  assert.equal(max.toxicityMult, 0.7);
  assert.equal(max.heartDemonMult, 0.7);
  assert.equal(max.breakthroughBonus, 15);
  assert.equal(max.woundMitigationPct, 15);
  assert.equal(max.defeatFatigueCut, 5);
  assert.deepEqual(max.elementCuts, { 'thủy': 15, 'lôi': 15 });
  assert.equal(max.activeCount, 4);
  assert.ok(max.items.every((it) => it.isApex && it.lv === 5));

  const part = makeState();
  rt.recordResistanceXp(part, 'poison', 50);
  const p = rt.computeResistanceBonuses(part);
  assert.equal(p.toxicityMult, 0.88);
  assert.equal(p.elementCuts['thủy'], 6);
  assert.deepEqual(p.items.map((i) => i.code), ['poison']);

  const hacked = makeState();
  hacked.cultivation.resistances = { poison: { lv: 50, xp: 9999 } };
  assert.ok(rt.computeResistanceBonuses(hacked).toxicityMult >= 0.5);
});

test('computeTitleBonuses aggregates all unlocked titles', () => {
  const empty = rt.computeTitleBonuses(makeState());
  assert.equal(empty.combatBonus, 0);
  assert.equal(empty.hasPerseverance, false);
  assert.equal(empty.perseveranceQiCost, 0);
  assert.deepEqual(empty.unlockedCodes, []);

  const s = makeState({ worldSim: { karma: { sin: 40 } } });
  s.cultivation.realmTier = 2;
  s.cultivation.daoInsights = 3;
  rt.recordTitleProgress(s, 'underdogWins');
  rt.recordTitleProgress(s, 'highToxSurvived');
  rt.recordTitleProgress(s, 'woundsEndured', 2);
  rt.recordTitleProgress(s, 'evolutionsDone');
  rt.recordTitleProgress(s, 'gatesCleared', 3);
  assert.equal(rt.getUnlockedTitleCodes(s).length, 8);
  const b = rt.computeTitleBonuses(s);
  assert.equal(b.combatBonus, 6 + 4 + 4 + 12 + 5);
  assert.equal(b.breakthroughBonus, 5);
  assert.equal(b.woundMitigationPct, 6);
  assert.equal(b.toxicityCutPct, 15);
  assert.equal(b.petPowerPct, 10);
  assert.equal(b.tameBonusPct, 15);
  assert.equal(b.gateRewardPct, 8);
  assert.equal(b.masteryXpPct, 15);
  assert.equal(b.appraisalCutPct, 5);
  assert.equal(b.fightHeartDemonDelta, 1);
  assert.equal(b.hasPerseverance, true);
  assert.equal(b.perseveranceQiCost, 12);
  assert.equal(b.items.length, 8);

  const legacy = makeState();
  legacy.cultivation.titles = ['abyss_walker', 'unknown_future'];
  assert.ok(rt.hasTitle(legacy, 'abyss_walker'));
  assert.deepEqual(rt.computeTitleBonuses(legacy).unlockedCodes, ['abyss_walker']);
});

test('view and section: hidden-when-empty on fresh save, rows when active', () => {
  const s = makeState();
  assert.deepEqual(rt.buildResistancesTitlesView(s), { hasAny: false, resistances: [], titles: [] });
  const empty = rt.renderResistancesTitlesSection(s);
  assert.deepEqual(empty, {
    heading: 'Kháng Tính & Đạo Hiệu',
    columns: ['Hạng mục', 'Cảnh giới / Hiệu ứng', 'Trạng thái'],
    rows: [],
    viewMode: 'DefaultTable',
    isHiddenWhenEmpty: true
  });

  rt.recordResistanceXp(s, 'mind', 25);
  const view = rt.buildResistancesTitlesView(s);
  assert.equal(view.hasAny, true);
  assert.deepEqual(view.resistances, [{
    code: 'mind', nameVi: 'Định Tâm', lv: 1, maxLv: 5, xp: 25, maxXp: 50, isApex: false, summaryVi: '-6% tâm ma · +1 điểm đột phá'
  }]);
  const section = rt.renderResistancesTitlesSection(s);
  assert.equal(section.rows.length, 1);
  assert.equal(section.rows[0].cells.length, 3);
});

test('never mutates state.rngState', () => {
  const s = makeState({ arena: { wins: 20 } });
  const before = s.rngState;
  rt.ensureResistancesTitlesState(s);
  for (const kind of rt.RESISTANCE_KINDS) rt.recordResistanceXp(s, kind, 300);
  rt.recordTitleProgress(s, 'underdogWins', 5);
  rt.evaluateAndUnlockTitles(s);
  rt.computeResistanceBonuses(s);
  rt.computeTitleBonuses(s);
  rt.applyPerseveranceWoundGuard(s, 'major');
  rt.buildResistancesTitlesView(s);
  rt.renderResistancesTitlesSection(s);
  assert.equal(s.rngState, before);
});

test('works without a clock (no chronicle crash)', () => {
  const s = { cultivation: { spiritQi: 0 }, rngState: 5 };
  const r = rt.recordResistanceXp(s, 'pain', 90);
  assert.equal(r.lv, 3);
  assert.deepEqual(s.cultivation.titles.wound_endurer, { unlockedDay: 0 });
});

test('web purity: no Node globals or node: imports', () => {
  const src = readFileSync(MODULE_PATH, 'utf8');
  assert.doesNotMatch(src, /node:/);
  assert.doesNotMatch(src, /\bprocess\./);
  assert.doesNotMatch(src, /\bBuffer\b/);
  assert.doesNotMatch(src, /\brequire\(/);
  const imports = [...src.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
  const allowed = new Set(['../core/state.js', '../core/state-utils.js', './skills/catalog.js']);
  assert.ok(imports.every((p) => allowed.has(p)), `unexpected imports: ${imports}`);
});

test('no banned currency word in module or tests', () => {
  const banned = new RegExp('\\b' + 'qu' + 'an' + '\\b', 'i');
  const testSrc = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  for (const src of [readFileSync(MODULE_PATH, 'utf8'), testSrc]) {
    assert.doesNotMatch(src, banned);
  }
  const all = JSON.stringify(rt.TITLE_DEFS) + JSON.stringify(rt.RESISTANCE_DEFS);
  assert.doesNotMatch(all, banned);
});
