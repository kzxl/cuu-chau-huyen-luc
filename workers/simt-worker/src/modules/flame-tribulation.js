import { payLiquid } from '../core/ledger.js';
import { logChronicle } from '../core/state-utils.js';
import { EXP_CAP, SUPPRESSION_CAP_DAYS } from '../core/time-balance.js';
import { hash32 } from './skills/catalog.js';
import { findItem } from './economy-data.js';
import { ensureSlotProvenance, recordGearDeed } from './gear-provenance.js';
import { addWeaponScar, temperScarsToThunder } from './weapon-chronicle.js';

export const WILD_FLAMES = Object.freeze([
  Object.freeze({ code: 'azure_lotus_flame', nameVi: 'Thanh Liên Địa Tâm Hỏa', biome: 'mountain', temper: 55, fireClashBonus: 6, alchemyQualityBonus: 10 }),
  Object.freeze({ code: 'fallen_heart_flame', nameVi: 'Vẫn Lạc Tâm Viêm', biome: 'desert', temper: 78, fireClashBonus: 9, alchemyQualityBonus: 14 }),
  Object.freeze({ code: 'bone_chill_flame', nameVi: 'Cốt Linh Lãnh Hỏa', biome: 'snow', temper: 96, fireClashBonus: 12, alchemyQualityBonus: 18 }),
]);

export const FLAME_FUSIONS = Object.freeze([
  Object.freeze({ code: 'lotus_frost_fusion', nameVi: 'Băng Liên Dị Hỏa', inputs: Object.freeze(['azure_lotus_flame', 'bone_chill_flame']), minRank: 2, fireClashBonus: 16, alchemyQualityBonus: 22 }),
  Object.freeze({ code: 'heart_lotus_fusion', nameVi: 'Tâm Liên Thánh Hỏa', inputs: Object.freeze(['azure_lotus_flame', 'fallen_heart_flame']), minRank: 3, fireClashBonus: 20, alchemyQualityBonus: 26 }),
  Object.freeze({ code: 'tri_flame_lotus', nameVi: 'Tam Hỏa Đạo Liên', inputs: Object.freeze(['lotus_frost_fusion', 'fallen_heart_flame']), minRank: 4, fireClashBonus: 28, alchemyQualityBonus: 34 }),
]);

const wildByCode = new Map(WILD_FLAMES.map((flame) => [flame.code, flame]));
const fusionByCode = new Map(FLAME_FUSIONS.map((flame) => [flame.code, flame]));

/** Read-only tempering cap for the currently active wild or fused flame. */
export function activeFlameTemperCap(state) {
  const ft = state?.player?.flameTrib;
  const active = ft?.activeFlameId ?? ft?.activeWildFlame ?? null;
  if (!active) return 0;
  if (fusionByCode.has(active) || ft?.fusedFlames?.includes(active)) return 2;
  if (wildByCode.has(active) && (ft?.ownedWildFlames?.includes(active) || ft?.activeFlameId === active || ft?.activeWildFlame === active)) return 1;
  return 0;
}

/** Fused flames reuse the first wild flame that went into them; only the three wild flames have drawings. */
export function flameArtCode(code) {
  if (wildByCode.has(code)) return code;
  const fusion = fusionByCode.get(code);
  if (!fusion) return null;
  for (const input of fusion.inputs) {
    const art = flameArtCode(input);
    if (art) return art;
  }
  return null;
}
const defaults = () => ({ ownedWildFlames: [], activeWildFlame: null, tamedSeasonAttempt: {}, fusedFlames: [], pendingPillTrib: null, livingPills: [], pendingArtifactTrib: null, thunderTemperedSlots: {}, suppressionDays: 0, nextLivingId: 1 });

