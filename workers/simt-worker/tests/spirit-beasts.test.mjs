import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MONSTER_FAMILIES } from '../src/modules/bestiary-data.js';
import {
  BEAST_FEED_CATALOG, BEAST_SPECIES, FAMILY_TO_SPECIES, awardBeastBattleXp,
  buildSpiritBeastsView, computeBeastCombatBonus, computeBeastTacticalSupport,
  ensureBeastsState, evolveBeast, feedBeast, getAvailableEvolutions,
  hatchBeastEgg, interceptWoundWithBeast, maxDeployedBeasts,
  previewBeastCommand, recordTameableBeast, releaseBeast,
  renderSpiritBeastsSection, tamePendingBeast, tickSpiritBeastsDays,
  toggleBeastDeploy, executeBeastCommand,
} from '../src/modules/spirit-beasts.js';

const state = (overrides = {}) => ({ clock: { dayIndex: 100 }, player: { currentCityId: 1, stamina: 80, fatigue: 10 }, bag: { 1: {} }, cultivation: { realmTier: 2, spiritQi: 40, daoPath: null }, abode: { facilities: { beastPen: 0 } }, rngState: 12345, ...overrides });
const beast = (overrides = {}) => ({ id: 1, speciesCode: 'spider', formCode: 'silk_spiderling', nameVi: 'Tiểu Tri Chu', role: 'control', tier: 1, level: 1, xp: 0, basePower: 10, bond: 0, element: 'mộc', traits: [], deployed: false, injuredUntilDay: 0, ...overrides });

test('maps every bestiary family to a species and provides eight lineages with three evolution tiers', () => {
  assert.equal(Object.keys(FAMILY_TO_SPECIES).length, MONSTER_FAMILIES.length);
  for (const family of MONSTER_FAMILIES) assert.ok(BEAST_SPECIES[FAMILY_TO_SPECIES[family.code]], family.code);
  assert.equal(Object.keys(BEAST_SPECIES).length, 8);
  for (const species of Object.values(BEAST_SPECIES)) assert.equal(Object.values(species.forms).filter((f) => f.tier === 3).length, 3);
});

test('feed catalog matches every specified item id and Yêu Tài value', () => {
  const expected = { 21:[40,20],34:[45,10],35:[95,15],36:[140,20],44:[110,18],45:[18,4],46:[28,6],47:[32,8],48:[34,8],49:[34,8],50:[34,8],51:[42,10],52:[46,10],53:[46,10],54:[48,10],55:[80,18] };
  for (const [id, [exp, bond]] of Object.entries(expected)) {
    assert.equal(BEAST_FEED_CATALOG[id].item.id, Number(id));
    assert.equal(BEAST_FEED_CATALOG[id].exp, exp);
    assert.equal(BEAST_FEED_CATALOG[id].bond, bond);
  }
  assert.equal(BEAST_FEED_CATALOG[36].power, 6);
  assert.equal(BEAST_FEED_CATALOG[44].voidCatalyst, true);
  assert.equal(BEAST_FEED_CATALOG[55].bloodlineAwakened, true);
});

test('taming rolls are deterministic, preserve rngState, and boss overflow can produce an egg', () => {
  const a = state(); const b = state(); const rng = a.rngState;
  assert.deepEqual(recordTameableBeast(a, { sourceKey: 'boss-x', familyCode: 'venom_spider', isBoss: true }), recordTameableBeast(b, { sourceKey: 'boss-x', familyCode: 'venom_spider', isBoss: true }));
  assert.equal(a.rngState, rng);
  a.player.beasts = { roster: [], eggs: [], nextId: 1, pendingEncounter: { id: 'occupied' } };
  const result = recordTameableBeast(a, { sourceKey: 'boss-overflow', familyCode: 'venom_spider', isBoss: true, tameBonusPct: 100 });
  assert.equal(result.encountered, true); assert.ok(result.egg); assert.equal(result.egg.hatchDay, 103);
});

test('tames with qi and amber, and hatches eggs with acceleration when needed', () => {
  const s = state(); ensureBeastsState(s);
  s.player.beasts.pendingEncounter = { sourceKey: 'x', familyCode: 'venom_spider', biomeCode: 'forest', element: 'mộc', species: 'spider', expiresDay: 105 };
  const before = s.cultivation.spiritQi;
  const tamed = tamePendingBeast(s, { tameBonusPct: 100 });
  assert.equal(tamed.succeeded, true); assert.equal(s.cultivation.spiritQi, before - 10);
  s.bag[1]['21'] = 1;
  s.player.beasts.pendingEncounter = { sourceKey: 'y', familyCode: 'azure_wolf', species: 'wolf', element: 'mộc', expiresDay: 105 };
  assert.equal(tamePendingBeast(s, { useAmber: true }).succeeded, true);
  s.player.beasts.eggs.push({ id: 8, species: 'wolf', element: 'mộc', sourceKey: 'egg', hatchDay: 104 });
  assert.equal(hatchBeastEgg(s, 8).ok, true); assert.equal(s.player.beasts.eggs.length, 0);
});

test('feeding learns traits, catalysts, bloodlines, and reports resistance hints', () => {
  const s = state(); ensureBeastsState(s); s.player.beasts.roster.push(beast());
  s.bag[1] = { 47: 1, 44: 1, 55: 1 };
  assert.equal(feedBeast(s, 1, 47).resistanceHint, 'poison');
  feedBeast(s, 1, 44); feedBeast(s, 1, 55);
  assert.ok(s.player.beasts.roster[0].traits.includes('venom_fang'));
  assert.equal(s.player.beasts.roster[0].voidCatalyst, true);
  assert.equal(s.player.beasts.roster[0].bloodlineAwakened, true);
});

