/**
 * Chu Thiên Khí Đồ (Qi Circuit) — Slice 1 core engine.
 * - Three meridian lanes (Nhâm / Đốc / Xung) feed skill slots 0 / 1 / 2; each lane has 3 ordered acupoint slots.
 * - Qi enters every lane at the origin element and flows slot by slot: convert nodes change the element,
 *   amplify nodes scale what already ran (order-sensitive), the harmony node rewards a generating flow.
 * - Tiểu Chu Thiên: all 9 slots filled with no scars grants a flat bonus.
 * - Keystones: `converge_one` (focus one lane) and `reverse_cycle` (clashes pay off, gated by heartDemon).
 * - Meridian scars (from failed breakthroughs) halve a slot and block Tiểu Chu Thiên until healed.
 * - V2: slot temper (+3 combat per level), Tý Ngọ Lưu Chú (solar term / celestial resonance scales positive
 *   lane bonuses, capped ×2), Đại Chu Thiên (Tiểu Chu Thiên anchored at a spirit-vein abode or an
 *   origin-element ley line city: exp & breakthrough part ×1.5), and lane scar-clear / snapshot / imprint APIs.
 * All readers are pure: an unconfigured save yields zero bonuses and null overrides and is never mutated.
 * Deterministic (hash32); never touches rngState. Pure ES2022 (Web runtime).
 */
import { SimError, ensureCultivationState } from '../core/state.js';
import { COLOR_TO_ELEMENT, elementLabel, elementRelation, normalizeElement, toLegacyElement } from '../core/elements.js';
import { fromDayIndex, getSolarTerm, getSolarTermElement } from '../core/clock.js';
import { LEY_LINES, WORLD_CANVAS, findCity, getCelestialPhenomenon } from '../core/world-data.js';
import { hash32 } from './skills/catalog.js';
import { peekSpiritVein } from './spirit-vein.js';
import { inflictDaoWound } from './soul-puppets-wounds.js';

export const SLOTS_PER_LANE = 3;
/** Slot tempering (V2): each level adds a flat lane combat bonus. */
export const MAX_SLOT_TEMPER = 2;
export const TEMPER_COMBAT_PER_LEVEL = 3;
/** Tý Ngọ Lưu Chú: lane positive-bonus multiplier steps and cap. */
export const RESONANCE_SOLAR_TERM_STEP = 0.25;
export const RESONANCE_CELESTIAL_STEP = 0.5;
export const RESONANCE_MULT_CAP = 2;
/** Đại Chu Thiên: multiplier on the Tiểu Chu Thiên cultivation-exp and breakthrough bonus (combat unchanged). */
export const GRAND_CYCLE_MULT = 1.5;
export const HEAL_SCAR_QI_COST = 15;
export const HEAL_SCAR_HEART_DEMON_RELIEF = 2;
/** Dan-tian sits at the center palace (Thổ) when no origin element is configured. */
export const DEFAULT_ORIGIN_ELEMENT = 'earth';

export const QI_LANES = Object.freeze([
  Object.freeze({ key: 'nham', skillSlot: 0, nameVi: 'Nhâm Mạch', roleVi: 'Âm nhu · thủ hộ', identityVi: 'Biển âm mạch, dưỡng khí hộ thân cho chiêu thứ nhất.' }),
  Object.freeze({ key: 'doc', skillSlot: 1, nameVi: 'Đốc Mạch', roleVi: 'Dương cương · công phạt', identityVi: 'Biển dương mạch, dồn lực công phá cho chiêu thứ hai.' }),
  Object.freeze({ key: 'xung', skillSlot: 2, nameVi: 'Xung Mạch', roleVi: 'Bộc phát · tuyệt kỹ', identityVi: 'Biển thập nhị kinh, bùng nổ cho chiêu thứ ba.' }),
]);

const LANE_BY_KEY = new Map(QI_LANES.map((l) => [l.key, l]));
const LANE_KEYS = QI_LANES.map((l) => l.key);

/** 11 acupoint nodes: 6 convert, 4 amplify, 1 harmony. Special-cased nodes carry an empty `bonuses`. */
export const ACUPOINT_CATALOG = Object.freeze([
  { id: 'conv_metal', kind: 'convert', element: 'metal', nameVi: 'Huyệt Canh Kim', summaryVi: 'Chuyển khí sang Kim · +4 Lực', bonuses: { combatBonus: 4 } },
  { id: 'conv_wood', kind: 'convert', element: 'wood', nameVi: 'Huyệt Giáp Mộc', summaryVi: 'Chuyển khí sang Mộc · +2 Lực, +3% Tu vi', bonuses: { combatBonus: 2, expBonusPct: 3 } },
  { id: 'conv_water', kind: 'convert', element: 'water', nameVi: 'Huyệt Nhâm Thủy', summaryVi: 'Chuyển khí sang Thủy · +2 Lực, +8 Linh khí', bonuses: { combatBonus: 2, maxQiBonus: 8 } },
  { id: 'conv_fire', kind: 'convert', element: 'fire', nameVi: 'Huyệt Bính Hỏa', summaryVi: 'Chuyển khí sang Hỏa · +3 Lực', bonuses: { combatBonus: 3 } },
  { id: 'conv_earth', kind: 'convert', element: 'earth', nameVi: 'Huyệt Mậu Thổ', summaryVi: 'Chuyển khí sang Thổ · +2 Lực, +2% Đột phá', bonuses: { combatBonus: 2, breakthroughPct: 2 } },
  { id: 'conv_thunder', kind: 'convert', element: 'thunder', nameVi: 'Huyệt Chấn Lôi', summaryVi: 'Chuyển khí sang Lôi · +5 Lực', bonuses: { combatBonus: 5 } },
  { id: 'amp_pierce', kind: 'amplify', element: null, nameVi: 'Huyệt Xuyên Vân', summaryVi: 'Sau một huyệt chuyển hệ: +10 Lực, +8% hiệu ứng; đứng trước: +2 Lực', bonuses: {} },
  { id: 'amp_surge', kind: 'amplify', element: null, nameVi: 'Huyệt Bôn Lôi', summaryVi: '+6 Lực', bonuses: { combatBonus: 6 } },
  { id: 'amp_flow', kind: 'amplify', element: null, nameVi: 'Huyệt Trường Lưu', summaryVi: '+4% Tu vi', bonuses: { expBonusPct: 4 } },
  { id: 'amp_reservoir', kind: 'amplify', element: null, nameVi: 'Huyệt Khí Hải', summaryVi: '+12 Linh khí tối đa', bonuses: { maxQiBonus: 12 } },
  { id: 'harm_cycle', kind: 'harmony', element: null, nameVi: 'Huyệt Tuần Hoàn', summaryVi: 'Hệ hiện tại được hệ gốc tương sinh: +5 Lực, +2% Đột phá; khác: +2 Lực', bonuses: {} },
].map((n) => Object.freeze({ ...n, bonuses: Object.freeze({ ...n.bonuses }) })));

