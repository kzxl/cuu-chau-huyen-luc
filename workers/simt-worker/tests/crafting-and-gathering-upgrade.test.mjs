import { grantRecipeScroll } from '../src/modules/recipe-scrolls.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import {
  ALCHEMY_CATALYSTS,
  ALCHEMY_FLAMES,
  computeBrewOdds,
  consumePillQualityBonus,
  ensureAlchemyState,
} from '../src/modules/alchemy-furnace.js';
import {
  WORKSHOP_CAPS,
  computeWorkshopArtifactBonuses,
  ensureWorkshopState,
} from '../src/modules/crafting-workshop.js';
import { RECIPES } from '../src/modules/economy-data.js';
import {
  GATHER_TOOLS,
  GUILD_EXCHANGE_OFFERS,
  ensureGatheringState,
  getCityRichness,
  getGuildRank,
} from '../src/modules/guilds.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import { learnCultivationMethod } from '../src/modules/cultivation-methods.js';
import { recordDefeatedBossSoul, extractSoulPuppet } from '../src/modules/soul-puppets-wounds.js';
import { installAbodeWard, getActiveAbodeWard } from '../src/modules/artifact-abode-wards.js';

const BANNED_WORDS = /tiền trang|ngân trang|ngân hiệu|cổ tức|vốn điều lệ|chi nhánh|mật khố|thuê kho|kho bãi|làm thuê|nhân công|thương đoàn|Muối Biển|Long Tỉnh|\bundefined\b|\bNaN\b|\bquan\b/i;

function fresh(seed = 101, startCityId = 46) {
  return SimEngine.createNew({
    campaignId: `craft_upg_${seed}`,
    name: 'Hàn Lập',
    scenarioCode: '184',
    seed,
    startCityId,
  });
}

function addBag(e, itemId, qty = 1) {
  const cid = e.state.player.currentCityId;
  if (!e.state.bag[cid]) e.state.bag[cid] = {};
  e.state.bag[cid][itemId] = (e.state.bag[cid][itemId] || 0) + qty;
}

test('Alchemy upgrades: flames, catalysts, method resonance, real pill quality & strict caps', () => {
  const e = fresh(102);
  e.state.ledger.liquid = 10000;
  e.state.cultivation.realmTier = 2;
  e.state.cultivation.spiritQi = 150;
  e.state.cultivation.maxQiBonus = 100;
  const r3 = RECIPES.find((r) => r.id === 3);

  assert.equal(ALCHEMY_FLAMES.length, 4);
  assert.ok(ALCHEMY_CATALYSTS[33] && ALCHEMY_CATALYSTS[8] && ALCHEMY_CATALYSTS[55]);

  // Upgrade cauldron -> unlock & equip earth_core flame
  assert.equal(e.executeCommand('trade.crafts', 'alchemy:upgrade_cauldron').ok, true);
  addBag(e, 14, 1);
  const unlock = e.executeCommand('trade.crafts', 'alchemy:unlock_flame:earth_core');
  assert.equal(unlock.ok, true, unlock.message);
  assert.equal(ensureAlchemyState(e.state).activeFlame, 'earth_core');
  assert.equal(e.executeCommand('trade.crafts', 'alchemy:equip_flame:ordinary').ok, true);
  assert.equal(e.executeCommand('trade.crafts', 'alchemy:equip_flame:earth_core').ok, true);

  // Method element resonance (Hỏa/Mộc) boosts brew odds
  const oddsBefore = computeBrewOdds(e.state, r3, 'gentle');
  learnCultivationMethod(e.state, 'crimson_flame_alchemy', 'test');
  const oddsAfter = computeBrewOdds(e.state, r3, 'gentle');
  assert.ok(oddsAfter.qualityPct >= oddsBefore.qualityPct);

  // Brew with catalyst consumes catalyst and stays within caps
  grantRecipeScroll(e.state, 3, 1, 'test');
  assert.equal(e.executeCommand('trade.crafts', 'alchemy:study:3').ok, true);
  addBag(e, 10, 1);
  addBag(e, 14, 1);
  addBag(e, 33, 1);
  const brewOdds = computeBrewOdds(e.state, r3, 'spirit', 33);
  assert.ok(brewOdds.successPct >= 25 && brewOdds.successPct <= 99);
  assert.ok(brewOdds.qualityPct >= 5 && brewOdds.qualityPct <= 95);
  assert.ok(brewOdds.perfectPct >= 2 && brewOdds.perfectPct <= 55);
  const brewRes = e.executeCommand('trade.crafts', 'alchemy:brew:3:spirit:33');
  assert.equal(brewRes.ok, true, brewRes.message);
  assert.equal(e.state.bag[e.state.player.currentCityId][33] || 0, 0);

  // Perfect pill stock grants +30% effect & -60% toxicity when consumed via use:10
  const e2 = fresh(103);
  e2.state.cultivation.cultivationExp = 0;
  e2.state.cultivation.pillToxicity = 0;
  addBag(e2, 10, 1); // Luyện Khí Đan base exp: 45
  ensureAlchemyState(e2.state).perfectStock[10] = 1;
  const useRes = e2.executeCommand('self.inventory', 'use:10', 1);
  assert.equal(useRes.ok, true, useRes.message);
  assert.match(useRes.message, /Cực Phẩm/);
  assert.equal(e2.state.cultivation.cultivationExp, Math.round(45 * 1.3));
  assert.equal(e2.state.cultivation.pillToxicity, 4); // 10 * 0.4
  assert.equal(consumePillQualityBonus(e2.state, 10).tier, 'standard');
});

