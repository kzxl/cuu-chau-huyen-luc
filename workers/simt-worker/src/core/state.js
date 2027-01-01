import { ZeroError } from '@kzxl/zerojs/result';
import { createRng } from './rng.js';
import { createDate, formatDateShort, getEraTitle, toDayIndex } from './clock.js';
import { CITIES, FACTIONS, SCENARIOS, STARTER_VILLAGE_IDS, findCity, getConnectedCityIds } from './world-data.js';
import { ensurePlayerConstitution } from '../modules/constitutions.js';
import { CURRENT_SAVE_SCHEMA } from './code-migrate.js';
import { DEFAULT_START_AGE, REALM_LIFESPAN_MAX, getLifespanPressure } from './time-balance.js';

export function seedInitialDiscoveredCities(startCityId) {
  const start = Number(startCityId) || 1;
  const discovered = new Set([start]);
  const ring1 = getConnectedCityIds(start);
  for (const id of ring1) {
    discovered.add(id);
    for (const id2 of getConnectedCityIds(id)) {
      discovered.add(id2);
    }
  }
  return [...discovered].sort((a, b) => a - b);
}

export class SimError extends ZeroError {
  constructor(code, message) {
    super(code, message);
    this.name = 'SimError';
  }
}

// Re-exported so existing `import { REALM_LIFESPAN_MAX } from './state.js'` callers keep working.
export { REALM_LIFESPAN_MAX };

export function getPlayerHp(state) {
  const player = state?.player;
  if (!player || typeof player !== 'object') return 0;
  const maxHp = Math.max(1, Number.isFinite(Number(player.maxHp ?? player.maxStamina)) ? Number(player.maxHp ?? player.maxStamina) : 120);
  const hp = Number(player.hp ?? player.stamina);
  return Math.max(0, Math.min(maxHp, Number.isFinite(hp) ? hp : 0));
}

export function setPlayerHp(state, hp, maxHp = state?.player?.maxHp ?? state?.player?.maxStamina ?? 120) {
  if (!state?.player || typeof state.player !== 'object') return 0;
  const parsedMax = Number(maxHp);
  const safeMax = Math.max(1, Number.isFinite(parsedMax) ? parsedMax : 120);
  const parsedHp = Number(hp);
  const safeHp = Math.max(0, Math.min(safeMax, Number.isFinite(parsedHp) ? parsedHp : 0));
  Object.assign(state.player, { hp: safeHp, maxHp: safeMax, stamina: safeHp, maxStamina: safeMax });
  return safeHp;
}

export function ensureCultivationState(state) {
  if (state.player && typeof state.player === 'object') {
    const hasMaxHp = state.player.maxHp != null && Number.isFinite(Number(state.player.maxHp));
    const hasHp = state.player.hp != null && Number.isFinite(Number(state.player.hp));
    if (!hasMaxHp) {
      const rawMax = Number(state.player.maxStamina);
      state.player.maxHp = Math.max(1, Number.isFinite(rawMax) ? rawMax : 120);
    }
    if (!hasHp) {
      const rawHp = Number(state.player.stamina);
      state.player.hp = Math.max(0, Math.min(state.player.maxHp, Number.isFinite(rawHp) ? rawHp : 0));
    }
  }
  if (!state.cultivation || typeof state.cultivation !== 'object') {
    state.cultivation = {
      realmTier: 0,
      subStage: 0,
      cultivationExp: 0,
      spiritQi: 30,
      maxQiBonus: 0,
      breakthroughAttempts: 0,
      foundation: 80,
      heartDemon: 0,
      pillToxicity: 0,
      realmQualities: [],
      daoPath: null,
      rootGrade: 1,
      daoInsights: 0,
      hiredProtectorBonus: 0,
      hiredProtectorLabel: '',
      ageYears: DEFAULT_START_AGE,
      ageDayCarry: 0,
      lifespanPenalty: 0,
      generation: 1,
      experiencePoints: 100
    };
    return state.cultivation;
  }
  const c = state.cultivation;
  if (c.realmTier === undefined) c.realmTier = 0;
  if (c.subStage === undefined) c.subStage = 0;
  if (c.cultivationExp === undefined) c.cultivationExp = 0;
  if (c.spiritQi === undefined) c.spiritQi = 30;
  if (c.maxQiBonus === undefined) c.maxQiBonus = 0;
  if (c.breakthroughAttempts === undefined) c.breakthroughAttempts = 0;
  if (c.foundation === undefined) c.foundation = 80;
  if (c.heartDemon === undefined) c.heartDemon = 0;
  if (c.pillToxicity === undefined) c.pillToxicity = 0;
  if (!Array.isArray(c.realmQualities)) c.realmQualities = [];
  if (c.daoPath === undefined) c.daoPath = null;
  if (c.rootGrade === undefined) c.rootGrade = 1;
  if (c.daoInsights === undefined) c.daoInsights = 0;
  if (c.hiredProtectorBonus === undefined) c.hiredProtectorBonus = 0;
  if (c.hiredProtectorLabel === undefined) c.hiredProtectorLabel = '';
  if (c.ageYears === undefined) c.ageYears = DEFAULT_START_AGE;
  if (c.ageDayCarry === undefined) c.ageDayCarry = 0;
  if (c.lifespanPenalty === undefined) c.lifespanPenalty = 0;
  if (c.generation === undefined) c.generation = 1;
  if (c.experiencePoints === undefined) c.experiencePoints = 100;
  return c;
}

