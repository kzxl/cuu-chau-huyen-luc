/** Deterministic material evolution, named blueprints, and relic appraisal. */
import { chargeLiquid } from '../core/ledger.js';
import { InventoryBag } from '../core/inventory-bag.js';
import { SimError } from '../core/state.js';
import { logChronicle } from '../core/state-utils.js';
import { findItem } from './economy-data.js';
import { EQUIP_SLOTS, afterGearRemoved } from './equipment.js';
import { hasUpgradedStowedGear, recordGearDeed } from './gear-memory.js';

export const ESSENCE_TYPES = Object.freeze({
  metal: 'Kim Tinh', wood: 'Mộc Tinh', water: 'Thủy Tinh', fire: 'Hỏa Tinh',
  earth: 'Thổ Tinh', thunder: 'Lôi Tinh', void: 'Hư Không Tinh',
});

export const DECONSTRUCT_TABLE = Object.freeze({
  14: Object.freeze({ fire: 2 }), 15: Object.freeze({ water: 2 }),
  16: Object.freeze({ metal: 3, fire: 1 }), 6: Object.freeze({ metal: 2, earth: 2 }),
  34: Object.freeze({ earth: 1, wood: 1 }), 35: Object.freeze({ fire: 2, water: 1 }),
  36: Object.freeze({ thunder: 4, void: 1 }), 45: Object.freeze({ wood: 1 }),
  46: Object.freeze({ earth: 1, metal: 1 }), 47: Object.freeze({ water: 1, wood: 1 }),
  48: Object.freeze({ earth: 2 }), 49: Object.freeze({ metal: 2 }),
  50: Object.freeze({ water: 2 }), 51: Object.freeze({ wood: 3 }),
  52: Object.freeze({ fire: 3 }), 53: Object.freeze({ water: 3 }),
  54: Object.freeze({ thunder: 3 }), 55: Object.freeze({ fire: 2, void: 2 }),
  // Newer crafted gear (recipes 40–43): Tử Trúc Tiêu, Tinh Thiết Kích, Huyền Quy Thuẫn, Đạp Vân Ngoa.
  71: Object.freeze({ wood: 3, fire: 1 }), 76: Object.freeze({ metal: 5, void: 1 }),
  79: Object.freeze({ earth: 3, water: 2 }), 83: Object.freeze({ thunder: 2, wood: 2 }),
});

/** Unappraised relics whose lore is lost when broken down. */
const RELIC_WARN_IDS = new Set([36, 55]);
const slotLabelVi = (slotKey) => SLOT_BY_KEY.get(String(slotKey))?.label ?? String(slotKey);
const essenceListVi = (essences) => Object.entries(essences).map(([key, qty]) => `${qty} ${ESSENCE_TYPES[key] ?? key}`).join(', ');

function destroyWarningVi(state, itemId) {
  const id = Number(itemId);
  const notes = [];
  if (RELIC_WARN_IDS.has(id) && state.player?.craftEvo?.appraisals?.[id]?.stage !== 'understood') notes.push('di vật chưa giám định, mất manh mối danh phổ');
  if (state.player?.gearMemory && hasUpgradedStowedGear(state, id)) notes.push('bản đã tế luyện hoặc lưu danh trong túi có thể bị hủy');
  return notes.length ? ` Cảnh báo: ${notes.join('; ')}.` : '';
}

const chain = (code, nameVi, essences, reqItems, outputItemId, fee, descVi) => Object.freeze({
  code, nameVi, essences: Object.freeze(essences), reqItems: Object.freeze(reqItems),
  outputItemId, outputQty: 1, fee, descVi,
});

