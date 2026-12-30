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
import { MAX_EQUIPPED_SKILLS, ensureEquippedSkills, executeSkillEquipCommand, previewSkillEquipCommand } from './combat-skills.js';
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
import { executeAbodeEventCommand, renderAbodeSection, renderCommissionSection, renderTournamentSection } from './abode-events.js';
import { executeGateCommand } from './gates.js';
import { renderRealmsHub } from './realms-screen.js';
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

const REALM_TIER_NAMES = [
  'Phàm Nhân',
  'Luyện Khí',
  'Trúc Cơ',
  'Kim Đan',
  'Nguyên Anh',
  'Hóa Thần',
];

const ATTRIBUTE_LABELS = [
  ['war', 'Chiến'],
  ['ldr', 'Thống lĩnh'],
  ['int', 'Trí tuệ'],
  ['pol', 'Chính sự'],
  ['com', 'Mị lực'],
  ['wil', 'Ý chí'],
  ['con', 'Căn cốt'],
  ['lck', 'Khí vận'],
];

const DAO_PATH_ATTR = {
  sword: { war: 4 },
  alchemy: { int: 4 },
  merchant: { com: 4 },
  formation: { wil: 4 },
  forging: { int: 4 },
  talisman: { int: 2, wil: 2 },
  beast: { con: 2, lck: 2 },
  body: { war: 2, con: 2 },
};

const ROOT_ELEMENTS = [
  ['metal', 'Kim', 'metal_root'],
  ['wood', 'Mộc', 'wood_root'],
  ['water', 'Thủy', 'water_root'],
  ['fire', 'Hỏa', 'fire_root'],
  ['earth', 'Thổ', 'earth_root'],
];

const GEAR_SLOTS = EQUIP_SLOTS;

function attributeSources(state, key, value) {
  const sources = [];
  let known = 0;
  const owned = new Set(state.player?.destinyPerks || []);
  for (const perk of DESTINY_PERKS) {
    const gain = Number(perk.statBonus?.[key] || 0);
    if (!gain || !owned.has(perk.code)) continue;
    sources.push(`${perk.nameVi} +${gain}`);
    known += gain;
  }
  const pathCode = state.cultivation?.daoPath;
  const pathGain = Number(DAO_PATH_ATTR[pathCode]?.[key] || 0);
  if (pathGain) {
    sources.push(`${findDaoPath(pathCode)?.nameVi || 'Đạo lộ'} +${pathGain}`);
    known += pathGain;
  }
  sources.unshift(`Tu tập ${Math.max(0, Number(value) - known)}`);
  return sources;
}

function constitutionTraitLine(view) {
  if (!view?.awakened) return view?.traitName || 'Đặc tính chưa lộ';
  const extra = view.extra ? ` · ${view.extra}` : '';
  const special = view.specialLabel ? ` · ${view.specialLabel} ${view.specialValue}` : '';
  return `${view.traitName}: + ${view.traitPlus} · − ${view.traitMinus}${extra}${special}`;
}

