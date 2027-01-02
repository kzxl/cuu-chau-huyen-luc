/** Bargaining with the shopkeeper of the city: a lower price for tact, or a higher one for goodwill. */
import { createRng } from '../core/rng.js';
import { SimError } from '../core/state.js';
import { findCity } from '../core/world-data.js';
import { findItem, isSoldAt } from './economy-data.js';
import { buyGoods, getCityItemPrice } from './economy.js';
import { keeperOfPlace } from './local-npcs.js';
import { adjustAffinity } from './npc-interactions/shared.js';

const PATIENCE_PER_DAY = 3;
/** A keeper bargains over a handful of pieces, never over a whole cartload. */
const MAX_QTY = 10;
/** How far short of success an offer may fall and still draw a counter-offer. */
const COUNTER_WINDOW = 30;
const COUNTER_CUT = 4;
const TIP_PCT = 20;
const TIP_MIN = 5;
const TIP_PER_AFFINITY = 20;
const TIP_MAX_AFFINITY = 4;

const OFFERS = {
  soft: { label: 'Xin bớt chút ít', cut: 6, chance: 65, patience: 1, affinity: 0, refusalVi: 'cười trừ: "Giá này là giá người quen rồi đấy."' },
  fair: { label: 'Trả giá thẳng', cut: 11, chance: 40, patience: 1, affinity: -1, refusalVi: 'lắc đầu: "Bớt thế thì ta lấy gì nuôi tiểu nhị?"' },
  hard: { label: 'Ép giá mạnh', cut: 17, chance: 15, patience: 2, affinity: -2, refusalVi: 'sầm mặt: "Khách tới mua hay tới phá quán?"' },
};

function hereOf(state) {
  return findCity(state.player?.currentCityId ?? 1);
}

function affinityWith(state, npcId) {
  return Math.trunc(Number(state.social?.affinity?.[npcId]) || 0);
}

/** Bargaining so far today with this city's keeper. A new day or another city starts afresh. */
function talksToday(state, cityId) {
  const day = state.clock?.dayIndex ?? 0;
  const talks = state.haggle;
  return talks?.day === day && talks.cityId === cityId ? talks : { day, cityId, patience: PATIENCE_PER_DAY, counter: null };
}

function requireGoods(city, itemId) {
  const item = findItem(Number(itemId));
  if (!item || !isSoldAt(item, city.id)) throw new SimError('haggle.not_sold', 'Quầy này không bán món đó.');
  return item;
}

function resolveQty(value) {
  return Math.max(1, Math.min(MAX_QTY, Math.trunc(Number(value) || 1)));
}

/** Never at or below what the same counter pays, or buying and selling back would print money. */
function cutPrice(price, cutPct) {
  return Math.min(price.buyPrice, Math.max(price.sellPrice + 1, Math.round(price.buyPrice * (100 - cutPct) / 100)));
}

function chanceOf(state, vendor, offer, talks) {
  const tact = ((state.player?.attributes?.com ?? 50) - 50) * 0.3;
  const trader = state.cultivation?.daoPath === 'merchant' ? 8 : 0;
  const tired = (PATIENCE_PER_DAY - talks.patience) * 8;
  return Math.max(5, Math.min(95, Math.round(offer.chance + affinityWith(state, vendor.id) * 0.3 + tact + trader - tired)));
}

function tipFor(price, qty) {
  const extra = Math.max(TIP_MIN, Math.round(price.buyPrice * qty * TIP_PCT / 100));
  return { extra, affinity: Math.min(TIP_MAX_AFFINITY, 1 + Math.floor(extra / TIP_PER_AFFINITY)) };
}

/** The keeper as shown on top of the market screen. */
export function marketVendor(state) {
  const city = hereOf(state);
  const vendor = keeperOfPlace(city.id, 'shop');
  const shock = state.cityMarketShocks?.[city.id] ?? state.cityMarketShocks?.[String(city.id)];
  const isShocked = Boolean(shock && typeof shock === 'object' && (shock.expiresDay == null || shock.expiresDay > (state.clock?.dayIndex ?? 0)));
  const result = {
    id: vendor.id,
    nameVi: vendor.nameVi,
    titleVi: vendor.titleVi,
    portrait: vendor.portrait,
    affinity: affinityWith(state, vendor.id),
    patience: talksToday(state, city.id).patience,
    maxPatience: PATIENCE_PER_DAY,
  };
  result.quoteVi = isShocked
    ? `Chợ ${city.nameVi} đang biến động, đạo hữu cứ xem kỹ giá rồi hãy quyết.`
    : greetingVi(result);
  return result;
}

function greetingVi(vendor) {
  if (vendor.patience <= 0) return 'xua tay: "Hôm nay không nói chuyện giá nữa. Mua thì mua, không thì mai hãy tới."';
  if (vendor.affinity >= 60) return 'kéo ghế mời ngồi: "Người nhà cả, cứ nói một giá xem nào."';
  if (vendor.affinity >= 25) return 'gảy bàn tính: "Khách quen thì ta còn nói chuyện được."';
  return 'nhìn món hàng rồi nhìn bạn: "Hàng tốt đấy. Khách định trả bao nhiêu?"';
}

