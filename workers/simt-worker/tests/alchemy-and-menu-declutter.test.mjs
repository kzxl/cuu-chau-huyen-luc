import { grantRecipeScroll } from '../src/modules/recipe-scrolls.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import {
  CAULDRON_TIERS,
  computeBrewOdds,
  ensureAlchemyState,
  getAlchemyRank,
  isPillRecipeKnown,
} from '../src/modules/alchemy-furnace.js';
import { RECIPES } from '../src/modules/economy-data.js';
import { inflictDaoWound, recordDefeatedBossSoul } from '../src/modules/soul-puppets-wounds.js';

function createFresh(seed = 88) {
  return SimEngine.createNew({
    campaignId: `alchemy_declutter_${seed}`,
    name: 'Hàn Lập',
    scenarioCode: '184',
    seed,
  });
}

function addBag(engine, itemId, qty = 1) {
  const cid = engine.state.player.currentCityId;
  if (!engine.state.bag[cid]) engine.state.bag[cid] = {};
  engine.state.bag[cid][itemId] = (engine.state.bag[cid][itemId] || 0) + qty;
}

test('Alchemy Furnace: cauldron upgrade, recipe study, 3 fire modes, and Dan Master progression', () => {
  const e = createFresh(91);
  e.state.ledger.liquid = 5000;
  e.state.cultivation.realmTier = 2;
  e.state.cultivation.spiritQi = 120;
  e.state.cultivation.maxQiBonus = 100;
  e.state.cultivation.pillToxicity = 20;
  e.state.player.attributes.int = 85;

  // Both tier-0 and tier-1 recipes require comprehension.
  assert.equal(isPillRecipeKnown(e.state, RECIPES.find((r) => r.id === 1)), false);
  assert.equal(isPillRecipeKnown(e.state, RECIPES.find((r) => r.id === 3)), false);
  grantRecipeScroll(e.state, 1, 1, 'test');
  grantRecipeScroll(e.state, 3, 1, 'test');
  assert.equal(e.executeCommand('trade.crafts', 'alchemy:study:1').ok, true);

  // Brewing #3 before studying is blocked
  addBag(e, 10, 2);
  addBag(e, 14, 2);
  const blocked = e.executeCommand('trade.crafts', 'alchemy:brew:3:gentle');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.errorCode, 'recipe.unknown');

  // Study #3 then brew with Linh Hỏa
  const studyPreview = e.previewCommand('trade.crafts', 'alchemy:study:3');
  assert.match(String(studyPreview), /Lĩnh ngộ/i);
  const study = e.executeCommand('trade.crafts', 'alchemy:study:3');
  assert.equal(study.ok, true, study.message);
  assert.equal(isPillRecipeKnown(e.state, RECIPES.find((r) => r.id === 3)), true);

  // Upgrade cauldron 0 -> 1 -> 2
  assert.equal(e.executeCommand('trade.crafts', 'alchemy:upgrade_cauldron').ok, true);
  assert.equal(e.executeCommand('trade.crafts', 'alchemy:upgrade_cauldron').ok, true);
  assert.equal(ensureAlchemyState(e.state).cauldronTier, 2);
  assert.equal(CAULDRON_TIERS[2].nameVi, 'Tử Kim Linh Đỉnh');

  // Odds scale with fire mode (spirit > fierce > gentle quality)
  const r3 = RECIPES.find((r) => r.id === 3);
  const gentle = computeBrewOdds(e.state, r3, 'gentle');
  const fierce = computeBrewOdds(e.state, r3, 'fierce');
  const spirit = computeBrewOdds(e.state, r3, 'spirit');
  assert.ok(spirit.qualityPct > fierce.qualityPct);
  assert.ok(fierce.qualityPct > gentle.qualityPct);

  // Brew with spirit fire -> yields Trúc Cơ Đan (#12), mastery XP, +1 INT
  const intBefore = e.state.player.attributes.int;
  const brewRes = e.executeCommand('trade.crafts', 'alchemy:brew:3:spirit');
  assert.equal(brewRes.ok, true, brewRes.message);
  assert.ok(ensureAlchemyState(e.state).masteryXp > 0);
  if (e.state.bag[e.state.player.currentCityId][12] > 0) {
    assert.equal(e.state.player.attributes.int, intBefore + 1);
  }

  // Brew #1 with gentle fire to verify rank advancement
  addBag(e, 5, 5);
  addBag(e, 13, 5);
  assert.equal(e.executeCommand('trade.crafts', 'alchemy:brew:1:gentle').ok, true);
  assert.ok(getAlchemyRank(e.state).xp >= 30);

  // trade.crafts separates Luyện Đan chip & section cleanly from Rèn Khí & Chế Phù
  const crafts = e.getScreen('trade.crafts');
  assert.ok(crafts.filterChips.some((c) => c.key === 'alchemy' && c.label === 'Luyện đan'));
  const alcSec = crafts.sections.find((s) => /Lò Luyện Đan/.test(s.heading));
  const forgeSec = crafts.sections.find((s) => s.heading === 'Rèn Khí & Chế Phù');
  assert.ok(alcSec && forgeSec);
  assert.equal(forgeSec.rows.some((r) => r.key === 'recipe:1'), false, 'pill recipes should not duplicate into forge section');
});

