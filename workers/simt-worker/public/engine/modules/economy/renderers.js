/** Economy screen renderers: market, warehouse, bank, caravan, farm, professions, and item hub. */
import { formatInt } from '@kzxl/zerojs/text';
import { createRng } from '../../core/rng.js';
import { addDays, formatDateLong, formatDateShort, fromDayIndex, getSeason, toDayIndex } from '../../core/clock.js';
import { chargeLiquid, payLiquid, transferToSafe, withdrawFromSafe } from '../../core/ledger.js';
import { SimError, ensureCultivationState, ensureWorldSimState, syncSubStage } from '../../core/state.js';
import { clampFinite as clamp, logChronicle } from '../../core/state-utils.js';
import { CITIES, CULTIVATION_TIERS, ROUTES, findCity, findShortestPath, getCelestialPhenomenon, getConnectedCityIds } from '../../core/world-data.js';
import { findHero } from '../character-data.js';
import { CATEGORY_VI, ITEMS, RARITY_VI, RECIPES, SEEDS, findItem, isSoldAt, itemGroup } from '../economy-data.js';
import { awardGuildXp, getGuildRank } from '../guilds.js';
import { scaleFatigueGain, scalePillToxicity } from '../constitutions.js';
import { ensureAlchemyState, isRecipeKnown } from '../alchemy-furnace.js';
import { ensureWorkshopState } from '../crafting-workshop.js';

import {
  CHORE_PAY,
  DEBT_CEILING,
  INTEREST_CAP,
  MAX_PLOTS_PER_CITY,
  MAX_SHIPS,
  PLOT_FEE,
  SAFE_INTEREST_CAP,
  SHOWN_DESTINATIONS,
  VAULT_CAPACITY,
  VAULT_FEE,
  cityItemQty,
  cityOf,
  cmd,
  effectHint,
  farmList,
  fatigueAlerts,
  findSeed,
  ingredientText,
  isVaultOpen,
  itemDetails,
  kindOf,
  measurePlot,
  metric,
  realmName,
  row,
  screen,
  shipFee,
  statusLine,
  storedQty,
  storedTotal,
  warehouseOf,
} from './shared.js';
import { getBestExportHint, getCityItemPrice, marketPressureLineVi } from './pricing.js';
import { bestCargo } from './commands.js';

