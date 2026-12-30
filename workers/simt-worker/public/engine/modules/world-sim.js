import { CITIES, FACTIONS, ROUTES, citiesNear, findCity, findFaction, realmsNear } from '../core/world-data.js';
import { createRng } from '../core/rng.js';
import { formatDateShort } from '../core/clock.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { SimError, ensureGuildAndFavorState, ensureWorldSimState } from '../core/state.js';
import { DAO_PATHS, HERO_NPCS, SUB_STAGE_NAMES, findHero } from './character-data.js';
import { awardGuildXp } from './guilds.js';
import { scaleFatigueGain } from './constitutions.js';

const MAX_TICK_DAYS = 366;
const MAX_WARS = 3;
const MAX_RUMORS = 12;
const MAX_LETTERS = 20;
const MAX_TRAVELLERS = 28;
const MAX_ROAMING_HEROES = 8;
const RIVAL_STEP_MILLI = 220;
const CITY_MIN = 1;
const CITY_MAX = CITIES.length;
const TROOP_MIN = 800;
const TROOP_MAX = 52000;
const TREASURY_MAX = 30000;
const RIVAL_CASH_MAX = 36000;
const RIVAL_FAME_MAX = 2500;
const MORALE_MIN = 15;
const MORALE_MAX = 100;
const SHOCK_MIN = -180;
const SHOCK_MAX = 180;
const SPY_MAX_LEVEL = 3;
const LETTER_GIFT_MIN = 40;
const LETTER_GIFT_MAX = 120;
const RUMOR_COST = 40;
const SPY_COST = 180;
const SABOTAGE_COST = 120;
const AID_COST = 150;
const WAR_START_CHANCE = 0.3;
const BLOCK_STRENGTH = 95;

const NEIGHBORS = new Map();
for (const city of CITIES) NEIGHBORS.set(city.id, []);
for (const route of ROUTES) {
  const left = NEIGHBORS.get(route.fromId);
  const right = NEIGHBORS.get(route.toId);
  if (left && !left.includes(route.toId)) left.push(route.toId);
  if (right && !right.includes(route.fromId)) right.push(route.fromId);
}
for (const list of NEIGHBORS.values()) list.sort((a, b) => a - b);

const RUMOR_KIND_LABEL = {
  war: 'Chiến sự',
  price: 'Giá chợ',
  mystic: 'Dị tượng'
};

function int(value, fallback = 0) {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

function clampInt(value, min, max) {
  const number = int(value, min);
  if (number < min) return min;
  if (number > max) return max;
  return number;
}

function dateFromDayIndex(dayIndex) {
  const index = Math.max(0, int(dayIndex, 0));
  return {
    year: Math.floor(index / 360) + 1,
    month: Math.floor((index % 360) / 30) + 1,
    day: (index % 30) + 1
  };
}

function dateShort(dayIndex) {
  return formatDateShort(dateFromDayIndex(dayIndex));
}

function isCityId(cityId) {
  const id = int(cityId, 0);
  return id >= CITY_MIN && id <= CITY_MAX && Boolean(findCity(id));
}

function neighborIds(cityId) {
  return NEIGHBORS.get(int(cityId, 0)) ?? [];
}

function isNeighbor(fromId, toId) {
  return neighborIds(fromId).includes(int(toId, 0));
}

function currentDay(state) {
  return int(state.clock?.dayIndex, int(state.worldSim?.lastSimDay, 0));
}

function playerCityId(state) {
  const id = int(state.player?.currentCityId, 1);
  return isCityId(id) ? id : 1;
}

function openRng(state) {
  const raw = Number(state?.rngState);
  const seed = Number.isFinite(raw) ? (raw >>> 0) : 0x6d2b79f5;
  return createRng(seed);
}

function ownerId(world, cityId) {
  const id = int(cityId, 0);
  const stored = world.cityOwners?.[id] ?? world.cityOwners?.[String(id)];
  if (stored != null && stored !== '') return int(stored, 0);
  return findCity(id)?.factionId ?? 0;
}

function cityName(cityId) {
  return findCity(cityId)?.nameVi ?? 'thành vô danh';
}

function factionName(factionId) {
  return findFaction(factionId)?.nameVi ?? 'thế lực vô danh';
}

function ensureCollections(state) {
  const world = ensureWorldSimState(state);
  if (!world.cityOwners || typeof world.cityOwners !== 'object') world.cityOwners = {};
  if (!world.factionStats || typeof world.factionStats !== 'object') world.factionStats = {};
  if (!Array.isArray(world.wars)) world.wars = [];
  if (!Array.isArray(world.rivals)) world.rivals = [];
  if (!world.npcLocations || typeof world.npcLocations !== 'object') world.npcLocations = {};
  if (!Array.isArray(world.rumors)) world.rumors = [];
  if (!world.spies || typeof world.spies !== 'object') world.spies = {};
  if (!world.karma || typeof world.karma !== 'object') world.karma = { virtue: 0, sin: 0, seeds: [] };
  if (!Array.isArray(world.karma.seeds)) world.karma.seeds = [];
  if (!Array.isArray(world.letters)) world.letters = [];
  world.karma.virtue = clampInt(world.karma.virtue, 0, 100000);
  world.karma.sin = clampInt(world.karma.sin, 0, 100000);
  world.nextWarId = Math.max(1, int(world.nextWarId, 1));
  world.nextRumorId = Math.max(1, int(world.nextRumorId, 1));
  world.nextLetterId = Math.max(1, int(world.nextLetterId, 1));
  world.lastSimDay = int(world.lastSimDay, currentDay(state));
  if (!state.marketShocks || typeof state.marketShocks !== 'object' || Array.isArray(state.marketShocks)) {
    state.marketShocks = {};
  }
  if (!state.cityMarketShocks || typeof state.cityMarketShocks !== 'object' || Array.isArray(state.cityMarketShocks)) {
    state.cityMarketShocks = {};
  }
  for (const [key, val] of Object.entries(state.marketShocks)) {
    if (val && typeof val === 'object') {
      if (state.cityMarketShocks[key] === undefined) state.cityMarketShocks[key] = val;
      delete state.marketShocks[key];
    }
  }
  if (!Array.isArray(state.chronicle)) state.chronicle = [];
  return world;
}

function statsOf(world, factionId) {
  const key = int(factionId, 0);
  let stats = world.factionStats[key] ?? world.factionStats[String(key)];
  if (!stats || typeof stats !== 'object') {
    stats = { troops: 12000, treasury: 8000, morale: 75 };
    world.factionStats[key] = stats;
  }
  stats.troops = clampInt(stats.troops, TROOP_MIN, TROOP_MAX);
  stats.treasury = clampInt(stats.treasury, 0, TREASURY_MAX);
  stats.morale = clampInt(stats.morale, MORALE_MIN, MORALE_MAX);
  return stats;
}

function pushChronicle(state, entry) {
  state.chronicle.push({
    dayIndex: int(entry.dayIndex, 0),
    dateShort: entry.dateShort || dateShort(entry.dayIndex),
    title: String(entry.title || 'Biến cố'),
    narrative: String(entry.narrative || ''),
    cityId: int(entry.cityId, 0),
    nameVi: String(entry.nameVi || cityName(entry.cityId))
  });
  if (state.chronicle.length > 120) state.chronicle.splice(0, state.chronicle.length - 120);
}

function setMarketShock(state, cityId, delta, reasonVi, expiresDay) {
  if (!isCityId(cityId)) return;
  if (!state.cityMarketShocks || typeof state.cityMarketShocks !== 'object' || Array.isArray(state.cityMarketShocks)) {
    state.cityMarketShocks = {};
  }
  state.cityMarketShocks[int(cityId, 0)] = {
    factorPermilleDelta: clampInt(delta, SHOCK_MIN, SHOCK_MAX),
    reasonVi: String(reasonVi || 'Khí giá chợ đổi chiều.'),
    expiresDay: int(expiresDay, 0)
  };
}

function allocId(world, key, used) {
  let id = Math.max(1, int(world[key], 1));
  while (used.has(id)) id += 1;
  world[key] = id + 1;
  return id;
}

function pushRumor(world, rumor) {
  if (world.rumors.length >= MAX_RUMORS) return null;
  const used = new Set(world.rumors.map((item) => int(item.id, 0)));
  const id = allocId(world, 'nextRumorId', used);
  const entry = {
    id,
    dayIndex: int(rumor.dayIndex, 0),
    cityId: int(rumor.cityId, 1),
    kind: rumor.kind || 'price',
    titleVi: String(rumor.titleVi || 'Tin đồn'),
    bodyVi: String(rumor.bodyVi || ''),
    impactHint: String(rumor.impactHint || ''),
    expiresDay: int(rumor.expiresDay, int(rumor.dayIndex, 0) + 8)
  };
  world.rumors.push(entry);
  return entry;
}

function expireStale(state, world, dayIndex) {
  world.rumors = world.rumors.filter((rumor) => int(rumor.expiresDay, dayIndex + 1) > dayIndex);
  if (world.rumors.length > MAX_RUMORS) world.rumors.splice(0, world.rumors.length - MAX_RUMORS);
  if (state.cityMarketShocks && typeof state.cityMarketShocks === 'object') {
    for (const key of Object.keys(state.cityMarketShocks)) {
      const shock = state.cityMarketShocks[key];
      if (!shock || typeof shock !== 'object' || shock.expiresDay == null) continue;
      if (int(shock.expiresDay, 0) <= dayIndex) delete state.cityMarketShocks[key];
    }
  }
}

function sidePower(stats, rng, dayIndex, factionId) {
  const roll = rng.nextInt(0, 2000);
  const keyed = (roll + (dayIndex % 97) * 3 + int(factionId, 0) * 11) % 2001;
  return Math.trunc((stats.troops * (50 + stats.morale)) / 100) + keyed;
}

function resolveWars(state, world, rng, dayIndex) {
  const due = world.wars.filter((war) => int(war.resolveDay, dayIndex) <= dayIndex);
  if (!due.length) return;
  const dueIds = new Set(due.map((war) => war.id));
  for (const war of due) {
    const attacker = statsOf(world, war.attackerId);
    const defender = statsOf(world, war.defenderId);
    const attack = sidePower(attacker, rng, dayIndex, war.attackerId);
    const defense = sidePower(defender, rng, dayIndex, war.defenderId) + int(war.strength, 0) * 8;
    const targetId = int(war.targetCityId, 0);
    const attackerWon = attack > defense;
    const lossAttack = rng.nextInt(240, 900);
    const lossDefense = rng.nextInt(attackerWon ? 700 : 280, attackerWon ? 1800 : 900);
    attacker.troops = clampInt(attacker.troops - lossAttack, TROOP_MIN, TROOP_MAX);
    defender.troops = clampInt(defender.troops - lossDefense, TROOP_MIN, TROOP_MAX);
    attacker.treasury = clampInt(attacker.treasury - rng.nextInt(80, 320), 0, TREASURY_MAX);
    defender.treasury = clampInt(defender.treasury - rng.nextInt(60, 260), 0, TREASURY_MAX);
    attacker.morale = clampInt(attacker.morale + (attackerWon ? 4 : -6), MORALE_MIN, MORALE_MAX);
    defender.morale = clampInt(defender.morale + (attackerWon ? -8 : 5), MORALE_MIN, MORALE_MAX);
    const shockDelta = attackerWon ? rng.nextInt(90, 170) : rng.nextInt(40, 110);
    const winner = attackerWon ? factionName(war.attackerId) : factionName(war.defenderId);
    setMarketShock(
      state,
      targetId,
      shockDelta,
      attackerWon
        ? `${winner} chiếm ${cityName(targetId)}, lương thảo và thiết giáp đội giá.`
        : `Hãm thành ${cityName(targetId)} thất bại, chợ vẫn chao vì quân nhu.`,
      dayIndex + rng.nextInt(8, 16)
    );
    if (attackerWon && isCityId(targetId)) world.cityOwners[targetId] = int(war.attackerId, 0);
    pushChronicle(state, {
      dayIndex,
      dateShort: dateShort(dayIndex),
      title: attackerWon ? 'Thành trì đổi chủ' : 'Hãm thành bất thành',
      narrative: attackerWon
        ? `${factionName(war.attackerId)} phá vòng vây tại ${cityName(targetId)}. Long kỳ cắm xuống phố, khói lương thảo bốc cao hơn mái điện.`
        : `${factionName(war.defenderId)} giữ được ${cityName(targetId)}. Máu và tàn phù đọng ở cửa bắc, nhưng ấn tín thành chưa đổi chủ.`,
      cityId: targetId,
      nameVi: cityName(targetId)
    });
  }
  world.wars = world.wars.filter((war) => !dueIds.has(war.id));
}

function citiesOwnedBy(world, factionId) {
  const ids = [];
  const faction = int(factionId, 0);
  for (let id = CITY_MIN; id <= CITY_MAX; id += 1) {
    if (ownerId(world, id) === faction) ids.push(id);
  }
  return ids;
}

function startWar(state, world, rng, dayIndex) {
  if (world.wars.length >= MAX_WARS) return;
  if (rng.next() >= WAR_START_CHANCE) return;
  const busyTargets = new Set(world.wars.map((war) => int(war.targetCityId, 0)));
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const attacker = rng.pick(FACTIONS);
    if (!attacker) return;
    const owned = citiesOwnedBy(world, attacker.id);
    if (!owned.length) continue;
    const fromCityId = owned[rng.nextInt(0, owned.length - 1)];
    const options = neighborIds(fromCityId).filter((id) => {
      const target = findCity(id);
      return target && !target.isStarterVillage && ownerId(world, id) !== attacker.id && !busyTargets.has(id);
    });
    if (!options.length) continue;
    const targetCityId = options[rng.nextInt(0, options.length - 1)];
    const defenderId = ownerId(world, targetCityId);
    if (!defenderId || defenderId === attacker.id) continue;
    const used = new Set(world.wars.map((war) => int(war.id, 0)));
    const id = allocId(world, 'nextWarId', used);
    const strength = rng.nextInt(28, 76);
    const resolveDay = dayIndex + rng.nextInt(8, 16);
    world.wars.push({
      id,
      attackerId: attacker.id,
      defenderId,
      fromCityId,
      targetCityId,
      startDay: dayIndex,
      resolveDay,
      strength
    });
    pushRumor(world, {
      dayIndex,
      cityId: targetCityId,
      kind: 'war',
      titleVi: `Khói lửa áp sát ${cityName(targetCityId)}`,
      bodyVi: `${attacker.nameVi} kéo quân từ ${cityName(fromCityId)} đánh ${cityName(targetCityId)}. Lương, thuốc và thiết giáp bắt đầu khan.`,
      impactHint: 'Giá quân nhu có thể tăng cho đến khi trận tan.',
      expiresDay: resolveDay
    });
    return;
  }
}

