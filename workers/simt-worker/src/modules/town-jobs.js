/** Errands townspeople ask for: letters, escorts, lost relatives, herbs. Offers come from the calendar, only accepted ones are saved. */
import { createRng } from '../core/rng.js';
import { payLiquid } from '../core/ledger.js';
import { SimError } from '../core/state.js';
import { logChronicle } from '../core/state-utils.js';
import { findCity, findShortestPath, getConnectedCityIds } from '../core/world-data.js';
import { biomeOfCity } from './bestiary-data.js';
import { fightFoe, foeOdds, warForTier } from './character/combat.js';
import { addFame, addFatigue, spendStamina } from './character/shared.js';
import { findItem } from './economy-data.js';
import { addQty, cityItemQty } from './economy/shared.js';
import { findLocalNpc, localNpcsForCity } from './local-npcs.js';
import { adjustAffinity, pushWorldFeed } from './npc-interactions/shared.js';
import { assertFreeToPassTime } from './session-guard.js';
import { currentWildSite } from './wilderness.js';

const MAX_ACTIVE = 2;
/** A city changes its board this often; each city on its own day. */
const BOARD_DAYS = 12;
const BOARD_SIZE = { capital: 3, citadel: 3, village: 2 };
const NEAR = { minDays: 1, maxDays: 6 };
const REALM_PAY = 0.3;
const LATE_AFFINITY = -6;
const DROP_AFFINITY = -3;
const SOON_DAYS = 3;
const ASK = { days: 1, stamina: 8, fatigue: 4 };

/** What each kind pays: a base, and something for each day of road. */
const KINDS = {
  letter: { base: 30, perDay: 20, fame: 2, affinity: 4 },
  escort: { base: 60, perDay: 40, fame: 5, affinity: 6 },
  search: { base: 80, perDay: 30, fame: 5, affinity: 8 },
  herb: { base: 20, perDay: 0, fame: 2, affinity: 4 },
};
/** Villages need hands and news; towns and capitals have goods and people on the move. */
const POOLS = { village: ['herb', 'letter', 'search'], citadel: ['letter', 'escort', 'search', 'herb'], capital: ['escort', 'escort', 'letter', 'search', 'herb'] };
const TRAVELLERS = ['merchant', 'scholar', 'elder', 'youth', 'healer'];
const KIN = ['em trai', 'em gái', 'con trai', 'con gái', 'người học trò', 'người bạn cũ'];
const LETTER_LINES = ['Thư nhà, gửi đã mấy tháng chưa có ai tiện đường.', 'Giấy hẹn trả nợ, phải trao tận tay.', 'Thiệp mời dự lễ, trễ ngày là hỏng.', 'Đơn thuốc cho người bệnh, mong đi sớm.'];
const ESCORT_LINES = ['Đường dạo này không yên, đi một mình ta không dám.', 'Mang theo ít của cải, cần người đi cùng.', 'Nhà có việc gấp, phải về cho kịp.'];

const today = (state) => Math.trunc(Number(state.clock?.dayIndex) || 0);
const cityHere = (state) => Number(state.player?.currentCityId ?? 1);
const realmTierOf = (state) => Math.max(0, Math.min(5, Math.trunc(Number(state.cultivation?.realmTier) || 0)));
const activeJobs = (state) => state.jobs?.active ?? [];
const nameOf = (npcId) => findLocalNpc(npcId)?.nameVi ?? 'Người nhờ việc';
const cityVi = (cityId) => findCity(cityId).nameVi;
const daysTo = (from, to) => findShortestPath(from, to).baseDays;

const nearCache = new Map();
/** Cities one or two roads away on the same continent. */
function nearCities(cityId) {
  let near = nearCache.get(cityId);
  if (!near) {
    const { continent } = findCity(cityId);
    const ids = new Set(getConnectedCityIds(cityId).flatMap((id) => [id, ...getConnectedCityIds(id)]));
    near = [...ids].filter((id) => {
      const days = daysTo(cityId, id);
      return id !== cityId && findCity(id).continent === continent && days >= NEAR.minDays && days <= NEAR.maxDays;
    }).sort((a, b) => a - b);
    nearCache.set(cityId, near);
  }
  return near;
}

function takeOne(rng, list) {
  return list.splice(rng.nextInt(0, list.length - 1), 1)[0];
}