export function renderMarketScreen(state) {
  const city = cityOf(state);
  const rows = [];
  for (const item of ITEMS) {
    const owned = cityItemQty(state, city.id, item.id);
    const isSold = isSoldAt(item, city.id);
    if (!isSold && owned <= 0) continue;
    const price = getCityItemPrice(state, city.id, item);
    const commands = [];
    if (isSold) commands.push({ ...cmd(`buy:${item.id}`, 'Mua', 'Primary', { requiresQuantity: true, cost: `${price.buyPrice} linh thạch/món · 2 ngày` }), isQuick: (state.ledger?.liquid ?? 0) >= price.buyPrice, quickLabel: 'Mua 1', quickCost: `${price.buyPrice} linh thạch · 2 ngày` });
    if (owned > 0) commands.push(cmd(`sell:${item.id}`, 'Bán', isSold ? 'Secondary' : 'Primary', { requiresQuantity: true, cost: `${price.sellPrice} linh thạch/món · 2 ngày` }));
    if (item.effect && owned > 0) commands.push(cmd(`use:${item.id}`, 'Dùng', 'Secondary', { requiresQuantity: true, cost: 'Tức thì' }));
    const hint = getBestExportHint(state, city.id, item);
    rows.push({
      ...row({
        cells: [item.nameVi, kindOf(item), isSold ? String(price.buyPrice) : '—', String(price.sellPrice), String(owned)],
        commands,
        title: item.nameVi,
        details: itemDetails(item, [
          { label: 'Sản địa', value: item.originCityIds.map((id) => findCity(id)?.nameVi || String(id)).join(', ') },
          ...(hint ? [{ label: 'Bán lời nhất', value: `${hint.destCityNameVi} (+${hint.marginPct}%)` }] : [])
        ]),
        tags: [itemGroup(item.category), ...(owned > 0 ? ['owned'] : []), ...(isSold && hint?.marginPct >= 18 ? ['cheap'] : [])],
        iconHint: item.category,
        rarityHint: item.rarity,
        isMuted: owned <= 0 && (state.ledger?.liquid ?? 0) < price.buyPrice
      }),
      key: `item:${item.id}`
    });
  }
  // What the player carries comes first.
  rows.sort((a, b) => Number(b.tags.includes('owned')) - Number(a.tags.includes('owned')));
  const pressureLine = marketPressureLineVi(state, city);
  const alerts = fatigueAlerts(state);
  if (pressureLine) alerts.unshift({ message: pressureLine, level: 'Warning', screenId: 'trade.bazaar' });
  return screen({
    screenId: 'market.stall',
    title: 'Phường Thị',
    statusLine: statusLine(state, city),
    recommendation: 'Mua ở sản địa, bán nơi giá cao. Trân bảo Địa phẩm, Thiên phẩm chỉ bán ở sản địa hoặc lên sàn đấu giá.',
    metrics: [
      metric('Linh thạch', formatInt(state.ledger?.liquid ?? 0), 'Có trong túi', 'Neutral'),
      metric('Giá tại đây', `${city.priceFactorPermille >= 1000 ? '+' : ''}${Math.round((city.priceFactorPermille - 1000) / 10)}%`, 'So với giá gốc', city.priceFactorPermille > 1000 ? 'Warning' : 'Positive'),
      metric('Mùa', getSeason(state.clock.month).label, 'Giá đổi theo mùa và ngày', 'Neutral')
    ],
    alerts,
    sections: [{ heading: 'Hàng ở phường thị', columns: ['Vật phẩm', 'Loại', 'Mua', 'Bán', 'Trong túi'], rows, viewMode: 'ItemGrid' }]
  });
}


export function renderWarehouseScreen(state) {
  const city = cityOf(state);
  const vault = warehouseOf(state, city.id, false);
  const isOpen = isVaultOpen(state, city.id);
  const used = storedTotal(vault);
  const capacity = vault?.capacity ?? VAULT_CAPACITY;
  const rows = [];
  for (const item of ITEMS) {
    const inBag = cityItemQty(state, city.id, item.id);
    const stored = storedQty(vault, item.id);
    if (stored <= 0 && (inBag <= 0 || !isOpen)) continue;
    const commands = [];
    if (isOpen && inBag > 0) commands.push(cmd(`store:${item.id}`, 'Cất vào', 'Primary', { requiresQuantity: true, cost: 'Tức thì' }));
    if (stored > 0) commands.push(cmd(`take:${item.id}`, 'Lấy ra', 'Secondary', { requiresQuantity: true, cost: 'Tức thì' }));
    rows.push({
      ...row({
        cells: [item.nameVi, String(stored), String(inBag)],
        commands,
        title: item.nameVi,
        details: itemDetails(item),
        iconHint: item.category,
        rarityHint: item.rarity
      }),
      key: `vault:${item.id}`,
      isMore: stored <= 0
    });
  }
  return screen({
    screenId: 'market.warehouse',
    title: 'Tàng Bảo Các',
    statusLine: statusLine(state, city),
    recommendation: '',
    metrics: [
      metric('Tàng Bảo Các', isOpen ? `${used}/${capacity}` : 'Chưa mở', city.nameVi, isOpen ? 'Positive' : 'Neutral'),
      metric('Linh thạch', formatInt(state.ledger?.liquid ?? 0), 'Có trong túi', 'Neutral')
    ],
    alerts: fatigueAlerts(state),
    commands: isOpen ? [] : [cmd('rent', 'Mở Tàng Bảo Các', 'Secondary', { cost: `${VAULT_FEE} linh thạch · 1 ngày` })],
    sections: [{
      heading: `Tàng Bảo Các · ${city.nameVi}${isOpen ? ` (${used}/${capacity})` : ''}`,
      columns: ['Vật phẩm', 'Trong các', 'Trong túi'],
      rows,
      emptyText: isOpen
        ? 'Các còn trống. Đồ cất ở đây không tính vào sức mang khi lên đường.'
        : 'Chưa mở. Nơi cất vật phẩm lại thành này khi lên đường, miễn phí ở thành đặt động phủ.',
      moreLabel: 'Đồ trong túi có thể cất',
      viewMode: 'DefaultTable'
    }]
  });
}