export function ensureFlameTribState(state) {
  if (!state.player || typeof state.player !== 'object') state.player = {};
  const ft = state.player.flameTrib;
  if (!ft || typeof ft !== 'object' || Array.isArray(ft)) state.player.flameTrib = defaults();
  else {
    const base = defaults();
    for (const [key, value] of Object.entries(base)) if (ft[key] === undefined || (Array.isArray(value) && !Array.isArray(ft[key])) || (typeof value === 'object' && value !== null && !Array.isArray(value) && (!ft[key] || typeof ft[key] !== 'object' || Array.isArray(ft[key])))) ft[key] = value;
    ft.suppressionDays = Number.isFinite(ft.suppressionDays) ? Math.max(0, ft.suppressionDays) : 0;
    ft.nextLivingId = Number.isInteger(ft.nextLivingId) && ft.nextLivingId > 0 ? ft.nextLivingId : 1;
  }
  return state.player.flameTrib;
}

const failure = (message) => ({ ok: false, message, daysAdvanced: 0 });
const owns = (ft, code) => ft.ownedWildFlames.includes(code) || ft.fusedFlames.includes(code);
function getBag(state) {
  const bags = state.player?.bag;
  if (!bags || typeof bags !== 'object') return null;
  const cityId = state.player.currentCityId;
  return bags[cityId] ?? bags[String(cityId)] ?? null;
}
function consumeBagItem(state, itemId, count = 1) {
  const bag = getBag(state);
  if (!bag) return false;
  const key = Object.hasOwn(bag, itemId) ? itemId : String(itemId);
  if (!Number.isFinite(bag[key]) || bag[key] < count) return false;
  bag[key] -= count;
  if (bag[key] <= 0) delete bag[key];
  return true;
}
function chronicle(state, title, narrative) { logChronicle(state, title, narrative); }

export function tameWildFlame(state, code, { currentBiome = null, fireConstitution = false, daoHeart = 50, maxQi = 30 } = {}) {
  const ft = ensureFlameTribState(state); const flame = wildByCode.get(code);
  if (!flame) return failure('Dị hỏa không tồn tại.');
  if (ft.ownedWildFlames.includes(code)) return failure('Đã thu phục dị hỏa này.');
  const seasonIndex = Math.floor((state.clock?.dayIndex ?? 0) / 90);
  if (ft.tamedSeasonAttempt[code] === seasonIndex) return failure('Dị hỏa chỉ có thể được thử thu phục một lần mỗi mùa.');
  if (currentBiome !== null && currentBiome !== flame.biome && !(code === 'azure_lotus_flame' && currentBiome === 'volcanic')) return failure('Không đúng địa hình để săn dị hỏa.');
  const score = Number(daoHeart || 0) + Math.floor(Number(maxQi || 0) / 4) + (fireConstitution ? 10 : 0) + (hash32(`${state.clock?.dayIndex ?? 0}:${code}:${daoHeart}:${maxQi}`) % 15);
  ft.tamedSeasonAttempt[code] = seasonIndex;
  if (score >= flame.temper) {
    ft.ownedWildFlames.push(code); if (!ft.activeWildFlame) ft.activeWildFlame = code;
    chronicle(state, 'Thu phục dị hỏa', `Đã thu phục ${flame.nameVi}.`);
    return { ok: true, succeeded: true, flame, score, target: flame.temper, message: `Đã thu phục ${flame.nameVi}.`, daysAdvanced: 0 };
  }
  return { ok: true, succeeded: false, woundSeverity: 'major', fatigueDelta: 12, score, target: flame.temper, message: 'Thu phục thất bại, kinh mạch chịu thương tổn.', daysAdvanced: 0 };
}