export const TRANSMUTE_CHAINS = Object.freeze({
  fire_spirit_jade: chain('fire_spirit_jade', 'Hỏa Linh Ngọc', { fire: 3 }, {}, 14, 20, 'Ngưng tụ hỏa tinh thành ngọc hỏa linh.'),
  mystic_ice_crystal: chain('mystic_ice_crystal', 'Huyền Băng Tinh', { water: 3 }, {}, 15, 20, 'Kết thủy tinh thành băng tinh.'),
  sword_blank: chain('sword_blank', 'Kiếm Phôi Thục Sơn', { metal: 4, fire: 2 }, {}, 16, 60, 'Rèn phôi kiếm từ kim hỏa tinh.'),
  dark_iron_armor: chain('dark_iron_armor', 'Huyền Thiết Giáp', { metal: 3, earth: 3 }, {}, 6, 60, 'Kết kim thổ thành huyền thiết giáp.'),
  tribulation_ward: chain('tribulation_ward', 'Hộ Mạch Độ Kiếp Phù', { earth: 2, void: 1 }, { 45: 1 }, 28, 45, 'Dùng yêu bì làm phù nền hộ mạch.'),
  rune_thunder: chain('rune_thunder', 'Cửu Tiêu Lôi Phù', { thunder: 2, fire: 1 }, { 46: 1 }, 40, 45, 'Khắc lôi hỏa lên linh cốt.'),
  rune_qi: chain('rune_qi', 'Tụ Linh Trận Phù', { wood: 2, water: 1 }, { 47: 1 }, 43, 40, 'Dệt trận văn tụ linh bằng độc nang.'),
  spirit_orb_core: chain('spirit_orb_core', 'Ngũ Hành Linh Châu', { metal: 1, wood: 1, water: 1, fire: 1, earth: 1, void: 1 }, { 36: 1 }, 44, 120, 'Hợp ngũ hành và lôi hạch thành linh châu.'),
});

export const NAMED_BLUEPRINTS = Object.freeze({
  crimson_sky_blade: Object.freeze({ code: 'crimson_sky_blade', nameVi: 'Xích Tiêu Danh Kiếm', slot: 'sword', reqRelicId: 35, essences: Object.freeze({ metal: 3, fire: 3 }), baseItemId: 16, combat: 10, delvePct: 4, fee: 180 }),
  tortoise_aegis_armor: Object.freeze({ code: 'tortoise_aegis_armor', nameVi: 'Huyền Vũ Thần Giáp', slot: 'armor', reqRelicId: 36, essences: Object.freeze({ earth: 3, water: 3 }), baseItemId: 6, combat: 8, fatigueRed: 6, daoHeart: 4, fee: 180 }),
  star_void_ring: Object.freeze({ code: 'star_void_ring', nameVi: 'Tinh Hư Giới Chỉ', slot: 'ring', reqRelicId: 44, essences: Object.freeze({ void: 2, metal: 2 }), baseItemId: 37, combat: 6, daoHeart: 4, fee: 140 }),
  thunder_soul_pearl: Object.freeze({ code: 'thunder_soul_pearl', nameVi: 'Lôi Hồn Bảo Châu', slot: 'pearl', reqRelicId: 9, essences: Object.freeze({ thunder: 3, void: 1 }), baseItemId: 9, combat: 9, delvePct: 6, fee: 180 }),
  cloud_strider_belt: Object.freeze({ code: 'cloud_strider_belt', nameVi: 'Đạp Vân Linh Đai', slot: 'belt', reqRelicId: 21, essences: Object.freeze({ wood: 3, thunder: 2 }), baseItemId: 38, combat: 6, fatigueRed: 5, fee: 140 }),
  nine_heavens_incense: Object.freeze({ code: 'nine_heavens_incense', nameVi: 'Cửu Tiêu Đạo Hương', slot: 'incense', reqRelicId: 19, essences: Object.freeze({ wood: 2, void: 2 }), baseItemId: 8, daoHeart: 6, masterwork: 4, fee: 140 }),
});

