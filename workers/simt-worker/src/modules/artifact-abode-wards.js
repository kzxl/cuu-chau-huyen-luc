/** Natal artifact bonding, grade refinement, and abode ward talismans. Pure ES2022 module. */
import { chargeLiquid } from '../core/ledger.js';
import { SimError, ensureCultivationState } from '../core/state.js';
import { logChronicle } from '../core/state-utils.js';
import { CULTIVATION_TIERS } from '../core/world-data.js';
import { findItem } from './economy-data.js';
import { EQUIP_SLOTS, slotForItem } from './equipment.js';
import { queueArtifactTribulation } from './flame-tribulation.js';
import { natalItemId, setNatalItem } from './gear-memory.js';
import { awardGuildXp } from './guilds.js';

export const ARTIFACT_SLOT_KEYS = ['sword', 'armor', 'mount', 'incense', 'pearl', 'ring', 'belt'];
export const MAX_ARTIFACT_GRADE = 4;
export const BOND_QI_COST = 15;
export const BOND_FEE = 80;
export const NATAL_SCALE = 1.3;
export const NATAL_BASE_COMBAT = 4;
/** Breaking the bond with one treasure to bond another. */
export const REBOND_SPIRIT_LOSS = 2;
export const REBOND_HEART_DEMON = 12;
export const REBOND_FOUNDATION_LOSS = 5;

export const ARTIFACT_GRADES = Object.freeze([
  { grade: 0, code: 'mortal', nameVi: 'Phàm Phẩm', combat: 0, carry: 0, extraSocket: 0, fee: 0, qiCost: 0, minRealmTier: 0, reqMaterials: [] },
  { grade: 1, code: 'yellow', nameVi: 'Hoàng Phẩm', combat: 6, carry: 0, extraSocket: 0, fee: 120, qiCost: 10, minRealmTier: 0, reqMaterials: [{ itemIds: [46, 13], qty: 2 }] },
  { grade: 2, code: 'mystic', nameVi: 'Huyền Phẩm', combat: 14, carry: 5, extraSocket: 0, fee: 260, qiCost: 20, minRealmTier: 1, reqMaterials: [{ itemIds: [52, 14], qty: 1 }, { itemIds: [48, 15], qty: 1 }] },
  { grade: 3, code: 'earth', nameVi: 'Địa Phẩm', combat: 24, carry: 10, extraSocket: 1, fee: 480, qiCost: 35, minRealmTier: 2, reqMaterials: [{ itemIds: [53, 44, 15], qty: 1 }, { itemIds: [54, 35, 14], qty: 1 }] },
  { grade: 4, code: 'heaven', nameVi: 'Thiên Phẩm', combat: 38, carry: 18, extraSocket: 1, fee: 820, qiCost: 50, minRealmTier: 3, reqMaterials: [{ itemIds: [55, 36, 19], qty: 1 }, { itemIds: [44, 9], qty: 1 }] },
]);