test('evolution branches, hidden catalyst/title lock, reset, trait preservation, and injury clearing', () => {
  const s = state(); ensureBeastsState(s); const pet = beast({ level: 10, xp: 90, traits: ['venom_fang'], injuredUntilDay: 110 }); s.player.beasts.roster.push(pet);
  assert.equal(getAvailableEvolutions(pet).length, 2);
  evolveBeast(s, 1, 'shadow_venom_spider'); pet.level = 15;
  assert.equal(getAvailableEvolutions(pet).find((x) => x.code === 'void_dream_spider').unlocked, false);
  assert.equal(getAvailableEvolutions(pet, ['underdog_slayer']).find((x) => x.code === 'void_dream_spider').unlocked, true);
  assert.equal(evolveBeast(s, 1, 'void_dream_spider', { unlockedTitles: ['underdog_slayer'] }).ok, true);
  pet.formCode = 'shadow_venom_spider'; pet.tier = 2; pet.level = 15; pet.injuredUntilDay = 110; pet.voidCatalyst = true;
  assert.equal(getAvailableEvolutions(pet).find((x) => x.code === 'void_dream_spider').unlocked, true);
  const result = evolveBeast(s, 1, 'void_dream_spider');
  assert.equal(result.isHidden, true); assert.equal(pet.level, 1); assert.equal(pet.xp, 0); assert.deepEqual(pet.traits, ['venom_fang']); assert.equal(pet.injuredUntilDay, 0);
});

test('beast path deploys two beasts, grants duo synergy, tactical cuts, and elemental synergy', () => {
  const s = state({ cultivation: { realmTier: 2, spiritQi: 40, daoPath: 'beast' } }); ensureBeastsState(s);
  s.player.beasts.roster.push(beast({ id: 1, deployed: true }), beast({ id: 2, speciesCode: 'wolf', formCode: 'wolf_cub', role: 'vanguard', deployed: true, element: 'thủy' }));
  assert.equal(maxDeployedBeasts(s), 2); assert.equal(computeBeastCombatBonus(s).duoSynergy, 10);
  const support = computeBeastTacticalSupport(s, { enemies: [{ bossShare: 100, addShare: 100, totalPower: 100 }], skillElement: 'mộc', targetElement: 'thủy' });
  assert.ok(support.cut.bossShare > 0); assert.ok(support.cut.addShare > 0); assert.ok(support.cut.totalPower > 0); assert.equal(support.synergyPower, 6);
});

test('guardian intercepts major and minor wounds with a two day cooldown', () => {
  const s = state(); ensureBeastsState(s); s.player.beasts.roster.push(beast({ role: 'guardian', deployed: true }));
  assert.equal(interceptWoundWithBeast(s, 'major').nextSeverity, 'minor');
  s.player.beasts.roster[0].injuredUntilDay = 0;
  assert.equal(interceptWoundWithBeast(s, 'minor').nextSeverity, null);
  assert.equal(interceptWoundWithBeast(s, 'major').intercepted, false);
});

test('beast pen grants capped passive XP and heals expired injuries', () => {
  const s = state({ abode: { facilities: { beastPen: 1 } } }); ensureBeastsState(s); s.player.beasts.roster.push(beast({ injuredUntilDay: 101 }));
  tickSpiritBeastsDays(s, 2); assert.equal(s.player.beasts.roster[0].injuredUntilDay, 0); assert.equal(s.player.beasts.roster[0].xp, 12);
});

test('commands preview and execute, release works, and fresh view hides empty section', () => {
  const fresh = state(); assert.equal(renderSpiritBeastsSection(fresh).isHiddenWhenEmpty, true); assert.deepEqual(renderSpiritBeastsSection(fresh).rows, []);
  ensureBeastsState(fresh); fresh.player.beasts.roster.push(beast()); fresh.bag[1][45] = 1;
  assert.equal(previewBeastCommand(fresh, 'beast:feed:1:45').ok, true);
  assert.equal(executeBeastCommand(fresh, 'beast:feed:1:45').ok, true);
  assert.equal(buildSpiritBeastsView(fresh).beasts.length, 1); assert.equal(releaseBeast(fresh, 1).ok, true);
});

test('battle XP applies post-fight trait effects and module stays web-pure and avoids banned currency wording', async () => {
  const s = state(); ensureBeastsState(s); s.player.beasts.roster.push(beast({ deployed: true, traits: ['wood_regen', 'tide_surge'] }));
  assert.equal(awardBeastBattleXp(s).staminaGain, 6); assert.equal(s.player.stamina, 86); assert.equal(s.player.fatigue, 6);
  const source = await readFile(new URL('../src/modules/spirit-beasts.js', import.meta.url), 'utf8');
  const bannedCurrency = ['qu', 'an'].join('');
  assert.doesNotMatch(source, /node:|process\.|\bBuffer\b/i);
  assert.equal(new RegExp(`\\b${bannedCurrency}\\b`, 'i').test(source), false);
  assert.equal(new RegExp(`\\b${bannedCurrency}\\b`, 'i').test(JSON.stringify({ BEAST_SPECIES, BEAST_FEED_CATALOG })), false);
});