export function getEffectiveLifespan(state) {
  const c = ensureCultivationState(state);
  const tier = Math.max(0, Math.min(REALM_LIFESPAN_MAX.length - 1, Math.trunc(c.realmTier || 0)));
  const penalty = Math.max(0, Math.trunc(c.lifespanPenalty || 0));
  ensurePlayerConstitution(state);
  const bodyBonus = Math.trunc(Number(state.player?.constitutionLifespanBonus) || 0);
  const methodBonus = Math.max(0, Math.trunc(Number(c.methodLifespanBonus) || 0));
  const reincarnationBonus = Math.max(0, Math.trunc(Number(c.reincarnationLifespanBonus) || 0));
  const maxYears = Math.max(40, (REALM_LIFESPAN_MAX[tier] ?? 80) - penalty + bodyBonus + methodBonus + reincarnationBonus);
  const ageYears = Math.max(12, Math.trunc(c.ageYears ?? DEFAULT_START_AGE));
  const remainingYears = Math.max(0, maxYears - ageYears);
  const generation = Math.max(1, Math.trunc(c.generation || 1));
  const pressure = getLifespanPressure({ maxYears, ageYears });
  return { ageYears, maxYears, remainingYears, penalty, generation, pressure };
}

export function ensureInteractiveState(state) {
  if (state.activeSession === undefined) state.activeSession = null;
  return state.activeSession;
}

export function ensureAbodeAndEventsState(state) {
  const dayIndex = state.clock?.dayIndex ?? 0;
  if (!state.abode || typeof state.abode !== 'object') {
    state.abode = {
      founded: false,
      cityId: null,
      nameVi: '',
      level: 1,
      facilities: { spiritArray: 1, herbGarden: 0, pillRoom: 0, wardArray: 0, beastPen: 0 },
      assignedRetainerIds: [],
      storedExp: 0,
      storedQi: 0,
      storedHerbs: 0,
      storedBeastMats: 0,
      lastTickDay: dayIndex
    };
  } else {
    if (!state.abode.facilities || typeof state.abode.facilities !== 'object') {
      state.abode.facilities = { spiritArray: 1, herbGarden: 0, pillRoom: 0, wardArray: 0, beastPen: 0 };
    }
    if (state.abode.facilities.spiritArray === undefined) state.abode.facilities.spiritArray = 1;
    if (state.abode.facilities.herbGarden === undefined) state.abode.facilities.herbGarden = 0;
    if (state.abode.facilities.pillRoom === undefined) state.abode.facilities.pillRoom = 0;
    if (state.abode.facilities.wardArray === undefined) state.abode.facilities.wardArray = 0;
    state.abode.facilities.beastPen ??= 0;
    if (!Array.isArray(state.abode.assignedRetainerIds)) state.abode.assignedRetainerIds = [];
    if (state.abode.storedExp === undefined) state.abode.storedExp = 0;
    if (state.abode.storedQi === undefined) state.abode.storedQi = 0;
    if (state.abode.storedHerbs === undefined) state.abode.storedHerbs = 0;
    state.abode.storedBeastMats ??= 0;
    if (state.abode.lastTickDay === undefined) state.abode.lastTickDay = dayIndex;
  }
  if (!Array.isArray(state.commissions)) state.commissions = [];
  if (state.nextCommissionId === undefined) state.nextCommissionId = 1;
  if (state.lastCommissionRefreshDay === undefined) state.lastCommissionRefreshDay = -999;
  if (!state.tournament || typeof state.tournament !== 'object') {
    state.tournament = {
      active: false,
      id: 0,
      kind: 'alchemy',
      cityId: 1,
      startDay: 0,
      endDay: 0,
      nextDay: dayIndex + 20,
      participated: false,
      lastWinnerVi: '',
      lastResultVi: ''
    };
  }
  return state;
}

