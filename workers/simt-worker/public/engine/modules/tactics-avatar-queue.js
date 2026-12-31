/**
 * Tactics, External Incarnation & Abode Production Queue. Pure ES2022 (Web runtime safe).
 * - A1: Portable Formation Disks (Trận Bàn Dã Chiến) built from socket flags in the current city bag.
 * - A2: External Incarnation (Thân Ngoại Hóa Thân) promoted from a B/A/S-rank Soul Puppet.
 * - A4: Abode production queue (Linh Phường) and derived facility synergies (no new buildings).
 * Deterministic: never uses RNG and never touches `state.rngState`.
 */
import { SimError } from '../core/state.js';
import { logChronicle } from '../core/state-utils.js';
import { RECIPES, findItem } from './economy-data.js';
import { findSocketGem } from './talisman-socketing.js';
import { ensurePuppetsState } from './soul-puppets-wounds.js';
import { ensureAlchemyState, isPillRecipe, isRecipeKnown } from './alchemy-furnace.js';
import { ensureWorkshopState } from './crafting-workshop.js';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function today(state) {
  return Math.trunc(Number(state.clock?.dayIndex) || 0);
}

function currentCityId(state) {
  return state.player?.currentCityId ?? 1;
}

function bagQty(state, cityId, itemId) {
  const bag = state.bag?.[cityId] ?? state.bag?.[String(cityId)];
  if (!bag) return 0;
  return Math.max(0, Math.trunc(Number(bag[itemId] ?? bag[String(itemId)] ?? 0)));
}

function cityBag(state, cityId) {
  if (!state.bag || typeof state.bag !== 'object') state.bag = {};
  if (!state.bag[cityId] || typeof state.bag[cityId] !== 'object') {
    state.bag[cityId] = state.bag[String(cityId)] && typeof state.bag[String(cityId)] === 'object' ? state.bag[String(cityId)] : {};
  }
  return state.bag[cityId];
}

function setBagQty(state, cityId, itemId, qty) {
  const bag = cityBag(state, cityId);
  delete bag[itemId];
  delete bag[String(itemId)];
  if (qty > 0) bag[itemId] = qty;
}

/** Aggregates a list of `{ itemId, qty }` into a Map so duplicated ids (e.g. [43, 43]) are counted correctly. */
function aggregateNeeds(list) {
  const needs = new Map();
  for (const { itemId, qty } of list) {
    const id = Number(itemId);
    needs.set(id, (needs.get(id) ?? 0) + Math.max(0, Math.trunc(Number(qty) || 0)));
  }
  return needs;
}

function missingNeeds(state, cityId, needs) {
  const missing = [];
  for (const [id, qty] of needs) {
    const have = bagQty(state, cityId, id);
    if (have < qty) missing.push({ itemId: id, need: qty, have });
  }
  return missing;
}

function consumeNeeds(state, cityId, needs) {
  for (const [id, qty] of needs) setBagQty(state, cityId, id, bagQty(state, cityId, id) - qty);
}

function refundNeeds(state, cityId, needs) {
  for (const [id, qty] of needs) setBagQty(state, cityId, id, bagQty(state, cityId, id) + qty);
}

function itemName(itemId) {
  return findSocketGem(itemId)?.nameVi ?? findItem(Number(itemId))?.nameVi ?? `Vật phẩm #${itemId}`;
}

function describeMissing(missing) {
  return missing.map((m) => `${itemName(m.itemId)} ${m.have}/${m.need}`).join(', ');
}

// ---------------------------------------------------------------------------
// A1 — Portable Formation Disks
// ---------------------------------------------------------------------------

export const FIELD_FORMATIONS = Object.freeze({
  kill_array: Object.freeze({ code: 'kill_array', nameVi: 'Xích Lôi Sát Trận', flags: Object.freeze([39, 40]), combatBonus: 18, thresholdCutPct: 10, descVi: 'Tụ Ly Hỏa và Cửu Tiêu Lôi Phù thành sát trận (+18 lực, -10% ngưỡng yêu).' }),
  defense_array: Object.freeze({ code: 'defense_array', nameVi: 'Huyền Vũ Hộ Trận', flags: Object.freeze([41, 43]), woundDowngrade: 1, defeatFatigueCut: 8, descVi: 'Huyền Vũ kết Tụ Linh: giảm 1 bậc Đạo Thương và -8 mệt khi bại.' }),
  conceal_array: Object.freeze({ code: 'conceal_array', nameVi: 'Tật Phong Ẩn Trận', flags: Object.freeze([42, 41]), thresholdCutPct: 12, losslessRetreat: true, descVi: 'Phong ảnh ẩn hình: -12% ngưỡng bầy yêu hoặc rút lui vô tổn.' }),
  spirit_disk: Object.freeze({ code: 'spirit_disk', nameVi: 'Tụ Linh Trận Bàn', flags: Object.freeze([43, 43]), expBonusPct: 18, durationDays: 7, descVi: 'Dựng trận 7 ngày hỗ trợ tĩnh tu (+18% Tu Vi, không cộng dồn với Trận Hộ Sơn).' })
});

