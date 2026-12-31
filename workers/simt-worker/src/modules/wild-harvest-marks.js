/**
 * Wild Harvest Marks: preserve cases, tool/case harvest gates, secret node bookmarks (Mật Tọa)
 * with 30-day expiry, Hero NPC claims, double-cross detection, and bare-hand forced harvest.
 * Pure ES2022 web module. All rolls are deterministic via hash32 (never touches the campaign RNG stream).
 */
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { SimError } from '../core/state.js';
import { logChronicle } from '../core/state-utils.js';
import { formatDateShort } from '../core/clock.js';
import { findCity } from '../core/world-data.js';
import { BIOMES } from './bestiary-data.js';
import { HERO_NPCS } from './character-data.js';
import { findItem } from './economy-data.js';
import { hash32 } from './skills/catalog.js';

export const PRESERVE_CASES = Object.freeze([
  Object.freeze({ tier: 0, code: 'cloth_bag', nameVi: 'Túi Vải Thường', cost: 0, minRealmTier: 0, descVi: 'Đủ đựng linh thảo và khoáng vật Phàm/Hoàng phẩm.' }),
  Object.freeze({ tier: 1, code: 'spirit_wood_box', nameVi: 'Mộc Hạp Phong Linh', cost: 140, minRealmTier: 0, descVi: 'Bảo quản nguyên vẹn Huyền phẩm (rare).' }),
  Object.freeze({ tier: 2, code: 'cold_jade_box', nameVi: 'Hàn Ngọc Bảo Hạp', cost: 360, minRealmTier: 1, descVi: 'Phong ấn linh tính Địa phẩm (epic). Đeo Nhẫn/Đai Trữ Vật cũng tương đương.' }),
  Object.freeze({ tier: 3, code: 'void_jade_box', nameVi: 'Hư Không Ngọc Hạp', cost: 760, minRealmTier: 2, descVi: 'Giữ trọn thần vật Thiên phẩm (legendary).' }),
]);

export const MAX_BOOKMARKS = 8;
export const BOOKMARK_TTL_DAYS = 30;

const MAX_CASE_TIER = PRESERVE_CASES.length - 1;
const STORAGE_RING_ID = 37;
const STORAGE_BELT_ID = 38;
const SALVAGE_HERB_ID = 5;
const SALVAGE_ORE_ID = 13;
const FORCE_INTACT_PCT = 35;
const LATE_CLAIM_WINDOW = 3;
const LATE_CLAIM_PCT = 35;
const PRUNE_GRACE_DAYS = 15;
const FEED_CAP = 20;
const TOOL_NAMES_VI = Object.freeze(['Dụng Cụ Thô Sơ', 'Huyền Thiết Dược Sừ', 'Linh Ngọc Tầm Bảo Khí', 'Địa Mạch Thần Khí']);
const RARITY_TIER = Object.freeze({ common: 0, uncommon: 0, rare: 1, epic: 2, legendary: 3 });
const RARITY_VI = Object.freeze({ common: 'Phàm', uncommon: 'Hoàng', rare: 'Huyền', epic: 'Địa', legendary: 'Thiên' });

const clampTier = (n) => Math.max(0, Math.min(MAX_CASE_TIER, Math.trunc(Number(n) || 0)));
const today = (state) => Math.trunc(Number(state?.clock?.dayIndex) || 0);
const campaignKey = (state) => String(state?.meta?.campaignId ?? 'local');
const realmTier = (state) => Math.trunc(Number(state?.cultivation?.realmTier) || 0);
const parseId = (v) => Math.trunc(Number(v));
const resolveItem = (itemOrId) => (itemOrId && typeof itemOrId === 'object' ? itemOrId : findItem(itemOrId));
const isActiveLike = (b) => b.status === 'active' || b.status === 'auctioned';

