/** Market pricing formula, pressure lines, export hints, and cached city best-trade hint map. */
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

import { PRICE_CAP_MULT, SELL_PERCENT, cityItemQty } from './shared.js';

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

const WAR_BUY_PERMILLE = 1120;
const BLOOD_MOON_RARE_PERMILLE = 1120;
const QI_TIDE_CHEAP_PERMILLE = 960;
const PRESSURE_MIN = 750;
const PRESSURE_MAX = 1450;

function cityHasActiveWar(state, city) {
  const factionId = Number(city?.factionId);
  if (!factionId) return false;
  const wars = state?.worldSim?.wars;
  if (!Array.isArray(wars) || wars.length === 0) return false;
  for (let i = 0; i < wars.length; i += 1) {
    const war = wars[i];
    if (!war || typeof war !== 'object') continue;
    if (Number(war.attackerId) === factionId || Number(war.defenderId) === factionId) return true;
  }
  return false;
}

function isEpicOrLegendary(item) {
  return item?.rarity === 'epic' || item?.rarity === 'legendary';
}

function isQiTideCheapGood(item) {
  if (!item) return false;
  if (item.rarity === 'common') return true;
  if (item.category === 'mount') return true;
  return Boolean(item.effect?.fatigueRelief);
}

function cityMarkPricePermille(state, cityId) {
  const marks = state?.cityMarks;
  if (!marks || typeof marks !== 'object') return 1000;
  const entry = marks[cityId] ?? marks[String(cityId)];
  if (!entry || typeof entry !== 'object') return 1000;
  if (!Object.prototype.hasOwnProperty.call(entry, 'pricePermille')) return 1000;
  const numeric = Number(entry.pricePermille);
  if (!Number.isFinite(numeric)) return 1000;
  return Math.round(numeric);
}

function marketPressurePermille(state, city, item) {
  let factor = 1000;
  if (cityHasActiveWar(state, city)) factor = Math.round(factor * WAR_BUY_PERMILLE / 1000);
  const sky = getCelestialPhenomenon(state?.clock?.dayIndex ?? 0).code;
  if (sky === 'blood_moon' && isEpicOrLegendary(item)) {
    factor = Math.round(factor * BLOOD_MOON_RARE_PERMILLE / 1000);
  } else if (sky === 'qi_tide' && isQiTideCheapGood(item)) {
    factor = Math.round(factor * QI_TIDE_CHEAP_PERMILLE / 1000);
  }
  factor = Math.round(factor * cityMarkPricePermille(state, city?.id) / 1000);
  return clamp(factor, PRESSURE_MIN, PRESSURE_MAX);
}

export function marketPressureLineVi(state, city) {
  const war = cityHasActiveWar(state, city);
  const sky = getCelestialPhenomenon(state?.clock?.dayIndex ?? 0).code;
  const moon = sky === 'blood_moon';
  const tide = sky === 'qi_tide';
  if (war && (moon || tide)) return 'Tông môn giao tranh và thiên tượng đang làm giá phường thị đổi.';
  if (war) return 'Tông môn đang giao tranh, hàng tại đây đắt hơn.';
  if (moon) return 'Huyết nguyệt đang đẩy giá trân bảo quý.';
  if (tide) return 'Linh triều đang dâng, hàng thường và đồ đi đường rẻ hơn một chút.';
  return '';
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

/** Buy-side scarcity for rare stock; shared by getCityItemPrice and buildCityBestTradeHintsMap so both stay in lockstep. */
export function rarityScarcityPermille(item) {
  return item?.rarity === 'legendary' ? 2200 : item?.rarity === 'epic' ? 1600 : 1000;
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
  const rarityScarcity = rarityScarcityPermille(def);
  const jitter = 980 + mulberry32NextInt0To40(((dayIndex * 1000 + cId * 50 + def.id) >>> 0) || 1);
  const scarcity = 920 + ((cId * 13 + def.id * 7 + (dayIndex % 10)) % 17) * 10;
  let buy = def.basePrice;
  buy = Math.round(buy * factor / 1000);
  buy = Math.round(buy * seasonPermille(month) / 1000);
  buy = Math.round(buy * wave / 1000);
  buy = Math.round(buy * origin / 1000);
  buy = Math.round(buy * rarityScarcity / 1000);
  buy = Math.round(buy * shockPermille(state, def.id) / 1000);
  buy = Math.round(buy * cityShockPermille(state, cId) / 1000);
  buy = Math.round(buy * scarcity / 1000);
  buy = Math.round(buy * jitter / 1000);
  buy = Math.round(buy * marketPressurePermille(state, city, def) / 1000);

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
    if (!isSoldAt(item, cityId)) continue;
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
  const wars = state?.worldSim?.wars;
  const cityMarks = state?.cityMarks;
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
  if (Array.isArray(wars) && wars.length > 0) {
    let warSig = '';
    for (let i = 0; i < wars.length; i += 1) {
      const war = wars[i];
      if (!war || typeof war !== 'object') continue;
      warSig += `${war.attackerId ?? 0}:${war.defenderId ?? 0},`;
    }
    if (warSig) sig += `|w:${warSig}`;
  }
  if (cityMarks && typeof cityMarks === 'object') {
    let markSig = '';
    for (const k in cityMarks) {
      if (!Object.prototype.hasOwnProperty.call(cityMarks, k)) continue;
      const entry = cityMarks[k];
      if (!entry || typeof entry !== 'object') continue;
      if (!Object.prototype.hasOwnProperty.call(entry, 'pricePermille')) continue;
      markSig += `${k}:${entry.pricePermille},`;
    }
    if (markSig) sig += `|k:${markSig}`;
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
  const itemRarityP = new Int32Array(itemCount);
  for (let ii = 0; ii < itemCount; ii += 1) {
    const item = ITEMS[ii];
    const base = item.basePrice;
    itemBase[ii] = base;
    itemRarityP[ii] = rarityScarcityPermille(item);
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
      buy = Math.round(buy * itemRarityP[ii] / 1000);
      buy = Math.round(buy * itemShockP[ii] / 1000);
      buy = Math.round(buy * cShock / 1000);
      buy = Math.round(buy * scarcity / 1000);
      buy = Math.round(buy * jitter / 1000);
      buy = Math.round(buy * marketPressurePermille(state, CITIES[ci], ITEMS[ii]) / 1000);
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
      if (!isSoldAt(ITEMS[ii], city.id)) continue;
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