function retargetRival(rival, rng, avoidId) {
  const here = int(rival.cityId, 1);
  const options = neighborIds(here).filter((id) => id !== int(avoidId, 0) && id !== here);
  const pool = options.length ? options : neighborIds(here).filter((id) => id !== here);
  if (!pool.length) {
    rival.progress = 0;
    return;
  }
  rival.targetCityId = pool[rng.nextInt(0, pool.length - 1)];
  rival.progress = 0;
}

function moveRivals(state, world, rng, dayIndex) {
  const rivals = [...world.rivals].sort((a, b) => int(a.id, 0) - int(b.id, 0));
  for (const rival of rivals) {
    if (!isCityId(rival.cityId)) rival.cityId = playerCityId(state);
    if (!isCityId(rival.targetCityId) || int(rival.targetCityId, 0) === int(rival.cityId, 0)) {
      retargetRival(rival, rng, 0);
    }
    let milli = Math.round(Number(rival.progress) * 1000);
    if (!Number.isFinite(milli)) milli = 0;
    milli += RIVAL_STEP_MILLI;
    let hops = 0;
    while (milli >= 1000 && hops < 3) {
      milli -= 1000;
      hops += 1;
      const arrivedId = int(rival.targetCityId, rival.cityId);
      const leftId = int(rival.cityId, arrivedId);
      rival.cityId = isCityId(arrivedId) ? arrivedId : leftId;
      rival.cash = clampInt(int(rival.cash, 0) + rng.nextInt(80, 280), 0, RIVAL_CASH_MAX);
      rival.fame = clampInt(int(rival.fame, 0) + rng.nextInt(5, 15), 0, RIVAL_FAME_MAX);
      retargetRival(rival, rng, leftId);
      if (rng.next() < 0.22 && isCityId(rival.cityId)) {
        const swing = rng.next() < 0.5 ? -1 : 1;
        const delta = swing * rng.nextInt(24, 70);
        setMarketShock(
          state,
          rival.cityId,
          delta,
          `${rival.guildVi || rival.nameVi} đổ hàng tại ${cityName(rival.cityId)}, giá chợ chao nhẹ.`,
          dayIndex + rng.nextInt(5, 10)
        );
      }
      if (!isNeighbor(rival.cityId, rival.targetCityId)) break;
    }
    rival.progress = clampInt(milli, 0, 999) / 1000;
    rival.cash = clampInt(rival.cash, 0, RIVAL_CASH_MAX);
    rival.fame = clampInt(rival.fame, 0, RIVAL_FAME_MAX);
  }
}

function affinityOf(state, npcId) {
  const book = state.social?.affinity;
  if (!book || typeof book !== 'object') return 0;
  return int(book[npcId] ?? book[String(npcId)], 0);
}

function roamHeroes(state, world, rng, dayIndex) {
  for (const npc of HERO_NPCS) {
    const home = isCityId(npc.cityId) ? npc.cityId : 1;
    const current = isCityId(world.npcLocations[npc.id]) ? int(world.npcLocations[npc.id], home) : home;
    const neighbors = neighborIds(current);
    if (neighbors.length && rng.next() < 0.42) {
      const next = neighbors[(npc.id + dayIndex + rng.nextInt(0, neighbors.length - 1)) % neighbors.length];
      world.npcLocations[npc.id] = next === current ? neighbors[0] : next;
    } else {
      world.npcLocations[npc.id] = current;
    }
    if (affinityOf(state, npc.id) < 35) continue;
    if (world.letters.length >= MAX_LETTERS) continue;
    if ((dayIndex + npc.id * 3) % 18 !== 0) continue;
    const recent = world.letters.some((letter) => int(letter.senderNpcId, 0) === npc.id && dayIndex - int(letter.dayIndex, 0) < 18);
    if (recent) continue;
    const stay = int(world.npcLocations[npc.id], home);
    const giftCash = rng.nextInt(LETTER_GIFT_MIN, LETTER_GIFT_MAX);
    const used = new Set(world.letters.map((letter) => int(letter.id, 0)));
    world.letters.push({
      id: allocId(world, 'nextLetterId', used),
      dayIndex,
      senderNpcId: npc.id,
      senderNameVi: npc.nameVi,
      subjectVi: `Thư từ ${cityName(stay)}`,
      bodyVi: `${npc.nameVi} viết giữa khói loạn: giao tình đã đủ dày nên ta gửi ${giftCash} linh thạch làm lộ phí. Giữ lòng sáng, đừng để sát khí nuốt mất thương căn.`,
      giftCash,
      claimed: false,
      read: false
    });
  }
  if (world.letters.length > MAX_LETTERS) world.letters.splice(0, world.letters.length - MAX_LETTERS);
}

