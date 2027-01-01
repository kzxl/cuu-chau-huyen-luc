import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SimEngine } from '../src/modules/engine.js';
import { SimError } from '../src/core/state.js';
import { ELEMENT_COUNTERS, ELEMENT_GENERATES, elementRelation, normalizeElement } from '../src/core/elements.js';
import {
  ACUPOINT_CATALOG,
  KEYSTONE_DEFS,
  QI_LANES,
  SLOTS_PER_LANE,
  V2_HOOK_TEASERS,
  buildQiCircuitView,
  computeQiCircuitBonuses,
  evaluateQiCircuit,
  executeQiCircuitCommand,
  findAcupoint,
  getQiCircuitSkillOverride,
  hasConfiguredQiCircuit,
  inflictMeridianScar,
  previewQiCircuitCommand,
  previewQiCircuitPlacement,
} from '../src/modules/qi-circuit.js';

function bareState({ spiritQi = 30, heartDemon = 0, lanes = null, keystone = 'none', focusLane = 'nham' } = {}) {
  const state = { player: { name: 'Thử' }, cultivation: { spiritQi, heartDemon }, rngState: 12345 };
  if (lanes) {
    const toSlots = (arr = []) => Array.from({ length: 3 }, (_, i) => (arr[i] ? { nodeId: arr[i], scarred: false } : null));
    state.player.qiCircuit = {
      originElement: 'earth',
      keystone,
      focusLane,
      scarsCount: 0,
      lanes: { nham: toSlots(lanes.nham), doc: toSlots(lanes.doc), xung: toSlots(lanes.xung) },
    };
  }
  return state;
}

const ALL_ZERO = { combatBonus: 0, expBonusPct: 0, breakthroughPct: 0, maxQiBonus: 0, effectMultBonus: 0 };

test('catalog constants match the Slice 1 shape', () => {
  assert.equal(SLOTS_PER_LANE, 3);
  assert.deepEqual(QI_LANES.map((l) => [l.key, l.skillSlot]), [['nham', 0], ['doc', 1], ['xung', 2]]);
  assert.ok(QI_LANES.every((l) => l.nameVi && l.roleVi));
  assert.equal(ACUPOINT_CATALOG.length, 11);
  const kinds = ACUPOINT_CATALOG.reduce((acc, n) => ({ ...acc, [n.kind]: (acc[n.kind] ?? 0) + 1 }), {});
  assert.deepEqual(kinds, { convert: 6, amplify: 4, harmony: 1 });
  assert.deepEqual(KEYSTONE_DEFS.map((k) => k.id), ['converge_one', 'reverse_cycle']);
  assert.equal(V2_HOOK_TEASERS.length, 5);
  assert.ok(V2_HOOK_TEASERS.every((t) => t.labelVi && t.hintVi));
  assert.equal(findAcupoint('amp_pierce').kind, 'amplify');
  assert.equal(findAcupoint('nope'), null);
});

test('elementRelation: generate / counter / same / neutral', () => {
  assert.equal(elementRelation('metal', 'water'), 'generate');
  assert.equal(elementRelation('earth', 'metal'), 'generate');
  assert.equal(elementRelation('metal', 'wood'), 'counter');
  assert.equal(elementRelation('fire', 'metal'), 'counter');
  assert.equal(elementRelation('water', 'metal'), 'neutral');
  assert.equal(elementRelation('fire', 'fire'), 'same');
  assert.equal(elementRelation('void', 'void'), 'same');
  assert.equal(elementRelation('void', 'fire'), 'neutral');
  assert.equal(elementRelation('moon', 'wood'), 'neutral');
  assert.equal(elementRelation('thunder', 'metal'), 'neutral');
  assert.equal(elementRelation('hỏa', 'Thổ'), 'generate', 'legacy codes normalize');
  assert.equal(elementRelation(null, 'fire'), 'neutral');
  for (const [from, to] of Object.entries(ELEMENT_GENERATES)) assert.equal(normalizeElement(to), to, from);
  assert.equal(Object.keys(ELEMENT_COUNTERS).length, 5);
});