export function ensureGuildAndFavorState(state) {
  state.social ??= { affinity: {}, retainers: [], learnedSkills: [], lastChatDay: {}, favors: {} };
  if (!state.social.favors || typeof state.social.favors !== 'object') state.social.favors = {};
  if (!state.guilds || typeof state.guilds !== 'object') {
    state.guilds = { memberships: {}, lastStipendMonthKey: '' };
  }
  if (!state.guilds.memberships || typeof state.guilds.memberships !== 'object') state.guilds.memberships = {};
  if (state.guilds.lastStipendMonthKey === undefined) state.guilds.lastStipendMonthKey = '';
  if (!Array.isArray(state.contracts)) state.contracts = [];
  if (state.nextContractId === undefined) state.nextContractId = 1;
  return state.guilds;
}

export function syncSubStage(state, tierDefs) {
  const c = ensureCultivationState(state);
  const tier = (tierDefs || []).find((t) => t.tier === c.realmTier) ?? { tier: 0, minExp: 0, nextExp: 100 };
  let stage = 0;
  if (c.realmTier >= 5 || c.cultivationExp >= tier.nextExp) {
    stage = 3;
  } else {
    const span = Math.max(1, (tier.nextExp ?? 100) - (tier.minExp ?? 0));
    const ratio = Math.max(0, Math.min(0.9999, (c.cultivationExp - (tier.minExp ?? 0)) / span));
    stage = Math.min(3, Math.floor(ratio * 4));
  }
  const prev = Math.max(0, Math.min(3, Math.trunc(c.subStage || 0)));
  if (stage > prev) {
    const gained = stage - prev;
    c.subStage = stage;
    if (state.player) {
      const maxHp = (state.player.maxHp ?? state.player.maxStamina ?? 120) + 4 * gained;
      setPlayerHp(state, state.player.hp ?? state.player.stamina ?? 0, maxHp);
      if (state.player.attributes) {
        state.player.attributes.wil = Math.min(150, (state.player.attributes.wil ?? 50) + gained);
        state.player.attributes.con = Math.min(150, (state.player.attributes.con ?? 50) + gained);
      }
    }
    return gained;
  }
  return 0;
}

