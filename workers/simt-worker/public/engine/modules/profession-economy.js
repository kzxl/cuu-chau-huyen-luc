import { addBagItem } from '../core/inventory-bag.js';
import { findCity } from '../core/world-data.js';
import { awardGuildXp } from './guilds.js';
import { ITEMS, findItem } from './economy-data.js';
import { BEAST_SPECIES } from './spirit-beasts.js';

export const SPECIES_REAGENT_MAP = Object.freeze({
  spider: 47, wolf: 46, serpent: 50, thunder_beast: 54,
  stone_guardian: 48, golden_carapace: 49, roc_tiger: 55, flame_qilin: 52,
});
export const REAGENT_HARVEST_COOLDOWN_DAYS = 7;
export const MAX_HARVESTS_PER_DAY = 3;
export const MIN_HARVEST_BOND = 15;

const dayOf = (state) => Number(state?.clock?.dayIndex ?? 0);
const rosterOf = (state) => state?.player?.beasts?.roster ?? [];
const itemName = (id) => findItem(id)?.nameVi ?? '';

function harvestCheck(state, beastId) {
  const today = dayOf(state);
  const pet = rosterOf(state).find((beast) => String(beast.id) === String(beastId));
  if (!pet) return { ok: false, reasonVi: 'Không tìm thấy linh thú.' };
  if (Number(pet.injuredUntilDay ?? 0) > today) return { ok: false, reasonVi: 'Linh thú đang dưỡng thương.' };
  if (Number(pet.bond ?? 0) < MIN_HARVEST_BOND) return { ok: false, reasonVi: 'Tình thân chưa đủ để thu lấy linh tài.' };
  const nextHarvestDay = Number(pet.lastHarvestDay ?? -99) + REAGENT_HARVEST_COOLDOWN_DAYS;
  if (today < nextHarvestDay) return { ok: false, reasonVi: 'Linh thú cần thêm thời gian hồi phục.', nextHarvestDay };
  const log = state?.player?.beasts?.harvestLog;
  const count = log?.dayIndex === today ? Number(log.count ?? 0) : 0;
  if (count >= MAX_HARVESTS_PER_DAY) return { ok: false, reasonVi: 'Hôm nay đã thu đủ linh tài.', nextHarvestDay, itemId: SPECIES_REAGENT_MAP[pet.speciesCode] };
  const itemId = SPECIES_REAGENT_MAP[pet.speciesCode];
  if (!itemId || !ITEMS.some((item) => item.id === itemId)) return { ok: false, reasonVi: 'Huyết mạch chưa có linh tài tương ứng.' };
  return { ok: true, pet, itemId, nextHarvestDay, count };
}

export function harvestBeastReagent(state, beastId) {
  const check = harvestCheck(state, beastId);
  if (!check.ok) return { ok: false, beastId, message: check.reasonVi, daysAdvanced: 0 };
  const { pet, itemId } = check;
  const today = dayOf(state);
  const qty = pet.tier >= 3 || state.cultivation?.daoPath === 'beast' ? 2 : 1;
  addBagItem(state, state.player?.currentCityId ?? 1, itemId, qty);
  pet.lastHarvestDay = today;
  pet.bond = Math.max(0, Number(pet.bond ?? 0) - 2);
  state.player.beasts.harvestLog = { dayIndex: today, count: check.count + 1 };
  if (state.guilds?.memberships?.gatherer_guild) awardGuildXp(state, 'gatherer_guild', 10);
  const nextHarvestDay = today + REAGENT_HARVEST_COOLDOWN_DAYS;
  return { ok: true, beastId: pet.id, itemId, itemNameVi: itemName(itemId), qty, nextHarvestDay, message: `${pet.nameVi} thu được ${qty} ${itemName(itemId)}.`, daysAdvanced: 0 };
}

const DISCIPLINES = Object.freeze(['forging', 'alchemy', 'talisman', 'cooking', 'appraisal']);
const DISCIPLINE_LABELS_VI = Object.freeze({ forging: 'Rèn Khí', alchemy: 'Luyện Đan', talisman: 'Chế Phù', cooking: 'Linh Thiện', appraisal: 'Giám Bảo' });
const disciplineRecipes = Object.freeze({
  forging: [45, 46, 48, 49, 52, 54], alchemy: [46, 47, 50, 53, 55],
  talisman: [54, 51, 52], cooking: [56, 45, 50], appraisal: [55, 48, 49],
});
export function getCityProfessionDemand(state, cityId = null) {
  const resolvedId = cityId ?? state?.player?.currentCityId ?? 1;
  const city = findCity(resolvedId);
  const specialty = new Set(city?.resourceNodes ?? []);
  const active = (state?.player?.craftRenown?.requests ?? []).filter((request) => request.status === 'active' && DISCIPLINES.includes(request.discipline));
  const demands = DISCIPLINES.map((discipline) => {
    const requests = active.filter((request) => request.discipline === discipline);
    const suggestedItems = [...new Set([...(disciplineRecipes[discipline] ?? []), ...requests.map((request) => Number(request.itemId)).filter(Number.isFinite)])].filter((id) => ITEMS.some((item) => item.id === id));
    const specialtyCount = suggestedItems.filter((id) => specialty.has(id)).length;
    const danger = Number(city?.dangerLevel ?? 0);
    const scarcityPct = Math.max(-15, Math.min(35, requests.length * 12 + danger * 3 - specialtyCount * 5));
    const demandLevel = scarcityPct >= 20 ? 'high' : scarcityPct >= 7 ? 'mid' : 'low';
    return { discipline, labelVi: DISCIPLINE_LABELS_VI[discipline], scarcityPct, demandLevel, suggestedItems };
  });
  return { cityId: city?.id ?? resolvedId, cityNameVi: city?.nameVi ?? '', demands, updatedDay: dayOf(state) };
}

export function getBreederOverview(state) {
  const today = dayOf(state);
  return rosterOf(state).map((pet) => {
    const reagentItemId = SPECIES_REAGENT_MAP[pet.speciesCode];
    const check = harvestCheck(state, pet.id);
    const cooldownDaysLeft = Math.max(0, (Number(pet.lastHarvestDay ?? -99) + REAGENT_HARVEST_COOLDOWN_DAYS) - today);
    return { beastId: pet.id, nameVi: pet.nameVi ?? BEAST_SPECIES[pet.speciesCode]?.nameVi ?? '', speciesCode: pet.speciesCode, reagentItemId, reagentNameVi: itemName(reagentItemId), canHarvest: check.ok, cooldownDaysLeft, reasonVi: check.ok ? '' : check.reasonVi };
  });
}

export function previewProfessionEcoCommand(state, commandId) {
  const command = String(commandId ?? '');
  if (command === 'breed:demand') return getCityProfessionDemand(state);
  if (command.startsWith('breed:harvest:')) return getBreederOverview(state).find((entry) => String(entry.beastId) === command.slice('breed:harvest:'.length)) ?? null;
  return null;
}
export function executeProfessionEcoCommand(state, commandId) {
  const command = String(commandId ?? '');
  if (command === 'breed:demand') return { ok: true, demand: getCityProfessionDemand(state), daysAdvanced: 0 };
  if (command.startsWith('breed:harvest:')) return harvestBeastReagent(state, command.slice('breed:harvest:'.length));
  return { ok: false, message: 'Lệnh nghề nghiệp không hợp lệ.', daysAdvanced: 0 };
}
