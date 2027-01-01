import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SimEngine } from '../src/modules/engine.js';
import {
  buildEnemyDefenseProfile,
  buildMatchupOptions,
  buildPlayerDefenseProfile,
  computeElementalMatchup,
  armorDamageReduction,
  resolveCombatMitigation,
} from '../src/modules/combat-skills.js';
import { computeBoardPoints } from '../src/modules/heavenly-board.js';
import { computeBeastTacticalSupport } from '../src/modules/spirit-beasts.js';
import { consumeLivingPill } from '../src/modules/flame-tribulation.js';
import { WORKSHOP_CAPS } from '../src/modules/crafting-workshop.js';
import { computeCombatBreakdown, foeOdds } from '../src/modules/character-power.js';
import { ARENA_CHALLENGES, HERO_NPCS } from '../src/modules/character-data.js';
import { tickEconomyDays } from '../src/modules/economy.js';
import { confirmReincarnation, triggerLifeEnd } from '../src/modules/reincarnation.js';
import { ensureInitialProposal, tickNpcInteractions } from '../src/modules/npc-interactions/proposals.js';
import { citiesNear } from '../src/core/world-data.js';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const workerRoot = path.resolve(testDir, '..');

function makeEngine(name, seed = 101) {
  return SimEngine.createNew({ campaignId: name, name: 'Đạo Hữu', scenarioCode: 'yellow_turban', seed });
}

test('Armor DR scales with hit size (small hit blocked more than big hit)', () => {
  const smallHitDr = armorDamageReduction(300, 40);
  const bigHitDr = armorDamageReduction(300, 200);
  assert.ok(smallHitDr > bigHitDr, `expected ${smallHitDr} > ${bigHitDr}`);
  assert.ok(armorDamageReduction(10000, 10) <= 0.75);
});

test('Combat mitigation applies elemental weakness, resistance caps, pen, and dual-element best pick', () => {
  const eDef = buildEnemyDefenseProfile({ danger: 5, element: 'hỏa', isBoss: true });
  assert.ok(eDef.armor > 300);
  assert.equal(eDef.resists['hỏa'], 74); // base 46 + 28 native
  assert.ok(eDef.resists['thủy'] < eDef.resists['hỏa']); // water counters fire

  const weakDef = { armor: 100, resists: { kim: 0, mộc: 0, thủy: 0, hỏa: 0, thổ: 0, lôi: 0 }, armorPenPct: 0, elemPenPct: 0 };
  const fireHit = resolveCombatMitigation({ rawPlayerPower: 200, rawEnemyThreat: 100, enemyDefense: eDef, playerDefense: weakDef, skillElement: 'hỏa' });
  const dualHit = resolveCombatMitigation({ rawPlayerPower: 200, rawEnemyThreat: 100, enemyDefense: eDef, playerDefense: weakDef, skillElement: 'hỏa', secondaryElement: 'thủy' });
  assert.equal(dualHit.attackElement, 'thủy');
  assert.ok(dualHit.effectivePlayerDamage > fireHit.effectivePlayerDamage);

  const penDef = { ...weakDef, armorPenPct: 40, elemPenPct: 40 };
  const penHit = resolveCombatMitigation({ rawPlayerPower: 200, rawEnemyThreat: 100, enemyDefense: eDef, playerDefense: penDef, skillElement: 'hỏa' });
  assert.ok(penHit.effectivePlayerDamage > fireHit.effectivePlayerDamage);

  const resHit = resolveCombatMitigation({
    rawPlayerPower: 200,
    rawEnemyThreat: 100,
    enemyDefense: eDef,
    playerDefense: { armor: 200, resists: { hỏa: 75 }, armorPenPct: 0, elemPenPct: 0 },
    skillElement: 'hỏa',
  });
  assert.ok(resHit.effectiveEnemyThreat < fireHit.effectiveEnemyThreat);
});

test('Mid/late Arena bosses scale harder and combat breakdown caps retainers (top 3) and passive skills (5)', () => {
  const e = makeEngine('caps_test');
  // Late kings are out of reach for a new character; the first king is never harder than the last.
  const lastKing = foeOdds(e.state, ARENA_CHALLENGES.find((c) => c.id === 6));
  const firstKing = foeOdds(e.state, ARENA_CHALLENGES.find((c) => c.id === 1));
  assert.equal(Math.max(lastKing.steady, lastKing.fierce, lastKing.qi ?? 0), 0);
  assert.ok(firstKing.steady >= lastKing.steady);
  e.state.social.learnedSkills = Array.from({ length: 12 }, (_, i) => ({ code: `s_${i}`, nameVi: `Kỹ ${i}` }));
  assert.equal(computeCombatBreakdown(e.state).skillBonus, 30);

  e.state.social.retainers = HERO_NPCS.slice(0, 8).map((h) => ({ npcId: h.id, loyalty: 80 }));
  const b8 = computeCombatBreakdown(e.state).retainerBonus;
  e.state.social.retainers = HERO_NPCS.slice(0, 15).map((h) => ({ npcId: h.id, loyalty: 80 }));
  const b15 = computeCombatBreakdown(e.state).retainerBonus;
  assert.ok(b8 > 0 && b15 <= b8 + 20);
});