export const ABODE_WARD_TALISMANS = Object.freeze({
  39: {
    itemId: 39, code: 'flame_slayer_ward', nameVi: 'Ly Hỏa Tru Ma Trận', durationDays: 30,
    expMultBonus: 0.25, herbMultBonus: 0, ambushReductionPct: 35, daoHeartBonus: 0, smuggleRiskReductionPct: 0,
    descVi: 'Ly hỏa vây kín động phủ, thiêu tà ma lẻn vào và hun nóng linh khí tu luyện.',
  },
  40: {
    itemId: 40, code: 'thunder_aegis_ward', nameVi: 'Cửu Tiêu Lôi Giới Trận', durationDays: 30,
    expMultBonus: 0.15, herbMultBonus: 0, ambushReductionPct: 75, daoHeartBonus: 6, smuggleRiskReductionPct: 0,
    descVi: 'Lôi võng chín tầng trời phủ đỉnh núi, kẻ địch tập kích đa phần tan thành tro.',
  },
  41: {
    itemId: 41, code: 'tortoise_sanctuary_ward', nameVi: 'Huyền Vũ Hộ Sơn Trận', durationDays: 30,
    expMultBonus: 0.10, herbMultBonus: 0.15, ambushReductionPct: 60, daoHeartBonus: 8, smuggleRiskReductionPct: 0,
    descVi: 'Mai rùa huyền vũ hiện bóng trên sơn môn, giữ vững đạo tâm và che chở dược viên.',
  },
  42: {
    itemId: 42, code: 'wind_veil_ward', nameVi: 'Ngự Phong Độn Ảnh Trận', durationDays: 30,
    expMultBonus: 0.10, herbMultBonus: 0.35, ambushReductionPct: 30, daoHeartBonus: 0, smuggleRiskReductionPct: 10,
    descVi: 'Gió núi xóa dấu vết động phủ, linh thảo mọc tốt và thương lộ ít bị dòm ngó.',
  },
  43: {
    itemId: 43, code: 'spirit_vein_ward', nameVi: 'Tụ Linh Tiên Mạch Trận', durationDays: 30,
    expMultBonus: 0.45, herbMultBonus: 0.20, ambushReductionPct: 20, daoHeartBonus: 4, smuggleRiskReductionPct: 0,
    descVi: 'Dẫn tiên mạch dưới lòng đất hội tụ về trận nhãn, tu vi tăng tiến như nước chảy.',
  },
});

const WARD_IDS = Object.keys(ABODE_WARD_TALISMANS).map(Number);
let _slotByKey = null;
function slotMap() {
  return (_slotByKey ??= new Map(EQUIP_SLOTS.map((slot) => [slot.key, slot])));
}

function emptyGrades() {
  return Object.fromEntries(ARTIFACT_SLOT_KEYS.map((key) => [key, 0]));
}

function clampGrade(value) {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(MAX_ARTIFACT_GRADE, n);
}

function dayNow(state) {
  return Math.trunc(Number(state?.clock?.dayIndex) || 0);
}

function cityNow(state) {
  return state?.player?.currentCityId ?? 1;
}

function bagQty(state, cityId, itemId) {
  const bag = state?.bag?.[cityId];
  if (!bag) return 0;
  const qty = Number(bag[itemId] ?? bag[String(itemId)] ?? 0);
  return Number.isFinite(qty) && qty > 0 ? Math.trunc(qty) : 0;
}

function takeFromBag(state, cityId, itemId, qty) {
  const next = bagQty(state, cityId, itemId) - qty;
  if (next < 0) throw new SimError('bag.insufficient', 'Trong túi không đủ món này.');
  const bag = state.bag[cityId];
  delete bag[String(itemId)];
  if (next > 0) bag[itemId] = next;
}

function itemLabel(itemId) {
  return findItem(itemId)?.nameVi ?? ABODE_WARD_TALISMANS[itemId]?.nameVi ?? `Vật liệu #${itemId}`;
}

function realmLabel(tier) {
  return CULTIVATION_TIERS.find((t) => t.tier === tier)?.nameVi ?? `bậc ${tier}`;
}

function resolveSlot(state, slotKey) {
  const key = String(slotKey ?? '').trim();
  const slot = slotMap().get(key);
  if (!slot) throw new SimError('artifact.slot', `Không có ô trang bị '${key}'.`);
  if (state.player?.equipment?.[key] == null) {
    throw new SimError('artifact.not_equipped', `Ô ${slot.label} đang trống, hãy trang bị pháp khí trước.`);
  }
  return slot;
}

function slotItemName(state, slot) {
  const worn = state.player?.equipment?.[slot.key];
  return findItem(worn)?.nameVi ?? slot.label;
}

export function ensureArtifactState(state) {
  if (!state.player || typeof state.player !== 'object') state.player = {};
  const p = state.player;
  if (!p.artifacts || typeof p.artifacts !== 'object') {
    p.artifacts = { natalSlot: null, grades: emptyGrades() };
    return p.artifacts;
  }
  const a = p.artifacts;
  if (!a.grades || typeof a.grades !== 'object') a.grades = emptyGrades();
  for (const key of ARTIFACT_SLOT_KEYS) a.grades[key] = clampGrade(a.grades[key]);
  if (!slotMap().has(a.natalSlot)) a.natalSlot = null;
  return a;
}