export function renderBankScreen(state) {
  const city = cityOf(state);
  const liquid = state.ledger?.liquid ?? 0;
  const safe = state.ledger?.safe ?? 0;
  const debt = state.bank?.debt ?? 0;
  const limit = state.bank?.creditLimit ?? 1500;
  const room = Math.max(0, limit - debt);
  const storeCommands = [];
  if (liquid > 0) {
    storeCommands.push(
      cmd('deposit:all', 'Cất hết', 'Secondary', { cost: 'Tức thì' }),
      cmd('deposit', 'Cất vào', 'Primary', { requiresQuantity: true, cost: 'Tức thì' })
    );
  }
  if (safe > 0) {
    storeCommands.push(
      cmd('withdraw:all', 'Lấy hết', 'Secondary', { cost: 'Tức thì' }),
      cmd('withdraw', 'Lấy ra', 'Secondary', { requiresQuantity: true, cost: 'Tức thì' })
    );
  }
  const loanCommands = [];
  if (room > 0) loanCommands.push(cmd('borrow', 'Mượn', 'Secondary', { requiresQuantity: true, cost: 'Lãi đầu tháng' }));
  if (debt > 0) {
    loanCommands.push(
      cmd('repay:all', 'Trả hết', 'Primary', { cost: `${debt} linh thạch` }),
      cmd('repay', 'Trả bớt', 'Secondary', { requiresQuantity: true, cost: 'Tức thì' })
    );
  }
  return screen({
    screenId: 'market.bank',
    title: 'Linh Khố',
    statusLine: statusLine(state, city),
    recommendation: '',
    metrics: [
      metric('Trong túi', liquid, 'Tiêu được ngay', 'Neutral'),
      metric('Linh khố', safe, 'Đã cất', safe > 0 ? 'Positive' : 'Neutral'),
      metric('Nợ Vạn Bảo Lâu', debt, `Hạn mức ${limit}`, debt > 0 ? 'Warning' : 'Neutral')
    ],
    alerts: fatigueAlerts(state),
    sections: [
      {
        heading: 'Linh khố',
        columns: ['Khố', 'Trong khố', 'Trong túi'],
        rows: [{
          ...row({
            cells: ['Linh khố', `${formatInt(safe)} linh thạch`, `${formatInt(liquid)} linh thạch`],
            commands: storeCommands,
            title: 'Linh thạch cất giữ',
            details: [
              { label: 'An toàn', value: 'Linh thạch trong khố không bị cướp đường lấy mất.' },
              { label: 'Dưỡng linh', value: `Mỗi đầu tháng sinh thêm 0,5%, nhiều nhất ${SAFE_INTEREST_CAP} linh thạch.` }
            ]
          }),
          key: 'spirit-stones'
        }],
        viewMode: 'DefaultTable'
      },
      {
        heading: 'Vạn Bảo Lâu ứng linh thạch',
        columns: ['Khoản', 'Đang nợ', 'Còn mượn được'],
        rows: [{
          ...row({
            cells: ['Ứng linh thạch', `${formatInt(debt)} linh thạch`, `${formatInt(room)} linh thạch`],
            commands: loanCommands,
            title: 'Ứng linh thạch',
            details: [{ label: 'Lãi', value: `2% mỗi đầu tháng, nhiều nhất ${INTEREST_CAP} linh thạch.` }],
            isMuted: debt <= 0
          }),
          key: 'loan'
        }],
        viewMode: 'DefaultTable'
      }
    ]
  });
}


