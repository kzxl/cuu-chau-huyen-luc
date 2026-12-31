import { bloodOf } from '../core/state-utils.js';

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
import { addDays, formatDateLong, formatDateShort, getEraTitle, getSeason, getSolarTerm, toDayIndex } from '../core/clock.js';
import { migrateSaveCodes } from '../core/code-migrate.js';
import { buildFinancialReport } from '../core/ledger.js';
import { SimError, createCampaignState, ensureCultivationState, ensureWorldSimState, getEffectiveLifespan } from '../core/state.js';
import { ensurePlayerConstitution } from './constitutions.js';
import { CITIES, CULTIVATION_TIERS, SCENARIOS, findCity, getCelestialPhenomenon, MYSTIC_REALMS } from '../core/world-data.js';
import { readVisit } from './world/shared.js';
import { assertCommandFitsSession, assertFreeToPassTime, isHeldByEvent } from './session-guard.js';
import { SUB_STAGE_NAMES, findDaoPath } from './character-data.js';
import { refreshStoredNpcNames } from './npc-names.js';
import { SEEDS } from './economy-data.js';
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
  computeCombatBreakdown,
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
export { getStaticWorldAtlas };
import { executeEspionageCommand, previewEspionageCommand, renderEspionageScreen, tickLivingWorld } from './world-sim.js';
import { executeExpansionCommand, previewExpansionCommand, renderLineageScreen, renderPlayerBankScreen, renderPlayerStallScreen, tickExpansionDays } from './expansion-screens.js';
import { tickGuildDays } from './guilds.js';
import { executeAdventureCommand, previewAdventureCommand, tickLifespanDays } from './adventures.js';
import { executeAuctionCommand, tickAuctionDays } from './auction-nemesis.js';
import { executeAbodeEventCommand, previewAbodeEventCommand, tickAbodeAndEventsDays } from './abode-events.js';
import { awaitingCare, executePartyCommand, previewPartyCommand, renderPartySection, tickParty } from './party.js';
import { executeJobCommand, jobBoardView, lateJobAlerts, previewJobCommand, tickJobs } from './town-jobs.js';
import { executeNoticeCommand, noticeNews, previewNoticeCommand, tickNotices } from './notices.js';
import { executeHuntCommand, previewHuntCommand, renderHuntsSection, tickHunts } from './hunts.js';
import { ensureInitialGates, executeGateCommand, gateGrade, refreshGateView, tickGateDays } from './gates.js';
import {
  checkProactiveCityEncounter,
  ensureInitialProposal,
  executeNpcInteractionCommand,
  previewNpcInteractionCommand,
  reconcileNpcOutreach,
  tickNpcInteractions,
} from './npc-interactions.js';
import { finalizeSessionSnapshot } from './event-beats.js';
import { executeNpcChatCommand, previewNpcChatCommand } from './npc-dialogue.js';
import { executeSkillEquipCommand, previewSkillEquipCommand } from './combat-skills.js';
import { currentWildSite, executeWildCommand, leaveWildSite, previewWildCommand, refreshWildView } from './wilderness.js';
import { executeTacticsCommand, previewTacticsCommand, tickTacticsAvatarQueueDays } from './tactics-avatar-queue.js';
import { executeAppraisalCommand, previewAppraisalCommand } from './appraisal.js';
import { executeCookingCommand, previewCookingCommand } from './cooking.js';
import { executeLeisureCommand, previewLeisureCommand } from './leisure.js';
import { executeWildMarkCommand, previewWildMarkCommand, readWildBookmarks, tickWildBookmarksDays } from './wild-harvest-marks.js';
import { executeIntelAuctionCommand, previewIntelAuctionCommand, tickNpcWealthDays } from './intel-auction.js';
import { adjustNpcGrudge, recordKarmaAction } from './world-sim.js';
import { confirmReincarnation, executeReincarnationCommand, getPastLivesView, previewReincarnationCommand } from './reincarnation.js';

