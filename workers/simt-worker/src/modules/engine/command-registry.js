/** Declarative command routing shared by preview and execution. */
import { SimError, ensureCultivationState } from '../../core/state.js';
import { CULTIVATION_TIERS } from '../../core/world-data.js';
import { computeCombatBreakdown } from '../character-power.js';
import { executeEspionageCommand, adjustNpcGrudge, recordKarmaAction } from '../world-sim.js';
import { executeAdventureCommand, previewAdventureCommand } from '../adventures.js';
import { executeAuctionCommand } from '../auction-nemesis.js';
import { executeAbodeEventCommand, previewAbodeEventCommand } from '../abode-events.js';
import { executePartyCommand, previewPartyCommand } from '../party.js';
import { executeJobCommand, previewJobCommand } from '../town-jobs.js';
import { executeNoticeCommand, previewNoticeCommand } from '../notices.js';
import { executeHuntCommand, previewHuntCommand } from '../hunts.js';
import { executeGateCommand } from '../gates.js';
import { executeNpcInteractionCommand, previewNpcInteractionCommand } from '../npc-interactions.js';
import { executeNpcChatCommand, previewNpcChatCommand } from '../npc-dialogue.js';
import { executeSkillEquipCommand, previewSkillEquipCommand } from '../combat-skills.js';
import { executeSupportSealCommand, previewSupportSealCommand } from '../skills/support-seals.js';
import { runWoodenDummySim } from '../skills/battle-sim.js';
import { executeWildCommand, previewWildCommand } from '../wilderness.js';
import { executeTacticsCommand, previewTacticsCommand } from '../tactics-avatar-queue.js';
import { appraisalProgress, executeAppraisalCommand, previewAppraisalCommand } from '../appraisal.js';
import { executeCurioCommand, previewCurioCommand, requireCurioOk } from '../curios.js';
import { executeItemAppraisalCommand, previewItemAppraisalCommand, requireItemAppraisalOk } from '../item-appraisal.js';
import { executeFormationCommand, previewFormationCommand, requireFormationOk } from '../formations.js';
import { executeProfessionEcoCommand, previewProfessionEcoCommand } from '../profession-economy.js';
import { executeCookingCommand, previewCookingCommand } from '../cooking.js';
import { executeLeisureCommand, previewLeisureCommand } from '../leisure.js';
import { executeWildMarkCommand, previewWildMarkCommand } from '../wild-harvest-marks.js';
import { executeIntelAuctionCommand, previewIntelAuctionCommand } from '../intel-auction.js';
import { confirmReincarnation, executeReincarnationCommand, previewReincarnationCommand } from '../reincarnation.js';
import { executeCraftRequestCommand, previewCraftRequestCommand } from '../craft-renown.js';
import { executeBeastCommand, previewBeastCommand } from '../spirit-beasts.js';
import { computeTitleBonuses, hasTitle, recordResistanceXp, recordTitleProgress } from '../resistances-titles.js';
import { executeSmuggleCommand, previewSmuggleCommand } from '../black-market-intel.js';
import { executePlaceCommand } from '../city-places.js';
import { executeHaggleCommand } from '../haggling.js';
import { computeSocketBonuses, executeSocketCommand, previewSocketCommand } from '../talisman-socketing.js';
import {
  ensureArtifactState,
  executeAbodeWardCommand,
  executeArtifactCommand,
  getActiveAbodeWard,
  previewAbodeWardCommand,
  previewArtifactCommand,
} from '../artifact-abode-wards.js';
import {
  executePuppetCommand,
  executeWoundCommand,
  inflictDaoWound,
  previewPuppetCommand,
  previewWoundCommand,
} from '../soul-puppets-wounds.js';
import { biomeOfCity } from '../bestiary-data.js';
import { WILD_FLAMES, computeFlameCombatBonus, executeFlameTribCommand, previewFlameTribCommand } from '../flame-tribulation.js';
import { appraiseRelic, executeCraftEvoCommand, previewCraftEvoCommand } from '../workshop-evolution.js';
import { computeHeavenlyBoardBonuses, executeBoardCommand, previewBoardCommand } from '../heavenly-board.js';
import { ensureAlchemyState, executeAlchemyCommand, getAlchemyRank, previewAlchemyCommand } from '../alchemy-furnace.js';
import { executeWorkshopCommand, previewWorkshopCommand } from '../crafting-workshop.js';
import { executeMethodCommand, previewMethodCommand } from '../cultivation-methods.js';
import { executeCompanionCommand, previewCompanionCommand } from '../hubs/social-hubs.js';
import { resolveQuestChainAtCity } from '../world/quest-chains.js';
import { buildBreakthroughRitualView, executeBreakthroughRitual } from '../world/breakthrough-ritual.js';
import { executeQiCircuitCommand, previewQiCircuitCommand } from '../qi-circuit.js';
import { executeRecipeScrollCommand, previewRecipeScrollCommand } from '../recipe-scrolls.js';
import { executeCampCommand, previewCampCommand } from '../world/camp.js';
import { executeDynamicNpcCommand, previewDynamicNpcCommand } from '../dynamic-npc-interactions.js';
import { executeMaritimeCommand, previewMaritimeCommand } from '../maritime-trade.js';
import { executeSectExpansionCommand, previewSectExpansionCommand } from '../sect-expansion.js';
import { executeAscensionCommand, previewAscensionCommand } from '../ascension-endgame.js';
import { previewWandererCommand, executeWandererCommand } from '../wanderers-easter.js';
import { previewFarmCommand, executeFarmCommand } from '../farm-systems.js';
import { previewPresetCommand, executePresetCommand } from '../build-presets.js';
import { previewTowerCommand, executeTowerCommand } from '../endless-tower.js';
import { previewHeartDemonCommand, executeHeartDemonCommand } from '../heart-demon.js';
import { previewStoryCommand, executeStoryCommand } from '../story-arcs.js';
import { previewVeinWarCommand, executeVeinWarCommand } from '../sect-vein-war.js';

