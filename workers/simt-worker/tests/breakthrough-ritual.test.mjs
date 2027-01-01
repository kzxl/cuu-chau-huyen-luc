import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SimEngine } from '../src/modules/engine.js';
import { ensureCultivationState } from '../src/core/state.js';
import { CULTIVATION_TIERS } from '../src/core/world-data.js';
import { ITEMS } from '../src/modules/economy-data.js';
import {
  AUXILIARY_PILL_CATALOG,
  BREAKTHROUGH_BASE_CHANCE_PCT,
  DESIRED_QUALITY_MODES,
  LIFESPAN_BURN_MODES,
  MAX_AUX_PILLS,
  buildBreakthroughRitualView,
  executeBreakthroughRitual,
} from '../src/modules/world/breakthrough-ritual.js';

const SRC_URL = new URL('../src/modules/world/breakthrough-ritual.js', import.meta.url);
const WEAK = 'Dược lực quá yếu so với cửa ải này';
const HEART_WASTE = 'tâm ma hiệu dụng đã là 0, phần bớt tâm ma không có tác dụng';

function makeState({ tier = 4, seed = 91, bag = {} } = {}) {
  const engine = SimEngine.createNew({ campaignId: `bt-${seed}`, name: 'Lâm Trần', scenarioCode: '184', seed });
  const s = engine.state;
  const c = ensureCultivationState(s);
  Object.assign(c, {
    realmTier: tier,
    subStage: 3,
    cultivationExp: CULTIVATION_TIERS[tier].expMax,
    foundation: 80,
    heartDemon: 0,
    pillToxicity: 0,
    breakthroughAttempts: 0,
    realmQualities: [],
    daoPath: null,
    rootGrade: 1,
    daoInsights: 0,
    hiredProtectorBonus: 0,
    hiredProtectorLabel: '',
    lifespanPenalty: 0,
    ageYears: 22,
  });
  s.abode = { ...(s.abode || {}), founded: false, cityId: null };
  if (!s.bag) s.bag = {};
  s.bag[s.player.currentCityId] = { ...bag };
  return s;
}

const rowOf = (view, key) => view.rows.find((r) => r.key === key);
const clone = (s) => structuredClone(s);

test('catalog constants match the spec and real economy items', () => {
  assert.deepEqual([...BREAKTHROUGH_BASE_CHANCE_PCT], [0, 65, 45, 25, 12, 5]);
  assert.equal(MAX_AUX_PILLS, 2);
  assert.deepEqual([...LIFESPAN_BURN_MODES], ['none', 'half', 'full']);
  assert.deepEqual(DESIRED_QUALITY_MODES.map((m) => [m.key, m.rank]), [['any', 0], ['pham', 1], ['dia', 2], ['thien', 3]]);
  assert.deepEqual(AUXILIARY_PILL_CATALOG.map((p) => p.id), [10, 12, 26, 27, 24, 25, 28, 102, 103]);
  const names = {
    10: 'Luyện Khí Đan', 12: 'Trúc Cơ Đan', 26: 'Kết Kim Đan', 27: 'Hóa Anh Đan', 24: 'Phá Cảnh Đan',
    25: 'Thanh Tâm Đan', 28: 'Hộ Mạch Độ Kiếp Phù', 102: 'Thiên Sơn Tuyết Liên', 103: 'Long Huyết Quả',
  };
  for (const p of AUXILIARY_PILL_CATALOG) {
    const item = ITEMS.find((i) => i.id === p.id);
    assert.ok(item, `item ${p.id}`);
    assert.equal(p.nameVi, names[p.id]);
    assert.equal(p.nameVi, item.nameVi);
    assert.equal(p.code, item.code);
  }
  assert.equal(AUXILIARY_PILL_CATALOG.find((p) => p.id === 28).wardBacklashMult, 0.5);
});

