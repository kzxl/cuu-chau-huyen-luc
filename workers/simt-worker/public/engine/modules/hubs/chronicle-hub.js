/** World chronicle hub screen: Đại Hội, Dị Văn Lục, Kỳ quan, Hang Ổ, Bách Khoa Quái, Xếp hạng & Biên niên. */
import { formatInt } from '@kzxl/zerojs/text';
import { renderHomageEventsSection } from '../wanderers-easter.js';
import { getStoryArcsView } from '../story-arcs.js';
import { renderFarmMasterySection } from '../farm-systems.js';
import { renderWeaponLegendsSection } from '../gear-provenance.js';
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
import { CATEGORY_VI, ITEMS, RARITY_VI, findItem, itemGroup } from '../economy-data.js';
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
import { readLeisureState, renderSketchbookSection } from '../leisure.js';
import { readSpiritVein } from '../spirit-vein.js';
import { renderRegionalEventSection } from '../ascension-endgame.js';


function renderWonderSection(state) {
  const stamped = readLeisureState(state).stampedWonders;
  const rows = WONDERS.map((wonder) => {
    const city = findCity(wonder.cityId);
    const seenDay = readWonderDay(state, wonder.code);
    const seal = stamped[wonder.code] ?? null;
    const cmds = seenDay && !seal
      ? [{ id: `leisure:stamp:${wonder.code}`, label: 'Đóng triện lưu bút', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '0 ngày' }]
      : [];
    const details = [
      { label: 'Truyền thuyết', value: wonder.loreVi },
      { label: 'Cách tới', value: `Tới ${city.nameVi} rồi bấm Du ngoạn.` },
      ...(seal ? [{ label: seal.sealVi, value: seal.verseVi }] : []),
    ];
    return {
      cells: [wonder.nameVi, city.nameVi, findContinent(city.continent).nameVi, seal ? `Đã đóng triện` : seenDay ? 'Đã chiêm ngưỡng' : 'Chưa tới'],
      commands: cmds,
      title: wonder.nameVi,
      details,
      rarityHint: seenDay ? 'legendary' : 'common',
      isMuted: !seenDay,
      focusCityId: city.id,
      tags: ['wonder']
    };
  });
  const seen = rows.filter((r) => !r.isMuted).length;
  return {
    seen,
    section: {
      heading: `Du ngoạn ký · Kỳ quan thiên hạ (${seen}/${rows.length})`,
      columns: ['Kỳ quan', 'Thành', 'Đại lục', 'Trạng thái'],
      rows,
      viewMode: 'CollectionAlbum'
    }
  };
}

