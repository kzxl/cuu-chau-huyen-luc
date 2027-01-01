import { SimError } from '../core/state.js';
import { applyDailyGainCap, clampAffinity } from '../core/anti-spam.js';
import { CITIES, findCity } from '../core/world-data.js';
import { HERO_NPCS } from './character-data.js';
import { governorPersonalName } from './governor-names.js';
import { constitutionForLocal } from './constitutions.js';
import { buildNpcChatDialogue, saveNpcChatLog } from './npc-dialogue.js';
import { isCompanion } from './party.js';
import { isEscorted } from './town-jobs.js';

/** Shared ink portraits. Color variants reuse the same drawing: code, code_b, code_c. */
export const PORTRAIT_ARCHETYPES = [
  'elder_male',
  'swordsman',
  'scholar',
  'merchant',
  'warrior',
  'lady',
  'matron',
  'beast_lord',
  'alchemist',
  'monk',
  'youth_male',
  'youth_female',
];

const SURNAMES = ['Lâm', 'Tô', 'Bạch', 'Hàn', 'Mộ', 'Diệp', 'Cố', 'Thẩm', 'Vân', 'Liễu', 'Tạ', 'Kỷ', 'Chu', 'Ninh'];
const GIVEN_MALE = ['Thanh', 'Viễn', 'Hành', 'Chiêu', 'Dật', 'Phong', 'An', 'Kỳ', 'Sơn', 'Hạo'];
const GIVEN_FEMALE = ['Uyển', 'Dao', 'Nhi', 'Tuyết', 'Lan', 'Yên', 'Hà', 'Nguyệt', 'Sam', 'Vi'];

const ROLES = [
  { key: 'merchant', titleVi: 'Thương nhân', male: 'merchant', female: 'matron' },
  { key: 'sword', titleVi: 'Kiếm khách', male: 'swordsman', female: 'lady' },
  { key: 'scholar', titleVi: 'Thư sinh', male: 'scholar', female: 'lady' },
  { key: 'elder', titleVi: 'Lão tu', male: 'elder_male', female: 'matron' },
  { key: 'youth', titleVi: 'Tán tu trẻ', male: 'youth_male', female: 'youth_female' },
  { key: 'healer', titleVi: 'Lang trung', male: 'alchemist', female: 'matron' },
  { key: 'guard', titleVi: 'Võ sĩ', male: 'warrior', female: 'lady' },
  { key: 'monk', titleVi: 'Hành giả', male: 'monk', female: 'matron' },
];

/** One keeper for each everyday place (see city-places.js). Slots 5-9 are theirs, so older people keep their ids. */
const KEEPERS = [
  { slot: 5, placeKind: 'inn', placeVi: 'khách điếm', role: { key: 'innkeeper', titleVi: 'Chủ khách điếm', male: 'merchant', female: 'matron' } },
  { slot: 6, placeKind: 'clinic', placeVi: 'y quán', role: { key: 'healer', titleVi: 'Chủ y quán', male: 'alchemist', female: 'matron' } },
  { slot: 7, placeKind: 'shop', placeVi: 'tiệm hàng', role: { key: 'merchant', titleVi: 'Chủ tiệm hàng', male: 'merchant', female: 'matron' } },
];
/** The one who runs the city, unless a hero does. Their name is the city's own `governorNameVi`. */
const GOVERNOR_SLOT = 9;
const GOVERNOR_TITLES = { capital: 'Thành chủ', citadel: 'Trấn thủ', village: 'Thôn trưởng' };
/** Drawing that suits the governor's name; the first match wins. */
const GOVERNOR_LOOKS = [
  [/Bà Bà|Mẫu/, 'female', 'matron'],
  [/Nữ|Công Chúa|Tiên Tử|Ngư Cô|Ca Cơ/, 'female', 'lady'],
  [/Kiếm/, 'male', 'swordsman'],
  [/Tăng|Thiền|Phương Trượng|Pháp Vương|Đại Sư|Thượng Sư|Triết/, 'male', 'monk'],
  [/Y Lão|Vu Y|Đan|Dược/, 'male', 'alchemist'],
  [/Thương|Tổng Quản|Đảo Chủ|Thuyền Vương/, 'male', 'merchant'],
  [/Thú|Tát Mãn|Tù Trưởng|Tộc Trưởng|Liệp|Thợ Săn|Trưởng Lão|Tế Tư|Ưng/, 'male', 'beast_lord'],
  [/Lão|Ông|Ẩn|Chân|Tôn Giả|Tử$/, 'male', 'elder_male'],
  [/Tinh Quan|Bá Tước|Tổng Đốc|Thiên Cơ/, 'male', 'scholar'],
];

