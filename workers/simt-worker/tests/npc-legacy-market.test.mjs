import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  MAX_NPC_LEGACIES,
  claimLegacyArtifact,
  reconcileNpcLegacies,
} from '../src/modules/world-sim/npc-legacy.js';
import { actAuction, openAuction, startAuctionSession } from '../src/modules/auction-nemesis.js';
import { computeCraftRenown } from '../src/modules/craft-renown.js';

test('reconcileNpcLegacies resolves heirs in priority order and entombs uninherited relics', () => {
  const state = {
    meta: { campaignId: 'legacy-order' },
    rngState: 71,
    player: { currentCityId: 1, gearProvenance: { legends: [] } },
    clock: { dayIndex: 360 },
    worldSim: {
      npcStates: { 1: { alive: false } },
      dynamicNpcs: [
        { id: 10001, alive: false, nameVi: 'Sư Phụ', factionId: 1, powerScore: 200 },
        { id: 10002, alive: true, nameVi: 'Đệ Tử', mentorId: 10001, factionId: 1, powerScore: 100 },
        { id: 10003, alive: false, nameVi: 'Phụ Thân', factionId: 2, powerScore: 200 },
        { id: 10004, alive: true, nameVi: 'Con Trai', parentNpcIds: [10003], factionId: 2, powerScore: 80 },
        { id: 10005, alive: false, nameVi: 'Trưởng Lão', factionId: 3, powerScore: 200 },
        { id: 10006, alive: true, nameVi: 'Đồng Môn Yếu', factionId: 3, powerScore: 90 },
        { id: 10007, alive: true, nameVi: 'Đồng Môn Mạnh', factionId: 3, powerScore: 150 },
        { id: 10008, alive: false, nameVi: 'Tán Tu', factionId: 0, powerScore: 100 },
      ],
      npcArtifacts: [
        { i: 'mentor-heir', l: 'LOT-M', t: 36, f: 10, m: 10001, mn: 'Sư Phụ', w: 10001, wn: 'Sư Phụ', c: 1, d: 0, st: 'wielded' },
        { i: 'child-heir', l: 'LOT-C', t: 37, f: 10, m: 10003, mn: 'Phụ Thân', w: 10003, wn: 'Phụ Thân', c: 1, d: 0, st: 'wielded' },
        { i: 'faction-heir', l: 'LOT-F', t: 38, f: 10, m: 10005, mn: 'Trưởng Lão', w: 10005, wn: 'Trưởng Lão', c: 1, d: 0, st: 'wielded' },
        { i: 'hero-unclaimed', l: 'LOT-H', t: 39, f: 80, m: 1, mn: 'Anh Hùng', w: 1, wn: 'Anh Hùng', c: 1, d: 0, st: 'wielded' },
        { i: 'dyn-unclaimed', l: 'LOT-D', t: 40, f: 80, m: 10008, mn: 'Tán Tu', w: 10008, wn: 'Tán Tu', c: 1, d: 0, st: 'wielded' },
      ],
    },
  };
  const beforeRng = state.rngState;
  const res = reconcileNpcLegacies(state, 360);
  assert.equal(res.reconciled, true);
  assert.equal(state.rngState, beforeRng);
  assert.equal(state.worldSim.npcArtifacts.find((x) => x.i === 'mentor-heir').w, 10002);
  assert.equal(state.worldSim.npcArtifacts.find((x) => x.i === 'child-heir').w, 10004);
  assert.equal(state.worldSim.npcArtifacts.find((x) => x.i === 'faction-heir').w, 10007);
  assert.equal(state.worldSim.npcArtifacts.find((x) => x.i === 'dyn-unclaimed').st, 'lost');
  assert.ok(state.worldSim.npcLegacies.some((x) => x.instanceId === 'dyn-unclaimed'));
  assert.ok(state.worldSim.npcLegacies.length <= MAX_NPC_LEGACIES);
  const legacyChains = (state.worldSim.questChains?.active ?? []).filter((x) => x.chainId === 'npc_legacy_tomb');
  assert.ok(legacyChains.length <= 1);
});

test('reconcileNpcLegacies is deterministic and respects the 6-relic cap', () => {
  const makeState = () => ({
    meta: { campaignId: 'legacy-det' },
    rngState: 1234,
    player: { currentCityId: 1 },
    clock: { dayIndex: 720 },
    worldSim: {
      npcStates: { 1: { alive: false } },
      dynamicNpcs: [{ id: 10001, alive: false, factionId: 0 }],
      npcArtifacts: Array.from({ length: 8 }, (_, idx) => ({
        i: `art-${idx}`, l: `LOT-${idx}`, t: 36, f: 40, m: 10001, mn: 'Tán Tu', w: 10001, wn: 'Tán Tu', c: 1, d: idx, st: 'wielded',
      })),
    },
  });
  const a = makeState();
  const b = makeState();
  reconcileNpcLegacies(a, 720);
  reconcileNpcLegacies(b, 720);
  assert.deepEqual(a, b);
  assert.equal(a.rngState, 1234);
  assert.equal(a.worldSim.npcLegacies.length, MAX_NPC_LEGACIES);
});

