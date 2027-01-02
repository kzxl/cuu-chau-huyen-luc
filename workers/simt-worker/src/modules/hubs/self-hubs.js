/** Self-pillar hub screens: Đạo Thân (cultivation), Hành Trang (inventory), and Nhật Trình (journal). */
import { bloodOf } from '../../core/state-utils.js';
import { renderLeisureJournalSection } from '../leisure.js';
import { appraisalLabel, renderAppraisalSection } from '../appraisal.js';
import { formatInt } from '@kzxl/zerojs/text';
import { payLiquid } from '../../core/ledger.js';
import { SimError, ensureCultivationState, ensureGuildAndFavorState, ensureWorldSimState, getEffectiveLifespan } from '../../core/state.js';
import {
  CULTIVATION_TIERS,
  WONDERS,
  findCity,
  findContinent,
} from '../../core/world-data.js';
import { resolvePlayerSect } from '../character/shared.js';
import { DAO_PATHS, DESTINY_PERKS, HERO_NPCS, SUB_STAGE_NAMES, findDaoPath, findHero, getNpcPersona, getNpcRelations, getReputationTitle, getSpiritRootTier } from '../character-data.js';
import { findTreasure } from '../treasures.js';
import { recipeScrollBagRows } from '../recipe-scrolls.js';
import { computeCombatAffixModifiers } from '../crafting-affixes.js';
import { allLocalNpcs, localNpcsForCity, playerPortrait, portraitForHero } from '../local-npcs.js';
import { executeNpcChatCommand, previewNpcChatCommand } from '../npc-dialogue.js';
import {
  MAX_EQUIPPED_SKILLS,
  computeEquippedSkillCombos,
  ensureEquippedSkills,
  executeSkillEquipCommand,
  getComprehendableBasicSkills,
  getEquippedSkillDetails,
  getFusionCandidates,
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
import { buildMethodSlots, buildNatalView } from '../gear-loadout.js';
import { detectPoEHiddenSynergy, renderEasterEggsSection } from '../wanderers-easter.js';
import { buildEnemyDefenseProfile, buildPlayerDefenseProfile, resolveCombatMitigation } from '../skills/mitigation.js';
import { maxSkillSlotsForRealm } from '../skills/catalog.js';
import { hydrateSupportSealCatalog, getAllSkillSupportSeals } from '../skills/support-seals.js';
import { runWoodenDummySim } from '../skills/battle-sim.js';

function buildCombatAffixSummary(state) {
  const mods = computeCombatAffixModifiers(state);
  const chips = [];
  const synergy = detectPoEHiddenSynergy(mods);
  if (synergy) chips.push({ iconCode: 'synergy_seal', labelVi: synergy.labelVi, tone: 'synergy' });
  const elements = [['kim', 'Kim'], ['mộc', 'Mộc'], ['thủy', 'Thủy'], ['hỏa', 'Hỏa'], ['thổ', 'Thổ'], ['lôi', 'Lôi']];
  for (const [el, labelVi] of elements) {
    const n = Math.round(mods.conversions[el] || 0);
    if (n > 0) chips.push({ iconCode: 'convert_dmg', labelVi: `Vật→${labelVi} ${n}%`, tone: 'accent' });
  }
  for (const [el, labelVi] of [...elements, ['hư', 'Hư Không']]) {
    const n = Math.round(mods.extraDamage[el] || 0);
    if (n > 0) chips.push({ iconCode: 'extra_dmg', labelVi: `+${n}% ST ${labelVi}`, tone: 'accent' });
  }
  for (const [key, labelVi] of [['armorPenBonusPct', 'Xuyên giáp'], ['elemPenBonusPct', 'Xuyên kháng']]) {
    const n = Math.round(mods[key] || 0);
    if (n > 0) chips.push({ iconCode: 'nemesis_defense', labelVi: `${labelVi} +${n}%`, tone: 'info' });
  }
  for (const [key, labelVi] of [['iiqPct', 'Số lượng'], ['iirPct', 'Phẩm chất']]) {
    const n = Math.round(mods[key] || 0);
    if (n > 0) chips.push({ iconCode: 'loot_hoarder', labelVi: `${labelVi} +${n}%`, tone: 'good' });
  }
  for (const [key, labelVi] of [['leechHpPct', 'Hấp huyết'], ['qiOnKill', 'Hồi']]) {
    const n = Math.round(mods[key] || 0);
    if (n > 0) chips.push({ iconCode: 'loot_hoarder', labelVi: key === 'qiOnKill' ? `${labelVi} +${n} khí/trảm` : `${labelVi} ${n}%`, tone: 'good' });
  }
  return { hasAny: chips.length > 0, chips };
}

function buildCombatProfileView(state, combat) {
  const maxSkillSlots = maxSkillSlotsForRealm(state.cultivation?.realmTier ?? 0);
  const mods = computeCombatAffixModifiers(state);
  const danger = Math.max(1, (Number(state.cultivation?.realmTier) || 0) + 1);
  const eDef = buildEnemyDefenseProfile({ danger, element: 'thổ' });
  const pDef = buildPlayerDefenseProfile(state, { targetElement: 'thổ' });
  const mit = resolveCombatMitigation({ rawPlayerPower: combat.total, rawEnemyThreat: Math.max(1, danger * 20), enemyDefense: eDef, playerDefense: pDef, attackMods: mods });
  const damageSplitVi = [...Object.entries(mods.conversions || {}).filter(([, n]) => n > 0).map(([el, n]) => `Vật→${({kim:'Kim',mộc:'Mộc',thủy:'Thủy',hỏa:'Hỏa',thổ:'Thổ',lôi:'Lôi'})[el] || el} ${Math.round(n)}%`), ...Object.entries(mods.extraDamage || {}).filter(([, n]) => n > 0).map(([el, n]) => `${el === 'hư' ? 'Hư' : el} +${Math.round(n)}%`)].join(' · ') || 'Thuần Vật';
  const equippedSkills = getEquippedSkillDetails(state).map((s) => ({ code: s.code, nameVi: s.nameVi, glyph: s.glyph, elementVi: s.elementVi, powerBonus: s.powerBonus, rankLabelVi: s.rankLabelVi, atBottleneck: s.atBottleneck }));
  const armorPenPct = Math.round(Number(pDef.armorPenPct) || 0), elemPenPct = Math.round(Number(pDef.elemPenPct) || 0);
  const upgradeHints = [];
  if (equippedSkills.length < maxSkillSlots) upgradeHints.push({ textVi: 'Trang bị thêm tuyệt kỹ chiến đấu.', actionLabelVi: 'Mở Đạo Pháp', targetScreen: 'self.arts' });
  else if (equippedSkills.some((s) => s.atBottleneck)) upgradeHints.push({ textVi: 'Đột phá tuyệt kỹ đang chạm ngưỡng.', actionLabelVi: 'Đột phá', targetScreen: 'self.arts' });
  if (!state.player?.equipment?.sword || !state.player?.equipment?.armor) upgradeHints.push({ textVi: 'Trang bị hoặc rèn vũ khí và giáp.', actionLabelVi: 'Hành Trang', targetScreen: 'self.inventory' });
  if (armorPenPct + elemPenPct < 10 && (state.cultivation?.realmTier || 0) >= 2) upgradeHints.push({ textVi: 'Khắc ấn thuộc tính xuyên giáp và xuyên kháng.', actionLabelVi: 'Bách Nghệ', targetScreen: 'trade.crafts' });
  if (!upgradeHints.length) upgradeHints.push({ textVi: 'Tinh luyện pháp bảo hoặc săn yêu quái nhiều dị biến.', actionLabelVi: 'Liệt Phùng', targetScreen: 'world.realms' });
  return { rawPower: combat.total, effectiveDamage: mit.effectivePlayerDamage, armor: Math.round(Number(pDef.armor) || 0), armorDrPct: mit.playerArmorDrPct, armorPenPct, elemPenPct, damageSplitVi, equippedSkills, maxSkillSlots, totalSealsEquipped: Object.values(getAllSkillSupportSeals(state) || {}).reduce((total, seals) => total + (Array.isArray(seals) ? seals.length : seals ? 1 : 0), 0), primaryMethodVi: buildCultivationMethodsView(state)?.primary?.nameVi || '', combos: computeEquippedSkillCombos(state), upgradeHints };
}
import { getSlotProvenance, formatProvenanceBrief } from '../gear-provenance.js';
import { constitutionForHero, npcConstitutionDetails, npcConstitutionLabel, playerConstitutionView } from '../constitutions.js';
import { activeMeal } from '../cooking-data.js';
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
import { getCultivationPacingSummary } from '../world/cultivation.js';
import { executeGuildCommand, previewGuildCommand, renderGuildEstateSections } from '../guilds.js';
import { executeAdventureCommand, previewAdventureCommand } from '../adventures.js';
import { executeAuctionCommand, renderAuctionSection } from '../auction-nemesis.js';
import { executeAbodeEventCommand, renderAbodeSection, renderCommissionSection, renderTournamentSection } from '../abode-events.js';
import { renderTacticsAvatarSection } from '../tactics-avatar-queue.js';
import { renderReincarnationSection } from '../reincarnation.js';
import { renderAscensionSection } from '../ascension-endgame.js';
import { executeGateCommand } from '../gates.js';
import { executeWildCommand, previewWildCommand, renderWildernessBestiarySections } from '../wilderness.js';
import { renderRealmsHub } from '../realms-screen.js';
import { getBuildPresetsView } from '../build-presets.js';
import { getHeartDemonView } from '../heart-demon.js';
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
import { buildQiCircuitView } from '../qi-circuit.js';
import { renderWoundsSection } from '../soul-puppets-wounds.js';
import { renderHeavenlyBoardSection } from '../heavenly-board.js';
import { buildCultivationMethodsView } from '../cultivation-methods.js';
import { buildSpiritBeastsView } from '../spirit-beasts.js';
import { buildResistancesTitlesView, computeTitleBonuses, renderResistancesTitlesSection } from '../resistances-titles.js';
import { buildPassiveSkillsOverview } from '../passive-skills-overview.js';

import { REALM_TIER_NAMES, cityBagQty, effectLabel, tagRows } from './shared.js';
import { itemSideRows } from '../economy/shared.js';
import { isCurioItem, getCurioFacadeView } from '../curios.js';
import { getItemAppraisalView } from '../item-appraisal.js';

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
  const blood = bloodOf(state);
  const fatigue = Math.max(0, Math.min(100, Math.round(Number(state.player?.fatigue) || 0)));
  if (blood.isLow) notices.push({ text: 'Khí huyết xuống thấp. Tĩnh tọa hồi sức trước khi giao chiến tiếp.', tone: 'warn' });
  if (fatigue >= 70) notices.push({ text: 'Mệt mỏi đang đè kinh mạch. Nghỉ một ngày trước khi đi xa.', tone: 'warn' });
  if ((c.heartDemon ?? 0) >= 35) notices.push({ text: `Tâm ma ${c.heartDemon}. Tẩy tủy hoặc tĩnh tâm trước khi độ kiếp.`, tone: 'warn' });
  if ((c.pillToxicity ?? 0) >= 40) notices.push({ text: `Đan độc ${c.pillToxicity}. Cơ thể đang đầy tạp chất.`, tone: 'warn' });
  if (life.remainingYears <= 5) notices.push({ text: `Thọ nguyên còn ${life.remainingYears} năm.`, tone: 'warn' });
  if ((c.experiencePoints ?? 100) <= 0) notices.push({ text: 'Lịch luyện đã cạn. Bế tĩnh lúc này kém hiệu quả.', tone: 'warn' });
  if (canBreakthrough) notices.push({ text: `Tu vi đã viên mãn. Dự kiến độ kiếp ${forecast.projectedQuality}.`, tone: 'info' });

  return {
    combatAffixSummary: buildCombatAffixSummary(state),
    combatProfile: buildCombatProfileView(state, combat),
    name: state.player?.name || 'Đạo thân',
    honorific: state.player?.honorificVi || 'Đạo Hữu',
    portrait: playerPortrait(state.player?.gender),
    realm: `${REALM_TIER_NAMES[tierIdx] ?? tier.nameVi} ${subStageName}`,
    path: pathLine,
    footing: [
      `Căn cơ ${c.foundation ?? 0}%`,
      `Ngộ đạo ${c.daoInsights ?? 0}`,
      `Tâm ma ${c.heartDemon ?? 0}`,
      `Đan độc ${c.pillToxicity ?? 0}`,
    ].join(' · '),
    sect: sectName,
    fameTitle,
    fame: state.player?.fame ?? 0,
    cityName: findCity(cityId)?.nameVi ?? '',
    bars: [
      { key: blood.isLow ? 'blood-low' : 'blood', label: 'Khí huyết', value: blood.value, max: blood.max, text: `${blood.value}/${blood.max}` },
      { key: 'fatigue', label: 'Mệt mỏi', value: fatigue, max: 100, text: `${fatigue}/100` },
      { key: 'exp', label: 'Tu vi', value: exp, max: Math.max(1, tier.expMax ?? 1), text: `${exp}/${tier.expMax ?? '—'}` },
      { key: 'qi', label: 'Linh khí', value: qi, max: Math.max(1, maxQi), text: `${qi}/${maxQi}` },
      { key: 'life', label: 'Thọ nguyên', value: life.remainingYears, max: Math.max(1, life.maxYears), text: `còn ${life.remainingYears} năm` },
    ],
    attributes: ATTRIBUTE_LABELS.map(([key, label]) => {
      const value = attrs[key] ?? 0;
      return { key, label, value, sources: attributeSources(state, key, value) };
    }),
    vitals: [
      { label: 'Chiến lực', value: String(combat.total), hint: `Võ ${combat.war} · Cảnh ${combat.realmBonus} · Môn đồ ${combat.retainerBonus} · Kỹ ${combat.skillBonus} · Pháp bảo ${combat.gearBonus}` },
      { label: 'Lịch luyện', value: `${Math.max(0, Math.trunc(c.experiencePoints ?? 100))}/100` },
      { label: 'Linh thạch', value: formatInt(Math.round(Number(state.ledger?.liquid) || 0)) },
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
      const wornId = state.player?.equipment?.[entry.key] ?? null;
      const itemId = wornId ?? entry.itemId;
      const item = ITEMS.find((it) => it.id === itemId);
      const worn = wornId != null;
      return {
        itemId,
        slot: entry.label,
        name: item?.nameVi || entry.label,
        effect: slotForItem(itemId)?.effect ?? '',
        qty: worn ? 1 : cityBagQty(state, cityId, itemId),
        carried: worn,
      };
    }),
    beasts: buildSpiritBeastsView(state, { unlockedTitles: computeTitleBonuses(state).unlockedCodes }),
    resistancesTitles: buildResistancesTitlesView(state),
    notices,
    primary: canBreakthrough
      ? { id: 'tribulation:start:steady', label: 'Độ Kiếp 3 Đợt', cost: '3 đợt' }
      : { id: 'mystic:seclude:7', label: 'Bế Tĩnh 7 ngày', cost: 'Lịch luyện' },
    secondary: canBreakthrough ? [] : [
      { id: 'mystic:seclude:15', label: '15 ngày', cost: 'Lịch luyện' },
      { id: 'mystic:seclude:30', label: '30 ngày', cost: 'Lịch luyện' },
    ],
    activeGear: gear.activeNames,
  };
}


