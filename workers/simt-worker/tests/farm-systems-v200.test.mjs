import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  JUICE_TIERS, BESTIARY_MILESTONES, TARGETABLE_FARM_ITEM_IDS,
  computeBestiaryMastery, getFarmJuiceTier, setFarmJuiceTier, consumeFarmJuiceForRun,
  getCelestialMutation, getTargetFarmItem, setTargetFarmItem, rollTargetFarmBias,
  computePushDeeperScaling, previewFarmCommand, executeFarmCommand, renderFarmMasterySection,
} from '../src/modules/farm-systems.js';
import { WILD_LAIRS } from '../src/modules/bestiary-data.js';

const state = (extra = {}) => ({
  meta: { seed: 17 }, clock: { dayIndex: 0 }, player: { currentCityId: 1 },
  ledger: { liquid: 500, safe: 0, nextId: 1, entries: [] }, bag: { 1: {} }, rngState: 918273,
  cultivation: { realmTier: 0 }, ...extra,
});

test('frozen tables expose exact tiers, milestones and targetable items', () => {
  assert.equal(Object.isFrozen(JUICE_TIERS), true);
  assert.deepEqual(JUICE_TIERS.provoke, { code: 'provoke', nameVi: 'Khích Sát', extraMods: 1, iiqBonusPct: 35, iirBonusPct: 35, itemId: 123, fallbackCost: 75, ancientBias: false });
  assert.deepEqual(JUICE_TIERS.blood_rite, { code: 'blood_rite', nameVi: 'Huyết Tế', extraMods: 2, iiqBonusPct: 80, iirBonusPct: 80, itemId: 124, fallbackCost: 200, ancientBias: true });
  assert.deepEqual(BESTIARY_MILESTONES, [5, 15, 30]);
  assert.deepEqual(TARGETABLE_FARM_ITEM_IDS, [45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 126, 127, 128, 129]);
});

test('bestiary mastery sums family variants and returns all milestone tiers read-only', () => {
  const s = state({ wilds: { bestiary: { base: { code: 'fox', kills: 4 }, variant: { code: 'fox_elite', kills: 1 }, other: { code: 'foxish', kills: 99 } } } });
  const before = structuredClone(s);
  assert.deepEqual(computeBestiaryMastery(s, 'fox'), { kills: 5, tier: 1, nextMilestone: 15, damageBonusPct: 5, threatCutPct: 5, extraDropPct: 0, essenceBonusPct: 0, ancientBias: false, titleVi: 'Hiểu Tập Tính' });
  assert.equal(computeBestiaryMastery(state(), 'x').titleVi, 'Chưa quen');
  assert.equal(computeBestiaryMastery({ wilds: { bestiary: { x: { code: 'fox', kills: 14 }, y: { code: 'fox_boss', kills: 1 } } } }, 'fox').tier, 2);
  const high = computeBestiaryMastery({ wilds: { bestiary: { x: { code: 'fox', kills: 30 } } } }, 'fox');
  assert.deepEqual([high.tier, high.nextMilestone, high.essenceBonusPct, high.ancientBias], [3, null, 10, true]);
  assert.deepEqual(s, before);
});

test('juice selection and consumption support item, liquid fallback, and clean failure', () => {
  const s = state();
  assert.equal(getFarmJuiceTier(s), JUICE_TIERS.normal);
  setFarmJuiceTier(s, 'provoke');
  assert.equal(consumeFarmJuiceForRun(s), JUICE_TIERS.provoke);
  assert.equal(s.ledger.liquid, 425);
  s.bag[1][123] = 1;
  assert.equal(consumeFarmJuiceForRun(s), JUICE_TIERS.provoke);
  assert.equal(s.bag[1][123], undefined);
  setFarmJuiceTier(s, 'blood_rite');
  s.ledger.liquid = 100;
  assert.equal(consumeFarmJuiceForRun(s), JUICE_TIERS.normal);
  assert.equal(getFarmJuiceTier(s), JUICE_TIERS.blood_rite);
});

test('celestial mutation detects nine stars and blood moon by active day', () => {
  assert.deepEqual(getCelestialMutation(state()), { active: true, nameVi: 'Cửu Tinh Liên Châu', extraMods: 1, iiqBonusPct: 35, bonusDropId: 129 });
  assert.equal(getCelestialMutation(state({ clock: { dayIndex: 20 } })).active, true);
  assert.equal(getCelestialMutation(state({ clock: { dayIndex: 10 } })).active, false);
});

