/** Cozy Xianxia leisure activities: Spirit Tea, Fishing, Beast Pen Care, Solar-Term Festivals, and Travel Sketchbook.
 * Pure ES2022 web module: zero RNG mutation (uses pure hash32), zero new currencies, zero banned wording.
 */
import { getSeason, getSolarTerm } from '../core/clock.js';
import { payLiquid } from '../core/ledger.js';
import { SimError, ensureCultivationState } from '../core/state.js';
import { logChronicle } from '../core/state-utils.js';
import { WONDERS, findCity } from '../core/world-data.js';
import { BIOMES, biomeOfCity } from './bestiary-data.js';
import { HERO_NPCS, findHero } from './character-data.js';
import { findItem } from './economy-data.js';
import { hash32 } from './skills/catalog.js';

export const MAX_FISH_CASTS_PER_DAY = 3;
export const MAX_POND_SIZE = 12;

export const TEA_CATALOG = Object.freeze([
  Object.freeze({ code: 'mountain_spring', nameVi: 'Suối Trúc Thanh Trà', season: 'any', herbId: 2, stress: 10, demon: 4, stamina: 8, foundation: 1, descVi: 'Lá Trúc Lộ Linh Trà pha cùng nước suối đầu nguồn, giúp lắng tâm.' }),
  Object.freeze({ code: 'spring_lotus', nameVi: 'Xuân Liên Linh Trà', season: 'spring', herbId: 33, stress: 16, demon: 8, stamina: 14, foundation: 4, descVi: 'Ngọc Lộ Linh Hoa thoảng hương sen, hợp tiết Xuân và xua mệt mỏi.' }),
  Object.freeze({ code: 'summer_jade_dew', nameVi: 'Hạ Lộ Bích Trà', season: 'summer', herbId: 2, stress: 16, demon: 8, stamina: 16, foundation: 4, descVi: 'Trúc Lộ Linh Trà ướp sương ngọc, hợp tiết Hạ và thanh nhiệt.' }),
  Object.freeze({ code: 'autumn_osmanthus', nameVi: 'Thu Quế Kim Trà', season: 'autumn', herbId: 5, stress: 16, demon: 8, stamina: 14, foundation: 4, descVi: 'Dược Thảo Bạch Thủy ủ hương quế, hợp tiết Thu và giúp an thần.' }),
  Object.freeze({ code: 'winter_plum', nameVi: 'Đông Mai Tuyết Trà', season: 'winter', herbId: 22, stress: 16, demon: 10, stamina: 14, foundation: 5, descVi: 'Linh Trà Vân Vụ thoảng hương tuyết mai, hợp tiết Đông và giúp tĩnh tâm.' }),
]);

export const FISH_CATALOG = Object.freeze([
  Object.freeze({ code: 'river_carp', nameVi: 'Cá Chép Linh Hà', biomes: ['forest', 'coast', 'swamp'], rarity: 'common', value: 18, bondGain: 10, xpGain: 24 }),
  Object.freeze({ code: 'jade_shrimp', nameVi: 'Tôm Bích Thủy', biomes: ['coast', 'swamp'], rarity: 'common', value: 20, bondGain: 11, xpGain: 22 }),
  Object.freeze({ code: 'bamboo_minnow', nameVi: 'Thanh Trúc Bạch Ngư', biomes: ['forest', 'mountain'], rarity: 'common', value: 22, bondGain: 12, xpGain: 25 }),
  Object.freeze({ code: 'ice_trout', nameVi: 'Linh Ngư Băng Tuyền', biomes: ['snow', 'mountain'], rarity: 'uncommon', value: 36, bondGain: 15, xpGain: 34 }),
  Object.freeze({ code: 'sand_goldfish', nameVi: 'Sa Hải Kim Ngư', biomes: ['desert'], rarity: 'uncommon', value: 38, bondGain: 15, xpGain: 34 }),
  Object.freeze({ code: 'ember_fin', nameVi: 'Hỏa Lân Ngư', biomes: ['volcanic'], rarity: 'uncommon', value: 42, bondGain: 16, xpGain: 38 }),
  Object.freeze({ code: 'moon_clam', nameVi: 'Trai Châu Nguyệt Ảnh', biomes: ['coast', 'snow', 'swamp'], rarity: 'rare', value: 58, bondGain: 20, xpGain: 48 }),
  Object.freeze({ code: 'lotus_turtle', nameVi: 'Rùa Ngọc Thanh Liên', biomes: ['forest', 'swamp', 'mountain', 'coast'], rarity: 'rare', value: 65, bondGain: 22, xpGain: 52 }),
  Object.freeze({ code: 'ancient_jade_carp', nameVi: 'Cổ Ngọc Hà Đế', biomes: ['mountain', 'desert', 'volcanic', 'snow'], rarity: 'epic', value: 95, bondGain: 26, xpGain: 68 }),
  Object.freeze({ code: 'dragon_koi', nameVi: 'Cá Chép Hóa Long', biomes: ['forest', 'coast', 'mountain', 'swamp', 'snow', 'desert', 'volcanic'], rarity: 'legendary', value: 140, bondGain: 35, xpGain: 90 }),
]);

