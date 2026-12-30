import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCampaignState } from '../src/core/state.js';
import { HERO_NPCS, findHero, getNpcRelations } from '../src/modules/character-data.js';
import { findItem } from '../src/modules/economy-data.js';
import {
  adjustRespect,
  ensureSocialDynamicsState,
  evaluateNpcBond,
  getNpcTradePreference,
  hasActiveVouch,
  isSwornBrother,
  npcAskMultiplier,
  npcBidMultiplier,
  pickNpcBuyerForPlayerStall,
  propagateFavorRipple,
  propagateGrudgeRipple,
  redeemExtendedFavor,
  respectOf,
  sellDirectToNpc,
  swornBondWithNpc
} from '../src/modules/social-dynamics.js';

// Hero 1 (Vân Tiêu Chân Nhân): faction 4, home city 15, int 100 / pol 92 -> talisman+alchemy profiles.
const HERO = findHero(1);
const SWORD_BLANK = findItem(16); // weapon, basePrice 150
const HERB = findItem(5); // herb, basePrice 22

function makeState({ cityId = HERO.cityId } = {}) {
  const state = createCampaignState({ campaignId: 'social_dyn', seed: 7, startCityId: cityId });
  state.player.currentCityId = cityId;
  state.bag = { [cityId]: { [SWORD_BLANK.id]: 10, [HERB.id]: 3 } };
  state.worldSim.npcStates = {};
  state.worldSim.npcLocations = {};
  return state;
}

function setGrudge(state, heroId, grudge) {
  state.worldSim.npcStates[heroId] = { ...(state.worldSim.npcStates[heroId] ?? {}), grudge, memories: [] };
}

function setAffinity(state, heroId, value) {
  state.social.affinity[String(heroId)] = value;
}

function setFavor(state, heroId, value) {
  state.social.favors[heroId] = value;
}