export function renderFarmScreen(state) {
  const city = cityOf(state);
  const plots = farmList(state, false);
  const here = plots.filter((plot) => plot.cityId === city.id);
  const rows = here.map((plot) => {
    const progress = measurePlot(plot, state.clock.dayIndex, state);
    const rented = plot.rented === true;
    const commands = [];
    if (rented && !progress.seed) {
      for (const seed of SEEDS) {
        commands.push(cmd(`plant:${plot.id}:${seed.id}`, `Gieo ${seed.nameVi}`, 'Primary', { cost: `${seed.cost} linh thạch · 2 ngày` }));
      }
    }
    if (progress.seed && !progress.ready) commands.push(cmd(`water:${plot.id}`, 'Dẫn linh thủy', 'Secondary', { cost: '5 linh thạch' }));
    if (progress.ready) commands.push(cmd(`harvest:${plot.id}`, 'Thu hoạch', 'Primary', { cost: '2 ngày' }));
    const status = !rented ? 'Chưa khai khẩn' : !progress.seed ? 'Bỏ trống' : progress.ready ? 'Đã chín' : `${progress.grown}/${progress.need} ngày`;
    return row({
      cells: [`Thửa ${plot.id}`, progress.seed?.nameVi || '—', status],
      commands,
      title: `Thửa ${plot.id}`,
      details: progress.seed ? [{ label: 'Giống', value: progress.seed.descVi }] : [{ label: 'Thửa', value: rented ? 'Đất đã khai khẩn, chờ gieo.' : 'Cần khai khẩn trước khi gieo.' }],
      isMuted: !rented
    });
  });
  const readyHere = here.filter((plot) => measurePlot(plot, state.clock.dayIndex, state).ready).length;
  const farmCommands = [];
  if (readyHere > 0) farmCommands.push(cmd('harvest_all', `Thu hoạch tất cả (${readyHere})`, 'Primary', { cost: '2 ngày' }));
  if (here.filter((plot) => plot.rented).length < MAX_PLOTS_PER_CITY) {
    farmCommands.push(cmd('rent_plot', 'Khai khẩn linh điền', 'Secondary', { cost: `${PLOT_FEE} linh thạch · 1 ngày` }));
  }
  return screen({
    screenId: 'cultivation.farm',
    title: 'Linh Điền',
    statusLine: statusLine(state, city),
    recommendation: `Mùa ${getSeason(state.clock.month).label}. Khai khẩn, gieo giống, dẫn linh thủy cho mau chín rồi thu hoạch.`,
    metrics: [
      metric('Thửa tại đây', here.length, `Tối đa ${MAX_PLOTS_PER_CITY}`, 'Neutral'),
      metric('Đã khai khẩn', here.filter((plot) => plot.rented).length, 'Thửa gieo được', 'Positive')
    ],
    alerts: fatigueAlerts(state),
    commands: farmCommands,
    sections: [{ heading: `Linh điền · ${city.nameVi}`, columns: ['Thửa', 'Giống', 'Trạng thái'], rows, emptyText: 'Thành này chưa có thửa nào. Khai khẩn một thửa để gieo linh thảo.', viewMode: 'DefaultTable' }]
  });
}


