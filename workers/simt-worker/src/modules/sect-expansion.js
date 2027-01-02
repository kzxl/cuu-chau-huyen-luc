import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { SimError } from '../core/state.js';
import { CITIES, continentOfCityId, findCity, findContinent } from '../core/world-data.js';
import { createRng } from '../core/rng.js';
import { logChronicle } from '../core/state-utils.js';
import { computeCombatBreakdown } from './character-power.js';

const BRANCH_CAP = 6;

export function ensureSectExpansionState(state) {
  if (!state.sectExpansion || typeof state.sectExpansion !== 'object') {
    state.sectExpansion = { branches: [], lastCollectDay: -1, tourneyHistory: [] };
  }
  if (!Array.isArray(state.sectExpansion.branches)) state.sectExpansion.branches = [];
  if (!Array.isArray(state.sectExpansion.tourneyHistory)) state.sectExpansion.tourneyHistory = [];
  if (!Number.isFinite(Number(state.sectExpansion.lastCollectDay))) state.sectExpansion.lastCollectDay = -1;
  return state.sectExpansion;
}

function dayIndex(state) {
  return Number(state?.clock?.dayIndex ?? state?.dayIndex ?? state?.day ?? 0) || 0;
}

function homeContinent(state) {
  const homeCityId = state?.player?.homeCityId ?? state?.cultivation?.foundationCityId ?? 1;
  return continentOfCityId(homeCityId) ?? continentOfCityId(1);
}

function parseCommand(commandId) {
  const text = String(commandId ?? '');
  const branch = /^sect_exp:found_branch:(\d+)$/.exec(text);
  if (branch && Number.isSafeInteger(Number(branch[1]))) return { action: 'found_branch', cityId: Number(branch[1]) };
  if (text === 'sect_exp:collect_branches') return { action: 'collect_branches' };
  if (text === 'sect_exp:tourney_enter') return { action: 'tourney_enter' };
  throw new SimError('sect_exp.unknown_command', `Lệnh Phân Đàn không hợp lệ: ${text}`);
}

function validateBranch(state, cityId) {
  const city = findCity(cityId);
  if (!city) throw new SimError('sect_exp.city_not_found', 'Không tìm thấy thành cần lập Phân Đàn.');
  const expansion = state?.sectExpansion;
  const branches = Array.isArray(expansion?.branches) ? expansion.branches : [];
  if (continentOfCityId(cityId) === homeContinent(state)) throw new SimError('sect_exp.not_overseas', 'Phân Đàn phải đặt ngoài châu lục quê nhà.');
  if (branches.length >= BRANCH_CAP) throw new SimError('sect_exp.branch_cap', 'Tông môn đã đạt giới hạn 6 Phân Đàn.');
  if (branches.some((branch) => Number(branch.cityId) === cityId)) throw new SimError('sect_exp.duplicate', 'Thành này đã có Phân Đàn.');
  if ((Number(state?.cultivation?.realmTier) || 0) < 2 && (Number(state?.court?.officeRank) || 0) < 2) {
    throw new SimError('sect_exp.requirement', 'Cần đạt cảnh giới bậc 2 hoặc chức vị bậc 2 để lập Phân Đàn.');
  }
  return `Lập Phân Đàn tại ${city.nameVi}: phí ${300 + branches.length * 150} linh thạch.`;
}

function previewBranch(state, cityId) {
  const city = findCity(cityId);
  if (!city) return 'Không tìm thấy thành cần lập Phân Đàn.';
  const expansion = state?.sectExpansion;
  const branches = Array.isArray(expansion?.branches) ? expansion.branches : [];
  if (continentOfCityId(cityId) === homeContinent(state)) return 'Phân Đàn phải đặt ngoài châu lục quê nhà.';
  if (branches.length >= BRANCH_CAP) return `Tông môn đã đạt giới hạn ${BRANCH_CAP} Phân Đàn.`;
  if (branches.some((branch) => Number(branch.cityId) === cityId)) return `Thành ${city.nameVi} đã có Phân Đàn.`;
  const fee = 300 + branches.length * 150;
  if ((Number(state?.cultivation?.realmTier) || 0) < 2 && (Number(state?.court?.officeRank) || 0) < 2) {
    return `Lập Phân Đàn tại ${city.nameVi}: cần đạt cảnh giới bậc 2 hoặc chức vị bậc 2 (phí ${fee} linh thạch).`;
  }
  return `Lập Phân Đàn tại ${city.nameVi}: phí ${fee} linh thạch.`;
}