export function ensureAbodeWardState(state) {
  if (!state.abode || typeof state.abode !== 'object') return null;
  const w = state.abode.talismanWard;
  if (!w || typeof w !== 'object') {
    state.abode.talismanWard = { itemId: null, code: '', nameVi: '', expiresDay: 0 };
    return state.abode.talismanWard;
  }
  if (w.itemId === undefined || !ABODE_WARD_TALISMANS[w.itemId]) w.itemId = null;
  if (typeof w.code !== 'string') w.code = '';
  if (typeof w.nameVi !== 'string') w.nameVi = '';
  if (!Number.isFinite(w.expiresDay)) w.expiresDay = 0;
  return w;
}

/** Picks one available itemId per requirement, reserving stock so two requirements never share a unit. */
function resolveMaterials(state, cityId, reqMaterials) {
  const reserved = new Map();
  const picks = [];
  const missing = [];
  for (const req of reqMaterials) {
    const pickId = req.itemIds.find((id) => bagQty(state, cityId, id) - (reserved.get(id) ?? 0) >= req.qty);
    if (pickId == null) {
      missing.push(`${req.qty} ${req.itemIds.map(itemLabel).join(' / ')}`);
      continue;
    }
    reserved.set(pickId, (reserved.get(pickId) ?? 0) + req.qty);
    picks.push({ itemId: pickId, qty: req.qty });
  }
  return { picks, missing };
}

/** What the player gives up by bonding this slot's piece while another treasure is still bonded; '' for a first bond. */
export function rebondCostVi(state, slotKey) {
  const previous = natalItemId(state);
  if (!previous || previous === Number(state.player?.equipment?.[slotKey])) return '';
  const level = Math.trunc(Number(state.player?.workshop?.natalSpiritLevel) || 0);
  return [
    level > 0 ? `Khí Linh ${level} → ${Math.max(0, level - REBOND_SPIRIT_LOSS)}` : '',
    `tâm ma +${REBOND_HEART_DEMON}`,
    `căn cơ -${REBOND_FOUNDATION_LOSS}`,
  ].filter(Boolean).join(', ');
}

function applyRebondBacklash(state) {
  const c = ensureCultivationState(state);
  c.heartDemon = Math.min(100, (Number(c.heartDemon) || 0) + REBOND_HEART_DEMON);
  c.foundation = Math.max(0, (Number(c.foundation) || 0) - REBOND_FOUNDATION_LOSS);
  const ws = state.player.workshop;
  if (!ws || !(ws.natalSpiritLevel > 0)) return;
  ws.natalSpiritLevel = Math.max(0, ws.natalSpiritLevel - REBOND_SPIRIT_LOSS);
  if (ws.natalSpiritLevel === 0) ws.natalSpiritElement = null;
}

export function bondNatalArtifact(state, slotKey) {
  const slot = resolveSlot(state, slotKey);
  const a = ensureArtifactState(state);
  if (a.natalSlot === slot.key) {
    throw new SimError('artifact.already_natal', `${slotItemName(state, slot)} đã là bản mệnh pháp bảo của ngươi.`);
  }
  const c = ensureCultivationState(state);
  let costVi;
  if ((c.spiritQi ?? 0) >= BOND_QI_COST) {
    c.spiritQi -= BOND_QI_COST;
    costVi = `-${BOND_QI_COST} linh khí`;
  } else {
    chargeLiquid(state, BOND_FEE, 'ARTIFACT.BOND', `Nhỏ huyết luyện bản mệnh ${slotItemName(state, slot)}`, 'artifact');
    costVi = `-${BOND_FEE} linh thạch`;
  }
  const previous = natalItemId(state);
  const lossVi = rebondCostVi(state, slot.key);
  if (lossVi) applyRebondBacklash(state);
  a.natalSlot = slot.key;
  setNatalItem(state, state.player.equipment[slot.key]);
  const name = slotItemName(state, slot);
  const swapVi = lossVi ? ` Cắt đứt liên hệ với bản mệnh cũ ${itemLabel(previous)}, bị phản phệ: ${lossVi}.` : '';
  logChronicle(state, 'Luyện hóa bản mệnh pháp bảo', `Nhỏ tinh huyết lên ${name}, tâm thần tương thông, kết thành bản mệnh pháp bảo (${costVi}).${swapVi}`);
  return { message: `${name} đã thành bản mệnh pháp bảo (${costVi}). Uy lực tế luyện tăng 30%.${swapVi}`, daysAdvanced: 0 };
}