function freshRumor(state, world, rng, dayIndex) {
  if (world.rumors.length >= MAX_RUMORS) return;
  const roll = rng.next();
  let kind = roll < 0.34 ? 'war' : roll < 0.67 ? 'price' : 'mystic';
  if (kind === 'war' && world.wars.length === 0) kind = 'price';
  const expiresDay = dayIndex + rng.nextInt(7, 14);
  if (kind === 'war') {
    const war = world.wars[rng.nextInt(0, world.wars.length - 1)];
    pushRumor(world, {
      dayIndex,
      cityId: war.targetCityId,
      kind,
      titleVi: `Quân kỳ hướng ${cityName(war.targetCityId)}`,
      bodyVi: `${factionName(war.attackerId)} còn đóng quân trên đường tới ${cityName(war.targetCityId)}. Ai chở lương qua đó nên tính thêm máu.`,
      impactHint: 'Đường gần mặt trận tăng nguy, giá quân nhu cứng.',
      expiresDay
    });
    return;
  }
  if (kind === 'mystic') {
    const realms = realmsNear(playerCityId(state));
    const realm = realms[rng.nextInt(0, realms.length - 1)];
    const cityId = isCityId(realm.anchorCitadelId) ? realm.anchorCitadelId : 1;
    pushRumor(world, {
      dayIndex,
      cityId,
      kind,
      titleVi: `${realm.nameVi} lộ quang`,
      bodyVi: `${realm.loreVi} Khách hành hương đang tụ về ${cityName(cityId)}.`,
      impactHint: 'Dị tượng, không phải sóng giá thường.',
      expiresDay
    });
    return;
  }
  const nearby = citiesNear(playerCityId(state));
  const city = nearby[rng.nextInt(0, nearby.length - 1)];
  pushRumor(world, {
    dayIndex,
    cityId: city.id,
    kind: 'price',
    titleVi: `Cơ hội giá tại ${city.nameVi}`,
    bodyVi: `${city.primarySpecialtyVi} ở ${city.nameVi} đang lệch nhịp vì linh chu đổi đường bay. Ai tới sớm còn kịp mua rẻ bán đắt.`,
    impactHint: 'Xem chợ trước khi phiên tan.',
    expiresDay
  });
}

function resolveKarma(state, world, dayIndex) {
  const due = world.karma.seeds.filter((seed) => int(seed.resolveDay, dayIndex + 1) <= dayIndex);
  if (!due.length) return;
  const dueIds = new Set(due.map((seed) => seed.id));
  world.karma.seeds = world.karma.seeds.filter((seed) => !dueIds.has(seed.id));
  for (const seed of due) {
    const cash = clampInt(seed.rewardCash, -160, 160);
    const fameSwing = clampInt(seed.virtueDelta, -6, 8);
    if (cash > 0) {
      payLiquid(state, cash, 'KARMA.ECHO', `Quả báo hoàn trả: ${seed.reasonVi || 'nhân quả'}`, 'society');
    } else if (cash < 0) {
      const liquid = Math.max(0, int(state.ledger?.liquid, 0));
      const fine = Math.min(liquid, -cash);
      if (fine > 0) chargeLiquid(state, fine, 'KARMA.ECHO', `Quả báo đòi nợ: ${seed.reasonVi || 'ác nghiệp'}`, 'society');
    }
    if (state.player) state.player.fame = clampInt(int(state.player.fame, 0) + fameSwing, 0, 20000);
    const where = playerCityId(state);
    pushChronicle(state, {
      dayIndex,
      dateShort: dateShort(dayIndex),
      title: seed.kind === 'sin' ? 'Ác nghiệp gõ cửa' : 'Thiện căn hồi hưởng',
      narrative: `${seed.reasonVi || 'Việc cũ chưa khép.'} ${cash > 0 ? `Túi thêm ${cash} linh thạch.` : cash < 0 ? 'Linh thạch khuyết một góc.' : 'Danh tiếng khẽ đổi.'}`,
      cityId: where,
      nameVi: cityName(where)
    });
  }
}

function scrubWorld(world) {
  world.karma.virtue = clampInt(world.karma.virtue, 0, 100000);
  world.karma.sin = clampInt(world.karma.sin, 0, 100000);
  for (const faction of FACTIONS) statsOf(world, faction.id);
  for (const rival of world.rivals) {
    rival.cash = clampInt(rival.cash, 0, RIVAL_CASH_MAX);
    rival.fame = clampInt(rival.fame, 0, RIVAL_FAME_MAX);
    const milli = Math.round(Number(rival.progress) * 1000);
    rival.progress = clampInt(Number.isFinite(milli) ? milli : 0, 0, 999) / 1000;
  }
}

const NPC_REALM_NAMES = ['Phàm Nhân', 'Luyện Khí', 'Trúc Cơ', 'Kim Đan', 'Nguyên Anh', 'Hóa Thần'];
const GOAL_LABELS = {
  cultivate: 'Đang bế quan tu luyện',
  gather: 'Đang tìm linh dược/khoáng',
  trade: 'Đang đi buôn bán',
  hunt: 'Đang lịch luyện trừ yêu',
  breakthrough_prep: 'Sắp độ kiếp (mời hộ pháp)',
  war: 'Đang hành quân trợ chiến',
  auction: 'Đang dự Đấu Giá Hội'
};
const PATH_GUILD_MAP = {
  alchemy: 'alchemist_guild',
  forging: 'forger_guild',
  talisman: 'forger_guild',
  beast: 'gatherer_guild',
  formation: 'formation_guild',
  merchant: 'formation_guild',
  sword: 'forger_guild',
  body: 'forger_guild'
};

function parseNpcRealmTier(realmNameVi) {
  const txt = String(realmNameVi || '');
  if (txt.includes('Hóa Thần')) return 5;
  if (txt.includes('Nguyên Anh')) return 4;
  if (txt.includes('Kim Đan')) return 3;
  if (txt.includes('Trúc Cơ')) return 2;
  if (txt.includes('Luyện Khí')) return 1;
  return 1;
}

function inferNpcDaoPath(npc) {
  const s = npc.stats || {};
  if ((s.int ?? 0) >= 92) return 'formation';
  if ((s.war ?? 0) >= 92) return 'sword';
  if ((s.com ?? 0) >= 88) return 'merchant';
  if ((s.pol ?? 0) >= 85) return 'alchemy';
  if ((s.ldr ?? 0) >= 88) return 'body';
  return DAO_PATHS[npc.id % DAO_PATHS.length].code;
}

export function ensureNpcStates(world) {
  if (!world.npcStates || typeof world.npcStates !== 'object') world.npcStates = {};
  if (!Array.isArray(world.nemesisIds)) world.nemesisIds = [];
  for (const npc of HERO_NPCS) {
    let st = world.npcStates[npc.id] ?? world.npcStates[String(npc.id)];
    if (!st || typeof st !== 'object') {
      const realmTier = parseNpcRealmTier(npc.realmNameVi);
      const daoPath = inferNpcDaoPath(npc);
      st = {
        realmTier,
        subStage: npc.id % 3,
        exp: (npc.id * 17) % 60,
        daoPath,
        guildCode: PATH_GUILD_MAP[daoPath] || 'forger_guild',
        guildRank: Math.min(5, Math.max(1, realmTier)),
        goal: 'cultivate',
        goalTargetId: npc.cityId || 1,
        grudge: 0,
        powerBonus: 0,
        escortExpiresDay: 0,
        memories: []
      };
      world.npcStates[npc.id] = st;
    } else if (!Array.isArray(st.memories)) {
      st.memories = [];
    }
  }
  world.nemesisIds = HERO_NPCS
    .filter((npc) => int((world.npcStates[npc.id] ?? world.npcStates[String(npc.id)])?.grudge, 0) >= 50)
    .map((npc) => npc.id);
  return world.npcStates;
}

export function getNpcDynamicState(state, npcId) {
  const world = ensureCollections(state);
  ensureNpcStates(world);
  const npc = findHero(npcId);
  if (!npc) return null;
  const st = world.npcStates[npc.id] ?? world.npcStates[String(npc.id)];
  const dayNow = currentDay(state);
  const locId = isCityId(world.npcLocations?.[npc.id]) ? int(world.npcLocations[npc.id], npc.cityId) : (npc.cityId || 1);
  const subName = SUB_STAGE_NAMES[Math.max(0, Math.min(3, st.subStage || 0))] ?? 'Sơ Kỳ';
  const baseRealm = NPC_REALM_NAMES[Math.max(0, Math.min(5, st.realmTier || 1))] ?? 'Luyện Khí';
  const grudge = clampInt(st.grudge, 0, 100);
  return {
    npcId: npc.id,
    realmTier: clampInt(st.realmTier, 0, 5),
    subStage: clampInt(st.subStage, 0, 3),
    realmNameVi: `${baseRealm} · ${subName}`,
    exp: int(st.exp, 0),
    daoPath: st.daoPath,
    guildCode: st.guildCode,
    guildRank: clampInt(st.guildRank, 1, 6),
    goal: st.goal || 'cultivate',
    goalLabelVi: GOAL_LABELS[st.goal] || 'Tự do du hành',
    goalTargetId: isCityId(st.goalTargetId) ? st.goalTargetId : locId,
    grudge,
    isNemesis: grudge >= 50,
    powerBonus: int(st.powerBonus, 0),
    escortPending: int(st.escortExpiresDay, 0) >= dayNow,
    escortExpiresDay: int(st.escortExpiresDay, 0),
    locationCityId: locId,
    memories: Array.isArray(st.memories) ? st.memories.slice(-5) : []
  };
}

export function adjustNpcGrudge(state, npcId, delta, reasonVi = '') {
  const world = ensureCollections(state);
  ensureNpcStates(world);
  const npc = findHero(npcId);
  if (!npc) return 0;
  const st = world.npcStates[npc.id] ?? world.npcStates[String(npc.id)];
  const before = int(st.grudge, 0);
  const after = clampInt(before + int(delta, 0), 0, 100);
  st.grudge = after;
  world.nemesisIds = HERO_NPCS
    .filter((h) => int((world.npcStates[h.id] ?? world.npcStates[String(h.id)])?.grudge, 0) >= 50)
    .map((h) => h.id);
  if (before < 50 && after >= 50) {
    pushChronicle(state, {
      dayIndex: currentDay(state),
      dateShort: dateShort(currentDay(state)),
      title: `Kết Tử Địch: ${npc.nameVi}`,
      narrative: `${npc.nameVi} ghi hận sâu nặng (${after}/100)${reasonVi ? `: ${reasonVi}` : ''}. Đề phòng bị phục kích trên linh lộ!`,
      cityId: int(world.npcLocations?.[npc.id], npc.cityId || 1),
      nameVi: cityName(int(world.npcLocations?.[npc.id], npc.cityId || 1))
    });
  }
  return after;
}

