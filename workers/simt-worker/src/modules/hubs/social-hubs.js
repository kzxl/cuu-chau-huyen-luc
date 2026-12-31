/** Social-pillar hub screens: Anh Hùng (heroes) and Thư Tín (letters/retainers/skills). */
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
import { allLocalNpcs, walksWithPlayer, localCityOf, localNpcsForCity, playerPortrait, portraitForHero } from '../local-npcs.js';
import { shownNpcName } from '../npc-names.js';
import { companionFact, inviteCommand } from '../party.js';
import { sparCommand, sparFact } from '../sparring.js';
import { jobPartsOf } from '../town-jobs.js';
import { executeNpcChatCommand, previewNpcChatCommand } from '../npc-dialogue.js';
import {
  executeSkillEquipCommand,
  getComprehendableBasicSkills,
  getEquippedSkillDetails,
  getLearnedUnequippedDetails,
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
import { canSeeThrough, npcConstitutionHelp } from '../appraisal.js';
import { hasTitle } from '../resistances-titles.js';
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

import { REALM_TIER_NAMES, cityBagQty, verbOf } from './shared.js';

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

/** `personId` adds one more city resident to the list, however far away and unknown. */
export function renderHeroesHub(state, { personId = null } = {}) {
  const sim = ensureWorldSimState(state);
  ensureGuildAndFavorState(state);
  const hereId = state.player?.currentCityId ?? 1;
  const affinityMap = state.social?.affinity ?? {};
  const favorMap = state.social?.favors ?? {};
  const retainers = new Set((state.social?.retainers ?? []).map((r) => Number(r.npcId)));
  const learned = new Set((state.social?.learnedSkills ?? []).map((s) => s.code));
  const lastChatDay = state.social?.lastChatDay ?? {};

  const isFree = hasTitle(state, 'dao_insight_sage');
  /** Constitution facts of one person, with the "?" panel on the main row. */
  const constitutionDetails = (npcId, code, isKnown, isHere) => {
    const isVisible = isKnown || canSeeThrough(state, code);
    return [
      { label: 'Thể chất', value: npcConstitutionLabel(code, isVisible), help: npcConstitutionHelp(state, { npcId, code, isKnown, isHere, isFree }) },
      ...npcConstitutionDetails(code, isVisible).map((d) => ({ ...d, isMore: true })),
    ];
  };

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
    const bond = evaluateNpcBond(state, hero.id, { grudge: dyn?.grudge || 0, isSpouse, isRetainer });
    const respect = bond.respect;
    const isSworn = bond.isSworn;
    const isBloodFeud = bond.isBloodFeud;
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
    if (isNemesis) commands.unshift({ id: `appease_nemesis:${hero.id}`, label: 'Hòa Giải', kind: 'Secondary', requiresQuantity: false, hasPreview: false, cost: isBloodFeud ? '500 linh thạch, oán hận -40' : '250 linh thạch, oán hận -40' });
    if (!isSworn && aff >= 85 && respect >= 75 && (dyn?.grudge || 0) < 20) {
      commands.push({ id: `sworn_bond:${hero.id}`, label: 'Kết Bái Đạo Minh', kind: 'Primary', group: favorGroup, requiresQuantity: false, hasPreview: true, cost: '+20 danh · hộ đạo' });
    }
    if (favor >= 20) commands.push({ id: `call_favor:${hero.id}:gather`, label: 'Nhờ gom nguyên liệu', kind: 'Primary', group: askGroup, requiresQuantity: false, hasPreview: true, cost: '20 ân' });
    if (favor >= 20) commands.push({ id: `call_favor:${hero.id}:vouch`, label: 'Xin bảo lãnh 10 ngày', kind: 'Primary', group: askGroup, requiresQuantity: false, hasPreview: true, cost: '20 ân' });
    if (favor >= 25) commands.push({ id: `call_favor:${hero.id}:escort`, label: 'Nhờ hộ pháp', kind: 'Primary', group: askGroup, requiresQuantity: false, hasPreview: true, cost: '25 ân' });
    if (favor >= 25 && (sim.nemesisIds || []).some((nid) => Number(nid) !== hero.id)) {
      commands.push({ id: `call_favor:${hero.id}:mediate`, label: 'Nhờ hòa giải tử địch', kind: 'Primary', group: askGroup, requiresQuantity: false, hasPreview: true, cost: '25 ân' });
    }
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
    const invitation = isHere ? inviteCommand(state, hero.id) : null;
    if (invitation) commands.push(invitation);
    const bout = isHere ? sparCommand(state, hero.id) : null;
    if (bout) commands.push(bout);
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
      subtitle: hero.aliasVi,
      place: isHere ? 'Ở ngay đây' : locName,
      isHere,
      portrait: portraitForHero(hero),
      chip: relation.chip,
      flag: escortPending ? { text: 'Cần hộ pháp', tone: 'warn' } : null,
      groupKeys: { relation: relation.key, faction: `faction:${hero.factionId}` },
      progress: friendship,
      details: [
        { label: 'Biệt hiệu', value: hero.aliasVi },
        { label: 'Danh hiệu', value: hero.titleVi },
        { label: 'Đang ở', value: isHere ? `${locName} · cùng thành với bạn` : locName },
        { label: 'Thế lực', value: faction?.nameVi ?? '—' },
        { label: 'Tính cách', value: persona.labelVi, help: { lines: [persona.voiceVi], command: null } },
        ...constitutionDetails(hero.id, constitutionForHero(hero).code, aff > 0 || favor > 0 || isRetainer, isHere),
        ...(isHere ? [companionFact(state, hero.id), sparFact(state, hero.id)] : []),
        { label: 'Cảnh giới', value: `${liveRealm} (Hội bậc ${dyn?.guildRank || 1})`, isMore: true },
        { label: 'Đang làm', value: goalNote || '—', isMore: true },
        { label: 'Quan hệ', value: `${bond.labelVi} · Kính trọng ${respect}/100 · Đồng hữu: ${allyNames} · Đối thủ: ${rivalNames}`, isMore: true },
        { label: 'Trí nhớ gần nhất', value: latestMemory, isMore: true },
        { label: 'Oán hận', value: `${dyn?.grudge || 0}/100 (≥50 tử địch · ≥80 huyết thù)`, isMore: true },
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
      person.id === personId
      || walksWithPlayer(state, person.id)
      || Number(affinityMap[person.id] ?? affinityMap[String(person.id)] ?? 0) > 0
      || Number(favorMap[person.id] ?? favorMap[String(person.id)] ?? 0) > 0
    )),
  ];
  for (const person of localPool) {
    const locName = findCity(localCityOf(state, person))?.nameVi ?? '—';
    const aff = Number(affinityMap[person.id] ?? affinityMap[String(person.id)] ?? 0);
    const favor = Number(favorMap[person.id] ?? favorMap[String(person.id)] ?? 0);
    const isHere = localCityOf(state, person) === hereId;
    const tags = [];
    if (isHere) { tags.push('here'); hereCount += 1; }
    if (aff > 0 || favor > 0) { tags.push('known'); knownCount += 1; }
    const hasChatted = lastChatDay[person.id] === (state.clock?.dayIndex ?? 0) || lastChatDay[String(person.id)] === (state.clock?.dayIndex ?? 0);
    const friendship = friendshipProgress(aff, true);
    const relation = relationOf({ isSpouse: false, isRetainer: false, isNemesis: false, affinity: aff, favor });
    const faction = findFaction(person.factionId);
    const job = isHere ? jobPartsOf(state, person.id) : null;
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
        ? [{ id: `local_chat:${person.id}`, label: 'Đàm đạo', kind: 'Primary', isMain: true, requiresQuantity: false, hasPreview: true, cost: hasChatted ? 'mai gặp lại' : '1 lần/ngày' }, ...job.commands, inviteCommand(state, person.id), sparCommand(state, person.id)].filter(Boolean)
        : [],
      title: person.nameVi,
      subtitle: person.aliasVi || person.titleVi,
      place: isHere ? 'Ở ngay đây' : locName,
      isHere,
      portrait: person.portrait,
      chip: relation.chip,
      flag: null,
      groupKeys: { relation: relation.key, faction: `faction:${person.factionId}` },
      progress: friendship,
      details: [
        ...(person.aliasVi ? [{ label: 'Biệt hiệu', value: person.aliasVi }, { label: 'Chức vụ', value: person.titleVi }] : []),
        { label: 'Đang ở', value: isHere ? `${locName} · cùng thành với bạn` : locName },
        { label: 'Thế lực', value: faction?.nameVi ?? '—' },
        ...constitutionDetails(person.id, person.constitutionCode, aff > 0 || favor > 0, isHere),
        ...(isHere ? [...job.details, companionFact(state, person.id), sparFact(state, person.id)] : []),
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

/** The heroes screen cut down to one person, for the dialog that opens from the map. */
export function renderPersonScreen(state, personId) {
  const screen = renderHeroesHub(state, { personId });
  const [section] = screen.sections;
  const rows = section.rows.filter((row) => row.key === `local:${personId}` || row.key === `hero:${personId}`);
  if (rows.length === 0) throw new SimError('npc.gone', 'Người này đã rời đi.');
  return { ...screen, sections: [{ ...section, rows }] };
}

export function renderLettersHub(state) {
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
    const sender = shownNpcName(letter.senderNpcId, letter.senderNameVi) || 'Cố nhân';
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
  const craftRows = (state.player?.craftRenown?.requests ?? []).filter(r => r.status === 'pending').map(r => ({
    key: `craft-request:${r.id}`, cells: [r.npcNameVi, 'Khách cầu nghệ', r.discipline, 'Ủy thác mới'],
    title: `Ủy thác ${r.discipline}`, subtitle: `${r.npcNameVi} · ${r.patronTier}`,
    text: `${r.npcNameVi} tìm danh sư tại thành.`, tags: ['craft_request', 'letter'], rarityHint: 'rare',
    commands: [{ id: `craft_req:accept:${r.id}`, label: 'Nhận ủy thác', kind: 'Primary', isMain: true, hasPreview: true }, { id: `craft_req:decline:${r.id}`, label: 'Từ chối', hasPreview: true }],
  }));
  letterRows.push(...craftRows);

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
    ],
  };
}

/** Travel journal: every wonder is listed, so an unseen one works as a destination to aim for. */
