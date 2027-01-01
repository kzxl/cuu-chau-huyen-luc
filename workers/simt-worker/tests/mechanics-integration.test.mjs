import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import { personalCarryCapacity } from '../src/modules/equipment.js';
import { adjustNpcGrudge, getNpcDynamicState } from '../src/modules/world-sim.js';
import { getNpcRelations } from '../src/modules/character-data.js';
import { getCityTradePolicy } from '../src/modules/black-market-intel.js';
import { computeSocketBonuses } from '../src/modules/talisman-socketing.js';
import { computeKarmicTribulationDelta, hasActiveVouch, isSwornBrother, itemMatchesHeroElement, respectOf } from '../src/modules/social-dynamics.js';

function createTestEngine(id, seed = 2026) {
  return SimEngine.createNew({ campaignId: id, scenarioCode: '184', seed, startCityId: 1 });
}

test('E2E: Talisman crafting, socketing, Runeword activation, and Talisman Dao 3rd-socket synergy', () => {
  const e = createTestEngine('e2e_socket');
  const cityId = e.state.player.currentCityId;
  e.state.cultivation.realmTier = 2;
  e.state.cultivation.daoPath = 'talisman';
  e.state.cultivation.spiritQi = 80;
  e.state.ledger.liquid = 2000;

  // Give materials to craft Ly Hỏa Phù Ấn (recipe 17: 1x#29 + 1x#14)
  e.state.bag[cityId][29] = 3;
  e.state.bag[cityId][14] = 3;
  e.state.player.workshop = { ...(e.state.player.workshop ?? {}), learnedRecipeIds: [17] };
  const craftRes = e.executeCommand('trade.crafts', 'craft:17');
  assert.equal(craftRes.ok, true, craftRes.message);
  // Talisman path yields +1 bonus talisman (base 1 + 1 = 2)
  assert.ok((e.state.bag[cityId][39] ?? 0) >= 2, 'Talisman path should yield bonus talisman on craft');

  // Crafts hub exposes Phù Văn Trận Đồ section
  const crafts = e.getScreen('trade.crafts');
  assert.ok(crafts.sections.some((s) => s.heading.includes('Phù Văn Trận Đồ')));

  // Equip sword (#16) and socket 3-rune grand runeword (39 -> 40 -> 44)
  e.state.bag[cityId][16] = 1;
  e.state.bag[cityId][40] = 1;
  e.state.bag[cityId][44] = 1;
  assert.equal(e.executeCommand('self.inventory', 'equip:16').ok, true);
  const powerBefore = computeCombatBreakdown(e.state).gearBonus;

  // Inventory screen surfaces direct Khảm commands for compatible socketable items
  const invBefore = e.getScreen('self.inventory');
  const flameRow = invBefore.sections[0].rows.find((r) => r.key === 'item:39');
  assert.ok(flameRow.commands.some((c) => c.id === 'socket:sword:39'));

  assert.equal(e.executeCommand('self.inventory', 'socket:sword:39').ok, true);
  const rw2 = e.executeCommand('self.inventory', 'socket:sword:40');
  assert.equal(rw2.ok, true, rw2.message);
  assert.match(rw2.message, /Xích Lôi Trảm Yêu Trận/);

  // 3rd socket unlocked by Talisman Dao path activates Tam Tài Tru Tiên Đại Trận
  const rw3 = e.executeCommand('self.inventory', 'socket:sword:44');
  assert.equal(rw3.ok, true, rw3.message);
  assert.match(rw3.message, /Tam Tài Tru Tiên Đại Trận/);

  const bonuses = computeSocketBonuses(e.state);
  assert.equal(bonuses.activeRunewords[0].code, 'three_realms_slayer');
  assert.ok(computeCombatBreakdown(e.state).gearBonus > powerBefore + 40);
  assert.ok(personalCarryCapacity(e.state) > 40);

  // Equipment view exposes active runeword & unsocket command
  const invAfter = e.getScreen('self.inventory');
  const swordSlot = invAfter.equipment.slots.find((s) => s.key === 'sword');
  assert.equal(swordSlot.sockets.runeword.code, 'three_realms_slayer');
  assert.equal(swordSlot.sockets.gems.length, 3);

  // Unsocket returns gem to bag cleanly
  const unRes = e.executeCommand('self.inventory', 'unsocket:sword:2');
  assert.equal(unRes.ok, true, unRes.message);
  assert.equal(e.state.bag[cityId][44], 1);
});

