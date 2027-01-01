/**
 * Consumable arrays (Trận Bàn Tiêu Hao): craft a one-shot array disc from talismans, a core, beast reagents and Qi,
 * keep it in stock, then deploy it for a limited number of days. Only one array is active at a time.
 * Pure ES2022, browser-safe; imports stay on the leaf side of the module graph.
 */
import { SimError, ensureCultivationState } from '../core/state.js';
import { logChronicle } from '../core/state-utils.js';
import { bagQty, takeBagItem } from '../core/inventory-bag.js';
import { CULTIVATION_TIERS } from '../core/world-data.js';
import { findItem } from './economy-data.js';
import { awardGuildXp } from './guilds.js';

const FORMATION_GUILD = 'formation_guild';
const CRAFT_GUILD_XP = 20;

/** Upper bounds for the bonuses a single active array may grant. */
export const FORMATION_BONUS_CAPS = Object.freeze({ expBonusPct: 25, abodeDefensePct: 30, heartDemonGuard: 20, combatPower: 12 });
const BONUS_KEYS = Object.freeze(Object.keys(FORMATION_BONUS_CAPS));

const def = (o) => Object.freeze({ ...o, bonus: Object.freeze({ ...o.bonus }) });

/** Item ids: talisman 39..42, cores 3 / 4 / 36, beast reagents 45 / 47 / 48 / 54 (see economy-data ITEMS). */
export const FORMATION_DEFS = Object.freeze({
  tu_linh_tran: def({
    code: 'tu_linh_tran', nameVi: 'Tụ Linh Trận', talisman: 39, core: 3, reagent: 45, qiCost: 15, durationDays: 30,
    bonus: { expBonusPct: 18 }, minRealmTier: 0, descVi: 'Trận bàn gom linh khí quanh chỗ tu luyện, tu vi tăng nhanh hơn.',
  }),
  ho_son_tran: def({
    code: 'ho_son_tran', nameVi: 'Hộ Sơn Trận', talisman: 40, core: 3, reagent: 48, qiCost: 20, durationDays: 30,
    bonus: { abodeDefensePct: 20 }, minRealmTier: 1, descVi: 'Trận bàn trấn giữ động phủ, kẻ xâm nhập khó lọt qua.',
  }),
  tru_ta_tran: def({
    code: 'tru_ta_tran', nameVi: 'Trừ Tà Trận', talisman: 41, core: 4, reagent: 47, qiCost: 20, durationDays: 20,
    bonus: { heartDemonGuard: 12 }, minRealmTier: 1, descVi: 'Trận bàn xua uế khí, giữ tâm cảnh thanh tịnh trước tâm ma.',
  }),
  phong_ma_tran: def({
    code: 'phong_ma_tran', nameVi: 'Phong Ma Trận', talisman: 42, core: 36, reagent: 54, qiCost: 30, durationDays: 45,
    bonus: { combatPower: 8, abodeDefensePct: 15 }, minRealmTier: 2, descVi: 'Đại trận phong ma dẫn lôi uy, vừa hộ phủ vừa trợ chiến.',
  }),
});

export const FORMATION_CODES = Object.freeze(Object.keys(FORMATION_DEFS));

const INPUT_SLOTS = Object.freeze(['talisman', 'core', 'reagent']);

const dayNow = (state) => Math.trunc(Number(state?.clock?.dayIndex) || 0);
const cityNow = (state) => Number(state?.player?.currentCityId) || 1;
const realmOf = (state) => Math.trunc(Number(state?.cultivation?.realmTier) || 0);
const qiOf = (state) => Math.max(0, Number(state?.cultivation?.spiritQi) || 0);
const toCount = (value) => Math.max(0, Math.trunc(Number(value) || 0));
const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function findFormation(code) {
  return Object.hasOwn(FORMATION_DEFS, String(code ?? '')) ? FORMATION_DEFS[code] : null;
}

function realmNameVi(tier) {
  return CULTIVATION_TIERS.find((t) => t.tier === tier)?.nameVi ?? `tầng ${tier}`;
}

function cappedBonus(bonus) {
  const out = {};
  for (const key of BONUS_KEYS) {
    out[key] = Math.min(FORMATION_BONUS_CAPS[key], Math.max(0, Math.trunc(Number(bonus?.[key]) || 0)));
  }
  return out;
}

function sanitizeActive(active) {
  if (!isPlainObject(active)) return null;
  const formation = findFormation(active.code);
  const expiresDay = Math.trunc(Number(active.expiresDay));
  if (!formation || !Number.isFinite(expiresDay)) return null;
  return {
    code: formation.code,
    nameVi: formation.nameVi,
    cityId: Number(active.cityId) || 1,
    bonus: cappedBonus(isPlainObject(active.bonus) ? active.bonus : formation.bonus),
    deployedDay: Math.trunc(Number(active.deployedDay) || 0),
    expiresDay,
  };
}