function buildCharacterSheet(state, ctx) {
  const { c, tier, tierIdx, subStageName, root, daoPath, forecast, exp, qi, maxQi, canBreakthrough, cityId, gear, combat, attrs, life, sectName, fameTitle, pathLine } = ctx;
  const owned = new Set(state.player?.destinyPerks || []);
  const notices = [];
  if ((state.player?.fatigue ?? 0) >= 70) notices.push({ text: 'Mệt mỏi đang đè kinh mạch. Nghỉ một ngày trước khi đi xa.', tone: 'warn' });
  if ((c.heartDemon ?? 0) >= 35) notices.push({ text: `Tâm ma ${c.heartDemon}. Tẩy tủy hoặc tĩnh tâm trước khi độ kiếp.`, tone: 'warn' });
  if ((c.pillToxicity ?? 0) >= 40) notices.push({ text: `Đan độc ${c.pillToxicity}. Cơ thể đang đầy tạp chất.`, tone: 'warn' });
  if (life.remainingYears <= 5) notices.push({ text: `Thọ nguyên còn ${life.remainingYears} năm.`, tone: 'warn' });
  if ((c.experiencePoints ?? 100) <= 0) notices.push({ text: 'Lịch luyện đã cạn. Bế quan lúc này kém hiệu quả.', tone: 'warn' });
  if (canBreakthrough) notices.push({ text: `Tu vi đã viên mãn. Dự kiến độ kiếp ${forecast.projectedQuality}.`, tone: 'info' });

  return {
    name: state.player?.name || 'Đạo thân',
    honorific: state.player?.honorificVi || 'Đạo Hữu',
    portrait: playerPortrait(state.player?.gender),
    realm: `${REALM_TIER_NAMES[tierIdx] ?? tier.nameVi} ${subStageName}`,
    path: pathLine,
    sect: sectName,
    fameTitle,
    fame: state.player?.fame ?? 0,
    cityName: findCity(cityId)?.nameVi ?? '',
    bars: [
      { key: 'exp', label: 'Tu vi', value: exp, max: Math.max(1, tier.expMax ?? 1), text: `${exp}/${tier.expMax ?? '—'}` },
      { key: 'qi', label: 'Linh khí', value: qi, max: Math.max(1, maxQi), text: `${qi}/${maxQi}` },
      { key: 'life', label: 'Thọ nguyên', value: life.remainingYears, max: Math.max(1, life.maxYears), text: `còn ${life.remainingYears} năm` },
    ],
    attributes: ATTRIBUTE_LABELS.map(([key, label]) => {
      const value = attrs[key] ?? 0;
      return { key, label, value, sources: attributeSources(state, key, value) };
    }),
    vitals: [
      { label: 'Chiến lực', value: String(combat.total) },
      { label: 'Căn cơ', value: `${c.foundation ?? 0}%` },
      { label: 'Tâm ma', value: String(c.heartDemon ?? 0) },
      { label: 'Đan độc', value: String(c.pillToxicity ?? 0) },
      { label: 'Lịch luyện', value: `${Math.max(0, Math.trunc(c.experiencePoints ?? 100))}/100` },
      { label: 'Linh thạch', value: formatInt(Math.round(Number(state.ledger?.liquid) || 0)) },
      { label: 'Khí huyết', value: `${state.player?.stamina ?? 0}/${state.player?.maxStamina ?? 0}` },
      { label: 'Tâm mệt', value: String(state.player?.fatigue ?? 0) },
    ],
    constitution: playerConstitutionView(state),
    root: {
      name: root.nameVi,
      speed: `${root.expMult.toFixed(2)}×`,
      desc: root.descVi || '',
      points: state.player?.destinyPoints ?? 0,
      elements: ROOT_ELEMENTS.map(([key, label, perkCode]) => {
        const perk = DESTINY_PERKS.find((p) => p.code === perkCode);
        return {
          key,
          label,
          lit: owned.has(perkCode),
          name: perk?.nameVi || label,
          effect: perk?.effectVi || '',
          cost: perk?.cost ?? 1,
        };
      }),
      marks: DESTINY_PERKS.filter((p) => !ROOT_ELEMENTS.some((el) => el[2] === p.code)).map((p) => ({
        name: p.nameVi,
        lit: owned.has(p.code),
        effect: p.effectVi,
      })),
    },
    gear: GEAR_SLOTS.map((entry) => {
      const item = ITEMS.find((it) => it.id === entry.itemId);
      const worn = state.player?.equipment?.[entry.key] === entry.itemId;
      return {
        itemId: entry.itemId,
        slot: entry.label,
        name: item?.nameVi || entry.label,
        effect: entry.effect,
        qty: worn ? 1 : cityBagQty(state, cityId, entry.itemId),
        carried: worn,
      };
    }),
    effects: [
      { label: 'Tốc tu', value: `${root.expMult.toFixed(2)}×` },
      { label: 'Chiến lực', value: String(combat.total), hint: `Võ ${combat.war} · Cảnh ${combat.realmBonus} · Môn đồ ${combat.retainerBonus} · Kỹ ${combat.skillBonus} · Pháp bảo ${combat.gearBonus}` },
      { label: 'Đột phá', value: canBreakthrough ? 'Sẵn sàng' : `Thiếu ${Math.max(0, (tier.expMax ?? 0) - exp)} Tu Vi` },
      { label: 'Điểm mệnh', value: String(state.player?.destinyPoints ?? 0) },
    ],
    notices,
    primary: canBreakthrough
      ? { id: 'tribulation:start:steady', label: 'Độ Kiếp 3 Đợt', cost: '3 đợt' }
      : { id: 'mystic:seclude:7', label: 'Bế Quan 7 ngày', cost: 'Lịch luyện' },
    secondary: canBreakthrough ? [] : [
      { id: 'mystic:seclude:15', label: '15 ngày', cost: 'Lịch luyện' },
      { id: 'mystic:seclude:30', label: '30 ngày', cost: 'Lịch luyện' },
    ],
    activeGear: gear.activeNames,
  };
}

