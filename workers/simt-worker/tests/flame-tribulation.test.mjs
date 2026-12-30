import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  WILD_FLAMES, FLAME_FUSIONS, ensureFlameTribState, tameWildFlame, equipWildFlame, fuseFlames,
  computeFlameCombatBonus, queuePillTribulation, queueArtifactTribulation, resolveMiniTribulation,
  computeThunderTemperedBonus, sealLivingPill, consumeLivingPill, sellLivingPill, tickFlameTribDays,
  computeRealmSuppressionBonus, resetRealmSuppression, evaluateTribulationSacrifice,
  previewFlameTribCommand, executeFlameTribCommand, renderFlameTribulationSection,
} from '../src/modules/flame-tribulation.js';

const state = () => ({ clock: { dayIndex: 0 }, player: { currentCityId: 1, bag: { 1: { 40: 3, 13: 2, 10: 2 } }, stamina: 100, maxStamina: 120, fatigue: 0 }, cultivation: { realmTier: 2, spiritQi: 80, maxQi: 100, cultivationExp: 0, heartDemon: 30, pillToxicity: 10 }, ledger: { liquid: 500, safe: 0, nextId: 1, entries: [] }, rngState: 123 });

test('definitions, repair, deterministic taming and flame bonuses', () => {
  const s = state(); assert.equal(WILD_FLAMES.length, 3); assert.equal(FLAME_FUSIONS.length, 3);
  s.player.flameTrib = { ownedWildFlames: 'broken', livingPills: null };
  assert.deepEqual(ensureFlameTribState(s).ownedWildFlames, []);
  const before = s.rngState;
  const result = tameWildFlame(s, 'azure_lotus_flame', { currentBiome: 'volcanic', daoHeart: 100 });
  assert.equal(result.succeeded, true); assert.equal(s.rngState, before);
  assert.equal(tameWildFlame(s, 'azure_lotus_flame').ok, false);
  assert.equal(equipWildFlame(s, 'azure_lotus_flame').ok, true);
  assert.equal(computeFlameCombatBonus(s, 'HỎA').combatBonus, 6);
  assert.equal(computeFlameCombatBonus(s, 'water').combatBonus, 0);
});

test('fusion is deterministic, rank and ownership guarded', () => {
  const s = state(); const ft = ensureFlameTribState(s); ft.ownedWildFlames.push('azure_lotus_flame', 'bone_chill_flame');
  assert.equal(fuseFlames(s, 'lotus_frost_fusion').ok, false);
  const result = fuseFlames(s, 'lotus_frost_fusion', { alchemyRank: 9, cauldronTier: 9 });
  assert.equal(result.succeeded, true); assert.deepEqual(ft.fusedFlames, ['lotus_frost_fusion']); assert.equal(s.rngState, 123);
});

test('pill and artifact tribulations handle guards, temper caps, seal, consume and sale', () => {
  const s = state(); queuePillTribulation(s, { recipeId: 'x', itemId: 10, itemNameVi: 'Luyện Khí Đan', recipeTier: 2 });
  const pill = resolveMiniTribulation(s, { kind: 'pill', guardMode: 'talisman' }); assert.equal(pill.outcome, 'living_pill'); assert.equal(s.player.bag[1][40], 2);
  assert.equal(sealLivingPill(s, pill.livingPill.id).ok, true); assert.equal(consumeLivingPill(s, pill.livingPill.id).ok, true); assert.equal(s.cultivation.cultivationExp, 68);
  queuePillTribulation(s, { recipeId: 'y', itemId: 10, itemNameVi: 'Đan Việt', recipeTier: 1 }); assert.equal(s.player.flameTrib.pendingPillTrib, null);
  queueArtifactTribulation(s, { slotKey: 'weapon', slotLabelVi: 'Phi kiếm' });
  const art = resolveMiniTribulation(s, { kind: 'artifact', guardMode: 'qi' }); assert.equal(['tempered', 'cracked'].includes(art.outcome), true); assert.equal(s.cultivation.spiritQi, 50);
  for (const key of ['a', 'b', 'c', 'd']) s.player.flameTrib.thunderTemperedSlots[key] = true;
  assert.equal(computeThunderTemperedBonus(s).combatBonus, 24);
  s.player.flameTrib.livingPills.push({ id: 99, itemId: 10, nameVi: 'Đan linh', sealed: false, expiresDay: 3 });
  s.clock.dayIndex = 4; assert.equal(tickFlameTribDays(s, 30, { atRealmCap: true }).expired, 1);
  assert.equal(s.player.flameTrib.suppressionDays, 30); assert.equal(computeRealmSuppressionBonus(s).scoreBonus, 2); resetRealmSuppression(s); assert.equal(computeRealmSuppressionBonus(s).scoreBonus, 0);
  s.player.flameTrib.livingPills.push({ id: 100, itemId: 10, nameVi: 'Đan linh', sealed: true });
  assert.equal(sellLivingPill(s, 100).amount, 176);
});