const SPIRIT_DISK_CODE = 'spirit_disk';

function flagNeeds(formation) {
  return aggregateNeeds(formation.flags.map((itemId) => ({ itemId, qty: 1 })));
}

function isCombatDisk(code) {
  return Boolean(FIELD_FORMATIONS[code]) && code !== SPIRIT_DISK_CODE;
}

export function ensureTacticsState(state) {
  if (!state.player) state.player = {};
  const t = state.player.tactics;
  if (!t || typeof t !== 'object') {
    state.player.tactics = { activeFormation: null, spiritDiskExpiresDay: -1 };
  } else {
    if (!isCombatDisk(t.activeFormation)) t.activeFormation = null;
    if (!Number.isInteger(t.spiritDiskExpiresDay)) t.spiritDiskExpiresDay = -1;
  }
  return state.player.tactics;
}

function isSpiritDiskActive(state, tactics) {
  return tactics.spiritDiskExpiresDay >= 0 && today(state) <= tactics.spiritDiskExpiresDay;
}

export function armFieldFormation(state, formationCode) {
  const formation = FIELD_FORMATIONS[formationCode];
  if (!formation) throw new SimError('tactics.unknown', 'Trận bàn không hợp lệ.');
  const tactics = ensureTacticsState(state);
  const isSpirit = formation.code === SPIRIT_DISK_CODE;
  if (isSpirit && isSpiritDiskActive(state, tactics)) {
    throw new SimError('tactics.active', 'Tụ Linh Trận Bàn đang vận hành, chưa thể dựng thêm.');
  }
  if (!isSpirit && tactics.activeFormation) {
    throw new SimError('tactics.active', `Đã bày ${FIELD_FORMATIONS[tactics.activeFormation].nameVi}, hãy thu trận trước.`);
  }
  const cityId = currentCityId(state);
  const needs = flagNeeds(formation);
  const missing = missingNeeds(state, cityId, needs);
  if (missing.length) {
    throw new SimError('tactics.flags', `Thiếu trận kỳ: ${describeMissing(missing)}.`);
  }
  consumeNeeds(state, cityId, needs);
  if (isSpirit) {
    tactics.spiritDiskExpiresDay = today(state) + formation.durationDays;
    return { ok: true, code: formation.code, message: `Dựng ${formation.nameVi} ${formation.durationDays} ngày (+${formation.expBonusPct}% Tu Vi khi tĩnh tu).`, daysAdvanced: 0 };
  }
  tactics.activeFormation = formation.code;
  return { ok: true, code: formation.code, message: `Bày sẵn ${formation.nameVi} cho trận chiến kế tiếp.`, daysAdvanced: 0 };
}

export function disarmFieldFormation(state) {
  const tactics = ensureTacticsState(state);
  const cityId = currentCityId(state);
  if (tactics.activeFormation) {
    const formation = FIELD_FORMATIONS[tactics.activeFormation];
    refundNeeds(state, cityId, flagNeeds(formation));
    tactics.activeFormation = null;
    return { ok: true, code: formation.code, message: `Thu hồi ${formation.nameVi}, hoàn trả trận kỳ vào túi.`, daysAdvanced: 0 };
  }
  if (isSpiritDiskActive(state, tactics)) {
    const formation = FIELD_FORMATIONS[SPIRIT_DISK_CODE];
    refundNeeds(state, cityId, flagNeeds(formation));
    tactics.spiritDiskExpiresDay = -1;
    return { ok: true, code: formation.code, message: `Thu hồi ${formation.nameVi}, hoàn trả trận kỳ vào túi.`, daysAdvanced: 0 };
  }
  throw new SimError('tactics.none', 'Không có trận bàn nào đang vận hành để thu hồi.');
}

const INACTIVE_COMBAT_DISK = Object.freeze({ active: false, combatBonus: 0, thresholdCutPct: 0, woundDowngrade: 0, defeatFatigueCut: 0, losslessRetreat: false });

