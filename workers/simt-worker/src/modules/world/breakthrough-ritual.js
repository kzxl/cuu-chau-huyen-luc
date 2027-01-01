/**
 * BT-S1 · Xung kích cảnh giới: transparent, deterministic breakthrough ritual.
 * Every modifier is an additive percentage row; the displayed total is never hidden,
 * and the clamp to [0, 99] is always explained honestly.
 */
import { createRng } from '../../core/rng.js';
import { SimError, ensureCultivationState, getEffectiveLifespan } from '../../core/state.js';
import { CULTIVATION_TIERS, MYSTIC_REALMS, findCity, getCelestialPhenomenon } from '../../core/world-data.js';
import { BREAKTHROUGH_PREP_DAYS } from '../../core/time-balance.js';
import { clampFinite as clamp, logChronicle } from '../../core/state-utils.js';
import { findItem } from '../economy-data.js';
import { getSpiritRootTier } from '../character-data.js';
import { computeMethodBonuses } from '../cultivation-methods.js';
import { scaleHeartDemonGain, scalePillToxicity } from '../constitutions.js';
import { computeResistanceBonuses, computeTitleBonuses, recordResistanceXp } from '../resistances-titles.js';
import { getGuildRank } from '../guilds.js';
import { treasureStat } from '../treasures.js';
import { computeQiCircuitBonuses, inflictMeridianScar, QI_LANES } from '../qi-circuit.js';
import { addFame, addFatigue, addQty, advanceClock, qiCap, qtyAt, readVisit, tierDef } from './shared.js';
import { recordGearDeed } from '../gear-memory.js';

/** Binh Lịch: the worn sword witnesses its owner's breakthrough (Đồng Độ). Never blocks the breakthrough. */
function recordRealmWitness(state, next) {
  if (state.player?.equipment?.sword == null) return;
  try {
    recordGearDeed(state, 'sword', {
      kind: 'realm_breakthrough',
      type: 'realm_breakthrough',
      titleVi: `Đồng độ ${next.nameVi}`,
      summary: `Đồng độ ${next.nameVi}`,
      fame: 0,
    });
  } catch {
    // A broken weapon record must never undo a breakthrough.
  }
}

/** Base chance by target tier (index = tier being entered, 1..5). */
export const BREAKTHROUGH_BASE_CHANCE_PCT = Object.freeze([0, 65, 45, 25, 12, 5]);
export const MAX_AUX_PILLS = 2;

const WEAK_PILL_REASON_VI = 'Dược lực quá yếu so với cửa ải này';
const HEART_WASTE_VI = 'tâm ma hiệu dụng đã là 0, phần bớt tâm ma không có tác dụng';
const TOXIC_WASTE_VI = 'đan độc hiệu dụng đã là 0, phần giải đan độc không có tác dụng';
const WARD_PILL_ID = 28;

const PILL_DEFS = [
  { id: 10, maxTargetTier: 1, chancePct: 16, toxicityGain: 4 },
  { id: 12, maxTargetTier: 2, chancePct: 16, toxicityGain: 5 },
  { id: 26, maxTargetTier: 3, chancePct: 16, toxicityGain: 6 },
  { id: 27, maxTargetTier: 4, chancePct: 16, toxicityGain: 8 },
  { id: 24, maxTargetTier: 5, chancePct: 12, qualityDelta: 1, toxicityGain: 6 },
  { id: 25, maxTargetTier: 3, chancePct: 4, heartDemonRelief: 28, toxicityRelief: 22 },
  { id: 28, maxTargetTier: 5, chancePct: 6, wardBacklashMult: 0.5 },
  { id: 102, maxTargetTier: 5, chancePct: 5, heartDemonRelief: 20, toxicityRelief: 12 },
  { id: 103, maxTargetTier: 5, chancePct: 8, qualityDelta: 1, heartDemonGain: 8 },
];

