import { addDays, formatDateLong, formatDateShort, getEraTitle, getSeason, getSolarTerm, toDayIndex } from '../core/clock.js';
import { migrateSaveCodes } from '../core/code-migrate.js';
import { buildFinancialReport } from '../core/ledger.js';
import { SimError, createCampaignState, ensureCultivationState, ensureWorldSimState, getEffectiveLifespan } from '../core/state.js';
import { bloodOf } from '../core/state-utils.js';
import { CITIES, CULTIVATION_TIERS, SCENARIOS, findCity, getCelestialPhenomenon, MYSTIC_REALMS } from '../core/world-data.js';
import { ensurePlayerConstitution } from './constitutions.js';
import { readVisit } from './world/shared.js';
import { assertCommandFitsSession, assertFreeToPassTime, isHeldByEvent } from './session-guard.js';
import { SUB_STAGE_NAMES, findDaoPath, getReputationTitle } from './character-data.js';
import { refreshStoredNpcNames } from './npc-names.js';
import { SEEDS } from './economy-data.js';
import { baseExpPerDayForTier, estimateYearsToBreakthrough } from '../core/time-balance.js';
import {
  executeEconomyCommand,
  previewEconomyCommand,
  renderBankScreen,
  renderCaravanScreen,
  renderFarmScreen,
  renderItemHubScreen,
  renderMarketScreen,
  renderProfessionsScreen,
  renderWarehouseScreen,
  tickEconomyDays,
} from './economy.js';
import {
  executeCharacterPowerCommand,
  previewCharacterPowerCommand,
  renderArenaScreen,
  renderChronicleScreen,
  renderCityHubScreen,
  renderCourtScreen,
  renderDestinyScreen,
  renderLedgerScreen,
  renderNpcDirectoryScreen,
  renderRankingsScreen,
  renderReputationScreen,
  renderSocialNetworkScreen,
  tickWorldEvents,
} from './character-power.js';
import { certainFind } from './stroll-lore/index.js';
import { buildMapScene, executeWorldCommand, getStaticWorldAtlas, resolveStrollChoice, triggerStroll } from './world-mystic.js';
import { executeEspionageCommand, previewEspionageCommand, renderEspionageScreen, tickLivingWorld } from './world-sim.js';
import { executeExpansionCommand, previewExpansionCommand, renderLineageScreen, renderPlayerBankScreen, renderPlayerStallScreen, tickExpansionDays } from './expansion-screens.js';
import { tickGuildDays } from './guilds.js'; import { tickLifespanDays } from './adventures.js';
import { tickAuctionDays } from './auction-nemesis.js'; import { tickCityEconomyDay } from './world-sim/city-economy.js';
import { tickAbodeAndEventsDays, tickTournamentDay } from './abode-events.js';
import { awaitingCare, renderPartySection, tickParty } from './party.js';
import { jobBoardView, lateJobAlerts, tickJobs } from './town-jobs.js';
import { noticeNews, tickNotices } from './notices.js';
import { renderHuntsSection, tickHunts } from './hunts.js';
import { ensureInitialGates, gateGrade, refreshGateView, tickGateDays } from './gates.js';
import { checkProactiveCityEncounter, ensureInitialProposal, reconcileNpcOutreach, tickNpcInteractions } from './npc-interactions.js';
import { finalizeSessionSnapshot } from './event-beats.js';
import { currentWildSite, leaveWildSite, refreshWildView } from './wilderness.js';
import { tickTacticsAvatarQueueDays } from './tactics-avatar-queue.js';
import { readWildBookmarks, tickWildBookmarksDays } from './wild-harvest-marks.js';
import { tickNpcWealthDays } from './intel-auction.js';
import { getPastLivesView } from './reincarnation.js';
import { tickSpiritBeastsDays } from './spirit-beasts.js';
import { placeView } from './city-places.js';
import { MEDITATION_REST, recoverByRest } from './resting.js';
import { computeSocketBonuses } from './talisman-socketing.js';
import { computeWoundPenalties, ensurePuppetsState, tickWoundsDays } from './soul-puppets-wounds.js';
import { tickFlameTribDays } from './flame-tribulation.js';
import { computeHeavenlyBoardBonuses } from './heavenly-board.js';
import { renderPersonScreen } from './hubs/social-hubs.js';
import { HUB_SCREEN_IDS, executeHubCommand, previewHubCommand, renderHubScreen } from './hub-screens.js';
import { ENGINE_COMMAND_REGISTRY, espionageCombatOptions, isDomainError, resolveCommandRoute } from './engine/command-registry.js';

export { getStaticWorldAtlas };

/** Next fight the clash verdict may start without leaving the expedition. */
function clashAgainCommand(session, commandId) {
  if (!session) return null;
  const key = String(commandId ?? '').split(':').pop();
  if (session.kind === 'gate' && session.step >= 1 && session.step <= 3) {
    return key === 'skill' ? 'gate:act:skill' : 'gate:act:advance';
  }
  if (session.kind !== 'wild') return null;
  const enc = session.encounter;
  const fighting = enc && !enc.resolved && (enc.kind === 'pack' || enc.kind === 'npc_distress' || enc.guardianPending);
  if (fighting) {
    if (key === 'skill_strike') return 'wild:act:skill_strike';
    if (key === 'rescue_fight') return 'wild:act:rescue_fight';
    return 'wild:act:fight';
  }
  if (enc?.resolved && session.step < session.totalSteps) return 'wild:act:advance_deep';
  return null;
}

const ECONOMY_SCREENS = new Set([
  'market.stall',
  'market.warehouse',
  'market.bank',
  'caravan.routes',
  'cultivation.farm',
  'professions.trades',
  'content.item_hub',
]);

const CHARACTER_RENDERERS = {
  'city.hub': renderCityHubScreen,
  'player.destiny': renderDestinyScreen,
  'player.reputation': renderReputationScreen,
  'core.ledger': renderLedgerScreen,
  'npc.directory': renderNpcDirectoryScreen,
  'social.network': renderSocialNetworkScreen,
  'society.rankings': renderRankingsScreen,
  'society.chronicle': renderChronicleScreen,
  'politics.court': renderCourtScreen,
  'military.arena': (state) => {
    const screen = renderArenaScreen(state);
    return { ...screen, sections: [renderPartySection(state), renderHuntsSection(state), ...screen.sections] };
  },
};