/** Strange tales book: leads to follow, progress on every continent, and the relics kept so far. */
function renderLoreSections(state) {
  const leadRows = openLeads(state).map((trace) => ({
    cells: [trace.titleVi, findCity(trace.toCityId).nameVi, findContinent(trace.continent).nameVi],
    commands: [],
    title: trace.titleVi,
    details: [
      { label: 'Manh mối', value: trace.clueVi },
      { label: 'Cách tới', value: `Tới ${findCity(trace.toCityId).nameVi} rồi bấm Du ngoạn.` }
    ],
    rarityHint: 'epic',
    focusCityId: trace.toCityId
  }));

  const share = ({ found, total }) => `${found}/${total}`;
  const landRows = STROLL_LORE.map(({ continent, hidden }) => {
    const progress = continentProgress(state, continent);
    const land = findContinent(continent);
    const hints = hidden.map((place, i) => {
      if (isFound(state, place.code)) return { label: 'Ẩn cảnh', value: `${place.nameVi} · ${findCity(place.cityId).nameVi}` };
      const missing = HIDDEN_NEEDS[i] - progress.tales.found;
      return { label: 'Ẩn cảnh', value: missing > 0 ? `Nghe thêm ${missing} chuyện lạ ở đây để biết lối.` : `Lối đã mở: Du ngoạn tại ${findCity(place.cityId).nameVi}.` };
    });
    const open = hidden.find((place, i) => !isFound(state, place.code) && progress.tales.found >= HIDDEN_NEEDS[i]);
    return {
      cells: [land.nameVi, share(progress.tales), share(progress.mysteries), share(progress.hidden), share(progress.relics)],
      commands: [],
      title: land.nameVi,
      details: [
        ...hints,
        { label: 'Dấu vết đã theo hết', value: share(progress.traces) },
        { label: 'Đủ bộ dị vật', value: '+60 Tu Vi, +40 danh, +1 ngộ đạo' }
      ],
      rarityHint: progress.relics.found === progress.relics.total ? 'legendary' : 'common',
      isMuted: progress.tales.found === 0 && progress.relics.found === 0,
      ...(open ? { focusCityId: open.cityId } : {})
    };
  });

  const relicRows = STROLL_LORE.flatMap(({ continent }) => relicHolders(continent)
    .filter((holder) => isFound(state, holder.code))
    .map(({ relic, kindVi, entry }) => ({
      cells: [relic.nameVi, findContinent(continent).nameVi, kindVi],
      commands: [],
      title: relic.nameVi,
      details: [
        { label: 'Lai lịch', value: relic.loreVi },
        { label: kindVi, value: entry.titleVi ?? entry.nameVi }
      ],
      rarityHint: 'legendary'
    })));

  const count = countDiscoveries(state);
  const section = (heading, columns, rows, extra = {}) => ({
    heading,
    columns,
    rows: rows.map((row) => ({ ...row, tags: ['lore'] })),
    viewMode: 'DefaultTable',
    ...extra
  });
  return {
    count,
    rankVi: loreRank(count).titleVi,
    relicCount: relicRows.length,
    sections: [
      section(`Dấu vết đang theo (${leadRows.length})`, ['Dấu vết', 'Dẫn tới', 'Nghe được ở'], leadRows, { isHiddenWhenEmpty: true }),
      section(`Dị Văn Lục (${count}/${LORE_TOTAL})`, ['Đại lục', 'Chuyện lạ', 'Kỳ án', 'Ẩn cảnh', 'Dị vật'], landRows),
      section(`Dị vật đã giữ (${relicRows.length}/${RELIC_TOTAL})`, ['Dị vật', 'Đại lục', 'Nguồn'], relicRows, { isHiddenWhenEmpty: true, viewMode: 'CollectionAlbum' })
    ]
  };
}

const DEATH_CAUSE_VI = { tribulation: 'Độ kiếp thất bại', slain: 'Tử trận' };

/** Fallen named heroes and unclaimed entombed relics. Read-only: never creates missing state. */
function renderFallenAndRelicsSection(state) {
  const npcStates = state?.worldSim?.npcStates;
  const stateOf = (id) => npcStates?.[id] ?? npcStates?.[String(id)];
  const fallenRows = HERO_NPCS.filter((h) => stateOf(h.id)?.alive === false).map((hero) => {
    const st = stateOf(hero.id);
    const causeVi = DEATH_CAUSE_VI[st.deathCause] ?? 'Thọ nguyên đã tận';
    const city = findCity(Number(hero.cityId ?? 0));
    const yearNote = Number.isFinite(Number(st.deathYear)) ? ` · Năm ${formatInt(Number(st.deathYear))}` : '';
    return {
      cells: [hero.nameVi, 'Vẫn lạc', city?.nameVi ?? '—', `${causeVi}${yearNote}`],
      commands: [],
      title: hero.nameVi,
      details: [{ label: 'Nguyên do', value: causeVi }],
      rarityHint: 'epic',
      isMuted: true,
      ...(city ? { focusCityId: city.id } : {}),
    };
  });

  const legacies = Array.isArray(state?.worldSim?.npcLegacies) ? state.worldSim.npcLegacies : [];
  const relicRows = legacies.filter((r) => r && !r.claimed).map((relic) => {
    const itemNameVi = findItem(Number(relic.itemId ?? 0))?.nameVi ?? `Di vật #${relic.itemId ?? '?'}`;
    const city = findCity(Number(relic.cityId ?? 0));
    const maker = relic.makerNameVi || 'Danh sư';
    return {
      cells: [itemNameVi, 'Di vật cổ mộ', city?.nameVi ?? '—', `Do ${maker} rèn · Chưa có chủ`],
      commands: [],
      title: itemNameVi,
      details: [{ label: 'Nguồn gốc', value: `Cổ mộ ${maker}` }],
      rarityHint: 'legendary',
      ...(city ? { focusCityId: city.id } : {}),
    };
  });

  return {
    code: 'fallen_and_relics',
    titleVi: 'Tiên Lộ Vẫn Lạc & Di Vật',
    heading: 'Tiên Lộ Vẫn Lạc & Di Vật Cổ Mộ',
    columns: ['Tên', 'Loại', 'Địa điểm', 'Ghi chú'],
    rows: [...fallenRows, ...relicRows],
    isHiddenWhenEmpty: true,
    viewMode: 'DefaultTable',
  };
}