export function renderProfessionsScreen(state) {
  ensureAlchemyState(state);
  ensureWorkshopState(state);
  const city = cityOf(state);
  const tier = state.cultivation?.realmTier ?? 0;
  const rows = RECIPES.filter((recipe) => tier >= recipe.minRealmTier).map((recipe) => {
    const output = findItem(recipe.outputItemId);
    const stock = recipe.ingredients.map((part) => ({
      nameVi: findItem(part.itemId)?.nameVi || String(part.itemId),
      need: part.qty,
      have: cityItemQty(state, city.id, part.itemId)
    }));
    const isReady = stock.every((part) => part.have >= part.need);
    const known = isRecipeKnown(state, recipe);
    return {
      ...row({
        cells: [
          recipe.nameVi,
          stock.map((part) => `${part.nameVi} ${part.have}/${part.need}`).join(', '),
          `${output?.nameVi || '?'} ×${recipe.outputQty}`,
          `Phí lò ${recipe.fee}`
        ],
        commands: known && isReady ? [cmd(`craft:${recipe.id}`, recipe.category === 'alchemy' ? 'Luyện' : recipe.category === 'talisman' ? 'Chế phù' : 'Rèn', 'Primary', { cost: `${recipe.fee} linh thạch · 1 ngày` })] : [],
        title: recipe.nameVi,
        details: [
          { label: 'Cách luyện', value: recipe.descVi },
          { label: 'Công hiệu', value: output ? effectHint(output) : '—' }
        ],
        iconHint: recipe.category,
        rarityHint: output?.rarity ?? null,
        isMuted: !isReady,
        tags: [recipe.category]
      }),
      key: `recipe:${recipe.id}`,
      flag: !known ? { text: 'Chưa học', tone: 'warn' } : isReady ? { text: 'Đủ nguyên liệu', tone: 'good' } : null,
      isMore: false,
      order: known && isReady ? 0 : 1
    };
  }).sort((a, b) => a.order - b.order);
  return screen({
    screenId: 'professions.trades',
    title: 'Luyện Chế',
    statusLine: statusLine(state, city),
    recommendation: '',
    metrics: [
      metric('Luyện được ngay', rows.filter((entry) => entry.order === 0).length, 'Đủ nguyên liệu trong túi', 'Positive'),
      metric('Thể lực', state.player?.stamina ?? 0, `Tối đa ${state.player?.maxStamina ?? 120}`, (state.player?.stamina ?? 0) < 15 ? 'Warning' : 'Positive'),
      metric('Mệt', state.player?.fatigue ?? 0, 'Từ 90 thì không làm việc được', (state.player?.fatigue ?? 0) >= 90 ? 'Negative' : 'Neutral')
    ],
    alerts: fatigueAlerts(state),
    commands: [cmd('work_labor', 'Làm tạp dịch', 'Secondary', { cost: `1 ngày · +${CHORE_PAY} linh thạch · +8 mệt` })],
    sections: [{
      heading: 'Đan phương & Khí phổ',
      columns: ['Phương', 'Nguyên liệu', 'Thành phẩm', 'Điều kiện'],
      rows,
      moreLabel: 'Phương chưa đủ cảnh giới',
      viewMode: 'DefaultTable'
    }]
  });
}

export function renderItemHubScreen(state) {
  const city = cityOf(state);
  const rows = ITEMS.map((item) => {
    const owned = cityItemQty(state, city.id, item.id);
    const commands = item.effect && owned > 0 ? [cmd(`use:${item.id}`, 'Dùng', 'Primary', { requiresQuantity: true, cost: 'Tức thì' })] : [];
    return row({
      cells: [item.nameVi, CATEGORY_VI[item.category], RARITY_VI[item.rarity], String(item.basePrice), String(owned)],
      commands,
      title: item.nameVi,
      details: itemDetails(item),
      iconHint: item.category,
      rarityHint: item.rarity,
      isMuted: owned <= 0
    });
  });
  return screen({
    screenId: 'content.item_hub',
    title: 'Đồ Giám',
    statusLine: statusLine(state, city),
    recommendation: 'Đan dược, bùa và linh ngọc trong túi thành này dùng được ngay. Hàng để thành khác không theo người.',
    metrics: [metric('Món trong túi', ITEMS.filter((item) => cityItemQty(state, city.id, item.id) > 0).length, city.nameVi, 'Neutral')],
    alerts: [],
    sections: [{ heading: 'Vạn vật phổ', columns: ['Tên', 'Loại', 'Phẩm', 'Giá gốc', 'Đang có'], rows, viewMode: 'ItemGrid' }]
  });
}