test('Workshop: forge/desk upgrades, steady/infuse craft, salvage anti-exploit, affixes & pity, natal spirit & hard caps', () => {
  const e = fresh(104);
  e.state.ledger.liquid = 10000;
  e.state.cultivation.realmTier = 3;
  e.state.cultivation.spiritQi = 200;
  e.state.cultivation.maxQiBonus = 150;

  assert.equal(e.executeCommand('trade.crafts', 'workshop:upgrade_forge').ok, true);
  assert.equal(e.executeCommand('trade.crafts', 'workshop:upgrade_desk').ok, true);
  assert.equal(ensureWorkshopState(e.state).forgeTier, 1);
  assert.equal(ensureWorkshopState(e.state).deskTier, 1);

  // Craft talisman with infuse mode
  // Infuse trades success for masterwork, so a craft may end as Phế Khí: retry until a talisman comes out.
  ensureWorkshopState(e.state).learnedRecipeIds.push(17);
  const isWaste = (res) => /Phế Khí/.test(res?.message ?? 'Phế Khí');
  let craftRes = null;
  for (let i = 0; i < 40 && isWaste(craftRes); i += 1) {
    addBag(e, 29, 1);
    addBag(e, 14, 1);
    e.state.player.fatigue = 0;
    e.state.cultivation.spiritQi = 200;
    craftRes = e.executeCommand('trade.crafts', 'workshop:craft:17:infuse');
    assert.equal(craftRes.ok, true, craftRes.message);
  }
  assert.equal(isWaste(craftRes), false, craftRes.message);
  assert.ok((e.state.bag[e.state.player.currentCityId][39] || 0) >= 1);

  // Salvage grants ZERO liquid linh thạch and does NOT mutate rngState
  const rngBeforeSalvage = e.state.rngState;
  const cashBeforeSalvage = e.state.ledger.liquid;
  const essBefore = ensureWorkshopState(e.state).artifactEssence;
  const salvageRes = e.executeCommand('trade.crafts', 'workshop:salvage:39');
  assert.equal(salvageRes.ok, true, salvageRes.message);
  assert.equal(e.state.ledger.liquid, cashBeforeSalvage);
  assert.equal(e.state.rngState, rngBeforeSalvage);
  assert.ok(ensureWorkshopState(e.state).artifactEssence > essBefore);

  // Equip sword, bond natal, refine to grade 2, imprint & reforge (0-day pure hash32 -> rngState unchanged)
  addBag(e, 16, 1);
  assert.equal(e.executeCommand('self.inventory', 'equip:16').ok, true);
  assert.equal(e.executeCommand('trade.crafts', 'artifact:bond:sword').ok, true);
  e.state.player.artifacts.grades.sword = 2;
  ensureWorkshopState(e.state).artifactEssence = 120;

  const rngBeforeImprint = e.state.rngState;
  const imp1 = e.executeCommand('trade.crafts', 'workshop:imprint:sword');
  assert.equal(imp1.ok, true, imp1.message);
  assert.equal(e.state.rngState, rngBeforeImprint);

  // Force a flaw affix to verify Flaw-Purify Pity guarantees non-flaw replacement
  ensureWorkshopState(e.state).slotAffixes.sword = ['flaw_dull_vein'];
  const rngBeforeReforge = e.state.rngState;
  const ref = e.executeCommand('trade.crafts', 'workshop:reforge:sword:0');
  assert.equal(ref.ok, true, ref.message);
  assert.equal(e.state.rngState, rngBeforeReforge);
  assert.ok(!ensureWorkshopState(e.state).slotAffixes.sword[0].startsWith('flaw_'), 'flaw-purify pity must never roll a flaw');

  // Natal Spirit tempering + Khí Tâm Hợp Nhất resonance
  learnCultivationMethod(e.state, 'crimson_flame_alchemy', 'test');
  const combatBeforeSpirit = computeCombatBreakdown(e.state).workshopBonus;
  const tRes = e.executeCommand('trade.crafts', 'workshop:temper_spirit:sword');
  assert.equal(tRes.ok, true, tRes.message);
  assert.equal(ensureWorkshopState(e.state).natalSpiritLevel, 1);
  assert.ok(computeCombatBreakdown(e.state).workshopBonus > combatBeforeSpirit);
  assert.equal(computeWorkshopArtifactBonuses(e.state).spiritResonance, true);

  // Hard cap check even if every equipped slot stacks supreme affixes
  for (const slot of ['sword', 'armor', 'mount', 'incense', 'pearl', 'ring', 'belt']) {
    e.state.player.equipment[slot] = 1;
    ensureWorkshopState(e.state).slotAffixes[slot] = ['supreme_immortal_edge', 'supreme_cosmos_pocket', 'supreme_origin_core'];
  }
  ensureWorkshopState(e.state).natalSpiritLevel = 5;
  const capped = computeWorkshopArtifactBonuses(e.state);
  assert.ok(capped.combatBonus <= WORKSHOP_CAPS.totalCombatBonus);
  assert.ok(capped.carryBonus <= WORKSHOP_CAPS.carryBonus);
  assert.ok(capped.maxQiBonus <= WORKSHOP_CAPS.maxQiBonus);
  assert.ok(capped.daoHeartBonus <= WORKSHOP_CAPS.daoHeartBonus);
  assert.ok(capped.delveBonusPct <= WORKSHOP_CAPS.delveBonusPct);
  assert.ok(capped.fatigueReductionPct <= WORKSHOP_CAPS.fatigueReductionPct);
  assert.ok(capped.expBonusPct <= WORKSHOP_CAPS.expBonusPct);
});