test('(a) buildBreakthroughRitualView is strictly read-only', () => {
  const s = makeState({ tier: 2, bag: { 26: 1, 102: 1, 28: 1 } });
  s.cultivation.pillToxicity = 30;
  s.cultivation.heartDemon = 25;
  s.cultivation.breakthroughAttempts = 2;
  delete s.cultivation.hiredProtectorLabel; // a lazy normalizer must not leak back
  s.abode = { founded: true, cityId: s.player.currentCityId, facilities: { spiritArray: 2 } };
  const before = JSON.stringify(s);
  const view = buildBreakthroughRitualView(s, { pillIds: [26, 28], burnMode: 'half', desiredQuality: 'thien' });
  assert.equal(JSON.stringify(s), before);
  assert.equal(view.ready, true);
  assert.equal(view.currentTier, 2);
  assert.equal(view.targetTier, 3);
  assert.equal(view.nextNameVi, 'Kim Đan');
  assert.equal(view.statusVi, 'Viên mãn, tu vi đã đầy');
  assert.equal(rowOf(view, 'abode').valuePct, 3 + 2 * 2);
  assert.match(view.locationLabel, /Động phủ/);
  assert.deepEqual(view.selectedPillIds, [26, 28]);
  assert.deepEqual(view.qualityLadder, ['Phàm Phẩm', 'Địa Phẩm', 'Thiên Đạo Phẩm']);
  assert.equal(view.prepDays, 30);
  const sum = Math.round(view.rows.reduce((a, r) => a + r.valuePct, 0) * 100) / 100;
  assert.equal(view.rawTotalPct, sum);
  assert.equal(view.chancePct, Math.max(0, Math.min(99, Math.round(view.rawTotalPct))));
  for (const r of view.rows) assert.ok(['neutral', 'good', 'bad'].includes(r.tone));
  assert.equal(rowOf(view, 'attempts').label, 'Đạo cơ chấn tổn ×2');
  assert.equal(rowOf(view, 'attempts').valuePct, -20);
});

test('(b) Hóa Thần base is 5% and toxicity + foundation cracks give honest negative raw total', () => {
  const s = makeState({ tier: 4 });
  const base = buildBreakthroughRitualView(s);
  assert.equal(rowOf(base, 'base').label, 'Tỉ lệ gốc Hóa Thần');
  assert.equal(rowOf(base, 'base').valuePct, 5);

  s.cultivation.pillToxicity = 78;
  s.cultivation.heartDemon = 30;
  s.cultivation.breakthroughAttempts = 3;
  const view = buildBreakthroughRitualView(s);
  const tox = rowOf(view, 'toxicity');
  assert.equal(tox.label, 'Hỏa độc / Đan độc');
  assert.equal(tox.valuePct, -46.8);
  assert.equal(tox.tone, 'bad');
  assert.equal(rowOf(view, 'heart_demon').valuePct, -15);
  assert.equal(rowOf(view, 'attempts').valuePct, -30);
  assert.ok(view.rawTotalPct < 0, `raw ${view.rawTotalPct}`);
  assert.equal(view.chancePct, 0);
  assert.match(view.clampNoteVi, /thấp hơn 0%/);
  assert.ok(view.clampNoteVi.includes(`${view.rawTotalPct}%`));
});

test('(c) weak pills are disabled and sorted last; zero heart-demon waste note is accurate', () => {
  const s = makeState({ tier: 4, bag: { 25: 2, 102: 1, 24: 1 } });
  const view = buildBreakthroughRitualView(s, { pillIds: [25, 102] });
  assert.deepEqual(view.pills.map((p) => p.id), [24, 102, 25]);
  const clearMind = view.pills.find((p) => p.id === 25);
  assert.equal(clearMind.nameVi, 'Thanh Tâm Đan');
  assert.equal(clearMind.disabled, true);
  assert.equal(clearMind.reasonVi, WEAK);
  assert.equal(clearMind.selectable, false);
  assert.deepEqual(view.selectedPillIds, [102], 'disabled pill is never selected');
  const lotus = view.pills.find((p) => p.id === 102);
  assert.equal(lotus.disabled, false);
  assert.ok(lotus.wasteNoteVi.includes(HEART_WASTE));
  assert.ok(lotus.wasteNoteVi.includes('đan độc hiệu dụng đã là 0'));
  assert.equal(view.pills.find((p) => p.id === 24).wasteNoteVi, '');

  s.cultivation.heartDemon = 40;
  s.cultivation.pillToxicity = 10;
  const hurt = buildBreakthroughRitualView(s, { pillIds: [102] });
  assert.equal(hurt.pills.find((p) => p.id === 102).wasteNoteVi, '');
  assert.equal(hurt.effective.heartDemon, 20);
  assert.equal(hurt.effective.pillToxicity, 0);
});