test('unconfigured save: all-zero bonuses, null overrides, no mutation', async () => {
  const e = SimEngine.createNew({ campaignId: 'qi_unconf', name: 'Mục Trần', scenarioCode: '184', seed: 4242 });
  const state = e.state ?? e.getState?.() ?? e;
  const snapshot = JSON.stringify(state);
  assert.equal(hasConfiguredQiCircuit(state), false);
  const ev = evaluateQiCircuit(state);
  assert.equal(ev.configured, false);
  assert.deepEqual(ev.bonuses, ALL_ZERO);
  assert.deepEqual(ev.skillOverrides, [null, null, null]);
  assert.equal(ev.smallCycleActive, false);
  assert.equal(ev.heartDemonBand, null);
  const compact = computeQiCircuitBonuses(state);
  assert.deepEqual(
    { ...compact },
    { configured: false, ...ALL_ZERO, smallCycleActive: false, clashCount: 0, harmonyCount: 0, scarredCount: 0 }
  );
  for (const i of [0, 1, 2]) assert.equal(getQiCircuitSkillOverride(state, i), null);
  const view = buildQiCircuitView(state);
  assert.equal(view.lanes.length, 3);
  assert.equal(view.catalog.length, 11);
  assert.equal(view.v2Teasers.length, 5);
  assert.equal(view.canHealScar, false);
  assert.equal(inflictMeridianScar(state), null);
  previewQiCircuitPlacement(state, { lane: 'nham', slotIndex: 0, nodeId: 'conv_fire' });
  previewQiCircuitCommand(state, 'qi_circuit:place:nham:0:conv_fire');
  assert.equal(JSON.stringify(state), snapshot, 'readers must not mutate an unconfigured save');
  assert.equal(state.player.qiCircuit, undefined);

  // Empty record (no filled slot) also reads as unconfigured, and a keystone alone grants nothing.
  const empty = bareState({ heartDemon: 80 });
  empty.player.qiCircuit = { keystone: 'reverse_cycle', lanes: {} };
  const emptySnap = JSON.stringify(empty);
  assert.deepEqual(evaluateQiCircuit(empty).bonuses, ALL_ZERO);
  assert.equal(inflictMeridianScar(empty), null);
  assert.equal(JSON.stringify(empty), emptySnap);
});

test('order sensitivity: amp_pierce before vs after conv_fire; swap changes output', () => {
  const before = bareState({ lanes: { nham: ['amp_pierce', 'conv_fire'] } });
  const evA = evaluateQiCircuit(before);
  assert.equal(evA.lanes[0].combatBonus, 5); // 2 + 3
  assert.equal(evA.lanes[0].effectMultBonus, 0);
  assert.equal(evA.lanes[0].outputElement, 'fire');
  assert.equal(evA.lanes[0].outputElementLegacy, 'hỏa');
  assert.equal(evA.lanes[0].converted, true);

  const after = bareState({ lanes: { nham: ['conv_fire', 'amp_pierce'] } });
  const evB = evaluateQiCircuit(after);
  assert.equal(evB.lanes[0].combatBonus, 13); // 3 + 10
  assert.equal(evB.lanes[0].effectMultBonus, 0.08);

  const res = executeQiCircuitCommand(before, 'qi_circuit:swap:nham:0:1');
  assert.equal(res.ok, true);
  assert.deepEqual(evaluateQiCircuit(before).bonuses, evB.bonuses);

  const override = getQiCircuitSkillOverride(after, 0);
  assert.equal(override.laneKey, 'nham');
  assert.equal(override.elementLegacy, 'hỏa');
  assert.equal(override.powerBonus, 13);
  assert.equal(override.transformed, true);
  assert.equal(getQiCircuitSkillOverride(after, 1), null, 'empty lane yields no override');
});

test('harm_cycle rewards a generating flow from the origin element', () => {
  const ok = evaluateQiCircuit(bareState({ lanes: { doc: ['conv_metal', 'harm_cycle'] } }));
  assert.equal(ok.lanes[1].combatBonus, 11); // conv_metal 4 + 2 harmony, harm_cycle 5
  assert.equal(ok.bonuses.breakthroughPct, 2);
  assert.equal(ok.harmonyCount, 2);
  const plain = evaluateQiCircuit(bareState({ lanes: { doc: ['harm_cycle'] } }));
  assert.equal(plain.bonuses.combatBonus, 2);
  assert.equal(plain.bonuses.breakthroughPct, 0);
});

test('Tiểu Chu Thiên activates on a full scar-free circuit; a scar breaks it', () => {
  const full = ['amp_surge', 'amp_surge', 'amp_surge'];
  const state = bareState({ lanes: { nham: full, doc: full, xung: full } });
  const ev = evaluateQiCircuit(state);
  assert.equal(ev.smallCycleActive, true);
  assert.equal(ev.bonuses.combatBonus, 9 * 6 + 8);
  assert.equal(ev.bonuses.expBonusPct, 6);
  assert.equal(ev.bonuses.breakthroughPct, 3);

  state.player.qiCircuit.lanes.doc[1].scarred = true;
  const scarred = evaluateQiCircuit(state);
  assert.equal(scarred.smallCycleActive, false);
  assert.equal(scarred.scarredCount, 1);
  assert.equal(scarred.bonuses.combatBonus, 8 * 6 + 3, 'scarred slot halves its node');
  assert.equal(scarred.bonuses.expBonusPct, 0);

  const missing = bareState({ lanes: { nham: full, doc: full, xung: ['amp_surge', 'amp_surge'] } });
  assert.equal(evaluateQiCircuit(missing).smallCycleActive, false);
});

