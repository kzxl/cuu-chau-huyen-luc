import { createRng } from '../core/rng.js';
import { addDays, formatDateLong, formatDateShort, fromDayIndex, getSeason, toDayIndex } from '../core/clock.js';
import { chargeLiquid, payLiquid, transferToSafe, withdrawFromSafe } from '../core/ledger.js';
import { SimError, ensureCultivationState, syncSubStage } from '../core/state.js';
import { clampFinite as clamp, logChronicle } from '../core/state-utils.js';
import { CITIES, CULTIVATION_TIERS, ROUTES, findCity, findShortestPath, getConnectedCityIds } from '../core/world-data.js';
import { findHero } from './character-data.js';
import { ITEMS, RECIPES, SEEDS, findItem } from './economy-data.js';
import { awardGuildXp, getGuildRank } from './guilds.js';

const MAX_STACK = 9999;
const MAX_QTY = 99;
const MAX_MONEY = 1_000_000;
const SELL_PERCENT = 82;
const PRICE_CAP_MULT = 3;
const WAREHOUSE_RENT = 80;
const PLOT_RENT = 120;
const MAX_PLOTS_PER_CITY = 4;
const MAX_CARAVANS = 3;
const LABOR_PAY = 55;
const DEBT_CEILING = 50_000;
const INTEREST_CAP = 400;
const SAFE_INTEREST_CAP = 80;
const CHRONICLE_CAP = 120;

const CATEGORY_VI = {
  grain: 'Lương', tea: 'Trà', silk: 'Tơ lụa', salt: 'Muối', herb: 'Dược thảo',
  armor: 'Giáp', mount: 'Chiến mã', incense: 'Trầm', gem: 'Châu ngọc', pill: 'Đan dược',
  ore: 'Khoáng ngọc', weapon: 'Binh khí', talisman: 'Bùa', scripture: 'Đạo kinh', relic: 'Dị bảo'
};

function cityOf(state) {
  const city = findCity(state.player?.currentCityId);
  if (!city) throw new SimError('world.city', 'Không rõ thành đang đứng.');
  return city;
}

function bagOf(state, cityId) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  return state.bag[cityId];
}

function cityItemQty(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  const qty = bag[itemId] ?? bag[String(itemId)] ?? 0;
  return qty > 0 ? qty : 0;
}

function setQty(bag, itemId, qty) {
  if (qty <= 0) {
    delete bag[itemId];
    delete bag[String(itemId)];
    return;
  }
  if (qty > MAX_STACK) throw new SimError('bag.full', 'Túi thành đã chất đầy món này.');
  setQtyRaw(bag, itemId, qty);
}

function setQtyRaw(bag, itemId, qty) {
  bag[itemId] = qty;
}

function addQty(state, cityId, itemId, delta) {
  const bag = bagOf(state, cityId);
  const next = cityItemQty(state, cityId, itemId) + delta;
  if (next < 0) throw new SimError('bag.insufficient', 'Trong túi không đủ hàng.');
  setQty(bag, itemId, next);
}

function sink(state, amount, journalCode, description) {
  const n = Math.round(amount);
  if (n <= 0) return;
  try {
    chargeLiquid(state, n, journalCode, description, 'economy');
  } catch (error) {
    throw new SimError(error.code || 'ledger.insufficient', error.message || 'Không đủ linh thạch.');
  }
}

function source(state, amount, journalCode, description) {
  const n = Math.round(amount);
  if (n <= 0) return;
  payLiquid(state, n, journalCode, description, 'economy');
}

function advanceClock(state, days) {
  const span = Math.trunc(days);
  if (span <= 0) return 0;
  const next = addDays(state.clock, span);
  state.clock.year = next.year;
  state.clock.month = next.month;
  state.clock.day = next.day;
  state.clock.dayIndex = toDayIndex(next);
  state.clock.turn = (state.clock.turn || 1) + span;
  tickEconomyDays(state, span);
  return span;
}



function resolveQty(quantity, fallback = 1) {
  if (quantity == null || quantity === '') return fallback;
  const n = Number(quantity);
  if (!Number.isInteger(n) || n < 1 || n > MAX_QTY) {
    throw new SimError('economy.bad_quantity', 'Số lượng phải là số nguyên từ 1 đến 99.');
  }
  return n;
}

function resolveMoney(quantity, fallback) {
  if (quantity == null || quantity === '') return fallback;
  const n = Math.round(Number(quantity));
  if (!Number.isFinite(n) || n < 1 || n > MAX_MONEY) {
    throw new SimError('economy.bad_quantity', 'Số linh thạch phải là số nguyên dương, không quá một triệu.');
  }
  return n;
}

function requireItem(itemId) {
  const item = findItem(itemId);
  if (!item) throw new SimError('economy.no_item', 'Không có mặt hàng này trên giang hồ.');
  return item;
}

function findRecipe(recipeId) {
  const id = Number(recipeId);
  return RECIPES.find((recipe) => recipe.id === id) ?? null;
}

function findSeed(seedId) {
  const id = Number(seedId);
  return SEEDS.find((seed) => seed.id === id) ?? null;
}

function seasonPermille(month) {
  if (month <= 3) return 1000;
  if (month <= 6) return 1050;
  if (month <= 9) return 950;
  return 1100;
}

function shockPermille(state, itemId) {
  const raw = state?.marketShocks?.[itemId] ?? state?.marketShocks?.[String(itemId)];
  const numeric = typeof raw === 'number' && Number.isFinite(raw) ? raw : 1000;
  return clamp(Math.round(numeric), 850, 1150);
}

function cityShockPermille(state, cityId) {
  const entry = state?.cityMarketShocks?.[cityId] ?? state?.cityMarketShocks?.[String(cityId)];
  if (!entry || typeof entry !== 'object') return 1000;
  if (entry.expiresDay != null && entry.expiresDay < (state?.clock?.dayIndex ?? 0)) return 1000;
  return clamp(1000 + Math.round(Number(entry.factorPermilleDelta) || 0), 750, 1450);
}

/** Deterministic buy/sell quote with cross-pillar trade, spy & sect modifiers. Same-stall sell stays below buy. */
const ITEM_ORIGIN_SETS = ITEMS.map((item) => (
  Array.isArray(item.originCityIds) && item.originCityIds.length > 0 ? new Set(item.originCityIds) : null
));
const CITY_INDEX_BY_ID = new Map(CITIES.map((c, idx) => [c.id, idx]));
const TRADE_HINTS_CACHE = new WeakMap();

