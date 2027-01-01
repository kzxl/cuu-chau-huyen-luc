import { grantRecipeScroll } from '../src/modules/recipe-scrolls.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { CULTIVATION_TIERS } from '../src/core/world-data.js';
import { RECIPES } from '../src/modules/economy-data.js';
import { computeBrewOdds, ensureAlchemyState } from '../src/modules/alchemy-furnace.js';
import { WORKSHOP_CAPS, computeWorkshopArtifactBonuses } from '../src/modules/crafting-workshop.js';
import { ensureArtifactState } from '../src/modules/artifact-abode-wards.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import { computeWoundPenalties } from '../src/modules/soul-puppets-wounds.js';
import {
  computeFlameCombatBonus,
  computeRealmSuppressionBonus,
  ensureFlameTribState,
  queueArtifactTribulation,
  queuePillTribulation,
} from '../src/modules/flame-tribulation.js';
import {
  computeWorkshopEvolutionBonuses,
  ensureWorkshopEvoState,
  recordGearCombatUse,
} from '../src/modules/workshop-evolution.js';

const BANNED_WORDS = /\bquan\b|\bundefined\b|\bNaN\b/i;
const FLAME_HEADING = 'Dị Hỏa & Đan Khí Kiếp';
const EVO_HEADING = 'Phân Giải, Cổ Phương & Giám Định';
const MOUNTAIN_CITY = 14;
const SNOW_CITY = 23;

function fresh(seed, startCityId = MOUNTAIN_CITY) {
  return SimEngine.createNew({ campaignId: `tier_s_${seed}`, name: 'Hàn Lập', scenarioCode: '184', seed, startCityId });
}

function bag(e) {
  const cid = e.state.player.currentCityId;
  if (!e.state.bag[cid]) e.state.bag[cid] = {};
  return e.state.bag[cid];
}

function addBag(e, itemId, qty = 1) {
  const b = bag(e);
  b[itemId] = (b[itemId] || 0) + qty;
}

function qty(e, itemId) {
  return bag(e)[itemId] || 0;
}

function ok(res) {
  assert.equal(res.ok, true, res.message);
  return res;
}

test('S1 wild flame: tame success, tame failure wound, fusion, fire clash bonus & gear combat use', () => {
  const e = fresh(301);
  const c = e.state.cultivation;
  c.realmTier = 2;
  c.foundation = 100;
  e.state.player.attributes.wil = 150;
  e.state.player.fatigue = 0;

  const rng0 = e.state.rngState;
  const tame = ok(e.executeCommand('trade.crafts', 'flame_trib:tame:azure_lotus_flame'));
  assert.match(tame.message, /Thanh Liên/);
  const ft = ensureFlameTribState(e.state);
  assert.deepEqual(ft.ownedWildFlames, ['azure_lotus_flame']);
  assert.equal(ft.activeWildFlame, 'azure_lotus_flame');
  assert.equal(e.state.rngState, rng0, '0-day tame must not touch rngState');
  assert.equal(e.state.player.bag, undefined, 'player.bag alias must be removed after the call');

  // Active wild flame feeds alchemy quality
  const r3 = RECIPES.find((r) => r.id === 3);
  assert.equal(computeBrewOdds(e.state, r3, 'gentle').wildFlameQualityBonus, 10);

  // Failure: wrong temper vs low dao heart in a snow city -> major wound + 12 fatigue
  e.state.player.currentCityId = SNOW_CITY;
  c.foundation = 20;
  e.state.player.attributes.wil = 0;
  c.maxQiBonus = 0;
  const woundsBefore = computeWoundPenalties(e.state).count;
  const fatigueBefore = e.state.player.fatigue;
  const fail = ok(e.executeCommand('trade.crafts', 'flame_trib:tame:bone_chill_flame'));
  assert.match(fail.message, /thất bại/);
  assert.ok(computeWoundPenalties(e.state).count > woundsBefore, 'failed tame inflicts a Dao wound');
  assert.equal(e.state.player.fatigue, Math.min(100, fatigueBefore + 12));
  assert.equal(ft.ownedWildFlames.includes('bone_chill_flame'), false);
  // Same season retry is refused
  assert.equal(e.executeCommand('trade.crafts', 'flame_trib:tame:bone_chill_flame').ok, false);

  // Fusion (deterministic hash32 roll): either fused, or the first input is destroyed
  e.state.player.currentCityId = MOUNTAIN_CITY;
  ft.ownedWildFlames.push('bone_chill_flame');
  ensureAlchemyState(e.state).masteryXp = 5000;
  const rngFuse = e.state.rngState;
  ok(e.executeCommand('trade.crafts', 'flame_trib:fuse:lotus_frost_fusion'));
  assert.equal(e.state.rngState, rngFuse);
  assert.equal(ft.ownedWildFlames.includes('azure_lotus_flame'), false);
  if (ft.fusedFlames.includes('lotus_frost_fusion')) {
    assert.equal(ft.activeWildFlame, 'lotus_frost_fusion');
  } else {
    assert.ok(ft.ownedWildFlames.includes('bone_chill_flame'));
    ok(e.executeCommand('trade.crafts', 'flame_trib:equip:bone_chill_flame'));
  }
  assert.ok(computeFlameCombatBonus(e.state, 'hỏa').combatBonus > 0, 'fire clash bonus');
  assert.equal(computeFlameCombatBonus(e.state, 'kim').combatBonus, 0, 'non-fire clash gets nothing');

  // A real arena fight records one gear combat use per equipped slot
  addBag(e, 16, 1);
  ok(e.executeCommand('self.inventory', 'equip:16'));
  e.state.player.fatigue = 0;
  e.state.player.stamina = e.state.player.maxStamina ?? 120;
  e.state.player.currentCityId = 5; // the king's city
  ok(e.executeCommand('military.arena', 'fight:1:steady'));
  assert.equal(ensureWorkshopEvoState(e.state).slotUses.sword, 1);
});

