import test from 'node:test';
import assert from 'node:assert/strict';
import { SimError } from '../src/core/state.js';
import { executeQiCircuitCommand, imprintQiLane } from '../src/modules/qi-circuit.js';

function stateWithLanes(lanes = {}) {
  const toSlots = (items = []) => Array.from({ length: 3 }, (_, i) => ({
    nodeId: items[i] ?? null,
    scarred: false,
    scarSource: '',
    temper: 0,
  }));
  return {
    player: {
      name: 'Thử',
      qiCircuit: {
        originElement: 'earth',
        keystone: 'none',
        focusLane: 'nham',
        scarsCount: 0,
        lanes: { nham: toSlots(lanes.nham), doc: toSlots(lanes.doc), xung: toSlots(lanes.xung) },
      },
    },
    cultivation: { spiritQi: 30, heartDemon: 0 },
  };
}

test('placing one node twice in the same lane throws duplicate_node', () => {
  const state = stateWithLanes({ nham: ['conv_fire'] });
  assert.throws(
    () => executeQiCircuitCommand(state, 'qi_circuit:place:nham:1:conv_fire'),
    (error) => error instanceof SimError && error.code === 'qi_circuit.duplicate_node',
  );
});

test('placing one node in different lanes throws duplicate_node', () => {
  const state = stateWithLanes({ nham: ['conv_fire'] });
  assert.throws(
    () => executeQiCircuitCommand(state, 'qi_circuit:place:doc:0:conv_fire'),
    (error) => error instanceof SimError && error.code === 'qi_circuit.duplicate_node',
  );
});

test('replacing a slot with a distinct node and swapping slots still work', () => {
  const state = stateWithLanes({ nham: ['conv_fire', 'conv_earth'] });
  const replacement = executeQiCircuitCommand(state, 'qi_circuit:place:nham:0:conv_water');
  assert.equal(replacement.ok, true);
  assert.equal(state.player.qiCircuit.lanes.nham[0].nodeId, 'conv_water');
  const swap = executeQiCircuitCommand(state, 'qi_circuit:swap:nham:0:1');
  assert.equal(swap.ok, true);
  assert.equal(state.player.qiCircuit.lanes.nham[0].nodeId, 'conv_earth');
  assert.equal(state.player.qiCircuit.lanes.nham[1].nodeId, 'conv_water');
});

test('imprint rejects duplicate snapshot ids without changing state', () => {
  const state = stateWithLanes({ nham: ['conv_fire'] });
  const before = JSON.stringify(state);
  assert.equal(imprintQiLane(state, 'doc', { slots: ['conv_earth', 'conv_earth'] }), false);
  assert.equal(JSON.stringify(state), before);
});

test('imprint rejects ids placed in another lane without changing state', () => {
  const state = stateWithLanes({ nham: ['conv_fire'] });
  const before = JSON.stringify(state);
  assert.equal(imprintQiLane(state, 'doc', { slots: ['conv_fire'] }), false);
  assert.equal(JSON.stringify(state), before);
});
