/** Personal equipment slots, storage gear, and carry capacity. */
import { SimError } from '../core/state.js';
import { findItem } from './economy-data.js';

export const BASE_CARRY = 40;
export const RING_CARRY = 20;
export const BELT_CARRY = 30;
export const MOUNT_CARRY = 15;

export const EQUIP_SLOTS = [
  { key: 'sword', itemId: 16, label: 'Kiếm', effect: '+12 chiến lực' },
  { key: 'armor', itemId: 6, label: 'Giáp', effect: '+10 chiến lực, giảm mệt' },
  { key: 'mount', itemId: 7, label: 'Thú cưỡi', effect: 'Nhanh hơn 20%, +15 mang' },
  { key: 'incense', itemId: 8, label: 'Hương', effect: '+4 linh khí khi tĩnh tọa' },
  { key: 'pearl', itemId: 9, label: 'Châu', effect: '+20% thưởng bí cảnh' },
  { key: 'ring', itemId: 37, label: 'Nhẫn', effect: `+${RING_CARRY} sức mang` },
  { key: 'belt', itemId: 38, label: 'Đai', effect: `+${BELT_CARRY} sức mang` },
];

const SLOT_BY_ITEM = new Map(EQUIP_SLOTS.map((slot) => [slot.itemId, slot]));

function emptyEquipment() {
  return Object.fromEntries(EQUIP_SLOTS.map((slot) => [slot.key, null]));
}

function bagQty(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  const qty = bag[itemId] ?? bag[String(itemId)] ?? 0;
  return qty > 0 ? qty : 0;
}

function addBag(state, cityId, itemId, delta) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const next = bagQty(state, cityId, itemId) + delta;
  if (next < 0) throw new SimError('bag.insufficient', 'Trong túi không đủ món này.');
  if (next <= 0) {
    delete state.bag[cityId][itemId];
    delete state.bag[cityId][String(itemId)];
    return;
  }
  state.bag[cityId][itemId] = next;
}

function wearFromBag(state, slot, cityId) {
  if (bagQty(state, cityId, slot.itemId) < 1) return false;
  addBag(state, cityId, slot.itemId, -1);
  state.player.equipment[slot.key] = slot.itemId;
  return true;
}

/** Old saves kept gear active just by holding it. Wear those pieces once, then leave slots alone. */
export function ensureEquipment(state) {
  if (!state?.player) return emptyEquipment();
  const missing = !state.player.equipment || typeof state.player.equipment !== 'object';
  if (missing) state.player.equipment = emptyEquipment();
  for (const slot of EQUIP_SLOTS) {
    const worn = Number(state.player.equipment[slot.key]);
    state.player.equipment[slot.key] = worn === slot.itemId ? slot.itemId : null;
  }
  if (missing) {
    const cityId = state.player.currentCityId ?? 1;
    for (const slot of EQUIP_SLOTS) wearFromBag(state, slot, cityId);
  }
  return state.player.equipment;
}

export function slotForItem(itemId) {
  return SLOT_BY_ITEM.get(Number(itemId)) ?? null;
}

export function isEquipped(state, itemId) {
  const slot = slotForItem(itemId);
  if (!slot) return false;
  return ensureEquipment(state)[slot.key] === slot.itemId;
}

export function bagLoad(state) {
  const cityId = state?.player?.currentCityId ?? 1;
  const bag = state?.bag?.[cityId] ?? {};
  let total = 0;
  for (const qty of Object.values(bag)) {
    const n = Number(qty) || 0;
    if (n > 0) total += n;
  }
  return total;
}

export function storageCarryBonus(state) {
  const eq = ensureEquipment(state);
  let bonus = 0;
  if (eq.ring) bonus += RING_CARRY;
  if (eq.belt) bonus += BELT_CARRY;
  if (eq.mount) bonus += MOUNT_CARRY;
  return bonus;
}

export function personalCarryCapacity(state) {
  return BASE_CARRY + storageCarryBonus(state);
}

export function equipmentSignature(state) {
  const eq = ensureEquipment(state);
  return EQUIP_SLOTS.map((slot) => (eq[slot.key] ? '1' : '0')).join('');
}

export function equipmentView(state) {
  const eq = ensureEquipment(state);
  const load = bagLoad(state);
  const capacity = personalCarryCapacity(state);
  return {
    load,
    capacity,
    overweight: load > capacity,
    slots: EQUIP_SLOTS.map((slot) => {
      const item = findItem(slot.itemId);
      const equipped = eq[slot.key] === slot.itemId;
      return {
        key: slot.key,
        itemId: slot.itemId,
        label: slot.label,
        name: item?.nameVi ?? slot.label,
        effect: slot.effect,
        equipped,
        command: equipped ? { id: `unequip:${slot.key}`, label: 'Tháo' } : null,
      };
    }),
  };
}

export function previewEquipmentCommand(state, commandId) {
  ensureEquipment(state);
  const [verb, raw] = String(commandId || '').split(':');
  if (verb === 'equip') {
    const item = findItem(raw);
    const slot = slotForItem(raw);
    if (!item || !slot) throw new SimError('equip.item', 'Món này không trang bị được.');
    return `Trang bị ${item.nameVi} vào ô ${slot.label}. ${slot.effect}.`;
  }
  if (verb === 'unequip') {
    const slot = EQUIP_SLOTS.find((entry) => entry.key === raw);
    if (!slot) throw new SimError('equip.slot', 'Không có ô trang bị này.');
    const item = findItem(slot.itemId);
    return `Tháo ${item?.nameVi ?? slot.label} khỏi ô ${slot.label}, trả về túi.`;
  }
  throw new SimError('equip.command', 'Lệnh trang bị không hợp lệ.');
}

export function executeEquipmentCommand(state, commandId) {
  ensureEquipment(state);
  const cityId = state.player?.currentCityId ?? 1;
  const [verb, raw] = String(commandId || '').split(':');
  if (verb === 'equip') {
    const slot = slotForItem(raw);
    const item = findItem(raw);
    if (!slot || !item) throw new SimError('equip.item', 'Món này không trang bị được.');
    if (bagQty(state, cityId, slot.itemId) < 1) {
      throw new SimError('bag.insufficient', `Trong túi không có ${item.nameVi} để trang bị.`);
    }
    const previous = state.player.equipment[slot.key];
    if (previous) addBag(state, cityId, previous, 1);
    addBag(state, cityId, slot.itemId, -1);
    state.player.equipment[slot.key] = slot.itemId;
    return { message: `Đã trang bị ${item.nameVi}. ${slot.effect}.`, daysAdvanced: 0 };
  }
  if (verb === 'unequip') {
    const slot = EQUIP_SLOTS.find((entry) => entry.key === raw);
    if (!slot) throw new SimError('equip.slot', 'Không có ô trang bị này.');
    const worn = state.player.equipment[slot.key];
    if (!worn) throw new SimError('equip.empty', `Ô ${slot.label} đang trống.`);
    const item = findItem(worn);
    addBag(state, cityId, worn, 1);
    state.player.equipment[slot.key] = null;
    return { message: `Đã tháo ${item?.nameVi ?? slot.label} về túi.`, daysAdvanced: 0 };
  }
  throw new SimError('equip.command', 'Lệnh trang bị không hợp lệ.');
}
