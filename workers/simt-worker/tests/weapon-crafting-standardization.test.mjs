import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { RECIPES } from '../src/modules/economy-data.js';
import {
  computeWorkshopArtifactBonuses,
  computeWorkshopCraftOdds,
  ensureWorkshopState,
  previewWorkshopCommand,
  renderArtifactCraftSection,
} from '../src/modules/crafting-workshop.js';
import { ensureArtifactState } from '../src/modules/artifact-abode-wards.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import { recordVictoryDeed } from '../src/modules/character/combat.js';
import { gearSaleQuote } from '../src/modules/equipment.js';
import { getStowedRecords } from '../src/modules/gear-memory.js';
import { getSlotProvenance } from '../src/modules/gear-provenance.js';
import { getCityItemPrice } from '../src/modules/economy/pricing.js';
import { findItem } from '../src/modules/economy-data.js';
import {
  DECONSTRUCT_TABLE,
  executeCraftEvoCommand,
  forgeNamedBlueprint,
  previewCraftEvoCommand,
} from '../src/modules/workshop-evolution.js';
import { getGuildRank } from '../src/modules/guilds.js';

const SWORD_RECIPE = 7; // Rèn Kiếm Phôi Thục Sơn: 1×#14 + 1×#13 -> #16

function fresh(seed) {
  const e = SimEngine.createNew({ campaignId: `wcs_${seed}`, name: 'Hàn Lập', scenarioCode: '184', seed });
  e.state.cultivation.realmTier = 3;
  e.state.cultivation.spiritQi = 150;
  e.state.ledger.liquid = 20000;
  e.state.player.fatigue = 0;
  return e;
}

const city = (e) => e.state.player.currentCityId;
function give(e, itemId, qty) {
  const bag = (e.state.bag[city(e)] ??= {});
  bag[itemId] = (Number(bag[itemId]) || 0) + qty;
}
const have = (e, itemId) => Number(e.state.bag[city(e)]?.[itemId] ?? 0);
function ok(res) {
  assert.equal(res.ok, true, res.message);
  return res;
}
function learn(e, ...ids) {
  const ws = ensureWorkshopState(e.state);
  ws.learnedRecipeIds = [...new Set([...ws.learnedRecipeIds, ...ids])];
}
function setGuildRank(e, code, rank) {
  getGuildRank(e.state, code);
  e.state.guilds.memberships[code] = { ...(e.state.guilds.memberships[code] ?? {}), rank, xp: 0 };
}
function setFlame(e, code) {
  e.state.player.flameTrib = {
    ownedWildFlames: [code], activeWildFlame: code, tamedSeasonAttempt: {}, fusedFlames: [], pendingPillTrib: null,
    livingPills: [], pendingArtifactTrib: null, thunderTemperedSlots: {}, suppressionDays: 0, nextLivingId: 1,
  };
}
const IS_MASTERWORK = /Tuyệt Phẩm \(\+1\)/;
const IS_FAILED = /Phế Khí/;
/** Forging can fail (Phế Khí) and masterwork is capped, so tests craft until the wanted outcome. */
function craftUntil(e, screen, command, wanted, refill, maxTries = 60) {
  for (let i = 0; i < maxTries; i += 1) {
    refill();
    e.state.player.fatigue = 0;
    const res = ok(e.executeCommand(screen, command));
    if (wanted(res)) return res;
  }
  throw new Error(`no wanted outcome for ${command} within ${maxTries} tries`);
}
const BANNED = new RegExp(`\\b${'qu' + 'an'}\\b|\\bNaN\\b|\\bundefined\\b`, 'iu');