/** The part of an offer that depends on its kind, or null when this city cannot give such a job now. */
const BUILDERS = {
  letter({ rng, cityId }) {
    const near = nearCities(cityId);
    if (near.length === 0) return null;
    const targetCityId = rng.pick(near);
    const recipient = rng.pick(localNpcsForCity(targetCityId));
    return { targetCityId, recipientId: recipient.id, days: daysTo(cityId, targetCityId), lineVi: rng.pick(LETTER_LINES) };
  },
  escort({ rng, cityId }) {
    const near = nearCities(cityId);
    if (near.length === 0) return null;
    const targetCityId = rng.pick(near);
    const { danger, baseDays } = findShortestPath(cityId, targetCityId);
    return { targetCityId, days: baseDays, danger, ambushPct: Math.min(55, 20 + danger * 7), lineVi: rng.pick(ESCORT_LINES) };
  },
  search({ rng, cityId }) {
    const near = [...nearCities(cityId)];
    if (near.length < 2) return null;
    const suspects = [takeOne(rng, near), takeOne(rng, near)];
    const days = Math.max(...suspects.map((id) => daysTo(cityId, id)));
    return { suspects, foundCityId: rng.pick(suspects), days, kinVi: rng.pick(KIN), lineVi: `Nghe nói đang ở ${cityVi(suspects[0])} hoặc ${cityVi(suspects[1])}.` };
  },
  herb({ rng, cityId }) {
    const city = findCity(cityId);
    const biome = biomeOfCity(city);
    const item = findItem(rng.pick([...biome.nodeDropIds, ...biome.primaryDropIds]));
    const qty = item.basePrice >= 100 ? 1 : item.basePrice >= 50 ? 2 : rng.nextInt(3, 5);
    // A little above the counter price, so buying it barely pays for the days spent: gathering it is the way to earn.
    const worth = Math.round((item.basePrice * qty * 1.15 * (city.priceFactorPermille ?? 1000)) / 1000);
    return { targetCityId: cityId, itemId: item.id, qty, days: 0, worth, lineVi: `Món này có ở ngoài thành, vùng ${biome.nameVi}.` };
  },
};

const offerCache = new Map();
function buildOffers(state, cityId) {
  const city = findCity(cityId);
  const shift = cityId * 5;
  const period = Math.floor((today(state) + shift) / BOARD_DAYS);
  const realmTier = realmTierOf(state);
  const seed = Math.trunc(Number(state.meta?.seed) || 1);
  const cacheKey = `${seed}:${cityId}:${period}:${realmTier}`;
  if (offerCache.has(cacheKey)) return offerCache.get(cacheKey);

  const rng = createRng((seed + cityId * 7919 + period * 104729) >>> 0 || 1);
  const people = localNpcsForCity(cityId).filter((p) => !p.isGovernor);
  const kinds = [...(POOLS[city.tier] ?? POOLS.citadel)];
  const offers = [];
  while (kinds.length > 0 && offers.length < (BOARD_SIZE[city.tier] ?? 3)) {
    const kind = takeOne(rng, kinds);
    const free = people.filter((p) => !offers.some((o) => o.giverId === p.id) && (kind !== 'escort' || (!p.placeKind && TRAVELLERS.includes(p.role))));
    const part = free.length > 0 && !offers.some((o) => o.kind === kind) ? BUILDERS[kind]({ rng, cityId }) : null;
    if (!part) continue;
    const { base, perDay, fame } = KINDS[kind];
    offers.push({
      ...part,
      key: `${cityId}-${period}-${kind}`,
      kind,
      cityId,
      giverId: rng.pick(free).id,
      pay: Math.round(((base + perDay * part.days) * (1 + REALM_PAY * realmTier) + (part.worth ?? 0)) / 5) * 5,
      fame,
      untilDay: (period + 1) * BOARD_DAYS - shift - 1,
    });
  }
  if (offerCache.size > 200) offerCache.clear();
  offerCache.set(cacheKey, offers);
  return offers;
}

/** Offers on the board where the player stands, without the ones already taken. */
export function jobOffers(state) {
  if (currentWildSite(state)) return [];
  const { taken = {} } = state.jobs ?? {};
  const isBusy = (npcId) => (state.party?.wounded ?? []).some((w) => w.npcId === npcId) || (state.party?.members ?? []).some((m) => m.npcId === npcId);
  return buildOffers(state, cityHere(state)).filter((offer) => !(offer.key in taken) && !isBusy(offer.giverId));
}