export const GEAR_GROWTH_FORKS = Object.freeze({
  fortified: Object.freeze({ nameVi: 'Bất Hoại Khí Hồn', combat: 6, fatigueRed: 6, daoHeart: 4 }),
  counter_burst: Object.freeze({ nameVi: 'Phản Sát Khí Hồn', combat: 12, delvePct: 8, fatigueRed: -2 }),
});

export const APPRAISAL_RELICS = Object.freeze([
  [9, 'Dạ Minh Châu', 'Minh châu lưu dấu tinh tú cổ.', 'Ánh châu soi thấy lôi văn ẩn.', 'thunder_soul_pearl'],
  [18, 'Đạo Kinh Tàn Quyển', 'Tàn quyển ghi đạo pháp viễn cổ.', 'Chân ngôn dẫn lối đọc di vật.', 'star_void_ring'],
  [19, 'Long Châu Mảnh', 'Mảnh long châu còn vương long tức.', 'Mộc khí đưa hương trầm vào mộng.', 'nine_heavens_incense'],
  [21, 'Hổ Phách Tinh', 'Hổ phách phong ấn linh trùng cổ.', 'Lôi sáng mở đường vân trên hổ phách.', 'cloud_strider_belt'],
  [35, 'Yêu Hạch Trung Phẩm', 'Yêu hạch giữ lại kiếm ý của chủ cũ.', 'Hỏa kim cộng minh thành kiếm phổ.', 'crimson_sky_blade'],
  [36, 'Thiên Lôi Tinh Hạch', 'Tinh hạch sấm sét mang khí tức huyền vũ.', 'Thổ thủy điều hòa lôi lực.', 'tortoise_aegis_armor'],
  [44, 'Ngũ Hành Linh Châu', 'Linh châu cân bằng ngũ hành.', 'Hư tinh trong châu chỉ về giới chỉ.', 'star_void_ring'],
  [55, 'Yêu Vương Chi Huyết', 'Huyết mạch yêu vương còn lưu đạo ấn.', 'Đạo ấn dẫn tới cổ phương đã thất truyền.', 'crimson_sky_blade'],
].map(([itemId, nameVi, loreVi, revealHintVi, linkedBlueprintCode]) => Object.freeze({ itemId, nameVi, loreVi, revealHintVi, linkedBlueprintCode })));

const APPRAISAL_BY_ID = new Map(APPRAISAL_RELICS.map((item) => [item.itemId, item]));
const SLOT_BY_KEY = new Map(EQUIP_SLOTS.map((slot) => [slot.key, slot]));

function fail(code, message) { throw new SimError(code, message); }
function cityIdOf(state) { return state?.player?.currentCityId ?? 1; }
function bagQty(state, itemId) { return InventoryBag.qty(state, cityIdOf(state), itemId); }
function consumeBag(state, itemId, qty) {
  InventoryBag.take(state, cityIdOf(state), itemId, qty, {
    code: 'evo.item_insufficient',
    message: `Trong túi không đủ ${findItem(itemId)?.nameVi ?? `vật phẩm #${itemId}`}.`,
  });
}
function spendEssences(state, costs) {
  const evo = ensureWorkshopEvoState(state);
  for (const [key, qty] of Object.entries(costs)) if ((evo.essences[key] ?? 0) < qty) fail('evo.essence_insufficient', `Không đủ ${ESSENCE_TYPES[key] ?? key}.`);
  for (const [key, qty] of Object.entries(costs)) evo.essences[key] -= qty;
}

export function ensureWorkshopEvoState(state) {
  if (!state?.player) fail('evo.state', 'Không có nhân vật để tiến hóa xưởng rèn.');
  const current = state.player.craftEvo && typeof state.player.craftEvo === 'object' ? state.player.craftEvo : {};
  state.player.craftEvo = current;
  if (!current.essences || typeof current.essences !== 'object') current.essences = {};
  for (const key of ['deconstructedCount', 'transmutedCount']) current[key] = Math.max(0, Math.trunc(Number(current[key]) || 0));
  for (const key of ['slotBlueprints', 'slotUses', 'slotForks', 'appraisals']) if (!current[key] || typeof current[key] !== 'object') current[key] = {};
  return current;
}

