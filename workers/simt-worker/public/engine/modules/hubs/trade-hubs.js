/** Trade-pillar hub screens: Phường Thị (bazaar), Động Phủ (estate), Bách Nghệ (crafts), and Kho Khố (treasury). */
import { renderBookmarksSection } from '../wild-harvest-marks.js';
import { recipeScrollBagRows } from '../recipe-scrolls.js';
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
import { renderCookingSection } from '../cooking.js';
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
import { marketVendor } from '../haggling.js';
import { renderWantedSection } from '../notices.js';
import { executeAuctionCommand, renderAuctionSection } from '../auction-nemesis.js';
import { executeAbodeEventCommand, renderAbodeSection, renderCommissionSection, renderTournamentSection } from '../abode-events.js';
import { renderAbodeQueueSynergySection } from '../tactics-avatar-queue.js';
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
  renderRivalGuildSection,
} from '../world-sim.js';
import {
  executeExpansionCommand,
  previewExpansionCommand,
  renderPlayerStallScreen,
  renderSpiritVeinSection,
} from '../expansion-screens.js';
import { readSpiritVein } from '../spirit-vein.js';
import { getActiveAbodeWard, renderAbodeWardSection, renderArtifactSection } from '../artifact-abode-wards.js';
import { computeHeavenlyBoardBonuses } from '../heavenly-board.js';
import { getPillRecipes, renderAlchemyFurnaceSection } from '../alchemy-furnace.js';
import { renderArtifactCraftSection, renderWorkshopRecipesSection } from '../crafting-workshop.js';
import { renderWeaponLegendsSection } from '../gear-provenance.js';
import { computeAllCraftRenown, getCraftDisciplineLabelVi, getCraftStanding, renderCraftPatronageSection } from '../craft-renown.js';
import { hasUpgradedStowedGear } from '../gear-memory.js';
import { renderPuppetForgeSection } from '../soul-puppets-wounds.js';
import { biomeOfCity } from '../bestiary-data.js';
import { FLAME_FUSIONS, WILD_FLAMES, flameArtCode, renderFlameTribulationSection } from '../flame-tribulation.js';
import {
  APPRAISAL_RELICS,
  DECONSTRUCT_TABLE,
  GEAR_GROWTH_FORKS,
  NAMED_BLUEPRINTS,
  TRANSMUTE_CHAINS,
  renderWorkshopEvolutionSection,
} from '../workshop-evolution.js';

import { REALM_TIER_NAMES, foldLongSideRows, tagRows, verbOf } from './shared.js';
import { getFormationCatalogView } from '../formations.js';
import { getBreederOverview, getCityProfessionDemand } from '../profession-economy.js';
import { getCityEconomyView } from '../world-sim/city-economy.js';
import { renderMaritimeSection } from '../maritime-trade.js';

function localPriceStatus(city) {
  const factor = city?.priceFactorPermille ?? 1000;
  const delta = Math.round((factor - 1000) / 10);
  return `Giá tại đây ${delta >= 0 ? '+' : ''}${delta}%`;
}

const SHOWN_GOODS = 10;