/** Lifelong goals, one per road the player can take. */
function ambitionRows(state) {
  const sim = ensureWorldSimState(state);
  const realmTier = state.cultivation?.realmTier ?? 0;
  const discoveredRealms = Object.keys(state.mysticVisits || {}).length;
  const totalWealth = (state.ledger?.liquid ?? 0) + (state.ledger?.safe ?? 0);
  const flagCount = sim.playerBank?.founded ? (sim.playerBank.branches?.length ?? 0) : 0;
  const officeRank = state.court?.officeRank ?? 0;
  const fame = state.player?.fame ?? 0;
  const clearedArena = (state.arena?.clearedIds ?? []).length;
  const retainerCount = (state.social?.retainers ?? []).length;

  return [
    {
      name: 'Tiên Đạo Phi Thăng',
      goal: `Hóa Thần (Bậc ${realmTier}/5) · Khám phá ${discoveredRealms}/10 huyền cảnh`,
      done: realmTier >= 5 && discoveredRealms >= 10,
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
    cells: [a.name, a.goal],
    commands: [],
    title: a.name,
    details: [{ label: 'Điều kiện', value: a.goal }],
    rarityHint: a.done ? 'legendary' : a.rarity,
    flag: a.done ? { text: 'Đại thành', tone: 'good' } : null,
    isMuted: false,
  }));
}

