/** Kỳ trân: carried wonders that work passively. They hold no grade, socket, or natal bond, unlike worn gear. */
import { SimError } from '../core/state.js';
import { findItem } from './economy-data.js';
import { realmNameVi } from '../core/rank-ladder.js';

/** Each entry is one slot and the realm tier that opens it. */
export const TREASURE_SLOTS = [{ minRealmTier: 0 }, { minRealmTier: 0 }, { minRealmTier: 3 }];

export const TREASURES = [
  { itemId: 88, carry: 20, brewPct: 4 },
  { itemId: 89, brewPct: 8, brewQualityPct: 8 },
  { itemId: 90, carry: 25 },
  { itemId: 91, delvePct: 6, masterworkPct: 6 },
  { itemId: 92, daoHeart: 10, expPct: 3 },
  { itemId: 93, combat: 9 },
  { itemId: 94, combat: 5, delvePct: 8 },
  { itemId: 95, delvePct: 8, fatigueCutPct: 6 },
  { itemId: 96, combat: 5, fatigueCutPct: 8 },
  { itemId: 97, expPct: 6 },
  { itemId: 98, daoHeart: 5, meditationQi: 2 },
  { itemId: 99, meditationQi: 4, expPct: 5 },
  { itemId: 133, delvePct: 10, masterworkPct: 12 },
  { itemId: 134, meditationQi: 5, expPct: 8 },
];

function treasureEffectVi(t) {
  return [
    t.combat && `+${t.combat} chiến lực`,
    t.carry && `+${t.carry} sức mang`,
    t.meditationQi && `+${t.meditationQi} linh khí khi tĩnh tọa`,
    t.delvePct && `+${t.delvePct}% thưởng bí cảnh`,
    t.expPct && `+${t.expPct}% Tu Vi khi tu luyện`,
    t.daoHeart && `+${t.daoHeart} đạo tâm khi độ kiếp`,
    t.fatigueCutPct && `giảm ${t.fatigueCutPct}% mệt mỏi`,
    t.brewPct && `+${t.brewPct}% thành đan`,
    t.brewQualityPct && `+${t.brewQualityPct}% phẩm đan`,
    t.masterworkPct && `+${t.masterworkPct}% Tuyệt Phẩm khi rèn`,
  ].filter(Boolean).join(', ');
}

const TREASURE_BY_ITEM = new Map(TREASURES.map((t) => [t.itemId, { ...t, effect: treasureEffectVi(t) }]));

/** The kỳ trân with this item id, or null for any other item. */
export function findTreasure(itemId) {
  return TREASURE_BY_ITEM.get(Number(itemId)) ?? null;
}

/** One entry per slot. Reading never writes, so saves from before kỳ trân stay as they are. */
function slotsOf(state) {
  const raw = state?.player?.treasures;
  return TREASURE_SLOTS.map((_, index) => (Array.isArray(raw) ? findTreasure(raw[index]) : null));
}

export function wornTreasures(state) {
  return slotsOf(state).filter(Boolean);
}

/** Total of one numeric stat over the carried kỳ trân. */
export function treasureStat(state, stat) {
  return wornTreasures(state).reduce((sum, t) => sum + (t[stat] ?? 0), 0);
}

function lockedVi(state, index) {
  const tier = Number(state.cultivation?.realmTier) || 0;
  const need = TREASURE_SLOTS[index].minRealmTier;
  return tier < need ? `Cần ${realmNameVi(need)}` : null;
}

function bagOf(state) {
  return state.bag?.[state.player?.currentCityId ?? 1] ?? {};
}

function qtyInBag(state, itemId) {
  return Math.max(0, Number(bagOf(state)[itemId]) || 0);
}

function moveBag(state, itemId, delta) {
  const cityId = state.player.currentCityId ?? 1;
  state.bag ??= {};
  state.bag[cityId] ??= {};
  const next = qtyInBag(state, itemId) + delta;
  if (next > 0) state.bag[cityId][itemId] = next;
  else delete state.bag[cityId][itemId];
}