const NODE_BY_ID = new Map(ACUPOINT_CATALOG.map((n) => [n.id, n]));

export const KEYSTONE_DEFS = Object.freeze([
  Object.freeze({ id: 'converge_one', nameVi: 'Vạn Lưu Quy Nhất', summaryVi: 'Dồn 100% Lực & hiệu ứng các mạch vào một mạch trọng tâm; hai mạch còn lại mất chuyển hệ.' }),
  Object.freeze({ id: 'reverse_cycle', nameVi: 'Nghịch Chuyển Chu Thiên', summaryVi: 'Tâm Ma 30..60: mỗi Xung khắc +8 Lực, +6% hiệu ứng. Tâm Ma >60: phản phệ -10 Lực, -8% Đột phá.' }),
]);

const KEYSTONE_BY_ID = new Map(KEYSTONE_DEFS.map((k) => [k.id, k]));

export const V2_HOOK_TEASERS = Object.freeze([
  Object.freeze({ id: 'dao_lane', labelVi: 'Đạo Mạch', hintVi: 'Mạch thứ tư mở khi Trúc Cơ.' }),
  Object.freeze({ id: 'bond_node', labelVi: 'Huyệt Đồng Tu', hintVi: 'Cộng hưởng khí đồ với đạo lữ.' }),
  Object.freeze({ id: 'beast_node', labelVi: 'Huyệt Thú Hồn', hintVi: 'Gửi hồn linh thú vào huyệt.' }),
  Object.freeze({ id: 'artifact_socket', labelVi: 'Khảm Pháp Bảo', hintVi: 'Pháp bảo làm huyệt cố định.' }),
  Object.freeze({ id: 'great_cycle', labelVi: 'Đại Chu Thiên', hintVi: 'Mở rộng thành mười hai kinh mạch.' }),
]);

const SMALL_CYCLE_BONUS = Object.freeze({ combatBonus: 8, expBonusPct: 6, breakthroughPct: 3 });
const CLASH_COMBAT_PENALTY = 2;
const HARMONY_CONVERT_BONUS = 2;
const REVERSE_SWEET = Object.freeze({ combatPerClash: 8, effectMultPerClash: 0.06 });
const REVERSE_BACKLASH = Object.freeze({ combatBonus: -10, breakthroughPct: -8 });

const BONUS_KEYS = Object.freeze(['combatBonus', 'expBonusPct', 'breakthroughPct', 'maxQiBonus', 'effectMultBonus']);

const round2 = (x) => Math.round(x * 100) / 100;
const zeroBonuses = () => ({ combatBonus: 0, expBonusPct: 0, breakthroughPct: 0, maxQiBonus: 0, effectMultBonus: 0 });
const signed = (n, suffix = '') => `${n >= 0 ? '+' : ''}${n}${suffix}`;

export function findAcupoint(nodeId) {
  return NODE_BY_ID.get(String(nodeId ?? '')) ?? null;
}

function findLane(key) {
  return LANE_BY_KEY.get(String(key ?? '')) ?? null;
}

function readTemper(raw) {
  const n = Math.trunc(Number(raw) || 0);
  return Math.max(0, Math.min(MAX_SLOT_TEMPER, n));
}

function readSlot(raw) {
  if (!raw || typeof raw !== 'object') {
    const nodeId = typeof raw === 'string' && NODE_BY_ID.has(raw) ? raw : null;
    return { nodeId, scarred: false, scarSource: '', temper: 0 };
  }
  return {
    nodeId: NODE_BY_ID.has(raw.nodeId) ? raw.nodeId : null,
    scarred: raw.scarred === true,
    scarSource: raw.scarred === true ? String(raw.scarSource ?? '') : '',
    temper: readTemper(raw.temper),
  };
}

/** Normalized deep copy of a raw qiCircuit record (or an empty one). Never mutates `raw`. */
function readConfig(raw, fallbackOrigin = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const lanesSrc = src.lanes && typeof src.lanes === 'object' ? src.lanes : {};
  const lanes = {};
  for (const key of LANE_KEYS) {
    const arr = Array.isArray(lanesSrc[key]) ? lanesSrc[key] : [];
    lanes[key] = Array.from({ length: SLOTS_PER_LANE }, (_, i) => readSlot(arr[i]));
  }
  return {
    originElement: normalizeElement(src.originElement) ?? normalizeElement(fallbackOrigin) ?? DEFAULT_ORIGIN_ELEMENT,
    keystone: KEYSTONE_BY_ID.has(src.keystone) ? src.keystone : 'none',
    focusLane: LANE_BY_KEY.has(src.focusLane) ? src.focusLane : 'nham',
    lanes,
    scarsCount: Math.max(0, Math.trunc(Number(src.scarsCount) || 0)),
  };
}

function configHasFilledSlot(cfg) {
  return LANE_KEYS.some((k) => cfg.lanes[k].some((s) => s.nodeId));
}

function playerOrigin(state) {
  return state?.player?.element ?? null;
}

/** Creates or repairs `state.player.qiCircuit` in place. Only mutating commands call this. */
export function ensureQiCircuit(state) {
  if (!state?.player || typeof state.player !== 'object') throw new SimError('qi_circuit.no_player', 'Không tìm thấy nhân vật.');
  const normalized = readConfig(state.player.qiCircuit, playerOrigin(state));
  if (!state.player.qiCircuit || typeof state.player.qiCircuit !== 'object') {
    state.player.qiCircuit = { version: 1, ...normalized };
  } else {
    Object.assign(state.player.qiCircuit, normalized);
    if (state.player.qiCircuit.version === undefined) state.player.qiCircuit.version = 1;
  }
  return state.player.qiCircuit;
}