export function consumeFieldFormationForCombat(state) {
  const tactics = ensureTacticsState(state);
  const code = tactics.activeFormation;
  if (!isCombatDisk(code)) return { ...INACTIVE_COMBAT_DISK };
  const f = FIELD_FORMATIONS[code];
  tactics.activeFormation = null;
  return {
    active: true,
    code: f.code,
    nameVi: f.nameVi,
    combatBonus: f.combatBonus ?? 0,
    thresholdCutPct: f.thresholdCutPct ?? 0,
    woundDowngrade: f.woundDowngrade ?? 0,
    defeatFatigueCut: f.defeatFatigueCut ?? 0,
    losslessRetreat: Boolean(f.losslessRetreat)
  };
}

export function getActiveSpiritDiskBonus(state) {
  const tactics = ensureTacticsState(state);
  const now = today(state);
  return {
    expBonusPct: now <= tactics.spiritDiskExpiresDay ? FIELD_FORMATIONS.spirit_disk.expBonusPct : 0,
    daysLeft: Math.max(0, tactics.spiritDiskExpiresDay - now)
  };
}

// ---------------------------------------------------------------------------
// A2 — External Incarnation
// ---------------------------------------------------------------------------

export const AVATAR_MAT_IDS = Object.freeze([19, 44, 55]);
export const AVATAR_ELIGIBLE_RANKS = Object.freeze(['B', 'A', 'S']);
export const AVATAR_COMMISSION_DAYS = 3;
export const AVATAR_METHOD_XP_PER_DAY = 4;
export const AVATAR_METHOD_XP_CAP = 340;
export const TRIBULATION_SACRIFICE_SCORE = 26;

function requireAvatar(state) {
  const avatar = state.player?.avatar;
  if (!avatar) throw new SimError('avatar.none', 'Chưa luyện thành Thân Ngoại Hóa Thân.');
  return avatar;
}

function findLearnedMethod(state, methodCode) {
  const learned = state.cultivation?.methods?.learned;
  if (!learned || typeof learned !== 'object' || !methodCode) return null;
  if (Array.isArray(learned)) return learned.find((m) => m && String(m.code) === String(methodCode)) ?? null;
  const entry = learned[methodCode];
  return entry && typeof entry === 'object' ? entry : null;
}

export function promotePuppetToAvatar(state, puppetId, matItemId) {
  if (!state.player) state.player = {};
  if (state.player.avatar) throw new SimError('avatar.exists', 'Đã có Hóa Thân, không thể luyện thêm.');
  const puppets = ensurePuppetsState(state);
  const idx = puppets.active.findIndex((p) => String(p.id) === String(puppetId));
  if (idx < 0) throw new SimError('avatar.puppet', 'Không tìm thấy Hồn Khôi này.');
  const puppet = puppets.active[idx];
  if (!AVATAR_ELIGIBLE_RANKS.includes(String(puppet.rank))) {
    throw new SimError('avatar.rank', 'Chỉ Hồn Khôi bậc B, A hoặc S mới đủ căn cơ hóa thân.');
  }
  const matId = Number(matItemId);
  if (!AVATAR_MAT_IDS.includes(matId)) throw new SimError('avatar.mat', 'Vật dẫn hóa thân không hợp lệ.');
  const cityId = currentCityId(state);
  const have = bagQty(state, cityId, matId);
  if (have < 1) throw new SimError('avatar.mat', `Thiếu ${itemName(matId)} để làm vật dẫn hóa thân.`);
  setBagQty(state, cityId, matId, have - 1);
  puppets.active.splice(idx, 1);
  const baseName = String(puppet.nameVi ?? '').replace(/^Hồn Khôi ·\s*/, '');
  const avatar = {
    nameVi: 'Hóa Thân · ' + baseName,
    rank: puppet.rank,
    realmTier: Math.max(0, (state.cultivation?.realmTier || 0) - 2),
    assignedMethodCode: null,
    activeCommission: null,
    createdDay: today(state)
  };
  state.player.avatar = avatar;
  logChronicle(state, `Luyện thành ${avatar.nameVi}`, `Dung ${itemName(matId)} hóa ${puppet.nameVi} thành Thân Ngoại Hóa Thân (mất ô Hồn Khôi).`);
  return { ok: true, avatar, message: `${avatar.nameVi} xuất thế! Hồn Khôi đã dung nhập, không còn trợ chiến.`, daysAdvanced: 0 };
}