function stepTowardCity(fromId, targetId) {
  if (!isCityId(fromId) || !isCityId(targetId) || fromId === targetId) return fromId;
  const neighbors = neighborIds(fromId);
  if (!neighbors.length) return fromId;
  if (neighbors.includes(targetId)) return targetId;
  const target = findCity(targetId);
  if (!target) return fromId;
  let best = neighbors[0];
  let bestDist = Infinity;
  for (const nId of neighbors) {
    const nCity = findCity(nId);
    if (!nCity) continue;
    const dist = Math.hypot(nCity.x - target.x, nCity.y - target.y);
    if (dist < bestDist) { bestDist = dist; best = nId; }
  }
  return best;
}

function simulateNpcs(state, world, rng, dayIndex) {
  ensureNpcStates(world);
  const favorBook = state.social?.favors || {};
  for (const npc of HERO_NPCS) {
    if ((dayIndex + npc.id) % 5 !== 0) continue;
    const st = world.npcStates[npc.id] ?? world.npcStates[String(npc.id)];
    const home = isCityId(npc.cityId) ? npc.cityId : 1;
    const roamable = citiesNear(home);
    const current = isCityId(world.npcLocations[npc.id]) ? int(world.npcLocations[npc.id], home) : home;

    // 1. Goal deduction based on world events & Dao path
    const factionWar = world.wars.find((w) => int(w.attackerId, 0) === npc.factionId || int(w.defenderId, 0) === npc.factionId);
    if (world.auction?.active && ['merchant', 'alchemy', 'forging', 'sword'].includes(st.daoPath) && rng.next() < 0.45) {
      st.goal = 'auction';
      st.goalTargetId = world.auction.cityId;
    } else if (factionWar) {
      st.goal = 'war';
      st.goalTargetId = factionWar.targetCityId;
    } else if (st.exp >= 90 && st.realmTier < 5) {
      st.goal = 'breakthrough_prep';
      st.goalTargetId = current;
    } else if (st.daoPath === 'alchemy' || st.daoPath === 'beast') {
      st.goal = 'gather';
      st.goalTargetId = roamable[(npc.id * 7 + Math.floor(dayIndex / 15)) % roamable.length].id;
    } else if (st.daoPath === 'merchant') {
      st.goal = 'trade';
      st.goalTargetId = roamable[(npc.id * 11 + Math.floor(dayIndex / 10)) % roamable.length].id;
    } else if (st.daoPath === 'sword' || st.daoPath === 'body') {
      st.goal = 'hunt';
      st.goalTargetId = roamable[(npc.id * 5 + Math.floor(dayIndex / 12)) % roamable.length].id;
    } else {
      st.goal = 'cultivate';
      st.goalTargetId = home;
    }

    // 2. Steer movement toward goal target
    if (st.goalTargetId && st.goalTargetId !== current) {
      world.npcLocations[npc.id] = stepTowardCity(current, st.goalTargetId);
    }

    // 3. Autonomous cultivation & breakthrough progression
    const expGain = rng.nextInt(10, 22);
    st.exp = int(st.exp, 0) + expGain;
    st.powerBonus = clampInt(int(st.powerBonus, 0) + (st.goal === 'hunt' ? 1 : 0), 0, 120);
    if (st.exp >= 100) {
      st.exp -= 100;
      st.subStage = int(st.subStage, 0) + 1;
      if (st.subStage > 3) {
        if (st.realmTier < 5) {
          const aff = affinityOf(state, npc.id);
          const favor = int(favorBook[npc.id] ?? favorBook[String(npc.id)], 0);
          if ((aff >= 15 || favor >= 10) && int(st.escortExpiresDay, 0) < dayIndex && world.letters.length < MAX_LETTERS) {
            st.goal = 'breakthrough_prep';
            st.subStage = 3;
            st.exp = 95;
            st.escortExpiresDay = dayIndex + 12;
            const used = new Set(world.letters.map((l) => int(l.id, 0)));
            const stay = int(world.npcLocations[npc.id], home);
            const nextName = NPC_REALM_NAMES[Math.min(5, st.realmTier + 1)];
            world.letters.push({
              id: allocId(world, 'nextLetterId', used),
              dayIndex,
              senderNpcId: npc.id,
              senderNameVi: npc.nameVi,
              kind: 'escort_request',
              cityId: stay,
              subjectVi: `Mời hộ pháp độ kiếp ${nextName}`,
              bodyVi: `${npc.nameVi} chuẩn bị độ kiếp ${nextName} tại ${cityName(stay)}. Kính mời đạo hữu hộ pháp trong 12 ngày để kết +35 Ân Tình!`,
              giftCash: 0,
              claimed: true,
              read: false
            });
          } else if (rng.next() < 0.55) {
            st.realmTier = Math.min(5, st.realmTier + 1);
            st.subStage = 0;
            st.powerBonus = clampInt(int(st.powerBonus, 0) + 12, 0, 120);
            if (st.guildRank < 6 && st.realmTier >= st.guildRank) st.guildRank += 1;
            const stay = int(world.npcLocations[npc.id], home);
            pushChronicle(state, {
              dayIndex,
              dateShort: dateShort(dayIndex),
              title: `${npc.nameVi} độ kiếp thành công`,
              narrative: `${npc.nameVi} tự lực phá cảnh lên ${NPC_REALM_NAMES[st.realmTier]} tại ${cityName(stay)}.`,
              cityId: stay,
              nameVi: cityName(stay)
            });
            if (!Array.isArray(world.worldFeed)) world.worldFeed = [];
            const fid = Math.max(1, int(world.nextFeedId, 1));
            world.nextFeedId = fid + 1;
            world.worldFeed.push({
              id: fid,
              dayIndex,
              dateShort: dateShort(dayIndex),
              kind: 'breakthrough',
              cityId: stay,
              npcId: npc.id,
              titleVi: `${npc.nameVi} phá cảnh`,
              bodyVi: `Đột phá lên ${NPC_REALM_NAMES[st.realmTier]} tại ${cityName(stay)}.`,
              tone: 'epic'
            });
            if (world.worldFeed.length > 24) world.worldFeed.splice(0, world.worldFeed.length - 24);
          } else {
            st.subStage = 3;
            st.exp = 40;
          }
        } else {
          st.subStage = 3;
          st.exp = 99;
        }
      }
    }

    // 4. Slow grudge decay below nemesis threshold
    if (dayIndex % 20 === 0 && st.grudge > 0 && st.grudge < 50) {
      st.grudge = Math.max(0, st.grudge - 1);
    }
  }
  world.nemesisIds = HERO_NPCS
    .filter((npc) => int((world.npcStates[npc.id] ?? world.npcStates[String(npc.id)])?.grudge, 0) >= 50)
    .map((npc) => npc.id);
}

function tickGrandCalamity(state, world, rng, dayIndex) {
  if (world.grandCalamity && !world.grandCalamity.resolved) {
    if (dayIndex > int(world.grandCalamity.endDay, dayIndex)) {
      const cal = world.grandCalamity;
      const city = findCity(cal.cityId);
      const owner = ownerId(world, cal.cityId);
      const stats = statsOf(world, owner);
      stats.morale = clampInt(stats.morale - 15, MORALE_MIN, MORALE_MAX);
      setMarketShock(state, cal.cityId, 160, `Hậu quả ${cal.titleVi}: vật tư khan hiếm.`, dayIndex + 10);
      pushChronicle(state, {
        dayIndex,
        dateShort: dateShort(dayIndex),
        title: `${cal.titleVi} tàn phá`,
        narrative: `Cơn đại kiếp tại ${city?.nameVi ?? ''} qua đi nhưng để lại tổn thất lớn.`,
        cityId: cal.cityId,
        nameVi: city?.nameVi ?? ''
      });
      world.grandCalamity = null;
      world.nextCalamityDay = dayIndex + 65;
    }
    return;
  }
  if (dayIndex >= int(world.nextCalamityDay, dayIndex + 60)) {
    const isBeast = rng.next() < 0.5;
    const pool = citiesNear(playerCityId(state)).filter((c) => c.id >= 21);
    const targetCity = pool.length ? pool[rng.nextInt(0, pool.length - 1)] : CITIES[0];
    world.grandCalamity = {
      id: Math.max(1, int(world.nextCalamityId, 1)),
      kind: isBeast ? 'beast_tide' : 'demon_incursion',
      titleVi: isBeast ? `Thú Triều quanh ${targetCity.nameVi}` : `Ma Môn Xâm Lăng ${targetCity.nameVi}`,
      cityId: targetCity.id,
      startDay: dayIndex,
      endDay: dayIndex + 25,
      severity: isBeast ? 2 : 3,
      playerContribution: 0,
      resolved: false
    };
    world.nextCalamityId = Math.max(1, int(world.nextCalamityId, 1)) + 1;
    pushChronicle(state, {
      dayIndex,
      dateShort: dateShort(dayIndex),
      title: `Đại Kiếp: ${world.grandCalamity.titleVi}`,
      narrative: `Toàn cõi chấn động! Hãy ra tay trừ yêu, tiếp tế hoặc lập trận hộ thành tại mục Chiến Sự.`,
      cityId: targetCity.id,
      nameVi: targetCity.nameVi
    });
  }
}