export function treasureView(state) {
  const worn = slotsOf(state);
  const wornIds = new Set(worn.filter(Boolean).map((t) => t.itemId));
  return worn.map((current, index) => {
    const locked = lockedVi(state, index);
    const choices = locked ? [] : TREASURES
      .filter((t) => !wornIds.has(t.itemId) && qtyInBag(state, t.itemId) > 0)
      .map((t) => {
        const item = findItem(t.itemId);
        return {
          itemId: t.itemId,
          icon: item.code,
          name: item.nameVi,
          effect: findTreasure(t.itemId).effect,
          command: { id: `equip:${t.itemId}:${index}`, label: current ? 'Đổi' : 'Mang' },
        };
      });
    const item = current ? findItem(current.itemId) : null;
    return {
      key: `treasure${index}`,
      label: `Kỳ trân ${index + 1}`,
      lockedVi: locked,
      itemId: item?.id ?? null,
      icon: item?.code ?? null,
      name: item?.nameVi ?? null,
      effect: current?.effect ?? null,
      equipped: Boolean(current),
      command: current ? { id: `unequip:treasure:${index}`, label: 'Tháo' } : null,
      choices,
    };
  });
}

/** Works out which slot `equip:<itemId>[:<slot>]` means, and refuses what cannot be done. */
function planEquip(state, rawItem, rawSlot) {
  const treasure = findTreasure(rawItem);
  const slots = slotsOf(state);
  if (slots.some((t) => t?.itemId === treasure.itemId)) {
    throw new SimError('equip.worn', `Đang mang ${findItem(treasure.itemId).nameVi} rồi.`);
  }
  let index;
  if (rawSlot === undefined) {
    index = slots.findIndex((t, i) => !t && !lockedVi(state, i));
    if (index < 0) throw new SimError('equip.treasure_full', 'Các ô kỳ trân đã đầy. Hãy tháo bớt hoặc chọn ô muốn đổi.');
  } else {
    index = Number(rawSlot);
    if (!TREASURE_SLOTS[index]) throw new SimError('equip.slot', 'Không có ô kỳ trân này.');
    const locked = lockedVi(state, index);
    if (locked) throw new SimError('equip.realm_locked', `Ô kỳ trân ${index + 1} chưa mở. ${locked}.`);
  }
  if (qtyInBag(state, treasure.itemId) < 1) {
    throw new SimError('bag.insufficient', `Trong túi không có ${findItem(treasure.itemId).nameVi} để mang.`);
  }
  return { treasure, index, replaced: slots[index] };
}

function wornAt(state, rawSlot) {
  const worn = slotsOf(state)[Number(rawSlot)];
  if (!worn) throw new SimError('equip.empty', 'Ô kỳ trân này đang trống.');
  return worn;
}

function writeSlot(state, index, itemId) {
  const slots = slotsOf(state).map((t) => t?.itemId ?? null);
  slots[index] = itemId;
  state.player.treasures = slots;
}

export function isTreasureCommand(commandId) {
  const [verb, raw] = String(commandId || '').split(':');
  return (verb === 'equip' && findTreasure(raw) !== null) || (verb === 'unequip' && raw === 'treasure');
}

export function previewTreasureCommand(state, commandId) {
  const [verb, raw, slot] = String(commandId).split(':');
  if (verb === 'unequip') return `Tháo ${findItem(wornAt(state, slot).itemId).nameVi}, trả về túi.`;
  const { treasure, index, replaced } = planEquip(state, raw, slot);
  const swap = replaced ? ` ${findItem(replaced.itemId).nameVi} trở về túi.` : '';
  return `Mang ${findItem(treasure.itemId).nameVi} ở ô kỳ trân ${index + 1}. ${treasure.effect}.${swap}`;
}

export function executeTreasureCommand(state, commandId) {
  const [verb, raw, slot] = String(commandId).split(':');
  if (verb === 'unequip') {
    const worn = wornAt(state, slot);
    writeSlot(state, Number(slot), null);
    moveBag(state, worn.itemId, 1);
    return { message: `Đã tháo ${findItem(worn.itemId).nameVi} về túi.`, daysAdvanced: 0 };
  }
  const { treasure, index, replaced } = planEquip(state, raw, slot);
  moveBag(state, treasure.itemId, -1);
  if (replaced) moveBag(state, replaced.itemId, 1);
  writeSlot(state, index, treasure.itemId);
  return { message: `Đã mang ${findItem(treasure.itemId).nameVi}. ${treasure.effect}.`, daysAdvanced: 0 };
}