export function deconstructItem(state, itemId, qty = 1) {
  const id = Number(itemId); const count = Number(qty);
  const reward = DECONSTRUCT_TABLE[id];
  if (!reward) fail('evo.item_unknown', 'Vật phẩm này không thể phân giải.');
  if (!Number.isInteger(count) || count < 1) fail('evo.qty', 'Số lượng phân giải phải là số nguyên dương.');
  consumeBag(state, id, count);
  // Breaking down plain copies first: trim stowed gear memory and crafted provenance to the copies still owned.
  afterGearRemoved(state, id, { preferFresh: true });
  const evo = ensureWorkshopEvoState(state);
  for (const [type, amount] of Object.entries(reward)) evo.essences[type] = (evo.essences[type] ?? 0) + amount * count;
  evo.deconstructedCount += count;
  return { itemId: id, qty: count, essences: Object.fromEntries(Object.entries(reward).map(([key, amount]) => [key, amount * count])) };
}

export function transmuteChain(state, chainCode) {
  const recipe = TRANSMUTE_CHAINS[String(chainCode)];
  if (!recipe) fail('evo.chain_unknown', 'Cổ phương chuyển hóa không tồn tại.');
  const evo = ensureWorkshopEvoState(state);
  for (const [key, qty] of Object.entries(recipe.essences)) if ((evo.essences[key] ?? 0) < qty) fail('evo.essence_insufficient', `Không đủ ${ESSENCE_TYPES[key] ?? key}.`);
  for (const [id, qty] of Object.entries(recipe.reqItems)) if (bagQty(state, id) < qty) fail('evo.item_insufficient', `Thiếu vật phẩm nền #${id}.`);
  if ((state.ledger?.liquid ?? 0) < recipe.fee) fail('ledger.insufficient', 'Không đủ linh thạch.');
  spendEssences(state, recipe.essences);
  for (const [id, qty] of Object.entries(recipe.reqItems)) consumeBag(state, id, qty);
  chargeLiquid(state, recipe.fee, 'WORKSHOP.EVO.TRANSMUTE', `Chuyển hóa ${recipe.nameVi}`, 'workshop-evolution');
  InventoryBag.add(state, cityIdOf(state), recipe.outputItemId, recipe.outputQty);
  evo.transmutedCount += 1;
  return { ...recipe, outputQty: recipe.outputQty };
}

export function forgeNamedBlueprint(state, blueprintCode) {
  const blueprint = NAMED_BLUEPRINTS[String(blueprintCode)];
  if (!blueprint) fail('evo.blueprint_unknown', 'Danh phổ này không tồn tại.');
  const evo = ensureWorkshopEvoState(state);
  const worn = state.player?.equipment?.[blueprint.slot];
  if (worn == null) fail('evo.slot_empty', 'Ô trang bị tương ứng đang trống.');
  if (blueprint.baseItemId != null && Number(worn) !== Number(blueprint.baseItemId)) {
    const baseName = findItem(blueprint.baseItemId)?.nameVi ?? `vật phẩm #${blueprint.baseItemId}`;
    fail('evo.blueprint_base', `${blueprint.nameVi} chỉ đúc được trên ${baseName}; hãy trang bị ${baseName} vào ô ${slotLabelVi(blueprint.slot)}.`);
  }
  if (evo.appraisals[blueprint.reqRelicId]?.stage !== 'understood' && evo.deconstructedCount + evo.transmutedCount < 3) fail('evo.blueprint_locked', 'Danh phổ chưa được khai mở.');
  for (const [key, qty] of Object.entries(blueprint.essences)) if ((evo.essences[key] ?? 0) < qty) fail('evo.essence_insufficient', `Không đủ ${ESSENCE_TYPES[key] ?? key}.`);
  if ((state.ledger?.liquid ?? 0) < blueprint.fee) fail('ledger.insufficient', 'Không đủ linh thạch.');
  spendEssences(state, blueprint.essences);
  chargeLiquid(state, blueprint.fee, 'WORKSHOP.EVO.FORGE', `Rèn ${blueprint.nameVi}`, 'workshop-evolution');
  evo.slotBlueprints[blueprint.slot] = { blueprintCode: blueprint.code, nameVi: blueprint.nameVi, creatorMark: state.player?.name || 'Đạo Hữu', forgedDay: state.clock?.dayIndex ?? 0 };
  state.player.fame = (Number(state.player.fame) || 0) + 12;
  logChronicle(state, `Rèn danh khí: ${blueprint.nameVi}`, `${state.player.name || 'Đạo Hữu'} đã rèn ${blueprint.nameVi}.`);
  const deed = recordGearDeed(state, blueprint.slot, { kind: 'blueprint', summary: `Đúc thành danh phổ ${blueprint.nameVi}`, fameDelta: 25 });
  return { blueprintCode: blueprint.code, slot: blueprint.slot, fameGained: 12, essencesSpent: { ...blueprint.essences }, fee: blueprint.fee, gearFameGained: 25, gearFame: deed?.record?.fameScore ?? null };
}

