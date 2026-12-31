/** Notices the player puts up: coins held on a city's board until someone takes the job, does it, or nobody comes. */
import { createRng } from '../core/rng.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { SimError, ensureWorldSimState } from '../core/state.js';
import { findCity } from '../core/world-data.js';
import { HERO_NPCS } from './character-data.js';
import { addFame } from './character/shared.js';
import { CATEGORY_VI, ITEMS, RARITY_VI, findItem, isSoldAt, itemGroup } from './economy-data.js';
import { addQty } from './economy/shared.js';
import { getCityItemPrice } from './economy/pricing.js';
import { closeHunt, liveHunt } from './hunts.js';
import { governorOf, localNpcsForCity } from './local-npcs.js';
import { adjustAffinity, npcCityOf, pushWorldFeed, recordNpcMemory } from './npc-interactions/shared.js';
import { hurtHelper, isFreeToHelp } from './party.js';

const MAX_NOTICES = 3;
const POSTED_DAYS = 20;
/** Finished notices stay readable this long; the first days also raise an alert. */
const KEPT_DAYS = 10;
const NEWS_DAYS = 3;
const BOARD_FEE = { pct: 5, min: 5 };

/** `pay` multiplies the worth of the job, `daily` is the chance in percent that someone takes it on one day. */
const LEVELS = {
  low: { label: 'Thưởng vừa phải', itemPay: 1.15, huntPay: 1, daily: 6, affinity: 0 },
  fair: { label: 'Thưởng xứng công', itemPay: 1.4, huntPay: 1.4, daily: 15, affinity: 2 },
  high: { label: 'Thưởng hào phóng', itemPay: 1.8, huntPay: 2, daily: 35, affinity: 4 },
};
const RARITY_JOBS = {
  common: { maxQty: 10, days: 2, success: 100, appeal: 1.3 },
  uncommon: { maxQty: 10, days: 3, success: 95, appeal: 1 },
  rare: { maxQty: 5, days: 5, success: 85, appeal: 0.8 },
  epic: { maxQty: 2, days: 8, success: 70, appeal: 0.6 },
  legendary: { maxQty: 1, days: 12, success: 50, appeal: 0.4 },
};
const HUNT_JOBS = {
  easy: { days: 2, success: 90, appeal: 1.2 },
  fair: { days: 3, success: 75, appeal: 1 },
  hard: { days: 4, success: 50, appeal: 0.7 },
};
/** Part of the governor's coins the player offers on top of them, and what the player keeps of the credit. */
const HUNT_CREDIT = { cashPart: 0.6, famePart: 0.5, governorAffinity: 2 };
const FIGHTERS = ['guard', 'sword', 'monk', 'youth'];
const HERO_BONUS = 20;
/** Where notices of each kind are read and put up. */
const SCREENS = { item: 'trade.bazaar', hunt: 'military.arena' };
const STRANGER = { id: 0, nameVi: 'Một tán tu qua đường' };

const today = (state) => Math.trunc(Number(state.clock?.dayIndex) || 0);
const cityHere = (state) => Number(state.player?.currentCityId ?? 1);
const allNotices = (state) => state.notices?.list ?? [];
const isRunning = (notice) => notice.status === 'open' || notice.status === 'taken';

/** What is being asked for, whichever kind it is. */
function jobOf(state, kind, targetId, rawQty) {
  if (kind === 'hunt') {
    const hunt = liveHunt(state, targetId);
    if (!hunt) throw new SimError('notice.gone', 'Yêu thú này không còn trong lệnh truy nã.');
    const prize = findItem(hunt.reward.itemId);
    return {
      kind, targetId: hunt.id, qty: 1, maxQty: 1, hunt, ...HUNT_JOBS[hunt.grade],
      nameVi: hunt.nameVi,
      worth: Math.max(hunt.reward.cash * HUNT_CREDIT.cashPart, prize.basePrice),
      openDays: Math.min(POSTED_DAYS, hunt.expiresDay - today(state)),
    };
  }
  const item = kind === 'item' ? findItem(Number(targetId)) : null;
  if (!item || !isWanted(item, cityHere(state))) throw new SimError('notice.invalid', 'Món này không cần treo thưởng ở đây.');
  const job = RARITY_JOBS[item.rarity];
  const qty = Math.max(1, Math.min(job.maxQty, Math.trunc(Number(rawQty) || 1)));
  return {
    kind, targetId: item.id, qty, item, ...job,
    days: job.days + Math.floor((qty - 1) / 5),
    nameVi: item.nameVi,
    worth: Math.max(item.basePrice, getCityItemPrice(state, cityHere(state), item).buyPrice) * qty,
    openDays: POSTED_DAYS,
  };
}