export const FESTIVALS = Object.freeze([
  Object.freeze({ code: 'lantern_night', nameVi: 'Nguyên Tiêu Thả Đèn', month: 1, startDay: 12, endDay: 18, descVi: 'Đèn hoa trôi dọc sông, thả một điều ước đầu năm.' }),
  Object.freeze({ code: 'qingming', nameVi: 'Thanh Minh Đạp Thanh', month: 4, startDay: 1, endDay: 7, descVi: 'Cỏ xanh ngập đồi, dạo bộ hóng gió nhớ cố nhân.' }),
  Object.freeze({ code: 'dragon_boat', nameVi: 'Đoan Ngọ Hái Dược', month: 5, startDay: 3, endDay: 9, descVi: 'Mùi ngải cứu thơm ngát khắp phường, tinh thần sảng khoái.' }),
  Object.freeze({ code: 'qixi', nameVi: 'Thất Tịch Ngắm Ngân Hà', month: 7, startDay: 5, endDay: 11, descVi: 'Sao giăng cầu ô thước, đêm tĩnh mịch kết thiện duyên.' }),
  Object.freeze({ code: 'mid_autumn', nameVi: 'Trung Thu Thưởng Nguyệt', month: 8, startDay: 12, endDay: 18, descVi: 'Trăng tròn vằng vặc, bày ấm trà bánh dưới hiên.' }),
  Object.freeze({ code: 'winter_solstice', nameVi: 'Đông Chí Nấu Rượu', month: 11, startDay: 15, endDay: 22, descVi: 'Đêm dài nhất năm, bếp lò ấm áp trừ hết hàn khí.' }),
]);

const WISH_DEFS = Object.freeze({
  peace: Object.freeze({ labelVi: 'Cầu an tâm', descVi: '-18 căng thẳng, -12 tâm ma, +15% giảm mệt trong 7 ngày', expBonusPct: 0, fatigueCutPct: 15 }),
  harvest: Object.freeze({ labelVi: 'Cầu tinh tấn', descVi: '+10% hiệu suất bế quan & +10 Lịch luyện trong 7 ngày', expBonusPct: 10, fatigueCutPct: 0 }),
  bond: Object.freeze({ labelVi: 'Cầu thiện duyên', descVi: '+10 danh vọng, +12 thể lực, +5% bế quan & +8% giảm mệt trong 7 ngày', expBonusPct: 5, fatigueCutPct: 8 }),
});

const FORAGE_GIFTS = Object.freeze([1, 3, 4, 5]);
const PET_PLAY_LINES = Object.freeze([
  (n) => `${n} dụi đầu vào tay ngươi rồi lim dim sưởi nắng bên hiên trúc.`,
  (n) => `Ngươi dắt ${n} dạo quanh bờ suối; nó nhảy nhót đuổi theo bướm linh.`,
  (n) => `Chải bộ lông mịn cho ${n}, ánh mắt nó ánh lên vẻ thân thiết lạ thường.`,
  (n) => `${n} cuộn tròn bên ấm trà nóng, khe khẽ thở đều giúp lòng ngươi tĩnh lại.`,
]);

const VERSES_POOL = Object.freeze([
  'Gió lướt qua non cổ, mây trắng neo đầu mái ngói xưa.',
  'Đứng ngắm sơn hà mở rộng, mới hay lòng mình hóa nhẹ tênh.',
  'Một chén trà nguội bên bia đá, ngàn năm thế sự tựa khói mây.',
  'Ánh nước in trời thu biếc, ghi lại dấu chân kẻ nhàn du.',
  'Tiếng chuông xa ngân giữa sương mù, hồn thơ rơi xuống trang giấy ngà.',
]);

const teaByCode = new Map(TEA_CATALOG.map((t) => [t.code, t]));
const wonderByCode = new Map(WONDERS.map((w) => [w.code, w]));
const findWonder = (code) => wonderByCode.get(code) ?? null;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const todayOf = (state) => Math.trunc(Number(state?.clock?.dayIndex) || 0);
const cityIdOf = (state) => Math.trunc(Number(state?.player?.currentCityId) || 1);

function bagQty(state, cityId, itemId) {
  const bag = state?.bag?.[cityId];
  if (!bag) return 0;
  return Math.max(0, Math.trunc(Number(bag[itemId] ?? bag[String(itemId)] ?? 0)));
}

function addBagQty(state, cityId, itemId, delta) {
  if (!state.bag || typeof state.bag !== 'object') state.bag = {};
  if (!state.bag[cityId] || typeof state.bag[cityId] !== 'object') state.bag[cityId] = {};
  const next = bagQty(state, cityId, itemId) + delta;
  delete state.bag[cityId][itemId];
  delete state.bag[cityId][String(itemId)];
  if (next > 0) state.bag[cityId][itemId] = next;
}

function emptyLeisure() {
  return {
    lastTeaDay: -999,
    lastInviteDay: -999,
    fishDay: -1,
    fishCastsToday: 0,
    pond: [],
    nextFishId: 1,
    petPlayDay: {},
    celebratedFestivals: {},
    lastFortuneTermKey: '',
    activeBlessing: null,
    stampedWonders: {},
  };
}