/** Auxiliary pills/talismans backed by real catalog items (id, code, nameVi resolved from economy-data). */
export const AUXILIARY_PILL_CATALOG = Object.freeze(PILL_DEFS.map((def) => {
  const item = findItem(def.id);
  return Object.freeze({
    qualityDelta: 0,
    toxicityGain: 0,
    toxicityRelief: 0,
    heartDemonGain: 0,
    heartDemonRelief: 0,
    wardBacklashMult: 1,
    ...def,
    code: item?.code ?? '',
    nameVi: item?.nameVi ?? '',
  });
}));

export const LIFESPAN_BURN_MODES = Object.freeze(['none', 'half', 'full']);

const BURN_DEFS = Object.freeze({
  none: { labelVi: 'Không thiêu đốt thọ nguyên', bonusPct: 0, qualityDelta: 0, isForced: false, cost: () => 0 },
  half: { labelVi: 'Thiêu đốt một phần thọ nguyên', bonusPct: 6, qualityDelta: 0, isForced: false, cost: (y) => Math.max(5, Math.round(y * 0.15)) },
  full: { labelVi: 'Thiêu đốt toàn lực (cưỡng ép)', bonusPct: 12, qualityDelta: -1, isForced: true, cost: (y) => Math.max(10, Math.round(y * 0.30)) },
});

export const DESIRED_QUALITY_MODES = Object.freeze([
  Object.freeze({ key: 'any', labelVi: 'Không giới hạn', rank: 0 }),
  Object.freeze({ key: 'pham', labelVi: 'Phàm Phẩm', rank: 1 }),
  Object.freeze({ key: 'dia', labelVi: 'Địa Phẩm', rank: 2 }),
  Object.freeze({ key: 'thien', labelVi: 'Thiên Đạo Phẩm', rank: 3 }),
]);

const QUALITY_LADDER = Object.freeze(['Phàm Phẩm', 'Địa Phẩm', 'Thiên Đạo Phẩm']);
const PRIOR_QUALITY_PCT = Object.freeze({ 'Phàm Phẩm': 0, 'Địa Phẩm': 4, 'Thiên Đạo Phẩm': 8 });

const round2 = (n) => Math.round(n * 100) / 100;
const signed = (n) => `${n >= 0 ? '+' : ''}${n}%`;
const toneOf = (n) => (n > 0 ? 'good' : n < 0 ? 'bad' : 'neutral');
const row = (key, label, valuePct, note = '') => ({ key, label, valuePct: round2(valuePct), tone: toneOf(valuePct), note });

function cloneState(state) {
  if (typeof structuredClone === 'function') return structuredClone(state);
  return JSON.parse(JSON.stringify(state));
}

function findPillDef(id) {
  const n = Number(id);
  return AUXILIARY_PILL_CATALOG.find((p) => p.id === n) ?? null;
}

function findDesired(key) {
  return DESIRED_QUALITY_MODES.find((m) => m.key === key) ?? DESIRED_QUALITY_MODES[0];
}

function daoHeartParts(s, c) {
  const parts = [];
  const push = (labelVi, pct) => { if (pct) parts.push({ labelVi, pct: round2(pct) }); };
  push('Căn cơ', ((c.foundation ?? 80) - 60) * 0.15);
  push('Ngộ đạo', Math.min(6, Math.max(0, c.daoInsights ?? 0) * 2));
  const retainers = Array.isArray(s.social?.retainers) ? s.social.retainers.length : 0;
  push('Hộ pháp', Math.min(6, retainers * 1.5) + (s.worldSim?.lineage?.spouseNpcId ? 3 : 0));
  push(c.hiredProtectorLabel || 'Trợ thủ', Math.min(8, Math.max(0, Math.trunc(c.hiredProtectorBonus || 0)) * 0.5));
  push('Trận minh', getGuildRank(s, 'formation_guild'));
  push('Kỳ trân', Math.max(0, treasureStat(s, 'daoHeart')) * 0.5);
  const trial = Math.max(0, (computeResistanceBonuses(s).breakthroughBonus || 0) + (computeTitleBonuses(s).breakthroughBonus || 0));
  push('Kháng tính & Đạo hiệu', trial * 0.5);
  push('Thọ nguyên cạn', Math.min(0, getEffectiveLifespan(s).pressure?.mindPenalty || 0));
  return parts;
}

