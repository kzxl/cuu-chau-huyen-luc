/** Black market trade policies, smuggling runs, and verifiable intel rumors. Pure ES2022 (Web runtime). */
import { formatInt } from '@kzxl/zerojs/text';
import { citiesNear, findCity, findShortestPath, getConnectedCityIds } from '../core/world-data.js';
import { createRng } from '../core/rng.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { SimError } from '../core/state.js';
import { logChronicle } from '../core/state-utils.js';
import { ITEMS, findItem } from './economy-data.js';

export const TRADE_POLICIES = Object.freeze({
  free_trade: { code: 'free_trade', labelVi: 'Khai Sơn Thông Bảo', tariffRate: 0.02, blackMarketMult: 1.15, baseInterceptRisk: 14 },
  standard_toll: { code: 'standard_toll', labelVi: 'Thu Linh Tiêu', tariffRate: 0.08, blackMarketMult: 1.40, baseInterceptRisk: 24 },
  protectionist: { code: 'protectionist', labelVi: 'Phong Sơn Giới Nghiêm', tariffRate: 0.20, blackMarketMult: 1.85, baseInterceptRisk: 38 },
  embargo: { code: 'embargo', labelVi: 'Đại Trận Cấm Vận', tariffRate: 0.45, blackMarketMult: 2.50, baseInterceptRisk: 52 }
});

function bagFor(state, cityId) {
  if (!state.bag || typeof state.bag !== 'object') state.bag = {};
  if (!state.bag[cityId] || typeof state.bag[cityId] !== 'object') state.bag[cityId] = {};
  return state.bag[cityId];
}

function bagQty(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  return Math.max(0, Math.trunc(Number(bag[itemId] ?? bag[String(itemId)] ?? 0)));
}

function setBagQty(state, cityId, itemId, next) {
  const bag = bagFor(state, cityId);
  delete bag[itemId];
  delete bag[String(itemId)];
  if (next > 0) bag[itemId] = next;
}

function ensureKarma(state) {
  if (!state.worldSim || typeof state.worldSim !== 'object') state.worldSim = {};
  if (!state.worldSim.karma || typeof state.worldSim.karma !== 'object') {
    state.worldSim.karma = { virtue: 0, sin: 0, seeds: [] };
  }
  return state.worldSim.karma;
}

function invalid(code, message) {
  throw new SimError(code, message);
}

export function getCityTradePolicy(state, cityId) {
  const cid = Number(cityId);
  const city = findCity(cid);
  const owner = Number(state.worldSim?.cityOwners?.[cid] ?? state.worldSim?.cityOwners?.[String(cid)] ?? city?.factionId ?? 0);
  const overrides = state.worldSim?.tradePolicies ?? {};
  const selected = overrides[cid] ?? overrides[String(cid)];
  if (selected) {
    const code = typeof selected === 'string' ? selected : selected.code;
    if (TRADE_POLICIES[code]) {
      return { ...TRADE_POLICIES[code], cityId: cid, reasonVi: selected.reasonVi ?? 'Chính sách được ban hành' };
    }
  }
  const wars = Array.isArray(state.worldSim?.wars) ? state.worldSim.wars : [];
  const isActive = (war) => war && war.active !== false && war.status !== 'ended';
  if (wars.some((war) => isActive(war) && (Number(war.targetCityId) === cid || Number(war.fromCityId) === cid))) {
    return { ...TRADE_POLICIES.embargo, cityId: cid, reasonVi: 'Tông môn giao tranh, linh lộ bị phong tỏa' };
  }
  const ownerInWar = owner > 0 && wars.some((war) => isActive(war) && [
    war.attackerId, war.defenderId, war.attackerFactionId, war.defenderFactionId, war.fromFactionId, war.targetFactionId
  ].some((fid) => Number(fid) === owner));
  const ownerMorale = Number(state.worldSim?.factionStats?.[owner]?.morale ?? state.worldSim?.factionStats?.[String(owner)]?.morale ?? 75);
  if (ownerInWar || ownerMorale < 65 || (city?.dangerLevel ?? 0) >= 4) {
    return { ...TRADE_POLICIES.protectionist, cityId: cid, reasonVi: 'Tông môn kiểm soát chặt biên ải' };
  }
  if ((city?.priceFactorPermille ?? 1000) <= 980) {
    return { ...TRADE_POLICIES.free_trade, cityId: cid, reasonVi: 'Thương cảng mở cửa' };
  }
  return { ...TRADE_POLICIES.standard_toll, cityId: cid, reasonVi: 'Thuế quan bình thường' };
}