/** People being walked to their destination: they stand where the player stands. */
export function escortedIds(state) {
  return activeJobs(state).filter((job) => job.kind === 'escort').map((job) => job.giverId);
}

export function isEscorted(state, npcId) {
  return escortedIds(state).includes(Number(npcId));
}

function headVi(job) {
  if (job.kind === 'letter') return `Đưa thư cho ${nameOf(job.recipientId)} ở ${cityVi(job.targetCityId)}`;
  if (job.kind === 'escort') return `Đưa ${nameOf(job.giverId)} tới ${cityVi(job.targetCityId)}`;
  if (job.kind === 'search') return `Tìm ${job.kinVi} của ${nameOf(job.giverId)}`;
  return `Tìm ${job.qty} ${findItem(job.itemId).nameVi} cho ${nameOf(job.giverId)}`;
}

function bandit(state, job) {
  const tier = realmTierOf(state);
  return {
    code: 'road_bandit',
    nameVi: 'Toán cướp đường',
    dangerLevel: Math.min(6, tier + 1),
    element: 'kim',
    recommendedWar: Math.round(warForTier(tier) * (0.75 + job.danger * 0.05)),
    glyph: '賊',
    contextKey: `job:${job.key}`,
  };
}

function riskVi(state, job) {
  const odds = foeOdds(state, bandit(state, job));
  return `Khả năng gặp cướp ${job.ambushPct}%, gặp thì ngươi thắng khoảng ${odds.steady}%`;
}

const graceDays = (offer) => (offer.kind === 'herb' ? 15 : 8 + offer.days * (offer.kind === 'search' ? 5 : 3));

function takeOffer(state, key) {
  const offer = jobOffers(state).find((o) => o.key === key);
  if (!offer) throw new SimError('job.gone', 'Việc này không còn trên bảng.');
  if (activeJobs(state).length >= MAX_ACTIVE) throw new SimError('job.full', `Mỗi lúc chỉ nhận được ${MAX_ACTIVE} việc.`);
  state.jobs ??= { nextId: 1, active: [], taken: {} };
  const { worth, ...job } = offer;
  state.jobs.active.push({ ...job, id: state.jobs.nextId++, deadline: today(state) + graceDays(offer), asked: [] });
  state.jobs.taken[key] = offer.untilDay;
  return { message: `Nhận việc: ${headVi(offer)}, trong ${graceDays(offer)} ngày. Tiền công ${offer.pay} linh thạch.`, daysAdvanced: 0 };
}

function close(state, job) {
  state.jobs.active = state.jobs.active.filter((entry) => entry.id !== job.id);
}

function payOut(state, job, storyVi, daysAdvanced, extra = {}) {
  const { fame, affinity } = KINDS[job.kind];
  close(state, job);
  payLiquid(state, job.pay, 'JOB.PAY', headVi(job), 'world');
  addFame(state, fame);
  adjustAffinity(state, job.giverId, affinity);
  if (job.recipientId) adjustAffinity(state, job.recipientId, 2);
  logChronicle(state, 'Xong một việc nhờ', `${headVi(job)}. ${storyVi}`);
  return { message: `${storyVi} Nhận ${job.pay} linh thạch, ${fame} danh vọng, ${nameOf(job.giverId)} hảo cảm +${affinity}.`, daysAdvanced, ...extra };
}

/** What can be done about this job where the player stands: a button, or the reason there is none. */
function stepOf(state, job) {
  const here = currentWildSite(state) ? 0 : cityHere(state);
  if (job.kind === 'search') {
    const left = job.suspects.filter((id) => !job.asked.includes(id));
    return left.includes(here)
      ? { label: `Hỏi thăm (${ASK.days} ngày)`, whereVi: '' }
      : { label: '', whereVi: `Tới ${left.map(cityVi).join(' hoặc ')} để hỏi thăm` };
  }
  if (here !== job.targetCityId) return { label: '', whereVi: `Tới ${cityVi(job.targetCityId)}` };
  if (job.kind === 'letter') return { label: 'Trao thư', whereVi: '' };
  if (job.kind === 'escort') return { label: 'Đưa về tận nhà', whereVi: '' };
  const have = cityItemQty(state, here, job.itemId);
  return have >= job.qty ? { label: 'Giao hàng', whereVi: '' } : { label: '', whereVi: `Trong túi mới có ${have}/${job.qty}` };
}

