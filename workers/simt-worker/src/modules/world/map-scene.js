/** Static world atlas cache and full/compact map scene payload builder. */
import { huntSignals } from '../hunts.js';
import { createRng } from '../../core/rng.js';
import { addDays, formatDateLong, formatDateShort, getSeason, toDayIndex } from '../../core/clock.js';
import { chargeLiquid, payLiquid } from '../../core/ledger.js';
import { SimError } from '../../core/state.js';
import {
  CELESTIAL_PHENOMENA,
  CITIES,
  CULTIVATION_TIERS,
  FACTIONS,
  GATE_RANKS,
  LEY_LINES,
  MYSTIC_REALMS,
  ROUTES,
  WORLD_CANVAS,
  citiesNear,
  findCity,
  findFaction,
  findContinent,
  findMysticRealm,
  findRoute,
  findShortestPath,
  gateWorldPosition,
  getCelestialPhenomenon,
  getCityFactionForScenario,
  getConnectedCityIds,
  wonderOfCity
} from '../../core/world-data.js';
import { ensureCultivationState, ensureWorldSimState, syncSubStage } from '../../core/state.js';
import { clampFinite as clamp, logChronicle } from '../../core/state-utils.js';
import { HERO_NPCS, SUB_STAGE_NAMES, getSpiritRootTier } from '../character-data.js';
import { findLocalNpc, governorOf, localNpcsForCity, portraitForHero, walksWithPlayer } from '../local-npcs.js';
import { awaitingCare, companionsOf } from '../party.js';
import { escortedIds, jobOffers, jobSignals } from '../town-jobs.js';
import { cityBoardStatics, dangerNotes } from '../city-board.js';
import { listPlaces } from '../city-places.js';
import { hasSwiftMount, storageCarryBonus } from '../equipment.js';
import { computeSocketBonuses } from '../talisman-socketing.js';
import { constitutionEffects, constitutionExpMult, scaleFatigueGain, scaleHeartDemonGain, scalePillToxicity } from '../constitutions.js';
import { ITEMS, findItem } from '../economy-data.js';
import { buildCityBestTradeHintsMap, getCityItemPrice, tickEconomyDays } from '../economy.js';
import { awardGuildXp, getGuildRank } from '../guilds.js';
import { gateFit, gateGrade } from '../gates.js';
import { BIOMES, WILD_LAIRS, biomeOfCity, wildLairWorldPosition, wildSiteOfCity } from '../bestiary-data.js';
import { readWildBookmarks } from '../wild-harvest-marks.js';
import { ELEMENT_LABELS_VI } from '../combat-skills.js';
import { currentWildSite, getWildLairsMapData } from '../wilderness.js';
import { buildMapTravellers, getActiveRouteHazard, getCityOwnerFaction, recordKarmaAction } from '../world-sim.js';
import {
  addLead,
  certainFind,
  checkChance,
  cityNameOf,
  continentProgress,
  countDiscoveries,
  ensureStrollLore,
  fillPlace,
  findRelic,
  findStory,
  isFound,
  leadSignals,
  loreRank,
  markFound,
  openChoices,
  pickAmbient,
  pickStory,
  storyPlace
} from '../stroll-lore/index.js';

import {
  bagEntries,
  buildEffectiveDiscoveredSet,
  celestialBoostVi,
  cityOf,
  cooldownDays,
  qiCap,
  readVisit,
  summaryVi,
  tierDef,
} from './shared.js';
import { buildQuoteFromPath, edgeDanger, evaluatePathHazards, hazardFor, routeEdgeKey, teleportOffer, travelQuote } from './travel.js';
import { evaluateBreakthrough } from './cultivation.js';
import { getActiveMapClues } from './quest-chains.js';

let STATIC_WORLD_ATLAS_CACHE = null;