test('(d) selecting more than two pills, duplicates, weak or missing pills throws cleanly', () => {
  const s = makeState({ tier: 1, bag: { 12: 1, 24: 1, 28: 1, 102: 1 } });
  const snapshot = JSON.stringify(s);
  assert.throws(() => executeBreakthroughRitual(s, { pillIds: [12, 24, 28] }), (e) => e.name === 'SimError' || /tối đa 2/.test(e.message));
  assert.throws(() => executeBreakthroughRitual(s, { pillIds: [24, 24] }), /một viên/);
  assert.throws(() => executeBreakthroughRitual(s, { pillIds: [103] }), /không có/);
  assert.throws(() => executeBreakthroughRitual(s, { pillIds: [1] }), /không phải đan phụ trợ/);
  assert.throws(() => executeBreakthroughRitual(s, { burnMode: 'triple' }), /không hợp lệ/);
  assert.equal(JSON.stringify(s), snapshot, 'rejected calls leave state untouched');

  const weak = makeState({ tier: 3, bag: { 10: 1 } });
  assert.throws(() => executeBreakthroughRitual(weak, { pillIds: [10] }), new RegExp(WEAK));

  const view = buildBreakthroughRitualView(s, { pillIds: [12, 24, 28] });
  assert.deepEqual(view.selectedPillIds, [12, 24]);
  assert.equal(view.pills.find((p) => p.id === 28).selectable, false);

  const notReady = makeState({ tier: 1 });
  notReady.cultivation.cultivationExp = 150;
  assert.throws(() => executeBreakthroughRitual(notReady), /Tu vi còn thiếu/);
  const summit = makeState({ tier: 5 });
  assert.throws(() => executeBreakthroughRitual(summit), /đỉnh cảnh/);
});

test('(e) lifespan burn adds +6%/+12%, full is forced with -1 quality, and deducts permanent lifespan', () => {
  const s = makeState({ tier: 1 });
  const none = buildBreakthroughRitualView(s);
  const half = buildBreakthroughRitualView(s, { burnMode: 'half' });
  const full = buildBreakthroughRitualView(s, { burnMode: 'full' });
  assert.equal(rowOf(none, 'burn'), undefined);
  assert.equal(rowOf(half, 'burn').valuePct, 6);
  assert.equal(rowOf(full, 'burn').valuePct, 12);
  assert.equal(Math.round((half.rawTotalPct - none.rawTotalPct) * 100) / 100, 6);
  const years = none.remainingYears;
  const halfOpt = none.burnOptions.find((o) => o.key === 'half');
  const fullOpt = none.burnOptions.find((o) => o.key === 'full');
  assert.equal(halfOpt.costYears, Math.max(5, Math.round(years * 0.15)));
  assert.equal(fullOpt.costYears, Math.max(10, Math.round(years * 0.30)));
  assert.equal(fullOpt.isForced, true);
  assert.equal(fullOpt.qualityDelta, -1);
  assert.equal(halfOpt.qualityDelta, 0);
  assert.equal(none.burnOptions[0].costYears, 0);

  const run = clone(s);
  const res = executeBreakthroughRitual(run, { burnMode: 'full' });
  assert.equal(res.ok, true);
  assert.equal(run.cultivation.lifespanPenalty, fullOpt.costYears);

  const old = makeState({ tier: 1 });
  old.cultivation.ageYears = 500;
  const oldView = buildBreakthroughRitualView(old, { burnMode: 'full' });
  assert.equal(oldView.burnOptions.find((o) => o.key === 'full').disabled, true);
  assert.equal(oldView.burnOptions.find((o) => o.key === 'half').disabled, true);
  assert.equal(oldView.burnMode, 'none');
  assert.throws(() => executeBreakthroughRitual(old, { burnMode: 'half' }), /không đủ thiêu/);
});