/** Raw goods the counters of this city do not carry; anything else is quicker to buy. */
function isWanted(item, cityId) {
  return itemGroup(item.category) === 'material' && item.source !== 'cooked' && !isSoldAt(item, cityId);
}

function offerOf(job, level) {
  const reward = Math.round(job.worth * (job.kind === 'hunt' ? level.huntPay : level.itemPay));
  return { reward, fee: Math.max(BOARD_FEE.min, Math.round((reward * BOARD_FEE.pct) / 100)) };
}

const dailyChance = (job, level) => level.daily * job.appeal;
const chanceWithin = (daily, days) => Math.round(100 * (1 - (1 - daily / 100) ** days));

/** The notice that already asks for this, if any. */
function runningNotice(state, kind, targetId) {
  return allNotices(state).find((n) => isRunning(n) && n.kind === kind && n.targetId === Number(targetId)
    && (kind === 'hunt' || n.cityId === cityHere(state)));
}

function blockedReason(state, kind, targetId) {
  if (runningNotice(state, kind, targetId)) return 'Đã có tờ treo thưởng cho việc này';
  if (allNotices(state).filter(isRunning).length >= MAX_NOTICES) return `Mỗi lúc chỉ treo được ${MAX_NOTICES} tờ`;
  return '';
}

/** The dialog in which the player picks how many and how much to offer. */
function noticeView(state, job) {
  const cash = state.ledger?.liquid ?? 0;
  const blocked = blockedReason(state, job.kind, job.targetId);
  const choices = Object.entries(LEVELS).map(([key, level]) => {
    const { reward, fee } = offerOf(job, level);
    const likes = level.affinity ? `, người nhận hảo cảm +${level.affinity}` : '';
    return {
      commandId: `post:put:${job.kind}:${job.targetId}:${job.qty}:${key}`,
      label: level.label,
      total: reward + fee,
      noteVi: `${chanceWithin(dailyChance(job, level), job.openDays)}% có người nhận trong ${job.openDays} ngày${likes}`,
      blockedVi: blocked || (cash < reward + fee ? 'Không đủ linh thạch' : ''),
    };
  });
  const gainVi = job.kind === 'hunt'
    ? `Có người hạ được thì ngươi nhận ${huntGainVi(job.hunt)}. Tiền thưởng của lệnh truy nã và tu vi thuộc về người ra tay.`
    : `Tìm được thì hàng giao vào túi của ngươi ở ${findCity(cityHere(state)).nameVi}.`;
  return {
    screenId: SCREENS[job.kind],
    titleVi: `Treo thưởng · ${job.nameVi}`,
    subVi: `Tối đa ${job.openDays} ngày chờ, nhận việc rồi mất ${job.days} ngày`,
    lineVi: `${gainVi} Mỗi chuyến thành công khoảng ${job.success}%, hỏng thì tờ thưởng dán lại. Hết hạn được trả lại tiền thưởng, chỉ mất phí dán bảng ${BOARD_FEE.pct}%.`,
    qty: job.qty,
    maxQty: job.maxQty,
    qtyCommand: job.maxQty > 1 ? `post:open:${job.kind}:${job.targetId}` : '',
    choices,
  };
}

const huntFame = (hunt) => Math.round(hunt.reward.fame * HUNT_CREDIT.famePart);
const huntGainVi = (hunt) => `1 ${findItem(hunt.reward.itemId).nameVi}, ${huntFame(hunt)} danh vọng, hảo cảm người trị vì +${HUNT_CREDIT.governorAffinity}`;

