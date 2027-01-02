import { formatInt } from '@kzxl/zerojs/text';
import { formatDateShort } from '../core/clock.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { SimError, ensureCultivationState, ensureWorldSimState, getEffectiveLifespan, syncSubStage } from '../core/state.js';
import { CITIES, CULTIVATION_TIERS, findCity } from '../core/world-data.js';
import { DAYS_PER_YEAR, EXP_CAP, accrueCultivationExp, baseExpPerDayForTier } from '../core/time-balance.js';
import { HEIR_GRADUATION_AGE, graduateHeirToWorldNpc } from './world-sim/npc-population.js';
import { HERO_NPCS, findHero, getNpcPersona } from './character-data.js';
import { heirPortrait, playerPortrait, portraitForHero } from './local-npcs.js';
import { ITEMS, findItem } from './economy-data.js';
import { VEIN_FEED_UNIT, VEIN_FLAG_FEE, VEIN_FLAG_UPKEEP, VEIN_FOUND_FEE, readSpiritVein } from './spirit-vein.js';
import { getCityItemPrice } from './economy.js';
import { pickNpcBuyerForPlayerStall } from './social-dynamics.js';
import { computeHeavenlyBoardBonuses } from './heavenly-board.js';
import { adjustAffinity } from './npc-interactions/shared.js';
import {
  COMPANION_GRACE_YEARS,
  MAX_COMPANIONS,
  activeBonds,
  ensureCompanionState,
  makeBond,
  syncPrimary,
  tickCompanionLifespans,
} from './companion/core.js';
import { buildCompanionSanctuaryDto } from './companion/sanctuary.js';

const STALL_OPEN_FEE = 300;
const STALL_DAILY_RENT = 5;
const MARRY_FEE = 200;
const MARRY_MIN_AFFINITY = 60;
const ADOPT_HEIR_FEE = 300;
const TRAIN_HEIR_FEE = 40;
const MAX_HEIRS = 3;
/** Affinity lost by each existing companion when a new one is bonded (proud companions take it harder). */
const BOND_JEALOUSY = 10;
const BOND_JEALOUSY_PROUD = 20;

/** Bond fee doubles for every companion already bonded (200 → 400 → 800). */
function marryFeeFor(existingBonds) {
  return MARRY_FEE * (2 ** Math.max(0, Math.trunc(existingBonds) || 0));
}

function jealousyOf(npcId) {
  return getNpcPersona(npcId).code === 'proud' ? BOND_JEALOUSY_PROUD : BOND_JEALOUSY;
}

/** Family passive cultivation: share of base tier pace per legacy point (spouse 3, heir 1 each). */
const LINEAGE_PACE_PER_POINT = 0.05;
/** Teaching an heir for a day lets the master reflect on ~10 days of own cultivation. */
const TRAIN_HEIR_SELF_DAYS = 10;
/** Dividend catch-up cap (months) so pathological clock jumps stay bounded. */
const MAX_DIVIDEND_MONTHS = 120;

/** Integer EXP gain from `days` of base tier pace, with lifespan pressure, clamped to EXP_CAP. */
function grantPacedExp(state, days, scale) {
  const c = ensureCultivationState(state);
  const pressure = getEffectiveLifespan(state).pressure;
  const raw = baseExpPerDayForTier(c.realmTier) * days * scale * (pressure?.expMult ?? 1);
  const gained = accrueCultivationExp(c, raw, EXP_CAP);
  syncSubStage(state, CULTIVATION_TIERS);
  return gained;
}

function monthOrdinal(year, month) {
  return Math.trunc(Number(year) || 0) * 12 + (Math.trunc(Number(month) || 1) - 1);
}

function parseMonthKey(key) {
  const m = /^(-?\d+)-(\d+)$/.exec(String(key ?? ''));
  return m ? monthOrdinal(Number(m[1]), Number(m[2])) : null;
}

const HEIR_NAMES =['Lâm Hiên', 'Thanh Dao', 'Vân Kỳ', 'Mộc Nhiên', 'Huyền Phong', 'Tử Điệp'];

function ensureStall(state, cityId) {
  const sim = ensureWorldSimState(state);
  if (!sim.playerStalls[cityId]) {
    sim.playerStalls[cityId] = { open: false, listings: {} };
  }
  return sim.playerStalls[cityId];
}

function getCityBag(state, cityId) {
  if (!state.bag[cityId]) state.bag[cityId] = {};
  return state.bag[cityId];
}

function fmtLinhThach(n) {
  return `${formatInt(Math.round(Number(n) || 0))} linh thạch`;
}

function parseQty(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 1 ? Math.min(999, n) : 1;
}

