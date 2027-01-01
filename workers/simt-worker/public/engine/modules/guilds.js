/** Pure ES2022 module for Cultivation Guilds (Rank 1-6), Active Gathering, and Hired Workers. */
import { createRng } from '../core/rng.js';
import { addDays, formatDateShort, fromDayIndex, toDayIndex } from '../core/clock.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { SimError, ensureCultivationState, ensureGuildAndFavorState } from '../core/state.js';
import { CULTIVATION_TIERS, findCity } from '../core/world-data.js';
import { logChronicle } from '../core/state-utils.js';
import { findItem } from './economy-data.js';
import { scaleFatigueGain } from './constitutions.js';
import { BIOMES, VOLCANIC_CITY_IDS, biomeOfCity } from './bestiary-data.js';
import { hash32 } from './skills/catalog.js';

export const GUILD_RANK_XP = [0, 0, 40, 110, 220, 380, 600];
export const GUILD_RANK_REALM = [0, 0, 0, 1, 2, 3, 4];

const MAX_ACTIVE_CONTRACTS = 3;

export const GATHER_TOOLS = Object.freeze([
  { tier: 0, code: 'crude', nameVi: 'Dụng Cụ Thô Sơ', cost: 0, minRealmTier: 0, rareBonus: 0, fatigueSave: 0, extraSpecialty: 0, drainMult: 1, descVi: 'Cuốc liềm thường, đủ thu thập ngoài bìa rừng.' },
  { tier: 1, code: 'dark_iron_hoe', nameVi: 'Huyền Thiết Dược Sừ', cost: 160, minRealmTier: 0, rareBonus: 8, fatigueSave: 1, extraSpecialty: 0, drainMult: 1, descVi: '+8% hiếm, -1 mệt mỏi, mở khóa Khai Thác Sâu.' },
  { tier: 2, code: 'jade_locator', nameVi: 'Linh Ngọc Tầm Bảo Khí', cost: 380, minRealmTier: 1, rareBonus: 16, fatigueSave: 2, extraSpecialty: 1, drainMult: 1, descVi: '+16% hiếm, -2 mệt mỏi, +1 đặc sản vùng.' },
  { tier: 3, code: 'earth_vein_relic', nameVi: 'Địa Mạch Thần Khí', cost: 780, minRealmTier: 2, rareBonus: 24, fatigueSave: 3, extraSpecialty: 1, drainMult: 0.67, descVi: '+24% hiếm, -3 mệt mỏi, +1 đặc sản vùng, giảm 33% hao địa mạch.' },
]);

export const GUILD_EXCHANGE_OFFERS = Object.freeze({
  alchemist_guild: [
    { code: 'herb_pack', nameVi: '2 Ngọc Lộ Linh Hoa', xpCost: 45, minRank: 1, rewards: [{ itemId: 33, qty: 2 }], essence: 0 },
    { code: 'breakthrough_pill', nameVi: '1 Phá Cảnh Đan', xpCost: 60, minRank: 2, rewards: [{ itemId: 24, qty: 1 }], essence: 0 },
  ],
  forger_guild: [
    { code: 'rare_ores', nameVi: '1 Hỏa Linh + 1 Huyền Băng', xpCost: 45, minRank: 1, rewards: [{ itemId: 14, qty: 1 }, { itemId: 15, qty: 1 }], essence: 0 },
    { code: 'essence_pack', nameVi: '18 Khí Tinh Hoa', xpCost: 55, minRank: 2, rewards: [], essence: 18 },
  ],
  gatherer_guild: [
    { code: 'incense_bamboo', nameVi: '2 Trầm Hương + 2 Thanh Trúc', xpCost: 40, minRank: 1, rewards: [{ itemId: 8, qty: 2 }, { itemId: 29, qty: 2 }], essence: 0 },
    { code: 'king_blood', nameVi: '1 Vương Thú Tinh Huyết', xpCost: 55, minRank: 3, rewards: [{ itemId: 55, qty: 1 }], essence: 0 },
  ],
  formation_guild: [
    { code: 'tribulation_ward', nameVi: '1 Hộ Mạch Độ Kiếp Phù', xpCost: 50, minRank: 1, rewards: [{ itemId: 28, qty: 1 }], essence: 0 },
    { code: 'spirit_orb', nameVi: '1 Ngũ Hành Linh Châu', xpCost: 70, minRank: 3, rewards: [{ itemId: 44, qty: 1 }], essence: 0 },
  ],
});

export const GUILDS = [
  {
    code: 'alchemist_guild',
    nameVi: 'Đan Đỉnh Công Hội',
    roleVi: 'Luyện Dược Sư',
    joinFee: 120,
    stipendPerRank: 30,
    matchPaths: ['alchemy'],
    ranks: [
      '',
      'Nhất Phẩm Học Đồ',
      'Nhị Phẩm Dược Sư',
      'Tam Phẩm Đan Sư',
      'Tứ Phẩm Linh Đan Sư',
      'Ngũ Phẩm Đan Vương',
      'Lục Phẩm Đan Tôn',
    ],
    perkVi: '-5%/bậc phí luyện đan · +15%/bậc ra thêm 1 đan · +4%/bậc giá bán đan dược.',
  },
  {
    code: 'forger_guild',
    nameVi: 'Thần Binh Công Hội',
    roleVi: 'Luyện Khí & Phù Lục',
    joinFee: 120,
    stipendPerRank: 30,
    matchPaths: ['forging', 'talisman'],
    ranks: [
      '',
      'Nhất Phẩm Khí Đồ',
      'Nhị Phẩm Khí Tượng',
      'Tam Phẩm Khí Sư',
      'Tứ Phẩm Linh Khí Sư',
      'Ngũ Phẩm Khí Vương',
      'Lục Phẩm Khí Tôn',
    ],
    perkVi: '+3/bậc chiến lực pháp bảo · -5%/bậc phí rèn/vẽ phù · +15%/bậc ra thêm 1 món.',
  },
  {
    code: 'gatherer_guild',
    nameVi: 'Bách Thảo Linh Nông Hội',
    roleVi: 'Thái Dược & Khai Khoáng',
    joinFee: 100,
    stipendPerRank: 25,
    matchPaths: ['beast', 'alchemy', 'forging'],
    ranks: [
      '',
      'Nhất Phẩm Thái Dược Đồ',
      'Nhị Phẩm Linh Nông',
      'Tam Phẩm Dược Đồng Sư',
      'Tứ Phẩm Linh Thảo Sư',
      'Ngũ Phẩm Địa Mạch Sư',
      'Lục Phẩm Linh Thực Tôn',
    ],
    perkVi: '+1 sản lượng mỗi 2 bậc · Tăng tỷ lệ hiếm · -2 mệt mỏi khi đi thu thập.',
  },
  {
    code: 'formation_guild',
    nameVi: 'Thiên Cơ Trận Minh',
    roleVi: 'Trận Pháp & Vạn Bảo',
    joinFee: 140,
    stipendPerRank: 35,
    matchPaths: ['formation', 'merchant'],
    ranks: [
      '',
      'Nhất Phẩm Trận Đồ',
      'Nhị Phẩm Kỳ Môn Sĩ',
      'Tam Phẩm Trận Sư',
      'Tứ Phẩm Linh Trận Sư',
      'Ngũ Phẩm Trận Vương',
      'Lục Phẩm Trận Thánh',
    ],
    perkVi: '+3/bậc Đạo Tâm độ kiếp · -5%/bậc phí mời tán tu & hộ pháp.',
  },
];

