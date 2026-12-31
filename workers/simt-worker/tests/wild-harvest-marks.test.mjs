import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { hash32 } from '../src/modules/skills/catalog.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { findItem } from '../src/modules/economy-data.js';
import {
  PRESERVE_CASES, MAX_BOOKMARKS, BOOKMARK_TTL_DAYS,
  readPreserveCaseTier, effectivePreserveCaseTier, upgradePreserveCase,
  harvestRequirementsFor, evaluateHarvestReadiness,
  readWildBookmarks, ensureWildBookmarks, bookmarkWildNode, harvestBookmark,
  forceHarvestNode, discardBookmark, tickWildBookmarksDays,
  previewWildMarkCommand, executeWildMarkCommand, renderBookmarksSection,
} from '../src/modules/wild-harvest-marks.js';

const SRC_URL = new URL('../src/modules/wild-harvest-marks.js', import.meta.url);

const mkState = (o = {}) => ({
  meta: { campaignId: 'camp-test' },
  clock: { year: 184, month: 1, day: 1, dayIndex: 100 },
  player: { currentCityId: 1, fatigue: 0, equipment: { ring: null, belt: null } },
  ledger: { liquid: 2000, safe: 0, nextId: 1, entries: [] },
  bag: { 1: {} },
  cultivation: { realmTier: 0 },
  guilds: {},
  worldSim: { worldFeed: [], nextFeedId: 1 },
  chronicle: [],
  rngState: 987654,
  ...o,
});

const codeOf = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };
const cmdIds = (row) => (row.commands ?? []).map((c) => c.id);

// --------------------------------------------------------------- constants

test('PRESERVE_CASES is a frozen 4-tier table matching spec', () => {
  assert.ok(Object.isFrozen(PRESERVE_CASES));
  assert.deepEqual(PRESERVE_CASES.map((c) => [c.tier, c.code, c.cost, c.minRealmTier]), [
    [0, 'cloth_bag', 0, 0], [1, 'spirit_wood_box', 140, 0], [2, 'cold_jade_box', 360, 1], [3, 'void_jade_box', 760, 2],
  ]);
  assert.equal(PRESERVE_CASES[2].nameVi, 'Hàn Ngọc Bảo Hạp');
  assert.equal(MAX_BOOKMARKS, 8);
  assert.equal(BOOKMARK_TTL_DAYS, 30);
});

// --------------------------------------------------------------- case tiers

test('readPreserveCaseTier clamps and is read-only', () => {
  assert.equal(readPreserveCaseTier({}), 0);
  assert.equal(readPreserveCaseTier(null), 0);
  assert.equal(readPreserveCaseTier({ wilderness: { preserveCaseTier: 9 } }), 3);
  const s = mkState();
  readPreserveCaseTier(s);
  assert.equal(s.wilderness, undefined);
});

test('storage ring (37) or belt (38) lifts effective case tier to at least 2', () => {
  const s = mkState();
  assert.equal(effectivePreserveCaseTier(s), 0);
  s.player.equipment.ring = 37;
  assert.equal(effectivePreserveCaseTier(s), 2);
  s.player.equipment.ring = null;
  s.player.equipment.belt = 38;
  assert.equal(effectivePreserveCaseTier(s), 2);
  s.wilderness = { preserveCaseTier: 3 };
  assert.equal(effectivePreserveCaseTier(s), 3);
  s.player.equipment.belt = 37; // wrong slot id does not count
  s.wilderness.preserveCaseTier = 1;
  assert.equal(effectivePreserveCaseTier(s), 1);
});

test('upgradePreserveCase charges LT, enforces realm and max tier', () => {
  const s = mkState();
  const r1 = upgradePreserveCase(s);
  assert.equal(r1.ok, true);
  assert.equal(r1.tier, 1);
  assert.equal(r1.caseDef.code, 'spirit_wood_box');
  assert.equal(r1.daysAdvanced, 0);
  assert.equal(s.ledger.liquid, 1860);
  assert.equal(s.chronicle.length, 1);
  assert.equal(codeOf(() => upgradePreserveCase(s)), 'wild_mark.realm');
  assert.equal(s.ledger.liquid, 1860);
  s.cultivation.realmTier = 2;
  upgradePreserveCase(s);
  upgradePreserveCase(s);
  assert.equal(s.wilderness.preserveCaseTier, 3);
  assert.equal(s.ledger.liquid, 1860 - 360 - 760);
  assert.equal(codeOf(() => upgradePreserveCase(s)), 'wild_mark.case_max');
});