export function getBlackMarketUnitPrice(state, destCityId, item, spotPrice = null, { extraProfitPct = 0 } = {}) {
  const policy = getCityTradePolicy(state, destCityId);
  const spot = Number(spotPrice ?? item.basePrice ?? 10);
  const profitMult = 1 + Math.max(0, Number(extraProfitPct) || 0) / 100;
  return {
    unitPrice: Math.max(5, Math.round(spot * policy.blackMarketMult * profitMult)),
    policy,
    tariffEvaded: Math.round(spot * policy.tariffRate)
  };
}

export function computeSmuggleRisk(state, destCityId, { bribe = false, extraRiskReductionPct = 0 } = {}) {
  const cid = Number(destCityId);
  const policy = getCityTradePolicy(state, cid);
  const city = findCity(cid);
  const owner = Number(state.worldSim?.cityOwners?.[cid] ?? state.worldSim?.cityOwners?.[String(cid)] ?? city?.factionId ?? 0);
  const spy = Number(state.worldSim?.spies?.[cid]?.level ?? state.worldSim?.spies?.[String(cid)]?.level) || 0;
  const vouchUntil = Number(state.social?.vouches?.[owner] ?? state.social?.vouches?.[String(owner)] ?? -1);
  const vouch = Number.isFinite(vouchUntil) && vouchUntil >= (state.clock?.dayIndex ?? 0);
  const dao = ['merchant', 'talisman'].includes(state.cultivation?.daoPath);
  const realmTier = Math.max(0, Math.trunc(Number(state.cultivation?.realmTier) || 0));
  const cityDanger = Math.max(1, Math.trunc(Number(city?.dangerLevel) || 2));
  const realmSuppression = Math.max(0, realmTier - cityDanger) * 5;
  const extra = Math.max(0, Math.min(35, Number(extraRiskReductionPct) || 0));
  const factors = [`Lệnh tông môn: ${policy.labelVi}`];
  if (bribe) factors.push('Thông Chấp Pháp: -22%');
  if (spy) factors.push(`Truyền âm phù cấp ${spy}: -${spy * 8}%`);
  if (vouch) factors.push('Lệnh bài bảo lãnh: -20%');
  if (dao) factors.push('Đạo Thương/Phù: -8%');
  if (realmSuppression > 0) factors.push(`Uy áp cảnh giới: -${realmSuppression}%`);
  if (extra) factors.push(`Phù độn ẩn thân: -${extra}%`);
  const riskPct = Math.max(5, Math.min(85, policy.baseInterceptRisk - (bribe ? 22 : 0) - spy * 8 - (vouch ? 20 : 0) - (dao ? 8 : 0) - realmSuppression - extra));
  return { riskPct, bribeCostRate: bribe ? 0.12 : 0, factors };
}