export function hasConfiguredQiCircuit(state) {
  const raw = state?.player?.qiCircuit;
  if (!raw || typeof raw !== 'object') return false;
  return configHasFilledSlot(readConfig(raw));
}

function heartDemonBandOf(value) {
  if (value < 30) return 'calm';
  if (value <= 60) return 'sweet_spot';
  return 'backlash';
}

function nodeEffect(node, ctx) {
  const eff = zeroBonuses();
  let relation = null;
  if (node.kind === 'convert') {
    Object.assign(eff, node.bonuses);
    const forward = elementRelation(ctx.element, node.element);
    const backward = elementRelation(node.element, ctx.element);
    if (forward === 'counter' || backward === 'counter') {
      relation = 'clash';
      eff.combatBonus -= CLASH_COMBAT_PENALTY;
    } else if (forward === 'generate') {
      relation = 'harmony';
      eff.combatBonus += HARMONY_CONVERT_BONUS;
    } else {
      relation = forward;
    }
  } else if (node.id === 'amp_pierce') {
    if (ctx.convertRan) {
      eff.combatBonus = 10;
      eff.effectMultBonus = 0.08;
    } else {
      eff.combatBonus = 2;
    }
  } else if (node.id === 'harm_cycle') {
    if (elementRelation(ctx.origin, ctx.element) === 'generate') {
      relation = 'harmony';
      eff.combatBonus = 5;
      eff.breakthroughPct = 2;
    } else {
      eff.combatBonus = 2;
    }
  } else {
    Object.assign(eff, node.bonuses);
  }
  return { eff, relation };
}

function scaleEffect(eff, factor) {
  if (factor === 1) return eff;
  const out = zeroBonuses();
  for (const k of BONUS_KEYS) out[k] = k === 'effectMultBonus' ? round2(eff[k] * factor) : Math.round(eff[k] * factor);
  return out;
}

function evaluateLane(laneDef, slots, origin) {
  const ctx = { origin, element: origin, convertRan: false };
  const totals = zeroBonuses();
  let clashCount = 0;
  let harmonyCount = 0;
  let scarredCount = 0;
  let filled = 0;
  const slotViews = slots.map((slot, index) => {
    if (slot.scarred) scarredCount += 1;
    const node = findAcupoint(slot.nodeId);
    const elementIn = ctx.element;
    if (!node) {
      return { index, nodeId: null, nameVi: '', kind: null, scarred: slot.scarred, scarSource: slot.scarSource, temper: slot.temper, elementIn, elementOut: elementIn, relation: null, effect: zeroBonuses() };
    }
    filled += 1;
    const { eff, relation } = nodeEffect(node, ctx);
    eff.combatBonus += slot.temper * TEMPER_COMBAT_PER_LEVEL;
    if (relation === 'clash') clashCount += 1;
    if (relation === 'harmony') harmonyCount += 1;
    if (node.kind === 'convert') {
      ctx.element = node.element;
      ctx.convertRan = true;
    }
    const effect = scaleEffect(eff, slot.scarred ? 0.5 : 1);
    for (const k of BONUS_KEYS) totals[k] += effect[k];
    return { index, nodeId: node.id, nameVi: node.nameVi, kind: node.kind, scarred: slot.scarred, scarSource: slot.scarSource, temper: slot.temper, elementIn, elementOut: ctx.element, relation, effect };
  });
  totals.effectMultBonus = round2(totals.effectMultBonus);
  const outputElement = ctx.element;
  return {
    key: laneDef.key,
    nameVi: laneDef.nameVi,
    roleVi: laneDef.roleVi,
    skillSlot: laneDef.skillSlot,
    outputElement,
    outputElementLegacy: toLegacyElement(outputElement),
    outputElementVi: elementLabel(outputElement),
    converted: ctx.convertRan,
    ...totals,
    lockedByKeystone: false,
    slots: slotViews,
    // internal
    _filled: filled,
    _clash: clashCount,
    _harmony: harmonyCount,
    _scarred: scarredCount,
  };
}

// ---------- V2 resonance (read-only) ----------

/**
 * Calendar context for Tý Ngọ Lưu Chú. A save without a numeric `clock.dayIndex` has no calendar,
 * so resonance stays inert (null elements) instead of guessing a day.
 */
function readResonanceContext(state) {
  const rawDay = state?.clock?.dayIndex;
  if (typeof rawDay !== 'number' || !Number.isFinite(rawDay)) {
    return { solarTermNameVi: '', solarTermElement: null, celestialNameVi: '', celestialElement: null };
  }
  const dayIndex = Math.max(0, Math.trunc(rawDay));
  const solarTerm = getSolarTerm(fromDayIndex(dayIndex));
  const celestial = getCelestialPhenomenon(dayIndex);
  return {
    solarTermNameVi: typeof solarTerm === 'string' ? solarTerm : (solarTerm?.nameVi || ''),
    solarTermElement: normalizeElement(getSolarTermElement(dayIndex)),
    celestialNameVi: celestial?.nameVi || '',
    celestialElement: COLOR_TO_ELEMENT[celestial?.color] ?? COLOR_TO_ELEMENT[celestial?.element] ?? normalizeElement(celestial?.element),
  };
}

function laneResonanceMult(outputElement, ctx) {
  let mult = 1;
  if (ctx.solarTermElement && outputElement === ctx.solarTermElement) mult += RESONANCE_SOLAR_TERM_STEP;
  if (ctx.celestialElement && outputElement === ctx.celestialElement) mult += RESONANCE_CELESTIAL_STEP;
  return Math.min(RESONANCE_MULT_CAP, mult);
}

/** Scales only the positive lane totals; penalties are never amplified. Mutates the internal lane record. */
function applyLaneResonance(lane, mult) {
  if (mult <= 1) return;
  for (const k of BONUS_KEYS) {
    if (lane[k] > 0) lane[k] = k === 'effectMultBonus' ? round2(lane[k] * mult) : Math.round(lane[k] * mult);
  }
}