/** Lazily creates `state.player.formations` and repairs corrupt fields in place. */
export function ensureFormationState(state) {
  if (!isPlainObject(state.player)) state.player = {};
  const raw = state.player.formations;
  const store = isPlainObject(raw) ? raw : {};
  const stock = {};
  if (isPlainObject(store.stock)) {
    for (const code of FORMATION_CODES) {
      const qty = toCount(store.stock[code]);
      if (qty > 0) stock[code] = qty;
    }
  }
  store.stock = stock;
  store.active = sanitizeActive(store.active);
  store.craftedCount = toCount(store.craftedCount);
  store.deployedCount = toCount(store.deployedCount);
  state.player.formations = store;
  return store;
}

function fail(code, message, extra = {}) {
  return { ok: false, code, message, daysAdvanced: 0, ...extra };
}

/** Read-only craft check. Returns `{ ok, code?, message?, missing? }` without touching state. */
function checkCraft(state, formation) {
  if (!formation) return fail('formation.unknown', 'Không có trận bàn này.');
  if (realmOf(state) < formation.minRealmTier) {
    return fail('formation.realm_low', `Cần cảnh giới ${realmNameVi(formation.minRealmTier)} trở lên mới khắc được ${formation.nameVi}.`);
  }
  const cityId = cityNow(state);
  const missing = INPUT_SLOTS
    .filter((slot) => bagQty(state, cityId, formation[slot]) < 1)
    .map((slot) => findItem(formation[slot])?.nameVi ?? `vật phẩm #${formation[slot]}`);
  if (missing.length) {
    return fail('formation.missing_inputs', `Hành trang tại thành này thiếu: ${missing.join(', ')}.`, { missing });
  }
  const qi = qiOf(state);
  if (qi < formation.qiCost) {
    return fail('formation.qi_low', `Cần ${formation.qiCost} linh khí để khắc ${formation.nameVi} (hiện có ${Math.trunc(qi)}).`);
  }
  return { ok: true };
}

/** Crafts one array disc. Consumes nothing unless every check passes. */
export function craftFormation(state, code) {
  const formation = findFormation(code);
  const check = checkCraft(state, formation);
  if (!check.ok) return { ...check, formationCode: String(code ?? '') };

  const cityId = cityNow(state);
  for (const slot of INPUT_SLOTS) takeBagItem(state, cityId, formation[slot], 1);
  const c = ensureCultivationState(state);
  c.spiritQi = qiOf(state) - formation.qiCost;
  const store = ensureFormationState(state);
  store.stock[formation.code] = (store.stock[formation.code] ?? 0) + 1;
  store.craftedCount += 1;
  let guildXp = 0;
  if (state.guilds?.memberships?.[FORMATION_GUILD]) guildXp = awardGuildXp(state, FORMATION_GUILD, CRAFT_GUILD_XP);
  const inputsVi = INPUT_SLOTS.map((slot) => findItem(formation[slot])?.nameVi).filter(Boolean).join(', ');
  logChronicle(state, `Khắc trận bàn: ${formation.nameVi}`, `Dùng ${inputsVi} cùng ${formation.qiCost} linh khí khắc thành một ${formation.nameVi}.`, cityId);
  return {
    ok: true,
    formationCode: formation.code,
    stock: store.stock[formation.code],
    guildXp,
    message: `Khắc thành ${formation.nameVi} (-${formation.qiCost} linh khí). Tồn: ${store.stock[formation.code]}.${guildXp ? ` Trận Minh +${guildXp} điểm.` : ''}`,
    daysAdvanced: 0,
  };
}

/** Deploys one array from stock. A new array replaces the currently active one. */
export function deployFormation(state, code) {
  const formation = findFormation(code);
  if (!formation) return fail('formation.unknown', 'Không có trận bàn này.', { formationCode: String(code ?? '') });
  const owned = toCount(state?.player?.formations?.stock?.[formation.code]);
  if (owned < 1) return fail('formation.no_stock', `Chưa có ${formation.nameVi} trong kho để bày trận.`, { formationCode: formation.code });

  const store = ensureFormationState(state);
  const replaced = store.active && dayNow(state) <= store.active.expiresDay ? store.active.nameVi : null;
  if (owned - 1 > 0) store.stock[formation.code] = owned - 1;
  else delete store.stock[formation.code];
  const today = dayNow(state);
  const cityId = cityNow(state);
  store.active = {
    code: formation.code,
    nameVi: formation.nameVi,
    cityId,
    bonus: cappedBonus(formation.bonus),
    deployedDay: today,
    expiresDay: today + formation.durationDays,
  };
  store.deployedCount += 1;
  logChronicle(state, `Bày trận: ${formation.nameVi}`, `${formation.nameVi} được bày, duy trì ${formation.durationDays} ngày.${replaced ? ` Thay thế ${replaced}.` : ''}`, cityId);
  return {
    ok: true,
    formationCode: formation.code,
    active: { ...store.active, bonus: { ...store.active.bonus } },
    message: `Bày ${formation.nameVi}, hiệu lực ${formation.durationDays} ngày.${replaced ? ` ${replaced} bị thay thế.` : ''}`,
    daysAdvanced: 0,
  };
}

