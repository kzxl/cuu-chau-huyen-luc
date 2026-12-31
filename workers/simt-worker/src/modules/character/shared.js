/** Shared character DTO builders, stat mutators, money/vital helpers, and hero lookup utilities. */
import { formatInt } from '@kzxl/zerojs/text';
import { createRng } from '../../core/rng.js';
import { LEGACY_ELEMENT_MAP, VALID_ELEMENT_CODES, elementLabel as coreElementLabel, normalizeElement } from '../../core/elements.js';
import { formatDateShort, fromDayIndex, getSeason, getSolarTerm } from '../../core/clock.js';
import { buildFinancialReport, chargeLiquid, payLiquid, recentEntries } from '../../core/ledger.js';
import { SimError, ensureCultivationState, ensureGuildAndFavorState, ensureWorldSimState, syncSubStage } from '../../core/state.js';
import { CULTIVATION_TIERS, FACTIONS, findCity, findFaction, getCelestialPhenomenon } from '../../core/world-data.js';
import { CATEGORY_VI, findItem } from '../economy-data.js';
import { getGuildRank } from '../guilds.js';
import { getNpcDynamicState, recordKarmaAction } from '../world-sim.js';
import {
  ARENA_CHALLENGES,
  COURT_OFFICES,
  DAO_PATHS,
  DESTINY_PERKS,
  HERO_NPCS,
  REPUTATION_TIERS,
  SUB_STAGE_NAMES,
  findDaoPath,
  findHero,
  getReputationTitle,
  getSpiritRootTier,
} from '../character-data.js';
import { chatWithLocal, playerPortrait, portraitForHero, previewLocalChat } from '../local-npcs.js';
import { buildNpcChatDialogue, saveNpcChatLog } from '../npc-dialogue.js';
import { applySupportSkillEffect, autoEquipIfSlotFree, buildCombatClash, recordSkillUse, selectCombatSkill } from '../combat-skills.js';
import { constitutionEffects, constitutionExpMult, ensurePlayerConstitution, scaleFatigueGain } from '../constitutions.js';
import { ensureEquipment, isEquipped } from '../equipment.js';
import { computeSocketBonuses } from '../talisman-socketing.js';
import { treasureStat } from '../treasures.js';
import { ensureSocialDynamicsState, propagateFavorRipple, redeemExtendedFavor, swornBondWithNpc } from '../social-dynamics.js';


export const ATTRIBUTE_KEYS = ['war', 'ldr', 'int', 'pol', 'com', 'wil', 'con', 'lck'];
export const TRAIN_FEE = 80;
export const GIFT_FEE = 50;
export const RARITIES = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary']);
/** Vietnamese labels keyed by canonical English codes, legacy Vietnamese codes, and sect banner colours. */
export const ELEMENT_LABELS = {
  ...Object.fromEntries(VALID_ELEMENT_CODES.map((code) => [code, coreElementLabel(code)])),
  ...Object.fromEntries(Object.entries(LEGACY_ELEMENT_MAP).map(([legacy, code]) => [legacy, coreElementLabel(code)])),
  // World data tags sects by banner colour.
  gold: 'Kim',
  jade: 'Mộc',
  azure: 'Thủy',
  crimson: 'Hỏa',
  violet: 'Thổ',
};

export const WORLD_BEATS = [
  {
    code: 'qi_flux',
    title: 'Linh khí biến động',
    tell: (city, sky) => `Linh khí quanh ${city} dâng lên dưới ${sky}. Kinh mạch kẻ tu hành như có gió xuân lùa qua.`,
  },
  {
    code: 'secret_realm',
    title: 'Bí cảnh hiện thế',
    tell: (city, sky) => `Phía ngoại ô ${city}, màn sương rách một đường khi ${sky} còn treo. Bí cảnh thấp thoáng rồi khép.`,
  },
  {
    code: 'demon_border',
    title: 'Ma thú xâm biên',
    tell: (city, sky) => `Ma thú vượt biên áp sát ${city}. Dưới ${sky}, dân thành đốt phù và gọi người trừ yêu.`,
  },
];

export function screenDto({ screenId, title, statusLine, statusTip = [], recommendation = '', adviceNotes = [], metrics = [], alerts = [], commands = [], sections = [] }) {
  return {
    screenId,
    title,
    statusLine,
    statusTip,
    recommendation,
    adviceNotes,
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics,
    alerts,
    commands,
    sections,
  };
}