export function buildDefaultWorldSim(dayIndex = 0) {
  const cityOwners = {};
  for (const c of CITIES) cityOwners[c.id] = c.factionId;

  const factionStats = {};
  for (const f of FACTIONS) {
    factionStats[f.id] = {
      troops: 12000 + f.id * 1500,
      treasury: 8000 + f.id * 1200,
      morale: 75
    };
  }

  const rivals = [
    { id: 1, nameVi: 'Thẩm Vạn Tam', guildVi: 'Kim Ngọc Thương Minh', cityId: 1, targetCityId: 7, cash: 4200, fame: 180, progress: 0.25, specialtyCode: 'silk' },
    { id: 2, nameVi: 'Mỹ Trúc', aliasVi: 'Mỹ Trúc Phu Nhân', guildVi: 'Bích Hải Thương Hội', cityId: 13, targetCityId: 29, cash: 5100, fame: 220, progress: 0.45, specialtyCode: 'pearl' },
    { id: 3, nameVi: 'Lý Trường An', guildVi: 'Tây Vực Lạc Đà Bang', cityId: 19, targetCityId: 21, cash: 3900, fame: 165, progress: 0.6, specialtyCode: 'horse' },
    { id: 4, nameVi: 'Trần Vô Danh', guildVi: 'Đan Đỉnh Các', cityId: 30, targetCityId: 6, cash: 6200, fame: 260, progress: 0.35, specialtyCode: 'elixir' },
    { id: 5, nameVi: 'Ưng Vô Kỵ', aliasVi: 'Hắc Ưng Đạo Chủ', guildVi: 'Bắc Cương Thiết Đội', cityId: 8, targetCityId: 26, cash: 4600, fame: 205, progress: 0.55, specialtyCode: 'ice' },
    { id: 6, nameVi: 'Mã Thanh Hà', aliasVi: 'A Manh Linh Nữ', guildVi: 'Nam Hoang Dược Minh', cityId: 20, targetCityId: 32, cash: 3700, fame: 190, progress: 0.15, specialtyCode: 'herb' }
  ];

  return {
    cityOwners,
    factionStats,
    wars: [],
    rivals,
    npcLocations: {},
    npcStates: {},
    nemesisIds: [],
    auction: {
      active: false,
      id: 0,
      cityId: 1,
      startDay: 0,
      endDay: 0,
      nextAuctionDay: dayIndex + 12,
      lots: [],
      currentLotIdx: 0,
      wonLots: []
    },
    grandCalamity: null,
    nextCalamityDay: dayIndex + 60,
    nextCalamityId: 1,
    gates: [],
    nextGateId: 1,
    npcProposals: [],
    nextProposalId: 1,
    worldFeed: [],
    nextFeedId: 1,
    lastEncounterDay: -10,
    discoveredCityIds: [],
    rumors: [
      {
        id: 1,
        dayIndex,
        cityId: 1,
        kind: 'mystic',
        titleVi: 'Dị tượng Cửu Châu khai mở',
        bodyVi: 'Khắp Cửu Châu truyền tin các huyền cảnh đã rung chuyển, thương lộ thông sang tận Tinh Sa, Phạm Âm, Vụ Ẩn và những đại lục bên kia biển.',
        impactHint: 'Bấm ra rìa bản đồ để khám phá vùng đất mới.',
        expiresDay: dayIndex + 20
      }
    ],
    spies: {},
    karma: { virtue: 0, sin: 0, seeds: [] },
    letters: [],
    playerStalls: {},
    playerBank: { founded: false, branches: [], capital: 0, deposits: 0, monthlyYield: 0, lastDividendMonthKey: '' },
    lineage: { spouseNpcId: null, spouseNameVi: '', marriedDay: null, heirs: [], legacyBonus: 0 },
    lastSimDay: dayIndex,
    nextWarId: 1,
    nextRumorId: 2,
    nextLetterId: 1,
    nextHeirId: 1
  };
}

