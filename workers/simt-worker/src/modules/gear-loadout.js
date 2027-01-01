/**
 * The cultivation half of the equipment figure: the bonded treasure held at the dantian and the row of
 * cultivation methods. Read-only views for the Hanh Trang screen; the commands belong to their own modules.
 * Pure ES2022 module.
 */
import { CULTIVATION_TIERS } from '../core/world-data.js';
import { ARTIFACT_GRADES, BOND_FEE, BOND_QI_COST, ensureArtifactState, rebondCostVi } from './artifact-abode-wards.js';
import { computeWorkshopArtifactBonuses, ensureWorkshopState } from './crafting-workshop.js';
import { buildCultivationMethodsView } from './cultivation-methods.js';
import { findItem } from './economy-data.js';
import { slotForItem, wornGear } from './equipment.js';
import { natalItemId, stowedGrade } from './gear-memory.js';
import { getSlotProvenance } from './gear-provenance.js';
import { deriveWeaponTitle, displayName as weaponDisplayName } from './weapon-chronicle.js';

const MAX_AUX_SLOTS = 4;

/** Provenance of the natal piece: the slot's record when worn, else the stowed natal copy (top copy as fallback). */
function natalProvenance(state, slotKey, itemId, worn) {
  if (worn) {
    const record = getSlotProvenance(state, slotKey);
    return record && Number(record.itemId) === Number(itemId) ? record : null;
  }
  const stack = state.player?.gearMemory?.stowed?.[String(Number(itemId))];
  if (!Array.isArray(stack) || stack.length === 0) return null;
  const copy = stack.find((entry) => entry?.natal) ?? stack[stack.length - 1];
  const record = copy?.provenance;
  return record && typeof record === 'object' && !Array.isArray(record) ? record : null;
}

/** The dantian slot. A bonded treasure left in the bag stays bonded but gives nothing. */
export function buildNatalView(state) {
  const artifacts = ensureArtifactState(state);
  const workshop = ensureWorkshopState(state);
  const itemId = natalItemId(state);
  const item = findItem(itemId);
  const slot = slotForItem(itemId);
  const worn = Boolean(slot) && state.player.equipment?.[slot.key] === itemId;
  const grade = !slot ? 0 : worn ? artifacts.grades[slot.key] ?? 0 : stowedGrade(state, itemId);
  const bonuses = computeWorkshopArtifactBonuses(state);
  const spiritLevel = workshop.natalSpiritLevel;
  const priceVi = (state.cultivation?.spiritQi ?? 0) >= BOND_QI_COST ? `${BOND_QI_COST} linh khí` : `${BOND_FEE} linh thạch`;
  const record = slot ? natalProvenance(state, slot.key, itemId, worn) : null;
  return {
    itemId: slot ? itemId : null,
    icon: slot ? item?.code ?? null : null,
    name: slot ? item?.nameVi ?? slot.label : null,
    ...(record ? { displayNameVi: weaponDisplayName(record, grade, item?.nameVi ?? null), titleVi: deriveWeaponTitle(record, grade) } : {}),
    slotLabel: slot?.label ?? null,
    worn,
    gradeNameVi: slot ? ARTIFACT_GRADES[grade]?.nameVi ?? null : null,
    spiritLevel,
    spiritElement: workshop.natalSpiritElement,
    spiritCombat: worn ? bonuses.spiritCombatBonus : 0,
    resonance: bonuses.spiritResonance ? 'Khí Tâm Hợp Nhất: +3 chiến lực, +3 Đạo Tâm' : null,
    choices: wornGear(state).filter((gear) => gear.itemId !== itemId).map((gear) => ({
      itemId: gear.itemId,
      icon: findItem(gear.itemId)?.code ?? null,
      name: findItem(gear.itemId)?.nameVi ?? gear.label,
      priceVi,
      lossVi: rebondCostVi(state, gear.slot),
      command: { id: `artifact:bond:${gear.slot}`, label: 'Luyện bản mệnh' },
    })),
  };
}

function methodChoice(method, verb, label) {
  return {
    code: method.code,
    name: method.nameVi,
    element: method.elementVi,
    layer: method.layer,
    effect: method.statsVi,
    command: { id: `method:${verb}:${method.code}`, label },
  };
}

/** One main method and four supporting ones; training and affixes stay on the Dao Phap screen. */
export function buildMethodSlots(state) {
  const view = buildCultivationMethodsView(state);
  const open = view.maxAuxSlots;
  const describe = (method) => (method ? {
    code: method.code,
    name: method.nameVi,
    element: method.elementVi,
    layer: method.layer,
    effect: method.statsVi,
    command: { id: `method:unequip:${method.code}`, label: 'Tháo' },
  } : null);
  const primary = {
    key: 'method-primary',
    label: 'Chủ tu',
    isPrimary: true,
    lockedVi: null,
    method: describe(view.primary),
    choices: [...view.aux, ...view.reserve].map((m) => methodChoice(m, 'equip_primary', 'Đặt Chủ tu')),
  };
  const aux = Array.from({ length: MAX_AUX_SLOTS }, (_, index) => {
    const method = view.aux[index] ?? null;
    const isOpen = index < open;
    return {
      key: `method-aux-${index}`,
      label: `Phụ tu ${index + 1}`,
      isPrimary: false,
      lockedVi: isOpen ? null : `${CULTIVATION_TIERS.find((t) => t.tier === index + 1)?.nameVi ?? `Bậc ${index + 1}`} mở`,
      method: describe(method),
      // The first method belongs in the main slot, where it works at full strength.
      choices: isOpen && !method && view.primary ? view.reserve.map((m) => methodChoice(m, 'equip_aux', 'Lắp Phụ tu')) : [],
    };
  });
  return { slots: [primary, ...aux], learnedCount: view.learnedCount };
}
