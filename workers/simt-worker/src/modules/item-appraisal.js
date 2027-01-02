/**
 * Giám Bảo Sư: hidden traits on rare+ items and curios, revealed by the player's own appraisal or a paid appraiser.
 * Leaf module: imports only core helpers and the item catalog, so appraisal.js, curios.js and craft-renown.js
 * can all import it without cycles. Pure ES2022, browser-safe; trait rolls are pure hashes and never touch the engine RNG.
 */
import { chargeLiquid } from '../core/ledger.js';
import { SimError, ensureCultivationState, syncSubStage } from '../core/state.js';
import { clampFinite as clamp, logChronicle } from '../core/state-utils.js';
import { bagQty } from '../core/inventory-bag.js';
import { CULTIVATION_TIERS } from '../core/world-data.js';
import { EXP_CAP } from '../core/time-balance.js';
import { findItem } from './economy-data.js';

export const APPRAISABLE_RARITIES = Object.freeze(['rare', 'epic', 'legendary']);
export const MAX_APPRAISED_ITEMS = 64;
/** Cap of `state.player.craftRenown.rep.<discipline>`, mirrored from computeCraftRenown's clamp. */
export const APPRAISAL_REP_CAP = 20;
export const SELF_APPRAISAL_REP_GAIN = 2;
/** Mirror of appraisal.js level thresholds, for modules that cannot import appraisal.js (it imports this file). */
const LEVEL_POINTS = Object.freeze([0, 15, 45, 100, 180]);
const RELIC_STAGE_POINTS = Object.freeze({ examined: 1, understood: 2 });
const INSIGHT_CAP = 99;

/** Per-class requirements. `curio` wins over rarity because curios are cheap-looking on purpose. */
const TIER_RULES = Object.freeze({
  rare: Object.freeze({ requiredLv: 1, qiCost: 12, npcFee: 40 }),
  epic: Object.freeze({ requiredLv: 2, qiCost: 20, npcFee: 90 }),
  legendary: Object.freeze({ requiredLv: 3, qiCost: 30, npcFee: 180 }),
  curio: Object.freeze({ requiredLv: 1, qiCost: 10, npcFee: 35 }),
});

const trait = (o) => Object.freeze({ insightOnFirst: 0, expOnFirst: 0, combatBonus: 0, ...o });

/** Internal secret catalog. Public payloads expose a trait only after that item was appraised. */
export const HIDDEN_TRAIT_DEFS = Object.freeze({
  sealed_bonus: trait({ code: 'sealed_bonus', weight: 20, valueModPct: 12, combatBonus: 3, titleVi: 'Phong Ấn Dư Lực', effectVi: 'Còn phong ấn dư lực bên trong: giá bán và đấu giá +12%, lâm trận thêm +3 chiến lực.' }),
  maker_mark: trait({ code: 'maker_mark', weight: 15, valueModPct: 15, titleVi: 'Ấn Ký Danh Sư', effectVi: 'Mang ấn ký của một danh sư: giá bán và đấu giá +15%, giới chế tác nể trọng người nhìn ra.' }),
  provenance_echo: trait({ code: 'provenance_echo', weight: 18, valueModPct: 10, insightOnFirst: 1, titleVi: 'Dư Âm Truyền Thừa', effectVi: 'Vương dư âm của chủ cũ: giá đấu giá +10%, lần đầu nhận ra được +1 Ngộ Đạo.' }),
  ancient_script: trait({ code: 'ancient_script', weight: 18, valueModPct: 8, expOnFirst: 18, titleVi: 'Cổ Tự Ẩn Văn', effectVi: 'Khắc cổ tự ẩn văn: giá đấu giá +8%, lần đầu giải đọc được +18 Tu Vi.' }),
  hidden_flaw: trait({ code: 'hidden_flaw', weight: 17, valueModPct: -15, titleVi: 'Vết Rạn Ngầm', effectVi: 'Có vết rạn ngầm: giá trị thật thấp hơn 15%, đừng trả giá hớ.' }),
  counterfeit_risk: trait({ code: 'counterfeit_risk', weight: 12, valueModPct: -30, titleVi: 'Hàng Nhái Tinh Xảo', effectVi: 'Là bản nhái tinh xảo hoặc đã xỉn linh tính: giá trị thật thấp hơn 30%.' }),
});