test('Gathering & Guilds: tools, hunt, deep gather, richness drain/recovery, survey purity, guild exchange & dynamic commissions', () => {
  const e = fresh(105, 46);
  e.state.ledger.liquid = 10000;
  e.state.cultivation.realmTier = 2;
  e.state.cultivation.spiritQi = 100;
  e.state.player.stamina = 120;

  assert.equal(GATHER_TOOLS.length, 4);
  assert.equal(Object.keys(GUILD_EXCHANGE_OFFERS).length, 4);
  assert.equal(getCityRichness(e.state, 46), 100);

  // Survey vein is 0-day pure hash32 (rngState invariant)
  const rngPreSurvey = e.state.rngState;
  const surv = e.executeCommand('trade.crafts', 'survey_vein');
  assert.equal(surv.ok, true, surv.message);
  assert.equal(e.state.rngState, rngPreSurvey);

  // Upgrade gathering tool unlocks deep gathering
  assert.equal(e.executeCommand('trade.crafts', 'upgrade_gather_tool').ok, true);
  assert.equal(ensureGatheringState(e.state).toolTier, 1);

  // Normal hunt & deep hunt drop Yêu Tài and drain city richness
  const ess0 = ensureWorkshopState(e.state).artifactEssence;
  const hunt = e.executeCommand('trade.crafts', 'gather:hunt');
  assert.equal(hunt.ok, true, hunt.message);
  assert.ok((e.state.bag[46][45] || 0) >= 1);
  assert.ok(getCityRichness(e.state, 46) < 100);

  const deepHunt = e.executeCommand('trade.crafts', 'gather_deep:hunt');
  assert.equal(deepHunt.ok, true, deepHunt.message);
  assert.ok(ensureWorkshopState(e.state).artifactEssence >= ess0 + 4);

  // Richness recovers on advanceDays
  const richLow = getCityRichness(e.state, 46);
  e.advanceDays(3);
  assert.ok(getCityRichness(e.state, 46) > richLow);

  // Hire hunt contract delivers after 4 days
  const hire = e.executeCommand('trade.crafts', 'hire_gatherer:hunt');
  assert.equal(hire.ok, true, hire.message);
  e.advanceDays(4);
  assert.ok(e.state.contracts.some((c) => c.kind === 'hunt' && c.status === 'completed'));

  // Guild XP exchange spends surplus XP without lowering rank
  assert.equal(e.executeCommand('trade.crafts', 'join_guild:alchemist_guild').ok, true);
  e.state.guilds.memberships.alchemist_guild.xp = 60;
  const ex = e.executeCommand('trade.crafts', 'guild_exchange:alchemist_guild:herb_pack');
  assert.equal(ex.ok, true, ex.message);
  assert.equal(getGuildRank(e.state, 'alchemist_guild'), 1);
  assert.equal(e.state.guilds.memberships.alchemist_guild.xp, 15);
  assert.ok((e.state.bag[46][33] || 0) >= 2);

  // Dynamic commission refresh
  const refCom = e.executeCommand('trade.crafts', 'commission:refresh');
  assert.equal(refCom.ok, true, refCom.message);
  assert.equal(e.state.commissions.length, 3);
});