export function helpNpcBreakthrough(state, npcIdRaw) {
  const world = ensureCollections(state);
  ensureNpcStates(world);
  ensureGuildAndFavorState(state);
  const npc = findHero(int(npcIdRaw, 0));
  if (!npc) throw new SimError('npc.not_found', 'Không tìm thấy danh sĩ này.');
  const st = world.npcStates[npc.id] ?? world.npcStates[String(npc.id)];
  const dayNow = currentDay(state);
  if (int(st.escortExpiresDay, 0) < dayNow) {
    throw new SimError('npc.no_escort_request', `${npc.nameVi} hiện không có lời mời hộ pháp độ kiếp.`);
  }
  if ((state.player?.stamina ?? 0) < 15) {
    throw new SimError('npc.stamina', 'Cần tối thiểu 15 thể lực để hộ pháp độ kiếp.');
  }
  state.player.stamina = Math.max(0, (state.player.stamina || 0) - 15);
  state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, 8));
  st.realmTier = Math.min(5, int(st.realmTier, 1) + 1);
  st.subStage = 0;
  st.exp = 0;
  st.escortExpiresDay = 0;
  st.goal = 'cultivate';
  st.powerBonus = clampInt(int(st.powerBonus, 0) + 18, 0, 120);

  state.social.favors[npc.id] = clampInt(int(state.social.favors[npc.id] ?? state.social.favors[String(npc.id)], 0) + 35, 0, 100);
  state.social.affinity[npc.id] = clampInt(int(state.social.affinity[npc.id] ?? state.social.affinity[String(npc.id)], 0) + 20, 0, 100);
  state.player.fame = clampInt(int(state.player.fame, 0) + 30, 0, 99999);
  const cityId = playerCityId(state);
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  state.bag[cityId][25] = (state.bag[cityId][25] ?? 0) + 1;

  const realmLabel = NPC_REALM_NAMES[st.realmTier];
  pushChronicle(state, {
    dayIndex: dayNow,
    dateShort: dateShort(dayNow),
    title: `Hộ pháp ${npc.nameVi}`,
    narrative: `Giúp ${npc.nameVi} vượt kiếp lên ${realmLabel}. Nhận +35 Ân Tình, +20 Hảo Cảm, +30 Danh Vọng & 1 Thanh Tâm Đan!`,
    cityId,
    nameVi: cityName(cityId)
  });
  return {
    message: `Hộ pháp thành công! ${npc.nameVi} đột phá lên ${realmLabel}. Nhận +35 Ân Tình, +20 Hảo Cảm, +30 Danh & 1 Thanh Tâm Đan!`,
    daysAdvanced: 1
  };
}

export function supportGrandCalamity(state, modeRaw) {
  const world = ensureCollections(state);
  const cal = world.grandCalamity;
  if (!cal || cal.resolved) throw new SimError('calamity.none', 'Hiện không có Đại Kiếp nào đang đe dọa Cửu Châu.');
  const mode = String(modeRaw || 'fight').trim();
  let contrib = 0;
  let note = '';
  if (mode === 'fight') {
    if ((state.player?.stamina ?? 0) < 18) throw new SimError('calamity.stamina', 'Cần 18 thể lực để xung trận trừ kiếp.');
    state.player.stamina = Math.max(0, (state.player.stamina || 0) - 18);
    state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, 12));
    contrib = 35;
    note = 'Trực tiếp trảm yêu tuyến đầu';
  } else if (mode === 'supply') {
    chargeLiquid(state, 180, 'CALAMITY.SUPPLY', `Tiếp tế chống ${cal.titleVi}`, 'world');
    contrib = 30;
    note = 'Tiếp tế 180 linh thạch quân nhu';
  } else if (mode === 'ward') {
    const c = state.cultivation || {};
    if ((c.spiritQi || 0) < 20) throw new SimError('calamity.qi', 'Cần 20 linh khí để gia cố đại trận hộ thành.');
    c.spiritQi -= 20;
    contrib = 35;
    note = 'Dẫn 20 linh khí gia cố hộ trận';
  } else {
    throw new SimError('calamity.mode', 'Chỉ chọn fight, supply hoặc ward.');
  }

  cal.playerContribution = clampInt(int(cal.playerContribution, 0) + contrib, 0, 100);
  state.player.fame = clampInt(int(state.player.fame, 0) + 18, 0, 99999);
  if (state.court) state.court.merit = int(state.court.merit, 0) + 20;
  awardGuildXp(state, mode === 'ward' ? 'formation_guild' : mode === 'supply' ? 'alchemist_guild' : 'forger_guild', 25);
  recordKarmaAction(state, { virtueDelta: 10, delayDays: 6, reasonVi: `${note} trước ${cal.titleVi}` });

  if (cal.playerContribution >= 100) {
    cal.resolved = true;
    payLiquid(state, 500, 'CALAMITY.REWARD', `Đại thưởng đẩy lùi ${cal.titleVi}`, 'world');
    state.player.fame = clampInt(int(state.player.fame, 0) + 80, 0, 99999);
    world.nextCalamityDay = currentDay(state) + 75;
    pushChronicle(state, {
      dayIndex: currentDay(state),
      dateShort: dateShort(currentDay(state)),
      title: `Đẩy lùi ${cal.titleVi}!`,
      narrative: `Bạn lập công đầu dẹp yên đại kiếp! Nhận thưởng 500 linh thạch & +80 Danh Vọng!`,
      cityId: cal.cityId,
      nameVi: cityName(cal.cityId)
    });
    return {
      message: `${note}! Đẩy lùi hoàn toàn ${cal.titleVi}! Nhận thưởng 500 linh thạch, +80 Danh vọng & +20 Công đức!`,
      daysAdvanced: 1
    };
  }
  return {
    message: `${note}! Tiến độ đẩy lùi ${cal.titleVi}: ${cal.playerContribution}/100 (+18 Danh, +20 Công đức, +10 Thiện duyên).`,
    daysAdvanced: 1
  };
}

function stepDay(state, world, rng, dayIndex) {
  expireStale(state, world, dayIndex);
  resolveWars(state, world, rng, dayIndex);
  moveRivals(state, world, rng, dayIndex);
  roamHeroes(state, world, rng, dayIndex);
  simulateNpcs(state, world, rng, dayIndex);
  tickGrandCalamity(state, world, rng, dayIndex);
  if (world.rumors.length < MAX_RUMORS && rng.next() < 0.34) freshRumor(state, world, rng, dayIndex);
  resolveKarma(state, world, dayIndex);
  scrubWorld(world);
  world.lastSimDay = dayIndex;
}

export function getCityOwnerFaction(state, cityId) {
  const world = ensureCollections(state);
  return findFaction(ownerId(world, cityId));
}

export function getActiveRouteHazard(state, fromId, toId) {
  const world = ensureCollections(state);
  const left = int(fromId, 0);
  const right = int(toId, 0);
  let strongest = null;
  for (const war of world.wars) {
    const target = int(war.targetCityId, 0);
    const origin = int(war.fromCityId, 0);
    const targetsEnd = target === left || target === right;
    const marchesEdge = (origin === left && target === right) || (origin === right && target === left);
    if (!targetsEnd && !marchesEdge) continue;
    if (!strongest || int(war.strength, 0) > int(strongest.strength, 0)) strongest = war;
  }
  if (!strongest) return { dangerDelta: 0, blockedReasonVi: '' };
  const strength = int(strongest.strength, 0);
  const dangerDelta = strength >= 50 ? 2 : 1;
  const place = cityName(strongest.targetCityId);
  if (strength >= BLOCK_STRENGTH) {
    return {
      dangerDelta: 2,
      blockedReasonVi: `Phong tỏa: đại quân khóa lối quanh ${place}. Đoàn xe không vượt được cho đến khi thế trận hạ xuống.`
    };
  }
  return {
    dangerDelta,
    blockedReasonVi: `Cảnh báo: chiến sự đang ép về ${place}, sát khí trên đường tăng thêm.`
  };
}

export function recordKarmaAction(state, action = {}) {
  const world = ensureCollections(state);
  const source = action && typeof action === 'object' ? action : {};
  const virtueDelta = int(source.virtueDelta, 0);
  const sinDelta = int(source.sinDelta, 0);
  const delayDays = source.delayDays == null ? 10 : Math.max(0, int(source.delayDays, 10));
  const reasonVi = String(source.reasonVi ?? '').slice(0, 180);
  world.karma.virtue = clampInt(int(world.karma.virtue, 0) + virtueDelta, 0, 100000);
  world.karma.sin = clampInt(int(world.karma.sin, 0) + sinDelta, 0, 100000);
  const dayIndex = currentDay(state);
  const rewardCash = clampInt(virtueDelta * 12 - sinDelta * 8, -160, 160);
  world.karma.seeds.push({
    id: `karma-${dayIndex}-${world.karma.seeds.length + 1}-${virtueDelta}-${sinDelta}`,
    resolveDay: dayIndex + delayDays,
    kind: sinDelta > virtueDelta || virtueDelta < 0 ? 'sin' : 'virtue',
    reasonVi,
    rewardCash,
    virtueDelta: clampInt(virtueDelta - sinDelta, -6, 8)
  });
  return world.karma;
}

function clampProgress(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0.35;
  if (number < 0) return 0;
  if (number > 1) return 1;
  return number;
}

function pushTraveller(list, entry) {
  if (list.length >= MAX_TRAVELLERS) return;
  const idStr = entry?.id == null ? '' : String(entry.id).trim();
  if (!idStr || idStr.includes('undefined') || idStr.includes('NaN')) return;
  const fromId = int(entry.fromId, 0);
  const toId = int(entry.toId, 0);
  if (!isCityId(fromId) || !isCityId(toId) || fromId === toId) return;
  list.push({
    id: idStr,
    kind: entry.kind,
    labelVi: String(entry.labelVi || 'Lữ khách'),
    fromId,
    toId,
    progress: clampProgress(entry.progress),
    color: String(entry.color || '#9a8f80')
  });
}

