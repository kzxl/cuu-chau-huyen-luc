/** Personal equipment slots, storage gear, sockets, and carry capacity. */
import { SimError } from '../core/state.js';
import { addBagItem, bagQty } from '../core/inventory-bag.js';
import { isRecipeScrollItemId } from './recipe-scroll-catalog.js';
import { findItem } from './economy-data.js';
import { computeSocketBonuses, ensureSockets, getSlotSocketView } from './talisman-socketing.js';
import { ARTIFACT_GRADES, ARTIFACT_CHARGE_PER_TARGET_GRADE, MAX_ARTIFACT_GRADE, computeArtifactBonuses, ensureArtifactState } from './artifact-abode-wards.js';
import { computeWorkshopArtifactBonuses, syncWorkshopCachedBonuses } from './crafting-workshop.js';
import { executeTreasureCommand, isTreasureCommand, previewTreasureCommand, treasureStat, treasureView } from './treasures.js';
import { ensureGearMemory, purgeStowedGear, restoreGear, stowGear, stowedGrade } from './gear-memory.js';
import { consumeBagProvenance, ensureSlotProvenance, getSlotProvenance, registerCraftedProvenance, resaleMultiplierFor, setLegendStatus } from './gear-provenance.js';
import { buildChronicleView } from './weapon-chronicle.js';
import { FLAME_FUSIONS, WILD_FLAMES } from './flame-tribulation.js';
import { getGuildRank } from './guilds.js';

export const BASE_CARRY = 40;
export const RING_CARRY = 20;
export const BELT_CARRY = 30;
export const MOUNT_CARRY = 15;

/** `itemId` is the slot's ordinary piece: its outline marks an empty slot, and old saves knew no other. */
export const EQUIP_SLOTS = [
  { key: 'sword', itemId: 16, label: 'Binh khí' },
  { key: 'armor', itemId: 6, label: 'Giáp' },
  { key: 'mount', itemId: 7, label: 'Cước lực' },
  { key: 'incense', itemId: 8, label: 'Hương' },
  { key: 'pearl', itemId: 9, label: 'Châu kính' },
  { key: 'ring', itemId: 37, label: 'Nhẫn' },
  { key: 'belt', itemId: 38, label: 'Đai' },
];

/** Every wearable piece and what it gives while worn. Slots themselves give nothing. */
export const GEAR = [
  { itemId: 16, slot: 'sword', combat: 12 },
  { itemId: 64, slot: 'sword', combat: 8, delvePct: 10 },
  { itemId: 6, slot: 'armor', combat: 10, easesDefeat: true },
  { itemId: 65, slot: 'armor', combat: 6, meditationQi: 3, easesDefeat: true },
  { itemId: 7, slot: 'mount', swift: true, carry: MOUNT_CARRY },
  { itemId: 66, slot: 'mount', carry: 40 },
  { itemId: 8, slot: 'incense', meditationQi: 4 },
  { itemId: 67, slot: 'incense', meditationQi: 2, delvePct: 8 },
  { itemId: 9, slot: 'pearl', delvePct: 20 },
  { itemId: 68, slot: 'pearl', combat: 4, delvePct: 8 },
  { itemId: 37, slot: 'ring', carry: RING_CARRY },
  { itemId: 69, slot: 'ring', combat: 3, carry: 10 },
  { itemId: 38, slot: 'belt', carry: BELT_CARRY },
  { itemId: 70, slot: 'belt', combat: 3, carry: 15 },
  { itemId: 71, slot: 'sword', combat: 5, meditationQi: 3 },
  { itemId: 72, slot: 'sword', combat: 9, delvePct: 4 },
  { itemId: 73, slot: 'sword', combat: 14 },
  { itemId: 74, slot: 'sword', combat: 8, easesDefeat: true },
  { itemId: 75, slot: 'sword', combat: 11, delvePct: 6 },
  { itemId: 76, slot: 'sword', combat: 18 },
  { itemId: 77, slot: 'sword', combat: 6 },
  { itemId: 78, slot: 'armor', combat: 2, meditationQi: 6, easesDefeat: true },
  { itemId: 79, slot: 'armor', combat: 13, easesDefeat: true },
  { itemId: 80, slot: 'mount', swift: true, meditationQi: 2, carry: 5 },
  { itemId: 81, slot: 'mount', carry: 28 },
  { itemId: 82, slot: 'mount', swift: true, carry: 25, delvePct: 6 },
  { itemId: 83, slot: 'mount', swift: true, combat: 4 },
  { itemId: 84, slot: 'pearl', combat: 7, delvePct: 5 },
  { itemId: 85, slot: 'pearl', meditationQi: 2, delvePct: 6 },
  { itemId: 86, slot: 'belt', meditationQi: 3, carry: 10 },
  { itemId: 87, slot: 'belt', combat: 5, delvePct: 6 },
  { itemId: 125, slot: 'pearl', combat: 5, delvePct: 8 },
  { itemId: 130, slot: 'sword', combat: 20, easesDefeat: true },
  { itemId: 131, slot: 'sword', combat: 15, delvePct: 8 },
  { itemId: 132, slot: 'ring', combat: 6, carry: 25 },
  { itemId: 135, slot: 'belt', combat: 8, carry: 35 },
  { itemId: 136, slot: 'armor', combat: 16, meditationQi: 5, easesDefeat: true },
  { itemId: 137, slot: 'sword', combat: 14, delvePct: 10 },
];