export function refineArtifactSlot(state, slotKey) {
  const slot = resolveSlot(state, slotKey);
  const a = ensureArtifactState(state);
  const current = a.grades[slot.key];
  if (current >= MAX_ARTIFACT_GRADE) {
    throw new SimError('artifact.max_grade', `${slotItemName(state, slot)} đã đạt Thiên Phẩm, không thể tế luyện thêm.`);
  }
  const next = ARTIFACT_GRADES[current + 1];
  const c = ensureCultivationState(state);
  if ((c.realmTier ?? 0) < next.minRealmTier) {
    throw new SimError('artifact.realm_short', `Cần cảnh giới ${realmLabel(next.minRealmTier)} để tế luyện lên ${next.nameVi}.`);
  }
  if ((c.spiritQi ?? 0) < next.qiCost) {
    throw new SimError('artifact.qi_short', `Cần ${next.qiCost} linh khí để tế luyện (hiện có ${c.spiritQi ?? 0}).`);
  }
  const cityId = cityNow(state);
  const { picks, missing } = resolveMaterials(state, cityId, next.reqMaterials);
  if (missing.length > 0) {
    throw new SimError('artifact.materials_short', `Thiếu nguyên liệu tế luyện: ${missing.join(', ')}.`);
  }
  if ((state.ledger?.liquid ?? 0) < next.fee) {
    throw new SimError('artifact.fee_short', `Cần ${next.fee} linh thạch phí khai lò tế luyện.`);
  }
  const name = slotItemName(state, slot);
  chargeLiquid(state, next.fee, 'ARTIFACT.REFINE', `Tế luyện ${name} lên ${next.nameVi}`, 'artifact');
  c.spiritQi -= next.qiCost;
  for (const pick of picks) takeFromBag(state, cityId, pick.itemId, pick.qty);
  a.grades[slot.key] = next.grade;
  const xp = awardGuildXp(state, 'forger_guild', 20 + next.grade * 10);
  const usedVi = picks.map((p) => `${p.qty} ${itemLabel(p.itemId)}`).join(', ');
  const kiepVi = next.grade >= 3 ? ' Độ Khí Kiếp thành công!' : '';
  logChronicle(state, `Tế luyện ${next.nameVi}`, `${name} hấp thụ ${usedVi || 'linh khí'}, thăng lên ${next.nameVi}.${kiepVi}`);
  const xpVi = xp > 0 ? ` · +${xp} cống hiến Thần Binh` : '';
  const artifactTrib = current === 3 && next.grade === 4
    ? queueArtifactTribulation(state, { slotKey: slot.key, slotLabelVi: name })
    : null;
  const tribVi = artifactTrib ? ' Lôi kiếp tôi khí đang chờ, hãy hộ kiếp để tôi luyện pháp bảo.' : '';
  return {
    message: `${name} thăng lên ${next.nameVi} (-${next.fee} linh thạch, -${next.qiCost} linh khí).${kiepVi}${xpVi}${tribVi}`,
    artifactTribulation: artifactTrib,
    grade: next.grade,
    gradeNameVi: next.nameVi,
    daysAdvanced: 1,
  };
}