const TRAIT_CODES = Object.freeze(Object.keys(HIDDEN_TRAIT_DEFS));
const TRAIT_WEIGHT_TOTAL = TRAIT_CODES.reduce((sum, code) => sum + HIDDEN_TRAIT_DEFS[code].weight, 0);

const toId = (itemId) => {
  const id = Math.trunc(Number(itemId));
  return Number.isFinite(id) ? id : 0;
};
const cityNow = (state) => Number(state?.player?.currentCityId) || 1;
const dayNow = (state) => Math.max(0, Math.trunc(Number(state?.clock?.dayIndex) || 0));
const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// ---------------------------------------------------------------------------
// Shared read-only progress helpers (used by appraisal.js, curios.js, craft-renown.js).
// ---------------------------------------------------------------------------

/** Records kept in `state.player.appraisal.items`, read without creating anything. */
function appraisedRecords(state) {
  const items = state?.player?.appraisal?.items;
  return isPlainObject(items) ? items : {};
}

export function countRevealedCurios(state) {
  const keys = state?.curios?.revealedKeys;
  return Array.isArray(keys) ? keys.length : 0;
}

export function countSelfAppraisedItems(state) {
  return Object.values(appraisedRecords(state)).filter((r) => r?.appraisedBy === 'player').length;
}

export function countUnderstoodRelics(state) {
  return Object.values(state?.player?.craftEvo?.appraisals ?? {}).filter((r) => r?.stage === 'understood').length;
}

/** Appraisal skill points: people studied, relics examined, curios revealed (x2) and items self-appraised (x2). */
export function appraisalPointsOf(state) {
  const people = state?.player?.appraisal?.people;
  const relicPoints = Object.values(state?.player?.craftEvo?.appraisals ?? {})
    .reduce((sum, record) => sum + (RELIC_STAGE_POINTS[record?.stage] ?? 0), 0);
  return (Array.isArray(people) ? people.length : 0) + relicPoints
    + countRevealedCurios(state) * 2 + countSelfAppraisedItems(state) * 2;
}

/** Level the points alone would reach (0..5), ignoring whether the skill was learned. */
export function appraisalLevelForPoints(points) {
  return Math.min(LEVEL_POINTS.length, LEVEL_POINTS.filter((needed) => points >= needed).length);
}

/** Same level as `appraisalProgress(state).level`: 0 until the skill is learned. */
export function derivedAppraisalLevel(state) {
  return state?.player?.appraisal?.learned ? appraisalLevelForPoints(appraisalPointsOf(state)) : 0;
}

/** Raises `state.player.craftRenown.rep.appraisal` by `delta`, capped at APPRAISAL_REP_CAP; never lowers it. */
export function bumpAppraisalRenown(state, delta = SELF_APPRAISAL_REP_GAIN) {
  if (!isPlainObject(state?.player)) return 0;
  if (!isPlainObject(state.player.craftRenown)) state.player.craftRenown = {};
  const renown = state.player.craftRenown;
  if (!isPlainObject(renown.rep)) renown.rep = {};
  const before = Number(renown.rep.appraisal) || 0;
  renown.rep.appraisal = Math.max(before, Math.min(APPRAISAL_REP_CAP, before + Math.max(0, Number(delta) || 0)));
  return renown.rep.appraisal - before;
}

// ---------------------------------------------------------------------------
// Eligibility, rules and the deterministic trait roll.
// ---------------------------------------------------------------------------

/** Only rare+ items, curios, and masterworks flagged `unappraised` hide a trait; trash loot never asks. */
export function isItemAppraisable(item) {
  if (!item || typeof item !== 'object') return false;
  return APPRAISABLE_RARITIES.includes(item.rarity) || item.category === 'curio' || item.unappraised === true;
}

function rulesFor(item) {
  if (item.category === 'curio') return TIER_RULES.curio;
  return TIER_RULES[item.rarity] ?? TIER_RULES.rare;
}

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Pure weighted pick from a hash of (seed, itemId, sourceTag). Same inputs give the same trait on any clone. */
export function rollHiddenTraitCode(seed, itemId, sourceTag = '') {
  const roll = hashString(`item_appraise:${Math.trunc(Number(seed) || 0)}:${toId(itemId)}:${String(sourceTag)}`) % TRAIT_WEIGHT_TOTAL;
  let acc = 0;
  for (const code of TRAIT_CODES) {
    acc += HIDDEN_TRAIT_DEFS[code].weight;
    if (roll < acc) return code;
  }
  return TRAIT_CODES[TRAIT_CODES.length - 1];
}