function mulberry32NextInt0To40(seed) {
  let s = ((seed >>> 0) + 0x6d2b79f5) >>> 0;
  let t = Math.imul(s ^ (s >>> 15), s | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const u = (t ^ (t >>> 14)) >>> 0;
  return Math.floor((u / 4294967296) * 41);
}

function getBestRetainerCom(state) {
  let best = 50;
  const retainers = state?.social?.retainers;
  if (!retainers || retainers.length === 0) return best;
  for (let i = 0; i < retainers.length; i += 1) {
    const hero = findHero(retainers[i].npcId);
    if (hero?.stats?.com > best) best = hero.stats.com;
  }
  return best;
}

export function getCityItemPrice(state, cityId, item) {
  const def = item && typeof item === 'object' ? item : findItem(item);
  if (!def || !Number.isFinite(def.basePrice) || def.basePrice <= 0) return { buyPrice: 1, sellPrice: 1 };
  const cId = Number(cityId);
  const city = findCity(cId);
  const factor = clamp(city?.priceFactorPermille ?? 1000, 700, 1400);
  const month = state?.clock?.month ?? 1;
  const day = state?.clock?.day ?? 1;
  const dayIndex = Math.trunc(state?.clock?.dayIndex ?? 0);
  const wave = clamp(1000 + ((day % 10) - 5) * 6, 960, 1040);
  const origin = Array.isArray(def.originCityIds) && def.originCityIds.includes(cId) ? 880 : 1000;
  const jitter = 980 + mulberry32NextInt0To40(((dayIndex * 1000 + cId * 50 + def.id) >>> 0) || 1);
  const scarcity = 920 + ((cId * 13 + def.id * 7 + (dayIndex % 10)) % 17) * 10;
  let buy = def.basePrice;
  buy = Math.round(buy * factor / 1000);
  buy = Math.round(buy * seasonPermille(month) / 1000);
  buy = Math.round(buy * wave / 1000);
  buy = Math.round(buy * origin / 1000);
  buy = Math.round(buy * shockPermille(state, def.id) / 1000);
  buy = Math.round(buy * cityShockPermille(state, cId) / 1000);
  buy = Math.round(buy * scarcity / 1000);
  buy = Math.round(buy * jitter / 1000);

  // Sect territory discount when player holds rank in the owning faction
  const ownerId = state?.worldSim?.cityOwners?.[cId] ?? city?.factionId;
  const officeRank = state?.court?.officeRank ?? 0;
  if (ownerId && ownerId === state?.court?.sectId && officeRank > 0) {
    const discountPct = Math.min(10, officeRank * 2);
    buy = Math.round(buy * (100 - discountPct) / 100);
  }
  buy = clamp(buy, 1, def.basePrice * PRICE_CAP_MULT);

  // Trade influence from player COM, best retainer COM, and local spy level
  const playerCom = state?.player?.attributes?.com ?? 50;
  const bestRetainerCom = getBestRetainerCom(state);
  const comBonusPermille = Math.round(Math.max(0, playerCom - 50) * 1.5 + Math.max(0, bestRetainerCom - 50) * 0.8);
  const spyLevel = state?.worldSim?.spies?.[cId]?.level ?? 0;
  const spyBonusPct = spyLevel >= 2 ? (spyLevel - 1) * 4 : 0;
  const merchantPathBonusPct = state?.cultivation?.daoPath === 'merchant' ? 4 : 0;
  const pillBonusPct = def.category === 'pill'
    ? (getGuildRank(state, 'alchemist_guild') * 4 + (state?.cultivation?.daoPath === 'alchemy' ? 12 : 0))
    : 0;
  const sellPct = Math.min(96, SELL_PERCENT + spyBonusPct + merchantPathBonusPct + pillBonusPct) + Math.floor(comBonusPermille / 10);
  const sold = Math.floor(buy * Math.min(96, sellPct) / 100);
  const sell = buy <= 1 ? 1 : clamp(sold, 1, buy - 1);
  return { buyPrice: buy, sellPrice: sell };
}

function cmd(id, label, kind, extra = {}) {
  return {
    id,
    label,
    kind,
    requiresQuantity: extra.requiresQuantity ?? false,
    hasPreview: extra.hasPreview ?? true,
    cost: extra.cost ?? null
  };
}

function row(partial) {
  return {
    cells: partial.cells.map((cell) => String(cell)),
    commands: partial.commands ?? [],
    title: partial.title,
    details: partial.details ?? [],
    iconHint: partial.iconHint ?? null,
    rarityHint: partial.rarityHint ?? null,
    isMuted: partial.isMuted ?? false,
    tags: partial.tags ?? []
  };
}

function screen(partial) {
  return {
    screenId: partial.screenId,
    title: partial.title,
    statusLine: partial.statusLine,
    recommendation: partial.recommendation,
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: partial.metrics ?? [],
    alerts: partial.alerts ?? [],
    commands: partial.commands ?? [],
    sections: partial.sections ?? []
  };
}

function metric(label, value, hint, tone = 'Neutral') {
  return { label, value: String(value), hint, tone };
}

function statusLine(state, city) {
  return `${city.nameVi} · ${formatDateLong(state.clock)} · Túi ${state.ledger?.liquid ?? 0} linh thạch · Mệt ${state.player?.fatigue ?? 0}`;
}

function fatigueAlerts(state) {
  const alerts = [];
  if ((state.player?.fatigue ?? 0) >= 80) {
    alerts.push({ message: 'Thể xác đã nặng mệt. Hãy nghỉ hoặc dùng bùa, trà trước khi gánh thêm việc.', level: 'Warning', screenId: 'city.hub' });
  }
  if ((state.bank?.debt ?? 0) > (state.bank?.creditLimit ?? 1500)) {
    alerts.push({ message: 'Nợ tiền trang đã vượt hạn mức. Lãi đầu tháng sẽ đè thêm.', level: 'Warning', screenId: 'market.bank' });
  }
  return alerts;
}

function effectHint(item) {
  if (!item.effect) return 'Không dùng trực tiếp.';
  const parts = [];
  if (item.effect.exp) parts.push(`+${item.effect.exp} Tu Vi`);
  if (item.effect.qi) parts.push(`+${item.effect.qi} linh khí`);
  if (item.effect.stamina) parts.push(`+${item.effect.stamina} thể lực`);
  if (item.effect.fatigueRelief) parts.push(`-${item.effect.fatigueRelief} mệt`);
  return parts.join(', ');
}

function itemDetails(item, extra = []) {
  return [
    { label: 'Mô tả', value: item.descVi },
    { label: 'Loại', value: CATEGORY_VI[item.category] || item.category },
    { label: 'Công hiệu', value: effectHint(item) },
    ...extra
  ];
}

export function renderMarketScreen(state) {
  const city = cityOf(state);
  const rows = ITEMS.map((item) => {
    const price = getCityItemPrice(state, city.id, item);
    const owned = cityItemQty(state, city.id, item.id);
    const commands = [cmd(`buy:${item.id}`, 'Mua', 'Primary', { requiresQuantity: true, cost: `${price.buyPrice} linh thạch/đv · 2 ngày` })];
    if (owned > 0) commands.push(cmd(`sell:${item.id}`, 'Bán', 'Secondary', { requiresQuantity: true, cost: `${price.sellPrice} linh thạch/đv · 2 ngày` }));
    if (item.effect && owned > 0) commands.push(cmd(`use:${item.id}`, 'Dùng', 'Secondary', { requiresQuantity: true, cost: 'Tức thì' }));
    const hint = getBestExportHint(state, city.id, item);
    const categoryTag = item.category === 'pill' ? 'pill' : ['herb', 'ore', 'incense'].includes(item.category) ? 'material' : ['weapon', 'armor', 'mount', 'talisman'].includes(item.category) ? 'gear' : 'trade';
    return row({
      cells: [item.nameVi, CATEGORY_VI[item.category] || item.category, String(price.buyPrice), String(price.sellPrice), String(owned)],
      commands,
      title: item.nameVi,
      details: itemDetails(item, [{ label: 'Xuất xứ', value: item.originCityIds.map((id) => findCity(id)?.nameVi || String(id)).join(', ') }, ...(hint ? [{ label: 'Lợi nhuận xuất khẩu', value: `+${hint.marginPct}% tại ${hint.destCityNameVi}` }] : [])]),
      tags: [categoryTag, ...(hint?.marginPct >= 18 ? ['cheap'] : [])],
      iconHint: item.category,
      rarityHint: item.rarity,
      isMuted: owned <= 0 && (state.ledger?.liquid ?? 0) < price.buyPrice
    });
  });
  return screen({
    screenId: 'market.stall',
    title: 'Chợ Thành',
    statusLine: statusLine(state, city),
    recommendation: `Tại ${city.nameVi}, hàng gốc rẻ hơn. Mua nơi sản xuất, bán nơi giá cao — cùng một quầy thì bán luôn lỗ.`,
    metrics: [
      metric('Linh thạch', state.ledger?.liquid ?? 0, 'Có trong túi', 'Neutral'),
      metric('Hệ số giá', city.priceFactorPermille, '1000 là giá gốc vùng', city.priceFactorPermille > 1000 ? 'Warning' : 'Positive'),
      metric('Mùa', getSeason(state.clock.month).label, 'Giá sóng theo mùa và ngày', 'Neutral')
    ],
    alerts: fatigueAlerts(state),
    sections: [{ heading: 'Gian hàng linh phù', columns: ['Vật phẩm', 'Loại', 'Mua', 'Bán', 'Trong túi'], rows, viewMode: 'ItemGrid' }]
  });
}

export function getBestExportHint(state, fromCityId, item) {
  const localBuy = getCityItemPrice(state, fromCityId, item).buyPrice;
  const connected = getConnectedCityIds(fromCityId);
  let best = null;
  for (const destCityId of connected) {
    const destSell = getCityItemPrice(state, destCityId, item).sellPrice;
    const marginPct = Math.round(((destSell - localBuy) / Math.max(1, localBuy)) * 100);
    const city = findCity(destCityId);
    if (marginPct > 0 && (!best || marginPct > best.marginPct)) best = { destCityId, destCityNameVi: city?.nameVi || String(destCityId), marginPct, destSell, labelVi: `Bán ${item.nameVi} tới ${city?.nameVi || destCityId} (+${marginPct}%)` };
  }
  return best;
}

export function getCityBestTradeHint(state, cityId) {
  let best = null;
  for (const item of ITEMS) {
    const hint = getBestExportHint(state, cityId, item);
    if (hint && (!best || hint.marginPct > best.marginPct)) best = { ...hint, itemName: item.nameVi };
  }
  return best ? `Bán ${best.itemName} tới ${best.destCityNameVi} (+${best.marginPct}%)` : '';
}

export function buildCityBestTradeHintsMap(state) {
  const cityCount = CITIES.length;
  const itemCount = ITEMS.length;
  const month = state?.clock?.month ?? 1;
  const day = state?.clock?.day ?? 1;
  const dayIndex = Math.trunc(state?.clock?.dayIndex ?? 0);
  const officeRank = state?.court?.officeRank ?? 0;
  const sectId = state?.court?.sectId ?? 0;
  const playerCom = state?.player?.attributes?.com ?? 50;
  const bestRetainerCom = getBestRetainerCom(state);
  const daoPath = state?.cultivation?.daoPath ?? '';
  const alchemyRank = getGuildRank(state, 'alchemist_guild');
  const cityOwners = state?.worldSim?.cityOwners;
  const spies = state?.worldSim?.spies;
  const mShocks = state?.marketShocks;
  const cmShocks = state?.cityMarketShocks;

  let sig = `${dayIndex}|${month}|${day}|${officeRank}|${sectId}|${playerCom}|${bestRetainerCom}|${daoPath}|${alchemyRank}`;
  if (officeRank > 0 && cityOwners) {
    let ownerHash = 0;
    for (let ci = 0; ci < cityCount; ci += 1) {
      const c = CITIES[ci];
      ownerHash = (Math.imul(ownerHash, 31) + (cityOwners[c.id] ?? c.factionId ?? 0)) | 0;
    }
    sig += `|o:${ownerHash}`;
  }
  if (spies) {
    let spySig = '';
    for (const k in spies) {
      if (Object.prototype.hasOwnProperty.call(spies, k)) {
        const lvl = spies[k]?.level ?? 0;
        if (lvl >= 2) spySig += `${k}:${lvl},`;
      }
    }
    if (spySig) sig += `|s:${spySig}`;
  }
  if (mShocks) {
    let msSig = '';
    for (const k in mShocks) {
      if (Object.prototype.hasOwnProperty.call(mShocks, k)) msSig += `${k}:${mShocks[k]},`;
    }
    if (msSig) sig += `|m:${msSig}`;
  }
  if (cmShocks) {
    let cmSig = '';
    for (const k in cmShocks) {
      if (Object.prototype.hasOwnProperty.call(cmShocks, k)) {
        const e = cmShocks[k];
        if (e && typeof e === 'object' && (e.expiresDay == null || e.expiresDay >= dayIndex)) {
          cmSig += `${k}:${e.factorPermilleDelta ?? 0}:${e.expiresDay ?? ''},`;
        }
      }
    }
    if (cmSig) sig += `|c:${cmSig}`;
  }

  const cached = state && typeof state === 'object' ? TRADE_HINTS_CACHE.get(state) : null;
  if (cached && cached.sig === sig) {
    return cached.hints;
  }

  const seasonP = seasonPermille(month);
  const waveP = clamp(1000 + ((day % 10) - 5) * 6, 960, 1040);
  const dayMod10 = dayIndex % 10;
  const comBonusFloor = Math.floor(
    Math.round(Math.max(0, playerCom - 50) * 1.5 + Math.max(0, bestRetainerCom - 50) * 0.8) / 10
  );
  const merchantPathBonusPct = daoPath === 'merchant' ? 4 : 0;
  const alchemyPathBonusPct = alchemyRank * 4 + (daoPath === 'alchemy' ? 12 : 0);
  const sectDiscountPct = officeRank > 0 ? Math.min(10, officeRank * 2) : 0;

  const cityFactor = new Int32Array(cityCount);
  const cityShockP = new Int32Array(cityCount);
  const citySectFactor = new Int32Array(cityCount);
  const citySpyBonus = new Int32Array(cityCount);
  for (let ci = 0; ci < cityCount; ci += 1) {
    const city = CITIES[ci];
    const cId = city.id;
    cityFactor[ci] = clamp(city.priceFactorPermille ?? 1000, 700, 1400);
    cityShockP[ci] = cityShockPermille(state, cId);
    const ownerId = cityOwners?.[cId] ?? city.factionId;
    citySectFactor[ci] = (sectDiscountPct > 0 && ownerId && ownerId === sectId) ? (100 - sectDiscountPct) : 100;
    const spyLevel = spies?.[cId]?.level ?? 0;
    citySpyBonus[ci] = spyLevel >= 2 ? (spyLevel - 1) * 4 : 0;
  }

  const itemShockP = new Int32Array(itemCount);
  const itemPillBonus = new Int32Array(itemCount);
  const itemBase = new Int32Array(itemCount);
  const itemCap = new Int32Array(itemCount);
  const itemIdArr = new Int32Array(itemCount);
  for (let ii = 0; ii < itemCount; ii += 1) {
    const item = ITEMS[ii];
    const base = item.basePrice;
    itemBase[ii] = base;
    itemCap[ii] = base * PRICE_CAP_MULT;
    itemIdArr[ii] = item.id;
    itemShockP[ii] = shockPermille(state, item.id);
    itemPillBonus[ii] = item.category === 'pill' ? alchemyPathBonusPct : 0;
  }

  const buys = new Int32Array(cityCount * itemCount);
  const sells = new Int32Array(cityCount * itemCount);
  const daySeedBase = dayIndex * 1000;

  for (let ci = 0; ci < cityCount; ci += 1) {
    const cId = CITIES[ci].id;
    const cFactor = cityFactor[ci];
    const cShock = cityShockP[ci];
    const cSect = citySectFactor[ci];
    const cSpy = citySpyBonus[ci];
    const rowOff = ci * itemCount;
    const cScarcityBase = cId * 13 + dayMod10;
    const cSeedBase = daySeedBase + cId * 50;

    for (let ii = 0; ii < itemCount; ii += 1) {
      const base = itemBase[ii];
      if (!(base > 0)) {
        buys[rowOff + ii] = 1;
        sells[rowOff + ii] = 1;
        continue;
      }
      const id = itemIdArr[ii];
      const originSet = ITEM_ORIGIN_SETS[ii];
      const origin = originSet && originSet.has(cId) ? 880 : 1000;
      const jitter = 980 + mulberry32NextInt0To40(((cSeedBase + id) >>> 0) || 1);
      const scarcity = 920 + ((cScarcityBase + id * 7) % 17) * 10;
      let buy = Math.round(base * cFactor / 1000);
      buy = Math.round(buy * seasonP / 1000);
      buy = Math.round(buy * waveP / 1000);
      buy = Math.round(buy * origin / 1000);
      buy = Math.round(buy * itemShockP[ii] / 1000);
      buy = Math.round(buy * cShock / 1000);
      buy = Math.round(buy * scarcity / 1000);
      buy = Math.round(buy * jitter / 1000);
      if (cSect < 100) buy = Math.round(buy * cSect / 100);
      if (buy < 1) buy = 1;
      else if (buy > itemCap[ii]) buy = itemCap[ii];

      let sellPct = SELL_PERCENT + cSpy + merchantPathBonusPct + itemPillBonus[ii];
      if (sellPct > 96) sellPct = 96;
      sellPct += comBonusFloor;
      if (sellPct > 96) sellPct = 96;
      let sell = 1;
      if (buy > 1) {
        sell = Math.floor(buy * sellPct / 100);
        if (sell < 1) sell = 1;
        else if (sell >= buy) sell = buy - 1;
      }
      buys[rowOff + ii] = buy;
      sells[rowOff + ii] = sell;
    }
  }

  const hints = new Map();
  for (let ci = 0; ci < cityCount; ci += 1) {
    const city = CITIES[ci];
    const connected = getConnectedCityIds(city.id);
    if (connected.length === 0) {
      hints.set(city.id, '');
      continue;
    }
    const localRow = ci * itemCount;
    let bestMargin = 0;
    let bestItemIdx = -1;
    let bestDestId = 0;
    for (let ii = 0; ii < itemCount; ii += 1) {
      const localBuy = buys[localRow + ii];
      const denom = localBuy > 1 ? localBuy : 1;
      let itemBestMargin = 0;
      let itemBestDestId = 0;
      for (let j = 0; j < connected.length; j += 1) {
        const destId = connected[j];
        const destIdx = CITY_INDEX_BY_ID.get(destId);
        if (destIdx === undefined) continue;
        const destSell = sells[destIdx * itemCount + ii];
        const marginPct = Math.round(((destSell - localBuy) / denom) * 100);
        if (marginPct > 0 && marginPct > itemBestMargin) {
          itemBestMargin = marginPct;
          itemBestDestId = destId;
        }
      }
      if (itemBestMargin > 0 && itemBestMargin > bestMargin) {
        bestMargin = itemBestMargin;
        bestItemIdx = ii;
        bestDestId = itemBestDestId;
      }
    }
    hints.set(
      city.id,
      bestMargin > 0 ? `Bán ${ITEMS[bestItemIdx].nameVi} tới ${findCity(bestDestId)?.nameVi || String(bestDestId)} (+${bestMargin}%)` : ''
    );
  }

  if (state && typeof state === 'object') {
    TRADE_HINTS_CACHE.set(state, { sig, hints });
  }
  return hints;
}

function warehouseOf(state, cityId, create) {
  if (!state.warehouses) {
    if (!create) return null;
    state.warehouses = {};
  }
  if (!state.warehouses[cityId] && create) state.warehouses[cityId] = { rented: false, capacity: 200, items: {} };
  return state.warehouses[cityId] ?? null;
}

function storedQty(warehouse, itemId) {
  if (!warehouse?.items) return 0;
  const qty = warehouse.items[itemId] ?? warehouse.items[String(itemId)] ?? 0;
  return qty > 0 ? qty : 0;
}

function storedTotal(warehouse) {
  if (!warehouse?.items) return 0;
  return Object.values(warehouse.items).reduce((sum, qty) => sum + (qty > 0 ? qty : 0), 0);
}

export function renderWarehouseScreen(state) {
  const city = cityOf(state);
  const warehouse = warehouseOf(state, city.id, false);
  const rented = Boolean(warehouse?.rented);
  const used = storedTotal(warehouse);
  const capacity = warehouse?.capacity ?? 200;
  const rows = [];
  for (const item of ITEMS) {
    const inBag = cityItemQty(state, city.id, item.id);
    const stored = storedQty(warehouse, item.id);
    if (inBag <= 0 && stored <= 0) continue;
    const commands = [];
    if (rented && inBag > 0) commands.push(cmd(`store:${item.id}`, 'Cất kho', 'Primary', { requiresQuantity: true, cost: 'Tức thì' }));
    if (stored > 0) commands.push(cmd(`take:${item.id}`, 'Lấy ra', 'Secondary', { requiresQuantity: true, cost: 'Tức thì' }));
    rows.push(row({
      cells: [item.nameVi, String(inBag), String(stored)],
      commands,
      title: item.nameVi,
      details: itemDetails(item),
      iconHint: item.category,
      rarityHint: item.rarity,
      isMuted: !rented && stored <= 0
    }));
  }
  return screen({
    screenId: 'market.warehouse',
    title: 'Kho Bãi',
    statusLine: statusLine(state, city),
    recommendation: rented
      ? `Kho ${city.nameVi} còn ${Math.max(0, capacity - used)} chỗ. Hàng trong kho không đi theo khi rời thành.`
      : `Thuê kho ${WAREHOUSE_RENT} linh thạch để giữ hàng lại ${city.nameVi} khi lên đường.`,
    metrics: [
      metric('Kho', rented ? 'Đã thuê' : 'Chưa thuê', `${used}/${capacity}`, rented ? 'Positive' : 'Warning'),
      metric('Linh thạch', state.ledger?.liquid ?? 0, 'Có trong túi', 'Neutral')
    ],
    alerts: fatigueAlerts(state),
    commands: rented ? [] : [cmd('rent', 'Thuê kho', 'Primary', { cost: `${WAREHOUSE_RENT} linh thạch · 1 ngày` })],
    sections: [{ heading: 'Hàng trong thành', columns: ['Vật phẩm', 'Túi', 'Trong kho'], rows, viewMode: 'DefaultTable' }]
  });
}

export function renderBankScreen(state) {
  const city = cityOf(state);
  const liquid = state.ledger?.liquid ?? 0;
  const safe = state.ledger?.safe ?? 0;
  const debt = state.bank?.debt ?? 0;
  const limit = state.bank?.creditLimit ?? 1500;
  const room = Math.max(0, limit - debt);
  return screen({
    screenId: 'market.bank',
    title: 'Tiền Trang',
    statusLine: statusLine(state, city),
    recommendation: debt > 0
      ? 'Hãy trả nợ trước ngày mùng một. Lãi nhập gốc, túi và két không bao giờ âm.'
      : 'Gửi mật khố để giữ của. Vay không quá hạn mức, lãi cộng gốc mỗi đầu tháng.',
    metrics: [
      metric('Túi', liquid, 'Chi tiêu ngay', 'Neutral'),
      metric('Mật khố', safe, 'Đã gửi', safe > 0 ? 'Positive' : 'Neutral'),
      metric('Nợ', debt, `Hạn mức ${limit}`, debt > 0 ? 'Warning' : 'Positive'),
      metric('Còn vay được', room, 'Linh thạch', room > 0 ? 'Neutral' : 'Negative')
    ],
    alerts: fatigueAlerts(state),
    commands: [
      cmd('deposit', 'Gửi két', 'Primary', { requiresQuantity: true, cost: 'Tức thì' }),
      cmd('withdraw', 'Rút két', 'Secondary', { requiresQuantity: true, cost: 'Tức thì' }),
      cmd('borrow', 'Vay', 'Secondary', { requiresQuantity: true, cost: 'Tức thì · lãi đầu tháng' }),
      cmd('repay', 'Trả nợ', 'Danger', { requiresQuantity: true, cost: 'Tức thì' })
    ],
    sections: [{
      heading: 'Sổ tiền trang',
      columns: ['Khoản', 'Số linh thạch', 'Ghi chú'],
      rows: [
        row({ cells: ['Linh thạch mang theo', String(liquid), 'Tiêu được ngay'], title: 'Túi', details: [] }),
        row({ cells: ['Mật khố', String(safe), 'Lãi két có trần mỗi tháng'], title: 'Két', details: [] }),
        row({ cells: ['Dư nợ', String(debt), '2% mỗi tháng, trần lãi 400 linh thạch'], title: 'Nợ', details: [], isMuted: debt <= 0 })
      ],
      viewMode: 'DefaultTable'
    }]
  });
}

function farmList(state, create) {
  if (!Array.isArray(state.farms)) {
    if (!create) return [];
    state.farms = [];
  }
  return state.farms;
}

function measurePlot(plot, dayIndex, state = null) {
  if (!plot?.seedId || plot.plantedDayIndex == null) return { seed: null, grown: 0, need: 0, ready: false };
  const seed = findSeed(plot.seedId);
  if (!seed) return { seed: null, grown: 0, need: 0, ready: false };
  const grown = Math.max(0, dayIndex - plot.plantedDayIndex);
  const beastFast = state?.cultivation?.daoPath === 'beast' ? 2 : 0;
  const need = Math.max(2, seed.growDays - beastFast - Math.min(3, plot.waterCount || 0));
  return { seed, grown, need, ready: grown >= need };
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
    if (progress.seed && !progress.ready) commands.push(cmd(`water:${plot.id}`, 'Tưới linh thủy', 'Secondary', { cost: '5 linh thạch' }));
    if (progress.ready) commands.push(cmd(`harvest:${plot.id}`, 'Thu hoạch', 'Primary', { cost: '2 ngày' }));
    const status = !rented ? 'Chưa thuê' : !progress.seed ? 'Bỏ trống' : progress.ready ? 'Đã chín' : `${progress.grown}/${progress.need} ngày`;
    return row({
      cells: [`Thửa ${plot.id}`, city.nameVi, progress.seed?.nameVi || '—', progress.seed ? `${progress.grown}/${progress.need}` : '—', status],
      commands,
      title: `Thửa ${plot.id}`,
      details: progress.seed ? [{ label: 'Giống', value: progress.seed.descVi }] : [{ label: 'Thửa', value: rented ? 'Đã thuê, chờ gieo.' : 'Cần thuê trước khi gieo.' }],
      isMuted: !rented
    });
  });
  const readyHere = here.filter((plot) => measurePlot(plot, state.clock.dayIndex, state).ready).length;
  const farmCommands = [];
  if (readyHere > 0) farmCommands.push(cmd('harvest_all', `Thu hoạch tất cả (${readyHere})`, 'Primary', '2 ngày'));
  if (here.filter((plot) => plot.rented).length < MAX_PLOTS_PER_CITY) {
    farmCommands.push(cmd('rent_plot', 'Thuê thêm thửa', 'Primary', { cost: `${PLOT_RENT} linh thạch · 1 ngày` }));
  }
  return screen({
    screenId: 'cultivation.farm',
    title: 'Linh Điền',
    statusLine: statusLine(state, city),
    recommendation: `Mùa ${getSeason(state.clock.month).label}. Thuê thửa, gieo giống, tưới để rút ngắn ngày, rồi gặt khi chín.`,
    metrics: [
      metric('Thửa tại đây', here.length, `Tối đa ${MAX_PLOTS_PER_CITY}`, 'Neutral'),
      metric('Đã thuê', here.filter((plot) => plot.rented).length, 'Thửa đang canh', 'Positive')
    ],
    alerts: fatigueAlerts(state),
    commands: farmCommands,
    sections: [{ heading: 'Thửa linh điền', columns: ['Thửa', 'Thành', 'Giống', 'Tiến độ', 'Trạng thái'], rows, viewMode: 'DefaultTable' }]
  });
}

