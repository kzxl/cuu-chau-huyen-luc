import { payLiquid } from '../core/ledger.js';
import { SimError } from '../core/state.js';
import { logChronicle } from '../core/state-utils.js';
import { findCity } from '../core/world-data.js';
import { HERO_NPCS, findHero } from './character-data.js';
import { findItem } from './economy-data.js';
import { pushSessionBeat } from './event-beats.js';
import { hash32 } from './skills/catalog.js';

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const rarity = { common: 0.7, uncommon: 0.9, rare: 1.2, epic: 1.6, legendary: 2.2 };
const active = (s) => (s?.bidders ?? []).filter((b) => !b.dropped);

export function getNpcWealth(state, npcId) {
  const live = state.worldSim?.npcStates?.[npcId]?.wealth;
  if (Number.isFinite(live)) return live;
  const hero = findHero(npcId);
  if (!hero) return 150;
  return clamp((hero.realmTier ?? hero.stats?.realmTier ?? 0) * 260 + (hero.guildRank ?? 0) * 90 + (hero.stats?.com ?? 50) * 5, 150, 8000);
}

export function ensureNpcWealth(state, npcId) {
  const hero = findHero(npcId);
  if (!hero) return 150;
  if (!state.worldSim || typeof state.worldSim !== 'object') state.worldSim = {};
  if (!state.worldSim.npcStates || typeof state.worldSim.npcStates !== 'object') state.worldSim.npcStates = {};
  const row = state.worldSim.npcStates[hero.id] ??= {};
  if (!Number.isFinite(row.wealth)) row.wealth = getNpcWealth(state, hero.id);
  return row.wealth;
}

export function tickNpcWealthDays(state, days) {
  const states = state.worldSim?.npcStates;
  if (!states || !Number.isFinite(days) || days <= 0) return;
  const chunks = Math.floor(days / 10);
  const partial = days % 10 >= 5 ? 1 : 0;
  if (!chunks && !partial) return;
  for (const hero of HERO_NPCS) {
    const row = states[hero.id]; if (!row) continue;
    const goal = row.goal ?? hero.goal;
    const span = chunks + partial;
    const h = hash32(`${state.seed ?? 0}:${state.clock?.dayIndex ?? 0}:${hero.id}:${days}`);
    const unit = (offset) => (hash32(`${h}:${offset}`) % 1001) / 1000;
    let delta = 0;
    for (let i = 0; i < span; i++) {
      const u = unit(i);
      if (goal === 'trade') delta += 25 + Math.floor(u * 41);
      else if (goal === 'hunt' || goal === 'gather') delta += 15 + Math.floor(u * 26);
      else if (goal === 'cultivate') delta += -5 + Math.floor(u * 16);
    }
    row.wealth = clamp((Number.isFinite(row.wealth) ? row.wealth : getNpcWealth(state, hero.id)) + delta, 150, 8000);
  }
}

function demandFor(item, daoPath) {
  const cat = item?.category ?? ''; const path = String(daoPath ?? '').toLowerCase();
  if (['herb', 'tea', 'beastpart'].includes(cat)) return /alchemy|beast/.test(path) ? 1.45 : 1.05;
  if (['ore', 'weapon', 'armor'].includes(cat)) return /forging|sword|body/.test(path) ? 1.45 : 1.05;
  if (['relic', 'gem', 'scripture', 'talisman'].includes(cat)) return /formation|talisman|merchant/.test(path) ? 1.4 : 1.1;
  return 1.05;
}