test('E2E: master-sealed craft -> equip -> victories -> Lưu Danh -> resale bonus & purge -> fresh craft', () => {
  const e = fresh(9101);
  learn(e, SWORD_RECIPE);
  ensureWorkshopState(e.state).forgeTier = 3; // Thiên Công Bảo Đỉnh seals masterworks only
  const refill = () => { give(e, 14, 1); give(e, 13, 1); };

  const crafted = craftUntil(e, 'trade.crafts', `workshop:craft:${SWORD_RECIPE}:steady`, (r) => IS_MASTERWORK.test(r.message), refill);
  assert.match(crafted.message, /LOT KHI-/);
  assert.match(crafted.message, /Tông Sư Ấn/);
  assert.doesNotMatch(crafted.message, BANNED);
  const queue = e.state.player.gearProvenance.bagQueue['16'];
  assert.equal(queue.length, have(e, 16));
  const sealed = queue.filter((r) => r.qualityCode === 'masterwork');
  assert.ok(sealed.length >= 1 && sealed.every((r) => r.masterSeal && r.creatorName === 'Hàn Lập'));
  assert.ok(queue.every((r) => r.masterSeal === (r.qualityCode === 'masterwork')), 'standard crafts never carry the seal');
  assert.equal(queue[0].masterSeal, true, 'the sealed copy is the most notable in the bag');

  ok(e.executeCommand('self.inventory', 'equip:16'));
  const record = getSlotProvenance(e.state, 'sword');
  assert.equal(record.masterSeal, true);
  assert.ok(record.lotCode.startsWith('KHI-'));
  const combatBefore = computeCombatBreakdown(e.state);
  assert.ok(combatBefore.provenanceBonus >= 3, 'master seal adds combat');

  // A standard victory, then elite victories until the piece crosses Lưu Danh Châu Lục (60).
  const fame0 = record.fameScore;
  recordVictoryDeed(e.state, { nameVi: 'Toán cướp đường' });
  assert.equal(record.fameScore, fame0 + 4);
  assert.equal(record.killCount, 1);
  assert.equal(record.battleCount, 1);
  const playerFame0 = e.state.player.fame ?? 0;
  let note = '';
  while (record.fameScore < 60) note = recordVictoryDeed(e.state, { nameVi: 'Hắc Phong Yêu Vương', isMajor: true });
  assert.ok(record.legendTier >= 2);
  assert.match(note, /Thần Binh Phổ/);
  assert.ok(record.history.some((h) => /Hắc Phong Yêu Vương/.test(h.text)));
  assert.ok((e.state.player.fame ?? 0) > playerFame0, 'crossing Lưu Danh rewards player fame');
  assert.ok(e.state.chronicle.some((entry) => /Thần Binh Phổ/.test(JSON.stringify(entry))));
  const combatAfter = computeCombatBreakdown(e.state);
  assert.ok(combatAfter.provenanceBonus > combatBefore.provenanceBonus);
  assert.ok(combatAfter.total > combatBefore.total);

  // Unequip and sell every copy: the renowned copy sells above plain price and its memory is purged.
  ok(e.executeCommand('self.inventory', 'unequip:sword'));
  assert.equal(getStowedRecords(e.state, 16).length, 1);
  const qty = have(e, 16);
  const unit = getCityItemPrice(e.state, city(e), findItem(16)).sellPrice;
  const quote = gearSaleQuote(e.state, 16, qty, unit);
  assert.ok(quote.bonus > 0);
  assert.match(e.previewCommand('trade.bazaar', 'sell:16', qty), /Cảnh báo/);
  const sold = ok(e.executeCommand('trade.bazaar', 'sell:16', qty));
  const saleEntry = [...e.state.ledger.entries].reverse().find((entry) => entry.journalCode === 'market.sell');
  assert.equal(saleEntry.amount, quote.total);
  assert.match(sold.message, /tế luyện\/lưu danh/);
  assert.equal(have(e, 16), 0);
  assert.deepEqual(getStowedRecords(e.state, 16), []);
  assert.equal(e.state.player.gearProvenance.bagQueue['16'], undefined);
  const legend = e.state.player.gearProvenance.legends.find((l) => l.instanceId === record.instanceId);
  assert.equal(legend.status, 'retired');

  // A fresh craft starts from scratch: new instance, no kills, grade only from its own masterwork roll.
  ensureWorkshopState(e.state).forgeTier = 0;
  const again = craftUntil(e, 'trade.crafts', `workshop:craft:${SWORD_RECIPE}:steady`, (r) => !IS_FAILED.test(r.message), refill);
  ok(e.executeCommand('self.inventory', 'equip:16'));
  const next = getSlotProvenance(e.state, 'sword');
  assert.notEqual(next.instanceId, record.instanceId);
  assert.equal(next.killCount, 0);
  assert.equal(ensureArtifactState(e.state).grades.sword ?? 0, IS_MASTERWORK.test(again.message) ? 1 : 0);
});