function qualityRankFor({ foundation, heartDemon, rawTotalPct }) {
  if (foundation >= 85 && heartDemon <= 20 && rawTotalPct >= 80) return 3;
  if (foundation >= 65 && heartDemon <= 40 && rawTotalPct >= 50) return 2;
  return 1;
}

/**
 * Strictly read-only preview. Works on a private clone so lazy state normalizers in
 * helper modules can never leak mutations into the caller's state.
 */
export function buildBreakthroughRitualView(state, selection = {}) {
  const s = cloneState(state);
  const c = ensureCultivationState(s);
  const current = tierDef(s);
  const currentTier = current.tier;
  const atSummit = currentTier >= 5;
  const targetTier = Math.min(5, currentTier + 1);
  const next = CULTIVATION_TIERS.find((t) => t.tier === targetTier) ?? current;
  const ready = !atSummit && (c.cultivationExp ?? 0) >= current.expMax;
  const statusVi = atSummit
    ? 'Hóa Thần đã là đỉnh cảnh hiện tại'
    : ready
      ? 'Viên mãn, tu vi đã đầy'
      : `Tu vi còn thiếu ${Math.max(0, current.expMax - (c.cultivationExp ?? 0))} để xung kích ${next.nameVi}`;

  const cityId = s.player?.currentCityId ?? 1;
  const city = findCity(cityId);
  const atAbode = Boolean(s.abode?.founded) && Number(s.abode?.cityId) === Number(cityId);
  const spiritArray = atAbode ? Math.max(0, Math.trunc(s.abode?.facilities?.spiritArray || 0)) : 0;
  const celestial = getCelestialPhenomenon(s.clock?.dayIndex ?? 0);
  const atAnchor = MYSTIC_REALMS.some((r) => r.anchorCitadelId === cityId && Boolean(readVisit(s, r.id)));
  const locationLabel = `${city?.nameVi ?? 'Vô danh chi địa'}${atAbode ? ' · Động phủ' : ''}`;
  const qiDensityVi = (atAbode && spiritArray >= 3) || atAnchor
    ? 'Linh khí nồng đậm'
    : atAbode ? 'Linh khí ổn định' : 'Linh khí bình thường';
  const auraVi = `${celestial.nameVi} (còn ${celestial.daysRemaining} ngày)`;

  // --- Lifespan burn options ---
  const life = getEffectiveLifespan(s);
  const remainingYears = life.remainingYears;
  const burnOptions = LIFESPAN_BURN_MODES.map((key) => {
    const def = BURN_DEFS[key];
    const costYears = def.cost(remainingYears);
    const disabled = key !== 'none' && remainingYears <= costYears;
    return {
      key,
      labelVi: def.labelVi,
      costYears,
      bonusPct: def.bonusPct,
      qualityDelta: def.qualityDelta,
      isForced: def.isForced,
      disabled,
      reasonVi: disabled ? `Thọ nguyên còn ${remainingYears} năm, không đủ thiêu ${costYears} năm` : '',
    };
  });
  const requestedBurn = LIFESPAN_BURN_MODES.includes(selection.burnMode) ? selection.burnMode : 'none';
  const burnOpt = burnOptions.find((o) => o.key === requestedBurn);
  const burnMode = burnOpt.disabled ? 'none' : requestedBurn;
  const burn = burnOptions.find((o) => o.key === burnMode);

  // --- Auxiliary pills (current city bag) ---
  const disabledFor = (def) => targetTier > def.maxTargetTier;
  const requestedIds = Array.isArray(selection.pillIds) ? selection.pillIds.map(Number) : [];
  const selectedPillIds = [];
  for (const id of requestedIds) {
    const def = findPillDef(id);
    if (!def || selectedPillIds.includes(id) || disabledFor(def) || qtyAt(s, cityId, id) <= 0) continue;
    if (selectedPillIds.length >= MAX_AUX_PILLS) break;
    selectedPillIds.push(id);
  }
  const selectedDefs = selectedPillIds.map(findPillDef);

  const toxGain = selectedDefs.reduce((sum, d) => sum + scalePillToxicity(s, d.toxicityGain), 0);
  const toxRelief = selectedDefs.reduce((sum, d) => sum + d.toxicityRelief, 0);
  const demonGain = selectedDefs.reduce((sum, d) => sum + scaleHeartDemonGain(s, d.heartDemonGain), 0);
  const demonRelief = selectedDefs.reduce((sum, d) => sum + d.heartDemonRelief, 0);
  const toxBeforeRelief = clamp((c.pillToxicity ?? 0) + toxGain, 0, 100);
  const demonBeforeRelief = clamp((c.heartDemon ?? 0) + demonGain, 0, 100);
  const effectiveToxicity = clamp(toxBeforeRelief - toxRelief, 0, 100);
  const effectiveHeartDemon = clamp(demonBeforeRelief - demonRelief, 0, 100);

  const pills = AUXILIARY_PILL_CATALOG
    .map((def, order) => ({ def, order, qty: qtyAt(s, cityId, def.id) }))
    .filter((p) => p.qty > 0)
    .map(({ def, order, qty }) => {
      const disabled = disabledFor(def);
      const selected = selectedPillIds.includes(def.id);
      const waste = [];
      if (def.heartDemonRelief > 0 && demonBeforeRelief === 0) waste.push(HEART_WASTE_VI);
      if (def.toxicityRelief > 0 && toxBeforeRelief === 0) waste.push(TOXIC_WASTE_VI);
      const effects = [`${signed(def.chancePct)} tỉ lệ`];
      if (def.qualityDelta) effects.push(`phẩm chất +${def.qualityDelta} bậc`);
      if (def.toxicityGain) effects.push(`+${def.toxicityGain} đan độc`);
      if (def.toxicityRelief) effects.push(`-${def.toxicityRelief} đan độc`);
      if (def.heartDemonGain) effects.push(`+${def.heartDemonGain} tâm ma`);
      if (def.heartDemonRelief) effects.push(`-${def.heartDemonRelief} tâm ma`);
      if (def.wardBacklashMult < 1) effects.push(`phản phệ ×${def.wardBacklashMult}`);
      return {
        id: def.id,
        code: def.code,
        nameVi: def.nameVi,
        qty,
        order,
        maxTargetTier: def.maxTargetTier,
        chancePct: def.chancePct,
        effectsVi: effects.join(' · '),
        disabled,
        reasonVi: disabled ? WEAK_PILL_REASON_VI : '',
        selected,
        selectable: !disabled && (selected || selectedPillIds.length < MAX_AUX_PILLS),
        wasteNoteVi: waste.join('; '),
      };
    })
    .sort((a, b) => (a.disabled - b.disabled) || (a.order - b.order))
    .map(({ order, ...rest }) => rest);

  // --- Modifier rows ---
  const rows = [];
  rows.push(row('base', `Tỉ lệ gốc ${next.nameVi}`, atSummit ? 0 : BREAKTHROUGH_BASE_CHANCE_PCT[targetTier], 'Cửa ải càng cao, thiên đạo càng khắc nghiệt'));
  if (atAbode) rows.push(row('abode', 'Xung kích ở động phủ', 3 + 2 * spiritArray, `+3% nền · Tụ Linh Trận cấp ${spiritArray} (+${2 * spiritArray}%)`));
  const prior = c.realmQualities.length ? c.realmQualities[c.realmQualities.length - 1] : null;
  const priorQuality = prior?.quality ?? '';
  rows.push(row('prior_quality', `Dị ảnh: ${priorQuality || 'Chưa có'}`, PRIOR_QUALITY_PCT[priorQuality] ?? 0, prior ? `Phẩm chất ${prior.nameVi ?? 'cảnh trước'}` : 'Chưa từng ngưng kết cảnh giới'));
  const root = getSpiritRootTier(c.rootGrade);
  rows.push(row('root', `Linh căn: ${root.nameVi}`, (Math.max(1, Math.min(5, Math.trunc(root.grade || 1))) - 1) * 3, `Bậc ${root.grade}`));
  const heartParts = daoHeartParts(s, c);
  const heartPct = heartParts.reduce((sum, p) => sum + p.pct, 0);
  rows.push(row('dao_heart', 'Đạo tâm', heartPct, heartParts.map((p) => `${p.labelVi} ${signed(p.pct)}`).join(' · ')));
  const methodPct = Math.max(0, computeMethodBonuses(s).daoHeartBonus || 0) * 0.5;
  rows.push(row('method', 'Công pháp', methodPct, methodPct ? 'Tâm pháp hộ đạo tâm' : 'Chưa có tâm pháp hộ đạo'));
  if (selectedDefs.length) {
    const pillPct = selectedDefs.reduce((sum, d) => sum + d.chancePct, 0);
    rows.push(row('pills', 'Đan phụ trợ', pillPct, selectedDefs.map((d) => `${d.nameVi} ${signed(d.chancePct)}`).join(' · ')));
  }
  // Chu Thiên Khí Đồ: no row at all for saves without a configured circuit.
  const qc = computeQiCircuitBonuses(s);
  const qcPct = Number(qc.breakthroughPct) || 0;
  if (qcPct !== 0) {
    const qcNotes = [];
    if (qc.smallCycleActive) qcNotes.push('Tiểu Chu Thiên vận chuyển');
    if (qc.harmonyCount > 0) qcNotes.push(`${qc.harmonyCount} tương sinh`);
    if (qc.clashCount > 0) qcNotes.push(`${qc.clashCount} xung khắc`);
    if (qc.scarredCount > 0) qcNotes.push(`${qc.scarredCount} vết thương kinh mạch`);
    const qcBonusNote = qcNotes.length ? qcNotes.join(' · ') : 'Huyệt vị hộ mạch thông suốt';
    rows.push(row('qi_circuit', 'Chu Thiên Khí Đồ', qcPct, qcBonusNote));
  }
  if (burn.key !== 'none') {
    rows.push(row('burn', 'Thiêu đốt thọ nguyên', burn.bonusPct, `-${burn.costYears} năm thọ nguyên vĩnh viễn${burn.isForced ? ' · cưỡng ép, phẩm chất -1 bậc' : ''}`));
  }
  rows.push(row('toxicity', 'Hỏa độc / Đan độc', -round2(effectiveToxicity * 0.6), `Đan độc hiệu dụng ${effectiveToxicity} × 0.6%`));
  rows.push(row('heart_demon', 'Tâm ma', -round2(effectiveHeartDemon * 0.5), `Tâm ma hiệu dụng ${effectiveHeartDemon} × 0.5%`));
  const attempts = Math.max(0, Math.trunc(c.breakthroughAttempts || 0));
  if (attempts > 0) rows.push(row('attempts', `Đạo cơ chấn tổn ×${attempts}`, -10 * attempts, 'Mỗi lần thất bại trước -10%'));

  const rawTotalPct = round2(rows.reduce((sum, r) => sum + r.valuePct, 0));
  const chancePct = Math.max(0, Math.min(99, Math.round(rawTotalPct)));
  let clampNoteVi = '';
  if (rawTotalPct < 0) clampNoteVi = `Tổng thực tế ${rawTotalPct}% thấp hơn 0%: tỉ lệ hiển thị 0%, xung kích lúc này chắc chắn thất bại.`;
  else if (rawTotalPct > 99) clampNoteVi = `Tổng thực tế ${rawTotalPct}% vượt 99%: thiên đạo luôn chừa 1% biến số, tỉ lệ tối đa 99%.`;

  // --- Quality projection ---
  const baseRank = qualityRankFor({ foundation: c.foundation ?? 80, heartDemon: effectiveHeartDemon, rawTotalPct });
  const pillQuality = selectedDefs.reduce((sum, d) => sum + d.qualityDelta, 0);
  const projectedQualityRank = Math.max(1, Math.min(3, baseRank + pillQuality + burn.qualityDelta));
  const projectedQuality = QUALITY_LADDER[projectedQualityRank - 1];
  const desired = findDesired(selection.desiredQuality);
  const desiredWarningVi = desired.rank > projectedQualityRank
    ? `Dự kiến chỉ đạt ${projectedQuality}, thấp hơn yêu cầu ${desired.labelVi}. Nếu thành công vẫn ngưng kết ${projectedQuality}.`
    : '';

  return {
    ready,
    currentTier,
    targetTier,
    nextNameVi: next.nameVi,
    statusVi,
    locationLabel,
    qiDensityVi,
    auraVi,
    rows,
    rawTotalPct,
    chancePct,
    clampNoteVi,
    pills,
    selectedPillIds,
    burnMode,
    burnOptions,
    remainingYears,
    desiredQuality: desired.key,
    desiredQualityOptions: DESIRED_QUALITY_MODES.map((m) => ({ ...m })),
    projectedQuality,
    projectedQualityRank,
    desiredWarningVi,
    qualityLadder: [...QUALITY_LADDER],
    prepDays: BREAKTHROUGH_PREP_DAYS[currentTier] || 7,
    effective: { pillToxicity: effectiveToxicity, heartDemon: effectiveHeartDemon },
  };
}

