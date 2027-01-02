import { SimError } from '../core/state.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { CITIES, findCity, findContinent, findRoute, findShortestPath, CULTIVATION_TIERS } from '../core/world-data.js';
import { createRng } from '../core/rng.js';
import { clampFinite, logChronicle } from '../core/state-utils.js';
import { ITEMS } from './economy-data.js';

function routeSeaDays(route) {
  const ids = Array.isArray(route?.pathNodeIds) ? route.pathNodeIds : [];
  let seaDays = 0;
  for (let i = 0; i < ids.length - 1; i += 1) {
    const edge = findRoute(ids[i], ids[i + 1]);
    if (edge?.kind === 'sea') seaDays += Number(edge.days) || 0;
  }
  return Math.min(seaDays, Math.max(0, Number(route?.baseDays) || 0));
}

export const SHIP_TIERS = Object.freeze([
  Object.freeze({ level: 0, nameVi: 'Thuyền Mộc', seaSpeedMult: 1, carryBonus: 0, feeDiscountPct: 0, ambushMult: 1, upgradeFee: 0, minRealmTier: 0 }),
  Object.freeze({ level: 1, nameVi: 'Thanh Vân Phảng', seaSpeedMult: 0.85, carryBonus: 30, feeDiscountPct: 10, ambushMult: 0.85, upgradeFee: 400, minRealmTier: 0 }),
  Object.freeze({ level: 2, nameVi: 'Huyền Hải Linh Chu', seaSpeedMult: 0.72, carryBonus: 70, feeDiscountPct: 20, ambushMult: 0.7, upgradeFee: 1200, minRealmTier: 1 }),
  Object.freeze({ level: 3, nameVi: 'Cửu Tiêu Bảo Thuyền', seaSpeedMult: 0.58, carryBonus: 120, feeDiscountPct: 30, ambushMult: 0.5, upgradeFee: 3200, minRealmTier: 2 }),
  Object.freeze({ level: 4, nameVi: 'Thái Hư Tinh Hạm', seaSpeedMult: 0.45, carryBonus: 200, feeDiscountPct: 40, ambushMult: 0.3, upgradeFee: 7500, minRealmTier: 3 })
]);

export const SEA_VOYAGE_EVENTS = Object.freeze([
  Object.freeze({ code: 'sea_market', titleVi: 'Hải thị', noteVi: 'Đèn lồng nối thành dải trên sóng; một thương nhân hải ngoại gửi tặng linh thạch.' }),
  Object.freeze({ code: 'qi_storm', titleVi: 'Bão linh khí', noteVi: 'Mây xoáy hút linh khí, khiến chuyến đi thêm mệt mỏi.' }),
  Object.freeze({ code: 'sunken_wreck', titleVi: 'Cổ thuyền đắm', noteVi: 'Mảnh thuyền cổ trồi lên, để lộ một túi linh thạch còn nguyên.' }),
  Object.freeze({ code: 'overseas_caravan', titleVi: 'Thương đoàn hải ngoại', noteVi: 'Đoàn buôn vượt biển chia sẻ một phần hàng hóa quý.' }),
  Object.freeze({ code: 'mist_drift', titleVi: 'Lưu sa mê vụ', noteVi: 'Sương mù cuốn con thuyền lệch khỏi hải trình và bào mòn thể lực.' }),
  Object.freeze({ code: 'sea_beast', titleVi: 'Hải thú chặn lối', noteVi: 'Hải thú khổng lồ lướt qua mạn thuyền, để lại sóng dữ và mệt mỏi.' }),
  Object.freeze({ code: 'spirit_tide', titleVi: 'Linh triều thuận gió', noteVi: 'Linh triều nâng cánh buồm, giúp thân thể hồi phục đôi chút.' }),
  Object.freeze({ code: 'wild_isle_herb', titleVi: 'Đảo hoang kỳ thảo', noteVi: 'Con thuyền ghé một đảo nhỏ và hái được một phần linh thảo.' })
]);