export function buildMapTravellers(state) {
  const world = ensureCollections(state);
  const dayIndex = currentDay(state);
  const travellers = [];
  for (const war of world.wars) {
    const warId = int(war?.id, 0);
    if (warId <= 0) continue;
    const span = Math.max(1, int(war.resolveDay, dayIndex) - int(war.startDay, dayIndex));
    const gone = dayIndex - int(war.startDay, dayIndex);
    pushTraveller(travellers, {
      id: `army:${warId}`,
      kind: 'army',
      labelVi: `${factionName(war.attackerId)} tiến đánh ${cityName(war.targetCityId)}`,
      fromId: war.fromCityId,
      toId: war.targetCityId,
      progress: gone / span,
      color: findFaction(war.attackerId)?.color || '#9a8f80'
    });
  }
  for (const rival of world.rivals) {
    const rivalId = int(rival?.id, 0);
    if (rivalId <= 0) continue;
    pushTraveller(travellers, {
      id: `rival:${rivalId}`,
      kind: 'rival',
      labelVi: `${rival.nameVi || 'Thương hội'} · ${rival.guildVi || 'linh lộ'}`,
      fromId: rival.cityId,
      toId: rival.targetCityId,
      progress: rival.progress,
      color: '#c99a2e'
    });
  }
  const caravans = Array.isArray(state.caravans) ? state.caravans : [];
  for (const caravan of caravans) {
    const status = String(caravan?.status ?? 'enroute');
    if (status !== 'enroute' && status !== 'active') continue;
    const cid = int(caravan?.id, travellers.length + 1);
    const depart = int(caravan.departDayIndex, dayIndex);
    const arrive = int(caravan.arriveDayIndex, depart + 1);
    const span = Math.max(1, arrive - depart);
    pushTraveller(travellers, {
      id: `caravan:${cid}`,
      kind: 'caravan',
      labelVi: `Linh chu ${cid}`.trim(),
      fromId: caravan.fromCityId,
      toId: caravan.toCityId,
      progress: (dayIndex - depart) / span,
      color: '#2f7d57'
    });
  }
  ensureNpcStates(world);
  let nemesisCount = 0;
  for (const nemesisId of (world.nemesisIds || [])) {
    if (nemesisCount >= 2) break;
    const npc = findHero(nemesisId);
    if (!npc) continue;
    const fromId = isCityId(world.npcLocations[npc.id]) ? int(world.npcLocations[npc.id], npc.cityId || 1) : (npc.cityId || 1);
    const toId = playerCityId(state) !== fromId ? stepTowardCity(fromId, playerCityId(state)) : (neighborIds(fromId)[0] || 1);
    pushTraveller(travellers, {
      id: `nemesis:${npc.id}`,
      kind: 'nemesis',
      labelVi: `${npc.nameVi} (Tử Địch)`,
      fromId,
      toId,
      progress: ((dayIndex * 23 + npc.id * 11) % 80 + 10) / 100,
      color: '#b83227'
    });
    nemesisCount += 1;
  }
  let roaming = 0;
  for (const npc of HERO_NPCS) {
    if (roaming >= MAX_ROAMING_HEROES) break;
    if ((world.nemesisIds || []).includes(npc.id)) continue;
    const home = isCityId(npc.cityId) ? npc.cityId : 1;
    const fromId = isCityId(world.npcLocations[npc.id]) ? int(world.npcLocations[npc.id], home) : home;
    const neighbors = neighborIds(fromId);
    const toId = neighbors.length ? neighbors[(npc.id + dayIndex) % neighbors.length] : (fromId === 1 ? 2 : 1);
    pushTraveller(travellers, {
      id: `npc:${npc.id}`,
      kind: 'npc',
      labelVi: npc.nameVi,
      fromId,
      toId,
      progress: ((dayIndex * 17 + npc.id * 13) % 90 + 5) / 100,
      color: '#6f5d78'
    });
    roaming += 1;
  }
  return travellers;
}

export function tickLivingWorld(state, days) {
  const world = ensureCollections(state);
  const requested = clampInt(days, 0, MAX_TICK_DAYS);
  const rng = openRng(state);
  let simulated = 0;
  if (requested > 0) {
    const clockDay = state.clock && state.clock.dayIndex != null ? int(state.clock.dayIndex, world.lastSimDay) : null;
    const origin = int(world.lastSimDay, clockDay ?? 0);
    const catchUp = clockDay != null && clockDay > origin ? clockDay - origin : 0;
    simulated = clampInt(Math.max(requested, catchUp), 1, MAX_TICK_DAYS);
    startWar(state, world, rng, origin);
    for (let step = 1; step <= simulated; step += 1) stepDay(state, world, rng, origin + step);
  }
  state.rngState = rng.getSeed() >>> 0;
  return { daysAdvanced: simulated };
}

function metric(label, value, hint, tone = 'Neutral') {
  return { label, value: String(value), hint: String(hint ?? ''), tone };
}

function command(id, label, kind, cost) {
  return { id, label, kind, requiresQuantity: false, hasPreview: true, cost };
}

function detail(label, value) {
  return { label, value: String(value) };
}

function row(cells, commands = [], extra = {}) {
  return {
    cells: cells.map((cell) => String(cell ?? '')),
    commands,
    title: extra.title ?? String(cells[0] ?? ''),
    details: extra.details ?? [],
    iconHint: extra.iconHint ?? null,
    rarityHint: extra.rarityHint ?? null,
    isMuted: extra.isMuted ?? false,
    focusCityId: extra.focusCityId ?? null,
    focusRealmCode: extra.focusRealmCode ?? null,
    tags: extra.tags ?? [],
    progress: extra.progress ?? null
  };
}

function section(heading, columns, rows, viewMode = 'DefaultTable') {
  return { heading, columns, rows, viewMode };
}

function frontierCityIds(state) {
  return citiesNear(playerCityId(state))
    .filter((city) => city.id >= 21)
    .slice()
    .sort((a, b) => b.dangerLevel - a.dangerLevel || b.priceFactorPermille - a.priceFactorPermille || a.id - b.id)
    .slice(0, 5)
    .map((city) => city.id);
}

function spyOf(world, cityId) {
  const spy = world.spies?.[cityId] ?? world.spies?.[String(cityId)];
  if (!spy || typeof spy !== 'object') return { level: 0, placedDay: 0 };
  return { level: clampInt(spy.level, 0, SPY_MAX_LEVEL), placedDay: int(spy.placedDay, 0) };
}

function spyCityCount(world) {
  let count = 0;
  for (let id = CITY_MIN; id <= CITY_MAX; id += 1) {
    if (spyOf(world, id).level > 0) count += 1;
  }
  return count;
}