export function renderCaravanScreen(state) {
  const city = cityOf(state);
  const active = (state.caravans || []).filter((ship) => ship.status === 'enroute');
  const today = state.clock.dayIndex;
  const known = new Set(ensureWorldSimState(state).discoveredCityIds);
  const rows = CITIES
    .filter((other) => other.id !== city.id && known.has(other.id))
    .map((other) => {
      const path = findShortestPath(city.id, other.id);
      if (path.pathNodeIds.length < 2 || path.baseDays <= 0) return null;
      const fee = shipFee(path);
      const cargo = bestCargo(state, city.id, other.id);
      const net = cargo ? cargo.revenue - fee : null;
      return {
        ...row({
          cells: [
            other.nameVi,
            cargo ? `${cargo.send} ${cargo.item.nameVi}` : 'Không có hàng lời',
            cargo ? `${cargo.revenue} linh thạch` : '—',
            `${path.baseDays} ngày`
          ],
          commands: [cmd(`dispatch:${other.id}`, 'Cho linh chu đi', net > 0 ? 'Primary' : 'Secondary', { cost: `${fee} linh thạch · 1 ngày chuẩn bị` })],
          title: other.nameVi,
          details: [
            { label: 'Lộ trình', value: path.pathNodeIds.map((id) => findCity(id)?.nameVi || id).join(' → ') },
            { label: 'Độ hiểm', value: `${path.danger}/5` }
          ],
          isMuted: !cargo
        }),
        key: `ship:${other.id}`,
        focusCityId: other.id,
        net,
        days: path.baseDays
      };
    })
    .filter(Boolean)
    .sort((a, b) => (b.net ?? -Infinity) - (a.net ?? -Infinity) || a.days - b.days)
    .map(({ net, days, ...entry }, index) => ({ ...entry, isMore: index >= (net === null ? 2 : SHOWN_DESTINATIONS) }));
  const fleet = (state.caravans || []).slice(-8).reverse().map((ship) => {
    const isActive = ship.status === 'enroute';
    return row({
      cells: [
        findCity(ship.toCityId)?.nameVi || String(ship.toCityId),
        isActive ? `Còn ${Math.max(0, ship.arriveDayIndex - today)} ngày` : `Đã về, thu ${ship.payout ?? 0} linh thạch`,
        ship.cargoItemId ? `${ship.cargoQty} ${findItem(ship.cargoItemId)?.nameVi || 'món'}` : 'Không chở hàng'
      ],
      title: `Linh chu ${ship.id}`,
      isMuted: !isActive
    });
  }).map((entry) => ({ ...entry, isMore: entry.isMuted }));
  return screen({
    screenId: 'caravan.routes',
    title: 'Linh Chu',
    statusLine: statusLine(state, city),
    recommendation: '',
    metrics: [
      metric('Linh chu đang bay', `${active.length}/${MAX_SHIPS}`, 'Tối đa cùng lúc', active.length >= MAX_SHIPS ? 'Warning' : 'Neutral'),
      metric('Linh thạch', formatInt(state.ledger?.liquid ?? 0), 'Có trong túi', 'Neutral')
    ],
    alerts: fatigueAlerts(state),
    sections: [
      {
        heading: `Linh chu chở hàng (${active.length}/${MAX_SHIPS})`,
        columns: ['Đến', 'Chở', 'Dự thu', 'Đường bay'],
        rows,
        emptyText: 'Chưa biết thành nào khác. Đi thêm vài nơi để mở đường bay.',
        moreLabel: 'Nơi khác đã biết',
        viewMode: 'DefaultTable'
      },
      {
        heading: 'Linh chu đã phái',
        columns: ['Đến', 'Hành trình', 'Hàng'],
        rows: fleet,
        isHiddenWhenEmpty: true,
        moreLabel: 'Chuyến đã về',
        viewMode: 'DefaultTable'
      }
    ]
  });
}