export function recordGearCombatUse(state, uses = 1) {
  const count = Math.max(0, Math.trunc(Number(uses) || 0));
  const evo = ensureWorkshopEvoState(state);
  for (const slot of EQUIP_SLOTS) if (state.player?.equipment?.[slot.key] != null) evo.slotUses[slot.key] = Math.min(30, (Number(evo.slotUses[slot.key]) || 0) + count);
  return evo.slotUses;
}

export function chooseGearFork(state, slotKey, branch) {
  const slot = SLOT_BY_KEY.get(String(slotKey)); const evo = ensureWorkshopEvoState(state);
  if (!slot || state.player?.equipment?.[slotKey] == null) fail('evo.slot_empty', 'Ô trang bị đang trống hoặc không hợp lệ.');
  if (!GEAR_GROWTH_FORKS[String(branch)]) fail('evo.fork_unknown', 'Nhánh khí hồn không hợp lệ.');
  if ((evo.slotUses[slotKey] ?? 0) < 10) fail('evo.fork_not_ready', 'Cần ít nhất 10 lần giao chiến với pháp khí này.');
  if (evo.slotForks[slotKey]) fail('evo.fork_exists', 'Ô này đã chọn nhánh khí hồn; hãy đặt lại trước.');
  evo.slotForks[slotKey] = String(branch);
  const fork = GEAR_GROWTH_FORKS[branch];
  const deed = recordGearDeed(state, slotKey, { kind: 'fork', summary: `Định hình thần vận: ${fork.nameVi}`, fameDelta: 15 });
  return { slotKey, branch: String(branch), nameVi: fork.nameVi, gearFameGained: 15, gearFame: deed?.record?.fameScore ?? null };
}

export function resetGearFork(state, slotKey) {
  const evo = ensureWorkshopEvoState(state);
  if (!evo.slotForks[slotKey]) fail('evo.fork_missing', 'Ô này chưa có nhánh khí hồn để đặt lại.');
  chargeLiquid(state, 200, 'WORKSHOP.EVO.RESET', 'Đặt lại nhánh khí hồn', 'workshop-evolution');
  delete evo.slotForks[slotKey];
  return { slotKey, fee: 200 };
}