test('claimLegacyArtifact transfers a relic to the bag without forging renown', () => {
  const state = {
    player: { currentCityId: 1, gearProvenance: { legends: [] } },
    clock: { dayIndex: 50 },
    worldSim: {
      npcLegacies: [{ instanceId: 'relic-a', itemId: 36, makerNpcId: 10001, makerNameVi: 'Danh Sư', cityId: 1, kind: 'tomb', createdYear: 0 }],
      npcArtifacts: [{ i: 'relic-a', l: 'LOT-A', t: 36, q: 'masterwork', s: 1, m: 10001, mn: 'Danh Sư', w: 10001, wn: 'Danh Sư', f: 80, c: 1, d: 1, st: 'lost' }],
    },
  };
  const before = computeCraftRenown(state, 'forging').score;
  const res = claimLegacyArtifact(state, 'relic-a');
  assert.equal(res.ok, true);
  assert.equal(state.worldSim.npcLegacies, undefined);
  assert.equal(state.worldSim.npcArtifacts[0].st, 'bag');
  assert.equal(state.bag[1][36], 1);
  assert.equal(state.player.gearProvenance.bagQueue[36][0].acquired, true);
  assert.equal(state.player.gearProvenance.bagQueue[36][0].creatorId, 'npc:10001');
  assert.equal(computeCraftRenown(state, 'forging').score, before);
});

test('openAuction preserves three lots and injects NPC consignments at >= 1.3x base', () => {
  const state = {
    rngState: 1,
    player: {},
    clock: { dayIndex: 4 },
    worldSim: {
      npcConsignments: [{ id: 'consign-1', itemId: 26, qty: 1, basePrice: 101, reservePrice: 0, sellerId: 8, sellerNameVi: 'Danh Sư' }],
    },
  };
  openAuction(state, state.worldSim, 4);
  assert.equal(state.worldSim.auction.lots.length, 3);
  const lot = state.worldSim.auction.lots.find((x) => x.sourceId === 'consign-1');
  assert.ok(lot);
  assert.equal(lot.sourceType, 'npc_consignment');
  assert.equal(lot.effect, 'npc_item');
  assert.ok(lot.basePrice >= Math.ceil(101 * 1.3));
  assert.equal(state.worldSim.npcConsignments, undefined);
});

test('auction settlement credits seller wealth for hero and dynamic NPC consignments', () => {
  for (const sellerKind of ['hero', 'dynamic']) {
    const sellerId = sellerKind === 'hero' ? 8 : 10055;
    const state = {
      rngState: 5,
      ledger: { liquid: 1000, entries: [] },
      player: { currentCityId: 1, gearProvenance: { legends: [] } },
      clock: { dayIndex: 4 },
      worldSim: {
        npcStates: { 8: { wealth: 20 } },
        dynamicNpcs: [{ id: 10055, alive: true, wealth: 20 }],
        auction: {
          active: true,
          id: 1,
          cityId: 1,
          lots: [
            {
              code: 'npc_consign_1',
              nameVi: 'Kết Kim Đan',
              descVi: 'Ký gửi',
              effect: 'npc_item',
              sourceType: 'npc_consignment',
              sourceId: 'c1',
              itemId: 26,
              qty: 1,
              sellerId,
              sellerNameVi: 'Người Bán',
              basePrice: 120,
              currentBid: 120,
              highestBidderType: 'player',
              highestBidderNameVi: 'Bạn',
              bidders: [],
              resolved: false,
              winnerNameVi: '',
            },
          ],
        },
      },
    };
    startAuctionSession(state);
    actAuction(state, 'next');
    const wealth = sellerKind === 'hero' ? state.worldSim.npcStates[8].wealth : state.worldSim.dynamicNpcs[0].wealth;
    assert.equal(wealth, 140);
    assert.equal(state.bag[1][26], 1);
  }
});

test('place NPC modal keeps exactly three fixed tabs and renders works safely', async () => {
  const source = await readFile(new URL('../public/js/modals/place-npc-modals.js', import.meta.url), 'utf8');
  assert.match(source, /const tabs = \[\['profile', 'Hồ sơ'\], \['relationship', 'Quan hệ'\], \['inventory', 'Hành trang'\]\];/);
  assert.doesNotMatch(source, /\['(?:works|legacy|artifacts)',/);
  assert.match(source, /Tác phẩm & Đan dược/);
  assert.match(source, /Hướng tu:/);
});