export function assignAvatarMethod(state, methodCode) {
  const avatar = requireAvatar(state);
  if (!findLearnedMethod(state, methodCode)) throw new SimError('avatar.method', 'Công pháp này chưa lĩnh ngộ.');
  avatar.assignedMethodCode = String(methodCode);
  return { ok: true, message: `${avatar.nameVi} chuyên tu công pháp ${methodCode} (+${AVATAR_METHOD_XP_PER_DAY} tu luyện mỗi ngày).`, daysAdvanced: 0 };
}

export function dispatchAvatarCommission(state, commissionId) {
  const avatar = requireAvatar(state);
  if (avatar.activeCommission) throw new SimError('avatar.busy', `${avatar.nameVi} đang thực hiện ủy thác khác.`);
  const list = Array.isArray(state.commissions) ? state.commissions : [];
  const comm = list.find((c) => c && String(c.id) === String(commissionId) && c.status === 'open');
  if (!comm) throw new SimError('avatar.commission', 'Không tìm thấy ủy thác đang mở.');
  comm.status = 'avatar_running';
  avatar.activeCommission = {
    id: comm.id,
    titleVi: comm.titleVi,
    rewardCash: comm.rewardCash || 0,
    rewardFame: comm.rewardFame || 0,
    doneDay: today(state) + AVATAR_COMMISSION_DAYS
  };
  return { ok: true, message: `${avatar.nameVi} lên đường thực hiện "${comm.titleVi}" (${AVATAR_COMMISSION_DAYS} ngày).`, daysAdvanced: 0 };
}

export function sacrificeAvatarForTribulation(state) {
  const avatar = state.player?.avatar;
  if (!avatar) return { sacrificed: false, scoreBonus: 0, negateBacklash: false, noteVi: '' };
  state.player.avatar = null;
  const noteVi = `${avatar.nameVi} thế kiếp chắn lôi, tan biến (+${TRIBULATION_SACRIFICE_SCORE} điểm độ kiếp, miễn phản phệ).`;
  logChronicle(state, 'Hóa Thân Thế Kiếp', noteVi);
  return { sacrificed: true, scoreBonus: TRIBULATION_SACRIFICE_SCORE, negateBacklash: true, noteVi };
}

// ---------------------------------------------------------------------------
// A4 — Abode Synergies & Production Queue
// ---------------------------------------------------------------------------

function lv(facilities, key) {
  return Math.max(0, Math.trunc(Number(facilities?.[key]) || 0));
}

export const ABODE_SYNERGIES = Object.freeze([
  Object.freeze({ code: 'alchemy_garden', nameVi: 'Đan Viên Tương Sinh', descVi: 'Đan Phòng + Dược Viên: -10% phí luyện, +1 dược thảo.', test: (f) => lv(f, 'pillRoom') >= 1 && lv(f, 'herbGarden') >= 1, bonuses: Object.freeze({ alchemyFeeDiscountPct: 10, bonusHerbs: 1 }) }),
  Object.freeze({ code: 'spirit_ward', nameVi: 'Tụ Linh Hộ Trận', descVi: 'Tụ Linh Trận ≥2 + Hộ Trận: +15% Tu Vi động phủ, +4 đạo tâm.', test: (f) => lv(f, 'spiritArray') >= 2 && lv(f, 'wardArray') >= 1, bonuses: Object.freeze({ abodeExpBonusPct: 15, daoHeartBonus: 4 }) }),
  Object.freeze({ code: 'beast_garden', nameVi: 'Thú Viên Cộng Dưỡng', descVi: 'Thú Lan + Dược Viên: +4 kinh nghiệm linh thú/ngày, +1 yêu tài.', test: (f) => lv(f, 'beastPen') >= 1 && lv(f, 'herbGarden') >= 1, bonuses: Object.freeze({ beastXpPerDay: 4, bonusBeastMats: 1 }) }),
  Object.freeze({ code: 'grand_abode', nameVi: 'Động Phủ Đại Thành', descVi: '≥3 công trình cấp 2: -1 ngày luyện chế, +10% sản lượng.', test: (f) => Object.keys(f ?? {}).filter((k) => lv(f, k) >= 2).length >= 3, bonuses: Object.freeze({ queueDaysCut: 1, yieldBonusPct: 10 }) })
]);

const SYNERGY_KEYS = ['alchemyFeeDiscountPct', 'bonusHerbs', 'abodeExpBonusPct', 'daoHeartBonus', 'beastXpPerDay', 'bonusBeastMats', 'queueDaysCut', 'yieldBonusPct'];

