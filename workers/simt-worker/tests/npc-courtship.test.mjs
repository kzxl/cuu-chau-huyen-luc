import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { activeBonds, MAX_COMPANIONS, makeBond, syncPrimary, ensureCompanionState } from '../src/modules/companion/core.js';
import {
  COURTSHIP_MIN_AFFINITY,
  COURTSHIP_SOFT_DECLINE_COOLDOWN_DAYS,
  COURTSHIP_PROPOSE_DECLINE_COOLDOWN_DAYS,
  COURTSHIP_COOLDOWN_DAYS,
  buildCourtshipProposal,
  genderMatchesPreference,
  isCourtshipEligible,
  normalizeCourtshipPreference,
  pickCourtshipCandidate
} from '../src/modules/npc-interactions/courtship.js';
import { executeProposalAction } from '../src/modules/npc-interactions/sessions.js';
import { renderNpcProposalsSection } from '../src/modules/npc-interactions/encounters-and-stalls.js';
import { tickNpcInteractions } from '../src/modules/npc-interactions/proposals.js';

// Assembled from fragments so this file itself never carries the retired currency words.
const BANNED_WORDS = new RegExp([
  `\\b${['q', 'u', 'a', 'n'].join('')}\\b`,
  ['ti', 'ền'].join(''),
  ['ngân', ' lượng'].join(''),
  '\\bundefined\\b',
  `\\b${['N', 'a', 'N'].join('')}\\b`
].join('|'), 'i');
const FEMALE = HERO_NPCS.filter((h) => h.gender === 'female');
const MALE = HERO_NPCS.filter((h) => h.gender === 'male');

/** Fresh campaign where every hero is fond (`affinity`), alive, grudge-free and at the player's realm. */
function fresh(gender = 'male', affinity = 50, seed = 4242) {
  const engine = SimEngine.createNew({ campaignId: `court_${seed}`, name: 'Lâm Phong', scenarioCode: '184', seed, gender });
  const s = engine.state;
  s.worldSim.npcProposals = [];
  s.social.affinity = {};
  const tier = s.cultivation?.realmTier ?? 0;
  for (const h of HERO_NPCS) {
    s.social.affinity[h.id] = affinity;
    const st = s.worldSim.npcStates[h.id];
    st.realmTier = tier;
    st.grudge = 0;
    delete st.alive;
  }
  return s;
}

let nextId = 900;
const alloc = () => nextId++;

function setAff(state, npc, value) {
  state.social.affinity[npc.id] = value;
}

function proposeFor(state, npc, affinity) {
  setAff(state, npc, affinity);
  const prop = buildCourtshipProposal(state, state.worldSim, npc, alloc);
  state.worldSim.npcProposals.push(prop);
  return prop;
}

test('(a) gender preference: opposite by default, any and same work', () => {
  assert.equal(normalizeCourtshipPreference(undefined), 'opposite');
  assert.equal(normalizeCourtshipPreference('ANY'), 'any');
  assert.equal(normalizeCourtshipPreference('same'), 'same');
  assert.equal(normalizeCourtshipPreference('weird'), 'opposite');
  assert.equal(genderMatchesPreference('male', 'female'), true);
  assert.equal(genderMatchesPreference('male', 'male'), false);
  assert.equal(genderMatchesPreference('female', 'female', 'same'), true);
  assert.equal(genderMatchesPreference('female', 'male', 'same'), false);
  assert.equal(genderMatchesPreference('female', 'female', 'any'), true);

  const maleState = fresh('male');
  const maleEligible = HERO_NPCS.filter((h) => isCourtshipEligible(maleState, h));
  assert.ok(maleEligible.length > 0);
  assert.ok(maleEligible.every((h) => h.gender === 'female'));
  assert.equal(pickCourtshipCandidate(maleState, maleState.worldSim).gender, 'female');

  const femaleState = fresh('female');
  const femaleEligible = HERO_NPCS.filter((h) => isCourtshipEligible(femaleState, h));
  assert.ok(femaleEligible.length > 0);
  assert.ok(femaleEligible.every((h) => h.gender === 'male'));
  assert.equal(pickCourtshipCandidate(femaleState, femaleState.worldSim).gender, 'male');

  femaleState.player.courtshipPreference = 'any';
  assert.equal(HERO_NPCS.filter((h) => isCourtshipEligible(femaleState, h)).length, HERO_NPCS.length);
  femaleState.player.courtshipPreference = 'same';
  assert.ok(HERO_NPCS.filter((h) => isCourtshipEligible(femaleState, h)).every((h) => h.gender === 'female'));
  assert.equal(isCourtshipEligible(maleState, MALE[0], { preference: 'same' }), true);
});