export function previewSectExpansionCommand(state, commandId) {
  const parsed = parseCommand(commandId);
  const expansion = state?.sectExpansion;
  const branches = Array.isArray(expansion?.branches) ? expansion.branches : [];
  if (parsed.action === 'found_branch') return previewBranch(state, parsed.cityId);
  if (parsed.action === 'collect_branches') {
    if (!branches.length) return 'Chưa có Phân Đàn để thu lợi.';
    const last = Number(expansion?.lastCollectDay ?? -1);
    if (last >= 0 && dayIndex(state) - last < 5) return `Cần chờ thêm ${5 - (dayIndex(state) - last)} ngày mới có thể thu lợi Phân Đàn.`;
    const elapsed = last < 0 ? 5 : dayIndex(state) - last;
    const amount = Math.min(2000, Math.round(branches.length * (45 + Math.min(30, elapsed) * 6)));
    return `Thu lợi từ ${branches.length} Phân Đàn: nhận ${amount} linh thạch và ${branches.length} danh vọng.`;
  }
  const city = findCity(state?.player?.currentCityId ?? 1);
  if (!city) throw new SimError('sect_exp.city_not_found', 'Không tìm thấy thành hiện tại để dự Đại Hội.');
  return `Dự Đại Hội Châu Lục tại ${city.nameVi}: thi đấu 3 vòng, thưởng theo số trận thắng.`;
}

function opponentPower(npc) {
  return Math.max(12, (Number(npc?.realmTier) || 0) * 32 + (Number(npc?.subStage) || 0) * 9 + Math.round((Number(npc?.talent ?? 50) || 0) / 4) + Math.round((Number(npc?.bonusPower) || 0) / 3));
}

function tournamentOpponents(state, continent, rng) {
  const population = Array.isArray(state?.worldSim?.dynamicNpcs) ? state.worldSim.dynamicNpcs : [];
  const rivals = population.filter((npc) => npc?.alive && continentOfCityId(npc.cityId) === continent)
    .sort((a, b) => opponentPower(b) - opponentPower(a) || Number(a.id) - Number(b.id)).slice(0, 3)
    .map((npc) => ({ name: npc.nameVi ?? 'Tu sĩ lưu lạc', power: opponentPower(npc) }));
  while (rivals.length < 3) {
    const tier = Math.max(0, Number(state?.cultivation?.realmTier) || 0);
    const scale = 0.78 + rivals.length * 0.13;
    rivals.push({ name: `Thiên tài bản địa ${rivals.length + 1}`, power: Math.max(12, Math.round((tier * 32 + 45) * scale)) });
  }
  return rivals;
}

export function executeSectExpansionCommand(state, commandId) {
  const parsed = parseCommand(commandId);
  const expansion = ensureSectExpansionState(state);
  const today = dayIndex(state);
  if (parsed.action === 'found_branch') {
    const message = validateBranch(state, parsed.cityId);
    const city = findCity(parsed.cityId);
    const fee = 300 + expansion.branches.length * 150;
    chargeLiquid(state, fee, 'SECT_EXP.FOUND_BRANCH', `Lập Phân Đàn tại ${city.nameVi}`, 'sect_expansion');
    expansion.branches.push({ cityId: city.id, cityNameVi: city.nameVi, continent: continentOfCityId(city.id), foundedDay: today, tier: 1 });
    logChronicle(state, 'Lập Phân Đàn', `Tông môn lập Phân Đàn tại ${city.nameVi}, mở rộng thế lực ra ngoài châu lục quê nhà.`, city.id);
    return { ok: true, message, daysAdvanced: 0 };
  }
  if (parsed.action === 'collect_branches') {
    if (!expansion.branches.length) throw new SimError('sect_exp.no_branches', 'Chưa có Phân Đàn để thu lợi.');
    const last = Number(expansion.lastCollectDay);
    if (last >= 0 && today - last < 5) throw new SimError('sect_exp.cooldown', 'Cần chờ đủ 5 ngày giữa hai lần thu lợi.');
    const elapsed = last < 0 ? 5 : today - last;
    const amount = Math.min(2000, Math.round(expansion.branches.length * (45 + Math.min(30, elapsed) * 6)));
    payLiquid(state, amount, 'SECT_EXP.COLLECT_BRANCHES', 'Thu lợi từ các Phân Đàn', 'sect_expansion');
    state.player.fame = (Number(state.player?.fame) || 0) + expansion.branches.length;
    expansion.lastCollectDay = today;
    logChronicle(state, 'Thu lợi Phân Đàn', `Các Phân Đàn gửi về ${amount} linh thạch; danh vọng tăng ${expansion.branches.length}.`);
    return { ok: true, message: `Đã thu ${amount} linh thạch và nhận ${expansion.branches.length} danh vọng.`, daysAdvanced: 0 };
  }
  const city = findCity(state?.player?.currentCityId ?? 1);
  if (!city) throw new SimError('sect_exp.city_not_found', 'Không tìm thấy thành hiện tại để dự Đại Hội.');
  const continent = continentOfCityId(city.id);
  const seed = ((today * 73856093) ^ (Number(city.id) * 19349663) ^ 0x51ec7) >>> 0;
  const rng = createRng(seed || 1);
  const playerPower = computeCombatBreakdown(state).total;
  const opponents = tournamentOpponents(state, continent, rng);
  let wins = 0;
  const rounds = opponents.map((opponent, index) => {
    const jitter = 0.88 + rng.next() * 0.24;
    const won = playerPower >= opponent.power * jitter;
    if (won) wins += 1;
    return { round: index + 1, opponent: opponent.name, opponentPower: opponent.power, won };
  });
  const rewards = [{ liquid: 0, fame: 3 }, { liquid: 80, fame: 5 }, { liquid: 180, fame: 12 }, { liquid: 350, fame: 25, daoInsights: 1 }][wins];
  if (rewards.liquid) payLiquid(state, rewards.liquid, 'SECT_EXP.TOURNEY_REWARD', 'Phần thưởng Đại Hội Châu Lục', 'sect_expansion');
  state.player.fame = (Number(state.player?.fame) || 0) + rewards.fame;
  if (rewards.daoInsights) {
    if (!state.cultivation || typeof state.cultivation !== 'object') state.cultivation = {};
    state.cultivation.daoInsights = (Number(state.cultivation.daoInsights) || 0) + rewards.daoInsights;
  }
  expansion.tourneyHistory.push({ dayIndex: today, cityId: city.id, continent, wins, rounds });
  if (expansion.tourneyHistory.length > 12) expansion.tourneyHistory.splice(0, expansion.tourneyHistory.length - 12);
  logChronicle(state, 'Đại Hội Châu Lục', `Tại ${city.nameVi}, thắng ${wins}/3 vòng; nhận ${rewards.liquid} linh thạch và ${rewards.fame} danh vọng.` , city.id);
  return { ok: true, message: `Đại Hội tại ${city.nameVi}: thắng ${wins}/3 vòng, nhận ${rewards.liquid} linh thạch và ${rewards.fame} danh vọng.`, daysAdvanced: 0, wins, rounds };
}