test('flaw affixes genuinely penalize stats until reforged (no clamp to zero)', () => {
  const e = fresh(9102);
  give(e, 16, 1);
  ok(e.executeCommand('self.inventory', 'equip:16'));
  const ws = ensureWorkshopState(e.state);
  const baseTotal = computeCombatBreakdown(e.state).total;

  ws.slotAffixes.sword = ['flaw_dull_vein'];
  const flawed = computeWorkshopArtifactBonuses(e.state);
  assert.equal(flawed.combatBonus, -3);
  assert.equal(computeCombatBreakdown(e.state).workshopBonus, -3);
  assert.equal(computeCombatBreakdown(e.state).total, baseTotal - 3);

  ws.slotAffixes.sword = ['flaw_qi_leak', 'flaw_shaken_heart', 'flaw_heavy_core'];
  const mixed = computeWorkshopArtifactBonuses(e.state);
  assert.equal(mixed.maxQiBonus, -6);
  assert.equal(mixed.daoHeartBonus, -3);
  assert.equal(mixed.carryBonus, -4);
  assert.equal(mixed.combatBonus, 11);

  ws.slotAffixes.sword = ['flaw_blood_edge'];
  assert.equal(computeWorkshopArtifactBonuses(e.state).fatigueReductionPct, -4);
  assert.ok(computeCombatBreakdown(e.state).total >= 1);
});

test('reforge works on every affix line and a bad index never prints NaN', () => {
  const e = fresh(9103);
  give(e, 16, 1);
  ok(e.executeCommand('self.inventory', 'equip:16'));
  ensureArtifactState(e.state).grades.sword = 4;
  const ws = ensureWorkshopState(e.state);
  ws.artifactEssence = 200;
  ws.slotAffixes.sword = ['mortal_keen', 'flaw_dull_vein', 'spirit_cleaver'];

  const row = renderArtifactCraftSection(e.state).rows.find((r) => r.key === 'art_craft:sword');
  const reforgeIds = row.commands.filter((c) => c.id.startsWith('workshop:reforge:')).map((c) => c.id);
  assert.deepEqual(reforgeIds, ['workshop:reforge:sword:1', 'workshop:reforge:sword:0', 'workshop:reforge:sword:2']);
  assert.match(row.commands.find((c) => c.id === 'workshop:reforge:sword:1').label, /Tẩy khuyết dòng 2/);
  assert.match(row.commands.find((c) => c.id === 'workshop:reforge:sword:2').label, /Tẩy dòng 3/);

  const r2 = ok(e.executeCommand('trade.crafts', 'workshop:reforge:sword:2'));
  assert.match(r2.message, /dòng 3/);
  const r1 = ok(e.executeCommand('trade.crafts', 'workshop:reforge:sword:1'));
  assert.match(r1.message, /dòng 2/);
  assert.ok(!ws.slotAffixes.sword[1].startsWith('flaw_'), 'flaw-purify pity holds on index 1');

  for (const bad of ['abc', '7', '-1', '1.5']) {
    const preview = previewWorkshopCommand(e.state, `workshop:reforge:sword:${bad}`);
    assert.doesNotMatch(preview, /NaN/);
    assert.match(preview, /không hợp lệ/);
  }
  const failed = e.executeCommand('trade.crafts', 'workshop:reforge:sword:abc');
  assert.equal(failed.ok, false);
  assert.doesNotMatch(failed.message, /NaN/);
});