/** Canonical elements of every ley line passing through the city (matched on its map point). */
function leyLineElementsAt(cityId) {
  const out = new Set();
  const city = findCity(cityId);
  if (!city) return out;
  const x = city.x + WORLD_CANVAS.offsetX;
  const y = city.y + WORLD_CANVAS.offsetY;
  for (const line of LEY_LINES) {
    if (!line.points.some((p) => p.x === x && p.y === y)) continue;
    const el = COLOR_TO_ELEMENT[line.element] ?? normalizeElement(line.element);
    if (el) out.add(el);
  }
  return out;
}

/** 'abode' | 'ley_line' | null — the anchor that lets a Tiểu Chu Thiên expand into Đại Chu Thiên. */
function grandCycleAnchor(state, origin) {
  const cityId = state?.player?.currentCityId;
  if (cityId === undefined || cityId === null) return null;
  const abode = state?.abode;
  if (abode && typeof abode === 'object' && abode.founded && Number(abode.cityId) === Number(cityId)
    && peekSpiritVein(state).abodeBonusPct > 0) {
    return 'abode';
  }
  return leyLineElementsAt(cityId).has(origin) ? 'ley_line' : null;
}

function resonanceSummaryVi(ctx, activeLanes, grandCycleActive) {
  const parts = [];
  if (ctx.solarTermNameVi) parts.push(`Tiết ${ctx.solarTermNameVi} (${elementLabel(ctx.solarTermElement)})`);
  if (ctx.celestialNameVi) parts.push(`Thiên tượng ${ctx.celestialNameVi} (${elementLabel(ctx.celestialElement) || elementLabel('void')})`);
  parts.push(activeLanes.length ? `Tý Ngọ Lưu Chú: ${activeLanes.map((l) => l.nameVi).join(', ')} cộng hưởng` : 'Chưa mạch nào cộng hưởng thiên thời');
  if (grandCycleActive) parts.push(`Đại Chu Thiên vận chuyển (Tu vi & Đột phá của Tiểu Chu Thiên ×${GRAND_CYCLE_MULT})`);
  return parts.join(' · ');
}

/**
 * Full read-only evaluation. `overrideConfig` (a raw qiCircuit-shaped object) replaces the saved record,
 * which is how previews score a hypothetical layout. Unconfigured layouts yield zero bonuses and null overrides.
 */
export function evaluateQiCircuit(state, overrideConfig = null) {
  const cfg = readConfig(overrideConfig ?? state?.player?.qiCircuit, playerOrigin(state));
  const configured = configHasFilledSlot(cfg);
  const origin = cfg.originElement;
  const heartDemon = Math.max(0, Number(state?.cultivation?.heartDemon) || 0);

  const lanes = QI_LANES.map((def) => evaluateLane(def, cfg.lanes[def.key], origin));
  let clashCount = 0;
  let harmonyCount = 0;
  let scarredCount = 0;
  let allFilled = true;
  for (const lane of lanes) {
    clashCount += lane._clash;
    harmonyCount += lane._harmony;
    scarredCount += lane._scarred;
    if (lane._filled < SLOTS_PER_LANE) allFilled = false;
  }
  const smallCycleActive = configured && allFilled && scarredCount === 0;

  // Tý Ngọ Lưu Chú: lanes flowing in the solar term / celestial element amplify their positive bonuses.
  const resonanceCtx = readResonanceContext(state);
  const activeLanes = [];
  for (const lane of lanes) {
    const mult = configured && lane._filled > 0 ? laneResonanceMult(lane.outputElement, resonanceCtx) : 1;
    lane.resonanceMult = mult;
    if (mult > 1) {
      applyLaneResonance(lane, mult);
      activeLanes.push(lane);
    }
  }
  const grandCycleSource = smallCycleActive ? grandCycleAnchor(state, origin) : null;
  const grandCycleActive = grandCycleSource !== null;

  const keystone = configured ? cfg.keystone : 'none';
  const focusLane = cfg.focusLane;

  if (keystone === 'converge_one') {
    const sumCombat = lanes.reduce((a, l) => a + l.combatBonus, 0);
    const sumMult = round2(lanes.reduce((a, l) => a + l.effectMultBonus, 0));
    for (const lane of lanes) {
      if (lane.key === focusLane) {
        lane.combatBonus = sumCombat;
        lane.effectMultBonus = sumMult;
      } else {
        lane.combatBonus = 0;
        lane.effectMultBonus = 0;
        lane.lockedByKeystone = true;
      }
    }
  }

  const bonuses = zeroBonuses();
  for (const lane of lanes) for (const k of BONUS_KEYS) bonuses[k] += lane[k];
  if (smallCycleActive) {
    for (const [k, v] of Object.entries(SMALL_CYCLE_BONUS)) {
      const grand = grandCycleActive && (k === 'expBonusPct' || k === 'breakthroughPct');
      bonuses[k] += grand ? Math.round(v * GRAND_CYCLE_MULT) : v;
    }
  }

  let heartDemonBand = null;
  let keystoneEffectVi = '';
  if (keystone === 'reverse_cycle') {
    heartDemonBand = heartDemonBandOf(heartDemon);
    if (heartDemonBand === 'sweet_spot') {
      bonuses.combatBonus += REVERSE_SWEET.combatPerClash * clashCount;
      bonuses.effectMultBonus += REVERSE_SWEET.effectMultPerClash * clashCount;
      keystoneEffectVi = `Nghịch Chuyển: Tâm Ma ${heartDemon} vừa độ, ${clashCount} Xung khắc → ${signed(REVERSE_SWEET.combatPerClash * clashCount)} Lực.`;
    } else if (heartDemonBand === 'backlash') {
      bonuses.combatBonus += REVERSE_BACKLASH.combatBonus;
      bonuses.breakthroughPct += REVERSE_BACKLASH.breakthroughPct;
      keystoneEffectVi = `Nghịch Chuyển phản phệ: Tâm Ma ${heartDemon} > 60 → ${REVERSE_BACKLASH.combatBonus} Lực, ${REVERSE_BACKLASH.breakthroughPct}% Đột phá.`;
    } else {
      keystoneEffectVi = `Nghịch Chuyển tĩnh lặng: Tâm Ma ${heartDemon} < 30, chưa phát động.`;
    }
  } else if (keystone === 'converge_one') {
    const focus = lanes.find((l) => l.key === focusLane);
    keystoneEffectVi = `Vạn Lưu Quy Nhất: dồn ${signed(focus.combatBonus)} Lực vào ${focus.nameVi}; hai mạch còn lại khóa chuyển hệ.`;
  }
  bonuses.effectMultBonus = round2(bonuses.effectMultBonus);

  const skillOverrides = lanes.map((lane) => {
    if (!configured || lane.lockedByKeystone || lane._filled === 0) return null;
    return {
      laneKey: lane.key,
      laneNameVi: lane.nameVi,
      elementLegacy: lane.outputElementLegacy,
      elementVi: lane.outputElementVi,
      powerBonus: lane.combatBonus,
      effectMultBonus: lane.effectMultBonus,
      transformed: lane.converted,
      noteVi: lane.converted
        ? `${lane.nameVi} chuyển chiêu sang hệ ${lane.outputElementVi} (${signed(lane.combatBonus)} Lực).`
        : `${lane.nameVi} cường hóa chiêu (${signed(lane.combatBonus)} Lực).`,
    };
  });

  const publicLanes = lanes.map(({ _filled, _clash, _harmony, _scarred, ...rest }) => rest);
  if (!configured) {
    for (const lane of publicLanes) for (const k of BONUS_KEYS) lane[k] = 0;
  }

  return {
    configured,
    originElement: origin,
    originElementVi: elementLabel(origin),
    keystone,
    focusLane,
    heartDemon,
    heartDemonBand,
    smallCycleActive,
    clashCount,
    harmonyCount,
    scarredCount,
    lanes: publicLanes,
    skillOverrides,
    bonuses: configured ? bonuses : zeroBonuses(),
    keystoneEffectVi,
    resonance: {
      grandCycleActive,
      grandCycleSource,
      solarTermNameVi: resonanceCtx.solarTermNameVi,
      solarTermElement: resonanceCtx.solarTermElement || 'void',
      celestialNameVi: resonanceCtx.celestialNameVi,
      celestialElement: resonanceCtx.celestialElement || 'void',
      activeLaneKeys: activeLanes.map((l) => l.key),
      summaryVi: resonanceSummaryVi(resonanceCtx, activeLanes, grandCycleActive),
    },
  };
}