const NAV_GROUPS = [
  {
    id: 'group.self',
    title: 'Đạo Thân',
    subtitle: 'Tu luyện, đạo pháp, hành trang & nhật trình',
    defaultScreenId: 'self.cultivation',
    screens: [
      navScreen('self.cultivation', 'Tu Luyện', 'Cảnh giới, mệnh cách & đan dược'),
      navScreen('self.arts', 'Đạo Pháp', 'Kỹ năng chiến đấu & tâm pháp'),
      navScreen('self.inventory', 'Hành Trang', 'Túi đồ hiện tại'),
      navScreen('self.journal', 'Nhật Trình', 'Sinh hoạt thành thị & nghiệp lực'),
    ],
  },
  {
    id: 'group.trade',
    title: 'Cơ Nghiệp',
    subtitle: 'Động phủ, bách nghệ & phường thị',
    defaultScreenId: 'trade.estate',
    screens: [
      navScreen('trade.estate', 'Động Phủ', 'Động phủ, linh mạch, linh điền & khố tàng'),
      navScreen('trade.crafts', 'Bách Nghệ', 'Luyện chế, ủy thác, thu thập & công hội'),
      navScreen('trade.bazaar', 'Phường Thị', 'Mua bán, đấu giá, bày sạp & linh chu'),
    ],
  },
  {
    id: 'group.social',
    title: 'Nhân Duyên',
    subtitle: 'Anh hùng, thư tín & gia tộc',
    defaultScreenId: 'social.heroes',
    screens: [
      navScreen('social.heroes', 'Anh Hùng', 'Gặp gỡ, đàm đạo & chiêu mộ'),
      navScreen('social.letters', 'Thư Tín', 'Hộp thư cố nhân, môn đồ & tuyệt kỹ'),
      navScreen('lineage.family', 'Gia Tộc', 'Đạo lữ & truyền nhân'),
    ],
  },
  {
    id: 'group.adventure',
    title: 'Lịch Luyện',
    subtitle: 'Huyền cảnh & lôi đài trừ yêu',
    defaultScreenId: 'world.realms',
    screens: [
      navScreen('world.realms', 'Huyền Cảnh', 'Danh mục bí cảnh & tọa thiền'),
      navScreen('military.arena', 'Trừ Yêu', 'Lệnh truy nã & yêu vương các phương'),
    ],
  },
  {
    id: 'group.world',
    title: 'Thiên Hạ',
    subtitle: 'Thiên cơ, tông môn & phong vân',
    defaultScreenId: 'society.espionage',
    screens: [
      navScreen('society.espionage', 'Thiên Cơ', 'Đại kiếp, dị tượng & tranh đoạt linh mạch'),
      navScreen('politics.court', 'Tông Môn', 'Phẩm trật & bổng lộc tông phái'),
      navScreen('world.chronicle', 'Phong Vân', 'Bảng xếp hạng & biên niên thiên hạ'),
    ],
  },
];

function computeBadges(state) {
  const sim = reconcileNpcOutreach(state);
  const tierIdx = state.cultivation?.realmTier ?? 0;
  const tier = CULTIVATION_TIERS.find((item) => item.tier === tierIdx) ?? CULTIVATION_TIERS[0];
  const canBreakthrough = tier.tier < 5 && (state.cultivation?.cultivationExp ?? 0) >= tier.expMax;
  const unclaimedLetters = (sim.letters || []).filter((l) => !l.claimed).length;
  const activeWars = (sim.wars || []).length;
  const cityId = state.player?.currentCityId ?? 1;
  const dayIndex = state.clock?.dayIndex ?? 0;
  const readyFarms = (state.farms || []).filter((p) => {
    if (p.cityId !== cityId || !p.seedId || p.plantedDayIndex == null) return false;
    const grown = Math.max(0, dayIndex - p.plantedDayIndex);
    const seed = SEEDS.find((s) => s.id === p.seedId);
    const baseGrow = seed?.growDays ?? 6;
    const need = Math.max(2, baseGrow - Math.min(3, p.waterCount || 0));
    return grown >= need;
  }).length;
  const abodeReady = state.abode?.founded && ((state.abode.storedExp || 0) > 0 || (state.abode.storedHerbs || 0) > 0) ? 1 : 0;
  const dayNow = state.clock?.dayIndex ?? 0;
  const urgentGates = (sim.gates || []).filter((g) => g.isRedGate || ((g.expiresDay ?? dayNow) - dayNow) <= 3).length;
  const activeProposals = (sim.npcProposals || []).filter((p) => (p.expiresDay ?? dayNow) >= dayNow).length;
  return {
    'self.cultivation': canBreakthrough ? 1 : 0,
    'social.letters': unclaimedLetters + activeProposals,
    'society.espionage': activeWars + (sim.grandCalamity && !sim.grandCalamity.resolved ? 1 : 0),
    'trade.bazaar': sim.auction?.active ? 1 : 0,
    'trade.estate': readyFarms + abodeReady,
    'world.realms': urgentGates,
    'world.chronicle': state.tournament?.active && !state.tournament?.participated ? 1 : 0,
  };
}

function navScreen(id, title, subtitle) {
  return { id, title, subtitle, isUnlocked: true, lockCondition: '', advice: '', badgeCount: 0 };
}

function clampAdvance(days) {
  const requested = Math.trunc(Number(days));
  if (!Number.isFinite(requested)) return 1;
  return Math.min(30, Math.max(1, requested));
}

function shiftClock(state, days) {
  const next = addDays(state.clock, days);
  state.clock.year = next.year;
  state.clock.month = next.month;
  state.clock.day = next.day;
  state.clock.dayIndex = toDayIndex(next);
}

function syncTurn(state) {
  if (state.clock.startDayIndex == null) return;
  state.clock.turn = state.clock.dayIndex - state.clock.startDayIndex + 1;
}

function refreshVitals(state, days) {
  const player = state.player;
  player.stamina = Math.min(player.maxStamina ?? player.stamina ?? 0, (player.stamina ?? 0) + 3 * days);
  player.fatigue = Math.max(0, (player.fatigue ?? 0) - days);
}

function renderWorldMapScreen(state) {
  const sim = ensureWorldSimState(state);
  const alerts = [];
  const city = findCity(state.player.currentCityId);
  const urgentGate = (sim.gates || []).find((g) => g.isRedGate || ((g.expiresDay ?? (state.clock?.dayIndex ?? 0)) - (state.clock?.dayIndex ?? 0)) <= 3);
  if (urgentGate) {
    const left = Math.max(0, (urgentGate.expiresDay ?? 0) - (state.clock?.dayIndex ?? 0));
    alerts.push({ message: `Liệt Phùng khẩn: ${urgentGate.titleVi} (${gateGrade(urgentGate.rank).rankVi}, còn ${left} ngày)!`, level: 'Warning', screenId: 'world.realms' });
  }
  const sky = getCelestialPhenomenon(state.clock.dayIndex ?? 0);
  alerts.push({ message: sky.summaryVi ?? sky.nameVi, level: 'Info', screenId: 'world.map' });
  const season = getSeason(state.clock.month);
  return {
    screenId: 'world.map',
    title: 'Bản Đồ',
    statusLine: `${city?.nameVi ?? 'Vô danh thành'} · ${sky.nameVi}`,
    recommendation: 'Chọn thành trên bản đồ để lên đường, hoặc bước vào bí cảnh khi cảnh giới đã đủ.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: [
      { label: 'Thành', value: city?.nameVi ?? '', hint: city?.regionVi ?? '', tone: 'Neutral' },
      { label: 'Mùa', value: season.label, hint: getSolarTerm(state.clock), tone: 'Neutral' },
      { label: 'Thiên tượng', value: sky.nameVi, hint: `${sky.daysRemaining} ngày nữa đổi`, tone: 'Positive' },
      { label: 'Mệt', value: String(state.player.fatigue ?? 0), hint: 'Đường xa ngốn khí huyết', tone: (state.player.fatigue ?? 0) >= 70 ? 'Warning' : 'Neutral' },
    ],
    alerts,
    commands: [],
    sections: [],
  };
}