function putUp(state, kind, targetId, rawQty, levelKey) {
  const level = Object.hasOwn(LEVELS, levelKey) ? LEVELS[levelKey] : null;
  if (!level) throw new SimError('notice.invalid', 'Chưa chọn mức thưởng.');
  const job = jobOf(state, kind, targetId, rawQty);
  if (kind === 'hunt' && job.hunt.cityId !== cityHere(state)) {
    throw new SimError('notice.away', `Lệnh truy nã này dán ở ${findCity(job.hunt.cityId).nameVi}. Hãy tới đó mà treo thưởng.`);
  }
  const blocked = blockedReason(state, kind, targetId);
  if (blocked) throw new SimError('notice.blocked', `${blocked}.`);
  const { reward, fee } = offerOf(job, level);
  if ((state.ledger?.liquid ?? 0) < reward + fee) throw new SimError('notice.cash_low', `Cần ${reward + fee} linh thạch, ngươi chưa đủ.`);
  chargeLiquid(state, reward, 'NOTICE.HOLD', `Tiền treo thưởng: ${job.nameVi}`, 'world');
  chargeLiquid(state, fee, 'NOTICE.FEE', `Phí dán bảng: ${job.nameVi}`, 'world');

  state.notices ??= { nextId: 1, list: [] };
  const day = today(state);
  state.notices.list.push({
    id: state.notices.nextId++,
    kind,
    targetId: job.targetId,
    qty: job.qty,
    nameVi: job.nameVi,
    cityId: cityHere(state),
    level: levelKey,
    reward,
    daily: dailyChance(job, level),
    workDays: job.days,
    success: job.success,
    postedDay: day,
    untilDay: day + job.openDays,
    checkedDay: day,
    status: 'open',
  });
  return { message: `Đã treo ${reward} linh thạch, nhờ người ${wantVi(kind, job)} ở ${findCity(cityHere(state)).nameVi}. Phí dán bảng ${fee}.`, daysAdvanced: 0 };
}

const wantVi = (kind, { nameVi, qty }) => (kind === 'hunt' ? `săn ${nameVi}` : `tìm ${qty} ${nameVi}`);

function giveBack(state, notice, resultVi) {
  payLiquid(state, notice.reward, 'NOTICE.RETURN', `Trả lại tiền treo thưởng: ${notice.nameVi}`, 'world');
  notice.status = 'returned';
  notice.closedDay = today(state);
  notice.resultVi = resultVi;
}

/** Everyone in the city who could do the job, and always some stranger passing through. */
function candidates(state, notice) {
  const sim = ensureWorldSimState(state);
  const isBusy = (npc) => allNotices(state).some((n) => n.status === 'taken' && n.takerId === npc.id);
  const locals = localNpcsForCity(notice.cityId).filter((p) => !p.placeKind && !p.isGovernor && (notice.kind !== 'hunt' || FIGHTERS.includes(p.role)));
  const heroes = HERO_NPCS.filter((hero) => npcCityOf(sim, hero) === notice.cityId);
  return [...[...locals, ...heroes].filter((npc) => isFreeToHelp(state, npc.id) && !isBusy(npc)), STRANGER];
}

function finish(state, notice, rng) {
  const taker = { id: notice.takerId, nameVi: notice.takerVi };
  const cityVi = findCity(notice.cityId).nameVi;
  const isHero = HERO_NPCS.some((hero) => hero.id === taker.id);
  const tell = (titleVi, bodyVi, tone = 'info') => pushWorldFeed(state, { kind: 'notice', cityId: notice.cityId, npcId: taker.id, titleVi, bodyVi, tone });

  if (rng.nextInt(1, 100) > notice.success + (isHero ? HERO_BONUS : 0)) {
    const isHurt = notice.kind === 'hunt' && taker.id > 0;
    const hurtVi = isHurt ? hurtHelper(state, taker.id, `Bị thương khi săn ${notice.nameVi} theo tờ thưởng của ngươi`) : '';
    Object.assign(notice, { status: 'open', takerId: 0, takerVi: '', doneDay: null, lastFailVi: `${taker.nameVi} nhận việc nhưng không thành` });
    tell('Treo thưởng chưa thành', `${taker.nameVi} không ${wantVi(notice.kind, notice)} được, tờ thưởng dán lại ở ${cityVi}.${hurtVi}`, 'warn');
    return;
  }

  if (notice.kind === 'hunt') {
    const hunt = liveHunt(state, notice.targetId, notice.doneDay);
    addQty(state, notice.cityId, hunt.reward.itemId, 1);
    addFame(state, huntFame(hunt));
    adjustAffinity(state, governorOf(notice.cityId).id, HUNT_CREDIT.governorAffinity);
    notice.resultVi = `${taker.nameVi} hạ được ${notice.nameVi}. Nhận ${huntGainVi(hunt)}`;
    closeHunt(state, hunt);
  } else {
    addQty(state, notice.cityId, notice.targetId, notice.qty);
    notice.resultVi = `${taker.nameVi} giao ${notice.qty} ${notice.nameVi} vào túi ở ${cityVi}`;
  }
  const { affinity } = LEVELS[notice.level];
  if (taker.id > 0 && affinity > 0) {
    adjustAffinity(state, taker.id, affinity);
    recordNpcMemory(state, taker.id, 'notice', `Nhận ${notice.reward} linh thạch từ tờ treo thưởng của ngươi.`);
  }
  notice.status = 'done';
  notice.closedDay = today(state);
  tell('Treo thưởng đã xong', `${notice.resultVi}.`);
}