function ingredientText(recipe) {
  return recipe.ingredients.map((part) => {
    const item = findItem(part.itemId);
    return `${item?.nameVi || part.itemId} ×${part.qty}`;
  }).join(', ');
}

export function renderProfessionsScreen(state) {
  const city = cityOf(state);
  const tier = state.cultivation?.realmTier ?? 0;
  const rows = RECIPES.map((recipe) => {
    const output = findItem(recipe.outputItemId);
    const locked = tier < recipe.minRealmTier;
    return row({
      cells: [recipe.nameVi, output?.nameVi || '?', String(recipe.outputQty), `${recipe.fee} linh thạch`, `Cảnh ${recipe.minRealmTier}`],
      commands: locked ? [] : [cmd(`craft:${recipe.id}`, 'Luyện', 'Primary', { cost: `${recipe.fee} linh thạch · 1 ngày` })],
      title: recipe.nameVi,
      details: [
        { label: 'Cách luyện', value: recipe.descVi },
        { label: 'Nguyên liệu', value: ingredientText(recipe) }
      ],
      iconHint: recipe.category,
      rarityHint: output?.rarity ?? null,
      isMuted: locked
    });
  });
  return screen({
    screenId: 'professions.trades',
    title: 'Luyện Đan',
    statusLine: statusLine(state, city),
    recommendation: 'Làm thuê lấy 55 linh thạch nếu mệt còn dưới 90. Luyện đan tiêu nguyên liệu trong túi thành này và một khoản phí lò.',
    metrics: [
      metric('Cảnh giới', tier, 'Bậc tu hiện tại', 'Neutral'),
      metric('Thể lực', state.player?.stamina ?? 0, `Tối đa ${state.player?.maxStamina ?? 120}`, (state.player?.stamina ?? 0) < 15 ? 'Warning' : 'Positive'),
      metric('Mệt', state.player?.fatigue ?? 0, 'Chạm 90 thì không làm thuê', (state.player?.fatigue ?? 0) >= 90 ? 'Negative' : 'Neutral')
    ],
    alerts: fatigueAlerts(state),
    commands: [cmd('work_labor', 'Làm thuê một ngày', 'Secondary', { cost: '1 ngày · +55 linh thạch · +8 mệt' })],
    sections: [{ heading: 'Đan phương và lò rèn', columns: ['Phương', 'Thành phẩm', 'Số', 'Phí lò', 'Cảnh'], rows, viewMode: 'DefaultTable' }]
  });
}