/** Route order mirrors the engine's historical verb precedence; verbs are disjoint across routes. */
export const COMMAND_ROUTES = Object.freeze([
  { verbs: ['craft_req'], handler: 'craft_request' },
  { verbs: ['tactics'], handler: 'tactics' },
  { verbs: ['leisure'], handler: 'leisure' },
  { verbs: ['cook'], handler: 'cook' },
  { verbs: ['hunt'], handler: 'hunt' },
  { verbs: ['wanderer', 'homage_event'], handler: 'wanderer' },
  { verbs: ['farm'], match: (id) => /^farm:(?:juice|target|patrol)(?::|$)/.test(String(id ?? '')), handler: 'farm' },
  { verbs: ['post'], handler: 'post' },
  { verbs: ['job'], handler: 'job' },
  { verbs: ['party'], handler: 'party' },
  { verbs: ['appraise'], handler: 'appraise' },
  { verbs: ['wild_mark'], handler: 'wild_mark' },
  { verbs: ['intel_auc'], handler: 'intel_auc' },
  { verbs: ['reincarnate'], handler: 'reincarnate' },
  { verbs: ['gate'], handler: 'gate' },
  { verbs: ['wild'], handler: 'wild' },
  { verbs: ['beast'], handler: 'beast' },
  { verbs: ['equip_skill', 'unequip_skill', 'buy_skill', 'practice_skill', 'breakthrough_skill', 'evolve_skill', 'pin_skill', 'fuse_skill'], handler: 'skill' },
  { verbs: ['skill'], match: (id) => /^(?:skill:seal:|skill:tactics:|skill:dummy:run$)/.test(String(id ?? '')), handler: 'skill_seal' },
  { verbs: ['socket', 'unsocket'], handler: 'socket' },
  { verbs: ['artifact'], handler: 'artifact' },
  { verbs: ['abode_ward'], handler: 'abode_ward' },
  { verbs: ['puppet'], handler: 'puppet' },
  { verbs: ['wound'], handler: 'wound' },
  { verbs: ['board'], handler: 'board' },
  { verbs: ['alchemy'], handler: 'alchemy' },
  { verbs: ['workshop'], handler: 'workshop' },
  { verbs: ['method'], handler: 'method' },
  { verbs: ['flame_trib'], handler: 'flame_trib' },
  { verbs: ['craft_evo'], handler: 'craft_evo' },
  { verbs: ['smuggle', 'smuggle_bribe'], handler: 'smuggle' },
  { verbs: ['npc_chat'], handler: 'npc_chat' },
  { verbs: ['npc_prop', 'npc_coop', 'npc_rescue', 'npc_spar', 'npc_enc', 'npc_stall'], handler: 'npc_interaction' },
  { verbs: ['tribulation', 'delve', 'succession'], handler: 'adventure' },
  { verbs: ['auction', 'ambush', 'duel_nemesis', 'appease_nemesis'], handler: 'auction' },
  { verbs: ['abode', 'commission', 'tournament'], handler: 'abode_event' },
  { verbs: ['place'], handler: 'place' },
  { verbs: ['haggle'], handler: 'haggle' },
  { verbs: ['help_npc_bt', 'calamity'], handler: 'espionage' },
  { verbs: ['companion'], handler: 'companion' },
  { verbs: ['quest_chain'], handler: 'quest_chain' },
  { verbs: ['ritual_bt'], handler: 'ritual_bt' },
  { verbs: ['curio'], handler: 'curio' },
  { verbs: ['item_appraise'], handler: 'item_appraise' },
  { verbs: ['formation'], handler: 'formation' },
  { verbs: ['breed'], handler: 'breed' },
  { verbs: ['qi_circuit'], handler: 'qi_circuit' },
  { verbs: ['recipe_scroll'], handler: 'recipe_scroll' },
  { verbs: ['camp'], handler: 'camp' },
  { verbs: ['dyn_npc'], handler: 'dyn_npc' },
  { verbs: ['maritime'], handler: 'maritime' },
  { verbs: ['sect_exp'], handler: 'sect_exp' },
  { verbs: ['ascend'], handler: 'ascend' },
  { verbs: ['preset'], handler: 'preset' },
  { verbs: ['tower'], handler: 'tower' },
  { verbs: ['heart_demon'], handler: 'heart_demon' },
  { verbs: ['story'], handler: 'story' },
  { verbs: ['vein_war'], handler: 'vein_war' },
]);