test('Dị Hỏa boosts forging odds, formation guild boosts talismans, pill room does not, craft:<id> delegates', () => {
  const e = fresh(9104);
  const sword = RECIPES.find((r) => r.id === SWORD_RECIPE);
  const talisman = RECIPES.find((r) => r.id === 17);
  const baseSword = computeWorkshopCraftOdds(e.state, sword).masterworkPct;
  const baseTal = computeWorkshopCraftOdds(e.state, talisman).masterworkPct;

  setFlame(e, 'azure_lotus_flame');
  const flamed = computeWorkshopCraftOdds(e.state, sword);
  assert.equal(flamed.masterworkPct, baseSword + 6);
  assert.equal(flamed.flameNameVi, 'Thanh Liên Địa Tâm Hỏa');
  assert.equal(computeWorkshopCraftOdds(e.state, talisman).masterworkPct, baseTal, 'flame only heats the forge');
  setFlame(e, 'bone_chill_flame');
  assert.equal(computeWorkshopCraftOdds(e.state, sword).masterworkPct, baseSword + 10);
  e.state.player.flameTrib.activeWildFlame = null;

  setGuildRank(e, 'formation_guild', 3);
  assert.equal(computeWorkshopCraftOdds(e.state, talisman).masterworkPct, baseTal + 18);
  assert.equal(computeWorkshopCraftOdds(e.state, sword).masterworkPct, baseSword, 'formation rank does not touch forging');

  e.state.abode = { founded: true, cityId: city(e), facilities: { pillRoom: 3 }, assignedRetainerIds: [], craftQueue: [] };
  assert.equal(computeWorkshopCraftOdds(e.state, sword).masterworkPct, baseSword, 'pill room no longer boosts weapon forging');

  // Legacy craft:<id> runs the workshop path: provenance, forge XP and LOT code.
  learn(e, SWORD_RECIPE);
  const xp0 = ensureWorkshopState(e.state).forgeXp;
  const legacy = craftUntil(e, 'professions.trades', `craft:${SWORD_RECIPE}`, (r) => /LOT KHI-/.test(r.message), () => { give(e, 14, 1); give(e, 13, 1); });
  assert.match(legacy.message, /LOT KHI-/);
  assert.ok(ensureWorkshopState(e.state).forgeXp > xp0);
  assert.ok(e.state.player.gearProvenance.bagQueue['16'].length >= 1);
});

test('multi-day recipes and infuse buttons show their real cost', () => {
  const e = fresh(9105);
  const halberd = RECIPES.find((r) => r.id === 41);
  assert.equal(halberd.craftDays, 3);
  learn(e, 41, SWORD_RECIPE);
  // A tier-3 recipe is blocked two station tiers below, and penalized one tier below.
  assert.match(previewWorkshopCommand(e.state, 'workshop:craft:41:steady'), /hai bậc trở lên/);
  ensureWorkshopState(e.state).forgeTier = 2;
  assert.match(previewWorkshopCommand(e.state, 'workshop:craft:41:steady'), /9 ngày/);
  assert.match(previewWorkshopCommand(e.state, 'workshop:craft:41:steady'), /-12% thành công/);
  give(e, 108, 2);
  give(e, 31, 2);
  give(e, 14, 1);
  give(e, 13, 1);
  const rows = e.getScreen('trade.crafts').sections.find((s) => s.heading === 'Rèn Khí & Chế Phù').rows;
  const infuse = rows.find((r) => r.key === `recipe:${SWORD_RECIPE}`).commands.find((c) => c.id.endsWith(':infuse'));
  const odds = computeWorkshopCraftOdds(e.state, RECIPES.find((r) => r.id === SWORD_RECIPE), 'infuse');
  assert.match(infuse.cost, new RegExp(`${odds.fee} linh thạch \\+ ${odds.infuseQi} linh khí`));
  const day0 = e.state.clock.dayIndex;
  const res = ok(e.executeCommand('trade.crafts', 'workshop:craft:41:steady'));
  assert.equal(res.daysAdvanced, 9);
  assert.equal(e.state.clock.dayIndex - day0, 9);
});

