import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { MYSTIC_REALMS, findMysticRealm } from '../src/core/world-data.js';
import { findItem } from '../src/modules/economy-data.js';
import {
  APEX_REALM_TIER,
  REALM_ELEMENT_PROFILES,
  REALM_KIND_PROFILES,
  delveFloorThreshold,
  getRealmDelveProfile,
} from '../src/modules/adventures.js';

const WARD_ID = 28;

function game(id, seed = 4242) {
  const e = SimEngine.createNew({ campaignId: id, name: 'Mạc Trần', scenarioCode: '184', seed });
  e.state.cultivation.realmTier = 4;
  e.state.player.stamina = 120;
  e.state.player.fatigue = 0;
  return e;
}

test('every realm kind and element in MYSTIC_REALMS resolves to a specific profile', () => {
  const kinds = new Set(MYSTIC_REALMS.map((r) => r.kind));
  const elements = new Set(MYSTIC_REALMS.map((r) => r.element));
  for (const kind of kinds) assert.ok(Object.hasOwn(REALM_KIND_PROFILES, kind), `missing kind profile: ${kind}`);
  for (const element of elements) assert.ok(Object.hasOwn(REALM_ELEMENT_PROFILES, element), `missing element profile: ${element}`);
  for (const realm of MYSTIC_REALMS) {
    const p = getRealmDelveProfile(realm);
    assert.equal(p.kindKnown, true, realm.code);
    assert.equal(p.elementKnown, true, realm.code);
    assert.equal(p.kind, realm.kind);
    assert.equal(p.element, realm.element);
  }
});

test('unknown kind/element falls back safely to neutral modifiers and legacy pools', () => {
  const p = getRealmDelveProfile({ kind: 'nope', element: 'plaid', minRealmTier: 0 });
  assert.equal(p.kindKnown, false);
  assert.equal(p.elementKnown, false);
  assert.equal(p.expMult, 1);
  assert.equal(p.hazardBias, 0);
  assert.ok(p.firstDrops.length > 0 && p.rareDrops.length > 0 && p.epicDrops.length > 0);
  assert.deepEqual(p.bonusDrops, []);
  assert.doesNotThrow(() => getRealmDelveProfile(null));
});

test('every drop itemId in the delve tables exists in economy-data', () => {
  const ids = [];
  for (const k of Object.values(REALM_KIND_PROFILES)) ids.push(...k.firstDrops, ...k.rareDrops, ...k.epicDrops);
  for (const el of Object.values(REALM_ELEMENT_PROFILES)) ids.push(...el.bonusDrops);
  ids.push(...getRealmDelveProfile({ kind: 'abyss', element: 'azure', minRealmTier: APEX_REALM_TIER }).epicDrops);
  for (const id of ids) assert.ok(findItem(id), `unknown itemId ${id}`);
});

test('realms with different kind/element produce distinct prompts, modifiers and loot pools', () => {
  const peak = findMysticRealm('jade_pool_peak');
  const abyss = findMysticRealm('northern_sea_abyss');
  assert.notEqual(peak.kind, abyss.kind);
  assert.notEqual(peak.element, abyss.element);
  const a = getRealmDelveProfile(peak);
  const b = getRealmDelveProfile(abyss);
  assert.notEqual(a.steps.outerVi, b.steps.outerVi);
  assert.notEqual(a.steps.innerWinVi, b.steps.innerWinVi);
  assert.notEqual(a.auraVi, b.auraVi);
  assert.notEqual(a.hazardBias, b.hazardBias);
  assert.ok(b.hazardBias > a.hazardBias, 'abyss should be riskier than an immortal peak');
  assert.notDeepEqual(a.firstDrops, b.firstDrops);
  assert.notDeepEqual(a.epicDrops, b.epicDrops);
  assert.notDeepEqual(a.bonusDrops, b.bonusDrops);

  const e1 = game('variety_a');
  const s1 = e1.executeCommand('world.realms', 'delve:start:jade_pool_peak');
  const e2 = game('variety_b');
  const s2 = e2.executeCommand('world.realms', 'delve:start:northern_sea_abyss');
  assert.equal(s1.ok, true, s1.message);
  assert.equal(s2.ok, true, s2.message);
  assert.ok(a.firstDrops.includes(s1.session.loot.items[0]));
  assert.ok(b.firstDrops.includes(s2.session.loot.items[0]));
  assert.ok(s1.session.narrativeVi.includes(a.auraVi));
  assert.ok(s2.session.narrativeVi.includes(b.auraVi));
  assert.notEqual(s1.session.beats[0].textVi, s2.session.beats[0].textVi);
});