/** Tried in order when the person's own drawings are all taken in this city. */
const SPARE_PORTRAITS = { male: ['elder_male', 'scholar'], female: ['lady', 'youth_female'] };

const LOCAL_ID_BASE = 100000;
const rosterCache = new Map();

function hash32(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function portraitVariant(code, variant) {
  const base = PORTRAIT_ARCHETYPES.includes(code) ? code : 'youth_male';
  const slot = ((Number(variant) % 3) + 3) % 3;
  if (slot === 1) return `${base}_b`;
  if (slot === 2) return `${base}_c`;
  return base;
}

export function portraitForHero(hero) {
  if (!hero?.code) return null;
  return String(hero.code);
}

const RIVAL_PORTRAITS = {
  1: 'rival_kim_ngoc',
  2: 'rival_bich_hai',
  3: 'rival_tay_vuc',
  4: 'rival_dan_dinh',
  5: 'rival_bac_cuong',
  6: 'rival_nam_hoang',
};

/** Rival merchants keep one portrait each, keyed by the seeded rival id. */
export function rivalPortrait(rival) {
  return RIVAL_PORTRAITS[Number(rival?.id)] || null;
}

const HEIR_PORTRAITS = ['heir_boy_a', 'heir_girl_a', 'heir_boy_b', 'heir_girl_b', 'heir_boy_c', 'heir_girl_c'];

/** Heirs cycle the six drawn portraits. The id stays stable for saves adopted before portraits existed. */
export function heirPortrait(heir) {
  const id = Math.max(1, Math.trunc(Number(heir?.id) || 1));
  return HEIR_PORTRAITS[(id - 1) % HEIR_PORTRAITS.length];
}

export function playerPortrait(gender) {
  return gender === 'female' ? 'youth_female' : 'youth_male';
}

function localCount(city) {
  return city?.tier === 'capital' ? 4 : 3;
}

function pick(list, seed) {
  return list[seed % list.length];
}

function buildLocal(city, slot, keeper = null) {
  // Nearby slots hash to nearby seeds, so keepers get theirs from the place name first and rarely share a surname.
  const seed = keeper ? hash32(hash32(`${keeper.placeKind}:${city.code}`).toString(36)) : hash32(`${city.id}:${slot}:${city.code}`);
  const female = (seed & 1) === 1;
  let role = keeper?.role ?? ROLES[(city.id + slot) % ROLES.length];
  if (slot === 0 && (city.factionId === 8 || String(city.regionVi || '').includes('Nam'))) {
    role = { key: 'beast', titleVi: 'Ngự thú', male: 'beast_lord', female: 'matron' };
  }
  const surname = pick(SURNAMES, seed >>> 3).trim();
  const given = pick(female ? GIVEN_FEMALE : GIVEN_MALE, seed >>> 7);
  const archetype = female ? role.female : role.male;
  const constitution = constitutionForLocal(city, slot, role.key);
  return {
    id: LOCAL_ID_BASE + city.id * 10 + slot,
    slot,
    cityId: city.id,
    nameVi: `${surname} ${given}`,
    titleVi: role.titleVi,
    role: role.key,
    gender: female ? 'female' : 'male',
    factionId: city.factionId,
    portrait: portraitVariant(archetype, seed >>> 11),
    constitutionCode: constitution.code,
    placeKind: keeper?.placeKind ?? null,
    bioVi: keeper
      ? `Trông coi ${keeper.placeVi} ở ${city.nameVi}, khách lạ khách quen đều nhớ mặt.`
      : `${role.titleVi} ở ${city.nameVi}, quen mặt người trong thành.`,
  };
}

function heroGovernor(city) {
  return HERO_NPCS.find((hero) => hero.aliasVi === city.governorNameVi) ?? null;
}

function buildGovernor(city) {
  const [, gender, archetype] = GOVERNOR_LOOKS.find(([pattern]) => pattern.test(city.governorNameVi)) ?? [null, 'male', 'warrior'];
  const titleVi = GOVERNOR_TITLES[city.tier] ?? GOVERNOR_TITLES.citadel;
  return {
    id: LOCAL_ID_BASE + city.id * 10 + GOVERNOR_SLOT,
    slot: GOVERNOR_SLOT,
    cityId: city.id,
    nameVi: governorPersonalName(city.id) || city.governorNameVi,
    aliasVi: city.governorNameVi,
    titleVi,
    role: 'governor',
    gender,
    factionId: city.factionId,
    portrait: portraitVariant(archetype, hash32(city.code) >>> 11),
    constitutionCode: constitutionForLocal(city, GOVERNOR_SLOT, 'governor').code,
    placeKind: null,
    isGovernor: true,
    bioVi: `${titleVi} của ${city.nameVi}, chuyện lớn nhỏ trong vùng đều qua tay.`,
  };
}

/** Who runs the city: a local person, or one of the named heroes. */
export function governorOf(cityId) {
  const city = findCity(cityId);
  const hero = heroGovernor(city);
  if (!hero) return localNpcsForCity(cityId).find((person) => person.isGovernor);
  return {
    id: hero.id,
    nameVi: hero.nameVi,
    aliasVi: hero.aliasVi,
    titleVi: GOVERNOR_TITLES[city.tier] ?? GOVERNOR_TITLES.citadel,
    portrait: portraitForHero(hero),
  };
}

export function localNpcsForCity(cityId) {
  const city = findCity(cityId);
  if (!city) return [];
  const cached = rosterCache.get(city.id);
  if (cached) return cached;
  const usedPortraits = new Set();
  const usedNames = new Set();
  const people = [];
  const seats = [
    ...Array.from({ length: localCount(city) }, (_, slot) => buildLocal(city, slot)),
    ...KEEPERS.map((keeper) => buildLocal(city, keeper.slot, keeper)),
    ...(heroGovernor(city) ? [] : [buildGovernor(city)]),
  ];
  for (const person of seats) {
    const { slot } = person;
    let portrait = person.portrait;
    let bump = 0;
    while (usedPortraits.has(portrait) && bump < 3) {
      bump += 1;
      portrait = portraitVariant(portrait.replace(/_[bc]$/, ''), (city.id + slot + bump) % 3);
    }
    if (slot >= KEEPERS[0].slot && usedPortraits.has(portrait)) {
      portrait = SPARE_PORTRAITS[person.gender]
        .flatMap((code) => [0, 1, 2].map((variant) => portraitVariant(code, variant)))
        .find((code) => !usedPortraits.has(code)) ?? portrait;
    }
    let nameVi = person.nameVi;
    let nameBump = 0;
    while (usedNames.has(nameVi) && nameBump < GIVEN_MALE.length) {
      nameBump += 1;
      const pool = person.gender === 'female' ? GIVEN_FEMALE : GIVEN_MALE;
      nameVi = `${person.nameVi.split(' ')[0]} ${pool[(hash32(person.nameVi) + nameBump) % pool.length]}`;
    }
    usedPortraits.add(portrait);
    usedNames.add(nameVi);
    people.push({ ...person, nameVi, portrait });
  }
  rosterCache.set(city.id, people);
  return people;
}

export function findLocalNpc(npcId) {
  const id = Number(npcId);
  if (!Number.isInteger(id) || id < LOCAL_ID_BASE) return null;
  const cityId = Math.floor((id - LOCAL_ID_BASE) / 10);
  const slot = (id - LOCAL_ID_BASE) % 10;
  return localNpcsForCity(cityId).find((person) => person.slot === slot) ?? null;
}

export function keeperOfPlace(cityId, placeKind) {
  return localNpcsForCity(cityId).find((person) => person.placeKind === placeKind) ?? null;
}

export function allLocalNpcs() {
  return CITIES.flatMap((city) => localNpcsForCity(city.id));
}

/** Companions, and people the player is seeing safely to another city. */
export function walksWithPlayer(state, npcId) {
  return isCompanion(state, npcId) || isEscorted(state, npcId);
}

/** Townspeople live in one city, except while they walk with the player. */
export function localCityOf(state, person) {
  return walksWithPlayer(state, person.id) ? Number(state.player?.currentCityId ?? 1) : person.cityId;
}

function affinityOf(state, npcId) {
  const bag = state.social?.affinity ?? {};
  return Math.max(0, Math.min(100, Math.trunc(Number(bag[npcId] ?? bag[String(npcId)] ?? 0) || 0)));
}

export function chatWithLocal(state, npcId) {
  const npc = findLocalNpc(npcId);
  if (!npc) throw new SimError('local.not_found', 'Không tìm thấy người này trong thành.');
  const here = Number(state.player?.currentCityId ?? 1);
  if (localCityOf(state, npc) !== here) {
    const city = findCity(npc.cityId);
    throw new SimError('local.away', `${npc.nameVi} đang ở ${city?.nameVi ?? 'thành khác'}.`);
  }
  if (!state.social) state.social = { affinity: {}, retainers: [], learnedSkills: [], lastChatDay: {}, favors: {} };
  if (!state.social.lastChatDay) state.social.lastChatDay = {};
  if (!state.social.affinity) state.social.affinity = {};
  const today = state.clock?.dayIndex ?? 0;
  if (state.social.lastChatDay[npc.id] === today || state.social.lastChatDay[String(npc.id)] === today) {
    throw new SimError('social.chat_cooldown', `Hôm nay ngươi đã đàm đạo cùng ${npc.nameVi}. Hãy quay lại ngày mai.`);
  }
  if ((state.player.stamina ?? 0) < 2) {
    throw new SimError('character.exhausted', 'Thể lực quá yếu để đàm đạo. Hãy nghỉ ngơi trước.');
  }
  state.player.stamina -= 2;
  state.social.lastChatDay[npc.id] = today;
  const before = affinityOf(state, npc.id);
  const gain = applyDailyGainCap(state, 'npcAffinity', String(npc.id), 3, { fullCap: 12, halfCap: 24, hardCap: 32 }).applied;
  const next = clampAffinity(before + gain);
  state.social.affinity[String(npc.id)] = next;
  const noteVi = state.cityMarks?.[here]?.noteVi ?? state.cityMarks?.[String(here)]?.noteVi;
  const markVi = typeof noteVi === 'string' && noteVi.trim() ? ` ${noteVi.trim()}` : '';
  const dialogue = buildNpcChatDialogue(state, npc.id, {
    kind: 'local',
    affinityBefore: before,
    affinityAfter: next,
    staminaCost: 2,
    isReplay: false,
  });
  saveNpcChatLog(state, dialogue);
  return { message: `Ngươi đàm đạo với ${npc.nameVi} tại ${findCity(here)?.nameVi ?? 'thành này'}. Giao tình lên ${next}/100.${markVi}`, daysAdvanced: 0, dialogue };
}

export function previewLocalChat(state, npcId) {
  const npc = findLocalNpc(npcId);
  if (!npc) return 'Không thấy người này.';
  return `Đàm đạo với ${npc.nameVi} (1 lần/ngày, -2 thể lực). Giao tình hiện ${affinityOf(state, npc.id)}/100.`;
}