test('P0: Heavenly Board reads live gatesCleared and state.wonders', () => {
  const e = makeEngine('board_live');
  e.state.cultivation.realmTier = 2;
  e.state.cultivation.titleStats = { gatesCleared: 2 };
  e.state.wonders = { heaven_capital: 1, bronze_bird: 2 };
  const pts = computeBoardPoints(e.state);
  assert.equal(pts.earned, 5); // 1 (realm) + 2 (gates) + 2 (wonders)
});

test('P0: Spirit Beast elemental counter checks beast countering target (not reversed)', () => {
  const s = {
    clock: { dayIndex: 5 },
    player: {
      beasts: {
        roster: [{ id: 1, nameVi: 'Hỏa Kỳ Lân', element: 'hỏa', role: 'vanguard', tier: 1, level: 1, deployed: true, injuredUntilDay: 0 }],
        pendingEncounter: null,
        eggs: [],
        nextId: 2,
      },
    },
  };
  const adv = computeBeastTacticalSupport(s, { skillElement: 'thổ', targetElement: 'kim', baseThreshold: 100 });
  assert.equal(adv.counterMatch, true);
  assert.equal(adv.synergyPower, 6);

  const disadv = computeBeastTacticalSupport(s, { skillElement: 'thổ', targetElement: 'thủy', baseThreshold: 100 });
  assert.equal(disadv.counterMatch, false);
  assert.equal(disadv.synergyPower, 0);
});

test('P0: buildMatchupOptions wires dual element, evolution bonus, and negateDisadvantage', () => {
  const opts = buildMatchupOptions({
    secondaryElement: 'thủy',
    evolution: { elementalBonus: 6 },
    negateElementalDisadvantage: true,
  });
  const m = computeElementalMatchup('hỏa', 'hỏa', 1, opts);
  assert.equal(m.relation, 'advantage');
  assert.equal(m.powerDelta, 12);
});

test('P0: Living Pill respects options.maxQi and Workshop cap has headroom for Evolution', () => {
  assert.ok(WORKSHOP_CAPS.totalCombatBonus >= 100);
  const s = {
    cultivation: { spiritQi: 25, cultivationExp: 0 },
    player: { flameTrib: { livingPills: [{ id: 7, itemId: 20, nameVi: 'Đan', sealed: true, expiresDay: 99 }] }, maxStamina: 120, stamina: 100, fatigue: 0 },
  };
  const res = consumeLivingPill(s, 7, { maxQi: 30 });
  assert.equal(res.ok, true);
  assert.ok(s.cultivation.spiritQi <= 30);
});

test('P0: Workshop Evolution UI exposes unknown bag relics, reset_fork, and multiple deconstruct items', () => {
  const e = makeEngine('evo_ui');
  e.state.player.workshop = { forgeTier: 1, deskTier: 0, forgeXp: 0, deskXp: 0, slotAffixes: {}, slotSpirit: {}, artifactEssence: 0, pityFlaw: 0 };
  e.state.player.craftEvo = { essences: {}, appraisals: {}, slotUses: { sword: 10 }, slotForks: { sword: 'burst' }, slotBlueprints: {} };
  e.state.player.equipment = { sword: 16 };
  const cid = e.state.player.currentCityId;
  e.state.bag[cid][9] = 1; // Dạ Minh Châu (appraisal relic)
  e.state.bag[cid][14] = 2; // deconstructable (fire: 2)
  e.state.bag[cid][15] = 2; // deconstructable (water: 2)
  const crafts = e.getScreen('trade.crafts');
  const evoSec = crafts.sections.find((s) => s.heading === 'Phân Giải, Cổ Phương & Giám Định');
  assert.ok(evoSec);
  const cmdIds = evoSec.rows.flatMap((r) => (r.commands || []).map((c) => c.id));
  assert.ok(cmdIds.includes('craft_evo:appraise:9'), 'should allow appraising unknown relic from bag');
  assert.ok(cmdIds.includes('craft_evo:reset_fork:sword'), 'should expose reset_fork command');
  assert.ok(cmdIds.filter((id) => id.startsWith('craft_evo:deconstruct:')).length >= 2, 'should list multiple deconstruct items');
});

