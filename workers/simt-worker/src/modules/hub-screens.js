/** Public router and barrel for canonical hub screens and commands. */
import { formatInt } from '@kzxl/zerojs/text';
import { payLiquid } from '../core/ledger.js';
import { SimError, ensureCultivationState, ensureGuildAndFavorState, ensureWorldSimState, getEffectiveLifespan } from '../core/state.js';
import {
  CULTIVATION_TIERS,
  WONDERS,
  findCity,
  findContinent,
  findFaction,
} from '../core/world-data.js';
import { DAO_PATHS, DESTINY_PERKS, HERO_NPCS, SUB_STAGE_NAMES, findDaoPath, findHero, getNpcPersona, getNpcRelations, getReputationTitle, getSpiritRootTier } from './character-data.js';
import { allLocalNpcs, localNpcsForCity, playerPortrait, portraitForHero } from './local-npcs.js';
import { executeNpcChatCommand, previewNpcChatCommand } from './npc-dialogue.js';
import {
  MAX_EQUIPPED_SKILLS,
  ensureEquippedSkills,
  executeSkillEquipCommand,
  getComprehendableBasicSkills,
  getEquippedSkillDetails,
  getLearnedUnequippedDetails,
  getSkillMastery,
  getSkillMeta,
  previewSkillEquipCommand,
} from './combat-skills.js';
import {
  HIDDEN_NEEDS,
  LORE_TOTAL,
  RELIC_TOTAL,
  STROLL_LORE,
  continentProgress,
  countDiscoveries,
  isFound,
  loreRank,
  openLeads,
  relicHolders,
} from './stroll-lore/index.js';
import { constitutionForHero, npcConstitutionDetails, npcConstitutionLabel, playerConstitutionView } from './constitutions.js';
import { CATEGORY_VI, ITEMS, RARITY_VI, itemGroup } from './economy-data.js';
import {
  EQUIP_SLOTS,
  equipmentView,
  executeEquipmentCommand,
  previewEquipmentCommand,
  slotForItem,
} from './equipment.js';
import {
  executeEconomyCommand,
  getCityItemPrice,
  previewEconomyCommand,
  renderBankScreen,
  renderCaravanScreen,
  renderFarmScreen,
  renderMarketScreen,
  renderProfessionsScreen,
  renderWarehouseScreen,
} from './economy.js';
import {
  computeActiveGear,
  computeCombatBreakdown,
  executeCharacterPowerCommand,
  previewCharacterPowerCommand,
  renderChronicleScreen,
  renderCityHubScreen,
  renderDestinyScreen,
  renderLedgerScreen,
  renderRankingsScreen,
  renderReputationScreen,
} from './character-power.js';
import { evaluateBreakthrough, executeWorldCommand, readWonderDay } from './world-mystic.js';
import { executeGuildCommand, previewGuildCommand, renderGuildEstateSections } from './guilds.js';
import { executeAdventureCommand, previewAdventureCommand } from './adventures.js';
import { executeAuctionCommand, renderAuctionSection } from './auction-nemesis.js';
import { executeAbodeEventCommand, previewAbodeEventCommand, renderAbodeSection, renderCommissionSection, renderTournamentSection } from './abode-events.js';
import { executeGateCommand } from './gates.js';
import { executeWildCommand, previewWildCommand, renderWildernessBestiarySections } from './wilderness.js';
import { renderRealmsHub } from './realms-screen.js';
import {
  executeSmuggleCommand,
  getCityTradePolicy,
  previewSmuggleCommand,
  renderBlackMarketSection,
} from './black-market-intel.js';
import {
  compatibleEquippedSlotsForGem,
  computeSocketBonuses,
  executeSocketCommand,
  findSocketGem,
  previewSocketCommand,
  renderRunewordCodexSection,
} from './talisman-socketing.js';
import { evaluateNpcBond } from './social-dynamics.js';
import {
  executeNpcInteractionCommand,
  previewNpcInteractionCommand,
  reconcileNpcOutreach,
  renderNpcProposalsSection,
  renderNpcStallSection,
  renderWorldFeedSection,
} from './npc-interactions.js';
import {
  executeEspionageCommand,
  getNpcDynamicState,
  helpNpcBreakthrough,
  previewEspionageCommand,
  supportGrandCalamity,
} from './world-sim.js';
import {
  executeExpansionCommand,
  previewExpansionCommand,
  renderPlayerStallScreen,
  renderSpiritVeinSection,
} from './expansion-screens.js';
import { readSpiritVein } from './spirit-vein.js';
import {
  executeAbodeWardCommand,
  executeArtifactCommand,
  getActiveAbodeWard,
  previewAbodeWardCommand,
  previewArtifactCommand,
} from './artifact-abode-wards.js';
import {
  executePuppetCommand,
  executeWoundCommand,
  previewPuppetCommand,
  previewWoundCommand,
} from './soul-puppets-wounds.js';
import {
  computeHeavenlyBoardBonuses,
  executeBoardCommand,
  previewBoardCommand,
} from './heavenly-board.js';
import {
  executeAlchemyCommand,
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
import { computeFlameCombatBonus } from './flame-tribulation.js';
import { executeLeisureCommand, previewLeisureCommand } from './leisure.js';
import { executeWildMarkCommand, previewWildMarkCommand } from './wild-harvest-marks.js';
import { executeIntelAuctionCommand, previewIntelAuctionCommand } from './intel-auction.js';
import { adjustNpcGrudge, recordKarmaAction } from './world-sim.js';

import { verbOf } from './hubs/shared.js';
import { renderArtsHub, renderCultivationHub, renderInventoryHub, renderJournalHub } from './hubs/self-hubs.js';
import { renderBazaarHub, renderCraftsHub, renderEstateHub, renderTreasuryHub } from './hubs/trade-hubs.js';
import { renderHeroesHub, renderLettersHub } from './hubs/social-hubs.js';
import { renderChronicleHub } from './hubs/chronicle-hub.js';

export const HUB_SCREEN_IDS = new Set([
  'self.cultivation',
  'self.arts',
  'self.inventory',
  'self.journal',
  'trade.bazaar',
  'trade.estate',
  'trade.crafts',
  'trade.treasury',
  'social.heroes',
  'social.letters',
  'world.realms',
  'world.chronicle',
]);


export function renderHubScreen(state, screenId) {
  switch (screenId) {
    case 'self.cultivation': return renderCultivationHub(state);
    case 'self.arts': return renderArtsHub(state);
    case 'self.inventory': return renderInventoryHub(state);
    case 'self.journal': return renderJournalHub(state);
    case 'trade.bazaar': return renderBazaarHub(state);
    case 'trade.estate': return renderEstateHub(state);
    case 'trade.crafts': return renderCraftsHub(state);
    case 'trade.treasury': return renderTreasuryHub(state);
    case 'social.heroes': return renderHeroesHub(state);
    case 'social.letters': return renderLettersHub(state);
    case 'world.realms': return renderRealmsHub(state);
    case 'world.chronicle': return renderChronicleHub(state);
    default: throw new SimError('screen.not_found', `Không có màn ${screenId}.`);
  }
}

// Any trade screen accepts any trade command, so links and commands from before the screens were regrouped keep working.
const TRADE_VERB_SCREENS = {
  open_stall: 'market.player_stall', list: 'market.player_stall', delist: 'market.player_stall',
  found_bank: 'market.player_bank', invest: 'market.player_bank', branch: 'market.player_bank',
  rent: 'market.warehouse', store: 'market.warehouse', take: 'market.warehouse',
  deposit: 'market.bank', withdraw: 'market.bank', borrow: 'market.bank', repay: 'market.bank',
  rent_plot: 'cultivation.farm', plant: 'cultivation.farm', water: 'cultivation.farm', harvest: 'cultivation.farm', harvest_all: 'cultivation.farm',
  craft: 'professions.trades', work_labor: 'professions.trades',
  dispatch: 'caravan.routes',
  use: 'content.item_hub',
};

function routeHubTarget(screenId, commandId) {
  const v = verbOf(commandId);
  if (v === 'gate') return 'gates';
  if (v === 'wild') return 'wilderness';
  if (['equip_skill', 'unequip_skill', 'buy_skill', 'practice_skill', 'breakthrough_skill', 'evolve_skill', 'pin_skill', 'fuse_skill'].includes(v)) return 'combat_skills';
  if (v === 'npc_chat') return 'npc_chat';
  if (['npc_prop', 'npc_coop', 'npc_rescue', 'npc_spar', 'npc_enc', 'npc_stall'].includes(v)) return 'npc_interactions';
  if (v === 'tribulation' || v === 'delve' || v === 'succession') return 'adventures';
  if (v === 'auction' || v === 'ambush' || v === 'duel_nemesis' || v === 'appease_nemesis') return 'auction';
  if (v === 'abode' || v === 'commission' || v === 'tournament') return 'abode';
  if (v === 'help_npc_bt' || v === 'calamity' || v === 'verify_intel' || v === 'sabotage_rival') return 'society.espionage';
  if (v === 'smuggle' || v === 'smuggle_bribe') return 'black_market';
  if (v === 'socket' || v === 'unsocket') return 'talisman_socket';
  if (v === 'artifact') return 'artifact';
  if (v === 'abode_ward') return 'abode_ward';
  if (v === 'puppet') return 'puppet';
  if (v === 'wound') return 'wound';
  if (v === 'board') return 'board';
  if (v === 'alchemy') return 'alchemy';
  if (v === 'workshop') return 'workshop';
  if (v === 'method') return 'method';
  if (v === 'sworn_bond') return 'social.network';
  if (['join_guild', 'promote_guild', 'gather', 'gather_deep', 'upgrade_gather_tool', 'survey_vein', 'guild_exchange', 'hire_gatherer', 'hire_escort'].includes(v)) {
    return 'guilds';
  }
  if (screenId === 'self.cultivation') {
    if (v === 'mystic') return 'world.map';
    if (v === 'use') return 'content.item_hub';
    return 'player.destiny';
  }
  if (screenId === 'self.inventory') return 'content.item_hub';
  if (screenId.startsWith('trade.')) return TRADE_VERB_SCREENS[v] ?? 'market.stall';
  if (screenId === 'social.heroes') return 'social.network';
  if (screenId === 'social.letters') return 'society.espionage';
  if (screenId === 'world.realms') return 'world.map';
  return screenId;
}

export function previewHubCommand(state, screenId, commandId, quantity = 1) {
  if (commandId === 'claim_starter_reward') return 'Nhận thưởng tân thủ: +150 linh thạch, +1 Hồi Nguyên Đan, +15 danh vọng.';
  const verb = verbOf(commandId);
  if (screenId === 'self.inventory' && (verb === 'equip' || verb === 'unequip')) {
    return previewEquipmentCommand(state, commandId);
  }
  if (verb === 'socket' || verb === 'unsocket') {
    return previewSocketCommand(state, commandId);
  }
  if (verb === 'leisure') return previewLeisureCommand(state, commandId);
  if (verb === 'wild_mark') return previewWildMarkCommand(state, commandId)?.messageVi || 'Lệnh mật tọa.';
  if (verb === 'intel_auc') return previewIntelAuctionCommand(state, commandId)?.message || 'Lệnh đấu giá tin tức.';
  if (verb === 'artifact') return previewArtifactCommand(state, commandId);
  if (verb === 'abode_ward') return previewAbodeWardCommand(state, commandId);
  if (verb === 'puppet') return previewPuppetCommand(state, commandId);
  if (verb === 'wound') return previewWoundCommand(state, commandId);
  if (verb === 'board') return previewBoardCommand(state, commandId);
  if (verb === 'alchemy') return previewAlchemyCommand(state, commandId);
  if (verb === 'workshop') return previewWorkshopCommand(state, commandId);
  if (verb === 'method') return previewMethodCommand(state, commandId);
  if (verb === 'smuggle' || verb === 'smuggle_bribe') {
    const abodeWard = getActiveAbodeWard(state);
    const boardBonuses = computeHeavenlyBoardBonuses(state);
    return previewSmuggleCommand(state, commandId, quantity, {
      extraRiskReductionPct: (computeSocketBonuses(state).smuggleRiskReductionPct || 0)
        + (abodeWard.smuggleRiskReductionPct || 0)
        + (boardBonuses.smuggleRiskReductionPct || 0),
      extraProfitPct: boardBonuses.smuggleProfitPct || 0,
    });
  }
  const target = routeHubTarget(screenId, commandId);
  if (target === 'gates') return 'Tiến vào Liệt Phùng Bí Cảnh (3 tầng, rơi Yêu Hạch & có thể gặp Song Trọng Bí Cảnh).';
  if (target === 'wilderness') return previewWildCommand(state, commandId);
  if (target === 'combat_skills') return previewSkillEquipCommand(state, commandId);
  if (target === 'npc_chat') return previewNpcChatCommand(state, commandId);
  if (target === 'npc_interactions') return previewNpcInteractionCommand(state, commandId, quantity);
  if (target === 'adventures') return previewAdventureCommand(state, commandId);
  if (target === 'auction') return 'Thực hiện sự kiện Đấu Giá / Phục Kích / Tử Địch.';
  if (target === 'abode') return previewAbodeEventCommand(state, commandId);
  if (target === 'guilds') return previewGuildCommand(state, commandId);
  if (target === 'world.map') return `Thực hiện ${commandId} trực tiếp qua linh mạch và thiên tượng.`;
  if (target === 'market.player_stall' || target === 'market.player_bank') {
    return previewExpansionCommand(state, target, commandId, quantity);
  }
  if (target === 'society.espionage') return previewEspionageCommand(state, commandId, quantity);
  if (['player.destiny', 'social.network'].includes(target)) {
    return previewCharacterPowerCommand(state, target, commandId, quantity);
  }
  return previewEconomyCommand(state, target, commandId, quantity);
}

export function executeHubCommand(state, screenId, commandId, quantity = 1) {
  if (commandId === 'claim_starter_reward') {
    if (state.starterRewardClaimed) throw new SimError('starter.claimed', 'Đã nhận thưởng Đạo Lộ Tân Thủ rồi.');
    const tradedDone = (state.ledger?.entries || []).some((e) => {
      const jc = String(e.journalCode || e.code || '').toUpperCase();
      return jc.startsWith('MARKET.') || jc.startsWith('STALL.');
    });
    const mysticDone = Object.keys(state.mysticVisits || {}).length > 0 || (state.cultivation?.cultivationExp ?? 0) > 0;
    const socialOrArenaDone = Object.keys(state.social?.affinity || {}).length > 0 || (state.arena?.wins ?? 0) > 0;
    if (!tradedDone || !mysticDone || !socialOrArenaDone) {
      throw new SimError('starter.incomplete', 'Cần hoàn tất đủ 3 bước Đạo Lộ Tân Thủ trước khi nhận thưởng.');
    }
    const cityId = state.player?.currentCityId ?? 1;
    payLiquid(state, 150, 'STARTER.REWARD', 'Thưởng hoàn tất Đạo Lộ Tân Thủ', 'core');
    if (!state.bag) state.bag = {};
    if (!state.bag[cityId]) state.bag[cityId] = {};
    state.bag[cityId][20] = (state.bag[cityId][20] ?? 0) + 1;
    state.player.fame = Math.min(99999, (state.player.fame ?? 0) + 15);
    state.starterRewardClaimed = true;
    return { message: 'Chúc mừng hoàn tất Đạo Lộ Tân Thủ! Nhận +150 linh thạch, +1 Hồi Nguyên Đan & +15 Danh vọng!', daysAdvanced: 0 };
  }
  const verb = verbOf(commandId);
  if (screenId === 'self.inventory' && (verb === 'equip' || verb === 'unequip')) {
    return executeEquipmentCommand(state, commandId);
  }
  if (verb === 'socket' || verb === 'unsocket') {
    return executeSocketCommand(state, commandId);
  }
  if (verb === 'leisure') return executeLeisureCommand(state, commandId);
  if (verb === 'wild_mark') {
    const res = executeWildMarkCommand(state, commandId);
    if (!res?.ok) throw new SimError('wild_mark.invalid', res?.messageVi || res?.message || 'Lệnh mật tọa không thành.');
    if (res.doubleCrossed && res.buyerNpcId) {
      adjustNpcGrudge(state, res.buyerNpcId, 30, 'bán mật tọa rồi lén hái trước');
      recordKarmaAction(state, { sinDelta: 8, delayDays: 5, reasonVi: `Lật lọng mật tọa đã bán cho ${res.buyerNameVi}` });
    }
    return { ...res, message: res.message || res.messageVi || 'Hoàn tất mật tọa.', daysAdvanced: res.daysAdvanced ?? 0 };
  }
  if (verb === 'intel_auc') {
    const res = executeIntelAuctionCommand(state, commandId);
    if (!res?.ok) throw new SimError('intel_auc.invalid', res?.message || 'Lệnh đấu giá tin tức không thành.');
    return res;
  }
  if (verb === 'artifact') return executeArtifactCommand(state, commandId);
  if (verb === 'abode_ward') return executeAbodeWardCommand(state, commandId);
  if (verb === 'puppet') {
    return executePuppetCommand(state, commandId, {
      bonusChancePct: computeHeavenlyBoardBonuses(state).puppetExtractBonusPct || 0,
    });
  }
  if (verb === 'wound') return executeWoundCommand(state, commandId);
  if (verb === 'board') return executeBoardCommand(state, commandId);
  if (verb === 'alchemy') return executeAlchemyCommand(state, commandId);
  if (verb === 'workshop') return executeWorkshopCommand(state, commandId);
  if (verb === 'method') return executeMethodCommand(state, commandId);
  if (verb === 'smuggle' || verb === 'smuggle_bribe') {
    const abodeWard = getActiveAbodeWard(state);
    const boardBonuses = computeHeavenlyBoardBonuses(state);
    return executeSmuggleCommand(state, commandId, quantity, {
      extraRiskReductionPct: (computeSocketBonuses(state).smuggleRiskReductionPct || 0)
        + (abodeWard.smuggleRiskReductionPct || 0)
        + (boardBonuses.smuggleRiskReductionPct || 0),
      extraProfitPct: boardBonuses.smuggleProfitPct || 0,
    });
  }
  const target = routeHubTarget(screenId, commandId);
  if (target === 'gates') return executeGateCommand(state, commandId);
  if (target === 'wilderness') return executeWildCommand(state, commandId);
  if (target === 'combat_skills') return executeSkillEquipCommand(state, commandId);
  if (target === 'npc_chat') return executeNpcChatCommand(state, commandId);
  if (target === 'npc_interactions') return executeNpcInteractionCommand(state, commandId, quantity);
  if (target === 'adventures') return executeAdventureCommand(state, commandId);
  if (target === 'auction') return executeAuctionCommand(state, commandId);
  if (target === 'abode') return executeAbodeEventCommand(state, commandId);
  if (target === 'guilds') return executeGuildCommand(state, commandId);
  if (target === 'world.map') return executeWorldCommand(state, commandId);
  if (target === 'market.player_stall' || target === 'market.player_bank') {
    return executeExpansionCommand(state, target, commandId, quantity);
  }
  if (target === 'society.espionage') {
    return executeEspionageCommand(state, commandId, quantity, {
      combatPower: computeCombatBreakdown(state).total,
      flameBonusFn: (el) => (state.player?.flameTrib ? (computeFlameCombatBonus(state, el).combatBonus || 0) : 0),
    });
  }
  if (['player.destiny', 'social.network'].includes(target)) {
    return executeCharacterPowerCommand(state, target, commandId, quantity);
  }
  return executeEconomyCommand(state, target, commandId, quantity);
}

