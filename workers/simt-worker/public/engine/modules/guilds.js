/** Pure ES2022 module for Cultivation Guilds (Rank 1-6), Active Gathering, and Hired Workers. */
import { createRng } from '../core/rng.js';
import { addDays, formatDateShort, fromDayIndex, toDayIndex } from '../core/clock.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { SimError, ensureCultivationState, ensureGuildAndFavorState } from '../core/state.js';
import { CULTIVATION_TIERS, findCity } from '../core/world-data.js';
import { findItem } from './economy-data.js';

export const GUILD_RANK_XP = [0, 0, 40, 110, 220, 380, 600];
export const GUILD_RANK_REALM = [0, 0, 0, 1, 2, 3, 4];

const MAX_ACTIVE_CONTRACTS = 3;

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
    matchPaths: ['beast'],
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
    roleVi: 'Trận Pháp & Thương Đạo',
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
    perkVi: '+3/bậc Đạo Tâm độ kiếp · -5%/bậc phí thuê nhân công & hộ pháp.',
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

function logChronicle(state, title, narrative) {
  if (!Array.isArray(state.chronicle)) state.chronicle = [];
  const city = findCity(state.player?.currentCityId);
  state.chronicle.push({
    dayIndex: state.clock?.dayIndex ?? 0,
    dateShort: formatDateShort(state.clock),
    title,
    narrative,
    cityId: city?.id ?? 1,
    nameVi: city?.nameVi ?? '',
  });
  if (state.chronicle.length > 120) state.chronicle.splice(0, state.chronicle.length - 120);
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
    const reqName = CULTIVATION_TIERS.find((t) => t.tier === needTier)?.nameVi ?? `bậc ${needTier}`;
    throw new SimError('guild.realm_short', `Cần cảnh giới ${reqName} để khảo hạch ${guild.ranks[nextRank]}.`);
  }
  m.rank = nextRank;
  state.player.fame = (state.player.fame ?? 0) + 15 * nextRank;
  logChronicle(state, `Thăng phẩm ${guild.nameVi}`, `Khảo hạch thành công lên ${guild.ranks[nextRank]} (+${15 * nextRank} danh vọng).`);
  return { message: `Thăng phẩm thành công! Đạt ${guild.ranks[nextRank]} của ${guild.nameVi} (+${15 * nextRank} danh vọng).`, daysAdvanced: 0 };
}