function passDay(state, notice, day) {
  if (notice.kind === 'hunt' && !liveHunt(state, notice.targetId, day)) {
    giveBack(state, notice, `${notice.nameVi} không còn trong vùng, tiền thưởng đã trả lại`);
    return;
  }
  // A stream of its own per notice and day, so passing ten days at once or one by one rolls the same luck.
  const rng = createRng((Math.trunc(Number(state.meta?.seed) || 1) + day * 6151 + notice.id * 93187) >>> 0 || 1);
  if (notice.status === 'taken') {
    if (day >= notice.doneDay) finish(state, notice, rng);
    return;
  }
  if (day > notice.untilDay) {
    giveBack(state, notice, 'Hết hạn mà không ai làm được, tiền thưởng đã trả lại');
    return;
  }
  if (rng.nextInt(0, 9999) >= notice.daily * 100) return;
  const taker = rng.pick(candidates(state, notice));
  Object.assign(notice, { status: 'taken', takerId: taker.id, takerVi: taker.nameVi, doneDay: day + notice.workDays });
  // A beast being hunted does not slip away on the very day someone comes for it.
  if (notice.kind === 'hunt') {
    const hunt = liveHunt(state, notice.targetId, day);
    hunt.expiresDay = Math.max(hunt.expiresDay, notice.doneDay);
  }
}

/** Plays every day since the last look. Runs before the bounty board clears itself, so a beast is still there to be hunted. */
export function tickNotices(state) {
  if (!state.notices) return;
  const day = today(state);
  for (const notice of state.notices.list) {
    while (isRunning(notice) && notice.checkedDay < day) {
      notice.checkedDay += 1;
      passDay(state, notice, notice.checkedDay);
    }
  }
  state.notices.list = state.notices.list.filter((n) => isRunning(n) || day - n.closedDay <= KEPT_DAYS);
}

/** Results of the last few days, for the alerts. */
export function noticeNews(state) {
  return allNotices(state).filter((n) => !isRunning(n) && today(state) - n.closedDay <= NEWS_DAYS)
    .map((n) => ({ textVi: `${n.resultVi}.`, screenId: SCREENS[n.kind] }));
}

function stateVi(state, notice) {
  const day = today(state);
  if (notice.status === 'taken') return `${notice.takerVi} đang lo, còn ${Math.max(0, notice.doneDay - day)} ngày`;
  if (notice.status === 'open') return `Chờ người nhận, còn ${notice.untilDay - day} ngày`;
  return notice.resultVi;
}

const cancelCommand = (notice) => ({ id: `post:cancel:${notice.id}`, label: 'Gỡ tờ thưởng', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `Lấy lại ${notice.reward}` });
const openCommand = (kind, targetId, isQuick) => ({ id: `post:open:${kind}:${targetId}`, label: 'Treo thưởng', kind: 'Secondary', requiresQuantity: false, hasPreview: false, isQuick });

/** What a bounty row says and offers about the player's own notice on that beast. */
export function huntNoticeParts(state, huntId, { canPost, isQuick }) {
  const notice = runningNotice(state, 'hunt', huntId);
  if (!notice) return { commands: canPost ? [openCommand('hunt', huntId, isQuick)] : [], details: [], flag: null };
  return {
    commands: notice.status === 'open' ? [cancelCommand(notice)] : [],
    details: [{ label: 'Tờ thưởng của ngươi', value: `${notice.reward} linh thạch. ${stateVi(state, notice)}` }],
    flag: { text: notice.status === 'taken' ? `${notice.takerVi} đang đi săn` : 'Ngươi đang treo thưởng', tone: 'good' },
  };
}