export function renderPlayerStallScreen(state) {
  const sim = ensureWorldSimState(state);
  const cityId = state.player.currentCityId;
  const city = findCity(cityId) ?? CITIES[0];
  const stall = ensureStall(state, cityId);
  const bag = getCityBag(state, cityId);

  const openStallCount = Object.values(sim.playerStalls).filter((s) => s?.open).length;
  const listedEntries = Object.entries(stall.listings)
    .map(([id, info]) => ({ item: findItem(Number(id)), qty: info.qty, price: info.price }))
    .filter((x) => x.item && x.qty > 0);
  const listedUnits = listedEntries.reduce((sum, x) => sum + x.qty, 0);

  const listedRows = listedEntries.map(({ item, qty, price }) => ({
    cells: [
      item.nameVi,
      `${qty} món`,
      fmtLinhThach(price),
      `${fmtLinhThach(qty * price)}`
    ],
    commands: [
      { id: `delist:${item.id}`, label: 'Thu hồi', kind: 'Danger', requiresQuantity: false, hasPreview: false, cost: null }
    ],
    title: item.nameVi,
    details: [
      { label: 'Số lượng bày', value: `${qty}` },
      { label: 'Giá niêm yết', value: `${fmtLinhThach(price)} /món` },
      { label: 'Ghi chú', value: 'Mỗi ngày trôi qua bán được 1 món.' }
    ],
    iconHint: item.code,
    rarityHint: item.rarity || 'common',
    isMuted: false
  }));

  const bagRows = Object.entries(bag)
    .filter(([, q]) => q > 0)
    .map(([id, q]) => {
      const item = findItem(Number(id));
      if (!item) return null;
      const pricing = getCityItemPrice(state, cityId, item);
      const listPrice = Math.round(pricing.sellPrice * 1.12);
      return {
        cells: [item.nameVi, `${q} món`, fmtLinhThach(listPrice), item.category],
        commands: stall.open
          ? [{ id: `list:${item.id}`, label: 'Bày bán', kind: 'Primary', requiresQuantity: true, hasPreview: true, cost: null }]
          : [],
        title: item.nameVi,
        details: [
          { label: 'Tồn túi', value: `${q}` },
          { label: 'Giá niêm yết đề xuất', value: `${fmtLinhThach(listPrice)} (+12% trên giá thu mua)` },
          { label: 'Công dụng', value: item.descVi || 'Kỳ vật giao thương' }
        ],
        iconHint: item.code,
        rarityHint: item.rarity || 'common',
        isMuted: !stall.open
      };
    })
    .filter(Boolean);

  return {
    screenId: 'market.player_stall',
    title: `Sạp Của Ta · ${city.nameVi}`,
    statusLine: stall.open
      ? `Đang mở bán tại ${city.nameVi} · ${listedUnits} món trên quầy.`
      : `Chưa có chỗ bày sạp ở ${city.nameVi} · Cần ${fmtLinhThach(STALL_OPEN_FEE)}.`,
    recommendation: stall.open
      ? `Đồ bày trên sạp bán được cao hơn 12% so với giá phường thị thu vào (phí chỗ ngồi ${STALL_DAILY_RENT} linh thạch/ngày).`
      : `Tán tu nào cũng có thể xin một chỗ bày sạp ở phường thị ${city.nameVi}.`,
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: [
      { label: 'Trạng thái', value: stall.open ? 'Đang mở' : 'Chưa mở', hint: city.nameVi, tone: stall.open ? 'Positive' : 'Warning' },
      { label: 'Món bày bán', value: `${listedUnits}`, hint: `${listedEntries.length} mặt hàng`, tone: 'Neutral' },
      { label: 'Tổng sạp toàn cõi', value: `${openStallCount}`, hint: `${CITIES.length} thành khả dụng`, tone: 'Neutral' },
      { label: 'Linh thạch túi', value: fmtLinhThach(state.ledger.liquid), hint: 'Sẵn sàng giao dịch', tone: 'Positive' }
    ],
    alerts: [],
    commands: stall.open
      ? []
      : [{ id: 'open_stall', label: 'Xin chỗ bày sạp', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: fmtLinhThach(STALL_OPEN_FEE) }],
    sections: [
      {
        heading: 'Sạp của ta',
        columns: ['Vật phẩm', 'Số lượng', 'Giá bán', 'Tổng trị giá'],
        rows: listedRows,
        viewMode: 'DefaultTable'
      },
      {
        heading: 'Đồ trong túi có thể bày',
        columns: ['Vật phẩm', 'Đang giữ', 'Giá bán dự kiến', 'Phân loại'],
        rows: bagRows,
        viewMode: 'DefaultTable'
      }
    ]
  };
}