export function ensureWorldSimState(state) {
  const dayIndex = state.clock?.dayIndex ?? 0;
  if (!state.worldSim || typeof state.worldSim !== 'object') {
    state.worldSim = buildDefaultWorldSim(dayIndex);
    return state.worldSim;
  }
  const ws = state.worldSim;
  if (!ws.cityOwners || typeof ws.cityOwners !== 'object') {
    const cityOwners = {};
    for (const c of CITIES) cityOwners[c.id] = c.factionId;
    ws.cityOwners = cityOwners;
  } else if (Object.keys(ws.cityOwners).length < CITIES.length) {
    for (const c of CITIES) {
      if (ws.cityOwners[c.id] === undefined) ws.cityOwners[c.id] = c.factionId;
    }
  }
  if (!ws.factionStats || typeof ws.factionStats !== 'object') {
    const factionStats = {};
    for (const f of FACTIONS) {
      factionStats[f.id] = { troops: 12000 + f.id * 1500, treasury: 8000 + f.id * 1200, morale: 75 };
    }
    ws.factionStats = factionStats;
  }
  if (ws.wars === undefined) ws.wars = [];
  if (ws.rivals === undefined) {
    ws.rivals = [
      { id: 1, nameVi: 'Thẩm Vạn Tam', guildVi: 'Kim Ngọc Thương Minh', cityId: 1, targetCityId: 7, cash: 4200, fame: 180, progress: 0.25, specialtyCode: 'silk' },
      { id: 2, nameVi: 'Mỹ Trúc', aliasVi: 'Mỹ Trúc Phu Nhân', guildVi: 'Bích Hải Thương Hội', cityId: 13, targetCityId: 29, cash: 5100, fame: 220, progress: 0.45, specialtyCode: 'pearl' },
      { id: 3, nameVi: 'Lý Trường An', guildVi: 'Tây Vực Lạc Đà Bang', cityId: 19, targetCityId: 21, cash: 3900, fame: 165, progress: 0.6, specialtyCode: 'horse' },
      { id: 4, nameVi: 'Trần Vô Danh', guildVi: 'Đan Đỉnh Các', cityId: 30, targetCityId: 6, cash: 6200, fame: 260, progress: 0.35, specialtyCode: 'elixir' },
      { id: 5, nameVi: 'Ưng Vô Kỵ', aliasVi: 'Hắc Ưng Đạo Chủ', guildVi: 'Bắc Cương Thiết Đội', cityId: 8, targetCityId: 26, cash: 4600, fame: 205, progress: 0.55, specialtyCode: 'ice' },
      { id: 6, nameVi: 'Mã Thanh Hà', aliasVi: 'A Manh Linh Nữ', guildVi: 'Nam Hoang Dược Minh', cityId: 20, targetCityId: 32, cash: 3700, fame: 190, progress: 0.15, specialtyCode: 'herb' }
    ];
  }
  if (ws.npcLocations === undefined) ws.npcLocations = {};
  if (!ws.npcStates || typeof ws.npcStates !== 'object') ws.npcStates = {};
  if (!Array.isArray(ws.nemesisIds)) ws.nemesisIds = [];
  if (!ws.auction || typeof ws.auction !== 'object') {
    ws.auction = {
      active: false,
      id: 0,
      cityId: 1,
      startDay: 0,
      endDay: 0,
      nextAuctionDay: dayIndex + 12,
      lots: [],
      currentLotIdx: 0,
      wonLots: []
    };
  } else {
    const a = ws.auction;
    if (a.active === undefined) a.active = false;
    if (a.id === undefined) a.id = 0;
    if (a.cityId === undefined) a.cityId = 1;
    if (a.startDay === undefined) a.startDay = 0;
    if (a.endDay === undefined) a.endDay = 0;
    if (a.nextAuctionDay === undefined) a.nextAuctionDay = dayIndex + 12;
    if (!Array.isArray(a.lots)) a.lots = [];
    if (a.currentLotIdx === undefined) a.currentLotIdx = 0;
    if (!Array.isArray(a.wonLots)) a.wonLots = [];
  }
  if (ws.grandCalamity === undefined) ws.grandCalamity = null;
  if (ws.nextCalamityDay === undefined) ws.nextCalamityDay = dayIndex + 60;
  if (ws.nextCalamityId === undefined) ws.nextCalamityId = 1;
  if (!Array.isArray(ws.gates)) ws.gates = [];
  if (ws.nextGateId === undefined) ws.nextGateId = 1;
  if (!Array.isArray(ws.npcProposals)) ws.npcProposals = [];
  if (ws.nextProposalId === undefined) ws.nextProposalId = 1;
  if (!Array.isArray(ws.worldFeed)) ws.worldFeed = [];
  if (ws.nextFeedId === undefined) ws.nextFeedId = 1;
  if (ws.lastEncounterDay === undefined) ws.lastEncounterDay = -10;
  if (!Array.isArray(ws.discoveredCityIds) || ws.discoveredCityIds.length === 0) {
    ws.discoveredCityIds = seedInitialDiscoveredCities(state.player?.currentCityId ?? 1);
  }
  if (ws.rumors === undefined) {
    ws.rumors = [
      {
        id: 1,
        dayIndex,
        cityId: 1,
        kind: 'mystic',
        titleVi: 'Dị tượng Cửu Châu khai mở',
        bodyVi: 'Khắp Cửu Châu truyền tin các huyền cảnh đã rung chuyển, thương lộ thông sang tận Tinh Sa, Phạm Âm, Vụ Ẩn và những đại lục bên kia biển.',
        impactHint: 'Bấm ra rìa bản đồ để khám phá vùng đất mới.',
        expiresDay: dayIndex + 20
      }
    ];
  }
  if (ws.spies === undefined) ws.spies = {};
  if (ws.karma === undefined) ws.karma = { virtue: 0, sin: 0, seeds: [] };
  if (ws.letters === undefined) ws.letters = [];
  if (ws.playerStalls === undefined) ws.playerStalls = {};
  if (ws.playerBank === undefined) {
    ws.playerBank = { founded: false, branches: [], capital: 0, deposits: 0, monthlyYield: 0, lastDividendMonthKey: '' };
  }
  if (ws.lineage === undefined) {
    ws.lineage = { spouseNpcId: null, spouseNameVi: '', marriedDay: null, heirs: [], legacyBonus: 0 };
  }
  if (ws.lastSimDay === undefined) ws.lastSimDay = dayIndex;
  if (ws.nextWarId === undefined) ws.nextWarId = 1;
  if (ws.nextRumorId === undefined) ws.nextRumorId = 2;
  if (ws.nextLetterId === undefined) ws.nextLetterId = 1;
  if (ws.nextHeirId === undefined) ws.nextHeirId = 1;
  if (!state.marketShocks || typeof state.marketShocks !== 'object' || Array.isArray(state.marketShocks)) {
    state.marketShocks = {};
  }
  if (!state.cityMarketShocks || typeof state.cityMarketShocks !== 'object' || Array.isArray(state.cityMarketShocks)) {
    state.cityMarketShocks = {};
  }
  for (const key in state.marketShocks) {
    if (!Object.prototype.hasOwnProperty.call(state.marketShocks, key)) continue;
    const val = state.marketShocks[key];
    if (val && typeof val === 'object') {
      if (state.cityMarketShocks[key] === undefined) state.cityMarketShocks[key] = val;
      delete state.marketShocks[key];
    }
  }
  return ws;
}

