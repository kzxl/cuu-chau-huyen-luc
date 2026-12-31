import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';

function game(id) {
  const e = SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed: 7, startCityId: 45 });
  e.state.player.stamina = 60;
  e.state.player.fatigue = 30;
  return e;
}

function insideRift(id) {
  const e = game(id);
  assert.ok(e.executeCommand('world.realms', `gate:enter:${e.state.worldSim.gates[0].id}`).ok);
  return e;
}

const snapshot = (e) => JSON.stringify(e.state, (key, value) => (key === 'updatedAt' ? undefined : value));

/** Runs one action twice: the first fills fields that screens create on read, the second must change nothing. */
function assertRefused(e, label, act) {
  const day = e.state.clock.dayIndex;
  const { stamina, fatigue } = e.state.player;
  act();
  assert.deepEqual([e.state.clock.dayIndex, e.state.player.stamina, e.state.player.fatigue], [day, stamina, fatigue], label);
  const before = snapshot(e);
  const res = act();
  assert.equal(res.ok, false, `${label} must be refused`);
  assert.equal(res.errorCode, 'session.active', label);
  assert.ok(res.session, `${label} hands back the event so the screen can reopen it`);
  assert.equal(snapshot(e) === before, true, `${label} must change nothing`);
}

test('no resting, waiting, or strolling inside a rift', () => {
  const e = insideRift('guard_time');
  assertRefused(e, 'rest', () => e.rest());
  assertRefused(e, 'one day', () => e.advanceDays(1));
  assertRefused(e, 'seven days', () => e.advanceDays(7));
  assertRefused(e, 'stroll', () => e.stroll());
});

test('no city business, training, or travel inside a rift', () => {
  const e = insideRift('guard_commands');
  for (const [screen, command] of [
    ['world.map', 'travel:1:horse'],
    ['world.map', 'wild:site:45'],
    ['world.realms', 'mystic:meditate:eastern_peak_altar'],
    ['world.realms', 'mystic:explore:eastern_peak_altar'],
    ['self.cultivation', 'mystic:seclude:7'],
    ['self.cultivation', 'train_root'],
    ['trade.bazaar', 'buy:1'],
    ['trade.crafts', 'gather:herb'],
    ['social.heroes', 'gift:1'],
    ['military.arena', 'fight:1:steady'],
    ['self.cultivation', 'leisure:fish'],
  ]) assertRefused(e, command, () => e.executeCommand(screen, command, 1));
});

test('inside a rift the player still fights, manages gear, and can leave', () => {
  const e = insideRift('guard_allowed');
  for (const [screen, command] of [
    ['world.realms', 'session:resume'],
    ['self.cultivation', 'use:11'],
    ['self.cultivation', 'equip:17'],
    ['self.cultivation', 'beast:deploy:1'],
    ['self.cultivation', 'reincarnate:preview_life'],
  ]) assert.notEqual(e.executeCommand(screen, command, 1).errorCode, 'session.active', command);

  const day = e.state.clock.dayIndex;
  assert.ok(e.executeCommand('world.realms', 'gate:act:retreat').ok);
  assert.equal(e.state.activeSession, null);
  assert.ok(e.rest().ok, 'resting works again outside');
  assert.ok(e.state.clock.dayIndex > day);
});

test('every way into the wilds, a realm, or a city event blocks passing time; a street meeting does not', () => {
  for (const kind of ['wild', 'delve', 'tribulation', 'ambush', 'npc_coop', 'npc_rescue', 'npc_spar', 'auction', 'intel_auction', 'tournament']) {
    const e = game(`guard_${kind}`);
    e.state.activeSession = { kind, titleVi: 'Thử', choices: [] };
    assertRefused(e, `${kind}: rest`, () => e.rest());
    assertRefused(e, `${kind}: travel`, () => e.executeCommand('world.map', 'travel:1:horse'));
  }
  const e = game('guard_encounter');
  e.state.activeSession = { kind: 'npc_encounter', titleVi: 'Thử', choices: [] };
  assert.ok(e.rest().ok);
});