/** The vein itself first, then the city the player stands in, then the cities that already have a flag. */
export function renderSpiritVeinSection(state) {
  const vein = readSpiritVein(state);
  const here = findCity(state.player.currentCityId) ?? CITIES[0];
  const columns = ['Linh mạch', 'Phẩm giai', 'Mỗi tháng', 'Động phủ'];
  if (!vein.founded) {
    return {
      heading: 'Linh mạch',
      columns,
      rows: [{
        cells: ['Linh mạch chưa khai', 'Linh thạch hóa linh tuyền, mỗi tháng sinh thêm linh thạch và nuôi động phủ'],
        commands: [{ id: 'found_bank', label: 'Khai linh mạch', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: fmtLinhThach(VEIN_FOUND_FEE) }],
        title: 'Linh mạch chưa khai',
        key: 'vein',
        details: [{ label: 'Lợi ích', value: 'Đầu mỗi tháng kết ra linh thạch, và động phủ tụ linh nhanh hơn từ 10% đến 40% tùy phẩm giai.' }],
        rarityHint: 'epic',
        isMuted: (state.ledger?.liquid ?? 0) < VEIN_FOUND_FEE
      }],
      viewMode: 'DefaultTable'
    };
  }
  const flagRow = (city, isPlanted) => ({
    cells: [`Trận kỳ ${city.nameVi}`, isPlanted ? 'Đang dẫn linh khí' : 'Chưa cắm', '+0,4% mỗi tháng'],
    commands: isPlanted ? [] : [{ id: `branch:${city.id}`, label: 'Cắm trận kỳ', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: fmtLinhThach(VEIN_FLAG_FEE) }],
    title: `Trận kỳ ${city.nameVi}`,
    key: `flag:${city.id}`,
    details: [{ label: 'Hao tổn', value: `${VEIN_FLAG_UPKEEP} linh thạch mỗi tháng. Tối đa 10 trận kỳ có tác dụng.` }],
    focusCityId: city.id,
    isMore: isPlanted,
    isMuted: false
  });
  return {
    heading: 'Linh mạch',
    columns,
    rows: [
      {
        cells: [
          'Linh mạch',
          `${vein.gradeNameVi} · đã bồi ${fmtLinhThach(vein.capital)}`,
          `+${fmtLinhThach(vein.monthlyYield)}`,
          `Tụ linh +${vein.abodeBonusPct}%`
        ],
        commands: [{ id: 'invest', label: 'Bồi linh mạch', kind: 'Primary', requiresQuantity: true, hasPreview: true, cost: `${fmtLinhThach(VEIN_FEED_UNIT)} mỗi lượt` }],
        title: `Linh mạch ${vein.gradeNameVi}`,
        key: 'vein',
        details: [
          { label: 'Sinh linh thạch', value: `${vein.ratePct.toFixed(1).replace('.', ',')}% mỗi đầu tháng` },
          { label: 'Trận kỳ', value: `${vein.flagCityIds.length} thành` },
          ...(vein.nextGrade ? [{ label: `Lên ${vein.nextGrade.nameVi}`, value: `Bồi thêm ${fmtLinhThach(vein.nextGrade.minCapital - vein.capital)}` }] : [])
        ],
        rarityHint: 'legendary',
        isMuted: false
      },
      ...(vein.flagCityIds.includes(here.id) ? [] : [flagRow(here, false)]),
      ...vein.flagCityIds.map((id) => findCity(id)).filter(Boolean).map((city) => flagRow(city, true))
    ],
    moreLabel: 'Trận kỳ đã cắm',
    viewMode: 'DefaultTable'
  };
}

export function renderPlayerBankScreen(state) {
  const vein = readSpiritVein(state);
  const rows = CITIES.map((city) => {
    const isPlanted = vein.flagCityIds.includes(city.id);
    return {
      cells: [city.nameVi, city.regionVi, isPlanted ? 'Đã cắm trận kỳ' : 'Chưa cắm', isPlanted ? '+0,4% mỗi tháng' : fmtLinhThach(VEIN_FLAG_FEE)],
      commands: vein.founded && !isPlanted
        ? [{ id: `branch:${city.id}`, label: 'Cắm trận kỳ', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: fmtLinhThach(VEIN_FLAG_FEE) }]
        : [],
      title: city.nameVi,
      details: [],
      iconHint: null,
      rarityHint: isPlanted ? 'rare' : 'common',
      isMuted: isPlanted
    };
  });
  return {
    screenId: 'market.player_bank',
    title: 'Linh Mạch',
    statusLine: vein.founded
      ? `Linh mạch ${vein.gradeNameVi} · đã bồi ${fmtLinhThach(vein.capital)} · ${vein.flagCityIds.length} trận kỳ.`
      : `Chưa khai linh mạch · Cần ${fmtLinhThach(VEIN_FOUND_FEE)}.`,
    recommendation: '',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: [
      { label: 'Linh mạch', value: vein.founded ? vein.gradeNameVi : 'Chưa khai', hint: vein.founded ? `Đã bồi ${fmtLinhThach(vein.capital)}` : '', tone: vein.founded ? 'Positive' : 'Neutral' },
      { label: 'Mỗi tháng', value: `+${fmtLinhThach(vein.monthlyYield)}`, hint: `${vein.flagCityIds.length} trận kỳ`, tone: 'Neutral' }
    ],
    alerts: [],
    commands: vein.founded
      ? [{ id: 'invest', label: 'Bồi linh mạch', kind: 'Primary', requiresQuantity: true, hasPreview: true, cost: fmtLinhThach(VEIN_FEED_UNIT) }]
      : [{ id: 'found_bank', label: 'Khai linh mạch', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: fmtLinhThach(VEIN_FOUND_FEE) }],
    sections: [{ heading: 'Trận kỳ khắp thiên hạ', columns: ['Thành', 'Vùng đất', 'Trận kỳ', 'Phí / Hiệu quả'], rows, viewMode: 'DefaultTable' }]
  };
}