test('(f) deterministic execution: success resets attempts, failure increments and ward halves backlash', () => {
  // Success: overwhelming odds at the first gate.
  const win = makeState({ tier: 0, bag: { 10: 1 } });
  Object.assign(win.cultivation, { rootGrade: 5, foundation: 100, daoInsights: 3, breakthroughAttempts: 0 });
  win.abode = { founded: true, cityId: win.player.currentCityId, facilities: { spiritArray: 5 } };
  const winView = buildBreakthroughRitualView(win, { pillIds: [10] });
  assert.equal(winView.chancePct, 99);
  assert.match(winView.clampNoteVi, /vượt 99%/);
  const twin = clone(win);
  const dayBefore = win.clock.dayIndex;
  const w = executeBreakthroughRitual(win, { pillIds: [10], desiredQuality: 'thien' });
  assert.deepEqual(executeBreakthroughRitual(twin, { pillIds: [10], desiredQuality: 'thien' }), w, 'deterministic');
  assert.equal(w.succeeded, true, `rolled ${w.rolled}`);
  assert.ok(w.rolled >= 1 && w.rolled <= w.chancePct);
  assert.equal(win.cultivation.realmTier, 1);
  assert.equal(win.cultivation.breakthroughAttempts, 0);
  assert.equal(win.cultivation.realmQualities.at(-1).quality, w.quality);
  assert.equal(w.belowDesired, w.quality !== 'Thiên Đạo Phẩm');
  assert.equal(win.clock.dayIndex - dayBefore, w.daysAdvanced);
  assert.equal(w.daysAdvanced, 7);
  assert.equal(win.bag[win.player.currentCityId][10] ?? 0, 0, 'pill consumed');

  // Failure: toxicity crushes odds to 0%.
  const lose = makeState({ tier: 1, bag: { 28: 1 } });
  Object.assign(lose.cultivation, { pillToxicity: 100, breakthroughAttempts: 2, spiritQi: 60, foundation: 80 });
  const loseWard = clone(lose);
  const l = executeBreakthroughRitual(lose);
  assert.equal(l.succeeded, false);
  assert.equal(l.chancePct, 0);
  assert.equal(lose.cultivation.breakthroughAttempts, 3);
  assert.equal(lose.cultivation.realmTier, 1);
  assert.equal(l.backlash.mult, 1);
  assert.ok(l.backlash.expLoss > 0 && l.backlash.qiLoss > 0 && l.backlash.foundationLoss > 0);

  const lw = executeBreakthroughRitual(loseWard, { pillIds: [28] });
  assert.equal(lw.succeeded, false);
  assert.equal(lw.backlash.mult, 0.5);
  assert.ok(Math.abs(lw.backlash.expLoss * 2 - l.backlash.expLoss) <= 1);
  assert.equal(lw.backlash.qiLoss * 2, l.backlash.qiLoss);
  assert.equal(lw.backlash.foundationLoss * 2, l.backlash.foundationLoss);
  assert.equal(loseWard.bag[loseWard.player.currentCityId][28] ?? 0, 0, 'ward consumed');
  assert.equal(loseWard.cultivation.breakthroughAttempts, 3);
  assert.notEqual(lose.rngState, undefined);
});

test('module source stays web-pure and free of banned wording', () => {
  const src = readFileSync(SRC_URL, 'utf8');
  assert.doesNotMatch(src, /from\s+['"]node:|\bprocess\b|\bBuffer\b/);
  assert.doesNotMatch(src.toLowerCase(), /quan/);
  assert.doesNotMatch(src, /nan/i);
  assert.doesNotMatch(src, /cultivation\.js'/);
});