function gearEffectVi(gear) {
  return [
    gear.combat && `+${gear.combat} chiến lực`,
    gear.easesDefeat && 'giảm mệt khi thua',
    gear.swift && 'đường bộ nhanh hơn 20%',
    gear.carry && `+${gear.carry} sức mang`,
    gear.meditationQi && `+${gear.meditationQi} linh khí khi tĩnh tọa`,
    gear.delvePct && `+${gear.delvePct}% thưởng bí cảnh`,
  ].filter(Boolean).join(', ');
}

const SLOT_BY_KEY = new Map(EQUIP_SLOTS.map((slot) => [slot.key, slot]));
const GEAR_BY_ITEM = new Map(GEAR.map((gear) => [gear.itemId, { ...gear, label: SLOT_BY_KEY.get(gear.slot).label, effect: gearEffectVi(gear) }]));

/** The piece with this item id, or null when the item cannot be worn. */
export function findGear(itemId) {
  return GEAR_BY_ITEM.get(Number(itemId)) ?? null;
}

function emptyEquipment() {
  return Object.fromEntries(EQUIP_SLOTS.map((slot) => [slot.key, null]));
}

function addBag(state, cityId, itemId, delta) {
  addBagItem(state, cityId, itemId, delta, 'Trong túi không đủ món này.');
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
    state.player.equipment[slot.key] = findGear(worn)?.slot === slot.key ? worn : null;
  }
  if (missing) {
    const cityId = state.player.currentCityId ?? 1;
    for (const slot of EQUIP_SLOTS) wearFromBag(state, slot, cityId);
  }
  ensureGearMemory(state, EQUIP_SLOTS);
  reconcileGearCopies(state);
  return state.player.equipment;
}

/** The slot a wearable item goes into, with that item's own effect. */
export function slotForItem(itemId) {
  const gear = findGear(itemId);
  return gear ? { key: gear.slot, itemId: gear.itemId, label: gear.label, effect: gear.effect } : null;
}

export function isEquipped(state, itemId) {
  const gear = findGear(itemId);
  if (!gear) return false;
  return ensureEquipment(state)[gear.slot] === gear.itemId;
}

/** Everything worn right now, in slot order. */
export function wornGear(state) {
  const eq = ensureEquipment(state);
  return EQUIP_SLOTS.map((slot) => findGear(eq[slot.key])).filter(Boolean);
}

/** Total of one numeric stat over the worn pieces and the carried kỳ trân. */
export function wornGearStat(state, stat) {
  return wornGear(state).reduce((sum, gear) => sum + (gear[stat] ?? 0), treasureStat(state, stat));
}

/** Only some mounts shorten the road. */
export function hasSwiftMount(state) {
  return Boolean(findGear(ensureEquipment(state).mount)?.swift);
}

export function bagLoad(state) {
  const cityId = state?.player?.currentCityId ?? 1;
  const bag = state?.bag?.[cityId] ?? {};
  let total = 0;
  for (const [itemId, qty] of Object.entries(bag)) {
    if (isRecipeScrollItemId(itemId)) continue;
    const n = Number(qty) || 0;
    if (n > 0) total += n;
  }
  return total;
}

export function storageCarryBonus(state) {
  return wornGearStat(state, 'carry');
}

export function personalCarryCapacity(state) {
  return BASE_CARRY + storageCarryBonus(state) + computeSocketBonuses(state).carryBonus + computeArtifactBonuses(state).carryBonus + computeWorkshopArtifactBonuses(state).carryBonus;
}

/**
 * Read-only lifelong weapon DTO of a worn slot: `chronicle` (Binh Lịch, only when the worn piece has a matching
 * provenance record) and `ascension` (refinement summary). Empty for an empty slot. Never mutates state.
 */