test('S2 pill tribulation -> living pill seal/consume/sell; artifact tribulation -> thunder-tempered bonus', () => {
  const e = fresh(302);
  e.state.ledger.liquid = 50000;
  e.state.cultivation.realmTier = 3;
  e.state.cultivation.maxQiBonus = 300;
  e.state.cultivation.spiritQi = 300;

  grantRecipeScroll(e.state, 11, 1, 'test');
  ok(e.executeCommand('trade.crafts', 'alchemy:study:11'));
  let queued = null;
  for (let i = 0; i < 15 && !queued; i += 1) {
    addBag(e, 12, 1);
    addBag(e, 15, 1);
    e.state.player.fatigue = 0;
    const res = ok(e.executeCommand('trade.crafts', 'alchemy:brew:11:gentle'));
    queued = e.state.player.flameTrib?.pendingPillTrib ?? null;
    if (queued) {
      assert.match(res.message, /Đan kiếp/);
      assert.equal(queued.itemId, 26);
      assert.equal(queued.recipeTier, 2);
    }
  }
  if (!queued) queuePillTribulation(e.state, { recipeId: 11, itemId: 26, itemNameVi: 'Kết Kim Đan', recipeTier: 2 });

  const ft = ensureFlameTribState(e.state);
  e.state.cultivation.spiritQi = 200;
  ok(e.executeCommand('trade.crafts', 'flame_trib:guard_pill:qi'));
  assert.equal(ft.pendingPillTrib, null);
  assert.equal(ft.livingPills.length, 1);
  const firstId = ft.livingPills[0].id;

  // Seal consumes one Tụ Linh Ngọc from the live bag (state.bag)
  addBag(e, 13, 1);
  ok(e.executeCommand('trade.crafts', `flame_trib:seal_pill:${firstId}`));
  assert.equal(ft.livingPills.find((p) => p.id === firstId).sealed, true);
  assert.equal(qty(e, 13), 0);
  assert.equal(e.state.player.bag, undefined);

  const expBefore = e.state.cultivation.cultivationExp;
  ok(e.executeCommand('trade.crafts', `flame_trib:consume_pill:${firstId}`));
  assert.ok(e.state.cultivation.cultivationExp > expBefore);
  assert.equal(ft.livingPills.some((p) => p.id === firstId), false);

  queuePillTribulation(e.state, { recipeId: 11, itemId: 26, itemNameVi: 'Kết Kim Đan', recipeTier: 2 });
  ok(e.executeCommand('trade.crafts', 'flame_trib:guard_pill:qi'));
  const secondId = ft.livingPills.at(-1).id;
  const cash0 = e.state.ledger.liquid;
  ok(e.executeCommand('trade.crafts', `flame_trib:sell_pill:${secondId}`));
  assert.ok(e.state.ledger.liquid > cash0);
  assert.equal(ft.livingPills.some((p) => p.id === secondId), false);

  // Artifact: refining an equipped slot 3 -> 4 queues the artifact mini-tribulation
  addBag(e, 16, 1);
  ok(e.executeCommand('self.inventory', 'equip:16'));
  ensureArtifactState(e.state).grades.sword = 3;
  addBag(e, 55, 1);
  addBag(e, 44, 1);
  e.state.cultivation.spiritQi = 300;
  const refine = ok(e.executeCommand('trade.crafts', 'artifact:refine:sword'));
  assert.equal(ensureArtifactState(e.state).grades.sword, 4);
  assert.equal(ft.pendingArtifactTrib?.slotKey, 'sword');
  assert.match(refine.message, /Lôi kiếp/);

  const before = computeWorkshopArtifactBonuses(e.state).combatBonus;
  let tempered = false;
  for (let i = 0; i < 12 && !tempered; i += 1) {
    if (!ft.pendingArtifactTrib) queueArtifactTribulation(e.state, { slotKey: 'sword', slotLabelVi: 'Kiếm' });
    e.state.cultivation.spiritQi = 100;
    const rng = e.state.rngState;
    ok(e.executeCommand('trade.crafts', 'flame_trib:guard_artifact:qi'));
    assert.equal(e.state.rngState, rng);
    tempered = Boolean(ft.thunderTemperedSlots.sword);
    if (!tempered) e.advanceDays(1);
  }
  assert.equal(tempered, true);
  const after = computeWorkshopArtifactBonuses(e.state);
  assert.equal(after.thunderTemperedBonus, 8);
  assert.equal(after.combatBonus, Math.min(WORKSHOP_CAPS.totalCombatBonus, before + 8));
});