export function renderEspionageScreen(state) {
  const world = ensureCollections(state);
  const dayIndex = currentDay(state);
  const here = playerCityId(state);
  const virtue = int(world.karma.virtue, 0);
  const sin = int(world.karma.sin, 0);
  const balance = virtue - sin;
  const rumorRows = world.rumors.slice(-8).reverse().map((rumor) => row(
    [
      RUMOR_KIND_LABEL[rumor.kind] || 'Tin',
      cityName(rumor.cityId),
      rumor.titleVi,
      dateShort(rumor.expiresDay)
    ],
    [],
    {
      title: rumor.titleVi,
      details: [detail('Nội dung', rumor.bodyVi), detail('Gợi ý', rumor.impactHint)],
      focusCityId: isCityId(rumor.cityId) ? int(rumor.cityId, 0) : null
    }
  ));
  const letterRows = world.letters.filter((letter) => !letter.claimed).slice(-4).map((letter) => row(
    ['Thư tín', letter.senderNameVi, letter.subjectVi, `${int(letter.giftCash, 0)} linh thạch`],
    [command(`claim_letter:${letter.id}`, 'Nhận quà thư', 'Primary', `${int(letter.giftCash, 0)} linh thạch`)],
    {
      title: letter.subjectVi,
      details: [detail('Lời', letter.bodyVi), detail('Người gửi', findHero(letter.senderNpcId)?.nameVi || letter.senderNameVi)]
    }
  ));
  rumorRows.push(row(
    ['Tửu lâu', cityName(here), 'Mua một phong cơ mật', `${RUMOR_COST} linh thạch`],
    [command('buy_rumor', 'Mua tin đồn', 'Primary', `${RUMOR_COST} linh thạch`)],
    { title: 'Mua cơ mật', details: [detail('Phí', `${RUMOR_COST} linh thạch mỗi phong`)] }
  ));

  const warRows = world.wars.length
    ? world.wars.map((war) => row(
      [
        `${cityName(war.fromCityId)} → ${cityName(war.targetCityId)}`,
        factionName(war.attackerId),
        factionName(war.defenderId),
        dateShort(war.resolveDay)
      ],
      [command(`aid_war:${war.id}`, 'Tiếp tế mặt trận', 'Primary', `${AID_COST} linh thạch`)],
      {
        title: `Chiến sự ${war.id}`,
        details: [detail('Thế trận', String(int(war.strength, 0))), detail('Ngày nổ', dateShort(war.startDay))],
        focusCityId: isCityId(war.targetCityId) ? int(war.targetCityId, 0) : null
      }
    ))
    : [row(['Bát hoang tạm yên', '—', '—', '—'], [], { title: 'Chưa có chiến sự', isMuted: true })];

  const rivalRows = world.rivals.map((rival) => row(
    [rival.nameVi, rival.guildVi, `${int(rival.cash, 0)} linh thạch`, String(int(rival.fame, 0))],
    [command(`sabotage_rival:${rival.id}`, 'Cắt linh lộ', 'Secondary', `${SABOTAGE_COST} linh thạch`)],
    {
      title: rival.nameVi,
      details: [detail('Đang ở', cityName(rival.cityId)), detail('Hướng', cityName(rival.targetCityId))],
      focusCityId: isCityId(rival.cityId) ? int(rival.cityId, 0) : null
    }
  ));

  const watchIds = [];
  const pushWatch = (id) => {
    const n = int(id, 0);
    if (isCityId(n) && !watchIds.includes(n) && watchIds.length < 16) watchIds.push(n);
  };
  pushWatch(here);
  for (const war of world.wars || []) pushWatch(war.targetCityId);
  for (const rival of world.rivals || []) pushWatch(rival.cityId);
  for (const id of frontierCityIds(state)) pushWatch(id);
  const spyRows = watchIds.map((cityId) => {
    const spy = spyOf(world, cityId);
    const frontier = cityId >= 21;
    const isWar = (world.wars || []).some((w) => int(w.targetCityId, 0) === cityId);
    const tagLabel = isWar ? 'Mặt trận' : frontier ? 'Biên viễn' : cityId === here ? 'Thành hiện tại' : 'Linh lộ';
    return row(
      [
        cityName(cityId),
        spy.level > 0 ? `Cấp ${spy.level}` : 'Chưa cài',
        spy.level > 0 ? dateShort(spy.placedDay) : '—',
        tagLabel
      ],
      spy.level >= SPY_MAX_LEVEL
        ? []
        : [command(`deploy_spy:${cityId}`, 'Cài mật thám', 'Primary', `${SPY_COST} linh thạch`)],
      {
        title: cityName(cityId),
        isMuted: spy.level >= SPY_MAX_LEVEL,
        details: [detail('Cấp tối đa', String(SPY_MAX_LEVEL))],
        focusCityId: cityId
      }
    );
  });

  const alerts = [];
  const hot = world.wars.find((war) => int(war.strength, 0) >= BLOCK_STRENGTH);
  if (hot) alerts.push({ message: `Lối quanh ${cityName(hot.targetCityId)} đang bị phong tỏa.`, level: 'Warning', screenId: 'society.espionage' });
  if (sin > virtue) alerts.push({ message: 'Ác nghiệp đang nặng hơn thiện căn. Quả báo sẽ gõ cửa.', level: 'Warning', screenId: 'society.espionage' });
  if (!alerts.length) alerts.push({ message: `Thiên cơ ngày ${dateShort(dayIndex)} còn đọc được trong tửu lâu.`, level: 'Info', screenId: 'society.espionage' });

  const calamityRows = (world.grandCalamity && !world.grandCalamity.resolved)
    ? [row(
      [
        world.grandCalamity.titleVi,
        cityName(world.grandCalamity.cityId),
        `${world.grandCalamity.playerContribution || 0}/100`,
        dateShort(world.grandCalamity.endDay)
      ],
      [
        command('calamity:support:fight', 'Xung Trận', 'Danger', '18 thể lực'),
        command('calamity:support:supply', 'Tiếp Tế', 'Primary', '180 linh thạch'),
        command('calamity:support:ward', 'Gia Cố Trận', 'Secondary', '20 linh khí')
      ],
      {
        title: world.grandCalamity.titleVi,
        rarityHint: 'legendary',
        details: [detail('Mục tiêu', 'Đạt 100/100 để đẩy lùi đại kiếp, nhận 500 linh thạch & +80 Danh vọng.')],
        focusCityId: world.grandCalamity.cityId,
        progress: { value: world.grandCalamity.playerContribution || 0, max: 100, label: 'Đẩy lùi đại kiếp' }
      }
    )]
    : [row(['Thiên hạ tạm an', '—', '—', dateShort(int(world.nextCalamityDay, dayIndex + 60))], [], { title: 'Chưa có Đại Kiếp', isMuted: true })];

  return {
    screenId: 'society.espionage',
    title: 'Tình Báo & Thiên Cơ',
    statusLine: `${dateShort(dayIndex)} · ${cityName(here)} · ${world.wars.length} mặt trận`,
    recommendation: world.grandCalamity && !world.grandCalamity.resolved
      ? `Đại Kiếp ${world.grandCalamity.titleVi} đang hoành hành! Hãy ra tay cứu viện ngay.`
      : world.wars.length
        ? 'Chiến sự đang đốt giá quân nhu. Mua tin, cài thám, hoặc tiếp tế một mặt trận trước khi đường bị khóa.'
        : 'Bát hoang chưa nổi lửa lớn. Gom tin đồn và cài mắt ở biên viễn trước khi thương hội chiếm linh lộ.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: [
      metric('Chiến sự', world.wars.length, 'Mặt trận đang cháy', world.wars.length ? 'Warning' : 'Neutral'),
      metric('Tin đồn', world.rumors.length, `Tối đa ${MAX_RUMORS} phong`, 'Neutral'),
      metric('Mật thám', spyCityCount(world), 'Thành đã cài mắt', spyCityCount(world) ? 'Positive' : 'Neutral'),
      metric('Nhân quả', balance, `Thiện ${virtue} · Ác ${sin}`, balance >= 0 ? 'Positive' : 'Warning')
    ],
    alerts,
    commands: [command('buy_rumor', 'Mua tin đồn', 'Primary', `${RUMOR_COST} linh thạch`)],
    sections: [
      section('Đại Kiếp Toàn Cõi', ['Đại kiếp', 'Tại', 'Tiến độ', 'Hạn chót'], calamityRows),
      section('Tin Đồn & Cơ Mật', ['Nguồn', 'Nơi', 'Nội dung', 'Hạn'], [...letterRows, ...rumorRows]),
      section('Chiến Sự Bát Hoang', ['Mặt trận', 'Công', 'Thủ', 'Ngày giải'], warRows),
      section('Thương Hội Tranh Linh Lộ', ['Đối thủ', 'Hội', 'Linh thạch', 'Danh'], rivalRows),
      section('Mạng Lưới Mật Thám', ['Thành', 'Cấp', 'Ngày cài', 'Việc'], spyRows)
    ]
  };
}

function parseCommand(commandId) {
  const raw = String(commandId ?? '').trim();
  const index = raw.indexOf(':');
  if (index < 0) return { name: raw, arg: '' };
  return { name: raw.slice(0, index), arg: raw.slice(index + 1).trim() };
}

function assertQuantity(quantity) {
  if (quantity == null || quantity === '') return 1;
  const qty = Math.trunc(Number(quantity));
  if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
    throw new SimError('command.invalid', 'Số lượng phải từ 1 đến 20.');
  }
  return qty;
}

function findWar(world, warId) {
  const id = int(warId, 0);
  return world.wars.find((war) => int(war.id, 0) === id || String(war.id) === String(warId)) ?? null;
}

function findRival(world, rivalId) {
  const id = int(rivalId, 0);
  return world.rivals.find((rival) => int(rival.id, 0) === id || String(rival.id) === String(rivalId)) ?? null;
}

function findLetter(world, letterId) {
  const id = int(letterId, 0);
  return world.letters.find((letter) => int(letter.id, 0) === id || String(letter.id) === String(letterId)) ?? null;
}

function buyRumor(state, world, qty) {
  const room = MAX_RUMORS - world.rumors.length;
  if (room <= 0) throw new SimError('espionage.rumor_cap', 'Sổ tin đồn đã đủ mười hai phong. Hãy đợi tin cũ hết hạn.');
  const count = Math.min(qty, room);
  chargeLiquid(state, RUMOR_COST * count, 'ESPIONAGE.RUMOR', `Mua ${count} phong cơ mật ở tửu lâu`, 'society');
  const dayIndex = currentDay(state);
  const here = playerCityId(state);
  for (let index = 0; index < count; index += 1) {
    const kindCycle = (dayIndex + world.rumors.length + index) % 3;
    const kind = kindCycle === 0 && world.wars.length ? 'war' : kindCycle === 1 ? 'mystic' : 'price';
    if (kind === 'war') {
      const war = world.wars[(dayIndex + index) % world.wars.length];
      pushRumor(world, {
        dayIndex,
        cityId: war.targetCityId,
        kind,
        titleVi: `Cơ mật: ${cityName(war.targetCityId)} sắp thành lò lửa`,
        bodyVi: `Tai mắt tửu lâu xác nhận ${factionName(war.attackerId)} chưa rút quân. Đường vào ${cityName(war.targetCityId)} đầy trạm xét.`,
        impactHint: 'Tránh lộ này hoặc tiếp tế phe đang giữ thành.',
        expiresDay: dayIndex + 10
      });
    } else if (kind === 'mystic') {
      const realms = realmsNear(here);
      const realm = realms[(dayIndex + index) % realms.length];
      const cityId = isCityId(realm.anchorCitadelId) ? realm.anchorCitadelId : here;
      pushRumor(world, {
        dayIndex,
        cityId,
        kind,
        titleVi: `Cơ mật: ${realm.nameVi} hé cửa`,
        bodyVi: `${realm.nameVi} rung động gần ${cityName(cityId)}. ${realm.specialtyVi} có thể lộ trên tay khách hành hương.`,
        impactHint: 'Dị tượng đáng xem, chưa chắc đáng mua.',
        expiresDay: dayIndex + 10
      });
    } else {
      const nearby = citiesNear(here);
      const city = nearby[(here + index) % nearby.length];
      const isBoom = (dayIndex + city.id + index) % 2 === 0;
      const delta = isBoom ? 180 : -150;
      if (!state.cityMarketShocks) state.cityMarketShocks = {};
      state.cityMarketShocks[city.id] = {
        factorPermilleDelta: delta,
        reasonVi: isBoom ? `Khan hiếm ${city.primarySpecialtyVi}` : `Dư cung ${city.primarySpecialtyVi}`,
        expiresDay: dayIndex + 8
      };
      pushRumor(world, {
        dayIndex,
        cityId: city.id,
        kind: 'price',
        titleVi: `Cơ mật giá ${city.primarySpecialtyVi}`,
        bodyVi: isBoom
          ? `Tại ${city.nameVi}, ${city.primarySpecialtyVi} đang khan hiếm mạnh (+18% giá trong 8 ngày).`
          : `Tại ${city.nameVi}, ${city.primarySpecialtyVi} đang tồn kho xả rẻ (-15% giá trong 8 ngày).`,
        impactHint: isBoom ? 'Mang hàng tới bán lời.' : 'Tới thu gom giá mềm.',
        expiresDay: dayIndex + 8
      });
    }
  }
  return { message: `Tửu lâu trao ${count} phong cơ mật. Túi nhẹ ${RUMOR_COST * count} linh thạch.`, daysAdvanced: 0 };
}