export function executeSmuggleRun(state, { destCityId, itemId, quantity = 1, bribe = false, extraRiskReductionPct = 0, extraProfitPct = 0, spotPrice = null }) {
  const current = Number(state.player?.currentCityId ?? 1);
  const cid = Number(destCityId);
  const city = findCity(cid);
  const item = findItem(itemId);
  const qty = Math.trunc(Number(quantity));
  if (cid === current) invalid('trade.same_city', 'Đích đến phải là thành khác.');
  if (!city) invalid('world.city', 'Không tìm thấy thành đích.');
  if (!item) invalid('economy.item', 'Không tìm thấy hàng hóa.');
  if (!Number.isInteger(qty) || qty < 1 || qty > 10) invalid('trade.quantity', 'Số lượng phải từ 1 đến 10.');
  const owned = bagQty(state, current, item.id);
  if (owned < qty) invalid('economy.inventory', 'Hành trang tại thành hiện tại không đủ hàng.');

  const { unitPrice, tariffEvaded } = getBlackMarketUnitPrice(state, city.id, item, spotPrice, { extraProfitPct });
  const srcCity = findCity(current);
  const path = findShortestPath(current, city.id);
  const hops = Array.isArray(path?.pathNodeIds) && path.pathNodeIds.length > 1 ? path.pathNodeIds.length - 1 : 2;
  const travelDays = Math.min(5, Math.max(1, hops));
  const crossContinent = Boolean(srcCity?.continentId && city.continentId && srcCity.continentId !== city.continentId);
  const risk = computeSmuggleRisk(state, city.id, { bribe, extraRiskReductionPct });
  const effectiveRiskPct = Math.min(90, risk.riskPct + (crossContinent ? 15 : 0));
  const grossRevenue = unitPrice * qty;
  const bribeCost = bribe ? Math.max(10, Math.round(grossRevenue * risk.bribeCostRate)) : 0;
  if (bribeCost) {
    chargeLiquid(state, bribeCost, 'BLACK_MARKET.BRIBE', `Dâng linh lộ phí cho Chấp Pháp Đường tại ${city.nameVi}`, 'economy');
  }
  setBagQty(state, current, item.id, owned - qty);

  const rng = createRng((state.rngState ?? 1) >>> 0 || 1);
  const intercepted = rng.nextInt(1, 100) <= effectiveRiskPct;
  state.rngState = rng.getSeed();

  const karma = ensureKarma(state);
  let finePaid = 0;
  let netProfit = -bribeCost;
  if (intercepted) {
    const forfeited = Math.ceil(qty / 2);
    const kept = qty - forfeited;
    if (kept > 0) setBagQty(state, current, item.id, bagQty(state, current, item.id) + kept);
    const rawFine = Math.round(grossRevenue * 0.25);
    const liquidAvail = Math.max(0, Math.trunc(Number(state.ledger?.liquid) || 0));
    const liquidFine = Math.min(liquidAvail, rawFine);
    if (liquidFine > 0) {
      chargeLiquid(state, liquidFine, 'BLACK_MARKET.FINE', `Chấp Pháp Đường phạt ám lộ tại ${city.nameVi}`, 'economy');
    }
    const shortfall = rawFine - liquidFine;
    const safeAvail = Math.max(0, Math.trunc(Number(state.ledger?.safe) || 0));
    const safeFine = Math.min(safeAvail, shortfall);
    if (safeFine > 0 && state.ledger) {
      state.ledger.safe = safeAvail - safeFine;
    }
    finePaid = liquidFine + safeFine;
    netProfit -= finePaid;
    karma.sin = (Number(karma.sin) || 0) + 3;
    if (state.cultivation && typeof state.cultivation === 'object') {
      state.cultivation.heartDemon = Math.min(100, (Number(state.cultivation.heartDemon) || 0) + 6);
    }
    logChronicle(state, 'Chấp Pháp Đường chặn ám lộ', `Mất ${forfeited} ${item.nameVi}, nộp phạt ${formatInt(finePaid)} linh thạch (+6 Tâm Ma) gần ${city.nameVi}.`, city.id);
  } else {
    payLiquid(state, grossRevenue, 'BLACK_MARKET.SMUGGLE', `Giao dịch Quỷ Thị ${qty} ${item.nameVi} tại ${city.nameVi}`, 'economy');
    netProfit += grossRevenue;
    karma.sin = (Number(karma.sin) || 0) + 1;
    logChronicle(state, 'Ám lộ Quỷ Thị trót lọt', `Chuyển ${qty} ${item.nameVi} vào Quỷ Thị ${city.nameVi}, thu ${formatInt(grossRevenue)} linh thạch.`, city.id);
  }

  return {
    ok: true,
    intercepted,
    netProfit,
    grossRevenue,
    finePaid,
    tariffEvaded: tariffEvaded * qty,
    message: intercepted
      ? `Chấp Pháp Đường ${city.nameVi} chặn chuyến ám lộ (${travelDays} ngày)! Mất ${Math.ceil(qty / 2)} ${item.nameVi}, phạt ${formatInt(finePaid)} linh thạch, Tâm Ma +6.`
      : `Đưa ${qty} ${item.nameVi} qua ám lộ vào Quỷ Thị ${city.nameVi} trót lọt (${travelDays} ngày), thu ${formatInt(grossRevenue)} linh thạch (né linh tiêu ${formatInt(tariffEvaded * qty)}).`,
    daysAdvanced: travelDays
  };
}