test('S3 deconstruct -> essences -> deterministic transmute chain', () => {
  const run = () => {
    const e = fresh(303);
    e.state.ledger.liquid = 5000;
    addBag(e, 16, 2);
    const rng0 = e.state.rngState;
    ok(e.executeCommand('trade.crafts', 'craft_evo:deconstruct:16:2'));
    const evo = ensureWorkshopEvoState(e.state);
    assert.equal(evo.essences.metal, 6);
    assert.equal(evo.essences.fire, 2);
    assert.equal(qty(e, 16), 0);
    const cash = e.state.ledger.liquid;
    ok(e.executeCommand('trade.crafts', 'craft_evo:transmute:sword_blank'));
    assert.equal(evo.essences.metal, 2);
    assert.equal(evo.essences.fire, 0);
    assert.equal(qty(e, 16), 1);
    assert.equal(e.state.ledger.liquid, cash - 60);
    assert.equal(e.state.rngState, rng0);
    const failed = e.executeCommand('trade.crafts', 'craft_evo:transmute:sword_blank');
    assert.equal(failed.ok, false);
    assert.equal(failed.errorCode, 'evo.essence_insufficient');
    return JSON.stringify(evo);
  };
  assert.equal(run(), run(), 'transmute chain is deterministic');
});

test('A5 + A3 relic appraisal unknown -> examined -> understood -> named blueprint -> growth fork after 10 uses', () => {
  const e = fresh(304);
  e.state.ledger.liquid = 5000;
  addBag(e, 16, 2);
  ok(e.executeCommand('trade.crafts', 'craft_evo:deconstruct:16:2'));
  ok(e.executeCommand('trade.crafts', 'craft_evo:transmute:sword_blank'));
  const evo = ensureWorkshopEvoState(e.state);

  addBag(e, 35, 1);
  e.state.cultivation.spiritQi = 50;
  const rng0 = e.state.rngState;
  const a1 = ok(e.executeCommand('trade.crafts', 'craft_evo:appraise:35'));
  assert.equal(evo.appraisals[35].stage, 'examined');
  assert.equal(e.state.cultivation.spiritQi, 40);
  assert.match(a1.message, /khảo sát/);
  ok(e.executeCommand('trade.crafts', 'craft_evo:appraise:35'));
  assert.equal(evo.appraisals[35].stage, 'understood');
  assert.equal(evo.appraisals[35].blueprintCode, 'crimson_sky_blade');
  assert.equal(e.state.rngState, rng0);

  // Forge the named blueprint onto the equipped sword
  ok(e.executeCommand('self.inventory', 'equip:16'));
  addBag(e, 16, 1);
  addBag(e, 14, 1);
  ok(e.executeCommand('trade.crafts', 'craft_evo:deconstruct:16:1'));
  ok(e.executeCommand('trade.crafts', 'craft_evo:deconstruct:14:1'));
  const fame0 = e.state.player.fame ?? 0;
  ok(e.executeCommand('trade.crafts', 'craft_evo:forge_bp:crimson_sky_blade'));
  assert.equal(evo.slotBlueprints.sword.blueprintCode, 'crimson_sky_blade');
  assert.equal(e.state.player.fame, fame0 + 12);
  const evoBonus = computeWorkshopEvolutionBonuses(e.state).combatBonus;
  assert.ok(evoBonus >= 12);
  const breakdown = computeCombatBreakdown(e.state);
  assert.equal(breakdown.workshopEvoBonus, evoBonus);
  assert.ok(breakdown.workshopBonus <= WORKSHOP_CAPS.totalCombatBonus);

  // Growth fork unlocks after 10 combat uses (1 real fight + 9 recorded)
  const early = e.executeCommand('trade.crafts', 'craft_evo:fork:sword:counter_burst');
  assert.equal(early.ok, false);
  assert.equal(early.errorCode, 'evo.fork_not_ready');
  e.state.player.fatigue = 0;
  e.state.player.stamina = e.state.player.maxStamina ?? 120;
  e.state.player.currentCityId = 5; // the king's city
  ok(e.executeCommand('military.arena', 'fight:1:steady'));
  recordGearCombatUse(e.state, 9);
  assert.equal(evo.slotUses.sword, 10);
  const forkRow = e.getScreen('trade.crafts').sections.find((s) => s.heading === EVO_HEADING)
    .rows.find((r) => r.commands.some((cmd) => cmd.id === 'craft_evo:fork:sword:counter_burst'));
  assert.ok(forkRow, 'fork choice is offered on the hub');
  ok(e.executeCommand('trade.crafts', 'craft_evo:fork:sword:counter_burst'));
  assert.equal(evo.slotForks.sword, 'counter_burst');
  assert.ok(computeWorkshopEvolutionBonuses(e.state).combatBonus <= 30);
  assert.ok(computeCombatBreakdown(e.state).workshopBonus <= WORKSHOP_CAPS.totalCombatBonus);
});