/** Read-only view: never mutates state when `state.leisure` does not exist yet. */
export function readLeisureState(state) {
  const raw = state?.leisure;
  if (!raw || typeof raw !== 'object') return emptyLeisure();
  return {
    lastTeaDay: Number.isFinite(Number(raw.lastTeaDay)) ? Math.trunc(Number(raw.lastTeaDay)) : -999,
    lastInviteDay: Number.isFinite(Number(raw.lastInviteDay)) ? Math.trunc(Number(raw.lastInviteDay)) : -999,
    fishDay: Number.isFinite(Number(raw.fishDay)) ? Math.trunc(Number(raw.fishDay)) : -1,
    fishCastsToday: Math.max(0, Math.trunc(Number(raw.fishCastsToday) || 0)),
    pond: Array.isArray(raw.pond) ? raw.pond : [],
    nextFishId: Math.max(1, Math.trunc(Number(raw.nextFishId) || 1)),
    petPlayDay: raw.petPlayDay && typeof raw.petPlayDay === 'object' ? raw.petPlayDay : {},
    celebratedFestivals: raw.celebratedFestivals && typeof raw.celebratedFestivals === 'object' ? raw.celebratedFestivals : {},
    lastFortuneTermKey: String(raw.lastFortuneTermKey || ''),
    activeBlessing: raw.activeBlessing && typeof raw.activeBlessing === 'object' ? raw.activeBlessing : null,
    stampedWonders: raw.stampedWonders && typeof raw.stampedWonders === 'object' ? raw.stampedWonders : {},
  };
}

export function ensureLeisureState(state) {
  if (!state.leisure || typeof state.leisure !== 'object') {
    state.leisure = emptyLeisure();
    return state.leisure;
  }
  const l = state.leisure;
  if (!Array.isArray(l.pond)) l.pond = [];
  if (!Number.isInteger(l.nextFishId) || l.nextFishId < 1) l.nextFishId = 1;
  if (!l.petPlayDay || typeof l.petPlayDay !== 'object') l.petPlayDay = {};
  if (!l.celebratedFestivals || typeof l.celebratedFestivals !== 'object') l.celebratedFestivals = {};
  if (!l.stampedWonders || typeof l.stampedWonders !== 'object') l.stampedWonders = {};
  if (!Number.isFinite(Number(l.lastTeaDay))) l.lastTeaDay = -999;
  if (!Number.isFinite(Number(l.lastInviteDay))) l.lastInviteDay = -999;
  if (!Number.isFinite(Number(l.fishDay))) l.fishDay = -1;
  if (!Number.isFinite(Number(l.fishCastsToday))) l.fishCastsToday = 0;
  if (typeof l.lastFortuneTermKey !== 'string') l.lastFortuneTermKey = '';
  return l;
}

export function getActiveFestival(clock) {
  if (!clock) return null;
  const month = Math.trunc(Number(clock.month) || 1);
  const day = Math.trunc(Number(clock.day) || 1);
  return FESTIVALS.find((f) => f.month === month && day >= f.startDay && day <= f.endDay) ?? null;
}

export function getLeisureBlessingBonuses(state) {
  const l = readLeisureState(state);
  const b = l.activeBlessing;
  const today = todayOf(state);
  if (!b || (Number(b.expiresDay) || -1) < today) {
    return { expBonusPct: 0, fatigueCutPct: 0, labelVi: '' };
  }
  return {
    expBonusPct: Math.max(0, Math.trunc(Number(b.expBonusPct) || 0)),
    fatigueCutPct: Math.max(0, Math.trunc(Number(b.fatigueCutPct) || 0)),
    labelVi: String(b.nameVi || ''),
  };
}

export function wonderSealFor(wonder) {
  const idx = hash32(`seal:${wonder?.code || ''}`) % VERSES_POOL.length;
  return {
    sealVi: `${wonder?.nameVi || 'Kỳ Cảnh'} Ấn`,
    verseVi: VERSES_POOL[idx],
  };
}

// ── Feature 1: Spirit Tea (Trà Đạo Động Phủ) ──────────────────────────────────

export function brewSpiritTea(state, teaCode = 'mountain_spring') {
  const tea = teaByCode.get(String(teaCode || '').trim());
  if (!tea) throw new SimError('leisure.tea_unknown', 'Không có loại linh trà này.');
  const l = readLeisureState(state);
  const today = todayOf(state);
  if (l.lastTeaDay === today) throw new SimError('leisure.tea_done', 'Hôm nay đã thưởng trà rồi, hãy để dư vị lắng lại đến ngày mai.');
  const cityId = cityIdOf(state);
  if (tea.herbId != null) {
    if (bagQty(state, cityId, tea.herbId) < 1) {
      throw new SimError('leisure.herb_missing', `Thiếu ${findItem(tea.herbId)?.nameVi || 'linh thảo'} để pha ${tea.nameVi}.`);
    }
  }
  const season = getSeason(state.clock?.month ?? 1);
  const inSeason = tea.season === 'any' || tea.season === season.key;
  const mult = tea.season !== 'any' && inSeason ? 1.5 : 1.0;
  const c = ensureCultivationState(state);
  const writableLeisure = ensureLeisureState(state);
  addBagQty(state, cityId, tea.herbId, -1);
  const stressCut = Math.round(tea.stress * mult);
  const demonCut = Math.round(tea.demon * mult);
  const staminaGain = Math.round(tea.stamina * mult);
  const foundationGain = Math.round(tea.foundation * mult);
  state.player.stress = clamp((state.player.stress ?? 0) - stressCut, 0, 100);
  state.player.stamina = clamp((state.player.stamina ?? 0) + staminaGain, 0, state.player.maxStamina ?? 120);
  c.heartDemon = clamp((c.heartDemon ?? 0) - demonCut, 0, 100);
  c.foundation = clamp((c.foundation ?? 80) + foundationGain, 0, 100);
  writableLeisure.lastTeaDay = today;
  const seasonNote = tea.season !== 'any' && inSeason ? ' (Hợp mùa ×1.5!)' : '';
  return {
    ok: true,
    chime: 'tea',
    daysAdvanced: 0,
    message: `Pha một ấm ${tea.nameVi}${seasonNote}: -${stressCut} căng thẳng, -${demonCut} tâm ma, +${staminaGain} thể lực, +${foundationGain} căn cơ.`,
  };
}