export function renderLineageScreen(state) {
  const sim = ensureWorldSimState(state);
  const lineage = sim.lineage;
  const heirs = Array.isArray(lineage.heirs) ? lineage.heirs : [];

  const bonds = activeBonds(state);
  const bondIds = new Set(bonds.map((b) => Number(b.npcId)));
  const primaryBondId = bonds.find((b) => b.role === 'primary')?.npcId ?? null;
  const nextFee = marryFeeFor(bonds.length);
  const bondNames = bonds.map((b) => findHero(b.npcId)?.nameVi || b.nameVi).filter(Boolean);
  const spouseText = bondNames.length > 0
    ? `Đạo lữ: ${bondNames.join(', ')}`
    : 'Chưa có đạo lữ';

  const life = getEffectiveLifespan(state);
  const heirRows = heirs.map((h) => {
    const canInherit = life.remainingYears <= 30 || ((h.realmExp || 0) >= 40 && life.ageYears >= 50);
    const cmds = [
      { id: `train_heir:${h.id}`, label: 'Chỉ dạy', kind: 'Primary', isMain: true, requiresQuantity: false, hasPreview: true, cost: fmtLinhThach(TRAIN_HEIR_FEE) }
    ];
    if (canInherit) {
      cmds.push({ id: `succession:inherit:${h.id}`, label: 'Truyền Thừa', kind: 'Danger', group: 'Nhường ngôi: giữ động phủ, hành trang và 75% gia sản', requiresQuantity: false, hasPreview: true, cost: 'Thế hệ +1' });
    }
    return {
      cells: [h.nameVi, `${h.age} tuổi`, `Tư chất ${h.talent}`, `Tu Vi ${h.realmExp}`],
      commands: cmds,
      key: `heir:${h.id}`,
      portrait: heirPortrait(h),
      title: h.nameVi,
      subtitle: `${h.age} tuổi · Tư chất ${h.talent}/100 · Tu Vi ${h.realmExp}`,
      text: 'Mỗi lần chỉ dạy mất 1 ngày, cả hai cùng +12 Tu Vi.',
      details: [
        { label: 'Tư chất linh căn', value: `${h.talent}/100` },
        { label: 'Tu Vi truyền thừa', value: `${h.realmExp}` },
        { label: 'Truyền thừa', value: 'Giữ 100% Động phủ & hành trang, 75% gia sản, +1 bậc linh căn khi còn ≤30 năm thọ (hoặc ≥50 tuổi & đệ tử ≥40 Tu Vi).' }
      ],
      iconHint: null,
      rarityHint: h.talent >= 80 ? 'epic' : h.talent >= 65 ? 'rare' : 'uncommon',
      isMuted: false
    };
  });

  // The tree shows at most four people below the player: heirs first, then disciples.
  const below = [
    ...heirs.map((h) => ({ role: 'Truyền nhân', name: h.nameVi, note: `${h.age} tuổi`, portrait: heirPortrait(h) })),
    ...(state.social?.retainers ?? []).map((r) => ({ role: 'Môn đồ', name: findHero(r.npcId)?.nameVi ?? r.nameVi, note: r.titleVi, portrait: portraitForHero(findHero(r.npcId)) }))
  ];
  const spouse = lineage.spouseNpcId ? findHero(lineage.spouseNpcId) : null;
  const familyTree = {
    self: {
      role: 'Ta',
      name: state.player?.name || 'Ngươi',
      note: life.generation > 1 ? `Đời thứ ${life.generation} · ${life.ageYears} tuổi` : `${life.ageYears} tuổi`,
      portrait: playerPortrait(state.player?.gender)
    },
    spouse: spouse ? { role: 'Đạo lữ', name: spouse.nameVi, note: spouse.aliasVi, portrait: portraitForHero(spouse) } : null,
    below: below.length > 4 ? below.slice(0, 3) : below,
    hiddenCount: below.length > 4 ? below.length - 3 : 0,
    emptyText: 'Nhà còn vắng bóng người. Kết duyên với một tri kỷ hoặc thu nhận truyền nhân, gia phả sẽ nảy nhánh từ đây.'
  };

  let candidatesShown = 0;
  const hasRoom = bonds.length < MAX_COMPANIONS;
  const byAffinity = [...HERO_NPCS].sort((a, b) =>
    Number(b.id === primaryBondId) - Number(a.id === primaryBondId)
    || Number(bondIds.has(b.id)) - Number(bondIds.has(a.id))
    || (state.social?.affinity?.[b.id] ?? 0) - (state.social?.affinity?.[a.id] ?? 0));
  const candidateRows = byAffinity.map((hero) => {
    const aff = state.social?.affinity?.[hero.id] ?? 0;
    const isSpouse = bondIds.has(hero.id);
    const isPrimary = hero.id === primaryBondId;
    const canMarry = !isSpouse && hasRoom && aff >= MARRY_MIN_AFFINITY;
    // Show companions, everyone who can bond, and the three closest friends; the rest stay behind "Xem thêm".
    const isShown = isSpouse || canMarry || (hasRoom && aff > 0 && candidatesShown < 3);
    if (isShown) candidatesShown += 1;
    return {
      cells: [
        hero.nameVi,
        hero.realmNameVi || hero.titleVi,
        `Hảo cảm ${aff}/100`,
        isSpouse ? (isPrimary ? 'Đạo lữ' : 'Đạo lữ thứ') : aff >= MARRY_MIN_AFFINITY ? (hasRoom ? 'Có thể kết duyên' : `Đã đủ ${MAX_COMPANIONS} đạo lữ`) : `Cần ${MARRY_MIN_AFFINITY}`
      ],
      commands: canMarry
        ? [{ id: `marry:${hero.id}`, label: 'Kết duyên đạo lữ', kind: 'Primary', isMain: true, requiresQuantity: false, hasPreview: true, cost: fmtLinhThach(nextFee) }]
        : [],
      key: `match:${hero.id}`,
      portrait: portraitForHero(hero),
      title: hero.nameVi,
      subtitle: hero.aliasVi,
      flag: isSpouse ? { text: isPrimary ? 'Đạo lữ' : 'Đạo lữ thứ', tone: 'good' } : null,
      text: isSpouse ? (isPrimary ? 'Song tu: +3 Tu Vi mỗi ngày.' : 'Song tu: +1 Tu Vi mỗi ngày.') : '',
      progress: isSpouse ? null : { value: Math.min(aff, MARRY_MIN_AFFINITY), max: MARRY_MIN_AFFINITY, label: canMarry ? 'Đủ giao tình' : 'Giao tình' },
      isMore: !isShown,
      details: [
        { label: 'Hảo cảm hiện tại', value: `${aff}/100` },
        { label: 'Lễ vật kết duyên', value: fmtLinhThach(nextFee) },
        { label: 'Lợi ích', value: `Tăng truyền thừa Tu Vi thụ động mỗi ngày khi song tu; thọ nguyên đạo lữ thêm ${COMPANION_GRACE_YEARS} năm.` }
      ],
      iconHint: hero.code,
      rarityHint: isSpouse ? 'legendary' : canMarry ? 'rare' : 'common',
      isMuted: false
    };
  });

  return {
    screenId: 'lineage.family',
    title: 'Gia Tộc & Đạo Lữ',
    familyTree,
    companionSanctuary: buildCompanionSanctuaryDto(state),
    detailMode: 'none',
    statusLine: `${spouseText} · ${heirs.length}/${MAX_HEIRS} truyền nhân · ${life.ageYears}/${life.maxYears} tuổi${life.generation > 1 ? ` · Đời thứ ${life.generation}` : ''}${lineage.legacyBonus > 0 ? ` · Khí vận +${Math.round(lineage.legacyBonus * LINEAGE_PACE_PER_POINT * 100)}% tốc độ tu` : ''}`,
    recommendation: '',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: [],
    alerts: life.remainingYears <= 15
      ? [{ level: 'Warning', message: `Thọ nguyên chỉ còn ${life.remainingYears} năm, nên sớm chọn truyền nhân.` }]
      : [],
    commands: heirs.length < MAX_HEIRS
      ? [{ id: 'adopt_heir', label: 'Thu nhận truyền nhân', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: fmtLinhThach(ADOPT_HEIR_FEE) }]
      : [],
    sections: [
      {
        heading: 'Truyền nhân & Đệ tử kế thừa',
        columns: ['Danh tính', 'Độ tuổi', 'Tư chất', 'Tu Vi'],
        rows: heirRows,
        emptyText: 'Chưa có ai. Thu nhận truyền nhân để mỗi ngày +1 Tu Vi và có người nối nghiệp.',
        viewMode: 'DefaultTable'
      },
      {
        heading: bonds.length > 0 ? `Đạo lữ (${bonds.length}/${MAX_COMPANIONS})` : 'Kết duyên đạo lữ',
        columns: ['Danh sĩ', 'Cảnh giới', 'Hảo cảm', 'Trạng thái'],
        rows: candidateRows,
        emptyText: `Chưa quen ai. Đạt giao tình ${MARRY_MIN_AFFINITY} với một danh sĩ ở mục Anh Hùng để kết duyên.`,
        moreLabel: 'Danh sĩ khác',
        viewMode: 'DefaultTable'
      }
    ]
  };
}