/** Splits `reincarnate:rebirth:<codes>|name=<uri-encoded>` into the bare command and an optional new name. */
function splitReincarnationCommand(commandId) {
  const [base, ...extras] = String(commandId ?? '').split('|');
  const rawName = extras.find((part) => part.startsWith('name='))?.slice(5) ?? '';
  let newName = rawName;
  try { newName = decodeURIComponent(rawName); } catch { newName = rawName; }
  newName = newName.replace(/\s+/g, ' ').trim().slice(0, 40);
  return { base, newName: newName || null };
}
import { executeBeastCommand, previewBeastCommand, tickSpiritBeastsDays } from './spirit-beasts.js';
import { computeTitleBonuses, hasTitle, recordResistanceXp, recordTitleProgress } from './resistances-titles.js';
import { executeSmuggleCommand, previewSmuggleCommand } from './black-market-intel.js';
import { executePlaceCommand, placeView } from './city-places.js';
import { executeHaggleCommand } from './haggling.js';
import { MEDITATION_REST, recoverByRest } from './resting.js';
import { computeSocketBonuses, executeSocketCommand, previewSocketCommand } from './talisman-socketing.js';
import {
  ensureArtifactState,
  executeAbodeWardCommand,
  executeArtifactCommand,
  getActiveAbodeWard,
  previewAbodeWardCommand,
  previewArtifactCommand,
} from './artifact-abode-wards.js';
import {
  computeWoundPenalties,
  ensurePuppetsState,
  executePuppetCommand,
  executeWoundCommand,
  inflictDaoWound,
  previewPuppetCommand,
  previewWoundCommand,
  tickWoundsDays,
} from './soul-puppets-wounds.js';
import { biomeOfCity } from './bestiary-data.js';
import {
  WILD_FLAMES,
  computeFlameCombatBonus,
  executeFlameTribCommand,
  previewFlameTribCommand,
  tickFlameTribDays,
} from './flame-tribulation.js';
import { appraiseRelic, executeCraftEvoCommand, previewCraftEvoCommand } from './workshop-evolution.js';
import {
  computeHeavenlyBoardBonuses,
  executeBoardCommand,
  previewBoardCommand,
} from './heavenly-board.js';
import {
  ensureAlchemyState,
  executeAlchemyCommand,
  getAlchemyRank,
  previewAlchemyCommand,
} from './alchemy-furnace.js';
import {
  executeWorkshopCommand,
  previewWorkshopCommand,
} from './crafting-workshop.js';
import {
  executeMethodCommand,
  previewMethodCommand,
} from './cultivation-methods.js';
import { renderPersonScreen } from './hubs/social-hubs.js';
import { HUB_SCREEN_IDS, executeHubCommand, previewHubCommand, renderHubScreen } from './hub-screens.js';
import { getReputationTitle } from './character-data.js';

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