export function gatherMaterials(state, nodeKind) {
  const kind = String(nodeKind ?? '').trim();
  if (!['herb', 'ore', 'relic'].includes(kind)) {
    throw new SimError('gather.invalid', 'Chỉ có thể thái dược (herb), khai khoáng (ore) hoặc tầm bảo (relic).');
  }
  if ((state.player?.fatigue ?? 0) >= 90) {
    throw new SimError('gather.fatigue', 'Cơ thể quá mệt (≥90%). Hãy tĩnh tọa nghỉ ngơi trước.');
  }
  if ((state.player?.stamina ?? 0) < 12) {
    throw new SimError('gather.stamina', 'Cần tối thiểu 12 thể lực để ra ngoài thu thập nguyên liệu.');
  }
  const c = ensureCultivationState(state);
  const gRank = getGuildRank(state, 'gatherer_guild');
  const cityId = state.player?.currentCityId ?? 1;
  const city = findCity(cityId);
  const region = city?.regionVi ?? '';
  const lck = state.player?.attributes?.lck ?? 50;

  let baseQty = 2 + Math.floor(gRank / 2);
  let rareBonus = 0;
  if (kind === 'herb' && ['Nam Hoang', 'Thục Vực', 'Nam Dương'].includes(region)) rareBonus = 15;
  if (kind === 'ore' && ['Lôi Vực', 'Bắc Cương', 'Tu La Mạc', 'Tịnh Châu'].includes(region)) rareBonus = 15;
  const rareChance = Math.min(80, 18 + gRank * 6 + Math.floor(Math.max(0, lck - 50) / 3) + rareBonus);
  const gotRare = roll(state, 1, 100) <= rareChance;

  const rewards = [];
  if (kind === 'herb') {
    rewards.push({ itemId: 5, qty: baseQty });
    if (gotRare) rewards.push({ itemId: roll(state, 0, 1) === 0 ? 8 : 22, qty: 1 });
  } else if (kind === 'ore') {
    rewards.push({ itemId: 13, qty: baseQty });
    if (gotRare) rewards.push({ itemId: roll(state, 0, 1) === 0 ? 14 : 15, qty: 1 });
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
    return it.category === 'gem' || it.category === 'relic';
  });
  if (regionalMatch) {
    rewards.push({ itemId: regionalMatch, qty: roll(state, 1, 2) });
  }

  for (const r of rewards) addBagItem(state, cityId, r.itemId, r.qty);

  let fatigue = gRank > 0 ? 6 : 8;
  if (c.daoPath === 'body') fatigue = Math.max(2, Math.round(fatigue * 0.65));
  state.player.fatigue = Math.min(100, (state.player.fatigue ?? 0) + fatigue);
  state.player.stamina = Math.max(0, (state.player.stamina ?? 0) - 12);

  const gXp = awardGuildXp(state, 'gatherer_guild', 18);
  const extraXp = kind === 'herb'
    ? awardGuildXp(state, 'alchemist_guild', 10)
    : kind === 'ore'
      ? awardGuildXp(state, 'forger_guild', 10)
      : 0;

  let pathNote = '';
  if (c.daoPath === 'beast' || (c.daoPath === 'alchemy' && kind === 'herb') || (c.daoPath === 'forging' && kind === 'ore')) {
    c.cultivationExp = Math.min(2500, (c.cultivationExp || 0) + 10);
    c.foundation = Math.min(100, (c.foundation || 80) + 2);
    pathNote = ' (+10 Tu Vi, +2 Căn cơ)';
  }

  const next = addDays(state.clock, 1);
  state.clock.year = next.year;
  state.clock.month = next.month;
  state.clock.day = next.day;
  state.clock.dayIndex = toDayIndex(next);
  state.clock.turn = (state.clock.turn || 1) + 1;

  const summary = rewards.map((r) => `+${r.qty} ${findItem(r.itemId)?.nameVi ?? r.itemId}`).join(', ');
  const xpNote = (gXp || extraXp) ? ` · +${gXp + extraXp} EXP công hội` : '';
  return {
    message: `Thu thập quanh ${city?.nameVi ?? 'ngoại ô'}: ${summary}${pathNote}${xpNote} (mệt +${fatigue}).`,
    daysAdvanced: 1,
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
    logChronicle(state, 'Thuê hộ pháp', `Thuê Tán Tu Hộ Pháp bảo vệ lần độ kiếp kế tiếp (+12 Đạo Tâm, ${fee} quan).`);
    return { message: `Đã thuê Tán Tu Hộ Pháp (-${fee} quan)! Lần độ kiếp kế tiếp nhận +12 Đạo Tâm.`, daysAdvanced: 0 };
  }

  if (rawKind !== 'herb' && rawKind !== 'ore') {
    throw new SimError('contract.invalid', 'Chỉ thuê được đội thái dược (herb), khai khoáng (ore) hoặc hộ pháp (escort).');
  }

  const active = state.contracts.filter((x) => x.status === 'active');
  if (active.length >= MAX_ACTIVE_CONTRACTS) {
    throw new SimError('contract.limit', `Tối đa ${MAX_ACTIVE_CONTRACTS} đoàn nhân công hoạt động cùng lúc.`);
  }

  const baseFee = rawKind === 'herb' ? 90 : 130;
  const fee = Math.round(baseFee * mult);
  const cityId = state.player?.currentCityId ?? 1;
  const cityName = findCity(cityId)?.nameVi ?? '';
  chargeLiquid(state, fee, 'CONTRACT.HIRE', `Thuê đội ${rawKind === 'herb' ? 'thái dược' : 'khai khoáng'} tại ${cityName}`, 'economy');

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
    summaryVi: rawKind === 'herb' ? 'Thái dược rừng sâu (4 ngày)' : 'Khai khoáng mạch linh (4 ngày)',
  });
  return { message: `Đã thuê đội ${rawKind === 'herb' ? 'thái dược' : 'khai khoáng'} (-${fee} quan). Hàng sẽ giao về ${cityName} sau 4 ngày!`, daysAdvanced: 0 };
}

