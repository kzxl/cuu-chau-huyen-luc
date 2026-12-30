/** Shared constants and tiny helpers for hub screen builders. */
import { formatInt } from '@kzxl/zerojs/text';
import { payLiquid } from '../../core/ledger.js';
import { SimError, ensureCultivationState, ensureGuildAndFavorState, ensureWorldSimState, getEffectiveLifespan } from '../../core/state.js';
import {
  CULTIVATION_TIERS,
  WONDERS,
  findCity,
  findContinent,
  findFaction,
} from '../../core/world-data.js';
import { DAO_PATHS, DESTINY_PERKS, HERO_NPCS, SUB_STAGE_NAMES, findDaoPath, findHero, getNpcPersona, getNpcRelations, getReputationTitle, getSpiritRootTier } from '../character-data.js';
import { allLocalNpcs, localNpcsForCity, playerPortrait, portraitForHero } from '../local-npcs.js';
import { executeNpcChatCommand, previewNpcChatCommand } from '../npc-dialogue.js';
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
} from '../combat-skills.js';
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
} from '../stroll-lore/index.js';
import { constitutionForHero, npcConstitutionDetails, npcConstitutionLabel, playerConstitutionView } from '../constitutions.js';
import { CATEGORY_VI, ITEMS, RARITY_VI, itemGroup } from '../economy-data.js';
import {
  EQUIP_SLOTS,
  equipmentView,
  executeEquipmentCommand,
  previewEquipmentCommand,
  slotForItem,
} from '../equipment.js';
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
} from '../economy.js';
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
} from '../character-power.js';
import { evaluateBreakthrough, executeWorldCommand, readWonderDay } from '../world-mystic.js';
import { executeGuildCommand, previewGuildCommand, renderGuildEstateSections } from '../guilds.js';
import { executeAdventureCommand, previewAdventureCommand } from '../adventures.js';
import { executeAuctionCommand, renderAuctionSection } from '../auction-nemesis.js';
import { executeAbodeEventCommand, renderAbodeSection, renderCommissionSection, renderTournamentSection } from '../abode-events.js';
import { executeGateCommand } from '../gates.js';
import { executeWildCommand, previewWildCommand, renderWildernessBestiarySections } from '../wilderness.js';
import { renderRealmsHub } from '../realms-screen.js';
import {
  executeSmuggleCommand,
  getCityTradePolicy,
  previewSmuggleCommand,
  renderBlackMarketSection,
} from '../black-market-intel.js';
import {
  compatibleEquippedSlotsForGem,
  computeSocketBonuses,
  executeSocketCommand,
  findSocketGem,
  previewSocketCommand,
  renderRunewordCodexSection,
} from '../talisman-socketing.js';
import { evaluateNpcBond } from '../social-dynamics.js';
import {
  executeNpcInteractionCommand,
  previewNpcInteractionCommand,
  reconcileNpcOutreach,
  renderNpcProposalsSection,
  renderNpcStallSection,
  renderWorldFeedSection,
} from '../npc-interactions.js';
import {
  executeEspionageCommand,
  getNpcDynamicState,
  helpNpcBreakthrough,
  previewEspionageCommand,
  supportGrandCalamity,
} from '../world-sim.js';
import {
  executeExpansionCommand,
  previewExpansionCommand,
  renderPlayerStallScreen,
  renderSpiritVeinSection,
} from '../expansion-screens.js';
import { readSpiritVein } from '../spirit-vein.js';


export const REALM_TIER_NAMES = [
  'Phàm Nhân',
  'Luyện Khí',
  'Trúc Cơ',
  'Kim Đan',
  'Nguyên Anh',
  'Hóa Thần',
];


export function verbOf(commandId) {
  const raw = String(commandId ?? '').trim();
  const idx = raw.indexOf(':');
  return idx < 0 ? raw : raw.slice(0, idx);
}

export function cityBagQty(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  const qty = bag[itemId] ?? bag[String(itemId)] ?? 0;
  return qty > 0 ? qty : 0;
}

export function effectLabel(effect) {
  if (!effect) return 'Vật giao thương';
  const parts = [];
  if (effect.exp) parts.push(`+${effect.exp} Tu Vi`);
  if (effect.qi) parts.push(`+${effect.qi} Linh khí`);
  if (effect.stamina) parts.push(`+${effect.stamina} Thể lực`);
  if (effect.fatigueRelief) parts.push(`-${effect.fatigueRelief} Mệt`);
  if (effect.heartDemonRelief) parts.push(`-${effect.heartDemonRelief} Tâm ma`);
  if (effect.toxicityRelief) parts.push(`-${effect.toxicityRelief} Đan độc`);
  return parts.join(', ');
}


export const tagRows = (section, tag) => ({ ...section, rows: (section.rows || []).map((r) => ({ ...r, tags: [tag] })) });

export function foldLongSideRows(sec, shown = 3) {
  const rows = Array.isArray(sec?.rows) ? sec.rows : [];
  if (rows.length <= shown) return sec;
  return {
    ...sec,
    moreLabel: sec.moreLabel || 'Xem thêm',
    rows: rows.map((r, i) => (r.isMore || i < shown ? r : { ...r, isMore: true })),
  };
}

