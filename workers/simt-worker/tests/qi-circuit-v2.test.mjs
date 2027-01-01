import test from 'node:test';
import assert from 'node:assert/strict';
import { SimEngine } from '../src/modules/engine.js';
import { COLOR_TO_ELEMENT } from '../src/core/elements.js';
import { fromDayIndex, getSolarTerm, getSolarTermElement } from '../src/core/clock.js';
import { CITIES, LEY_LINES, WORLD_CANVAS, getCelestialPhenomenon } from '../src/core/world-data.js';
import { peekSpiritVein } from '../src/modules/spirit-vein.js';
import {
  GRAND_CYCLE_MULT,
  RESONANCE_MULT_CAP,
  TEMPER_COMBAT_PER_LEVEL,
  buildQiCircuitView,
  clearMeridianScar,
  computeQiCircuitBonuses,
  evaluateQiCircuit,
  executeQiCircuitCommand,
  hasConfiguredQiCircuit,
  imprintQiLane,
  snapshotQiLane,
} from '../src/modules/qi-circuit.js';

const ALL_ZERO = { combatBonus: 0, expBonusPct: 0, breakthroughPct: 0, maxQiBonus: 0, effectMultBonus: 0 };
const BONUS_KEYS = Object.keys(ALL_ZERO);
const FULL = ['amp_surge', 'amp_surge', 'amp_surge'];

/** Minimal save. Slots accept a node id or a partial slot object. No `clock` unless `dayIndex` is given. */
function circuitState({ lanes = null, origin = 'void', dayIndex, keystone = 'none' } = {}) {
  const state = { player: { name: 'Thử' }, cultivation: { spiritQi: 30, heartDemon: 0 }, rngState: 12345 };
  if (dayIndex !== undefined) state.clock = { dayIndex };
  if (lanes) {
    const toSlots = (arr = []) => Array.from({ length: 3 }, (_, i) => {
      const v = arr[i];
      if (!v) return null;
      return typeof v === 'string' ? { nodeId: v, scarred: false } : { scarred: false, ...v };
    });
    state.player.qiCircuit = {
      originElement: origin,
      keystone,
      focusLane: 'nham',
      scarsCount: 0,
      lanes: { nham: toSlots(lanes.nham), doc: toSlots(lanes.doc), xung: toSlots(lanes.xung) },
    };
  }
  return state;
}

const celestialElementOf = (d) => COLOR_TO_ELEMENT[getCelestialPhenomenon(d).element];

function findDay(pred) {
  for (let d = 0; d < 3600; d += 1) {
    const s = getSolarTermElement(d);
    const c = celestialElementOf(d);
    if (pred(s, c)) return { d, s, c };
  }
  return null;
}

function leyElementsOfCity(cityId) {
  const city = CITIES.find((c) => c.id === cityId);
  const x = city.x + WORLD_CANVAS.offsetX;
  const y = city.y + WORLD_CANVAS.offsetY;
  return new Set(
    LEY_LINES.filter((l) => l.points.some((p) => p.x === x && p.y === y)).map((l) => COLOR_TO_ELEMENT[l.element]).filter(Boolean)
  );
}

test('peekSpiritVein is read-only and inert without a vein or abode record', () => {
  const bare = {};
  assert.equal(peekSpiritVein(bare).abodeBonusPct, 0);
  assert.deepEqual(bare, {}, 'no worldSim is created');

  const abodeOnly = { abode: { founded: true, cityId: 3 } };
  assert.equal(peekSpiritVein(abodeOnly).abodeBonusPct, 0);

  const veinOnly = { worldSim: { playerBank: { founded: true, capital: 20_000, branches: [1, 2] } } };
  assert.equal(peekSpiritVein(veinOnly).abodeBonusPct, 0);

  const full = { abode: { founded: true, cityId: 3 }, worldSim: { playerBank: { founded: true, capital: 20_000, branches: [1, 2] } } };
  const snap = JSON.stringify(full);
  const vein = peekSpiritVein(full);
  assert.equal(vein.abodeBonusPct, 30, 'Thượng phẩm = grade 3 × 10%');
  assert.equal(vein.founded, true);
  assert.notEqual(vein.flagCityIds, full.worldSim.playerBank.branches, 'flag list is a copy');
  vein.flagCityIds.push(99);
  assert.equal(JSON.stringify(full), snap);

  const unfounded = { abode: {}, worldSim: { playerBank: { founded: false, capital: 90_000, branches: [] } } };
  assert.equal(peekSpiritVein(unfounded).abodeBonusPct, 0);
});