function ensureWilderness(state) {
  if (!state.wilderness || typeof state.wilderness !== 'object') state.wilderness = {};
  const w = state.wilderness;
  w.preserveCaseTier = clampTier(w.preserveCaseTier);
  if (!Array.isArray(w.bookmarks)) w.bookmarks = [];
  if (!Number.isInteger(w.nextBookmarkId) || w.nextBookmarkId < 1) {
    w.nextBookmarkId = w.bookmarks.reduce((m, b) => Math.max(m, parseId(b?.id) || 0), 0) + 1;
  }
  return w;
}

function addToBag(state, cityId, itemId, qty) {
  if (!state.bag || typeof state.bag !== 'object') state.bag = {};
  if (!state.bag[cityId] || typeof state.bag[cityId] !== 'object') state.bag[cityId] = {};
  const bag = state.bag[cityId];
  bag[itemId] = (Number(bag[itemId]) || 0) + qty;
}

function addFatigue(state, amount) {
  if (!state.player) return;
  state.player.fatigue = Math.min(100, (Number(state.player.fatigue) || 0) + amount);
}

function findBookmark(state, bookmarkId) {
  const id = parseId(bookmarkId);
  const b = ensureWilderness(state).bookmarks.find((x) => x.id === id);
  if (!b) throw new SimError('wild_mark.not_found', 'Không tìm thấy Mật Tọa này.');
  return b;
}

// ---------------------------------------------------------------- Preserve cases

export function readPreserveCaseTier(state) {
  return clampTier(state?.wilderness?.preserveCaseTier);
}

export function effectivePreserveCaseTier(state) {
  const raw = readPreserveCaseTier(state);
  const eq = state?.player?.equipment;
  if (eq?.ring === STORAGE_RING_ID || eq?.belt === STORAGE_BELT_ID) return Math.max(raw, 2);
  return raw;
}

export function upgradePreserveCase(state) {
  const w = ensureWilderness(state);
  if (w.preserveCaseTier >= MAX_CASE_TIER) throw new SimError('wild_mark.case_max', 'Hộp bảo quản đã đạt cấp cao nhất.');
  const caseDef = PRESERVE_CASES[w.preserveCaseTier + 1];
  if (realmTier(state) < caseDef.minRealmTier) {
    throw new SimError('wild_mark.realm', `Cần cảnh giới bậc ${caseDef.minRealmTier} trở lên để luyện hóa ${caseDef.nameVi}.`);
  }
  if ((Number(state?.ledger?.liquid) || 0) < caseDef.cost) {
    throw new SimError('wild_mark.funds', `Không đủ linh thạch (cần ${caseDef.cost} LT).`);
  }
  chargeLiquid(state, caseDef.cost, 'WILD.CASE', `Đổi hộp bảo quản: ${caseDef.nameVi}`, 'wild_mark');
  w.preserveCaseTier = caseDef.tier;
  const message = `Đã có ${caseDef.nameVi} (−${caseDef.cost} LT). ${caseDef.descVi}`;
  logChronicle(state, 'Nâng hộp bảo quản', message);
  return { ok: true, tier: caseDef.tier, caseDef, message, daysAdvanced: 0 };
}

// ---------------------------------------------------------------- Requirements

export function harvestRequirementsFor(item) {
  const def = resolveItem(item);
  const rarity = def?.rarity ?? 'common';
  const tier = RARITY_TIER[rarity] ?? 0;
  return {
    rarity,
    toolTier: tier,
    caseTier: tier,
    toolNameVi: TOOL_NAMES_VI[tier],
    caseNameVi: PRESERVE_CASES[tier].nameVi,
  };
}

export function evaluateHarvestReadiness(state, itemId) {
  const req = harvestRequirementsFor(itemId);
  const toolTier = Math.max(0, Math.trunc(Number(state?.guilds?.gatherToolTier ?? 0) || 0));
  const caseTier = effectivePreserveCaseTier(state);
  const missingTool = toolTier < req.toolTier;
  const missingCase = caseTier < req.caseTier;
  const ready = !missingTool && !missingCase;
  const parts = [];
  if (missingTool) parts.push(`thiếu ${req.toolNameVi}`);
  if (missingCase) parts.push(`thiếu ${req.caseNameVi}`);
  const summaryVi = ready ? 'Đủ dụng cụ và hộp bảo quản.' : `Chưa thể thu: ${parts.join(', ')}.`;
  return { ready, missingTool, missingCase, toolTier, caseTier, req, summaryVi };
}