function hudAlerts(state) {
  const alerts = [];
  const sim = reconcileNpcOutreach(state);
  const tierIdx = state.cultivation?.realmTier ?? 0;
  const tier = CULTIVATION_TIERS.find((item) => item.tier === tierIdx) ?? CULTIVATION_TIERS[0];
  if (tier.tier < 5 && (state.cultivation?.cultivationExp ?? 0) >= tier.expMax) {
    alerts.push({ group: 'self', message: 'Tu Vi đã viên mãn, có thể đột phá cảnh giới.', level: 'Info', screenId: 'self.cultivation' });
  }
  if ((state.player.fatigue ?? 0) >= 70) {
    alerts.push({ group: 'self', message: 'Mệt mỏi đè kinh mạch. Hãy nghỉ trước khi trừ yêu.', level: 'Warning', screenId: 'self.journal' });
  }
  if ((state.player.stamina ?? 0) <= 35) {
    alerts.push({ group: 'self', message: 'Thể lực sắp cạn.', level: 'Warning', screenId: 'self.journal' });
  }
  if ((state.bank?.debt ?? 0) > (state.bank?.creditLimit ?? 1500)) {
    alerts.push({ group: 'estate', message: `Nợ Vạn Bảo Lâu quá hạn mức (${state.bank.debt}/${state.bank.creditLimit ?? 1500}), mỗi tháng sẽ xiết 15% Linh Khố!`, level: 'Warning', screenId: 'trade.estate' });
  }
  const dayForBm = state.clock?.dayIndex ?? 0;
  const urgentBm = readWildBookmarks(state).find((b) => b.status === 'active' && b.expiresDay - dayForBm <= 5 && b.expiresDay >= dayForBm);
  if (urgentBm) {
    alerts.push({ group: 'estate', message: `Mật tọa ${urgentBm.itemNameVi} tại ${urgentBm.cityNameVi} sắp bị tu sĩ khác dò ra (còn ${Math.max(0, urgentBm.expiresDay - dayForBm)} ngày)!`, level: 'Warning', screenId: 'trade.crafts' });
  }
  if ((state.cultivation?.heartDemon ?? 0) >= 35) {
    alerts.push({ group: 'self', message: `Tâm ma đã lên ${state.cultivation.heartDemon}, đột phá lúc này rất dễ hỏng.`, level: 'Warning', screenId: 'self.cultivation' });
  }
  if (state.abode?.founded && ((state.abode.storedExp || 0) > 0 || (state.abode.storedHerbs || 0) > 0)) {
    alerts.push({ group: 'estate', message: `${state.abode.nameVi || 'Động Phủ'} có thu hoạch đang chờ.`, level: 'Info', screenId: 'trade.estate', cityId: state.abode.cityId });
  }
  const boardBonuses = computeHeavenlyBoardBonuses(state);
  const woundPenalties = computeWoundPenalties(state, { mitigationPct: boardBonuses.woundMitigationPct });
  if (woundPenalties.count > 0) {
    alerts.push({
      group: 'self',
      message: `Đạo thương chưa lành (${woundPenalties.count}): -${woundPenalties.combatPenaltyPct}% chiến lực, -${woundPenalties.expPenaltyPct}% tu luyện.`,
      level: 'Warning',
      screenId: 'self.cultivation',
    });
  }
  const pendingSoul = ensurePuppetsState(state).pendingSoul;
  if (pendingSoul && (pendingSoul.expiresDay ?? -1) >= (state.clock?.dayIndex ?? 0)) {
    alerts.push({
      group: 'estate',
      message: `Tàn hồn ${pendingSoul.nameVi} chưa luyện hóa! Mở Trừ Yêu để luyện Hồn Khôi.`,
      level: 'Info',
      screenId: 'military.arena',
    });
  }
  if (state.activeSession) {
    alerts.push({ group: 'pending', message: `Đang có sự kiện dở dang: ${state.activeSession.titleVi}.`, level: 'Warning', screenId: 'self.cultivation' });
  }
  const life = getEffectiveLifespan(state);
  if (life.remainingYears <= 15) {
    alerts.push({ group: 'self', message: `Thọ nguyên còn ${life.remainingYears} năm! Hãy đột phá hoặc truyền thừa tại Gia Tộc.`, level: 'Warning', screenId: 'lineage.family' });
  }
  if (sim.auction?.active) {
    alerts.push({ group: 'event', message: `Hội Đấu Giá Cửu Châu đang mở tại ${findCity(sim.auction.cityId)?.nameVi ?? ''}!`, level: 'Info', screenId: 'trade.bazaar', cityId: sim.auction.cityId });
  }
  if (state.tournament?.active && !state.tournament?.participated) {
    alerts.push({ group: 'event', message: `${state.tournament.kind === 'alchemy' ? 'Đại Hội Đấu Đan' : 'Cửu Châu Luận Kiếm'} đang khai mạc tại ${findCity(state.tournament.cityId)?.nameVi ?? ''}!`, level: 'Info', screenId: 'world.chronicle', cityId: state.tournament.cityId });
  }
  if (sim.grandCalamity && !sim.grandCalamity.resolved) {
    alerts.push({ group: 'event', message: `Đại Kiếp: ${sim.grandCalamity.titleVi} (${sim.grandCalamity.playerContribution || 0}/100)!`, level: 'Warning', screenId: 'society.espionage', cityId: sim.grandCalamity.cityId });
  }
  const dayNow = state.clock?.dayIndex ?? 0;
  const escortPending = Object.entries(sim.npcStates || {}).find(([, st]) => Number(st?.escortExpiresDay || 0) >= dayNow);
  if (escortPending) {
    alerts.push({ group: 'people', message: 'Có danh sĩ gửi thư mời bạn hộ pháp độ kiếp (+35 Ân Tình)!', level: 'Info', screenId: 'social.heroes' });
  }
  if (sim.wars?.length > 0) {
    const w = sim.wars[0];
    const cityName = findCity(w.targetCityId)?.nameVi ?? `#${w.targetCityId}`;
    alerts.push({ group: 'event', message: `Tông môn đang tranh linh mạch ở ${cityName}${sim.wars.length > 1 ? ` và ${sim.wars.length - 1} nơi khác` : ''}.`, level: 'Warning', screenId: 'society.espionage', cityId: w.targetCityId });
  }
  const unreadLetters = (sim.letters || []).filter((l) => !l.claimed).length;
  if (unreadLetters > 0) {
    alerts.push({ group: 'people', message: `Có ${unreadLetters} bức thư & quà cố nhân chưa nhận.`, level: 'Info', screenId: 'social.letters' });
  }
  const urgentProp = (sim.npcProposals || []).find((p) => (p.kind === 'rescue_sos' || p.kind === 'gate_coop') && (p.expiresDay ?? dayNow) >= dayNow);
  if (urgentProp) {
    alerts.push({ group: 'people', message: `Lời mời khẩn: ${urgentProp.titleVi}!`, level: urgentProp.kind === 'rescue_sos' ? 'Warning' : 'Info', screenId: 'social.letters' });
  }
  for (const wound of awaitingCare(state)) {
    alerts.push({ group: 'people', message: `${wound.nameVi} bị thương vì giúp ngươi, còn ${wound.daysRemaining} ngày để lo thuốc.`, level: 'Warning', screenId: 'military.arena' });
  }
  for (const message of lateJobAlerts(state)) alerts.push({ group: 'pending', message, level: 'Warning', screenId: 'world.map' });
  for (const news of noticeNews(state)) {
    alerts.push({ group: 'event', message: news.textVi, level: 'Info', screenId: news.screenId });
  }
  if (state.pendingStroll) {
    alerts.push({ group: 'pending', message: 'Một duyên dạo phố còn treo, chưa chọn xong.', level: 'Info', screenId: 'self.journal' });
  }
  const find = certainFind(state, findCity(state.player.currentCityId));
  if (find) {
    alerts.push({ group: 'event', message: `Có điều lạ ngay tại ${findCity(state.player.currentCityId).nameVi}. Hãy Du ngoạn một vòng.`, level: 'Info', screenId: 'world.chronicle' });
  }
  const urgentGate = (sim.gates || []).find((g) => g.isRedGate || ((g.expiresDay ?? (state.clock?.dayIndex ?? 0)) - (state.clock?.dayIndex ?? 0)) <= 3);
  if (urgentGate) {
    const left = Math.max(0, (urgentGate.expiresDay ?? 0) - (state.clock?.dayIndex ?? 0));
    alerts.push({ group: 'event', message: `Liệt Phùng khẩn: ${urgentGate.titleVi} (${gateGrade(urgentGate.rank).rankVi}, còn ${left} ngày)!`, level: 'Warning', screenId: 'world.realms', gateId: urgentGate.id });
  }
  const sky = getCelestialPhenomenon(state.clock.dayIndex ?? 0);
  alerts.push({ group: 'sky', message: `${sky.nameVi}: ${sky.bonusSummaryVi ?? sky.summaryVi ?? ''} (còn ${sky.daysRemaining} ngày)`, level: 'Info', screenId: 'world.realms' });
  return alerts;
}

