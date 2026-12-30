import { formatInt } from '@kzxl/zerojs/text';
import { createRng } from '../core/rng.js';
import { formatDateShort, fromDayIndex, getSeason, getSolarTerm } from '../core/clock.js';
import { buildFinancialReport, chargeLiquid, payLiquid, recentEntries } from '../core/ledger.js';
import { SimError, ensureCultivationState, ensureGuildAndFavorState, ensureWorldSimState, syncSubStage } from '../core/state.js';
import { CULTIVATION_TIERS, FACTIONS, findCity, findFaction, getCelestialPhenomenon } from '../core/world-data.js';
import { CATEGORY_VI, findItem } from './economy-data.js';
import { getGuildRank } from './guilds.js';
import { getNpcDynamicState, recordKarmaAction } from './world-sim.js';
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
} from './character-data.js';
import { chatWithLocal, playerPortrait, portraitForHero, previewLocalChat } from './local-npcs.js';
import { buildNpcChatDialogue, saveNpcChatLog } from './npc-dialogue.js';
import { autoEquipIfSlotFree, buildCombatClash, selectCombatSkill } from './combat-skills.js';
import { constitutionEffects, constitutionExpMult, ensurePlayerConstitution, scaleFatigueGain } from './constitutions.js';
import { ensureEquipment, isEquipped } from './equipment.js';

const ATTRIBUTE_KEYS = ['war', 'ldr', 'int', 'pol', 'com', 'wil', 'con', 'lck'];
const TRAIN_FEE = 80;
const GIFT_FEE = 50;
const RARITIES = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary']);
const ELEMENT_LABELS = {
  kim: 'Kim',
  mộc: 'Mộc',
  thủy: 'Thủy',
  hỏa: 'Hỏa',
  thổ: 'Thổ',
  lôi: 'Lôi',
  nguyệt: 'Nguyệt',
  hư: 'Hư',
};