export function inviteTeaGuest(state, heroIdRaw) {
  const hero = findHero(Number(heroIdRaw)) ?? HERO_NPCS[0];
  if (!hero) throw new SimError('leisure.guest_missing', 'Không tìm thấy danh sĩ để mời trà.');
  const l = readLeisureState(state);
  const today = todayOf(state);
  if (l.lastInviteDay === today) throw new SimError('leisure.invite_done', 'Hôm nay đã tiếp khách uống trà rồi.');
  const aff = Math.trunc(Number(state.social?.affinity?.[hero.id] ?? state.social?.affinity?.[String(hero.id)] ?? 0));
  const loc = Number(state.worldSim?.npcLocations?.[hero.id] ?? hero.cityId);
  if (aff < 10 && !state.abode?.founded && loc !== cityIdOf(state)) {
    throw new SimError('leisure.guest_far', `${hero.nameVi} chưa đủ thân tình (cần ≥10 hảo cảm, cùng thành, hoặc đã lập Động Phủ).`);
  }
  const cityId = cityIdOf(state);
  const teaLeafId = bagQty(state, cityId, 2) > 0 ? 2 : bagQty(state, cityId, 22) > 0 ? 22 : null;
  if (teaLeafId == null) throw new SimError('leisure.tea_leaf_missing', 'Thiếu Trúc Lộ Linh Trà hoặc Linh Trà Vân Vụ để mời khách.');
  const writableLeisure = ensureLeisureState(state);
  addBagQty(state, cityId, teaLeafId, -1);
  if (!state.social) state.social = {};
  if (!state.social.affinity) state.social.affinity = {};
  const nextAff = clamp(aff + 6, 0, 100);
  state.social.affinity[hero.id] = nextAff;
  const c = ensureCultivationState(state);
  state.player.stress = clamp((state.player.stress ?? 0) - 10, 0, 100);
  c.heartDemon = clamp((c.heartDemon ?? 0) - 5, 0, 100);
  writableLeisure.lastInviteDay = today;
  if (state.clock) logChronicle(state, 'Trà đàm cùng cố nhân', `Mời ${hero.nameVi} thưởng trà dưới hiên trúc, chuyện xưa nhẹ nhàng tan vào làn khói.`);
  return {
    ok: true,
    chime: 'tea',
    daysAdvanced: 0,
    message: `Cùng ${hero.nameVi} đối ẩm một ấm linh trà: +6 hảo cảm (${nextAff}), -10 căng thẳng, -5 tâm ma.`,
  };
}

// ── Feature 2: Fishing (Buông Cần Linh Hồ) ───────────────────────────────────

export function castFishingLine(state) {
  const l = ensureLeisureState(state);
  const today = todayOf(state);
  if (l.fishDay !== today) {
    l.fishDay = today;
    l.fishCastsToday = 0;
  }
  if (l.fishCastsToday >= MAX_FISH_CASTS_PER_DAY) {
    throw new SimError('leisure.fish_limit', `Hôm nay đã buông cần đủ ${MAX_FISH_CASTS_PER_DAY} lần, để đàn cá nghỉ ngơi đến ngày mai.`);
  }
  if ((state.player?.stamina ?? 0) < 6) throw new SimError('leisure.fish_stamina', 'Thể lực quá thấp (cần 6 để buông cần).');
  state.player.stamina = Math.max(0, (state.player.stamina ?? 0) - 6);
  state.player.fatigue = clamp((state.player.fatigue ?? 0) + 2, 0, 100);
  const c = ensureCultivationState(state);
  c.experiencePoints = Math.min(100, Math.trunc(c.experiencePoints ?? 100) + 3);
  const cityId = cityIdOf(state);
  const biome = biomeOfCity(cityId);
  const pool = FISH_CATALOG.filter((f) => f.biomes.includes(biome.code));
  const candidates = pool.length ? pool : FISH_CATALOG;
  const term = state.clock ? getSolarTerm(state.clock) : '';
  const roll = hash32(`${state.meta?.campaignId ?? ''}|fish|${today}|${cityId}|${l.fishCastsToday}|${term}`) % 100;
  let picked = candidates[0];
  const rare = candidates.filter((f) => f.rarity === 'rare' || f.rarity === 'epic' || f.rarity === 'legendary');
  const common = candidates.filter((f) => f.rarity === 'common' || f.rarity === 'uncommon');
  if (roll >= 88 && rare.length) picked = rare[roll % rare.length];
  else if (common.length) picked = common[roll % common.length];
  else picked = candidates[roll % candidates.length];

  l.fishCastsToday += 1;
  let soldOldNote = '';
  if (l.pond.length >= MAX_POND_SIZE) {
    const oldest = l.pond.shift();
    if (oldest?.value > 0) {
      payLiquid(state, oldest.value, 'LEISURE.FISH', `Bán ${oldest.nameVi} (ao đầy)`, 'leisure');
      soldOldNote = ` Ao đầy nên đã bán ${oldest.nameVi} (+${oldest.value} linh thạch).`;
    }
  }
  const catchEntry = {
    id: l.nextFishId++,
    code: picked.code,
    nameVi: picked.nameVi,
    rarity: picked.rarity,
    value: picked.value,
    bondGain: picked.bondGain,
    xpGain: picked.xpGain,
    caughtBiomeVi: BIOMES[biome.code]?.nameVi || biome.code,
  };
  l.pond.push(catchEntry);
  return {
    ok: true,
    catch: catchEntry,
    daysAdvanced: 0,
    message: `Buông cần tại ${findCity(cityId)?.nameVi ?? 'bến nước'} (${l.fishCastsToday}/${MAX_FISH_CASTS_PER_DAY}): câu được ${picked.nameVi} (+${picked.value} LT giá trị, +3 Lịch luyện).${soldOldNote}`,
  };
}