export function getStaticWorldAtlas() {
  if (STATIC_WORLD_ATLAS_CACHE) return STATIC_WORLD_ATLAS_CACHE;
  STATIC_WORLD_ATLAS_CACHE = {
    canvasWidth: WORLD_CANVAS.width,
    canvasHeight: WORLD_CANVAS.height,
    originOffsetX: WORLD_CANVAS.offsetX,
    originOffsetY: WORLD_CANVAS.offsetY,
    cities: CITIES.map((entry) => ({
      id: entry.id,
      code: entry.code,
      nameVi: entry.nameVi,
      regionVi: entry.regionVi,
      art: entry.art,
      wonderVi: entry.wonderVi,
      biomeCode: biomeOfCity(entry).code,
      wildLabelVi: biomeOfCity(entry).quickLabelVi,
      x: entry.x,
      y: entry.y,
      priceFactorPermille: entry.priceFactorPermille,
      dangerLevel: entry.dangerLevel,
      biomeVi: entry.biomeVi,
      climateVi: entry.climateVi,
      topographyVi: entry.topographyVi,
      primarySpecialtyVi: entry.primarySpecialtyVi,
      secondarySpecialtyVi: entry.secondarySpecialtyVi,
      governorNameVi: governorOf(entry.id)?.nameVi ?? entry.governorNameVi,
      tier: entry.tier || 'citadel',
      ...cityBoardStatics(entry),
      isStarterVillage: Boolean(entry.isStarterVillage),
      biomeCode: biomeOfCity(entry).code,
      wildLabelVi: biomeOfCity(entry).quickLabelVi,
      wildSite: wildSiteOfCity(entry),
      resourceNamesVi: (entry.resourceNodes || []).map((id) => findItem(id)?.nameVi).filter(Boolean)
    })),
    wildLairs: WILD_LAIRS.map((l) => {
      const pos = wildLairWorldPosition(l);
      const anchor = findCity(l.anchorCityId);
      return {
        ...l,
        x: pos.x,
        y: pos.y,
        anchorCityNameVi: anchor?.nameVi ?? '',
        biomeNameVi: BIOMES[l.biome]?.nameVi ?? l.biome,
        elementLabelVi: ELEMENT_LABELS_VI[l.element] || l.element,
        dropNamesVi: l.dropIds.map((id) => findItem(id)?.nameVi).filter(Boolean),
      };
    }),
    realms: MYSTIC_REALMS.map((realm) => ({
      id: realm.id,
      code: realm.code,
      nameVi: realm.nameVi,
      nameHan: realm.nameHan,
      kind: realm.kind,
      element: realm.element,
      regionVi: realm.regionVi,
      loreVi: realm.loreVi,
      specialtyVi: realm.specialtyVi,
      minRealmTier: realm.minRealmTier,
      dangerLevel: realm.dangerLevel,
      anchorCitadelId: realm.anchorCitadelId,
      anchorCityNameVi: findCity(realm.anchorCitadelId)?.nameVi ?? '',
      x: realm.x,
      y: realm.y
    })),
    leyLines: LEY_LINES.map((line) => ({
      code: line.code,
      nameVi: line.nameVi,
      element: line.element,
      points: line.points.map((point) => ({ x: point.x, y: point.y }))
    })),
    routes: ROUTES.map((route) => ({
      fromId: route.fromId,
      toId: route.toId,
      days: route.days,
      danger: route.danger,
      kind: route.kind || 'land'
    }))
  };
  return STATIC_WORLD_ATLAS_CACHE;
}

function presentPerson(person) {
  const row = { id: person.id, nameVi: person.nameVi };
  if (person.affinity) row.affinity = person.affinity;
  if (person.isNemesis) row.isNemesis = true;
  if (person.escortPending) row.escortPending = true;
  if (person.isCompanion) row.isCompanion = true;
  return row;
}

/** Portraits of the people the city board lists, only for where the player stands: other cities show names. */
function facesHere(people) {
  return Object.fromEntries(people.map(({ id }) => {
    const hero = HERO_NPCS.find((npc) => npc.id === id);
    return [id, hero ? portraitForHero(hero) : findLocalNpc(id)?.portrait ?? ''];
  }));
}