export function computeQiCircuitBonuses(state) {
  const ev = evaluateQiCircuit(state);
  return {
    configured: ev.configured,
    ...ev.bonuses,
    smallCycleActive: ev.smallCycleActive,
    clashCount: ev.clashCount,
    harmonyCount: ev.harmonyCount,
    scarredCount: ev.scarredCount,
  };
}

export function getQiCircuitSkillOverride(state, slotIndex) {
  if (!hasConfiguredQiCircuit(state)) return null;
  const idx = Math.trunc(Number(slotIndex));
  if (!Number.isInteger(idx) || idx < 0 || idx >= QI_LANES.length) return null;
  return evaluateQiCircuit(state).skillOverrides[idx] ?? null;
}

// ---------- config actions (pure on a normalized copy) ----------

function parseSlotIndex(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    throw new SimError('qi_circuit.slot', 'Thiếu vị trí huyệt.');
  }
  const idx = Number(raw);
  if (!Number.isInteger(idx) || idx < 0 || idx >= SLOTS_PER_LANE) {
    throw new SimError('qi_circuit.slot', `Vị trí huyệt phải từ 0 đến ${SLOTS_PER_LANE - 1}.`);
  }
  return idx;
}

function requireLane(key) {
  const lane = findLane(key);
  if (!lane) throw new SimError('qi_circuit.lane', 'Kinh mạch không hợp lệ (nham / doc / xung).');
  return lane;
}

function requireNode(nodeId) {
  const node = findAcupoint(nodeId);
  if (!node) throw new SimError('qi_circuit.node', 'Không tìm thấy huyệt vị này.');
  return node;
}

function parseCommandParts(commandId) {
  const parts = String(commandId ?? '').split(':');
  if (parts[0] === 'qi_circuit') parts.shift();
  return parts;
}

/** Applies a layout action to `cfg` (normalized copy). Returns { messageVi, laneKey }. Throws SimError. */
function applyConfigAction(cfg, parts) {
  const [action, a1, a2, a3] = parts;
  if (action === 'place') {
    const lane = requireLane(a1);
    const idx = parseSlotIndex(a2);
    const node = requireNode(a3);
    const slot = cfg.lanes[lane.key][idx];
    if (slot.nodeId === node.id) throw new SimError('qi_circuit.same_node', `${node.nameVi} đã nằm ở ${lane.nameVi} #${idx + 1}.`);
    for (const otherLane of QI_LANES) {
      for (let otherIdx = 0; otherIdx < SLOTS_PER_LANE; otherIdx += 1) {
        if (otherLane.key === lane.key && otherIdx === idx) continue;
        if (cfg.lanes[otherLane.key][otherIdx].nodeId === node.id) {
          throw new SimError('qi_circuit.duplicate_node', `${node.nameVi} đã được khai tại ${otherLane.nameVi} #${otherIdx + 1}; mỗi huyệt vị chỉ đặt một ô.`);
        }
      }
    }
    const prev = findAcupoint(slot.nodeId);
    slot.nodeId = node.id;
    return { laneKey: lane.key, messageVi: `Khai ${node.nameVi} tại ${lane.nameVi} #${idx + 1}${prev ? ` (thay ${prev.nameVi})` : ''}.` };
  }
  if (action === 'remove') {
    const lane = requireLane(a1);
    const idx = parseSlotIndex(a2);
    const slot = cfg.lanes[lane.key][idx];
    const prev = findAcupoint(slot.nodeId);
    if (!prev) throw new SimError('qi_circuit.empty_slot', `${lane.nameVi} #${idx + 1} đang trống.`);
    slot.nodeId = null;
    return { laneKey: lane.key, messageVi: `Phong bế ${prev.nameVi} tại ${lane.nameVi} #${idx + 1}.` };
  }
  if (action === 'swap') {
    const lane = requireLane(a1);
    const ia = parseSlotIndex(a2);
    const ib = parseSlotIndex(a3);
    if (ia === ib) throw new SimError('qi_circuit.swap_same', 'Hai vị trí hoán đổi phải khác nhau.');
    const slots = cfg.lanes[lane.key];
    if (!slots[ia].nodeId && !slots[ib].nodeId) throw new SimError('qi_circuit.empty_slot', 'Cả hai vị trí đều trống.');
    // Nodes move; scars stay with the meridian position.
    [slots[ia].nodeId, slots[ib].nodeId] = [slots[ib].nodeId, slots[ia].nodeId];
    return { laneKey: lane.key, messageVi: `Hoán đổi ${lane.nameVi} #${ia + 1} ↔ #${ib + 1}.` };
  }
  if (action === 'keystone') {
    const id = String(a1 ?? '');
    if (id !== 'none' && !KEYSTONE_BY_ID.has(id)) throw new SimError('qi_circuit.keystone', 'Tâm huyệt (keystone) không hợp lệ.');
    let focus = cfg.focusLane;
    if (a2 !== undefined && a2 !== '') focus = requireLane(a2).key;
    if (cfg.keystone === id && (id !== 'converge_one' || cfg.focusLane === focus)) {
      throw new SimError('qi_circuit.keystone_same', 'Tâm huyệt này đang được vận hành.');
    }
    cfg.keystone = id;
    cfg.focusLane = focus;
    if (id === 'none') return { laneKey: null, messageVi: 'Tháo tâm huyệt, khí đồ vận hành bình thường.' };
    const def = KEYSTONE_BY_ID.get(id);
    const focusVi = id === 'converge_one' ? ` (trọng tâm ${LANE_BY_KEY.get(focus).nameVi})` : '';
    return { laneKey: id === 'converge_one' ? focus : null, messageVi: `Kích hoạt tâm huyệt ${def.nameVi}${focusVi}.` };
  }
  if (action === 'origin') {
    const el = normalizeElement(a1);
    if (!el) throw new SimError('qi_circuit.origin', 'Hệ gốc không hợp lệ.');
    if (cfg.originElement === el) throw new SimError('qi_circuit.origin_same', `Hệ gốc đã là ${elementLabel(el)}.`);
    cfg.originElement = el;
    return { laneKey: null, messageVi: `Đặt hệ gốc Đan Điền: ${elementLabel(el)}.` };
  }
  throw new SimError('qi_circuit.command', 'Lệnh Chu Thiên Khí Đồ không hợp lệ.');
}