export function computeAbodeSynergies(state) {
  const result = { activeSynergies: [] };
  for (const key of SYNERGY_KEYS) result[key] = 0;
  if (!state.abode?.founded) return result;
  const facilities = state.abode.facilities ?? {};
  for (const syn of ABODE_SYNERGIES) {
    if (!syn.test(facilities)) continue;
    result.activeSynergies.push({ code: syn.code, nameVi: syn.nameVi, descVi: syn.descVi });
    for (const [key, value] of Object.entries(syn.bonuses)) result[key] += value;
  }
  return result;
}

export const MAX_CRAFT_QUEUE = 3;
const BASE_QUEUE_DAYS = 3;

function ensureCraftQueue(state) {
  if (!Array.isArray(state.abode.craftQueue)) state.abode.craftQueue = [];
  if (!Number.isInteger(state.abode.nextCraftQueueId) || state.abode.nextCraftQueueId < 1) {
    state.abode.nextCraftQueueId = state.abode.craftQueue.reduce((m, e) => Math.max(m, Number(e?.id) || 0), 0) + 1;
  }
  return state.abode.craftQueue;
}

export function queueAbodeRecipe(state, recipeId) {
  if (!state.abode?.founded) throw new SimError('queue.abode', 'Cần khai lập động phủ trước khi mở Linh Phường.');
  const recipe = RECIPES.find((r) => String(r.id) === String(recipeId));
  if (!recipe) throw new SimError('queue.recipe', 'Phương luyện chế không hợp lệ.');
  if (isPillRecipe(recipe)) ensureAlchemyState(state);
  else ensureWorkshopState(state);
  if (!isRecipeKnown(state, recipe)) throw new SimError('recipe.unknown', `${recipe.nameVi} chưa được học; hãy lĩnh ngộ tại Bách Nghệ.`);
  const queue = ensureCraftQueue(state);
  if (queue.length >= MAX_CRAFT_QUEUE) throw new SimError('queue.full', `Linh Phường chỉ chứa tối đa ${MAX_CRAFT_QUEUE} mẻ luyện chế.`);
  const cityId = currentCityId(state);
  const needs = aggregateNeeds(recipe.ingredients ?? []);
  const missing = missingNeeds(state, cityId, needs);
  if (missing.length) throw new SimError('queue.ingredients', `Thiếu nguyên liệu: ${describeMissing(missing)}.`);
  consumeNeeds(state, cityId, needs);
  const retainerCount = state.abode.assignedRetainerIds?.length ?? 0;
  const synergies = computeAbodeSynergies(state);
  const daysLeft = Math.max(1, BASE_QUEUE_DAYS - retainerCount - synergies.queueDaysCut);
  const entry = {
    id: state.abode.nextCraftQueueId++,
    recipeId: recipe.id,
    nameVi: recipe.nameVi,
    outputItemId: recipe.outputItemId,
    outputQty: recipe.outputQty || 1,
    daysLeft
  };
  queue.push(entry);
  return { ok: true, entry, message: `Đưa ${recipe.nameVi} vào Linh Phường (${daysLeft} ngày).`, daysAdvanced: 0 };
}

export function collectAbodeQueue(state) {
  const queue = Array.isArray(state.abode?.craftQueue) ? state.abode.craftQueue : [];
  const ready = queue.filter((e) => Number(e.daysLeft) <= 0);
  if (!ready.length) throw new SimError('queue.empty', 'Chưa có mẻ luyện chế nào hoàn tất.');
  const cityId = currentCityId(state);
  const delivered = [];
  for (const e of ready) {
    const qty = Math.max(1, Math.trunc(Number(e.outputQty) || 1));
    setBagQty(state, cityId, e.outputItemId, bagQty(state, cityId, e.outputItemId) + qty);
    delivered.push({ itemId: e.outputItemId, qty, nameVi: e.nameVi });
  }
  state.abode.craftQueue = queue.filter((e) => Number(e.daysLeft) > 0);
  const message = `Thu hoạch Linh Phường: ${delivered.map((d) => `${d.nameVi} ×${d.qty}`).join(', ')}.`;
  return { ok: true, delivered, message, daysAdvanced: 0 };
}

// ---------------------------------------------------------------------------
// Day tick
// ---------------------------------------------------------------------------

function completeAvatarCommission(state, avatar) {
  const job = avatar.activeCommission;
  const cash = Math.max(0, Math.round(Number(job.rewardCash) || 0));
  const fame = Math.max(0, Math.round(Number(job.rewardFame) || 0));
  if (!state.ledger || typeof state.ledger !== 'object') state.ledger = { liquid: 0 };
  state.ledger.liquid = (Number.isFinite(state.ledger.liquid) ? state.ledger.liquid : 0) + cash;
  state.player.fame = Math.min(99999, (Number(state.player.fame) || 0) + fame);
  const comm = Array.isArray(state.commissions) ? state.commissions.find((c) => c && String(c.id) === String(job.id)) : null;
  if (comm) comm.status = 'done';
  avatar.activeCommission = null;
  logChronicle(state, `${avatar.nameVi} hoàn tất ủy thác`, `Hoàn thành "${job.titleVi}" (+${cash} linh thạch, +${fame} danh vọng).`);
  return { titleVi: job.titleVi, cash, fame };
}