export function metric(label, value, hint = '', tone = 'Neutral') {
  return { label, value: String(value), hint, tone };
}

export function command(id, label, kind = 'Secondary', cost = null, requiresQuantity = false) {
  return { id, label, kind, requiresQuantity, hasPreview: true, cost };
}

export function detail(label, value) {
  return { label, value: String(value) };
}

export function row(cells, commands = [], extra = {}) {
  const rarity = RARITIES.has(extra.rarityHint) ? extra.rarityHint : null;
  return {
    cells: cells.map((cell) => String(cell ?? '')),
    commands,
    title: extra.title ?? String(cells[0] ?? ''),
    details: extra.details ?? [],
    iconHint: extra.iconHint ?? null,
    rarityHint: rarity,
    isMuted: extra.isMuted ?? false,
    ...(extra.art ? { art: extra.art } : {}),
  };
}

export function section(heading, columns, rows, viewMode = 'DefaultTable') {
  return { heading, columns, rows, viewMode };
}

/** Player-facing spirit stone amount, e.g. `1.200 linh thạch`. */
export function formatSpiritStones(amount) {
  const value = Math.trunc(Number(amount) || 0);
  return `${formatInt(value)} linh thạch`;
}

export function ensureCharacter(state) {
  state.player ??= {};
  state.player.attributes ??= { war: 1, ldr: 1, int: 1, pol: 1, com: 1, wil: 1, con: 1, lck: 1 };
  state.player.destinyPerks ??= [];
  ensureCultivationState(state);
  ensurePlayerConstitution(state);
  state.social ??= { affinity: {}, retainers: [], learnedSkills: [] };
  state.social.affinity ??= {};
  state.social.retainers ??= [];
  state.social.learnedSkills ??= [];
  state.court ??= { sectId: 1, officeRank: 0, merit: 0, lastStipendMonthKey: '', founded: null };
  if (state.court.founded === undefined) state.court.founded = null;
  state.arena ??= { clearedIds: [], wins: 0, lastChallengeDay: -999 };
  state.chronicle ??= [];
  state.clock ??= { year: 1, month: 1, day: 1, dayIndex: 0, turn: 1 };
}

export function syncReputation(state) {
  const title = getReputationTitle(state.player.fame ?? 0);
  state.player.reputationTier = title.tier;
  return title;
}

export function currentTier(state) {
  const tierIndex = state.cultivation?.realmTier ?? 0;
  return CULTIVATION_TIERS.find((tier) => tier.tier === tierIndex) ?? CULTIVATION_TIERS[tierIndex] ?? CULTIVATION_TIERS[0] ?? { nameVi: 'Phàm Nhân', expMax: 100, maxQi: 30 };
}

export function addAttributes(state, bonus) {
  const attributes = state.player.attributes;
  for (const key of ATTRIBUTE_KEYS) {
    const gain = Number(bonus?.[key] ?? 0);
    if (!gain) continue;
    const next = Number(attributes[key] ?? 0) + gain;
    attributes[key] = Math.max(1, Math.min(150, next));
  }
}

export function addFame(state, delta) {
  state.player.fame = Math.max(0, Math.trunc((state.player.fame ?? 0) + delta));
  return syncReputation(state);
}

export function addProgress(state, exp, qi) {
  const cultivation = ensureCultivationState(state);
  cultivation.cultivationExp = Math.max(0, Math.min(2500, Math.trunc((cultivation.cultivationExp ?? 0) + exp)));
  const cap = (currentTier(state).maxQi ?? 30) + Math.max(0, Math.trunc(cultivation.maxQiBonus || 0));
  cultivation.spiritQi = Math.max(0, Math.min(cap, Math.trunc((cultivation.spiritQi ?? 0) + qi)));
  syncSubStage(state, CULTIVATION_TIERS);
}

export function addFatigue(state, amount) {
  let scaled = scaleFatigueGain(state, amount);
  if (scaled > 0) {
    const red = Math.min(60, computeSocketBonuses(state).fatigueReductionPct + treasureStat(state, 'fatigueCutPct'));
    if (red > 0) scaled = Math.max(1, Math.round(scaled * (1 - red / 100)));
  }
  state.player.fatigue = Math.max(0, Math.min(100, Math.trunc((state.player.fatigue ?? 0) + scaled)));
}