export function appraiseRelic(state, itemId, { hasAppraisalTitle = false } = {}) {
  const id = Number(itemId); const relic = APPRAISAL_BY_ID.get(id);
  if (!relic) fail('evo.relic_unknown', 'Di vật này không có hồ sơ giám định.');
  const evo = ensureWorkshopEvoState(state); const record = evo.appraisals[id];
  const stage = record?.stage ?? 'unknown';
  if (stage === 'understood') fail('evo.appraisal_complete', 'Di vật đã được lĩnh hội trọn vẹn.');
  if (stage === 'unknown') {
    if (bagQty(state, id) < 1) fail('evo.relic_missing', 'Cần giữ di vật trong túi để giám định.');
    const cost = hasAppraisalTitle ? 0 : 10;
    if ((state.cultivation?.spiritQi ?? 0) < cost) fail('evo.qi_insufficient', 'Không đủ linh khí để giám định.');
    state.cultivation.spiritQi -= cost;
    evo.appraisals[id] = { stage: 'examined' };
    return { itemId: id, stage: 'examined', spiritQiCost: cost, masterworkBonus: computeWorkshopEvolutionBonuses(state).masterworkBonus };
  }
  if (bagQty(state, 18) < 1 && evo.deconstructedCount + evo.transmutedCount < 2) fail('evo.scripture_required', 'Cần giữ Đạo Kinh Tàn Quyển hoặc có hai lần chế tác tiến hóa.');
  evo.appraisals[id] = { stage: 'understood', blueprintCode: relic.linkedBlueprintCode };
  logChronicle(state, `Giám định: ${relic.nameVi}`, `${relic.revealHintVi} Danh phổ liên kết: ${NAMED_BLUEPRINTS[relic.linkedBlueprintCode]?.nameVi ?? relic.linkedBlueprintCode}.`);
  return { itemId: id, stage: 'understood', blueprintCode: relic.linkedBlueprintCode, combatBonus: computeWorkshopEvolutionBonuses(state).combatBonus };
}

export function computeWorkshopEvolutionBonuses(state) {
  const evo = ensureWorkshopEvoState(state); const sum = { combatBonus: 0, delveBonusPct: 0, fatigueReductionPct: 0, daoHeartBonus: 0, masterworkBonus: 0 };
  for (const blueprint of Object.values(NAMED_BLUEPRINTS)) {
    const stamp = evo.slotBlueprints[blueprint.slot];
    if (!stamp || stamp.blueprintCode !== blueprint.code || state.player?.equipment?.[blueprint.slot] == null) continue;
    sum.combatBonus += blueprint.combat ?? 0; sum.delveBonusPct += blueprint.delvePct ?? 0;
    sum.fatigueReductionPct += blueprint.fatigueRed ?? 0; sum.daoHeartBonus += blueprint.daoHeart ?? 0; sum.masterworkBonus += blueprint.masterwork ?? 0;
  }
  for (const [slotKey, branch] of Object.entries(evo.slotForks)) {
    if (state.player?.equipment?.[slotKey] == null) continue;
    const fork = GEAR_GROWTH_FORKS[branch]; if (!fork) continue;
    sum.combatBonus += fork.combat ?? 0; sum.delveBonusPct += fork.delvePct ?? 0;
    sum.fatigueReductionPct += fork.fatigueRed ?? 0; sum.daoHeartBonus += fork.daoHeart ?? 0; sum.masterworkBonus += fork.masterwork ?? 0;
  }
  for (const record of Object.values(evo.appraisals)) {
    if (record?.stage === 'examined' || record?.stage === 'understood') sum.masterworkBonus += 2;
    if (record?.stage === 'understood') sum.combatBonus += 2;
  }
  return {
    combatBonus: Math.min(30, Math.max(0, sum.combatBonus)),
    delveBonusPct: Math.min(16, Math.max(0, sum.delveBonusPct)),
    fatigueReductionPct: Math.min(12, Math.max(0, sum.fatigueReductionPct)),
    daoHeartBonus: Math.min(12, Math.max(0, sum.daoHeartBonus)),
    masterworkBonus: Math.min(12, Math.max(0, sum.masterworkBonus)),
  };
}