export function haggleView(state, itemId, quantity, lineVi = '') {
  const city = hereOf(state);
  const item = requireGoods(city, itemId);
  const qty = resolveQty(quantity);
  const price = getCityItemPrice(state, city.id, item);
  const vendor = marketVendor(state);
  const talks = talksToday(state, city.id);
  const cash = state.ledger?.liquid ?? 0;
  const choice = (kind, label, total, noteVi, blockedVi = '') => ({
    commandId: `haggle:${kind}:${item.id}:${qty}`,
    label,
    total,
    noteVi,
    blockedVi: blockedVi || (cash < total ? 'Không đủ linh thạch' : ''),
  });

  const choices = [];
  if (talks.counter?.itemId === item.id) {
    choices.push(choice('counter', 'Chốt giá chủ quán đưa ra', talks.counter.unit * qty, `${talks.counter.unit} mỗi món, chắc chắn được`));
  }
  let lastUnit = price.buyPrice;
  for (const [kind, offer] of Object.entries(OFFERS)) {
    const unit = cutPrice(price, offer.cut);
    let blockedVi = '';
    if (unit >= price.buyPrice) blockedVi = 'Giá đã sát vốn, không bớt được nữa';
    else if (unit >= lastUnit) blockedVi = 'Không rẻ hơn cách trên';
    else if (talks.patience < offer.patience) blockedVi = 'Chủ quán hết kiên nhẫn hôm nay';
    lastUnit = Math.min(lastUnit, unit);
    const riskVi = offer.affinity ? `, hỏng thì hảo cảm ${offer.affinity}` : '';
    choices.push(choice(kind, offer.label, unit * qty, `${unit} mỗi món, dễ được ${chanceOf(state, vendor, offer, talks)}%${riskVi}`, blockedVi));
  }
  const tip = tipFor(price, qty);
  choices.push(
    choice('list', 'Mua đúng giá', price.buyPrice * qty, `${price.buyPrice} mỗi món`),
    choice('tip', 'Trả hào phóng', price.buyPrice * qty + tip.extra, `Đưa dư ${tip.extra}, hảo cảm +${tip.affinity}`,
      vendor.affinity >= 100 ? 'Hảo cảm đã trọn vẹn' : '')
  );
  return {
    item: { id: item.id, nameVi: item.nameVi },
    qty,
    maxQty: MAX_QTY,
    listUnit: price.buyPrice,
    vendor,
    lineVi: `${vendor.nameVi} ${lineVi || greetingVi(vendor)}`,
    choices,
  };
}

function closeDeal(state, city, item, qty, total, noteVi) {
  const bought = buyGoods(state, { city, item, qty, total });
  state.haggle = null;
  return { ...bought, message: `${noteVi} Nhận ${qty} ${item.nameVi}, trả ${total} linh thạch.` };
}

function makeOffer(state, city, item, qty, kind) {
  const offer = OFFERS[kind];
  const price = getCityItemPrice(state, city.id, item);
  const vendor = marketVendor(state);
  const talks = talksToday(state, city.id);
  const chance = chanceOf(state, vendor, offer, talks);
  const rng = createRng((state.rngState ?? 1) >>> 0 || 1);
  const roll = rng.nextInt(0, 99);
  state.rngState = rng.getSeed();
  if (roll < chance) {
    const total = cutPrice(price, offer.cut) * qty;
    return closeDeal(state, city, item, qty, total, `${vendor.nameVi} gật đầu, bớt ${price.buyPrice * qty - total} linh thạch.`);
  }
  // Someone who was nearly persuaded names a price of their own.
  const counterUnit = cutPrice(price, COUNTER_CUT);
  const isTempted = kind !== 'soft' && roll < chance + COUNTER_WINDOW && counterUnit < price.buyPrice;
  state.haggle = {
    ...talks,
    patience: Math.max(0, talks.patience - offer.patience),
    counter: isTempted ? { itemId: item.id, unit: counterUnit } : talks.counter,
  };
  if (offer.affinity && !isTempted) adjustAffinity(state, vendor.id, offer.affinity);
  const lineVi = isTempted ? `ngẫm một lúc: "Thôi thì ${counterUnit} một món, không bớt hơn nữa."` : offer.refusalVi;
  return { message: `${vendor.nameVi} ${lineVi}`, daysAdvanced: 0, haggle: haggleView(state, item.id, qty, lineVi) };
}

/** `haggle:<open|counter|soft|fair|hard|list|tip>:<itemId>:<qty>` */
export function executeHaggleCommand(state, commandId) {
  const [, action, itemId, rawQty] = String(commandId ?? '').split(':');
  const city = hereOf(state);
  const item = requireGoods(city, itemId);
  const qty = resolveQty(rawQty);
  const view = haggleView(state, item.id, qty);
  if (action === 'open') return { message: view.lineVi, daysAdvanced: 0, haggle: view };

  const choice = view.choices.find((c) => c.commandId === `haggle:${action}:${item.id}:${qty}`);
  if (!choice) throw new SimError('haggle.invalid', 'Chủ quán chưa đưa ra giá đó.');
  if (choice.blockedVi) throw new SimError('haggle.blocked', `${choice.blockedVi}.`);
  if (OFFERS[action]) return makeOffer(state, city, item, qty, action);
  if (action === 'tip') {
    const tip = tipFor(getCityItemPrice(state, city.id, item), qty);
    const before = view.vendor.affinity;
    const after = adjustAffinity(state, view.vendor.id, tip.affinity);
    return closeDeal(state, city, item, qty, choice.total, `${view.vendor.nameVi} mừng ra mặt, hảo cảm ${before} lên ${after}.`);
  }
  return closeDeal(state, city, item, qty, choice.total, action === 'counter' ? `Chốt giá với ${view.vendor.nameVi}.` : 'Tiền trao cháo múc.');
}