test('upgradePreserveCase rejects insufficient funds without mutation', () => {
  const s = mkState({ ledger: { liquid: 50, safe: 0, nextId: 1, entries: [] } });
  assert.equal(codeOf(() => upgradePreserveCase(s)), 'wild_mark.funds');
  assert.equal(s.ledger.liquid, 50);
  assert.equal(readPreserveCaseTier(s), 0);
});

// --------------------------------------------------------------- requirements

test('harvestRequirementsFor maps rarity to tool/case tiers (object or id)', () => {
  const cases = [[1, 0], [5, 0], [33, 1], [9, 2], [19, 3]];
  for (const [id, tier] of cases) {
    const r = harvestRequirementsFor(id);
    assert.equal(r.toolTier, tier, `item ${id}`);
    assert.equal(r.caseTier, tier);
    assert.equal(r.caseNameVi, PRESERVE_CASES[tier].nameVi);
    assert.deepEqual(harvestRequirementsFor(findItem(id)), r);
  }
  assert.equal(harvestRequirementsFor(1).toolNameVi, 'Dụng Cụ Thô Sơ');
  assert.equal(harvestRequirementsFor(33).toolNameVi, 'Huyền Thiết Dược Sừ');
  assert.equal(harvestRequirementsFor(9).toolNameVi, 'Linh Ngọc Tầm Bảo Khí');
  assert.equal(harvestRequirementsFor(19).toolNameVi, 'Địa Mạch Thần Khí');
});

test('evaluateHarvestReadiness reports missing tool/case and ring synergy', () => {
  const s = mkState();
  let r = evaluateHarvestReadiness(s, 9);
  assert.equal(r.ready, false);
  assert.equal(r.missingTool, true);
  assert.equal(r.missingCase, true);
  assert.equal(r.toolTier, 0);
  assert.equal(r.caseTier, 0);
  assert.match(r.summaryVi, /Linh Ngọc Tầm Bảo Khí/);
  s.guilds.gatherToolTier = 2;
  r = evaluateHarvestReadiness(s, 9);
  assert.equal(r.missingTool, false);
  assert.equal(r.missingCase, true);
  s.player.equipment.ring = 37;
  r = evaluateHarvestReadiness(s, 9);
  assert.equal(r.ready, true);
  assert.equal(evaluateHarvestReadiness(s, 19).ready, false);
  assert.equal(evaluateHarvestReadiness(mkState(), 1).ready, true);
});

// --------------------------------------------------------------- bookmarks

test('bookmarkWildNode creates a 30-day active bookmark with full shape', () => {
  const s = mkState();
  const r = bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 33 });
  assert.equal(r.ok, true);
  assert.equal(r.daysAdvanced, 0);
  const b = r.bookmark;
  assert.equal(b.id, 1);
  assert.equal(b.cityId, 1);
  assert.ok(b.cityNameVi);
  assert.equal(b.biomeCode, 'forest');
  assert.equal(b.biomeNameVi, 'Rừng Sâu Cổ Lâm');
  assert.equal(b.itemId, 33);
  assert.equal(b.itemNameVi, 'Ngọc Lộ Linh Hoa');
  assert.equal(b.rarity, 'rare');
  assert.equal(b.createdDay, 100);
  assert.equal(b.expiresDay, 130);
  assert.equal(b.status, 'active');
  assert.equal(b.soldToNpcId, null);
  assert.equal(b.soldToNameVi, '');
  assert.equal(b.soldPrice, 0);
  assert.equal(bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 }).bookmark.id, 2);
});

