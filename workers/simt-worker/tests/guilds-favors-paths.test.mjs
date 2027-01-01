import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { clearMemoryStores } from '../src/storage.js';
import { SimEngine } from '../src/modules/engine.js';
import { DAO_PATHS } from '../src/modules/character-data.js';
import { computeCombatBreakdown } from '../src/modules/character-power.js';
import { evaluateBreakthrough } from '../src/modules/world-mystic.js';
import { GUILDS, getGuildRank } from '../src/modules/guilds.js';

function req(urlPath, method = 'GET', body = null, clientId = 'guilds_01') {
  const headers = { 'X-SimT-Client': clientId };
  let payload;
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return new Request(`https://simt.workers.dev${urlPath}`, { method, headers, body: payload });
}

test('All 8 Xianxia Dao paths exist and apply distinct mechanical effects', () => {
  assert.equal(DAO_PATHS.length, 8);
  const codes = DAO_PATHS.map((p) => p.code);
  for (const expected of ['sword', 'alchemy', 'merchant', 'formation', 'forging', 'talisman', 'beast', 'body']) {
    assert.ok(codes.includes(expected), `Missing dao path: ${expected}`);
  }

  // Forging boosts gear combat power by 1.5x
  const eForge = SimEngine.createNew({ campaignId: 'd_forge', scenarioCode: '184', seed: 11 });
  const cForge = eForge.state.player.currentCityId;
  eForge.state.cultivation.realmTier = 1;
  eForge.state.bag[cForge][16] = 1; // +12
  eForge.state.bag[cForge][6] = 1;  // +10 -> 22
  assert.equal(eForge.executeCommand('self.inventory', 'equip:16').ok, true);
  assert.equal(eForge.executeCommand('self.inventory', 'equip:6').ok, true);
  const beforeGear = computeCombatBreakdown(eForge.state).gearBonus;
  assert.equal(eForge.executeCommand('self.cultivation', 'choose_path:forging').ok, true);
  assert.equal(computeCombatBreakdown(eForge.state).gearBonus, Math.round(beforeGear * 1.5));

  // Talisman grants +1 guaranteed bonus talisman on recipe_ward (base 2 -> 3)
  const eTal = SimEngine.createNew({ campaignId: 'd_tal', scenarioCode: '184', seed: 12 });
  const cTal = eTal.state.player.currentCityId;
  eTal.state.cultivation.realmTier = 1;
  assert.equal(eTal.executeCommand('self.cultivation', 'choose_path:talisman').ok, true);
  eTal.state.bag[cTal][5] = 2;
  eTal.state.bag[cTal][1] = 2;
  eTal.state.player.workshop = { ...(eTal.state.player.workshop ?? {}), learnedRecipeIds: [6] };
  const craftRes = eTal.executeCommand('professions.trades', 'craft:6');
  assert.equal(craftRes.ok, true, craftRes.message);
  assert.ok((eTal.state.bag[cTal][17] || 0) >= 3, `Expected >= 3 talismans, got ${eTal.state.bag[cTal][17]}`);

  // Beast speeds up farm growth (-2 days), adds +1 harvest yield & Tu Vi
  const eBeast = SimEngine.createNew({ campaignId: 'd_beast', scenarioCode: '184', seed: 13 });
  const cBeast = eBeast.state.player.currentCityId;
  eBeast.state.cultivation.realmTier = 1;
  assert.equal(eBeast.executeCommand('self.cultivation', 'choose_path:beast').ok, true);
  assert.equal(eBeast.executeCommand('cultivation.farm', 'rent_plot').ok, true);
  assert.equal(eBeast.executeCommand('cultivation.farm', 'plant:1:1').ok, true);
  eBeast.advanceDays(4); // seed_spirit_rice is 6 - 2 = 4 days for Beast path
  const expBefore = eBeast.state.cultivation.cultivationExp;
  const riceBefore = eBeast.state.bag[cBeast][1] || 0;
  const harv = eBeast.executeCommand('cultivation.farm', 'harvest:1');
  assert.equal(harv.ok, true, harv.message);
  assert.equal(eBeast.state.bag[cBeast][1], riceBefore + 5); // 4 base + 1 beast bonus
  assert.equal(eBeast.state.cultivation.cultivationExp, expBefore + 12);

  // Body grants +30 maxStamina and +10 breakthrough Dao Heart
  const eBody = SimEngine.createNew({ campaignId: 'd_body', scenarioCode: '184', seed: 14 });
  const maxStamBefore = eBody.state.player.maxStamina;
  eBody.state.cultivation.realmTier = 1;
  assert.equal(eBody.executeCommand('self.cultivation', 'choose_path:body').ok, true);
  assert.equal(eBody.state.player.maxStamina, maxStamBefore + 30);
  assert.equal(evaluateBreakthrough(eBody.state).pathMod, 10);
});

