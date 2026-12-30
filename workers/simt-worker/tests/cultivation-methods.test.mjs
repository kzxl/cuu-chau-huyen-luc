import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import {
  CULTIVATION_METHODS,
  MAX_METHOD_LAYER,
  comprehendCultivationMethod,
  comprehensionMeta,
  computeMethodBonuses,
  findMethodAffix,
  learnCultivationMethod,
  maxAuxMethodSlots,
  tryDiscoverCultivationMethod,
} from '../src/modules/cultivation-methods.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import { evaluateBreakthrough } from '../src/modules/world-mystic.js';
import { getEffectiveLifespan } from '../src/core/state.js';

function createGame(seed = 707) {
  return SimEngine.createNew({
    campaignId: `methods_${seed}`,
    name: 'Mục Trần',
    scenarioCode: '184',
    seed,
  });
}

test('Cultivation Methods: hidden when none learned; strictly shows only learned methods', async () => {
  const e = createGame(701);
  const cult0 = e.getScreen('self.cultivation');
  const sec0 = cult0.sections.find((s) => /Tâm Pháp Chủ Tu/.test(s.heading));
  assert.ok(sec0);
  assert.equal(sec0.isHiddenWhenEmpty, true);
  assert.equal(sec0.rows.length, 0, 'unlearned methods must be completely hidden');
  assert.equal(cult0.characterSheet.methods.learnedCount, 0);

  // Learn 1 method -> auto-equips Primary and shows EXACTLY 1 row (never lists the other 11 unlearned!)
  const learn1 = learnCultivationMethod(e.state, 'tai_xuan_sword', 'Bế quan');
  assert.equal(learn1.learned, true);
  assert.equal(learn1.autoSlot, 'primary');

  const cult1 = e.getScreen('self.cultivation');
  const sec1 = cult1.sections.find((s) => /Tâm Pháp Chủ Tu/.test(s.heading));
  assert.equal(sec1.rows.length, 1);
  assert.match(sec1.rows[0].cells[0], /Thái Huyền Kiếm Quyết/);
  assert.equal(cult1.characterSheet.methods.learnedCount, 1);
  assert.equal(cult1.characterSheet.methods.primary.code, 'tai_xuan_sword');

  // UI renderer only renders renderDaoMethods when learnedCount > 0
  const renderer = await readFile(new URL('../public/js/screen-renderer.js', import.meta.url), 'utf8');
  assert.match(renderer, /sheet\.methods && sheet\.methods\.learnedCount > 0/);
  assert.match(renderer, /renderDaoMethods/);
});

test('VKTT multi-slot equip: 1 Primary (100%) + 0..4 Aux (50%) by realm tier, swap, resonances, and stats', () => {
  const e = createGame(702);
  assert.equal(maxAuxMethodSlots(e.state), 0); // Mortal
  e.state.cultivation.realmTier = 1;
  assert.equal(maxAuxMethodSlots(e.state), 1); // Luyện Khí
  e.state.cultivation.realmTier = 2;
  assert.equal(maxAuxMethodSlots(e.state), 2); // Trúc Cơ
  e.state.cultivation.realmTier = 4;
  assert.equal(maxAuxMethodSlots(e.state), 4); // Nguyên Anh

  const baseCombat = computeCombatBreakdown(e.state).total;
  const baseLifespan = getEffectiveLifespan(e.state).maxYears;
  const baseDaoHeart = evaluateBreakthrough(e.state).totalScore;

  // Learn 3 methods of 3 different elements (Kim, Thổ, Mộc) -> triggers both Vạn Pháp Tương Sinh & Kiếm Thể Hợp Nhất!
  learnCultivationMethod(e.state, 'tai_xuan_sword', 'Test'); // Primary (Kim)
  learnCultivationMethod(e.state, 'iron_body_sutra', 'Test'); // Aux 1 (Thổ)
  learnCultivationMethod(e.state, 'green_wood_longevity', 'Test'); // Aux 2 (Mộc)

  const bonuses = computeMethodBonuses(e.state);
  assert.equal(bonuses.equippedCount, 3);
  assert.ok(bonuses.resonances.some((r) => r.code === 'five_elements_harmony'), 'expected 3-element resonance');
  assert.ok(bonuses.resonances.some((r) => r.code === 'sword_body_union'), 'expected Kim+Thổ resonance');
  assert.ok(computeCombatBreakdown(e.state).total > baseCombat + 20);
  assert.ok(getEffectiveLifespan(e.state).maxYears > baseLifespan);
  assert.ok(evaluateBreakthrough(e.state).totalScore > baseDaoHeart);

  // Swap Primary to green_wood_longevity -> old primary demotes to aux cleanly without losing layer
  const swap = e.executeCommand('self.cultivation', 'method:equip_primary:green_wood_longevity');
  assert.equal(swap.ok, true, swap.message);
  assert.equal(e.state.cultivation.methods.primary, 'green_wood_longevity');
  assert.ok(e.state.cultivation.methods.aux.includes('tai_xuan_sword'));

  // Unequip & re-equip aux
  assert.equal(e.executeCommand('self.cultivation', 'method:unequip:iron_body_sutra').ok, true);
  assert.equal(e.state.cultivation.methods.aux.includes('iron_body_sutra'), false);
  assert.equal(e.executeCommand('self.cultivation', 'method:equip_aux:iron_body_sutra').ok, true);
  assert.equal(e.state.cultivation.methods.aux.includes('iron_body_sutra'), true);
});