const DOERS = {
  letter: (state, job) => payOut(state, job, `${nameOf(job.recipientId)} nhận thư, cảm ơn mãi.`, 0),
  herb(state, job) {
    addQty(state, job.targetCityId, job.itemId, -job.qty);
    return payOut(state, job, `${nameOf(job.giverId)} nhận đủ ${job.qty} ${findItem(job.itemId).nameVi}.`, 0);
  },
  search(state, job) {
    const here = cityHere(state);
    if ((state.player.stamina ?? 0) < ASK.stamina) throw new SimError('character.exhausted', `Cần ${ASK.stamina} thể lực để đi hỏi thăm. Hãy nghỉ trước.`);
    spendStamina(state, ASK.stamina);
    addFatigue(state, ASK.fatigue);
    if (here === job.foundCityId) return payOut(state, job, `Tìm được ${job.kinVi} của ${nameOf(job.giverId)} ở ${cityVi(here)}, nhắn được tin về nhà.`, ASK.days);
    job.asked.push(here);
    const [left] = job.suspects.filter((id) => !job.asked.includes(id));
    return { message: `Hỏi khắp ${cityVi(here)} không ai thấy. Có người bảo: "Người ấy đi về phía ${cityVi(left)} rồi."`, daysAdvanced: ASK.days };
  },
  escort(state, job) {
    const { id, giverId, targetCityId } = job;
    const seed = Math.trunc(Number(state.meta?.seed) || 1);
    const isAmbushed = createRng((seed + id * 15485863) >>> 0 || 1).nextInt(1, 100) <= job.ambushPct;
    if (!isAmbushed) return payOut(state, job, `Đường yên, ${nameOf(giverId)} về tới ${cityVi(targetCityId)} bình an.`, 0);
    const fight = fightFoe(state, bandit(state, job), 'steady');
    if (fight.won) return payOut(state, job, `Gần tới nơi thì gặp cướp. ${fight.summaryVi}`, 1, { clash: fight.clash });
    close(state, job);
    adjustAffinity(state, giverId, DROP_AFFINITY);
    return { message: `Gần tới nơi thì gặp cướp. ${fight.summaryVi} ${nameOf(giverId)} mất sạch hành lý, chạy được về nhà. Không có tiền công, hảo cảm ${DROP_AFFINITY}.${fight.noteVi}`, daysAdvanced: 1, clash: fight.clash };
  },
};

function findJob(state, id) {
  const job = activeJobs(state).find((entry) => entry.id === Number(id));
  if (!job) throw new SimError('job.gone', 'Ngươi không còn nhận việc này.');
  return job;
}

function drop(state, job) {
  close(state, job);
  adjustAffinity(state, job.giverId, DROP_AFFINITY);
  return { message: `Đã trả lại việc: ${headVi(job)}. ${nameOf(job.giverId)} hảo cảm ${DROP_AFFINITY}.`, daysAdvanced: 0 };
}

/** The board of the city, as its dialog shows it. */
export function jobBoardView(state) {
  const day = today(state);
  const isFull = activeJobs(state).length >= MAX_ACTIVE;
  return {
    cityVi: cityVi(cityHere(state)),
    maxActive: MAX_ACTIVE,
    active: activeJobs(state).map((job) => {
      const step = stepOf(state, job);
      return {
        headVi: headVi(job),
        noteVi: [step.whereVi, `Còn ${Math.max(0, job.deadline - day)} ngày`, `${job.pay} linh thạch`].filter(Boolean).join(' · '),
        riskVi: job.kind === 'escort' && step.label ? riskVi(state, job) : '',
        doLabel: step.label,
        doCommand: `job:do:${job.id}`,
        dropCommand: `job:drop:${job.id}`,
      };
    }),
    offers: jobOffers(state).map((offer) => {
      const giver = findLocalNpc(offer.giverId);
      return {
        headVi: headVi(offer),
        lineVi: offer.lineVi,
        noteVi: [offer.days > 0 ? `${offer.days} ngày đường` : 'Ngay tại đây', `hạn ${graceDays(offer)} ngày`, `${offer.pay} linh thạch`, `${offer.fame} danh vọng`].join(' · '),
        riskVi: offer.kind === 'escort' ? riskVi(state, offer) : '',
        giver: { id: giver.id, nameVi: giver.nameVi, titleVi: giver.titleVi, portrait: giver.portrait },
        command: `job:take:${offer.key}`,
        blockedVi: isFull ? `Đang làm đủ ${MAX_ACTIVE} việc` : '',
      };
    }),
    renewDays: BOARD_DAYS - ((day + cityHere(state) * 5) % BOARD_DAYS),
  };
}