export function previewSmuggleCommand(state, commandId, quantity = 1, options = {}) {
  const [, dest, itemId] = String(commandId).split(':');
  const item = findItem(itemId);
  const city = findCity(dest);
  if (!item || !city) return 'Lệnh vận chuyển hắc thị không hợp lệ.';
  const qty = Math.max(1, Math.min(10, Math.trunc(Number(quantity) || 1)));
  const bribe = String(commandId).startsWith('smuggle_bribe:');
  const { unitPrice, policy } = getBlackMarketUnitPrice(state, city.id, item, options.spotPrice, {
    extraProfitPct: options.extraProfitPct,
  });
  const risk = computeSmuggleRisk(state, city.id, { bribe, extraRiskReductionPct: options.extraRiskReductionPct });
  const gross = unitPrice * qty;
  const bribeCost = bribe ? Math.max(10, Math.round(gross * risk.bribeCostRate)) : 0;
  return `Tuồn ${qty} ${item.nameVi} sang ${city.nameVi} (${policy.labelVi}): dự thu ${formatInt(gross)} linh thạch · rủi ro ${risk.riskPct}%${bribe ? ` · lót tay ${formatInt(bribeCost)} linh thạch` : ''} · 1 ngày.`;
}

export function executeSmuggleCommand(state, commandId, quantity = 1, options = {}) {
  const [kind, destCityId, itemId] = String(commandId).split(':');
  if (!['smuggle', 'smuggle_bribe'].includes(kind)) invalid('trade.command', 'Lệnh vận chuyển hắc thị không hợp lệ.');
  return executeSmuggleRun(state, {
    ...options,
    destCityId: Number(destCityId),
    itemId: Number(itemId),
    quantity,
    bribe: kind === 'smuggle_bribe'
  });
}