test('Soul puppet reinforce & abode ward reinforce work with caps and decluttered fresh mortal screen', () => {
  const e = fresh(106, 46);
  // Fresh mortal keeps all advanced sections empty & hidden
  const crafts0 = e.getScreen('trade.crafts');
  assert.deepEqual(
    crafts0.filterChips.map((c) => c.key),
    ['all', 'alchemy', 'craft', 'cook', 'commission', 'gather', 'guild']
  );
  assert.equal(crafts0.sections.find((s) => /Khí Văn & Khí Linh/.test(s.heading)).rows.length, 0);
  assert.equal(crafts0.sections.find((s) => /Tế Luyện Hồn Khôi/.test(s.heading)).rows.length, 0);
  assert.equal(crafts0.sections.find((s) => /Bảo Khố Công Hội/.test(s.heading)).rows.length, 0);
  assert.equal(BANNED_WORDS.test(JSON.stringify(crafts0)), false);

  // Every visible command on trade.crafts previews cleanly
  for (const sec of crafts0.sections) {
    for (const r of sec.rows) {
      for (const cmd of r.commands) {
        const preview = e.previewCommand('trade.crafts', cmd.id, 1);
        assert.ok(!/không hợp|không tồn tại/i.test(String(preview)), `${cmd.id}: ${preview}`);
      }
    }
  }

  // Reinforce puppet x3 reduces upkeep at level 3
  e.state.ledger.liquid = 5000;
  e.state.cultivation.spiritQi = 200;
  e.state.cultivation.maxQiBonus = 150;
  recordDefeatedBossSoul(e.state, { sourceKey: 'b_test', nameVi: 'Hắc Giao', basePower: 40 });
  const ext = extractSoulPuppet(e.state, { bonusChancePct: 100 });
  assert.equal(ext.succeeded, true);
  const pid = ext.puppet.id;
  addBag(e, 34, 3);
  for (let lv = 1; lv <= 3; lv += 1) {
    const res = e.executeCommand('trade.crafts', `puppet:reinforce:${pid}`);
    assert.equal(res.ok, true, res.message);
  }
  const puppet = e.state.player.puppets.active.find((x) => x.id === pid);
  assert.equal(puppet.reinforceLevel, 3);
  assert.equal(puppet.qiUpkeep, 2);

  // Reinforce abode ward extends duration by +15 days
  e.state.abode.founded = true;
  e.state.abode.cityId = 46;
  addBag(e, 39, 1);
  addBag(e, 8, 1);
  installAbodeWard(e.state, 39);
  const beforeDays = getActiveAbodeWard(e.state).daysLeft;
  const wardRes = e.executeCommand('trade.estate', 'abode_ward:reinforce');
  assert.equal(wardRes.ok, true, wardRes.message);
  assert.equal(getActiveAbodeWard(e.state).daysLeft, beforeDays + 15);
});
