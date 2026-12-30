import { ZeroError } from '@kzxl/zerojs/result';
import { createRng } from './rng.js';
import { createDate, formatDateShort, getEraTitle, toDayIndex } from './clock.js';
import { CITIES, FACTIONS, SCENARIOS, STARTER_VILLAGE_IDS, findCity } from './world-data.js';

export class SimError extends ZeroError {
  constructor(code, message) {
    super(code, message);
    this.name = 'SimError';
  }
}

export const REALM_LIFESPAN_MAX = [80, 140, 260, 520, 1100, 2500];

export function ensureCultivationState(state) {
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
      ageYears: 22,
      ageDayCarry: 0,
      lifespanPenalty: 0,
      generation: 1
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
  if (c.ageYears === undefined) c.ageYears = 22;
  if (c.ageDayCarry === undefined) c.ageDayCarry = 0;
  if (c.lifespanPenalty === undefined) c.lifespanPenalty = 0;
  if (c.generation === undefined) c.generation = 1;
  return c;
}

export function getEffectiveLifespan(state) {
  const c = ensureCultivationState(state);
  const tier = Math.max(0, Math.min(REALM_LIFESPAN_MAX.length - 1, Math.trunc(c.realmTier || 0)));
  const penalty = Math.max(0, Math.trunc(c.lifespanPenalty || 0));
  const maxYears = Math.max(40, (REALM_LIFESPAN_MAX[tier] ?? 80) - penalty);
  const ageYears = Math.max(12, Math.trunc(c.ageYears ?? 22));
  const remainingYears = Math.max(0, maxYears - ageYears);
  const generation = Math.max(1, Math.trunc(c.generation || 1));
  return { ageYears, maxYears, remainingYears, penalty, generation };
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
      facilities: { spiritArray: 1, herbGarden: 0, pillRoom: 0, wardArray: 0 },
      assignedRetainerIds: [],
      storedExp: 0,
      storedQi: 0,
      storedHerbs: 0,
      lastTickDay: dayIndex
    };
  } else {
    if (!state.abode.facilities || typeof state.abode.facilities !== 'object') {
      state.abode.facilities = { spiritArray: 1, herbGarden: 0, pillRoom: 0, wardArray: 0 };
    }
    if (state.abode.facilities.spiritArray === undefined) state.abode.facilities.spiritArray = 1;
    if (state.abode.facilities.herbGarden === undefined) state.abode.facilities.herbGarden = 0;
    if (state.abode.facilities.pillRoom === undefined) state.abode.facilities.pillRoom = 0;
    if (state.abode.facilities.wardArray === undefined) state.abode.facilities.wardArray = 0;
    if (!Array.isArray(state.abode.assignedRetainerIds)) state.abode.assignedRetainerIds = [];
    if (state.abode.storedExp === undefined) state.abode.storedExp = 0;
    if (state.abode.storedQi === undefined) state.abode.storedQi = 0;
    if (state.abode.storedHerbs === undefined) state.abode.storedHerbs = 0;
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
      state.player.maxStamina = (state.player.maxStamina ?? 120) + 4 * gained;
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
    { id: 2, nameVi: 'Mỹ Trúc Phu Nhân', guildVi: 'Bích Hải Thương Hội', cityId: 13, targetCityId: 29, cash: 5100, fame: 220, progress: 0.45, specialtyCode: 'pearl' },
    { id: 3, nameVi: 'Lý Trường An', guildVi: 'Tây Vực Lạc Đà Bang', cityId: 19, targetCityId: 21, cash: 3900, fame: 165, progress: 0.6, specialtyCode: 'horse' },
    { id: 4, nameVi: 'Trần Vô Danh', guildVi: 'Đan Đỉnh Các', cityId: 30, targetCityId: 6, cash: 6200, fame: 260, progress: 0.35, specialtyCode: 'elixir' },
    { id: 5, nameVi: 'Hắc Ưng Đạo Chủ', guildVi: 'Bắc Cương Thiết Đội', cityId: 8, targetCityId: 26, cash: 4600, fame: 205, progress: 0.55, specialtyCode: 'ice' },
    { id: 6, nameVi: 'A Manh Linh Nữ', guildVi: 'Nam Hoang Dược Minh', cityId: 20, targetCityId: 32, cash: 3700, fame: 190, progress: 0.15, specialtyCode: 'herb' }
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
    rumors: [
      {
        id: 1,
        dayIndex,
        cityId: 1,
        kind: 'mystic',
        titleVi: 'Dị tượng Cửu Châu khai mở',
        bodyVi: 'Khắp ba mươi sáu thành truyền tin mười tám huyền cảnh đã rung chuyển, thương lộ thông sang tận Tây Vực, Đông Hải và Nam Hoang.',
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
  if (!state.worldSim || typeof state.worldSim !== 'object') {
    state.worldSim = buildDefaultWorldSim(state.clock?.dayIndex ?? 0);
    return state.worldSim;
  }
  const defaults = buildDefaultWorldSim(state.clock?.dayIndex ?? 0);
  for (const [key, val] of Object.entries(defaults)) {
    if (state.worldSim[key] === undefined) state.worldSim[key] = val;
  }
  if (!state.worldSim.npcStates || typeof state.worldSim.npcStates !== 'object') {
    state.worldSim.npcStates = {};
  }
  if (!Array.isArray(state.worldSim.nemesisIds)) {
    state.worldSim.nemesisIds = [];
  }
  if (!state.worldSim.auction || typeof state.worldSim.auction !== 'object') {
    state.worldSim.auction = defaults.auction;
  } else {
    for (const [k, v] of Object.entries(defaults.auction)) {
      if (state.worldSim.auction[k] === undefined) state.worldSim.auction[k] = v;
    }
    if (!Array.isArray(state.worldSim.auction.lots)) state.worldSim.auction.lots = [];
    if (!Array.isArray(state.worldSim.auction.wonLots)) state.worldSim.auction.wonLots = [];
  }
  if (state.worldSim.grandCalamity === undefined) state.worldSim.grandCalamity = null;
  if (state.worldSim.nextCalamityDay === undefined) state.worldSim.nextCalamityDay = defaults.nextCalamityDay;
  if (state.worldSim.nextCalamityId === undefined) state.worldSim.nextCalamityId = 1;
  if (!Array.isArray(state.worldSim.gates)) state.worldSim.gates = [];
  if (state.worldSim.nextGateId === undefined) state.worldSim.nextGateId = 1;
  if (!Array.isArray(state.worldSim.npcProposals)) state.worldSim.npcProposals = [];
  if (state.worldSim.nextProposalId === undefined) state.worldSim.nextProposalId = 1;
  if (!Array.isArray(state.worldSim.worldFeed)) state.worldSim.worldFeed = [];
  if (state.worldSim.nextFeedId === undefined) state.worldSim.nextFeedId = 1;
  if (state.worldSim.lastEncounterDay === undefined) state.worldSim.lastEncounterDay = -10;
  for (const c of CITIES) {
    if (state.worldSim.cityOwners[c.id] === undefined) {
      state.worldSim.cityOwners[c.id] = c.factionId;
    }
  }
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
  return state.worldSim;
}

export function createCampaignState({ campaignId, name = 'Lữ Khách', scenarioCode = '184', seed = 1840502, gender = 'male', startCityId = null }) {
  const scenario = SCENARIOS.find((item) => item.code === String(scenarioCode)) ?? SCENARIOS[0];
  const date = createDate(scenario.startDate.year, scenario.startDate.month, scenario.startDate.day);
  const dayIndex = toDayIndex(date);
  const rng = createRng(seed);
  const normGender = String(gender || 'male').trim().toLowerCase() === 'female' ? 'female' : 'male';
  const honorificVi = normGender === 'female' ? 'Tiên Tử' : 'Đạo Hữu';
  const requestedCity = startCityId != null ? findCity(Number(startCityId)) : null;
  const cityId = requestedCity ? requestedCity.id : (rng.pick(STARTER_VILLAGE_IDS) ?? 45);
  const startCity = findCity(cityId) ?? CITIES[0];

  const state = {
    meta: {
      campaignId,
      name: String(name || 'Lữ Khách').trim() || 'Lữ Khách',
      scenarioCode: scenario.code,
      createdUtc: new Date().toISOString(),
      lastPlayedUtc: new Date().toISOString(),
      version: 2,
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
      fatigue: 0,
      stress: 0,
      fame: 100,
      reputationTier: 1,
      destinyPoints: 2,
      destinyPerks: [],
      spiritRoot: 'Ngũ Hành Tạp Linh Căn'
    },
    ledger: { liquid: 2000, safe: 0, nextId: 1, entries: [] },
    bag: { [cityId]: { 1: 5 } },
    warehouses: { [cityId]: { rented: false, capacity: 200, items: {} } },
    bank: { debt: 0, creditLimit: 1500, lastInterestDayIndex: dayIndex },
    caravans: [],
    farms: [
      { id: 1, cityId, rented: true, seedId: null, plantedDayIndex: null, growthDays: 0, waterCount: 0 },
      { id: 2, cityId, rented: true, seedId: null, plantedDayIndex: null, growthDays: 0, waterCount: 0 }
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
      ageYears: 22,
      ageDayCarry: 0,
      lifespanPenalty: 0,
      generation: 1
    },
    activeSession: null,
    abode: {
      founded: false,
      cityId: null,
      nameVi: '',
      level: 1,
      facilities: { spiritArray: 1, herbGarden: 0, pillRoom: 0, wardArray: 0 },
      assignedRetainerIds: [],
      storedExp: 0,
      storedQi: 0,
      storedHerbs: 0,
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
    court: { sectId: 1, officeRank: 0, merit: 0, lastStipendMonthKey: '' },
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
    worldSim: buildDefaultWorldSim(dayIndex),
    rngState: rng.getSeed()
  };
  return state;
}