export function renderBlackMarketSection(state, options = {}) {
  const current = Number(state.player?.currentCityId ?? 1);
  const extraRiskReductionPct = Number(options.extraRiskReductionPct) || 0;
  const extraProfitPct = Number(options.extraProfitPct) || 0;
  const goods = ITEMS
    .filter((item) => bagQty(state, current, item.id) > 0)
    .sort((a, b) => (b.basePrice || 0) - (a.basePrice || 0));

  const seen = new Set();
  const candidates = [];
  for (const id of getConnectedCityIds(current)) {
    const city = findCity(id);
    if (city && !seen.has(city.id)) { seen.add(city.id); candidates.push(city); }
  }
  for (const city of citiesNear(current)) {
    if (city.id !== current && !seen.has(city.id)) { seen.add(city.id); candidates.push(city); }
  }
  const destinations = candidates
    .map((city) => ({ city, policy: getCityTradePolicy(state, city.id) }))
    .filter((entry) => entry.policy.code === 'embargo' || entry.policy.code === 'protectionist')
    .sort((a, b) => b.policy.blackMarketMult - a.policy.blackMarketMult || a.city.id - b.city.id)
    .slice(0, 4);

  const rows = [];
  for (const { city, policy } of destinations) {
    for (const item of goods) {
      const { unitPrice, tariffEvaded } = getBlackMarketUnitPrice(state, city.id, item, null, { extraProfitPct });
      if (unitPrice <= item.basePrice) continue;
      const risk = computeSmuggleRisk(state, city.id, { bribe: false, extraRiskReductionPct });
      const bribeRisk = computeSmuggleRisk(state, city.id, { bribe: true, extraRiskReductionPct });
      const owned = bagQty(state, current, item.id);
      rows.push({
        cells: [
          city.nameVi,
          policy.labelVi,
          `${item.nameVi} (×${owned})`,
          `${formatInt(unitPrice)} linh thạch · rủi ro ${risk.riskPct}%`
        ],
        commands: [
          { id: `smuggle:${city.id}:${item.id}`, commandId: `smuggle:${city.id}:${item.id}`, label: 'Đi Ám Lộ', kind: 'Danger', requiresQuantity: true, maxQuantity: Math.min(10, owned), hasPreview: true, cost: `Rủi ro ${risk.riskPct}%` },
          { id: `smuggle_bribe:${city.id}:${item.id}`, commandId: `smuggle_bribe:${city.id}:${item.id}`, label: 'Thông Chấp Pháp', kind: 'Secondary', requiresQuantity: true, maxQuantity: Math.min(10, owned), hasPreview: true, cost: `Rủi ro ${bribeRisk.riskPct}%` }
        ],
        title: `Quỷ Thị ${city.nameVi} · ${item.nameVi}`,
        details: [
          { label: 'Lệnh tông môn', value: `${policy.labelVi} (${policy.reasonVi})` },
          { label: 'Giá Quỷ Thị', value: `${formatInt(unitPrice)} linh thạch/món (né linh tiêu ${formatInt(tariffEvaded)})` },
          { label: 'Yếu tố rủi ro', value: risk.factors.join(' · ') }
        ],
        focusCityId: city.id,
        rarityHint: policy.code === 'embargo' ? 'epic' : 'rare',
        tags: ['trade'],
        isMuted: false
      });
      if (rows.length >= 6) break;
    }
    if (rows.length >= 6) break;
  }

  return {
    heading: 'Quỷ Thị & Ám Lộ',
    columns: ['Linh thành', 'Giới lệnh', 'Linh vật', 'Giá / Chấp Pháp'],
    rows,
    isHiddenWhenEmpty: true,
    viewMode: 'DefaultTable'
  };
}

export function enrichRumorIntel(state, rumor, rng = null) {
  const source = rng ?? createRng((state.rngState ?? 1) >>> 0 || 1);
  rumor.confidence = source.nextInt(45, 92);
  rumor.isTrue = source.nextInt(1, 100) <= rumor.confidence;
  rumor.verified = false;
  if (rumor.kind === 'price') {
    rumor.claimDeltaPermille ??= source.nextInt(0, 1) ? 180 : -150;
    rumor.actualDeltaPermille = rumor.isTrue ? rumor.claimDeltaPermille : (rumor.claimDeltaPermille > 0 ? -40 : 40);
  }
  if (!rng) state.rngState = source.getSeed();
  return rumor;
}

export function previewVerifyIntel(state, rumorId) {
  const rumor = state.worldSim?.rumors?.find((item) => Number(item.id) === Number(rumorId));
  if (!rumor) return 'Không tìm thấy quẻ thiên cơ này.';
  if (rumor.verified) return 'Quẻ này đã được thôi diễn rồi.';
  const spyLevel = Number(state.worldSim?.spies?.[rumor.cityId]?.level ?? state.worldSim?.spies?.[String(rumor.cityId)]?.level) || 0;
  return spyLevel >= 1 ? '12 linh thạch, 0 ngày (có truyền âm phù)' : '25 linh thạch, 1 ngày';
}