export function renderSectExpansionSection(state) {
  const expansion = state?.sectExpansion;
  const branches = Array.isArray(expansion?.branches) ? expansion.branches : [];
  const rows = [];
  if (branches.length) {
    rows.push({
      key: 'branches',
      title: `Phân Đàn (${branches.length}/${BRANCH_CAP})`,
      cells: ['Phân Đàn', branches.map((b) => b.cityNameVi ?? findCity(b.cityId)?.nameVi ?? 'Không rõ').join(' · '), `${branches.length} cơ sở`, 'Đang hoạt động'],
      details: [{ label: 'Số lượng', value: `${branches.length}/${BRANCH_CAP}` }],
      commands: [{ id: 'sect_exp:collect_branches', label: 'Thu lợi Phân Đàn', kind: 'Primary', requiresQuantity: false, hasPreview: true }],
    });
  }
  const home = homeContinent(state);
  const founded = new Set(branches.map((b) => Number(b.cityId)));
  const eligible = CITIES.filter((city) => continentOfCityId(city.id) !== home && !founded.has(Number(city.id))).slice(0, Math.max(0, Math.min(4, BRANCH_CAP - branches.length)));
  for (const city of eligible) {
    const continentName = findContinent(continentOfCityId(city.id))?.nameVi ?? continentOfCityId(city.id);
    const fee = 300 + branches.length * 150;
    rows.push({
      key: `branch:${city.id}`,
      title: `Lập Phân Đàn · ${city.nameVi}`,
      cells: ['Lập Phân Đàn', `${city.nameVi} · ${continentName}`, `${fee} linh thạch`, 'Có thể lập'],
      details: [{ label: 'Đại lục', value: continentName }, { label: 'Chi phí', value: `${fee} linh thạch` }],
      commands: [{ id: `sect_exp:found_branch:${city.id}`, label: 'Lập Phân Đàn', kind: 'Secondary', requiresQuantity: false, hasPreview: true }],
    });
  }
  const city = findCity(state?.player?.currentCityId ?? 1);
  rows.push({
    key: 'tourney',
    title: 'Đại Hội Châu Lục',
    cells: ['Đại Hội Châu Lục', city?.nameVi ?? 'Thành hiện tại', 'Thi đấu 3 vòng · thưởng theo thành tích', 'Sẵn sàng'],
    details: [{ label: 'Địa điểm', value: city?.nameVi ?? 'Thành hiện tại' }],
    commands: [{ id: 'sect_exp:tourney_enter', label: 'Dự Đại Hội', kind: 'Primary', requiresQuantity: false, hasPreview: true }],
  });
  return { heading: 'Mở Rộng Tông Môn · Phân Đàn & Đại Hội', columns: ['Hạng mục', 'Địa điểm / Chi tiết', 'Lợi ích / Phí', 'Trạng thái'], viewMode: 'DefaultTable', rows };
}