export function computeArtifactBonuses(state) {
  const a = ensureArtifactState(state);
  const equipment = state.player?.equipment ?? {};
  let combatBonus = 0;
  let carryBonus = 0;
  let natalBonusCombat = 0;
  const extraSocketsBySlot = {};
  const activeLabels = [];
  const natalEquipped = a.natalSlot && equipment[a.natalSlot] != null;
  for (const slot of EQUIP_SLOTS) {
    extraSocketsBySlot[slot.key] = 0;
    if (equipment[slot.key] == null) continue;
    const def = ARTIFACT_GRADES[a.grades[slot.key]];
    let combat = def.combat;
    let carry = def.carry;
    const isNatal = natalEquipped && a.natalSlot === slot.key;
    if (isNatal) {
      combat = def.grade === 0 ? NATAL_BASE_COMBAT : Math.round(def.combat * NATAL_SCALE);
      carry = Math.round(def.carry * NATAL_SCALE);
      natalBonusCombat = combat - def.combat;
    }
    combatBonus += combat;
    carryBonus += carry;
    extraSocketsBySlot[slot.key] = def.extraSocket;
    if (def.grade > 0 || isNatal) {
      const parts = [`+${combat} chiến lực`];
      if (carry > 0) parts.push(`+${carry} sức mang`);
      if (def.extraSocket > 0) parts.push(`+${def.extraSocket} khảm lỗ`);
      activeLabels.push(`${slot.label} ${def.nameVi}${isNatal ? ' (Bản mệnh)' : ''}: ${parts.join(', ')}`);
    }
  }
  return {
    combatBonus,
    carryBonus,
    extraSocketsBySlot,
    natalSlot: natalEquipped ? a.natalSlot : null,
    natalBonusCombat,
    activeLabels,
  };
}

export function installAbodeWard(state, itemId) {
  if (!state.abode?.founded) throw new SimError('abode_ward.no_abode', 'Ngươi chưa khai lập động phủ để bố trận.');
  const id = Math.trunc(Number(itemId));
  const def = ABODE_WARD_TALISMANS[id];
  if (!def) throw new SimError('abode_ward.invalid', `Vật phẩm #${itemId} không phải trận phù hộ sơn.`);
  const cityId = cityNow(state);
  if (bagQty(state, cityId, id) < 1) {
    throw new SimError('abode_ward.missing', `Trong túi không có ${def.nameVi} để bố trận.`);
  }
  ensureAbodeWardState(state);
  takeFromBag(state, cityId, id, 1);
  const expiresDay = dayNow(state) + def.durationDays;
  const ward = { itemId: id, code: def.code, nameVi: def.nameVi, expiresDay };
  state.abode.talismanWard = ward;
  const fXp = awardGuildXp(state, 'formation_guild', 18);
  const gXp = awardGuildXp(state, 'forger_guild', 12);
  logChronicle(state, 'Bố trận hộ sơn', `Kích hoạt ${def.nameVi} bao bọc động phủ, hiệu lực ${def.durationDays} ngày. ${def.descVi}`);
  const xpVi = fXp || gXp ? ` · +${fXp + gXp} cống hiến công hội` : '';
  return { message: `Đã bố ${def.nameVi} cho động phủ (${def.durationDays} ngày).${xpVi}`, ward: { ...ward }, daysAdvanced: 0 };
}