test('S4 realm suppression bonus on startTribulation, sacrifice on wave 2, reset on breakthrough', () => {
  const e = fresh(305);
  const c = e.state.cultivation;
  c.realmTier = 1;
  c.cultivationExp = CULTIVATION_TIERS.find((t) => t.tier === 1).expMax;
  e.advanceDays(30);
  const sup = computeRealmSuppressionBonus(e.state);
  assert.ok(sup.suppressionDays >= 30);
  assert.ok(sup.scoreBonus >= 2);

  e.state.activeSession = null;
  ok(e.executeCommand('self.cultivation', 'tribulation:start:steady'));
  const session = e.state.activeSession;
  assert.equal(session.kind, 'tribulation');
  assert.ok(session.beats.some((b) => /Áp cảnh/.test(b.textVi)), 'suppression note on start');
  assert.equal(session.choices.some((ch) => ch.commandId === 'tribulation:act:sacrifice'), false, 'no sacrifice on wave 1');

  addBag(e, 10, 1);
  const pillsBefore = qty(e, 10);
  ok(e.executeCommand('self.cultivation', 'tribulation:act:steady_mind'));
  assert.equal(e.state.activeSession.step, 2);
  assert.ok(e.state.activeSession.choices.some((ch) => ch.commandId === 'tribulation:act:sacrifice'));
  const score2 = e.state.activeSession.accumulatedScore;
  ok(e.executeCommand('self.cultivation', 'tribulation:act:sacrifice'));
  assert.equal(qty(e, 10), pillsBefore - 1);
  assert.equal(e.state.player.bag, undefined);
  const s3 = e.state.activeSession;
  assert.equal(s3.step, 3);
  assert.equal(s3.accumulatedScore, score2 + 10, 'uncommon pill tier 2 -> +10');
  assert.equal(s3.choices.some((ch) => ch.commandId === 'tribulation:act:sacrifice'), false, 'one sacrifice per tribulation');

  s3.accumulatedScore = s3.target + 40;
  ok(e.executeCommand('self.cultivation', 'tribulation:act:deflect_array'));
  assert.equal(e.state.activeSession, null);
  assert.equal(e.state.cultivation.realmTier, 2);
  assert.equal(computeRealmSuppressionBonus(e.state).suppressionDays, 0);
});