function verbOf(commandId) {
  return String(commandId ?? '').split(':')[0];
}

export function resolveCommandRoute(routes, commandId) {
  const verb = verbOf(commandId);
  return routes.find((route) => route.match ? route.match(commandId) : route.verbs?.includes(verb)) ?? null;
}

export function createCommandRegistry(handlers = {}) {
  return COMMAND_ROUTES.map((route) => ({
    handler: route.handler,
    match: route.match ?? ((commandId) => route.verbs.includes(verbOf(commandId))),
    preview: handlers[route.handler]?.preview,
    execute: handlers[route.handler]?.execute,
  }));
}

export function dispatchRegisteredPreview(routes, commandId, context) {
  const route = resolveCommandRoute(routes, commandId);
  return route?.preview?.(commandId, context);
}

export function dispatchRegisteredExecute(routes, commandId, context) {
  const route = resolveCommandRoute(routes, commandId);
  return route?.execute?.(commandId, context);
}

// ---------------------------------------------------------------------------
// Engine handler table: `{ preview?(commandId, { state, quantity }), execute?(commandId, { state, quantity }) }`.
// Routes without `preview` fall through to the engine's screen-based preview.
// ---------------------------------------------------------------------------

export function isDomainError(error) {
  return error instanceof SimError || (error != null && typeof error.code === 'string');
}

/** Combat context the espionage handlers need for calamity and breakthrough-help fights. */
export function espionageCombatOptions(state) {
  return {
    combatPower: computeCombatBreakdown(state).total,
    flameBonusFn: (el) => (state.player?.flameTrib ? (computeFlameCombatBonus(state, el).combatBonus || 0) : 0),
  };
}