test('4 Guilds support join, XP gain, x1.5 matching path bonus, promotion, and monthly stipend', () => {
  assert.equal(GUILDS.length, 4);
  const engine = SimEngine.createNew({ campaignId: 'g_1', scenarioCode: '184', seed: 21 });
  const state = engine.state;
  const cityId = state.player.currentCityId;
  state.cultivation.realmTier = 1;
  assert.equal(engine.executeCommand('self.cultivation', 'choose_path:alchemy').ok, true);

  // Join alchemist & gatherer guilds
  assert.equal(engine.executeCommand('trade.estate', 'join_guild:alchemist_guild').ok, true);
  assert.equal(engine.executeCommand('trade.estate', 'join_guild:gatherer_guild').ok, true);
  assert.equal(getGuildRank(state, 'alchemist_guild'), 1);

  // Gather herb gives gatherer XP (18 * 1.5 = 27 with matching alchemy path) + alchemist XP (10 * 1.5 = 15)
  assert.equal(engine.executeCommand('trade.estate', 'gather:herb').ok, true);
  assert.equal(state.guilds.memberships.gatherer_guild.xp, 27);
  assert.equal(state.guilds.memberships.alchemist_guild.xp, 15);

  // Craft alchemy recipe gives 16 * 1.5 = 24 -> total 39; gather once more -> >= 40 to promote
  state.bag[cityId][5] = 2;
  state.bag[cityId][13] = 2;
  state.player.alchemy = { ...(state.player.alchemy ?? {}), learnedRecipeIds: [1], mustLearn: true };
  assert.equal(engine.executeCommand('trade.estate', 'craft:1').ok, true);
  assert.equal(engine.executeCommand('trade.estate', 'gather:herb').ok, true);
  assert.ok(state.guilds.memberships.alchemist_guild.xp >= 40);

  const prom = engine.executeCommand('trade.estate', 'promote_guild:alchemist_guild');
  assert.equal(prom.ok, true, prom.message);
  assert.equal(getGuildRank(state, 'alchemist_guild'), 2);

  // Monthly guild stipend pays on day 1 (2*30 + 1*25 = 85 linh thạch)
  const cashBefore = state.ledger.liquid;
  engine.advanceDays(30);
  const stipendEntries = state.ledger.entries.filter((e) => e.journalCode === 'GUILD.STIPEND');
  assert.ok(stipendEntries.length >= 1, 'Expected monthly guild stipend entry');
  assert.equal(stipendEntries[0].amount, 85);
  assert.ok(state.ledger.liquid >= cashBefore + 85);
});

test('Hired gatherers deliver after 4 days and hired escort boosts breakthrough once', () => {
  const engine = SimEngine.createNew({ campaignId: 'h_1', scenarioCode: '184', seed: 31 });
  const state = engine.state;
  const cityId = state.player.currentCityId;

  const herbBefore = state.bag[cityId][5] || 0;
  const oreBefore = state.bag[cityId][13] || 0;
  assert.equal(engine.executeCommand('trade.estate', 'hire_gatherer:herb').ok, true);
  assert.equal(engine.executeCommand('trade.estate', 'hire_gatherer:ore').ok, true);
  assert.equal(state.contracts.filter((c) => c.status === 'active').length, 2);

  engine.advanceDays(4);
  assert.equal(state.contracts.filter((c) => c.status === 'completed').length, 2);
  assert.ok((state.bag[cityId][5] || 0) >= herbBefore + 3);
  assert.ok((state.bag[cityId][13] || 0) >= oreBefore + 2);

  // Hire escort adds +12 breakthrough score and is consumed upon attempt
  assert.equal(engine.executeCommand('self.cultivation', 'hire_escort').ok, true);
  assert.equal(evaluateBreakthrough(state).hiredMod, 12);
  state.cultivation.cultivationExp = 120;
  const bt = engine.executeCommand('world.map', 'mystic:breakthrough:steady');
  assert.equal(bt.ok, true, bt.message);
  assert.equal(state.cultivation.hiredProtectorBonus, 0);
});