export function equipWildFlame(state, code) { const ft = ensureFlameTribState(state); if (!owns(ft, code)) return failure('Chưa sở hữu dị hỏa này.'); ft.activeWildFlame = code; return { ok: true, activeWildFlame: code, daysAdvanced: 0 }; }
export function fuseFlames(state, fusionCode, { alchemyRank = 1, cauldronTier = 0 } = {}) {
  const ft = ensureFlameTribState(state); const def = fusionByCode.get(fusionCode);
  if (!def) return failure('Công thức dung hợp không tồn tại.');
  if (ft.fusedFlames.includes(fusionCode)) return failure('Dung hợp này đã được sở hữu.');
  if (!def.inputs.every((code) => owns(ft, code))) return failure('Thiếu dị hỏa nguyên liệu.');
  if (alchemyRank < def.minRank) return failure('Cấp luyện đan chưa đủ.');
  const chance = Math.min(85, 30 + alchemyRank * 8 + cauldronTier * 6);
  const roll = hash32(`${state.clock?.dayIndex ?? 0}:${fusionCode}:${alchemyRank}:${cauldronTier}`) % 100;
  if (roll < chance) {
    for (const input of def.inputs) { ft.ownedWildFlames = ft.ownedWildFlames.filter((code) => code !== input); ft.fusedFlames = ft.fusedFlames.filter((code) => code !== input); }
    ft.fusedFlames.push(fusionCode); ft.activeWildFlame = fusionCode;
    return { ok: true, succeeded: true, fusion: def, chance, roll, message: `Dung hợp thành ${def.nameVi}.`, daysAdvanced: 0 };
  }
  const destroyed = def.inputs[0]; ft.ownedWildFlames = ft.ownedWildFlames.filter((code) => code !== destroyed); ft.fusedFlames = ft.fusedFlames.filter((code) => code !== destroyed); if (ft.activeWildFlame === destroyed) ft.activeWildFlame = null;
  return { ok: true, succeeded: false, destroyed, chance, roll, message: `Dung hợp thất bại, ${destroyed} đã bị hủy.`, daysAdvanced: 0 };
}
export function computeFlameCombatBonus(state, skillElement = null) {
  const ft = ensureFlameTribState(state); const def = wildByCode.get(ft.activeWildFlame) ?? fusionByCode.get(ft.activeWildFlame);
  return { combatBonus: def && ['hỏa', 'fire'].includes(String(skillElement || '').toLowerCase()) ? def.fireClashBonus : 0, alchemyQualityBonus: def?.alchemyQualityBonus ?? 0, activeFlameNameVi: def?.nameVi ?? null, activeFlameCode: def?.code ?? null };
}