export function feedPondFishToBeast(state, beastIdRaw) {
  const l = ensureLeisureState(state);
  if (!l.pond.length) throw new SimError('leisure.pond_empty', 'Ao cá đang trống, hãy buông cần trước.');
  const roster = state.player?.beasts?.roster ?? [];
  const pet = roster.find((p) => Number(p.id) === Number(beastIdRaw));
  if (!pet) throw new SimError('leisure.beast_missing', 'Không tìm thấy linh thú này.');
  const fish = l.pond.shift();
  pet.bond = Math.min(100, (Number(pet.bond) || 0) + (fish.bondGain || 10));
  pet.xp = (Number(pet.xp) || 0) + (fish.xpGain || 20);
  let leveled = false;
  while (pet.level < 20 && pet.xp >= 100) {
    pet.xp -= 100;
    pet.level += 1;
    leveled = true;
  }
  return {
    ok: true,
    fish,
    beast: pet,
    daysAdvanced: 0,
    message: `Đút ${fish.nameVi} cho ${pet.nameVi}: +${fish.bondGain} gắn kết (${pet.bond}/100), +${fish.xpGain} EXP${leveled ? ` · lên cấp ${pet.level}!` : '.'}`,
  };
}

export function sellPondFish(state) {
  const l = ensureLeisureState(state);
  if (!l.pond.length) throw new SimError('leisure.pond_empty', 'Không có cá linh nào trong ao để bán.');
  const count = l.pond.length;
  const total = l.pond.reduce((sum, f) => sum + Math.max(1, Math.trunc(Number(f.value) || 0)), 0);
  l.pond = [];
  payLiquid(state, total, 'LEISURE.FISH', `Bán ${count} cá linh từ ao Động Phủ`, 'leisure');
  return {
    ok: true,
    count,
    total,
    daysAdvanced: 0,
    message: `Đã bán ${count} cá linh, thu ${total} linh thạch tiêu vặt.`,
  };
}

// ── Feature 3: Beast Pen Care (Linh Viên Chăm Thú) ────────────────────────────

export function playWithSpiritBeast(state, beastIdRaw) {
  const roster = state.player?.beasts?.roster ?? [];
  const pet = roster.find((p) => Number(p.id) === Number(beastIdRaw));
  if (!pet) throw new SimError('leisure.beast_missing', 'Không tìm thấy linh thú này.');
  const l = readLeisureState(state);
  const today = todayOf(state);
  if (l.petPlayDay[pet.id] === today) {
    throw new SimError('leisure.pet_done', `Hôm nay đã dắt ${pet.nameVi} đi dạo rồi.`);
  }
  if ((state.player?.stamina ?? 0) < 5) throw new SimError('leisure.pet_stamina', 'Cần 5 thể lực để chơi với linh thú.');
  const writableLeisure = ensureLeisureState(state);
  writableLeisure.petPlayDay[pet.id] = today;
  state.player.stamina -= 5;
  pet.bond = Math.min(100, (Number(pet.bond) || 0) + 8);
  state.player.stress = clamp((state.player.stress ?? 0) - 6, 0, 100);
  state.player.fatigue = clamp((state.player.fatigue ?? 0) - 4, 0, 100);
  const seed = hash32(`${state.meta?.campaignId ?? ''}|pet|${pet.id}|${today}`);
  const diary = PET_PLAY_LINES[seed % PET_PLAY_LINES.length](pet.nameVi);
  let giftNote = '';
  if ((seed % 100) < 35) {
    const giftId = FORAGE_GIFTS[(seed >> 4) % FORAGE_GIFTS.length];
    addBagQty(state, cityIdOf(state), giftId, 1);
    giftNote = ` Nó tha về 1 ${findItem(giftId)?.nameVi || 'linh vật'}!`;
  }
  return {
    ok: true,
    daysAdvanced: 0,
    message: `${diary} (+8 gắn kết, -6 căng thẳng, -4 mệt)${giftNote}`,
  };
}

// ── Feature 5: Seasonal Festivals & Solar Fortune (Lễ Tiết & Quẻ Tiết Khí) ────