function lifelongWeaponView(state, slotKey, worn, grade, isNatal, baseName) {
  if (!worn) return {};
  const raw = getSlotProvenance(state, slotKey);
  const record = raw && Number(raw.itemId) === Number(worn.itemId) ? raw : null;
  const safeGrade = Math.max(0, Math.min(MAX_ARTIFACT_GRADE, Math.trunc(Number(grade) || 0)));
  const nextGrade = safeGrade < MAX_ARTIFACT_GRADE ? safeGrade + 1 : null;
  const chronicle = record ? buildChronicleView(record, safeGrade, baseName) : null;
  const cityId = state.player?.currentCityId ?? 1;
  const devourChoices = slotKey === 'sword'
    ? GEAR.filter((gear) => slotForItem(gear.itemId) && bagQty(state, cityId, gear.itemId) > 0)
      .slice(0, 5)
      .map((gear) => {
        const item = findItem(gear.itemId);
        const itemGrade = Math.max(0, Math.min(MAX_ARTIFACT_GRADE, Math.trunc(Number(stowedGrade(state, gear.itemId)) || 0)));
        return { itemId: gear.itemId, nameVi: item?.nameVi ?? `Vật phẩm #${gear.itemId}`, qty: bagQty(state, cityId, gear.itemId), grade: itemGrade, kiUanGain: 20 + itemGrade * 40 };
      })
    : undefined;
  return {
    ...(chronicle ? { chronicle } : {}),
    ascension: {
      grade: safeGrade,
      gradeNameVi: ARTIFACT_GRADES[safeGrade]?.nameVi ?? null,
      nextGrade,
      nextGradeNameVi: nextGrade != null ? ARTIFACT_GRADES[nextGrade]?.nameVi ?? null : null,
      kiUan: chronicle?.kiUan ?? 0,
      kiUanCost: nextGrade != null ? ARTIFACT_CHARGE_PER_TARGET_GRADE * nextGrade : null,
      canRefine: safeGrade < MAX_ARTIFACT_GRADE,
      isNatal: Boolean(isNatal),
      scarsCount: chronicle?.scars.length ?? 0,
      thunderScars: chronicle?.thunderScars ?? 0,
      ...(devourChoices ? { devourChoices } : {}),
    },
  };
}

export function equipmentView(state) {
  const eq = ensureEquipment(state);
  ensureSockets(state);
  const artifacts = ensureArtifactState(state);
  const socketBonuses = computeSocketBonuses(state);
  const load = bagLoad(state);
  const capacity = personalCarryCapacity(state);
  return {
    load,
    capacity,
    overweight: load > capacity,
    activeRunewords: socketBonuses.activeRunewords,
    socketBonuses,
    natalSlot: artifacts.natalSlot,
    treasures: treasureView(state),
    figure: state.player?.gender === 'female' ? 'player_female' : 'player_male',
    slots: EQUIP_SLOTS.map((slot) => {
      const worn = findGear(eq[slot.key]);
      const equipped = Boolean(worn);
      const cityId = state.player?.currentCityId ?? 1;
      const choices = GEAR
        .filter((gear) => gear.slot === slot.key && gear.itemId !== worn?.itemId && bagQty(state, cityId, gear.itemId) > 0)
        .map((gear) => {
          const item = findItem(gear.itemId);
          const grade = stowedGrade(state, gear.itemId);
          return {
            itemId: gear.itemId,
            icon: item?.code ?? null,
            name: item?.nameVi ?? slot.label,
            effect: findGear(gear.itemId).effect,
            gradeNameVi: grade > 0 ? ARTIFACT_GRADES[grade]?.nameVi ?? null : null,
            command: { id: `equip:${gear.itemId}`, label: equipped ? 'Đổi' : 'Trang bị' },
          };
        });
      const shown = findItem(worn?.itemId ?? choices[0]?.itemId ?? slot.itemId);
      const grade = artifacts.grades?.[slot.key] ?? 0;
      const gradeDef = ARTIFACT_GRADES[grade] ?? ARTIFACT_GRADES[0];
      return {
        key: slot.key,
        itemId: shown?.id ?? slot.itemId,
        icon: shown?.code ?? null,
        label: slot.label,
        name: shown?.nameVi ?? slot.label,
        // A slot has no stats of its own: only the worn item brings an effect.
        effect: worn?.effect ?? null,
        equipped,
        grade,
        gradeNameVi: gradeDef.nameVi,
        isNatal: equipped && artifacts.natalSlot === slot.key,
        ...lifelongWeaponView(state, slot.key, worn, grade, artifacts.natalSlot === slot.key, shown?.nameVi ?? null),
        sockets: getSlotSocketView(state, slot.key),
        command: equipped ? { id: `unequip:${slot.key}`, label: 'Tháo' } : choices[0]?.command ?? null,
        choices,
      };
    }),
  };
}