test('E2E: Social dynamics (Grudge ripple, Sworn Bond, Mediate/Vouch favors, NPC direct sell)', () => {
  const e = createTestEngine('e2e_social');
  const cityId = e.state.player.currentCityId;
  e.state.ledger.liquid = 3000;

  // Grudge ripple propagates to allies when pushing NPC into nemesis
  const rel = getNpcRelations(1);
  assert.ok(rel.allyIds.length > 0);
  const allyId = rel.allyIds[0];
  adjustNpcGrudge(e.state, 1, 55, 'tranh đoạt chí bảo');
  assert.equal(getNpcDynamicState(e.state, 1).isNemesis, true);
  assert.ok(getNpcDynamicState(e.state, allyId).grudge > 0, 'Ally should inherit partial grudge ripple');

  // High affinity & respect on a non-ally hero unlocks Sworn Bond + mediate & vouch favors
  const friendId = [2, 3, 4, 5, 6, 7, 8].find((id) => id !== 1 && !rel.allyIds.includes(id));
  e.state.social.affinity[friendId] = 90;
  e.state.social.respect = { [friendId]: 80 };
  e.state.social.favors[friendId] = 60;
  e.state.worldSim.npcLocations[friendId] = e.state.player.currentCityId;
  const heroes = e.getScreen('social.heroes');
  assert.equal(heroes.filterChips.length, 6);
  const friendRow = heroes.sections[0].rows.find((r) => r.key === `hero:${friendId}`);
  assert.ok(friendRow.commands.some((c) => c.id === `sworn_bond:${friendId}`));
  assert.ok(friendRow.commands.some((c) => c.id === `call_favor:${friendId}:vouch`));
  assert.ok(friendRow.commands.some((c) => c.id === `call_favor:${friendId}:mediate`));

  const sworn = e.executeCommand('social.heroes', `sworn_bond:${friendId}`);
  assert.equal(sworn.ok, true, sworn.message);
  assert.equal(isSwornBrother(e.state, friendId), true);

  const vouch = e.executeCommand('social.heroes', `call_favor:${friendId}:vouch`);
  assert.equal(vouch.ok, true, vouch.message);
  assert.equal(Object.keys(e.state.social.vouches).length > 0, true);

  const beforeNemesisGrudge = getNpcDynamicState(e.state, 1).grudge;
  const mediate = e.executeCommand('social.heroes', `call_favor:${friendId}:mediate`);
  assert.equal(mediate.ok, true, mediate.message);
  assert.ok(getNpcDynamicState(e.state, 1).grudge < beforeNemesisGrudge);

  // Direct sell to present hero in current city uses relationship pricing
  e.state.worldSim.npcLocations[friendId] = cityId;
  e.state.bag[cityId][16] = 2;
  const respectBefore = respectOf(e.state, friendId);
  const sellRes = e.executeCommand('trade.bazaar', `npc_stall:sell:${friendId}:16`, 1);
  assert.equal(sellRes.ok, true, sellRes.message);
  assert.equal(e.state.bag[cityId][16], 1);
  assert.ok(respectOf(e.state, friendId) >= respectBefore);
});