test('Layer 1..9 training scales method power and deterministic discovery never mutates rngState', () => {
  const e = createGame(703);
  e.state.cultivation.realmTier = 2;
  e.state.cultivation.spiritQi = 200;
  e.state.cultivation.maxQiBonus = 150;
  e.state.player.attributes.int = 85;
  const rngBefore = e.state.rngState;

  // Deterministic discovery with pity guarantees finding a method across a few attempts without mutating rngState
  let found = null;
  for (let i = 0; i < 6 && !found; i += 1) {
    found = tryDiscoverCultivationMethod(e.state, { source: 'seclude', days: 15 });
  }
  assert.ok(found?.learned, 'expected deterministic method discovery');
  assert.equal(e.state.rngState, rngBefore, 'tryDiscoverCultivationMethod must not mutate rngState');

  // Train method layers via engine command
  const code = found.method.code;
  const layerBefore = e.state.cultivation.methods.learned[code].layer;
  for (let step = 0; step < 3; step += 1) {
    e.state.cultivation.spiritQi = 200;
    e.state.player.fatigue = 0;
    const tr = e.executeCommand('self.cultivation', `method:train:${code}`);
    assert.equal(tr.ok, true, tr.message);
  }
  const layerAfter = e.state.cultivation.methods.learned[code].layer;
  assert.ok(layerAfter > layerBefore, `expected layer progression (${layerBefore} -> ${layerAfter})`);
  assert.ok(layerAfter <= MAX_METHOD_LAYER);

  // Seclusion passively trains equipped methods & boosts exp when equipped
  const beforeXp = e.state.cultivation.methods.learned[code].xp + e.state.cultivation.methods.learned[code].layer * 1000;
  const secRes = e.executeCommand('self.cultivation', 'mystic:seclude:7');
  assert.equal(secRes.ok, true, secRes.message);
  const afterXp = e.state.cultivation.methods.learned[code].xp + e.state.cultivation.methods.learned[code].layer * 1000;
  assert.ok(afterXp > beforeXp, 'seclusion should grant passive method layer XP');
  assert.equal(CULTIVATION_METHODS.length, 12);
});

test('VLTK 2 Comprehension tiers (35..100%) determine 1..4 affix slots deterministically without mutating rngState', () => {
  assert.equal(comprehensionMeta(40).slots, 1);
  assert.equal(comprehensionMeta(54).slots, 1);
  assert.equal(comprehensionMeta(55).slots, 2);
  assert.equal(comprehensionMeta(74).slots, 2);
  assert.equal(comprehensionMeta(75).slots, 3);
  assert.equal(comprehensionMeta(89).slots, 3);
  assert.equal(comprehensionMeta(90).slots, 4);
  assert.equal(comprehensionMeta(100).slots, 4);

  const e1 = createGame(810);
  const e2 = createGame(810);
  const rngBefore = e1.state.rngState;
  const r1 = learnCultivationMethod(e1.state, 'tai_xuan_sword', 'Test');
  const r2 = learnCultivationMethod(e2.state, 'tai_xuan_sword', 'Test');
  assert.equal(e1.state.rngState, rngBefore, 'learnCultivationMethod must not mutate rngState');
  assert.equal(r1.comprehensionPct, r2.comprehensionPct);
  assert.deepEqual(r1.affixes, r2.affixes);
  assert.equal(r1.affixes.length, comprehensionMeta(r1.comprehensionPct).slots);

  // Different seed & high INT yield distinct roll distribution
  const e3 = createGame(999);
  e3.state.player.attributes.int = 95;
  e3.state.player.attributes.lck = 90;
  e3.state.cultivation.daoInsights = 6;
  e3.state.cultivation.daoPath = 'sword';
  const r3 = learnCultivationMethod(e3.state, 'tai_xuan_sword', 'Test');
  assert.ok(r3.comprehensionPct > r1.comprehensionPct || r3.affixes.join(',') !== r1.affixes.join(','));
});