/** A piece whose thunder tribulation is still pending has to stay on: the outcome is written to its slot. */
function assertNoPendingTribulation(state, slotKey) {
  if (state.player.flameTrib?.pendingArtifactTrib?.slotKey === slotKey && state.player.equipment[slotKey] != null) {
    throw new SimError('equip.tribulation', 'Pháp bảo này đang chờ lôi kiếp. Hãy hộ kiếp xong rồi mới tháo hoặc đổi.');
  }
}

/** Put the worn piece back into the bag, together with everything it has gained. */
function takeOff(state, slotKey, cityId) {
  const worn = state.player.equipment[slotKey];
  if (!worn) return;
  addBag(state, cityId, worn, 1);
  const provenance = state.player.gearProvenance?.slots?.[slotKey];
  if (provenance?.instanceId) setLegendStatus(state, provenance.instanceId, 'bag');
  stowGear(state, slotKey, worn);
  state.player.equipment[slotKey] = null;
}

/**
 * The one cleanup call for copies of an item leaving the bag (salvage, deconstruct, sell):
 * drops stowed upgrades and crafted provenance beyond the copies that remain.
 */
export function discardGearCopies(state, itemId, remainingBagQty, opts = {}) {
  const droppedStowed = purgeStowedGear(state, itemId, remainingBagQty, opts);
  const droppedProvenance = consumeBagProvenance(state, itemId, remainingBagQty, opts);
  return { droppedStowed, droppedProvenance };
}

/**
 * One-line hook for any path that just took copies of `itemId` out of the player's possession
 * (market sell, salvage, deconstruct): trims stowed upgrades and crafted provenance to the copies still owned.
 */
export function afterGearRemoved(state, itemId, opts = {}) {
  if (!findGear(itemId)) return { droppedStowed: [], droppedProvenance: [] };
  return discardGearCopies(state, itemId, ownedUnwornCopies(state, itemId), { preferFresh: true, ...opts });
}

function activeFlameNameVi(state) {
  const code = state.player?.flameTrib?.activeWildFlame;
  if (!code) return null;
  return [...WILD_FLAMES, ...FLAME_FUSIONS].find((flame) => flame.code === code)?.nameVi ?? null;
}

/**
 * One-line hook for the forge completion path: queues maker provenance for each forged wearable copy,
 * reading forge tier, forger guild rank and the active Heavenly Flame from state (which decide the master seal).
 */
export function registerForgedGear(state, itemId, qty = 1, { isMasterwork = false, initialGrade = 0 } = {}) {
  if (!findGear(itemId)) return [];
  const count = Math.max(0, Math.trunc(Number(qty) || 0));
  const cityId = state.player?.currentCityId ?? null;
  const shared = {
    itemId: Number(itemId),
    qualityCode: isMasterwork ? 'masterwork' : 'standard',
    forgeTier: Math.trunc(Number(state.player?.workshop?.forgeTier) || 0),
    guildRank: getGuildRank(state, 'forger_guild'),
    flameNameVi: activeFlameNameVi(state),
    cityId,
    makerName: state.player?.name ?? null,
    initialGrade,
  };
  return Array.from({ length: count }, () => registerCraftedProvenance(state, shared));
}

const qtyIn = (store, itemId) => Math.max(0, Number(store?.[itemId] ?? store?.[String(itemId)] ?? 0) || 0);

/** Unworn copies the player still owns anywhere: every city bag, every warehouse, and caravan cargo in transit. */
export function ownedUnwornCopies(state, itemId) {
  const id = Number(itemId);
  let total = 0;
  for (const bag of Object.values(state.bag ?? {})) total += qtyIn(bag, id);
  for (const warehouse of Object.values(state.warehouses ?? {})) total += qtyIn(warehouse?.items, id);
  for (const caravan of Array.isArray(state.caravans) ? state.caravans : []) {
    if (Number(caravan?.cargoItemId) === id) total += Math.max(0, Number(caravan.cargoQty) || 0);
  }
  return total;
}

/**
 * Safety net for removal paths that do not call `discardGearCopies` themselves (market sell, salvage, deconstruct):
 * stowed upgrades and crafted provenance never exceed the unworn copies still owned.
 */