const safeDay = (state) => Math.max(0, Math.trunc(Number(state?.clock?.dayIndex) || 0));
const seedFor = (...parts) => {
  let hash = 2166136261;
  for (const char of parts.join('|')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
};
const realmTier = (state) => clampFinite(Math.trunc(Number(state?.cultivation?.realmTier) || 0), 0, CULTIVATION_TIERS.length - 1);

export function ensureMaritimeState(state) {
  if (!state.maritime || typeof state.maritime !== 'object' || Array.isArray(state.maritime)) {
    state.maritime = { shipLevel: 0, activeContract: null, completedCount: 0, totalProfit: 0, lastEventDay: -1 };
  }
  const maritime = state.maritime;
  maritime.shipLevel = clampFinite(Math.trunc(Number(maritime.shipLevel) || 0), 0, SHIP_TIERS.length - 1);
  maritime.activeContract ??= null;
  maritime.completedCount = Math.max(0, Math.trunc(Number(maritime.completedCount) || 0));
  maritime.totalProfit = Math.max(0, Number(maritime.totalProfit) || 0);
  maritime.lastEventDay = Number.isInteger(Number(maritime.lastEventDay)) ? Number(maritime.lastEventDay) : -1;
  return maritime;
}

export function getShipProfile(state) {
  const level = clampFinite(Math.trunc(Number(state?.maritime?.shipLevel) || 0), 0, SHIP_TIERS.length - 1);
  const { nameVi, seaSpeedMult, carryBonus, feeDiscountPct, ambushMult, upgradeFee, minRealmTier } = SHIP_TIERS[level];
  return { level, nameVi, seaSpeedMult, carryBonus, feeDiscountPct, ambushMult, upgradeFee, minRealmTier };
}

export function getCrossContinentBonusPct(fromCity, toCity) {
  const from = typeof fromCity === 'object' ? fromCity : findCity(fromCity);
  const to = typeof toCity === 'object' ? toCity : findCity(toCity);
  if (!from || !to) return 0;
  const fromContinent = from.continent ?? from.continentCode ?? from.continentId;
  const toContinent = to.continent ?? to.continentCode ?? to.continentId;
  if (fromContinent == null || toContinent == null || String(fromContinent) === String(toContinent)) return 0;
  const distance = Math.hypot((Number(from.x) || 0) - (Number(to.x) || 0), (Number(from.y) || 0) - (Number(to.y) || 0));
  return clampFinite(Math.round(15 + Math.min(45, distance / 120)), 15, 60);
}

export function rollSeaVoyageEvent(state, origin, dest, quote) {
  if (!(Number(quote?.seaDays) > 0 || quote?.modeKey === 'boat')) return null;
  const day = safeDay(state);
  if (state?.maritime?.lastEventDay === day) return null;
  const differentContinents = origin?.continent != null && dest?.continent != null && String(origin.continent) !== String(dest.continent);
  const guaranteed = differentContinents && Number(quote?.seaDays ?? 0) >= 3;
  const rng = createRng(seedFor(state?.rngState ?? 'sea', day, origin?.id ?? origin?.nameVi, dest?.id ?? dest?.nameVi, quote?.seaDays, quote?.modeKey));
  if (!guaranteed && rng.next() >= (differentContinents || Number(quote?.seaDays) >= 3 ? 0.65 : 0.4)) return null;
  const event = rng.pick(SEA_VOYAGE_EVENTS);
  const maritime = ensureMaritimeState(state);
  maritime.lastEventDay = day;
  if (event.code === 'sea_market' || event.code === 'sunken_wreck' || event.code === 'overseas_caravan') {
    const amount = event.code === 'sunken_wreck' ? 80 : event.code === 'overseas_caravan' ? 60 : 40;
    payLiquid(state, amount, 'maritime.voyage', event.titleVi, 'maritime');
  } else if (event.code === 'qi_storm') {
    state.cultivation ??= {};
    state.cultivation.spiritQi = Math.max(0, (Number(state.cultivation.spiritQi) || 0) - 4);
    state.player.fatigue = Math.min(100, (Number(state.player.fatigue) || 0) + 5);
  } else if (event.code === 'mist_drift' || event.code === 'sea_beast') {
    state.player.fatigue = Math.min(100, (Number(state.player.fatigue) || 0) + 4);
  } else if (event.code === 'spirit_tide') {
    state.player.fatigue = Math.max(0, (Number(state.player.fatigue) || 0) - 6);
  } else if (event.code === 'wild_isle_herb') {
    const herb = ITEMS.find((item) => item.category === 'herb') ?? ITEMS.find((item) => item.category === 'material');
    const bagCityId = Number(dest?.id ?? state?.player?.currentCityId ?? 1);
    if (herb && state?.bag && typeof state.bag === 'object') {
      state.bag[bagCityId] ??= {};
      state.bag[bagCityId][herb.id] = (Number(state.bag[bagCityId][herb.id]) || 0) + 1;
    }
  }
  return { code: event.code, titleVi: event.titleVi, noteVi: event.noteVi };
}

export function listMaritimeContracts(state) {
  const from = findCity(Number(state?.player?.currentCityId));
  if (!from) return [];
  const homeContinent = from.continent ?? from.continentCode ?? from.continentId;
  const destinations = CITIES.filter((city) => city.id !== from.id && (city.continent ?? city.continentCode ?? city.continentId) != null && String(city.continent ?? city.continentCode ?? city.continentId) !== String(homeContinent));
  if (!destinations.length) return [];
  const rng = createRng(seedFor(state?.rngState ?? 'contracts', safeDay(state), from.id));
  const goods = ITEMS.filter((item) => ['trade', 'herb', 'material'].includes(item.category));
  const pool = goods.length ? goods : ITEMS.filter((item) => Number(item.basePrice) > 0);
  if (!pool.length) return [];
  const contracts = [];
  const usedCities = new Set();
  for (let index = 0; index < 3; index += 1) {
    const available = destinations.filter((city) => !usedCities.has(city.id));
    const to = rng.pick(available.length ? available : destinations);
    usedCities.add(to.id);
    const item = rng.pick(pool);
    const quantity = 2 + rng.nextInt(0, 5);
    const baseReward = Math.max(60, Math.round((Number(item.basePrice) || 30) * quantity * 2.2));
    const bonusPct = getCrossContinentBonusPct(from, to);
    const route = findShortestPath(from.id, to.id);
    const seaDays = routeSeaDays(route);
    const continent = findContinent(to.continent ?? to.continentCode ?? to.continentId);
    contracts.push({
      id: `sea-${safeDay(state)}-${from.id}-${to.id}-${item.id}-${index}`,
      fromCityId: from.id,
      toCityId: to.id,
      toCityNameVi: to.nameVi,
      continentNameVi: continent?.nameVi ?? to.continentNameVi ?? 'Ngoại vực',
      itemId: item.id,
      itemNameVi: item.nameVi,
      quantity,
      baseReward,
      bonusPct,
      totalReward: Math.round(baseReward * (1 + bonusPct / 100)),
      expiresDay: safeDay(state) + Math.max(20, Math.round((Number(route?.baseDays) || 8) + seaDays + 10))
    });
  }
  return contracts;
}

function contractLabel(contract) {
  return `${contract.quantity} ${contract.itemNameVi} đến ${contract.toCityNameVi}`;
}

export function previewMaritimeCommand(state, commandId) {
  const id = String(commandId ?? '');
  if (id === 'maritime:upgrade_ship') {
    const ship = getShipProfile(state);
    const next = SHIP_TIERS[ship.level + 1];
    if (!next) return 'Linh Chu đã đạt cấp tối đa.';
    if (realmTier(state) < next.minRealmTier) return `Cần cảnh giới ${CULTIVATION_TIERS[next.minRealmTier]?.nameVi ?? 'cao hơn'} để nâng cấp Linh Chu.`;
    return `Nâng lên ${next.nameVi} với phí ${next.upgradeFee} linh thạch.`;
  }
  if (id.startsWith('maritime:accept:')) {
    if (state?.maritime?.activeContract) return 'Hãy hoàn tất hoặc hủy khế ước đang nhận trước.';
    const contract = listMaritimeContracts(state).find((entry) => entry.id === id.slice('maritime:accept:'.length));
    if (!contract) return 'Khế ước hải thương không còn hiệu lực; hãy làm mới danh sách.';
    return `Nhận khế ước: ${contractLabel(contract)}; thù lao ${contract.totalReward} linh thạch.`;
  }
  if (id === 'maritime:deliver') {
    const contract = state?.maritime?.activeContract;
    if (!contract) return 'Hiện không có khế ước hải thương để giao.';
    if (Number(state?.player?.currentCityId) !== Number(contract.toCityId)) return `Cần đến ${contract.toCityNameVi ?? 'thành đích'} để giao hàng.`;
    if (safeDay(state) > Number(contract.expiresDay)) return 'Khế ước đã quá hạn và không thể giao hàng.';
    return `Giao ${contractLabel(contract)} và nhận ${contract.totalReward} linh thạch.`;
  }
  if (id === 'maritime:abandon') {
    if (!state?.maritime?.activeContract) return 'Hiện không có khế ước hải thương để hủy.';
    return `Hủy khế ước ${state.maritime.activeContract.itemNameVi} đến ${state.maritime.activeContract.toCityNameVi}.`;
  }
  throw new SimError('maritime.invalid_command', 'Lệnh hải trình không hợp lệ.');
}

function assertMaritimeCommand(state, id) {
  if (id === 'maritime:upgrade_ship') {
    const ship = getShipProfile(state);
    const next = SHIP_TIERS[ship.level + 1];
    if (!next) throw new SimError('maritime.max_level', 'Linh Chu đã đạt cấp tối đa.');
    if (realmTier(state) < next.minRealmTier) throw new SimError('maritime.realm_required', 'Chưa đủ cảnh giới để nâng cấp Linh Chu.');
    return;
  }
  if (id.startsWith('maritime:accept:')) {
    if (state?.maritime?.activeContract) throw new SimError('maritime.contract_active', 'Đang có khế ước hải thương.');
    if (!listMaritimeContracts(state).some((entry) => entry.id === id.slice('maritime:accept:'.length))) {
      throw new SimError('maritime.contract_missing', 'Khế ước hải thương không còn hiệu lực.');
    }
    return;
  }
  if (id === 'maritime:deliver') {
    const contract = state?.maritime?.activeContract;
    if (!contract) throw new SimError('maritime.no_contract', 'Hiện không có khế ước hải thương để giao.');
    if (Number(state?.player?.currentCityId) !== Number(contract.toCityId)) throw new SimError('maritime.wrong_city', 'Chưa đến thành đích để giao hàng.');
    if (safeDay(state) > Number(contract.expiresDay)) throw new SimError('maritime.expired', 'Khế ước đã quá hạn.');
    return;
  }
  if (id === 'maritime:abandon' && !state?.maritime?.activeContract) {
    throw new SimError('maritime.no_contract', 'Hiện không có khế ước hải thương để hủy.');
  }
}

export function executeMaritimeCommand(state, commandId) {
  const id = String(commandId ?? '');
  if (id === 'maritime:upgrade_ship') {
    assertMaritimeCommand(state, id);
    const maritime = ensureMaritimeState(state);
    const next = SHIP_TIERS[maritime.shipLevel + 1];
    chargeLiquid(state, next.upgradeFee, 'maritime.ship_upgrade', `Nâng cấp ${next.nameVi}`, 'maritime');
    maritime.shipLevel = next.level;
    const message = `Linh Chu đã nâng cấp thành ${next.nameVi}.`;
    logChronicle(state, 'Nâng cấp Linh Chu', message);
    return { ok: true, message, daysAdvanced: 0 };
  }
  if (id.startsWith('maritime:accept:')) {
    assertMaritimeCommand(state, id);
    const contract = listMaritimeContracts(state).find((entry) => entry.id === id.slice('maritime:accept:'.length));
    ensureMaritimeState(state).activeContract = { ...contract };
    const message = `Đã nhận khế ước: ${contractLabel(contract)}.`;
    logChronicle(state, 'Nhận khế ước hải thương', message);
    return { ok: true, message, daysAdvanced: 0 };
  }
  if (id === 'maritime:deliver') {
    assertMaritimeCommand(state, id);
    const maritime = ensureMaritimeState(state);
    const contract = maritime.activeContract;
    const payout = contract.totalReward;
    payLiquid(state, payout, 'maritime.contract', `Giao khế ước: ${contract.itemNameVi}`, 'maritime');
    maritime.completedCount += 1;
    maritime.totalProfit += payout;
    maritime.activeContract = null;
    const message = `Đã giao hàng và nhận ${payout} linh thạch.`;
    logChronicle(state, 'Hoàn thành khế ước hải thương', message);
    return { ok: true, message, daysAdvanced: 0 };
  }
  if (id === 'maritime:abandon') {
    assertMaritimeCommand(state, id);
    ensureMaritimeState(state).activeContract = null;
    return { ok: true, message: 'Đã hủy khế ước hải thương.', daysAdvanced: 0 };
  }
  throw new SimError('maritime.invalid_command', 'Lệnh hải trình không hợp lệ.');
}

export function renderMaritimeSection(state) {
  const ship = getShipProfile(state);
  const next = SHIP_TIERS[ship.level + 1] ?? null;
  const rows = [{
    key: 'maritime:ship',
    cells: [
      'Linh Chu',
      `${ship.nameVi} · Cấp ${ship.level}`,
      `Biển ×${ship.seaSpeedMult} · tải +${ship.carryBonus}`,
      next ? `Phí ${next.upgradeFee} linh thạch` : 'Đã đạt tối đa',
    ],
    title: `${ship.nameVi} (Cấp ${ship.level})`,
    subtitle: `Giảm phí ${ship.feeDiscountPct}% · Giảm cướp biển`,
    details: [
      { label: 'Tốc độ hải lộ', value: `×${ship.seaSpeedMult}` },
      { label: 'Khoang hàng', value: `+${ship.carryBonus} đv` },
      { label: 'Giảm lộ phí', value: `${ship.feeDiscountPct}%` },
    ],
    tags: ['trade'],
    commands: next ? [{
      id: 'maritime:upgrade_ship',
      label: `Nâng cấp ${next.nameVi}`,
      kind: 'Primary',
      requiresQuantity: false,
      hasPreview: true,
      cost: `${next.upgradeFee} linh thạch`,
    }] : [],
  }];
  const active = state?.maritime?.activeContract;
  if (active) {
    const atDestination = Number(state?.player?.currentCityId) === Number(active.toCityId);
    rows.push({
      key: `maritime:active:${active.id}`,
      cells: [
        'Khế ước đang giữ',
        contractLabel(active),
        `${active.totalReward} linh thạch`,
        atDestination ? 'Có thể giao hàng' : `Đến ${active.toCityNameVi}`,
      ],
      title: `Khế ước: ${active.itemNameVi}`,
      subtitle: `${contractLabel(active)} · ${active.continentNameVi ?? ''}`,
      details: [
        { label: 'Đích đến', value: active.toCityNameVi },
        { label: 'Thù lao', value: `${active.totalReward} linh thạch (+${active.bonusPct}%)` },
        { label: 'Hạn giao', value: `Ngày ${active.expiresDay}` },
      ],
      tags: ['trade'],
      commands: [
        ...(atDestination ? [{
          id: 'maritime:deliver',
          label: 'Giao hàng',
          kind: 'Primary',
          requiresQuantity: false,
          hasPreview: true,
          cost: `+${active.totalReward} linh thạch`,
        }] : []),
        {
          id: 'maritime:abandon',
          label: 'Hủy khế ước',
          kind: 'Secondary',
          requiresQuantity: false,
          hasPreview: true,
        },
      ],
    });
  } else {
    for (const contract of listMaritimeContracts(state)) {
      rows.push({
        key: `maritime:contract:${contract.id}`,
        cells: [
          'Hải thương',
          `${contractLabel(contract)} · ${contract.continentNameVi}`,
          `${contract.totalReward} linh thạch (+${contract.bonusPct}%)`,
          `Hạn ngày ${contract.expiresDay}`,
        ],
        title: `${contract.itemNameVi} → ${contract.toCityNameVi}`,
        subtitle: `${contract.continentNameVi} · Thưởng liên lục địa +${contract.bonusPct}%`,
        details: [
          { label: 'Số lượng', value: `${contract.quantity}` },
          { label: 'Thù lao', value: `${contract.totalReward} linh thạch` },
          { label: 'Hạn giao', value: `Ngày ${contract.expiresDay}` },
        ],
        tags: ['trade'],
        commands: [{
          id: `maritime:accept:${contract.id}`,
          label: 'Nhận khế ước',
          kind: 'Secondary',
          requiresQuantity: false,
          hasPreview: true,
          cost: `→ ${contract.toCityNameVi}`,
        }],
      });
    }
  }
  return {
    heading: 'Hải Trình & Linh Chu Viễn Dương',
    columns: ['Hạng mục', 'Tuyến / Chi tiết', 'Thưởng / Phí', 'Trạng thái'],
    viewMode: 'DefaultTable',
    rows,
  };
}