test('getSolarTermElement: seasons map to wood/fire/metal/water, Tứ Quý pivots to earth', () => {
  const at = (month, day) => getSolarTermElement({ year: 200, month, day });
  assert.equal(at(2, 1), 'wood'); // Lập Xuân
  assert.equal(at(4, 1), 'wood'); // Thanh Minh
  assert.equal(at(4, 16), 'earth'); // Cốc Vũ
  assert.equal(at(5, 1), 'fire'); // Lập Hạ
  assert.equal(at(7, 16), 'earth'); // Đại Thử
  assert.equal(at(8, 1), 'metal'); // Lập Thu
  assert.equal(at(10, 16), 'earth'); // Sương Giáng
  assert.equal(at(11, 1), 'water'); // Lập Đông
  assert.equal(at(1, 1), 'water'); // Tiểu Hàn
  assert.equal(at(1, 16), 'earth'); // Đại Hàn
  for (const [date, term] of [[{ year: 200, month: 4, day: 16 }, 'Cốc Vũ'], [{ year: 200, month: 7, day: 16 }, 'Đại Thử'],
    [{ year: 200, month: 10, day: 16 }, 'Sương Giáng'], [{ year: 200, month: 1, day: 16 }, 'Đại Hàn']]) {
    assert.equal(getSolarTerm(date), term);
    assert.equal(getSolarTermElement(date), 'earth', term);
  }

  // A full 360-day year: five elements, earth rules exactly four 15-day terms; dayIndex agrees with the date form.
  const counts = {};
  for (let d = 1000; d < 1360; d += 1) {
    const el = getSolarTermElement(d);
    assert.equal(el, getSolarTermElement(fromDayIndex(d)));
    counts[el] = (counts[el] ?? 0) + 1;
  }
  assert.deepEqual(Object.keys(counts).sort(), ['earth', 'fire', 'metal', 'water', 'wood']);
  assert.equal(counts.earth, 60);
  for (const el of ['wood', 'fire', 'metal', 'water']) assert.equal(counts[el], 75, el);
});