export function queuePillTribulation(state, { recipeId, itemId, itemNameVi, recipeTier = 0 }) {
  const ft = ensureFlameTribState(state); if (!(recipeTier >= 2)) return null;
  ft.pendingPillTrib = { recipeId, itemId, itemNameVi, recipeTier }; return ft.pendingPillTrib;
}
export function queueArtifactTribulation(state, { slotKey, slotLabelVi }) { const ft = ensureFlameTribState(state); ft.pendingArtifactTrib = { slotKey, slotLabelVi }; return ft.pendingArtifactTrib; }
function spendGuard(state, mode) {
  if (mode === 'qi') { const c = state.cultivation; if (!c || !Number.isFinite(c.spiritQi) || c.spiritQi < 30) return false; c.spiritQi -= 30; return true; }
  if (mode === 'talisman') return consumeBagItem(state, 40);
  return false;
}
export function resolveMiniTribulation(state, { kind, guardMode = 'ignore' }) {
  const ft = ensureFlameTribState(state);
  if (kind === 'pill') {
    const pending = ft.pendingPillTrib; if (!pending) return failure('Không có đan kiếp đang chờ.');
    if (guardMode === 'ignore') { ft.pendingPillTrib = null; return { ok: true, kind, outcome: 'downgraded', message: 'Đan dược bị hạ phẩm do bỏ qua đan kiếp.', daysAdvanced: 0 }; }
    if (!['qi', 'talisman'].includes(guardMode)) return failure('Phương thức hộ kiếp không hợp lệ.');
    if (!spendGuard(state, guardMode)) return failure('Không đủ tài nguyên hộ kiếp.');
    const livingPill = { id: ft.nextLivingId++, itemId: pending.itemId, nameVi: `Đan Linh · ${pending.itemNameVi}`, sealed: false, expiresDay: (state.clock?.dayIndex ?? 0) + 3 };
    ft.livingPills.push(livingPill); ft.pendingPillTrib = null; chronicle(state, 'Đan linh xuất thế', `${livingPill.nameVi} đã hóa linh.`);
    return { ok: true, kind, outcome: 'living_pill', livingPill, message: `${livingPill.nameVi} đã hóa linh.`, daysAdvanced: 0 };
  }
  if (kind === 'artifact') {
    const pending = ft.pendingArtifactTrib; if (!pending) return failure('Không có khí kiếp đang chờ.');
    if (guardMode === 'ignore') {
      ft.pendingArtifactTrib = null;
      const record = ensureSlotProvenance(state, pending.slotKey, state.player?.equipment?.[pending.slotKey]);
      const scarAdded = addWeaponScar(record, { day: state.clock?.dayIndex ?? 0, cause: 'tribulation' });
      return { ok: true, kind, outcome: 'cracked', dropGrade: true, slotKey: pending.slotKey, message: `Pháp bảo nứt vỡ dưới khí kiếp.${scarAdded ? ' Binh khí mang thêm một Vết Nứt.' : ''}`, daysAdvanced: 0 };
    }
    if (!['qi', 'talisman'].includes(guardMode)) return failure('Phương thức hộ kiếp không hợp lệ.');
    if (!spendGuard(state, guardMode)) return failure('Không đủ tài nguyên hộ kiếp.');
    const chance = Math.min(95, 65 + (state.cultivation?.realmTier || 0) * 5);
    const passed = hash32(`${state.clock?.dayIndex ?? 0}:${pending.slotKey}:${guardMode}:${state.cultivation?.realmTier || 0}`) % 100 < chance;
    ft.pendingArtifactTrib = null;
    if (passed) {
      const record = ensureSlotProvenance(state, pending.slotKey, state.player?.equipment?.[pending.slotKey]);
      const temperedScars = temperScarsToThunder(record);
      ft.thunderTemperedSlots[pending.slotKey] = true;
      recordGearDeed(state, pending.slotKey, { kind: 'tribulation', summary: 'Độ qua Khí Kiếp, lưu dấu Lôi Tôi Luyện', fameDelta: 20 });
      return { ok: true, kind, outcome: 'tempered', slotKey: pending.slotKey, bonus: 8, message: `${pending.slotLabelVi} đã được lôi kiếp tôi luyện.${temperedScars > 0 ? ` ${temperedScars} Vết Nứt hóa thành Lôi Văn (+3 lực/vết).` : ''}`, daysAdvanced: 0 }; }
    const record = ensureSlotProvenance(state, pending.slotKey, state.player?.equipment?.[pending.slotKey]);
    const scarAdded = addWeaponScar(record, { day: state.clock?.dayIndex ?? 0, cause: 'tribulation' });
    return { ok: true, kind, outcome: 'cracked', dropGrade: true, slotKey: pending.slotKey, message: `${pending.slotLabelVi} nứt vỡ dưới lôi kiếp.${scarAdded ? ' Binh khí mang thêm một Vết Nứt.' : ''}`, daysAdvanced: 0 };
  }
  return failure('Loại tiểu kiếp không hợp lệ.');
}
export function computeThunderTemperedBonus(state) { const slots = Object.keys(ensureFlameTribState(state).thunderTemperedSlots).filter((key) => state.player.flameTrib.thunderTemperedSlots[key]); return { combatBonus: Math.min(24, slots.length * 8), slots }; }
export function sealLivingPill(state, livingId) { const ft = ensureFlameTribState(state); const pill = ft.livingPills.find((entry) => entry.id === livingId); if (!pill) return failure('Không tìm thấy đan linh.'); if (pill.sealed) return failure('Đan linh đã được phong ấn.'); if (!consumeBagItem(state, 13)) return failure('Thiếu Tụ Linh Ngọc.'); pill.sealed = true; return { ok: true, livingPill: pill, daysAdvanced: 0 }; }
export function consumeLivingPill(state, livingId, options = {}) {
  const ft = ensureFlameTribState(state); const index = ft.livingPills.findIndex((entry) => entry.id === livingId); if (index < 0) return failure('Không tìm thấy đan linh.');
  const [pill] = ft.livingPills.splice(index, 1); const effect = findItem(pill.itemId)?.effect ?? {}; const c = state.cultivation ?? (state.cultivation = {}); const p = state.player;
  const apply = (key, current, cap, negative = false) => { const amount = Math.round((Number(effect[key]) || 0) * 1.5); if (negative) c[current] = Math.max(0, (Number(c[current]) || 0) - amount); else p[current] = Math.min(Number(p[cap]) || 120, (Number(p[current]) || 0) + amount); };
  if (effect.exp) c.cultivationExp = Math.max(0, Math.min(EXP_CAP, (Number(c.cultivationExp) || 0) + Math.round(effect.exp * 1.5)));
  const qiCap = Number(options.maxQi) || Number(c.maxQi) || Number.MAX_SAFE_INTEGER;
  if (effect.qi) c.spiritQi = Math.min(qiCap, (Number(c.spiritQi) || 0) + Math.round(effect.qi * 1.5));
  if (effect.stamina) apply('stamina', 'stamina', 'maxStamina');
  if (effect.fatigueRelief) p.fatigue = Math.max(0, (Number(p.fatigue) || 0) - Math.round(effect.fatigueRelief * 1.5));
  if (effect.heartDemonRelief) apply('heartDemonRelief', 'heartDemon', null, true);
  if (effect.toxicityRelief) apply('toxicityRelief', 'pillToxicity', null, true);
  return { ok: true, livingPill: pill, effect, daysAdvanced: 0 };
}
export function sellLivingPill(state, livingId) { const ft = ensureFlameTribState(state); const index = ft.livingPills.findIndex((entry) => entry.id === livingId); if (index < 0) return failure('Không tìm thấy đan linh.'); const [pill] = ft.livingPills.splice(index, 1); const amount = Math.round((findItem(pill.itemId)?.basePrice || 120) * 2.2); payLiquid(state, amount, 'ALCHEMY.LIVING_PILL', `Bán ${pill.nameVi}`, 'alchemy'); return { ok: true, amount, daysAdvanced: 0 }; }
export function tickFlameTribDays(state, days, { atRealmCap = false } = {}) { const ft = ensureFlameTribState(state); const today = state.clock?.dayIndex ?? 0; const expired = ft.livingPills.filter((pill) => !pill.sealed && today > pill.expiresDay); ft.livingPills = ft.livingPills.filter((pill) => pill.sealed || today <= pill.expiresDay); for (const pill of expired) chronicle(state, 'Đan linh tan biến', `${pill.nameVi} đã hết hạn.`); if (atRealmCap) ft.suppressionDays += Math.max(0, Math.trunc(days)); return { expired: expired.length, suppressionDays: ft.suppressionDays }; }
/**
 * Realm-suppression score bonus. First 180 days keep the original pace (+2 per 30 days → +12);
 * multi-year suppression continues gently (+1 per 90 days) up to SUPPRESSION_CAP_DAYS (720 → +18).
 */