export function previewExpansionCommand(state, screenId, commandId, quantity = 1) {
  const qty = parseQty(quantity);
  if (screenId === 'market.player_stall') {
    if (commandId === 'open_stall') return `Chi ${fmtLinhThach(STALL_OPEN_FEE)} xin một chỗ bày sạp ở phường thị này.`;
    if (commandId.startsWith('list:')) {
      const item = findItem(Number(commandId.slice(5)));
      if (!item) return 'Vật phẩm không tồn tại.';
      const pricing = getCityItemPrice(state, state.player.currentCityId, item);
      const unit = Math.round(pricing.sellPrice * 1.12);
      return `Bày ${qty} ${item.nameVi} với giá ${fmtLinhThach(unit)}/món (dự kiến thu ${fmtLinhThach(qty * unit)}).`;
    }
  }
  if (screenId === 'market.player_bank') {
    if (commandId === 'found_bank') return `Chi ${fmtLinhThach(VEIN_FOUND_FEE)} khai một linh mạch.`;
    if (commandId === 'invest') return `Bồi ${fmtLinhThach(qty * VEIN_FEED_UNIT)} vào linh mạch. Linh thạch đã bồi không lấy lại được.`;
    if (commandId.startsWith('branch:')) return `Chi ${fmtLinhThach(VEIN_FLAG_FEE)} cắm trận kỳ: linh mạch sinh thêm 0,4% mỗi tháng, hao ${VEIN_FLAG_UPKEEP} linh thạch.`;
  }
  if (screenId === 'lineage.family') {
    if (commandId.startsWith('marry:')) {
      const bonds = activeBonds(state);
      const fee = fmtLinhThach(marryFeeFor(bonds.length));
      if (bonds.length === 0) return `Chi ${fee} kết duyên đạo lữ (+${Math.round(3 * LINEAGE_PACE_PER_POINT * 100)}% tốc độ tu, thọ nguyên đạo lữ +${COMPANION_GRACE_YEARS} năm).`;
      const names = bonds.map((b) => findHero(b.npcId)?.nameVi || b.nameVi).join(', ');
      return `Chi ${fee} kết duyên đạo lữ thứ ${bonds.length + 1}/${MAX_COMPANIONS} (+${Math.round(LINEAGE_PACE_PER_POINT * 100)}% tốc độ tu). ${names} sẽ ghen: hảo cảm -${BOND_JEALOUSY} (kẻ kiêu ngạo -${BOND_JEALOUSY_PROUD}).`;
    }
    if (commandId === 'adopt_heir') return `Chi ${fmtLinhThach(ADOPT_HEIR_FEE)} thu nhận truyền nhân (+${Math.round(LINEAGE_PACE_PER_POINT * 100)}% tốc độ tu).`;
    if (commandId.startsWith('train_heir:')) return `Chi ${fmtLinhThach(TRAIN_HEIR_FEE)} & 1 ngày chỉ dạy (+12 Tu Vi cho cả hai).`;
  }
  return '';
}