function diffEvaluations(before, after) {
  return {
    combatBonus: after.bonuses.combatBonus - before.bonuses.combatBonus,
    expBonusPct: after.bonuses.expBonusPct - before.bonuses.expBonusPct,
    breakthroughPct: after.bonuses.breakthroughPct - before.bonuses.breakthroughPct,
    clashCount: after.clashCount - before.clashCount,
    harmonyCount: after.harmonyCount - before.harmonyCount,
  };
}

function laneOutputVi(ev, laneKey) {
  const lane = ev.lanes.find((l) => l.key === laneKey);
  return lane ? lane.outputElementVi : '';
}

function formatDeltaVi(before, after, delta, laneKey) {
  const outVi = laneKey
    ? `${LANE_BY_KEY.get(laneKey).nameVi} ${laneOutputVi(before, laneKey)}→${laneOutputVi(after, laneKey)}`
    : after.lanes.map((l) => l.outputElementVi).join('/');
  return [
    `Δ Lực ${signed(delta.combatBonus)}`,
    `Δ Đột phá ${signed(delta.breakthroughPct, '%')}`,
    `Δ Tu vi ${signed(delta.expBonusPct, '%')}`,
    `Hệ ra ${outVi}`,
    `Xung khắc ${before.clashCount}→${after.clashCount}`,
  ].join(' · ');
}

/** Read-only live delta for placing (or clearing with `nodeId: null`) a node. Throws SimError on bad input. */
export function previewQiCircuitPlacement(state, { lane, slotIndex, nodeId } = {}) {
  const laneDef = requireLane(lane);
  const idx = parseSlotIndex(slotIndex);
  if (nodeId !== null && nodeId !== undefined && nodeId !== '') requireNode(nodeId);
  const cfg = readConfig(state?.player?.qiCircuit, playerOrigin(state));
  cfg.lanes[laneDef.key][idx].nodeId = nodeId ? String(nodeId) : null;
  const before = evaluateQiCircuit(state);
  const after = evaluateQiCircuit(state, cfg);
  const delta = diffEvaluations(before, after);
  return {
    before,
    after,
    delta,
    outputElementBefore: before.lanes.find((l) => l.key === laneDef.key).outputElement,
    outputElementAfter: after.lanes.find((l) => l.key === laneDef.key).outputElement,
    summaryVi: formatDeltaVi(before, after, delta, laneDef.key),
  };
}

function healScarPreconditions(state, cfg, parts) {
  const lane = requireLane(parts[1]);
  const idx = parseSlotIndex(parts[2]);
  const slot = cfg.lanes[lane.key][idx];
  if (!slot.scarred) throw new SimError('qi_circuit.no_scar', `${lane.nameVi} #${idx + 1} không có vết thương kinh mạch.`);
  return { lane, idx, slot };
}

const WILD_FLAME_TEMPER = Object.freeze({ azure_lotus_flame: 55, fallen_heart_flame: 78, bone_chill_flame: 96 });
const FUSED_FLAME_TEMPER = Object.freeze({ lotus_frost_fusion: 82, heart_lotus_fusion: 88, tri_flame_lotus: 94 });