export function findGuild(code) {
  return GUILDS.find((g) => g.code === String(code ?? '').trim()) ?? null;
}

export function getGuildRank(state, guildCode) {
  ensureGuildAndFavorState(state);
  const m = state.guilds.memberships[guildCode];
  return m ? Math.max(1, Math.min(6, Math.trunc(m.rank || 1))) : 0;
}

/** Rank without normalizing state (0 when not a member). */
function peekGuildRank(state, guildCode) {
  const m = state?.guilds?.memberships?.[guildCode];
  return m ? Math.max(1, Math.min(6, Math.trunc(Number(m.rank) || 1))) : 0;
}

/**
 * Strictly read-only overview of the profession web: gatherers feed alchemy & forging,
 * formation covers formation/merchant/talisman, appraisal feeds the market.
 */
export function getProfessionSynergySummary(state) {
  const gatherer = findGuild('gatherer_guild');
  return {
    gatherer: {
      guildCode: 'gatherer_guild',
      rank: peekGuildRank(state, 'gatherer_guild'),
      feedsGuilds: ['alchemist_guild', 'forger_guild'],
      matchPaths: [...(gatherer?.matchPaths ?? [])],
    },
    alchemy: { guildCode: 'alchemist_guild', rank: peekGuildRank(state, 'alchemist_guild'), fedBy: ['gatherer_guild'] },
    forging: { guildCode: 'forger_guild', rank: peekGuildRank(state, 'forger_guild'), fedBy: ['gatherer_guild'] },
    formation: {
      guildCode: 'formation_guild',
      rank: peekGuildRank(state, 'formation_guild'),
      coversPaths: ['formation', 'merchant', 'talisman'],
    },
    appraisal: {
      learned: Boolean(state?.player?.appraisal?.learned),
      activeDisciplines: ['appraisal'],
      feedsMarket: true,
    },
  };
}

export function awardGuildXp(state, guildCode, baseXp) {
  const guild = findGuild(guildCode);
  if (!guild) return 0;
  ensureGuildAndFavorState(state);
  const m = state.guilds.memberships[guild.code];
  if (!m) return 0;
  const matched = guild.matchPaths.includes(state.cultivation?.daoPath);
  const gain = Math.max(1, Math.round(baseXp * (matched ? 1.5 : 1)));
  m.xp = Math.trunc((m.xp || 0) + gain);
  return gain;
}

function addBagItem(state, cityId, itemId, qty) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  state.bag[cityId][itemId] = (state.bag[cityId][itemId] ?? 0) + qty;
}

function grantWorkshopEssence(state, amount) {
  const gain = Math.max(0, Math.trunc(Number(amount) || 0));
  if (gain <= 0) return;
  if (!state.player) state.player = {};
  if (!state.player.workshop || typeof state.player.workshop !== 'object') {
    state.player.workshop = {
      forgeTier: 0, forgeXp: 0, deskTier: 0, deskXp: 0, artifactEssence: 0,
      totalForged: 0, totalTalismans: 0, masterworkCount: 0,
      slotAffixes: {}, reforgeCounts: {}, natalSpiritLevel: 0, natalSpiritXp: 0, natalSpiritElement: null,
    };
  }
  state.player.workshop.artifactEssence = Math.max(0, Math.trunc(Number(state.player.workshop.artifactEssence) || 0)) + gain;
}

export function ensureGatheringState(state) {
  if (!state.player || typeof state.player !== 'object') state.player = {};
  if (!state.player.gathering || typeof state.player.gathering !== 'object') {
    state.player.gathering = { toolTier: 0, cityRichness: {}, surveyedCities: {} };
  }
  const g = state.player.gathering;
  g.toolTier = Math.max(0, Math.min(GATHER_TOOLS.length - 1, Math.trunc(Number(g.toolTier) || 0)));
  if (!g.cityRichness || typeof g.cityRichness !== 'object') g.cityRichness = {};
  if (!g.surveyedCities || typeof g.surveyedCities !== 'object') g.surveyedCities = {};
  return g;
}

export function getCityRichness(state, cityId) {
  const g = ensureGatheringState(state);
  const raw = g.cityRichness[cityId] ?? g.cityRichness[String(cityId)];
  if (raw === undefined || !Number.isFinite(Number(raw))) return 100;
  return Math.max(20, Math.min(100, Math.round(Number(raw))));
}

function setCityRichness(state, cityId, val) {
  const g = ensureGatheringState(state);
  const clamped = Math.max(20, Math.min(100, Math.round(val)));
  if (clamped >= 100) {
    delete g.cityRichness[cityId];
    delete g.cityRichness[String(cityId)];
  } else {
    g.cityRichness[cityId] = clamped;
  }
}

function biomePrimaryBeastPart(cityId, rngPick) {
  if (VOLCANIC_CITY_IDS.has(Number(cityId))) return 52; // Hỏa Tinh Hạch
  const bCode = biomeOfCity(cityId);
  const biome = BIOMES[bCode] ?? BIOMES.forest;
  const specials = (biome.primaryDropIds || []).filter((id) => id !== 45);
  if (specials.length === 0) return 46;
  return specials[rngPick(specials.length)];
}