export function reinforceAbodeWard(state) {
  if (!state.abode?.founded) throw new SimError('abode_ward.no_abode', 'Ngươi chưa khai lập động phủ để gia cố trận.');
  const active = getActiveAbodeWard(state);
  if (!active.active) throw new SimError('abode_ward.none', 'Động phủ hiện chưa có trận hộ sơn đang vận hành.');
  if (active.daysLeft >= 45) {
    throw new SimError('abode_ward.full', 'Trận hộ sơn còn đủ dài (≥45 ngày), chưa cần gia cố.');
  }
  const c = ensureCultivationState(state);
  if ((c.spiritQi ?? 0) < 10) {
    throw new SimError('abode_ward.qi', 'Cần 10 linh khí để dẫn linh gia cố trận nhãn.');
  }
  const cityId = cityNow(state);
  let usedItem = null;
  let usedQty = 0;
  if (bagQty(state, cityId, 8) >= 1) {
    usedItem = 8;
    usedQty = 1;
  } else if (bagQty(state, cityId, 13) >= 2) {
    usedItem = 13;
    usedQty = 2;
  } else {
    throw new SimError('abode_ward.missing', 'Cần 1 Trầm Hương hoặc 2 Tụ Linh Ngọc để gia cố phù trận.');
  }
  takeFromBag(state, cityId, usedItem, usedQty);
  c.spiritQi -= 10;
  const today = dayNow(state);
  const w = ensureAbodeWardState(state);
  w.expiresDay = Math.min(today + 60, w.expiresDay + 15);
  awardGuildXp(state, 'formation_guild', 12);
  logChronicle(state, 'Gia cố phù trận hộ sơn', `Dẫn ${usedQty} ${itemLabel(usedItem)} gia cố ${active.nameVi}, còn ${w.expiresDay - today} ngày.`);
  return {
    message: `Đã gia cố ${active.nameVi} (+15 ngày, hiện còn ${w.expiresDay - today} ngày).`,
    daysLeft: w.expiresDay - today,
    daysAdvanced: 0,
  };
}

const INACTIVE_WARD = Object.freeze({
  active: false, itemId: null, code: '', nameVi: '', daysLeft: 0,
  expMultBonus: 0, herbMultBonus: 0, ambushReductionPct: 0, daoHeartBonus: 0, smuggleRiskReductionPct: 0,
});

export function getActiveAbodeWard(state) {
  if (!state?.abode?.founded) return { ...INACTIVE_WARD };
  const ward = state.abode.talismanWard;
  const def = ward?.itemId ? ABODE_WARD_TALISMANS[ward.itemId] : null;
  const today = dayNow(state);
  if (!def || !Number.isFinite(ward.expiresDay) || ward.expiresDay < today) return { ...INACTIVE_WARD };
  return {
    active: true,
    itemId: def.itemId,
    code: def.code,
    nameVi: def.nameVi,
    daysLeft: ward.expiresDay - today,
    expMultBonus: def.expMultBonus,
    herbMultBonus: def.herbMultBonus,
    ambushReductionPct: def.ambushReductionPct,
    daoHeartBonus: def.daoHeartBonus,
    smuggleRiskReductionPct: def.smuggleRiskReductionPct,
  };
}

function parseCommand(commandId, prefix) {
  const [head, verb, arg] = String(commandId ?? '').split(':');
  if (head !== prefix) return null;
  return { verb, arg };
}

export function previewArtifactCommand(state, commandId) {
  const cmd = parseCommand(commandId, 'artifact');
  if (!cmd) throw new SimError('artifact.command', 'Lệnh pháp bảo không hợp lệ.');
  const slot = slotMap().get(cmd.arg);
  if (!slot) throw new SimError('artifact.slot', `Không có ô trang bị '${cmd.arg ?? ''}'.`);
  const a = ensureArtifactState(state);
  if (cmd.verb === 'bond') {
    const qi = state.cultivation?.spiritQi ?? 0;
    const cost = qi >= BOND_QI_COST ? `${BOND_QI_COST} linh khí` : `${BOND_FEE} linh thạch`;
    const lossVi = rebondCostVi(state, slot.key);
    return `Luyện hóa ${slotItemName(state, slot)} thành bản mệnh pháp bảo (${cost}). Bản mệnh nhận +30% uy lực tế luyện, tối thiểu +${NATAL_BASE_COMBAT} chiến lực.${lossVi ? ` Phải bỏ bản mệnh cũ ${itemLabel(natalItemId(state))}, bị phản phệ: ${lossVi}.` : ''}`;
  }
  if (cmd.verb === 'refine') {
    const current = a.grades[slot.key];
    if (current >= MAX_ARTIFACT_GRADE) return `${slotItemName(state, slot)} đã đạt Thiên Phẩm viên mãn.`;
    const next = ARTIFACT_GRADES[current + 1];
    const mats = next.reqMaterials.map((r) => `${r.qty} ${r.itemIds.map(itemLabel).join(' / ')}`).join(', ');
    return `Tế luyện lên ${next.nameVi}: ${next.fee} linh thạch, ${next.qiCost} linh khí, cảnh giới ${realmLabel(next.minRealmTier)}; nguyên liệu: ${mats}. (+${next.combat} chiến lực${next.carry ? `, +${next.carry} sức mang` : ''}${next.extraSocket ? ', +1 khảm lỗ' : ''}, 1 ngày)`;
  }
  throw new SimError('artifact.command', 'Lệnh pháp bảo không hợp lệ.');
}

