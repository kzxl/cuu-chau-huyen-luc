import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { InventoryBag, bagQty } from '../core/inventory-bag.js';
import { getCelestialPhenomenon } from '../core/world-data.js';
import { WILD_LAIRS } from './bestiary-data.js';
import { findItem } from './economy-data.js';
import { hash32 } from './skills/catalog.js';

export const JUICE_TIERS = Object.freeze({
  normal: Object.freeze({ code: 'normal', nameVi: 'Thường', extraMods: 0, iiqBonusPct: 0, iirBonusPct: 0, itemId: null, fallbackCost: 0, ancientBias: false }),
  provoke: Object.freeze({ code: 'provoke', nameVi: 'Khích Sát', extraMods: 1, iiqBonusPct: 35, iirBonusPct: 35, itemId: 123, fallbackCost: 75, ancientBias: false }),
  blood_rite: Object.freeze({ code: 'blood_rite', nameVi: 'Huyết Tế', extraMods: 2, iiqBonusPct: 80, iirBonusPct: 80, itemId: 124, fallbackCost: 200, ancientBias: true }),
});

export const BESTIARY_MILESTONES = Object.freeze([5, 15, 30]);
export const TARGETABLE_FARM_ITEM_IDS = Object.freeze([45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 126, 127, 128, 129]);

const EMPTY_CELESTIAL = Object.freeze({ active: false, nameVi: '', extraMods: 0, iiqBonusPct: 0, bonusDropId: null });
const cityIdOf = (state) => state?.player?.currentCityId ?? 1;

export function computeBestiaryMastery(state, familyCode) {
  const prefix = `${String(familyCode ?? '')}_`;
  const entries = Object.values(state?.wilds?.bestiary ?? {});
  const kills = entries.reduce((sum, entry) => {
    const code = String(entry?.code ?? '');
    return sum + ((code === String(familyCode) || code.startsWith(prefix)) ? Math.max(0, Math.trunc(Number(entry?.kills) || 0)) : 0);
  }, 0);
  if (kills < 5) return { kills, tier: 0, nextMilestone: 5, damageBonusPct: 0, threatCutPct: 0, extraDropPct: 0, essenceBonusPct: 0, ancientBias: false, titleVi: 'Chưa quen' };
  if (kills < 15) return { kills, tier: 1, nextMilestone: 15, damageBonusPct: 5, threatCutPct: 5, extraDropPct: 0, essenceBonusPct: 0, ancientBias: false, titleVi: 'Hiểu Tập Tính' };
  if (kills < 30) return { kills, tier: 2, nextMilestone: 30, damageBonusPct: 5, threatCutPct: 5, extraDropPct: 15, essenceBonusPct: 0, ancientBias: false, titleVi: 'Thuần Thục Phẫu Yêu' };
  return { kills, tier: 3, nextMilestone: null, damageBonusPct: 5, threatCutPct: 5, extraDropPct: 15, essenceBonusPct: 10, ancientBias: true, titleVi: 'Khắc Tinh Tộc Yêu' };
}

export function getFarmJuiceTier(state) {
  return JUICE_TIERS[state?.player?.farmState?.juiceTier] ?? JUICE_TIERS.normal;
}

export function setFarmJuiceTier(state, tier) {
  if (!JUICE_TIERS[tier]) return false;
  if (!state.player) state.player = {};
  if (!state.player.farmState || typeof state.player.farmState !== 'object') state.player.farmState = {};
  state.player.farmState.juiceTier = tier;
  return true;
}

export function consumeFarmJuiceForRun(state) {
  const def = getFarmJuiceTier(state);
  if (def.code === 'normal') return def;
  try {
    const cityId = cityIdOf(state);
    if (bagQty(state, cityId, def.itemId) > 0) {
      InventoryBag.take(state, cityId, def.itemId, 1);
      return def;
    }
    if (Number(state?.ledger?.liquid) >= def.fallbackCost) {
      chargeLiquid(state, def.fallbackCost, 'FARM.JUICE', `Chuẩn bị ${def.nameVi}`, 'farm');
      return def;
    }
  } catch {
    return JUICE_TIERS.normal;
  }
  return JUICE_TIERS.normal;
}