test('NPC favors (Nợ Ân Tình) support pill/gear/fund gifting and escort/gather/teach/recruit redemption', () => {
  const engine = SimEngine.createNew({ campaignId: 'f_1', scenarioCode: '184', seed: 41 });
  const state = engine.state;
  const cityId = state.player.currentCityId;
  state.ledger.liquid = 5000;
  state.cultivation.realmTier = 1;
  assert.equal(engine.executeCommand('self.cultivation', 'choose_path:alchemy').ok, true);

  // Gift pill as Alchemy path -> 25 * 1.5 = 38 favor
  state.bag[cityId][10] = 2; // qi_refining_pill
  const fPill = engine.executeCommand('social.heroes', 'favor_pill:1');
  assert.equal(fPill.ok, true, fPill.message);
  assert.equal(state.social.favors[1], 38);

  // Teach skill bypassing affinity 40 gate (35 favor)
  const teach = engine.executeCommand('social.heroes', 'call_favor:1:teach');
  assert.equal(teach.ok, true, teach.message);
  assert.equal(state.social.favors[1], 3);
  assert.equal(state.social.learnedSkills.length, 1);

  // Gift gear & fund to build favor for gather + escort
  state.bag[cityId][16] = 1;
  assert.equal(engine.executeCommand('social.heroes', 'favor_gear:2').ok, true); // +30 favor
  assert.equal(engine.executeCommand('social.heroes', 'favor_fund:2').ok, true); // +18 favor -> 48
  assert.equal(state.social.favors[2], 48);

  // Escort (+16) + gather (2 rare items)
  assert.equal(engine.executeCommand('social.heroes', 'call_favor:2:escort').ok, true);
  assert.equal(state.cultivation.hiredProtectorBonus, 16);
  assert.equal(engine.executeCommand('social.heroes', 'call_favor:2:gather').ok, true);
  assert.ok((state.bag[cityId][8] || 0) >= 2); // Hero 2 is mộc -> agarwood (8)

  // Recruit at 50% discount via 30 favor
  state.bag[cityId][24] = 1; // breakthrough_pill (basePrice 360 -> 40 * 1.5 = 60 favor)
  assert.equal(engine.executeCommand('social.heroes', 'favor_pill:3').ok, true);
  const cashBefore = state.ledger.liquid;
  assert.equal(engine.executeCommand('social.heroes', 'call_favor:3:recruit').ok, true);
  assert.equal(state.ledger.liquid, cashBefore - 400); // Hero 3 recruitFee = 800 -> 50% = 400
});

test('Worker API renders guilds in trade.crafts, favors in social.heroes, and 8 Dao paths in self.cultivation', async () => {
  clearMemoryStores();
  const hud = await (await worker.fetch(req('/api/saves', 'POST', { name: 'Hội Chủ', scenarioCode: '184' }))).json();
  assert.equal(hud.navGroups.length, 5);
  assert.equal(hud.navGroups.reduce((s, g) => s + g.screens.length, 0), 15);

  const crafts = await (await worker.fetch(req('/api/screens/trade.crafts'))).json();
  assert.ok(crafts.sections.some((s) => s.heading.includes('Tứ Đại Công Hội')));
  assert.ok(crafts.sections.some((s) => s.heading.includes('Thu Thập Nguyên Liệu')));

  const cult = await (await worker.fetch(req('/api/screens/self.cultivation'))).json();
  const daoSec = cult.sections.find((s) => s.heading.includes('Con Đường Đạo Tu'));
  assert.ok(daoSec && daoSec.rows.length === 8);

  const heroes = await (await worker.fetch(req('/api/screens/social.heroes'))).json();
  const heroRow = heroes.sections[0].rows.find((row) => String(row.key).startsWith('hero:'));
  assert.ok(heroRow.commands.some((c) => c.id.startsWith('favor_pill:')));
});