export function renderBazaarHub(state) {
  const market = renderMarketScreen(state);
  const stall = renderPlayerStallScreen(state);
  const ships = renderCaravanScreen(state);
  const [, loan] = renderBankScreen(state).sections;
  const city = findCity(state.player?.currentCityId ?? 1);
  const isStallOpen = stall.commands.length === 0;

  const shock = state.cityMarketShocks?.[city?.id] ?? state.cityMarketShocks?.[String(city?.id)];
  const isShocked = shock && typeof shock === 'object' && (shock.expiresDay == null || shock.expiresDay > (state.clock?.dayIndex ?? 0));
  // One line of advice, the most pressing first; the others wait behind its "?".
  const advice = [
    isShocked && `Giá ở ${city?.nameVi} đang biến động: ${shock.reasonVi}`,
    ...market.alerts.map((alert) => alert.message),
    market.recommendation,
  ].filter(Boolean);

  // Two counters, never mixed: what the keeper sells, and what the player carries.
  const goods = market.sections[0];
  const itemIdOf = (r) => Number(r.key.slice(5));
  const cellOf = (r, column) => r.cells[goods.columns.indexOf(column)];
  const shelfMeta = (itemId, side) => {
    const item = findItem(itemId) ?? {};
    const price = getCityItemPrice(state, city.id, item);
    const unitPrice = Math.max(0, Math.trunc(Number(side === 'buy' ? price.buyPrice : price.sellPrice) || 0));
    const basePrice = Math.max(0, Math.trunc(Math.round(Number(item.basePrice) || unitPrice)));
    const ownedQty = Math.max(0, Math.trunc(Number(state.bag?.[city.id]?.[itemId]) || 0));
    const specialtyNames = String(city.specialtyVi ?? '').split(/[&、·]/).map((name) => name.trim()).filter(Boolean);
    return {
      itemId, itemCode: item.code ?? '', category: item.category ?? '', categoryLabelVi: CATEGORY_VI[item.category] ?? '',
      rarity: item.rarity ?? 'common', unitPrice, basePrice,
      priceDeltaPct: Math.round(((unitPrice - basePrice) / Math.max(1, basePrice)) * 100), ownedQty,
      isSpecialty: Boolean(specialtyNames.some((name) => `${item.nameVi ?? ''} ${item.descVi ?? ''}`.includes(name)) || item.originCityIds?.includes(city.id)),
      canAfford: side === 'sell' || (state.ledger?.liquid ?? 0) >= unitPrice,
    };
  };
  let shownCount = 0;
  const buyRows = goods.rows.filter((r) => r.commands.some((c) => c.id === `buy:${itemIdOf(r)}`)).map((r) => {
    const itemId = itemIdOf(r);
    const buy = r.commands.find((c) => c.id === `buy:${itemId}`);
    const isCheap = r.tags.includes('cheap');
    const isShown = isCheap || shownCount < SHOWN_GOODS;
    if (isShown) shownCount += 1;
    return {
      ...r,
      cells: [r.cells[0], cellOf(r, 'Loại'), cellOf(r, 'Mua')],
      commands: [buy, { id: `haggle:open:${itemId}:1`, label: 'Trả giá', kind: 'Secondary', requiresQuantity: false, hasPreview: false, isQuick: true }],
      flag: isCheap ? { text: 'Giá hời', tone: 'good' } : null,
      isMuted: !buy.isQuick,
      isMore: !isShown,
      ...shelfMeta(itemId, 'buy'),
    };
  });
  const sellRows = goods.rows.filter((r) => r.tags.includes('owned')).map((r) => {
    const itemId = itemIdOf(r);
    const price = cellOf(r, 'Bán');
    return {
      ...r,
      key: `own:${itemId}`,
      cells: [r.cells[0], cellOf(r, 'Loại'), `×${cellOf(r, 'Trong túi')}`, price],
      commands: [
        ...r.commands.filter((c) => c.id !== `buy:${itemId}`).map((c) => (c.id === `sell:${itemId}`
          ? { ...c, kind: 'Primary', isQuick: true, quickLabel: 'Bán 1', quickCost: `${price} linh thạch · 2 ngày` }
          : c)),
        ...(isStallOpen ? [{ id: `list:${itemId}`, label: 'Bày sạp', kind: 'Secondary', requiresQuantity: true, hasPreview: true, cost: 'Bán dần, +12%' }] : []),
      ],
      isMuted: false,
      ...shelfMeta(itemId, 'sell'),
    };
  });

  const npcStalls = renderNpcStallSection(state);
  const manualList = getComprehendableBasicSkills(state);
  const manualSection = manualList.length > 0
    ? {
      heading: 'Sạp Bí Kíp · Công Pháp Cơ Bản',
      columns: ['Công pháp', 'Phẩm giai', 'Vai trò', 'Giá'],
      rows: manualList.map((s) => {
        const reqName = s.minRealmTier > 0 ? (REALM_TIER_NAMES[s.minRealmTier] ?? `Bậc ${s.minRealmTier}`) : 'Phàm Nhân';
        const commands = s.unlocked
          ? [{ id: `buy_skill:${s.code}`, label: 'Mua bí kíp', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${s.price} linh thạch` }]
          : [];
        return {
          key: `manual:${s.code}`,
          cells: [s.nameVi, s.gradeVi, `${s.roleLabelVi} · ${s.elementLabelVi}`, `${s.price} linh thạch`],
          commands,
          title: s.nameVi,
          subtitle: `${s.gradeVi} · ${s.roleLabelVi} · ${s.elementLabelVi}`,
          flag: s.unlocked ? { text: 'Mua được', tone: 'good' } : { text: `Cần ${reqName}`, tone: 'warn' },
          details: [
            { label: 'Hiệu quả', value: s.effectSummaryVi },
            { label: 'Mô tả', value: s.descVi },
            { label: 'Tự lĩnh ngộ', value: `${s.chancePct}% (${s.matchAttrsLabelVi})` },
            { label: 'Cảnh giới tối thiểu', value: reqName },
          ],
          rarityHint: s.grade === 'hoang' ? 'rare' : 'uncommon',
          isMuted: !s.unlocked,
          isMore: !s.unlocked,
          tags: ['trade'],
        };
      }),
      moreLabel: 'Bí kíp cảnh giới cao',
      emptyText: 'Đã sở hữu toàn bộ bí kíp cơ bản.',
      viewMode: 'DefaultTable',
    }
    : null;
  const abodeWard = getActiveAbodeWard(state);
  const boardBonuses = computeHeavenlyBoardBonuses(state);
  const blackMarket = renderBlackMarketSection(state, {
    extraRiskReductionPct: (computeSocketBonuses(state).smuggleRiskReductionPct || 0)
      + (abodeWard.smuggleRiskReductionPct || 0)
      + (boardBonuses.smuggleRiskReductionPct || 0),
    extraProfitPct: boardBonuses.smuggleProfitPct || 0,
  });
  const cityPolicy = getCityTradePolicy(state, city?.id ?? 1);
  const isBid = (r) => r.commands.some((c) => c.id.startsWith('npc_stall:sell:'));
  const bidRows = npcStalls?.rows.filter(isBid) ?? [];
  const offerRows = npcStalls?.rows.filter((r) => !isBid(r)) ?? [];
  const sections = [
    { ...goods, counter: 'buy', heading: 'Hàng ở quầy', columns: ['Vật phẩm', 'Loại', 'Giá'], rows: buyRows, moreLabel: 'Hàng khác' },
    {
      ...goods,
      counter: 'sell',
      heading: 'Đồ trong túi',
      columns: ['Vật phẩm', 'Loại', 'Đang có', 'Bán được'],
      rows: sellRows,
      emptyText: 'Túi đang trống, chưa có gì để bán.',
    },
    bidRows.length > 0 ? { ...npcStalls, counter: 'sell', heading: 'Danh sĩ thu mua', rows: bidRows } : null,
    renderAuctionSection(state),
    blackMarket ? { ...blackMarket, counter: 'sell' } : null,
    manualSection,
    offerRows.length > 0 ? { ...npcStalls, heading: 'Sạp của danh sĩ', rows: offerRows } : null,
    {
      ...stall.sections[0],
      counter: 'sell',
      heading: `Sạp của ta · ${city?.nameVi ?? ''}`,
      emptyText: isStallOpen
        ? 'Sạp đang trống. Chọn một món có trong túi rồi bấm Bày sạp.'
        : 'Chưa có chỗ. Xin một chỗ bày sạp để đồ trong túi tự bán dần với giá cao hơn 12%.',
    },
    ...ships.sections,
    renderMaritimeSection(state),
    renderRivalGuildSection(state),
    loan,
  ].filter(Boolean).map((sec, index) => (index <= 1 ? sec : tagRows(foldLongSideRows(sec), 'trade')));
  sections.splice(2, 0, renderWantedSection(state));
  sections.push(tagRows(renderCityDemandSection(state, city?.id ?? 1), 'trade'));

  const debt = state.bank?.debt ?? 0;
  return {
    screenId: 'trade.bazaar',
    layout: 'trade-workspace',
    title: `Phường Thị · ${city?.nameVi ?? ''}`,
    statusLine: debt > 0
      ? `${localPriceStatus(city)} · ${cityPolicy.labelVi} · Nợ ${formatInt(debt)}`
      : `${localPriceStatus(city)} · ${cityPolicy.labelVi}`,
    recommendation: advice[0],
    adviceNotes: advice.slice(1),
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [
      { key: 'all', label: 'Tất cả' },
      { key: 'pill', label: 'Đan dược' },
      { key: 'material', label: 'Nguyên liệu' },
      { key: 'gear', label: 'Pháp khí' },
    ],
    metrics: [], // the status line carries the local price level
    alerts: [],
    vendor: marketVendor(state),
    bazaarMeta: {
      cityNameVi: city?.nameVi ?? '',
      priceDeltaPct: Math.round(((city?.priceFactorPermille ?? 1000) - 1000) / 10),
      policyLabelVi: cityPolicy.labelVi,
      isShocked: Boolean(isShocked),
      shockReasonVi: isShocked ? String(shock.reasonVi || '') : '',
      liquidCash: Math.round(Number(state.ledger?.liquid) || 0),
      isStallOpen,
      quickLinks: [
        { screenId: 'self.inventory', labelVi: 'Hành Trang' },
        { screenId: 'trade.estate', labelVi: 'Động Phủ' },
        { screenId: 'trade.crafts', labelVi: 'Bách Nghệ' },
      ],
    },
    commands: stall.commands.map((c) => ({ ...c, counter: 'sell' })),
    sections,
  };
}

/** Everything the player owns in place: the cave abode, the spirit vein, spirit fields and the vaults. */
export function renderEstateHub(state) {
  const farm = renderFarmScreen(state);
  const vault = renderWarehouseScreen(state);
  const [stones] = renderBankScreen(state).sections;
  const vein = readSpiritVein(state);
  const readyCount = farm.sections[0].rows.filter((r) => r.commands.some((c) => c.id.startsWith('harvest:'))).length;
  const ledger = renderLedgerScreen(state).sections[0];
  const hasAbode = Boolean(state.abode?.founded);

  return {
    screenId: 'trade.estate',
    title: 'Động Phủ',
    statusLine: readyCount > 0
      ? `${readyCount} thửa đã chín`
      : vein.founded ? vein.gradeNameVi : (hasAbode ? 'Động phủ đã lập' : 'Chưa khai động phủ'),
    recommendation: readyCount > 0
      ? `Có ${readyCount} thửa linh điền đã chín, thu hoạch được rồi.`
      : hasAbode ? '' : 'Lên Luyện Khí là khai lập được động phủ. Trước đó cứ gieo linh điền và tích linh thạch.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    defaultChip: 'abode',
    filterChips: [
      { key: 'all', label: 'Tất cả' },
      { key: 'abode', label: 'Động phủ' },
      { key: 'vein', label: 'Linh mạch' },
      { key: 'farm', label: 'Linh điền' },
      { key: 'vault', label: 'Khố tàng' },
    ],
    metrics: [
      { label: 'Linh thạch', value: formatInt(state.ledger?.liquid ?? 0), hint: `Linh khố ${formatInt(state.ledger?.safe ?? 0)}`, tone: 'Neutral' },
      { label: 'Linh mạch', value: vein.founded ? vein.gradeNameVi : 'Chưa khai', hint: vein.founded ? `+${formatInt(vein.monthlyYield)} mỗi tháng` : '', tone: vein.founded ? 'Positive' : 'Neutral' },
    ],
    alerts: farm.alerts || [],
    commands: [...farm.commands, ...vault.commands],
    sections: [
      tagRows(renderAbodeSection(state), 'abode'),
      tagRows(renderAbodeQueueSynergySection(state), 'abode'),
      tagRows(renderAbodeWardSection(state), 'abode'),
      tagRows({ ...renderSpiritVeinSection(state), viewMode: 'VeinGauge' }, 'vein'),
      ...farm.sections.map((s) => tagRows({ ...s, viewMode: 'SpiritFieldPlots' }, 'farm')),
      tagRows(stones, 'vault'),
      ...vault.sections.map((s) => tagRows(s, 'vault')),
      foldedLedger(ledger),
      tagRows({ ...renderFormationStockSection(state), viewMode: 'FormationDiscs' }, 'abode'),
      tagRows(renderBreederSection(state), 'abode'),
    ],
  };
}

const signedPct = (n) => `${n > 0 ? '+' : ''}${n}%`;

/** Read-only: the four consumable arrays, their stock, and which one is running. */
function renderFormationStockSection(state) {
  const view = getFormationCatalogView(state);
  const rows = view.entries.map((f) => {
    const status = f.isActive
      ? `Đang vận hành · còn ${view.active.daysLeft} ngày`
      : f.canCraft ? 'Khắc được' : (f.craftBlockVi ?? 'Chưa khắc được');
    return {
      key: `formation:${f.code}`,
      cells: [f.nameVi, `×${f.owned}`, status],
      title: f.nameVi,
      subtitle: `${f.durationDays} ngày · ${f.qiCost} linh khí`,
      flag: f.isActive ? { text: `Còn ${view.active.daysLeft} ngày`, tone: 'good' } : (f.canDeploy ? { text: 'Sẵn trong kho', tone: 'good' } : null),
      details: [
        { label: 'Hiệu quả', value: f.descVi },
        { label: 'Nguyên liệu', value: f.inputs.map((i) => `${i.nameVi} ${i.owned}/${i.qty}`).join(', ') },
      ],
      commands: [
        hubCmd(`formation:craft:${f.code}`, 'Khắc trận', f.canCraft ? 'Primary' : 'Secondary', `${f.qiCost} linh khí`),
        hubCmd(`formation:deploy:${f.code}`, 'Bày trận', f.canDeploy ? 'Primary' : 'Secondary', `${f.durationDays} ngày`),
      ],
      isMuted: !f.canCraft && !f.canDeploy && !f.isActive,
    };
  });
  return {
    heading: 'Trận Bàn Tiêu Hao',
    columns: ['Trận đồ', 'Tồn kho', 'Trạng thái'],
    rows,
    viewMode: 'DefaultTable',
    emptyText: 'Chưa có trận đồ nào.',
  };
}

/** Read-only: reagents the tamed beasts can yield; hidden for characters without beasts. */
function renderBreederSection(state) {
  const rows = getBreederOverview(state).map((b) => ({
    key: `breed:${b.beastId}`,
    cells: [
      b.nameVi,
      b.reagentNameVi || '—',
      b.canHarvest ? 'Thu được' : (b.cooldownDaysLeft > 0 ? `Hồi phục ${b.cooldownDaysLeft} ngày` : b.reasonVi),
    ],
    title: b.nameVi,
    commands: b.canHarvest ? [hubCmd(`breed:harvest:${b.beastId}`, 'Thu linh tài', 'Primary')] : [],
    flag: b.canHarvest ? { text: 'Thu được', tone: 'good' } : null,
    isMuted: !b.canHarvest,
  }));
  return {
    heading: 'Thu Yêu Tài Linh Thú',
    columns: ['Linh thú', 'Nguyên liệu', 'Trạng thái'],
    rows,
    viewMode: 'DefaultTable',
    isHiddenWhenEmpty: true,
  };
}

const DEMAND_LEVEL_VI = { high: 'Cao', mid: 'Vừa', low: 'Thấp' };
const MARKET_SCARCITY_VI = { surplus: 'Dư thừa', balanced: 'Cân bằng', scarce: 'Khan hiếm' };

/** Read-only: which crafts this city wants, plus its overall market stock level. */
function renderCityDemandSection(state, cityId) {
  const demand = getCityProfessionDemand(state, cityId);
  const econ = getCityEconomyView(state, demand.cityId);
  const marketVi = MARKET_SCARCITY_VI[econ.scarcityTag] ?? MARKET_SCARCITY_VI.balanced;
  return {
    heading: 'Tín Hiệu Cầu–Cung Thành Trấn',
    columns: ['Ngành nghề', 'Mức cầu', 'Độ khan hiếm'],
    note: `Thị trường ${demand.cityNameVi}: ${marketVi} · giá ${signedPct(econ.priceHintPct)}`,
    scarcityTag: econ.scarcityTag,
    priceHintPct: econ.priceHintPct,
    rows: [
      {
        key: `market:${demand.cityId}`,
        cells: ['Thị trường chung', marketVi, `Giá ${signedPct(econ.priceHintPct)}`],
        commands: [],
        isMuted: econ.scarcityTag === 'balanced',
      },
      ...demand.demands.map((d) => ({
        key: `demand:${d.discipline}`,
        cells: [d.labelVi, DEMAND_LEVEL_VI[d.demandLevel] ?? DEMAND_LEVEL_VI.low, signedPct(d.scarcityPct)],
        commands: [],
        flag: d.demandLevel === 'high' ? { text: 'Đang cần', tone: 'good' } : null,
        isMuted: d.demandLevel === 'low',
      })),
    ],
    commands: [],
    viewMode: 'DefaultTable',
  };
}

function foldedLedger(ledger) {
  return tagRows({ ...ledger, rows: ledger.rows.map((r, i) => ({ ...r, isMore: i >= 3 })), isHiddenWhenEmpty: true, moreLabel: 'Các khoản trước' }, 'vault');
}

const hubCmd = (id, label, kind = 'Secondary', cost = '') => ({ id, label, kind, requiresQuantity: false, hasPreview: true, cost });
const FLAME_CODE_BY_NAME = new Map([...WILD_FLAMES, ...FLAME_FUSIONS].map((f) => [f.nameVi, f.code]));
const RELIC_BY_NAME = new Map(APPRAISAL_RELICS.map((r) => [r.nameVi, r]));
const APPRAISAL_STAGE_VI = { unknown: 'Chưa khảo sát', examined: 'Đã khảo sát', understood: 'Đã lĩnh hội' };
const slotLabelOf = (key) => EQUIP_SLOTS.find((s) => s.key === key)?.label ?? key;

/** Renders a lazily-initialised module section without creating its save slot on a character that never used it. */
function renderWithoutInit(state, key, render) {
  return state.player?.[key] ? render(state) : render({ ...state, player: { ...state.player } });
}

function bagHere(state) {
  return state.bag?.[state.player?.currentCityId ?? 1] ?? {};
}

/** Dị Hỏa & Đan/Khí Kiếp (S1/S2) adapted to hub rows with commands. Empty and hidden for a fresh mortal. */
function renderFlameTribulationHubSection(state) {
  const sec = renderWithoutInit(state, 'flameTrib', renderFlameTribulationSection);
  const ft = state.player?.flameTrib;
  const owned = new Set([...(ft?.ownedWildFlames ?? []), ...(ft?.fusedFlames ?? [])]);
  const fusable = FLAME_FUSIONS.filter((f) => !owned.has(f.code) && f.inputs.every((code) => owned.has(code)));
  const guard = (kind) => [
    hubCmd(`flame_trib:guard_${kind}:qi`, 'Hộ kiếp bằng linh khí', 'Primary', '30 linh khí'),
    hubCmd(`flame_trib:guard_${kind}:talisman`, 'Hộ kiếp bằng lôi phù', 'Secondary', '1 Cửu Tiêu Lôi Phù'),
    hubCmd(`flame_trib:guard_${kind}:ignore`, 'Bỏ qua', 'Danger'),
  ];
  let livingIdx = 0;
  const rows = sec.rows.map((r) => {
    let commands = [];
    if (r.category === 'Dị hỏa') {
      const code = FLAME_CODE_BY_NAME.get(r.nameVi);
      if (code && code !== ft?.activeWildFlame) commands.push(hubCmd(`flame_trib:equip:${code}`, 'Vận dụng'));
      for (const f of fusable.filter((x) => x.inputs[0] === code)) commands.push(hubCmd(`flame_trib:fuse:${f.code}`, `Dung hợp ${f.nameVi}`, 'Danger'));
    } else if (r.category === 'Đan kiếp') {
      commands = guard('pill');
    } else if (r.category === 'Khí kiếp') {
      commands = guard('artifact');
    } else if (r.category === 'Đan linh') {
      const pill = ft?.livingPills?.[livingIdx++];
      if (pill) {
        if (!pill.sealed) commands.push(hubCmd(`flame_trib:seal_pill:${pill.id}`, 'Phong ấn', 'Secondary', '1 Tụ Linh Ngọc'));
        commands.push(hubCmd(`flame_trib:consume_pill:${pill.id}`, 'Phục dụng', 'Primary'), hubCmd(`flame_trib:sell_pill:${pill.id}`, 'Bán'));
      }
    }
    const effect = r.category === 'Lôi tôi luyện' ? slotLabelOf(r.effect) : r.effect;
    const flameCode = r.category === 'Dị hỏa' ? FLAME_CODE_BY_NAME.get(r.nameVi) : null;
    return { cells: [r.category, effect, r.status], commands, title: r.nameVi ?? r.category, art: flameCode ? flameArtCode(flameCode) : undefined, details: [] };
  });
  // Wild flames only show where they dwell, and only once the player has entered cultivation.
  if ((state.cultivation?.realmTier ?? 0) >= 1) {
    const biome = biomeOfCity(state.player?.currentCityId ?? 1);
    for (const flame of WILD_FLAMES) {
      const here = flame.biome === biome.code || (flame.code === 'azure_lotus_flame' && biome.isVolcanic);
      if (!here || owned.has(flame.code)) continue;
      rows.push({ cells: ['Dị hỏa hoang', flame.nameVi, `Hỏa tính ${flame.temper}`], commands: [hubCmd(`flame_trib:tame:${flame.code}`, 'Thu phục', 'Danger', 'Mỗi mùa 1 lần')], title: flame.nameVi, art: flame.code, details: [] });
    }
  }
  return { ...sec, rows };
}

/** Phân Giải, Cổ Phương & Giám Định (S3/A3/A5) adapted to hub rows with commands. Empty and hidden for a fresh mortal. */
function renderWorkshopEvolutionHubSection(state) {
  const sec = renderWithoutInit(state, 'craftEvo', renderWorkshopEvolutionSection);
  const evo = state.player?.craftEvo;
  const evolutionUnlock = Number(evo?.deconstructedCount || 0) + Number(evo?.transmutedCount || 0) >= 3;
  const emittedBlueprintCodes = new Set();
  const rows = sec.rows.map((r) => {
    const commands = [];
    const relic = r.category === 'Di vật' ? RELIC_BY_NAME.get(r.detail) : null;
    if (relic && r.status === 'unknown') commands.push(hubCmd(`craft_evo:appraise:${relic.itemId}`, 'Khảo sát', 'Primary'));
    else if (relic && r.status === 'examined') commands.push(hubCmd(`craft_evo:appraise:${relic.itemId}`, 'Lĩnh hội', 'Primary'));
    const bp = relic && (r.status === 'understood' || evolutionUnlock) ? NAMED_BLUEPRINTS[relic.linkedBlueprintCode] : null;
    if (bp && state.player?.equipment?.[bp.slot] != null
      && (bp.baseItemId === undefined || state.player.equipment[bp.slot] === bp.baseItemId)
      && evo?.slotBlueprints?.[bp.slot]?.blueprintCode !== bp.code
      && (r.status === 'understood' || evolutionUnlock)) {
      const missing = Object.entries(bp.essences || {}).filter(([k, q]) => (evo?.essences?.[k] ?? 0) < q);
      commands.push(hubCmd(`craft_evo:forge_bp:${bp.code}`, `Rèn ${bp.nameVi}`, 'Primary', missing.length ? `Thiếu tinh chất · ${bp.fee} linh thạch` : `${bp.fee} linh thạch`));
      emittedBlueprintCodes.add(bp.code);
    }
    const forkSlot = r.category === 'Khí hồn' && r.status === 'Có thể chọn nhánh' ? EQUIP_SLOTS.find((s) => s.label === r.detail) : null;
    if (forkSlot) {
      for (const [branch, fork] of Object.entries(GEAR_GROWTH_FORKS)) commands.push(hubCmd(`craft_evo:fork:${forkSlot.key}:${branch}`, fork.nameVi));
    } else if (r.category === 'Khí hồn' && r.slotKey) {
      commands.push(hubCmd(`craft_evo:reset_fork:${r.slotKey}`, 'Tẩy khí hồn', 'Danger', '200 linh thạch'));
    }
    const status = APPRAISAL_STAGE_VI[r.status] ?? (r.category === 'Danh phổ' || (r.category === 'Khí hồn' && !forkSlot) ? slotLabelOf(r.status) : r.status);
    return { cells: [r.category, r.detail, status], commands, title: r.detail, details: [] };
  });
  if (evolutionUnlock) {
    for (const bp of Object.values(NAMED_BLUEPRINTS)) {
      if (emittedBlueprintCodes.has(bp.code) || state.player?.equipment?.[bp.slot] == null
        || (bp.baseItemId !== undefined && state.player.equipment[bp.slot] !== bp.baseItemId)
        || evo?.slotBlueprints?.[bp.slot]?.blueprintCode === bp.code) continue;
      const missing = Object.entries(bp.essences || {}).filter(([k, q]) => (evo?.essences?.[k] ?? 0) < q);
      rows.push({ cells: ['Danh phổ', bp.nameVi, 'Có thể rèn'], commands: [hubCmd(`craft_evo:forge_bp:${bp.code}`, `Rèn ${bp.nameVi}`, 'Primary', missing.length ? `Thiếu tinh chất · ${bp.fee} linh thạch` : `${bp.fee} linh thạch`)], title: bp.nameVi, details: [] });
      emittedBlueprintCodes.add(bp.code);
    }
  }
  if (evo) {
    for (const chain of Object.values(TRANSMUTE_CHAINS)) {
      const missingEssence = Object.entries(chain.essences).some(([k, q]) => (evo.essences?.[k] ?? 0) < q);
      const missingItem = Object.entries(chain.reqItems || {}).some(([id, q]) => (bagHere(state)[id] ?? 0) < q);
      const missingFee = (state.ledger?.liquid ?? 0) < chain.fee;
      const missing = [missingEssence && 'thiếu tinh chất', missingItem && 'thiếu vật phẩm nền', missingFee && 'thiếu linh thạch'].filter(Boolean);
      rows.push({ cells: ['Cổ phương', chain.nameVi, missing.length ? `${chain.descVi} · ${missing.join(', ')}` : chain.descVi], commands: [hubCmd(`craft_evo:transmute:${chain.code}`, 'Chuyển hóa', missing.length ? 'Disabled' : 'Primary', missing.length ? missing.join(' · ') : `${chain.fee} linh thạch`)], title: chain.nameVi, details: [] });
    }
  }
  // Deconstruction opens once the forge has been upgraded at least once.
  if ((state.player?.workshop?.forgeTier ?? 0) >= 1) {
    const bag = bagHere(state);
    const deconstructIds = Object.keys(bag)
      .map(Number)
      .filter((id) => DECONSTRUCT_TABLE[id] && Number(bag[id]) > 0)
      ;
    for (const itemId of deconstructIds) {
      const name = findItem(itemId)?.nameVi ?? `Vật phẩm #${itemId}`;
      const dangerous = [36, 55].includes(itemId) || hasUpgradedStowedGear(state, itemId);
      rows.push({ cells: ['Phân giải (Tinh chất)', `${dangerous ? 'Cẩn trọng · ' : ''}${name}`, `Còn ${bag[itemId]}`], commands: [hubCmd(`craft_evo:deconstruct:${itemId}:1`, dangerous ? 'Phân giải 1 · Cẩn trọng' : 'Phân giải 1')], title: name, details: dangerous ? [{ label: 'Cảnh báo', value: 'Vật phẩm có thể là di vật chưa thẩm định hoặc trang bị đã tôi luyện.' }] : [] });
    }
  }
  return { ...sec, rows };
}

/** What the player does with their hands: alchemy furnace, forging/talisman crafting, commissions, gathering, the guilds. */
export function renderCraftsHub(state) {
  const crafts = renderProfessionsScreen(state);
  const [guilds, gathering, trips, guildExchange] = renderGuildEstateSections(state);
  const alchemySection = renderAlchemyFurnaceSection(state);
  const workshopSection = renderWorkshopRecipesSection(state);
  const scrollRows = recipeScrollBagRows(state);
  const scrollCount = scrollRows.reduce((total, row) => total + Number(String(row.cells?.[1] ?? '').replace(/^×/, '') || 0), 0);
  const readyAlchemy = alchemySection.rows.filter((r) => r.key?.startsWith('alchemy_recipe:') && r.commands.some((c) => c.id.startsWith('alchemy:brew:'))).length;
  const readyOther = workshopSection.rows.filter((r) => r.key?.startsWith('recipe:') && r.commands.some((c) => c.id.startsWith('workshop:craft:'))).length;
  const allRenown = Object.entries(computeAllCraftRenown(state));
  const [topDiscipline, topData] = allRenown.reduce((top, entry) => entry[1].score > top[1].score ? entry : top);

  return {
    screenId: 'trade.crafts',
    title: 'Bách Nghệ',
    statusLine: `${readyAlchemy} đan phương · ${readyOther} khí/phù luyện được ngay`,
    recommendation: 'Hỏa Chủng lò đan tăng phẩm luyện đan; Dị Hỏa hoang cộng chiến lực & phá kháng hỏa. Linh phù #39–43 dùng chung cho Khảm Phù (Hành Trang), Hộ Sơn Trận (Động Phủ) và Trận Bàn.',
    recommendationCollapsible: true,
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    defaultChip: 'alchemy',
    filterChips: [
      { key: 'all', label: 'Tất cả' },
      { key: 'alchemy', label: 'Luyện đan' },
      { key: 'craft', label: 'Rèn & Phù' },
      { key: 'cook', label: 'Nấu nướng' },
      { key: 'commission', label: 'Ủy thác' },
      { key: 'gather', label: 'Thu thập' },
      { key: 'guild', label: 'Công hội' },
    ],
    metrics: [
      { label: 'Danh Nghệ', value: String(Math.round(topData.score)), hint: `${getCraftStanding(state, topDiscipline).titleVi} · ${getCraftDisciplineLabelVi(topDiscipline)}`, tone: 'Positive' },
      { label: 'Khai lò đan', value: String(readyAlchemy), hint: 'Đủ dược liệu trong túi', tone: readyAlchemy > 0 ? 'Positive' : 'Neutral' },
      { label: 'Rèn & chế phù', value: String(readyOther), hint: 'Đủ nguyên liệu trong túi', tone: readyOther > 0 ? 'Positive' : 'Neutral' },
      { label: 'Đồ phổ', value: `${scrollCount} quyển`, hint: 'Đang mang theo', tone: scrollCount > 0 ? 'Positive' : 'Neutral' },
    ],
    alerts: crafts.alerts || [],
    commands: crafts.commands,
    sections: [
      tagRows(alchemySection, 'alchemy'),
      tagRows(renderFlameTribulationHubSection(state), 'alchemy'),
      tagRows(workshopSection, 'craft'),
      tagRows(renderWorkshopEvolutionHubSection(state), 'craft'),
      ...(state.player?.gearProvenance?.legends?.length ? [tagRows(renderWeaponLegendsSection(state), 'craft')] : []),
      tagRows(renderArtifactSection(state), 'craft'),
      tagRows(renderArtifactCraftSection(state), 'craft'),
      tagRows(renderRunewordCodexSection(state), 'craft'),
      tagRows(renderPuppetForgeSection(state), 'craft'),
      renderCookingSection(state),
      tagRows(renderCommissionSection(state), 'commission'),
      tagRows(renderCraftPatronageSection(state), 'commission'),
      tagRows(gathering, 'gather'),
      tagRows(renderBookmarksSection(state), 'gather'),
      ...(trips ? [tagRows(trips, 'gather')] : []),
      tagRows(guilds, 'guild'),
      ...(guildExchange ? [tagRows(guildExchange, 'guild')] : []),
    ],
  };
}

/** No longer a tab: its parts now live in the abode and the bazaar. Still answers for existing links. */
export function renderTreasuryHub(state) {
  const bank = renderBankScreen(state);
  return {
    screenId: 'trade.treasury',
    title: 'Linh Khố',
    statusLine: `Linh khố ${formatInt(state.ledger?.safe ?? 0)} · Nợ ${formatInt(state.bank?.debt ?? 0)}`,
    recommendation: '',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: bank.metrics,
    alerts: bank.alerts || [],
    commands: [],
    sections: [...bank.sections, renderSpiritVeinSection(state), foldedLedger(renderLedgerScreen(state).sections[0])],
  };
}