test('(a) candidate picker prefers the fondest eligible hero and skips used ids', () => {
  const s = fresh('male', 40);
  const [a, b] = FEMALE;
  setAff(s, b, 70);
  assert.equal(pickCourtshipCandidate(s, s.worldSim).id, b.id);
  assert.equal(pickCourtshipCandidate(s, s.worldSim, new Set([b.id])).gender, 'female');
  assert.notEqual(pickCourtshipCandidate(s, s.worldSim, new Set([b.id])).id, b.id);
  assert.ok(a);
});

test('(b) ineligible NPCs are rejected', () => {
  const npc = FEMALE[0];
  const check = (mutate) => {
    const s = fresh('male');
    assert.equal(isCourtshipEligible(s, npc), true, 'baseline eligible');
    mutate(s, s.worldSim.npcStates[npc.id]);
    return isCourtshipEligible(s, npc);
  };
  assert.equal(check((s) => setAff(s, npc, COURTSHIP_MIN_AFFINITY - 1)), false, 'low affinity');
  assert.equal(check((s, st) => { st.alive = false; }), false, 'dead');
  assert.equal(check((s, st) => { st.dead = true; }), false, 'dead flag');
  assert.equal(check((s) => { s.worldSim.lineage.spouseNpcId = npc.id; }), false, 'spouse');
  assert.equal(check((s) => {
    const lineage = ensureCompanionState(s);
    lineage.bonds.push(makeBond({ npcId: npc.id, nameVi: npc.nameVi, role: 'primary', bondedDay: 0 }));
    syncPrimary(s);
  }), false, 'bonded');
  assert.equal(check((s, st) => { st.grudge = 40; }), false, 'grudge');
  assert.equal(check((s, st) => { st.bloodFeud = true; }), false, 'blood feud');
  assert.equal(check((s) => {
    const lineage = ensureCompanionState(s);
    for (const other of MALE.slice(0, MAX_COMPANIONS)) {
      lineage.bonds.push(makeBond({ npcId: other.id, nameVi: other.nameVi, bondedDay: 0 }));
    }
    syncPrimary(s);
  }), false, 'companions full');
  assert.equal(check((s, st) => { st.courtshipCooldownUntil = s.clock.dayIndex + 5; }), false, 'decline cooldown');
  assert.equal(check((s, st) => { st.lastCourtshipDay = s.clock.dayIndex - (COURTSHIP_COOLDOWN_DAYS - 1); }), false, 'recent courtship');
  assert.equal(check((s, st) => { st.realmTier = (s.cultivation?.realmTier ?? 0) + 3; }), false, 'realm gap');
  // A deep bond bridges the realm gap.
  assert.equal(check((s, st) => { st.realmTier = (s.cultivation?.realmTier ?? 0) + 3; setAff(s, npc, 55); }), true, 'gap override');
  // Dynamic minors never court.
  const s = fresh('male');
  assert.equal(isCourtshipEligible(s, { id: 9001, nameVi: 'Tiểu Lan', gender: 'female', isDynamic: true, ageYears: 15 }, { skipReachCheck: true }), false);
});

test('(c) courtship_gift: accept grants a real item + 12 affinity; decline sets a 45-day cooldown', () => {
  const s = fresh('male');
  const npc = FEMALE[0];
  const prop = proposeFor(s, npc, 40);
  assert.equal(prop.kind, 'courtship_gift');
  assert.equal(prop.npcGender, 'female');
  assert.ok([102, 110, 25].includes(prop.giftItemId));
  assert.ok(prop.giftItemNameVi.length > 0);
  assert.equal(s.worldSim.npcStates[npc.id].lastCourtshipDay, s.clock.dayIndex);
  const cityId = s.player.currentCityId;
  const before = Number(s.bag?.[cityId]?.[prop.giftItemId] ?? 0);
  const res = executeProposalAction(s, prop.id, 'accept');
  assert.match(res.message, /\+12 Hảo Cảm/);
  assert.equal(Number(s.bag[cityId][prop.giftItemId]), before + 1);
  assert.equal(s.social.affinity[npc.id], 52);
  assert.equal(s.worldSim.npcProposals.some((p) => p.id === prop.id), false);
  assert.ok(s.worldSim.npcStates[npc.id].memories.some((m) => m.tag === 'courtship_accepted'));

  const s2 = fresh('female');
  const suitor = MALE[0];
  const p2 = proposeFor(s2, suitor, 40);
  assert.ok([11, 28, 30].includes(p2.giftItemId));
  executeProposalAction(s2, p2.id, 'decline');
  const st = s2.worldSim.npcStates[suitor.id];
  assert.equal(st.courtshipCooldownUntil, s2.clock.dayIndex + COURTSHIP_SOFT_DECLINE_COOLDOWN_DAYS);
  assert.ok(s2.social.affinity[suitor.id] >= 38, 'gentle decline costs at most 2 affinity');
  assert.equal(st.grudge, 0);
  assert.ok(st.memories.some((m) => m.tag === 'courtship_declined'));
  assert.equal(isCourtshipEligible(s2, suitor), false);
});