function normalizePillIds(state, pillIds, targetTier) {
  if (!Array.isArray(pillIds)) throw new SimError('breakthrough.pills', 'Danh sách đan phụ trợ không hợp lệ.');
  if (pillIds.length > MAX_AUX_PILLS) throw new SimError('breakthrough.pills', `Chỉ được dùng tối đa ${MAX_AUX_PILLS} loại đan phụ trợ.`);
  const ids = [];
  const cityId = state.player?.currentCityId ?? 1;
  for (const raw of pillIds) {
    const id = Number(raw);
    const def = Number.isInteger(id) ? findPillDef(id) : null;
    if (!def) throw new SimError('breakthrough.pills', 'Vật phẩm này không phải đan phụ trợ xung kích.');
    if (ids.includes(id)) throw new SimError('breakthrough.pills', `Mỗi loại đan chỉ dùng một viên: ${def.nameVi}.`);
    if (targetTier > def.maxTargetTier) throw new SimError('breakthrough.pills', `${def.nameVi}: ${WEAK_PILL_REASON_VI}.`);
    if (qtyAt(state, cityId, id) <= 0) throw new SimError('breakthrough.pills', `Hành trang tại thành này không có ${def.nameVi}.`);
    ids.push(id);
  }
  return ids;
}

function rollSeed(state, attempts) {
  const base = Number(state.rngState) >>> 0;
  const day = Math.trunc(state.clock?.dayIndex ?? 0);
  return (base ^ Math.imul(day + 1, 0x9e3779b1) ^ Math.imul(attempts + 7, 0x85ebca6b)) >>> 0 || 1;
}