function isDomainError(error) {
  return error instanceof SimError || (error != null && typeof error.code === 'string');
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

const FLAME_TRIB_PREVIEW_VI = {
  tame: 'thu phục mỗi mùa một lần; thất bại chịu Đạo thương nặng và +12 mệt (0 ngày).',
  equip: 'Vận dụng dị hỏa này làm hỏa chủng chính (0 ngày).',
  fuse: 'Dung hợp dị hỏa; thất bại mất một hỏa chủng nguyên liệu (0 ngày).',
  guard_pill: 'Hộ đan kiếp: 30 linh khí hoặc 1 Cửu Tiêu Lôi Phù để đan hóa linh; bỏ qua thì đan hạ phẩm.',
  guard_artifact: 'Hộ khí kiếp: 30 linh khí hoặc 1 Cửu Tiêu Lôi Phù để tôi luyện; bỏ qua thì pháp bảo nứt vỡ.',
  seal_pill: 'Phong ấn đan linh bằng 1 Tụ Linh Ngọc để giữ mãi.',
  consume_pill: 'Phục dụng đan linh, dược lực ×1.5.',
  sell_pill: 'Bán đan linh, giá ×2.2.',
};

function previewFlameTrib(state, commandId) {
  const info = previewFlameTribCommand(state, commandId);
  if (!info) return 'Lệnh dị hỏa chưa khả dụng.';
  const flameName = info.action === 'tame' ? WILD_FLAMES.find((f) => f.code === info.code)?.nameVi : null;
  const base = flameName ? `${flameName}: ${FLAME_TRIB_PREVIEW_VI.tame}` : (FLAME_TRIB_PREVIEW_VI[info.action] ?? 'Thực hiện lệnh dị hỏa.');
  return info.available ? base : `${base} (Chưa đủ điều kiện.)`;
}

function previewCraftEvo(state, commandId) {
  try {
    return previewCraftEvoCommand(state, commandId);
  } catch (error) {
    if (!isDomainError(error)) throw error;
    return error.message;
  }
}

/** flame-tribulation reads `state.player.bag`; live saves keep bags at `state.bag`. Alias only for the call. */
function withPlayerBagAlias(state, fn) {
  const player = state.player;
  const had = Object.hasOwn(player, 'bag');
  const prev = player.bag;
  if (!state.bag) state.bag = {};
  player.bag = state.bag;
  try {
    return fn();
  } finally {
    if (had) player.bag = prev;
    else delete player.bag;
  }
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
    state.player.reputationTier = reputation.tier;
    return {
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
      fatigue: state.player.fatigue ?? 0,
      fame: state.player.fame ?? 0,
      reputationTier: reputation.tier,
      reputationTitle: reputation.titleVi,
      lifespan: getEffectiveLifespan(state),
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
    const verb = String(commandId ?? '').split(':')[0];
    if (verb === 'tactics') return previewTacticsCommand(this.state, commandId);
    if (verb === 'leisure') return previewLeisureCommand(this.state, commandId);
    if (verb === 'cook') return previewCookingCommand(this.state, commandId, quantity);
    if (verb === 'hunt') return previewHuntCommand(this.state, commandId);
    if (verb === 'post') return previewNoticeCommand(this.state, commandId);
    if (verb === 'job') return previewJobCommand(this.state, commandId);
    if (verb === 'party') return previewPartyCommand(this.state, commandId);
    if (verb === 'appraise') return previewAppraisalCommand(this.state, commandId, { isFree: hasTitle(this.state, 'dao_insight_sage') });
    if (verb === 'wild_mark') return previewWildMarkCommand(this.state, commandId)?.messageVi || 'Lệnh mật tọa.';
    if (verb === 'intel_auc') return previewIntelAuctionCommand(this.state, commandId)?.message || 'Lệnh đấu giá tin tức.';
    if (verb === 'reincarnate') return previewReincarnationCommand(this.state, splitReincarnationCommand(commandId).base)?.message ?? 'Lệnh luân hồi.';
    if (verb === 'gate') return 'Tiến vào Liệt Phùng (3 tầng, trảm Yêu Vương lấy Yêu Hạch, có thể gặp Cảnh Trung Cảnh).';
    if (verb === 'wild') return previewWildCommand(this.state, commandId);
    if (verb === 'beast') {
      const tb = computeTitleBonuses(this.state);
      const res = previewBeastCommand(this.state, commandId, { unlockedTitles: tb.unlockedCodes, tameBonusPct: tb.tameBonusPct });
      return res?.messageVi || (res?.ok ? 'Thực hiện lệnh linh thú.' : 'Lệnh linh thú chưa khả dụng.');
    }
    if (['equip_skill', 'unequip_skill', 'buy_skill', 'practice_skill', 'breakthrough_skill', 'evolve_skill', 'pin_skill', 'fuse_skill'].includes(verb)) return previewSkillEquipCommand(this.state, commandId);
    if (verb === 'socket' || verb === 'unsocket') return previewSocketCommand(this.state, commandId);
    if (verb === 'artifact') return previewArtifactCommand(this.state, commandId);
    if (verb === 'abode_ward') return previewAbodeWardCommand(this.state, commandId);
    if (verb === 'puppet') return previewPuppetCommand(this.state, commandId);
    if (verb === 'wound') return previewWoundCommand(this.state, commandId);
    if (verb === 'board') return previewBoardCommand(this.state, commandId);
    if (verb === 'alchemy') return previewAlchemyCommand(this.state, commandId);
    if (verb === 'workshop') return previewWorkshopCommand(this.state, commandId);
    if (verb === 'method') return previewMethodCommand(this.state, commandId);
    if (verb === 'flame_trib') return previewFlameTrib(this.state, commandId);
    if (verb === 'craft_evo') return previewCraftEvo(this.state, commandId);
    if (verb === 'smuggle' || verb === 'smuggle_bribe') {
      const abodeWard = getActiveAbodeWard(this.state);
      const boardBonuses = computeHeavenlyBoardBonuses(this.state);
      return previewSmuggleCommand(this.state, commandId, quantity, {
        extraRiskReductionPct: (computeSocketBonuses(this.state).smuggleRiskReductionPct || 0)
          + (abodeWard.smuggleRiskReductionPct || 0)
          + (boardBonuses.smuggleRiskReductionPct || 0),
        extraProfitPct: boardBonuses.smuggleProfitPct || 0,
      });
    }
    if (verb === 'npc_chat') return previewNpcChatCommand(this.state, commandId);
    if (['npc_prop', 'npc_coop', 'npc_rescue', 'npc_spar', 'npc_enc', 'npc_stall'].includes(verb)) {
      return previewNpcInteractionCommand(this.state, commandId, quantity);
    }
    if (['tribulation', 'delve', 'succession'].includes(verb)) return previewAdventureCommand(this.state, commandId);
    if (['auction', 'ambush', 'duel_nemesis', 'appease_nemesis'].includes(verb)) return 'Thực hiện sự kiện Đấu Giá / Phục Kích / Tử Địch.';
    if (['abode', 'commission', 'tournament'].includes(verb)) return previewAbodeEventCommand(this.state, commandId);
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
    const verb = String(commandId ?? '').split(':')[0];
    if (commandId === 'session:resume') {
      const session = this.state.activeSession;
      if (!session) throw new SimError('session.none', 'Không có chuyến đi nào đang dở.');
      if (session.kind === 'gate') refreshGateView(this.state, session);
      if (session.kind === 'wild') refreshWildView(this.state, session);
      return { message: `Tiếp tục ${session.titleVi}.`, daysAdvanced: 0, resumed: true };
    }
    if (verb === 'tactics') return executeTacticsCommand(this.state, commandId);
    if (verb === 'leisure') return executeLeisureCommand(this.state, commandId);
    if (verb === 'place') return executePlaceCommand(this.state, commandId);
    if (verb === 'haggle') return executeHaggleCommand(this.state, commandId);
    if (verb === 'hunt') return executeHuntCommand(this.state, commandId);
    if (verb === 'post') return executeNoticeCommand(this.state, commandId);
    if (verb === 'job') return executeJobCommand(this.state, commandId);
    if (verb === 'party') return executePartyCommand(this.state, commandId);
    if (verb === 'cook') return executeCookingCommand(this.state, commandId, quantity);
    if (verb === 'appraise') return executeAppraisalCommand(this.state, commandId, { isFree: hasTitle(this.state, 'dao_insight_sage') });
    if (verb === 'wild_mark') {
      const res = executeWildMarkCommand(this.state, commandId);
      if (!res?.ok) throw new SimError('wild_mark.invalid', res?.messageVi || res?.message || 'Lệnh mật tọa không thành.');
      if (res.doubleCrossed && res.buyerNpcId) {
        adjustNpcGrudge(this.state, res.buyerNpcId, 30, 'bán mật tọa rồi lén hái trước');
        recordKarmaAction(this.state, { sinDelta: 8, delayDays: 5, reasonVi: `Lật lọng mật tọa đã bán cho ${res.buyerNameVi}` });
      }
      return { ...res, message: res.message || res.messageVi || 'Hoàn tất mật tọa.', daysAdvanced: res.daysAdvanced ?? 0 };
    }
    if (verb === 'intel_auc') {
      const res = executeIntelAuctionCommand(this.state, commandId);
      if (!res?.ok) throw new SimError('intel_auc.invalid', res?.message || 'Lệnh đấu giá tin tức không thành.');
      return res;
    }
    if (verb === 'reincarnate') {
      const { base, newName } = splitReincarnationCommand(commandId);
      const result = base.startsWith('reincarnate:rebirth')
        ? confirmReincarnation(this.state, { boonCodes: base.split(':').slice(2).join(':'), newName })
        : executeReincarnationCommand(this.state, base);
      if (!result?.ok) throw new SimError('reincarnation.invalid', result?.message || 'Lệnh luân hồi không thành.');
      return result;
    }
    if (verb === 'gate') return executeGateCommand(this.state, commandId);
    if (verb === 'wild') return executeWildCommand(this.state, commandId);
    if (verb === 'beast') return this.#executeBeast(commandId);
    if (['equip_skill', 'unequip_skill', 'buy_skill', 'practice_skill', 'breakthrough_skill', 'evolve_skill', 'pin_skill', 'fuse_skill'].includes(verb)) return executeSkillEquipCommand(this.state, commandId);
    if (verb === 'socket' || verb === 'unsocket') return executeSocketCommand(this.state, commandId);
    if (verb === 'artifact') return executeArtifactCommand(this.state, commandId);
    if (verb === 'abode_ward') return executeAbodeWardCommand(this.state, commandId);
    if (verb === 'puppet') {
      return executePuppetCommand(this.state, commandId, {
        bonusChancePct: computeHeavenlyBoardBonuses(this.state).puppetExtractBonusPct || 0,
      });
    }
    if (verb === 'wound') return executeWoundCommand(this.state, commandId);
    if (verb === 'board') return executeBoardCommand(this.state, commandId);
    if (verb === 'alchemy') return executeAlchemyCommand(this.state, commandId);
    if (verb === 'workshop') return executeWorkshopCommand(this.state, commandId);
    if (verb === 'method') return executeMethodCommand(this.state, commandId);
    if (verb === 'flame_trib') return this.#executeFlameTrib(commandId);
    if (verb === 'craft_evo') return this.#executeCraftEvo(commandId);
    if (verb === 'smuggle' || verb === 'smuggle_bribe') {
      const abodeWard = getActiveAbodeWard(this.state);
      const boardBonuses = computeHeavenlyBoardBonuses(this.state);
      return executeSmuggleCommand(this.state, commandId, quantity ?? 1, {
        extraRiskReductionPct: (computeSocketBonuses(this.state).smuggleRiskReductionPct || 0)
          + (abodeWard.smuggleRiskReductionPct || 0)
          + (boardBonuses.smuggleRiskReductionPct || 0),
        extraProfitPct: boardBonuses.smuggleProfitPct || 0,
      });
    }
    if (verb === 'npc_chat') return executeNpcChatCommand(this.state, commandId);
    if (['npc_prop', 'npc_coop', 'npc_rescue', 'npc_spar', 'npc_enc', 'npc_stall'].includes(verb)) {
      return executeNpcInteractionCommand(this.state, commandId, quantity ?? 1);
    }
    if (['tribulation', 'delve', 'succession'].includes(verb)) return executeAdventureCommand(this.state, commandId);
    if (['auction', 'ambush', 'duel_nemesis', 'appease_nemesis'].includes(verb)) return executeAuctionCommand(this.state, commandId);
    if (['abode', 'commission', 'tournament'].includes(verb)) return executeAbodeEventCommand(this.state, commandId);
    if (verb === 'help_npc_bt' || verb === 'calamity') {
      return executeEspionageCommand(this.state, commandId, quantity ?? 1, {
        combatPower: computeCombatBreakdown(this.state).total,
        flameBonusFn: (el) => (this.state.player?.flameTrib ? (computeFlameCombatBonus(this.state, el).combatBonus || 0) : 0),
      });
    }
    if (HUB_SCREEN_IDS.has(id)) return executeHubCommand(this.state, id, commandId, quantity ?? 1);
    if (id === 'social.network' && String(commandId || '').startsWith('claim_letter:')) {
      return executeEspionageCommand(this.state, commandId, quantity ?? 1);
    }
    if (id === 'society.espionage') {
      return executeEspionageCommand(this.state, commandId, quantity ?? 1, {
        combatPower: computeCombatBreakdown(this.state).total,
        flameBonusFn: (el) => (this.state.player?.flameTrib ? (computeFlameCombatBonus(this.state, el).combatBonus || 0) : 0),
      });
    }
    if (id === 'market.player_stall' || id === 'market.player_bank' || id === 'lineage.family') {
      return executeExpansionCommand(this.state, id, commandId, quantity ?? 1);
    }
    if (ECONOMY_SCREENS.has(id)) return executeEconomyCommand(this.state, id, commandId, quantity);
    if (CHARACTER_RENDERERS[id]) return executeCharacterPowerCommand(this.state, id, commandId, quantity);
    if (id === 'world.map') return executeWorldCommand(this.state, commandId);
    throw new SimError('screen.not_found', `Không có màn ${id}.`);
  }

  #executeBeast(commandId) {
    const tb = computeTitleBonuses(this.state);
    const res = executeBeastCommand(this.state, commandId, { unlockedTitles: tb.unlockedCodes, tameBonusPct: tb.tameBonusPct });
    if (!res?.ok) throw new SimError('beast.invalid', res?.messageVi || 'Lệnh linh thú không hợp lệ.');
    const action = String(commandId ?? '').split(':')[1];
    const notes = [];
    let unlocked = [];
    if ((action === 'tame' || action === 'tame_amber' || action === 'hatch') && res.beast) {
      unlocked = recordTitleProgress(this.state, 'beastsTamed', 1);
    } else if (action === 'evolve') {
      unlocked = recordTitleProgress(this.state, 'evolutionsDone', 1);
    } else if (action === 'feed' && res.resistanceHint) {
      const resXp = recordResistanceXp(this.state, res.resistanceHint, 6);
      if (resXp?.leveledUp) notes.push(`${resXp.nameVi} lên tầng ${resXp.lv}.`);
      unlocked = resXp?.newlyUnlockedTitles ?? [];
    }
    if (unlocked.length) notes.push(`Đắc đạo hiệu: ${unlocked.map((t) => t.nameVi).join(', ')}.`);
    const base = res.messageVi || res.message || (action === 'deploy'
      ? (res.beast?.deployed ? `${res.beast.nameVi} xuất trận.` : `${res.beast?.nameVi ?? 'Linh thú'} lui về nghỉ dưỡng.`)
      : action === 'release' ? `Đã phóng sinh ${res.beast?.nameVi ?? 'linh thú'}.`
        : action === 'dismiss_pending' ? 'Đã bỏ qua dấu vết linh thú.' : 'Lệnh linh thú hoàn tất.');
    return { ...res, message: [base, ...notes].join(' '), daysAdvanced: res.daysAdvanced ?? 0 };
  }

  #executeFlameTrib(commandId) {
    const state = this.state;
    const [, action, value] = String(commandId ?? '').split(':');
    let options = {};
    if (action === 'tame') {
      const c = ensureCultivationState(state);
      const tier = CULTIVATION_TIERS.find((t) => t.tier === (c.realmTier ?? 0)) ?? CULTIVATION_TIERS[0];
      const biome = biomeOfCity(state.player?.currentCityId ?? 1);
      options = {
        currentBiome: biome.isVolcanic && value === 'azure_lotus_flame' ? 'volcanic' : biome.code,
        fireConstitution: /flame|fire|phoenix|lava/.test(String(state.player?.constitutionCode ?? '')),
        daoHeart: Math.round((c.foundation ?? 50) * 0.6 + (state.player?.attributes?.wil ?? 50) * 0.4),
        maxQi: (tier.maxQi ?? 30) + Math.max(0, Math.trunc(c.maxQiBonus || 0)),
      };
    } else if (action === 'fuse') {
      options = { alchemyRank: getAlchemyRank(state).rank, cauldronTier: ensureAlchemyState(state).cauldronTier };
    } else if (action === 'consume_pill') {
      const c = ensureCultivationState(state);
      const tier = CULTIVATION_TIERS.find((t) => t.tier === (c.realmTier ?? 0)) ?? CULTIVATION_TIERS[0];
      options = {
        maxQi: (tier.maxQi ?? 30)
          + Math.max(0, Math.trunc(c.maxQiBonus || 0))
          + Math.max(0, Math.trunc(c.methodQiBonus || 0))
          + Math.max(0, Math.trunc(c.workshopQiBonus || 0)),
      };
    }
    const pendingPill = action === 'guard_pill' ? (state.player?.flameTrib?.pendingPillTrib ?? null) : null;
    const res = withPlayerBagAlias(state, () => executeFlameTribCommand(state, commandId, options));
    if (!res?.ok) throw new SimError('flame_trib.invalid', res?.message || 'Lệnh dị hỏa không thành.');
    const notes = [];
    if (res.woundSeverity) {
      const wound = inflictDaoWound(state, res.woundSeverity, 'thu phục Dị Hỏa thất bại');
      if (wound?.message) notes.push(wound.message);
    }
    const fatigueDelta = Math.max(0, Math.trunc(Number(res.fatigueDelta) || 0));
    if (fatigueDelta > 0) {
      state.player.fatigue = Math.min(100, Math.max(0, Math.trunc(Number(state.player.fatigue) || 0)) + fatigueDelta);
      notes.push(`Mệt +${fatigueDelta}.`);
    }
    if (res.outcome === 'downgraded' && pendingPill?.itemId != null) {
      // An ignored pill tribulation strips one Cực Phẩm charge down to Thượng Phẩm.
      const al = ensureAlchemyState(state);
      const key = pendingPill.itemId;
      const perfect = Math.max(0, Math.trunc(Number(al.perfectStock[key] ?? al.perfectStock[String(key)]) || 0));
      if (perfect > 0) {
        delete al.perfectStock[String(key)];
        if (perfect > 1) al.perfectStock[key] = perfect - 1;
        al.superiorStock[key] = Math.max(0, Math.trunc(Number(al.superiorStock[key]) || 0)) + 1;
      }
    }
    if (res.kind === 'artifact' && res.dropGrade && res.slotKey) {
      const artifacts = ensureArtifactState(state);
      if ((artifacts.grades[res.slotKey] ?? 0) > 0) {
        artifacts.grades[res.slotKey] -= 1;
        notes.push('Pháp bảo tụt một phẩm giai.');
      }
    }
    return { ...res, message: [res.message, ...notes].filter(Boolean).join(' '), daysAdvanced: res.daysAdvanced ?? 0 };
  }

  #executeCraftEvo(commandId) {
    const [, action, arg] = String(commandId ?? '').split(':');
    if (action !== 'appraise') return executeCraftEvoCommand(this.state, commandId);
    const res = appraiseRelic(this.state, arg, { hasAppraisalTitle: hasTitle(this.state, 'dao_insight_sage') });
    const stageVi = res.stage === 'understood' ? 'đã lĩnh hội, khai mở danh phổ' : 'đã khảo sát';
    return { ...res, message: `${previewCraftEvoCommand(this.state, commandId)} Di vật ${stageVi}.`, daysAdvanced: 0 };
  }

  #applyElapsed(beforeDayIndex, requestedDays, refresh) {
    const pendingDeathBefore = this.state.reincarnation?.pendingDeath ?? null;
    const requested = Math.max(0, Math.trunc(Number(requestedDays) || 0));
    const already = Math.max(0, (this.state.clock.dayIndex ?? 0) - beforeDayIndex);
    const pending = Math.max(0, requested - already);
    if (pending > 0) shiftClock(this.state, pending);
    syncTurn(this.state);
    const elapsed = Math.max(requested, Math.max(0, (this.state.clock.dayIndex ?? 0) - beforeDayIndex));
    if (elapsed <= 0) {
      tickParty(this.state); // a teleport takes no time, but companions come along
      return { daysAdvanced: 0, report: null };
    }
    tickEconomyDays(this.state, elapsed);
    tickExpansionDays(this.state, elapsed);
    tickGuildDays(this.state, elapsed);
    tickLifespanDays(this.state, elapsed);
    tickAuctionDays(this.state, elapsed);
    tickAbodeAndEventsDays(this.state, elapsed);
    tickTacticsAvatarQueueDays(this.state, elapsed);
    tickSpiritBeastsDays(this.state, elapsed);
    tickWoundsDays(this.state);
    const cult = this.state.cultivation;
    const capTier = CULTIVATION_TIERS.find((t) => t.tier === (cult?.realmTier ?? 0)) ?? CULTIVATION_TIERS[0];
    const atRealmCap = (cult?.realmTier ?? 0) < 5 && (cult?.cultivationExp ?? 0) >= (capTier.expMax ?? Number.POSITIVE_INFINITY);
    if (atRealmCap || this.state.player?.flameTrib) tickFlameTribDays(this.state, elapsed, { atRealmCap });
    tickGateDays(this.state, elapsed);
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