export function evaluateIntelBidders(state, bookmark) {
  const item = findItem(bookmark.itemId); const basePrice = Math.max(20, item?.basePrice ?? 50);
  const out = []; const seed = state.seed ?? state.rngState ?? 0;
  const candidates = HERO_NPCS.map((hero) => ({ type: 'hero', hero, id: hero.id, wealth: getNpcWealth(state, hero.id), demand: demandFor(item, hero.daoPath) }));
  for (const rival of state.worldSim?.rivals ?? []) candidates.push({ type: 'rival', rival, id: rival.id, wealth: Math.max(0, Number(rival.cash) || 0), demand: 1.3 });
  for (const c of candidates) {
    const jitter = 0.9 + ((hash32(`${seed}${bookmark.id}${c.id}`) % 21) / 100);
    const maxBid = Math.min(Math.floor(c.wealth * 0.65), Math.round(basePrice * (rarity[item?.rarity] ?? 0.7) * c.demand * jitter));
    if (maxBid < Math.max(15, Math.round(basePrice * 0.35))) continue;
    out.push({ bidderType: c.type, id: c.id, npcId: c.type === 'hero' ? c.id : null, rivalId: c.type === 'rival' ? c.id : null, nameVi: c.hero?.nameVi ?? c.rival?.nameVi ?? c.rival?.name ?? 'Thương nhân', wealth: c.wealth, demandMult: c.demand, maxBid, dropped: false });
  }
  return out.sort((a, b) => b.maxBid - a.maxBid).slice(0, 5);
}

function choices(session) {
  const top = active(session)[0];
  session.choices = [
    { commandId: 'intel_auc:act:hype', label: 'Khuấy động trường đấu', desc: 'Tốn 6 thể lực, kích người mua nâng giá cạnh tranh.', tone: 'Primary', screenId: 'trade.crafts' },
    { commandId: 'intel_auc:act:hammer', label: `Gõ búa chốt giá (${session.currentBid} LT)`, desc: `Bán cho ${session.highestBidder?.nameVi ?? top?.nameVi ?? 'khách'} (sàn thu 10% phí).`, tone: 'Primary', screenId: 'trade.crafts' },
    ...(active(session).some((b) => b.bidderType === 'hero')
      ? [{ commandId: 'intel_auc:act:direct_favor', label: 'Bán ưu đãi đổi ân tình', desc: 'Giảm 25% giá nhưng nhận +15 hảo cảm & +20 ân tình.', tone: 'Secondary', screenId: 'trade.crafts' }]
      : []),
    { commandId: 'intel_auc:act:cancel', label: 'Hủy phiên đấu giá', desc: 'Giữ nguyên mật tọa chưa bán.', tone: 'Secondary', screenId: 'trade.crafts' },
  ];
}
function beat(s, text, deltaVi = '') {
  s.narrativeVi = text;
  pushSessionBeat(s, { step: s.round ?? 1, phaseVi: `Hiệp ${s.round ?? 1} · Đấu Giá`, actorVi: 'Trường Đấu', tone: 'info', textVi: text, deltaVi });
}
function session(state) { return state.activeSession?.kind === 'intel_auction' ? state.activeSession : null; }
function bookmark(state, id) { return state.wilderness?.bookmarks?.find((b) => String(b.id) === String(id) && b.status === 'active'); }

export function openIntelAuction(state, bookmarkId) {
  const bm = bookmark(state, bookmarkId); if (!bm) throw new SimError('intel_auc.not_found', 'Không tìm thấy mật tọa còn hiệu lực.');
  if (state.activeSession) throw new SimError('session.active', 'Đang có sự kiện khác diễn ra.');
  const bidders = evaluateIntelBidders(state, bm); if (!bidders.length) throw new SimError('intel_auc.no_bidders', 'Chưa có người mua phù hợp.');
  const item = findItem(bm.itemId); const city = findCity(bm.cityId);
  const currentBid = Math.max(15, Math.round(bidders[0].maxBid * 0.45));
  state.activeSession = { kind: 'intel_auction', titleVi: `Đấu Giá Mật Tọa: ${item?.nameVi ?? bm.itemNameVi}`, bookmarkId: bm.id, itemId: bm.itemId, itemNameVi: bm.itemNameVi, cityId: bm.cityId, cityNameVi: city?.nameVi ?? '', round: 1, maxRounds: 3, hypeCount: 0, currentBid, highestBidder: bidders[0], bidders, narrativeVi: `Phiên đấu giá bí mật mở màn với ${bidders.length} người tranh mua!`, beats: [], metrics: [{ label: 'Giá hiện tại', value: `${currentBid} LT`, tone: 'Positive' }, { label: 'Dẫn đầu', value: bidders[0].nameVi, tone: 'Neutral' }], choices: [] };
  choices(state.activeSession); return { ok: true, message: 'Phiên đấu giá đã mở.', daysAdvanced: 0 };
}