/** Perform the ritual. Deterministic for a given state; throws SimError on invalid input. */
export function executeBreakthroughRitual(state, { pillIds = [], burnMode = 'none', desiredQuality = 'any' } = {}) {
  const c = ensureCultivationState(state);
  const current = tierDef(state);
  if (current.tier >= 5) throw new SimError('breakthrough.summit', 'Hóa Thần đã là đỉnh cảnh hiện tại.');
  if ((c.cultivationExp ?? 0) < current.expMax) {
    throw new SimError('breakthrough.not_ready', `Tu vi còn thiếu. Cần ${current.expMax}, đang có ${c.cultivationExp ?? 0}.`);
  }
  const targetTier = current.tier + 1;
  const ids = normalizePillIds(state, pillIds, targetTier);
  if (!LIFESPAN_BURN_MODES.includes(burnMode)) throw new SimError('breakthrough.burn', 'Cách thiêu đốt thọ nguyên không hợp lệ.');
  if (!DESIRED_QUALITY_MODES.some((m) => m.key === desiredQuality)) throw new SimError('breakthrough.quality', 'Yêu cầu phẩm chất không hợp lệ.');

  const view = buildBreakthroughRitualView(state, { pillIds: ids, burnMode, desiredQuality });
  const burn = view.burnOptions.find((o) => o.key === burnMode);
  if (burn.disabled) throw new SimError('breakthrough.burn', burn.reasonVi);

  const cityId = state.player?.currentCityId ?? 1;
  const attemptsBefore = Math.max(0, Math.trunc(c.breakthroughAttempts || 0));
  const rng = createRng(rollSeed(state, attemptsBefore));
  const rolled = rng.nextInt(1, 100);
  state.rngState = rng.getSeed();
  const succeeded = rolled <= view.chancePct;

  // Costs are paid regardless of the outcome.
  const defs = ids.map(findPillDef);
  for (const id of ids) addQty(state, cityId, id, -1);
  c.pillToxicity = view.effective.pillToxicity;
  c.heartDemon = view.effective.heartDemon;
  if (burn.costYears > 0) c.lifespanPenalty = Math.max(0, Math.trunc(c.lifespanPenalty || 0)) + burn.costYears;
  const protectorLabel = c.hiredProtectorBonus > 0 ? (c.hiredProtectorLabel || 'Hộ pháp') : '';
  c.hiredProtectorBonus = 0;
  c.hiredProtectorLabel = '';
  const daysAdvanced = advanceClock(state, view.prepDays);
  recordResistanceXp(state, 'thunder', 12);

  const pillNote = defs.length ? ` · Phục ${defs.map((d) => d.nameVi).join(', ')}` : '';
  const burnNote = burn.costYears > 0 ? ` · Thiêu ${burn.costYears} năm thọ nguyên` : '';
  const protectorNote = protectorLabel ? ` · ${protectorLabel} hộ pháp` : '';
  const oddsNote = `(gieo ${rolled}/${view.chancePct}%)`;

  if (succeeded) {
    const quality = view.projectedQuality;
    const rank = view.projectedQualityRank;
    const belowDesired = findDesired(desiredQuality).rank > rank;
    const statGain = rank === 3 ? 4 : rank === 2 ? 2 : 1;
    const qiBonusGain = rank === 3 ? 25 : rank === 2 ? 10 : 0;
    const dpGain = rank === 3 ? 2 : 1;
    c.realmTier = targetTier;
    c.subStage = 0;
    c.breakthroughAttempts = 0;
    c.maxQiBonus = Math.max(0, Math.trunc(c.maxQiBonus || 0)) + qiBonusGain;
    c.heartDemon = clamp(c.heartDemon - 15, 0, 100);
    const next = tierDef(state);
    c.spiritQi = qiCap(state);
    c.realmQualities.push({ tier: next.tier, nameVi: next.nameVi, quality });
    if (state.player?.attributes) {
      for (const k of ['war', 'int', 'wil', 'con']) {
        state.player.attributes[k] = Math.min(150, (state.player.attributes[k] ?? 50) + statGain);
      }
    }
    if (state.player) state.player.destinyPoints = Math.trunc((state.player.destinyPoints ?? 0) + dpGain);
    addFame(state, 20 * next.tier + (rank === 3 ? 40 : 0));
    const shortfall = belowDesired ? ` Cầu ${findDesired(desiredQuality).labelVi} không thành, chỉ ngưng kết ${quality}.` : '';
    logChronicle(state, `Xung kích ${next.nameVi}`, `Lôi vân tan, dị tượng ${quality} hiện giữa trời; ngưng thành ${next.nameVi} ${oddsNote}.${shortfall}`);
    recordRealmWitness(state, next);
    return {
      ok: true,
      succeeded: true,
      quality,
      belowDesired,
      rolled,
      chancePct: view.chancePct,
      rawTotalPct: view.rawTotalPct,
      daysAdvanced,
      message: `Xung kích ${next.nameVi} thành công [${quality}] ${oddsNote}${pillNote}${burnNote}${protectorNote}. +${statGain} tứ duy, linh khí đầy ${c.spiritQi}, +${dpGain} điểm mệnh.${shortfall}`,
    };
  }

  c.breakthroughAttempts = attemptsBefore + 1;
  let mult = 1;
  if (defs.some((d) => d.id === WARD_PILL_ID)) mult *= defs.find((d) => d.id === WARD_PILL_ID).wardBacklashMult;
  if (c.daoPath === 'formation') mult *= 0.65;
  if (burn.isForced) mult *= 1.5;
  const expLoss = Math.round((c.cultivationExp ?? 0) * 0.08 * mult);
  c.cultivationExp = Math.max(current.minExp ?? 0, (c.cultivationExp ?? 0) - expLoss);
  const qiLoss = Math.min(Math.max(0, c.spiritQi ?? 0), Math.round(12 * mult));
  c.spiritQi = Math.max(0, (c.spiritQi ?? 0) - qiLoss);
  const demonGain = scaleHeartDemonGain(state, Math.round(10 * mult));
  c.heartDemon = clamp(c.heartDemon + demonGain, 0, 100);
  const foundationLoss = Math.round(6 * mult);
  c.foundation = clamp((c.foundation ?? 80) - foundationLoss, 20, 100);
  const fatigueBefore = state.player?.fatigue || 0;
  if (state.player) addFatigue(state, Math.round(12 * mult));
  const fatigueGain = (state.player?.fatigue || 0) - fatigueBefore;
  const backlash = { mult: round2(mult), expLoss, qiLoss, heartDemonGain: demonGain, foundationLoss, fatigueGain };
  // Chu Thiên Khí Đồ: a failed breakthrough scars one open acupoint. Null (no mutation) without a circuit.
  const meridianScar = inflictMeridianScar(state, { reason: 'breakthrough_fail', source: view.nextNameVi });
  let scarNote = '';
  if (meridianScar) {
    backlash.meridianScar = meridianScar;
    const laneVi = QI_LANES.find((l) => l.key === meridianScar.lane)?.nameVi ?? meridianScar.lane;
    scarNote = ` Tổn thương kinh mạch: ${laneVi} #${meridianScar.slotIndex + 1}.`;
  }
  logChronicle(state, `Xung kích ${view.nextNameVi} thất bại`, `Kinh mạch phản phệ ${oddsNote}: mất ${expLoss} tu vi, ${qiLoss} linh khí, căn cơ -${foundationLoss}, tâm ma +${demonGain}. Đạo cơ chấn tổn ×${c.breakthroughAttempts}.${scarNote}`);
  return {
    ok: true,
    succeeded: false,
    rolled,
    chancePct: view.chancePct,
    rawTotalPct: view.rawTotalPct,
    daysAdvanced,
    backlash,
    message: `Xung kích ${view.nextNameVi} thất bại ${oddsNote}${pillNote}${burnNote}${protectorNote}. Phản phệ: -${expLoss} tu vi, -${qiLoss} linh khí, căn cơ -${foundationLoss}, tâm ma +${demonGain}, mệt +${fatigueGain}.${scarNote}`,
  };
}