test('salvage covers mounts and purges stowed memory; deconstruct covers new gear and purges too', () => {
  const e = fresh(9106);
  give(e, 83, 1);
  ok(e.executeCommand('self.inventory', 'equip:83'));
  ensureArtifactState(e.state).grades.mount = 2;
  ok(e.executeCommand('self.inventory', 'unequip:mount'));
  assert.equal(getStowedRecords(e.state, 83).length, 1);
  assert.match(previewWorkshopCommand(e.state, 'workshop:salvage:83'), /Cảnh báo/);
  const essence0 = ensureWorkshopState(e.state).artifactEssence;
  const salvaged = ok(e.executeCommand('trade.crafts', 'workshop:salvage:83'));
  assert.ok(ensureWorkshopState(e.state).artifactEssence > essence0);
  assert.deepEqual(getStowedRecords(e.state, 83), []);
  assert.doesNotMatch(salvaged.message, BANNED);
  assert.match(previewWorkshopCommand(e.state, 'workshop:salvage:36'), /chưa giám định/);

  for (const id of [71, 76, 79, 83]) {
    assert.ok(DECONSTRUCT_TABLE[id], `deconstruct covers #${id}`);
    give(e, id, 1);
    ok(e.executeCommand('trade.crafts', `craft_evo:deconstruct:${id}:1`));
    assert.equal(have(e, id), 0);
  }

  give(e, 79, 1);
  ok(e.executeCommand('self.inventory', 'equip:79'));
  ensureArtifactState(e.state).grades.armor = 1;
  ok(e.executeCommand('self.inventory', 'unequip:armor'));
  assert.match(previewCraftEvoCommand(e.state, 'craft_evo:deconstruct:79:1'), /Cảnh báo/);
  ok(e.executeCommand('trade.crafts', 'craft_evo:deconstruct:79:1'));
  assert.deepEqual(getStowedRecords(e.state, 79), []);
});

test('named blueprint requires its base item; evolution results are concrete and in Vietnamese', () => {
  const e = fresh(9107);
  const evo = { essences: { metal: 20, fire: 20 }, deconstructedCount: 3, transmutedCount: 0, slotBlueprints: {}, slotUses: {}, slotForks: {}, appraisals: {} };
  e.state.player.craftEvo = evo;
  give(e, 72, 1);
  ok(e.executeCommand('self.inventory', 'equip:72'));
  assert.throws(() => forgeNamedBlueprint(e.state, 'crimson_sky_blade'), (err) => err.code === 'evo.blueprint_base' && /Kiếm Phôi Thục Sơn/.test(err.message));

  give(e, 16, 3);
  ok(e.executeCommand('self.inventory', 'equip:16'));
  const decon = executeCraftEvoCommand(e.state, 'craft_evo:deconstruct:16:2');
  assert.match(decon.message, /Đã phân giải 2 Kiếm Phôi Thục Sơn, thu 6 Kim Tinh, 2 Hỏa Tinh/);
  assert.match(previewCraftEvoCommand(e.state, 'craft_evo:forge_bp:crimson_sky_blade'), /ô Binh khí/);

  const forged = executeCraftEvoCommand(e.state, 'craft_evo:forge_bp:crimson_sky_blade');
  assert.match(forged.message, /Binh khí/);
  assert.doesNotMatch(forged.message, /\bsword\b/);
  assert.match(forged.message, /3 Kim Tinh, 3 Hỏa Tinh/);
  assert.match(forged.message, /Danh vọng khí \+25/);
  const record = getSlotProvenance(e.state, 'sword');
  assert.ok(record.history.some((h) => h.kind === 'blueprint'));

  evo.slotUses.sword = 10;
  const fork = executeCraftEvoCommand(e.state, 'craft_evo:fork:sword:fortified');
  assert.match(fork.message, /Ô Binh khí định hình Bất Hoại Khí Hồn/);
  assert.ok(record.history.some((h) => h.kind === 'fork'));
  assert.doesNotMatch(JSON.stringify([decon.message, forged.message, fork.message]), BANNED);
});

test('Khắc Danh Thần Binh routes through the workshop command', () => {
  const e = fresh(9108);
  give(e, 16, 1);
  ok(e.executeCommand('self.inventory', 'equip:16'));
  const refused = e.executeCommand('trade.crafts', 'workshop:inscribe:sword:Thanh Minh');
  assert.equal(refused.ok, false);
  ensureArtifactState(e.state).grades.sword = 1;
  assert.match(e.previewCommand('trade.crafts', 'workshop:inscribe:sword:Thanh Minh'), /Thanh Minh/);
  ok(e.executeCommand('trade.crafts', 'workshop:inscribe:sword:Thanh Minh'));
  assert.equal(getSlotProvenance(e.state, 'sword').customName, 'Thanh Minh');
});