function grantAvatarMethodXp(state, avatar, days) {
  const entry = findLearnedMethod(state, avatar.assignedMethodCode);
  if (!entry) return 0;
  const gain = Math.round(days * AVATAR_METHOD_XP_PER_DAY);
  const before = Math.max(0, Number(entry.xp) || 0);
  const cap = Number.isFinite(entry.xpCap) && entry.xpCap > 0 ? entry.xpCap : AVATAR_METHOD_XP_CAP;
  entry.xp = Math.min(cap, before + gain);
  return entry.xp - before;
}

export function tickTacticsAvatarQueueDays(state, days) {
  const d = Math.max(0, Math.trunc(Number(days) || 0));
  const report = { queueReady: 0, commissionDone: null, methodXp: 0, spiritDiskExpired: false };
  if (d <= 0) return report;
  if (Array.isArray(state.abode?.craftQueue)) {
    for (const e of state.abode.craftQueue) {
      e.daysLeft = Math.max(0, (Math.trunc(Number(e.daysLeft) || 0)) - d);
      if (e.daysLeft === 0) report.queueReady += 1;
    }
  }
  const avatar = state.player?.avatar;
  if (avatar) {
    if (avatar.activeCommission && today(state) >= avatar.activeCommission.doneDay) {
      report.commissionDone = completeAvatarCommission(state, avatar);
    }
    if (avatar.assignedMethodCode) report.methodXp = grantAvatarMethodXp(state, avatar, d);
  }
  const tactics = state.player?.tactics;
  if (tactics && tactics.spiritDiskExpiresDay >= 0 && today(state) > tactics.spiritDiskExpiresDay) {
    tactics.spiritDiskExpiresDay = -1;
    report.spiritDiskExpired = true;
  }
  return report;
}

// ---------------------------------------------------------------------------
// Command routers
// ---------------------------------------------------------------------------

function parseCommand(commandId) {
  const parts = String(commandId ?? '').split(':');
  if (parts[0] !== 'tactics') return { action: null, args: [] };
  return { action: parts[1] ?? null, args: parts.slice(2) };
}

export function previewTacticsCommand(state, commandId) {
  const { action, args } = parseCommand(commandId);
  switch (action) {
    case 'arm': {
      const f = FIELD_FORMATIONS[args[0]];
      if (!f) return 'Trận bàn không hợp lệ.';
      return `Bày ${f.nameVi}: tốn ${f.flags.map(itemName).join(' + ')}. ${f.descVi}`;
    }
    case 'disarm':
      return 'Thu hồi trận bàn đang vận hành, hoàn trả nguyên trận kỳ vào túi.';
    case 'promote_avatar': {
      const puppet = ensurePuppetsState(state).active.find((p) => String(p.id) === String(args[0]));
      if (!puppet) return 'Không tìm thấy Hồn Khôi này.';
      return `Dùng 1 ${itemName(args[1])} hóa ${puppet.nameVi} thành Thân Ngoại Hóa Thân (Hồn Khôi sẽ mất khỏi đội trợ chiến).`;
    }
    case 'avatar_method':
      return `Giao Hóa Thân chuyên tu công pháp ${args[0]} (+${AVATAR_METHOD_XP_PER_DAY} tu luyện mỗi ngày).`;
    case 'avatar_commission': {
      const comm = (state.commissions ?? []).find((c) => c && String(c.id) === String(args[0]));
      if (!comm) return 'Không tìm thấy ủy thác này.';
      return `Phái Hóa Thân làm "${comm.titleVi}" trong ${AVATAR_COMMISSION_DAYS} ngày (+${comm.rewardCash || 0} linh thạch, +${comm.rewardFame || 0} danh vọng).`;
    }
    case 'queue_craft': {
      const recipe = RECIPES.find((r) => String(r.id) === String(args[0]));
      if (!recipe) return 'Phương luyện chế không hợp lệ.';
      if (isPillRecipe(recipe)) ensureAlchemyState(state);
      else ensureWorkshopState(state);
      if (!isRecipeKnown(state, recipe)) return `${recipe.nameVi} chưa được học; hãy lĩnh ngộ tại Bách Nghệ.`;
      return `Đưa ${recipe.nameVi} vào Linh Phường: tiêu hao nguyên liệu ngay, thành phẩm ×${recipe.outputQty || 1} sau vài ngày.`;
    }
    case 'collect_queue':
      return 'Thu hoạch mọi mẻ luyện chế đã hoàn tất trong Linh Phường.';
    default:
      return 'Lệnh trận bàn không hợp lệ.';
  }
}