const WORLD_BEATS = [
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

function screenDto({ screenId, title, statusLine, recommendation = '', metrics = [], alerts = [], commands = [], sections = [] }) {
  return {
    screenId,
    title,
    statusLine,
    recommendation,
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics,
    alerts,
    commands,
    sections,
  };
}

function metric(label, value, hint = '', tone = 'Neutral') {
  return { label, value: String(value), hint, tone };
}

function command(id, label, kind = 'Secondary', cost = null, requiresQuantity = false) {
  return { id, label, kind, requiresQuantity, hasPreview: true, cost };
}

function detail(label, value) {
  return { label, value: String(value) };
}

function row(cells, commands = [], extra = {}) {
  const rarity = RARITIES.has(extra.rarityHint) ? extra.rarityHint : null;
  return {
    cells: cells.map((cell) => String(cell ?? '')),
    commands,
    title: extra.title ?? String(cells[0] ?? ''),
    details: extra.details ?? [],
    iconHint: extra.iconHint ?? null,
    rarityHint: rarity,
    isMuted: extra.isMuted ?? false,
  };
}

function section(heading, columns, rows, viewMode = 'DefaultTable') {
  return { heading, columns, rows, viewMode };
}

function linhThach(amount) {
  const value = Math.trunc(Number(amount) || 0);
  return `${formatInt(value)} linh thạch`;
}

function ensureCharacter(state) {
  state.player ??= {};
  state.player.attributes ??= { war: 1, ldr: 1, int: 1, pol: 1, com: 1, wil: 1, con: 1, lck: 1 };
  state.player.destinyPerks ??= [];
  ensureCultivationState(state);
  ensurePlayerConstitution(state);
  state.social ??= { affinity: {}, retainers: [], learnedSkills: [] };
  state.social.affinity ??= {};
  state.social.retainers ??= [];
  state.social.learnedSkills ??= [];
  state.court ??= { sectId: 1, officeRank: 0, merit: 0, lastStipendMonthKey: '' };
  state.arena ??= { clearedIds: [], wins: 0, lastChallengeDay: -999 };
  state.chronicle ??= [];
  state.clock ??= { year: 1, month: 1, day: 1, dayIndex: 0, turn: 1 };
}

function syncReputation(state) {
  const title = getReputationTitle(state.player.fame ?? 0);
  state.player.reputationTier = title.tier;
  return title;
}

function currentTier(state) {
  const tierIndex = state.cultivation?.realmTier ?? 0;
  return CULTIVATION_TIERS.find((tier) => tier.tier === tierIndex) ?? CULTIVATION_TIERS[tierIndex] ?? CULTIVATION_TIERS[0] ?? { nameVi: 'Phàm Nhân', expMax: 100, maxQi: 30 };
}

function addAttributes(state, bonus) {
  const attributes = state.player.attributes;
  for (const key of ATTRIBUTE_KEYS) {
    const gain = Number(bonus?.[key] ?? 0);
    if (!gain) continue;
    const next = Number(attributes[key] ?? 0) + gain;
    attributes[key] = Math.max(1, Math.min(150, next));
  }
}

function addFame(state, delta) {
  state.player.fame = Math.max(0, Math.trunc((state.player.fame ?? 0) + delta));
  return syncReputation(state);
}

function addProgress(state, exp, qi) {
  const cultivation = ensureCultivationState(state);
  cultivation.cultivationExp = Math.max(0, Math.min(2500, Math.trunc((cultivation.cultivationExp ?? 0) + exp)));
  const cap = (currentTier(state).maxQi ?? 30) + Math.max(0, Math.trunc(cultivation.maxQiBonus || 0));
  cultivation.spiritQi = Math.max(0, Math.min(cap, Math.trunc((cultivation.spiritQi ?? 0) + qi)));
  syncSubStage(state, CULTIVATION_TIERS);
}

function addFatigue(state, amount) {
  state.player.fatigue = Math.max(0, Math.min(100, Math.trunc((state.player.fatigue ?? 0) + scaleFatigueGain(state, amount))));
}

function addStress(state, amount) {
  state.player.stress = Math.max(0, Math.min(100, Math.trunc((state.player.stress ?? 0) + amount)));
}

function spendStamina(state, amount) {
  state.player.stamina = Math.max(0, Math.trunc((state.player.stamina ?? 0) - amount));
}

function spendLinhThach(state, amount, journalCode, description) {
  try {
    chargeLiquid(state, amount, journalCode, description, 'character');
  } catch (error) {
    if (error instanceof SimError) throw error;
    if (error && typeof error.code === 'string') throw new SimError(error.code, error.message);
    throw error;
  }
}

function earnLinhThach(state, amount, journalCode, description) {
  if (amount <= 0) return;
  payLiquid(state, amount, journalCode, description, 'character');
}

function pushChronicle(state, entry) {
  if (!Array.isArray(state.chronicle)) state.chronicle = [];
  if (entry.id && state.chronicle.some((item) => item && item.id === entry.id)) return;
  state.chronicle.push(entry);
  if (state.chronicle.length > 160) state.chronicle.splice(0, state.chronicle.length - 160);
}

function chronicleNow(state, id, title, narrative) {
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

function affinityOf(state, heroId) {
  const bag = state.social.affinity ?? {};
  const value = bag[heroId] ?? bag[String(heroId)] ?? 0;
  return Math.max(0, Math.min(100, Math.trunc(Number(value) || 0)));
}

function setAffinity(state, heroId, value) {
  state.social.affinity[String(heroId)] = Math.max(0, Math.min(100, Math.trunc(value)));
  return state.social.affinity[String(heroId)];
}

function isRetained(state, heroId) {
  return state.social.retainers.some((retainer) => String(retainer.npcId) === String(heroId) || retainer.code === heroId);
}

function knowsSkill(state, skillCode) {
  return state.social.learnedSkills.some((skill) => (skill?.code ?? skill) === skillCode);
}

function normalizeQty(quantity) {
  if (quantity == null) return 1;
  const count = Math.trunc(Number(quantity));
  if (!Number.isFinite(count) || count < 1 || count > 20) {
    throw new SimError('command.invalid', 'Số lượng phải từ 1 đến 20.');
  }
  return count;
}

function splitCommand(commandId) {
  const raw = String(commandId ?? '').trim();
  const index = raw.indexOf(':');
  if (index < 0) return { name: raw, arg: '' };
  return { name: raw.slice(0, index), arg: raw.slice(index + 1).trim() };
}

function requireHero(npcId) {
  const hero = findHero(npcId);
  if (!hero) throw new SimError('hero.not_found', 'Không tìm thấy danh sĩ này trong thiên hạ.');
  return hero;
}

function heroRarity(hero) {
  if (hero.recruitFee >= 1500) return 'legendary';
  if (hero.recruitFee >= 1100) return 'epic';
  if (hero.recruitFee >= 800) return 'rare';
  return 'uncommon';
}

function elementLabel(element) {
  return ELEMENT_LABELS[element] ?? element ?? '';
}

function effectiveRecruitFee(state, hero) {
  const aff = affinityOf(state, hero.id);
  if (aff < 20) return Math.round(hero.recruitFee * 1.3);
  if (aff >= 50) return Math.round(hero.recruitFee * 0.9);
  return hero.recruitFee;
}

function heroCommands(state, hero) {
  const fee = effectiveRecruitFee(state, hero);
  const commands = [
    command(`chat:${hero.id}`, 'Đàm đạo', 'Secondary', '1 lần/ngày'),
    command(`gift:${hero.id}`, 'Tặng lễ', 'Secondary', linhThach(GIFT_FEE)),
  ];
  if (!isRetained(state, hero.id)) {
    commands.push(command(`recruit:${hero.id}`, 'Chiêu mộ', 'Primary', linhThach(fee)));
  }
  if (!knowsSkill(state, hero.skillCode)) {
    commands.push(command(`learn:${hero.id}`, 'Thỉnh giáo', 'Primary', 'giao tình 40'));
  }
  return commands;
}

function heroDetails(state, hero) {
  const faction = findFaction(hero.factionId);
  const city = findCity(hero.cityId);
  const stats = hero.stats;
  return [
    detail('Danh hiệu', hero.titleVi),
    detail('Cảnh giới', hero.realmNameVi),
    detail('Tông', faction?.nameVi ?? 'Tán tu'),
    detail('Ngụ', city?.nameVi ?? 'Vô định'),
    detail('Ngũ hành', elementLabel(hero.element)),
    detail('Tuyệt kỹ', `${hero.skillNameVi} — ${hero.skillDescVi}`),
    detail('Chiến / Thống / Trí / Chính / Mị', `${stats.war} / ${stats.ldr} / ${stats.int} / ${stats.pol} / ${stats.com}`),
    detail('Giao tình', `${affinityOf(state, hero.id)}/100`),
    detail('Chiêu mộ', linhThach(effectiveRecruitFee(state, hero))),
    detail('Tiểu sử', hero.bioVi),
  ];
}

export function computeActiveGear(state) {
  ensureEquipment(state);
  const has = (id) => isEquipped(state, id);
  const gear = {
    hasSword: has(16),
    hasArmor: has(6),
    hasWarhorse: has(7),
    hasIncense: has(8),
    hasPearl: has(9),
    hasRing: has(37),
    hasBelt: has(38),
    combatBonus: 0,
    activeNames: [],
  };
  if (gear.hasSword) { gear.combatBonus += 12; gear.activeNames.push('Kiếm Phôi (+12 lực)'); }
  if (gear.hasArmor) { gear.combatBonus += 10; gear.activeNames.push('Huyền Thiết Giáp (+10 lực, giảm mệt)'); }
  if (gear.hasWarhorse) { gear.activeNames.push('Chiến Mã (+15 mang, -20% ngày)'); }
  if (gear.hasIncense) { gear.activeNames.push('Trầm Hương (+4 khí tĩnh tọa)'); }
  if (gear.hasPearl) { gear.activeNames.push('Dạ Minh Châu (+20% thưởng bí cảnh)'); }
  if (gear.hasRing) { gear.activeNames.push('Nhẫn Trữ Vật (+20 mang)'); }
  if (gear.hasBelt) { gear.activeNames.push('Đai Trữ Vật (+30 mang)'); }
  if (state?.cultivation?.daoPath === 'forging' && gear.combatBonus > 0) {
    gear.combatBonus = Math.round(gear.combatBonus * 1.5);
    gear.activeNames.push('Khí Tu (pháp bảo ×1.5)');
  }
  const forgerRank = getGuildRank(state, 'forger_guild');
  if (forgerRank > 0) {
    gear.combatBonus += forgerRank * 3;
    gear.activeNames.push(`Thần Binh Hội (+${forgerRank * 3} lực)`);
  }
  return gear;
}

export function computeCombatBreakdown(state) {
  const war = state?.player?.attributes?.war ?? 0;
  const tier = state?.cultivation?.realmTier ?? 0;
  const realmBonus = tier * 14;
  let retainerBonus = 0;
  for (const r of state?.social?.retainers || []) {
    const hero = findHero(r.npcId);
    const hWar = hero?.stats?.war ?? 50;
    const hLdr = hero?.stats?.ldr ?? 50;
    const loyaltyScale = Math.max(0.5, (r.loyalty ?? 70) / 70);
    retainerBonus += Math.max(4, Math.round((hWar * 0.14 + hLdr * 0.06) * loyaltyScale));
  }
  const skillBonus = (state?.social?.learnedSkills?.length ?? 0) * 6;
  const gear = computeActiveGear(state);
  const rawTotal = war + realmBonus + retainerBonus + skillBonus + gear.combatBonus;
  const daoPath = state?.cultivation?.daoPath;
  const swordBonus = daoPath === 'sword' ? Math.round(rawTotal * 0.18) : 0;
  const bodyBonus = daoPath === 'body' ? Math.round(rawTotal * 0.12) : 0;
  const constitutionBonus = constitutionEffects(state).combat || 0;
  return {
    war,
    realmBonus,
    retainerBonus,
    skillBonus,
    gearBonus: gear.combatBonus,
    swordBonus,
    bodyBonus,
    constitutionBonus,
    gear,
    total: rawTotal + swordBonus + bodyBonus + constitutionBonus,
  };
}

function basePower(state) {
  return computeCombatBreakdown(state).total;
}

function threatOf(challenge) {
  return challenge.recommendedWar + challenge.dangerLevel * 4;
}

function rollInt(state, min, max) {
  const rng = createRng(state.rngState ?? 1);
  const value = rng.nextInt(min, max);
  state.rngState = rng.getSeed();
  return value;
}

function findChallenge(challengeId) {
  const key = String(challengeId ?? '').trim();
  const asNumber = Number(key);
  return ARENA_CHALLENGES.find((challenge) => challenge.code === key || challenge.id === asNumber) ?? null;
}

/** One readable combat technique per Dao path. Costs mutate state; power/threshold deltas do not roll. */
const DAO_COMBAT_TECHNIQUES = {
  sword: { nameVi: 'Nhất Kiếm Phá Yêu', costVi: '+14 lực, thua thì mệt thêm' },
  alchemy: { nameVi: 'Đan Hộ Mạch', costVi: '1 đan hồi/trúc cơ' },
  merchant: { nameVi: 'Kim Tiền Khai Lộ', costVi: '-6 lực, thắng thêm tiền' },
  formation: { nameVi: 'Kỳ Môn Trấn Yêu', costVi: 'hạ ngưỡng 10' },
  forging: { nameVi: 'Khí Linh Gia Trì', costVi: 'cần kiếm hoặc giáp' },
  talisman: { nameVi: 'Nhất Phù Trấn Sát', costVi: '10 khí' },
  beast: { nameVi: 'Ngự Thú Xuất Trận', costVi: 'môn đồ hoặc chiến mã' },
  body: { nameVi: 'Kim Cang Hộ Thể', costVi: 'giảm mệt thắng/thua' },
};

const ALCHEMY_FIGHT_PILL_IDS = [11, 12]; // Hồi Nguyên Đan, Trúc Cơ Đan
const TALISMAN_FIGHT_QI = 10;

function bagQtyAt(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  return Math.max(0, Math.trunc(Number(bag[itemId] ?? bag[String(itemId)] ?? 0)));
}

function spendBagItem(state, itemId) {
  const cityId = state.player?.currentCityId ?? 1;
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const qty = bagQtyAt(state, cityId, itemId);
  if (qty < 1) return false;
  const next = qty - 1;
  if (next <= 0) {
    delete state.bag[cityId][itemId];
    delete state.bag[cityId][String(itemId)];
  } else {
    state.bag[cityId][itemId] = next;
    if (state.bag[cityId][String(itemId)] != null) state.bag[cityId][String(itemId)] = next;
  }
  return true;
}

export function daoCombatTechnique(state) {
  return DAO_COMBAT_TECHNIQUES[state?.cultivation?.daoPath] ?? null;
}

/**
 * Apply the player's Dao-path combat technique.
 * Mutates pills, qi, and a little recovery. Does not roll RNG so fights stay seeded.
 */
export function applyDaoCombatTechnique(state) {
  const path = state?.cultivation?.daoPath;
  const tech = DAO_COMBAT_TECHNIQUES[path];
  if (!tech) return null;

  const effect = {
    path,
    nameVi: tech.nameVi,
    powerDelta: 0,
    threatDelta: 0,
    failFatigueDelta: 0,
    failFatigueMult: 1,
    winFatigueMult: 1,
    extraCashMult: 1,
    notes: [],
  };

  if (path === 'sword') {
    effect.powerDelta = 14;
    effect.failFatigueDelta = 8;
    effect.notes.push('+14 lực, nếu thua mệt thêm 8');
  } else if (path === 'alchemy') {
    const pillId = ALCHEMY_FIGHT_PILL_IDS.find((id) => bagQtyAt(state, state.player?.currentCityId ?? 1, id) > 0);
    if (pillId && spendBagItem(state, pillId)) {
      const pill = findItem(pillId);
      state.player.stamina = Math.min(state.player.maxStamina ?? 120, Math.trunc((state.player.stamina ?? 0) + 8));
      state.player.fatigue = Math.max(0, Math.trunc((state.player.fatigue ?? 0) - 4));
      effect.powerDelta = 6;
      effect.failFatigueMult = 0.75;
      effect.notes.push(`dùng 1 ${pill?.nameVi ?? 'đan'}, hồi 8 thể lực, giảm 4 mệt, +6 lực`);
    } else {
      effect.powerDelta = -4;
      effect.notes.push('không có Hồi Nguyên Đan hay Trúc Cơ Đan, đan khí hụt, -4 lực');
    }
  } else if (path === 'merchant') {
    effect.powerDelta = -6;
    effect.extraCashMult = 1.35;
    effect.notes.push('-6 lực, thắng thì linh thạch ×1.35');
  } else if (path === 'formation') {
    effect.threatDelta = -10;
    effect.notes.push('hạ ngưỡng yêu 10');
  } else if (path === 'forging') {
    const gear = computeActiveGear(state);
    if (gear.hasSword || gear.hasArmor) {
      effect.powerDelta = 12;
      effect.notes.push('kiếm hoặc giáp đang mang, +12 lực');
    } else {
      effect.notes.push('không mang kiếm hoặc giáp, không cộng lực');
    }
  } else if (path === 'talisman') {
    const qi = Math.trunc(state.cultivation?.spiritQi ?? 0);
    if (qi >= TALISMAN_FIGHT_QI) {
      state.cultivation.spiritQi = qi - TALISMAN_FIGHT_QI;
      effect.powerDelta = 8;
      effect.failFatigueMult = 0.7;
      effect.notes.push(`tiêu ${TALISMAN_FIGHT_QI} linh khí, +8 lực, thua ít mệt hơn`);
    } else {
      effect.notes.push(`thiếu ${TALISMAN_FIGHT_QI} linh khí, phù chưa khai`);
    }
  } else if (path === 'beast') {
    const hasRetainer = (state.social?.retainers?.length ?? 0) > 0;
    const hasHorse = computeActiveGear(state).hasWarhorse;
    if (hasRetainer || hasHorse) {
      effect.powerDelta = 12;
      effect.notes.push(hasRetainer && hasHorse ? 'môn đồ và chiến mã trợ trận, +12 lực' : hasRetainer ? 'môn đồ trợ trận, +12 lực' : 'chiến mã trợ trận, +12 lực');
    } else {
      effect.notes.push('không có môn đồ hay chiến mã, không cộng lực');
    }
  } else if (path === 'body') {
    effect.winFatigueMult = 0.55;
    effect.failFatigueMult = 0.55;
    effect.notes.push('giảm mệt cả khi thắng lẫn thua');
  }
  return effect;
}

export function formatDaoCombatNote(effect) {
  if (!effect) return '';
  return ` [${effect.nameVi}: ${effect.notes.join('; ')}]`;
}

export function scaleDaoCombatFatigue(base, effect, won) {
  const amount = Math.trunc(Number(base) || 0);
  if (!effect) return amount;
  const mult = won ? effect.winFatigueMult : effect.failFatigueMult;
  const extra = won ? 0 : effect.failFatigueDelta;
  return Math.max(1, Math.round(amount * mult) + extra);
}

function findPerk(code) {
  return DESTINY_PERKS.find((perk) => perk.code === String(code ?? '').trim()) ?? null;
}

function findOffice(rank) {
  return COURT_OFFICES.find((office) => office.rank === rank) ?? null;
}

function officeOf(state) {
  return findOffice(state.court.officeRank ?? 0) ?? COURT_OFFICES[0];
}

function assertCanExert(state) {
  if ((state.player.fatigue ?? 0) >= 92) {
    throw new SimError('character.exhausted', 'Khí huyết đã kiệt. Hãy nghỉ một ngày trước khi ra tay.');
  }
}

function bagRows(state) {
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

function chronicleText(entry) {
  if (typeof entry === 'string') return { date: '', title: entry, narrative: entry };
  return {
    date: entry?.dateShort ?? '',
    title: entry?.title ?? entry?.message ?? 'Biến cố',
    narrative: entry?.narrative ?? entry?.body ?? entry?.description ?? '',
  };
}

export function renderCityHubScreen(state) {
  ensureCharacter(state);
  const city = findCity(state.player.currentCityId);
  const season = getSeason(state.clock.month);
  const sky = getCelestialPhenomenon(state.clock.dayIndex ?? 0);
  const title = syncReputation(state);
  const tier = currentTier(state);
  const fatigue = state.player.fatigue ?? 0;
  const alerts = [];
  if (fatigue >= 70) alerts.push({ message: 'Mệt mỏi đã cao. Nghỉ ngơi trước khi trừ yêu hay lên đường.', level: 'Warning', screenId: 'city.hub' });
  if ((state.player.stamina ?? 0) <= 35) alerts.push({ message: 'Thể lực mỏng. Một ngày tĩnh tọa sẽ trả lại kinh mạch.', level: 'Warning', screenId: 'city.hub' });
  alerts.push({ message: sky.summaryVi ?? sky.nameVi, level: 'Info', screenId: 'world.map' });
  const rice = findItem(1);
  const riceName = rice?.nameVi ?? 'Gạo Linh Điền';
  const riceQty = state.bag?.[state.player.currentCityId]?.[1] ?? 0;
  return screenDto({
    screenId: 'city.hub',
    title: 'Nhật Trình',
    statusLine: `${formatDateShort(state.clock)} · ${getSolarTerm(state.clock)} · ${city?.nameVi ?? 'Vô danh thành'}`,
    recommendation: fatigue >= 60
      ? 'Khí huyết đang đục. Hãy nghỉ trước khi dạo phố hay bước vào đấu trường.'
      : `${sky.nameVi} còn ${sky.daysRemaining} ngày. Có thể giao du danh sĩ, xem sổ cái, hoặc ngắm thiên hạ.`,
    metrics: [
      metric('Mùa', season.label, season.label, 'Neutral'),
      metric('Thể lực', `${state.player.stamina}/${state.player.maxStamina}`, 'Hồi khi nghỉ', fatigue >= 60 ? 'Warning' : 'Positive'),
      metric('Tu vi', `${state.cultivation.cultivationExp}/${tier.expMax ?? '—'}`, tier.nameVi, 'Neutral'),
      metric('Danh', title.titleVi, `${state.player.fame} danh tiếng`, 'Positive'),
      metric('Túi', linhThach(state.ledger?.liquid ?? 0), `${riceName}: ${riceQty}`, 'Neutral'),
    ],
    alerts,
    sections: [
      section('Trong túi tại thành này', ['Vật', 'Số', 'Loại'], bagRows(state), 'ItemGrid'),
      section('Khí trời hôm nay', ['Mục', 'Giá trị'], [
        row(['Thiên tượng', sky.nameVi], [], { details: [detail('Khí', sky.bonusSummaryVi ?? '')] }),
        row(['Linh căn', state.player.spiritRoot], []),
        row(['Tông môn', findFaction(state.court.sectId)?.nameVi ?? 'Chưa quy tông'], []),
        row(['Mệt / Tâm ma', `${state.player.fatigue} / ${state.player.stress}`], []),
      ]),
    ],
  });
}

export function renderDestinyScreen(state) {
  ensureCharacter(state);
  const tier = currentTier(state);
  const owned = new Set(state.player.destinyPerks);
  const rows = DESTINY_PERKS.map((perk) => {
    const unlocked = owned.has(perk.code);
    const bonus = ATTRIBUTE_KEYS.filter((key) => perk.statBonus[key]).map((key) => `${key}+${perk.statBonus[key]}`).join(', ');
    return row([
      perk.nameVi,
      `${perk.cost} điểm`,
      unlocked ? 'Đã khai' : 'Chưa khai',
      perk.effectVi,
    ], unlocked ? [] : [command(`unlock:${perk.code}`, 'Khai căn', 'Primary', `${perk.cost} điểm mệnh`)], {
      title: perk.nameVi,
      isMuted: unlocked,
      rarityHint: perk.cost >= 2 ? 'legendary' : 'rare',
      details: [detail('Hiệu ứng', perk.effectVi), detail('Cộng', bonus || 'không')],
    });
  });
  const ready = (state.cultivation.cultivationExp ?? 0) >= (tier.expMax ?? Infinity) && (tier.tier ?? 0) < (CULTIVATION_TIERS.length - 1);
  return screenDto({
    screenId: 'player.destiny',
    title: 'Mệnh Cách',
    statusLine: `${state.player.spiritRoot} · ${tier.nameVi}`,
    recommendation: ready
      ? 'Tu vi đã chạm ngưỡng. Hãy tìm bí cảnh trên bản đồ để phá cảnh.'
      : 'Khai linh căn bằng điểm mệnh, hoặc khổ tu: đủ linh thạch thì trả phí, không đủ thì bù bằng ngày công.',
    metrics: [
      metric('Điểm mệnh', state.player.destinyPoints ?? 0, 'Dùng để khai căn', 'Positive'),
      metric('Tu vi', `${state.cultivation.cultivationExp}/${tier.expMax}`, tier.nameVi, 'Neutral'),
      metric('Linh khí', `${state.cultivation.spiritQi}/${tier.maxQi}`, 'Trần theo cảnh giới', 'Neutral'),
      metric('Ý chí', state.player.attributes.wil ?? 0, 'Tăng khi khổ tu', 'Neutral'),
    ],
    commands: [command('train_root', 'Khổ tu linh căn', 'Primary', `${linhThach(TRAIN_FEE)} hoặc 2 ngày`)],
    sections: [section('Linh căn và thể chất', ['Căn', 'Giá', 'Trạng thái', 'Hiệu ứng'], rows)],
  });
}

export function renderReputationScreen(state) {
  ensureCharacter(state);
  const current = syncReputation(state);
  const rows = REPUTATION_TIERS.map((tier) => row([
    String(tier.tier),
    tier.titleVi,
    `${tier.minFame}`,
    tier.tier === current.tier ? 'Đang đứng' : tier.minFame <= (state.player.fame ?? 0) ? 'Đã qua' : 'Phía trước',
  ], [], {
    title: tier.titleVi,
    isMuted: tier.tier > current.tier,
    rarityHint: tier.tier >= 6 ? 'legendary' : tier.tier >= 4 ? 'epic' : null,
    details: [detail('Danh tiếng cần', tier.minFame)],
  }));
  return screenDto({
    screenId: 'player.reputation',
    title: 'Danh Vọng',
    statusLine: `${current.titleVi} · ${state.player.fame} danh tiếng`,
    recommendation: 'Danh đến từ trừ yêu, hầu tông, và chiêu mộ anh hùng. Không mua được bằng một lần khoe của.',
    metrics: [
      metric('Danh hiệu', current.titleVi, `Bậc ${current.tier}`, 'Positive'),
      metric('Danh tiếng', state.player.fame ?? 0, 'Cộng dồn', 'Neutral'),
      metric('Công đức', ensureWorldSimState(state).karma?.virtue ?? 0, 'Nhân quả thiện', 'Positive'),
      metric('Sát khí', ensureWorldSimState(state).karma?.sin ?? 0, 'Nhân quả ác', (ensureWorldSimState(state).karma?.sin ?? 0) > 20 ? 'Warning' : 'Neutral'),
    ],
    sections: [section('Thang danh cửu châu', ['Bậc', 'Danh hiệu', 'Mốc', 'Vị trí'], rows, 'PortraitGrid')],
  });
}

export function renderLedgerScreen(state) {
  ensureCharacter(state);
  const end = state.clock.dayIndex ?? 0;
  const report = buildFinancialReport(state, Math.max(0, end - 29), end);
  const rows = recentEntries(state, 40).map((entry) => row([
    entry.dateShort ?? '',
    entry.direction === 'In' ? 'Thu' : 'Chi',
    linhThach(entry.amount),
    entry.description ?? '',
    linhThach(entry.balanceAfter ?? 0),
  ], [], {
    title: entry.description || entry.journalCode || 'Thu chi',
    details: [
      detail('Chiều', entry.direction === 'In' ? 'Thu' : 'Chi'),
      detail('Số linh thạch', entry.amount),
      detail('Số dư sau', entry.balanceAfter),
    ],
  }));
  return screenDto({
    screenId: 'core.ledger',
    title: 'Sổ Thu Chi',
    statusLine: report.income === 0 && report.spend === 0 ? 'Ba mươi ngày gần đây sổ còn mỏng.' : `30 ngày: thu ${linhThach(report.income)}, chi ${linhThach(report.spend)}.`,
    recommendation: 'Giữ túi và linh khố tách nhau. Tiền thưởng trừ yêu và bổng lộc tông môn đều rơi vào túi.',
    metrics: [
      metric('Túi', linhThach(state.ledger?.liquid ?? 0), 'Tiêu được ngay', 'Positive'),
      metric('Linh khố', linhThach(state.ledger?.safe ?? 0), 'Cất trong khố', 'Neutral'),
      metric('Ròng 30 ngày', linhThach(report.net), `${report.days} ngày sổ`, report.net >= 0 ? 'Positive' : 'Negative'),
    ],
    sections: [section('Thu chi gần đây', ['Ngày', 'Chiều', 'Số', 'Diễn giải', 'Số dư'], rows)],
  });
}

export function renderNpcDirectoryScreen(state) {
  ensureCharacter(state);
  const rows = HERO_NPCS.map((hero) => {
    const city = findCity(hero.cityId);
    return row([
      hero.nameVi,
      hero.titleVi,
      city?.nameVi ?? '',
      elementLabel(hero.element),
      `${affinityOf(state, hero.id)}`,
    ], heroCommands(state, hero), {
      title: `${hero.nameVi} · ${hero.titleVi}`,
      iconHint: hero.element,
      rarityHint: heroRarity(hero),
      details: heroDetails(state, hero),
    });
  });
  return screenDto({
    screenId: 'npc.directory',
    title: 'Danh Sĩ',
    statusLine: `${HERO_NPCS.length} anh hùng còn lưu danh trong bát hoang`,
    recommendation: 'Đàm đạo tăng giao tình. Tặng lễ tốn 50 linh thạch. Giao tình từ 40 mới thỉnh giáo được tuyệt kỹ.',
    metrics: [
      metric('Đã chiêu mộ', state.social.retainers.length, 'Cộng vào chiến lực trừ yêu', 'Positive'),
      metric('Tuyệt kỹ', state.social.learnedSkills.length, 'Học từ danh sĩ', 'Neutral'),
    ],
    sections: [section('Anh hùng huyền huyễn', ['Danh', 'Danh hiệu', 'Thành', 'Hành', 'Giao tình'], rows, 'PortraitGrid')],
  });
}

export function renderSocialNetworkScreen(state) {
  ensureCharacter(state);
  const retainerRows = state.social.retainers.map((retainer) => row([
    retainer.nameVi ?? findHero(retainer.npcId)?.nameVi ?? 'Môn đồ',
    retainer.titleVi ?? '',
    `Ngày ${retainer.recruitedDay ?? '—'}`,
    String(retainer.loyalty ?? 70),
  ], [], {
    title: retainer.nameVi ?? 'Môn đồ',
    rarityHint: 'epic',
    details: [detail('Trung thành', retainer.loyalty ?? 70), detail('Tuyệt kỹ', retainer.skillCode ?? '')],
  }));
  const bondRows = HERO_NPCS.filter((hero) => affinityOf(state, hero.id) > 0 || isRetained(state, hero.id)).map((hero) => row([
    hero.nameVi,
    `${affinityOf(state, hero.id)}/100`,
    isRetained(state, hero.id) ? 'Môn đồ' : 'Cố nhân',
    knowsSkill(state, hero.skillCode) ? 'Đã học' : hero.skillNameVi,
  ], heroCommands(state, hero), {
    title: hero.nameVi,
    iconHint: hero.element,
    details: heroDetails(state, hero),
  }));
  const skillRows = state.social.learnedSkills.map((skill) => row([
    skill.nameVi ?? skill.code,
    skill.teacherNameVi ?? '',
    skill.descVi ?? '',
  ], [], { title: skill.nameVi ?? skill.code, rarityHint: 'rare', details: [detail('Khẩu quyết', skill.descVi ?? '')] }));
  const letterRows = (ensureWorldSimState(state).letters || []).map((letter) => row([
    letter.senderNameVi,
    letter.subjectVi,
    letter.claimed ? 'Đã nhận' : letter.giftCash > 0 ? `+${letter.giftCash} linh thạch` : 'Thư tín',
    String(letter.dayIndex),
  ], letter.claimed ? [] : [{ id: `claim_letter:${letter.id}`, label: 'Nhận thư & quà', kind: 'Primary', requiresQuantity: false, hasPreview: false, cost: null }], {
    title: letter.subjectVi,
    rarityHint: letter.claimed ? 'common' : 'rare',
    details: [detail('Người gửi', letter.senderNameVi), detail('Nội dung', letter.bodyVi)],
  }));
  return screenDto({
    screenId: 'social.network',
    title: 'Nhân Duyên',
    statusLine: bondRows.length ? `${bondRows.length} mối duyên đang ấm` : 'Sổ duyên còn trắng.',
    recommendation: 'Chiêu mộ đưa họ vào chiến lực. Thỉnh giáo chỉ mở khi giao tình đạt 40.',
    metrics: [
      metric('Môn đồ', state.social.retainers.length, 'Mỗi người +8 chiến lực nền', 'Positive'),
      metric('Tuyệt kỹ', state.social.learnedSkills.length, 'Khẩu quyết đã thuộc', 'Neutral'),
      metric('Thư tín', (ensureWorldSimState(state).letters || []).filter((l) => !l.claimed).length, 'Chưa nhận quà', 'Neutral'),
    ],
    sections: [
      section('Môn đồ', ['Danh', 'Danh hiệu', 'Ngày theo', 'Trung thành'], retainerRows.length ? retainerRows : [row(['Chưa có môn đồ', '', '', ''])]),
      section('Thư tín & Quà cố nhân', ['Người gửi', 'Chủ đề', 'Quà', 'Ngày'], letterRows.length ? letterRows : [row(['Chưa có thư từ', '', '', ''])]),
      section('Duyên đã chạm', ['Danh', 'Giao tình', 'Phận', 'Tuyệt kỹ'], bondRows.length ? bondRows : [row(['Hãy gặp danh sĩ', '', '', ''])], 'PortraitGrid'),
      section('Khẩu quyết', ['Tên', 'Thầy', 'Ý'], skillRows.length ? skillRows : [row(['Chưa học tuyệt kỹ', '', ''])]),
    ],
  });
}

export function renderRankingsScreen(state) {
  ensureCharacter(state);
  const selfScore = ATTRIBUTE_KEYS.slice(0, 5).reduce((sum, key) => sum + (state.player.attributes[key] ?? 0), 0);
  const selfTier = (CULTIVATION_TIERS.find((t) => t.tier === state.cultivation.realmTier) ?? CULTIVATION_TIERS[0]).nameVi;
  const board = HERO_NPCS.map((hero) => {
    const dyn = getNpcDynamicState(state, hero.id);
    const tierBonus = (dyn?.realmTier || 1) * 14 + (dyn?.powerBonus || 0);
    return {
      name: hero.nameVi,
      portrait: portraitForHero(hero),
      note: dyn?.realmNameVi ?? hero.titleVi,
      title: dyn ? `${dyn.realmNameVi} · ${hero.titleVi}` : hero.titleVi,
      faction: findFaction(hero.factionId)?.nameVi ?? '',
      score: hero.stats.war + hero.stats.ldr + hero.stats.int + hero.stats.pol + hero.stats.com + tierBonus,
      self: false,
      element: hero.element,
    };
  });
  board.push({
    name: state.player.name || 'Ngươi',
    portrait: playerPortrait(state.player.gender),
    note: `${selfTier} · ${SUB_STAGE_NAMES[state.cultivation.subStage] ?? SUB_STAGE_NAMES[0]}`,
    title: syncReputation(state).titleVi,
    faction: findFaction(state.court.sectId)?.nameVi ?? '',
    score: selfScore,
    self: true,
    element: 'hư',
  });
  for (const rival of (ensureWorldSimState(state).rivals || [])) {
    board.push({
      name: rival.nameVi,
      portrait: null,
      note: 'Thương thủ',
      title: `Thương thủ · ${formatInt(Math.round(Number(rival.cash) || 0))} linh thạch`,
      faction: rival.guildVi,
      score: Math.round(rival.fame + rival.cash / 30),
      self: false,
      element: 'gold',
    });
  }
  board.sort((left, right) => right.score - left.score || left.name.localeCompare(right.name, 'vi'));
  const rows = board.map((entry, index) => ({
    ...row([
      String(index + 1),
      entry.name,
      entry.title,
      entry.faction,
      String(entry.score),
    ], [], {
      title: entry.name,
      iconHint: entry.element,
      rarityHint: entry.self ? 'legendary' : index < 3 ? 'epic' : null,
      details: [detail('Chiến lực danh sách', entry.score), detail('Phe', entry.faction)],
    }),
    key: `rank:${index}:${entry.name}`,
    rank: index + 1,
    score: entry.score,
    portrait: entry.portrait,
    note: entry.note,
    isSelf: entry.self,
  }));
  return screenDto({
    screenId: 'society.rankings',
    title: 'Phong Vân',
    statusLine: 'Bảng cộng chiến, thống, trí, chính và mị.',
    recommendation: 'Bảng này là danh, không phải trận. Trừ yêu vẫn tính chiến, cảnh giới và môn đồ.',
    metrics: [metric('Điểm của ngươi', selfScore, state.player.name || 'Lữ khách', 'Positive')],
    sections: [section('Phong vân bảng', ['Hạng', 'Danh', 'Danh hiệu', 'Phe', 'Điểm'], rows, 'RankingBoard')],
  });
}

export function renderChronicleScreen(state) {
  ensureCharacter(state);
  const rows = [...state.chronicle].reverse().map((entry) => {
    const text = chronicleText(entry);
    return row([text.date, text.title, text.narrative], [], {
      title: text.title,
      details: [detail('Ngày', text.date), detail('Chép', text.narrative)],
    });
  });
  return screenDto({
    screenId: 'society.chronicle',
    title: 'Niên Giám',
    statusLine: rows.length ? `${rows.length} dòng còn lưu` : 'Niên giám chưa có chữ.',
    recommendation: 'Mỗi mười ngày thiên hạ tự chép một biến. Đêm mùng một, tông môn phát bổng.',
    metrics: [metric('Dòng chép', rows.length, 'Mới nhất ở trên', 'Neutral')],
    sections: [section('Biên niên', ['Ngày', 'Sự', 'Lời'], rows)],
  });
}

export function renderCourtScreen(state) {
  ensureCharacter(state);
  const sect = findFaction(state.court.sectId);
  const office = officeOf(state);
  const next = findOffice((state.court.officeRank ?? 0) + 1);
  const commands = [command('serve', 'Hầu việc tông môn', 'Primary', '2 ngày')];
  if (next) commands.push(command(`promote:${next.rank}`, `Thăng ${next.titleVi}`, 'Primary', `${next.fameRequired} danh · ${next.meritRequired} công · Cảnh ${next.minRealmTier ?? 0}`));
  const rows = COURT_OFFICES.map((item) => row([
    String(item.rank),
    item.titleVi,
    String(item.fameRequired),
    String(item.meritRequired),
    item.monthlyStipend ? linhThach(item.monthlyStipend) : 'không',
  ], item.rank === (state.court.officeRank ?? 0) + 1 ? [command(`promote:${item.rank}`, 'Thăng chức', 'Primary')] : [], {
    title: item.titleVi,
    isMuted: item.rank > (state.court.officeRank ?? 0),
    rarityHint: item.rank >= 6 ? 'legendary' : item.rank >= 4 ? 'epic' : null,
    details: [
      detail('Bổng mỗi tháng', linhThach(item.monthlyStipend)),
      detail('Yêu cầu cảnh giới', `Bậc ${item.minRealmTier ?? 0}`),
    ],
  }));
  const factionRows = FACTIONS.map((faction) => row([
    faction.nameVi,
    elementLabel(faction.element),
    faction.descVi,
  ], [command(`align:${faction.id}`, 'Quy tông', faction.id === state.court.sectId ? 'Secondary' : 'Primary')], {
    title: faction.nameVi,
    isMuted: faction.id === state.court.sectId,
    iconHint: faction.element,
    details: [detail('Khí', faction.descVi)],
  }));
  return screenDto({
    screenId: 'politics.court',
    title: 'Tông Môn',
    statusLine: `${sect?.nameVi ?? 'Chưa quy tông'} · ${office.titleVi}`,
    recommendation: next
      ? `Muốn lên ${next.titleVi} cần ${next.fameRequired} danh, ${next.meritRequired} công đức và cảnh giới bậc ${next.minRealmTier ?? 0}.`
      : 'Ngươi đã đứng ở đại điện. Bổng lộc sẽ về túi vào ngày mùng một.',
    metrics: [
      metric('Chức', office.titleVi, sect?.nameVi ?? '', 'Positive'),
      metric('Công đức', state.court.merit ?? 0, 'Hầu việc +12', 'Neutral'),
      metric('Bổng tháng', linhThach(office.monthlyStipend), 'Phát ngày mùng một', office.monthlyStipend ? 'Positive' : 'Neutral'),
    ],
    commands,
    sections: [
      section('Phẩm trật', ['Bậc', 'Chức', 'Danh', 'Công', 'Bổng'], rows),
      section('Tông môn bát hoang', ['Tông', 'Hành', 'Khí'], factionRows),
    ],
  });
}

export function renderArenaScreen(state) {
  ensureCharacter(state);
  const b = computeCombatBreakdown(state);
  const power = b.total;
  const cleared = new Set((state.arena.clearedIds ?? []).map((id) => Number(id)));
  const cooldowns = state.arena.challengeCooldowns ?? {};
  const today = state.clock?.dayIndex ?? 0;
  const rows = ARENA_CHALLENGES.map((challenge) => {
    const done = cleared.has(challenge.id);
    const cdEnd = Number(cooldowns[challenge.id] ?? cooldowns[String(challenge.id)] ?? -999);
    const cdLeft = Math.max(0, cdEnd - today);
    const technique = daoCombatTechnique(state);
    const commands = cdLeft > 0
      ? []
      : [
        command(`fight:${challenge.id}:steady`, 'Trảm (Vững)', 'Secondary', '1 ngày'),
        command(`fight:${challenge.id}:fierce`, 'Cường Công (+10)', 'Danger', '+6 mệt'),
        command(`fight:${challenge.id}:qi`, 'Ngự Khí Trảm', 'Primary', '20 khí'),
        ...(technique ? [command(`fight:${challenge.id}:path`, technique.nameVi, 'Primary', technique.costVi)] : []),
      ];
    const threat = threatOf(challenge);
    const estWinPct = (bonus) => {
      // Combat rolls 1..20 for player vs 1..15 for foe (deterministic midpoint approximation)
      const diff = (power + bonus) - threat;
      return Math.max(5, Math.min(95, Math.round(50 + diff * 2.2)));
    };
    const qiReady = (state.cultivation?.spiritQi ?? 0) >= 20;
    const oddsLine = `Vững ~${estWinPct(0)}% · Cường ~${estWinPct(10)}% · Ngự Khí ${qiReady ? `~${estWinPct(18)}%` : '(thiếu khí)'}`;
    return row([
      challenge.nameVi,
      challenge.realmVi,
      String(challenge.dangerLevel),
      String(threat),
      cdLeft > 0 ? `Hồi ${cdLeft} ngày` : done ? 'Đã trừ, thưởng nửa' : 'Còn động',
    ], commands, {
      title: challenge.nameVi,
      rarityHint: challenge.dangerLevel >= 5 ? 'legendary' : challenge.dangerLevel >= 3 ? 'epic' : 'rare',
      isMuted: cdLeft > 0,
      details: [
        detail('Tích', challenge.loreVi),
        detail('Tỷ lệ ước tính', oddsLine),
        detail('Thưởng', `${linhThach(challenge.rewardCash)} · ${challenge.rewardExp} tu vi · ${challenge.rewardFame} danh · ${challenge.rewardQi} linh khí`),
        detail('Chiến thuật', technique
          ? `Vững (giảm mệt thua) · Cường Công (+10 lực, +6 mệt) · Ngự Khí (20 linh khí đổi bạo phát lực) · ${technique.nameVi} (${technique.costVi})`
          : 'Vững (giảm mệt thua) · Cường Công (+10 lực, +6 mệt) · Ngự Khí (20 linh khí đổi bạo phát lực)'),
        detail('Hồi đài', cdLeft > 0 ? `Còn ${cdLeft} ngày` : 'Sẵn sàng'),
      ],
    });
  });
  return screenDto({
    screenId: 'military.arena',
    title: 'Trừ Yêu',
    statusLine: `Chiến lực ${power} = Võ ${b.war} + Cảnh ${b.realmBonus} + Môn đồ ${b.retainerBonus} + Kỹ ${b.skillBonus} + Pháp bảo ${b.gearBonus}`,
    recommendation: 'Chọn thế đánh phù hợp. Phá yêu đài bậc 3 & 6 lần đầu nhận thêm +1 điểm mệnh!',
    metrics: [
      metric('Chiến lực nền', power, `Võ ${b.war} · Cảnh ${b.realmBonus} · Đồ ${b.gearBonus}`, power >= 50 ? 'Positive' : 'Warning'),
      metric('Môn đồ & Kỹ', `+${b.retainerBonus + b.skillBonus}`, `Môn đồ +${b.retainerBonus} · Kỹ +${b.skillBonus}`, 'Positive'),
      metric('Trận thắng', state.arena.wins ?? 0, `${state.arena.clearedIds.length}/${ARENA_CHALLENGES.length} yêu đã trừ`, 'Positive'),
      metric('Linh khí', `${state.cultivation?.spiritQi ?? 0}`, 'Ngự Khí Trảm cần 20 khí', (state.cultivation?.spiritQi ?? 0) >= 20 ? 'Positive' : 'Neutral'),
    ],
    sections: [section('Yêu đài', ['Yêu', 'Cảnh', 'Hiểm', 'Ngưỡng', 'Sổ'], rows)],
  });
}

function unlockPerk(state, code) {
  const perk = findPerk(code);
  if (!perk) throw new SimError('destiny.unknown_perk', 'Linh căn này không có trong mệnh phổ.');
  if (state.player.destinyPerks.includes(perk.code)) {
    throw new SimError('destiny.already_unlocked', `${perk.nameVi} đã trú trong người ngươi.`);
  }
  if ((state.player.destinyPoints ?? 0) < perk.cost) {
    throw new SimError('destiny.insufficient_points', `Cần ${perk.cost} điểm mệnh, hiện có ${state.player.destinyPoints ?? 0}.`);
  }
  state.player.destinyPoints -= perk.cost;
  state.player.destinyPerks.push(perk.code);
  addAttributes(state, perk.statBonus);
  const c = ensureCultivationState(state);
  const targetGrade = perk.code === 'chaos_body' ? 5 : perk.code === 'heavenly_root' ? 4 : perk.code === 'sword_heart' ? 3 : 2;
  if (targetGrade > (c.rootGrade ?? 1)) c.rootGrade = targetGrade;
  state.player.spiritRoot = getSpiritRootTier(c.rootGrade).nameVi;
  return { message: `${perk.nameVi} khai mở! Linh căn tiến hóa: ${state.player.spiritRoot}. ${perk.effectVi}`, daysAdvanced: 0 };
}

function chooseDaoPath(state, pathCode) {
  const c = ensureCultivationState(state);
  if ((c.realmTier ?? 0) < 1) {
    throw new SimError('dao.locked', 'Cần đột phá lên cảnh giới Luyện Khí (bậc 1) mới có thể chọn Con Đường Đạo Tu.');
  }
  if (c.daoPath) {
    const existing = findDaoPath(c.daoPath);
    throw new SimError('dao.already_chosen', `Đạo hữu đã định đạo '${existing?.nameVi ?? c.daoPath}'. Không thể đổi hướng giữa chừng.`);
  }
  const path = findDaoPath(pathCode);
  if (!path) throw new SimError('dao.unknown', `Không có đạo lộ '${pathCode}'.`);
  c.daoPath = path.code;
  c.foundation = Math.min(100, (c.foundation ?? 80) + 6);
  if (path.code === 'sword') addAttributes(state, { war: 4 });
  if (path.code === 'alchemy') addAttributes(state, { int: 4 });
  if (path.code === 'merchant') addAttributes(state, { com: 4 });
  if (path.code === 'formation') addAttributes(state, { wil: 4 });
  if (path.code === 'forging') addAttributes(state, { int: 4 });
  if (path.code === 'talisman') addAttributes(state, { int: 2, wil: 2 });
  if (path.code === 'beast') addAttributes(state, { con: 2, lck: 2 });
  if (path.code === 'body') {
    addAttributes(state, { war: 2, con: 2 });
    state.player.maxStamina = (state.player.maxStamina ?? 120) + 30;
    state.player.stamina = (state.player.stamina ?? 0) + 30;
  }
  chronicleNow(state, `dao_path:${path.code}`, 'Định Đạo', `Chính thức bước vào con đường ${path.nameVi} (${path.titleVi}).`);
  return { message: `Định đạo thành công: ${path.nameVi} — ${path.titleVi}! (+6 Căn cơ). ${path.descVi}`, daysAdvanced: 0 };
}

function favorOf(state, npcId) {
  ensureGuildAndFavorState(state);
  return Math.max(0, Math.min(100, Math.trunc(state.social.favors[npcId] ?? state.social.favors[String(npcId)] ?? 0)));
}

function addFavor(state, npcId, delta) {
  ensureGuildAndFavorState(state);
  const next = Math.max(0, Math.min(100, favorOf(state, npcId) + Math.trunc(delta)));
  state.social.favors[npcId] = next;
  return next;
}

function grantNpcFavor(state, npcId, kind) {
  const hero = requireHero(npcId);
  const cityId = state.player?.currentCityId ?? 1;
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const bag = state.bag[cityId];
  const daoPath = state.cultivation?.daoPath;

  if (kind === 'pill') {
    const pick = [27, 26, 24, 12, 25, 10, 11].find((id) => (bag[id] ?? bag[String(id)] ?? 0) > 0);
    if (!pick) throw new SimError('favor.no_pill', 'Trong túi tại thành này không có đan dược để tặng kết ân tình.');
    const item = findItem(pick);
    bag[pick] = (bag[pick] ?? bag[String(pick)] ?? 0) - 1;
    if (bag[pick] <= 0) delete bag[pick];
    let gain = (item?.basePrice ?? 0) >= 200 ? 40 : 25;
    if (daoPath === 'alchemy') gain = Math.round(gain * 1.5);
    const nextFavor = addFavor(state, hero.id, gain);
    setAffinity(state, hero.id, affinityOf(state, hero.id) + 15);
    addFame(state, 10);
    recordKarmaAction(state, { virtueDelta: 6, reasonVi: `Tặng ${item?.nameVi ?? 'đan dược'} giúp ${hero.nameVi}` });
    return { message: `Tặng 1 ${item?.nameVi ?? 'đan dược'} cho ${hero.nameVi}! Ân tình +${gain} (${nextFavor}/100), hảo cảm +15, danh vọng +10.`, daysAdvanced: 0 };
  }

  if (kind === 'gear') {
    const pick = [16, 6, 28, 17].find((id) => (bag[id] ?? bag[String(id)] ?? 0) > 0);
    if (!pick) throw new SimError('favor.no_gear', 'Trong túi không có pháp bảo/phù lục (Kiếm Phôi, Huyền Thiết Giáp, Phù Hộ Mạch/Thân) để tặng.');
    const item = findItem(pick);
    bag[pick] = (bag[pick] ?? bag[String(pick)] ?? 0) - 1;
    if (bag[pick] <= 0) delete bag[pick];
    let gain = 30;
    if (daoPath === 'forging' || daoPath === 'talisman') gain = Math.round(gain * 1.5);
    const nextFavor = addFavor(state, hero.id, gain);
    setAffinity(state, hero.id, affinityOf(state, hero.id) + 12);
    addFame(state, 8);
    recordKarmaAction(state, { virtueDelta: 5, reasonVi: `Tặng ${item?.nameVi ?? 'khí cụ'} cho ${hero.nameVi}` });
    return { message: `Tặng 1 ${item?.nameVi ?? 'khí cụ'} cho ${hero.nameVi}! Ân tình +${gain} (${nextFavor}/100), hảo cảm +12, danh vọng +8.`, daysAdvanced: 0 };
  }

  if (kind === 'fund') {
    spendLinhThach(state, 220, 'social.favor_fund', `Tiếp tế linh thạch cho ${hero.nameVi}`);
    let gain = 18;
    if (daoPath === 'merchant') gain = Math.round(gain * 1.5);
    const nextFavor = addFavor(state, hero.id, gain);
    setAffinity(state, hero.id, affinityOf(state, hero.id) + 10);
    addFame(state, 5);
    recordKarmaAction(state, { virtueDelta: 4, reasonVi: `Tiếp tế 220 linh thạch giúp ${hero.nameVi}` });
    return { message: `Tiếp tế 220 linh thạch cho ${hero.nameVi}! Ân tình +${gain} (${nextFavor}/100), hảo cảm +10.`, daysAdvanced: 0 };
  }

  throw new SimError('favor.invalid', `Không rõ cách kết ân tình '${kind}'.`);
}

function callNpcFavor(state, rawArg) {
  const [npcId, use] = String(rawArg ?? '').split(':');
  const hero = requireHero(npcId);
  const curFavor = favorOf(state, hero.id);
  const c = ensureCultivationState(state);
  const cityId = state.player?.currentCityId ?? 1;

  if (use === 'escort') {
    if (curFavor < 25) throw new SimError('favor.insufficient', `Cần 25 điểm ân tình với ${hero.nameVi} (hiện có ${curFavor}).`);
    addFavor(state, hero.id, -25);
    c.hiredProtectorBonus = Math.max(c.hiredProtectorBonus || 0, 16);
    c.hiredProtectorLabel = `${hero.nameVi} (Ân Tình Hộ Pháp)`;
    chronicleNow(state, `favor_escort:${hero.id}:${state.clock.dayIndex}`, 'Trả Ân Hộ Pháp', `${hero.nameVi} nhận lời hộ pháp cho lần độ kiếp kế tiếp.`);
    return { message: `${hero.nameVi} trả ân tình: đích thân hộ pháp độ kiếp lần tới (+16 Đạo Tâm)!`, daysAdvanced: 0 };
  }

  if (use === 'gather') {
    if (curFavor < 20) throw new SimError('favor.insufficient', `Cần 20 điểm ân tình với ${hero.nameVi} (hiện có ${curFavor}).`);
    addFavor(state, hero.id, -20);
    const matMap = { kim: 16, hỏa: 14, thủy: 15, mộc: 8 };
    const itemId = matMap[hero.element] ?? 25;
    const item = findItem(itemId);
    if (!state.bag) state.bag = {};
    if (!state.bag[cityId]) state.bag[cityId] = {};
    state.bag[cityId][itemId] = (state.bag[cityId][itemId] ?? 0) + 2;
    return { message: `${hero.nameVi} sai môn đệ giao ngay +2 ${item?.nameVi ?? 'nguyên liệu'} về hành trang!`, daysAdvanced: 0 };
  }

  if (use === 'teach') {
    if (curFavor < 35) throw new SimError('favor.insufficient', `Cần 35 điểm ân tình với ${hero.nameVi} (hiện có ${curFavor}).`);
    if (knowsSkill(state, hero.skillCode)) throw new SimError('social.skill_known', `Bạn đã lĩnh hội ${hero.skillNameVi}.`);
    addFavor(state, hero.id, -35);
    state.social.learnedSkills.push({
      code: hero.skillCode,
      nameVi: hero.skillNameVi,
      descVi: hero.skillDescVi,
      teacherId: hero.id,
      teacherNameVi: hero.nameVi,
      learnedDay: state.clock.dayIndex ?? 0,
    });
    autoEquipIfSlotFree(state, hero.skillCode);
    c.daoInsights = Math.min(99, (c.daoInsights ?? 0) + 1);
    addProgress(state, 20, 4);
    return { message: `${hero.nameVi} trả ân tình: truyền ngay tuyệt kỹ ${hero.skillNameVi} (+1 Ngộ đạo, +20 Tu Vi)!`, daysAdvanced: 0 };
  }

  if (use === 'recruit') {
    if (curFavor < 30) throw new SimError('favor.insufficient', `Cần 30 điểm ân tình với ${hero.nameVi} (hiện có ${curFavor}).`);
    if (isRetained(state, hero.id)) {
      addFavor(state, hero.id, -30);
      const r = state.social.retainers.find((x) => Number(x.npcId) === hero.id);
      if (r) r.loyalty = Math.min(100, (r.loyalty ?? 70) + 20);
      state.player.stamina = Math.min(state.player.maxStamina ?? 120, (state.player.stamina ?? 0) + 25);
      return { message: `${hero.nameVi} cảm kích ân tình cũ: trung thành +20, hỗ trợ hồi +25 thể lực!`, daysAdvanced: 0 };
    }
    const discFee = Math.round(hero.recruitFee * 0.5);
    spendLinhThach(state, discFee, 'social.favor_recruit', `Chiêu mộ ${hero.nameVi} (giảm 50% nhờ ân tình)`);
    addFavor(state, hero.id, -30);
    state.social.retainers.push({
      npcId: hero.id,
      code: hero.code,
      nameVi: hero.nameVi,
      titleVi: hero.titleVi,
      skillCode: hero.skillCode,
      recruitedDay: state.clock.dayIndex ?? 0,
      loyalty: 85,
    });
    if (affinityOf(state, hero.id) < 50) setAffinity(state, hero.id, 50);
    return { message: `${hero.nameVi} vì ân tình cũ gia nhập môn tường chỉ với ${linhThach(discFee)} (trung thành 85)!`, daysAdvanced: 0 };
  }

  throw new SimError('favor.invalid_use', `Không rõ cách đòi ân tình '${use}'.`);
}

function trainRoot(state, quantity) {
  const qty = normalizeQty(quantity);
  assertCanExert(state);
  const staminaNeed = 6 * qty;
  if ((state.player.stamina ?? 0) < staminaNeed) {
    throw new SimError('character.exhausted', `Không đủ thể lực để khổ tu (cần ${staminaNeed}, còn ${state.player.stamina ?? 0}). Hãy nghỉ ngơi trước.`);
  }
  const fee = TRAIN_FEE * qty;
  const rootMult = getSpiritRootTier(ensureCultivationState(state).rootGrade).expMult * constitutionExpMult(state);
  let daysAdvanced = 1;
  let exp = Math.round(14 * qty * rootMult);
  let qi = 3 * qty;
  let fatigue = 5 * qty;
  if ((state.ledger?.liquid ?? 0) >= fee) {
    spendLinhThach(state, fee, 'destiny.train', `Khổ tu linh căn ${qty} lượt`);
    exp = Math.round(22 * qty * rootMult);
    qi = 4 * qty;
    fatigue = 3 * qty;
    daysAdvanced = 1;
  } else {
    daysAdvanced = Math.min(6, 2 * qty);
  }
  spendStamina(state, staminaNeed);
  addProgress(state, exp, qi);
  addAttributes(state, { wil: qty });
  const extra = ['war', 'int', 'con', 'pol'][rollInt(state, 0, 3)];
  addAttributes(state, { [extra]: qty });
  addFatigue(state, fatigue);
  const paid = (state.ledger?.liquid ?? 0) >= 0 && daysAdvanced === 1 && exp === 22 * qty;
  return {
    message: paid
      ? `Ngươi bỏ ${linhThach(fee)} và 1 ngày tĩnh tọa. Tu vi +${exp}, linh khí +${qi}, ý chí và ${extra} cùng tăng.`
      : `Túi không đủ ${linhThach(fee)}. Ngươi lấy ${daysAdvanced} ngày khổ tu đổi tu vi +${exp}.`,
    daysAdvanced,
  };
}

function chatWith(state, npcId) {
  const hero = requireHero(npcId);
  if (!state.social.lastChatDay) state.social.lastChatDay = {};
  const today = state.clock.dayIndex ?? 0;
  if (state.social.lastChatDay[hero.id] === today) {
    throw new SimError('social.chat_cooldown', `Hôm nay ngươi đã đàm đạo cùng ${hero.nameVi}. Hãy quay lại ngày mai.`);
  }
  if ((state.player.stamina ?? 0) < 4) {
    throw new SimError('character.exhausted', 'Thể lực quá yếu để đàm đạo. Hãy nghỉ ngơi trước.');
  }
  spendStamina(state, 4);
  state.social.lastChatDay[hero.id] = today;
  const before = affinityOf(state, hero.id);
  const bonus = hero.cityId === state.player.currentCityId ? 4 : 0;
  const next = setAffinity(state, hero.id, before + 6 + bonus);
  addStress(state, -3);
  const where = bonus ? ' ngay tại thành này' : '';
  const dialogue = buildNpcChatDialogue(state, hero.id, {
    kind: 'hero',
    affinityBefore: before,
    affinityAfter: next,
    staminaCost: 4,
    isReplay: false,
  });
  saveNpcChatLog(state, dialogue);
  return { message: `Ngươi đàm đạo với ${hero.nameVi}${where}. Giao tình lên ${next}/100.`, daysAdvanced: 0, dialogue };
}

function giftHero(state, npcId, quantity) {
  const hero = requireHero(npcId);
  const qty = normalizeQty(quantity);
  const fee = GIFT_FEE * qty;
  spendLinhThach(state, fee, 'social.gift', `Tặng lễ ${hero.nameVi}`);
  const next = setAffinity(state, hero.id, affinityOf(state, hero.id) + 15 * qty);
  return { message: `Lễ vật trị giá ${linhThach(fee)} đặt trước ${hero.nameVi}. Giao tình lên ${next}/100.`, daysAdvanced: 0 };
}

function recruitHero(state, npcId) {
  const hero = requireHero(npcId);
  if (isRetained(state, hero.id)) throw new SimError('social.already_retained', `${hero.nameVi} đã đứng trong môn tường của ngươi.`);
  assertCanExert(state);
  const fee = effectiveRecruitFee(state, hero);
  spendLinhThach(state, fee, 'social.recruit', `Chiêu mộ ${hero.nameVi}`);
  state.social.retainers.push({
    npcId: hero.id,
    code: hero.code,
    nameVi: hero.nameVi,
    titleVi: hero.titleVi,
    skillCode: hero.skillCode,
    recruitedDay: state.clock.dayIndex ?? 0,
    loyalty: 70,
  });
  if (affinityOf(state, hero.id) < 50) setAffinity(state, hero.id, 50);
  addFame(state, 4);
  addFatigue(state, 4);
  chronicleNow(state, `recruit:${hero.id}:${state.clock.dayIndex}`, 'Chiêu mộ', `${hero.nameVi} · ${hero.titleVi} nhận lễ và bước vào môn tường.`);
  return { message: `${hero.nameVi} nhận ${linhThach(fee)} và đồng ý đi cùng. Chiến lực nền tăng nhờ năng lực môn đồ.`, daysAdvanced: 1 };
}

function learnSkill(state, npcId) {
  const hero = requireHero(npcId);
  const affinity = affinityOf(state, hero.id);
  if (affinity < 40) {
    throw new SimError('social.affinity_low', `${hero.nameVi} còn dè chừng (${affinity}/100). Cần giao tình 40 mới truyền ${hero.skillNameVi}.`);
  }
  if (knowsSkill(state, hero.skillCode)) {
    throw new SimError('social.skill_known', `${hero.skillNameVi} đã nằm trong ngực ngươi.`);
  }
  assertCanExert(state);
  state.social.learnedSkills.push({
    code: hero.skillCode,
    nameVi: hero.skillNameVi,
    descVi: hero.skillDescVi,
    teacherId: hero.id,
    teacherNameVi: hero.nameVi,
    learnedDay: state.clock.dayIndex ?? 0,
  });
  autoEquipIfSlotFree(state, hero.skillCode);
  addAttributes(state, { com: 1 });
  addProgress(state, 12, 2);
  addFatigue(state, 4);
  return { message: `${hero.nameVi} truyền ${hero.skillNameVi}. ${hero.skillDescVi}`, daysAdvanced: 1 };
}

function alignSect(state, factionId) {
  const key = String(factionId ?? '').trim();
  const faction = findFaction(Number(key)) ?? FACTIONS.find((item) => item.code === key) ?? null;
  if (!faction) throw new SimError('court.unknown_faction', 'Không có tông môn nào mang tên ấy.');
  if (state.court.sectId === faction.id) {
    throw new SimError('court.same_sect', `Ngươi đã thuộc ${faction.nameVi}.`);
  }
  const previous = findFaction(state.court.sectId);
  state.court.sectId = faction.id;
  state.court.officeRank = 0;
  chronicleNow(state, `align:${faction.id}:${state.clock.dayIndex}`, 'Quy tông', `Rời ${previous?.nameVi ?? 'chỗ cũ'}, ghi danh ngoại môn ${faction.nameVi}.`);
  return { message: `Ngươi quy ${faction.nameVi}. Phẩm trật về Tán Tu Ngoại Môn, công đức vẫn giữ.`, daysAdvanced: 0 };
}

function serveSect(state) {
  assertCanExert(state);
  const office = officeOf(state);
  const pol = state.player.attributes?.pol ?? 50;
  let bestRetainerPol = 0;
  for (const r of state.social?.retainers || []) {
    const hero = findHero(r.npcId);
    if (hero?.stats?.pol > bestRetainerPol) bestRetainerPol = hero.stats.pol;
  }
  const meritGain = 12 + Math.floor(Math.max(0, pol - 50) / 5) + Math.floor(bestRetainerPol / 25);
  state.court.merit = Math.trunc((state.court.merit ?? 0) + meritGain);
  const sim = ensureWorldSimState(state);
  const fStats = sim.factionStats?.[state.court.sectId];
  if (fStats) {
    fStats.troops = Math.min(52000, (fStats.troops ?? 12000) + 120);
    fStats.morale = Math.min(100, (fStats.morale ?? 75) + 2);
  }
  const title = addFame(state, 6);
  addProgress(state, 10, 0);
  addFatigue(state, 6);
  return {
    message: `Hai ngày hầu ${office.titleVi}. Công đức +${meritGain}, danh tiếng +6, binh lực tông môn +120, nay là ${title.titleVi}.`,
    daysAdvanced: 2,
  };
}

function promoteOffice(state, rankId) {
  const rank = Math.trunc(Number(rankId));
  const office = findOffice(rank);
  if (!office) throw new SimError('court.unknown_office', 'Không có phẩm trật ấy.');
  const current = state.court.officeRank ?? 0;
  if (rank <= current) throw new SimError('court.promote_denied', `Ngươi đã ở ${officeOf(state).titleVi}, không thụ phong lùi.`);
  if (rank !== current + 1) {
    const next = findOffice(current + 1);
    throw new SimError('court.promote_denied', `Phải lần lượt. Phẩm kế tiếp là ${next?.titleVi ?? 'không còn'}.`);
  }
  const minTier = office.minRealmTier ?? 0;
  const playerTier = state.cultivation?.realmTier ?? 0;
  if (playerTier < minTier) {
    const reqName = CULTIVATION_TIERS.find((t) => t.tier === minTier)?.nameVi ?? `bậc ${minTier}`;
    throw new SimError('court.promote_realm', `Thăng ${office.titleVi} cần cảnh giới ${reqName} (bậc ${minTier}).`);
  }
  if ((state.player.fame ?? 0) < office.fameRequired || (state.court.merit ?? 0) < office.meritRequired) {
    throw new SimError('court.promote_denied', `Cần ${office.fameRequired} danh và ${office.meritRequired} công. Hiện có ${state.player.fame} danh, ${state.court.merit} công.`);
  }
  state.court.officeRank = office.rank;
  addFame(state, 5);
  chronicleNow(state, `promote:${office.rank}:${state.clock.dayIndex}`, 'Thụ phong', `Tông môn phong ${office.titleVi}. Bổng tháng ${linhThach(office.monthlyStipend)}.`);
  return { message: `Tông môn phong ngươi làm ${office.titleVi}. Bổng ${linhThach(office.monthlyStipend)} sẽ về vào ngày mùng một.`, daysAdvanced: 0 };
}

function arenaEnemyGlyph(challenge) {
  const code = String(challenge?.code || '').toLowerCase();
  if (code.includes('puppet')) return '傀';
  if (code.includes('beast') || code.includes('jiao')) return '獸';
  if (code.includes('general') || code.includes('overlord')) return '魔';
  return '妖';
}

function fightChallenge(state, rawArg) {
  const [challengeId, rawStance] = String(rawArg ?? '').split(':');
  const stance = rawStance === 'fierce' || rawStance === 'qi' || rawStance === 'path' ? rawStance : 'steady';
  const challenge = findChallenge(challengeId);
  if (!challenge) throw new SimError('arena.unknown', 'Yêu đài không có trận này.');
  assertCanExert(state);
  if ((state.player.stamina ?? 0) < 12) throw new SimError('character.exhausted', 'Thể lực không đủ để rút kiếm.');
  if (!state.arena.challengeCooldowns) state.arena.challengeCooldowns = {};
  const today = state.clock.dayIndex ?? 0;
  const cdEnd = Number(state.arena.challengeCooldowns[challenge.id] ?? -999);
  if (cdEnd > today) {
    throw new SimError('arena.cooldown', `${challenge.nameVi} đang hồi phục sát khí (còn ${cdEnd - today} ngày). Hãy chọn yêu đài khác.`);
  }
  const tier = state.cultivation?.realmTier ?? 0;
  let stanceBonus = 0;
  let stanceLabel = 'Vững';
  let daoEffect = null;
  if (stance === 'fierce') {
    stanceBonus = 10;
    stanceLabel = 'Cường Công';
  } else if (stance === 'qi') {
    const curQi = state.cultivation?.spiritQi ?? 0;
    if (curQi < 20) throw new SimError('arena.insufficient_qi', `Ngự Khí Trảm cần 20 linh khí (hiện có ${curQi}).`);
    state.cultivation.spiritQi = curQi - 20;
    stanceBonus = 18 + tier * 4;
    stanceLabel = 'Ngự Khí Trảm';
  } else if (stance === 'path') {
    const technique = daoCombatTechnique(state);
    if (!technique) throw new SimError('dao.no_path', 'Chưa định đạo nên chưa dùng được tuyệt kỹ đạo lộ.');
    stanceLabel = technique.nameVi;
    daoEffect = applyDaoCombatTechnique(state);
  }
  const gear = computeActiveGear(state);
  const roll = rollInt(state, 0, 15);
  const autoSkill = selectCombatSkill(state, {
    contextKey: `arena:${challenge.id}`,
    floor: 1,
    preferredDaoTech: daoEffect ?? (stance === 'path' ? daoCombatTechnique(state) : null),
    allowAuto: true,
  });
  const autoSkillBonus = autoSkill?.source === 'equipped_skill' ? (autoSkill.powerBonus ?? 0) : 0;
  const power = basePower(state) + stanceBonus + roll + (daoEffect?.powerDelta ?? 0) + autoSkillBonus;
  const threat = Math.max(1, threatOf(challenge) + (daoEffect?.threatDelta ?? 0));
  const won = power >= threat;
  const daoNote = formatDaoCombatNote(daoEffect);
  const autoSkillNote = autoSkillBonus > 0 ? ` · Tự tung ${autoSkill.nameVi} (+${autoSkillBonus} lực)` : '';
  const clash = buildCombatClash(state, {
    kind: 'arena',
    action: stance,
    isSkillAction: stance === 'qi' || stance === 'path',
    floor: 1,
    titleVi: challenge.nameVi,
    stanceLabelVi: stanceLabel,
    enemyName: challenge.nameVi,
    enemyGlyph: arenaEnemyGlyph(challenge),
    playerPower: power,
    enemyPower: threat,
    win: won,
    daoEffect,
    autoSkill,
  });
  state.arena.lastChallengeDay = today;
  state.arena.challengeCooldowns[challenge.id] = today + 3;
  if (!won) {
    let failFatigue = stance === 'fierce' ? 22 : stance === 'qi' ? 16 : 12;
    if (gear.hasArmor) failFatigue = Math.max(4, Math.round(failFatigue * 0.7));
    // The body path already eases fatigue; the path technique replaces that cut instead of stacking on it.
    if (!daoEffect && state.cultivation?.daoPath === 'body') failFatigue = Math.max(3, Math.round(failFatigue * 0.65));
    failFatigue = scaleDaoCombatFatigue(failFatigue, daoEffect, false);
    addFatigue(state, failFatigue);
    spendStamina(state, 18);
    addStress(state, 12);
    return {
      message: `[${stanceLabel}] ${challenge.nameVi} áp đảo. Chiến lực ${power} không qua ngưỡng ${threat} (quẻ +${roll}). Mệt +${failFatigue}, rút lui 1 ngày.${daoNote}${autoSkillNote}`,
      daysAdvanced: 1,
      clash,
    };
  }
  const repeat = (state.arena.clearedIds ?? []).map(Number).includes(challenge.id);
  const factor = repeat ? 0.5 : 1;
  const c = ensureCultivationState(state);
  const isSword = c.daoPath === 'sword';
  const cash = Math.max(1, Math.round(challenge.rewardCash * factor * (daoEffect?.extraCashMult ?? 1)));
  const exp = Math.max(1, Math.round(challenge.rewardExp * factor * (isSword ? 1.15 : 1)));
  const fame = Math.max(1, Math.round(challenge.rewardFame * factor));
  const qi = Math.max(1, Math.round(challenge.rewardQi * factor));
  earnLinhThach(state, cash, 'arena.prize', `Thưởng trừ ${challenge.nameVi}`);
  addProgress(state, exp, qi);
  let swordNote = '';
  if (isSword) {
    c.foundation = Math.min(100, (c.foundation ?? 80) + 5);
    c.daoInsights = Math.min(99, (c.daoInsights ?? 0) + 1);
    c.heartDemon = Math.max(0, (c.heartDemon ?? 0) - 6);
    swordNote = ' (Kiếm Tu: +5 căn cơ, +1 ngộ đạo, -6 tâm ma)';
  }
  const title = addFame(state, fame);
  let destinyNote = '';
  if (!repeat) {
    state.arena.clearedIds.push(challenge.id);
    if (challenge.id === 3 || challenge.id === 6) {
      state.player.destinyPoints = Math.trunc((state.player?.destinyPoints ?? 0) + 1);
      destinyNote = ' (+1 điểm mệnh!)';
    }
  }
  state.arena.wins = Math.trunc((state.arena.wins ?? 0) + 1);
  let winFatigue = stance === 'fierce' ? (isSword ? 10 : 14) : 8;
  if (!daoEffect && c.daoPath === 'body') winFatigue = Math.max(2, Math.round(winFatigue * 0.65));
  winFatigue = scaleDaoCombatFatigue(winFatigue, daoEffect, true);
  addFatigue(state, winFatigue);
  spendStamina(state, 6);
  if (!repeat) chronicleNow(state, `arena:${challenge.id}`, 'Trừ yêu', `${challenge.nameVi} gục dưới thế ${stanceLabel}. ${challenge.loreVi}`);
  return {
    message: `[${stanceLabel}] Hạ ${challenge.nameVi}! Chiến lực ${power}/${threat} (quẻ +${roll}). +${linhThach(cash)}, +${exp} tu vi, +${qi} linh khí, +${fame} danh${destinyNote}${swordNote}.${daoNote}${autoSkillNote} Danh hiệu: ${title.titleVi}.`,
    daysAdvanced: 1,
    clash,
  };
}

export function executeCharacterPowerCommand(state, screenId, commandId, quantity) {
  ensureCharacter(state);
  const screen = String(screenId ?? '').trim();
  const { name, arg } = splitCommand(commandId);
  if (screen === 'player.destiny') {
    if (name === 'unlock') return unlockPerk(state, arg);
    if (name === 'train_root') return trainRoot(state, quantity);
    if (name === 'choose_path') return chooseDaoPath(state, arg);
  } else if (screen === 'social.network' || screen === 'npc.directory') {
    if (name === 'local_chat') return chatWithLocal(state, arg);
    if (name === 'chat') return chatWith(state, arg);
    if (name === 'gift') return giftHero(state, arg, quantity);
    if (name === 'recruit') return recruitHero(state, arg);
    if (name === 'learn') return learnSkill(state, arg);
    if (name === 'favor_pill') return grantNpcFavor(state, arg, 'pill');
    if (name === 'favor_gear') return grantNpcFavor(state, arg, 'gear');
    if (name === 'favor_fund') return grantNpcFavor(state, arg, 'fund');
    if (name === 'call_favor') return callNpcFavor(state, arg);
  } else if (screen === 'politics.court') {
    if (name === 'align') return alignSect(state, arg);
    if (name === 'serve') return serveSect(state);
    if (name === 'promote') return promoteOffice(state, arg);
  } else if (screen === 'military.arena') {
    if (name === 'fight') return fightChallenge(state, arg);
  } else if (!['city.hub', 'player.reputation', 'core.ledger', 'society.rankings', 'society.chronicle', 'player.destiny', 'social.network', 'npc.directory', 'politics.court', 'military.arena'].includes(screen)) {
    throw new SimError('screen.not_found', `Không có màn ${screen}.`);
  }
  throw new SimError('command.unknown', `Màn ${screen} không nhận lệnh ${commandId}.`);
}

export function previewCharacterPowerCommand(state, screenId, commandId, quantity = 1) {
  ensureCharacter(state);
  const screen = String(screenId ?? '').trim();
  const { name, arg } = splitCommand(commandId);
  const qty = quantity == null ? 1 : Math.trunc(Number(quantity)) || 1;
  if (screen === 'player.destiny' && name === 'unlock') {
    const perk = findPerk(arg);
    if (!perk) return 'Linh căn không có trong mệnh phổ.';
    return `Khai ${perk.nameVi}: tốn ${perk.cost} điểm mệnh (đang có ${state.player.destinyPoints ?? 0}). ${perk.effectVi}`;
  }
  if (screen === 'player.destiny' && name === 'train_root') {
    return `Khổ tu ${qty} lượt: cần ${6 * qty} thể lực. Nếu túi đủ ${linhThach(TRAIN_FEE * qty)} thì tốn linh thạch và 1 ngày; không đủ thì lấy ${Math.min(6, 2 * qty)} ngày.`;
  }
  if (screen === 'player.destiny' && name === 'choose_path') {
    const path = findDaoPath(arg);
    return path ? `Định đạo ${path.nameVi} (${path.titleVi}). ${path.descVi}` : 'Không có đạo lộ này.';
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && name === 'local_chat') {
    return previewLocalChat(state, arg);
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && name === 'chat') {
    const hero = findHero(arg);
    return hero ? `Đàm đạo với ${hero.nameVi} (1 lần/ngày, -4 thể lực). Giao tình hiện ${affinityOf(state, hero.id)}/100.` : 'Không thấy danh sĩ.';
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && name === 'gift') {
    const hero = findHero(arg);
    return hero ? `Tặng ${hero.nameVi} ${qty} lễ, tốn ${linhThach(GIFT_FEE * qty)}, giao tình +${15 * qty}.` : 'Không thấy danh sĩ.';
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && name === 'recruit') {
    const hero = findHero(arg);
    return hero ? `Chiêu mộ ${hero.nameVi} tốn ${linhThach(effectiveRecruitFee(state, hero))} và một ngày. Môn đồ cộng chiến lực theo chỉ số thật.` : 'Không thấy danh sĩ.';
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && name === 'learn') {
    const hero = findHero(arg);
    if (!hero) return 'Không thấy danh sĩ.';
    return `Thỉnh giáo ${hero.skillNameVi} từ ${hero.nameVi}. Cần giao tình 40, hiện ${affinityOf(state, hero.id)}. Mất một ngày.`;
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && (name === 'favor_pill' || name === 'favor_gear' || name === 'favor_fund')) {
    const hero = findHero(arg);
    const label = name === 'favor_pill' ? 'tặng 1 đan dược' : name === 'favor_gear' ? 'tặng 1 khí cụ/phù lục' : 'tiếp tế 220 linh thạch';
    return hero ? `Kết ân tình với ${hero.nameVi} bằng cách ${label} (ân tình hiện ${favorOf(state, hero.id)}/100).` : 'Không thấy danh sĩ.';
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && name === 'call_favor') {
    const [npcId, use] = String(arg ?? '').split(':');
    const hero = findHero(npcId);
    const desc = use === 'escort' ? '25 ân tình → Hộ pháp độ kiếp (+16 Đạo tâm)' : use === 'gather' ? '20 ân tình → Giao 2 nguyên liệu hiếm' : use === 'teach' ? '35 ân tình → Truyền ngay tuyệt kỹ' : '30 ân tình → Giảm 50% phí chiêu mộ';
    return hero ? `Nhờ ${hero.nameVi} trả ân tình: ${desc}.` : 'Không thấy danh sĩ.';
  }
  if (screen === 'politics.court' && name === 'align') {
    const faction = findFaction(Number(arg)) ?? FACTIONS.find((item) => item.code === arg);
    return faction ? `Quy ${faction.nameVi}. Phẩm về ngoại môn, công đức giữ nguyên.` : 'Không có tông này.';
  }
  if (screen === 'politics.court' && name === 'serve') return 'Hầu việc 2 ngày: +12 công đức, +6 danh tiếng, thêm chút tu vi.';
  if (screen === 'politics.court' && name === 'promote') {
    const office = findOffice(Math.trunc(Number(arg)));
    return office ? `Thăng ${office.titleVi} cần ${office.fameRequired} danh, ${office.meritRequired} công và cảnh giới bậc ${office.minRealmTier ?? 0}. Bổng tháng ${linhThach(office.monthlyStipend)}.` : 'Không có phẩm này.';
  }
  if (screen === 'military.arena' && name === 'fight') {
    const [challengeId, stance] = String(arg ?? '').split(':');
    const challenge = findChallenge(challengeId);
    if (!challenge) return 'Không có yêu đài này.';
    const technique = daoCombatTechnique(state);
    const extra = stance === 'fierce'
      ? ' +10 (Cường Công)'
      : stance === 'qi'
        ? ` +${18 + (state.cultivation?.realmTier ?? 0) * 4} (Ngự Khí, tốn 20 khí)`
        : stance === 'path'
          ? (technique ? ` (${technique.nameVi}: ${technique.costVi})` : ' (chưa định đạo)')
          : ' (Vững)';
    return `Một ngày quyết ${challenge.nameVi}. Nền ${basePower(state)}${extra} + quẻ 0–15, ngưỡng ${threatOf(challenge)}.`;
  }
  return 'Lệnh này không đổi sổ.';
}

/**
 * Pays the sect stipend on each month boundary and writes a chronicle beat every 10 days.
 * The clock must already include these `days` before the call.
 */
export function tickWorldEvents(state, days) {
  ensureCharacter(state);
  const span = Math.max(0, Math.min(720, Math.trunc(Number(days) || 0)));
  if (span <= 0) return;
  const end = Math.trunc(state.clock.dayIndex ?? 0);
  const start = Math.max(0, end - span);
  for (let dayIndex = start + 1; dayIndex <= end; dayIndex += 1) {
    const date = fromDayIndex(dayIndex);
    if (date.day === 1) {
      const monthKey = `${date.year}-${String(date.month).padStart(2, '0')}`;
      if (state.court.lastStipendMonthKey !== monthKey) {
        state.court.lastStipendMonthKey = monthKey;
        const office = officeOf(state);
        if (office.monthlyStipend > 0) {
          earnLinhThach(state, office.monthlyStipend, 'court.stipend', `Bổng lộc ${office.titleVi}`);
          pushChronicle(state, {
            id: `stipend:${monthKey}`,
            dayIndex,
            dateShort: formatDateShort(date),
            title: 'Bổng lộc tông môn',
            narrative: `${office.titleVi} nhận ${linhThach(office.monthlyStipend)} bổng đầu tháng.`,
            cityId: state.player.currentCityId,
            nameVi: findCity(state.player.currentCityId)?.nameVi ?? '',
          });
        }
      }
    }
    if (dayIndex % 10 === 0) {
      const beat = WORLD_BEATS[Math.floor(dayIndex / 10) % WORLD_BEATS.length];
      const cityName = findCity(state.player.currentCityId)?.nameVi ?? 'thành này';
      const sky = getCelestialPhenomenon(dayIndex);
      pushChronicle(state, {
        id: `world:${beat.code}:${dayIndex}`,
        dayIndex,
        dateShort: formatDateShort(date),
        title: beat.title,
        narrative: beat.tell(cityName, sky.nameVi),
        cityId: state.player.currentCityId,
        nameVi: cityName,
      });
    }
  }
}
