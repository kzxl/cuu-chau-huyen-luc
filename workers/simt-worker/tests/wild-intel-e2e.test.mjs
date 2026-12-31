import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { bookmarkWildNode } from '../src/modules/wild-harvest-marks.js';

test('E2E: Bookmark rare node -> Intel Auction hype & hammer -> NPC wallet debited -> double-cross adds grudge', () => {
  const e = SimEngine.createNew({ campaignId: 'e2e_wild_intel', name: 'Đạo Hữu', scenarioCode: 'yellow_turban', seed: 77 });
  const cityId = e.state.player.currentCityId;
  const bm = bookmarkWildNode(e.state, { cityId, biomeCode: 'forest', itemId: 19 }).bookmark; // Long Châu Mảnh (legendary)

  // Map payload exposes lightweight bookmark marker
  const map = e.getMapScene();
  assert.ok(Array.isArray(map.bookmarks));
  assert.equal(map.bookmarks.length, 1);

  // trade.crafts keeps exact 6 filter chips and shows bookmark actions
  const crafts = e.getScreen('trade.crafts');
  assert.equal(crafts.filterChips.length, 6);
  const bmSec = crafts.sections.find((s) => s.heading === 'Mật Tọa & Hộp Ngọc Bảo Quản');
  assert.ok(bmSec);
  assert.ok(bmSec.rows.flatMap((r) => r.commands || []).some((c) => c.id === `intel_auc:open:${bm.id}`));

  // Open Intel Auction -> hype -> hammer
  const open = e.executeCommand('trade.crafts', `intel_auc:open:${bm.id}`);
  assert.equal(open.ok, true, open.message);
  assert.equal(e.state.activeSession?.kind, 'intel_auction');
  const startBid = e.state.activeSession.currentBid;
  const hype = e.executeCommand('trade.crafts', 'intel_auc:act:hype');
  assert.equal(hype.ok, true, hype.message);
  assert.ok(e.state.activeSession.currentBid > startBid);

  const buyer = e.state.activeSession.highestBidder;
  const cashBefore = e.state.ledger.liquid;
  const hammer = e.executeCommand('trade.crafts', 'intel_auc:act:hammer');
  assert.equal(hammer.ok, true, hammer.message);
  assert.equal(e.state.activeSession, null);
  assert.ok(e.state.ledger.liquid > cashBefore);
  assert.equal(e.state.wilderness.bookmarks[0].status, 'auctioned');

  // Double-cross harvest after upgrading tools & case triggers NPC grudge (when buyer is hero)
  e.state.guilds.gatherToolTier = 3;
  e.state.wilderness.preserveCaseTier = 3;
  const grudgeBefore = buyer.bidderType === 'hero' ? (e.state.worldSim.npcStates[buyer.npcId]?.grudge ?? 0) : 0;
  const harvest = e.executeCommand('trade.crafts', `wild_mark:harvest:${bm.id}`);
  assert.equal(harvest.ok, true, harvest.message);
  assert.equal(e.state.bag[cityId][19], 1);
  if (buyer.bidderType === 'hero') {
    assert.ok((e.state.worldSim.npcStates[buyer.npcId]?.grudge ?? 0) >= grudgeBefore + 30);
  }
});