test('Declutter: trade.crafts keeps exactly 6 chips; fresh mortal hides both new sections without creating state', () => {
  const e = fresh(306, 46);
  const crafts = e.getScreen('trade.crafts');
  assert.deepEqual(crafts.filterChips.map((ch) => ch.key), ['all', 'alchemy', 'craft', 'cook', 'commission', 'gather', 'guild']);
  assert.equal(crafts.filterChips.filter((ch) => ch.key !== 'all').length, 6);
  const flame = crafts.sections.find((s) => s.heading === FLAME_HEADING);
  const evo = crafts.sections.find((s) => s.heading === EVO_HEADING);
  for (const sec of [flame, evo]) {
    assert.ok(sec);
    assert.equal(sec.isHiddenWhenEmpty, true);
    assert.equal(sec.rows.length, 0);
  }
  assert.equal(e.state.player.flameTrib, undefined);
  assert.equal(e.state.player.craftEvo, undefined);
  assert.equal(BANNED_WORDS.test(JSON.stringify(crafts)), false);

  // Once used, rows are tagged with existing chip keys and every command previews cleanly
  e.state.cultivation.realmTier = 2;
  e.state.cultivation.foundation = 100;
  e.state.player.attributes.wil = 150;
  e.state.player.currentCityId = MOUNTAIN_CITY;
  ok(e.executeCommand('trade.crafts', 'flame_trib:tame:azure_lotus_flame'));
  addBag(e, 16, 1);
  ok(e.executeCommand('trade.crafts', 'craft_evo:deconstruct:16:1'));
  const crafts2 = e.getScreen('trade.crafts');
  assert.equal(crafts2.filterChips.length, 7);
  const flame2 = crafts2.sections.find((s) => s.heading === FLAME_HEADING);
  const evo2 = crafts2.sections.find((s) => s.heading === EVO_HEADING);
  assert.ok(flame2.rows.length > 0 && flame2.rows.every((r) => r.tags?.[0] === 'alchemy'));
  assert.ok(evo2.rows.length > 0 && evo2.rows.every((r) => r.tags?.[0] === 'craft'));
  for (const sec of [flame2, evo2]) {
    for (const r of sec.rows) {
      for (const cmd of r.commands) {
        const preview = e.previewCommand('trade.crafts', cmd.id, 1);
        assert.ok(!/không hợp|không tồn tại/i.test(String(preview)), `${cmd.id}: ${preview}`);
      }
    }
  }
  assert.equal(BANNED_WORDS.test(JSON.stringify([flame2, evo2])), false);
});

test('Purity: rngState invariance for hash32 helpers, web-pure modules, zero banned currency word', async () => {
  const e = fresh(307);
  const rng = e.state.rngState;
  computeFlameCombatBonus(e.state, 'hỏa');
  computeRealmSuppressionBonus(e.state);
  computeWorkshopEvolutionBonuses(e.state);
  computeWorkshopArtifactBonuses(e.state);
  e.previewCommand('trade.crafts', 'flame_trib:tame:azure_lotus_flame');
  e.previewCommand('trade.crafts', 'craft_evo:transmute:sword_blank');
  assert.equal(e.state.rngState, rng);

  for (const file of ['flame-tribulation.js', 'workshop-evolution.js']) {
    const src = await readFile(new URL(`../src/modules/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /from ['"]node:|\bprocess\.|\bBuffer\b/, file);
    assert.doesNotMatch(src, /\bquan\b/i, file);
  }
  for (const file of ['engine.js', 'adventures.js', 'alchemy-furnace.js', 'crafting-workshop.js', 'artifact-abode-wards.js', 'hubs/trade-hubs.js', 'character/combat.js']) {
    const src = await readFile(new URL(`../src/modules/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /from ['"]node:|\bBuffer\b/, file);
  }
});