// ---------------------------------------------------------------- Bookmarks

export function readWildBookmarks(state) {
  const list = state?.wilderness?.bookmarks;
  return Array.isArray(list) ? list.map((b) => ({ ...b })) : [];
}

export function ensureWildBookmarks(state) {
  return ensureWilderness(state).bookmarks;
}

export function bookmarkWildNode(state, { cityId, biomeCode, itemId } = {}) {
  const w = ensureWilderness(state);
  const city = findCity(cityId);
  if (!city) throw new SimError('wild_mark.city', 'Địa điểm không hợp lệ.');
  const item = findItem(itemId);
  if (!item) throw new SimError('wild_mark.item', 'Linh vật không hợp lệ.');
  const biome = BIOMES[biomeCode] ?? null;
  const activeCount = w.bookmarks.filter((b) => b.status === 'active').length;
  if (activeCount >= MAX_BOOKMARKS) {
    throw new SimError('wild_mark.limit', `Chỉ ghim tối đa ${MAX_BOOKMARKS} Mật Tọa cùng lúc.`);
  }
  const createdDay = today(state);
  const bookmark = {
    id: w.nextBookmarkId++,
    cityId: city.id,
    cityNameVi: city.nameVi,
    biomeCode: biome?.code ?? String(biomeCode ?? ''),
    biomeNameVi: biome?.nameVi ?? '',
    itemId: item.id,
    itemNameVi: item.nameVi,
    rarity: item.rarity,
    createdDay,
    expiresDay: createdDay + BOOKMARK_TTL_DAYS,
    status: 'active',
    soldToNpcId: null,
    soldToNameVi: '',
    soldPrice: 0,
  };
  w.bookmarks.push(bookmark);
  const message = `Đã ghim Mật Tọa ${item.nameVi} tại ${city.nameVi}, giữ kín trong ${BOOKMARK_TTL_DAYS} ngày.`;
  return { ok: true, bookmark: { ...bookmark }, message, daysAdvanced: 0 };
}

export function harvestBookmark(state, bookmarkId) {
  const b = findBookmark(state, bookmarkId);
  if (!isActiveLike(b)) throw new SimError('wild_mark.status', 'Mật Tọa này không còn khai thác được.');
  if (today(state) > b.expiresDay) throw new SimError('wild_mark.expired', 'Mật Tọa đã quá hạn.');
  if (state?.player?.currentCityId !== b.cityId) {
    throw new SimError('wild_mark.location', `Cần có mặt tại ${b.cityNameVi} để thu hoạch.`);
  }
  const readiness = evaluateHarvestReadiness(state, b.itemId);
  if (!readiness.ready) throw new SimError('wild_mark.not_ready', readiness.summaryVi);
  const qty = readiness.toolTier > readiness.req.toolTier ? 2 : 1;
  addToBag(state, b.cityId, b.itemId, qty);
  const wasAuctioned = b.status === 'auctioned';
  b.status = 'harvested';
  if (wasAuctioned) {
    b.doubleCrossed = true;
    const message = `Đã thu ${qty} ${b.itemNameVi} dù tin tức đã bán cho ${b.soldToNameVi}. Kẻ mua sẽ không bỏ qua.`;
    logChronicle(state, 'Phản bội giao kèo', message, b.cityId);
    return { ok: true, doubleCrossed: true, buyerNpcId: b.soldToNpcId, buyerNameVi: b.soldToNameVi, itemId: b.itemId, qty, message, daysAdvanced: 0 };
  }
  const message = `Đã thu ${qty} ${b.itemNameVi} từ Mật Tọa tại ${b.cityNameVi}.`;
  logChronicle(state, 'Thu hoạch Mật Tọa', message, b.cityId);
  return { ok: true, doubleCrossed: false, itemId: b.itemId, qty, message, daysAdvanced: 0 };
}