function workerFeeDiscountMult(state) {
  const merchantDisc = state.cultivation?.daoPath === 'merchant' ? 0.2 : 0;
  const formRank = getGuildRank(state, 'formation_guild');
  const formDisc = formRank * 0.05;
  return Math.max(0.6, 1 - merchantDisc - formDisc);
}

function roll(state, min, max) {
  const rng = createRng((state.rngState ?? 1) >>> 0 || 1);
  const val = rng.nextInt(min, max);
  state.rngState = rng.getSeed();
  return val;
}

export function joinGuild(state, guildCode) {
  const guild = findGuild(guildCode);
  if (!guild) throw new SimError('guild.not_found', `Không tìm thấy công hội '${guildCode}'.`);
  ensureGuildAndFavorState(state);
  if (state.guilds.memberships[guild.code]) {
    throw new SimError('guild.already_member', `Bạn đã là thành viên ${guild.nameVi}.`);
  }
  chargeLiquid(state, guild.joinFee, 'GUILD.JOIN', `Nhập hội ${guild.nameVi}`, 'economy');
  state.guilds.memberships[guild.code] = { rank: 1, xp: 0, joinedDay: state.clock?.dayIndex ?? 0 };
  logChronicle(state, `Nhập ${guild.nameVi}`, `Chính thức trở thành ${guild.ranks[1]}.`);
  return { message: `Chào mừng gia nhập ${guild.nameVi}! Cấp bậc hiện tại: ${guild.ranks[1]}.`, daysAdvanced: 0 };
}

export function promoteGuild(state, guildCode) {
  const guild = findGuild(guildCode);
  if (!guild) throw new SimError('guild.not_found', `Không tìm thấy công hội '${guildCode}'.`);
  ensureGuildAndFavorState(state);
  const m = state.guilds.memberships[guild.code];
  if (!m) throw new SimError('guild.not_member', `Hãy gia nhập ${guild.nameVi} trước.`);
  if (m.rank >= 6) throw new SimError('guild.max_rank', `Bạn đã đạt đỉnh cao ${guild.ranks[6]}.`);
  const nextRank = m.rank + 1;
  const needXp = GUILD_RANK_XP[nextRank];
  const needTier = GUILD_RANK_REALM[nextRank];
  if ((m.xp || 0) < needXp) {
    throw new SimError('guild.xp_short', `Cần ${needXp} cống hiến để lên ${guild.ranks[nextRank]} (hiện có ${m.xp || 0}).`);
  }
  if ((state.cultivation?.realmTier ?? 0) < needTier) {
    const reqName = realmName(needTier);
    throw new SimError('guild.realm_short', `Cần cảnh giới ${reqName} để khảo hạch ${guild.ranks[nextRank]}.`);
  }
  m.rank = nextRank;
  state.player.fame = (state.player.fame ?? 0) + 15 * nextRank;
  logChronicle(state, `Thăng phẩm ${guild.nameVi}`, `Khảo hạch thành công lên ${guild.ranks[nextRank]} (+${15 * nextRank} danh vọng).`);
  return { message: `Thăng phẩm thành công! Đạt ${guild.ranks[nextRank]} của ${guild.nameVi} (+${15 * nextRank} danh vọng).`, daysAdvanced: 0 };
}

export function upgradeGatherTool(state) {
  const g = ensureGatheringState(state);
  const next = GATHER_TOOLS[g.toolTier + 1];
  if (!next) throw new SimError('gather.max_tool', 'Dụng cụ thu thập đã đạt đỉnh Địa Mạch Thần Khí.');
  const tier = Math.max(0, Math.trunc(Number(state.cultivation?.realmTier) || 0));
  if (tier < next.minRealmTier) {
    throw new SimError('gather.tool_realm', `Cần cảnh giới ${realmName(next.minRealmTier)} để dùng ${next.nameVi}.`);
  }
  chargeLiquid(state, next.cost, 'GATHER.TOOL', `Nâng cấp ${next.nameVi}`, 'economy');
  g.toolTier = next.tier;
  awardGuildXp(state, 'gatherer_guild', 20);
  logChronicle(state, `Nâng công cụ: ${next.nameVi}`, next.descVi);
  return { ok: true, toolTier: next.tier, message: `Đã nâng cấp lên ${next.nameVi}! (${next.descVi})`, daysAdvanced: 1 };
}

/** Deterministic pure-hash32 vein survey (0 days, never mutates rngState). */
export function surveyCityVein(state) {
  const g = ensureGatheringState(state);
  const cityId = state.player?.currentCityId ?? 1;
  const city = findCity(cityId);
  const today = state.clock?.dayIndex ?? 0;
  const prev = g.surveyedCities[cityId] ?? g.surveyedCities[String(cityId)];
  if (prev && today - (prev.day ?? -999) < 5) {
    const left = 5 - (today - prev.day);
    throw new SimError('gather.survey_cooldown', `Địa mạch quanh ${city?.nameVi ?? 'đây'} vừa được thăm dò (chờ ${left} ngày).`);
  }
  const c = ensureCultivationState(state);
  const qiCost = 6;
  if ((c.spiritQi ?? 0) < qiCost) {
    throw new SimError('gather.qi', `Cần ${qiCost} linh khí để phát động linh thức thăm dò địa mạch.`);
  }
  c.spiritQi -= qiCost;

  const tool = GATHER_TOOLS[g.toolTier] ?? GATHER_TOOLS[0];
  const gRank = getGuildRank(state, 'gatherer_guild');
  const chance = Math.min(90, 35 + tool.tier * 10 + gRank * 5);
  const found = (hash32(`vein_survey:${state.meta?.seed ?? 1}:${cityId}:${today}`) % 100) < chance;
  const bCode = biomeOfCity(cityId);
  const biomeName = BIOMES[bCode]?.nameVi ?? 'Cổ Lâm';
  const nodeNames = (city?.resourceNodes || []).map((id) => findItem(id)?.nameVi).filter(Boolean).join(', ');

  if (found) {
    setCityRichness(state, cityId, getCityRichness(state, cityId) + 25);
    g.surveyedCities[cityId] = { day: today, boostCharges: 1 };
    return {
      ok: true,
      found: true,
      message: `Phát hiện mạch phụ tại ${city?.nameVi ?? ''} (${biomeName}): hồi +25% trù phú, lần khai thác tới +25% tỷ lệ hiếm! Đặc sản: ${nodeNames || 'thông thường'}.`,
      daysAdvanced: 0,
    };
  }
  g.surveyedCities[cityId] = { day: today, boostCharges: 0 };
  return {
    ok: true,
    found: false,
    message: `Thăm dò ${city?.nameVi ?? ''} (${biomeName}): chưa thấy mạch mới (đặc sản: ${nodeNames || 'thông thường'}).`,
    daysAdvanced: 0,
  };
}

