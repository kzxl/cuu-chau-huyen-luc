import { formatInt } from '@kzxl/zerojs/text';
import { payLiquid } from '../core/ledger.js';
import { SimError, ensureCultivationState, ensureGuildAndFavorState, ensureWorldSimState, getEffectiveLifespan } from '../core/state.js';
import {
  CULTIVATION_TIERS,
  MYSTIC_REALMS,
  WONDERS,
  findCity,
  findContinent,
  findFaction,
  getCelestialPhenomenon,
} from '../core/world-data.js';
import { DAO_PATHS, HERO_NPCS, SUB_STAGE_NAMES, findDaoPath, findHero, getNpcPersona, getNpcRelations, getSpiritRootTier } from './character-data.js';
import { ITEMS } from './economy-data.js';
import {
  executeEconomyCommand,
  getCityItemPrice,
  previewEconomyCommand,
  renderBankScreen,
  renderCaravanScreen,
  renderFarmScreen,
  renderItemHubScreen,
  renderMarketScreen,
  renderProfessionsScreen,
  renderWarehouseScreen,
} from './economy.js';
import {
  computeActiveGear,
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
import { executeAbodeEventCommand, renderAbodeAndCommissionSections, renderTournamentSection } from './abode-events.js';
import { executeGateCommand, renderGatesSection } from './gates.js';
import {
  executeNpcInteractionCommand,
  previewNpcInteractionCommand,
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
  renderPlayerBankScreen,
  renderPlayerStallScreen,
} from './expansion-screens.js';

const EXPLORE_COOLDOWN = 5;

const REALM_TIER_NAMES = [
  'Phàm Nhân',
  'Luyện Khí',
  'Trúc Cơ',
  'Kim Đan',
  'Nguyên Anh',
  'Hóa Thần',
];

export const HUB_SCREEN_IDS = new Set([
  'self.cultivation',
  'self.inventory',
  'self.journal',
  'trade.bazaar',
  'trade.estate',
  'trade.treasury',
  'social.heroes',
  'social.letters',
  'world.realms',
  'world.chronicle',
]);

function verbOf(commandId) {
  const raw = String(commandId ?? '').trim();
  const idx = raw.indexOf(':');
  return idx < 0 ? raw : raw.slice(0, idx);
}

function cityBagQty(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  const qty = bag[itemId] ?? bag[String(itemId)] ?? 0;
  return qty > 0 ? qty : 0;
}

function effectLabel(effect) {
  if (!effect) return 'Vật giao thương';
  const parts = [];
  if (effect.exp) parts.push(`+${effect.exp} Tu Vi`);
  if (effect.qi) parts.push(`+${effect.qi} Linh khí`);
  if (effect.stamina) parts.push(`+${effect.stamina} Thể lực`);
  if (effect.fatigueRelief) parts.push(`-${effect.fatigueRelief} Mệt`);
  return parts.join(', ');
}

function realmCooldown(state, realm) {
  const visit = state.mysticVisits?.[realm.id] ?? state.mysticVisits?.[String(realm.id)];
  if (!visit || visit.lastExploredDay == null) return 0;
  return Math.max(0, visit.lastExploredDay + EXPLORE_COOLDOWN - (state.clock?.dayIndex ?? 0));
}

function renderCultivationHub(state) {
  const destiny = renderDestinyScreen(state);
  const c = ensureCultivationState(state);
  const tierIdx = c.realmTier ?? 0;
  const tier = CULTIVATION_TIERS.find((t) => t.tier === tierIdx) ?? CULTIVATION_TIERS[0];
  const subStageName = SUB_STAGE_NAMES[c.subStage] ?? 'Sơ Kỳ';
  const root = getSpiritRootTier(c.rootGrade);
  const daoPath = c.daoPath ? findDaoPath(c.daoPath) : null;
  const forecast = evaluateBreakthrough(state);
  const exp = c.cultivationExp ?? 0;
  const qi = c.spiritQi ?? 0;
  const maxQi = tier.maxQi + Math.max(0, Math.trunc(c.maxQiBonus || 0));
  const canBreakthrough = forecast.ready;
  const cityId = state.player?.currentCityId ?? 1;

  const pillRows = ITEMS
    .filter((item) => item.effect && cityBagQty(state, cityId, item.id) > 0)
    .map((item) => {
      const qty = cityBagQty(state, cityId, item.id);
      return {
        cells: [item.nameVi, `×${qty}`, effectLabel(item.effect), item.rarity],
        commands: [{ id: `use:${item.id}`, label: 'Dùng', kind: 'Primary', requiresQuantity: true, hasPreview: true, cost: 'Tức thì' }],
        title: item.nameVi,
        details: [
          { label: 'Công hiệu', value: effectLabel(item.effect) },
          { label: 'Mô tả', value: item.descVi || '—' },
        ],
        iconHint: item.category,
        rarityHint: item.rarity,
        isMuted: false,
      };
    });

  const commands = [
    { id: 'mystic:seclude:7', label: 'Bế Quan 7 ngày', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: 'Lịch luyện' },
    { id: 'mystic:seclude:15', label: 'Bế Quan 15 ngày', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Lịch luyện' },
    { id: 'mystic:seclude:30', label: 'Bế Quan 30 ngày', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Lịch luyện' },
    { id: 'mystic:purify', label: 'Tẩy Tủy Củng Cố', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '2 ngày' },
  ];
  if (canBreakthrough) {
    commands.push({ id: 'tribulation:start:steady', label: 'Độ Kiếp 3 Đợt (Thiên Kiếp)', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '3 đợt' });
    commands.push({ id: 'mystic:breakthrough:steady', label: 'Độ Kiếp Nhanh (Ổn Đạo)', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '1 ngày' });
    commands.push({ id: 'mystic:breakthrough:pill', label: 'Phục Đan Độ Kiếp', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: forecast.hasRecommendedPill ? 'Có đan' : 'Thiếu đan' });
    commands.push({ id: 'mystic:breakthrough:dao', label: 'Ngộ Đạo Hợp Thiên', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${c.daoInsights}/2 ngộ đạo` });
    commands.push({ id: 'mystic:breakthrough:force', label: 'Cưỡng Hành Độ Kiếp', kind: 'Danger', requiresQuantity: false, hasPreview: true, cost: '-10 năm thọ' });
  }
  for (const cmd of destiny.commands || []) commands.push(cmd);

  const btCommands = [
    { id: 'mystic:purify', label: 'Tẩy Tủy', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '2 ngày' },
  ];
  if (canBreakthrough) {
    btCommands.push(
      { id: 'tribulation:start:steady', label: 'Thiên Kiếp 3 Đợt', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '3 đợt' },
      { id: 'mystic:breakthrough:steady', label: 'Ổn Đạo Nhanh', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: forecast.hasWardTalisman ? 'Có phù' : '1 ngày' },
      { id: 'mystic:breakthrough:pill', label: 'Phục Đan', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: forecast.recommendedPillNameVi },
      { id: 'mystic:breakthrough:dao', label: 'Ngộ Đạo', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: 'Thiên Đạo' },
      { id: 'mystic:breakthrough:force', label: 'Cưỡng Hành', kind: 'Danger', requiresQuantity: false, hasPreview: true, cost: '+10 lực / -10 thọ' },
    );
    if (!(c.hiredProtectorBonus > 0)) {
      btCommands.push({ id: 'hire_escort', label: 'Thuê Hộ Pháp', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '+12 đạo tâm' });
    }
  }

  const btRows = [
    {
      cells: [
        `Đột phá ${forecast.nextNameVi}`,
        `${forecast.totalScore}/${forecast.target} (${forecast.projectedQuality})`,
        canBreakthrough ? 'Sẵn sàng độ kiếp' : `Thiếu ${Math.max(0, tier.expMax - exp)} Tu Vi`,
      ],
      commands: btCommands,
      title: `Chuẩn bị độ kiếp ${forecast.nextNameVi}`,
      details: [
        { label: 'Chi tiết Đạo tâm', value: forecast.breakdownVi },
        { label: 'Hộ pháp độ kiếp', value: c.hiredProtectorBonus > 0 ? `${c.hiredProtectorLabel || 'Hộ pháp'} (+${c.hiredProtectorBonus})` : 'Chưa thuê / chưa nhờ ân tình' },
        { label: 'Đan dược khuyên dùng', value: `${forecast.recommendedPillNameVi} (${forecast.hasRecommendedPill ? 'Đang có' : 'Chưa có'})` },
        { label: 'Phù hộ mạch', value: forecast.hasWardTalisman ? 'Đang có (+10 lực, -50% phản phệ)' : 'Chưa có' },
      ],
      rarityHint: canBreakthrough ? 'legendary' : 'rare',
      isMuted: false,
      tags: ['breakthrough'],
      progress: { value: Math.max(0, forecast.totalScore), max: Math.max(1, forecast.target), label: 'Đạo tâm' },
    },
    {
      cells: [
        'Căn Cơ · Tâm Ma · Đan Độc',
        `Căn cơ ${c.foundation}% · Tâm ma ${c.heartDemon} · Đan độc ${c.pillToxicity}`,
        `Ngộ đạo: ${c.daoInsights}`,
      ],
      commands: [{ id: 'mystic:purify', label: 'Tẩy Tủy Củng Cố', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '2 ngày' }],
      title: 'Nội cảnh tu hành',
      details: [
        { label: 'Linh căn', value: `${root.nameVi} (tốc tu ${root.expMult.toFixed(2)}×)` },
        { label: 'Phẩm chất đã ngưng', value: (c.realmQualities || []).map((q) => `${q.nameVi} [${q.quality}]`).join(' · ') || 'Chưa độ kiếp' },
      ],
      rarityHint: c.heartDemon >= 35 || c.pillToxicity >= 40 ? 'uncommon' : 'rare',
      isMuted: false,
      tags: ['breakthrough'],
      progress: { value: Math.max(0, Math.min(100, c.foundation ?? 80)), max: 100, label: 'Căn cơ' },
    },
  ];

  const daoPathRows = daoPath
    ? [{
      cells: [daoPath.nameVi, daoPath.titleVi, daoPath.descVi],
      commands: [],
      title: `Đạo lộ hiện tại: ${daoPath.nameVi}`,
      details: [{ label: 'Hiệu ứng vĩnh viễn', value: daoPath.descVi }],
      rarityHint: 'legendary',
      isMuted: false,
    }]
    : DAO_PATHS.map((p) => ({
      cells: [p.nameVi, p.titleVi, p.bonusSummary],
      commands: tierIdx >= 1
        ? [{ id: `choose_path:${p.code}`, label: 'Định Đạo', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '+6 căn cơ' }]
        : [],
      title: `${p.nameVi} · ${p.titleVi}`,
      details: [
        { label: 'Điều kiện', value: 'Đạt cảnh giới Luyện Khí (bậc 1)' },
        { label: 'Nội tại', value: p.descVi },
      ],
      rarityHint: tierIdx >= 1 ? 'epic' : 'common',
      isMuted: tierIdx < 1,
    }));

  const sim = ensureWorldSimState(state);
  const gear = computeActiveGear(state);
  const discoveredRealms = Object.keys(state.mysticVisits || {}).length;
  const totalWealth = (state.ledger?.liquid ?? 0) + (state.ledger?.safe ?? 0);
  const bankBranches = sim.playerBank?.founded ? (sim.playerBank.branches?.length ?? 0) : 0;
  const officeRank = state.court?.officeRank ?? 0;
  const fame = state.player?.fame ?? 0;
  const clearedArena = (state.arena?.clearedIds ?? []).length;
  const retainerCount = (state.social?.retainers ?? []).length;

  const ambitionRows = [
    {
      name: 'Tiên Đạo Phi Thăng',
      goal: `Hóa Thần (Bậc ${tierIdx}/5) · Khám phá ${discoveredRealms}/10 huyền cảnh`,
      done: tierIdx >= 5 && discoveredRealms >= 10,
      rarity: 'legendary',
    },
    {
      name: 'Thương Đạo Cự Phú',
      goal: `Tài sản ${formatInt(Math.round(Number(totalWealth) || 0))}/25.000 linh thạch · ${bankBranches}/3 chi nhánh ngân trang`,
      done: totalWealth >= 25000 && sim.playerBank?.founded && bankBranches >= 3,
      rarity: 'epic',
    },
    {
      name: 'Tông Môn Chí Tôn',
      goal: `Phẩm trật ${officeRank}/6 · Danh vọng ${fame}/500`,
      done: officeRank >= 6 && fame >= 500,
      rarity: 'rare',
    },
    {
      name: 'Vạn Yêu Chinh Phạt',
      goal: `Hạ ${clearedArena}/6 Yêu Vương · Chiêu mộ ${retainerCount}/3 môn đồ`,
      done: clearedArena >= 6 && retainerCount >= 3,
      rarity: 'rare',
    },
  ].map((a) => ({
    cells: [a.name, a.goal, a.done ? 'Đại thành' : 'Đang tu hành'],
    commands: [],
    title: a.name,
    details: [{ label: 'Điều kiện', value: a.goal }],
    rarityHint: a.done ? 'legendary' : a.rarity,
    isMuted: false,
  }));

  const gearSummary = gear.activeNames.length > 0
    ? gear.activeNames.join(' · ')
    : 'Chưa mang pháp bảo kích hoạt (Kiếm Phôi, Thiết Giáp, Chiến Mã, Trầm Hương, Dạ Minh Châu).';

  for (const r of daoPathRows) r.tags = ['path'];
  const sections = [
    {
      heading: 'Độ Kiếp & Củng Cố Căn Cơ',
      columns: ['Nội cảnh', 'Đánh giá', 'Trạng thái'],
      rows: btRows,
      viewMode: 'DefaultTable',
    },
    {
      heading: daoPath ? 'Con Đường Đạo Tu (Đã Định)' : 'Chọn Con Đường Đạo Tu (Mở ở Luyện Khí)',
      columns: ['Đạo Tu', 'Tâm Pháp', 'Hiệu quả'],
      rows: daoPathRows,
      viewMode: 'DefaultTable',
    },
    {
      heading: 'Ấn Ký Pháp Bảo & Đạo Đồ',
      columns: ['Đạo đồ', 'Mục tiêu', 'Trạng thái'],
      rows: [
        {
          cells: ['Pháp bảo mang theo', gearSummary, `${gear.activeNames.length} món`],
          commands: [],
          title: 'Pháp bảo kích hoạt tại thành',
          details: [{ label: 'Hiệu ứng', value: gearSummary }],
          rarityHint: gear.activeNames.length > 0 ? 'rare' : 'common',
          isMuted: gear.activeNames.length === 0,
          tags: ['gear'],
        },
        ...ambitionRows.map((a) => ({ ...a, tags: ['destiny'] })),
      ],
      viewMode: 'DefaultTable',
    },
  ];
  if (pillRows.length > 0) {
    for (const r of pillRows) r.tags = ['gear'];
    sections.push({
      heading: 'Đan dược & Linh vật dùng nhanh',
      columns: ['Vật phẩm', 'Tồn túi', 'Công hiệu', 'Phẩm'],
      rows: pillRows,
      viewMode: 'DefaultTable',
    });
  }
  for (const sec of destiny.sections || []) {
    for (const r of sec.rows || []) {
      r.tags = Array.isArray(r.tags) && r.tags.length ? r.tags : ['destiny'];
    }
    sections.push(sec);
  }

  const life = getEffectiveLifespan(state);
  return {
    screenId: 'self.cultivation',
    title: 'Tu Luyện & Mệnh Cách',
    statusLine: `${tier.nameVi} · ${subStageName} (${tier.nameHan}) · Thọ ${life.ageYears}/${life.maxYears} năm · Thế hệ ${life.generation}`,
    recommendation: canBreakthrough
      ? `${forecast.breakdownVi}. Chọn phương thức độ kiếp phù hợp để ngưng phẩm chất cao!`
      : destiny.recommendation,
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [
      { key: 'all', label: 'Tất cả' },
      { key: 'breakthrough', label: 'Độ kiếp' },
      { key: 'path', label: 'Đạo tu' },
      { key: 'gear', label: 'Pháp bảo & Đan' },
      { key: 'destiny', label: 'Mệnh cách' },
    ],
    metrics: [
      { label: 'Cảnh giới', value: `${tier.nameVi}`, hint: `${subStageName} · ${root.expMult.toFixed(2)}×`, tone: canBreakthrough ? 'Positive' : 'Neutral' },
      { label: 'Thọ nguyên', value: `${life.ageYears}/${life.maxYears}`, hint: `Còn ${life.remainingYears} năm · Thế hệ ${life.generation}`, tone: life.remainingYears <= 15 ? 'Warning' : 'Positive' },
      { label: 'Căn cơ / Ngộ đạo', value: `${c.foundation}%`, hint: `Ngộ đạo: ${c.daoInsights} · Độc: ${c.pillToxicity}`, tone: c.foundation >= 80 && c.pillToxicity < 40 ? 'Positive' : 'Warning' },
      { label: 'Linh khí / Tâm ma', value: `${qi}/${maxQi}`, hint: `Tâm ma: ${c.heartDemon} · Lịch luyện ${c.experiencePoints ?? 100}/100`, tone: c.heartDemon >= 35 ? 'Warning' : 'Neutral' },
    ],
    alerts: canBreakthrough
      ? [{ message: `Tu Vi đã viên mãn! Dự kiến độ kiếp đạt [${forecast.projectedQuality}].`, level: 'Info', screenId: 'self.cultivation' }]
      : [],
    commands,
    sections,
  };
}

function renderInventoryHub(state) {
  const codex = renderItemHubScreen(state);
  const cityId = state.player?.currentCityId ?? 1;
  const city = findCity(cityId);
  const bagRows = ITEMS
    .map((item) => {
      const qty = cityBagQty(state, cityId, item.id);
      if (qty <= 0) return null;
      const pricing = getCityItemPrice(state, cityId, item);
      const commands = [];
      if (item.effect) {
        commands.push({ id: `use:${item.id}`, label: 'Dùng', kind: 'Primary', requiresQuantity: true, hasPreview: true, cost: 'Tức thì' });
      }
      return {
        cells: [item.nameVi, `×${qty}`, `${pricing.sellPrice} linh thạch`, effectLabel(item.effect)],
        commands,
        title: item.nameVi,
        details: [
          { label: 'Giá thu mua tại thành', value: `${pricing.sellPrice} linh thạch/đv` },
          { label: 'Công hiệu', value: effectLabel(item.effect) },
          { label: 'Mô tả', value: item.descVi || '—' },
        ],
        iconHint: item.category,
        rarityHint: item.rarity,
        isMuted: false,
        tags: [item.category === 'pill' ? 'pill' : ['herb', 'ore', 'incense'].includes(item.category) ? 'material' : ['weapon', 'armor', 'mount', 'talisman'].includes(item.category) ? 'gear' : 'trade'],
      };
    })
    .filter(Boolean);

  for (const sec of codex.sections || []) {
    for (const r of sec.rows || []) {
      const cat = String(r.iconHint || '');
      r.tags = [cat === 'pill' ? 'pill' : ['herb', 'ore', 'incense'].includes(cat) ? 'material' : ['weapon', 'armor', 'mount', 'talisman'].includes(cat) ? 'gear' : 'trade'];
    }
  }

  return {
    screenId: 'self.inventory',
    title: 'Hành Trang & Đồ Giám',
    statusLine: `${city?.nameVi ?? 'Vô danh thành'} · ${bagRows.length} loại vật phẩm mang theo`,
    recommendation: 'Hành trang đi theo người trong phạm vi sức chứa khi rời thành. Dùng đan dược ngay tại đây hoặc tra cứu Vạn Vật Phổ bên dưới.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [
      { key: 'all', label: 'Tất cả' },
      { key: 'pill', label: 'Đan dược' },
      { key: 'material', label: 'Nguyên liệu' },
      { key: 'gear', label: 'Trang bị' },
      { key: 'trade', label: 'Thương phẩm' },
    ],
    metrics: [
      { label: 'Vật phẩm mang', value: String(bagRows.length), hint: city?.nameVi ?? '', tone: 'Neutral' },
      { label: 'Linh thạch', value: `${formatInt(Math.round(Number(state.ledger?.liquid) || 0))} linh thạch`, hint: 'Trong túi', tone: 'Positive' },
    ],
    alerts: [],
    commands: [],
    sections: [
      {
        heading: `Hành trang tại ${city?.nameVi ?? 'thành hiện tại'}`,
        columns: ['Vật phẩm', 'Số lượng', 'Giá bán', 'Công hiệu'],
        rows: bagRows,
        viewMode: 'DefaultTable',
      },
      ...(codex.sections || []),
    ],
  };
}

function renderJournalHub(state) {
  const hub = renderCityHubScreen(state);
  const rep = renderReputationScreen(state);
  const sim = ensureWorldSimState(state);
  const virtue = Number(sim.karma?.virtue ?? 0);
  const sin = Number(sim.karma?.sin ?? 0);
  const seeds = Array.isArray(sim.karma?.seeds) ? sim.karma.seeds : [];

  const karmaRows = seeds.length > 0
    ? seeds.slice(-6).reverse().map((seed) => ({
      cells: [
        seed.kind === 'sin' ? 'Ác nghiệp' : 'Thiện duyên',
        seed.reasonVi || 'Nhân quả',
        `Ngày ${seed.resolveDay}`,
        `${seed.virtueDelta >= 0 ? '+' : ''}${seed.virtueDelta}`,
      ],
      commands: [],
      title: seed.reasonVi || 'Nhân quả',
      details: [{ label: 'Ứng nghiệm dự kiến', value: `Ngày ${seed.resolveDay}` }],
      isMuted: false,
    }))
    : [{
      cells: ['Tĩnh lặng', 'Chưa có nhân quả chờ ứng nghiệm', '—', '0'],
      commands: [],
      title: 'Nhân quả thanh tịnh',
      details: [],
      isMuted: true,
    }];

  const tradedDone = (state.ledger?.entries || []).some((e) => {
    const jc = String(e.journalCode || e.code || '').toUpperCase();
    return jc.startsWith('MARKET.') || jc.startsWith('STALL.');
  });
  const mysticDone = Object.keys(state.mysticVisits || {}).length > 0 || (state.cultivation?.cultivationExp ?? 0) > 0;
  const socialOrArenaDone = Object.keys(state.social?.affinity || {}).length > 0 || (state.arena?.wins ?? 0) > 0;
  const starterDoneCount = (tradedDone ? 1 : 0) + (mysticDone ? 1 : 0) + (socialOrArenaDone ? 1 : 0);
  const canClaimStarter = starterDoneCount >= 3 && !state.starterRewardClaimed;
  const starterSection = !state.starterRewardClaimed
    ? [{
      heading: `Đạo Lộ Tân Thủ (${starterDoneCount}/3)`,
      columns: ['Bước', 'Việc cần làm', 'Trạng thái'],
      rows: [
        { cells: ['1. Thông thương', 'Mua/bán hoặc bày sạp tại Phường Thị', tradedDone ? 'Hoàn tất' : 'Chưa làm'], commands: [], title: 'Thông thương', details: [], isMuted: tradedDone },
        { cells: ['2. Tu đạo', 'Tĩnh tọa hoặc khai mở 1 Huyền Cảnh trên bản đồ', mysticDone ? 'Hoàn tất' : 'Chưa làm'], commands: [], title: 'Tu đạo', details: [], isMuted: mysticDone },
        { cells: ['3. Kết giao / Trừ yêu', 'Đàm đạo với danh sĩ hoặc thử sức Yêu Đài', socialOrArenaDone ? 'Hoàn tất' : 'Chưa làm'], commands: canClaimStarter ? [{ id: 'claim_starter_reward', label: 'Nhận thưởng tân thủ', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '+150 linh thạch · +1 đan' }] : [], title: 'Kết giao / Trừ yêu', details: [], isMuted: socialOrArenaDone && !canClaimStarter },
      ],
      viewMode: 'DefaultTable',
    }]
    : [];

  return {
    screenId: 'self.journal',
    title: 'Nhật Trình & Nghiệp Lực',
    statusLine: hub.statusLine,
    recommendation: hub.recommendation,
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: [
      ...(hub.metrics || []).slice(0, 2),
      { label: 'Danh vọng', value: String(state.player?.fame ?? 0), hint: `Bậc ${state.player?.reputationTier ?? 1}`, tone: 'Positive' },
      { label: 'Nghiệp lực', value: `${virtue - sin}`, hint: `Thiện ${virtue} · Ác ${sin}`, tone: virtue >= sin ? 'Positive' : 'Warning' },
    ],
    alerts: [...(hub.alerts || []), ...(rep.alerts || [])],
    commands: canClaimStarter
      ? [{ id: 'claim_starter_reward', label: 'Nhận thưởng Tân Thủ', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '+150 linh thạch · +1 đan · +15 danh' }]
      : [],
    sections: [
      ...starterSection,
      ...(hub.sections || []),
      {
        heading: 'Nhân quả & Nghiệp lực đang ấp ủ',
        columns: ['Loại', 'Duyên do', 'Kỳ hạn', 'Biến động'],
        rows: karmaRows,
        viewMode: 'DefaultTable',
      },
      ...(rep.sections || []),
    ],
  };
}

function renderBazaarHub(state) {
  const market = renderMarketScreen(state);
  const stall = renderPlayerStallScreen(state);
  const warehouse = renderWarehouseScreen(state);

  const city = findCity(state.player?.currentCityId ?? 1);
  const shock = state.cityMarketShocks?.[city?.id] ?? state.cityMarketShocks?.[String(city?.id)];
  const activeShock = shock && typeof shock === 'object' && (shock.expiresDay == null || shock.expiresDay > (state.clock?.dayIndex ?? 0)) ? shock : null;

  const alerts = [...(market.alerts || [])];
  if (activeShock) {
    alerts.unshift({
      message: `Biến động giá tại ${city?.nameVi}: ${activeShock.reasonVi}`,
      level: 'Warning',
      screenId: 'trade.bazaar',
    });
  }

  const marketRows = market.sections?.[0]?.rows || [];
  const cheapCount = marketRows.filter((r) => (r.tags || []).includes('cheap')).length;
  const auctionSec = renderAuctionSection(state);
  const npcStallSec = renderNpcStallSection(state);
  const sideSections = [auctionSec, ...(npcStallSec ? [npcStallSec] : []), ...(stall.sections || []), ...(warehouse.sections || [])];
  for (const sec of sideSections) {
    for (const r of sec.rows || []) {
      r.tags = Array.isArray(r.tags) && r.tags.length ? r.tags : ['trade'];
    }
  }

  return {
    screenId: 'trade.bazaar',
    layout: 'trade-workspace',
    title: `Phường Thị · ${city?.nameVi ?? ''}`,
    statusLine: market.statusLine,
    recommendation: 'Chạm vào món hàng để mua hoặc bán. Đấu giá, sạp và kho nằm cùng bảng này.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [
      { key: 'all', label: `Tất cả` },
      { key: 'cheap', label: `Giá hời (${cheapCount})` },
      { key: 'pill', label: 'Đan dược' },
      { key: 'material', label: 'Nguyên liệu' },
      { key: 'gear', label: 'Trang bị' },
    ],
    metrics: [
      ...(market.metrics || []).slice(0, 2),
      stall.metrics?.[0] ?? { label: 'Sạp tư gia', value: '—', hint: '', tone: 'Neutral' },
      warehouse.metrics?.[0] ?? { label: 'Kho bãi', value: '—', hint: '', tone: 'Neutral' },
    ],
    alerts,
    commands: [...(stall.commands || []), ...(warehouse.commands || [])],
    sections: [
      ...(market.sections || []),
      ...sideSections,
    ],
  };
}

function renderEstateHub(state) {
  const caravan = renderCaravanScreen(state);
  const farm = renderFarmScreen(state);
  const prof = renderProfessionsScreen(state);

  const cityNameToId = new Map();
  const cityId = state.player?.currentCityId ?? 1;
  const routesSec = caravan.sections?.[0];
  if (routesSec?.rows) {
    for (const r of routesSec.rows) {
      const dispatchCmd = (r.commands || []).find((c) => String(c.id).startsWith('dispatch:'));
      if (dispatchCmd) {
        const targetId = Number(String(dispatchCmd.id).slice(9));
        if (Number.isInteger(targetId) && targetId > 0) r.focusCityId = targetId;
      }
    }
  }
  cityNameToId.clear();

  const readyCount = (farm.sections?.[0]?.rows || []).filter((r) => r.cells?.[4] === 'Đã chín').length;
  const abodeCommSecs = renderAbodeAndCommissionSections(state);
  const guildSecs = renderGuildEstateSections(state);
  const tagSec = (secs, tag) => secs.map((s) => ({ ...s, rows: (s.rows || []).map((r) => ({ ...r, tags: [tag] })) }));
  const taggedAbode = abodeCommSecs.map((s, idx) => ({ ...s, rows: (s.rows || []).map((r) => ({ ...r, tags: [idx === 0 ? 'abode' : 'guild'] })) }));
  const estateCommands = [];
  if (readyCount > 0) estateCommands.push({ id: 'harvest_all', label: `Thu hoạch tất cả (${readyCount})`, kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '2 ngày' });
  for (const cmd of [...(farm.commands || []), ...(prof.commands || [])]) {
    if (cmd.id === 'harvest_all') continue;
    estateCommands.push(cmd);
  }

  return {
    screenId: 'trade.estate',
    title: 'Sản Nghiệp',
    statusLine: `Thương đoàn · Linh điền · Lò luyện đan (${findCity(cityId)?.nameVi ?? ''})`,
    recommendation: readyCount > 0
      ? `Có ${readyCount} thửa linh điền đã chín sẵn sàng thu hoạch!`
      : 'Phái thương đoàn buôn liên thành, canh tác linh điền hoặc luyện đan tích trữ kỳ vật.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [
      { key: 'all', label: 'Tất cả' },
      { key: 'abode', label: 'Động phủ' },
      { key: 'guild', label: 'Công hội' },
      { key: 'farm', label: 'Linh điền' },
      { key: 'craft', label: 'Luyện chế' },
      { key: 'caravan', label: 'Thương đoàn' },
    ],
    metrics: [
      caravan.metrics?.[0] ?? { label: 'Thương đoàn', value: '0', hint: '', tone: 'Neutral' },
      farm.metrics?.[1] ?? { label: 'Linh điền', value: '0', hint: '', tone: 'Neutral' },
      { label: 'Sẵn thu hoạch', value: String(readyCount), hint: 'Thửa đã chín', tone: readyCount > 0 ? 'Positive' : 'Neutral' },
      prof.metrics?.[1] ?? { label: 'Thể lực', value: String(state.player?.stamina ?? 0), hint: '', tone: 'Neutral' },
    ],
    alerts: caravan.alerts || [],
    commands: estateCommands,
    sections: [
      ...taggedAbode,
      ...tagSec(guildSecs, 'guild'),
      ...tagSec(farm.sections || [], 'farm'),
      ...tagSec(prof.sections || [], 'craft'),
      ...tagSec(caravan.sections || [], 'caravan'),
    ],
  };
}

function renderTreasuryHub(state) {
  const bank = renderBankScreen(state);
  const playerBank = renderPlayerBankScreen(state);
  const ledger = renderLedgerScreen(state);

  const branchSec = playerBank.sections?.[0];
  if (branchSec?.rows) {
    for (const r of branchSec.rows) {
      const branchCmd = (r.commands || []).find((c) => String(c.id).startsWith('branch:'));
      if (branchCmd) {
        const cid = Number(String(branchCmd.id).slice(7));
        if (Number.isInteger(cid) && cid > 0) r.focusCityId = cid;
      }
    }
  }

  return {
    screenId: 'trade.treasury',
    title: 'Ngân Khố & Sổ Cái',
    statusLine: bank.statusLine,
    recommendation: 'Quản lý mật khố, dư nợ tiền trang, cổ tức Linh Ngân Trang và lịch sử thu chi trong cùng một sổ.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: [
      ...(bank.metrics || []).slice(0, 3),
      playerBank.metrics?.[0] ?? { label: 'Linh Ngân Trang', value: 'Chưa lập', hint: '', tone: 'Neutral' },
    ],
    alerts: bank.alerts || [],
    commands: [...(bank.commands || []), ...(playerBank.commands || [])],
    sections: [
      ...(bank.sections || []),
      ...(playerBank.sections || []),
      ...(ledger.sections || []),
    ],
  };
}

/** Friendship word and the next thing it unlocks (40: learn the skill, 60: marry). */
function friendshipProgress(affinity) {
  const label = affinity >= 60 ? 'Tri kỷ' : affinity >= 40 ? 'Thân thiết' : affinity > 0 ? 'Quen biết' : 'Lạ mặt';
  const hint = affinity >= 60 ? '' : affinity >= 40 ? 'Đến 60 có thể kết duyên đạo lữ' : 'Đến 40 có thể học tuyệt kỹ';
  return { value: affinity, max: 100, label, hint };
}

/** Strongest relation first; every hero belongs to exactly one of these. */
const RELATION_GROUPS = [
  { key: 'family', label: 'Đạo lữ & gia đình' },
  { key: 'disciple', label: 'Môn đồ' },
  { key: 'nemesis', label: 'Tử địch', tone: 'danger' },
  { key: 'friend', label: 'Tri kỷ & thân thiết' },
  { key: 'known', label: 'Quen biết' },
  { key: 'stranger', label: 'Chưa quen' },
];

/** Relation groups for the diagram: which group a hero is in and the chip shown on the card. */
function relationOf({ isSpouse, isRetainer, isNemesis, affinity, favor }) {
  if (isSpouse) return { key: 'family', chip: { text: 'Đạo lữ', tone: 'good' } };
  if (isRetainer) return { key: 'disciple', chip: { text: 'Môn đồ', tone: 'good' } };
  if (isNemesis) return { key: 'nemesis', chip: { text: 'Tử địch', tone: 'danger' } };
  if (affinity >= 40) return { key: 'friend', chip: { text: friendshipProgress(affinity).label, tone: 'good' } };
  if (affinity > 0 || favor > 0) return { key: 'known', chip: { text: 'Quen biết', tone: 'neutral' } };
  return { key: 'stranger', chip: null };
}

/** Count, hint and default state of each non-empty group; axis is 'relation' or 'faction' (see row.groupKeys). */
function relationGroups(rows, axis, defs) {
  const isKnown = (r) => r.groupKeys.relation !== 'stranger';
  const nobodyKnown = !rows.some(isKnown);
  return defs.map((def) => {
    const members = rows.filter((r) => r.groupKeys[axis] === def.key);
    const here = members.filter((r) => r.isHere).length;
    const escort = members.filter((r) => r.tags.includes('escort')).length;
    return {
      ...def,
      count: members.length,
      note: [escort > 0 ? `${escort} cần hộ pháp` : '', here > 0 ? `${here} ở đây` : ''].filter(Boolean).join(' · '),
      isOpen: nobodyKnown || members.some(isKnown),
    };
  }).filter((g) => g.count > 0);
}

function renderHeroesHub(state) {
  const sim = ensureWorldSimState(state);
  ensureGuildAndFavorState(state);
  const hereId = state.player?.currentCityId ?? 1;
  const affinityMap = state.social?.affinity ?? {};
  const favorMap = state.social?.favors ?? {};
  const retainers = new Set((state.social?.retainers ?? []).map((r) => Number(r.npcId)));
  const learned = new Set((state.social?.learnedSkills ?? []).map((s) => s.code));
  const lastChatDay = state.social?.lastChatDay ?? {};

  let hereCount = 0;
  let knownCount = 0;
  let nemesisCount = 0;
  let escortCount = 0;
  const rows = HERO_NPCS.map((hero) => {
    const locId = Number(sim.npcLocations?.[hero.id] ?? sim.npcLocations?.[String(hero.id)] ?? hero.cityId ?? 1);
    const locName = findCity(locId)?.nameVi ?? '—';
    const aff = Number(affinityMap[hero.id] ?? affinityMap[String(hero.id)] ?? 0);
    const favor = Number(favorMap[hero.id] ?? favorMap[String(hero.id)] ?? 0);
    const isHere = locId === hereId;
    const isRetainer = retainers.has(hero.id);
    const isSpouse = Number(sim.lineage?.spouseNpcId) === hero.id;
    const hasSkill = learned.has(hero.skillCode);

    const dyn = getNpcDynamicState(state, hero.id);
    const isNemesis = Boolean(dyn?.isNemesis);
    const escortPending = Boolean(dyn?.escortPending);
    const liveRealm = dyn?.realmNameVi || hero.realmNameVi || hero.titleVi;
    const goalNote = dyn?.goalLabelVi || '';

    const tags = [];
    if (isHere) { tags.push('here'); hereCount += 1; }
    if (aff > 0 || favor > 0) { tags.push('known'); knownCount += 1; }
    if (isRetainer) tags.push('retainer');
    if (isNemesis) { tags.push('nemesis'); nemesisCount += 1; }
    if (escortPending) { tags.push('escort'); escortCount += 1; }

    // isMain is the one recommended action; commands with a group go behind "Việc khác" on the client.
    const hasChatted = lastChatDay[hero.id] === (state.clock?.dayIndex ?? 0);
    const mainVerb = escortPending ? 'help_npc_bt' : isNemesis ? 'appease_nemesis' : isHere ? 'npc_enc' : hasChatted ? 'gift' : 'chat';
    const favorGroup = `Kết ân tình (đang có ${favor}/100, đủ 20 là nhờ vả được)`;
    const askGroup = 'Nhờ vả (tốn ân tình)';
    const joinGroup = isNemesis ? 'Chiêu mộ và quyết đấu' : 'Chiêu mộ';
    const commands = [
      { id: `chat:${hero.id}`, label: 'Đàm đạo', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: hasChatted ? 'mai gặp lại' : '1 lần/ngày' },
      { id: `gift:${hero.id}`, label: 'Tặng lễ', kind: 'Secondary', requiresQuantity: true, maxQuantity: Math.max(1, Math.ceil((100 - aff) / 15)), hasPreview: true, cost: '50 linh thạch/lễ' },
      { id: `favor_pill:${hero.id}`, label: 'Tặng đan', kind: 'Secondary', group: favorGroup, requiresQuantity: false, hasPreview: true, cost: '1 đan dược' },
      { id: `favor_fund:${hero.id}`, label: 'Tiếp tế', kind: 'Secondary', group: favorGroup, requiresQuantity: false, hasPreview: true, cost: '220 linh thạch' },
    ];
    if (escortPending) commands.unshift({ id: `help_npc_bt:${hero.id}`, label: 'Hộ Pháp Độ Kiếp', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '+35 ân tình' });
    if (isHere) commands.unshift({ id: `npc_enc:meet:${hero.id}`, label: 'Gặp gỡ', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: null });
    if (isNemesis) commands.unshift({ id: `appease_nemesis:${hero.id}`, label: 'Hòa Giải', kind: 'Secondary', requiresQuantity: false, hasPreview: false, cost: '250 linh thạch, oán hận -40' });
    if (favor >= 20) commands.push({ id: `call_favor:${hero.id}:gather`, label: 'Nhờ gom nguyên liệu', kind: 'Primary', group: askGroup, requiresQuantity: false, hasPreview: true, cost: '20 ân' });
    if (favor >= 25) commands.push({ id: `call_favor:${hero.id}:escort`, label: 'Nhờ hộ pháp', kind: 'Primary', group: askGroup, requiresQuantity: false, hasPreview: true, cost: '25 ân' });
    if (favor >= 30) commands.push({ id: `call_favor:${hero.id}:recruit`, label: isRetainer ? 'Khích lệ trung thành' : 'Chiêu mộ -50%', kind: 'Primary', group: askGroup, requiresQuantity: false, hasPreview: true, cost: '30 ân' });
    if (favor >= 35 && !hasSkill) commands.push({ id: `call_favor:${hero.id}:teach`, label: 'Đòi tuyệt kỹ', kind: 'Primary', group: askGroup, requiresQuantity: false, hasPreview: true, cost: '35 ân' });
    if (!hasSkill && aff >= 40) {
      commands.push({ id: `learn:${hero.id}`, label: 'Học tuyệt kỹ', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '1 ngày' });
    }
    if (!isRetainer) {
      const recruitCost = aff < 20 ? Math.round(hero.recruitFee * 1.3) : aff >= 50 ? Math.round(hero.recruitFee * 0.9) : hero.recruitFee;
      commands.push({ id: `recruit:${hero.id}`, label: 'Chiêu mộ', kind: 'Primary', group: joinGroup, requiresQuantity: false, hasPreview: true, cost: `${recruitCost} linh thạch` });
    }
    if (isNemesis) commands.push({ id: `duel_nemesis:${hero.id}`, label: 'Quyết Đấu Tử Địch', kind: 'Danger', group: joinGroup, requiresQuantity: false, hasPreview: false, cost: '1 ngày' });
    const mainCommand = commands.find((c) => verbOf(c.id) === mainVerb);
    if (mainCommand) mainCommand.isMain = true;

    const persona = getNpcPersona(hero.id);
    const rel = getNpcRelations(hero.id);
    const allyNames = rel.allyIds.map((id) => findHero(id)?.nameVi).filter(Boolean).join(', ') || 'Chưa rõ';
    const rivalNames = rel.rivalIds.map((id) => findHero(id)?.nameVi).filter(Boolean).join(', ') || 'Chưa rõ';
    const memories = Array.isArray(dyn?.memories) ? dyn.memories : [];
    const latestMemory = memories.length > 0 ? memories[memories.length - 1].textVi : 'Chưa có ký ức nổi bật';

    const friendship = friendshipProgress(aff);
    const relation = relationOf({ isSpouse, isRetainer, isNemesis, affinity: aff, favor });
    const faction = findFaction(hero.factionId);
    return {
      key: `hero:${hero.id}`,
      sortRank: escortPending ? 0 : isHere ? 1 : isNemesis ? 2 : isRetainer ? 3 : 4,
      cells: [
        isNemesis ? `[Tử Địch] ${hero.nameVi}` : hero.nameVi,
        isHere ? `${locName} · Tại đây` : locName,
        `${friendship.label} (${aff}/100)`,
        isRetainer ? `Môn đồ · ${liveRealm}` : `${liveRealm} · ${goalNote}`,
      ],
      commands,
      title: hero.nameVi,
      subtitle: hero.titleVi,
      place: isHere ? 'Ở ngay đây' : locName,
      isHere,
      portrait: hero.code,
      chip: relation.chip,
      flag: escortPending ? { text: 'Cần hộ pháp', tone: 'warn' } : null,
      groupKeys: { relation: relation.key, faction: `faction:${hero.factionId}` },
      progress: friendship,
      details: [
        { label: 'Đang ở', value: isHere ? `${locName} · cùng thành với bạn` : locName },
        { label: 'Thế lực', value: faction?.nameVi ?? '—' },
        { label: 'Tính cách', value: `${persona.labelVi} — ${persona.voiceVi}` },
        { label: 'Cảnh giới', value: `${liveRealm} (Hội bậc ${dyn?.guildRank || 1})`, isMore: true },
        { label: 'Đang làm', value: goalNote || '—', isMore: true },
        { label: 'Quan hệ', value: `Đồng hữu: ${allyNames} · Đối thủ: ${rivalNames}`, isMore: true },
        { label: 'Trí nhớ gần nhất', value: latestMemory, isMore: true },
        { label: 'Oán hận', value: `${dyn?.grudge || 0}/100 (từ 50 thành tử địch)`, isMore: true },
        { label: 'Tuyệt kỹ', value: `${hero.skillNameVi}: ${hero.skillDescVi}`, isMore: true },
        { label: 'Tiểu sử', value: hero.bioVi || '—', isMore: true },
      ],
      iconHint: hero.code,
      rarityHint: isNemesis ? 'legendary' : isRetainer ? 'legendary' : aff >= 40 ? 'epic' : isHere ? 'rare' : 'common',
      isMuted: false,
      focusCityId: isHere ? null : locId,
      tags,
    };
  });
  const groupRank = (r) => RELATION_GROUPS.findIndex((g) => g.key === r.groupKeys.relation);
  rows.sort((a, b) => groupRank(a) - groupRank(b) || a.sortRank - b.sortRank || b.progress.value - a.progress.value);
  const factionDefs = [...new Set(HERO_NPCS.map((h) => h.factionId))].sort((a, b) => a - b)
    .map((id) => ({ key: `faction:${id}`, label: findFaction(id)?.nameVi ?? 'Tán tu' }));
  const cultivation = ensureCultivationState(state);
  const hereName = findCity(hereId)?.nameVi ?? '';

  return {
    screenId: 'social.heroes',
    title: 'Anh Hùng & Giao Tình',
    statusLine: [
      hereCount > 0 ? `${hereCount} danh sĩ đang ở ${hereName}` : `Chưa có danh sĩ nào ở ${hereName}`,
      escortCount > 0 ? `${escortCount} cần hộ pháp` : '',
    ].filter(Boolean).join(' · '),
    recommendation: '',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [
      { key: 'all', label: `Tất cả (${HERO_NPCS.length})` },
      { key: 'here', label: `Tại thành này (${hereCount})`, count: hereCount },
      { key: 'known', label: `Đã quen (${knownCount})`, count: knownCount },
      { key: 'retainer', label: `Môn đồ (${retainers.size})`, count: retainers.size },
      { key: 'nemesis', label: `Tử địch (${nemesisCount})`, count: nemesisCount },
      { key: 'escort', label: `Cần hộ pháp (${escortCount})`, count: escortCount },
    ],
    metrics: [],
    alerts: [],
    commands: [],
    sections: [
      {
        heading: 'Danh sách anh hùng Cửu Châu & Bát Hoang',
        isHeadingHidden: true,
        columns: ['Danh sĩ', 'Vị trí', 'Giao tình', 'Cảnh giới / Vai trò'],
        rows,
        root: {
          name: state.player?.name || 'Ngươi',
          note: `${REALM_TIER_NAMES[cultivation.realmTier] ?? REALM_TIER_NAMES[0]} · ${SUB_STAGE_NAMES[cultivation.subStage] ?? SUB_STAGE_NAMES[0]}`,
          portrait: state.player?.gender === 'female' ? 'player_female' : 'player_male',
        },
        groupings: [
          { key: 'relation', label: 'Quan hệ', groups: relationGroups(rows, 'relation', RELATION_GROUPS) },
          { key: 'faction', label: 'Thế lực', groups: relationGroups(rows, 'faction', factionDefs) },
        ],
        viewMode: 'NpcDirectoryDeck',
      },
    ],
  };
}

function renderLettersHub(state) {
  const sim = ensureWorldSimState(state);
  const letters = Array.isArray(sim.letters) ? sim.letters : [];
  const unclaimed = letters.filter((l) => !l.claimed);
  const sortedLetters = [...unclaimed, ...letters.filter((l) => l.claimed)].slice(0, 20);

  const dayNow = state.clock?.dayIndex ?? 0;
  const letterRows = sortedLetters.map((letter) => {
    const cmds = [];
    if (!letter.claimed) {
      cmds.push({ id: `claim_letter:${letter.id}`, label: 'Nhận quà', kind: 'Primary', isMain: true, requiresQuantity: false, hasPreview: true, cost: `${letter.giftCash ?? 0} linh thạch` });
    }
    if (letter.kind === 'escort_request' && letter.senderNpcId) {
      const st = sim.npcStates?.[letter.senderNpcId] ?? sim.npcStates?.[String(letter.senderNpcId)];
      if (Number(st?.escortExpiresDay || 0) >= dayNow) {
        cmds.push({ id: `help_npc_bt:${letter.senderNpcId}`, label: 'Hộ Pháp Độ Kiếp', kind: 'Primary', isMain: true, requiresQuantity: false, hasPreview: true, cost: '+35 ân tình' });
      }
    }
    const age = Math.max(0, dayNow - Number(letter.dayIndex ?? dayNow));
    const ageText = age === 0 ? 'Hôm nay' : `${age} ngày trước`;
    const sender = letter.senderNameVi || 'Cố nhân';
    return {
      key: `letter:${letter.id}`,
      portrait: findHero(letter.senderNpcId)?.code ?? null,
      cells: [
        sender,
        letter.subjectVi || 'Thư thăm hỏi',
        letter.claimed ? (cmds.length > 0 ? 'Chờ hộ pháp' : 'Đã xem') : `${letter.giftCash ?? 0} linh thạch`,
        ageText,
      ],
      commands: cmds,
      title: letter.subjectVi || 'Thư cố nhân',
      subtitle: `${sender} · ${ageText}`,
      text: letter.bodyVi || '',
      details: [
        { label: 'Người gửi', value: sender },
        { label: 'Nội dung', value: letter.bodyVi || '—' },
      ],
      rarityHint: letter.kind === 'escort_request' ? 'legendary' : letter.claimed ? 'common' : 'rare',
      tags: ['letter'],
      isMore: cmds.length === 0,
      isMuted: false,
    };
  });

  const retainers = state.social?.retainers ?? [];
  const retainerRows = retainers.map((r) => ({
    key: `retainer:${r.npcId}`,
    portrait: findHero(r.npcId)?.code ?? null,
    cells: [r.nameVi, r.titleVi, `Trung thành ${r.loyalty ?? 70}`, `Ngày ${r.recruitedDay ?? 0}`],
    commands: [],
    title: r.nameVi,
    subtitle: r.titleVi,
    progress: { value: r.loyalty ?? 70, max: 100, label: 'Trung thành' },
    details: [],
    rarityHint: 'epic',
    tags: ['retainer'],
    isMuted: false,
  }));

  const skills = state.social?.learnedSkills ?? [];
  const skillRows = skills.map((s) => ({
    key: `skill:${s.code}`,
    cells: [s.nameVi, s.teacherNameVi || '—', s.descVi || '—'],
    commands: [],
    title: s.nameVi,
    subtitle: s.teacherNameVi ? `${s.teacherNameVi} truyền dạy` : '',
    text: s.descVi || '',
    details: [{ label: 'Sư phụ truyền dạy', value: s.teacherNameVi || '—' }, { label: 'Mô tả', value: s.descVi || '—' }],
    rarityHint: 'rare',
    tags: ['skill'],
    isMuted: false,
  }));

  const proposalsSec = renderNpcProposalsSection(state);
  const activeProposalCount = (sim.npcProposals || []).filter((p) => (p.expiresDay ?? dayNow) >= dayNow).length;
  const proposalById = new Map((sim.npcProposals || []).map((p) => [String(p.id), p]));
  // Same rows and commands as the shared section, reworded so that each card reads as one short letter.
  const proposalRows = activeProposalCount === 0 ? [] : proposalsSec.rows.map((row) => {
    const [name, offer, reward, timeLeft] = row.cells;
    const proposal = proposalById.get(String(row.commands[0]?.id).split(':')[2]);
    return {
      ...row,
      key: `proposal:${row.commands[0]?.id ?? name}`,
      title: offer,
      subtitle: `${name} · ${timeLeft}`,
      text: row.details.find((d) => d.label === 'Lời nhắn')?.value ?? '',
      note: reward ? `Thưởng: ${reward}` : '',
      portrait: findHero(proposal?.npcId)?.code ?? null,
      focusCityId: proposal?.kind === 'trade_offer' ? null : row.focusCityId, // a trade is settled by letter, there is nowhere to go
      commands: row.commands.map((c) => {
        const action = String(c.id).split(':')[1];
        if (action === 'accept') return { ...c, isMain: true };
        return action === 'decline' ? { ...c, cost: null } : c;
      }),
    };
  });

  return {
    screenId: 'social.letters',
    layout: 'mailbox',
    detailMode: 'none',
    title: 'Thư Tín & Môn Đồ',
    statusLine: [
      activeProposalCount > 0 ? `${activeProposalCount} lời mời chờ trả lời` : '',
      unclaimed.length > 0 ? `${unclaimed.length} thư có quà` : '',
    ].filter(Boolean).join(' · ') || 'Không có thư mới',
    recommendation: '',
    emptyText: 'Trò chuyện và tặng lễ cho danh sĩ ở mục Anh Hùng, họ sẽ gửi thư, lời mời và quà.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [
      { key: 'all', label: 'Tất cả' },
      { key: 'proposal', label: `Lời mời (${activeProposalCount})`, count: activeProposalCount },
      { key: 'letter', label: `Thư (${letterRows.length})`, count: letterRows.length },
      { key: 'retainer', label: `Môn đồ (${retainers.length})`, count: retainers.length },
      { key: 'skill', label: `Tuyệt kỹ (${skills.length})`, count: skills.length },
    ],
    metrics: [],
    alerts: [],
    commands: unclaimed.length > 1
      ? [{ id: 'claim_all_letters', label: `Nhận tất cả quà thư (${unclaimed.length})`, kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: null }]
      : [],
    sections: [
      { ...proposalsSec, rows: proposalRows, isHiddenWhenEmpty: true },
      { heading: 'Hộp thư cố nhân', columns: ['Người gửi', 'Chủ đề', 'Lễ vật', 'Ngày gửi'], rows: letterRows, moreLabel: 'Thư đã xem', isHiddenWhenEmpty: true, viewMode: 'DefaultTable' },
      { heading: 'Môn đồ tùy tùng', columns: ['Danh sĩ', 'Danh hiệu', 'Trung thành', 'Gia nhập'], rows: retainerRows, isHiddenWhenEmpty: true, viewMode: 'DefaultTable' },
      { heading: 'Tuyệt kỹ đã lĩnh ngộ', columns: ['Tuyệt kỹ', 'Người truyền', 'Công hiệu'], rows: skillRows, isHiddenWhenEmpty: true, viewMode: 'DefaultTable' },
    ],
  };
}

function renderRealmsHub(state) {
  const tierIdx = state.cultivation?.realmTier ?? 0;
  const tier = CULTIVATION_TIERS.find((t) => t.tier === tierIdx) ?? CULTIVATION_TIERS[0];
  const exp = state.cultivation?.cultivationExp ?? 0;
  const canBreakthrough = tier.tier < 5 && exp >= tier.expMax;
  const celestial = getCelestialPhenomenon(state.clock?.dayIndex ?? 0);

  let readyCount = 0;
  let unlockedCount = 0;
  let boostedCount = 0;
  const rows = MYSTIC_REALMS.map((realm) => {
    const unlocked = tierIdx >= realm.minRealmTier;
    const cd = realmCooldown(state, realm);
    const ready = unlocked && cd === 0;
    const boosted = realm.element === celestial.element
      || celestial.code === 'nine_stars'
      || celestial.code === 'qi_tide'
      || (celestial.code === 'azure_dragon' && (realm.code === 'donghai_dragon_palace' || realm.code === 'penglai_isle'))
      || (celestial.code === 'heavenly_thunder' && (realm.code === 'starfall_desert' || realm.code === 'shushan_sword_pavilion'))
      || (celestial.code === 'purple_qi' && (realm.code === 'zhongnan_grotto' || realm.code === 'taishan_altar'));
    if (unlocked) unlockedCount += 1;
    if (ready) readyCount += 1;
    if (boosted) boostedCount += 1;
    const anchor = findCity(realm.anchorCitadelId);
    const tags = [];
    if (ready) tags.push('ready');
    if (unlocked) tags.push('unlocked');
    else tags.push('locked');
    if (boosted) tags.push('boosted');

    const commands = [];
    if (ready) {
      commands.push({ id: `delve:start:${realm.code}`, label: 'Thám Hiểm 3 Tầng', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '3 tầng' });
      commands.push({ id: `mystic:explore:${realm.code}`, label: 'Thám Nhanh', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Kỳ bảo' });
    }
    if (unlocked) {
      commands.push({ id: `mystic:meditate:${realm.code}`, label: 'Tĩnh tọa', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '1 ngày' });
    }

    const reqTier = REALM_TIER_NAMES[realm.minRealmTier] || 'Phàm Nhân';
    const statusText = !unlocked ? `Cần ${reqTier}` : cd > 0 ? `Hồi ${cd} ngày` : 'Sẵn sàng';

    return {
      cells: [
        `${realm.nameHan} · ${realm.nameVi}`,
        realm.regionVi,
        reqTier,
        statusText,
      ],
      commands,
      title: realm.nameVi,
      details: [
        { label: 'Thể loại', value: realm.kind || 'Huyền cảnh' },
        { label: 'Kỳ bảo đặc hữu', value: realm.specialtyVi || '—' },
        { label: 'Thành tiếp giáp', value: anchor?.nameVi ?? '—' },
        { label: 'Truyền thuyết', value: realm.loreVi || '' },
      ],
      rarityHint: realm.minRealmTier >= 4 ? 'legendary' : realm.minRealmTier >= 2 ? 'epic' : unlocked ? 'rare' : 'common',
      isMuted: !unlocked,
      focusRealmCode: realm.code,
      focusCityId: realm.anchorCitadelId,
      tags,
    };
  });

  const commands = canBreakthrough
    ? [{ id: 'mystic:breakthrough', label: 'Đột phá cảnh giới', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: 'Tức thì' }]
    : [];

  const gatesSec = renderGatesSection(state);
  const gateCount = gatesSec.rows.length;
  return {
    screenId: 'world.realms',
    layout: 'realm-atlas',
    title: 'Liệt Phùng & Huyền Cảnh Thiên Hạ',
    statusLine: `${celestial.nameVi} · ${gateCount} cổng mở · ${readyCount} sẵn sàng · ${unlockedCount}/${MYSTIC_REALMS.length} đã mở`,
    recommendation: 'Dọn Liệt Phùng (E→S) trước khi hết hạn gây Bạo Động! Bấm Định vị để bay thẳng tới cổng hoặc huyền cảnh trên bản đồ.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [
      { key: 'all', label: `Tất cả` },
      { key: 'gate', label: `Liệt phùng (${gateCount})` },
      { key: 'ready', label: `Sẵn sàng (${readyCount})` },
      { key: 'boosted', label: `Cộng hưởng (${boostedCount})` },
      { key: 'unlocked', label: `Đủ cảnh giới (${unlockedCount})` },
      { key: 'locked', label: `Chưa mở (${MYSTIC_REALMS.length - unlockedCount})` },
    ],
    metrics: [
      { label: 'Liệt phùng mở', value: String(gateCount), hint: 'Dọn trước khi Bạo Động', tone: gateCount > 0 ? 'Warning' : 'Neutral' },
      { label: 'Cảnh giới', value: tier.nameVi, hint: `Tu Vi ${exp}/${tier.expMax}`, tone: canBreakthrough ? 'Positive' : 'Neutral' },
      { label: 'Sẵn thám hiểm', value: String(readyCount), hint: 'Không vướng hồi chiêu', tone: readyCount > 0 ? 'Positive' : 'Neutral' },
      { label: 'Thiên tượng', value: celestial.nameVi, hint: `Đổi sau ${celestial.daysRemaining} ngày`, tone: 'Positive' },
    ],
    alerts: [],
    commands,
    sections: [
      gatesSec,
      {
        heading: `Danh mục ${MYSTIC_REALMS.length} Huyền Cảnh khắp thiên hạ`,
        columns: ['Huyền cảnh', 'Vùng đất', 'Yêu cầu', 'Trạng thái'],
        rows,
        viewMode: 'DefaultTable',
      },
    ],
  };
}

/** Travel journal: every wonder is listed, so an unseen one works as a destination to aim for. */
function renderWonderSection(state) {
  const rows = WONDERS.map((wonder) => {
    const city = findCity(wonder.cityId);
    const seenDay = readWonderDay(state, wonder.code);
    return {
      cells: [wonder.nameVi, city.nameVi, findContinent(city.continent).nameVi, seenDay ? 'Đã chiêm ngưỡng' : 'Chưa tới'],
      commands: [],
      title: wonder.nameVi,
      details: [
        { label: 'Truyền thuyết', value: wonder.loreVi },
        { label: 'Cách tới', value: `Tới ${city.nameVi} rồi bấm Du ngoạn.` }
      ],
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
      viewMode: 'DefaultTable'
    }
  };
}

function renderChronicleHub(state) {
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
  const tSec = renderTournamentSection(state);
  const rankRows = rankings.sections?.[0]?.rows || [];
  const myRankRow = rankRows.find((r) => r.isSelf);
  const rankLabel = myRankRow ? `Hạng #${myRankRow.cells[0]}/${rankRows.length}` : `—/${rankRows.length}`;
  const tagRows = (sec, tag) => ({ ...sec, rows: (sec.rows || []).map((r) => ({ ...r, tags: [tag] })) });

  return {
    screenId: 'world.chronicle',
    title: 'Phong Vân & Niên Giám',
    statusLine: `${rankLabel} · ${rankings.statusLine}`,
    recommendation: 'Đối chiếu bảng xếp hạng anh hùng & thương thủ đối địch, theo dõi Đại Hội, biên niên biến cố và chọn kỳ quan cho chuyến du ngoạn kế tiếp.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [
      { key: 'all', label: 'Tất cả' },
      { key: 'wonder', label: `Kỳ quan (${wonders.seen}/${WONDERS.length})` },
      { key: 'tournament', label: 'Đại hội' },
      { key: 'ranking', label: 'Xếp hạng' },
      { key: 'chronicle', label: 'Biên niên' },
    ],
    metrics: [
      { label: 'Thứ hạng', value: rankLabel, hint: state.player?.name || 'Lữ khách', tone: 'Positive' },
      { label: 'Kỳ quan đã ngắm', value: `${wonders.seen}/${WONDERS.length}`, hint: 'Du ngoạn tại thành có kỳ quan', tone: 'Neutral' },
      ...(rankings.metrics || []),
    ],
    alerts: [],
    commands: [],
    sections: [
      tagRows(tSec, 'tournament'),
      renderWorldFeedSection(state),
      ...(rankings.sections || []).map((s) => tagRows(s, 'ranking')),
      ...(chronicle.sections || []).map((s) => tagRows(s, 'chronicle')),
      wonders.section,
    ],
  };
}

export function renderHubScreen(state, screenId) {
  switch (screenId) {
    case 'self.cultivation': return renderCultivationHub(state);
    case 'self.inventory': return renderInventoryHub(state);
    case 'self.journal': return renderJournalHub(state);
    case 'trade.bazaar': return renderBazaarHub(state);
    case 'trade.estate': return renderEstateHub(state);
    case 'trade.treasury': return renderTreasuryHub(state);
    case 'social.heroes': return renderHeroesHub(state);
    case 'social.letters': return renderLettersHub(state);
    case 'world.realms': return renderRealmsHub(state);
    case 'world.chronicle': return renderChronicleHub(state);
    default: throw new SimError('screen.not_found', `Không có màn ${screenId}.`);
  }
}

function routeHubTarget(screenId, commandId) {
  const v = verbOf(commandId);
  if (v === 'gate') return 'gates';
  if (['npc_prop', 'npc_coop', 'npc_rescue', 'npc_spar', 'npc_enc', 'npc_stall'].includes(v)) return 'npc_interactions';
  if (v === 'tribulation' || v === 'delve' || v === 'succession') return 'adventures';
  if (v === 'auction' || v === 'ambush' || v === 'duel_nemesis' || v === 'appease_nemesis') return 'auction';
  if (v === 'abode' || v === 'commission' || v === 'tournament') return 'abode';
  if (v === 'help_npc_bt' || v === 'calamity') return 'society.espionage';
  if (v === 'join_guild' || v === 'promote_guild' || v === 'gather' || v === 'hire_gatherer' || v === 'hire_escort') {
    return 'guilds';
  }
  if (screenId === 'self.cultivation') {
    if (v === 'mystic') return 'world.map';
    if (v === 'use') return 'content.item_hub';
    return 'player.destiny';
  }
  if (screenId === 'self.inventory') return 'content.item_hub';
  if (screenId === 'trade.bazaar') {
    if (v === 'open_stall' || v === 'list' || v === 'delist') return 'market.player_stall';
    if (v === 'rent' || v === 'store' || v === 'take') return 'market.warehouse';
    return 'market.stall';
  }
  if (screenId === 'trade.estate') {
    if (v === 'dispatch') return 'caravan.routes';
    if (v === 'rent_plot' || v === 'plant' || v === 'water' || v === 'harvest' || v === 'harvest_all') return 'cultivation.farm';
    return 'professions.trades';
  }
  if (screenId === 'trade.treasury') {
    if (v === 'found_bank' || v === 'invest' || v === 'branch') return 'market.player_bank';
    return 'market.bank';
  }
  if (screenId === 'social.heroes') return 'social.network';
  if (screenId === 'social.letters') return 'society.espionage';
  if (screenId === 'world.realms') return 'world.map';
  return screenId;
}

export function previewHubCommand(state, screenId, commandId, quantity = 1) {
  if (commandId === 'claim_starter_reward') return 'Nhận thưởng tân thủ: +150 linh thạch, +1 Hồi Nguyên Đan, +15 danh vọng.';
  const target = routeHubTarget(screenId, commandId);
  if (target === 'gates') return 'Tiến vào Liệt Phùng Bí Cảnh (3 tầng, rơi Yêu Hạch & có thể gặp Song Trọng Bí Cảnh).';
  if (target === 'npc_interactions') return previewNpcInteractionCommand(state, commandId, quantity);
  if (target === 'adventures') return previewAdventureCommand(state, commandId);
  if (target === 'auction') return 'Thực hiện sự kiện Đấu Giá / Phục Kích / Tử Địch.';
  if (target === 'abode') return 'Thực hiện thao tác Động Phủ / Ủy Thác Công Hội / Đại Hội.';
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
  const target = routeHubTarget(screenId, commandId);
  if (target === 'gates') return executeGateCommand(state, commandId);
  if (target === 'npc_interactions') return executeNpcInteractionCommand(state, commandId, quantity);
  if (target === 'adventures') return executeAdventureCommand(state, commandId);
  if (target === 'auction') return executeAuctionCommand(state, commandId);
  if (target === 'abode') return executeAbodeEventCommand(state, commandId);
  if (target === 'guilds') return executeGuildCommand(state, commandId);
  if (target === 'world.map') return executeWorldCommand(state, commandId);
  if (target === 'market.player_stall' || target === 'market.player_bank') {
    return executeExpansionCommand(state, target, commandId, quantity);
  }
  if (target === 'society.espionage') return executeEspionageCommand(state, commandId, quantity);
  if (['player.destiny', 'social.network'].includes(target)) {
    return executeCharacterPowerCommand(state, target, commandId, quantity);
  }
  return executeEconomyCommand(state, target, commandId, quantity);
}
