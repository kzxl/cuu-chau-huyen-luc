import test from 'node:test';
import assert from 'node:assert/strict';
import * as sockets from '../src/modules/talisman-socketing.js';

function makeState({ equipped = { sword: 16, armor: 6 }, daoPath = null, items = {} } = {}) {
  return {
    player: { currentCityId: 1, equipment: { sword: null, armor: null, mount: null, incense: null, pearl: null, ring: null, belt: null, ...equipped } },
    cultivation: { daoPath }, bag: { 1: { ...items } }, guilds: { memberships: {} }, chronicle: [], clock: { dayIndex: 3 },
  };
}

test('exports gem and six runeword metadata with exact ordered matching', () => {
  assert.equal(sockets.SOCKET_GEMS.length, 6);
  assert.equal(sockets.findSocketGem(39).code, 'rune_flame');
  assert.equal(sockets.findSocketGem(999), null);
  assert.equal(sockets.RUNEWORD_PATTERNS.length, 6);
  assert.equal(sockets.evaluateSlotRuneword('sword', [39, 40]).code, 'crimson_thunder');
  assert.equal(sockets.evaluateSlotRuneword('sword', [40, 39]), null);
  assert.equal(sockets.evaluateSlotRuneword('armor', [39, 40]), null);
});

test('ensures seven socket arrays and applies profession capacity', () => {
  const state = makeState({ daoPath: 'talisman' });
  state.player.sockets = { sword: [39, '40', 999, 41.5] };
  sockets.ensureSockets(state);
  assert.deepEqual(state.player.sockets.sword, [39, 40]);
  assert.deepEqual(Object.keys(state.player.sockets).sort(), ['armor', 'belt', 'incense', 'mount', 'pearl', 'ring', 'sword']);
  assert.equal(sockets.maxSocketsForSlot(state, 'sword'), 3);
  assert.equal(sockets.maxSocketsForSlot(state, 'mount'), 2);
  assert.equal(sockets.maxSocketsForSlot(makeState(), 'sword'), 2);
});

test('computes equipped gem and runeword bonuses with talisman scaling and caps', () => {
  const state = makeState({ equipped: { sword: 16, armor: 6 }, daoPath: 'talisman' });
  state.player.sockets = { sword: [39, 40], armor: [41, 43] };
  const result = sockets.computeSocketBonuses(state);
  assert.equal(result.combatBonus, Math.round((5 + 7 + 4 + 0 + 14 + 10) * 1.25));
  assert.equal(result.delveBonusPct, Math.round((5 + 10 + 15) * 1.25));
  assert.equal(result.fatigueReductionPct, 40);
  assert.equal(result.daoHeartBonus, Math.round((4 + 6) * 1.25));
  assert.deepEqual(result.activeRunewords.map((word) => word.code), ['crimson_thunder', 'black_tortoise_ward']);
  state.player.equipment.sword = null;
  assert.equal(sockets.computeSocketBonuses(state).activeRunewords.some((word) => word.slotKey === 'sword'), false);
});

test('sockets and unsockets gems, activates two and three socket patterns, and views slots', () => {
  const state = makeState({ equipped: { sword: 16 }, items: { 39: 1, 40: 1, 44: 1 } });
  assert.equal(sockets.socketItemIntoSlot(state, 'sword', 39).activatedRuneword, null);
  assert.equal(sockets.socketItemIntoSlot(state, 'sword', 40).activatedRuneword.code, 'crimson_thunder');
  assert.equal(sockets.evaluateSlotRuneword('sword', [39, 40, 44]).code, 'three_realms_slayer');
  state.cultivation.daoPath = 'talisman';
  assert.equal(sockets.socketItemIntoSlot(state, 'sword', 44).activatedRuneword.code, 'three_realms_slayer');
  assert.equal(sockets.getSlotSocketView(state, 'sword').runeword.code, 'three_realms_slayer');
  assert.equal(sockets.unsocketFromSlot(state, 'sword', 1).daysAdvanced, 0);
  assert.equal(state.bag[1][40], 1);
});

test('compatibility, commands, codex, and validation errors are concrete', () => {
  const state = makeState({ equipped: { sword: 16 }, items: { 39: 1 } });
  assert.deepEqual(sockets.compatibleEquippedSlotsForGem(state, 39).map((slot) => slot.slotKey), ['sword']);
  assert.match(sockets.previewSocketCommand(state, 'socket:sword:39'), /Ly Hỏa Phù Ấn/);
  assert.equal(sockets.executeSocketCommand(state, 'socket:sword:39').daysAdvanced, 0);
  assert.equal(sockets.executeSocketCommand(state, 'unsocket:sword:0').daysAdvanced, 0);
  assert.equal(sockets.renderRunewordCodexSection(state).entries.length, 6);
  assert.throws(() => sockets.socketItemIntoSlot(state, 'sword', 40), { code: 'bag.insufficient' });
  assert.throws(() => sockets.socketItemIntoSlot(state, 'ring', 39), { code: 'socket.slot_empty' });
  assert.throws(() => sockets.socketItemIntoSlot(state, 'sword', 999), { code: 'socket.gem' });
  assert.throws(() => sockets.unsocketFromSlot(state, 'sword', 8), { code: 'socket.index' });
});