export function renderItemHubScreen(state) {
  const city = cityOf(state);
  const rows = ITEMS.map((item) => {
    const owned = cityItemQty(state, city.id, item.id);
    const commands = item.effect && owned > 0 ? [cmd(`use:${item.id}`, 'Dùng', 'Primary', { requiresQuantity: true, cost: 'Tức thì' })] : [];
    return row({
      cells: [item.nameVi, CATEGORY_VI[item.category] || item.category, item.rarity, String(item.basePrice), String(owned)],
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
  const active = (state.caravans || []).filter((caravan) => caravan.status === 'enroute');
  const rows = CITIES.filter((other) => other.id !== city.id).map((other) => {
    const path = findShortestPath(city.id, other.id);
    const open = path.pathNodeIds.length >= 2 && path.baseDays > 0;
    const fee = open ? Math.max(20, path.baseDays * 12) : 0;
    return row({
      cells: [other.nameVi, open ? String(path.baseDays) : '—', open ? String(path.danger) : '—', open ? `${fee} linh thạch` : 'Không lộ'],
      commands: open ? [cmd(`dispatch:${other.id}`, 'Phái đoàn', 'Primary', { cost: `${fee} linh thạch · 1 ngày chuẩn bị` })] : [],
      title: other.nameVi,
      details: [{ label: 'Lộ trình', value: open ? path.pathNodeIds.map((id) => findCity(id)?.nameVi || id).join(' → ') : 'Chưa có đường thông thương.' }],
      isMuted: !open
    });
  });
  const fleet = (state.caravans || []).slice(-8).reverse().map((caravan) => row({
    cells: [findCity(caravan.toCityId)?.nameVi || String(caravan.toCityId), caravan.status === 'enroute' ? 'Đang đi' : 'Đã về sổ', String(caravan.cargoQty || 0)],
    commands: [],
    title: `Đoàn ${caravan.id}`,
    details: [{ label: 'Hàng', value: caravan.cargoItemId ? (findItem(caravan.cargoItemId)?.nameVi || 'Hàng') : 'Đoàn không hàng' }],
    isMuted: caravan.status !== 'enroute'
  }));
  return screen({
    screenId: 'caravan.routes',
    title: 'Thương Đoàn',
    statusLine: statusLine(state, city),
    recommendation: `Đang có ${active.length}/${MAX_CARAVANS} đoàn trên đường. Phái đoàn chở tối đa 5 món lời nhất; tiền hàng về khi đoàn tới nơi.`,
    metrics: [
      metric('Đoàn đang đi', active.length, `Trần ${MAX_CARAVANS}`, active.length >= MAX_CARAVANS ? 'Warning' : 'Neutral'),
      metric('Linh thạch', state.ledger?.liquid ?? 0, 'Trả phí cử đoàn', 'Neutral')
    ],
    alerts: fatigueAlerts(state),
    sections: [
      { heading: 'Tuyến phái đi', columns: ['Đến', 'Ngày đường', 'Hiểm', 'Phí cử'], rows, viewMode: 'DefaultTable' },
      { heading: 'Sổ đoàn', columns: ['Nơi đến', 'Trạng thái', 'Số hàng'], rows: fleet, viewMode: 'DefaultTable' }
    ]
  });
}

function effectRoom(state, effect) {
  const c = ensureCultivationState(state);
  const room = { exp: 0, qi: 0, stamina: 0, fatigueRelief: 0, heartDemonRelief: 0, toxicityRelief: 0 };
  if (!effect) return room;
  if (effect.exp) room.exp = Math.min(effect.exp, Math.max(0, 2500 - c.cultivationExp));
  const maxQi = qiCap(state);
  if (effect.qi) room.qi = Math.min(effect.qi, Math.max(0, maxQi - c.spiritQi));
  const maxStamina = state.player?.maxStamina || 120;
  if (effect.stamina) room.stamina = Math.min(effect.stamina, Math.max(0, maxStamina - (state.player?.stamina || 0)));
  if (effect.fatigueRelief) room.fatigueRelief = Math.min(effect.fatigueRelief, state.player?.fatigue || 0);
  if (effect.heartDemonRelief) room.heartDemonRelief = Math.min(effect.heartDemonRelief, c.heartDemon || 0);
  if (effect.toxicityRelief) room.toxicityRelief = Math.min(effect.toxicityRelief, c.pillToxicity || 0);
  return room;
}

function qiCap(state) {
  const c = ensureCultivationState(state);
  const tier = c.realmTier ?? 0;
  return ([30, 60, 100, 150, 220, 300][tier] ?? 30) + Math.max(0, Math.trunc(c.maxQiBonus || 0));
}

function roomSum(room) {
  return room.exp + room.qi + room.stamina + room.fatigueRelief + room.heartDemonRelief + room.toxicityRelief;
}

function applyRoom(state, room, item = null) {
  const c = ensureCultivationState(state);
  c.cultivationExp = clamp(c.cultivationExp + room.exp, 0, 2500);
  c.spiritQi = clamp(c.spiritQi + room.qi, 0, qiCap(state));
  state.player.stamina = clamp((state.player.stamina || 0) + room.stamina, 0, state.player.maxStamina || 120);
  state.player.fatigue = clamp((state.player.fatigue || 0) - room.fatigueRelief, 0, 100);
  c.heartDemon = clamp((c.heartDemon || 0) - room.heartDemonRelief, 0, 100);
  if (room.toxicityRelief > 0) {
    c.pillToxicity = clamp((c.pillToxicity || 0) - room.toxicityRelief, 0, 100);
    c.foundation = clamp((c.foundation || 80) + 6, 0, 100);
  }
  let toxAdded = 0;
  if (item && item.category === 'pill' && item.effect?.exp) {
    toxAdded = c.daoPath === 'alchemy' ? 5 : 10;
    c.pillToxicity = clamp((c.pillToxicity || 0) + toxAdded, 0, 100);
    if (c.pillToxicity >= 40) {
      c.foundation = clamp((c.foundation || 80) - 3, 20, 100);
    }
  }
  syncSubStage(state, CULTIVATION_TIERS);
  return toxAdded;
}

function describeRoom(room) {
  const parts = [];
  if (room.exp) parts.push(`+${room.exp} Tu Vi`);
  if (room.qi) parts.push(`+${room.qi} linh khí`);
  if (room.stamina) parts.push(`+${room.stamina} thể lực`);
  if (room.fatigueRelief) parts.push(`-${room.fatigueRelief} mệt`);
  if (room.heartDemonRelief) parts.push(`-${room.heartDemonRelief} tâm ma`);
  if (room.toxicityRelief) parts.push(`-${room.toxicityRelief} đan độc, +6 căn cơ`);
  return parts.join(', ');
}

function useItems(state, item, qty) {
  let used = 0;
  let toxTotal = 0;
  const total = { exp: 0, qi: 0, stamina: 0, fatigueRelief: 0, heartDemonRelief: 0, toxicityRelief: 0 };
  for (let i = 0; i < qty; i += 1) {
    const room = effectRoom(state, item.effect);
    if (roomSum(room) <= 0) break;
    toxTotal += applyRoom(state, room, item);
    total.exp += room.exp;
    total.qi += room.qi;
    total.stamina += room.stamina;
    total.fatigueRelief += room.fatigueRelief;
    total.heartDemonRelief += room.heartDemonRelief;
    total.toxicityRelief += room.toxicityRelief;
    used += 1;
  }
  if (used <= 0) throw new SimError('economy.cannot_use', `${item.nameVi} không còn chỗ để ngấm thêm.`);
  addQty(state, state.player.currentCityId, item.id, -used);
  let summary = describeRoom(total);
  if (toxTotal > 0) {
    summary += `, +${toxTotal} đan độc`;
    if ((state.cultivation?.pillToxicity ?? 0) >= 40) {
      summary += ' (Cảnh báo: đan độc tích tụ, cần Tẩy Tủy hoặc Thanh Tâm Đan!)';
    }
  }
  return { used, summary };
}

function bestCargo(state, fromId, toId) {
  let best = null;
  for (const item of ITEMS) {
    const owned = cityItemQty(state, fromId, item.id);
    if (owned <= 0) continue;
    const send = Math.min(5, owned);
    const margin = getCityItemPrice(state, toId, item).sellPrice * send - getCityItemPrice(state, fromId, item).buyPrice * send;
    if (margin <= 0) continue;
    if (!best || margin > best.margin) best = { item, send, margin };
  }
  return best;
}

function plotById(state, plotId) {
  const plot = farmList(state, false).find((entry) => entry.id === Number(plotId));
  if (!plot) throw new SimError('farm.plot', 'Không có thửa ruộng này.');
  if (plot.cityId !== state.player.currentCityId) throw new SimError('farm.plot', 'Thửa ấy không nằm ở thành đang đứng.');
  return plot;
}

function bumpFatigue(state, delta) {
  state.player.fatigue = clamp((state.player.fatigue || 0) + delta, 0, 100);
}

function commandPlan(state, screenId, commandId, quantity) {
  const parts = String(commandId || '').split(':');
  const verb = parts[0];
  const city = cityOf(state);
  if (screenId === 'market.stall' || screenId === 'content.item_hub') {
    const item = requireItem(parts[1]);
    const qty = resolveQty(quantity);
    const price = getCityItemPrice(state, city.id, item);
    if (verb === 'buy' && screenId === 'market.stall') {
      const total = price.buyPrice * qty;
      return { text: `Mua ${qty} ${item.nameVi} tại ${city.nameVi}, ${price.buyPrice} linh thạch mỗi đơn vị, tổng ${total} linh thạch, tốn 2 ngày.`, apply: () => {
        sink(state, total, 'market.buy', `Mua ${qty} ${item.nameVi}`);
        addQty(state, city.id, item.id, qty);
        const cBuy = ensureCultivationState(state);
        cBuy.experiencePoints = Math.min(100, (cBuy.experiencePoints ?? 100) + 6);
        advanceClock(state, 2);
        return { message: `Đã mua ${qty} ${item.nameVi}, trừ ${total} linh thạch.`, daysAdvanced: 2 };
      } };
    }
    if (verb === 'sell' && screenId === 'market.stall') {
      const owned = cityItemQty(state, city.id, item.id);
      if (owned < qty) throw new SimError('bag.insufficient', `Túi chỉ còn ${owned} ${item.nameVi}.`);
      const total = price.sellPrice * qty;
      return { text: `Bán ${qty} ${item.nameVi} cho chợ ${city.nameVi}, thu ${total} linh thạch, tốn 2 ngày. Cùng quầy này giá bán thấp hơn giá mua.`, apply: () => {
        addQty(state, city.id, item.id, -qty);
        source(state, total, 'market.sell', `Bán ${qty} ${item.nameVi}`);
        const cSell = ensureCultivationState(state);
        cSell.experiencePoints = Math.min(100, (cSell.experiencePoints ?? 100) + 6);
        let merchantNote = '';
        if (state.cultivation?.daoPath === 'merchant') {
          const expGain = Math.min(12, Math.max(1, Math.floor(total / 35)));
          const c = ensureCultivationState(state);
          c.cultivationExp = clamp(c.cultivationExp + expGain, 0, 2500);
          syncSubStage(state, CULTIVATION_TIERS);
          merchantNote = ` (Tài Đạo +${expGain} Tu Vi)`;
        }
        advanceClock(state, 2);
        return { message: `Đã bán ${qty} ${item.nameVi}, thu ${total} linh thạch${merchantNote}.`, daysAdvanced: 2 };
      } };
    }
    if (verb === 'use') {
      if (!item.effect) throw new SimError('economy.cannot_use', `${item.nameVi} không phải thứ nuốt hay đốt được.`);
      const owned = cityItemQty(state, city.id, item.id);
      if (owned < 1) throw new SimError('bag.insufficient', `Trong túi ${city.nameVi} không có ${item.nameVi}.`);
      const take = Math.min(qty, owned);
      return { text: `Dùng tối đa ${take} ${item.nameVi}. ${effectHint(item)} Phần dư nếu đã đầy sẽ không bị nuốt.`, apply: () => {
        const used = useItems(state, item, take);
        return { message: `Đã dùng ${used.used} ${item.nameVi}: ${used.summary}.`, daysAdvanced: 0 };
      } };
    }
  }
  if (screenId === 'market.warehouse') {
    if (verb === 'rent') {
      return { text: `Thuê kho tại ${city.nameVi}, ${WAREHOUSE_RENT} linh thạch, 1 ngày, sức chứa 200.`, apply: () => {
        const warehouse = warehouseOf(state, city.id, true);
        if (warehouse.rented) throw new SimError('warehouse.rented', 'Kho thành này đã thuê rồi.');
        sink(state, WAREHOUSE_RENT, 'warehouse.rent', `Thuê kho ${city.nameVi}`);
        warehouse.rented = true;
        advanceClock(state, 1);
        return { message: `Đã thuê kho ${city.nameVi}.`, daysAdvanced: 1 };
      } };
    }
    const item = requireItem(parts[1]);
    const warehouse = warehouseOf(state, city.id, false);
    if (verb === 'store') {
      if (!warehouse?.rented) throw new SimError('warehouse.not_rented', 'Hãy thuê kho trước khi cất hàng.');
      const qty = Math.min(resolveQty(quantity), cityItemQty(state, city.id, item.id));
      if (qty < 1) throw new SimError('bag.insufficient', `Không có ${item.nameVi} để cất.`);
      const free = (warehouse.capacity || 200) - storedTotal(warehouse);
      const moved = Math.min(qty, free);
      if (moved < 1) throw new SimError('warehouse.full', 'Kho đã đầy.');
      return { text: `Cất ${moved} ${item.nameVi} vào kho ${city.nameVi}. Còn ${free} chỗ.`, apply: () => {
        if (!warehouse.items) warehouse.items = {};
        addQty(state, city.id, item.id, -moved);
        const next = storedQty(warehouse, item.id) + moved;
        warehouse.items[item.id] = next;
        return { message: `Đã cất ${moved} ${item.nameVi} vào kho.`, daysAdvanced: 0 };
      } };
    }
    if (verb === 'take') {
      if (!warehouse) throw new SimError('warehouse.not_rented', 'Thành này chưa có kho.');
      const qty = Math.min(resolveQty(quantity), storedQty(warehouse, item.id));
      if (qty < 1) throw new SimError('warehouse.empty', `Kho không có ${item.nameVi}.`);
      return { text: `Lấy ${qty} ${item.nameVi} từ kho về túi ${city.nameVi}.`, apply: () => {
        warehouse.items[item.id] = storedQty(warehouse, item.id) - qty;
        if (warehouse.items[item.id] <= 0) delete warehouse.items[item.id];
        addQty(state, city.id, item.id, qty);
        return { message: `Đã lấy ${qty} ${item.nameVi} ra túi.`, daysAdvanced: 0 };
      } };
    }
  }
  if (screenId === 'market.bank') {
    const bank = state.bank || { debt: 0, creditLimit: 1500, lastInterestDayIndex: state.clock?.dayIndex ?? 0 };
    if (verb === 'deposit') {
      const amount = Math.min(resolveMoney(quantity, 100), state.ledger?.liquid ?? 0);
      if (amount < 1) throw new SimError('ledger.insufficient', 'Túi không còn linh thạch để gửi.');
      return { text: `Gửi ${amount} linh thạch vào mật khố.`, apply: () => {
        try { transferToSafe(state, amount); }
        catch (error) { throw new SimError(error.code || 'ledger.insufficient', error.message || 'Không đủ linh thạch.'); }
        return { message: `Đã gửi ${amount} linh thạch vào mật khố.`, daysAdvanced: 0 };
      } };
    }
    if (verb === 'withdraw') {
      const amount = Math.min(resolveMoney(quantity, 100), state.ledger?.safe ?? 0);
      if (amount < 1) throw new SimError('ledger.insufficient', 'Mật khố không còn linh thạch để rút.');
      return { text: `Rút ${amount} linh thạch từ mật khố về túi.`, apply: () => {
        try { withdrawFromSafe(state, amount); }
        catch (error) { throw new SimError(error.code || 'ledger.insufficient', error.message || 'Mật khố không đủ.'); }
        return { message: `Đã rút ${amount} linh thạch về túi.`, daysAdvanced: 0 };
      } };
    }
    if (verb === 'borrow') {
      const room = Math.max(0, (bank.creditLimit ?? 1500) - (bank.debt ?? 0));
      const amount = Math.min(resolveMoney(quantity, 100), room);
      if (amount < 1) throw new SimError('bank.credit', 'Đã chạm hạn mức vay.');
      return { text: `Vay ${amount} linh thạch. Nợ thành ${(bank.debt ?? 0) + amount}. Lãi 2% nhập gốc vào ngày mùng một.`, apply: () => {
        if (!state.bank) state.bank = { debt: 0, creditLimit: 1500, lastInterestDayIndex: state.clock.dayIndex };
        source(state, amount, 'bank.borrow', `Vay ${amount} linh thạch`);
        state.bank.debt = (state.bank.debt || 0) + amount;
        return { message: `Đã vay ${amount} linh thạch. Nợ hiện là ${state.bank.debt}.`, daysAdvanced: 0 };
      } };
    }
    if (verb === 'repay') {
      const amount = Math.min(resolveMoney(quantity, 100), bank.debt || 0, state.ledger?.liquid ?? 0);
      if ((bank.debt || 0) <= 0) throw new SimError('bank.debt', 'Không có nợ để trả.');
      if (amount < 1) throw new SimError('ledger.insufficient', 'Không đủ linh thạch để trả nợ.');
      return { text: `Trả ${amount} linh thạch vào sổ nợ. Nợ còn ${Math.max(0, (state.bank.debt || 0) - amount)}.`, apply: () => {
        sink(state, amount, 'bank.repay', `Trả nợ ${amount} linh thạch`);
        state.bank.debt = Math.max(0, (state.bank.debt || 0) - amount);
        return { message: `Đã trả ${amount} linh thạch. Nợ còn ${state.bank.debt}.`, daysAdvanced: 0 };
      } };
    }
  }
  if (screenId === 'caravan.routes' && verb === 'dispatch') {
    const dest = findCity(Number(parts[1]));
    if (!dest) throw new SimError('world.city', 'Không có thành này để phái đoàn.');
    if (dest.id === city.id) throw new SimError('caravan.same_city', 'Đoàn không đi vòng trong cùng một thành.');
    const path = findShortestPath(city.id, dest.id);
    if (path.pathNodeIds.length < 2 || path.baseDays <= 0) throw new SimError('caravan.blocked', 'Chưa có đường cho thương đoàn.');
    const enroute = (state.caravans || []).filter((caravan) => caravan.status === 'enroute');
    if (enroute.length >= MAX_CARAVANS) throw new SimError('caravan.limit', `Chỉ giữ ${MAX_CARAVANS} đoàn trên đường.`);
    const fee = Math.max(20, path.baseDays * 12);
    const cargo = bestCargo(state, city.id, dest.id);
    const cargoText = cargo ? `${cargo.send} ${cargo.item.nameVi}` : 'không hàng, chỉ nhận tiền công mỏng';
    return { text: `Phái đoàn tới ${dest.nameVi}, ${path.baseDays} ngày đường, phí ${fee} linh thạch, chở ${cargoText}. Tiền về khi đoàn tới.`, apply: () => {
      sink(state, fee, 'caravan.fee', `Phí đoàn tới ${dest.nameVi}`);
      if (cargo) addQty(state, city.id, cargo.item.id, -cargo.send);
      advanceClock(state, 1);
      if (!Array.isArray(state.caravans)) state.caravans = [];
      const id = state.caravans.reduce((max, caravan) => Math.max(max, caravan.id || 0), 0) + 1;
      state.caravans.push({
        id,
        fromCityId: city.id,
        toCityId: dest.id,
        departDayIndex: state.clock.dayIndex,
        arriveDayIndex: state.clock.dayIndex + path.baseDays,
        cargoItemId: cargo?.item.id ?? null,
        cargoQty: cargo?.send ?? 0,
        danger: path.danger,
        status: 'enroute'
      });
      return { message: `Đoàn ${id} đã lên đường tới ${dest.nameVi}, dự tới sau ${path.baseDays} ngày.`, daysAdvanced: 1 };
    } };
  }
  if (screenId === 'cultivation.farm' && verb === 'harvest_all') {
    const plots = farmList(state, false).filter((p) => p.cityId === city.id);
    const readyPlots = plots.filter((p) => measurePlot(p, state.clock.dayIndex, state).ready);
    if (!readyPlots.length) throw new SimError('farm.none_ready', 'Chưa có thửa linh điền nào chín để thu hoạch.');
    const isBeast = state.cultivation?.daoPath === 'beast';
    return { text: `Thu hoạch đồng loạt ${readyPlots.length} thửa chín tại ${city.nameVi}, tốn 2 ngày.`, apply: () => {
      const gainedMap = new Map();
      for (const plot of readyPlots) {
        const progress = measurePlot(plot, state.clock.dayIndex, state);
        const yieldQty = progress.seed.outputQty + (isBeast ? 1 : 0);
        addQty(state, city.id, progress.seed.outputItemId, yieldQty);
        const itemName = findItem(progress.seed.outputItemId)?.nameVi || 'hoa lợi';
        gainedMap.set(itemName, (gainedMap.get(itemName) || 0) + yieldQty);
        plot.seedId = null;
        plot.plantedDayIndex = null;
        plot.waterCount = 0;
        plot.growthDays = 0;
        if (isBeast) {
          const c = ensureCultivationState(state);
          c.cultivationExp = clamp(c.cultivationExp + 12, 0, 2500);
          c.foundation = clamp((c.foundation || 80) + 3, 0, 100);
          syncSubStage(state, CULTIVATION_TIERS);
          awardGuildXp(state, 'gatherer_guild', 14);
        } else {
          awardGuildXp(state, 'gatherer_guild', 8);
        }
      }
      advanceClock(state, 2);
      const summary = [...gainedMap.entries()].map(([n, q]) => `${q} ${n}`).join(', ');
      logChronicle(state, 'Thu hoạch hàng loạt', `Gặt ${readyPlots.length} thửa tại ${city.nameVi}: ${summary}.`);
      return { message: `Đã thu hoạch ${readyPlots.length} thửa chín: ${summary}${isBeast ? ' (Linh Thực bonus!)' : ''}.`, daysAdvanced: 2 };
    } };
  }
  if (screenId === 'cultivation.farm') {
    if (verb === 'rent_plot') {
      const plots = farmList(state, false).filter((plot) => plot.cityId === city.id);
      if (plots.filter((plot) => plot.rented).length >= MAX_PLOTS_PER_CITY) {
        throw new SimError('farm.limit', `Mỗi thành chỉ thuê ${MAX_PLOTS_PER_CITY} thửa.`);
      }
      return { text: `Thuê một thửa linh điền tại ${city.nameVi}, ${PLOT_RENT} linh thạch, 1 ngày.`, apply: () => {
        sink(state, PLOT_RENT, 'farm.rent', `Thuê linh điền ${city.nameVi}`);
        const open = farmList(state, true).find((plot) => plot.cityId === city.id && plot.rented !== true && !plot.seedId);
        if (open) open.rented = true;
        else {
          const id = farmList(state, true).reduce((max, plot) => Math.max(max, plot.id || 0), 0) + 1;
          state.farms.push({ id, cityId: city.id, items: {}, rented: true, seedId: null, plantedDayIndex: null, waterCount: 0, growthDays: 0 });
        }
        advanceClock(state, 1);
        return { message: `Đã thuê thửa linh điền tại ${city.nameVi}.`, daysAdvanced: 1 };
      } };
    }
    if (verb === 'plant') {
      const plot = plotById(state, parts[1]);
      const seed = findSeed(parts[2]);
      if (!seed) throw new SimError('farm.seed', 'Không có giống này.');
      if (plot.rented !== true) throw new SimError('farm.plot', 'Thửa chưa thuê, chưa gieo được.');
      if (plot.seedId) throw new SimError('farm.plot', 'Thửa đang có cây.');
      return { text: `Gieo ${seed.nameVi} trên thửa ${plot.id}, ${seed.cost} linh thạch, 2 ngày. Chín sau ${seed.growDays} ngày, tưới rút bớt.`, apply: () => {
        sink(state, seed.cost, 'farm.plant', `Gieo ${seed.nameVi}`);
        const finish = state.clock.dayIndex + 2;
        plot.seedId = seed.id;
        plot.plantedDayIndex = finish;
        plot.waterCount = 0;
        plot.growthDays = 0;
        advanceClock(state, 2);
        return { message: `Đã gieo ${seed.nameVi} trên thửa ${plot.id}.`, daysAdvanced: 2 };
      } };
    }
    if (verb === 'water') {
      const plot = plotById(state, parts[1]);
      const progress = measurePlot(plot, state.clock.dayIndex, state);
      if (!progress.seed) throw new SimError('farm.plot', 'Thửa chưa có giống để tưới.');
      if (progress.ready) throw new SimError('farm.ready', 'Thửa đã chín, hãy thu hoạch.');
      if ((plot.waterCount || 0) >= 3) throw new SimError('farm.water', 'Thửa đã tưới đủ ba lượt.');
      return { text: `Tưới linh thủy thửa ${plot.id}, 5 linh thạch. Mỗi lượt rút một ngày chín, tối đa ba lượt.`, apply: () => {
        sink(state, 5, 'farm.water', `Tưới thửa ${plot.id}`);
        plot.waterCount = (plot.waterCount || 0) + 1;
        return { message: `Đã tưới thửa ${plot.id}. Lượt tưới: ${plot.waterCount}.`, daysAdvanced: 0 };
      } };
    }
    if (verb === 'harvest') {
      const plot = plotById(state, parts[1]);
      const progress = measurePlot(plot, state.clock.dayIndex, state);
      if (!progress.seed) throw new SimError('farm.plot', 'Thửa không có gì để gặt.');
      if (!progress.ready) throw new SimError('farm.not_ready', `Còn ${progress.need - progress.grown} ngày nữa mới chín.`);
      const output = findItem(progress.seed.outputItemId);
      const isBeast = state.cultivation?.daoPath === 'beast';
      const yieldQty = progress.seed.outputQty + (isBeast ? 1 : 0);
      return { text: `Gặt thửa ${plot.id}, nhận ${yieldQty} ${output?.nameVi || 'hàng'}, tốn 2 ngày.`, apply: () => {
        addQty(state, city.id, progress.seed.outputItemId, yieldQty);
        const name = output?.nameVi || 'hoa lợi';
        plot.seedId = null;
        plot.plantedDayIndex = null;
        plot.waterCount = 0;
        plot.growthDays = 0;
        let bonusNote = '';
        if (isBeast) {
          const c = ensureCultivationState(state);
          c.cultivationExp = clamp(c.cultivationExp + 12, 0, 2500);
          c.foundation = clamp((c.foundation || 80) + 3, 0, 100);
          syncSubStage(state, CULTIVATION_TIERS);
          awardGuildXp(state, 'gatherer_guild', 14);
          bonusNote = ' (Linh Thực: +1 sản lượng, +12 Tu Vi, +3 căn cơ)';
        } else {
          awardGuildXp(state, 'gatherer_guild', 8);
        }
        advanceClock(state, 2);
        logChronicle(state, 'Thu hoạch linh điền', `Gặt được ${yieldQty} ${name} tại ${city.nameVi}.`);
        return { message: `Thu ${yieldQty} ${name} từ thửa ${plot.id}${bonusNote}.`, daysAdvanced: 2 };
      } };
    }
  }
  if (screenId === 'professions.trades') {
    if (verb === 'work_labor') {
      if ((state.player?.fatigue ?? 0) >= 90) throw new SimError('profession.fatigue', 'Quá mệt, không làm thuê được.');
      if ((state.player?.stamina ?? 0) < 15) throw new SimError('profession.stamina', 'Thể lực không đủ một ngày công. Hãy dùng hồi nguyên đan hoặc nghỉ.');
      return { text: `Làm thuê một ngày tại ${city.nameVi}, nhận ${LABOR_PAY} linh thạch, mệt +8, thể lực -15.`, apply: () => {
        source(state, LABOR_PAY, 'profession.labor', 'Công nhật xưởng thành');
        bumpFatigue(state, 8);
        state.player.stamina = clamp((state.player.stamina || 0) - 15, 0, state.player.maxStamina || 120);
        advanceClock(state, 1);
        return { message: `Làm xong một ngày công, nhận ${LABOR_PAY} linh thạch.`, daysAdvanced: 1 };
      } };
    }
    if (verb === 'craft') {
      const recipe = findRecipe(parts[1]);
      if (!recipe) throw new SimError('recipe.missing', 'Không có phương này.');
      if ((state.cultivation?.realmTier ?? 0) < recipe.minRealmTier) {
        throw new SimError('recipe.tier', `Cần cảnh giới bậc ${recipe.minRealmTier} mới luyện được.`);
      }
      for (const part of recipe.ingredients) {
        const have = cityItemQty(state, city.id, part.itemId);
        if (have < part.qty) {
          const missing = findItem(part.itemId);
          throw new SimError('recipe.ingredients', `Thiếu ${part.qty - have} ${missing?.nameVi || 'nguyên liệu'}.`);
        }
      }
      const output = findItem(recipe.outputItemId);
      const c = ensureCultivationState(state);
      const isAlchemyRecipe = recipe.category === 'alchemy';
      const guildCode = isAlchemyRecipe ? 'alchemist_guild' : 'forger_guild';
      const gRank = getGuildRank(state, guildCode);
      const isAlchemyPath = c.daoPath === 'alchemy';
      const isForgingPath = c.daoPath === 'forging' && !isAlchemyRecipe;
      const isTalismanPath = c.daoPath === 'talisman' && (recipe.outputItemId === 17 || recipe.outputItemId === 28);
      const qiCost = 5 + (recipe.minRealmTier ?? 0) * 4;
      const canChannelQi = c.spiritQi >= qiCost;
      const pillRoomLv = state.abode?.founded ? Math.max(0, Math.trunc(state.abode.facilities?.pillRoom || 0)) : 0;
      let feeMult = canChannelQi ? 0.7 : 1.0;
      if (isAlchemyPath && isAlchemyRecipe) feeMult *= 0.8;
      if (isForgingPath) feeMult *= 0.75;
      if (gRank > 0) feeMult *= Math.max(0.65, 1 - gRank * 0.05);
      if (pillRoomLv > 0) feeMult *= Math.max(0.7, 1 - pillRoomLv * 0.06);
      const actualFee = Math.max(1, Math.round(recipe.fee * feeMult));
      let expGain = canChannelQi ? (12 + (recipe.minRealmTier ?? 0) * 8) : 5;
      if (isAlchemyPath && isAlchemyRecipe) expGain = Math.round(expGain * 1.4);
      const talismanBonus = isTalismanPath ? 1 : 0;
      const previewOutQty = recipe.outputQty + talismanBonus;
      const qiNote = canChannelQi
        ? ` (dẫn ${qiCost} linh khí${isAlchemyPath ? ', Đan Tu' : ''}${isForgingPath ? ', Khí Tu' : ''}${gRank ? `, Hội bậc ${gRank}` : ''}: +${expGain} Tu Vi, +1 Trí)`
        : ` (+${expGain} Tu Vi)`;
      return { text: `Luyện ${recipe.nameVi}: phí ${actualFee} linh thạch, nguyên liệu ${ingredientText(recipe)}, ra ${previewOutQty} ${output?.nameVi || 'thành phẩm'}, 1 ngày${qiNote}.`, apply: () => {
        sink(state, actualFee, 'profession.craft', `Phí luyện ${recipe.nameVi}`);
        for (const part of recipe.ingredients) addQty(state, city.id, part.itemId, -part.qty);
        let finalQty = previewOutQty;
        let masterworkNote = '';
        if (gRank > 0 || pillRoomLv > 0) {
          const rng = createRng((state.rngState ?? 1) >>> 0 || 1);
          const procChance = Math.min(95, gRank * 15 + pillRoomLv * 10);
          const proc = rng.nextInt(1, 100) <= procChance;
          state.rngState = rng.getSeed();
          if (proc) {
            finalQty += 1;
            masterworkNote = pillRoomLv > 0 && gRank === 0 ? ' · Đan Phòng tuyệt phẩm (+1)' : ' · Công hội tuyệt phẩm (+1)';
          }
        }
        addQty(state, city.id, recipe.outputItemId, finalQty);
        c.cultivationExp = clamp(c.cultivationExp + expGain, 0, 2500);
        syncSubStage(state, CULTIVATION_TIERS);
        const gXp = awardGuildXp(state, guildCode, 16 + (recipe.minRealmTier ?? 0) * 8);
        if (canChannelQi) {
          c.spiritQi = Math.max(0, c.spiritQi - qiCost);
          if (state.player?.attributes) {
            state.player.attributes.int = Math.min(150, (state.player.attributes.int ?? 50) + 1);
          }
        }
        advanceClock(state, 1);
        const xpNote = gXp ? ` · +${gXp} EXP công hội` : '';
        return { message: `Luyện xong ${finalQty} ${output?.nameVi || 'thành phẩm'}${masterworkNote}${xpNote}${qiNote}.`, daysAdvanced: 1 };
      } };
    }
  }
  throw new SimError('economy.unknown_command', 'Lệnh thương nghiệp không hợp.');
}

export function previewEconomyCommand(state, screenId, commandId, quantity) {
  try {
    return commandPlan(state, screenId, commandId, quantity).text;
  } catch (error) {
    return error.message || 'Không thể thực hiện.';
  }
}

export function executeEconomyCommand(state, screenId, commandId, quantity) {
  const plan = commandPlan(state, screenId, commandId, quantity);
  return plan.apply();
}

function settleCaravans(state, start, end) {
  for (const caravan of state.caravans || []) {
    if (caravan.status !== 'enroute') continue;
    if (caravan.arriveDayIndex <= start || caravan.arriveDayIndex > end) continue;
    const dest = findCity(caravan.toCityId);
    let payout = 0;
    if (caravan.cargoItemId && caravan.cargoQty > 0) {
      const item = findItem(caravan.cargoItemId);
      if (item) {
        const rng = createRng((caravan.arriveDayIndex * 17 + caravan.id * 13 + caravan.toCityId) >>> 0 || 1);
        const spyLevel = (state.worldSim?.spies?.[caravan.toCityId]?.level ?? 0) + (state.worldSim?.spies?.[caravan.fromCityId]?.level ?? 0);
        const lck = state.player?.attributes?.lck ?? 50;
        let bestLdr = 50;
        for (const r of state.social?.retainers || []) {
          const hero = findHero(r.npcId);
          if (hero?.stats?.ldr > bestLdr) bestLdr = hero.stats.ldr;
        }
        const riskPct = clamp(Math.min(35, (caravan.danger || 1) * 5) - spyLevel * 6 - Math.floor(Math.max(0, lck - 50) / 6) - Math.floor(Math.max(0, bestLdr - 50) / 10), 2, 35);
        const loss = rng.nextInt(1, 100) <= riskPct;
        const unit = getCityItemPrice(state, caravan.toCityId, item).sellPrice;
        payout = unit * caravan.cargoQty;
        if (loss) payout = Math.floor(payout * 70 / 100);
      }
    } else {
      const travelDays = Math.max(1, caravan.arriveDayIndex - caravan.departDayIndex);
      payout = Math.min(24, travelDays * 4);
    }
    if (payout > 0) source(state, payout, 'caravan.sale', `Đoàn ${caravan.id} về sổ tại ${dest?.nameVi || 'thành'}`);
    state.player.fame = clamp((state.player?.fame || 0) + 1, 0, 99999);
    caravan.status = 'settled';
    caravan.payout = payout;
    logChronicle(state, 'Thương đoàn về sổ', `Đoàn ${caravan.id} tới ${dest?.nameVi || 'nơi hẹn'}, thu ${payout} linh thạch.`);
  }
  const settled = (state.caravans || []).filter((caravan) => caravan.status === 'settled');
  if (settled.length > 24) {
    const drop = new Set(settled.slice(0, settled.length - 24).map((caravan) => caravan.id));
    state.caravans = state.caravans.filter((caravan) => caravan.status === 'enroute' || !drop.has(caravan.id));
  }
}

function growFarms(state, endDay) {
  for (const plot of state.farms || []) {
    const before = plot.growthDays || 0;
    const progress = measurePlot(plot, endDay, state);
    if (!progress.seed) continue;
    plot.growthDays = progress.grown;
    const wasReady = before >= progress.need && before > 0;
    if (progress.ready && !wasReady) {
      logChronicle(state, 'Linh điền chín', `${progress.seed.nameVi} trên thửa ${plot.id} đã đủ ngày thu hoạch.`);
    }
  }
}

function compoundInterest(state, start, end) {
  if (!state.bank) return;
  for (let dayIndex = start + 1; dayIndex <= end; dayIndex += 1) {
    if (fromDayIndex(dayIndex).day !== 1) continue;
    if (dayIndex <= (state.bank.lastInterestDayIndex ?? -1)) continue;
    state.bank.lastInterestDayIndex = dayIndex;
    const debt = Math.max(0, Math.round(state.bank.debt || 0));
    if (debt > 0 && debt < DEBT_CEILING) {
      const interest = Math.min(INTEREST_CAP, Math.max(1, Math.floor(debt * 2 / 100)));
      state.bank.debt = Math.min(DEBT_CEILING, debt + interest);
      if (interest >= 20) logChronicle(state, 'Lãi tiền trang', `Nợ nhập thêm ${interest} linh thạch lãi. Dư nợ ${state.bank.debt}.`);
    }
    const safe = Math.max(0, Math.round(state.ledger?.safe || 0));
    const bonus = Math.min(SAFE_INTEREST_CAP, Math.floor(safe * 5 / 1000));
    if (bonus > 0) source(state, bonus, 'bank.interest', 'Lãi mỏng của mật khố');
  }
}

/** Settle the closed interval (clock.dayIndex - days, clock.dayIndex]. Idempotent for the same window. */
export function tickEconomyDays(state, days) {
  const span = Math.max(0, Math.trunc(Number(days) || 0));
  if (!span || !state?.clock) return;
  const end = state.clock.dayIndex;
  const start = end - span;
  settleCaravans(state, start, end);
  growFarms(state, end);
  compoundInterest(state, start, end);
}