test('converge_one concentrates lane power into the focus lane and locks the others', () => {
  const lanes = { nham: ['conv_fire', 'amp_pierce'], doc: ['amp_surge'], xung: ['amp_surge'] };
  const plain = evaluateQiCircuit(bareState({ lanes }));
  const state = bareState({ lanes, keystone: 'converge_one', focusLane: 'doc' });
  const ev = evaluateQiCircuit(state);
  assert.equal(ev.keystone, 'converge_one');
  assert.equal(ev.lanes[1].combatBonus, 25);
  assert.equal(ev.lanes[1].effectMultBonus, 0.08);
  assert.equal(ev.lanes[0].combatBonus, 0);
  assert.equal(ev.lanes[0].lockedByKeystone, true);
  assert.equal(ev.lanes[2].lockedByKeystone, true);
  assert.equal(ev.skillOverrides[0], null);
  assert.equal(ev.skillOverrides[2], null);
  assert.equal(ev.skillOverrides[1].powerBonus, 25);
  assert.equal(ev.bonuses.combatBonus, plain.bonuses.combatBonus);
  assert.ok(ev.keystoneEffectVi.includes('Đốc Mạch'));

  const cmd = bareState({ lanes });
  executeQiCircuitCommand(cmd, 'qi_circuit:keystone:converge_one:xung');
  assert.equal(cmd.player.qiCircuit.keystone, 'converge_one');
  assert.equal(evaluateQiCircuit(cmd).lanes[2].combatBonus, 25);
  assert.throws(() => executeQiCircuitCommand(cmd, 'keystone:converge_one:xung'), SimError);
  executeQiCircuitCommand(cmd, 'keystone:none');
  assert.equal(evaluateQiCircuit(cmd).keystone, 'none');
});

test('reverse_cycle bands follow cultivation.heartDemon', () => {
  const lanes = { nham: ['conv_wood'], xung: ['conv_water'] }; // both clash with Thổ origin
  const base = evaluateQiCircuit(bareState({ lanes }));
  assert.equal(base.clashCount, 2);
  const at = (hd) => evaluateQiCircuit(bareState({ lanes, keystone: 'reverse_cycle', heartDemon: hd }));

  const calm = at(10);
  assert.equal(calm.heartDemonBand, 'calm');
  assert.deepEqual(calm.bonuses, base.bonuses);

  for (const hd of [30, 45, 60]) {
    const sweet = at(hd);
    assert.equal(sweet.heartDemonBand, 'sweet_spot', `hd=${hd}`);
    assert.equal(sweet.bonuses.combatBonus, base.bonuses.combatBonus + 16);
    assert.equal(sweet.bonuses.effectMultBonus, 0.12);
  }

  const backlash = at(61);
  assert.equal(backlash.heartDemonBand, 'backlash');
  assert.equal(backlash.bonuses.combatBonus, base.bonuses.combatBonus - 10);
  assert.equal(backlash.bonuses.breakthroughPct, base.bonuses.breakthroughPct - 8);
});

test('previewQiCircuitPlacement reports an exact delta without mutating state', () => {
  const state = bareState({ lanes: { nham: ['conv_fire'] } });
  const snapshot = JSON.stringify(state);
  const p = previewQiCircuitPlacement(state, { lane: 'nham', slotIndex: 1, nodeId: 'amp_pierce' });
  assert.equal(p.delta.combatBonus, 10);
  assert.equal(p.delta.clashCount, 0);
  assert.equal(p.after.bonuses.combatBonus - p.before.bonuses.combatBonus, p.delta.combatBonus);
  assert.equal(p.outputElementBefore, 'fire');
  assert.equal(p.outputElementAfter, 'fire');
  assert.ok(p.summaryVi.includes('Δ Lực +10'));

  const conv = previewQiCircuitPlacement(state, { lane: 'doc', slotIndex: 0, nodeId: 'conv_wood' });
  assert.equal(conv.delta.clashCount, 1);
  assert.equal(conv.outputElementBefore, 'earth');
  assert.equal(conv.outputElementAfter, 'wood');
  assert.equal(conv.delta.expBonusPct, 3);

  const text = previewQiCircuitCommand(state, 'qi_circuit:place:nham:1:amp_pierce');
  for (const label of ['Δ Lực', 'Δ Đột phá', 'Δ Tu vi', 'Hệ ra', 'Xung khắc']) assert.ok(text.includes(label), label);
  assert.equal(JSON.stringify(state), snapshot);

  // Applying the previewed command lands exactly on the previewed result.
  executeQiCircuitCommand(state, 'place:nham:1:amp_pierce');
  assert.deepEqual(evaluateQiCircuit(state).bonuses, p.after.bonuses);

  assert.throws(() => previewQiCircuitPlacement(state, { lane: 'bad', slotIndex: 0, nodeId: 'conv_fire' }), SimError);
  assert.throws(() => previewQiCircuitPlacement(state, { lane: 'nham', slotIndex: 3, nodeId: 'conv_fire' }), SimError);
  assert.equal(typeof previewQiCircuitCommand(state, 'qi_circuit:place:nham:9:conv_fire'), 'string');
});