/** The market part: goods already asked for, then goods this city's counters lack. */
export function renderWantedSection(state) {
  const here = cityHere(state);
  const flags = {
    open: { text: 'Đang treo', tone: 'warn' },
    taken: { text: 'Có người nhận', tone: 'good' },
    done: { text: 'Đã giao', tone: 'good' },
    returned: { text: 'Đã trả tiền', tone: 'warn' },
  };
  const row = (item, key, cells, extra) => ({
    key, title: item.nameVi, cells, commands: [], details: [], isMuted: false,
    rarityHint: item.rarity, tags: ['material'], ...extra,
  });
  const mine = allNotices(state).filter((n) => n.kind === 'item').sort((a, b) => b.id - a.id).map((n) => row(
    findItem(n.targetId), `notice:${n.id}`, [n.nameVi, isRunning(n) ? `${n.qty} món · ${stateVi(state, n)}` : stateVi(state, n), isRunning(n) ? `Thưởng ${n.reward}` : ''], {
      flag: flags[n.status],
      isMuted: !isRunning(n),
      commands: n.status === 'open' ? [cancelCommand(n)] : [],
      details: [
        { label: 'Dán ở', value: findCity(n.cityId).nameVi },
        ...(n.lastFailVi && isRunning(n) ? [{ label: 'Lần trước', value: n.lastFailVi }] : []),
      ],
    }
  ));
  const wanted = ITEMS.filter((item) => isWanted(item, here) && !runningNotice(state, 'item', item.id))
    .sort((a, b) => a.basePrice - b.basePrice)
    .map((item) => row(item, `want:${item.id}`, [item.nameVi, `${CATEGORY_VI[item.category]} · ${RARITY_VI[item.rarity]}`, `từ ${offerOf(jobOf(state, 'item', item.id, 1), LEVELS.low).reward}`], {
      commands: [openCommand('item', item.id, true)],
      isMore: true,
    }));
  return {
    heading: 'Treo thưởng tìm hàng',
    counter: 'buy',
    columns: ['Vật phẩm', 'Tình hình', 'Thưởng'],
    rows: [...mine, ...wanted],
    moreLabel: 'Món quầy này không bán',
    emptyText: 'Cần món quầy không có thì treo thưởng, sẽ có người tìm về.',
    viewMode: 'DefaultTable',
  };
}

export function previewNoticeCommand(state, commandId) {
  const [, action, id] = String(commandId).split(':');
  if (action !== 'cancel') return 'Chọn mức thưởng rồi dán lên bảng của thành.';
  const notice = findOpen(state, id);
  return `Gỡ tờ thưởng ${wantVi(notice.kind, notice)}, lấy lại ${notice.reward} linh thạch. Phí dán bảng không trả lại.`;
}

function findOpen(state, id) {
  const notice = allNotices(state).find((n) => n.id === Number(id) && isRunning(n));
  if (!notice) throw new SimError('notice.gone', 'Tờ thưởng này không còn trên bảng.');
  if (notice.status === 'taken') throw new SimError('notice.taken', `${notice.takerVi} đã nhận việc, không gỡ được nữa.`);
  return notice;
}

/** `post:open:<item|hunt>:<id>[:qty]`, `post:put:<item|hunt>:<id>:<qty>:<low|fair|high>`, `post:cancel:<noticeId>` */
export function executeNoticeCommand(state, commandId) {
  const [, action, kind, targetId, qty, level] = String(commandId).split(':');
  if (action === 'open') {
    const view = noticeView(state, jobOf(state, kind, targetId, qty));
    return { message: view.titleVi, daysAdvanced: 0, notice: view };
  }
  if (action === 'put') return putUp(state, kind, targetId, qty, level);
  if (action !== 'cancel') throw new SimError('notice.invalid', 'Việc này không làm được.');
  const notice = findOpen(state, kind);
  giveBack(state, notice, 'Ngươi đã gỡ tờ thưởng');
  state.notices.list = state.notices.list.filter((n) => n !== notice);
  return { message: `Đã gỡ tờ thưởng ${notice.nameVi}, lấy lại ${notice.reward} linh thạch.`, daysAdvanced: 0 };
}