test('target lock validates ids and applies deterministic bias including rare targets', () => {
  const s = state();
  assert.equal(setTargetFarmItem(s, 46), true);
  assert.equal(getTargetFarmItem(s), 46);
  const passing = Array.from({ length: 1000 }, (_, n) => `bias${n}`).find((seedKey) => awaitImportHash(`farm_target:17:${seedKey}`) % 100 < 25);
  assert.equal(rollTargetFarmBias(s, { seedKey: passing, dropPool: [45, 46], defaultItemId: 45 }), 46);
  assert.equal(rollTargetFarmBias(s, { seedKey: passing, dropPool: [45], defaultItemId: 45 }), 45);
  setTargetFarmItem(s, 129);
  assert.equal(rollTargetFarmBias(s, { seedKey: passing, dropPool: [45], defaultItemId: 45 }), 129);
  assert.equal(setTargetFarmItem(s, 999), false);
  assert.equal(setTargetFarmItem(s, 'clear'), true);
  assert.equal(getTargetFarmItem(s), null);
});

test('push deeper scaling has baseline, step four and step five values', () => {
  assert.deepEqual(computePushDeeperScaling(3), { chainMult: 1, extraMods: 0, lossLootPenalty: 0 });
  assert.deepEqual(computePushDeeperScaling(4), { chainMult: 1.25, extraMods: 1, lossLootPenalty: 0.5 });
  assert.deepEqual(computePushDeeperScaling(5), { chainMult: 1.6, extraMods: 2, lossLootPenalty: 0.5 });
});

test('farm commands validate, set juice and target, and enforce patrol gate and cooldown', () => {
  const s = state({ wilds: { discoveredLairIds: [1], bestiary: {} } });
  assert.match(previewFarmCommand(s, 'farm:juice:provoke'), /Khích Sát/);
  assert.equal(executeFarmCommand(s, 'farm:juice:provoke').ok, true);
  assert.equal(getFarmJuiceTier(s).code, 'provoke');
  assert.equal(executeFarmCommand(s, 'farm:target:50').ok, true);
  assert.equal(getTargetFarmItem(s), 50);
  const lair = WILD_LAIRS.find((entry) => entry.id === 1);
  assert.equal(executeFarmCommand(s, `farm:patrol:${lair.code}`).ok, false);
  s.player.avatar = { code: 'test' };
  const result = executeFarmCommand(s, `farm:patrol:${lair.code}`);
  assert.equal(result.ok, true);
  assert.equal(result.daysAdvanced, 0);
  assert.equal(s.rngState, 918273);
  assert.equal(executeFarmCommand(s, `farm:patrol:${lair.code}`).ok, false);
  s.clock.dayIndex = 3;
  assert.equal(executeFarmCommand(s, `farm:patrol:${lair.code}`).ok, true);
  assert.equal(s.wilds.bestiary[lair.familyCode].kills, 2);
});

test('render is read-only, exposes controls and source avoids RNG and banned currency word', async () => {
  const s = state({ player: { currentCityId: 1, avatar: true }, wilds: { discoveredLairIds: [1], bestiary: {} } });
  const before = structuredClone(s);
  const rendered = renderFarmMasterySection(s);
  assert.equal(rendered.heading, 'Tế Đàn Dẫn Yêu & Đồ Giám Tinh Thông');
  assert.equal(rendered.viewMode, 'DefaultTable');
  assert.ok(rendered.rows.some((row) => row.commands?.some((command) => command.id === 'farm:juice:blood_rite')));
  assert.ok(rendered.rows.some((row) => row.commands?.some((command) => command.id === 'farm:target:129')));
  assert.ok(rendered.rows.some((row) => row.commands?.some((command) => command.id === 'farm:patrol:lair_van_yeu_lam')));
  assert.deepEqual(s, before);
  const source = await readFile(new URL('../src/modules/farm-systems.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /state\.rngState/);
  const bannedWord = String.fromCharCode(113, 117, 97, 110);
  assert.equal(new RegExp(`\\b${bannedWord}\\b`, 'i').test(source), false);
});

// Shared exact deterministic primitive used by the module under test.
import { hash32 as awaitImportHash } from '../src/modules/skills/catalog.js';