export function renderCultivationHub(state) {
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
  const maxQi = tier.maxQi + Math.max(0, Math.trunc(c.maxQiBonus || 0)) + Math.max(0, Math.trunc(c.methodQiBonus || 0)) + Math.max(0, Math.trunc(c.workshopQiBonus || 0));
  const canBreakthrough = forecast.ready;
  const cityId = state.player?.currentCityId ?? 1;

  const commands = [
    { id: 'mystic:seclude:7', label: 'Bế Tĩnh 7 ngày', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: 'Lịch luyện', tags: ['tu'] },
    { id: 'mystic:seclude:15', label: 'Bế Tĩnh 15 ngày', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Lịch luyện', tags: ['tu'] },
    { id: 'mystic:seclude:30', label: 'Bế Tĩnh 30 ngày', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Lịch luyện', tags: ['tu'] },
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
        'Bồi căn cơ, trừ tâm ma và đan độc',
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

  const gear = computeActiveGear(state);
  for (const r of daoPathRows) r.tags = ['path'];
  for (const r of btRows) r.tags = ['tu'];
  const life = getEffectiveLifespan(state);
  const combat = computeCombatBreakdown(state);
  const attrs = state.player?.attributes || {};
  const attrLine = ATTRIBUTE_LABELS.map(([key, label]) => `${label} ${attrs[key] ?? 0}`).join(' · ');
  const sectName = resolvePlayerSect(state)?.nameVi ?? 'Chưa quy tông';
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
        { label: 'Thẩm định', value: appraisalLabel(state) },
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
        { label: 'Mệt / Tâm ma', value: `${state.player?.fatigue ?? 0} / ${c.heartDemon ?? 0}` },
        ...(activeMeal(state) ? [{ label: 'Dư vị', value: `${activeMeal(state).nameVi}, còn ${activeMeal(state).daysLeft} ngày` }] : []),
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
    tagRows(renderWoundsSection(state), 'tu'),
    {
      heading: daoPath ? 'Con Đường Đạo Tu (Đã Định)' : 'Chọn Con Đường Đạo Tu (Mở ở Luyện Khí)',
      columns: ['Đạo Tu', 'Tâm Pháp', 'Hiệu quả'],
      rows: daoPathRows,
      moreLabel: daoPath ? undefined : 'Đạo tu mở ở Luyện Khí',
      viewMode: 'DefaultTable',
    },
    renderAppraisalSection(state),
    ...destiny.sections.map((sec) => tagRows(sec, 'destiny')),
    tagRows(renderHeavenlyBoardSection(state), 'destiny'),
    tagRows(renderResistancesTitlesSection(state), 'destiny'),
    tagRows(renderTacticsAvatarSection(state), 'destiny'),
    tagRows(renderReincarnationSection(state), 'destiny'),
  ];
  const ascensionSec = renderAscensionSection(state);
  if (ascensionSec) sections.push(ascensionSec);

  const pacing = getCultivationPacingSummary(state);
  const pacingNotes = [];
  if (pacing.isSummit && pacing.endgameStatusVi) {
    pacingNotes.push(pacing.endgameStatusVi);
  } else if (!canBreakthrough && pacing.neededExp > 0) {
    const yrs = Number.isFinite(pacing.yearsToBreakthrough) ? pacing.yearsToBreakthrough.toFixed(1) : '∞';
    pacingNotes.push(`Dự kiến ${yrs} năm bế quan để viên mãn (còn ${pacing.remainingYears} năm thọ nguyên).`);
  }
  if (pacing.rawBonusPct > pacing.capPct) {
    pacingNotes.push(`Hiệu suất bế quan đang chạm trần +${pacing.capPct}% (hiện có +${pacing.rawBonusPct}%).`);
  }
  const baseAlerts = canBreakthrough
    ? [{ message: `Tu Vi đã viên mãn! Dự kiến độ kiếp đạt [${forecast.projectedQuality}].`, level: 'Info', screenId: 'self.cultivation' }]
    : [];
  if (pacing.atRisk && !pacing.isSummit) {
    baseAlerts.push({ message: `Cảnh báo thọ nguyên: thời gian tu luyện dự kiến vượt tuổi thọ còn lại (${pacing.remainingYears} năm)!`, level: 'Warning', screenId: 'self.cultivation' });
  } else if (pacing.isSummit && pacing.endgameStatusVi) {
    baseAlerts.push({ message: pacing.endgameStatusVi, level: 'Info', screenId: 'self.cultivation' });
  }

  return {
    screenId: 'self.cultivation',
    title: 'Tu Luyện & Mệnh Cách',
    statusLine: `${tier.nameVi} · ${subStageName} · Tu Vi ${exp}/${tier.expMax ?? '—'}`,
    recommendation: canBreakthrough
      ? `Đạo tâm ${forecast.totalScore}/${forecast.target}`
      : '',
    adviceNotes: canBreakthrough
      ? [forecast.breakdownVi.replace(/^Đạo tâm \d+\/\d+\s*/, ''), 'Chọn phương thức độ kiếp phù hợp để ngưng phẩm chất cao.', ...pacingNotes]
      : pacingNotes,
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
    metrics: [], // the character sheet right below already carries them
    alerts: baseAlerts,
    commands,
    sections,
    heartDemon: getHeartDemonView(state),
  };
}

function inventoryGroup(item) {
  return itemGroup(item.category);
}

/** Combat arts and cultivation methods: what is equipped, what is in store, and what can be learned. */
export function renderArtsHub(state) {
  const equipped = getEquippedSkillDetails(state);
  const tacticalPlan = state.player?.tacticalPlan || { stance: 'balanced', holdDomain: false };
  const combatPower = Math.max(20, Number(computeCombatBreakdown(state)?.total) || 40);
  const woodenDummyPreview = runWoodenDummySim({
    turns: 10,
    targetPower: combatPower,
    equippedSkills: equipped,
    skillSeals: getAllSkillSupportSeals(state),
    sealProgress: state.player?.sealProgress || {},
    daoPath: state.cultivation?.daoPath || '',
    tacticalPlan,
  });
  const skills = {
    maxSlots: maxSkillSlotsForRealm(state.cultivation?.realmTier ?? 0),
    equipped,
    unequipped: getLearnedUnequippedDetails(state),
    comprehendable: getComprehendableBasicSkills(state),
    combos: computeEquippedSkillCombos(state),
    pinnedSkill: state.social?.pinnedSkill ?? null,
    fusionCandidates: getFusionCandidates(state),
    supportSealsCatalog: hydrateSupportSealCatalog(state),
    tacticalPlan,
    woodenDummyPreview,
    buildPresets: getBuildPresetsView(state),
  };
  const methods = buildCultivationMethodsView(state);
  const passivesOverview = buildPassiveSkillsOverview(state);
  return {
    screenId: 'self.arts',
    layout: 'dao-phap',
    title: 'Đạo Pháp',
    statusLine: `${skills.equipped.length}/${skills.maxSlots} ô kỹ năng · ${methods.learnedCount} tâm pháp · ${passivesOverview.activeCount} bị động · Giám Định ${passivesOverview.appraisal.learned ? `Cấp ${passivesOverview.appraisal.level}` : 'Chưa học'}`,
    recommendation: '',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [],
    metrics: [],
    alerts: [],
    commands: [],
    skills,
    methods,
    qiCircuit: buildQiCircuitView(state),
    passivesOverview,
    sections: [],
  };
}

export function renderInventoryHub(state) {
  const cityId = state.player?.currentCityId ?? 1;
  const city = findCity(cityId);
  const equipment = equipmentView(state);
  const bagRows = ITEMS
    .map((item) => {
      const qty = cityBagQty(state, cityId, item.id);
      if (qty <= 0) return null;
      const pricing = getCityItemPrice(state, cityId, item);
      const treasure = findTreasure(item.id);
      const slot = treasure ? { label: 'Kỳ trân', effect: treasure.effect } : slotForItem(item.id);
      const commands = [];
      if (item.effect) {
        commands.push({ id: `use:${item.id}`, label: 'Dùng', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: 'Tức thì' });
      }
      if (slot) {
        commands.push({ id: `equip:${item.id}`, label: treasure ? 'Mang' : 'Trang bị', kind: item.effect ? 'Secondary' : 'Primary', requiresQuantity: false, hasPreview: true, cost: slot.label });
      }
      const gem = findSocketGem(item.id);
      if (gem) {
        for (const compat of compatibleEquippedSlotsForGem(state, item.id)) {
          commands.push({
            id: `socket:${compat.slotKey}:${item.id}`,
            label: `Khảm ${compat.labelVi}`,
            kind: commands.length === 0 ? 'Primary' : 'Secondary',
            requiresQuantity: false,
            hasPreview: true,
            cost: `Còn ${compat.freeSockets} lỗ`,
          });
        }
      }
      const group = inventoryGroup(item);
      const effect = slot ? slot.effect : effectLabel(item.effect);
      const details = [
        { label: 'Loại', value: `${CATEGORY_VI[item.category] || 'Vật phẩm'} · ${RARITY_VI[item.rarity] || ''}` },
        { label: 'Công hiệu', value: effect },
        ...itemSideRows(item),
        { label: 'Giá thu mua tại thành', value: `${pricing.sellPrice} linh thạch/đv` },
        { label: 'Mô tả', value: item.descVi || '—' },
      ];
      if (isCurioItem(item.id)) {
        const curioView = getCurioFacadeView(state, item.id);
        commands.push(
          { id: `curio:reveal:${item.id}`, label: 'Khai mở', kind: commands.length === 0 ? 'Primary' : 'Secondary', requiresQuantity: false, hasPreview: true, cost: curioView.revealed ? 'Đã biết loại' : 'Thẩm định / Linh khí' },
          { id: `curio:auction:${item.id}`, label: 'Đấu giá kín', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Nguyên trạng' },
        );
        details.push({ label: 'Bí mật vật lạ', value: curioView.revealed && curioView.revealedTitleVi ? `Đã khai mở: ${curioView.revealedTitleVi}` : curioView.revealHintVi });
      } else {
        const appView = getItemAppraisalView(state, item.id);
        if (appView && !appView.appraised) {
          commands.push(
            { id: `item_appraise:self:${item.id}`, label: 'Tự giám định', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `Cấp ${appView.appraisesRequiredLv} / ${appView.qiCost} linh khí` },
            { id: `item_appraise:npc:${item.id}`, label: 'Thuê giám định', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${appView.npcFee} linh thạch` },
          );
          details.push({ label: 'Giám định', value: appView.hintVi });
        }
        if (appView && appView.appraised) {
          details.push({ label: 'Giám định', value: `${appView.titleVi} · ${appView.effectVi} (${appView.valueModPct >= 0 ? '+' : ''}${appView.valueModPct}% giá)` });
        }
      }
      return {
        key: `item:${item.id}`,
        qty,
        glyph: item.category,
        icon: item.code,
        cells: [item.nameVi, `×${qty}`, CATEGORY_VI[item.category] || 'Vật phẩm', effect],
        commands,
        title: item.nameVi,
        subtitle: `${CATEGORY_VI[item.category] || 'Vật phẩm'} · ${RARITY_VI[item.rarity] || ''}`.trim(),
        details,
        iconHint: item.category,
        rarityHint: item.rarity,
        isMuted: false,
        tags: [group],
        order: item.effect ? 0 : slot ? 1 : 2,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.order - b.order || String(a.title).localeCompare(String(b.title), 'vi'));

  bagRows.push(...recipeScrollBagRows(state).map((row) => ({
    ...row,
    commands: row.isMuted ? [] : [{ id: `workshop:study:${Number(row.key.split(':')[1]) - 1000}`, label: 'Lĩnh ngộ', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '1 đồ phổ · 1 ngày' }],
  })));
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
    equipment: {
      ...equipment,
      combatAffixSummary: buildCombatAffixSummary(state),
      slots: (equipment.slots || []).map((slot) => {
        if (!slot.equipped) return slot;
        const raw = getSlotProvenance(state, slot.key);
        if (!raw) return slot;
        const provenance = {
          lotCode: raw.lotCode, creatorName: raw.creatorName, masterSeal: raw.masterSeal,
          masterSealLabel: raw.masterSealLabel, qualityNameVi: raw.qualityNameVi,
          flameNameVi: raw.flameNameVi, customName: raw.customName, fameScore: raw.fameScore,
          killCount: raw.killCount, battleCount: raw.battleCount, legendTierName: raw.legendTierName,
          forgedCityName: raw.forgedCityName, history: Array.isArray(raw.history) ? raw.history.slice(-5) : [],
        };
        return { ...slot, provenance, provenanceBrief: formatProvenanceBrief(state, slot.key) };
      }),
      natal: buildNatalView(state), methods: buildMethodSlots(state),
    },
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
      { key: 'scroll', label: 'Đồ phổ', count: countOf('recipe_scroll') },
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

export function renderJournalHub(state) {
  const hub = renderCityHubScreen(state);
  const rep = renderReputationScreen(state);
  const sim = ensureWorldSimState(state);
  const virtue = Number(sim.karma?.virtue ?? 0);
  const sin = Number(sim.karma?.sin ?? 0);
  const seeds = Array.isArray(sim.karma?.seeds) ? sim.karma.seeds : [];

  const karmaRows = seeds.slice(-6).reverse().map((seed) => ({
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
  }));
  const today = hub.sections.find((sec) => sec.viewMode === 'StatusIcons');
  today.rows.push({
    cells: ['Nghiệp lực', virtue === sin ? 'Cân bằng' : virtue > sin ? 'Thiện căn đang dày' : 'Ác nghiệp đang nặng'],
    commands: [],
    title: 'Nghiệp lực',
    iconHint: 'karma',
    badge: String(virtue - sin),
    isWarning: sin > virtue,
    details: [
      { label: 'Thiện', value: String(virtue) },
      { label: 'Ác', value: String(sin) },
      { label: 'Đang ấp ủ', value: seeds.length > 0 ? `${seeds.length} nhân chưa kết quả` : 'Không có' },
    ],
  });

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
        { cells: ['3. Kết giao / Trừ yêu', 'Đàm đạo với danh sĩ hoặc thử sức Yêu Đài', socialOrArenaDone ? 'Hoàn tất' : 'Chưa làm'], commands: canClaimStarter ? [{ id: 'claim_starter_reward', label: 'Nhận thưởng tân thủ', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '+150 linh thạch · +1 đan · +15 danh' }] : [], title: 'Kết giao / Trừ yêu', details: [], isMuted: socialOrArenaDone && !canClaimStarter },
      ],
      viewMode: 'QuestScroll',
    }]
    : [];

  return {
    screenId: 'self.journal',
    title: 'Nhật Trình & Nghiệp Lực',
    statusLine: hub.statusLine,
    recommendation: '',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: [], // season, vital energy, and karma are icons in the strip
    alerts: [...hub.alerts, ...rep.alerts].filter((alert) => alert.level !== 'Info'),
    commands: [
      { id: 'reincarnate:preview_life', label: 'Phù Sinh Lục', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: 'Một đời' },
    ],
    sections: [
      { ...today, heading: 'Hôm nay' },
      ...starterSection,
      renderLeisureJournalSection(state),
      {
        heading: 'Nhân quả đang ấp ủ',
        columns: ['Loại', 'Duyên do', 'Kỳ hạn', 'Biến động'],
        rows: karmaRows,
        isHiddenWhenEmpty: true,
        viewMode: 'QuestScroll',
      },
      { heading: 'Đạo đồ', columns: ['Đạo đồ', 'Mục tiêu'], rows: ambitionRows(state), viewMode: 'QuestScroll' },
      ...rep.sections,
      renderEasterEggsSection(state),
    ],
  };
}