export function createCampaignState({ campaignId, name = 'Lữ Khách', scenarioCode = '184', seed = 1840502, gender = 'male', startCityId = null, excludeCityId = null }) {
  const scenario = SCENARIOS.find((item) => item.code === String(scenarioCode)) ?? SCENARIOS[0];
  const date = createDate(scenario.startDate.year, scenario.startDate.month, scenario.startDate.day);
  const dayIndex = toDayIndex(date);
  const rng = createRng(seed);
  const normGender = String(gender || 'male').trim().toLowerCase() === 'female' ? 'female' : 'male';
  const honorificVi = normGender === 'female' ? 'Tiên Tử' : 'Đạo Hữu';
  const requestedCity = startCityId != null ? findCity(Number(startCityId)) : null;
  const pool = excludeCityId != null ? STARTER_VILLAGE_IDS.filter((id) => id !== Number(excludeCityId)) : STARTER_VILLAGE_IDS;
  const cityId = requestedCity ? requestedCity.id : (rng.pick(pool.length ? pool : STARTER_VILLAGE_IDS) ?? 45);
  const startCity = findCity(cityId) ?? CITIES[0];

  const state = {
    meta: {
      campaignId,
      name: String(name || 'Lữ Khách').trim() || 'Lữ Khách',
      scenarioCode: scenario.code,
      createdUtc: new Date().toISOString(),
      lastPlayedUtc: new Date().toISOString(),
      version: 2,
      saveSchema: CURRENT_SAVE_SCHEMA,
      locale: 'vi',
      gender: normGender,
      startCityId: cityId,
      startCityNameVi: startCity.nameVi
    },
    clock: { ...date, dayIndex, startDayIndex: dayIndex, turn: 1 },
    player: {
      name: String(name || 'Lữ Khách').trim() || 'Lữ Khách',
      gender: normGender,
      honorificVi,
      currentCityId: cityId,
      attributes: { war: 52, ldr: 50, int: 52, pol: 50, com: 52, wil: 52, con: 50, lck: 50 },
      stamina: 120,
      maxStamina: 120,
      hp: 120,
      maxHp: 120,
      fatigue: 0,
      stress: 0,
      fame: 100,
      reputationTier: 1,
      destinyPoints: 2,
      destinyPerks: [],
      spiritRoot: 'Ngũ Hành Tạp Linh Căn',
      equipment: { sword: null, armor: null, mount: null, incense: null, pearl: null, ring: null, belt: null }
    },
    ledger: { liquid: 2000, safe: 0, nextId: 1, entries: [] },
    bag: { [cityId]: { 1: 5 } },
    warehouses: { [cityId]: { rented: false, capacity: 200, items: {} } },
    bank: { debt: 0, creditLimit: 1500, lastInterestDayIndex: dayIndex },
    caravans: [],
    farms: [
      { id: 1, cityId, rented: false, seedId: null, plantedDayIndex: null, growthDays: 0, waterCount: 0 },
      { id: 2, cityId, rented: false, seedId: null, plantedDayIndex: null, growthDays: 0, waterCount: 0 }
    ],
    cultivation: {
      realmTier: 0,
      subStage: 0,
      cultivationExp: 0,
      spiritQi: 30,
      maxQiBonus: 0,
      breakthroughAttempts: 0,
      foundation: 80,
      heartDemon: 0,
      pillToxicity: 0,
      realmQualities: [],
      daoPath: null,
      rootGrade: 1,
      daoInsights: 0,
      hiredProtectorBonus: 0,
      hiredProtectorLabel: '',
      ageYears: DEFAULT_START_AGE,
      ageDayCarry: 0,
      lifespanPenalty: 0,
      generation: 1,
      experiencePoints: 100
    },
    activeSession: null,
    abode: {
      founded: false,
      cityId: null,
      nameVi: '',
      level: 1,
      facilities: { spiritArray: 1, herbGarden: 0, pillRoom: 0, wardArray: 0, beastPen: 0 },
      assignedRetainerIds: [],
      storedExp: 0,
      storedQi: 0,
      storedHerbs: 0,
      storedBeastMats: 0,
      lastTickDay: dayIndex
    },
    commissions: [],
    nextCommissionId: 1,
    lastCommissionRefreshDay: -999,
    tournament: {
      active: false,
      id: 0,
      kind: 'alchemy',
      cityId: 1,
      startDay: 0,
      endDay: 0,
      nextDay: dayIndex + 20,
      participated: false,
      lastWinnerVi: '',
      lastResultVi: ''
    },
    mysticVisits: {},
    social: { affinity: {}, retainers: [], learnedSkills: [], lastChatDay: {}, favors: {} },
    guilds: { memberships: {}, lastStipendMonthKey: '' },
    contracts: [],
    nextContractId: 1,
    court: { sectId: 1, officeRank: 0, merit: 0, lastStipendMonthKey: '', founded: null },
    arena: { clearedIds: [], wins: 0, lastChallengeDay: -999, challengeCooldowns: {} },
    chronicle: [
      {
        dayIndex,
        dateShort: formatDateShort(date),
        title: getEraTitle(date.year),
        narrative: `Khởi bước từ ${startCity.nameVi} (${startCity.regionVi}). ${scenario.name}: ${scenario.description}`,
        cityId,
        nameVi: startCity.nameVi
      }
    ],
    marketShocks: {},
    cityMarketShocks: {},
    pendingStroll: null,
    worldSim: { ...buildDefaultWorldSim(dayIndex), discoveredCityIds: seedInitialDiscoveredCities(cityId) },
    rngState: rng.getSeed()
  };
  return state;
}