export function celebrateFestival(state, wishCode = 'peace') {
  const fest = getActiveFestival(state.clock);
  if (!fest) throw new SimError('leisure.no_festival', 'Hiện chưa vào kỳ lễ tiết nào.');
  const wish = WISH_DEFS[String(wishCode || 'peace')];
  if (!wish) throw new SimError('leisure.wish_invalid', 'Điều ước lễ tiết không hợp lệ.');
  const l = ensureLeisureState(state);
  const key = `${state.clock.year}:${fest.code}`;
  if (l.celebratedFestivals[key]) {
    throw new SimError('leisure.festival_done', `Năm nay ngươi đã đón ${fest.nameVi} rồi.`);
  }
  l.celebratedFestivals[key] = true;
  const c = ensureCultivationState(state);
  if (wishCode === 'peace') {
    state.player.stress = clamp((state.player.stress ?? 0) - 18, 0, 100);
    c.heartDemon = clamp((c.heartDemon ?? 0) - 12, 0, 100);
  } else if (wishCode === 'harvest') {
    c.experiencePoints = Math.min(100, Math.trunc(c.experiencePoints ?? 100) + 10);
  } else {
    state.player.fame = Math.min(99999, (state.player.fame ?? 0) + 10);
    state.player.stamina = clamp((state.player.stamina ?? 0) + 12, 0, state.player.maxStamina ?? 120);
  }
  l.activeBlessing = {
    code: `${fest.code}:${wishCode}`,
    nameVi: `${fest.nameVi} · ${wish.labelVi}`,
    descVi: wish.descVi,
    expiresDay: todayOf(state) + 7,
    expBonusPct: wish.expBonusPct,
    fatigueCutPct: wish.fatigueCutPct,
  };
  if (state.clock) logChronicle(state, `Đón ${fest.nameVi}`, `${wish.labelVi}: ${wish.descVi}.`);
  return {
    ok: true,
    chime: 'seal',
    daysAdvanced: 0,
    message: `Đón ${fest.nameVi} — ${wish.labelVi}: ${wish.descVi}.`,
  };
}

export function drawSolarFortune(state) {
  const clock = state.clock ?? { year: 184, month: 1, day: 1 };
  const term = getSolarTerm(clock);
  const key = `${clock.year}:${term}`;
  const l = ensureLeisureState(state);
  if (l.lastFortuneTermKey === key) {
    throw new SimError('leisure.fortune_done', `Tiết ${term} năm nay đã gieo quẻ nhàn rồi.`);
  }
  l.lastFortuneTermKey = key;
  const roll = hash32(`${state.meta?.campaignId ?? ''}|fortune|${key}`) % 3;
  const omenVi = roll === 0 ? 'Thượng Cát' : roll === 1 ? 'Trung Cát' : 'Bình An';
  const c = ensureCultivationState(state);
  state.player.stress = clamp((state.player.stress ?? 0) - 8, 0, 100);
  state.player.stamina = clamp((state.player.stamina ?? 0) + 6, 0, state.player.maxStamina ?? 120);
  c.experiencePoints = Math.min(100, Math.trunc(c.experiencePoints ?? 100) + 5);
  l.activeBlessing = {
    code: `fortune:${term}`,
    nameVi: `Quẻ ${term} · ${omenVi}`,
    descVi: roll === 0 ? '+8% bế quan trong 5 ngày' : '+8% giảm mệt trong 5 ngày',
    expiresDay: todayOf(state) + 5,
    expBonusPct: roll === 0 ? 8 : 0,
    fatigueCutPct: roll === 0 ? 0 : 8,
  };
  return {
    ok: true,
    chime: 'seal',
    omenVi,
    daysAdvanced: 0,
    message: `Gieo quẻ tiết ${term}: [${omenVi}] · -8 căng thẳng, +6 thể lực, +5 Lịch luyện, ${l.activeBlessing.descVi}.`,
  };
}

// ── Feature 6: Travel Sketchbook (Du Ký Họa Quyển) ───────────────────────────

export function stampWonderSketch(state, wonderCode) {
  const code = String(wonderCode || '').trim();
  const wonder = findWonder(code);
  if (!wonder) throw new SimError('leisure.wonder_unknown', 'Không tìm thấy kỳ cảnh này.');
  if (!state.wonders?.[code]) {
    throw new SimError('leisure.wonder_unvisited', `Cần đặt chân ngắm ${wonder.nameVi} trước khi đóng triện lưu bút.`);
  }
  const l = ensureLeisureState(state);
  if (l.stampedWonders[code]) {
    throw new SimError('leisure.wonder_stamped', `Đã đóng triện ${wonder.nameVi} rồi.`);
  }
  const seal = wonderSealFor(wonder);
  l.stampedWonders[code] = { dayIndex: todayOf(state), sealVi: seal.sealVi, verseVi: seal.verseVi };
  state.player.fame = Math.min(99999, (state.player.fame ?? 0) + 5);
  state.player.stress = clamp((state.player.stress ?? 0) - 8, 0, 100);
  const c = ensureCultivationState(state);
  c.foundation = clamp((c.foundation ?? 80) + 3, 0, 100);
  if (state.clock) logChronicle(state, `Đóng triện ${wonder.nameVi}`, `${seal.sealVi} — "${seal.verseVi}"`);
  return {
    ok: true,
    chime: 'seal',
    seal,
    daysAdvanced: 0,
    message: `Đóng [${seal.sealVi}] lên họa quyển! "${seal.verseVi}" (+5 danh vọng, -8 căng thẳng, +3 căn cơ)`,
  };
}

// ── Router & Hub Section Builders ─────────────────────────────────────────────

const cmd = (id, label, kind = 'Secondary', cost = '0 ngày') => ({
  id, label, kind, requiresQuantity: false, hasPreview: true, cost,
});