export const HUB_SCREEN_IDS = new Set([
  'self.cultivation',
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
  if (effect.heartDemonRelief) parts.push(`-${effect.heartDemonRelief} Tâm ma`);
  if (effect.toxicityRelief) parts.push(`-${effect.toxicityRelief} Đan độc`);
  return parts.join(', ');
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

  const commands = [
    { id: 'mystic:seclude:7', label: 'Bế Quan 7 ngày', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: 'Lịch luyện', tags: ['tu'] },
    { id: 'mystic:seclude:15', label: 'Bế Quan 15 ngày', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Lịch luyện', tags: ['tu'] },
    { id: 'mystic:seclude:30', label: 'Bế Quan 30 ngày', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Lịch luyện', tags: ['tu'] },
  ];
  if (canBreakthrough) {
    commands.push({ id: 'tribulation:start:steady', label: 'Độ Kiếp 3 Đợt (Thiên Kiếp)', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '3 đợt', tags: ['tu'] });
    commands.push({ id: 'mystic:breakthrough:steady', label: 'Độ Kiếp Nhanh (Ổn Đạo)', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '1 ngày', tags: ['tu'] });
    commands.push({ id: 'mystic:breakthrough:pill', label: 'Phục Đan Độ Kiếp', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: forecast.hasRecommendedPill ? 'Có đan' : 'Thiếu đan', tags: ['tu'] });
    commands.push({ id: 'mystic:breakthrough:dao', label: 'Ngộ Đạo Hợp Thiên', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${c.daoInsights}/2 ngộ đạo`, tags: ['tu'] });
    commands.push({ id: 'mystic:breakthrough:force', label: 'Cưỡng Hành Độ Kiếp', kind: 'Danger', requiresQuantity: false, hasPreview: true, cost: '-10 năm thọ', tags: ['tu'] });
  }
  for (const cmd of destiny.commands || []) commands.push({ ...cmd, tags: ['destiny'] });

  const btCommands = [];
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
      tags: ['tu'],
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
        { label: 'Thể chất', value: playerConstitutionView(state).name },
        { label: 'Đặc tính', value: constitutionTraitLine(playerConstitutionView(state)) },
        { label: 'Phẩm chất đã ngưng', value: (c.realmQualities || []).map((q) => `${q.nameVi} [${q.quality}]`).join(' · ') || 'Chưa độ kiếp' },
      ],
      rarityHint: c.heartDemon >= 35 || c.pillToxicity >= 40 ? 'uncommon' : 'rare',
      isMuted: false,
      tags: ['tu'],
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
      isMore: tierIdx < 1,
    }));

  const sim = ensureWorldSimState(state);
  const gear = computeActiveGear(state);
  const discoveredRealms = Object.keys(state.mysticVisits || {}).length;
  const totalWealth = (state.ledger?.liquid ?? 0) + (state.ledger?.safe ?? 0);
  const flagCount = sim.playerBank?.founded ? (sim.playerBank.branches?.length ?? 0) : 0;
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
      name: 'Linh Mạch Thông Thiên',
      goal: `Tài sản ${formatInt(Math.round(Number(totalWealth) || 0))}/25.000 linh thạch · ${flagCount}/3 trận kỳ linh mạch`,
      done: totalWealth >= 25000 && sim.playerBank?.founded && flagCount >= 3,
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

  for (const r of daoPathRows) r.tags = ['path'];
  for (const r of btRows) r.tags = ['tu'];
  const life = getEffectiveLifespan(state);
  const combat = computeCombatBreakdown(state);
  const attrs = state.player?.attributes || {};
  const attrLine = ATTRIBUTE_LABELS.map(([key, label]) => `${label} ${attrs[key] ?? 0}`).join(' · ');
  const sectName = findFaction(state.court?.sectId)?.nameVi ?? 'Chưa quy tông';
  const honorific = state.player?.honorificVi || 'Đạo Hữu';
  const realmLine = `${honorific} · ${REALM_TIER_NAMES[tierIdx] ?? tier.nameVi} ${subStageName}`;
  const ageLine = `${life.ageYears}/${life.maxYears} tuổi · còn ${life.remainingYears} năm`;
  const fameTitle = getReputationTitle(state.player?.fame ?? 0).titleVi;
  const pathLine = daoPath ? `${daoPath.nameVi} · ${daoPath.titleVi}` : 'Chưa định đạo';
  const characterRows = [
    {
      cells: [
        state.player?.name || 'Ngươi',
        realmLine,
        ageLine,
      ],
      commands: [],
      title: state.player?.name || 'Đạo thân',
      details: [
        { label: 'Hiện trạng', value: realmLine },
        { label: 'Tuổi', value: ageLine },
        { label: 'Linh căn', value: `${root.nameVi} · tốc tu ${root.expMult.toFixed(2)}×` },
        { label: 'Thể chất', value: playerConstitutionView(state).name },
        { label: 'Đặc tính', value: constitutionTraitLine(playerConstitutionView(state)) },
        { label: 'Thuộc tính', value: attrLine },
        { label: 'Chiến lực', value: String(combat.total) },
        { label: 'Danh vọng', value: `${fameTitle} · ${state.player?.fame ?? 0}` },
        { label: 'Tông môn', value: `${sectName} · ${pathLine}` },
      ],
      rarityHint: 'rare',
      tags: ['tu'],
      isMuted: false,
    },
    {
      cells: [root.nameVi, `Tốc tu ${root.expMult.toFixed(2)}×`, `Điểm mệnh ${state.player?.destinyPoints ?? 0}`],
      commands: [],
      title: 'Linh căn',
      details: [
        { label: 'Phẩm căn', value: root.nameVi },
        { label: 'Mô tả', value: root.descVi || '—' },
        { label: 'Linh khí', value: `${qi}/${maxQi}` },
        { label: 'Tu vi', value: `${exp}/${tier.expMax ?? '—'}` },
      ],
      rarityHint: 'epic',
      tags: ['tu'],
      isMuted: false,
    },
    {
      cells: [`Chiến lực ${combat.total}`, `Võ ${combat.war} · Cảnh ${combat.realmBonus}`, `Pháp bảo ${combat.gearBonus}`],
      commands: [],
      title: 'Thuộc tính & chiến lực',
      details: [
        { label: 'Thuộc tính', value: attrLine },
        { label: 'Chiến lực', value: `${combat.total} = Võ ${combat.war} + Cảnh ${combat.realmBonus} + Môn đồ ${combat.retainerBonus} + Kỹ ${combat.skillBonus} + Pháp bảo ${combat.gearBonus}` },
        { label: 'Thể lực', value: `${state.player?.stamina ?? 0}/${state.player?.maxStamina ?? 0}` },
        { label: 'Mệt / Tâm ma', value: `${state.player?.fatigue ?? 0} / ${state.player?.stress ?? 0}` },
        { label: 'Pháp bảo', value: gear.activeNames.length > 0 ? gear.activeNames.join(' · ') : 'Chưa mang pháp bảo' },
      ],
      rarityHint: 'rare',
      tags: ['tu'],
      isMuted: false,
    },
  ];
  const sections = [
    {
      heading: 'Đạo thân',
      columns: ['Mục', 'Hiện trạng', 'Chỉ số'],
      rows: characterRows,
      viewMode: 'DefaultTable',
    },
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
      moreLabel: daoPath ? undefined : 'Đạo tu mở ở Luyện Khí',
      viewMode: 'DefaultTable',
    },
    {
      heading: 'Đạo đồ',
      columns: ['Đạo đồ', 'Mục tiêu', 'Trạng thái'],
      rows: ambitionRows.map((a) => ({ ...a, tags: ['destiny'] })),
      viewMode: 'DefaultTable',
    },
  ];
  for (const sec of destiny.sections || []) {
    for (const r of sec.rows || []) {
      r.tags = Array.isArray(r.tags) && r.tags.length ? r.tags : ['destiny'];
    }
    sections.push(sec);
  }

  return {
    screenId: 'self.cultivation',
    title: 'Tu Luyện & Mệnh Cách',
    statusLine: `${tier.nameVi} · ${subStageName} · Tu Vi ${exp}/${tier.expMax ?? '—'}`,
    recommendation: canBreakthrough
      ? `${forecast.breakdownVi}. Chọn phương thức độ kiếp phù hợp để ngưng phẩm chất cao!`
      : '',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    layout: 'dao-than',
    characterSheet: buildCharacterSheet(state, {
      c, tier, tierIdx, subStageName, root, daoPath, forecast, exp, qi, maxQi, canBreakthrough, cityId, gear, combat, attrs, life,
      sectName,
      fameTitle,
      pathLine,
    }),
    defaultChip: 'tu',
    filterChips: [
      { key: 'tu', label: 'Tu luyện' },
      { key: 'path', label: 'Đạo tu' },
      { key: 'destiny', label: 'Mệnh cách' },
    ],
    metrics: [
      { label: 'Cảnh giới', value: `${tier.nameVi}`, hint: `${subStageName} · Linh khí ${qi}/${maxQi} · ${root.expMult.toFixed(2)}×`, tone: canBreakthrough ? 'Positive' : 'Neutral' },
      { label: 'Căn cơ / Ngộ đạo', value: `${c.foundation}%`, hint: `Ngộ đạo: ${c.daoInsights} · Tâm ma ${c.heartDemon} · Độc ${c.pillToxicity}`, tone: c.foundation >= 80 && c.pillToxicity < 40 ? 'Positive' : 'Warning' },
    ],
    alerts: canBreakthrough
      ? [{ message: `Tu Vi đã viên mãn! Dự kiến độ kiếp đạt [${forecast.projectedQuality}].`, level: 'Info', screenId: 'self.cultivation' }]
      : [],
    commands,
    sections,
  };
}

function inventoryGroup(item) {
  return itemGroup(item.category);
}

function renderInventoryHub(state) {
  const cityId = state.player?.currentCityId ?? 1;
  const city = findCity(cityId);
  const equipment = equipmentView(state);
  const bagRows = ITEMS
    .map((item) => {
      const qty = cityBagQty(state, cityId, item.id);
      if (qty <= 0) return null;
      const pricing = getCityItemPrice(state, cityId, item);
      const slot = slotForItem(item.id);
      const commands = [];
      if (item.effect) {
        commands.push({ id: `use:${item.id}`, label: 'Dùng', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: 'Tức thì' });
      }
      if (slot) {
        commands.push({ id: `equip:${item.id}`, label: 'Trang bị', kind: item.effect ? 'Secondary' : 'Primary', requiresQuantity: false, hasPreview: true, cost: slot.label });
      }
      const group = inventoryGroup(item);
      const effect = slot ? slot.effect : effectLabel(item.effect);
      return {
        key: `item:${item.id}`,
        qty,
        glyph: item.category,
        icon: item.code,
        cells: [item.nameVi, `×${qty}`, CATEGORY_VI[item.category] || 'Vật phẩm', effect],
        commands,
        title: item.nameVi,
        subtitle: `${CATEGORY_VI[item.category] || 'Vật phẩm'} · ${RARITY_VI[item.rarity] || ''}`.trim(),
        details: [
          { label: 'Loại', value: `${CATEGORY_VI[item.category] || 'Vật phẩm'} · ${RARITY_VI[item.rarity] || ''}` },
          { label: 'Công hiệu', value: effect },
          { label: 'Giá thu mua tại thành', value: `${pricing.sellPrice} linh thạch/đv` },
          { label: 'Mô tả', value: item.descVi || '—' },
        ],
        iconHint: item.category,
        rarityHint: item.rarity,
        isMuted: false,
        tags: [group],
        order: item.effect ? 0 : slot ? 1 : 2,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.order - b.order || String(a.title).localeCompare(String(b.title), 'vi'));

  const countOf = (key) => bagRows.filter((row) => row.tags.includes(key)).length;
  const overweight = equipment.overweight;
  return {
    screenId: 'self.inventory',
    layout: 'inventory',
    title: 'Hành Trang',
    statusLine: `${city?.nameVi ?? 'Vô danh thành'} · ${bagRows.length} loại · ${equipment.load}/${equipment.capacity} đơn vị`,
    recommendation: bagRows.length === 0
      ? 'Túi đang trống. Mua đan dược, pháp bảo, nhẫn hoặc đai trữ vật ở Phường Thị.'
      : overweight
        ? `Đang mang ${equipment.load}/${equipment.capacity} đơn vị. Phần dư ở lại khi bộ hành rời thành.`
        : '',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    equipment,
    bagGrid: {
      emptySlots: Math.max(0, equipment.capacity - equipment.load),
      overflowSlots: Math.max(0, equipment.load - equipment.capacity),
    },
    filterChips: [
      { key: 'all', label: 'Tất cả', count: bagRows.length },
      { key: 'pill', label: 'Đan dược', count: countOf('pill') },
      { key: 'material', label: 'Nguyên liệu', count: countOf('material') },
      { key: 'gear', label: 'Trang bị', count: countOf('gear') },
      { key: 'trade', label: 'Linh vật', count: countOf('trade') },
    ],
    metrics: [],
    alerts: [],
    commands: [],
    sections: [
      {
        heading: 'Trong túi',
        isHeadingHidden: true,
        columns: ['Vật phẩm', 'Số lượng', 'Loại', 'Công hiệu'],
        rows: bagRows,
        viewMode: 'BagGrid',
        emptyText: 'Túi đồ đang trống.',
      },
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
        { cells: ['1. Tu đạo', 'Tĩnh tọa hoặc khai mở 1 Huyền Cảnh trên bản đồ', mysticDone ? 'Hoàn tất' : 'Chưa làm'], commands: [], title: 'Tu đạo', details: [], isMuted: mysticDone },
        { cells: ['2. Phường Thị', 'Mua, bán hoặc bày sạp ở Phường Thị', tradedDone ? 'Hoàn tất' : 'Chưa làm'], commands: [], title: 'Phường Thị', details: [], isMuted: tradedDone },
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

const tagRows = (section, tag) => ({ ...section, rows: (section.rows || []).map((r) => ({ ...r, tags: [tag] })) });

function foldLongSideRows(sec, shown = 3) {
  const rows = Array.isArray(sec?.rows) ? sec.rows : [];
  if (rows.length <= shown) return sec;
  return {
    ...sec,
    moreLabel: sec.moreLabel || 'Xem thêm',
    rows: rows.map((r, i) => (r.isMore || i < shown ? r : { ...r, isMore: true })),
  };
}

function localPriceStatus(city) {
  const factor = city?.priceFactorPermille ?? 1000;
  const delta = Math.round((factor - 1000) / 10);
  return `Giá tại đây ${delta >= 0 ? '+' : ''}${delta}%`;
}

const SHOWN_GOODS = 10;

function renderBazaarHub(state) {
  const market = renderMarketScreen(state);
  const stall = renderPlayerStallScreen(state);
  const ships = renderCaravanScreen(state);
  const [, loan] = renderBankScreen(state).sections;
  const city = findCity(state.player?.currentCityId ?? 1);
  const isStallOpen = stall.commands.length === 0;

  const shock = state.cityMarketShocks?.[city?.id] ?? state.cityMarketShocks?.[String(city?.id)];
  const isShocked = shock && typeof shock === 'object' && (shock.expiresDay == null || shock.expiresDay > (state.clock?.dayIndex ?? 0));
  const alerts = [...(market.alerts || [])];
  if (isShocked) {
    alerts.unshift({ message: `Giá ở ${city?.nameVi} đang biến động: ${shock.reasonVi}`, level: 'Warning', screenId: 'trade.bazaar' });
  }

  // One list of goods: buying, selling, using and putting on the stall all start from the same row.
  const goods = market.sections[0];
  let shownCount = 0;
  const goodsRows = goods.rows.map((r) => {
    const isOwned = r.tags.includes('owned');
    const isCheap = r.tags.includes('cheap');
    const itemId = Number(r.key.slice(5));
    const isShown = isOwned || isCheap || shownCount < SHOWN_GOODS;
    if (isShown) shownCount += 1;
    return {
      ...r,
      commands: isOwned && isStallOpen
        ? [...r.commands, { id: `list:${itemId}`, label: 'Bày sạp', kind: 'Secondary', requiresQuantity: true, hasPreview: true, cost: 'Bán dần, +12%' }]
        : r.commands,
      flag: isCheap ? { text: 'Giá hời', tone: 'good' } : null,
      isMore: !isShown,
    };
  });

  const npcStalls = renderNpcStallSection(state);
  const sections = [
    { ...goods, rows: goodsRows, moreLabel: 'Hàng khác' },
    renderAuctionSection(state),
    npcStalls ? { ...npcStalls, heading: 'Sạp của danh sĩ' } : null,
    {
      ...stall.sections[0],
      heading: `Sạp của ta · ${city?.nameVi ?? ''}`,
      emptyText: isStallOpen
        ? 'Sạp đang trống. Chọn một món có trong túi rồi bấm Bày sạp.'
        : 'Chưa có chỗ. Xin một chỗ bày sạp để đồ trong túi tự bán dần với giá cao hơn 12%.',
    },
    ...ships.sections,
    loan,
  ].filter(Boolean).map((sec, index) => (index === 0 ? sec : tagRows(foldLongSideRows(sec), 'trade')));

  const debt = state.bank?.debt ?? 0;
  return {
    screenId: 'trade.bazaar',
    layout: 'trade-workspace',
    title: `Phường Thị · ${city?.nameVi ?? ''}`,
    statusLine: debt > 0 ? `${localPriceStatus(city)} · Nợ ${formatInt(debt)}` : localPriceStatus(city),
    recommendation: market.recommendation,
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [
      { key: 'all', label: 'Tất cả' },
      { key: 'owned', label: 'Trong túi' },
      { key: 'pill', label: 'Đan dược' },
      { key: 'material', label: 'Nguyên liệu' },
      { key: 'gear', label: 'Pháp khí' },
    ],
    metrics: (market.metrics || []).filter((m) => m.label !== 'Linh thạch').slice(0, 2),
    alerts,
    commands: stall.commands,
    sections,
  };
}

/** Everything the player owns in place: the cave abode, the spirit vein, spirit fields and the vaults. */
function renderEstateHub(state) {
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
      tagRows(renderSpiritVeinSection(state), 'vein'),
      ...farm.sections.map((s) => tagRows(s, 'farm')),
      tagRows(stones, 'vault'),
      ...vault.sections.map((s) => tagRows(s, 'vault')),
      foldedLedger(ledger),
    ],
  };
}

function foldedLedger(ledger) {
  return tagRows({ ...ledger, rows: ledger.rows.map((r, i) => ({ ...r, isMore: i >= 3 })), isHiddenWhenEmpty: true, moreLabel: 'Các khoản trước' }, 'vault');
}

/** What the player does with their hands: commissions, alchemy and forging, gathering, the guilds. */
function renderCraftsHub(state) {
  const crafts = renderProfessionsScreen(state);
  const [guilds, gathering, trips] = renderGuildEstateSections(state);

  return {
    screenId: 'trade.crafts',
    title: 'Bách Nghệ',
    statusLine: `${crafts.metrics?.[0]?.value ?? 0} phương luyện được ngay`,
    recommendation: '',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [
      { key: 'all', label: 'Tất cả' },
      { key: 'craft', label: 'Luyện chế' },
      { key: 'commission', label: 'Ủy thác' },
      { key: 'gather', label: 'Thu thập' },
      { key: 'guild', label: 'Công hội' },
    ],
    metrics: (crafts.metrics || []).filter((m) => m.label !== 'Mệt').slice(0, 2),
    alerts: crafts.alerts || [],
    commands: crafts.commands,
    sections: [
      ...crafts.sections.map((s) => tagRows(s, 'craft')),
      tagRows(renderCommissionSection(state), 'commission'),
      tagRows(gathering, 'gather'),
      ...(trips ? [tagRows(trips, 'gather')] : []),
      tagRows(guilds, 'guild'),
    ],
  };
}

/** No longer a tab: its parts now live in the abode and the bazaar. Still answers for existing links. */
function renderTreasuryHub(state) {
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

function friendshipProgress(affinity, isLocal = false) {
  const label = affinity >= 60 ? 'Tri kỷ' : affinity >= 40 ? 'Thân thiết' : affinity > 0 ? 'Quen biết' : 'Lạ mặt';
  const hint = isLocal
    ? (affinity >= 60 ? '' : affinity >= 40 ? 'Thân thiết, dễ mở lòng trò chuyện' : affinity >= 20 ? 'Đã quen thuộc tại bổn thành' : 'Chăm đàm đạo để thân quen hơn')
    : (affinity >= 60 ? '' : affinity >= 40 ? 'Đến 60 có thể kết duyên đạo lữ' : 'Đến 40 có thể học tuyệt kỹ');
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
      portrait: portraitForHero(hero),
      chip: relation.chip,
      flag: escortPending ? { text: 'Cần hộ pháp', tone: 'warn' } : null,
      groupKeys: { relation: relation.key, faction: `faction:${hero.factionId}` },
      progress: friendship,
      details: [
        { label: 'Đang ở', value: isHere ? `${locName} · cùng thành với bạn` : locName },
        { label: 'Thế lực', value: faction?.nameVi ?? '—' },
        { label: 'Tính cách', value: `${persona.labelVi} — ${persona.voiceVi}` },
        { label: 'Thể chất', value: npcConstitutionLabel(constitutionForHero(hero).code, aff > 0 || favor > 0 || isRetainer) },
        ...npcConstitutionDetails(constitutionForHero(hero).code, aff > 0 || favor > 0 || isRetainer).map((d) => ({ ...d, isMore: true })),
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
  const localPool = [
    ...localNpcsForCity(hereId),
    ...allLocalNpcs().filter((person) => person.cityId !== hereId && (
      Number(affinityMap[person.id] ?? affinityMap[String(person.id)] ?? 0) > 0
      || Number(favorMap[person.id] ?? favorMap[String(person.id)] ?? 0) > 0
    )),
  ];
  for (const person of localPool) {
    const locName = findCity(person.cityId)?.nameVi ?? '—';
    const aff = Number(affinityMap[person.id] ?? affinityMap[String(person.id)] ?? 0);
    const favor = Number(favorMap[person.id] ?? favorMap[String(person.id)] ?? 0);
    const isHere = person.cityId === hereId;
    const tags = [];
    if (isHere) { tags.push('here'); hereCount += 1; }
    if (aff > 0 || favor > 0) { tags.push('known'); knownCount += 1; }
    const hasChatted = lastChatDay[person.id] === (state.clock?.dayIndex ?? 0) || lastChatDay[String(person.id)] === (state.clock?.dayIndex ?? 0);
    const friendship = friendshipProgress(aff, true);
    const relation = relationOf({ isSpouse: false, isRetainer: false, isNemesis: false, affinity: aff, favor });
    const faction = findFaction(person.factionId);
    rows.push({
      key: `local:${person.id}`,
      sortRank: isHere ? 1 : 4,
      cells: [
        person.nameVi,
        isHere ? `${locName} · Tại đây` : locName,
        `${friendship.label} (${aff}/100)`,
        person.titleVi,
      ],
      commands: isHere
        ? [{ id: `local_chat:${person.id}`, label: 'Đàm đạo', kind: 'Primary', isMain: true, requiresQuantity: false, hasPreview: true, cost: hasChatted ? 'mai gặp lại' : '1 lần/ngày' }]
        : [],
      title: person.nameVi,
      subtitle: person.titleVi,
      place: isHere ? 'Ở ngay đây' : locName,
      isHere,
      portrait: person.portrait,
      chip: relation.chip,
      flag: null,
      groupKeys: { relation: relation.key, faction: `faction:${person.factionId}` },
      progress: friendship,
      details: [
        { label: 'Đang ở', value: isHere ? `${locName} · cùng thành với bạn` : locName },
        { label: 'Thế lực', value: faction?.nameVi ?? '—' },
        { label: 'Thể chất', value: npcConstitutionLabel(person.constitutionCode, aff > 0 || favor > 0) },
        ...npcConstitutionDetails(person.constitutionCode, aff > 0 || favor > 0).map((d) => ({ ...d, isMore: true })),
        { label: 'Tiểu sử', value: person.bioVi, isMore: true },
      ],
      iconHint: person.role,
      rarityHint: isHere ? 'common' : 'common',
      isMuted: false,
      focusCityId: isHere ? null : person.cityId,
      tags,
    });
  }
  const groupRank = (r) => RELATION_GROUPS.findIndex((g) => g.key === r.groupKeys.relation);
  rows.sort((a, b) => groupRank(a) - groupRank(b) || a.sortRank - b.sortRank || b.progress.value - a.progress.value);
  const factionDefs = [...new Set(rows.map((r) => Number(String(r.groupKeys.faction).replace('faction:', ''))).filter((id) => id > 0))].sort((a, b) => a - b)
    .map((id) => ({ key: `faction:${id}`, label: findFaction(id)?.nameVi ?? 'Tán tu' }));
  const cultivation = ensureCultivationState(state);
  const hereName = findCity(hereId)?.nameVi ?? '';

  return {
    screenId: 'social.heroes',
    title: 'Anh Hùng & Giao Tình',
    defaultChip: 'here',
    statusLine: [
      hereCount > 0 ? `${hereCount} người đang ở ${hereName}` : `Chưa có ai ở ${hereName}`,
      escortCount > 0 ? `${escortCount} cần hộ pháp` : '',
    ].filter(Boolean).join(' · '),
    recommendation: '',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [
      { key: 'all', label: `Tất cả (${rows.length})` },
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
          portrait: playerPortrait(state.player?.gender),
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
  const sim = reconcileNpcOutreach(state);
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
      portrait: portraitForHero(findHero(letter.senderNpcId)),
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
    portrait: portraitForHero(findHero(r.npcId)),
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
  const equippedSet = new Set(ensureEquippedSkills(state));
  const skillRows = skills.map((s) => {
    const isEquipped = equippedSet.has(String(s.code));
    return {
      key: `skill:${s.code}`,
      cells: [s.nameVi, s.teacherNameVi || '—', isEquipped ? 'Đang trang bị' : (s.descVi || '—')],
      commands: [
        isEquipped
          ? { id: `unequip_skill:${s.code}`, label: 'Tháo', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: null }
          : { id: `equip_skill:${s.code}`, label: 'Trang bị', kind: 'Primary', isMain: true, requiresQuantity: false, hasPreview: true, cost: `${equippedSet.size}/${MAX_EQUIPPED_SKILLS}` },
      ],
      title: s.nameVi,
      subtitle: s.teacherNameVi ? `${s.teacherNameVi} truyền dạy` : '',
      chip: isEquipped ? { text: 'Đang trang bị', tone: 'good' } : null,
      text: s.descVi || '',
      details: [
        { label: 'Sư phụ truyền dạy', value: s.teacherNameVi || '—' },
        { label: 'Trạng thái', value: isEquipped ? 'Đang trang bị tự động' : 'Chưa trang bị' },
        { label: 'Mô tả', value: s.descVi || '—' },
      ],
      rarityHint: isEquipped ? 'epic' : 'rare',
      tags: ['skill'],
      isMuted: false,
    };
  });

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
      portrait: portraitForHero(findHero(proposal?.npcId)),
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
      skills.length > 0 ? `Trang bị ${equippedSet.size}/${MAX_EQUIPPED_SKILLS} tuyệt kỹ` : '',
    ].filter(Boolean).join(' · ') || 'Không có thư mới',
    recommendation: '',
    emptyText: 'Thư và lời mời chỉ đến từ danh sĩ đã quen, hoặc đang ở cùng thành với đạo hữu.',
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
      section(`Dị vật đã giữ (${relicRows.length}/${RELIC_TOTAL})`, ['Dị vật', 'Đại lục', 'Nguồn'], relicRows, { isHiddenWhenEmpty: true })
    ]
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
  const lore = renderLoreSections(state);
  const tSec = renderTournamentSection(state);
  const rankRows = rankings.sections?.[0]?.rows || [];
  const myRankRow = rankRows.find((r) => r.isSelf);
  const rankLabel = myRankRow ? `Hạng #${myRankRow.cells[0]}/${rankRows.length}` : `—/${rankRows.length}`;
  const tagRows = (sec, tag) => ({ ...sec, rows: (sec.rows || []).map((r) => ({ ...r, tags: [tag] })) });

  return {
    screenId: 'world.chronicle',
    title: 'Phong Vân & Niên Giám',
    statusLine: `${rankLabel} · ${rankings.statusLine}`,
    recommendation: 'Đối chiếu bảng xếp hạng anh hùng & thương thủ đối địch, theo dõi Đại Hội, biên niên biến cố, lần theo dấu vết trong Dị Văn Lục và chọn kỳ quan cho chuyến du ngoạn kế tiếp.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [
      { key: 'all', label: 'Tất cả' },
      { key: 'lore', label: `Dị văn (${lore.count}/${LORE_TOTAL})` },
      { key: 'wonder', label: `Kỳ quan (${wonders.seen}/${WONDERS.length})` },
      { key: 'tournament', label: 'Đại hội' },
      { key: 'ranking', label: 'Xếp hạng' },
      { key: 'chronicle', label: 'Biên niên' },
    ],
    metrics: [
      { label: 'Thứ hạng', value: rankLabel, hint: state.player?.name || 'Lữ khách', tone: 'Positive' },
      { label: 'Kỳ quan đã ngắm', value: `${wonders.seen}/${WONDERS.length}`, hint: 'Du ngoạn tại thành có kỳ quan', tone: 'Neutral' },
      { label: 'Dị văn đã ghi', value: `${lore.count}/${LORE_TOTAL}`, hint: `${lore.rankVi} · ${lore.relicCount}/${RELIC_TOTAL} dị vật`, tone: 'Neutral' },
      ...(rankings.metrics || []),
    ],
    alerts: [],
    commands: [],
    sections: [
      tagRows(tSec, 'tournament'),
      renderWorldFeedSection(state),
      ...(rankings.sections || []).map((s) => tagRows(s, 'ranking')),
      ...(chronicle.sections || []).map((s) => tagRows(s, 'chronicle')),
      ...lore.sections,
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
  if (v === 'equip_skill' || v === 'unequip_skill') return 'combat_skills';
  if (v === 'npc_chat') return 'npc_chat';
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
  const target = routeHubTarget(screenId, commandId);
  if (target === 'gates') return 'Tiến vào Liệt Phùng Bí Cảnh (3 tầng, rơi Yêu Hạch & có thể gặp Song Trọng Bí Cảnh).';
  if (target === 'combat_skills') return previewSkillEquipCommand(state, commandId);
  if (target === 'npc_chat') return previewNpcChatCommand(state, commandId);
  if (target === 'npc_interactions') return previewNpcInteractionCommand(state, commandId, quantity);
  if (target === 'adventures') return previewAdventureCommand(state, commandId);
  if (target === 'auction') return 'Thực hiện sự kiện Đấu Giá / Phục Kích / Tử Địch.';
  if (target === 'abode') return 'Việc động phủ, ủy thác và đại hội có hiệu lực ngay.';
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
  const target = routeHubTarget(screenId, commandId);
  if (target === 'gates') return executeGateCommand(state, commandId);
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
  if (target === 'society.espionage') return executeEspionageCommand(state, commandId, quantity);
  if (['player.destiny', 'social.network'].includes(target)) {
    return executeCharacterPowerCommand(state, target, commandId, quantity);
  }
  return executeEconomyCommand(state, target, commandId, quantity);
}