export function computeRealmSuppressionBonus(state) {
  const suppressionDays = ensureFlameTribState(state).suppressionDays;
  const counted = Math.max(0, Math.min(SUPPRESSION_CAP_DAYS, Math.trunc(Number(suppressionDays) || 0)));
  const early = Math.min(12, Math.floor(Math.min(counted, 180) / 30) * 2);
  const late = Math.floor(Math.max(0, counted - 180) / 90);
  return { suppressionDays, scoreBonus: early + late };
}
export function resetRealmSuppression(state) { ensureFlameTribState(state).suppressionDays = 0; }
export function evaluateTribulationSacrifice(state, { itemId = null, artifactGrade = 0, pillTier = 0 } = {}) {
  if (itemId != null && pillTier > 0) { if (!consumeBagItem(state, itemId)) return failure('Không đủ đan dược tế kiếp.'); return { ok: true, scoreGain: pillTier * 5, survived: false, temperedMark: false, consumed: true, message: 'Đan dược đã tế kiếp, tích lũy điểm độ kiếp.', daysAdvanced: 0 }; }
  if (artifactGrade > 0) { const survived = hash32(`${state.clock?.dayIndex ?? 0}:sacrifice:${artifactGrade}`) % 100 < Math.min(85, 25 + artifactGrade * 10); return { ok: true, scoreGain: artifactGrade * 8, survived, temperedMark: survived, consumed: !survived, message: survived ? 'Pháp bảo chịu được thiên kiếp.' : 'Pháp bảo bị thiên kiếp phá hủy.', daysAdvanced: 0 }; }
  return failure('Không có vật phẩm tế kiếp hợp lệ.');
}