test('Tý Ngọ Lưu Chú boosts only positive lane bonuses, solar +25% / celestial +50%, capped at ×2', () => {
  const hit = findDay((s, c) => s && c && s !== c);
  assert.ok(hit, 'a day with distinct solar / celestial elements exists');
  const lanes = { nham: [`conv_${hit.s}`, 'amp_surge'], doc: [`conv_${hit.c}`, 'amp_surge'], xung: ['amp_surge'] };
  const base = evaluateQiCircuit(circuitState({ lanes }));
  assert.deepEqual(base.resonance.activeLaneKeys, [], 'no clock, no resonance');
  const state = circuitState({ lanes, dayIndex: hit.d });
  const snap = JSON.stringify(state);
  const ev = evaluateQiCircuit(state);
  assert.equal(JSON.stringify(state), snap, 'evaluation never mutates the save');

  assert.equal(ev.resonance.solarTermElement, hit.s);
  assert.equal(ev.resonance.celestialElement, hit.c);
  assert.equal(ev.resonance.solarTermNameVi, getSolarTerm(fromDayIndex(hit.d)));
  assert.equal(ev.resonance.celestialNameVi, getCelestialPhenomenon(hit.d).nameVi);
  assert.deepEqual(ev.resonance.activeLaneKeys, ['nham', 'doc']);
  assert.ok(ev.resonance.summaryVi.includes('Tý Ngọ Lưu Chú'));

  const expectLane = (i, mult) => {
    for (const k of BONUS_KEYS) {
      const b = base.lanes[i][k];
      const want = b > 0 ? (k === 'effectMultBonus' ? Math.round(b * mult * 100) / 100 : Math.round(b * mult)) : b;
      assert.equal(ev.lanes[i][k], want, `lane ${i} ${k}`);
    }
  };
  expectLane(0, 1.25);
  expectLane(1, 1.5);
  expectLane(2, 1);
  assert.equal(ev.skillOverrides[0].powerBonus, ev.lanes[0].combatBonus);
  assert.ok(ev.lanes.every((l) => l.resonanceMult <= RESONANCE_MULT_CAP));

  // Both sources on one lane stack to ×1.75, never above the ×2 cap.
  const both = findDay((s, c) => s && s === c);
  assert.ok(both, 'a day where solar and celestial agree exists');
  const bothLanes = { nham: [`conv_${both.s}`, 'amp_surge'] };
  const b0 = evaluateQiCircuit(circuitState({ lanes: bothLanes }));
  const b1 = evaluateQiCircuit(circuitState({ lanes: bothLanes, dayIndex: both.d }));
  assert.equal(b1.lanes[0].resonanceMult, 1.75);
  assert.equal(b1.lanes[0].combatBonus, Math.round(b0.lanes[0].combatBonus * 1.75));
  assert.ok(b1.lanes[0].combatBonus <= b0.lanes[0].combatBonus * RESONANCE_MULT_CAP);

  // A clashing convert nets 0 combat: the zero total stays 0 while its positive exp is boosted.
  const woodDay = findDay((s, c) => s === 'wood' && c !== 'wood');
  assert.ok(woodDay);
  const clashLanes = { nham: ['conv_wood'] };
  const c0 = evaluateQiCircuit(circuitState({ lanes: clashLanes, origin: 'earth' }));
  const c1 = evaluateQiCircuit(circuitState({ lanes: clashLanes, origin: 'earth', dayIndex: woodDay.d }));
  assert.equal(c0.clashCount, 1);
  assert.equal(c0.lanes[0].combatBonus, 0);
  assert.equal(c1.lanes[0].combatBonus, 0);
  assert.equal(c1.lanes[0].expBonusPct, Math.round(c0.lanes[0].expBonusPct * 1.25));
});

test('Đại Chu Thiên: spirit-vein abode or origin ley line city scales Tiểu Chu Thiên exp/breakthrough ×1.5', () => {
  const lanes = { nham: FULL, doc: FULL, xung: FULL };
  const plain = evaluateQiCircuit(circuitState({ lanes }));
  assert.equal(plain.smallCycleActive, true);
  assert.equal(plain.resonance.grandCycleActive, false);
  assert.equal(plain.bonuses.expBonusPct, 6);

  const atAbode = circuitState({ lanes });
  atAbode.player.currentCityId = 7;
  atAbode.abode = { founded: true, cityId: 7 };
  atAbode.worldSim = { playerBank: { founded: true, capital: 0, branches: [] } };
  const snap = JSON.stringify(atAbode);
  const grand = evaluateQiCircuit(atAbode);
  assert.equal(JSON.stringify(atAbode), snap);
  assert.equal(grand.resonance.grandCycleActive, true);
  assert.equal(grand.resonance.grandCycleSource, 'abode');
  assert.equal(grand.bonuses.expBonusPct, 6 * GRAND_CYCLE_MULT);
  assert.equal(grand.bonuses.breakthroughPct, Math.round(3 * GRAND_CYCLE_MULT));
  assert.equal(grand.bonuses.combatBonus, plain.bonuses.combatBonus, 'combat stays balanced');
  assert.equal(computeQiCircuitBonuses(atAbode).expBonusPct, 9);

  const noVein = structuredClone(atAbode);
  noVein.worldSim.playerBank.founded = false;
  assert.equal(evaluateQiCircuit(noVein).resonance.grandCycleActive, false);
  const away = structuredClone(atAbode);
  away.player.currentCityId = 8;
  assert.equal(evaluateQiCircuit(away).resonance.grandCycleActive, false);

  // City 10 sits on Bắc Minh Địa Trục (jade → wood).
  const leyEls = leyElementsOfCity(10);
  assert.ok(leyEls.has('wood'));
  const onLey = circuitState({ lanes, origin: 'wood' });
  onLey.player.currentCityId = 10;
  const ley = evaluateQiCircuit(onLey);
  assert.equal(ley.resonance.grandCycleActive, true);
  assert.equal(ley.resonance.grandCycleSource, 'ley_line');
  assert.equal(ley.bonuses.expBonusPct, 9);

  const offElement = ['metal', 'wood', 'water', 'fire', 'earth'].find((el) => !leyEls.has(el));
  const mismatch = circuitState({ lanes, origin: offElement });
  mismatch.player.currentCityId = 10;
  assert.equal(evaluateQiCircuit(mismatch).resonance.grandCycleActive, false);

  const partial = circuitState({ lanes: { nham: FULL, doc: FULL, xung: ['amp_surge'] }, origin: 'wood' });
  partial.player.currentCityId = 10;
  assert.equal(evaluateQiCircuit(partial).resonance.grandCycleActive, false, 'requires Tiểu Chu Thiên');
});