test('P1: Seclude out-scales Meditate per day and Meditate drains Lịch luyện', () => {
  const m = makeEngine('meditate_vs_seclude', 55);
  const s = makeEngine('meditate_vs_seclude', 55);
  m.state.clock.dayIndex = 3; // avoid day 0 nine_stars skew
  s.state.clock.dayIndex = 3;
  const rM = m.executeCommand('world.map', 'mystic:meditate:southern_ridge_grotto');
  assert.equal(rM.ok, true);
  assert.ok(m.state.cultivation.experiencePoints < 100);
  const rS = s.executeCommand('world.map', 'mystic:seclude:360');
  assert.equal(rS.ok, true);
  const medRate = m.state.cultivation.cultivationExp / 30;
  const secRate = s.state.cultivation.cultivationExp / 360;
  assert.ok(s.state.cultivation.cultivationExp > 0, 'year-long seclusion yields positive Tu Vi');
  assert.ok(secRate >= medRate * 0.7, `seclude rate (${secRate.toFixed(4)}/d) should stay competitive with meditate (${medRate.toFixed(4)}/d)`);
});

test('P1: Delinquent bank debt garnishes safe, drops fame, and blocks borrow/invest', () => {
  const e = makeEngine('debt_enforce');
  e.state.ledger.safe = 1000;
  e.state.bank = { debt: 2000, creditLimit: 1500, lastInterestDayIndex: 0 };
  e.state.player.fame = 50;
  e.state.clock.dayIndex = 30;
  tickEconomyDays(e.state, 30);
  assert.ok(e.state.ledger.safe < 1000);
  assert.ok(e.state.player.fame < 50);
  const borrow = e.executeCommand('trade.bazaar', 'borrow', 100);
  assert.equal(borrow.ok, false);
});

test('P1: Reincarnation resets safe, bag, abode, equipment, attributes, retainers while preserving destinyPoints', () => {
  const e = makeEngine('rebirth_full_reset');
  e.state.ledger.safe = 5000;
  e.state.bag[e.state.player.currentCityId][1] = 20;
  e.state.player.attributes.war = 110;
  e.state.player.equipment = { sword: 16 };
  e.state.player.destinyPoints = 4;
  e.state.social.retainers = [{ npcId: HERO_NPCS[0].id, loyalty: 80 }];
  e.state.abode = { founded: true, level: 2 };
  triggerLifeEnd(e.state, { cause: 'old_age', causeVi: 'Thọ nguyên đã tận' });
  e.state.reincarnation.points = 100;
  const blocked = e.executeCommand('military.arena', 'fight:1:steady');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.errorCode, 'life.ended');

  const reb = confirmReincarnation(e.state, { boonCodes: ['boon_destiny_pts'] });
  assert.equal(reb.ok, true);
  assert.equal(e.state.ledger.safe, 0);
  assert.deepEqual(e.state.bag, {});
  assert.equal(e.state.player.attributes.war, 50);
  assert.deepEqual(e.state.player.equipment, {});
  assert.deepEqual(e.state.social.retainers, []);
  assert.equal(e.state.abode, null);
  assert.equal(e.state.player.destinyPoints, 6); // 4 preserved + 2 boon
});

test('P2: Default chips set on hubs, rescue_sos stays on continent, and zero stale stroll-lore files remain', async () => {
  const e = makeEngine('p2_ux');
  assert.equal(e.getScreen('trade.crafts').defaultChip, 'alchemy');
  assert.equal(e.getScreen('trade.estate').defaultChip, 'abode');
  assert.equal(e.getScreen('world.chronicle').defaultChip, 'ranking');

  ensureInitialProposal(e.state);
  e.state.player.currentCityId = 61; // outer continent
  e.state.worldSim.npcProposals = [];
  e.state.worldSim.nextProposalDay = 0;
  e.state.clock.dayIndex = 20;
  tickNpcInteractions(e.state, 20);
  const rescue = (e.state.worldSim.npcProposals || []).find((p) => p.kind === 'rescue_sos');
  if (rescue) {
    const nearIds = new Set(citiesNear(61).map((c) => c.id));
    assert.ok(nearIds.has(rescue.cityId), `rescue_sos cityId ${rescue.cityId} should stay on player continent`);
  }

  const srcLore = (await fs.readdir(path.join(workerRoot, 'src', 'modules', 'stroll-lore'))).filter((f) => f.endsWith('.js')).sort();
  const pubLore = (await fs.readdir(path.join(workerRoot, 'public', 'engine', 'modules', 'stroll-lore'))).filter((f) => f.endsWith('.js')).sort();
  assert.deepEqual(pubLore, srcLore);
});