function smuggleOptions(state) {
  const abodeWard = getActiveAbodeWard(state);
  const boardBonuses = computeHeavenlyBoardBonuses(state);
  return {
    extraRiskReductionPct: (computeSocketBonuses(state).smuggleRiskReductionPct || 0)
      + (abodeWard.smuggleRiskReductionPct || 0)
      + (boardBonuses.smuggleRiskReductionPct || 0),
    extraProfitPct: boardBonuses.smuggleProfitPct || 0,
  };
}

/** Splits `reincarnate:rebirth:<codes>|name=<uri-encoded>` into the bare command and an optional new name. */
function splitReincarnationCommand(commandId) {
  const [base, ...extras] = String(commandId ?? '').split('|');
  const rawName = extras.find((part) => part.startsWith('name='))?.slice(5) ?? '';
  let newName = rawName;
  try { newName = decodeURIComponent(rawName); } catch { newName = rawName; }
  newName = newName.replace(/\s+/g, ' ').trim().slice(0, 40);
  return { base, newName: newName || null };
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

function executeBeast(state, commandId) {
  const tb = computeTitleBonuses(state);
  const res = executeBeastCommand(state, commandId, { unlockedTitles: tb.unlockedCodes, tameBonusPct: tb.tameBonusPct });
  if (!res?.ok) throw new SimError('beast.invalid', res?.messageVi || 'Lệnh linh thú không hợp lệ.');
  const action = String(commandId ?? '').split(':')[1];
  const notes = [];
  let unlocked = [];
  if ((action === 'tame' || action === 'tame_amber' || action === 'hatch') && res.beast) {
    unlocked = recordTitleProgress(state, 'beastsTamed', 1);
  } else if (action === 'evolve') {
    unlocked = recordTitleProgress(state, 'evolutionsDone', 1);
  } else if (action === 'feed' && res.resistanceHint) {
    const resXp = recordResistanceXp(state, res.resistanceHint, 6);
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

function executeFlameTrib(state, commandId) {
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

function executeCraftEvo(state, commandId) {
  const [, action, arg] = String(commandId ?? '').split(':');
  if (action !== 'appraise') return executeCraftEvoCommand(state, commandId);
  const res = appraiseRelic(state, arg, { hasAppraisalTitle: hasTitle(state, 'dao_insight_sage') });
  const stageVi = res.stage === 'understood' ? 'đã lĩnh hội, khai mở danh phổ' : 'đã khảo sát';
  return { ...res, message: `${previewCraftEvoCommand(state, commandId)} Di vật ${stageVi}.`, daysAdvanced: 0 };
}

/** Wraps a `{ ok, message }` module result so a refusal becomes a domain error. */
function requireOk(code, fallbackVi, pickMessage = (res) => res?.message) {
  return (res) => {
    if (!res?.ok) throw new SimError(code, pickMessage(res) || fallbackVi);
    return res;
  };
}

const okCraftRequest = requireOk('craft_request.invalid', 'Ủy thác không thành.');
const okIntelAuction = requireOk('intel_auc.invalid', 'Lệnh đấu giá tin tức không thành.');
const okReincarnation = requireOk('reincarnation.invalid', 'Lệnh luân hồi không thành.');
const okBreed = requireOk('breed.invalid', 'Lệnh linh thú không thành.');

export const ENGINE_COMMAND_HANDLERS = Object.freeze({
  preset: { preview: (id, { state }) => previewPresetCommand(state, id), execute: (id, { state }) => executePresetCommand(state, id) },
  tower: { preview: (id, { state }) => previewTowerCommand(state, id), execute: (id, { state }) => executeTowerCommand(state, id) },
  heart_demon: { preview: (id, { state }) => previewHeartDemonCommand(state, id), execute: (id, { state }) => executeHeartDemonCommand(state, id) },
  story: { preview: (id, { state }) => previewStoryCommand(state, id), execute: (id, { state }) => executeStoryCommand(state, id) },
  vein_war: { preview: (id, { state }) => previewVeinWarCommand(state, id), execute: (id, { state }) => executeVeinWarCommand(state, id) },
  wanderer: { preview: (id, { state }) => previewWandererCommand(state, id), execute: (id, { state }) => executeWandererCommand(state, id) },
  farm: { preview: (id, { state }) => previewFarmCommand(state, id), execute: (id, { state }) => executeFarmCommand(state, id) },
  craft_request: {
    preview: (id, { state }) => previewCraftRequestCommand(state, id),
    execute: (id, { state }) => okCraftRequest(executeCraftRequestCommand(state, id)),
  },
  tactics: {
    preview: (id, { state }) => previewTacticsCommand(state, id),
    execute: (id, { state }) => executeTacticsCommand(state, id),
  },
  leisure: {
    preview: (id, { state }) => previewLeisureCommand(state, id),
    execute: (id, { state }) => executeLeisureCommand(state, id),
  },
  cook: {
    preview: (id, { state, quantity }) => previewCookingCommand(state, id, quantity),
    execute: (id, { state, quantity }) => executeCookingCommand(state, id, quantity),
  },
  hunt: {
    preview: (id, { state }) => previewHuntCommand(state, id),
    execute: (id, { state }) => executeHuntCommand(state, id),
  },
  post: {
    preview: (id, { state }) => previewNoticeCommand(state, id),
    execute: (id, { state }) => executeNoticeCommand(state, id),
  },
  job: {
    preview: (id, { state }) => previewJobCommand(state, id),
    execute: (id, { state }) => executeJobCommand(state, id),
  },
  party: {
    preview: (id, { state }) => previewPartyCommand(state, id),
    execute: (id, { state }) => executePartyCommand(state, id),
  },
  appraise: {
    preview: (id, { state }) => previewAppraisalCommand(state, id, { isFree: hasTitle(state, 'dao_insight_sage') }),
    execute: (id, { state }) => executeAppraisalCommand(state, id, { isFree: hasTitle(state, 'dao_insight_sage') }),
  },
  wild_mark: {
    preview: (id, { state }) => previewWildMarkCommand(state, id)?.messageVi || 'Lệnh mật tọa.',
    execute: (id, { state }) => {
      const res = executeWildMarkCommand(state, id);
      if (!res?.ok) throw new SimError('wild_mark.invalid', res?.messageVi || res?.message || 'Lệnh mật tọa không thành.');
      if (res.doubleCrossed && res.buyerNpcId) {
        adjustNpcGrudge(state, res.buyerNpcId, 30, 'bán mật tọa rồi lén hái trước');
        recordKarmaAction(state, { sinDelta: 8, delayDays: 5, reasonVi: `Lật lọng mật tọa đã bán cho ${res.buyerNameVi}` });
      }
      return { ...res, message: res.message || res.messageVi || 'Hoàn tất mật tọa.', daysAdvanced: res.daysAdvanced ?? 0 };
    },
  },
  intel_auc: {
    preview: (id, { state }) => previewIntelAuctionCommand(state, id)?.message || 'Lệnh đấu giá tin tức.',
    execute: (id, { state }) => okIntelAuction(executeIntelAuctionCommand(state, id)),
  },
  reincarnate: {
    preview: (id, { state }) => previewReincarnationCommand(state, splitReincarnationCommand(id).base)?.message ?? 'Lệnh luân hồi.',
    execute: (id, { state }) => {
      const { base, newName } = splitReincarnationCommand(id);
      return okReincarnation(base.startsWith('reincarnate:rebirth')
        ? confirmReincarnation(state, { boonCodes: base.split(':').slice(2).join(':'), newName })
        : executeReincarnationCommand(state, base));
    },
  },
  gate: {
    preview: () => 'Tiến vào Liệt Phùng (3 tầng, trảm Yêu Vương lấy Yêu Hạch, có thể gặp Cảnh Trung Cảnh).',
    execute: (id, { state }) => executeGateCommand(state, id),
  },
  wild: {
    preview: (id, { state }) => previewWildCommand(state, id),
    execute: (id, { state }) => executeWildCommand(state, id),
  },
  beast: {
    preview: (id, { state }) => {
      const tb = computeTitleBonuses(state);
      const res = previewBeastCommand(state, id, { unlockedTitles: tb.unlockedCodes, tameBonusPct: tb.tameBonusPct });
      return res?.messageVi || (res?.ok ? 'Thực hiện lệnh linh thú.' : 'Lệnh linh thú chưa khả dụng.');
    },
    execute: (id, { state }) => executeBeast(state, id),
  },
  skill: {
    preview: (id, { state }) => previewSkillEquipCommand(state, id),
    execute: (id, { state }) => executeSkillEquipCommand(state, id),
  },
  skill_seal: {
    preview: (id, { state }) => {
      const s = String(id ?? '');
      if (s.startsWith('skill:tactics:')) {
        const stance = s.split(':')[2] || 'balanced';
        const labels = { balanced: 'Cân bằng', burst: 'Toàn lực', guard: 'Thủ chắc', focus_heal: 'Ưu tiên hồi' };
        return `Đổi chiến thuật thực chiến sang ${labels[stance] || stance}.`;
      }
      if (s === 'skill:dummy:run') return 'Chạy mô phỏng 10 hiệp trước Mộc Nhân Thí Kiếm (chỉ đọc, không tốn lượt).';
      return previewSupportSealCommand(state, id);
    },
    execute: (id, { state }) => {
      const s = String(id ?? '');
      if (s.startsWith('skill:tactics:')) {
        const parts = s.split(':');
        const stance = parts[2] || 'balanced';
        const allowed = new Set(['balanced', 'burst', 'guard', 'focus_heal']);
        const labels = { balanced: 'Cân bằng', burst: 'Toàn lực', guard: 'Thủ chắc', focus_heal: 'Ưu tiên hồi' };
        if (!allowed.has(stance)) return { message: 'Chiến thuật không hợp lệ.', daysAdvanced: 0 };
        const prev = state.player.tacticalPlan || { stance: 'balanced', holdDomain: false };
        const holdDomain = parts[3] === 'hold_domain' ? !prev.holdDomain : Boolean(prev.holdDomain);
        state.player.tacticalPlan = { stance, holdDomain };
        return { message: `Đã chuyển chiến thuật thực chiến: ${labels[stance]}${holdDomain ? ' · Giữ Đạo Vực' : ''}.`, daysAdvanced: 0 };
      }
      if (s === 'skill:dummy:run') {
        const equipped = (state.social?.equippedSkills || []).map((code) => ({ code, nameVi: code }));
        const report = runWoodenDummySim({
          turns: 10,
          targetPower: Math.max(20, Number(computeCombatBreakdown(state).total) || 40),
          equippedSkills: equipped,
          skillSeals: state.player?.skillSeals || {},
          sealProgress: state.player?.sealProgress || {},
          daoPath: state.cultivation?.daoPath || '',
          tacticalPlan: state.player?.tacticalPlan || null,
        });
        return { message: report.summaryVi, daysAdvanced: 0, dummyReport: report };
      }
      return executeSupportSealCommand(state, id);
    },
  },
  socket: {
    preview: (id, { state }) => previewSocketCommand(state, id),
    execute: (id, { state }) => executeSocketCommand(state, id),
  },
  artifact: {
    preview: (id, { state }) => previewArtifactCommand(state, id),
    execute: (id, { state }) => executeArtifactCommand(state, id),
  },
  abode_ward: {
    preview: (id, { state }) => previewAbodeWardCommand(state, id),
    execute: (id, { state }) => executeAbodeWardCommand(state, id),
  },
  puppet: {
    preview: (id, { state }) => previewPuppetCommand(state, id),
    execute: (id, { state }) => executePuppetCommand(state, id, {
      bonusChancePct: computeHeavenlyBoardBonuses(state).puppetExtractBonusPct || 0,
    }),
  },
  wound: {
    preview: (id, { state }) => previewWoundCommand(state, id),
    execute: (id, { state }) => executeWoundCommand(state, id),
  },
  board: {
    preview: (id, { state }) => previewBoardCommand(state, id),
    execute: (id, { state }) => executeBoardCommand(state, id),
  },
  alchemy: {
    preview: (id, { state }) => previewAlchemyCommand(state, id),
    execute: (id, { state }) => executeAlchemyCommand(state, id),
  },
  workshop: {
    preview: (id, { state }) => previewWorkshopCommand(state, id),
    execute: (id, { state }) => executeWorkshopCommand(state, id),
  },
  method: {
    preview: (id, { state }) => previewMethodCommand(state, id),
    execute: (id, { state }) => executeMethodCommand(state, id),
  },
  flame_trib: {
    preview: (id, { state }) => previewFlameTrib(state, id),
    execute: (id, { state }) => executeFlameTrib(state, id),
  },
  craft_evo: {
    preview: (id, { state }) => previewCraftEvo(state, id),
    execute: (id, { state }) => executeCraftEvo(state, id),
  },
  smuggle: {
    preview: (id, { state, quantity }) => previewSmuggleCommand(state, id, quantity, smuggleOptions(state)),
    execute: (id, { state, quantity }) => executeSmuggleCommand(state, id, quantity ?? 1, smuggleOptions(state)),
  },
  npc_chat: {
    preview: (id, { state }) => previewNpcChatCommand(state, id),
    execute: (id, { state }) => executeNpcChatCommand(state, id),
  },
  npc_interaction: {
    preview: (id, { state, quantity }) => previewNpcInteractionCommand(state, id, quantity),
    execute: (id, { state, quantity }) => executeNpcInteractionCommand(state, id, quantity ?? 1),
  },
  adventure: {
    preview: (id, { state }) => previewAdventureCommand(state, id),
    execute: (id, { state }) => executeAdventureCommand(state, id),
  },
  auction: {
    preview: () => 'Thực hiện sự kiện Đấu Giá / Phục Kích / Tử Địch.',
    execute: (id, { state }) => executeAuctionCommand(state, id),
  },
  abode_event: {
    preview: (id, { state }) => previewAbodeEventCommand(state, id),
    execute: (id, { state }) => executeAbodeEventCommand(state, id),
  },
  // place / haggle / espionage verbs have no verb-level preview; previews fall through to their screens.
  place: { execute: (id, { state }) => executePlaceCommand(state, id) },
  haggle: { execute: (id, { state }) => executeHaggleCommand(state, id) },
  espionage: {
    execute: (id, { state, quantity }) => executeEspionageCommand(state, id, quantity ?? 1, espionageCombatOptions(state)),
  },
  // companion:<set_primary|pin|dual_cultivate|give_elixir|memorial|send_token|remote_letter>:<npcId>[:<arg>]
  companion: {
    preview: (id, { state }) => previewCompanionCommand(state, id),
    execute: (id, { state }) => executeCompanionCommand(state, id),
  },
  // quest_chain:resolve:<cityId>[:<study|rush>]
  quest_chain: {
    preview: (id) => {
      const [, action, , choice = 'study'] = String(id).split(':');
      return action === 'resolve' ? `Khảo cứu manh mối cổ tích (${choice === 'rush' ? 'Tiến nhanh' : 'Khảo cứu kỹ'}).` : 'Xem manh mối cổ tích.';
    },
    execute: (id, { state }) => {
      const [, action, cityRaw, choiceRaw = 'study'] = String(id).split(':');
      if (action !== 'resolve') return { ok: false, message: 'Lệnh cổ tích không hợp lệ.' };
      const choice = choiceRaw === 'rush' ? 'rush' : 'study';
      const result = resolveQuestChainAtCity(state, Number(cityRaw), choice);
      if (!result.ok) return { ok: false, message: 'Không có manh mối cổ tích đang chờ tại thành này.' };
      return {
        ok: true,
        message: result.completed
          ? `Hoàn tất chuỗi cổ tích! (+${result.reward?.fame ?? 0} Danh, +${result.reward?.exp ?? 0} Tu Vi)`
          : `Đã giải mã hồi này! Manh mối kế tiếp mở tại thành mới.`,
        daysAdvanced: 0,
      };
    },
  },
  // ritual_bt:view[:<burnMode>:<desiredQuality>:<pillIdsCsv>]
  // ritual_bt:attempt:<burnMode>:<desiredQuality>:<pillIdsCsv>
  ritual_bt: {
    preview: (id) => {
      const [, action] = String(id).split(':');
      return action === 'attempt' ? 'Xung kích đột phá cảnh giới (tiêu hao đan phụ trợ / thọ nguyên đã chọn).' : 'Xem bảng tỉ lệ xung kích đột phá.';
    },
    execute: (id, { state }) => {
      const [, action, burnMode = 'none', desiredQuality = 'any', pillsCsv = ''] = String(id).split(':');
      const pillIds = pillsCsv ? pillsCsv.split(',').map((x) => Number(x.trim())).filter(Number.isFinite) : [];
      if (action === 'view') {
        const ritualView = buildBreakthroughRitualView(state, { pillIds, burnMode, desiredQuality });
        return { ok: true, message: ritualView.statusVi, ritualView, daysAdvanced: 0 };
      }
      if (action === 'attempt') {
        return executeBreakthroughRitual(state, { pillIds, burnMode, desiredQuality });
      }
      return { ok: false, message: 'Lệnh xung kích không hợp lệ.' };
    },
  },
  // curio:reveal:<itemId>[:<auto|appraise|qi>] | curio:auction:<itemId>
  curio: {
    preview: (id, { state }) => previewCurioCommand(state, id),
    execute: (id, { state }) => requireCurioOk(executeCurioCommand(state, id, { appraisalLevel: appraisalProgress(state).level })),
  },
  // item_appraise:<inspect|self|npc>:<itemId>
  item_appraise: {
    preview: (id, { state }) => previewItemAppraisalCommand(state, id),
    execute: (id, { state }) => requireItemAppraisalOk(executeItemAppraisalCommand(state, id, { appraisalLevel: appraisalProgress(state).level })),
  },
  // formation:craft:<code> | formation:deploy:<code> | formation:status
  formation: {
    preview: (id, { state }) => previewFormationCommand(state, id),
    execute: (id, { state }) => requireFormationOk(executeFormationCommand(state, id)),
  },
  breed: {
    preview: (id, { state }) => previewProfessionEcoCommand(state, id),
    execute: (id, { state }) => okBreed(executeProfessionEcoCommand(state, id)),
  },
  // qi_circuit:<place|remove|swap|keystone|origin|heal_scar>:...
  qi_circuit: {
    preview: (id, { state }) => previewQiCircuitCommand(state, id),
    execute: (id, { state }) => executeQiCircuitCommand(state, id),
  },
  recipe_scroll: {
    preview: (id, { state }) => previewRecipeScrollCommand(state, id),
    execute: (id, { state }) => executeRecipeScrollCommand(state, id),
  },
  camp: {
    preview: (id, { state }) => previewCampCommand(state, id),
    execute: (id, { state }) => executeCampCommand(state, id),
  },
  dyn_npc: {
    preview: (id, { state }) => previewDynamicNpcCommand(state, id),
    execute: (id, { state }) => executeDynamicNpcCommand(state, id),
  },
  maritime: {
    preview: (id, { state }) => previewMaritimeCommand(state, id),
    execute: (id, { state }) => executeMaritimeCommand(state, id),
  },
  sect_exp: {
    preview: (id, { state }) => previewSectExpansionCommand(state, id),
    execute: (id, { state }) => executeSectExpansionCommand(state, id),
  },
  ascend: {
    preview: (id, { state }) => previewAscensionCommand(state, id),
    execute: (id, { state }) => executeAscensionCommand(state, id),
  },
});

/** The engine's single verb route table, shared by `previewCommand` and command execution. */
export const ENGINE_COMMAND_REGISTRY = Object.freeze(createCommandRegistry(ENGINE_COMMAND_HANDLERS));