function deploySpy(state, world, cityId, qty) {
  if (!isCityId(cityId)) throw new SimError('espionage.city', 'Không có thành này để cài mắt.');
  const current = spyOf(world, cityId);
  const room = SPY_MAX_LEVEL - current.level;
  if (room <= 0) {
    throw new SimError('espionage.spy_max', `Lưới mật thám tại ${cityName(cityId)} đã tới cấp ${SPY_MAX_LEVEL}.`);
  }
  const steps = Math.min(qty, room);
  chargeLiquid(state, SPY_COST * steps, 'ESPIONAGE.SPY', `Cài mật thám tại ${cityName(cityId)}`, 'society');
  const level = current.level + steps;
  world.spies[int(cityId, 0)] = { level, placedDay: currentDay(state) };
  return {
    message: `Mật thám cấp ${level} đã nằm trong ${cityName(cityId)}. Phí ${SPY_COST * steps} linh thạch.`,
    daysAdvanced: 1
  };
}

function sabotageRival(state, world, rivalId, qty) {
  const rival = findRival(world, rivalId);
  if (!rival) throw new SimError('espionage.rival', 'Không thấy thương hội này trên linh lộ.');
  const spyLevel = spyOf(world, rival.cityId).level;
  const hasStrongSpy = spyLevel >= 2;
  const unitCost = hasStrongSpy ? Math.round(SABOTAGE_COST * 0.5) : SABOTAGE_COST;
  chargeLiquid(state, unitCost * qty, 'ESPIONAGE.SABOTAGE', `Cắt linh lộ của ${rival.nameVi}`, 'society');
  const dayIndex = currentDay(state);
  const mult = hasStrongSpy ? 1.5 : 1;
  const cashCut = Math.round((80 + ((dayIndex + int(rival.id, 1) * 19) % 201)) * qty * mult);
  const fameCut = Math.round((5 + ((dayIndex * 3 + int(rival.id, 1)) % 11)) * qty * mult);
  rival.cash = clampInt(int(rival.cash, 0) - cashCut, 0, RIVAL_CASH_MAX);
  rival.fame = clampInt(int(rival.fame, 0) - fameCut, 0, RIVAL_FAME_MAX);
  recordKarmaAction(state, {
    sinDelta: 2 * qty,
    reasonVi: `Phá hàng của ${rival.nameVi} giữa đường`,
    delayDays: 8
  });
  return {
    message: `${rival.nameVi} mất ${cashCut} linh thạch và ${fameCut} danh. Ác nghiệp đã gieo. Phí ${SABOTAGE_COST * qty} linh thạch.`,
    daysAdvanced: 1
  };
}

function aidWar(state, world, warId, qty) {
  const war = findWar(world, warId);
  if (!war) throw new SimError('espionage.war', 'Mặt trận này đã tan hoặc không có trong sổ.');
  chargeLiquid(state, AID_COST * qty, 'ESPIONAGE.AID', `Tiếp tế chiến sự ${cityName(war.targetCityId)}`, 'society');
  const sectId = int(state.court?.sectId, 0);
  const helpAttacker = sectId === int(war.attackerId, 0);
  const sideId = helpAttacker ? war.attackerId : war.defenderId;
  const side = statsOf(world, sideId);
  const dayIndex = currentDay(state);
  const troops = (450 + ((dayIndex + int(war.id, 1)) % 250)) * qty;
  side.troops = clampInt(side.troops + troops, TROOP_MIN, TROOP_MAX);
  side.morale = clampInt(side.morale + qty, MORALE_MIN, MORALE_MAX);
  war.strength = helpAttacker
    ? clampInt(int(war.strength, 30) + 6 * qty, 1, 100)
    : clampInt(int(war.strength, 30) - 8 * qty, 12, 100);
  if (state.player) state.player.fame = clampInt(int(state.player.fame, 0) + 6 * qty, 0, 20000);
  recordKarmaAction(state, {
    virtueDelta: 2 * qty,
    reasonVi: helpAttacker
      ? `Nghĩa viện ${factionName(war.attackerId)} trên đường đánh ${cityName(war.targetCityId)}`
      : `Tiếp tế ${factionName(war.defenderId)} giữ ${cityName(war.targetCityId)}`,
    delayDays: 8
  });
  const sideName = factionName(sideId);
  return {
    message: `${sideName} nhận tiếp tế, thêm ${troops} quân. Danh tiếng tăng. Phí ${AID_COST * qty} linh thạch.`,
    daysAdvanced: 1
  };
}

function claimLetter(state, world, letterId) {
  const letter = findLetter(world, letterId);
  if (!letter) throw new SimError('espionage.letter', 'Không còn bức thư này trong túi.');
  if (letter.claimed) throw new SimError('espionage.letter_claimed', 'Quà trong thư đã nhận từ trước.');
  const hero = findHero(letter.senderNpcId);
  const sender = hero?.nameVi || letter.senderNameVi || 'cố nhân';
  const gift = clampInt(letter.giftCash, 0, 500);
  if (gift > 0) payLiquid(state, gift, 'ESPIONAGE.LETTER', `Quà thư của ${sender}`, 'society');
  letter.claimed = true;
  letter.read = true;
  return { message: `Thư của ${sender} đã mở. ${gift > 0 ? `Túi thêm ${gift} linh thạch.` : 'Không có quà kèm theo.'}`, daysAdvanced: 0 };
}

function claimAllLetters(state, world) {
  const unclaimed = world.letters.filter((l) => !l.claimed);
  if (!unclaimed.length) throw new SimError('espionage.letter_none', 'Không có thư nào chưa nhận quà.');
  let totalGift = 0;
  for (const letter of unclaimed) {
    const gift = clampInt(letter.giftCash, 0, 500);
    if (gift > 0) {
      totalGift += gift;
    }
    letter.claimed = true;
    letter.read = true;
  }
  if (totalGift > 0) {
    payLiquid(state, totalGift, 'ESPIONAGE.LETTER_ALL', `Nhận quà từ ${unclaimed.length} bức thư`, 'society');
  }
  return { message: `Đã nhận quà từ ${unclaimed.length} bức thư (${totalGift} linh thạch).`, daysAdvanced: 0 };
}

export function executeEspionageCommand(state, commandId, quantity = 1) {
  const world = ensureCollections(state);
  const qty = assertQuantity(quantity);
  const { name, arg } = parseCommand(commandId);
  if (name === 'buy_rumor') return buyRumor(state, world, qty);
  if (name === 'deploy_spy') return deploySpy(state, world, int(arg, 0), qty);
  if (name === 'sabotage_rival') return sabotageRival(state, world, arg, qty);
  if (name === 'aid_war') return aidWar(state, world, arg, qty);
  if (name === 'claim_letter') return claimLetter(state, world, arg);
  if (name === 'claim_all_letters') return claimAllLetters(state, world);
  if (name === 'help_npc_bt') return helpNpcBreakthrough(state, arg);
  if (name === 'calamity') return supportGrandCalamity(state, arg.replace(/^support:/, ''));
  throw new SimError('espionage.unknown', 'Lệnh này không có trong sổ tình báo.');
}

export function previewEspionageCommand(state, commandId, quantity = 1) {
  const world = ensureCollections(state);
  let qty = 1;
  try {
    qty = assertQuantity(quantity);
  } catch (error) {
    return error instanceof Error ? error.message : 'Số lượng không hợp lệ.';
  }
  const { name, arg } = parseCommand(commandId);
  if (name === 'buy_rumor') {
    const room = MAX_RUMORS - world.rumors.length;
    const count = Math.max(0, Math.min(qty, room));
    if (count <= 0) return 'Sổ tin đã đầy mười hai phong, chưa mua thêm được.';
    return `Mua ${count} phong cơ mật ở tửu lâu, tốn ${RUMOR_COST * count} linh thạch.`;
  }
  if (name === 'deploy_spy') {
    const cityId = int(arg, 0);
    if (!isCityId(cityId)) return 'Không có thành này trên bản đồ tình báo.';
    const spy = spyOf(world, cityId);
    if (spy.level >= SPY_MAX_LEVEL) return `Mật thám tại ${cityName(cityId)} đã tới cấp ${SPY_MAX_LEVEL}.`;
    const steps = Math.min(qty, SPY_MAX_LEVEL - spy.level);
    return `Cài mật thám cấp ${spy.level + steps} tại ${cityName(cityId)}, tốn ${SPY_COST * steps} linh thạch.`;
  }
  if (name === 'sabotage_rival') {
    const rival = findRival(world, arg);
    if (!rival) return 'Không thấy thương hội này.';
    return `Cắt linh lộ của ${rival.nameVi}, tốn ${SABOTAGE_COST * qty} linh thạch, gieo ác nghiệp.`;
  }
  if (name === 'aid_war') {
    const war = findWar(world, arg);
    if (!war) return 'Mặt trận này không còn.';
    return `Tiếp tế mặt trận ${cityName(war.targetCityId)}, tốn ${AID_COST * qty} linh thạch, tăng danh và thiện nghiệp.`;
  }
  if (name === 'claim_letter') {
    const letter = findLetter(world, arg);
    if (!letter) return 'Không còn bức thư này.';
    if (letter.claimed) return 'Quà thư đã nhận rồi.';
    const sender = findHero(letter.senderNpcId)?.nameVi || letter.senderNameVi;
    return `Mở thư của ${sender}, nhận ${int(letter.giftCash, 0)} linh thạch.`;
  }
  if (name === 'claim_all_letters') return 'Mở toàn bộ thư cố nhân chưa nhận quà trong một lần.';
  if (name === 'help_npc_bt') return 'Hộ pháp giúp danh sĩ độ kiếp (+35 Ân Tình, +20 Hảo Cảm, +30 Danh & 1 Thanh Tâm Đan).';
  if (name === 'calamity') return 'Góp sức đẩy lùi Đại Kiếp đang đe dọa Cửu Châu (+Danh, +Công đức, +EXP công hội).';
  return 'Lệnh không có trong sổ tình báo.';
}