export function tickGuildDays(state, days) {
  ensureGuildAndFavorState(state);
  const span = Math.max(0, Math.trunc(Number(days) || 0));
  if (span <= 0) return;
  const end = state.clock?.dayIndex ?? 0;
  const start = end - span;

  // Settle hired gatherer contracts
  for (const job of state.contracts) {
    if (job.status !== 'active' || job.finishDay > end) continue;
    const cityName = findCity(job.cityId)?.nameVi ?? '';
    if (job.kind === 'herb') {
      const qty = roll(state, 3, 5);
      const rareId = roll(state, 0, 1) === 0 ? 8 : 22;
      addBagItem(state, job.cityId, 5, qty);
      addBagItem(state, job.cityId, rareId, 1);
      job.summaryVi = `Đã giao ${qty} Dược Thảo + 1 ${findItem(rareId)?.nameVi}`;
    } else {
      const qty = roll(state, 2, 4);
      const rareId = roll(state, 0, 1) === 0 ? 14 : 15;
      addBagItem(state, job.cityId, 13, qty);
      addBagItem(state, job.cityId, rareId, 1);
      job.summaryVi = `Đã giao ${qty} Linh Thạch + 1 ${findItem(rareId)?.nameVi}`;
    }
    job.status = 'completed';
    awardGuildXp(state, 'gatherer_guild', 12);
    logChronicle(state, 'Nhân công giao hàng', `Hợp đồng #${job.id} tại ${cityName}: ${job.summaryVi}.`);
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
      logChronicle(state, 'Bổng lộc công hội', `Nhận ${total} quan bổng lộc từ các công hội.`);
    }
  }
}

export function previewGuildCommand(state, commandId) {
  const [verb, arg] = String(commandId ?? '').split(':');
  const mult = workerFeeDiscountMult(state);
  if (verb === 'join_guild') {
    const g = findGuild(arg);
    return g ? `Gia nhập ${g.nameVi} (${g.joinFee} quan): ${g.perkVi}` : 'Không có công hội này.';
  }
  if (verb === 'promote_guild') {
    const g = findGuild(arg);
    if (!g) return 'Không có công hội này.';
    const m = state.guilds?.memberships?.[g.code];
    const next = m ? Math.min(6, m.rank + 1) : 1;
    return `Khảo hạch ${g.ranks[next]} cần ${GUILD_RANK_XP[next]} EXP và cảnh giới bậc ${GUILD_RANK_REALM[next]}.`;
  }
  if (verb === 'gather') {
    return `Thu thập ${arg === 'herb' ? 'dược thảo' : arg === 'ore' ? 'linh khoáng' : 'cổ vật'} (1 ngày, -12 thể lực).`;
  }
  if (verb === 'hire_gatherer') {
    const base = arg === 'herb' ? 90 : 130;
    return `Thuê đội ${arg === 'herb' ? 'thái dược' : 'khai khoáng'} 4 ngày (${Math.round(base * mult)} quan).`;
  }
  if (verb === 'hire_escort') {
    return `Thuê Tán Tu Hộ Pháp độ kiếp (${Math.round(260 * mult)} quan, +12 Đạo Tâm lần tới).`;
  }
  return '';
}