export function buildMapScene(state, recommendation = null, options = {}) {
  const compact = Boolean(options?.compact);
  const sim = ensureWorldSimState(state);
  const city = cityOf(state);
  const celestial = getCelestialPhenomenon(state.clock.dayIndex);
  const tier = tierDef(state);
  const counts = new Map(FACTIONS.map((faction) => [faction.id, 0]));
  const besiegedCityIds = new Set((sim.wars || []).map((w) => Number(w.targetCityId)));
  const heroesByCity = new Map();
  const dayNow = state.clock?.dayIndex ?? 0;
  const GOAL_LABEL_MAP = {
    cultivate: 'Đang bế quan tu luyện',
    gather: 'Đang tìm linh dược/khoáng',
    trade: 'Đang đi buôn bán',
    hunt: 'Đang lịch luyện trừ yêu',
    breakthrough_prep: 'Sắp độ kiếp (mời hộ pháp)',
    war: 'Đang lên đường trợ trận',
    auction: 'Đang dự Đấu Giá Hội'
  };
  // People who came along from another city stand here, not at home.
  const guests = [...companionsOf(state).map(({ npcId }) => npcId), ...escortedIds(state)].map(findLocalNpc).filter((person) => person && person.cityId !== city.id);
  if (guests.length > 0) heroesByCity.set(city.id, guests.map(({ id, nameVi }) => presentPerson({ id, nameVi, affinity: Number(state.social?.affinity?.[id] ?? 0), isCompanion: true })));
  for (const npc of HERO_NPCS) {
    const locId = Number(sim.npcLocations?.[npc.id] ?? sim.npcLocations?.[String(npc.id)] ?? npc.cityId ?? 0);
    if (!locId) continue;
    let bucket = heroesByCity.get(locId);
    if (!bucket) {
      bucket = [];
      heroesByCity.set(locId, bucket);
    }
    if (bucket.length < 8) {
      const st = sim.npcStates?.[npc.id] ?? sim.npcStates?.[String(npc.id)] ?? {};
      bucket.push(presentPerson({
        id: npc.id,
        nameVi: npc.nameVi,
        titleVi: npc.titleVi || '',
        affinity: Number(state.social?.affinity?.[npc.id] ?? state.social?.affinity?.[String(npc.id)] ?? 0),
        goalLabelVi: GOAL_LABEL_MAP[st.goal] || 'Tự do du hành',
        isNemesis: Number(st.grudge || 0) >= 50,
        escortPending: Number(st.escortExpiresDay || 0) >= dayNow,
        isCompanion: walksWithPlayer(state, npc.id)
      }));
    }
  }
  for (const city of CITIES) {
    const bucket = heroesByCity.get(city.id) ?? [];
    for (const person of localNpcsForCity(city.id)) {
      if (bucket.length >= 8) break;
      if (person.placeKind || person.isGovernor) continue; // shown in their own place on the city board
      const isWithPlayer = walksWithPlayer(state, person.id);
      if (isWithPlayer && person.cityId !== Number(state.player.currentCityId)) continue;
      bucket.push(presentPerson({
        id: person.id,
        nameVi: person.nameVi,
        titleVi: person.titleVi,
        affinity: Number(state.social?.affinity?.[person.id] ?? state.social?.affinity?.[String(person.id)] ?? 0),
        goalLabelVi: person.titleVi,
        isNemesis: false,
        escortPending: false,
        isCompanion: isWithPlayer,
      }));
    }
    if (bucket.length) heroesByCity.set(city.id, bucket);
  }
  const hazardMap = new Map();
  const routeHazards = [];
  let hazardSig = '';
  for (const route of ROUTES) {
    const h = hazardFor(state, route.fromId, route.toId);
    if (h) {
      const ek = routeEdgeKey(route.fromId, route.toId);
      hazardMap.set(ek, h);
      const blocked = Boolean(h.blocked || h.isBlocked);
      const effDanger = clamp((route.danger ?? 1) + (h.dangerDelta || 0), 1, 5);
      const blockedReasonVi = blocked ? (h.reasonVi || h.blockedReasonVi || 'Con đường đang bị phong ấn.') : '';
      if (effDanger !== route.danger || blockedReasonVi) {
        routeHazards.push({ fromId: route.fromId, toId: route.toId, danger: effDanger, blockedReasonVi });
        hazardSig += `${ek}:${effDanger}:${blocked ? 1 : 0},`;
      }
    }
  }
  const tradeHints = buildCityBestTradeHintsMap(state);
  const discoveredCitySet = buildEffectiveDiscoveredSet(state);
  const hasWarhorse = hasSwiftMount(state);
  const storageBonus = storageCarryBonus(state);
  const quotesKey = `${city.id}:${hasWarhorse ? 1 : 0}:${storageBonus}:${hazardSig}`;
  const quotesReused = compact && Boolean(options?.quotesKey) && options.quotesKey === quotesKey;
  const bagRoot = state.bag;
  const cities = CITIES.map((entry) => {
    const faction = getCityOwnerFaction(state, entry.id) || getCityFactionForScenario(state.meta?.scenarioCode, entry.id) || findFaction(entry.factionId);
    if (faction) counts.set(faction.id, (counts.get(faction.id) || 0) + 1);
    const bagObj = bagRoot?.[entry.id];
    const stored = bagObj && Object.keys(bagObj).length > 0 ? bagEntries(state, entry.id) : [];
    let quotes;
    if (!quotesReused) {
      quotes = [];
      if (entry.id !== city.id) {
        const path = findShortestPath(city.id, entry.id);
        const { danger, blockedReasonVi } = evaluatePathHazards(state, path, hazardMap);
        quotes = [
          buildQuoteFromPath('walk', path, danger, blockedReasonVi, hasWarhorse, storageBonus),
          buildQuoteFromPath('horse', path, danger, blockedReasonVi, hasWarhorse, storageBonus),
          buildQuoteFromPath('caravan', path, danger, blockedReasonVi, hasWarhorse, storageBonus)
        ];
      }
    }
    const shock = state.cityMarketShocks?.[entry.id] ?? state.cityMarketShocks?.[String(entry.id)];
    const activeShock = shock && typeof shock === 'object' && (shock.expiresDay == null || shock.expiresDay > dayNow) ? shock : null;
    const spyEntry = sim.spies?.[entry.id] ?? sim.spies?.[String(entry.id)];
    const dyn = {
      id: entry.id,
      storedItemsSummaryVi: stored.length > 0 ? summaryVi(stored) : '',
      factionId: faction?.id ?? 0,
      factionNameVi: faction?.nameVi ?? '',
      factionColor: faction?.color ?? '',
      underSiege: besiegedCityIds.has(entry.id),
      presentHeroes: heroesByCity.get(entry.id) ?? [],
      marketShockVi: activeShock ? String(activeShock.reasonVi || '') : '',
      marketShockDelta: activeShock ? Number(activeShock.factorPermilleDelta || 0) : 0,
      spyLevel: spyEntry && typeof spyEntry === 'object' ? Math.max(0, Math.trunc(Number(spyEntry.level) || 0)) : 0,
      bestTradeHintVi: tradeHints.get(entry.id) ?? '',
      discovered: discoveredCitySet.has(entry.id)
    };
    if (!quotesReused) dyn.quotes = quotes;
    if (compact) return dyn;
    return {
      ...cityBoardStatics(entry),
      id: entry.id,
      code: entry.code,
      nameVi: entry.nameVi,
      regionVi: entry.regionVi,
      art: entry.art,
      wonderVi: entry.wonderVi,
      biomeCode: biomeOfCity(entry).code,
      wildLabelVi: biomeOfCity(entry).quickLabelVi,
      wildSite: wildSiteOfCity(entry),
      x: entry.x,
      y: entry.y,
      priceFactorPermille: entry.priceFactorPermille,
      dangerLevel: entry.dangerLevel,
      biomeVi: entry.biomeVi,
      climateVi: entry.climateVi,
      topographyVi: entry.topographyVi,
      primarySpecialtyVi: entry.primarySpecialtyVi,
      secondarySpecialtyVi: entry.secondarySpecialtyVi,
      governorNameVi: governorOf(entry.id)?.nameVi ?? entry.governorNameVi,
      tier: entry.tier || 'citadel',
      isStarterVillage: Boolean(entry.isStarterVillage),
      resourceNamesVi: (entry.resourceNodes || []).map((id) => findItem(id)?.nameVi).filter(Boolean),
      ...dyn
    };
  });
  const discoveredCount = MYSTIC_REALMS.filter((realm) => readVisit(state, realm.id)).length;
  const teleport = teleportOffer(state);
  const cultivationDto = (() => {
    const c = ensureCultivationState(state);
    const root = getSpiritRootTier(c.rootGrade);
    const forecast = evaluateBreakthrough(state);
    return {
      realmTier: tier.tier,
      subStage: c.subStage,
      subStageNameVi: SUB_STAGE_NAMES[c.subStage] ?? 'Sơ Kỳ',
      realmNameVi: tier.nameVi,
      realmHan: tier.nameHan,
      cultivationExp: c.cultivationExp,
      nextTierExp: tier.expMax,
      spiritQi: c.spiritQi,
      maxSpiritQi: qiCap(state),
      experiencePoints: Math.max(0, Math.min(100, Math.trunc(c.experiencePoints ?? 100))),
      maxExperiencePoints: 100,
      canBreakthrough: forecast.ready,
      foundation: c.foundation,
      heartDemon: c.heartDemon,
      pillToxicity: c.pillToxicity,
      daoPath: c.daoPath,
      rootGrade: c.rootGrade,
      rootGradeNameVi: root.nameVi,
      daoInsights: c.daoInsights,
      realmQualities: [...(c.realmQualities || [])],
      breakthroughForecast: forecast,
      discoveredCount,
      totalRealms: MYSTIC_REALMS.length
    };
  })();
  const celestialDto = {
    code: celestial.code,
    nameVi: celestial.nameVi,
    element: celestial.element,
    summaryVi: celestial.summaryVi,
    bonusSummaryVi: celestial.bonusSummaryVi,
    daysRemaining: celestial.daysRemaining
  };
  const basePayload = {
    currentCityId: city.id,
    currentCityName: city.nameVi,
    isOutsideCity: Boolean(currentWildSite(state)),
    places: listPlaces(state),
    jobOfferCount: jobOffers(state).length,
    dangerNotes: dangerNotes(state),
    facesHere: facesHere(heroesByCity.get(city.id) ?? []),
    dateText: formatDateShort(state.clock),
    cash: state.ledger?.liquid ?? 0,
    fatigue: state.player?.fatigue ?? 0,
    exploration: { discoveredCount: discoveredCitySet.size, totalCities: CITIES.length },
    mapImagePath: null,
    playerPortraitPath: '',
    recommendation: recommendation ?? `Từ ${city.nameVi}, chọn một thành để xem lộ trình, phí và sản vật trước khi lên đường.`,
    cities,
    currentBag: bagEntries(state, city.id).sort((a, b) => b.basePrice - a.basePrice || a.itemId - b.itemId),
    season: getSeason(state.clock.month).key,
    factions: FACTIONS.filter((faction) => (counts.get(faction.id) || 0) > 0).map((faction) => ({
      id: faction.id,
      nameVi: faction.nameVi,
      color: faction.color,
      cityCount: counts.get(faction.id) || 0
    })),
    travellers: buildMapTravellers(state),
    gates: (sim.gates || []).map((g) => {
      const meta = GATE_RANKS[g.rank] ?? GATE_RANKS.E;
      const grade = gateGrade(g.rank);
      const daysRemaining = Math.max(0, (g.expiresDay ?? dayNow) - dayNow);
      return {
        ...g,
        ...gateWorldPosition(g.anchorCityId, g.id),
        daysRemaining,
        isRecommended: (tier.tier ?? 0) >= (g.minRealmTier ?? 0),
        coreNameVi: findItem(meta.coreItemId)?.nameVi || 'Yêu Hạch',
        rankVi: grade.rankVi,
        realmVi: grade.realmVi,
        rankTitleVi: grade.titleVi,
        fit: gateFit(g.rank, tier.tier ?? 0),
        colorKey: g.isRedGate ? 'crimson' : meta.colorKey
      };
    }),
    signals: (() => {
      const escortCityIds = [];
      const npcStates = sim.npcStates || {};
      for (const npc of HERO_NPCS) {
        const st = npcStates[npc.id] ?? npcStates[String(npc.id)];
        if (st && Number(st.escortExpiresDay || 0) >= dayNow) {
          const cid = Number(sim.npcLocations?.[npc.id] ?? sim.npcLocations?.[String(npc.id)] ?? npc.cityId ?? 1);
          escortCityIds.push({ npcId: npc.id, npcNameVi: npc.nameVi, cityId: cid });
        }
      }
      const auction = sim.auction?.active
        ? {
          cityId: sim.auction.cityId,
          daysRemaining: Math.max(0, (sim.auction.endDay ?? dayNow) - dayNow),
          endDay: sim.auction.endDay,
          titleVi: 'Hội Đấu Giá Cửu Châu'
        }
        : null;
      const tournament = state.tournament?.active
        ? {
          cityId: state.tournament.cityId,
          kind: state.tournament.kind,
          daysRemaining: Math.max(0, (state.tournament.endDay ?? dayNow) - dayNow),
          endDay: state.tournament.endDay,
          titleVi: state.tournament.kind === 'alchemy' ? 'Đại Hội Đấu Đan' : 'Cửu Châu Luận Kiếm'
        }
        : null;
      const calamity = (sim.grandCalamity && !sim.grandCalamity.resolved)
        ? {
          cityId: sim.grandCalamity.cityId,
          kind: sim.grandCalamity.kind,
          titleVi: sim.grandCalamity.titleVi,
          severity: sim.grandCalamity.severity,
          progress: sim.grandCalamity.playerContribution || 0,
          daysRemaining: Math.max(0, (sim.grandCalamity.endDay ?? dayNow) - dayNow),
          endDay: sim.grandCalamity.endDay
        }
        : null;
      const abode = state.abode?.founded
        ? {
          cityId: state.abode.cityId,
          level: state.abode.level || 1,
          nameVi: state.abode.nameVi || 'Động Phủ Tư Gia',
          hasLoot: (state.abode.storedExp || 0) > 0 || (state.abode.storedHerbs || 0) > 0
        }
        : null;
      const sect = state.court?.founded?.nameVi
        ? { cityId: state.court.founded.cityId, nameVi: state.court.founded.nameVi }
        : null;
      const urgentGateRaw = (sim.gates || []).find((g) => g.isRedGate || ((g.expiresDay ?? dayNow) - dayNow) <= 3);
      const urgentGate = urgentGateRaw
        ? {
          id: urgentGateRaw.id,
          rank: urgentGateRaw.rank,
          rankVi: gateGrade(urgentGateRaw.rank).rankVi,
          titleVi: urgentGateRaw.titleVi,
          cityId: urgentGateRaw.anchorCityId,
          isRedGate: Boolean(urgentGateRaw.isRedGate),
          daysRemaining: Math.max(0, (urgentGateRaw.expiresDay ?? dayNow) - dayNow)
        }
        : null;
      // Letters that name a place: a call for help or a challenge. Trade offers and gate invitations need no marker of their own.
      const letters = (sim.npcProposals || [])
        .filter((p) => (p.kind === 'rescue_sos' || p.kind === 'spar_challenge') && (p.expiresDay ?? dayNow) >= dayNow)
        .map((p) => ({ id: p.id, titleVi: p.titleVi, cityId: p.cityId, daysRemaining: (p.expiresDay ?? dayNow) - dayNow }));
      return { auction, tournament, calamity, abode, sect, escortCityIds, urgentGate, letters, hunts: huntSignals(state), wounded: awaitingCare(state), jobs: jobSignals(state), leads: leadSignals(state), questClues: getActiveMapClues(state), proposalCount: (sim.npcProposals || []).length };
    })(),
    worldFeed: Array.isArray(sim.worldFeed) ? [...sim.worldFeed].slice(-6).reverse() : [],
    bookmarks: readWildBookmarks(state)
      .filter((b) => b.status === 'active' || b.status === 'auctioned')
      .map((b) => ({
        id: b.id,
        cityId: b.cityId,
        itemNameVi: b.itemNameVi,
        rarity: b.rarity,
        daysLeft: Math.max(0, b.expiresDay - (state.clock?.dayIndex ?? 0)),
        status: b.status,
      }))
  };

  if (compact) {
    return {
      kind: 'map_compact',
      ...basePayload,
      quotesKey,
      quotesReused,
      routeHazards,
      wildLairs: getWildLairsMapData(state, { compact: true }),
      mystic: {
        cultivation: cultivationDto,
        celestial: celestialDto,
        teleport,
        realms: MYSTIC_REALMS.map((realm) => ({
          id: realm.id,
          isDiscovered: Boolean(readVisit(state, realm.id)),
          cooldownDays: cooldownDays(state, realm),
          isUnlocked: (state.cultivation?.realmTier ?? 0) >= realm.minRealmTier,
          celestialBoostVi: celestialBoostVi(celestial, realm)
        }))
      }
    };
  }

  return {
    kind: 'map',
    ...basePayload,
    wildLairs: getWildLairsMapData(state, { compact: false }),
    routes: ROUTES.map((route) => {
      const hazard = hazardMap.get(routeEdgeKey(route.fromId, route.toId)) ?? null;
      const blocked = Boolean(hazard?.blocked || hazard?.isBlocked);
      return {
        fromId: route.fromId,
        toId: route.toId,
        days: route.days,
        danger: clamp((route.danger ?? 1) + (hazard?.dangerDelta || 0), 1, 5),
        kind: route.kind || 'land',
        blockedReasonVi: blocked ? (hazard.reasonVi || hazard.blockedReasonVi || 'Con đường đang bị phong ấn.') : ''
      };
    }),
    mystic: {
      canvasWidth: WORLD_CANVAS.width,
      canvasHeight: WORLD_CANVAS.height,
      originOffsetX: WORLD_CANVAS.offsetX,
      originOffsetY: WORLD_CANVAS.offsetY,
      cultivation: cultivationDto,
      celestial: celestialDto,
      realms: MYSTIC_REALMS.map((realm) => {
        const anchor = findCity(realm.anchorCitadelId);
        return {
          id: realm.id,
          code: realm.code,
          nameVi: realm.nameVi,
          nameHan: realm.nameHan,
          kind: realm.kind,
          element: realm.element,
          regionVi: realm.regionVi,
          loreVi: realm.loreVi,
          specialtyVi: realm.specialtyVi,
          minRealmTier: realm.minRealmTier,
          dangerLevel: realm.dangerLevel,
          anchorCitadelId: realm.anchorCitadelId,
          anchorCityNameVi: anchor?.nameVi ?? '',
          x: realm.x,
          y: realm.y,
          isDiscovered: Boolean(readVisit(state, realm.id)),
          cooldownDays: cooldownDays(state, realm),
          isUnlocked: (state.cultivation?.realmTier ?? 0) >= realm.minRealmTier,
          celestialBoostVi: celestialBoostVi(celestial, realm)
        };
      }),
      leyLines: LEY_LINES.map((line) => ({
        code: line.code,
        nameVi: line.nameVi,
        element: line.element,
        points: line.points.map((point) => ({ x: point.x, y: point.y }))
      })),
      teleport
    }
  };
}