export function exchangeGuildXp(state, guildCode, offerCode) {
  const guild = findGuild(guildCode);
  if (!guild) throw new SimError('guild.not_found', `Không tìm thấy công hội '${guildCode}'.`);
  ensureGuildAndFavorState(state);
  const m = state.guilds.memberships[guild.code];
  if (!m) throw new SimError('guild.not_member', `Hãy gia nhập ${guild.nameVi} trước.`);
  const offer = (GUILD_EXCHANGE_OFFERS[guild.code] || []).find((o) => o.code === String(offerCode ?? '').trim());
  if (!offer) throw new SimError('guild.offer_not_found', 'Không tìm thấy vật phẩm đổi cống hiến này.');
  if (m.rank < offer.minRank) {
    throw new SimError('guild.rank_short', `Cần bậc ${offer.minRank} (${guild.ranks[offer.minRank]}) mới đổi được ${offer.nameVi}.`);
  }
  if ((m.xp || 0) < offer.xpCost) {
    throw new SimError('guild.xp_short', `Cần ${offer.xpCost} cống hiến (hiện có ${m.xp || 0}).`);
  }
  m.xp -= offer.xpCost;
  const cityId = state.player?.currentCityId ?? 1;
  for (const r of offer.rewards) addBagItem(state, cityId, r.itemId, r.qty);
  if (offer.essence > 0) grantWorkshopEssence(state, offer.essence);
  logChronicle(state, `Đổi bảo khố ${guild.nameVi}`, `Dùng ${offer.xpCost} cống hiến đổi ${offer.nameVi}.`);
  return { ok: true, message: `Đổi thành công ${offer.nameVi} (-${offer.xpCost} cống hiến ${guild.nameVi}).`, daysAdvanced: 0 };
}

export function gatherMaterials(state, nodeKind, { deep = false } = {}) {
  const kind = String(nodeKind ?? '').trim();
  if (!['herb', 'ore', 'relic', 'hunt'].includes(kind)) {
    throw new SimError('gather.invalid', 'Chỉ có thể thái dược (herb), khai khoáng (ore), tầm bảo (relic) hoặc săn yêu (hunt).');
  }
  const gState = ensureGatheringState(state);
  const tool = GATHER_TOOLS[gState.toolTier] ?? GATHER_TOOLS[0];
  const gRank = getGuildRank(state, 'gatherer_guild');
  if (deep && gState.toolTier < 1 && gRank < 2) {
    throw new SimError('gather.deep_locked', 'Khai Thác Sâu cần nâng công cụ lên Huyền Thiết Dược Sừ hoặc Bách Thảo Hội bậc 2.');
  }
  const minFatigueCap = deep ? 85 : 90;
  const staminaCost = deep ? 22 : 12;
  const qiCost = deep ? 6 : 0;
  if ((state.player?.fatigue ?? 0) >= minFatigueCap) {
    throw new SimError('gather.fatigue', `Cơ thể quá mệt (≥${minFatigueCap}%). Hãy tĩnh tọa nghỉ ngơi trước.`);
  }
  if ((state.player?.stamina ?? 0) < staminaCost) {
    throw new SimError('gather.stamina', `Cần tối thiểu ${staminaCost} thể lực để ra ngoài thu thập nguyên liệu.`);
  }
  const c = ensureCultivationState(state);
  if (qiCost > 0 && (c.spiritQi ?? 0) < qiCost) {
    throw new SimError('gather.qi', `Khai Thác Sâu cần ${qiCost} linh khí (hiện có ${c.spiritQi ?? 0}).`);
  }
  const cityId = state.player?.currentCityId ?? 1;
  const city = findCity(cityId);
  const region = city?.regionVi ?? '';
  const lck = state.player?.attributes?.lck ?? 50;
  const richness = getCityRichness(state, cityId);
  const survey = gState.surveyedCities[cityId] ?? gState.surveyedCities[String(cityId)];
  const boostBonus = survey && (survey.boostCharges || 0) > 0 ? 25 : 0;
  if (boostBonus > 0) survey.boostCharges = Math.max(0, survey.boostCharges - 1);

  let baseQty = 2 + Math.floor(gRank / 2);
  if (deep) baseQty = Math.round(baseQty * 1.7);
  if (richness < 30) baseQty = Math.max(1, baseQty - 1);
  let rareBonus = tool.rareBonus + boostBonus + (deep ? 20 : 0) + (richness < 60 ? -10 : 0);
  if (kind === 'herb' && ['Nam Hoang', 'Thục Vực', 'Nam Dương'].includes(region)) rareBonus += 15;
  if (kind === 'ore' && ['Lôi Vực', 'Bắc Cương', 'Tu La Mạc', 'Tịnh Châu'].includes(region)) rareBonus += 15;
  const rareChance = Math.max(5, Math.min(90, 18 + gRank * 6 + Math.floor(Math.max(0, lck - 50) / 3) + rareBonus));
  const gotRare = roll(state, 1, 100) <= rareChance;

  const rewards = [];
  if (kind === 'herb') {
    rewards.push({ itemId: 5, qty: baseQty });
    if (gotRare) rewards.push({ itemId: roll(state, 0, 1) === 0 ? 8 : 22, qty: 1 });
  } else if (kind === 'ore') {
    rewards.push({ itemId: 13, qty: baseQty });
    if (gotRare) rewards.push({ itemId: roll(state, 0, 1) === 0 ? 14 : 15, qty: 1 });
  } else if (kind === 'hunt') {
    rewards.push({ itemId: 45, qty: baseQty });
    const partId = biomePrimaryBeastPart(cityId, (n) => roll(state, 0, n - 1));
    rewards.push({ itemId: partId, qty: deep ? 2 : 1 });
    if (gotRare) rewards.push({ itemId: 34, qty: 1 });
  } else {
    rewards.push({ itemId: roll(state, 0, 1) === 0 ? 17 : 23, qty: Math.max(1, baseQty - 1) });
    if (gotRare) {
      const rarePick = roll(state, 0, 2);
      rewards.push({ itemId: rarePick === 0 ? 21 : rarePick === 1 ? 9 : 28, qty: 1 });
    }
  }
  const nodes = Array.isArray(city?.resourceNodes) ? city.resourceNodes : [];
  const regionalMatch = nodes.find((nid) => {
    const it = findItem(nid);
    if (!it) return false;
    if (kind === 'herb') return it.category === 'herb' && nid >= 29;
    if (kind === 'ore') return it.category === 'ore' && nid >= 29;
    if (kind === 'hunt') return it.category === 'beastpart';
    return it.category === 'gem' || it.category === 'relic';
  });
  if (regionalMatch) {
    rewards.push({ itemId: regionalMatch, qty: roll(state, 1, 2) + (deep ? 1 : 0) + tool.extraSpecialty });
  } else if (deep && kind !== 'hunt') {
    rewards.push({ itemId: biomePrimaryBeastPart(cityId, (n) => roll(state, 0, n - 1)), qty: 1 });
  }

  for (const r of rewards) addBagItem(state, cityId, r.itemId, r.qty);
  if (qiCost > 0) c.spiritQi = Math.max(0, (c.spiritQi ?? 0) - qiCost);
  if (deep) grantWorkshopEssence(state, 4);

  const rawDrain = Math.round((deep ? 30 : 15) * tool.drainMult);
  setCityRichness(state, cityId, richness - rawDrain);

  const baseFat = deep ? 12 : (gRank > 0 ? 6 : 8);
  let fatigue = Math.max(2, baseFat - tool.fatigueSave);
  if (c.daoPath === 'body') fatigue = Math.max(2, Math.round(fatigue * 0.65));
  fatigue = scaleFatigueGain(state, fatigue);
  state.player.fatigue = Math.min(100, (state.player.fatigue ?? 0) + fatigue);
  state.player.stamina = Math.max(0, (state.player.stamina ?? 0) - staminaCost);

  const gXp = awardGuildXp(state, 'gatherer_guild', deep ? 26 : 18);
  const extraXp = kind === 'herb'
    ? awardGuildXp(state, 'alchemist_guild', deep ? 16 : 10)
    : kind === 'ore' || kind === 'hunt'
      ? awardGuildXp(state, 'forger_guild', deep ? 16 : 10)
      : 0;

  let pathNote = '';
  if (c.daoPath === 'beast' || (c.daoPath === 'alchemy' && kind === 'herb') || (c.daoPath === 'forging' && kind === 'ore')) {
    c.cultivationExp = Math.min(2500, (c.cultivationExp || 0) + (deep ? 16 : 10));
    c.foundation = Math.min(100, (c.foundation || 80) + 2);
    pathNote = deep ? ' (+16 Tu Vi, +2 Căn cơ)' : ' (+10 Tu Vi, +2 Căn cơ)';
  }

  const days = deep ? 2 : 1;
  const next = addDays(state.clock, days);
  state.clock.year = next.year;
  state.clock.month = next.month;
  state.clock.day = next.day;
  state.clock.dayIndex = toDayIndex(next);
  state.clock.turn = (state.clock.turn || 1) + days;

  const summary = rewards.map((r) => `+${r.qty} ${findItem(r.itemId)?.nameVi ?? r.itemId}`).join(', ');
  const xpNote = (gXp || extraXp) ? ` · +${gXp + extraXp} EXP công hội` : '';
  const essNote = deep ? ' · +4 Khí Tinh Hoa' : '';
  const richNote = ` · Địa mạch ${getCityRichness(state, cityId)}%`;
  return {
    message: `${deep ? 'Khai thác sâu' : 'Thu thập'} quanh ${city?.nameVi ?? 'ngoại ô'}: ${summary}${pathNote}${xpNote}${essNote}${richNote} (mệt +${fatigue}).`,
    daysAdvanced: days,
  };
}