test('slot temper adds +3 lane combat per level, clamped to 0..2, and survives layout commands', () => {
  const at = (temper) => evaluateQiCircuit(circuitState({ lanes: { nham: [{ nodeId: 'amp_surge', temper }] } }));
  assert.equal(at(0).lanes[0].combatBonus, 6);
  assert.equal(at(1).lanes[0].combatBonus, 6 + TEMPER_COMBAT_PER_LEVEL);
  assert.equal(at(2).lanes[0].combatBonus, 6 + 2 * TEMPER_COMBAT_PER_LEVEL);
  assert.equal(at(7).lanes[0].combatBonus, 12, 'clamped to 2');
  assert.equal(at(-1).lanes[0].combatBonus, 6);
  assert.equal(at(2).lanes[0].slots[0].temper, 2);

  const empty = evaluateQiCircuit(circuitState({ lanes: { nham: [{ nodeId: null, temper: 2 }, 'amp_surge'] } }));
  assert.equal(empty.lanes[0].combatBonus, 6, 'temper on an empty slot does nothing');

  const state = circuitState({ lanes: { nham: [{ nodeId: 'amp_surge', temper: 2 }] } });
  executeQiCircuitCommand(state, 'qi_circuit:place:nham:1:amp_flow');
  assert.equal(state.player.qiCircuit.lanes.nham[0].temper, 2);
  assert.equal(state.player.qiCircuit.lanes.nham[1].temper, 0);
});

test('clearMeridianScar heals the first scar in lane order and no-ops safely', () => {
  const unconf = circuitState();
  assert.equal(clearMeridianScar(unconf), null);
  assert.equal(unconf.player.qiCircuit, undefined);

  const clean = circuitState({ lanes: { nham: ['amp_surge'] } });
  const cleanSnap = JSON.stringify(clean);
  assert.equal(clearMeridianScar(clean), null);
  assert.equal(JSON.stringify(clean), cleanSnap);

  const state = circuitState({
    lanes: {
      nham: ['amp_surge'],
      doc: ['conv_fire', { nodeId: 'amp_pierce', scarred: true, scarSource: 'breakthrough_fail' }],
      xung: [{ nodeId: 'amp_flow', scarred: true, scarSource: 'breakthrough_fail' }],
    },
  });
  state.player.qiCircuit.scarsCount = 2;
  assert.deepEqual(clearMeridianScar(state), { lane: 'doc', slotIndex: 1, nodeId: 'amp_pierce' });
  assert.equal(state.player.qiCircuit.lanes.doc[1].scarred, false);
  assert.equal(state.player.qiCircuit.lanes.doc[1].scarSource, '');
  assert.deepEqual(clearMeridianScar(state), { lane: 'xung', slotIndex: 0, nodeId: 'amp_flow' });
  assert.equal(clearMeridianScar(state), null);
  assert.equal(evaluateQiCircuit(state).scarredCount, 0);
  assert.equal(state.player.qiCircuit.scarsCount, 2, 'lifetime tally unchanged');
  assert.equal(state.rngState, 12345);
});