/** Strictly read-only. Zeros when no array is active or it expired (`today > expiresDay`). */
export function getActiveFormationBonuses(state) {
  const empty = { active: false, code: null, expBonusPct: 0, abodeDefensePct: 0, heartDemonGuard: 0, combatPower: 0, daysLeft: 0 };
  const active = sanitizeActive(state?.player?.formations?.active);
  if (!active) return empty;
  const today = dayNow(state);
  if (today > active.expiresDay) return empty;
  return { active: true, code: active.code, ...active.bonus, daysLeft: active.expiresDay - today };
}

/** Read-only catalog summary: recipe, owned stock, craftability, and active array status. */
export function getFormationCatalogView(state) {
  const cityId = cityNow(state);
  const stock = state?.player?.formations?.stock;
  const bonuses = getActiveFormationBonuses(state);
  const entries = FORMATION_CODES.map((code) => {
    const f = FORMATION_DEFS[code];
    const check = checkCraft(state, f);
    const owned = isPlainObject(stock) ? toCount(stock[code]) : 0;
    return {
      code,
      nameVi: f.nameVi,
      descVi: f.descVi,
      minRealmTier: f.minRealmTier,
      qiCost: f.qiCost,
      durationDays: f.durationDays,
      bonus: { ...f.bonus },
      inputs: INPUT_SLOTS.map((slot) => ({
        slot,
        itemId: f[slot],
        nameVi: findItem(f[slot])?.nameVi ?? '',
        qty: 1,
        owned: bagQty(state, cityId, f[slot]),
      })),
      owned,
      canCraft: check.ok,
      craftBlockVi: check.ok ? null : check.message,
      canDeploy: owned > 0,
      isActive: bonuses.active && bonuses.code === code,
      commands: [`formation:craft:${code}`, `formation:deploy:${code}`],
    };
  });
  return { entries, active: bonuses, craftedCount: toCount(state?.player?.formations?.craftedCount), deployedCount: toCount(state?.player?.formations?.deployedCount) };
}

function statusMessageVi(state) {
  const b = getActiveFormationBonuses(state);
  if (!b.active) return 'Hiện không có trận bàn nào đang vận hành.';
  const parts = [];
  if (b.expBonusPct) parts.push(`+${b.expBonusPct}% tu vi`);
  if (b.abodeDefensePct) parts.push(`+${b.abodeDefensePct}% phòng thủ động phủ`);
  if (b.heartDemonGuard) parts.push(`hộ tâm ${b.heartDemonGuard}`);
  if (b.combatPower) parts.push(`+${b.combatPower} chiến lực`);
  return `${FORMATION_DEFS[b.code].nameVi} đang vận hành (${parts.join(', ')}), còn ${b.daysLeft} ngày.`;
}

function parseCommand(commandId) {
  const [verb, action, code] = String(commandId ?? '').split(':');
  return { verb, action, code: code ?? '' };
}

export function previewFormationCommand(state, commandId) {
  const { verb, action, code } = parseCommand(commandId);
  if (verb !== 'formation') return 'Lệnh trận bàn không hợp lệ.';
  if (action === 'status') return statusMessageVi(state);
  const f = findFormation(code);
  if (!f) return 'Lệnh trận bàn không hợp lệ.';
  if (action === 'craft') {
    const inputsVi = INPUT_SLOTS.map((slot) => `1 ${findItem(f[slot])?.nameVi ?? ''}`).join(', ');
    const check = checkCraft(state, f);
    return `Khắc ${f.nameVi}: tiêu hao ${inputsVi} và ${f.qiCost} linh khí.${check.ok ? '' : ` (${check.message})`}`;
  }
  if (action === 'deploy') {
    const owned = toCount(state?.player?.formations?.stock?.[f.code]);
    return `Bày ${f.nameVi}, hiệu lực ${f.durationDays} ngày (tồn ${owned}). Thay thế trận bàn đang vận hành nếu có.`;
  }
  return 'Lệnh trận bàn không hợp lệ.';
}

/** `formation:craft:<code>`, `formation:deploy:<code>`, `formation:status`. Returns `{ ok, message, ... }`. */
export function executeFormationCommand(state, commandId) {
  const { verb, action, code } = parseCommand(commandId);
  if (verb !== 'formation') return fail('formation.invalid', 'Lệnh trận bàn không hợp lệ.');
  if (action === 'craft') return craftFormation(state, code);
  if (action === 'deploy') return deployFormation(state, code);
  if (action === 'status') {
    return { ok: true, message: statusMessageVi(state), formations: getFormationCatalogView(state), daysAdvanced: 0 };
  }
  return fail('formation.invalid', 'Lệnh trận bàn không hợp lệ.');
}

/** Throws a domain error for engine callers that need failures as exceptions. */
export function requireFormationOk(res) {
  if (!res?.ok) throw new SimError(res?.code || 'formation.invalid', res?.message || 'Lệnh trận bàn không thành.');
  return res;
}
