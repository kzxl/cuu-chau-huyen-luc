import test from 'node:test';
import assert from 'node:assert/strict';
import { activeFlameTemperCap } from '../src/modules/flame-tribulation.js';
import { executeQiCircuitCommand, previewQiCircuitCommand } from '../src/modules/qi-circuit.js';

function state({ flame = null, fused = false, daoHeart = 100, heartDemon = 0, temper = 0 } = {}) {
  return {
    player: {
      flameTrib: flame ? {
        activeWildFlame: flame,
        ownedWildFlames: fused ? [] : [flame],
        fusedFlames: fused ? [flame] : [],
      } : {},
      qiCircuit: {
        originElement: 'earth', keystone: 'none', focusLane: 'nham', scarsCount: 0,
        lanes: { nham: [{ nodeId: 'amp_surge', scarred: false, temper }], doc: [], xung: [] },
      },
    },
    cultivation: { daoHeart, heartDemon, spiritQi: 30 },
    rngState: 12345,
    clock: { dayIndex: 2 },
  };
}

test('tempering without an active flame refuses cleanly', () => {
  const s = state();
  assert.equal(activeFlameTemperCap(s), 0);
  assert.match(previewQiCircuitCommand(s, 'qi_circuit:temper:nham:0'), /Cần vận dụng Dị Hỏa/);
  assert.throws(() => executeQiCircuitCommand(s, 'qi_circuit:temper:nham:0'), /Cần vận dụng Dị Hỏa/);
  assert.equal(s.player.qiCircuit.lanes.nham[0].temper, 0);
});

test('wild flame raises a filled slot once and enforces its cap', () => {
  const s = state({ flame: 'azure_lotus_flame' });
  assert.equal(activeFlameTemperCap(s), 1);
  const result = executeQiCircuitCommand(s, 'qi_circuit:temper:nham:0');
  assert.equal(result.succeeded, true);
  assert.equal(s.player.qiCircuit.lanes.nham[0].temper, 1);
  assert.throws(() => executeQiCircuitCommand(s, 'qi_circuit:temper:nham:0'), /không đủ sức/);
});

test('fused flame can temper a slot through level two', () => {
  const s = state({ flame: 'heart_lotus_fusion', fused: true, temper: 1 });
  assert.equal(activeFlameTemperCap(s), 2);
  const result = executeQiCircuitCommand(s, 'qi_circuit:temper:nham:0');
  assert.equal(result.succeeded, true);
  assert.equal(s.player.qiCircuit.lanes.nham[0].temper, 2);
});

test('deterministic failure scars the target, adds heart demon, and inflicts a major wound', () => {
  const s = state({ flame: 'bone_chill_flame', daoHeart: 0, heartDemon: 100 });
  const beforeRng = s.rngState;
  const result = executeQiCircuitCommand(s, 'qi_circuit:temper:nham:0');
  assert.equal(result.succeeded, false);
  assert.equal(s.player.qiCircuit.lanes.nham[0].scarred, true);
  assert.equal(s.player.qiCircuit.lanes.nham[0].scarSource, 'flame_temper_fail');
  assert.equal(s.cultivation.heartDemon, 103);
  assert.equal(s.player.wounds.at(-1).severity, 'major');
  assert.equal(s.rngState, beforeRng);
});

test('preview predicts tempering without mutating state', () => {
  const s = state({ flame: 'azure_lotus_flame' });
  const before = JSON.stringify(s);
  assert.match(previewQiCircuitCommand(s, 'qi_circuit:temper:nham:0'), /\+3 Lực/u);
  assert.equal(JSON.stringify(s), before);
});