test('sacrifice consumes pills and artifact outcomes are reproducible', () => {
  const s = state(); const result = evaluateTribulationSacrifice(s, { itemId: 10, pillTier: 2 });
  assert.equal(result.scoreGain, 10); assert.equal(s.player.bag[1][10], 1);
  const a = evaluateTribulationSacrifice(s, { artifactGrade: 3 }); const b = evaluateTribulationSacrifice(s, { artifactGrade: 3 }); assert.equal(a.survived, b.survived); assert.equal(a.scoreGain, 24);
});

test('router and empty section expose expected commands and state', () => {
  const s = state(); assert.deepEqual(renderFlameTribulationSection(s).rows, []); assert.equal(renderFlameTribulationSection(s).isHiddenWhenEmpty, true);
  assert.equal(previewFlameTribCommand(s, 'flame_trib:tame:azure_lotus_flame').available, true);
  assert.equal(executeFlameTribCommand(s, 'flame_trib:tame:azure_lotus_flame', { daoHeart: 100 }).succeeded, true);
  assert.equal(executeFlameTribCommand(s, 'flame_trib:equip:azure_lotus_flame').ok, true);
  assert.equal(previewFlameTribCommand(s, 'other:thing'), null);
});

test('web purity and banned currency spelling stay clean', async () => {
  const source = await readFile(new URL('../src/modules/flame-tribulation.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /node:|\bprocess\b|\bBuffer\b/);
  assert.doesNotMatch(source.toLowerCase(), /quan/);
  assert.doesNotMatch(source, /alchemy-furnace|crafting-workshop|adventures\.js/);
});

test('adversarial command edges and concurrent duplicate submission are stable', async () => {
  const s = state();
  assert.equal(previewFlameTribCommand(s, null), null);
  assert.equal(executeFlameTribCommand(s, 'flame_trib:guard_pill:ignore').ok, false);
  assert.equal(executeFlameTribCommand(s, 'flame_trib:seal_pill:9007199254740991').ok, false);
  assert.equal(executeFlameTribCommand(s, 'flame_trib:seal_pill:-1').ok, false);
  assert.equal(executeFlameTribCommand(s, 'flame_trib:guard_pill:qi:extra').ok, false);
  queuePillTribulation(s, { recipeId: 'đan:🌿', itemId: 10, itemNameVi: 'Thanh Tâm Đan · thử nghiệm', recipeTier: 2 });
  const commands = await Promise.all([
    Promise.resolve().then(() => executeFlameTribCommand(s, 'flame_trib:guard_pill:qi')),
    Promise.resolve().then(() => executeFlameTribCommand(s, 'flame_trib:guard_pill:qi')),
  ]);
  assert.equal(commands.filter((result) => result.ok && result.outcome === 'living_pill').length, 1);
  assert.equal(s.cultivation.spiritQi, 50);
});