export function hireContract(state, rawKind) {
  ensureGuildAndFavorState(state);
  const c = ensureCultivationState(state);
  const mult = workerFeeDiscountMult(state);

  if (rawKind === 'escort') {
    const fee = Math.round(260 * mult);
    chargeLiquid(state, fee, 'CONTRACT.ESCORT', 'Thuê Tán Tu Hộ Pháp độ kiếp', 'world');
    c.hiredProtectorBonus = Math.max(c.hiredProtectorBonus || 0, 12);
    c.hiredProtectorLabel = 'Tán Tu Hộ Pháp (thuê)';
    logChronicle(state, 'Thuê hộ pháp', `Thuê Tán Tu Hộ Pháp bảo vệ lần độ kiếp kế tiếp (+12 Đạo Tâm, ${fee} linh thạch).`);
    return { message: `Đã thuê Tán Tu Hộ Pháp (-${fee} linh thạch)! Lần độ kiếp kế tiếp nhận +12 Đạo Tâm.`, daysAdvanced: 0 };
  }

  if (!['herb', 'ore', 'hunt'].includes(rawKind)) {
    throw new SimError('contract.invalid', 'Chỉ thuê được nhóm thái dược (herb), khai khoáng (ore), săn yêu (hunt) hoặc hộ pháp (escort).');
  }

  const active = state.contracts.filter((x) => x.status === 'active');
  if (active.length >= MAX_ACTIVE_CONTRACTS) {
    throw new SimError('contract.limit', `Tối đa ${MAX_ACTIVE_CONTRACTS} nhóm tán tu đi thu thập cùng lúc.`);
  }

  const baseFee = rawKind === 'herb' ? 90 : rawKind === 'ore' ? 130 : 140;
  const fee = Math.round(baseFee * mult);
  const cityId = state.player?.currentCityId ?? 1;
  const cityName = findCity(cityId)?.nameVi ?? '';
  const kindLabel = rawKind === 'herb' ? 'thái dược' : rawKind === 'ore' ? 'khai khoáng' : 'săn yêu tài';
  chargeLiquid(state, fee, 'CONTRACT.HIRE', `Thuê nhóm ${kindLabel} tại ${cityName}`, 'economy');

  const id = state.nextContractId++;
  const dayNow = state.clock?.dayIndex ?? 0;
  state.contracts.push({
    id,
    kind: rawKind,
    cityId,
    startDay: dayNow,
    finishDay: dayNow + 4,
    fee,
    status: 'active',
    summaryVi: `${kindLabel.charAt(0).toUpperCase() + kindLabel.slice(1)} (4 ngày)`,
  });
  return { message: `Đã thuê nhóm ${kindLabel} (-${fee} linh thạch). Vật liệu sẽ đưa về ${cityName} sau 4 ngày!`, daysAdvanced: 0 };
}