export function previewCraftEvoCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':');
  if (parts[0] !== 'craft_evo') fail('evo.command', 'Lệnh tiến hóa xưởng không hợp lệ.');
  const [verb, arg, extra] = parts.slice(1);
  if (verb === 'deconstruct') {
    const item = findItem(arg); const reward = DECONSTRUCT_TABLE[Number(arg)];
    if (!reward) fail('evo.item_unknown', 'Vật phẩm này không thể phân giải.');
    const count = Math.max(1, Math.trunc(Number(extra ?? 1)) || 1);
    const gain = Object.fromEntries(Object.entries(reward).map(([key, amount]) => [key, amount * count]));
    return `Phân giải ${item?.nameVi ?? `vật phẩm #${arg}`} × ${count}, thu ${essenceListVi(gain)}.${destroyWarningVi(state, arg)}`;
  }
  if (verb === 'transmute') { const recipe = TRANSMUTE_CHAINS[arg]; if (!recipe) fail('evo.chain_unknown', 'Cổ phương chuyển hóa không tồn tại.'); return `Chuyển hóa ${recipe.nameVi}, tốn ${essenceListVi(recipe.essences)}, phí ${recipe.fee} linh thạch.`; }
  if (verb === 'forge_bp') {
    const blueprint = NAMED_BLUEPRINTS[arg]; if (!blueprint) fail('evo.blueprint_unknown', 'Danh phổ không tồn tại.');
    const baseName = blueprint.baseItemId != null ? findItem(blueprint.baseItemId)?.nameVi : null;
    return `Rèn ${blueprint.nameVi} vào ô ${slotLabelVi(blueprint.slot)}${baseName ? ` (cần đang mang ${baseName})` : ''}: tốn ${essenceListVi(blueprint.essences)}, phí ${blueprint.fee} linh thạch.`;
  }
  if (verb === 'fork') { const fork = GEAR_GROWTH_FORKS[extra]; if (!fork) fail('evo.fork_unknown', 'Nhánh khí hồn không hợp lệ.'); return `Chọn ${fork.nameVi} cho ô ${slotLabelVi(arg)}.`; }
  if (verb === 'reset_fork') return `Đặt lại nhánh khí hồn ô ${slotLabelVi(arg)}, phí 200 linh thạch.`;
  if (verb === 'appraise') { const relic = APPRAISAL_BY_ID.get(Number(arg)); if (!relic) fail('evo.relic_unknown', 'Di vật này không có hồ sơ giám định.'); return `Giám định ${relic.nameVi}.`; }
  fail('evo.command', 'Lệnh tiến hóa xưởng không hợp lệ.');
}

export function executeCraftEvoCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':'); if (parts[0] !== 'craft_evo') fail('evo.command', 'Lệnh tiến hóa xưởng không hợp lệ.');
  const [verb, arg, extra] = parts.slice(1); let result;
  if (verb === 'deconstruct') result = deconstructItem(state, arg, extra === undefined ? 1 : Number(extra));
  else if (verb === 'transmute') result = transmuteChain(state, arg);
  else if (verb === 'forge_bp') result = forgeNamedBlueprint(state, arg);
  else if (verb === 'fork') result = chooseGearFork(state, arg, extra);
  else if (verb === 'reset_fork') result = resetGearFork(state, arg);
  else if (verb === 'appraise') result = appraiseRelic(state, arg);
  else fail('evo.command', 'Lệnh tiến hóa xưởng không hợp lệ.');
  return { ...result, message: craftEvoResultVi(state, verb, result), daysAdvanced: 0 };
}