export function executeTacticsCommand(state, commandId) {
  const { action, args } = parseCommand(commandId);
  switch (action) {
    case 'arm': return armFieldFormation(state, args[0]);
    case 'disarm': return disarmFieldFormation(state);
    case 'promote_avatar': return promotePuppetToAvatar(state, args[0], args[1]);
    case 'avatar_method': return assignAvatarMethod(state, args[0]);
    case 'avatar_commission': return dispatchAvatarCommission(state, args[0]);
    case 'queue_craft': return queueAbodeRecipe(state, args[0]);
    case 'collect_queue': return collectAbodeQueue(state);
    default: throw new SimError('tactics.command', 'Lệnh trận bàn không hợp lệ.');
  }
}

// ---------------------------------------------------------------------------
// Sections (read-only; never mutate state)
// ---------------------------------------------------------------------------

function learnedMethodCodes(state) {
  const learned = state.cultivation?.methods?.learned;
  if (!learned || typeof learned !== 'object') return [];
  if (Array.isArray(learned)) return learned.filter((m) => m?.code).map((m) => String(m.code));
  return Object.keys(learned);
}

export function renderTacticsAvatarSection(state) {
  const rows = [];
  const tactics = state.player?.tactics;
  const now = today(state);
  const cityId = currentCityId(state);
  const activeCode = isCombatDisk(tactics?.activeFormation) ? tactics.activeFormation : null;
  const spiritActive = Boolean(tactics) && tactics.spiritDiskExpiresDay >= 0 && now <= tactics.spiritDiskExpiresDay;

  for (const f of Object.values(FIELD_FORMATIONS)) {
    const isSpirit = f.code === SPIRIT_DISK_CODE;
    const running = isSpirit ? spiritActive : activeCode === f.code;
    const affordable = missingNeeds(state, cityId, flagNeeds(f)).length === 0;
    if (!running && !affordable) continue;
    const blocked = isSpirit ? spiritActive : Boolean(activeCode);
    const commands = running
      ? [{ id: 'tactics:disarm', label: 'Thu trận', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Hoàn trận kỳ' }]
      : blocked ? [] : [{ id: `tactics:arm:${f.code}`, label: 'Bày trận', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: f.flags.map(itemName).join(' + ') }];
    rows.push({
      key: `formation:${f.code}`,
      cells: [f.nameVi, f.flags.map(itemName).join(' + '), running ? (isSpirit ? `Còn ${Math.max(0, tactics.spiritDiskExpiresDay - now)} ngày` : 'Đã bày') : 'Sẵn sàng', isSpirit ? `+${f.expBonusPct}% Tu Vi` : 'Dùng 1 trận'],
      commands,
      title: f.nameVi,
      details: [{ label: 'Hiệu quả', value: f.descVi }],
      rarityHint: running ? 'epic' : 'rare',
      tags: ['gate'],
      isMuted: !running && blocked
    });
  }

  const avatar = state.player?.avatar;
  if (avatar) {
    const commands = [];
    if (!avatar.activeCommission) {
      for (const c of (Array.isArray(state.commissions) ? state.commissions : []).filter((x) => x?.status === 'open').slice(0, 3)) {
        commands.push({ id: `tactics:avatar_commission:${c.id}`, label: `Ủy thác: ${c.titleVi}`, kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${AVATAR_COMMISSION_DAYS} ngày` });
      }
    }
    for (const code of learnedMethodCodes(state).filter((c) => c !== avatar.assignedMethodCode).slice(0, 3)) {
      commands.push({ id: `tactics:avatar_method:${code}`, label: `Chuyên tu ${code}`, kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Miễn phí' });
    }
    const job = avatar.activeCommission;
    rows.push({
      key: 'avatar',
      cells: [avatar.nameVi, `Bậc ${avatar.rank}`, job ? `Ủy thác: ${job.titleVi} (còn ${Math.max(0, job.doneDay - now)} ngày)` : 'Nhàn rỗi', avatar.assignedMethodCode ? `Tu ${avatar.assignedMethodCode}` : 'Chưa giao công pháp'],
      commands,
      title: avatar.nameVi,
      details: [
        { label: 'Cảnh giới', value: `Tầng ${avatar.realmTier}` },
        { label: 'Thế Kiếp', value: `Khi độ kiếp, Hóa Thân chắn lôi: +${TRIBULATION_SACRIFICE_SCORE} điểm và miễn phản phệ (Hóa Thân tan biến).` }
      ],
      rarityHint: 'legendary',
      tags: ['gate'],
      isMuted: false
    });
  } else {
    const matId = AVATAR_MAT_IDS.find((id) => bagQty(state, cityId, id) >= 1);
    const puppets = Array.isArray(state.player?.puppets?.active) ? state.player.puppets.active : [];
    if (matId !== undefined) {
      for (const p of puppets.filter((x) => AVATAR_ELIGIBLE_RANKS.includes(String(x.rank)))) {
        rows.push({
          key: `avatar_candidate:${p.id}`,
          cells: [p.nameVi, `Bậc ${p.rank}`, `Vật dẫn: ${itemName(matId)}`, 'Có thể hóa thân'],
          commands: [{ id: `tactics:promote_avatar:${p.id}:${matId}`, label: 'Luyện Hóa Thân', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `1 ${itemName(matId)} · mất Hồn Khôi` }],
          title: `Hóa Thân · ${p.nameVi}`,
          details: [{ label: 'Đánh đổi', value: 'Hồn Khôi bị dung nhập và rời đội trợ chiến.' }],
          rarityHint: 'epic',
          tags: ['gate'],
          isMuted: false
        });
      }
    }
  }

  return {
    heading: 'Trận Bàn & Phân Thân',
    columns: ['Tên', 'Yêu cầu', 'Trạng thái', 'Hiệu quả'],
    rows,
    isHiddenWhenEmpty: true,
    viewMode: 'DefaultTable'
  };
}

export function renderAbodeQueueSynergySection(state) {
  const rows = [];
  if (state.abode?.founded) {
    ensureAlchemyState(state);
    ensureWorkshopState(state);
  }
  const synergies = computeAbodeSynergies(state);
  for (const s of synergies.activeSynergies) {
    rows.push({
      key: `synergy:${s.code}`,
      cells: [s.nameVi, 'Cộng hưởng', 'Đang kích hoạt', s.descVi],
      commands: [],
      title: s.nameVi,
      details: [{ label: 'Hiệu quả', value: s.descVi }],
      rarityHint: 'epic',
      tags: ['abode'],
      isMuted: false
    });
  }
  const queue = Array.isArray(state.abode?.craftQueue) ? state.abode.craftQueue : [];
  for (const e of queue) {
    const ready = Number(e.daysLeft) <= 0;
    rows.push({
      key: `craft_queue:${e.id}`,
      cells: [e.nameVi, `×${e.outputQty}`, ready ? 'Hoàn tất' : `Còn ${e.daysLeft} ngày`, itemName(e.outputItemId)],
      commands: ready ? [{ id: 'tactics:collect_queue', label: 'Thu hoạch', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '0 ngày' }] : [],
      title: e.nameVi,
      details: [{ label: 'Linh Phường', value: `${queue.length}/${MAX_CRAFT_QUEUE} mẻ` }],
      rarityHint: ready ? 'rare' : 'uncommon',
      tags: ['craft'],
      isMuted: !ready
    });
  }
  if (state.abode?.founded && queue.length < MAX_CRAFT_QUEUE) {
    const cityId = currentCityId(state);
    const craftable = RECIPES.filter((r) => isRecipeKnown(state, r) && missingNeeds(state, cityId, aggregateNeeds(r.ingredients ?? [])).length === 0).slice(0, 6);
    for (const r of craftable) {
      rows.push({
        key: `craft_option:${r.id}`,
        cells: [r.nameVi, `×${r.outputQty || 1}`, 'Đủ nguyên liệu', itemName(r.outputItemId)],
        commands: [{ id: `tactics:queue_craft:${r.id}`, label: 'Đưa vào Linh Phường', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Nguyên liệu' }],
        title: r.nameVi,
        details: [{ label: 'Mô tả', value: r.descVi ?? '' }],
        rarityHint: 'common',
        tags: ['craft'],
        isMuted: false
      });
    }
  }
  return {
    heading: 'Linh Phường & Cộng Hưởng Động Phủ',
    columns: ['Hạng mục', 'Sản lượng', 'Trạng thái', 'Chi tiết'],
    rows,
    isHiddenWhenEmpty: true,
    viewMode: 'DefaultTable'
  };
}