export function executeArtifactCommand(state, commandId) {
  const cmd = parseCommand(commandId, 'artifact');
  if (cmd?.verb === 'bond') return bondNatalArtifact(state, cmd.arg);
  if (cmd?.verb === 'refine') return refineArtifactSlot(state, cmd.arg);
  throw new SimError('artifact.command', 'Lệnh pháp bảo không hợp lệ.');
}

export function previewAbodeWardCommand(state, commandId) {
  const cmd = parseCommand(commandId, 'abode_ward');
  if (cmd?.verb === 'reinforce') {
    return 'Gia cố phù trận đang vận hành (+15 ngày, tối đa 60 ngày): 1 Trầm Hương hoặc 2 Tụ Linh Ngọc, 10 linh khí (0 ngày).';
  }
  if (cmd?.verb !== 'install') throw new SimError('abode_ward.command', 'Lệnh bố trận không hợp lệ.');
  const def = ABODE_WARD_TALISMANS[Math.trunc(Number(cmd.arg))];
  if (!def) throw new SimError('abode_ward.invalid', `Vật phẩm #${cmd.arg ?? ''} không phải trận phù hộ sơn.`);
  return `Bố ${def.nameVi} (${def.durationDays} ngày): ${wardEffectVi(def)}. Trận mới sẽ thay trận cũ.`;
}

export function executeAbodeWardCommand(state, commandId) {
  const cmd = parseCommand(commandId, 'abode_ward');
  if (cmd?.verb === 'reinforce') return reinforceAbodeWard(state);
  if (cmd?.verb !== 'install') throw new SimError('abode_ward.command', 'Lệnh bố trận không hợp lệ.');
  return installAbodeWard(state, cmd.arg);
}

function wardEffectVi(def) {
  const parts = [];
  if (def.expMultBonus) parts.push(`+${Math.round(def.expMultBonus * 100)}% tu vi`);
  if (def.herbMultBonus) parts.push(`+${Math.round(def.herbMultBonus * 100)}% dược viên`);
  if (def.ambushReductionPct) parts.push(`-${def.ambushReductionPct}% tập kích`);
  if (def.daoHeartBonus) parts.push(`+${def.daoHeartBonus} Đạo Tâm`);
  if (def.smuggleRiskReductionPct) parts.push(`-${def.smuggleRiskReductionPct}% rủi ro buôn lậu`);
  return parts.join(', ');
}

const GRADE_RARITY = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