export function tickGuildDays(state, days) {
  ensureGuildAndFavorState(state);
  const span = Math.max(0, Math.trunc(Number(days) || 0));
  if (span <= 0) return;
  const end = state.clock?.dayIndex ?? 0;
  const start = end - span;

  // Recover city gathering richness (+8/day)
  const gState = ensureGatheringState(state);
  for (const key of Object.keys(gState.cityRichness)) {
    const nextRich = Number(gState.cityRichness[key]) + 8 * span;
    if (!Number.isFinite(nextRich) || nextRich >= 100) delete gState.cityRichness[key];
    else gState.cityRichness[key] = Math.max(20, Math.round(nextRich));
  }

  // Settle hired gatherer contracts
  for (const job of state.contracts) {
    if (job.status !== 'active' || job.finishDay > end) continue;
    const city = findCity(job.cityId);
    const cityName = city?.nameVi ?? '';
    const specNodes = Array.isArray(city?.resourceNodes) ? city.resourceNodes : [];
    if (job.kind === 'herb') {
      const qty = roll(state, 3, 5);
      const rareId = roll(state, 0, 1) === 0 ? 8 : 22;
      addBagItem(state, job.cityId, 5, qty);
      addBagItem(state, job.cityId, rareId, 1);
      let extraVi = '';
      if (specNodes.length > 0 && roll(state, 1, 100) <= 50) {
        const sid = specNodes[0];
        addBagItem(state, job.cityId, sid, 1);
        extraVi = ` + 1 ${findItem(sid)?.nameVi}`;
      }
      job.summaryVi = `Đã giao ${qty} Dược Thảo + 1 ${findItem(rareId)?.nameVi}${extraVi}`;
    } else if (job.kind === 'hunt') {
      const qty = roll(state, 3, 5);
      const partId = biomePrimaryBeastPart(job.cityId, (n) => roll(state, 0, n - 1));
      const pQty = roll(state, 1, 2);
      addBagItem(state, job.cityId, 45, qty);
      addBagItem(state, job.cityId, partId, pQty);
      job.summaryVi = `Đã giao ${qty} Yêu Bì + ${pQty} ${findItem(partId)?.nameVi}`;
    } else {
      const qty = roll(state, 2, 4);
      const rareId = roll(state, 0, 1) === 0 ? 14 : 15;
      addBagItem(state, job.cityId, 13, qty);
      addBagItem(state, job.cityId, rareId, 1);
      let extraVi = '';
      if (specNodes.length > 0 && roll(state, 1, 100) <= 50) {
        const sid = specNodes[specNodes.length - 1];
        addBagItem(state, job.cityId, sid, 1);
        extraVi = ` + 1 ${findItem(sid)?.nameVi}`;
      }
      job.summaryVi = `Đã giao ${qty} Tụ Linh Ngọc + 1 ${findItem(rareId)?.nameVi}${extraVi}`;
    }
    job.status = 'completed';
    awardGuildXp(state, 'gatherer_guild', 12);
    logChronicle(state, 'Tán tu giao vật liệu', `Chuyến #${job.id} tại ${cityName}: ${job.summaryVi}.`);
  }
  if (state.contracts.length > 20) {
    const completed = state.contracts.filter((j) => j.status === 'completed');
    if (completed.length > 12) {
      const drop = new Set(completed.slice(0, completed.length - 12).map((j) => j.id));
      state.contracts = state.contracts.filter((j) => j.status === 'active' || !drop.has(j.id));
    }
  }

  // Monthly guild stipends
  for (let d = start + 1; d <= end; d += 1) {
    const date = fromDayIndex(d);
    if (date.day !== 1) continue;
    const monthKey = `${date.year}-${String(date.month).padStart(2, '0')}`;
    if (state.guilds.lastStipendMonthKey === monthKey) continue;
    state.guilds.lastStipendMonthKey = monthKey;
    let total = 0;
    for (const g of GUILDS) {
      const m = state.guilds.memberships[g.code];
      if (!m) continue;
      total += g.stipendPerRank * m.rank;
    }
    if (total > 0) {
      payLiquid(state, total, 'GUILD.STIPEND', `Bổng lộc công hội tháng ${date.month}`, 'economy');
      logChronicle(state, 'Bổng lộc công hội', `Nhận ${total} linh thạch bổng lộc từ các công hội.`);
    }
  }
}

export function previewGuildCommand(state, commandId) {
  const [verb, arg, arg2] = String(commandId ?? '').split(':');
  const mult = workerFeeDiscountMult(state);
  if (verb === 'join_guild') {
    const g = findGuild(arg);
    return g ? `Gia nhập ${g.nameVi} (${g.joinFee} linh thạch): ${g.perkVi}` : 'Không có công hội này.';
  }
  if (verb === 'promote_guild') {
    const g = findGuild(arg);
    if (!g) return 'Không có công hội này.';
    const m = state.guilds?.memberships?.[g.code];
    const next = m ? Math.min(6, m.rank + 1) : 1;
    return `Khảo hạch ${g.ranks[next]} cần ${GUILD_RANK_XP[next]} cống hiến và cảnh giới ${realmName(GUILD_RANK_REALM[next])}.`;
  }
  if (verb === 'upgrade_gather_tool') {
    const g = ensureGatheringState(state);
    const next = GATHER_TOOLS[g.toolTier + 1];
    return next ? `Nâng cấp ${next.nameVi} (${next.cost} linh thạch, 1 ngày): ${next.descVi}` : 'Dụng cụ thu thập đã đạt bậc tối đa.';
  }
  if (verb === 'survey_vein') {
    return 'Dùng 6 linh khí thăm dò địa mạch quanh thành (0 ngày, hồi 5 ngày/thành; có cơ hội hồi +25% trù phú & +25% hiếm).';
  }
  if (verb === 'guild_exchange') {
    const g = findGuild(arg);
    const offer = (GUILD_EXCHANGE_OFFERS[arg] || []).find((o) => o.code === arg2);
    return g && offer ? `Dùng ${offer.xpCost} cống hiến ${g.nameVi} đổi ${offer.nameVi} (0 ngày, không hạ bậc hội).` : 'Vật phẩm đổi không hợp lệ.';
  }
  if (verb === 'gather' || verb === 'gather_deep') {
    const isDeep = verb === 'gather_deep';
    const label = arg === 'herb' ? 'dược thảo' : arg === 'ore' ? 'linh khoáng' : arg === 'hunt' ? 'yêu tài' : 'cổ vật';
    return `${isDeep ? 'Khai thác sâu' : 'Thu thập'} ${label} (${isDeep ? '2 ngày, -22 thể lực, 6 linh khí, +4 Khí Tinh Hoa' : '1 ngày, -12 thể lực'}).`;
  }
  if (verb === 'hire_gatherer') {
    const base = arg === 'herb' ? 90 : arg === 'ore' ? 130 : 140;
    const label = arg === 'herb' ? 'thái dược' : arg === 'ore' ? 'khai khoáng' : 'săn yêu tài';
    return `Thuê nhóm ${label} 4 ngày (${Math.round(base * mult)} linh thạch).`;
  }
  if (verb === 'hire_escort') {
    return `Thuê Tán Tu Hộ Pháp độ kiếp (${Math.round(260 * mult)} linh thạch, +12 Đạo Tâm lần tới).`;
  }
  return '';
}