export function getCelestialMutation(state) {
  try {
    const phenomenon = getCelestialPhenomenon(state?.clock?.dayIndex ?? 0);
    const code = String(phenomenon?.code ?? state?.clock?.celestial?.code ?? state?.clock?.celestialCode ?? '').toLowerCase();
    const nameVi = String(phenomenon?.nameVi ?? state?.clock?.celestial?.nameVi ?? '');
    if (code === 'blood_moon' || code === 'nine_star' || code === 'nine_stars' || /huyết nguyệt|cửu tinh liên châu/i.test(nameVi)) {
      return { active: true, nameVi, extraMods: 1, iiqBonusPct: 35, bonusDropId: 129 };
    }
  } catch { /* Invalid clock data has no active mutation. */ }
  return { ...EMPTY_CELESTIAL };
}

export function getTargetFarmItem(state) {
  const itemId = state?.player?.farmState?.targetItemId;
  return Number.isInteger(Number(itemId)) && TARGETABLE_FARM_ITEM_IDS.includes(Number(itemId)) ? Number(itemId) : null;
}

export function setTargetFarmItem(state, itemId) {
  if (itemId !== null && itemId !== 'clear' && !TARGETABLE_FARM_ITEM_IDS.includes(Number(itemId))) return false;
  if (!state.player) state.player = {};
  if (!state.player.farmState || typeof state.player.farmState !== 'object') state.player.farmState = {};
  state.player.farmState.targetItemId = itemId === null || itemId === 'clear' ? null : Number(itemId);
  return true;
}

export function rollTargetFarmBias(state, { seedKey, dropPool, defaultItemId } = {}) {
  const target = getTargetFarmItem(state);
  if (target === null || hash32(`farm_target:${state?.meta?.seed ?? 1}:${seedKey}`) % 100 >= 25) return defaultItemId;
  return (dropPool?.includes(target) || ([126, 127, 128, 129].includes(target) && (dropPool?.length ?? 0) > 0)) ? target : defaultItemId;
}

export function computePushDeeperScaling(step) {
  if (step === 4) return { chainMult: 1.25, extraMods: 1, lossLootPenalty: 0.5 };
  if (step >= 5) return { chainMult: 1.6, extraMods: 2, lossLootPenalty: 0.5 };
  return { chainMult: 1, extraMods: 0, lossLootPenalty: 0 };
}

export function previewFarmCommand(state, commandId) {
  try {
    const parts = String(commandId ?? '').split(':');
    if (parts[0] !== 'farm') return 'Lệnh canh tác không hợp lệ.';
    if (parts[1] === 'juice' && JUICE_TIERS[parts[2]]) return `Chọn ${JUICE_TIERS[parts[2]].nameVi} cho chuyến đi.`;
    if (parts[1] === 'target' && (parts[2] === 'clear' || TARGETABLE_FARM_ITEM_IDS.includes(Number(parts[2])))) return parts[2] === 'clear' ? 'Bỏ khóa vật phẩm săn tìm.' : `Khóa săn vật phẩm ${parts[2]}.`;
    if (parts[1] === 'patrol' && WILD_LAIRS.some((lair) => lair.code === parts[2])) return `Tuần tra ${WILD_LAIRS.find((lair) => lair.code === parts[2]).nameVi}.`;
    return 'Lệnh canh tác không hợp lệ.';
  } catch { return 'Lệnh canh tác không hợp lệ.'; }
}

function recordPatrolKill(state, lair) {
  if (!state.wilds || typeof state.wilds !== 'object') state.wilds = {};
  if (!state.wilds.bestiary || typeof state.wilds.bestiary !== 'object') state.wilds.bestiary = {};
  const code = lair.familyCode;
  const prev = state.wilds.bestiary[code];
  state.wilds.bestiary[code] = { ...(prev ?? {}), code, nameVi: prev?.nameVi ?? lair.bossNameVi, kills: Math.max(0, Math.trunc(Number(prev?.kills) || 0)) + 1, lastDay: state.clock?.dayIndex ?? 0 };
}