export function renderArtifactSection(state) {
  const a = ensureArtifactState(state);
  const bonuses = computeArtifactBonuses(state);
  const equipment = state.player?.equipment ?? {};
  const qi = state.cultivation?.spiritQi ?? 0;
  const rows = EQUIP_SLOTS.filter((slot) => equipment[slot.key] != null).map((slot) => {
    const grade = a.grades[slot.key];
    const def = ARTIFACT_GRADES[grade];
    const isNatal = a.natalSlot === slot.key;
    const next = ARTIFACT_GRADES[grade + 1] ?? null;
    const commands = [];
    if (!isNatal) {
      commands.push({
        id: `artifact:bond:${slot.key}`, label: 'Luyện bản mệnh', kind: 'Secondary', requiresQuantity: false, hasPreview: true,
        cost: qi >= BOND_QI_COST ? `${BOND_QI_COST} linh khí` : `${BOND_FEE} linh thạch`,
      });
    }
    if (next) {
      commands.push({
        id: `artifact:refine:${slot.key}`, label: `Tế luyện ${next.nameVi}`, kind: 'Primary', requiresQuantity: false, hasPreview: true,
        cost: `${next.fee} linh thạch · ${next.qiCost} linh khí`,
      });
    }
    const details = [
      { label: 'Hiệu ứng gốc', value: slotForItem(equipment[slot.key])?.effect ?? '—' },
      { label: 'Tế luyện hiện tại', value: `+${def.combat} chiến lực${def.carry ? `, +${def.carry} sức mang` : ''}${def.extraSocket ? `, +${def.extraSocket} khảm lỗ` : ''}` },
    ];
    if (next) {
      details.push({ label: 'Yêu cầu bậc kế', value: `Cảnh giới ${realmLabel(next.minRealmTier)} · ${next.reqMaterials.map((r) => `${r.qty} ${r.itemIds.map(itemLabel).join(' / ')}`).join(', ')}` });
    }
    return {
      cells: [
        slotItemName(state, slot),
        def.nameVi,
        isNatal ? 'Bản mệnh' : '—',
        next ? `→ ${next.nameVi}` : 'Viên mãn',
      ],
      commands,
      title: `${slot.label} · ${def.nameVi}`,
      details,
      rarityHint: GRADE_RARITY[grade] ?? 'common',
      isMuted: false,
    };
  });
  return {
    heading: 'Bản Mệnh Pháp Bảo & Tế Luyện',
    columns: ['Trang bị', 'Phẩm giai', 'Bản mệnh', 'Tế luyện'],
    rows,
    isHiddenWhenEmpty: true,
    viewMode: 'DefaultTable',
    summary: `Tổng: +${bonuses.combatBonus} chiến lực, +${bonuses.carryBonus} sức mang`,
  };
}

export function renderAbodeWardSection(state) {
  const active = getActiveAbodeWard(state);
  const founded = Boolean(state.abode?.founded);
  const cityId = cityNow(state);
  const rows = [];
  if (founded) {
    if (active.active) {
      const canReinforce = active.daysLeft < 45 && (bagQty(state, cityId, 8) >= 1 || bagQty(state, cityId, 13) >= 2);
      rows.push({
        cells: [active.nameVi, wardEffectVi(ABODE_WARD_TALISMANS[active.itemId]), `Còn ${active.daysLeft} ngày`, 'Đang vận hành'],
        commands: canReinforce
          ? [{ id: 'abode_ward:reinforce', label: 'Gia cố (+15 ngày)', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Trầm/Ngọc · 10 khí' }]
          : [],
        title: `${active.nameVi} · đang hộ sơn`,
        details: [{ label: 'Trận ý', value: ABODE_WARD_TALISMANS[active.itemId].descVi }],
        rarityHint: 'epic',
        isMuted: false,
      });
    }
    for (const id of WARD_IDS) {
      const qty = bagQty(state, cityId, id);
      if (qty < 1) continue;
      const def = ABODE_WARD_TALISMANS[id];
      rows.push({
        cells: [def.nameVi, wardEffectVi(def), `${def.durationDays} ngày`, `Mang theo ×${qty}`],
        commands: [{ id: `abode_ward:install:${id}`, label: active.active ? 'Thay trận' : 'Bố trận', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `1 ${def.nameVi}` }],
        title: def.nameVi,
        details: [{ label: 'Trận ý', value: def.descVi }],
        rarityHint: 'rare',
        isMuted: false,
      });
    }
  }
  return {
    heading: 'Phù Trận Hộ Sơn Động Phủ',
    columns: ['Trận nhãn', 'Hiệu lực', 'Thời hạn', 'Bố trận'],
    rows,
    isHiddenWhenEmpty: true,
    viewMode: 'DefaultTable',
  };
}