export function forceHarvestNode(state, itemId) {
  const item = findItem(itemId);
  if (!item) throw new SimError('wild_mark.item', 'Linh vật không hợp lệ.');
  const cityId = state?.player?.currentCityId;
  if (!findCity(cityId)) throw new SimError('wild_mark.city', 'Địa điểm không hợp lệ.');
  const roll = hash32(`wild_force:${campaignKey(state)}:${today(state)}:${cityId}:${item.id}`) % 100;
  const intact = roll < FORCE_INTACT_PCT;
  let qty = 0;
  let cashGain = 0;
  let resultItemId = item.id;
  let message;
  if (intact) {
    qty = 1;
    addToBag(state, cityId, item.id, qty);
    addFatigue(state, 10);
    message = `Tay trần cưỡng thu, may mắn giữ nguyên vẹn 1 ${item.nameVi}.`;
  } else {
    addFatigue(state, 8);
    const lowGrade = item.rarity === 'common' || item.rarity === 'uncommon';
    if (lowGrade) {
      cashGain = Math.max(5, Math.round((Number(item.basePrice) || 0) * 0.35));
      payLiquid(state, cashGain, 'WILD.SALVAGE', `Bán vụn ${item.nameVi}`, 'wild_mark');
      resultItemId = null;
      message = `${item.nameVi} vỡ nát, chỉ bán vụn được ${cashGain} LT.`;
    } else {
      resultItemId = item.category === 'herb' ? SALVAGE_HERB_ID : SALVAGE_ORE_ID;
      qty = 1;
      addToBag(state, cityId, resultItemId, qty);
      message = `${item.nameVi} tán linh, chỉ nhặt lại 1 ${findItem(resultItemId)?.nameVi ?? 'phế liệu'}.`;
    }
  }
  return { ok: true, intact, itemId: resultItemId, qty, cashGain, message, daysAdvanced: 0 };
}

export function discardBookmark(state, bookmarkId) {
  const w = ensureWilderness(state);
  const id = parseId(bookmarkId);
  const idx = w.bookmarks.findIndex((b) => b.id === id);
  if (idx < 0) throw new SimError('wild_mark.not_found', 'Không tìm thấy Mật Tọa này.');
  const [removed] = w.bookmarks.splice(idx, 1);
  return { ok: true, bookmarkId: id, message: `Đã bỏ ghim Mật Tọa ${removed.itemNameVi}.`, daysAdvanced: 0 };
}

function pushFeed(state, entry) {
  if (!state.worldSim || typeof state.worldSim !== 'object') state.worldSim = {};
  const sim = state.worldSim;
  if (!Array.isArray(sim.worldFeed)) sim.worldFeed = [];
  const id = Math.max(1, Math.trunc(Number(sim.nextFeedId) || 1));
  sim.nextFeedId = id + 1;
  sim.worldFeed.push({ id, dayIndex: today(state), dateShort: state.clock ? formatDateShort(state.clock) : '', ...entry });
  if (sim.worldFeed.length > FEED_CAP) sim.worldFeed.splice(0, sim.worldFeed.length - FEED_CAP);
}

function claimedOn(state, b, fromDay, toDay) {
  if (toDay > b.expiresDay) return true;
  const start = Math.max(fromDay, b.expiresDay - LATE_CLAIM_WINDOW);
  for (let d = start; d <= toDay; d += 1) {
    if (hash32(`wild_claim:${campaignKey(state)}:${b.id}:${d}`) % 100 < LATE_CLAIM_PCT) return true;
  }
  return false;
}