test('source stays pure Web runtime with Xuanhuan currency wording', () => {
  const src = readFileSync(new URL('../src/modules/social-dynamics.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /from ['"]node:/);
  assert.doesNotMatch(src, /\bprocess\./);
  assert.doesNotMatch(src, /\bBuffer\b/);
  assert.doesNotMatch(src, /\bquan\b/i);
  assert.match(src, /linh thạch/);
});

test('ensureSocialDynamicsState seeds collections, preserves data, and returns state.social', () => {
  const state = makeState();
  delete state.social.respect;
  state.social.vouches = 'broken';
  const social = ensureSocialDynamicsState(state);
  assert.equal(social, state.social);
  assert.deepEqual(social.respect, {});
  assert.deepEqual(social.swornIds, []);
  assert.deepEqual(social.vouches, {});
  assert.deepEqual(social.npcBuyLimit, {});

  social.respect['1'] = 55;
  social.swornIds.push(3);
  ensureSocialDynamicsState(state);
  assert.equal(state.social.respect['1'], 55);
  assert.deepEqual(state.social.swornIds, [3]);

  const bare = { clock: { dayIndex: 0 } };
  const created = ensureSocialDynamicsState(bare);
  assert.deepEqual(created.favors, {});
  assert.deepEqual(created.swornIds, []);
});

test('respectOf derives default from affinity and adjustRespect clamps 0..100', () => {
  const state = makeState();
  assert.equal(respectOf(state, 1), 0);
  setAffinity(state, 1, 50);
  assert.equal(respectOf(state, 1), 25);
  setAffinity(state, 1, 100);
  assert.equal(respectOf(state, 1), 40, 'default respect caps at 40');
  assert.equal(respectOf(state, HERO.code), 40, 'hero code resolves to the same id');

  assert.equal(adjustRespect(state, 1, 10), 50, 'adjust starts from derived default');
  assert.equal(state.social.respect['1'], 50);
  assert.equal(respectOf(state, 1), 50, 'stored value overrides the derived default');
  assert.equal(adjustRespect(state, 1, 500), 100);
  assert.equal(adjustRespect(state, HERO.code, -500), 0);
  assert.equal(respectOf(state, 1), 0, 'stored zero is respected (not replaced by default)');
});

test('isSwornBrother and hasActiveVouch read social state with day boundaries', () => {
  const state = makeState();
  assert.equal(isSwornBrother(state, 1), false);
  ensureSocialDynamicsState(state);
  state.social.swornIds.push(1);
  assert.equal(isSwornBrother(state, 1), true);
  assert.equal(isSwornBrother(state, '1'), true);
  assert.equal(isSwornBrother(state, HERO.code), true);
  assert.equal(isSwornBrother(state, 2), false);

  const day = state.clock.dayIndex;
  assert.equal(hasActiveVouch(state, 4), false);
  state.social.vouches[4] = day;
  assert.equal(hasActiveVouch(state, 4), true, 'vouch is active on its final day');
  state.social.vouches[4] = day - 1;
  assert.equal(hasActiveVouch(state, 4), false);
  state.social.vouches[4] = null;
  assert.equal(hasActiveVouch(state, 4), false);
});

test('evaluateNpcBond resolves every tier in priority order', () => {
  const state = makeState();
  ensureSocialDynamicsState(state);
  const tierOf = (opts) => evaluateNpcBond(state, 1, opts);

  let bond = tierOf();
  assert.deepEqual(bond, {
    tier: 'stranger', labelVi: 'Lạ Mặt', tone: 'neutral', isSworn: false,
    isBloodFeud: false, isNemesis: false, affinity: 0, respect: 0, grudge: 0
  });

  setFavor(state, 1, 5);
  assert.equal(tierOf().tier, 'known');
  setFavor(state, 1, 0);
  setAffinity(state, 1, 10);
  assert.equal(tierOf().labelVi, 'Quen Biết');
  setAffinity(state, 1, 40);
  assert.equal(tierOf().tier, 'friend');
  assert.equal(tierOf().labelVi, 'Thân Thiết');
  setAffinity(state, 1, 60);
  bond = tierOf();
  assert.equal(bond.tier, 'confidant');
  assert.equal(bond.labelVi, 'Tri Kỷ');
  assert.equal(bond.tone, 'good');

  state.social.respect['1'] = 39;
  assert.equal(tierOf({ grudge: 30 }).tier, 'confidant', 'arch rival needs respect >= 40');
  state.social.respect['1'] = 40;
  bond = tierOf({ grudge: 30 });
  assert.equal(bond.tier, 'arch_rival');
  assert.equal(bond.labelVi, 'Túc Địch');
  assert.equal(bond.tone, 'warn');

  bond = tierOf({ grudge: 50 });
  assert.equal(bond.tier, 'nemesis');
  assert.equal(bond.labelVi, 'Tử Địch');
  assert.equal(bond.isNemesis, true);
  assert.equal(bond.isBloodFeud, false);

  bond = tierOf({ grudge: 80 });
  assert.equal(bond.tier, 'blood_feud');
  assert.equal(bond.labelVi, 'Huyết Thù');
  assert.equal(bond.tone, 'danger');
  assert.equal(bond.isBloodFeud, true);

  state.social.swornIds.push(1);
  bond = tierOf({ grudge: 95 });
  assert.equal(bond.tier, 'sworn_brothers');
  assert.equal(bond.labelVi, 'Đạo Minh Tri Kỷ');
  assert.equal(bond.isSworn, true);
  assert.equal(bond.grudge, 95);
});

test('propagateGrudgeRipple ignores small deltas and ripples to allies with clamped deltas', () => {
  const allyIds = getNpcRelations(1).allyIds;
  assert.ok(allyIds.length > 0, 'hero 1 must have allies');

  const quiet = makeState();
  assert.deepEqual(propagateGrudgeRipple(quiet, 1, 11), { alliesAffected: [] });
  assert.deepEqual(propagateGrudgeRipple(quiet, 1, 0), { alliesAffected: [] });
  assert.deepEqual(propagateGrudgeRipple(quiet, 'unknown_hero', 40), { alliesAffected: [] });

  // Direct fallback (no callbacks): +10 each, nemesis list recomputed.
  const direct = makeState();
  setGrudge(direct, allyIds[0], 45);
  const res = propagateGrudgeRipple(direct, 1, 20, 'cướp linh thảo');
  assert.deepEqual(res.alliesAffected.map((a) => a.id), allyIds);
  assert.ok(res.alliesAffected.every((a) => a.grudgeDelta === 10));
  assert.equal(res.alliesAffected[0].after, 55);
  assert.equal(res.alliesAffected[0].nameVi, findHero(allyIds[0]).nameVi);
  assert.ok(direct.worldSim.nemesisIds.includes(allyIds[0]));
  assert.ok(!direct.worldSim.nemesisIds.includes(1), 'ripple never touches the source NPC');

  // Callback path with clamps: 60 -> 25 (cap); small delta triggered by afterGrudge -> 8 (floor).
  const calls = [];
  const memories = [];
  const feeds = [];
  const callbacks = {
    adjustGrudgeFn: (s, id, delta, reason) => { calls.push({ id, delta, reason }); return 33; },
    recordMemoryFn: (s, id, tag, text) => memories.push({ id, tag, text }),
    pushFeedFn: (s, payload) => feeds.push(payload)
  };
  const capped = propagateGrudgeRipple(makeState(), 1, 60, '', callbacks);
  assert.ok(capped.alliesAffected.every((a) => a.grudgeDelta === 25 && a.after === 33));
  assert.equal(calls.length, allyIds.length);
  assert.ok(calls.every((c) => c.delta === 25 && c.id !== 1));
  assert.equal(memories.length, allyIds.length);
  assert.equal(feeds.length, 1);
  assert.equal(feeds[0].npcId, 1);

  calls.length = 0;
  const floor = propagateGrudgeRipple(makeState(), 1, 4, '', { ...callbacks, afterGrudge: 50 });
  assert.ok(floor.alliesAffected.every((a) => a.grudgeDelta === 8));
  assert.equal(calls.length, allyIds.length);
  assert.deepEqual(propagateGrudgeRipple(makeState(), 1, 4, '', { afterGrudge: 49 }), { alliesAffected: [] });
});

test('propagateFavorRipple raises respect and ripples to allies only for big favors', () => {
  const allyIds = getNpcRelations(1).allyIds;
  const small = makeState();
  const r1 = propagateFavorRipple(small, 1, 10);
  assert.deepEqual(r1, { alliesAffected: [], respectGain: 4 });
  assert.equal(respectOf(small, 1), 4);
  assert.deepEqual(propagateFavorRipple(small, 1, 0), { alliesAffected: [], respectGain: 0 });

  const big = makeState();
  const memories = [];
  const r2 = propagateFavorRipple(big, 1, 40, 'hộ tống', { recordMemoryFn: (s, id) => memories.push(id) });
  assert.equal(r2.respectGain, 14);
  assert.equal(respectOf(big, 1), 14);
  assert.deepEqual(r2.alliesAffected, allyIds.map((id) => findHero(id).nameVi));
  for (const id of allyIds) {
    assert.equal(respectOf(big, id), 5);
    assert.equal(big.social.affinity[String(id)], 4);
  }
  assert.deepEqual(memories, allyIds);

  assert.equal(propagateFavorRipple(makeState(), 1, 100).respectGain, 16, 'respect gain caps at 16');
  assert.equal(propagateFavorRipple(makeState(), 1, 14).alliesAffected.length, 0, 'below 15 favor no ripple');
});

test('swornBondWithNpc enforces requirements, awards fame, and logs chronicle', () => {
  const state = makeState();
  ensureSocialDynamicsState(state);
  assert.throws(() => swornBondWithNpc(state, 'nobody'), { code: 'npc.not_found' });

  setAffinity(state, 1, 84);
  state.social.respect['1'] = 80;
  assert.throws(() => swornBondWithNpc(state, 1), { code: 'sworn.requirements' });
  setAffinity(state, 1, 85);
  state.social.respect['1'] = 74;
  assert.throws(() => swornBondWithNpc(state, 1), { code: 'sworn.requirements' });
  state.social.respect['1'] = 75;
  setGrudge(state, 1, 20);
  assert.throws(() => swornBondWithNpc(state, 1), { code: 'sworn.requirements' });
  setGrudge(state, 1, 19);

  const fameBefore = state.player.fame;
  const chronicleBefore = state.chronicle.length;
  const res = swornBondWithNpc(state, HERO.code);
  assert.equal(res.daysAdvanced, 0);
  assert.match(res.message, /Kết bái Đạo Minh/);
  assert.deepEqual(state.social.swornIds, [1]);
  assert.equal(state.player.fame, fameBefore + 20);
  assert.equal(state.chronicle.length, chronicleBefore + 1);
  assert.match(state.chronicle.at(-1).title, /Kết Bái Đạo Minh/);
  assert.equal(isSwornBrother(state, 1), true);
  assert.equal(evaluateNpcBond(state, 1).tier, 'sworn_brothers');

  assert.throws(() => swornBondWithNpc(state, 1), { code: 'sworn.already' });
  assert.equal(state.player.fame, fameBefore + 20, 'no double fame');
});

test('redeemExtendedFavor mediate prefers linked nemesis and reduces grudge by 35', () => {
  const state = makeState();
  ensureSocialDynamicsState(state);
  assert.throws(() => redeemExtendedFavor(state, 1, 'mediate'), { code: 'favor.insufficient' });
  setFavor(state, 1, 30);
  assert.throws(() => redeemExtendedFavor(state, 1, 'mediate'), { code: 'favor.no_nemesis' });
  assert.equal(state.social.favors[1], 30, 'favor kept when no nemesis exists');

  const relations = getNpcRelations(1);
  const linked = new Set([...relations.allyIds, ...relations.rivalIds]);
  const sameFaction = HERO_NPCS.find((h) => h.id !== 1 && h.factionId === HERO.factionId);
  const outsider = HERO_NPCS.find((h) => h.factionId !== HERO.factionId && !linked.has(h.id));
  assert.ok(sameFaction && outsider);
  setGrudge(state, sameFaction.id, 60);
  setGrudge(state, outsider.id, 95);

  const res = redeemExtendedFavor(state, 1, 'mediate');
  assert.equal(res.daysAdvanced, 0);
  assert.match(res.message, new RegExp(sameFaction.nameVi));
  assert.equal(state.worldSim.npcStates[sameFaction.id].grudge, 25);
  assert.equal(state.worldSim.npcStates[outsider.id].grudge, 95);
  assert.equal(state.social.favors[1], 5);
  assert.deepEqual(state.worldSim.nemesisIds, [outsider.id]);

  // Falls back to the outsider when no preferred nemesis remains; callback path used.
  setFavor(state, 1, 25);
  const calls = [];
  redeemExtendedFavor(state, 1, 'mediate', {
    adjustGrudgeFn: (s, id, delta) => { calls.push({ id, delta }); return 60; }
  });
  assert.deepEqual(calls, [{ id: outsider.id, delta: -35 }]);
  assert.equal(state.social.favors[1], 0);
});

test('redeemExtendedFavor vouch grants 10-day faction protection and rejects unknown uses', () => {
  const state = makeState();
  ensureSocialDynamicsState(state);
  assert.throws(() => redeemExtendedFavor(state, 1, 'vouch'), { code: 'favor.insufficient' });
  setFavor(state, 1, 20);
  const day = state.clock.dayIndex;
  const res = redeemExtendedFavor(state, 1, 'vouch');
  assert.equal(res.daysAdvanced, 0);
  assert.match(res.message, /10 ngày/);
  assert.match(res.message, /Quỷ Thị/);
  assert.equal(state.social.vouches[HERO.factionId], day + 10);
  assert.equal(state.social.favors[1], 0);
  assert.equal(hasActiveVouch(state, HERO.factionId), true);
  state.clock.dayIndex = day + 10;
  assert.equal(hasActiveVouch(state, HERO.factionId), true);
  state.clock.dayIndex = day + 11;
  assert.equal(hasActiveVouch(state, HERO.factionId), false);

  setFavor(state, 1, 50);
  assert.throws(() => redeemExtendedFavor(state, 1, 'bribe'), { code: 'favor.invalid_use' });
  assert.throws(() => redeemExtendedFavor(state, 'ghost', 'vouch'), { code: 'npc.not_found' });
});

test('getNpcTradePreference is deterministic by stats and dao path', () => {
  const plain = { stats: { war: 50, int: 50, com: 50, pol: 50, ldr: 50 } };
  assert.deepEqual(getNpcTradePreference(plain, 'weapon'), { bidMultiplier: 1, askMultiplier: 1, likesVi: '' });

  const warrior = { stats: { war: 90, int: 40, com: 40, pol: 40, ldr: 40 } };
  const w = getNpcTradePreference(warrior, 'weapon');
  assert.equal(w.bidMultiplier, 1.12);
  assert.equal(w.askMultiplier, 0.94);
  assert.match(w.likesVi, /Pháp khí/);
  assert.equal(getNpcTradePreference(warrior, 'herb').bidMultiplier, 1);

  assert.equal(getNpcTradePreference(plain, 'armor', 'body').askMultiplier, 0.94);
  assert.equal(getNpcTradePreference(plain, 'ore', 'formation').bidMultiplier, 1.12);
  assert.deepEqual(
    [getNpcTradePreference(plain, 'pill', 'alchemy').bidMultiplier, getNpcTradePreference(plain, 'pill', 'alchemy').askMultiplier],
    [1.10, 0.95]
  );
  assert.deepEqual(
    [getNpcTradePreference(plain, 'silk', 'merchant').bidMultiplier, getNpcTradePreference(plain, 'silk', 'merchant').askMultiplier],
    [1.10, 0.96]
  );
  // Hero 1: int 100, pol 92 -> talisman + alchemy profiles.
  assert.equal(getNpcTradePreference(HERO, 'gem').bidMultiplier, 1.12);
  assert.equal(getNpcTradePreference(HERO, 'tea').bidMultiplier, 1.10);
  assert.equal(getNpcTradePreference(HERO, 'weapon').bidMultiplier, 1);
  assert.deepEqual(getNpcTradePreference(HERO, 'gem'), getNpcTradePreference(HERO, 'gem'));
  assert.deepEqual(getNpcTradePreference(null, 'gem'), { bidMultiplier: 1, askMultiplier: 1, likesVi: '' });
});

test('npcAskMultiplier and npcBidMultiplier react to bond and stay within clamps', () => {
  const state = makeState();
  ensureSocialDynamicsState(state);
  assert.equal(npcAskMultiplier(state, 1, 'weapon'), 1);
  assert.equal(npcBidMultiplier(state, 1, 'weapon'), 1);
  assert.equal(npcBidMultiplier(state, 1, 'gem'), 1.12);
  assert.equal(npcAskMultiplier(state, 1, 'gem'), 0.94);

  setAffinity(state, 1, 50);
  state.social.respect['1'] = 50;
  const bidFriendly = npcBidMultiplier(state, 1, 'weapon');
  const askFriendly = npcAskMultiplier(state, 1, 'weapon');
  assert.ok(bidFriendly > 1 && askFriendly < 1);
  assert.equal(npcBidMultiplier(state, 1, 'weapon'), bidFriendly, 'deterministic');

  state.social.swornIds.push(1);
  assert.ok(npcBidMultiplier(state, 1, 'weapon') > bidFriendly);
  assert.ok(npcAskMultiplier(state, 1, 'weapon') < askFriendly);

  setAffinity(state, 1, 100);
  state.social.respect['1'] = 100;
  assert.equal(npcAskMultiplier(state, 1, 'gem'), 0.72, 'ask floor');
  assert.equal(npcBidMultiplier(state, 1, 'gem'), 1.35, 'bid ceiling');

  const foe = makeState();
  setGrudge(foe, 1, 50);
  assert.equal(npcAskMultiplier(foe, 1, 'weapon'), 1.2);
  assert.equal(npcBidMultiplier(foe, 1, 'weapon'), 0.85);
  setGrudge(foe, 1, 80);
  assert.equal(npcAskMultiplier(foe, 1, 'weapon'), 1.35);
  assert.equal(npcBidMultiplier(foe, 1, 'weapon'), 0.85, 'bid floor');
});

test('sellDirectToNpc pays linh thạch, updates bag/bond, and enforces the daily cap', () => {
  const state = makeState();
  const liquidBefore = state.ledger.liquid;
  const res = sellDirectToNpc(state, 1, SWORD_BLANK.id, 2);
  const expectedUnit = Math.max(5, Math.round(Math.round(150 * 0.82) * 1)); // 123
  assert.equal(res.unitPrice, expectedUnit);
  assert.equal(res.totalEarned, expectedUnit * 2);
  assert.equal(res.daysAdvanced, 0);
  assert.match(res.message, /linh thạch/);
  assert.equal(state.ledger.liquid, liquidBefore + expectedUnit * 2);
  assert.equal(state.ledger.entries.at(-1).journalCode, 'NPC.STALL_SELL');
  assert.equal(state.bag[HERO.cityId][SWORD_BLANK.id], 8);
  assert.equal(state.social.affinity['1'], 2);
  assert.equal(respectOf(state, 1), 2, 'derived 1 + 1 respect');
  const key = `${state.clock.dayIndex}:1`;
  assert.equal(state.social.npcBuyLimit[key], 2);

  sellDirectToNpc(state, 1, SWORD_BLANK.id, 3);
  assert.equal(state.social.npcBuyLimit[key], 5);
  assert.throws(() => sellDirectToNpc(state, 1, SWORD_BLANK.id, 1), { code: 'npc.buy_limit' });
  assert.equal(state.bag[HERO.cityId][SWORD_BLANK.id], 5, 'cap rejection keeps the bag intact');

  // Next day resets the cap and prunes stale keys.
  state.clock.dayIndex += 1;
  sellDirectToNpc(state, 1, SWORD_BLANK.id, 1);
  assert.equal(state.social.npcBuyLimit[key], undefined);
  assert.equal(state.social.npcBuyLimit[`${state.clock.dayIndex}:1`], 1);

  // Selling the last units removes the stack.
  sellDirectToNpc(state, 1, HERB.id, 3);
  assert.equal(state.bag[HERO.cityId][HERB.id], undefined);
});

test('sellDirectToNpc custom base price uses the multiplier at sale time', () => {
  const state = makeState();
  const mult = npcBidMultiplier(state, 1, 'weapon');
  const res = sellDirectToNpc(state, 1, SWORD_BLANK.id, 1, 200);
  assert.equal(res.unitPrice, Math.max(5, Math.round(200 * mult)));
  const cheap = sellDirectToNpc(state, 1, SWORD_BLANK.id, 1, 1);
  assert.equal(cheap.unitPrice, 5, 'unit price floor is 5 linh thạch');
});

test('sellDirectToNpc rejects blood feud, absent NPCs, bad items, and short bags', () => {
  const feud = makeState();
  setGrudge(feud, 1, 80);
  assert.throws(() => sellDirectToNpc(feud, 1, SWORD_BLANK.id, 1), { code: 'npc.blood_feud' });
  assert.equal(feud.bag[HERO.cityId][SWORD_BLANK.id], 10);
  setGrudge(feud, 1, 79);
  assert.doesNotThrow(() => sellDirectToNpc(feud, 1, SWORD_BLANK.id, 1));

  const away = makeState();
  away.worldSim.npcLocations[1] = 2;
  assert.throws(() => sellDirectToNpc(away, 1, SWORD_BLANK.id, 1), { code: 'npc.not_present' });

  const visiting = makeState({ cityId: 2 });
  visiting.worldSim.npcLocations[1] = 2;
  assert.equal(sellDirectToNpc(visiting, 1, SWORD_BLANK.id, 1).unitPrice, 123, 'npcLocations overrides home city');

  const state = makeState();
  assert.throws(() => sellDirectToNpc(state, 1, 9999, 1), { code: 'item.not_found' });
  assert.throws(() => sellDirectToNpc(state, 1, HERB.id, 4), { code: 'bag.insufficient' });
  assert.throws(() => sellDirectToNpc(state, 1, HERB.id, 0), { code: 'trade.invalid_quantity' });
  assert.throws(() => sellDirectToNpc(state, 1, SWORD_BLANK.id, 6), { code: 'npc.buy_limit' });
  assert.throws(() => sellDirectToNpc(state, 'ghost', HERB.id, 1), { code: 'npc.not_found' });
});

test('pickNpcBuyerForPlayerStall picks the best present buyer deterministically', () => {
  const state = makeState();
  ensureSocialDynamicsState(state);
  const gem = { category: 'gem' };
  const visitor = HERO_NPCS.find((h) => h.id !== 1 && h.cityId !== HERO.cityId);

  const solo = pickNpcBuyerForPlayerStall(state, HERO.cityId, gem);
  assert.deepEqual(solo, { npcId: 1, npcNameVi: HERO.nameVi, multiplier: 1.12 });

  state.worldSim.npcLocations[visitor.id] = HERO.cityId;
  setAffinity(state, visitor.id, 100);
  state.social.respect[String(visitor.id)] = 100;
  const best = pickNpcBuyerForPlayerStall(state, HERO.cityId, gem);
  assert.equal(best.npcId, visitor.id);
  assert.equal(best.multiplier, npcBidMultiplier(state, visitor.id, 'gem'));
  assert.deepEqual(pickNpcBuyerForPlayerStall(state, HERO.cityId, gem), best, 'deterministic');

  setGrudge(state, visitor.id, 80);
  assert.equal(pickNpcBuyerForPlayerStall(state, HERO.cityId, gem).npcId, 1, 'blood feud excluded');
  setGrudge(state, 1, 90);
  assert.equal(pickNpcBuyerForPlayerStall(state, HERO.cityId, gem), null);

  const occupied = new Set(HERO_NPCS.map((h) => h.cityId));
  const emptyCity = [45, 46, 47, 48, 49, 50].find((id) => !occupied.has(id));
  assert.equal(pickNpcBuyerForPlayerStall(makeState(), emptyCity, gem), null);
  assert.equal(pickNpcBuyerForPlayerStall(state, HERO.cityId, null), null);
});