function temperPreconditions(state, cfg, parts) {
  const lane = requireLane(parts[1]);
  const idx = parseSlotIndex(parts[2]);
  const slot = cfg.lanes[lane.key][idx];
  if (!slot.nodeId) throw new SimError('qi_circuit.empty_slot', `${lane.nameVi} #${idx + 1} đang trống.`);
  if (slot.temper >= MAX_SLOT_TEMPER) throw new SimError('qi_circuit.temper_max', `${lane.nameVi} #${idx + 1} đã tôi mạch tối đa.`);
  const ft = state?.player?.flameTrib;
  const flameId = ft?.activeFlameId ?? ft?.activeWildFlame ?? null;
  const isFused = Boolean(flameId && (FUSED_FLAME_TEMPER[flameId] || ft?.fusedFlames?.includes(flameId)));
  const isWild = Boolean(flameId && WILD_FLAME_TEMPER[flameId] && (ft?.ownedWildFlames?.includes(flameId) || ft?.activeFlameId === flameId || ft?.activeWildFlame === flameId));
  if (!isFused && !isWild) throw new SimError('qi_circuit.temper_no_flame', 'Cần vận dụng Dị Hỏa còn hoạt tính để tôi mạch.');
  const cap = isFused ? 2 : 1;
  if (slot.temper >= cap) throw new SimError('qi_circuit.temper_flame_cap', 'Dị Hỏa hiện tại không đủ sức tôi mạch thêm cấp này.');
  const cultivation = state?.cultivation ?? {};
  const rawDaoHeart = Number(cultivation.daoHeart);
  const heartDemon = Math.max(0, Number(cultivation.heartDemon) || 0);
  const effectiveDaoHeart = Number.isFinite(rawDaoHeart)
    ? Math.max(0, rawDaoHeart)
    : Math.round((Number(cultivation.foundation ?? 50) * 0.6) + (Number(state?.player?.attributes?.wil ?? 50) * 0.4));
  const difficulty = isFused ? (FUSED_FLAME_TEMPER[flameId] || 90) : WILD_FLAME_TEMPER[flameId];
  const roll = hash32(`qi_temper|${flameId}|${lane.key}|${idx}|${slot.temper}|${effectiveDaoHeart}|${heartDemon}`) % 15;
  const score = effectiveDaoHeart + Math.floor(Math.max(0, 100 - heartDemon) / 4) + roll;
  return { lane, idx, slot, flameId, score, difficulty, succeeds: score >= difficulty };
}

export function previewQiCircuitCommand(state, commandId) {
  const parts = parseCommandParts(commandId);
  try {
    if (parts[0] === 'heal_scar') {
      const cfg = readConfig(state?.player?.qiCircuit, playerOrigin(state));
      const { lane, idx } = healScarPreconditions(state, cfg, parts);
      const cfgAfter = readConfig(cfg);
      cfgAfter.lanes[lane.key][idx].scarred = false;
      const before = evaluateQiCircuit(state);
      const after = evaluateQiCircuit(state, cfgAfter);
      const delta = diffEvaluations(before, after);
      return `Chữa thương ${lane.nameVi} #${idx + 1}: tốn ${HEAL_SCAR_QI_COST} linh khí, -${HEAL_SCAR_HEART_DEMON_RELIEF} Tâm Ma. ${formatDeltaVi(before, after, delta, lane.key)}`;
    }
    if (parts[0] === 'temper') {
      const cfg = readConfig(state?.player?.qiCircuit, playerOrigin(state));
      const result = temperPreconditions(state, cfg, parts);
      return result.succeeds
        ? `Tôi mạch ${result.lane.nameVi} #${result.idx + 1}: Dị Hỏa ${result.flameId} áp chế được hỏa tính (${result.score}/${result.difficulty}); thành công +${TEMPER_COMBAT_PER_LEVEL} Lực.`
        : `Tôi mạch ${result.lane.nameVi} #${result.idx + 1}: hỏa tính Dị Hỏa vượt tâm lực (${result.score}/${result.difficulty}); thất bại sẽ để lại sẹo kinh mạch.`;
    }
    const cfg = readConfig(state?.player?.qiCircuit, playerOrigin(state));
    const { laneKey, messageVi } = applyConfigAction(cfg, parts);
    const before = evaluateQiCircuit(state);
    const after = evaluateQiCircuit(state, cfg);
    return `${messageVi} ${formatDeltaVi(before, after, diffEvaluations(before, after), laneKey)}`;
  } catch (err) {
    if (err instanceof SimError) return err.message;
    throw err;
  }
}

export function executeQiCircuitCommand(state, commandId) {
  const parts = parseCommandParts(commandId);
  if (!parts[0]) throw new SimError('qi_circuit.command', 'Lệnh Chu Thiên Khí Đồ không hợp lệ.');
  if (parts[0] === 'heal_scar') {
    const cfg = readConfig(state?.player?.qiCircuit, playerOrigin(state));
    const { lane, idx } = healScarPreconditions(state, cfg, parts);
    const c = ensureCultivationState(state);
    const qi = Number(c.spiritQi) || 0;
    if (qi < HEAL_SCAR_QI_COST) {
      throw new SimError('qi_circuit.heal_qi', `Chữa thương kinh mạch cần ${HEAL_SCAR_QI_COST} linh khí (hiện có ${qi}).`);
    }
    const qc = ensureQiCircuit(state);
    c.spiritQi = qi - HEAL_SCAR_QI_COST;
    c.heartDemon = Math.max(0, (Number(c.heartDemon) || 0) - HEAL_SCAR_HEART_DEMON_RELIEF);
    qc.lanes[lane.key][idx].scarred = false;
    qc.lanes[lane.key][idx].scarSource = '';
    return {
      ok: true,
      message: `Đã chữa thương ${lane.nameVi} #${idx + 1} (-${HEAL_SCAR_QI_COST} linh khí, -${HEAL_SCAR_HEART_DEMON_RELIEF} Tâm Ma).`,
      daysAdvanced: 0,
    };
  }
  if (parts[0] === 'temper') {
    const cfg = readConfig(state?.player?.qiCircuit, playerOrigin(state));
    const result = temperPreconditions(state, cfg, parts);
    const qc = ensureQiCircuit(state);
    const slot = qc.lanes[result.lane.key][result.idx];
    if (result.succeeds) {
      slot.temper = Math.min(MAX_SLOT_TEMPER, result.slot.temper + 1);
      return { ok: true, succeeded: true, temper: slot.temper, message: `Đã tôi mạch ${result.lane.nameVi} #${result.idx + 1} lên cấp ${slot.temper} (+${TEMPER_COMBAT_PER_LEVEL} Lực).`, daysAdvanced: 0 };
    }
    slot.scarred = true;
    slot.scarSource = 'flame_temper_fail';
    qc.scarsCount = (Number(qc.scarsCount) || 0) + 1;
    const cultivation = ensureCultivationState(state);
    cultivation.heartDemon = (Number(cultivation.heartDemon) || 0) + 3;
    const wound = inflictDaoWound(state, 'major', 'tôi mạch Dị Hỏa thất bại');
    return { ok: true, succeeded: false, scarred: true, wound, message: `Tôi mạch thất bại; ${result.lane.nameVi} #${result.idx + 1} lưu sẹo, Tâm Ma +3 và chịu Đạo Thương.`, daysAdvanced: 0 };
  }
  const cfg = readConfig(state?.player?.qiCircuit, playerOrigin(state));
  const { messageVi } = applyConfigAction(cfg, parts);
  const qc = ensureQiCircuit(state);
  Object.assign(qc, cfg);
  return { ok: true, message: messageVi, daysAdvanced: 0 };
}