export function addStress(state, amount) {
  state.player.stress = Math.max(0, Math.min(100, Math.trunc((state.player.stress ?? 0) + amount)));
}

export function spendStamina(state, amount) {
  state.player.stamina = Math.max(0, Math.trunc((state.player.stamina ?? 0) - amount));
}

export function spendSpiritStones(state, amount, journalCode, description) {
  try {
    chargeLiquid(state, amount, journalCode, description, 'character');
  } catch (error) {
    if (error instanceof SimError) throw error;
    if (error && typeof error.code === 'string') throw new SimError(error.code, error.message);
    throw error;
  }
}

export function earnSpiritStones(state, amount, journalCode, description) {
  if (amount <= 0) return;
  payLiquid(state, amount, journalCode, description, 'character');
}

// Backward-compatible names for existing callers.
export { formatSpiritStones as linhThach, spendSpiritStones as spendLinhThach, earnSpiritStones as earnLinhThach };

export function pushChronicle(state, entry) {
  if (!Array.isArray(state.chronicle)) state.chronicle = [];
  if (entry.id && state.chronicle.some((item) => item && item.id === entry.id)) return;
  state.chronicle.push(entry);
  if (state.chronicle.length > 160) state.chronicle.splice(0, state.chronicle.length - 160);
}

export function chronicleNow(state, id, title, narrative) {
  const date = state.clock;
  const city = findCity(state.player.currentCityId);
  pushChronicle(state, {
    id,
    dayIndex: date.dayIndex ?? 0,
    dateShort: formatDateShort(date),
    title,
    narrative,
    cityId: state.player.currentCityId,
    nameVi: city?.nameVi ?? '',
  });
}

export function affinityOf(state, heroId) {
  const bag = state.social.affinity ?? {};
  const value = bag[heroId] ?? bag[String(heroId)] ?? 0;
  return Math.max(0, Math.min(100, Math.trunc(Number(value) || 0)));
}

export function setAffinity(state, heroId, value) {
  state.social.affinity[String(heroId)] = Math.max(0, Math.min(100, Math.trunc(value)));
  return state.social.affinity[String(heroId)];
}

export function isRetained(state, heroId) {
  return state.social.retainers.some((retainer) => String(retainer.npcId) === String(heroId) || retainer.code === heroId);
}

export function knowsSkill(state, skillCode) {
  return state.social.learnedSkills.some((skill) => (skill?.code ?? skill) === skillCode);
}

export function normalizeQty(quantity) {
  if (quantity == null) return 1;
  const count = Math.trunc(Number(quantity));
  if (!Number.isFinite(count) || count < 1 || count > 20) {
    throw new SimError('command.invalid', 'Số lượng phải từ 1 đến 20.');
  }
  return count;
}

export function splitCommand(commandId) {
  const raw = String(commandId ?? '').trim();
  const index = raw.indexOf(':');
  if (index < 0) return { name: raw, arg: '' };
  return { name: raw.slice(0, index), arg: raw.slice(index + 1).trim() };
}

export function requireHero(npcId) {
  const hero = findHero(npcId);
  if (!hero) throw new SimError('hero.not_found', 'Không tìm thấy danh sĩ này trong thiên hạ.');
  return hero;
}

export function heroRarity(hero) {
  if (hero.recruitFee >= 1500) return 'legendary';
  if (hero.recruitFee >= 1100) return 'epic';
  if (hero.recruitFee >= 800) return 'rare';
  return 'uncommon';
}

export function elementLabel(element) {
  return ELEMENT_LABELS[element] ?? ELEMENT_LABELS[normalizeElement(element)] ?? element ?? '';
}

export function effectiveRecruitFee(state, hero) {
  const aff = affinityOf(state, hero.id);
  if (aff < 20) return Math.round(hero.recruitFee * 1.3);
  if (aff >= 50) return Math.round(hero.recruitFee * 0.9);
  return hero.recruitFee;
}

export function heroCommands(state, hero) {
  const fee = effectiveRecruitFee(state, hero);
  const commands = [
    command(`chat:${hero.id}`, 'Đàm đạo', 'Secondary', '1 lần/ngày'),
    command(`gift:${hero.id}`, 'Tặng lễ', 'Secondary', formatSpiritStones(GIFT_FEE)),
  ];
  if (!isRetained(state, hero.id)) {
    commands.push(command(`recruit:${hero.id}`, 'Chiêu mộ', 'Primary', formatSpiritStones(fee)));
  }
  if (!knowsSkill(state, hero.skillCode)) {
    commands.push(command(`learn:${hero.id}`, 'Thỉnh giáo', 'Primary', 'giao tình 40'));
  }
  return commands;
}