export function executeExpansionCommand(state, screenId, commandId, quantity = 1) {
  const sim = ensureWorldSimState(state);
  const qty = parseQty(quantity);
  const cityId = state.player.currentCityId;
  const city = findCity(cityId) ?? CITIES[0];

  if (screenId === 'market.player_stall') {
    const stall = ensureStall(state, cityId);
    if (commandId === 'open_stall') {
      if (stall.open) throw new SimError('stall.open', 'Đã có chỗ bày sạp ở thành này.');
      chargeLiquid(state, STALL_OPEN_FEE, 'STALL.OPEN', `Xin chỗ bày sạp ở ${city.nameVi}`, 'economy');
      stall.open = true;
      return { message: `Đã có chỗ bày sạp ở phường thị ${city.nameVi}.`, daysAdvanced: 0 };
    }
    if (commandId.startsWith('list:')) {
      if (!stall.open) throw new SimError('stall.closed', 'Hãy xin chỗ bày sạp trước.');
      const itemId = Number(commandId.slice(5));
      const item = findItem(itemId);
      if (!item) throw new SimError('item.not_found', 'Không tìm thấy vật phẩm.');
      const bag = getCityBag(state, cityId);
      const held = bag[itemId] ?? 0;
      if (held < qty) throw new SimError('bag.short', `Chỉ còn ${held} ${item.nameVi} trong túi.`);
      const pricing = getCityItemPrice(state, cityId, item);
      const listPrice = Math.round(pricing.sellPrice * 1.12);
      bag[itemId] = held - qty;
      if (bag[itemId] <= 0) delete bag[itemId];
      const prev = stall.listings[itemId] ?? { qty: 0, price: listPrice };
      stall.listings[itemId] = { qty: prev.qty + qty, price: listPrice };
      return { message: `Đã bày bán ${qty} ${item.nameVi} (${fmtLinhThach(listPrice)}/món).`, daysAdvanced: 0 };
    }
    if (commandId.startsWith('delist:')) {
      const itemId = Number(commandId.slice(7));
      const entry = stall.listings[itemId];
      if (!entry || entry.qty <= 0) throw new SimError('stall.empty', 'Món hàng này không còn trên sạp.');
      const bag = getCityBag(state, cityId);
      bag[itemId] = (bag[itemId] ?? 0) + entry.qty;
      delete stall.listings[itemId];
      return { message: `Đã thu hồi ${entry.qty} ${findItem(itemId)?.nameVi || 'vật phẩm'} về túi.`, daysAdvanced: 0 };
    }
  }

  if (screenId === 'market.player_bank') {
    const bank = sim.playerBank;
    if (commandId === 'found_bank') {
      if (bank.founded) throw new SimError('bank.exists', 'Linh mạch đã khai rồi.');
      chargeLiquid(state, VEIN_FOUND_FEE, 'BANK.FOUND', 'Khai linh mạch', 'economy');
      bank.founded = true;
      bank.capital = 1000;
      bank.branches = [cityId];
      bank.lastDividendMonthKey = `${state.clock.year}-${state.clock.month}`;
      return { message: `Đã khai linh mạch dưới ${city.nameVi}, đầu mỗi tháng sẽ kết ra linh thạch.`, daysAdvanced: 0 };
    }
    if (commandId === 'invest') {
      if (!bank.founded) throw new SimError('bank.none', 'Hãy khai linh mạch trước.');
      if ((state.bank?.debt ?? 0) > (state.bank?.creditLimit ?? 1500)) {
        throw new SimError('bank.delinquent', 'Nợ quá hạn mức Vạn Bảo Lâu, hãy trả bớt trước khi bồi linh mạch.');
      }
      const amount = qty * VEIN_FEED_UNIT;
      chargeLiquid(state, amount, 'BANK.INVEST', 'Bồi linh mạch', 'economy');
      bank.capital += amount;
      return { message: `Đã bồi ${fmtLinhThach(amount)}. Linh mạch nay ${readSpiritVein(state).gradeNameVi}, tổng ${fmtLinhThach(bank.capital)}.`, daysAdvanced: 0 };
    }
    if (commandId.startsWith('branch:')) {
      if (!bank.founded) throw new SimError('bank.none', 'Hãy khai linh mạch trước.');
      const targetId = Number(commandId.slice(7));
      const target = findCity(targetId);
      if (!target) throw new SimError('city.not_found', 'Không tìm thấy thành trì.');
      if (bank.branches.includes(targetId)) throw new SimError('bank.branch_exists', 'Thành này đã cắm trận kỳ.');
      chargeLiquid(state, VEIN_FLAG_FEE, 'BANK.BRANCH', `Cắm trận kỳ ở ${target.nameVi}`, 'economy');
      bank.branches.push(targetId);
      return { message: `Đã cắm trận kỳ ở ${target.nameVi}.`, daysAdvanced: 0 };
    }
  }

  if (screenId === 'lineage.family') {
    const lineage = sim.lineage;
    if (commandId.startsWith('marry:')) {
      const companions = ensureCompanionState(state);
      const npcId = Number(commandId.slice(6));
      const hero = findHero(npcId);
      if (!hero) throw new SimError('npc.not_found', 'Không tìm thấy danh sĩ.');
      const bonds = activeBonds(state);
      if (bonds.some((b) => Number(b.npcId) === hero.id)) throw new SimError('lineage.married', `Đạo hữu đã kết duyên cùng ${hero.nameVi}.`);
      if (bonds.length >= MAX_COMPANIONS) throw new SimError('lineage.married', `Đạo hữu đã có đủ ${MAX_COMPANIONS} đạo lữ.`);
      const aff = state.social?.affinity?.[npcId] ?? 0;
      if (aff < MARRY_MIN_AFFINITY) {
        throw new SimError('lineage.affinity', `Cần hảo cảm ${MARRY_MIN_AFFINITY} với ${hero.nameVi} (hiện có ${aff}).`);
      }
      const fee = marryFeeFor(bonds.length);
      chargeLiquid(state, fee, 'LINEAGE.MARRY', `Lễ kết duyên đạo lữ cùng ${hero.nameVi}`, 'character');
      const jealous = [];
      for (const b of bonds) {
        const loss = jealousyOf(b.npcId);
        adjustAffinity(state, b.npcId, -loss);
        jealous.push(`${findHero(b.npcId)?.nameVi || b.nameVi} -${loss}`);
      }
      const isPrimary = bonds.length === 0;
      companions.bonds.push(makeBond({
        npcId: hero.id,
        nameVi: hero.nameVi,
        role: isPrimary ? 'primary' : 'secondary',
        bondedDay: state.clock.dayIndex,
      }));
      syncPrimary(state);
      const fameGain = isPrimary ? 60 : 20;
      state.player.fame += fameGain;
      const jealousNote = jealous.length ? ` Đạo lữ cũ ghen tuông: hảo cảm ${jealous.join(', ')}.` : '';
      return {
        message: isPrimary
          ? `Chúc mừng! Bạn đã kết duyên đạo lữ cùng ${hero.nameVi} (+${fameGain} Danh vọng, song tu trợ Tu Vi mỗi ngày).`
          : `Đã kết duyên đạo lữ thứ ${bonds.length + 1} cùng ${hero.nameVi} (+${fameGain} Danh vọng).${jealousNote}`,
        daysAdvanced: 0
      };
    }
    if (commandId === 'adopt_heir') {
      if (lineage.heirs.length >= MAX_HEIRS) throw new SimError('lineage.full', `Tối đa ${MAX_HEIRS} truyền nhân.`);
      chargeLiquid(state, ADOPT_HEIR_FEE, 'LINEAGE.ADOPT', 'Thu nhận truyền nhân gia tộc', 'character');
      const id = sim.nextHeirId++;
      const nameVi = HEIR_NAMES[(id - 1) % HEIR_NAMES.length];
      const talent = 58 + ((id * 13 + state.clock.dayIndex) % 35);
      lineage.heirs.push({ id, nameVi, talent, realmExp: 10, age: 12 });
      ensureCompanionState(state);
      syncPrimary(state);
      return { message: `Đã thu nhận truyền nhân ${nameVi} (tư chất ${talent}/100).`, daysAdvanced: 0 };
    }
    if (commandId.startsWith('train_heir:')) {
      const heirId = Number(commandId.slice(11));
      const heir = lineage.heirs.find((h) => h.id === heirId);
      if (!heir) throw new SimError('lineage.no_heir', 'Không tìm thấy truyền nhân.');
      chargeLiquid(state, TRAIN_HEIR_FEE, 'LINEAGE.TRAIN', `Chỉ dạy truyền nhân ${heir.nameVi}`, 'character');
      heir.realmExp += 25;
      const selfExp = grantPacedExp(state, TRAIN_HEIR_SELF_DAYS, 1);
      return { message: `Chỉ dạy ${heir.nameVi} 1 ngày: đệ tử +25 Tu Vi, bạn +${selfExp} Tu Vi.`, daysAdvanced: 1 };
    }
  }

  throw new SimError('expansion.unknown_command', `Lệnh không hợp lệ: ${commandId}`);
}