function traitFor(state, item) {
  return rollHiddenTraitCode(state?.meta?.seed, item.id, item.code);
}

// ---------------------------------------------------------------------------
// State.
// ---------------------------------------------------------------------------

/** Lazily creates `state.player.appraisal.items` (itemId -> record), drops invalid records, keeps the newest 64. */
export function ensureItemAppraisalState(state) {
  if (!isPlainObject(state.player)) state.player = {};
  if (!isPlainObject(state.player.appraisal)) state.player.appraisal = {};
  const appraisal = state.player.appraisal;
  const raw = isPlainObject(appraisal.items) ? appraisal.items : {};
  const items = {};
  for (const [key, record] of Object.entries(raw)) {
    const id = toId(key);
    if (id <= 0 || !isPlainObject(record) || !HIDDEN_TRAIT_DEFS[record.traitCode]) continue;
    items[id] = {
      traitCode: record.traitCode,
      appraisedBy: record.appraisedBy === 'player' ? 'player' : 'npc',
      dayIndex: Math.max(0, Math.trunc(Number(record.dayIndex) || 0)),
      source: String(record.source ?? '').slice(0, 32),
    };
  }
  appraisal.items = items;
  trimRecords(items);
  return items;
}

/** Evicts the oldest records (lowest dayIndex, then lowest id) beyond MAX_APPRAISED_ITEMS. */
function trimRecords(items) {
  const keys = Object.keys(items);
  if (keys.length <= MAX_APPRAISED_ITEMS) return;
  keys
    .sort((a, b) => (items[a].dayIndex - items[b].dayIndex) || (Number(a) - Number(b)))
    .slice(0, keys.length - MAX_APPRAISED_ITEMS)
    .forEach((key) => { delete items[key]; });
}

function recordOf(state, itemId) {
  const record = appraisedRecords(state)[toId(itemId)];
  return record && HIDDEN_TRAIT_DEFS[record.traitCode] ? record : null;
}

// ---------------------------------------------------------------------------
// Read-only facade.
// ---------------------------------------------------------------------------

/** Public view of one item's appraisal. Before appraisal it carries no trait data at all. */
export function getItemAppraisalView(state, itemId) {
  const id = toId(itemId);
  const item = findItem(id);
  if (!isItemAppraisable(item)) return null;
  const rules = rulesFor(item);
  const record = recordOf(state, id);
  const view = {
    itemId: id,
    nameVi: item.nameVi,
    rarity: item.rarity,
    appraisesRequiredLv: rules.requiredLv,
    npcFee: rules.npcFee,
    qiCost: rules.qiCost,
    appraised: Boolean(record),
  };
  if (!record) {
    return { ...view, hintVi: 'Chưa giám định — tiềm ẩn khí tức ẩn.', commands: [`item_appraise:self:${id}`, `item_appraise:npc:${id}`] };
  }
  const def = HIDDEN_TRAIT_DEFS[record.traitCode];
  return { ...view, traitCode: def.code, titleVi: def.titleVi, effectVi: def.effectVi, valueModPct: def.valueModPct, appraisedBy: record.appraisedBy };
}

/** Resale/auction multiplier from a revealed trait; 1 while unappraised or ineligible. */
export function getItemAppraisalValueMult(state, itemId) {
  const id = toId(itemId);
  if (!isItemAppraisable(findItem(id))) return 1;
  const record = recordOf(state, id);
  if (!record) return 1;
  return clamp(1 + HIDDEN_TRAIT_DEFS[record.traitCode].valueModPct / 100, 0.5, 1.5);
}

// ---------------------------------------------------------------------------
// Actions. Every check runs before the first write, so failures leave state untouched.
// ---------------------------------------------------------------------------

function fail(code, message, itemId) {
  return { ok: false, code, itemId, message };
}