test('(d) courtship_propose: accept bonds and syncs spouse; decline sets a 90-day cooldown', () => {
  const s = fresh('male');
  const npc = FEMALE[0];
  const prop = proposeFor(s, npc, 65);
  assert.equal(prop.kind, 'courtship_propose');
  const res = executeProposalAction(s, prop.id, 'accept');
  assert.equal(res.verdictTone, 'epic');
  assert.ok(activeBonds(s).some((b) => b.npcId === npc.id && b.role === 'primary'));
  assert.equal(s.worldSim.lineage.spouseNpcId, npc.id);
  assert.equal(s.worldSim.lineage.spouseNameVi, npc.nameVi);
  assert.equal(s.social.affinity[npc.id], 85);
  assert.ok(s.worldSim.npcStates[npc.id].memories.some((m) => m.tag === 'courtship_bonded'));
  assert.equal(isCourtshipEligible(s, npc), false, 'already bonded');

  const s2 = fresh('male');
  const other = FEMALE[1];
  const p2 = proposeFor(s2, other, 65);
  executeProposalAction(s2, p2.id, 'decline');
  const st = s2.worldSim.npcStates[other.id];
  assert.equal(st.courtshipCooldownUntil, s2.clock.dayIndex + COURTSHIP_PROPOSE_DECLINE_COOLDOWN_DAYS);
  assert.equal(s2.social.affinity[other.id], 60);
  assert.equal(activeBonds(s2).length, 0);
});

test('(d) propose accept re-checks companion capacity', () => {
  const s = fresh('female');
  const suitor = MALE[0];
  const prop = proposeFor(s, suitor, 70);
  const lineage = ensureCompanionState(s);
  for (const other of MALE.slice(1, 1 + MAX_COMPANIONS)) lineage.bonds.push(makeBond({ npcId: other.id, nameVi: other.nameVi, bondedDay: 0 }));
  syncPrimary(s);
  const res = executeProposalAction(s, prop.id, 'accept');
  assert.equal(res.verdictTone, 'warn');
  assert.equal(activeBonds(s).some((b) => b.npcId === suitor.id), false);
  assert.equal(s.worldSim.npcProposals.some((p) => p.id === prop.id), false);
});

test('(e) proposals section renders Vietnamese courtship buttons without banned words', () => {
  const s = fresh('male');
  const gift = proposeFor(s, FEMALE[0], 40);
  const propose = proposeFor(s, FEMALE[1], 65);
  const section = renderNpcProposalsSection(s);
  const rowFor = (p) => section.rows.find((r) => r.commands.some((c) => c.id === `npc_prop:accept:${p.id}`));
  const giftRow = rowFor(gift);
  const proposeRow = rowFor(propose);
  assert.deepEqual(giftRow.commands.map((c) => c.label), ['Nhận tâm ý', 'Từ chối khéo']);
  assert.deepEqual(proposeRow.commands.map((c) => c.label), ['Đồng ý kết duyên', 'Chưa thể nhận lời']);
  assert.equal(giftRow.rarityHint, 'epic');
  assert.equal(proposeRow.rarityHint, 'legendary');
  assert.doesNotMatch(JSON.stringify(section), BANNED_WORDS);
});

test('tick spawns at most one courtship proposal, and none from unreachable strangers', () => {
  const s = fresh('male', 50, 777);
  let spawned = false;
  for (let i = 0; i < 30 && !spawned; i += 1) {
    s.worldSim.npcProposals = s.worldSim.npcProposals.filter((p) => p.kind.startsWith('courtship'));
    tickNpcInteractions(s, 1);
    spawned = s.worldSim.npcProposals.some((p) => p.kind.startsWith('courtship'));
  }
  assert.ok(spawned, 'a fond hero eventually courts');
  tickNpcInteractions(s, 3);
  assert.equal(s.worldSim.npcProposals.filter((p) => p.kind.startsWith('courtship')).length, 1);
  const courting = s.worldSim.npcProposals.find((p) => p.kind.startsWith('courtship'));
  assert.equal(courting.npcGender, 'female');

  const stranger = fresh('male', 0, 778);
  for (const h of HERO_NPCS) stranger.worldSim.npcLocations[h.id] = h.cityId === stranger.player.currentCityId ? (stranger.player.currentCityId === 1 ? 2 : 1) : h.cityId;
  stranger.social.affinity = {};
  assert.equal(pickCourtshipCandidate(stranger, stranger.worldSim), null);
});