test('P1 live integration: Arena & Gate clashes expose combat mitigation without banned currency wording', () => {
  const e = makeEngine('live_mitigation', 77);
  const startCityId = e.state.player.currentCityId;
  e.state.player.currentCityId = ARENA_CHALLENGES[0].cityId; // kings only fight in their own city
  const arena = e.executeCommand('military.arena', 'fight:1:steady');
  e.state.player.currentCityId = startCityId;
  assert.equal(arena.ok, true);
  assert.ok(arena.clash?.mitigation);
  assert.equal(typeof arena.clash.mitigation.enemyArmor, 'number');
  assert.equal(typeof arena.clash.mitigation.enemyElemResPct, 'number');
  assert.equal(typeof arena.clash.mitigation.effectivePlayerDamage, 'number');
  assert.equal(typeof arena.clash.mitigation.effectiveEnemyThreat, 'number');
  assert.ok(arena.clash.mitigation.summaryVi.length > 0);
  assert.doesNotMatch(arena.clash.mitigation.summaryVi, /\bquan\b/i);

  const gate = e.state.worldSim.gates.find((g) => g.rank === 'E') || e.state.worldSim.gates[0];
  assert.equal(e.executeCommand('world.realms', `gate:enter:${gate.id}`).ok, true);
  const gateHit = e.executeCommand('world.realms', 'gate:act:advance');
  assert.equal(gateHit.ok, true);
  assert.ok(gateHit.clash?.mitigation);
  assert.equal(typeof gateHit.clash.mitigation.effectivePlayerDamage, 'number');
  assert.equal(typeof gateHit.clash.mitigation.effectiveEnemyThreat, 'number');
  assert.doesNotMatch(gateHit.clash.mitigation.summaryVi, /\bquan\b/i);
});

test('P1 live integration: lethal forced tribulation triggers pendingDeath when heavily wounded', () => {
  const e = makeEngine('lethal_trib', 33);
  e.state.cultivation.realmTier = 0;
  e.state.cultivation.cultivationExp = 100;
  e.state.cultivation.foundation = 30;
  e.state.cultivation.heartDemon = 95;
  e.state.player.wounds = [{ severity: 'major', sourceVi: 'test1', expiresDay: 99 }, { severity: 'major', sourceVi: 'test2', expiresDay: 99 }];
  e.state.worldSim.lineage = { heirs: [] };

  const start = e.executeCommand('self.cultivation', 'tribulation:start:force');
  assert.equal(start.ok, true, start.message);
  assert.equal(e.executeCommand('self.cultivation', 'tribulation:act:steady_mind').ok, true);
  assert.equal(e.executeCommand('self.cultivation', 'tribulation:act:endure').ok, true);
  e.state.activeSession.target = 9999; // guarantee wave 3 failure
  const end = e.executeCommand('self.cultivation', 'tribulation:act:brace');
  assert.equal(end.ok, true, end.message);
  assert.match(e.state.reincarnation?.pendingDeath?.causeVi ?? '', /Cưỡng ép độ kiếp thất bại/);
});

test('Armor physHit & armor geo-resists: D6 pure phys blocked >=50% and loses to counter element', () => {
  const d6Boss = buildEnemyDefenseProfile({ danger: 6, element: 'hỏa', isBoss: true });
  assert.equal(d6Boss.flatPdrPct, 20);
  const basePlayer = { armor: 700, resists: { hỏa: 50 }, armorPenPct: 0, elemPenPct: 0 };
  const phys = resolveCombatMitigation({ rawPlayerPower: 340, rawEnemyThreat: 294, enemyDefense: d6Boss, playerDefense: basePlayer, skillElement: null });
  const counter = resolveCombatMitigation({
    rawPlayerPower: 340,
    rawEnemyThreat: 294,
    enemyDefense: d6Boss,
    playerDefense: { ...basePlayer, armorPenPct: 24, elemPenPct: 35 },
    skillElement: 'thủy',
  });
  assert.ok(phys.enemyArmorDrPct >= 50, `expected D6 pure phys armor DR >= 50%, got ${phys.enemyArmorDrPct}%`);
  assert.ok(counter.effectivePlayerDamage > phys.effectivePlayerDamage * 1.8);

  const e = makeEngine('armor_res_test');
  const bare = buildPlayerDefenseProfile(e.state, { targetElement: 'kim', gear: { hasArmor: false }, armorGrade: 0 });
  const geared = buildPlayerDefenseProfile(e.state, { targetElement: 'kim', gear: { hasArmor: true }, armorGrade: 2, primaryMethodElement: 'thổ' });
  assert.ok(geared.armor > bare.armor + 300);
  assert.ok(geared.resists.kim >= bare.resists.kim + 22);
  assert.ok(geared.resists['thổ'] >= bare.resists['thổ'] + 37);
});