export function getScenariosDto() {
  return SCENARIOS.map((scenario) => ({
    code: scenario.code,
    name: scenario.name,
    description: scenario.description,
    startDate: scenario.startDate ? { ...scenario.startDate } : null,
    year: scenario.year,
    suggestedCityCode: scenario.suggestedCityCode,
    suggestedCityName: scenario.suggestedCityName,
    factions: (scenario.factions ?? []).map((faction) => ({
      id: faction.id,
      name: faction.name,
      color: faction.color,
    })),
  }));
}

export class SimEngine {
  constructor(state) {
    if (!state || typeof state !== 'object') throw new SimError('state.invalid', 'Chiến dịch không hợp lệ.');
    this.state = state;
  }

  static createNew({ campaignId, name, scenarioCode, seed, gender = 'male', startCityId = null } = {}) {
    const state = createCampaignState({ campaignId, name, scenarioCode, seed, gender, startCityId });
    state.meta.seed = seed;
    ensurePlayerConstitution(state);
    refreshStoredNpcNames(state);
    ensureInitialGates(state);
    ensureInitialProposal(state);
    tickHunts(state);
    return new SimEngine(state);
  }

  static fromSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') throw new SimError('state.invalid', 'Ảnh chiến dịch không hợp lệ.');
    const state = JSON.parse(JSON.stringify(snapshot));
    // In-memory snapshots may be edited after stamping (tests, tools), so always rewrite here.
    migrateSaveCodes(state, { force: true });
    refreshStoredNpcNames(state);
    return new SimEngine(state);
  }

  /** Hydrate from stored save JSON with a single parse; current-schema saves skip the code rewrite. */
  static fromJson(jsonText) {
    if (typeof jsonText !== 'string') throw new SimError('state.invalid', 'Dữ liệu chiến dịch không hợp lệ.');
    let state;
    try {
      state = JSON.parse(jsonText);
    } catch {
      throw new SimError('state.invalid', 'Dữ liệu chiến dịch bị hỏng.');
    }
    if (!state || typeof state !== 'object') throw new SimError('state.invalid', 'Ảnh chiến dịch không hợp lệ.');
    migrateSaveCodes(state);
    refreshStoredNpcNames(state);
    return new SimEngine(state);
  }

  serialize() {
    return JSON.parse(JSON.stringify(this.state));
  }

  toJson() {
    return JSON.stringify(this.state);
  }

  getHudState() {
    reconcileNpcOutreach(this.state);
    const state = this.state;
    const city = findCity(state.player.currentCityId);
    const season = getSeason(state.clock.month);
    const reputation = getReputationTitle(state.player.fame ?? 0);
    const hudCultivation = ensureCultivationState(state);
    const hudTier = CULTIVATION_TIERS.find((t) => t.tier === (hudCultivation.realmTier ?? 0)) ?? CULTIVATION_TIERS[0];
    const dayIndex = state.clock?.dayIndex ?? 0;
    const expPool = Math.trunc(hudCultivation.experiencePoints ?? 100);
    const canBreakthrough = hudTier.tier < 5 && (hudCultivation.cultivationExp ?? 0) >= (hudTier.expMax ?? 100);
    const activeJob = (state.jobs?.active ?? []).find((job) => job && job.status !== 'completed');
    const guideComplete = Boolean(state.starterRewardClaimed);
    const urgentGate = (state.worldSim?.gates ?? []).find((gate) => gate.isRedGate || ((gate.expiresDay ?? dayIndex) - dayIndex) <= 3);
    const calamity = state.worldSim?.grandCalamity;
    const auction = state.worldSim?.auction;
    const tornHud = {
      vitalRates: { expPerDay: baseExpPerDayForTier(hudTier.tier), staminaRegen: 3, fatigueDecay: 1, expFull: canBreakthrough, poolFull: expPool >= 100 },
      statusBadges: [
        ...(state.cooking?.activeMeal && (state.cooking.activeMeal.expiresDayIndex ?? -1) >= dayIndex ? [{ code: 'meal', labelVi: 'Dưỡng thực', tone: 'good', tipVi: 'Dược thiện đang phát huy hiệu lực.' }] : []),
        ...(Array.isArray(state.wounds) && state.wounds.length > 0 ? [{ code: 'wounds', labelVi: 'Đạo thương', tone: 'danger', tipVi: 'Đạo thương chưa khỏi, cần điều dưỡng.' }] : []),
        ...((state.player?.fatigue ?? 0) >= 70 ? [{ code: 'fatigue', labelVi: 'Mệt mỏi', tone: 'warn', tipVi: 'Nên nghỉ ngơi để hồi phục.' }] : []),
        ...((hudCultivation.heartDemon ?? 0) >= 20 ? [{ code: 'heart_demon', labelVi: 'Tâm ma', tone: 'danger', tipVi: 'Tâm ma đang quấy nhiễu đạo tâm.' }] : []),
        ...(auction?.active && auction.cityId === state.player.currentCityId ? [{ code: 'auction', labelVi: 'Đấu giá', tone: 'good', tipVi: 'Hội đấu giá đang mở tại thành này.' }] : []),
        ...(state.tournament?.active && state.tournament.cityId === state.player.currentCityId ? [{ code: 'tournament', labelVi: 'Đại hội', tone: 'good', tipVi: 'Đại hội đang diễn ra tại thành này.' }] : []),
        ...(calamity && !calamity.resolved && calamity.cityId === state.player.currentCityId ? [{ code: 'grand_calamity', labelVi: 'Đại kiếp', tone: 'danger', tipVi: 'Đại kiếp đang giáng xuống thành này.' }] : []),
        ...(state.abode?.founded && state.abode?.ward ? [{ code: 'abode_ward', labelVi: 'Hộ trận', tone: 'good', tipVi: 'Hộ trận động phủ đang hoạt động.' }] : []),
      ].slice(0, 6),
      activeMission: activeJob ? { labelVi: activeJob.titleVi ?? activeJob.nameVi ?? 'Ủy thác trong thành', targetScreenId: 'town.jobs', cityId: activeJob.cityId ?? state.player.currentCityId }
        : !guideComplete ? { labelVi: 'Tiếp tục Đạo Lộ Tân Thủ', targetScreenId: 'world.chronicle', cityId: state.player.currentCityId }
          : urgentGate ? { labelVi: urgentGate.titleVi ?? 'Liệt Phùng khẩn cấp', targetScreenId: 'world.map', cityId: urgentGate.cityId ?? state.player.currentCityId }
            : calamity && !calamity.resolved ? { labelVi: calamity.titleVi ?? 'Đại Kiếp', targetScreenId: 'society.espionage', cityId: calamity.cityId ?? state.player.currentCityId }
              : null,
    };
    state.player.reputationTier = reputation.tier;
    return {
      tornHud,
      hasActiveSave: true,
      campaignId: state.meta?.campaignId ?? null,
      campaignName: state.meta?.name ?? '',
      playerName: state.player?.name ?? '',
      gender: state.player?.gender ?? 'male',
      honorificVi: state.player?.honorificVi ?? ((state.player?.gender === 'female') ? 'Tiên Tử' : 'Đạo Hữu'),
      currentCityId: state.player.currentCityId,
      currentCityName: city?.nameVi ?? 'Vô danh thành',
      wildSiteNameVi: currentWildSite(state)?.nameVi ?? '',
      regionName: city?.regionVi ?? '',
      dateShort: formatDateShort(state.clock),
      dateLong: formatDateLong(state.clock),
      seasonKey: season.key,
      seasonLabel: season.label,
      eraTitle: getEraTitle(state.clock.year),
      year: state.clock.year,
      month: state.clock.month,
      day: state.clock.day,
      turn: state.clock.turn ?? 1,
      liquidCash: state.ledger?.liquid ?? 0,
      totalBalance: (state.ledger?.liquid ?? 0) + (state.ledger?.safe ?? 0),
      safeCash: state.ledger?.safe ?? 0,
      stamina: state.player.stamina ?? 0,
      maxStamina: state.player.maxStamina ?? 0,
      hp: state.player.hp ?? state.player.stamina ?? 0,
      maxHp: state.player.maxHp ?? state.player.maxStamina ?? 0,
      fatigue: state.player.fatigue ?? 0,
      fame: state.player.fame ?? 0,
      reputationTier: reputation.tier,
      reputationTitle: reputation.titleVi,
      lifespan: (() => {
        const lifespan = getEffectiveLifespan(state);
        const cultivation = ensureCultivationState(state);
        const yearsToBreakthrough = estimateYearsToBreakthrough({ cultivation, lifespan }, baseExpPerDayForTier(cultivation.realmTier));
        return { ...lifespan, yearsToBreakthrough };
      })(),
      cultivation: (() => {
        const c = ensureCultivationState(state);
        const tier = CULTIVATION_TIERS.find((t) => t.tier === (c.realmTier ?? 0)) ?? CULTIVATION_TIERS[0];
        const maxSpiritQi = (tier.maxQi ?? 30) + Math.max(0, Math.trunc(c.maxQiBonus || 0)) + Math.max(0, Math.trunc(c.methodQiBonus || 0)) + Math.max(0, Math.trunc(c.workshopQiBonus || 0));
        const dao = c.daoPath ? findDaoPath(c.daoPath) : null;
        return {
          realmTier: tier.tier,
          realmNameVi: tier.nameVi,
          subStageNameVi: SUB_STAGE_NAMES[c.subStage] ?? 'Sơ Kỳ',
          cultivationExp: c.cultivationExp ?? 0,
          nextTierExp: tier.expMax ?? 100,
          canBreakthrough: tier.tier < 5 && (c.cultivationExp ?? 0) >= (tier.expMax ?? 100),
          spiritQi: c.spiritQi ?? 0,
          maxSpiritQi,
          foundation: c.foundation ?? 0,
          realmsVisited: MYSTIC_REALMS.filter((realm) => readVisit(state, realm.id)).length,
          totalRealms: MYSTIC_REALMS.length,
          experiencePoints: Math.max(0, Math.min(100, Math.trunc(c.experiencePoints ?? 100))),
          maxExperiencePoints: 100,
          daoPathNameVi: dao?.nameVi ?? '',
        };
      })(),
      exploration: (() => {
        const sim = ensureWorldSimState(state);
        const cnt = Array.isArray(sim.discoveredCityIds) ? new Set(sim.discoveredCityIds.map(Number)).size : 1;
        return { discoveredCount: cnt, totalCities: CITIES.length };
      })(),
      starterGuide: (() => {
        const tradedDone = (state.ledger?.entries || []).some((e) => {
          const jc = String(e.journalCode || e.code || '').toUpperCase();
          return jc.startsWith('MARKET.') || jc.startsWith('STALL.');
        });
        const mysticDone = Object.keys(state.mysticVisits || {}).length > 0 || (state.cultivation?.cultivationExp ?? 0) > 0;
        const socialOrArenaDone = Object.keys(state.social?.affinity || {}).length > 0 || (state.arena?.wins ?? 0) > 0;
        const doneCount = (tradedDone ? 1 : 0) + (mysticDone ? 1 : 0) + (socialOrArenaDone ? 1 : 0);
        const completed = Boolean(state.starterRewardClaimed);
        const expPool = Math.trunc(state.cultivation?.experiencePoints ?? 100);
        let hintVi = '';
        if (!mysticDone) hintVi = 'Bấm [Bế quan] để tích lũy Tu Vi, hoặc mở một Huyền Cảnh / Liệt Phùng trên bản đồ.';
        else if (!tradedDone) hintVi = 'Mở [Cơ Nghiệp → Phường Thị] để mua bán chuyến hàng đầu tiên và nhận thêm Lịch luyện.';
        else if (!socialOrArenaDone) hintVi = 'Mở [Nhân Duyên] gặp gỡ danh sĩ hoặc nhận lời mời tương tác để kết ân tình.';
        else if (!completed) hintVi = 'Đủ 3 bước Đạo Lộ Tân Thủ! Mở [Đạo Thân → Nhật Trình] để nhận thưởng 150 linh thạch.';
        else if (expPool < 20) hintVi = 'Lịch luyện sắp cạn khiến bế quan chậm! Hãy du hành tới vùng sương mù, phong ấn Liệt Phùng hoặc giao thương.';
        else hintVi = 'Chọn thành trên bản đồ để mở đường đi, khám phá vùng sương mù và nâng cấp Động Phủ.';
        return { doneCount, completed, canClaim: doneCount >= 3 && !completed, hintVi };
      })(),
      session: state.activeSession || null,
      worldFeed: Array.isArray(state.worldSim?.worldFeed) ? [...state.worldSim.worldFeed].slice(-5).reverse() : [],
      activeProposalsCount: Array.isArray(state.worldSim?.npcProposals)
        ? state.worldSim.npcProposals.filter((p) => (p.expiresDay ?? (state.clock?.dayIndex ?? 0)) >= (state.clock?.dayIndex ?? 0)).length
        : 0,
      alerts: hudAlerts(state),
      navGroups: (() => {
        const badges = computeBadges(state);
        return NAV_GROUPS.map((group) => {
          const screens = group.screens.map((screen) => ({
            ...screen,
            badgeCount: badges[screen.id] ?? 0,
          }));
          return {
            ...group,
            badgeCount: screens.reduce((sum, s) => sum + s.badgeCount, 0),
            screens,
          };
        });
      })(),
    };
  }

  getMapScene(recommendation = null, options = {}) {
    reconcileNpcOutreach(this.state);
    return buildMapScene(this.state, recommendation, options);
  }

  getScreen(screenId) {
    ensurePlayerConstitution(this.state);
    reconcileNpcOutreach(this.state);
    const id = String(screenId ?? '').trim();
    if (id === 'world.map') return renderWorldMapScreen(this.state);
    if (HUB_SCREEN_IDS.has(id)) return renderHubScreen(this.state, id);
    if (id.startsWith('social.person:')) return renderPersonScreen(this.state, Number(id.split(':')[1]));
    if (CHARACTER_RENDERERS[id]) return CHARACTER_RENDERERS[id](this.state);
    if (id === 'society.espionage') return renderEspionageScreen(this.state);
    if (id === 'market.player_stall') return renderPlayerStallScreen(this.state);
    if (id === 'market.player_bank') return renderPlayerBankScreen(this.state);
    if (id === 'lineage.family') return renderLineageScreen(this.state);
    if (id === 'market.stall') return renderMarketScreen(this.state);
    if (id === 'market.warehouse') return renderWarehouseScreen(this.state);
    if (id === 'market.bank') return renderBankScreen(this.state);
    if (id === 'caravan.routes') return renderCaravanScreen(this.state);
    if (id === 'cultivation.farm') return renderFarmScreen(this.state);
    if (id === 'professions.trades') return renderProfessionsScreen(this.state);
    if (id === 'content.item_hub') return renderItemHubScreen(this.state);
    throw new SimError('screen.not_found', `Không có màn ${id}.`);
  }

  previewCommand(screenId, commandId, quantity = 1) {
    const id = String(screenId ?? '').trim();
    const route = resolveCommandRoute(ENGINE_COMMAND_REGISTRY, commandId);
    if (route?.preview) return route.preview(commandId, { state: this.state, quantity });
    if (HUB_SCREEN_IDS.has(id)) return previewHubCommand(this.state, id, commandId, quantity);
    if (id === 'social.network' && String(commandId || '').startsWith('claim_letter:')) {
      return previewEspionageCommand(this.state, commandId, quantity);
    }
    if (ECONOMY_SCREENS.has(id)) return previewEconomyCommand(this.state, id, commandId, quantity);
    if (id === 'society.espionage') return previewEspionageCommand(this.state, commandId, quantity);
    if (id === 'market.player_stall' || id === 'market.player_bank' || id === 'lineage.family') {
      return previewExpansionCommand(this.state, id, commandId, quantity);
    }
    if (CHARACTER_RENDERERS[id]) return previewCharacterPowerCommand(this.state, id, commandId, quantity);
    if (id === 'world.map') return `Lệnh ${commandId} đi theo lộ trình và thiên tượng. Thể lực cùng linh thạch sẽ bị trừ khi rời thành.`;
    throw new SimError('screen.not_found', `Không có màn ${id}.`);
  }

  executeCommand(screenId, commandId, quantity = null, options = {}) {
    const includeMap = options?.includeMap !== false;
    const mapOpts = options?.mapMode === 'compact' ? { compact: true, quotesKey: options?.quotesKey || null } : null;
    const before = this.state.clock?.dayIndex ?? 0;
    const prevSession = this.state.activeSession ? JSON.parse(JSON.stringify(this.state.activeSession)) : null;
    const prevSessionJson = prevSession ? JSON.stringify(prevSession) : null;
    try {
      const verb = String(commandId ?? '').split(':')[0];
      if (this.state.reincarnation?.pendingDeath && verb !== 'reincarnate') {
        throw new SimError('life.ended', 'Thọ nguyên hoặc tính mệnh đã tận, hãy hoàn tất Luân Hồi.');
      }
      assertCommandFitsSession(this.state, commandId);
      const bloodBefore = bloodOf(this.state).value;
      const result = this.#dispatch(screenId, commandId, quantity);
      const bloodAfter = bloodOf(this.state);
      const settled = this.#applyElapsed(before, result?.daysAdvanced ?? 0, false);
      if (String(screenId ?? '').trim() === 'world.map' && (verb === 'travel' || verb === 'teleport')) {
        checkProactiveCityEncounter(this.state, { trigger: 'travel' });
      }
      const completedSession = prevSession && !this.state.activeSession
        ? finalizeSessionSnapshot(prevSession, {
          verdictVi: result?.message ?? '',
          rewardVi: result?.rewardVi ?? '',
          tone: result?.verdictTone ?? 'positive',
        })
        : null;
      const sessionUpdated = Boolean(this.state.activeSession)
        && (Boolean(result?.resumed) || !prevSessionJson || JSON.stringify(this.state.activeSession) !== prevSessionJson);
      this.#touch();
      return {
        ...this.#ok(result?.message ?? '', settled, screenId, includeMap, mapOpts),
        completedSession,
        sessionUpdated,
        clash: result?.clash
          ? {
            ...result.clash,
            playerBlood: { before: bloodBefore, after: Math.min(bloodBefore, bloodAfter.value), max: bloodAfter.max },
            againCommand: clashAgainCommand(this.state.activeSession, commandId),
            bagUses: this.state.activeSession?.bagUses ?? [],
            pillScreenId: this.state.activeSession?.kind === 'wild' ? 'world.chronicle' : 'world.realms',
            pillPrefix: this.state.activeSession?.kind === 'wild' ? 'wild:act:pill:' : 'gate:act:pill:',
          }
          : null,
        dialogue: result?.dialogue ?? null,
        newMessages: result?.newMessages ?? null,
        place: result?.placeKind ? placeView(this.state, result.placeKind) : null,
        haggle: result?.haggle ?? null,
        notice: result?.notice ?? null,
        jobs: result?.showsJobs ? jobBoardView(this.state) : null,
        lifeSummary: result?.lifeSummary ?? (verb === 'reincarnate' && result?.ok ? this.state.reincarnation?.pendingDeath : null) ?? settled.lifeSummary ?? null,
        reincarnationView: verb === 'reincarnate' || settled.lifeSummary ? getPastLivesView(this.state) : null,
      };
    } catch (error) {
      if (!isDomainError(error)) throw error;
      return this.#fail(error, screenId, includeMap, mapOpts);
    }
  }

  advanceDays(days = 1, options = {}) {
    const includeMap = options?.includeMap !== false;
    const mapOpts = options?.mapMode === 'compact' ? { compact: true, quotesKey: options?.quotesKey || null } : null;
    const targetScreenId = options?.activeScreenId || 'city.hub';
    const count = clampAdvance(days);
    const before = this.state.clock.dayIndex ?? 0;
    try {
      assertFreeToPassTime(this.state);
      const settled = this.#applyElapsed(before, count, true);
      if (count === 1) {
        checkProactiveCityEncounter(this.state, { trigger: 'day' });
      }
      this.#touch();
      const clipped = Math.trunc(Number(days)) !== count ? ' Mỗi lần chỉ đẩy từ 1 đến 30 ngày.' : '';
      const message = `Thiên thời chuyển ${count} ngày. ${getSolarTerm(this.state.clock)} · ${getEraTitle(this.state.clock.year)}.${clipped}`;
      return this.#ok(message, settled, targetScreenId, includeMap, mapOpts);
    } catch (error) {
      if (!isDomainError(error)) throw error;
      return this.#fail(error, targetScreenId, includeMap, mapOpts);
    }
  }

  rest(options = {}) {
    if (isHeldByEvent(this.state)) return this.advanceDays(1, options); // refuses, and nothing has healed yet
    const socketBonuses = computeSocketBonuses(this.state);
    recoverByRest(this.state, MEDITATION_REST);
    const result = this.advanceDays(1, options);
    if (!result.ok) return result;
    const resNote = socketBonuses.hasResonance ? ` (${socketBonuses.resonanceNameVi} tịnh tâm)` : '';
    return {
      ...result,
      message: `Ngươi tĩnh tọa một ngày. Thể lực trở lại, mệt mỏi và tâm ma lắng xuống${resNote}.`,
    };
  }

  stroll(options = {}) {
    const includeMap = options?.includeMap !== false;
    const mapOpts = options?.mapMode === 'compact' ? { compact: true, quotesKey: options?.quotesKey || null } : null;
    const before = this.state.clock?.dayIndex ?? 0;
    try {
      assertFreeToPassTime(this.state);
      leaveWildSite(this.state);
      const outcome = triggerStroll(this.state);
      if (!outcome || typeof outcome !== 'object') throw new SimError('stroll.failed', 'Dạo phố không thành.');
      this.#applyElapsed(before, outcome.daysAdvanced ?? 0, false);
      this.#touch();
      return { ...outcome, state: this.getHudState(), map: includeMap ? this.#mapOrNull(mapOpts) : null };
    } catch (error) {
      if (!isDomainError(error)) throw error;
      return this.#strollFail(error);
    }
  }

  resolveStrollChoice(choiceKey, param = null, options = {}) {
    const includeMap = options?.includeMap !== false;
    const mapOpts = options?.mapMode === 'compact' ? { compact: true, quotesKey: options?.quotesKey || null } : null;
    const before = this.state.clock?.dayIndex ?? 0;
    try {
      const outcome = resolveStrollChoice(this.state, choiceKey, param);
      if (!outcome || typeof outcome !== 'object') throw new SimError('stroll.failed', 'Duyên dạo phố không khép lại.');
      this.#applyElapsed(before, outcome.daysAdvanced ?? 0, false);
      this.#touch();
      return { ...outcome, state: this.getHudState(), map: includeMap ? this.#mapOrNull(mapOpts) : null };
    } catch (error) {
      if (!isDomainError(error)) throw error;
      return this.#strollFail(error);
    }
  }

  #dispatch(screenId, commandId, quantity) {
    const id = String(screenId ?? '').trim();
    if (commandId === 'session:resume') {
      const session = this.state.activeSession;
      if (!session) throw new SimError('session.none', 'Không có chuyến đi nào đang dở.');
      if (session.kind === 'gate') refreshGateView(this.state, session);
      if (session.kind === 'wild') refreshWildView(this.state, session);
      return { message: `Tiếp tục ${session.titleVi}.`, daysAdvanced: 0, resumed: true };
    }
    const route = resolveCommandRoute(ENGINE_COMMAND_REGISTRY, commandId);
    if (route?.execute) return route.execute(commandId, { state: this.state, quantity });
    if (HUB_SCREEN_IDS.has(id)) return executeHubCommand(this.state, id, commandId, quantity ?? 1);
    if (id === 'social.network' && String(commandId || '').startsWith('claim_letter:')) {
      return executeEspionageCommand(this.state, commandId, quantity ?? 1);
    }
    if (id === 'society.espionage') {
      return executeEspionageCommand(this.state, commandId, quantity ?? 1, espionageCombatOptions(this.state));
    }
    if (id === 'market.player_stall' || id === 'market.player_bank' || id === 'lineage.family') {
      return executeExpansionCommand(this.state, id, commandId, quantity ?? 1);
    }
    if (ECONOMY_SCREENS.has(id)) return executeEconomyCommand(this.state, id, commandId, quantity);
    if (CHARACTER_RENDERERS[id]) return executeCharacterPowerCommand(this.state, id, commandId, quantity);
    if (id === 'world.map') return executeWorldCommand(this.state, commandId);
    throw new SimError('screen.not_found', `Không có màn ${id}.`);
  }

  #applyElapsed(beforeDayIndex, requestedDays, refresh) {
    const pendingDeathBefore = this.state.reincarnation?.pendingDeath ?? null;
    const requested = Math.max(0, Math.trunc(Number(requestedDays) || 0));
    const already = Math.max(0, (this.state.clock.dayIndex ?? 0) - beforeDayIndex);
    const pending = Math.max(0, requested - already);
    if (pending > 0) shiftClock(this.state, pending);
    syncTurn(this.state);
    const elapsed = Math.max(requested, Math.max(0, (this.state.clock.dayIndex ?? 0) - beforeDayIndex));
    const finalDayIndex = this.state.clock.dayIndex;
    if (elapsed <= 0) {
      tickParty(this.state); // a teleport takes no time, but companions come along
      return { daysAdvanced: 0, report: null };
    }
    tickEconomyDays(this.state, elapsed);
    tickExpansionDays(this.state, elapsed);
    tickGuildDays(this.state, elapsed);
    tickLifespanDays(this.state, elapsed);
    const startDay = beforeDayIndex + 1;
    const dailyCap = 360;
    const replayStartDay = elapsed > dailyCap ? finalDayIndex - dailyCap + 1 : startDay;
    const macroDays = Math.max(0, elapsed - dailyCap);
    try {
      if (macroDays > 0) {
        this.state.clock.dayIndex = finalDayIndex - dailyCap;
        tickAuctionDays(this.state, macroDays);
      }
      for (let day = replayStartDay; day <= finalDayIndex; day += 1) {
        this.state.clock.dayIndex = day;
        tickAuctionDays(this.state, 1);
        tickTournamentDay(this.state);
        tickCityEconomyDay(this.state);
      }
    } finally {
      this.state.clock.dayIndex = finalDayIndex;
    }
    // Passive abode yields round once per call, so keep yields span-aggregated while tournament replays daily above.
    tickAbodeAndEventsDays(this.state, elapsed, { skipTournament: true });
    tickTacticsAvatarQueueDays(this.state, elapsed);
    tickSpiritBeastsDays(this.state, elapsed);
    tickWoundsDays(this.state);
    const cult = this.state.cultivation;
    const capTier = CULTIVATION_TIERS.find((t) => t.tier === (cult?.realmTier ?? 0)) ?? CULTIVATION_TIERS[0];
    const atRealmCap = (cult?.realmTier ?? 0) < 5 && (cult?.cultivationExp ?? 0) >= (capTier.expMax ?? Number.POSITIVE_INFINITY);
    if (atRealmCap || this.state.player?.flameTrib) tickFlameTribDays(this.state, elapsed, { atRealmCap });
    try {
      if (macroDays > 0) {
        this.state.clock.dayIndex = finalDayIndex - dailyCap;
        tickGateDays(this.state, macroDays);
      }
      for (let day = replayStartDay; day <= finalDayIndex; day += 1) {
        this.state.clock.dayIndex = day;
        tickGateDays(this.state, 1);
      }
    } finally {
      this.state.clock.dayIndex = finalDayIndex;
    }
    tickWorldEvents(this.state, elapsed);
    tickLivingWorld(this.state, elapsed);
    tickNpcInteractions(this.state, elapsed);
    tickWildBookmarksDays(this.state, elapsed);
    tickNpcWealthDays(this.state, elapsed);
    tickNotices(this.state);
    tickHunts(this.state);
    tickParty(this.state);
    tickJobs(this.state);
    if (refresh) refreshVitals(this.state, elapsed);
    return {
      daysAdvanced: elapsed,
      report: buildFinancialReport(this.state, beforeDayIndex, this.state.clock.dayIndex),
      lifeSummary: !pendingDeathBefore ? (this.state.reincarnation?.pendingDeath ?? null) : null,
    };
  }

  #touch() {
    if (this.state.meta) this.state.meta.lastPlayedUtc = new Date().toISOString();
  }

  #ok(message, settled, screenId, includeMap = true, mapOpts = null) {
    return {
      ok: true,
      message,
      errorCode: null,
      daysAdvanced: settled.daysAdvanced,
      report: settled.report,
      lifeSummary: settled.lifeSummary ?? null,
      reincarnationView: settled.lifeSummary ? getPastLivesView(this.state) : null,
      session: this.state.activeSession || null,
      state: this.getHudState(),
      screen: this.#screenOrNull(screenId),
      map: includeMap ? this.#mapOrNull(mapOpts) : null,
    };
  }

  #fail(error, screenId, includeMap = true, mapOpts = null) {
    return {
      ok: false,
      message: error.message || 'Lệnh không thành.',
      errorCode: error.code ?? 'command.failed',
      daysAdvanced: 0,
      report: null,
      session: this.state.activeSession || null,
      sessionUpdated: false,
      clash: null,
      dialogue: null,
      newMessages: null,
      state: this.getHudState(),
      screen: this.#screenOrNull(screenId),
      map: includeMap ? this.#mapOrNull(mapOpts) : null,
    };
  }

  #strollFail(error) {
    return {
      ok: false,
      title: 'Dạo phố dang dở',
      locationName: findCity(this.state.player?.currentCityId)?.nameVi ?? '',
      narrative: error.message || 'Duyên phố không thành.',
      rewardSummary: '',
      eventType: 'error',
      fatigueDelta: 0,
      stressRelief: 0,
      requiresChoice: false,
      choices: [],
      merchantOffers: [],
      message: error.message || 'Dạo phố không thành.',
      errorCode: error.code ?? 'stroll.failed',
      session: this.state.activeSession || null,
      state: this.getHudState(),
    };
  }

  #screenOrNull(screenId) {
    try {
      return this.getScreen(screenId);
    } catch {
      return null;
    }
  }

  #mapOrNull(options = null) {
    try {
      return this.getMapScene(null, options || {});
    } catch {
      return null;
    }
  }
}