export function tickWildBookmarksDays(state, days = 1) {
  if (!Array.isArray(state?.wilderness?.bookmarks) || state.wilderness.bookmarks.length === 0) {
    return { stolen: [], pruned: 0 };
  }
  const span = Math.max(1, Math.trunc(Number(days) || 1));
  const w = ensureWilderness(state);
  const now = today(state);
  const stolen = [];
  for (const b of w.bookmarks) {
    if (b.status !== 'active') continue;
    const fromDay = Math.max(now - span + 1, b.createdDay + 1);
    if (!claimedOn(state, b, fromDay, now)) continue;
    const hero = HERO_NPCS.length ? HERO_NPCS[hash32(`wild_hero:${campaignKey(state)}:${b.id}`) % HERO_NPCS.length] : null;
    b.status = 'stolen';
    b.soldToNpcId = hero?.id ?? null;
    b.soldToNameVi = hero?.nameVi ?? 'Tán tu vô danh';
    const titleVi = `${b.soldToNameVi} đoạt Mật Tọa tại ${b.cityNameVi}`;
    const bodyVi = `Linh mạch ${b.itemNameVi} bị ${b.soldToNameVi} phát hiện và thu sạch trước khi chủ ghim kịp tới.`;
    pushFeed(state, { kind: 'wild_mark_claim', cityId: b.cityId, npcId: b.soldToNpcId ?? 0, titleVi, bodyVi, tone: 'warning' });
    logChronicle(state, 'Mật Tọa bị đoạt', bodyVi, b.cityId);
    stolen.push({ id: b.id, heroId: b.soldToNpcId, heroNameVi: b.soldToNameVi });
  }
  const before = w.bookmarks.length;
  w.bookmarks = w.bookmarks.filter((b) => b.status === 'active' || now <= b.expiresDay + PRUNE_GRACE_DAYS);
  return { stolen, pruned: before - w.bookmarks.length };
}

// ---------------------------------------------------------------- Commands

function parseCommand(commandId) {
  const parts = String(commandId ?? '').split(':');
  if (parts[0] !== 'wild_mark') return null;
  return { action: parts[1] ?? '', arg: parts[2] };
}

export function previewWildMarkCommand(state, commandId) {
  const cmd = parseCommand(commandId);
  if (!cmd) return { ok: false, messageVi: 'Lệnh Mật Tọa không hợp lệ.' };
  if (cmd.action === 'upgrade_case') {
    const tier = readPreserveCaseTier(state);
    if (tier >= MAX_CASE_TIER) return { ok: false, messageVi: 'Hộp bảo quản đã đạt cấp cao nhất.' };
    const next = PRESERVE_CASES[tier + 1];
    const realmOk = realmTier(state) >= next.minRealmTier;
    const fundsOk = (Number(state?.ledger?.liquid) || 0) >= next.cost;
    return { ok: realmOk && fundsOk, cost: next.cost, messageVi: `${next.nameVi}: ${next.cost} LT. ${next.descVi}`, daysAdvanced: 0 };
  }
  const id = parseId(cmd.arg);
  const b = (state?.wilderness?.bookmarks ?? []).find((x) => x.id === id);
  if (cmd.action === 'harvest') {
    if (!b || !isActiveLike(b)) return { ok: false, messageVi: 'Mật Tọa không khả dụng.' };
    const r = evaluateHarvestReadiness(state, b.itemId);
    const here = state?.player?.currentCityId === b.cityId;
    const fresh = today(state) <= b.expiresDay;
    const warn = b.status === 'auctioned' ? ' Tin đã bán: thu hoạch sẽ bị xem là phản bội.' : '';
    return { ok: r.ready && here && fresh, messageVi: (here ? r.summaryVi : `Cần có mặt tại ${b.cityNameVi}.`) + warn, daysAdvanced: 0 };
  }
  if (cmd.action === 'discard') {
    return { ok: Boolean(b), messageVi: b ? `Bỏ ghim Mật Tọa ${b.itemNameVi}.` : 'Không tìm thấy Mật Tọa.', daysAdvanced: 0 };
  }
  return { ok: false, messageVi: 'Lệnh Mật Tọa không được hỗ trợ.' };
}

