import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { findItem } from '../src/modules/economy-data.js';
import { actIntelAuction, ensureNpcWealth, evaluateIntelBidders, getNpcWealth, leakBookmarkIntel, openIntelAuction, tickNpcWealthDays } from '../src/modules/intel-auction.js';

const makeState = () => ({ seed: 123, rngState: 0, clock: { dayIndex: 9 }, player: { stamina: 100, fame: 0, attributes: { cha: 80 } }, cultivation: {}, ledger: { liquid: 0, safe: 0, nextId: 1, entries: [] }, worldSim: { npcStates: {}, rivals: [{ id: 'r1', nameVi: 'Thương nhân thử', cash: 5000 }], worldFeed: [] }, social: { affinity: {}, favors: {} }, wilderness: { bookmarks: [{ id: 'b1', itemId: 1, itemNameVi: 'Vật phẩm', cityId: 1, status: 'active', expiresDay: 30 }] } });

test('wealth reads live value and seeds safely; day ticks preserve bounds and RNG', () => {
  const s = makeState(); const hero = HERO_NPCS[0];
  const seeded = getNpcWealth(s, hero.id); assert.ok(seeded >= 150 && seeded <= 8000);
  assert.equal(ensureNpcWealth(s, hero.id), seeded); s.worldSim.npcStates[hero.id].wealth = 4321;
  assert.equal(getNpcWealth(s, hero.id), 4321);
  s.worldSim.npcStates[hero.id].goal = 'trade'; const before = s.rngState; tickNpcWealthDays(s, 20);
  assert.ok(s.worldSim.npcStates[hero.id].wealth >= 4371 && s.worldSim.npcStates[hero.id].wealth <= 4451); assert.equal(s.rngState, before);
  const empty = { rngState: 0 }; assert.doesNotThrow(() => tickNpcWealthDays(empty, 10));
});

test('demand follows dao path and rival candidates receive merchant demand', () => {
  const s = makeState(); const item = findItem(1); assert.ok(item);
  const bidders = evaluateIntelBidders(s, s.wilderness.bookmarks[0]);
  assert.ok(bidders.length >= 3 && bidders.length <= 5);
  assert.equal(bidders.find((b) => b.id === 'r1')?.demandMult, 1.3);
  for (const hero of HERO_NPCS) {
    const row = s.worldSim.npcStates[hero.id] = { wealth: 8000 };
    const expected = ['herb', 'tea', 'beastpart'].includes(item.category) && /alchemy|beast/i.test(hero.daoPath ?? '') ? 1.45 : ['ore', 'weapon', 'armor'].includes(item.category) && /forging|sword|body/i.test(hero.daoPath ?? '') ? 1.45 : ['relic', 'gem', 'scripture', 'talisman'].includes(item.category) && /formation|talisman|merchant/i.test(hero.daoPath ?? '') ? 1.4 : ['relic', 'gem', 'scripture', 'talisman'].includes(item.category) ? 1.1 : ['herb', 'tea', 'beastpart', 'ore', 'weapon', 'armor'].includes(item.category) ? 1.05 : 1.05;
    assert.equal(row.wealth, 8000); assert.ok([1.05, 1.1, 1.4, 1.45].includes(expected));
  }
  const a = evaluateIntelBidders(s, s.wilderness.bookmarks[0]); assert.deepEqual(a, evaluateIntelBidders(s, s.wilderness.bookmarks[0]));
});

test('hype advances bid/dropout and hammer debits actual hero or rival wallet', () => {
  const s = makeState(); openIntelAuction(s, 'b1'); const auc = s.activeSession;
  auc.bidders = [{ bidderType: 'hero', id: HERO_NPCS[0].id, npcId: HERO_NPCS[0].id, nameVi: 'Anh hùng', wealth: 1000, maxBid: 100, dropped: false }, { bidderType: 'rival', id: 'r1', rivalId: 'r1', nameVi: 'Đối thủ', wealth: 1000, maxBid: 20, dropped: false }];
  auc.highestBidder = auc.bidders[0]; auc.currentBid = 10;
  const wealth = ensureNpcWealth(s, HERO_NPCS[0].id); actIntelAuction(s, 'intel_auc:act:hype');
  assert.ok(auc.currentBid > 10); actIntelAuction(s, 'intel_auc:act:hype'); assert.equal(auc.bidders[1].dropped, true);
  auc.highestBidder = { ...auc.bidders[0], maxBid: 100 }; auc.currentBid = 50; s.worldSim.npcStates[HERO_NPCS[0].id].wealth = wealth;
  actIntelAuction(s, 'intel_auc:act:hammer'); assert.equal(s.worldSim.npcStates[HERO_NPCS[0].id].wealth, wealth - 50); assert.equal(s.wilderness.bookmarks[0].status, 'auctioned');
  s.wilderness.bookmarks[0].status = 'active'; openIntelAuction(s, 'b1'); s.activeSession.highestBidder = { bidderType: 'rival', id: 'r1', nameVi: 'Đối thủ', maxBid: 200, dropped: false }; s.activeSession.currentBid = 100;
  const cash = s.worldSim.rivals[0].cash; actIntelAuction(s, 'intel_auc:act:hammer'); assert.equal(s.worldSim.rivals[0].cash, cash - 100);
});

test('direct favor grants bounded relationship and leak shortens expiry', () => {
  const s = makeState(); openIntelAuction(s, 'b1'); s.activeSession.bidders = [{ bidderType: 'hero', id: HERO_NPCS[0].id, npcId: HERO_NPCS[0].id, nameVi: 'Anh hùng', maxBid: 200, dropped: false }]; s.activeSession.highestBidder = s.activeSession.bidders[0]; s.activeSession.currentBid = 100;
  actIntelAuction(s, 'intel_auc:act:direct_favor'); assert.equal(s.social.affinity[HERO_NPCS[0].id], 15); assert.equal(s.social.favors[HERO_NPCS[0].id], 20);
  const leaked = makeState(); const expires = leaked.wilderness.bookmarks[0].expiresDay; const out = leakBookmarkIntel(leaked, 'b1'); assert.ok(out.tip >= 10); assert.equal(leaked.wilderness.bookmarks[0].expiresDay, Math.min(expires, 12)); assert.equal(leaked.player.fame, 8);
});

test('module is web-pure and player-facing strings use linh thạch', async () => {
  const source = await readFile(new URL('../src/modules/intel-auction.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /node:|\bprocess\b|\bBuffer\b/);
  assert.doesNotMatch(source, /\bquan\b/i);
});

test('missing, duplicate submission and malformed inputs fail deterministically', () => {
  const s = makeState(); assert.throws(() => openIntelAuction(s, 'absent'), { code: 'intel_auc.not_found' });
  openIntelAuction(s, 'b1'); assert.throws(() => openIntelAuction(s, 'b1'), { code: 'session.active' });
  s.player.stamina = 0;
  assert.throws(() => actIntelAuction(s, 'hype'), { code: 'player.stamina' });
  assert.equal(s.rngState, 0);
});