export function executeGuildCommand(state, commandId) {
  const [verb, arg, arg2] = String(commandId ?? '').split(':');
  if (verb === 'join_guild') return joinGuild(state, arg);
  if (verb === 'promote_guild') return promoteGuild(state, arg);
  if (verb === 'upgrade_gather_tool') return upgradeGatherTool(state);
  if (verb === 'survey_vein') return surveyCityVein(state);
  if (verb === 'guild_exchange') return exchangeGuildXp(state, arg, arg2);
  if (verb === 'gather') return gatherMaterials(state, arg);
  if (verb === 'gather_deep') return gatherMaterials(state, arg, { deep: true });
  if (verb === 'hire_gatherer') return hireContract(state, arg);
  if (verb === 'hire_escort') return hireContract(state, 'escort');
  throw new SimError('guild.unknown_command', `Lệnh công hội không hợp lệ: ${commandId}`);
}

function realmName(tier) {
  return CULTIVATION_TIERS.find((t) => t.tier === tier)?.nameVi ?? `bậc ${tier}`;
}

export function renderGuildEstateSections(state) {
  ensureGuildAndFavorState(state);
  const mult = workerFeeDiscountMult(state);
  const dayNow = state.clock?.dayIndex ?? 0;

  const guildRows = GUILDS.map((g) => {
    const m = state.guilds.memberships[g.code];
    const rank = m?.rank ?? 0;
    const xp = m?.xp ?? 0;
    const nextRank = Math.min(6, rank + 1);
    const needXp = GUILD_RANK_XP[nextRank];
    const commands = !m
      ? [{ id: `join_guild:${g.code}`, label: 'Nhập hội', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${g.joinFee} linh thạch` }]
      : rank < 6
        ? [{ id: `promote_guild:${g.code}`, label: 'Khảo hạch thăng bậc', kind: xp >= needXp ? 'Primary' : 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${xp}/${needXp} cống hiến` }]
        : [];
    return {
      cells: [
        g.nameVi,
        m ? g.ranks[rank] : 'Chưa gia nhập',
        m ? (rank < 6 ? `${xp}/${needXp} cống hiến` : 'Viên mãn') : `${g.joinFee} linh thạch`,
        m ? `${g.stipendPerRank * rank} linh thạch/tháng` : g.roleVi,
      ],
      commands,
      title: `${g.nameVi} · ${g.roleVi}`,
      details: [
        { label: 'Quyền lợi', value: g.perkVi },
        { label: 'Yêu cầu thăng bậc kế', value: rank < 6 ? `${needXp} cống hiến và cảnh giới ${realmName(GUILD_RANK_REALM[nextRank])}` : 'Đã đạt đỉnh' },
      ],
      rarityHint: rank >= 5 ? 'legendary' : rank >= 3 ? 'epic' : m ? 'rare' : 'common',
      isMuted: !m,
    };
  });

  const gState = ensureGatheringState(state);
  const tool = GATHER_TOOLS[gState.toolTier] ?? GATHER_TOOLS[0];
  const nextTool = GATHER_TOOLS[gState.toolTier + 1] ?? null;
  const cityId = state.player?.currentCityId ?? 1;
  const richness = getCityRichness(state, cityId);
  const bCode = biomeOfCity(cityId);
  const biomeName = BIOMES[bCode]?.nameVi ?? 'Cổ Lâm';
  const gRankGather = getGuildRank(state, 'gatherer_guild');
  const deepUnlocked = gState.toolTier >= 1 || gRankGather >= 2;
  const survey = gState.surveyedCities[cityId] ?? gState.surveyedCities[String(cityId)];
  const canSurvey = !survey || dayNow - (survey.day ?? -999) >= 5;
  const toolCmds = [];
  if (nextTool && (state.cultivation?.realmTier ?? 0) >= nextTool.minRealmTier) {
    toolCmds.push({ id: 'upgrade_gather_tool', label: `Nâng ${nextTool.nameVi}`, kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${nextTool.cost} LT` });
  }
  if (canSurvey) {
    toolCmds.push({ id: 'survey_vein', label: 'Thăm dò địa mạch', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '6 khí · 0 ngày' });
  }

  const gatherFeeHerb = Math.round(90 * mult);
  const gatherFeeOre = Math.round(130 * mult);
  const gatherFeeHunt = Math.round(140 * mult);
  const escortFee = Math.round(260 * mult);

  const gatherRows = [
    {
      cells: [`${tool.nameVi} · ${biomeName}`, `Trù phú ${richness}%${survey?.boostCharges ? ' (+25% hiếm)' : ''}`, tool.descVi],
      commands: toolCmds,
      title: 'Dụng cụ & Địa mạch hiện tại',
      details: [
        { label: 'Công cụ', value: `${tool.nameVi} — ${tool.descVi}` },
        { label: 'Phục hồi địa mạch', value: 'Mỗi ngày tự hồi +8% độ trù phú. Dưới 60% giảm tỷ lệ hiếm, dưới 30% giảm sản lượng.' },
      ],
      rarityHint: gState.toolTier >= 3 ? 'legendary' : gState.toolTier >= 2 ? 'epic' : gState.toolTier >= 1 ? 'rare' : 'common',
      isMuted: false,
    },
    {
      cells: ['Hái linh thảo', 'Dược Thảo, Trầm Hương, linh trà', '1 ngày, -12 thể lực'],
      commands: [
        { id: 'gather:herb', label: 'Tự hái', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '1 ngày' },
        ...(deepUnlocked ? [{ id: 'gather_deep:herb', label: 'Khai thác sâu', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '2 ngày · 6 khí' }] : []),
        { id: 'hire_gatherer:herb', label: 'Thuê tán tu', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${gatherFeeHerb} linh thạch` },
      ],
      title: 'Hái linh thảo',
      details: [{ label: 'Thưởng công hội', value: '+18 cống hiến Bách Thảo · +10 cống hiến Đan Đỉnh' }],
      rarityHint: 'uncommon',
      isMuted: false,
    },
    {
      cells: ['Đào linh khoáng', 'Tụ Linh Ngọc, Hỏa Linh, Huyền Băng', '1 ngày, -12 thể lực'],
      commands: [
        { id: 'gather:ore', label: 'Tự khai', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '1 ngày' },
        ...(deepUnlocked ? [{ id: 'gather_deep:ore', label: 'Khai thác sâu', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '2 ngày · 6 khí' }] : []),
        { id: 'hire_gatherer:ore', label: 'Thuê tán tu', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${gatherFeeOre} linh thạch` },
      ],
      title: 'Đào linh khoáng',
      details: [{ label: 'Thưởng công hội', value: '+18 cống hiến Bách Thảo · +10 cống hiến Thần Binh' }],
      rarityHint: 'rare',
      isMuted: false,
    },
    {
      cells: ['Săn yêu tài', `Yêu Bì & đặc sản ${biomeName}`, '1 ngày, -12 thể lực'],
      commands: [
        { id: 'gather:hunt', label: 'Săn yêu tài', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '1 ngày' },
        ...(deepUnlocked ? [{ id: 'gather_deep:hunt', label: 'Săn sâu', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '2 ngày · 6 khí' }] : []),
        { id: 'hire_gatherer:hunt', label: 'Thuê thợ săn', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${gatherFeeHunt} linh thạch` },
      ],
      title: 'Săn yêu tài theo địa vực',
      details: [{ label: 'Thưởng công hội', value: '+18 cống hiến Bách Thảo · +10 cống hiến Thần Binh' }],
      rarityHint: 'rare',
      isMuted: false,
    },
    {
      cells: ['Tầm bảo cổ tích', 'Bùa Hộ Thân, Ngân Ti, Dạ Minh Châu, Hộ Mạch Phù', '1 ngày, -12 thể lực'],
      commands: [
        { id: 'gather:relic', label: 'Tầm bảo', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '1 ngày' },
        ...(deepUnlocked ? [{ id: 'gather_deep:relic', label: 'Thám sâu', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '2 ngày · 6 khí' }] : []),
        { id: 'hire_escort', label: 'Mời hộ pháp', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${escortFee} linh thạch` },
      ],
      title: 'Tầm bảo cổ tích',
      details: [{ label: 'Hộ pháp', value: 'Tăng +12 Đạo Tâm cho lần độ kiếp kế tiếp.' }],
      rarityHint: 'epic',
      isMuted: false,
    },
  ];

  const activeContracts = state.contracts.slice(-6).reverse().map((j) => ({
    cells: [
      `#${j.id} · ${j.kind === 'herb' ? 'Thái dược' : j.kind === 'hunt' ? 'Săn yêu tài' : 'Khai khoáng'}`,
      findCity(j.cityId)?.nameVi ?? '',
      j.status === 'active' ? `Còn ${Math.max(0, j.finishDay - dayNow)} ngày` : 'Đã giao',
      j.summaryVi,
    ],
    commands: [],
    title: `Chuyến #${j.id}`,
    details: [{ label: 'Phí đã trả', value: `${j.fee} linh thạch` }],
    isMuted: j.status !== 'active',
  }));

  const exchangeRows = [];
  for (const g of GUILDS) {
    const m = state.guilds.memberships[g.code];
    if (!m) continue;
    for (const offer of GUILD_EXCHANGE_OFFERS[g.code] || []) {
      const canBuy = m.rank >= offer.minRank && (m.xp || 0) >= offer.xpCost;
      exchangeRows.push({
        cells: [g.nameVi, offer.nameVi, `Bậc ${offer.minRank}`, `${offer.xpCost} cống hiến`],
        commands: canBuy
          ? [{ id: `guild_exchange:${g.code}:${offer.code}`, label: 'Đổi bảo vật', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${offer.xpCost} cống hiến` }]
          : [],
        title: `${offer.nameVi} · ${g.nameVi}`,
        details: [{ label: 'Cống hiến hiện có', value: `${m.xp || 0} (không hạ bậc hội)` }],
        rarityHint: offer.minRank >= 3 ? 'legendary' : offer.minRank >= 2 ? 'epic' : 'rare',
        isMuted: !canBuy,
        isMore: m.rank < offer.minRank,
      });
    }
  }

  const sections = [
    {
      heading: 'Tứ Đại Công Hội',
      columns: ['Công hội', 'Cấp bậc', 'Tiến độ / Phí', 'Bổng lộc'],
      rows: guildRows,
      viewMode: 'DefaultTable',
    },
    {
      heading: 'Thu Thập Nguyên Liệu',
      columns: ['Hoạt động', 'Sản vật', 'Chi phí'],
      rows: gatherRows,
      viewMode: 'DefaultTable',
    },
  ];
  sections.push(activeContracts.length > 0
    ? {
      heading: 'Tán tu đang đi thu thập',
      columns: ['Chuyến', 'Đưa về', 'Trạng thái', 'Chi tiết'],
      rows: activeContracts,
      viewMode: 'DefaultTable',
    }
    : null);
  sections.push({
    heading: 'Bảo Khố Công Hội',
    columns: ['Công hội', 'Bảo vật', 'Yêu cầu', 'Cống hiến'],
    rows: exchangeRows,
    isHiddenWhenEmpty: true,
    moreLabel: 'Bảo vật bậc cao hơn',
    viewMode: 'DefaultTable',
  });
  return sections;
}