test('Comprehend raises pct via #18 or daoInsights+qi, layer up adds +2%, and Reforge purifies flaws with pity', () => {
  const e = createGame(820);
  const cid = e.state.player.currentCityId;
  e.state.cultivation.realmTier = 2;
  e.state.cultivation.spiritQi = 150;
  e.state.cultivation.maxQiBonus = 100;
  e.state.cultivation.daoInsights = 5;
  learnCultivationMethod(e.state, 'five_elements_origin', 'Test');
  const live = () => e.state.cultivation.methods.learned.five_elements_origin;
  const rngBefore = e.state.rngState;

  // Force low comprehension & 1 flaw affix to test threshold unlock and pity cleanly
  live().comprehensionPct = 48;
  live().affixes = ['flaw_stagnant_meridian'];

  // Preview checks must never say không hợp lệ
  assert.doesNotMatch(e.previewCommand('self.cultivation', 'method:comprehend:five_elements_origin'), /không hợp lệ/i);
  assert.doesNotMatch(e.previewCommand('self.cultivation', 'method:reforge:five_elements_origin:0'), /không hợp lệ/i);

  // 1. Comprehend using item #18 (Đạo Kinh Tàn Quyển)
  if (!e.state.bag[cid]) e.state.bag[cid] = {};
  e.state.bag[cid][18] = 1;
  const comp1 = e.executeCommand('self.cultivation', 'method:comprehend:five_elements_origin');
  assert.equal(comp1.ok, true, comp1.message);
  assert.equal(e.state.bag[cid][18] ?? 0, 0, 'should consume 1 Đạo Kinh Tàn Quyển');
  assert.ok(live().comprehensionPct >= 56 && live().comprehensionPct <= 63, `got ${live().comprehensionPct}`);
  assert.equal(live().affixes.length, 2, 'crossing 55% must unlock slot #2');

  // 2. Direct helper rngState invariance check (executeCommand advances 1 day which ticks living-world RNG)
  const rngBeforeDirect = e.state.rngState;
  const directComp = comprehendCultivationMethod(e.state, 'five_elements_origin');
  assert.equal(directComp.ok, true, directComp.message);
  assert.equal(e.state.rngState, rngBeforeDirect, 'comprehendCultivationMethod must not mutate rngState');

  // 2b. Comprehend via executeCommand using fallback (2 daoInsights + 15 qi)
  e.state.cultivation.daoInsights = Math.max(2, e.state.cultivation.daoInsights);
  e.state.cultivation.spiritQi = Math.max(20, e.state.cultivation.spiritQi);
  const insBefore = e.state.cultivation.daoInsights;
  const comp2 = e.executeCommand('self.cultivation', 'method:comprehend:five_elements_origin');
  assert.equal(comp2.ok, true, comp2.message);
  assert.equal(e.state.cultivation.daoInsights, insBefore - 2);

  // 3. Max comprehension guard
  live().comprehensionPct = 100;
  const compMax = e.executeCommand('self.cultivation', 'method:comprehend:five_elements_origin');
  assert.equal(compMax.ok, false);
  assert.equal(compMax.errorCode, 'method.max_comprehension');

  // 4. Reforge flaw using #25 (Thanh Tâm Đan) -> pity guarantees non-flaw & preserves other slots
  live().affixes = ['flaw_stagnant_meridian', 'supreme_immortal_bone', 'spirit_dao_heart', 'mortal_swift_qi'];
  e.state.bag[cid][25] = 1;
  const rf1 = e.executeCommand('self.cultivation', 'method:reforge:five_elements_origin:0');
  assert.equal(rf1.ok, true, rf1.message);
  assert.equal(e.state.bag[cid][25] ?? 0, 0, 'should consume 1 Thanh Tâm Đan');
  assert.notEqual(findMethodAffix(live().affixes[0]).tier, 'flaw', 'purifying a flaw must never roll another flaw');
  assert.equal(live().affixes[1], 'supreme_immortal_bone');
  assert.equal(live().affixes[2], 'spirit_dao_heart');
  assert.equal(live().affixes[3], 'mortal_swift_qi');

  // 5. Reforge using fallback (1 daoInsight) — daysAdvanced === 0 so rngState stays untouched
  const rngBeforeReforge = e.state.rngState;
  const insBeforeReforge = e.state.cultivation.daoInsights;
  const rf2 = e.executeCommand('self.cultivation', 'method:reforge:five_elements_origin:3');
  assert.equal(rf2.ok, true, rf2.message);
  assert.equal(e.state.cultivation.daoInsights, insBeforeReforge - 1);
  assert.equal(live().affixes[1], 'supreme_immortal_bone');
  assert.equal(e.state.rngState, rngBeforeReforge, 'reforge must not mutate rngState');

  // 6. Layer breakthrough increases comprehension by +2% per layer
  live().comprehensionPct = 73;
  live().affixes = live().affixes.slice(0, 2);
  live().layer = 1;
  live().xp = 0;
  e.state.cultivation.spiritQi = 150;
  e.state.player.fatigue = 0;
  const tr = e.executeCommand('self.cultivation', 'method:train:five_elements_origin');
  assert.equal(tr.ok, true, tr.message);
  assert.equal(live().layer, 2);
  assert.equal(live().comprehensionPct, 75);
  assert.equal(live().affixes.length, 3, 'layer up crossing 75% must unlock slot #3');

  // 7. Rendered DTO hygiene (no NaN, no quan)
  const cult = e.getScreen('self.cultivation');
  const sec = cult.sections.find((s) => /Tâm Pháp Chủ Tu/.test(s.heading));
  const json = JSON.stringify(sec);
  assert.doesNotMatch(json, /\bNaN\b/);
  assert.doesNotMatch(json, /\bquan\b/i);
  assert.match(json, /Lĩnh hội 75%/);
});