/** Shared guards: known, eligible, in the current city bag, not yet appraised. */
function checkTarget(state, itemId) {
  const id = toId(itemId);
  const item = findItem(id);
  if (!item) return { error: fail('item_appraise.unknown', 'Không tìm thấy vật phẩm này.', id) };
  if (!isItemAppraisable(item)) return { error: fail('item_appraise.not_eligible', `${item.nameVi} là vật tầm thường, không cần giám định.`, id) };
  if (bagQty(state, cityNow(state), id) < 1) return { error: fail('item_appraise.missing', `Hành trang tại thành này không có ${item.nameVi}.`, id) };
  if (recordOf(state, id)) return { error: fail('item_appraise.already', `${item.nameVi} đã được giám định rồi.`, id) };
  return { id, item, rules: rulesFor(item) };
}

function addExp(state, amount) {
  const c = ensureCultivationState(state);
  const before = Number(c.cultivationExp) || 0;
  c.cultivationExp = clamp(before + amount, 0, EXP_CAP);
  syncSubStage(state, CULTIVATION_TIERS);
  return c.cultivationExp - before;
}

function addInsight(state, amount) {
  const c = ensureCultivationState(state);
  const before = Math.max(0, Number(c.daoInsights) || 0);
  c.daoInsights = Math.min(INSIGHT_CAP, before + amount);
  return c.daoInsights - before;
}

/** Chronicle line; skipped for bare fixtures without a calendar. */
function chronicle(state, title, narrative) {
  if (isPlainObject(state.clock)) logChronicle(state, title, narrative);
}

function writeRecord(state, id, traitCode, appraisedBy) {
  const items = ensureItemAppraisalState(state);
  items[id] = { traitCode, appraisedBy, dayIndex: dayNow(state), source: `city:${cityNow(state)}` };
  trimRecords(items);
}

function revealedResult(id, def, appraisedBy, extra) {
  return {
    ok: true,
    itemId: id,
    appraisedBy,
    traitCode: def.code,
    titleVi: def.titleVi,
    effectVi: def.effectVi,
    valueModPct: def.valueModPct,
    daysAdvanced: 0,
    ...extra,
  };
}

/**
 * Player appraises an item in the current city bag. Needs `appraisalLevel >= requiredLv`, or one level short
 * plus the Qi cost. Grants a first-time trait insight/exp, +2 appraisal renown, and a chronicle line.
 */
export function appraiseItemSelf(state, itemId, { appraisalLevel = null } = {}) {
  const target = checkTarget(state, itemId);
  if (target.error) return target.error;
  const { id, item, rules } = target;
  const level = appraisalLevel !== null && Number.isFinite(Number(appraisalLevel)) ? Number(appraisalLevel) : derivedAppraisalLevel(state);
  let qiSpent = 0;
  if (level < rules.requiredLv) {
    if (level === 0) {
      return fail('item_appraise.level_low', 'Chưa học Giám Định! Mở Đạo Pháp (mục Giám Định) để Tự lĩnh ngộ (3 Ngộ Đạo, 20 Linh Khí) hoặc xin học NPC giao tình ≥ 40 cùng thành.', id);
    }
    if (level < rules.requiredLv - 1) {
      return fail('item_appraise.level_low', `Cần Giám định cấp ${rules.requiredLv} (thiếu một cấp thì vận ${rules.qiCost} linh khí bù vào). Hiện ở cấp ${level}.`, id);
    }
    const qi = Math.max(0, Number(state.cultivation?.spiritQi) || 0);
    if (qi < rules.qiCost) return fail('item_appraise.qi_low', `Thiếu một cấp Giám định, cần ${rules.qiCost} linh khí để bù (hiện có ${Math.trunc(qi)}).`, id);
    qiSpent = rules.qiCost;
  }

  if (qiSpent > 0) {
    const c = ensureCultivationState(state);
    c.spiritQi = Math.max(0, (Number(c.spiritQi) || 0) - qiSpent);
  }
  const traitCode = traitFor(state, item);
  const def = HIDDEN_TRAIT_DEFS[traitCode];
  const firstOfTrait = !Object.values(appraisedRecords(state)).some((r) => r?.traitCode === traitCode);
  writeRecord(state, id, traitCode, 'player');
  const rewards = {};
  if (firstOfTrait && def.insightOnFirst > 0) rewards.daoInsights = addInsight(state, def.insightOnFirst);
  if (firstOfTrait && def.expOnFirst > 0) rewards.exp = addExp(state, def.expOnFirst);
  rewards.renown = bumpAppraisalRenown(state, SELF_APPRAISAL_REP_GAIN);
  const gains = [
    rewards.daoInsights ? `+${rewards.daoInsights} Ngộ Đạo` : '',
    rewards.exp ? `+${rewards.exp} Tu Vi` : '',
    qiSpent ? `-${qiSpent} linh khí` : '',
  ].filter(Boolean).join(', ');
  const message = `Tự giám định ${item.nameVi}: ${def.titleVi}. ${def.effectVi}${gains ? ` (${gains})` : ''}`;
  chronicle(state, `Giám định: ${item.nameVi}`, message);
  return revealedResult(id, def, 'player', { qiSpent, rewards, message });
}

