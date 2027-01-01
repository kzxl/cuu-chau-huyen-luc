import test from 'node:test';
import assert from 'node:assert/strict';
import { registerNpcForgedArtifact, recordNpcWieldedDeed, renderWeaponLegendsSection, getPlayerForgeRank } from '../src/modules/gear-provenance.js';
import { computeCraftRenown } from '../src/modules/craft-renown.js';

test('NPC forged artifacts use compact storage and shared unique LOT sequence', () => {
  const state = { player: { fame: 0, gearProvenance: { legends: [{ lotCode: 'player' }] } }, clock: { dayIndex: 5 } };
  const untouched = state.player.gearProvenance.legends;
  const a = registerNpcForgedArtifact(state, { npcId: 8, npcNameVi: 'Lạc sư', itemId: 36, masterSeal: true });
  const b = registerNpcForgedArtifact(state, { npcId: 9, itemId: 37 });
  assert.deepEqual(Object.keys(a), ['i','l','t','q','s','m','mn','w','wn','f','c','d','st']);
  assert.notEqual(a.i, b.i);
  assert.notEqual(a.l, b.l);
  assert.equal(state.player.gearProvenance.legends, untouched);
  assert.equal(state.worldSim.npcArtifacts.length, 2);
});

test('NPC wielded deeds never grant player forging fame', () => {
  const state = { player: { fame: 10, gearProvenance: { seq: 0, legends: [{ instanceId: 'npc1', creatorId: 'npc:8', itemNameVi: 'Kiếm', fameScore: 90, legendTier: 2 }], npcWielded: [{ instanceId: 'npc1', npcId: 8, npcNameVi: 'Danh sư' }] } } };
  recordNpcWieldedDeed(state, 8, { fameDelta: 20, summary: 'Chiến thắng' });
  assert.equal(state.player.fame, 10);
  assert.equal(Boolean(state.chronicle?.some(x => /Danh vọng người rèn \+/.test(JSON.stringify(x)))), false);
});

test('forging renown excludes NPC forged hall entries', () => {
  const state = { player: { gearProvenance: { legends: [{ creatorId: 'npc:2', masterSeal: true, legendTier: 3 }, { creatorId: 'player', masterSeal: true, legendTier: 2 }] } } };
  assert.equal(computeCraftRenown(state, 'forging').breakdown.achievements, 10);
});

test('hall merges player and NPC artifacts with maker badges and player rank', () => {
  const state = { player: { gearProvenance: { legends: [{ instanceId: 'p', creatorId: 'player', creatorName: 'Người rèn', itemId: 36, itemNameVi: 'Kiếm', fameScore: 60, qualityNameVi: 'Tinh Chế', status: 'bag', killCount: 0, battleCount: 0 }] } }, worldSim: { npcArtifacts: [{ i: 'n', l: 'LOT-N', t: 37, q: 'fine', s: 0, m: 4, mn: 'Danh sư', w: 4, wn: 'Danh sư', f: 100, c: null, d: 1, st: 'wielded' }] } };
  const section = renderWeaponLegendsSection(state);
  assert.equal(section.entries.length, 2);
  assert.ok(section.rows.some(row => row.details.some(x => x.label === 'Người rèn' && x.value.startsWith('[Người chơi]'))));
  assert.ok(section.rows.some(row => row.details.some(x => x.label === 'Người rèn' && x.value.startsWith('[NPC]'))));
  assert.deepEqual(getPlayerForgeRank(state), { rank: 2, total: 2 });
});

test('hall rendering does not create NPC artifact storage', () => {
  const state = { player: { gearProvenance: { legends: [] } }, worldSim: {} };
  renderWeaponLegendsSection(state);
  assert.equal(Object.hasOwn(state.worldSim, 'npcArtifacts'), false);
});

test('Slice B1 reconciliation remains deterministic and within NPC caps', async (t) => {
  let npcCrafting;
  try { npcCrafting = await import('../src/modules/world-sim/npc-crafting.js'); }
  catch { t.skip('Slice B1 npc-crafting.js is not present in this checkout'); return; }
  const makeState = () => ({ rngState: 123, worldSim: {}, clock: { dayIndex: 0 } });
  const a = makeState(), b = makeState();
  for (let year = 0; year < 200; year += 1) {
    npcCrafting.reconcileNpcCrafting(a, year * 360);
    npcCrafting.reconcileNpcCrafting(b, year * 360);
    assert.deepEqual(a, b);
    assert.ok((a.worldSim.npcArtifacts?.length ?? 0) <= 24);
    assert.ok(npcCrafting.countGlobalNpcPills(a) <= 12);
    assert.ok((a.worldSim.npcArtifacts ?? []).filter(x => x.st !== 'lost' && x.f >= 100).length <= 3);
    assert.equal(a.rngState, 123);
  }
});