function settle(state, direct = false) {
  const s = session(state); if (!s) throw new SimError('intel_auc.not_found', 'Không có phiên đấu giá đang mở.');
  const bm = bookmark(state, s.bookmarkId); const buyer = s.highestBidder ?? active(s)[0]; if (!buyer) throw new SimError('intel_auc.no_bidders', 'Không còn người mua.');
  const price = direct ? Math.round(s.currentBid * 0.75) : s.currentBid;
  if (buyer.bidderType === 'hero') { const wealth = ensureNpcWealth(state, buyer.id); state.worldSim.npcStates[buyer.id].wealth = Math.max(0, wealth - price); if (!direct) { state.worldSim.npcStates[buyer.id].goal = 'hunt'; state.worldSim.npcStates[buyer.id].goalTargetId = bm?.cityId; } }
  else { const rival = (state.worldSim?.rivals ?? []).find((r) => String(r.id) === String(buyer.id)); if (rival) rival.cash = Math.max(0, (Number(rival.cash) || 0) - price); }
  const net = direct ? Math.round(price * 0.95) : Math.round(s.currentBid * 0.9);
  payLiquid(state, net, 'INTEL_AUCTION.SALE', 'Bán tin tức mật', 'world');
  if (bm) Object.assign(bm, { status: 'auctioned', soldToNpcId: buyer.npcId, soldToNameVi: buyer.nameVi, soldPrice: s.currentBid });
  if (direct) { const id = buyer.id; state.social ??= {}; state.social.affinity ??= {}; state.social.favors ??= {}; state.social.affinity[id] = Math.min(100, (Number(state.social.affinity[id]) || 0) + 15); state.social.favors[id] = Math.min(200, (Number(state.social.favors[id]) || 0) + 20); }
  const headline = `${buyer.nameVi} đã mua tin tức mật với giá ${s.currentBid} linh thạch.`;
  state.worldSim ??= {}; state.worldSim.worldFeed ??= [];
  state.worldSim.worldFeed.push({ dayIndex: state.clock?.dayIndex ?? 0, kind: 'intel_auction', cityId: bm?.cityId ?? 0, npcId: buyer.npcId ?? 0, titleVi: 'Đấu giá mật tọa', bodyVi: headline, tone: 'info' });
  if (state.worldSim.worldFeed.length > 20) state.worldSim.worldFeed.splice(0, state.worldSim.worldFeed.length - 20);
  logChronicle(state, 'Đấu giá mật tọa', headline, bm?.cityId); state.activeSession = null;
  return { ok: true, message: headline, daysAdvanced: 0 };
}