test('bookmarkWildNode rejects invalid inputs and enforces the 8 active cap', () => {
  const s = mkState();
  assert.equal(codeOf(() => bookmarkWildNode(s, { cityId: 99999, biomeCode: 'forest', itemId: 5 })), 'wild_mark.city');
  assert.equal(codeOf(() => bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 99999 })), 'wild_mark.item');
  for (let i = 0; i < MAX_BOOKMARKS; i += 1) bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 });
  assert.equal(codeOf(() => bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 })), 'wild_mark.limit');
  s.wilderness.bookmarks[0].status = 'harvested';
  assert.equal(bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 }).ok, true);
});

test('readWildBookmarks returns a copy; ensureWildBookmarks initializes', () => {
  assert.deepEqual(readWildBookmarks({}), []);
  const s = mkState();
  assert.deepEqual(ensureWildBookmarks(s), []);
  bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 });
  const copy = readWildBookmarks(s);
  copy[0].status = 'mutated';
  copy.push({});
  assert.equal(s.wilderness.bookmarks[0].status, 'active');
  assert.equal(s.wilderness.bookmarks.length, 1);
});

test('harvestBookmark requires presence and readiness, then adds items', () => {
  const s = mkState();
  const { bookmark } = bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 33 });
  s.player.currentCityId = 2;
  assert.equal(codeOf(() => harvestBookmark(s, bookmark.id)), 'wild_mark.location');
  s.player.currentCityId = 1;
  assert.equal(codeOf(() => harvestBookmark(s, bookmark.id)), 'wild_mark.not_ready');
  s.guilds.gatherToolTier = 1;
  s.wilderness.preserveCaseTier = 1;
  const r = harvestBookmark(s, bookmark.id);
  assert.equal(r.ok, true);
  assert.equal(r.doubleCrossed, false);
  assert.equal(r.qty, 1);
  assert.equal(s.bag[1][33], 1);
  assert.equal(s.wilderness.bookmarks[0].status, 'harvested');
  assert.equal(codeOf(() => harvestBookmark(s, bookmark.id)), 'wild_mark.status');
  assert.equal(codeOf(() => harvestBookmark(s, 999)), 'wild_mark.not_found');
});

test('harvestBookmark yields +2 with a superior tool and rejects expired marks', () => {
  const s = mkState({ guilds: { gatherToolTier: 3 } });
  const a = bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 }).bookmark;
  assert.equal(harvestBookmark(s, a.id).qty, 2);
  assert.equal(s.bag[1][5], 2);
  const b = bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 }).bookmark;
  s.clock.dayIndex = b.expiresDay + 1;
  assert.equal(codeOf(() => harvestBookmark(s, b.id)), 'wild_mark.expired');
});

test('harvesting an auctioned bookmark flags a double-cross with buyer info', () => {
  const s = mkState({ guilds: { gatherToolTier: 1 } });
  const { bookmark } = bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 });
  const live = s.wilderness.bookmarks[0];
  Object.assign(live, { status: 'auctioned', soldToNpcId: 4, soldToNameVi: 'Người Mua', soldPrice: 300 });
  const r = harvestBookmark(s, bookmark.id);
  assert.equal(r.ok, true);
  assert.equal(r.doubleCrossed, true);
  assert.equal(r.buyerNpcId, 4);
  assert.equal(r.buyerNameVi, 'Người Mua');
  assert.equal(r.itemId, 5);
  assert.equal(r.qty, 2);
  assert.equal(r.daysAdvanced, 0);
  assert.equal(live.status, 'harvested');
  assert.equal(live.doubleCrossed, true);
});

test('discardBookmark removes by id', () => {
  const s = mkState();
  const a = bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 }).bookmark;
  const b = bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 1 }).bookmark;
  const r = discardBookmark(s, a.id);
  assert.equal(r.ok, true);
  assert.deepEqual(s.wilderness.bookmarks.map((x) => x.id), [b.id]);
  assert.equal(codeOf(() => discardBookmark(s, a.id)), 'wild_mark.not_found');
});

// --------------------------------------------------------------- forced harvest

const forceRoll = (s, itemId) => hash32(`wild_force:${s.meta.campaignId}:${s.clock.dayIndex}:${s.player.currentCityId}:${itemId}`) % 100;
function findDay(itemId, wantIntact) {
  for (let d = 0; d < 500; d += 1) {
    const s = mkState({ clock: { year: 184, month: 1, day: 1, dayIndex: d } });
    if ((forceRoll(s, itemId) < 35) === wantIntact) return d;
  }
  throw new Error('no day found');
}