export function tickExpansionDays(state, days) {
  const sim = ensureWorldSimState(state);
  const d = Math.max(0, Math.floor(days));
  if (d <= 0) return;

  // Passive stall sales across open player stalls with daily rent upkeep
  for (const [cityIdStr, stall] of Object.entries(sim.playerStalls)) {
    if (!stall?.open || !stall.listings) continue;
    const cityName = findCity(Number(cityIdStr))?.nameVi ?? `#${cityIdStr}`;
    const rent = STALL_DAILY_RENT * d;
    let rentPaid = true;
    if ((state.ledger?.liquid ?? 0) >= rent) {
      chargeLiquid(state, rent, 'STALL.RENT', `Phí chỗ bày sạp ${cityName} (${d} ngày)`, 'economy');
    } else {
      rentPaid = false;
      state.chronicle.unshift({
        dayIndex: state.clock.dayIndex,
        dateShort: formatDateShort(state.clock),
        title: 'Nợ phí sạp hàng',
        narrative: `Sạp hàng tại ${cityName} thiếu ${fmtLinhThach(rent)} phí chỗ ngồi, khách ghé giảm một nửa.`,
        cityId: Number(cityIdStr),
        nameVi: cityName
      });
    }
    let salesBudget = rentPaid ? d : Math.max(0, Math.floor(d / 2));
    for (const [itemIdStr, info] of Object.entries(stall.listings)) {
      if (salesBudget <= 0) break;
      if (!info || info.qty <= 0) continue;
      const sold = Math.min(info.qty, salesBudget);
      const itemObj = findItem(Number(itemIdStr));
      const buyer = itemObj ? pickNpcBuyerForPlayerStall(state, Number(cityIdStr), itemObj) : null;
      const buyerMult = buyer ? Math.max(1, buyer.multiplier) : 1;
      const revenue = sold * Math.round((info.price || 15) * buyerMult);
      const buyerLabel = buyer ? ` cho ${buyer.npcNameVi}` : '';
      payLiquid(state, revenue, 'STALL.SALE', `Bán ${sold} ${itemObj?.nameVi || 'hàng'}${buyerLabel} tại sạp ${cityName}`, 'economy');
      info.qty -= sold;
      salesBudget -= sold;
      if (info.qty <= 0) delete stall.listings[itemIdStr];
    }
  }

  // Monthly yield of the spirit vein
  const bank = sim.playerBank;
  if (bank?.founded && bank.capital > 0) {
    const monthKey = `${state.clock.year}-${state.clock.month}`;
    if (bank.lastDividendMonthKey !== monthKey) {
      // Pay every month boundary crossed since the last dividend (a 1-year seclusion = 12 payouts),
      // not just once per tick. Legacy/missing keys keep the old single-payout behavior.
      const lastOrdinal = parseMonthKey(bank.lastDividendMonthKey);
      const nowOrdinal = monthOrdinal(state.clock.year, state.clock.month);
      const months = lastOrdinal == null ? 1 : Math.max(1, Math.min(MAX_DIVIDEND_MONTHS, nowOrdinal - lastOrdinal));
      bank.lastDividendMonthKey = monthKey;
      const { monthlyYield, flagCityIds } = readSpiritVein(state);
      const veinBoost = 1 + (computeHeavenlyBoardBonuses(state).veinYieldPct || 0) / 100;
      const finalYield = Math.round(monthlyYield * veinBoost);
      if (finalYield > 0) {
        const totalYield = finalYield * months;
        const monthsNote = months > 1 ? ` (${months} tháng)` : '';
        payLiquid(state, totalYield, 'BANK.DIVIDEND', `Linh mạch kết linh thạch tháng ${state.clock.month}${monthsNote}`, 'economy');
        bank.monthlyYield = finalYield;
        state.chronicle.unshift({
          dayIndex: state.clock.dayIndex,
          dateShort: formatDateShort(state.clock),
          title: 'Linh mạch kết linh thạch',
          narrative: `Linh mạch kết ra ${fmtLinhThach(totalYield)}${monthsNote}, ${flagCityIds.length} trận kỳ dẫn khí.`,
          cityId: state.player.currentCityId,
          nameVi: findCity(state.player.currentCityId)?.nameVi ?? CITIES[0].nameVi
        });
      }
    }
  }

  // Bonded companions age (30y grace window) and may pass away; unbonded heroes never do.
  tickCompanionLifespans(state, state.clock?.dayIndex ?? 0);

  // Lineage passive cultivation growth: primary +3, each secondary +1, each heir +1.
  const bonds = activeBonds(state);
  if (state.abode?.founded && d > 0) {
    for (const b of bonds) {
      if (b.inAbode || b.residingInAbode) {
        b.bondXp = Math.max(0, Math.trunc(Number(b.bondXp) || 0)) + d;
        adjustAffinity(state, b.npcId, d);
      }
    }
  }
  const bonusPerDay = (sim.lineage.spouseNpcId ? 3 : 0)
    + bonds.filter((b) => Number(b.npcId) !== Number(sim.lineage.spouseNpcId)).length
    + (sim.lineage.heirs?.length ?? 0);
  sim.lineage.legacyBonus = bonusPerDay;
  if (bonusPerDay > 0) {
    // Gentle: spouse ≈ +15%, each heir ≈ +5% of base tier pace; clamped to EXP_CAP + sub-stage synced.
    grantPacedExp(state, d, bonusPerDay * LINEAGE_PACE_PER_POINT);
    for (const h of sim.lineage.heirs) h.realmExp += d;
  }

  // Heirs age with the calendar; at 18 each graduates once into the living world population.
  for (const h of Array.isArray(sim.lineage.heirs) ? sim.lineage.heirs : []) {
    if (!h || typeof h !== 'object') continue;
    const carry = Math.max(0, Math.trunc(Number(h.ageDays) || 0)) + d;
    const years = Math.floor(carry / DAYS_PER_YEAR);
    h.ageDays = carry - years * DAYS_PER_YEAR;
    if (years > 0) h.age = (Math.trunc(Number(h.age)) || 0) + years;
    if ((Math.trunc(Number(h.age)) || 0) >= HEIR_GRADUATION_AGE && h.worldNpcId == null) graduateHeirToWorldNpc(state, h);
  }
}