export function executeFarmCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':');
  const fail = (message) => ({ ok: false, message, daysAdvanced: 0 });
  if (parts[0] !== 'farm') return fail('Lệnh canh tác không hợp lệ.');
  if (parts[1] === 'juice' && JUICE_TIERS[parts[2]]) {
    setFarmJuiceTier(state, parts[2]);
    return { ok: true, message: `Đã chọn ${JUICE_TIERS[parts[2]].nameVi}.`, daysAdvanced: 0 };
  }
  if (parts[1] === 'target' && (parts[2] === 'clear' || setTargetFarmItem(state, Number(parts[2])))) {
    if (parts[2] === 'clear') setTargetFarmItem(state, null);
    return { ok: true, message: parts[2] === 'clear' ? 'Đã bỏ khóa vật phẩm.' : `Đã khóa vật phẩm ${parts[2]}.`, daysAdvanced: 0 };
  }
  if (parts[1] !== 'patrol') return fail('Lệnh canh tác không hợp lệ.');
  const lair = WILD_LAIRS.find((entry) => entry.code === parts[2]);
  if (!lair) return fail('Không tìm thấy hang ổ này.');
  if (!(state?.player?.avatar || (state?.cultivation?.realmTier ?? 0) >= 2)) return fail('Cần Avatar hoặc cảnh giới Trúc Cơ để tuần tra.');
  const fs = state.player.farmState ?? (state.player.farmState = {});
  fs.patrolCooldowns ??= {};
  const day = Math.max(0, Math.trunc(Number(state.clock?.dayIndex) || 0));
  const lastDay = fs.patrolCooldowns[lair.code];
  if (Number.isFinite(lastDay) && day - lastDay < 3) return fail('Hang ổ này cần thêm thời gian để hồi phục trước chuyến tuần tra tiếp theo.');
  const seed = `${state?.meta?.seed ?? 1}:${day}:${lair.code}`;
  const amount = 20 + hash32(`farm_patrol_liquid:${seed}`) % 31;
  const dropIds = Array.isArray(lair.dropIds) && lair.dropIds.length ? lair.dropIds : [45];
  const dropCount = 1 + hash32(`farm_patrol_count:${seed}`) % 2;
  const cityId = cityIdOf(state);
  try {
    payLiquid(state, amount, 'FARM.PATROL', `Tuần tra ${lair.nameVi}`, 'farm');
    for (let i = 0; i < dropCount; i += 1) InventoryBag.add(state, cityId, dropIds[hash32(`farm_patrol_drop:${seed}:${i}`) % dropIds.length], 1);
  } catch { return fail('Không đủ điều kiện nhận thưởng tuần tra.'); }
  fs.patrolCooldowns[lair.code] = day;
  recordPatrolKill(state, lair);
  return { ok: true, message: `Tuần tra ${lair.nameVi}: nhận ${amount} linh thạch và ${dropCount} yêu tài.`, daysAdvanced: 0 };
}

export function renderFarmMasterySection(state) {
  const rows = Object.values(JUICE_TIERS).map((tier) => ({ key: `juice:${tier.code}`, title: tier.nameVi, cells: ['Dẫn yêu', tier.nameVi, getFarmJuiceTier(state).code === tier.code ? 'Đang chọn' : ''], commands: [{ id: `farm:juice:${tier.code}`, label: `Chọn ${tier.nameVi}`, kind: tier.code === 'normal' ? 'Secondary' : 'Primary', requiresQuantity: false, hasPreview: true }] }));
  for (const itemId of TARGETABLE_FARM_ITEM_IDS) {
    const nameVi = findItem(itemId)?.nameVi || `Vật phẩm ${itemId}`;
    rows.push({ key: `target:${itemId}`, title: nameVi, cells: ['Săn tìm', nameVi, getTargetFarmItem(state) === itemId ? 'Đang khóa' : ''], commands: [{ id: `farm:target:${itemId}`, label: 'Khóa mục tiêu', kind: 'Secondary', requiresQuantity: false, hasPreview: true }] });
  }
  if (getTargetFarmItem(state) !== null) rows.push({ key: 'target:clear', title: 'Bỏ khóa mục tiêu', cells: ['Săn tìm', 'Bỏ khóa mục tiêu', ''], commands: [{ id: 'farm:target:clear', label: 'Bỏ khóa', kind: 'Secondary', requiresQuantity: false, hasPreview: true }] });
  const discovered = new Set((state?.wilds?.discoveredLairIds ?? []).map(Number));
  if (state?.player?.avatar || (state?.cultivation?.realmTier ?? 0) >= 2) for (const lair of WILD_LAIRS) if (discovered.has(Number(lair.id))) rows.push({ key: `patrol:${lair.code}`, title: lair.nameVi, cells: ['Tuần tra', lair.nameVi, 'Sẵn sàng'], commands: [{ id: `farm:patrol:${lair.code}`, label: 'Tuần tra', kind: 'Primary', requiresQuantity: false, hasPreview: true }] });
  return { heading: 'Tế Đàn Dẫn Yêu & Đồ Giám Tinh Thông', columns: ['Hệ thống', 'Mục tiêu', 'Trạng thái'], rows, viewMode: 'DefaultTable' };
}