/** A paid appraiser (Giám Bảo Sư) reveals the trait for a fee; no skill needed, no renown gained. */
export function appraiseItemByNpc(state, itemId) {
  const target = checkTarget(state, itemId);
  if (target.error) return target.error;
  const { id, item, rules } = target;
  const fee = rules.npcFee;
  const hasLedger = Number.isFinite(Number(state.ledger?.liquid)) && Array.isArray(state.ledger?.entries);
  const funds = hasLedger ? Number(state.ledger.liquid) : Number(state.ledger?.cash) || 0;
  if (funds < fee) return fail('item_appraise.cash_low', `Giám Bảo Sư lấy ${fee} linh thạch, ngươi chỉ có ${Math.trunc(funds)}.`, id);

  if (hasLedger) chargeLiquid(state, fee, 'APPRAISE.FEE', `Phí giám định ${item.nameVi}`, 'appraisal');
  else state.ledger.cash = funds - fee;
  const traitCode = traitFor(state, item);
  const def = HIDDEN_TRAIT_DEFS[traitCode];
  writeRecord(state, id, traitCode, 'npc');
  const message = `Giám Bảo Sư nhận ${fee} linh thạch, soi kỹ ${item.nameVi}: ${def.titleVi}. ${def.effectVi}`;
  chronicle(state, `Nhờ giám định: ${item.nameVi}`, message);
  return revealedResult(id, def, 'npc', { fee, message });
}

// ---------------------------------------------------------------------------
// Commands: item_appraise:<inspect|self|npc>:<itemId>.
// ---------------------------------------------------------------------------

function parseCommand(commandId) {
  const [verb, action, raw] = String(commandId ?? '').split(':');
  return { verb, action, itemId: toId(raw) };
}

export function previewItemAppraisalCommand(state, commandId) {
  const { verb, action, itemId } = parseCommand(commandId);
  const view = verb === 'item_appraise' ? getItemAppraisalView(state, itemId) : null;
  if (!view) return 'Vật này không cần giám định.';
  if (view.appraised) return `${view.nameVi} đã giám định: ${view.titleVi}.`;
  if (action === 'self') return `Tự giám định ${view.nameVi}: cần Giám định cấp ${view.appraisesRequiredLv}, thiếu một cấp thì vận ${view.qiCost} linh khí bù vào.`;
  if (action === 'npc') return `Nhờ Giám Bảo Sư giám định ${view.nameVi}: phí ${view.npcFee} linh thạch.`;
  return `${view.nameVi}: ${view.hintVi}`;
}

export function executeItemAppraisalCommand(state, commandId, { appraisalLevel = null } = {}) {
  const { verb, action, itemId } = parseCommand(commandId);
  if (verb !== 'item_appraise') return fail('item_appraise.invalid', 'Lệnh giám định không hợp lệ.', itemId);
  if (action === 'inspect') {
    const view = getItemAppraisalView(state, itemId);
    if (!view) return fail('item_appraise.not_eligible', 'Vật này không cần giám định.', itemId);
    return { ok: true, itemId, view, message: previewItemAppraisalCommand(state, commandId), daysAdvanced: 0 };
  }
  if (action === 'self') return appraiseItemSelf(state, itemId, { appraisalLevel });
  if (action === 'npc') return appraiseItemByNpc(state, itemId);
  return fail('item_appraise.invalid', 'Lệnh giám định không hợp lệ.', itemId);
}

/** Throws a domain error for engine callers that need failures as exceptions. */
export function requireItemAppraisalOk(res) {
  if (!res?.ok) throw new SimError(res?.code || 'item_appraise.invalid', res?.message || 'Giám định không thành.');
  return res;
}