export function previewLeisureCommand(state, commandId) {
  const [, action, arg] = String(commandId || '').split(':');
  if (action === 'tea') {
    const t = teaByCode.get(arg);
    return t ? `Pha ${t.nameVi}: cần 1 ${findItem(t.herbId)?.nameVi || 'linh thảo'}; ${t.descVi} (mỗi ngày 1 ấm, 0 ngày).` : 'Pha linh trà.';
  }
  if (action === 'tea_invite') return `Mời ${findHero(Number(arg))?.nameVi ?? 'danh sĩ'} uống trà: cần 1 lá trà (ưu tiên Trúc Lộ Linh Trà, sau đó Linh Trà Vân Vụ), +6 hảo cảm, -10 căng thẳng (0 ngày).`;
  if (action === 'fish') return `Buông cần linh hồ tại ${findCity(cityIdOf(state))?.nameVi ?? 'thành'}: 6 thể lực, +3 Lịch luyện, tối đa ${MAX_FISH_CASTS_PER_DAY} lần/ngày.`;
  if (action === 'fish_feed') return 'Đút cá linh từ ao cho linh thú để tăng gắn kết & kinh nghiệm (0 ngày).';
  if (action === 'fish_sell') return 'Bán toàn bộ cá linh đang có trong ao đổi linh thạch (0 ngày).';
  if (action === 'pet_play') return 'Dắt linh thú đi dạo & chải lông: tốn 5 thể lực, +8 gắn kết, -6 căng thẳng, có duyên tha linh thảo về (0 ngày).';
  if (action === 'festival') return `Đón lễ tiết: ${WISH_DEFS[arg]?.descVi || 'nhận chúc phúc ấm áp'} (0 ngày).`;
  if (action === 'fortune') return 'Gieo quẻ nhàn theo 24 tiết khí: -8 căng thẳng, +6 thể lực, +5 Lịch luyện (mỗi tiết 1 lần).';
  if (action === 'stamp') return 'Đóng dấu triện đỏ lưu bút vào Du Ký Họa Quyển: +5 danh vọng, -8 căng thẳng, +3 căn cơ (0 ngày).';
  return 'Hoạt động nhàn du.';
}

export function executeLeisureCommand(state, commandId) {
  const [, action, arg] = String(commandId || '').split(':');
  if (action === 'tea') return brewSpiritTea(state, arg || 'mountain_spring');
  if (action === 'tea_invite') return inviteTeaGuest(state, arg);
  if (action === 'fish') return castFishingLine(state);
  if (action === 'fish_feed') return feedPondFishToBeast(state, arg);
  if (action === 'fish_sell') return sellPondFish(state);
  if (action === 'pet_play') return playWithSpiritBeast(state, arg);
  if (action === 'festival') return celebrateFestival(state, arg || 'peace');
  if (action === 'fortune') return drawSolarFortune(state);
  if (action === 'stamp') return stampWonderSketch(state, arg);
  throw new SimError('leisure.unknown', `Lệnh nhàn du không hợp lệ: ${commandId}`);
}

function buildTeaRows(state, l) {
  const today = todayOf(state);
  const season = getSeason(state.clock?.month ?? 1);
  const cityId = cityIdOf(state);
  const rows = [];
  const teaDone = l.lastTeaDay === today;
  for (const tea of TEA_CATALOG.filter((t) => t.season === 'any' || t.season === season.key)) {
    const ingredient = findItem(tea.herbId)?.nameVi || 'linh thảo';
    const canPay = bagQty(state, cityId, tea.herbId) >= 1;
    const inSeason = tea.season === season.key;
    rows.push({
      cells: [tea.nameVi, teaDone ? 'Đã thưởng trà hôm nay' : canPay ? (inSeason ? 'Đúng mùa, hiệu quả ×1.5' : 'Pha được quanh năm') : `Thiếu ${ingredient}`, teaDone || !canPay ? 'Chưa thể pha' : 'Sẵn sàng'],
      commands: !teaDone && canPay ? [cmd(`leisure:tea:${tea.code}`, `Pha ${tea.nameVi}`, inSeason ? 'Primary' : 'Secondary', `1 ${ingredient}`)] : [],
      title: tea.nameVi,
      details: [{ label: 'Chi phí', value: `1 ${ingredient}` }, { label: 'Ghi chú', value: `${tea.descVi}${inSeason ? ' (Đúng mùa ×1.5)' : ''}` }],
      isMuted: teaDone || !canPay,
    });
  }

  if (l.lastInviteDay !== today) {
    const guest = HERO_NPCS.find((h) => Number(state.social?.affinity?.[h.id] ?? 0) >= 10 || Number(state.worldSim?.npcLocations?.[h.id] ?? h.cityId) === cityId) ?? HERO_NPCS[0];
    if (guest && (state.abode?.founded || Number(state.social?.affinity?.[guest.id] ?? 0) >= 10 || Number(state.worldSim?.npcLocations?.[guest.id] ?? guest.cityId) === cityId)) {
      const teaLeafId = bagQty(state, cityId, 2) > 0 ? 2 : bagQty(state, cityId, 22) > 0 ? 22 : null;
      const teaLeafName = teaLeafId == null ? 'Trúc Lộ Linh Trà hoặc Linh Trà Vân Vụ' : findItem(teaLeafId)?.nameVi;
      rows.push({
        cells: ['Mời trà', guest.nameVi, teaLeafId == null ? `Thiếu ${teaLeafName}` : '+6 hảo cảm, -10 căng'],
        commands: teaLeafId == null ? [] : [cmd(`leisure:tea_invite:${guest.id}`, `Mời ${guest.nameVi}`, 'Secondary', `1 ${teaLeafName}`)],
        title: `Mời trà ${guest.nameVi}`,
        details: [],
        isMuted: teaLeafId == null,
      });
    }
  }
  return rows;
}