export function executeGuildCommand(state, commandId) {
  const [verb, arg] = String(commandId ?? '').split(':');
  if (verb === 'join_guild') return joinGuild(state, arg);
  if (verb === 'promote_guild') return promoteGuild(state, arg);
  if (verb === 'gather') return gatherMaterials(state, arg);
  if (verb === 'hire_gatherer') return hireContract(state, arg);
  if (verb === 'hire_escort') return hireContract(state, 'escort');
  throw new SimError('guild.unknown_command', `Lệnh công hội không hợp lệ: ${commandId}`);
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
      ? [{ id: `join_guild:${g.code}`, label: 'Nhập hội', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${g.joinFee} quan` }]
      : rank < 6
        ? [{ id: `promote_guild:${g.code}`, label: 'Khảo hạch thăng bậc', kind: xp >= needXp ? 'Primary' : 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${xp}/${needXp} EXP` }]
        : [];
    return {
      cells: [
        g.nameVi,
        m ? g.ranks[rank] : 'Chưa gia nhập',
        m ? (rank < 6 ? `${xp}/${needXp} EXP` : 'Viên mãn') : `${g.joinFee} quan`,
        m ? `${g.stipendPerRank * rank} quan/tháng` : g.roleVi,
      ],
      commands,
      title: `${g.nameVi} · ${g.roleVi}`,
      details: [
        { label: 'Quyền lợi', value: g.perkVi },
        { label: 'Yêu cầu thăng bậc kế', value: rank < 6 ? `${needXp} EXP & Cảnh giới bậc ${GUILD_RANK_REALM[nextRank]}` : 'Đã đạt đỉnh' },
      ],
      rarityHint: rank >= 5 ? 'legendary' : rank >= 3 ? 'epic' : m ? 'rare' : 'common',
      isMuted: !m,
    };
  });

  const gatherFeeHerb = Math.round(90 * mult);
  const gatherFeeOre = Math.round(130 * mult);
  const escortFee = Math.round(260 * mult);

  const gatherRows = [
    {
      cells: ['Thái Dược (Linh Thảo)', 'Dược Thảo · Trầm Hương · Linh Trà', '1 ngày · -12 thể lực', 'Tự đi / Thuê 4 ngày'],
      commands: [
        { id: 'gather:herb', label: 'Tự hái', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '1 ngày' },
        { id: 'hire_gatherer:herb', label: 'Thuê đội', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${gatherFeeHerb} quan` },
      ],
      title: 'Khu vực Thái Dược',
      details: [{ label: 'Thưởng công hội', value: '+18 EXP Bách Thảo · +10 EXP Đan Đỉnh' }],
      rarityHint: 'uncommon',
      isMuted: false,
    },
    {
      cells: ['Khai Khoáng (Linh Thạch)', 'Linh Thạch · Hỏa Linh · Huyền Băng', '1 ngày · -12 thể lực', 'Tự đi / Thuê 4 ngày'],
      commands: [
        { id: 'gather:ore', label: 'Tự khai', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '1 ngày' },
        { id: 'hire_gatherer:ore', label: 'Thuê đội', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${gatherFeeOre} quan` },
      ],
      title: 'Mỏ Linh Khoáng',
      details: [{ label: 'Thưởng công hội', value: '+18 EXP Bách Thảo · +10 EXP Thần Binh' }],
      rarityHint: 'rare',
      isMuted: false,
    },
    {
      cells: ['Tầm Bảo Cổ Tích', 'Bùa Hộ Thân · Ngân Ti · Dạ Minh Châu · Hộ Mạch Phù', '1 ngày · -12 thể lực', 'Tự đi thám tra'],
      commands: [
        { id: 'gather:relic', label: 'Tầm bảo', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '1 ngày' },
        { id: 'hire_escort', label: 'Thuê Hộ Pháp', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${escortFee} quan` },
      ],
      title: 'Tầm bảo & Thuê Hộ Pháp',
      details: [{ label: 'Hộ pháp', value: 'Tăng +12 Đạo Tâm cho lần độ kiếp kế tiếp.' }],
      rarityHint: 'epic',
      isMuted: false,
    },
  ];

  const activeContracts = state.contracts.slice(-6).reverse().map((j) => ({
    cells: [
      `#${j.id} · ${j.kind === 'herb' ? 'Thái dược' : 'Khai khoáng'}`,
      findCity(j.cityId)?.nameVi ?? '',
      j.status === 'active' ? `Còn ${Math.max(0, j.finishDay - dayNow)} ngày` : 'Đã giao',
      j.summaryVi,
    ],
    commands: [],
    title: `Hợp đồng #${j.id}`,
    details: [{ label: 'Phí đã trả', value: `${j.fee} quan` }],
    isMuted: j.status !== 'active',
  }));

  const sections = [
    {
      heading: 'Tứ Đại Công Hội (Cấp bậc Nhất – Lục Phẩm)',
      columns: ['Công hội', 'Cấp bậc', 'Tiến độ / Phí', 'Bổng lộc'],
      rows: guildRows,
      viewMode: 'DefaultTable',
    },
    {
      heading: 'Thu Thập Nguyên Liệu & Thuê Nhân Công',
      columns: ['Hoạt động', 'Sản vật', 'Chi phí', 'Hình thức'],
      rows: gatherRows,
      viewMode: 'DefaultTable',
    },
  ];
  if (activeContracts.length > 0) {
    sections.push({
      heading: 'Hợp đồng nhân công đang chạy',
      columns: ['Hợp đồng', 'Giao tại', 'Trạng thái', 'Chi tiết'],
      rows: activeContracts,
      viewMode: 'DefaultTable',
    });
  }
  return sections;
}