export function actIntelAuction(state, choiceKey) {
  const s = session(state); if (!s) throw new SimError('intel_auc.not_found', 'Không có phiên đấu giá đang mở.');
  const choice = String(choiceKey).split(':').at(-1);
  if (choice === 'cancel') { state.activeSession = null; return { ok: true, message: 'Đã hủy phiên đấu giá.', daysAdvanced: 0 }; }
  if (choice === 'hammer') return settle(state);
  if (choice === 'direct_favor') { const b = active(s).find((x) => x.bidderType === 'hero'); if (!b) throw new SimError('intel_auc.no_bidders', 'Không có người mua là anh hùng.'); s.highestBidder = b; return settle(state, true); }
  if (choice !== 'hype') throw new SimError('intel_auc.invalid_choice', 'Lựa chọn đấu giá không hợp lệ.');
  if ((state.player?.stamina ?? 0) < 6) throw new SimError('player.stamina', 'Không đủ thể lực để khuấy động đấu giá.');
  state.player.stamina -= 6; s.hypeCount++;
  const bidders = active(s).slice(0, 2); const first = bidders[0]; const second = bidders[1];
  const step = Math.max(10, Math.round((state.player?.attributes?.cha ?? 50) * 0.35 + (state.player?.fame ?? 0) * 0.15));
  if (second) {
    const cap = Math.max(first?.maxBid ?? second.maxBid, second.maxBid);
    s.currentBid = Math.min(cap, s.currentBid + step);
    if (s.hypeCount >= 2 && s.currentBid >= second.maxBid) {
      second.dropped = true;
      s.highestBidder = first ?? second;
    } else {
      s.highestBidder = s.currentBid <= second.maxBid ? second : (first ?? second);
    }
  }
  s.round++; beat(s, `Tiếng trả giá dâng lên ${s.currentBid} linh thạch.`, `${s.currentBid} LT`); s.metrics = [{ label: 'Giá hiện tại', value: `${s.currentBid} LT`, tone: 'Positive' }]; choices(s);
  return { ok: true, message: s.narrativeVi, daysAdvanced: 0 };
}

export function leakBookmarkIntel(state, bookmarkId) {
  const bm = bookmark(state, bookmarkId); if (!bm) throw new SimError('intel_auc.not_found', 'Không tìm thấy mật tọa còn hiệu lực.');
  const item = findItem(bm.itemId); const tip = Math.max(10, Math.round((item?.basePrice ?? 40) * 0.45));
  payLiquid(state, tip, 'INTEL_AUCTION.BROKER', 'Tiền công tiết lộ tin tức', 'world'); state.player.fame = (state.player.fame ?? 0) + 8;
  const today = state.clock?.dayIndex ?? 0; bm.expiresDay = Math.min(bm.expiresDay ?? today + 3, today + 3);
  const message = `Môi giới trả ${tip} linh thạch; tin tức sẽ hết hạn sớm hơn.`;
  state.worldSim ??= {}; state.worldSim.worldFeed ??= [];
  state.worldSim.worldFeed.push({ dayIndex: today, kind: 'intel_leak', cityId: bm.cityId, titleVi: `Rò rỉ mật tọa ${bm.itemNameVi}`, bodyVi: message, tone: 'warning' });
  if (state.worldSim.worldFeed.length > 20) state.worldSim.worldFeed.splice(0, state.worldSim.worldFeed.length - 20);
  logChronicle(state, 'Rò rỉ mật tọa', message, bm.cityId); return { ok: true, tip, message, daysAdvanced: 0 };
}

export function previewIntelAuctionCommand(state, commandId) {
  const [root, verb, ...args] = String(commandId ?? '').split(':'); if (root !== 'intel_auc') return null;
  if (verb === 'open') return { ok: Boolean(bookmark(state, args.join(':'))), message: 'Mở đấu giá mật tọa.' };
  if (verb === 'leak') return { ok: Boolean(bookmark(state, args.join(':'))), message: 'Tiết lộ tin tức mật.' };
  if (verb === 'act') return { ok: Boolean(session(state)), message: 'Thực hiện lựa chọn đấu giá.' };
  return null;
}
export function executeIntelAuctionCommand(state, commandId) {
  const [root, verb, ...args] = String(commandId ?? '').split(':'); if (root !== 'intel_auc') return null;
  if (verb === 'open') return openIntelAuction(state, args.join(':'));
  if (verb === 'leak') return leakBookmarkIntel(state, args.join(':'));
  if (verb === 'act') return actIntelAuction(state, args.join(':'));
  return null;
}