export function reconcileGearCopies(state) {
  const player = state?.player;
  if (!player) return [];
  const ids = new Set([
    ...Object.keys(player.gearMemory?.stowed ?? {}),
    ...Object.keys(player.gearMemory?.items ?? {}),
    ...Object.keys(player.gearProvenance?.bagQueue ?? {}),
  ]);
  const touched = [];
  for (const key of ids) {
    const id = Number(key);
    if (!Number.isInteger(id) || id <= 0) continue;
    const stowed = player.gearMemory?.stowed?.[key];
    const stowedN = Array.isArray(stowed) ? stowed.length : (player.gearMemory?.items?.[key] ? 1 : 0);
    const queued = player.gearProvenance?.bagQueue?.[key];
    const queuedN = Array.isArray(queued) ? queued.length : 0;
    const owned = ownedUnwornCopies(state, id);
    if (stowedN + queuedN <= owned) continue;
    discardGearCopies(state, id, owned, { preferFresh: true });
    touched.push(id);
  }
  return touched;
}

/**
 * Sale proceeds for `qty` copies at `unitPrice`. Plain copies go first (matching `discardGearCopies` with
 * `preferFresh`); only when the sale reaches into upgraded or renowned copies are their resale multipliers paid.
 * Returns `{ total, bonus, upgradedSold, warnVi }` so the market can quote and warn before destroying an upgraded piece.
 */
export function gearSaleQuote(state, itemId, qty, unitPrice) {
  const id = Number(itemId);
  const count = Math.max(0, Math.trunc(Number(qty) || 0));
  const unit = Math.max(0, Number(unitPrice) || 0);
  const base = Math.round(unit * count);
  if (!findGear(id) || count === 0) return { total: base, bonus: 0, upgradedSold: 0, warnVi: '' };
  const memory = state.player?.gearMemory;
  const stowed = Array.isArray(memory?.stowed?.[id]) ? memory.stowed[id] : [];
  const queued = state.player?.gearProvenance?.bagQueue?.[id] ?? [];
  const multipliers = [
    ...stowed.map((record) => resaleMultiplierFor(record?.provenance, record?.grade)),
    ...queued.map((record) => resaleMultiplierFor(record, record?.initialGrade)),
  ].sort((a, b) => a - b);
  const plain = Math.max(0, ownedUnwornCopies(state, id) - multipliers.length);
  const reached = multipliers.slice(0, Math.max(0, count - plain));
  const bonus = reached.reduce((sum, mult) => sum + Math.round(unit * (mult - 1)), 0);
  const upgradedSold = reached.filter((mult) => mult > 1).length;
  const warnVi = upgradedSold > 0 ? ` Cảnh báo: bán cả ${upgradedSold} món đã tế luyện hoặc lưu danh (+${bonus} linh thạch giá trị).` : '';
  return { total: base + bonus, bonus, upgradedSold, warnVi };
}

export function previewEquipmentCommand(state, commandId) {
  if (isTreasureCommand(commandId)) return previewTreasureCommand(state, commandId);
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
    const item = findItem(state.player.equipment[slot.key]);
    return `Tháo ${item?.nameVi ?? slot.label} khỏi ô ${slot.label}, trả về túi.`;
  }
  throw new SimError('equip.command', 'Lệnh trang bị không hợp lệ.');
}

export function executeEquipmentCommand(state, commandId) {
  if (isTreasureCommand(commandId)) return executeTreasureCommand(state, commandId);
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
    if (state.player.equipment[slot.key] === slot.itemId) throw new SimError('equip.worn', `Đang mang ${item.nameVi} rồi.`);
    assertNoPendingTribulation(state, slot.key);
    takeOff(state, slot.key, cityId);
    addBag(state, cityId, slot.itemId, -1);
    state.player.equipment[slot.key] = slot.itemId;
    restoreGear(state, slot.key, slot.itemId);
    ensureSlotProvenance(state, slot.key, slot.itemId);
    syncWorkshopCachedBonuses(state);
    return { message: `Đã trang bị ${item.nameVi}. ${slot.effect}.`, daysAdvanced: 0 };
  }
  if (verb === 'unequip') {
    const slot = EQUIP_SLOTS.find((entry) => entry.key === raw);
    if (!slot) throw new SimError('equip.slot', 'Không có ô trang bị này.');
    const worn = state.player.equipment[slot.key];
    if (!worn) throw new SimError('equip.empty', `Ô ${slot.label} đang trống.`);
    const item = findItem(worn);
    assertNoPendingTribulation(state, slot.key);
    takeOff(state, slot.key, cityId);
    syncWorkshopCachedBonuses(state);
    return { message: `Đã tháo ${item?.nameVi ?? slot.label} về túi.`, daysAdvanced: 0 };
  }
  throw new SimError('equip.command', 'Lệnh trang bị không hợp lệ.');
}