test('a synthetic minRealmTier 5 realm gets apex scaling', () => {
  const base = getRealmDelveProfile({ kind: 'abyss', element: 'azure', minRealmTier: 4 });
  const apex = getRealmDelveProfile({ kind: 'abyss', element: 'azure', minRealmTier: APEX_REALM_TIER });
  assert.equal(base.apex, false);
  assert.equal(apex.apex, true);
  assert.ok(apex.titleVi.startsWith('Thái Cổ Cấm Cảnh'));
  assert.ok(apex.expMult > base.expMult && apex.qiMult > base.qiMult && apex.cashMult > base.cashMult);
  assert.ok(apex.hazardBias > base.hazardBias && apex.hazardMult > base.hazardMult);
  assert.ok(apex.bonusChance > base.bonusChance);
  assert.ok(apex.epicDrops.length > base.epicDrops.length);
  for (const f of [2, 3]) assert.ok(delveFloorThreshold(5, f, apex) > delveFloorThreshold(5, f, base));
  // Legacy threshold preserved for the neutral profile.
  const neutral = getRealmDelveProfile({});
  assert.equal(delveFloorThreshold(3, 2, neutral), 3 * 24 + 40);
  assert.equal(delveFloorThreshold(3, 3, neutral), 3 * 30 + 62);
});

function fullClear(seed) {
  const e = game(`variety_full_${seed}`, seed);
  const cityId = e.state.player.currentCityId;
  if (!e.state.bag[cityId]) e.state.bag[cityId] = {};
  const bagBefore = { ...e.state.bag[cityId] };
  const start = e.executeCommand('world.realms', 'delve:start:eastern_sea_dragon_palace');
  assert.equal(start.ok, true, start.message);
  assert.equal(start.session.kind, 'delve');
  assert.equal(start.session.step, 1);
  assert.equal(start.session.totalSteps, 3);
  assert.equal(start.session.realmKind, 'dragon_palace');
  assert.equal(start.session.realmElement, 'azure');
  assert.ok(start.session.beats.length >= 1);
  e.state.bag[cityId][WARD_ID] = 2;
  const d2 = e.executeCommand('world.realms', 'delve:act:use_ward');
  assert.equal(d2.ok, true, d2.message);
  assert.equal(d2.session.step, 2);
  assert.ok(d2.session.choices.some((c) => c.commandId === 'delve:act:deeper'));
  const d3 = e.executeCommand('world.realms', 'delve:act:use_ward');
  assert.equal(d3.ok, true, d3.message);
  assert.equal(d3.session, null);
  assert.equal(e.state.activeSession, null);
  const done = d3.completedSession;
  assert.equal(done?.kind, 'delve');
  assert.ok(done.beats.length >= 3, 'beats[] accumulates across floors');
  const bagAfter = e.state.bag[cityId];
  const gained = Object.keys(bagAfter)
    .map(Number)
    .filter((id) => id !== WARD_ID && (bagAfter[id] ?? 0) > (bagBefore[id] ?? 0))
    .sort((x, y) => x - y);
  for (const id of gained) assert.ok(findItem(id), `loot item ${id} exists`);
  const profile = getRealmDelveProfile(findMysticRealm('eastern_sea_dragon_palace'));
  assert.ok(profile.epicDrops.some((id) => gained.includes(id)), 'sanctum drop comes from the kind epic pool');
  assert.ok(profile.firstDrops.some((id) => gained.includes(id)), 'outer drop comes from the kind first pool');
  return { message: d3.message, gained, beats: done.beats.map((b) => b.textVi) };
}

test('full 3-step delve completes deterministically with valid session fields and beats', () => {
  const a = fullClear(777);
  const b = fullClear(777);
  assert.deepEqual(a, b);
});