function buildFishAndPetRows(state, l) {
  const today = todayOf(state);
  const casts = l.fishDay === today ? l.fishCastsToday : 0;
  const left = Math.max(0, MAX_FISH_CASTS_PER_DAY - casts);
  const pondValue = l.pond.reduce((s, f) => s + (Number(f.value) || 0), 0);
  const roster = state.player?.beasts?.roster ?? [];
  const fishCmds = [];
  if (left > 0) fishCmds.push(cmd('leisure:fish', `Buông cần (${left})`, 'Primary', '6 thể lực'));
  if (l.pond.length > 0) {
    if (roster[0]) fishCmds.push(cmd(`leisure:fish_feed:${roster[0].id}`, `Đút ${roster[0].nameVi}`, 'Secondary'));
    fishCmds.push(cmd('leisure:fish_sell', `Bán cá (${pondValue} LT)`, 'Secondary'));
  }
  const rows = [{
    cells: ['Linh hồ', l.pond.length ? `Ao có ${l.pond.length}/${MAX_POND_SIZE} cá (${pondValue} LT)` : 'Ao đang trống', `Còn ${left}/${MAX_FISH_CASTS_PER_DAY} lần`],
    commands: fishCmds,
    title: 'Buông Cần Linh Hồ',
    details: l.pond.length ? [{ label: 'Trong ao', value: l.pond.slice(-5).map((f) => f.nameVi).join(', ') }] : [],
  }];
  for (const pet of roster.slice(0, 3)) {
    const played = l.petPlayDay[pet.id] === today;
    const canPay = (state.player?.stamina ?? 0) >= 5;
    rows.push({
      cells: ['Linh viên', `${pet.nameVi} (Gắn ${pet.bond ?? 0}/100)`, played ? 'Đã dạo hôm nay' : canPay ? 'Đang đợi chủ' : 'Thiếu 5 thể lực'],
      commands: played || !canPay ? [] : [cmd(`leisure:pet_play:${pet.id}`, 'Dắt dạo', 'Secondary', '5 thể lực')],
      title: `Chăm sóc ${pet.nameVi}`,
      details: [{ label: 'Chi phí', value: '5 thể lực' }],
      isMuted: played || !canPay,
    });
  }
  return rows;
}

export function renderLeisureEstateSection(state) {
  const l = readLeisureState(state);
  const rows = [...buildTeaRows(state, l), ...buildFishAndPetRows(state, l)];
  return {
    heading: 'Nhàn Du · Trà Đạo & Linh Hồ',
    columns: ['Hoạt động', 'Hiện trạng', 'Nhịp'],
    rows,
    viewMode: 'DefaultTable',
  };
}

export function renderLeisureJournalSection(state) {
  const l = readLeisureState(state);
  const fest = getActiveFestival(state.clock);
  const term = state.clock ? getSolarTerm(state.clock) : 'Lập Xuân';
  const termKey = `${state.clock?.year ?? 184}:${term}`;
  const blessing = getLeisureBlessingBonuses(state);
  const rows = [];

  if (fest) {
    const done = Boolean(l.celebratedFestivals[`${state.clock.year}:${fest.code}`]);
    rows.push({
      cells: ['Lễ tiết', fest.nameVi, done ? 'Đã đón năm nay' : 'Đang mở hội'],
      commands: done ? [] : [
        cmd('leisure:festival:peace', 'Cầu an tâm', 'Primary'),
        cmd('leisure:festival:harvest', 'Cầu tinh tấn', 'Secondary'),
        cmd('leisure:festival:bond', 'Cầu thiện duyên', 'Secondary'),
      ],
      title: fest.nameVi,
      details: [{ label: 'Không khí', value: fest.descVi }],
    });
  }
  const fortuneDone = l.lastFortuneTermKey === termKey;
  rows.push({
    cells: ['Tiết khí', `Tiết ${term}${blessing.labelVi ? ` · ${blessing.labelVi}` : ''}`, fortuneDone ? 'Đã gieo quẻ' : 'Có thể gieo'],
    commands: fortuneDone ? [] : [cmd('leisure:fortune', 'Gieo quẻ nhàn', 'Secondary')],
    title: `Quẻ Tiết ${term}`,
    details: blessing.labelVi ? [{ label: 'Phước lành', value: blessing.labelVi }] : [],
  });
  rows.push(...buildTeaRows(state, l), ...buildFishAndPetRows(state, l));
  return {
    heading: 'Nhàn Du & Lễ Tiết',
    columns: ['Hoạt động', 'Hiện trạng', 'Nhịp'],
    rows,
    viewMode: 'DefaultTable',
  };
}

export function renderSketchbookSection(state) {
  const l = readLeisureState(state);
  const entries = Object.entries(l.stampedWonders);
  const rows = entries.map(([code, rec]) => {
    const w = findWonder(code);
    return {
      cells: [w?.nameVi ?? code, rec.sealVi || 'Triện đỏ', rec.verseVi || ''],
      commands: [],
      title: w?.nameVi ?? code,
      details: [{ label: 'Lưu bút', value: rec.verseVi || '' }],
    };
  });
  return {
    heading: `Du Ký Họa Quyển (${entries.length}/${WONDERS.length} ấn)`,
    columns: ['Kỳ cảnh', 'Triện đỏ', 'Câu thơ'],
    rows,
    emptyText: 'Ngắm kỳ cảnh khi du ngoạn rồi đóng triện lưu bút ở danh sách Kỳ quan bên dưới.',
    viewMode: 'DefaultTable',
  };
}