/** The job this person offers now, for their own page. */
export function jobPartsOf(state, npcId) {
  const offer = jobOffers(state).find((o) => o.giverId === Number(npcId));
  if (!offer) return { details: [], commands: [] };
  return {
    details: [{ label: 'Đang nhờ', value: `${headVi(offer)}, trả ${offer.pay} linh thạch` }],
    commands: activeJobs(state).length >= MAX_ACTIVE ? [] : [{ id: `job:take:${offer.key}`, label: 'Nhận việc', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${offer.pay} linh thạch` }],
  };
}

/** Where the player's jobs lead, for the city panels. */
export function jobSignals(state) {
  return activeJobs(state).flatMap((job) => {
    const cityIds = job.kind === 'search' ? job.suspects.filter((id) => !job.asked.includes(id)) : [job.targetCityId];
    return cityIds.map((cityId) => ({ cityId, titleVi: headVi(job), daysRemaining: Math.max(0, job.deadline - today(state)) }));
  });
}

export function lateJobAlerts(state) {
  return activeJobs(state).filter((job) => job.deadline - today(state) <= SOON_DAYS)
    .map((job) => `${headVi(job)}: chỉ còn ${Math.max(0, job.deadline - today(state))} ngày.`);
}

/** Broken promises cost goodwill once. Idempotent within a day. */
export function tickJobs(state) {
  if (!state.jobs) return;
  const day = today(state);
  for (const job of activeJobs(state).filter((entry) => entry.deadline < day)) {
    close(state, job);
    adjustAffinity(state, job.giverId, LATE_AFFINITY);
    pushWorldFeed(state, { kind: 'job', cityId: job.cityId, npcId: job.giverId, titleVi: 'Lỡ hẹn việc nhờ', bodyVi: `${headVi(job)}: quá hạn. ${nameOf(job.giverId)} hảo cảm ${LATE_AFFINITY}.`, tone: 'warn' });
  }
  for (const [key, untilDay] of Object.entries(state.jobs.taken)) if (untilDay < day) delete state.jobs.taken[key];
}

export function previewJobCommand(state, commandId) {
  const [, action, id] = String(commandId).split(':');
  if (action === 'take') {
    const offer = jobOffers(state).find((o) => o.key === id);
    return offer ? `${headVi(offer)}. ${offer.lineVi} Hạn ${graceDays(offer)} ngày, trễ hẹn thì hảo cảm ${LATE_AFFINITY}.` : 'Việc này không còn trên bảng.';
  }
  return 'Xem các việc người trong thành đang nhờ.';
}

/** `job:open`, `job:take:<key>`, `job:do:<id>`, `job:drop:<id>` */
export function executeJobCommand(state, commandId) {
  const [, action, id] = String(commandId).split(':');
  if (currentWildSite(state)) throw new SimError('job.outside', 'Đang ở ngoài thành. Hãy về thành trước.');
  if (action === 'open') return { message: `Bảng việc ở ${cityVi(cityHere(state))}.`, daysAdvanced: 0, showsJobs: true };
  if (action === 'take') return { ...takeOffer(state, id), showsJobs: true };
  if (action !== 'do' && action !== 'drop') throw new SimError('job.invalid', 'Việc này không làm được.');
  const job = findJob(state, id);
  if (action === 'drop') return { ...drop(state, job), showsJobs: true };
  assertFreeToPassTime(state);
  const step = stepOf(state, job);
  if (!step.label) throw new SimError('job.not_yet', `${step.whereVi}.`);
  return { ...DOERS[job.kind](state, job), showsJobs: true };
}