test('forceHarvestNode intact path: +1 item and +10 fatigue (deterministic)', () => {
  const day = findDay(33, true);
  const s = mkState({ clock: { year: 184, month: 1, day: 1, dayIndex: day } });
  const r = forceHarvestNode(s, 33);
  assert.equal(r.intact, true);
  assert.equal(r.itemId, 33);
  assert.equal(r.qty, 1);
  assert.equal(r.cashGain, 0);
  assert.equal(s.bag[1][33], 1);
  assert.equal(s.player.fatigue, 10);
  const s2 = mkState({ clock: { year: 184, month: 1, day: 1, dayIndex: day } });
  assert.deepEqual(forceHarvestNode(s2, 33), r);
});

test('forceHarvestNode degraded: rare herb -> item #5, rare ore -> #13, +8 fatigue', () => {
  const herbDay = findDay(33, false);
  const s = mkState({ clock: { year: 184, month: 1, day: 1, dayIndex: herbDay } });
  const r = forceHarvestNode(s, 33);
  assert.equal(r.intact, false);
  assert.equal(r.itemId, 5);
  assert.equal(s.bag[1][5], 1);
  assert.equal(s.bag[1][33], undefined);
  assert.equal(s.player.fatigue, 8);
  const oreDay = findDay(14, false);
  const s2 = mkState({ clock: { year: 184, month: 1, day: 1, dayIndex: oreDay } });
  const r2 = forceHarvestNode(s2, 14);
  assert.equal(r2.itemId, 13);
  assert.equal(s2.bag[1][13], 1);
});

test('forceHarvestNode degraded common/uncommon pays salvage LT', () => {
  const day = findDay(5, false);
  const s = mkState({ clock: { year: 184, month: 1, day: 1, dayIndex: day } });
  const r = forceHarvestNode(s, 5);
  assert.equal(r.intact, false);
  assert.equal(r.cashGain, Math.max(5, Math.round(22 * 0.35)));
  assert.equal(s.ledger.liquid, 2000 + r.cashGain);
  assert.equal(r.qty, 0);
  const cheapDay = findDay(4, false);
  const s2 = mkState({ clock: { year: 184, month: 1, day: 1, dayIndex: cheapDay } });
  assert.equal(forceHarvestNode(s2, 4).cashGain, 5); // 9*0.35 -> 3, floored at 5
  assert.equal(codeOf(() => forceHarvestNode(mkState(), 99999)), 'wild_mark.item');
});

// --------------------------------------------------------------- daily tick

test('bookmarks before the claim window stay active', () => {
  const s = mkState();
  bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 });
  s.clock.dayIndex = 126;
  const r = tickWildBookmarksDays(s, 26);
  assert.deepEqual(r.stolen, []);
  assert.equal(s.wilderness.bookmarks[0].status, 'active');
  assert.equal(s.worldSim.worldFeed.length, 0);
});

test('30-day expiry: Hero NPC claims the node, feed + chronicle written', () => {
  const s = mkState();
  const { bookmark } = bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 });
  s.clock.dayIndex = 131;
  const r = tickWildBookmarksDays(s, 1);
  const live = s.wilderness.bookmarks[0];
  const hero = HERO_NPCS[hash32(`wild_hero:camp-test:${bookmark.id}`) % HERO_NPCS.length];
  assert.equal(live.status, 'stolen');
  assert.equal(live.soldToNpcId, hero.id);
  assert.equal(live.soldToNameVi, hero.nameVi);
  assert.equal(r.stolen.length, 1);
  assert.equal(s.worldSim.worldFeed.length, 1);
  assert.equal(s.worldSim.worldFeed[0].kind, 'wild_mark_claim');
  assert.match(s.worldSim.worldFeed[0].titleVi, new RegExp(hero.nameVi));
  assert.equal(s.chronicle.length, 1);
  tickWildBookmarksDays(s, 1);
  assert.equal(s.worldSim.worldFeed.length, 1, 'stolen marks are not reclaimed');
});