export function executeWildMarkCommand(state, commandId) {
  const cmd = parseCommand(commandId);
  if (!cmd) return { ok: false, messageVi: 'Lệnh Mật Tọa không hợp lệ.' };
  if (cmd.action === 'upgrade_case') return upgradePreserveCase(state);
  if (cmd.action === 'harvest') return harvestBookmark(state, cmd.arg);
  if (cmd.action === 'discard') return discardBookmark(state, cmd.arg);
  return { ok: false, messageVi: 'Lệnh Mật Tọa không được hỗ trợ.' };
}

// ---------------------------------------------------------------- Render (read-only)

function caseRow(state) {
  const tier = readPreserveCaseTier(state);
  const eff = effectivePreserveCaseTier(state);
  const cur = PRESERVE_CASES[tier];
  const next = tier < MAX_CASE_TIER ? PRESERVE_CASES[tier + 1] : null;
  const effNote = eff > tier ? ` · Trữ vật nâng lên cấp ${eff}` : '';
  return {
    id: 'wild_case',
    cells: [
      `Hộp bảo quản: ${cur.nameVi}`,
      `Cấp ${tier}/${MAX_CASE_TIER}${effNote}`,
      next ? `Kế tiếp: ${next.nameVi} · ${next.cost} LT · cảnh giới ${next.minRealmTier}+` : 'Đã tối thượng',
    ],
    commands: next
      ? [{ id: 'wild_mark:upgrade_case', label: 'Nâng hộp', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${next.cost} LT` }]
      : [],
    title: cur.nameVi,
    details: [{ label: 'Công dụng', value: cur.descVi }],
    isMuted: false,
  };
}

function bookmarkRow(state, b) {
  const now = today(state);
  const r = evaluateHarvestReadiness(state, b.itemId);
  const here = state?.player?.currentCityId === b.cityId;
  const daysLeft = Math.max(0, b.expiresDay - now);
  const commands = [];
  if (here && r.ready && now <= b.expiresDay) {
    commands.push({ id: `wild_mark:harvest:${b.id}`, label: 'Thu hoạch', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '' });
  }
  if (b.status === 'active') {
    commands.push({ id: `intel_auc:open:${b.id}`, label: 'Đấu giá tin tức', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '' });
    commands.push({ id: `intel_auc:leak:${b.id}`, label: 'Tung tin', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '' });
  }
  commands.push({ id: `wild_mark:discard:${b.id}`, label: 'Bỏ ghim', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '' });
  const statusNote = b.status === 'auctioned' ? ` · Đã bán tin cho ${b.soldToNameVi}` : '';
  return {
    id: b.id,
    cells: [
      `${b.itemNameVi} (${RARITY_VI[b.rarity] ?? b.rarity})`,
      `${b.cityNameVi}${b.biomeNameVi ? ` · ${b.biomeNameVi}` : ''}`,
      `${r.ready ? 'Đủ điều kiện' : r.summaryVi} · còn ${daysLeft} ngày${statusNote}`,
    ],
    commands,
    title: `Mật Tọa ${b.itemNameVi}`,
    details: [
      { label: 'Dụng cụ', value: r.req.toolNameVi },
      { label: 'Hộp', value: r.req.caseNameVi },
    ],
    rarityHint: b.rarity,
    isMuted: !r.ready,
  };
}

export function renderBookmarksSection(state) {
  const list = Array.isArray(state?.wilderness?.bookmarks) ? state.wilderness.bookmarks : [];
  const rows = [caseRow(state), ...list.filter(isActiveLike).map((b) => bookmarkRow(state, b))];
  return { heading: 'Mật Tọa & Hộp Ngọc Bảo Quản', columns: ['Mục', 'Địa điểm / Cấp', 'Yêu cầu / Hạn'], rows, viewMode: 'DefaultTable' };
}