export function renderChronicleHub(state) {
  const rankings = renderRankingsScreen(state);
  const chronicle = renderChronicleScreen(state);

  const chronSec = chronicle.sections?.[0];
  if (chronSec?.rows) {
    const entries = [...(state.chronicle || [])].slice(-20).reverse();
    chronSec.rows.forEach((r, idx) => {
      const cid = Number(entries[idx]?.cityId ?? 0);
      if (Number.isInteger(cid) && cid > 0 && findCity(cid)) r.focusCityId = cid;
    });
  }

  const wonders = renderWonderSection(state);
  const lore = renderLoreSections(state);
  const bestiary = renderWildernessBestiarySections(state);
  const tSec = renderTournamentSection(state);
  const rankRows = rankings.sections?.[0]?.rows || [];
  const myRankRow = rankRows.find((r) => r.isSelf);
  const rankLabel = myRankRow ? `Hạng #${myRankRow.cells[0]}/${rankRows.length}` : `—/${rankRows.length}`;
  const tagRows = (sec, tag) => ({ ...sec, rows: (sec.rows || []).map((r) => ({ ...r, tags: [tag] })) });
  const fallen = renderFallenAndRelicsSection(state);

  return {
    screenId: 'world.chronicle',
    storyArcs: getStoryArcsView(state),
    title: 'Phong Vân & Niên Giám',
    statusLine: `${rankLabel} · ${rankings.statusLine}`,
    recommendation: '',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    defaultChip: 'ranking',
    filterChips: [
      { key: 'all', label: 'Tất cả' },
      { key: 'bestiary', label: `Dã ngoại (${bestiary.discoveredCount}/${bestiary.totalLairs})` },
      { key: 'lore', label: `Dị văn (${lore.count}/${LORE_TOTAL})` },
      { key: 'wonder', label: `Kỳ quan (${wonders.seen}/${WONDERS.length})` },
      { key: 'tournament', label: 'Đại hội' },
      { key: 'ranking', label: 'Xếp hạng' },
      { key: 'chronicle', label: 'Biên niên' },
    ],
    metrics: [
      { label: 'Kỳ quan đã ngắm', value: `${wonders.seen}/${WONDERS.length}`, hint: 'Du ngoạn tại thành có kỳ quan', tone: 'Neutral' },
      { label: 'Dị văn đã ghi', value: `${lore.count}/${LORE_TOTAL}`, hint: `${lore.rankVi} · ${lore.relicCount}/${RELIC_TOTAL} dị vật`, tone: 'Neutral' },
    ],
    alerts: [],
    commands: [],
    sections: [
      tagRows(tSec, 'tournament'),
      renderWorldFeedSection(state),
      bestiary.lairsSection,
      bestiary.bestiarySection,
      ...(rankings.sections || []).map((s) => tagRows(s, 'ranking')),
      ...(chronicle.sections || []).map((s) => tagRows(s, 'chronicle')),
      ...lore.sections,
      ...((state.player?.gearProvenance?.legends?.length || state.worldSim?.npcArtifacts?.length) ? [tagRows(renderWeaponLegendsSection(state), 'chronicle')] : []),
      ...(fallen.rows.length ? [tagRows(fallen, 'chronicle')] : []),
      wonders.section,
      tagRows(renderSketchbookSection(state), 'wonder'),
      tagRows(renderRegionalEventSection(state), 'chronicle'),
      renderFarmMasterySection(state),
      renderHomageEventsSection(state),
    ],
  };
}