test('late window claims follow the hash32 35% roll exactly', () => {
  let sawClaim = false;
  let sawSurvive = false;
  for (let n = 0; n < 40; n += 1) {
    const s = mkState({ meta: { campaignId: `c${n}` } });
    const { bookmark } = bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 });
    s.clock.dayIndex = bookmark.expiresDay - 3;
    tickWildBookmarksDays(s, 1);
    const expected = hash32(`wild_claim:c${n}:${bookmark.id}:${bookmark.expiresDay - 3}`) % 100 < 35;
    assert.equal(s.wilderness.bookmarks[0].status === 'stolen', expected);
    if (expected) sawClaim = true; else sawSurvive = true;
  }
  assert.ok(sawClaim && sawSurvive);
});

test('auctioned bookmarks are not claimed; old non-active marks are pruned', () => {
  const s = mkState();
  bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 });
  bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 1 });
  s.wilderness.bookmarks[0].status = 'auctioned';
  s.wilderness.bookmarks[1].status = 'harvested';
  s.clock.dayIndex = 145;
  let r = tickWildBookmarksDays(s, 1);
  assert.equal(r.pruned, 0);
  assert.equal(s.wilderness.bookmarks[0].status, 'auctioned');
  s.clock.dayIndex = 146;
  r = tickWildBookmarksDays(s, 1);
  assert.equal(r.pruned, 2);
  assert.equal(s.wilderness.bookmarks.length, 0);
});

test('worldFeed is capped at 20 entries', () => {
  const s = mkState();
  s.worldSim.worldFeed = Array.from({ length: 20 }, (_, i) => ({ id: i }));
  bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 });
  s.clock.dayIndex = 200;
  tickWildBookmarksDays(s, 100);
  assert.equal(s.worldSim.worldFeed.length, 20);
  assert.equal(s.worldSim.worldFeed.at(-1).kind, 'wild_mark_claim');
});

// --------------------------------------------------------------- commands

test('preview/execute dispatch upgrade, harvest, discard; preview never mutates', () => {
  const s = mkState({ guilds: { gatherToolTier: 0 } });
  const { bookmark } = bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 });
  const snap = JSON.stringify(s);
  assert.equal(previewWildMarkCommand(s, 'wild_mark:upgrade_case').ok, true);
  assert.equal(previewWildMarkCommand(s, `wild_mark:harvest:${bookmark.id}`).ok, true);
  assert.equal(previewWildMarkCommand(s, `wild_mark:discard:${bookmark.id}`).ok, true);
  assert.equal(previewWildMarkCommand(s, 'wild_mark:discard:999').ok, false);
  assert.equal(previewWildMarkCommand(s, 'other:x').ok, false);
  assert.equal(previewWildMarkCommand(s, 'wild_mark:nope').ok, false);
  assert.equal(JSON.stringify(s), snap);

  assert.equal(executeWildMarkCommand(s, 'wild_mark:upgrade_case').tier, 1);
  assert.equal(executeWildMarkCommand(s, `wild_mark:harvest:${bookmark.id}`).qty, 1);
  const b2 = bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 1 }).bookmark;
  assert.equal(executeWildMarkCommand(s, `wild_mark:discard:${b2.id}`).ok, true);
  assert.equal(executeWildMarkCommand(s, 'bogus').ok, false);
  assert.equal(executeWildMarkCommand(s, 'wild_mark:nope').ok, false);
});

test('preview upgrade reports blocked realm and max tier', () => {
  const s = mkState({ wilderness: { preserveCaseTier: 1, bookmarks: [] } });
  assert.equal(previewWildMarkCommand(s, 'wild_mark:upgrade_case').ok, false);
  s.wilderness.preserveCaseTier = 3;
  assert.equal(previewWildMarkCommand(s, 'wild_mark:upgrade_case').ok, false);
});

// --------------------------------------------------------------- render