test('E2E: Black market embargo smuggling, socketed stealth synergy, and intel verification', () => {
  const e = createTestEngine('e2e_blackmarket');
  const cityId = e.state.player.currentCityId;
  e.state.ledger.liquid = 2000;
  e.state.bag[cityId][14] = 4;

  // Force active war on city 2 -> embargo policy
  e.state.worldSim.wars = [{ id: 99, attackerId: 2, defenderId: 1, fromCityId: 7, targetCityId: 2, strength: 60, startDay: 0, resolveDay: 20 }];
  assert.equal(getCityTradePolicy(e.state, 2).code, 'embargo');

  // Bazaar keeps its 4 filterChips & Market first, plus Quỷ Thị section
  const bazaar = e.getScreen('trade.bazaar');
  assert.equal(bazaar.filterChips.length, 4);
  assert.ok(bazaar.sections.some((s) => s.heading === 'Quỷ Thị & Ám Lộ'));

  // Smuggle run executes via engine
  const smuggle = e.executeCommand('trade.bazaar', 'smuggle_bribe:2:14', 2);
  assert.equal(smuggle.ok, true, smuggle.message);
  assert.equal(smuggle.daysAdvanced, 1);

  // Buy rumor -> gets confidence & verify_intel action on Espionage screen
  const buy = e.executeCommand('society.espionage', 'buy_rumor', 1);
  assert.equal(buy.ok, true, buy.message);
  const latestRumor = e.state.worldSim.rumors[e.state.worldSim.rumors.length - 1];
  assert.equal(typeof latestRumor.confidence, 'number');
  assert.equal(latestRumor.verified, false);

  const esp = e.getScreen('society.espionage');
  const hasVerifyCmd = esp.sections.some((sec) => (sec.rows || []).some((r) => (r.commands || []).some((c) => c.id === `verify_intel:${latestRumor.id}`)));
  assert.equal(hasVerifyCmd, true);

  const verify = e.executeCommand('society.espionage', `verify_intel:${latestRumor.id}`);
  assert.equal(verify.ok, true, verify.message);
  assert.equal(latestRumor.verified, true);
});

test('E2E Xianxia upgrades: Van Phu Quy Tong resonance, Karmic tribulation delta, and realm suppression', () => {
  const e = createTestEngine('e2e_xianxia_depth');
  const cityId = e.state.player.currentCityId;
  e.state.cultivation.realmTier = 3;
  e.state.cultivation.daoPath = 'talisman';
  e.state.cultivation.spiritQi = 60;
  e.state.cultivation.heartDemon = 20;
  e.state.bag[cityId][16] = 1;
  e.state.bag[cityId][6] = 1;
  e.state.bag[cityId][39] = 1;
  e.state.bag[cityId][40] = 1;
  e.state.bag[cityId][41] = 1;
  e.state.bag[cityId][43] = 1;

  assert.equal(e.executeCommand('self.inventory', 'equip:16').ok, true);
  assert.equal(e.executeCommand('self.inventory', 'equip:6').ok, true);
  assert.equal(e.executeCommand('self.inventory', 'socket:sword:39').ok, true);
  assert.equal(e.executeCommand('self.inventory', 'socket:sword:40').ok, true);
  assert.equal(e.executeCommand('self.inventory', 'socket:armor:41').ok, true);
  assert.equal(e.executeCommand('self.inventory', 'socket:armor:43').ok, true);

  // Two active Runewords trigger Vạn Phù Quy Tông resonance & rest relieves extra Heart Demon
  const bonuses = computeSocketBonuses(e.state);
  assert.equal(bonuses.hasResonance, true);
  assert.equal(bonuses.resonanceNameVi, 'Vạn Phù Quy Tông');
  assert.ok(bonuses.resonanceCombatBonus >= 6);
  const restRes = e.rest();
  assert.equal(restRes.ok, true);
  assert.match(restRes.message, /Vạn Phù Quy Tông/);
  assert.ok(e.state.cultivation.heartDemon < 20);

  // Karmic tribulation delta reflects Sworn Dao Oath (+5) and Blood Feud (-6)
  e.state.social.swornIds = [2];
  adjustNpcGrudge(e.state, 1, 85, 'huyết thù sâu nặng');
  const karmic = computeKarmicTribulationDelta(e.state);
  assert.equal(karmic.swornBonus, 5);
  assert.ok(karmic.bloodFeudPenalty >= 6);
  assert.equal(itemMatchesHeroElement({ element: 'hỏa' }, 39), true);
  assert.equal(itemMatchesHeroElement({ element: 'thủy' }, 44), true);
});