/** The concrete outcome of an executed craft_evo command (not the preview sentence). */
function craftEvoResultVi(state, verb, result) {
  const evo = ensureWorkshopEvoState(state);
  const gearFameVi = result.gearFameGained ? ` Danh vọng khí +${result.gearFameGained}${result.gearFame != null ? ` (tổng ${result.gearFame})` : ''}.` : '';
  if (verb === 'deconstruct') {
    const name = findItem(result.itemId)?.nameVi ?? `vật phẩm #${result.itemId}`;
    const held = Object.keys(result.essences).map((key) => `${ESSENCE_TYPES[key] ?? key} ${evo.essences[key] ?? 0}`).join(', ');
    return `Đã phân giải ${result.qty} ${name}, thu ${essenceListVi(result.essences)} (đang có: ${held}).`;
  }
  if (verb === 'transmute') return `Đã chuyển hóa ra ${result.outputQty} ${findItem(result.outputItemId)?.nameVi ?? result.nameVi}, tốn ${essenceListVi(result.essences)} và ${result.fee} linh thạch.`;
  if (verb === 'forge_bp') {
    const bp = NAMED_BLUEPRINTS[result.blueprintCode];
    return `Đã đúc ${bp?.nameVi ?? result.blueprintCode} vào ô ${slotLabelVi(result.slot)}, tốn ${essenceListVi(result.essencesSpent ?? bp?.essences ?? {})} và ${result.fee ?? bp?.fee ?? 0} linh thạch. Danh vọng +${result.fameGained}.${gearFameVi}`;
  }
  if (verb === 'fork') return `Ô ${slotLabelVi(result.slotKey)} định hình ${result.nameVi}.${gearFameVi}`;
  if (verb === 'reset_fork') return `Đã đặt lại nhánh khí hồn ô ${slotLabelVi(result.slotKey)}, trừ ${result.fee} linh thạch.`;
  if (verb === 'appraise') {
    const relic = APPRAISAL_BY_ID.get(Number(result.itemId));
    return `Giám định ${relic?.nameVi ?? `di vật #${result.itemId}`}: ${result.stage === 'understood' ? 'đã lĩnh hội, khai mở danh phổ' : 'đã khảo sát'}.`;
  }
  return 'Hoàn tất.';
}

export function renderWorkshopEvolutionSection(state) {
  const evo = ensureWorkshopEvoState(state); const rows = [];
  for (const [type, label] of Object.entries(ESSENCE_TYPES)) if ((evo.essences[type] ?? 0) > 0) rows.push({ category: 'Tinh chất', detail: label, status: String(evo.essences[type]) });
  const seenRelics = new Set();
  for (const [id, record] of Object.entries(evo.appraisals)) if (record?.stage) { seenRelics.add(Number(id)); rows.push({ category: 'Di vật', detail: APPRAISAL_BY_ID.get(Number(id))?.nameVi ?? `Di vật #${id}`, status: record.stage, relicId: Number(id) }); }
  const cityBag = state.bag?.[state.player?.currentCityId ?? 1] ?? {};
  for (const relic of APPRAISAL_RELICS) {
    if (seenRelics.has(relic.itemId)) continue;
    const qty = Number(cityBag[relic.itemId] ?? cityBag[String(relic.itemId)] ?? 0);
    if (qty > 0) rows.push({ category: 'Di vật', detail: relic.nameVi, status: 'unknown', relicId: relic.itemId });
  }
  for (const [slot, stamp] of Object.entries(evo.slotBlueprints)) if (stamp?.blueprintCode) rows.push({ category: 'Danh phổ', detail: stamp.nameVi, status: slot, slotKey: slot });
  for (const [slot, branch] of Object.entries(evo.slotForks)) if (branch) rows.push({ category: 'Khí hồn', detail: GEAR_GROWTH_FORKS[branch]?.nameVi ?? branch, status: slot, slotKey: slot });
  for (const slot of EQUIP_SLOTS) if (state.player?.equipment?.[slot.key] != null && (evo.slotUses[slot.key] ?? 0) >= 10 && !evo.slotForks[slot.key]) rows.push({ category: 'Khí hồn', detail: slot.label, status: 'Có thể chọn nhánh', slotKey: slot.key });
  return { heading: 'Phân Giải, Cổ Phương & Giám Định', columns: ['Hạng mục', 'Chi tiết', 'Trạng thái'], rows, viewMode: 'DefaultTable', isHiddenWhenEmpty: true };
}