export function verifyIntelRumor(state, rumorId, { awardGuildXpFn = null } = {}) {
  const rumor = state.worldSim?.rumors?.find((item) => Number(item.id) === Number(rumorId));
  if (!rumor) throw new SimError('intel.not_found', 'Không tìm thấy quẻ thiên cơ này.');
  if (rumor.verified) throw new SimError('intel.already_verified', 'Quẻ này đã được thôi diễn rồi.');
  const spyLevel = Number(state.worldSim?.spies?.[rumor.cityId]?.level ?? state.worldSim?.spies?.[String(rumor.cityId)]?.level) || 0;
  const hasSpy = spyLevel >= 1;
  const formRank = Number(state.guilds?.memberships?.formation_guild?.rank) || 0;
  const isDiviner = ['formation', 'talisman'].includes(state.cultivation?.daoPath) || formRank >= 2;
  const cost = hasSpy ? (isDiviner ? 8 : 12) : (isDiviner ? 16 : 25);
  chargeLiquid(state, cost, 'INTEL.VERIFY', `Thôi diễn thiên cơ tại ${findCity(rumor.cityId)?.nameVi ?? ''}`, 'society');
  rumor.verified = true;
  if (!state.cityMarketShocks || typeof state.cityMarketShocks !== 'object') state.cityMarketShocks = {};

  if (rumor.isTrue !== false) {
    if (rumor.kind === 'price') {
      state.cityMarketShocks[rumor.cityId] = {
        factorPermilleDelta: rumor.actualDeltaPermille ?? rumor.claimDeltaPermille ?? 160,
        reasonVi: rumor.titleVi,
        expiresDay: rumor.expiresDay ?? (state.clock?.dayIndex ?? 0) + 8
      };
    }
    if (state.player) state.player.fame = (Number(state.player.fame) || 0) + 6;
    awardGuildXpFn?.(state, 'formation_guild', 10);
    if (!String(rumor.titleVi || '').startsWith('[Đã Xác Thực] ')) {
      rumor.titleVi = `[Đã Xác Thực] ${rumor.titleVi || 'Thiên cơ'}`;
    }
  } else {
    delete state.cityMarketShocks[rumor.cityId];
    delete state.cityMarketShocks[String(rumor.cityId)];
    if (state.player) state.player.fame = (Number(state.player.fame) || 0) + 10;
    if (state.cultivation && typeof state.cultivation === 'object' && isDiviner) {
      state.cultivation.daoInsights = Math.min(99, (Number(state.cultivation.daoInsights) || 0) + 1);
    }
    awardGuildXpFn?.(state, 'formation_guild', 15);
    if (!String(rumor.titleVi || '').startsWith('[Tin Giả] ')) {
      rumor.titleVi = `[Tin Giả] ${rumor.titleVi || 'Thiên cơ'}`;
    }
    rumor.impactHint = 'Huyễn tin dụ tu sĩ sập bẫy; đã vạch trần (+10 Danh vọng).';
  }

  return {
    message: rumor.isTrue === false
      ? `Thôi diễn vạch trần huyễn tin tại ${findCity(rumor.cityId)?.nameVi ?? ''}! (+10 Danh vọng${isDiviner ? ', +1 Ngộ Đạo' : ''}).`
      : `Thôi diễn xác thực thiên cơ tại ${findCity(rumor.cityId)?.nameVi ?? ''} là thật! Đã mở sóng giá (+6 Danh vọng).`,
    verified: true,
    isTrue: rumor.isTrue !== false,
    rumor,
    daysAdvanced: hasSpy ? 0 : 1
  };
}