export function previewFlameTribCommand(state, commandId) {
  const [root, action, value] = String(commandId ?? '').split(':'); if (root !== 'flame_trib') return null;
  const ft = ensureFlameTribState(state);
  if (action === 'tame') return { action, code: value, available: wildByCode.has(value) && !ft.ownedWildFlames.includes(value) };
  if (action === 'equip') return { action, code: value, available: owns(ft, value) };
  if (action === 'fuse') return { action, code: value, available: fusionByCode.has(value) };
  if (action === 'guard_pill' || action === 'guard_artifact') return { action, guardMode: value, available: ['qi', 'talisman', 'ignore'].includes(value) };
  if (['seal_pill', 'consume_pill', 'sell_pill'].includes(action)) return { action, id: Number(value), available: ft.livingPills.some((pill) => pill.id === Number(value)) };
  return null;
}
export function executeFlameTribCommand(state, commandId, options = {}) {
  const [root, action, value] = String(commandId ?? '').split(':'); if (root !== 'flame_trib') return failure('Lệnh dị hỏa không hợp lệ.');
  if (action === 'tame') return tameWildFlame(state, value, options);
  if (action === 'equip') return equipWildFlame(state, value);
  if (action === 'fuse') return fuseFlames(state, value, options);
  if (action === 'guard_pill') return resolveMiniTribulation(state, { kind: 'pill', guardMode: value });
  if (action === 'guard_artifact') return resolveMiniTribulation(state, { kind: 'artifact', guardMode: value });
  const id = Number(value);
  if (action === 'seal_pill') return sealLivingPill(state, id);
  if (action === 'consume_pill') return consumeLivingPill(state, id, options);
  if (action === 'sell_pill') return sellLivingPill(state, id);
  return failure('Lệnh dị hỏa không được hỗ trợ.');
}
export function renderFlameTribulationSection(state) {
  const ft = ensureFlameTribState(state); const rows = [];
  for (const code of [...ft.ownedWildFlames, ...ft.fusedFlames]) { const flame = wildByCode.get(code) ?? fusionByCode.get(code); if (flame) rows.push({ category: 'Dị hỏa', effect: `+${flame.fireClashBonus} hỏa chiến · +${flame.alchemyQualityBonus} phẩm chất đan`, status: code === ft.activeWildFlame ? 'Đang vận dụng' : 'Đã sở hữu', nameVi: flame.nameVi, art: flameArtCode(code) }); }
  if (ft.pendingPillTrib) rows.push({ category: 'Đan kiếp', effect: ft.pendingPillTrib.itemNameVi, status: 'Đang chờ' });
  if (ft.pendingArtifactTrib) rows.push({ category: 'Khí kiếp', effect: ft.pendingArtifactTrib.slotLabelVi, status: 'Đang chờ' });
  for (const pill of ft.livingPills) rows.push({ category: 'Đan linh', effect: pill.nameVi, status: pill.sealed ? 'Đã phong ấn' : 'Chưa phong ấn' });
  for (const slotKey of Object.keys(ft.thunderTemperedSlots).filter((key) => ft.thunderTemperedSlots[key])) rows.push({ category: 'Lôi tôi luyện', effect: slotKey, status: '+8 chiến lực' });
  return { heading: 'Dị Hỏa & Đan Khí Kiếp', columns: ['Hạng mục', 'Hiệu ứng', 'Trạng thái'], rows, viewMode: 'DefaultTable', isHiddenWhenEmpty: true };
}