/**
 * Marks one filled, unscarred slot as scarred. No-op (returns null, no mutation) when the save has no
 * qiCircuit or no eligible slot. Slot choice is deterministic via hash32; rngState is never touched.
 */
export function inflictMeridianScar(state, { reason = 'breakthrough_fail', source = '' } = {}) {
  const raw = state?.player?.qiCircuit;
  if (!raw || typeof raw !== 'object') return null;
  const cfg = readConfig(raw, playerOrigin(state));
  const candidates = [];
  for (const key of LANE_KEYS) {
    cfg.lanes[key].forEach((slot, slotIndex) => {
      if (slot.nodeId && !slot.scarred) candidates.push({ lane: key, slotIndex, nodeId: slot.nodeId });
    });
  }
  if (candidates.length === 0) return null;
  const seed = hash32(`qi_scar|${reason}|${source}|${cfg.scarsCount}|${candidates.map((c) => `${c.lane}${c.slotIndex}${c.nodeId}`).join(',')}`);
  const pick = candidates[seed % candidates.length];
  const qc = ensureQiCircuit(state);
  const slot = qc.lanes[pick.lane][pick.slotIndex];
  slot.scarred = true;
  slot.scarSource = String(reason);
  qc.scarsCount = (Number(qc.scarsCount) || 0) + 1;
  return { ...pick };
}

// ---------- V2 lane APIs (consumed by QC-V2b) ----------

/**
 * Heals one scarred slot, picking the first in lane order (Nhâm → Đốc → Xung, slot 0 → 2).
 * Returns `{ lane, slotIndex, nodeId }`, or null without mutating when the save has no circuit or no scar.
 * `scarsCount` is a lifetime tally and is left unchanged (same as heal_scar).
 */
export function clearMeridianScar(state) {
  const raw = state?.player?.qiCircuit;
  if (!raw || typeof raw !== 'object') return null;
  const cfg = readConfig(raw, playerOrigin(state));
  let pick = null;
  for (const key of LANE_KEYS) {
    const slotIndex = cfg.lanes[key].findIndex((s) => s.scarred);
    if (slotIndex >= 0) {
      pick = { lane: key, slotIndex, nodeId: cfg.lanes[key][slotIndex].nodeId };
      break;
    }
  }
  if (!pick) return null;
  const qc = ensureQiCircuit(state);
  const slot = qc.lanes[pick.lane][pick.slotIndex];
  slot.scarred = false;
  slot.scarSource = '';
  return pick;
}

/**
 * Read-only detached copy of one lane's layout (scars and temper stripped).
 * Returns null for an unknown lane or a lane without any filled slot.
 */
export function snapshotQiLane(state, laneKey = 'nham') {
  const lane = findLane(laneKey);
  if (!lane) return null;
  const cfg = readConfig(state?.player?.qiCircuit, playerOrigin(state));
  const slots = cfg.lanes[lane.key];
  if (!slots.some((s) => s.nodeId)) return null;
  return {
    laneKey: lane.key,
    originElement: cfg.originElement,
    slots: slots.map((s) => ({ nodeId: s.nodeId, scarred: false, temper: 0 })),
  };
}

/**
 * Writes a snapshot's valid node ids into `laneKey` as fresh slots (no scar, no temper).
 * Returns false without mutating for an unknown lane, a missing player, or a snapshot with no valid node.
 */
export function imprintQiLane(state, laneKey, snapshot) {
  const lane = findLane(laneKey);
  if (!lane || !state?.player || typeof state.player !== 'object') return false;
  const src = Array.isArray(snapshot?.slots) ? snapshot.slots : [];
  const nodeIds = Array.from({ length: SLOTS_PER_LANE }, (_, i) => {
    const raw = src[i];
    const id = raw && typeof raw === 'object' ? raw.nodeId : raw;
    return NODE_BY_ID.has(id) ? id : null;
  });
  if (!nodeIds.some(Boolean)) return false;
  const placedIds = nodeIds.filter(Boolean);
  if (new Set(placedIds).size !== placedIds.length) return false;
  const current = readConfig(state.player.qiCircuit, playerOrigin(state));
  for (const otherLane of QI_LANES) {
    if (otherLane.key === lane.key) continue;
    if (current.lanes[otherLane.key].some((slot) => slot.nodeId && placedIds.includes(slot.nodeId))) return false;
  }
  const qc = ensureQiCircuit(state);
  qc.lanes[lane.key] = nodeIds.map((nodeId) => ({ nodeId, scarred: false, scarSource: '', temper: 0 }));
  return true;
}

/** Read-only UI DTO for the Chu Thiên Khí Đồ screen. */
export function buildQiCircuitView(state) {
  const evaluation = evaluateQiCircuit(state);
  const spiritQi = Number(state?.cultivation?.spiritQi) || 0;
  return {
    configured: evaluation.configured,
    slotsPerLane: SLOTS_PER_LANE,
    lanes: QI_LANES.map((def) => {
      const lane = evaluation.lanes.find((l) => l.key === def.key);
      return { ...def, outputElement: lane.outputElement, outputElementVi: lane.outputElementVi, lockedByKeystone: lane.lockedByKeystone, slots: lane.slots };
    }),
    catalog: ACUPOINT_CATALOG.map((n) => ({ id: n.id, kind: n.kind, element: n.element, elementVi: n.element ? elementLabel(n.element) : '', nameVi: n.nameVi, summaryVi: n.summaryVi })),
    keystones: [
      { id: 'none', nameVi: 'Không', summaryVi: 'Khí đồ vận hành bình thường.', active: evaluation.keystone === 'none' },
      ...KEYSTONE_DEFS.map((k) => ({ ...k, active: evaluation.keystone === k.id })),
    ],
    evaluation,
    v2Teasers: V2_HOOK_TEASERS.map((t) => ({ ...t })),
    healScarCost: HEAL_SCAR_QI_COST,
    canHealScar: evaluation.scarredCount > 0 && spiritQi >= HEAL_SCAR_QI_COST,
  };
}