export function heroDetails(state, hero) {
  const faction = findFaction(hero.factionId);
  const city = findCity(hero.cityId);
  const stats = hero.stats;
  return [
    detail('Biệt hiệu', hero.aliasVi),
    detail('Danh hiệu', hero.titleVi),
    detail('Cảnh giới', hero.realmNameVi),
    detail('Tông', faction?.nameVi ?? 'Tán tu'),
    detail('Ngụ', city?.nameVi ?? 'Vô định'),
    detail('Ngũ hành', elementLabel(hero.element)),
    detail('Tuyệt kỹ', `${hero.skillNameVi} — ${hero.skillDescVi}`),
    detail('Chiến / Thống / Trí / Chính / Mị', `${stats.war} / ${stats.ldr} / ${stats.int} / ${stats.pol} / ${stats.com}`),
    detail('Giao tình', `${affinityOf(state, hero.id)}/100`),
    detail('Chiêu mộ', formatSpiritStones(effectiveRecruitFee(state, hero))),
    detail('Tiểu sử', hero.bioVi),
  ];
}


export function findPerk(code) {
  return DESTINY_PERKS.find((perk) => perk.code === String(code ?? '').trim()) ?? null;
}

export const PLAYER_SECT_ID = 0;

export function foundedSectOf(state) {
  const founded = state?.court?.founded;
  if (!founded || typeof founded !== 'object') return null;
  const nameVi = String(founded.nameVi ?? '').trim();
  return nameVi ? founded : null;
}

/** Player affiliation: a sect they founded, otherwise the great sect in `court.sectId`. */
export function resolvePlayerSect(state) {
  const founded = foundedSectOf(state);
  if (founded) {
    const city = findCity(founded.cityId);
    return {
      id: PLAYER_SECT_ID,
      code: 'player_sect',
      nameVi: founded.nameVi,
      color: '#8e6720',
      element: founded.element || 'hư',
      descVi: founded.descVi || `Sơn môn do ngươi khai lập${city ? ` tại ${city.nameVi}` : ''}.`,
    };
  }
  return findFaction(state?.court?.sectId);
}

export function founderStipend(state) {
  const retainers = Array.isArray(state?.social?.retainers) ? state.social.retainers.length : 0;
  const disciples = Array.isArray(state?.court?.founded?.disciples) ? state.court.founded.disciples.length : 0;
  return 80 + Math.max(0, retainers + disciples) * 40;
}

export function findOffice(rank) {
  return COURT_OFFICES.find((office) => office.rank === rank) ?? null;
}

export function officeOf(state) {
  return findOffice(state.court.officeRank ?? 0) ?? COURT_OFFICES[0];
}

export function assertCanExert(state) {
  if ((state.player.fatigue ?? 0) >= 92) {
    throw new SimError('character.exhausted', 'Khí huyết đã kiệt. Hãy nghỉ một ngày trước khi ra tay.');
  }
}

export function bagRows(state) {
  const pile = state.bag?.[state.player.currentCityId] ?? {};
  const rows = [];
  for (const [itemId, quantity] of Object.entries(pile)) {
    const count = Math.trunc(Number(quantity) || 0);
    if (count <= 0) continue;
    const item = findItem(Number(itemId));
    const name = item?.nameVi ?? `Vật phẩm ${itemId}`;
    const categoryVi = CATEGORY_VI[item?.category] ?? 'Tạp vật';
    rows.push(row([name, String(count), categoryVi], [], {
      title: name,
      rarityHint: item?.rarity ?? null,
      iconHint: categoryVi,
      details: [detail('Mô tả', item?.descVi ?? 'Vật trong túi, chưa có chú giải.'), detail('Số lượng', count)],
    }));
  }
  return rows;
}

export function chronicleText(entry) {
  if (typeof entry === 'string') return { date: '', title: entry, narrative: entry };
  return {
    date: entry?.dateShort ?? '',
    title: entry?.title ?? entry?.message ?? 'Biến cố',
    narrative: entry?.narrative ?? entry?.body ?? entry?.description ?? '',
  };
}