test('snapshotQiLane returns a detached clean copy; imprintQiLane restores it into any lane', () => {
  const src = circuitState({
    lanes: { nham: [{ nodeId: 'conv_fire', scarred: true, scarSource: 'x', temper: 2 }, null, 'amp_surge'] },
    origin: 'earth',
  });
  const srcSnap = JSON.stringify(src);
  const shot = snapshotQiLane(src);
  assert.deepEqual(shot, {
    laneKey: 'nham',
    originElement: 'earth',
    slots: [
      { nodeId: 'conv_fire', scarred: false, temper: 0 },
      { nodeId: null, scarred: false, temper: 0 },
      { nodeId: 'amp_surge', scarred: false, temper: 0 },
    ],
  });
  shot.slots[0].nodeId = 'amp_flow';
  assert.equal(JSON.stringify(src), srcSnap, 'snapshot is read-only and detached');
  assert.equal(snapshotQiLane(src, 'doc'), null, 'empty lane');
  assert.equal(snapshotQiLane(src, 'bogus'), null);
  assert.equal(snapshotQiLane(circuitState()), null, 'unconfigured');

  const fresh = snapshotQiLane(src, 'nham');
  const dst = circuitState({ origin: 'earth' });
  dst.player.element = 'earth';
  assert.equal(imprintQiLane(dst, 'xung', fresh), true);
  assert.equal(hasConfiguredQiCircuit(dst), true);
  assert.deepEqual(
    dst.player.qiCircuit.lanes.xung.map((s) => [s.nodeId, s.scarred, s.temper]),
    [['conv_fire', false, 0], [null, false, 0], ['amp_surge', false, 0]]
  );
  const srcLane = evaluateQiCircuit(circuitState({ lanes: { nham: ['conv_fire', null, 'amp_surge'] }, origin: 'earth' })).lanes[0];
  const dstLane = evaluateQiCircuit(dst).lanes[2];
  assert.equal(dstLane.outputElement, srcLane.outputElement);
  assert.equal(dstLane.combatBonus, srcLane.combatBonus);

  const untouched = circuitState();
  assert.equal(imprintQiLane(untouched, 'nham', { slots: [{ nodeId: 'ghost' }] }), false);
  assert.equal(imprintQiLane(untouched, 'nham', null), false);
  assert.equal(imprintQiLane(untouched, 'nham', { slots: [] }), false);
  assert.equal(imprintQiLane(untouched, 'bogus', fresh), false);
  assert.equal(untouched.player.qiCircuit, undefined, 'invalid imprints never create a circuit');
});

test('unconfigured save: zero bonuses, no grand cycle, V2 helpers never mutate', () => {
  const e = SimEngine.createNew({ campaignId: 'qi_v2_unconf', name: 'Mục Trần', scenarioCode: '184', seed: 5151 });
  const state = e.state ?? e.getState?.() ?? e;
  const snapshot = JSON.stringify(state);

  const ev = evaluateQiCircuit(state);
  assert.equal(ev.configured, false);
  assert.deepEqual(ev.bonuses, ALL_ZERO);
  assert.equal(ev.resonance.grandCycleActive, false);
  assert.deepEqual(ev.resonance.activeLaneKeys, []);
  assert.equal(typeof ev.resonance.summaryVi, 'string');
  for (const lane of ev.lanes) for (const k of BONUS_KEYS) assert.equal(lane[k], 0, `${lane.key}.${k}`);
  const compact = computeQiCircuitBonuses(state);
  for (const k of BONUS_KEYS) assert.equal(compact[k], 0, k);

  assert.equal(buildQiCircuitView(state).evaluation.resonance.grandCycleActive, false);
  assert.equal(snapshotQiLane(state), null);
  assert.equal(clearMeridianScar(state), null);
  assert.equal(imprintQiLane(state, 'nham', { slots: [] }), false);
  peekSpiritVein(state);

  assert.equal(JSON.stringify(state), snapshot, 'V2 readers must not mutate an unconfigured save');
  assert.equal(state.player.qiCircuit, undefined);
});