test('execute commands: place / remove / invalid input', () => {
  const state = bareState();
  const res = executeQiCircuitCommand(state, 'qi_circuit:place:xung:2:amp_flow');
  assert.equal(res.ok, true);
  assert.equal(res.daysAdvanced, 0);
  assert.equal(state.player.qiCircuit.lanes.xung[2].nodeId, 'amp_flow');
  assert.equal(hasConfiguredQiCircuit(state), true);
  assert.equal(computeQiCircuitBonuses(state).expBonusPct, 4);
  executeQiCircuitCommand(state, 'qi_circuit:remove:xung:2');
  assert.equal(hasConfiguredQiCircuit(state), false);
  assert.throws(() => executeQiCircuitCommand(state, 'qi_circuit:remove:xung:2'), SimError);
  assert.throws(() => executeQiCircuitCommand(state, 'qi_circuit:place:xung:0:ghost'), SimError);
  assert.throws(() => executeQiCircuitCommand(state, 'qi_circuit:place:xung::amp_flow'), SimError);
  assert.throws(() => executeQiCircuitCommand(state, 'qi_circuit:dance'), SimError);
  assert.throws(() => executeQiCircuitCommand(state, 'qi_circuit:keystone:nope'), SimError);
  assert.equal(state.rngState, 12345, 'rngState untouched');
});

test('inflictMeridianScar is deterministic and heal_scar costs qi and relieves heart demon', () => {
  const lanes = { nham: ['conv_fire', 'amp_pierce'], doc: ['amp_surge'] };
  const a = bareState({ lanes, spiritQi: 20, heartDemon: 5 });
  const b = bareState({ lanes, spiritQi: 20, heartDemon: 5 });
  const scarA = inflictMeridianScar(a, { reason: 'breakthrough_fail', source: 'realm_1' });
  const scarB = inflictMeridianScar(b, { reason: 'breakthrough_fail', source: 'realm_1' });
  assert.deepEqual(scarA, scarB);
  assert.ok(scarA.nodeId);
  const slot = a.player.qiCircuit.lanes[scarA.lane][scarA.slotIndex];
  assert.equal(slot.scarred, true);
  assert.equal(slot.scarSource, 'breakthrough_fail');
  assert.equal(a.player.qiCircuit.scarsCount, 1);
  assert.equal(a.rngState, 12345);
  assert.equal(evaluateQiCircuit(a).scarredCount, 1);
  assert.equal(buildQiCircuitView(a).canHealScar, true);

  // Keeps scarring distinct slots until none remain.
  inflictMeridianScar(a);
  inflictMeridianScar(a);
  assert.equal(evaluateQiCircuit(a).scarredCount, 3);
  assert.equal(inflictMeridianScar(a), null);
  assert.equal(a.player.qiCircuit.scarsCount, 3);

  const preview = previewQiCircuitCommand(b, `qi_circuit:heal_scar:${scarB.lane}:${scarB.slotIndex}`);
  assert.ok(preview.includes('15 linh khí'));
  const res = executeQiCircuitCommand(b, `qi_circuit:heal_scar:${scarB.lane}:${scarB.slotIndex}`);
  assert.equal(res.ok, true);
  assert.equal(b.cultivation.spiritQi, 5);
  assert.equal(b.cultivation.heartDemon, 3);
  assert.equal(b.player.qiCircuit.lanes[scarB.lane][scarB.slotIndex].scarred, false);
  assert.equal(evaluateQiCircuit(b).scarredCount, 0);
  assert.throws(() => executeQiCircuitCommand(b, `qi_circuit:heal_scar:${scarB.lane}:${scarB.slotIndex}`), SimError);

  const poor = bareState({ lanes, spiritQi: 10 });
  const s = inflictMeridianScar(poor);
  assert.throws(() => executeQiCircuitCommand(poor, `heal_scar:${s.lane}:${s.slotIndex}`), SimError);
  assert.equal(poor.cultivation.spiritQi, 10);
});

test('module stays dependency-free and never touches rngState', async () => {
  const src = await readFile(new URL('../src/modules/qi-circuit.js', import.meta.url), 'utf8');
  const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  assert.ok(imports.every((p) => p.startsWith('.')), imports.join(','));
  assert.ok(!/rngState/.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')));
});
