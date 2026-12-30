import { SimError } from '../core/state.js';
import { CITIES, findCity } from '../core/world-data.js';
import { constitutionForLocal } from './constitutions.js';
import { buildNpcChatDialogue, saveNpcChatLog } from './npc-dialogue.js';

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

const HERO_ARCHETYPE = {
  cloud_array_master: 'elder_male',
  azure_dragon_lord: 'warrior',
  void_dao_lord: 'elder_male',
  blood_fiend_lord: 'warrior',
  vermilion_zither_lord: 'scholar',
  moonflower_fairy: 'lady',
  mysterious_heaven_master: 'scholar',
  white_dragon_swordsman: 'swordsman',
  northern_hall_master: 'warrior',
  pure_sword_lord: 'swordsman',
  jade_sea_dragon_king: 'youth_male',
  nether_strategist: 'scholar',
  medicine_king: 'alchemist',
  mechanism_maiden: 'lady',
  snow_sea_war_god: 'warrior',
  phoenix_fire_master: 'scholar',
  thunder_marsh_berserker: 'warrior',
  water_spirit_maiden: 'lady',
  pill_isle_lord: 'alchemist',
  myriad_beast_lord: 'beast_lord',
};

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
  if (!hero) return null;
  const archetype = HERO_ARCHETYPE[hero.code] || 'youth_male';
  return portraitVariant(archetype, Number(hero.id) || 0);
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

function buildLocal(city, slot) {
  const seed = hash32(`${city.id}:${slot}:${city.code}`);
  const female = (seed & 1) === 1;
  let role = ROLES[(city.id + slot) % ROLES.length];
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
    bioVi: `${role.titleVi} ở ${city.nameVi}, quen mặt người trong thành.`,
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
  for (let slot = 0; slot < localCount(city); slot += 1) {
    const person = buildLocal(city, slot);
    let portrait = person.portrait;
    let bump = 0;
    while (usedPortraits.has(portrait) && bump < 3) {
      bump += 1;
      portrait = portraitVariant(portrait.replace(/_[bc]$/, ''), (city.id + slot + bump) % 3);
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

export function allLocalNpcs() {
  return CITIES.flatMap((city) => localNpcsForCity(city.id));
}

function affinityOf(state, npcId) {
  const bag = state.social?.affinity ?? {};
  return Math.max(0, Math.min(100, Math.trunc(Number(bag[npcId] ?? bag[String(npcId)] ?? 0) || 0)));
}

export function chatWithLocal(state, npcId) {
  const npc = findLocalNpc(npcId);
  if (!npc) throw new SimError('local.not_found', 'Không tìm thấy người này trong thành.');
  const here = Number(state.player?.currentCityId ?? 1);
  if (npc.cityId !== here) {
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
  const next = Math.min(100, before + 3);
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