test('Menu declutter: unlearned, locked, and inactive systems stay hidden until learned/unlocked', async () => {
  const e = createFresh(92);

  // 1. Fresh mortal: wounds, heavenly board, puppets, artifacts, abode wards, runeword codex all empty+hidden
  const cult0 = e.getScreen('self.cultivation');
  const woundSec0 = cult0.sections.find((s) => /Đạo Thương/.test(s.heading));
  const boardSec0 = cult0.sections.find((s) => /Thiên Cơ Bàn/.test(s.heading));
  assert.equal(woundSec0.isHiddenWhenEmpty, true);
  assert.equal(woundSec0.rows.length, 0);
  assert.equal(boardSec0.isHiddenWhenEmpty, true);
  assert.equal(boardSec0.rows.length, 0);

  const arena0 = e.getScreen('military.arena');
  const puppetSec0 = arena0.sections.find((s) => /Hồn Khôi/.test(s.heading));
  assert.equal(puppetSec0.isHiddenWhenEmpty, true);
  assert.equal(puppetSec0.rows.length, 0);

  const estate0 = e.getScreen('trade.estate');
  const wardSec0 = estate0.sections.find((s) => /Phù Trận Hộ Sơn/.test(s.heading));
  assert.equal(wardSec0.isHiddenWhenEmpty, true);
  assert.equal(wardSec0.rows.length, 0);

  const crafts0 = e.getScreen('trade.crafts');
  const artSec0 = crafts0.sections.find((s) => /Bản Mệnh Pháp Bảo/.test(s.heading));
  const codexSec0 = crafts0.sections.find((s) => /Phù Văn Trận Đồ/.test(s.heading));
  const alcSec0 = crafts0.sections.find((s) => /Lò Luyện Đan/.test(s.heading));
  assert.equal(artSec0.isHiddenWhenEmpty, true);
  assert.equal(artSec0.rows.length, 0);
  assert.equal(codexSec0.isHiddenWhenEmpty, true);
  assert.equal(codexSec0.rows.length, 0);
  // Higher-realm pill recipes (e.g. Trúc Cơ Đan #3, Hóa Anh Đan #12) hidden at tier 0
  assert.equal(alcSec0.rows.some((r) => r.key === 'alchemy_recipe:3' || r.key === 'alchemy_recipe:12'), false);

  // 2. Once unlocked / acquired / wounded, each system appears dynamically
  inflictDaoWound(e.state, 'minor', 'test');
  e.state.cultivation.realmTier = 2; // Trúc Cơ unlocks Heavenly Board (only 3 root nodes visible, not locked tier 2/3!)
  const cult2 = e.getScreen('self.cultivation');
  assert.equal(cult2.sections.find((s) => /Đạo Thương/.test(s.heading)).rows.length, 1);
  const boardSec2 = cult2.sections.find((s) => /Thiên Cơ Bàn/.test(s.heading));
  assert.equal(boardSec2.rows.length, 3, 'only tier-1 root nodes visible before prerequisite is learned');

  // Allocating slayer_1 reveals slayer_2 (now 4 visible nodes)
  e.state.cultivation.realmTier = 3;
  assert.equal(e.executeCommand('self.cultivation', 'board:alloc:slayer_1').ok, true);
  const boardSec3 = e.getScreen('self.cultivation').sections.find((s) => /Thiên Cơ Bàn/.test(s.heading));
  assert.equal(boardSec3.rows.length, 4, 'slayer_2 appears once slayer_1 is allocated');

  // Capturing Boss soul reveals Hồn Khôi section
  recordDefeatedBossSoul(e.state, { sourceKey: 'boss:1', nameVi: 'Huyết Lang Vương', rank: 'D', basePower: 50 });
  assert.equal(e.getScreen('military.arena').sections.find((s) => /Hồn Khôi/.test(s.heading)).rows.length, 1);

  // Equipping 1 artifact reveals ONLY that 1 slot in Bản Mệnh Pháp Bảo
  addBag(e, 16, 1);
  assert.equal(e.executeCommand('self.inventory', 'equip:16').ok, true);
  assert.equal(e.getScreen('trade.crafts').sections.find((s) => /Bản Mệnh Pháp Bảo/.test(s.heading)).rows.length, 1);

  // Acquiring a socket talisman (#39) reveals Phù Văn Trận Đồ
  addBag(e, 39, 1);
  assert.ok(e.getScreen('trade.crafts').sections.find((s) => /Phù Văn Trận Đồ/.test(s.heading)).rows.length > 0);

  // UI renderer filters locked skills out of Tự Lĩnh Ngộ
  const renderer = await readFile(new URL('../public/js/screen-renderer.js', import.meta.url), 'utf8');
  assert.match(renderer, /const learnable = comprehendable\.filter\(\(sk\) => sk\.unlocked\)/);
});