test('renderBookmarksSection returns canonical read-only section with commands', () => {
  const s = mkState({ guilds: { gatherToolTier: 1 } });
  bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 });
  bookmarkWildNode(s, { cityId: 2, biomeCode: 'mountain', itemId: 1 });
  bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 9 });
  bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 1 });
  s.wilderness.bookmarks[3].status = 'auctioned';
  bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 1 });
  s.wilderness.bookmarks[4].status = 'stolen';
  const snap = JSON.stringify(s);
  const sec = renderBookmarksSection(s);
  assert.equal(JSON.stringify(s), snap);
  assert.equal(sec.heading, 'Mật Tọa & Hộp Ngọc Bảo Quản');
  assert.deepEqual(sec.columns, ['Mục', 'Địa điểm / Cấp', 'Yêu cầu / Hạn']);
  assert.equal(sec.viewMode, 'DefaultTable');
  assert.equal(sec.rows.length, 1 + 4);
  assert.deepEqual(cmdIds(sec.rows[0]), ['wild_mark:upgrade_case']);
  assert.deepEqual(cmdIds(sec.rows[1]), ['wild_mark:harvest:1', 'intel_auc:open:1', 'intel_auc:leak:1', 'wild_mark:discard:1']);
  assert.deepEqual(cmdIds(sec.rows[2]), ['intel_auc:open:2', 'intel_auc:leak:2', 'wild_mark:discard:2']);
  assert.deepEqual(cmdIds(sec.rows[3]), ['intel_auc:open:3', 'intel_auc:leak:3', 'wild_mark:discard:3']);
  assert.deepEqual(cmdIds(sec.rows[4]), ['wild_mark:harvest:4', 'wild_mark:discard:4']);
  const labels = sec.rows[1].commands.map((c) => c.label);
  assert.ok(labels.includes('Đấu giá tin tức') && labels.includes('Tung tin') && labels.includes('Bỏ ghim'));
  for (const row of sec.rows) assert.equal(row.cells.length, 3);
});

test('render on empty state does not create wilderness; maxed case has no upgrade', () => {
  const s = mkState();
  const sec = renderBookmarksSection(s);
  assert.equal(s.wilderness, undefined);
  assert.equal(sec.rows.length, 1);
  const maxed = renderBookmarksSection(mkState({ wilderness: { preserveCaseTier: 3, bookmarks: [] } }));
  assert.deepEqual(cmdIds(maxed.rows[0]), []);
});

// --------------------------------------------------------------- invariants

test('zero rngState mutation across all operations', () => {
  const s = mkState({ guilds: { gatherToolTier: 3 }, cultivation: { realmTier: 3 } });
  const before = s.rngState;
  upgradePreserveCase(s);
  const { bookmark } = bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 });
  bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 1 });
  renderBookmarksSection(s);
  previewWildMarkCommand(s, `wild_mark:harvest:${bookmark.id}`);
  harvestBookmark(s, bookmark.id);
  forceHarvestNode(s, 33);
  s.clock.dayIndex = 200;
  tickWildBookmarksDays(s, 100);
  assert.equal(s.rngState, before);
});

test('module source is pure web ES2022 with allowed imports only', async () => {
  const src = await readFile(SRC_URL, 'utf8');
  assert.doesNotMatch(src, /node:/);
  assert.doesNotMatch(src, /\bprocess\b/);
  assert.doesNotMatch(src, /\bBuffer\b/);
  assert.doesNotMatch(src, /createRng/);
  assert.doesNotMatch(src, /rngState/);
  assert.doesNotMatch(src, /\brequire\(/);
  const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(imports, [
    '../core/clock.js', '../core/inventory-bag.js', '../core/ledger.js', '../core/player-stats.js',
    '../core/state-utils.js', '../core/state.js', '../core/world-data.js',
    './bestiary-data.js', './character-data.js', './economy-data.js', './skills/catalog.js',
  ]);
});

test('no standalone "quan" currency wording in source or rendered text', async () => {
  const src = await readFile(SRC_URL, 'utf8');
  assert.doesNotMatch(src, /\bquan\b/i);
  assert.doesNotMatch(src, /tham quan/i);
  const s = mkState({ guilds: { gatherToolTier: 1 } });
  bookmarkWildNode(s, { cityId: 1, biomeCode: 'forest', itemId: 5 });
  const text = JSON.stringify(renderBookmarksSection(s)) + JSON.stringify(previewWildMarkCommand(s, 'wild_mark:upgrade_case'));
  assert.doesNotMatch(text, /\bquan\b/i);
  assert.match(text, /LT/);
});
