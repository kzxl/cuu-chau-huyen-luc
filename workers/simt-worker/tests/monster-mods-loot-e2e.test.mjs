import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { refreshGateView } from '../src/modules/gates.js';
import { refreshWildView } from '../src/modules/wilderness.js';
import { computeCombatAffixModifiers } from '../src/modules/crafting-affixes.js';
import { computeMonsterLootScaling, rollMonsterMods } from '../src/modules/monster-mods.js';

const newGame = (id, seed = 2027) => SimEngine.createNew({ campaignId: id, name: 'Test', scenarioCode: '184', seed });

test('refreshGateView and refreshWildView attach monster mod badges without mutating rngState', () => {
  const e = newGame('mm-view-1');
  const gate = e.state.worldSim.gates[0];
  e.state.player.currentCityId = gate.anchorCityId;
  assert.equal(e.executeCommand('world.realms', `gate:enter:${gate.id}`).ok, true);
  const gateSession = e.state.activeSession;
  gateSession.danger = 4;
  gateSession.step = 3;
  const rngBeforeGate = e.state.rngState;
  refreshGateView(e.state, gateSession);
  assert.equal(e.state.rngState, rngBeforeGate);
  assert.ok(gateSession.foeSight?.modBadges?.mods?.length > 0);
  assert.ok(gateSession.foeSight.modBadges.lootLineVi.includes('%'));

  const w = newGame('mm-view-2');
  assert.equal(w.executeCommand('world.chronicle', 'wild:enter:forest').ok, true);
  const wildSession = w.state.activeSession;
  wildSession.danger = 4;
  wildSession.step = 3;
  wildSession.encounter = { kind: 'pack', resolved: false };
  const rngBeforeWild = w.state.rngState;
  refreshWildView(w.state, wildSession);
  assert.equal(w.state.rngState, rngBeforeWild);
  assert.ok(wildSession.foeSight?.modBadges?.mods?.length > 0);
});

test('equipped PoE affixes scale loot multipliers and trigger leech / Qi-on-kill in gate victory', () => {
  const e = newGame('mm-leech-1');
  e.state.cultivation.realmTier = 4;
  e.state.cultivation.spiritQi = 5;
  e.state.cultivation.maxSpiritQi = 60;
  e.state.player.stamina = 70;
  e.state.player.equipment = { ...(e.state.player.equipment || {}), sword: 16, ring: 37 };
  e.state.player.workshop = {
    ...(e.state.player.workshop || {}),
    slotAffixes: {
      sword: [{ id: 'blood_leech', tier: 3 }, { id: 'extra_void_dmg', tier: 2 }],
      ring: [{ id: 'iiq_hoarder', tier: 2 }, { id: 'iir_fortune', tier: 2 }],
    },
  };
  const mods = computeCombatAffixModifiers(e.state);
  assert.ok(mods.leechHpPct > 0);
  assert.ok(mods.qiOnKill > 0);
  assert.ok(mods.iiqPct > 0);
  assert.ok(mods.iirPct > 0);

  const gate = e.state.worldSim.gates[0];
  e.state.player.currentCityId = gate.anchorCityId;
  assert.equal(e.executeCommand('world.realms', `gate:enter:${gate.id}`).ok, true);
  const res = e.executeCommand('world.realms', 'gate:act:advance');
  assert.equal(res.ok, true);
  assert.ok(e.state.player.stamina > 70, 'Expected blood_leech to recover stamina on victory');
  assert.ok(e.state.player.stamina <= e.state.player.maxStamina, 'Expected leech stamina capped at maxStamina');
  assert.ok(e.state.cultivation.spiritQi > 5, 'Expected qiOnKill to recover spiritQi on victory');
  assert.ok(res.clash?.mitigation?.extraNotesVi?.length > 0, 'Expected extra_void_dmg note in mitigation');
});

test('multi-mod monsters strictly out-scale 0-mod baseline loot multipliers', () => {
  const base = computeMonsterLootScaling(rollMonsterMods({ seed: 's', countOverride: 0 }));
  const rare = computeMonsterLootScaling(rollMonsterMods({ seed: 's', danger: 4, isBoss: true, countOverride: 4 }));
  assert.equal(base.quantityMult, 1);
  assert.ok(rare.quantityMult > base.quantityMult);
  assert.ok(rare.rarityMult > base.rarityMult);
  assert.ok(rare.extraDropChance > base.extraDropChance);
});
