import { formatInt } from '@kzxl/zerojs/text';
import { formatDateShort } from '../core/clock.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { SimError, ensureWorldSimState, getEffectiveLifespan } from '../core/state.js';
import { CITIES, findCity } from '../core/world-data.js';
import { HERO_NPCS, findHero } from './character-data.js';
import { ITEMS, findItem } from './economy-data.js';
import { getCityItemPrice } from './economy.js';

const STALL_OPEN_FEE = 300;
const STALL_DAILY_RENT = 5;
const BANK_BRANCH_UPKEEP = 15;
const BANK_CAPITAL_SOFT_CAP = 50_000;
const BANK_FOUND_FEE = 1500;
const BANK_BRANCH_FEE = 600;
const BANK_INVEST_UNIT = 100;
const MARRY_FEE = 200;
const MARRY_MIN_AFFINITY = 60;
const ADOPT_HEIR_FEE = 300;
const TRAIN_HEIR_FEE = 40;
const MAX_HEIRS = 3;

const HEIR_NAMES = ['Lâm Hiên', 'Thanh Dao', 'Vân Kỳ', 'Mộc Nhiên', 'Huyền Phong', 'Tử Điệp'];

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
      `${qty} đv`,
      fmtLinhThach(price),
      `${fmtLinhThach(qty * price)}`
    ],
    commands: [
      { id: `delist:${item.id}`, label: 'Thu hồi', kind: 'Danger', requiresQuantity: false, hasPreview: false, cost: null }
    ],
    title: `${item.nameVi} (Đang bày bán)`,
    details: [
      { label: 'Số lượng bày', value: `${qty}` },
      { label: 'Giá niêm yết', value: `${fmtLinhThach(price)} / đv` },
      { label: 'Ghi chú', value: 'Bán tự động 1-2 món mỗi ngày khi qua ngày.' }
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
        cells: [item.nameVi, `${q} đv`, fmtLinhThach(listPrice), item.category],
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
    title: `Sạp Hàng Tư Gia · ${city.nameVi}`,
    statusLine: stall.open
      ? `Đang mở bán tại ${city.nameVi} · ${listedUnits} món trên quầy.`
      : `Chưa khai trương sạp tại ${city.nameVi} · Cần ${fmtLinhThach(STALL_OPEN_FEE)} tiền thuê mặt bằng.`,
    recommendation: stall.open
      ? `Bày đặc sản mua rẻ từ vùng khác để tự động bán lãi +12% trên giá thu mua (thuê mặt bằng ${STALL_DAILY_RENT} linh thạch/ngày).`
      : `Khai trương sạp hàng tại ${city.nameVi} để biến hành trang thành nguồn thu thụ động.`,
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
      : [{ id: 'open_stall', label: 'Khai trương sạp', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: fmtLinhThach(STALL_OPEN_FEE) }],
    sections: [
      {
        heading: 'Hàng đang bày bán trên sạp',
        columns: ['Vật phẩm', 'Số lượng', 'Giá bán', 'Tổng trị giá'],
        rows: listedRows,
        viewMode: 'DefaultTable'
      },
      {
        heading: 'Hành trang tại thành có thể bày bán',
        columns: ['Vật phẩm', 'Đang giữ', 'Giá bán dự kiến', 'Phân loại'],
        rows: bagRows,
        viewMode: 'DefaultTable'
      }
    ]
  };
}

export function renderPlayerBankScreen(state) {
  const sim = ensureWorldSimState(state);
  const bank = sim.playerBank;
  const branchIds = Array.isArray(bank.branches) ? bank.branches : [];
  const ratePct = 3 + Math.min(4, branchIds.length * 0.4);
  const effectiveCap = Math.min(bank.capital, BANK_CAPITAL_SOFT_CAP);
  const excessCap = Math.max(0, bank.capital - BANK_CAPITAL_SOFT_CAP);
  const grossDividend = Math.round(effectiveCap * (ratePct / 100) + excessCap * (ratePct / 200));
  const branchUpkeep = branchIds.length * BANK_BRANCH_UPKEEP;
  const estDividend = Math.max(0, grossDividend - branchUpkeep);

  const branchRows = CITIES.map((city) => {
    const opened = branchIds.includes(city.id);
    return {
      cells: [
        city.nameVi,
        city.regionVi,
        opened ? 'Đã mở chi nhánh' : 'Chưa mở',
        opened ? '+0.4%/tháng' : fmtLinhThach(BANK_BRANCH_FEE)
      ],
      commands: bank.founded && !opened
        ? [{ id: `branch:${city.id}`, label: 'Mở chi nhánh', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: fmtLinhThach(BANK_BRANCH_FEE) }]
        : [],
      title: `${city.nameVi} · ${city.regionVi}`,
      details: [
        { label: 'Châu quận', value: city.regionVi },
        { label: 'Chi phí khai trương', value: fmtLinhThach(BANK_BRANCH_FEE) },
        { label: 'Lợi tức cộng thêm', value: `+0.4% cổ tức vốn mỗi tháng (tối đa +4%, phí vận hành ${BANK_BRANCH_UPKEEP} linh thạch/tháng).` }
      ],
      iconHint: null,
      rarityHint: opened ? 'rare' : 'common',
      isMuted: opened
    };
  });

  const topCommands = bank.founded
    ? [{ id: 'invest', label: 'Rót vốn (×100 linh thạch)', kind: 'Primary', requiresQuantity: true, hasPreview: true, cost: fmtLinhThach(BANK_INVEST_UNIT) }]
    : [{ id: 'found_bank', label: 'Lập Ngân Trang', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: fmtLinhThach(BANK_FOUND_FEE) }];

  return {
    screenId: 'market.player_bank',
    title: 'Linh Ngân Trang Tư Nhân',
    statusLine: bank.founded
      ? `Vốn điều lệ ${fmtLinhThach(bank.capital)} · ${branchIds.length} chi nhánh · Cổ tức ${ratePct.toFixed(1)}%/tháng.`
      : `Chưa sáng lập ngân hiệu tư nhân · Cần ${fmtLinhThach(BANK_FOUND_FEE)} vốn mở cửa.`,
    recommendation: bank.founded
      ? 'Mở rộng chi nhánh tại các trọng trấn và rót thêm vốn để nhận cổ tức đầu mỗi tháng.'
      : 'Khi tích lũy đủ linh thạch, mở Linh Ngân Trang sẽ giúp tài sản tự sinh lời bền vững.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: [
      { label: 'Vốn điều lệ', value: fmtLinhThach(bank.capital), hint: bank.founded ? 'Đang vận hành' : 'Chưa lập', tone: bank.founded ? 'Positive' : 'Warning' },
      { label: 'Chi nhánh', value: `${branchIds.length}`, hint: 'Mỗi chi nhánh +0.5%', tone: 'Neutral' },
      { label: 'Tỷ suất cổ tức', value: `${ratePct.toFixed(1)}%`, hint: 'Trả vào ngày 1 hàng tháng', tone: 'Positive' },
      { label: 'Lãi dự kiến/tháng', value: fmtLinhThach(estDividend), hint: 'Từ vốn + chi nhánh', tone: 'Neutral' }
    ],
    alerts: [],
    commands: topCommands,
    sections: [
      {
        heading: 'Mạng lưới chi nhánh Cửu Châu & Bát Hoang',
        columns: ['Thành trì', 'Vùng đất', 'Trạng thái', 'Chi phí / Hiệu quả'],
        rows: branchRows,
        viewMode: 'DefaultTable'
      }
    ]
  };
}

export function renderLineageScreen(state) {
  const sim = ensureWorldSimState(state);
  const lineage = sim.lineage;
  const heirs = Array.isArray(lineage.heirs) ? lineage.heirs : [];

  const spouseText = lineage.spouseNameVi
    ? `Đạo lữ: ${lineage.spouseNameVi}`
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
      portrait: null,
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
    ...heirs.map((h) => ({ role: 'Truyền nhân', name: h.nameVi, note: `${h.age} tuổi`, portrait: null })),
    ...(state.social?.retainers ?? []).map((r) => ({ role: 'Môn đồ', name: r.nameVi, note: r.titleVi, portrait: findHero(r.npcId)?.code ?? null }))
  ];
  const spouse = lineage.spouseNpcId ? findHero(lineage.spouseNpcId) : null;
  const familyTree = {
    self: {
      role: 'Ta',
      name: state.player?.name || 'Ngươi',
      note: life.generation > 1 ? `Đời thứ ${life.generation} · ${life.ageYears} tuổi` : `${life.ageYears} tuổi`,
      portrait: state.player?.gender === 'female' ? 'player_female' : 'player_male'
    },
    spouse: spouse ? { role: 'Đạo lữ', name: spouse.nameVi, note: spouse.titleVi, portrait: spouse.code } : null,
    below: below.length > 4 ? below.slice(0, 3) : below,
    hiddenCount: below.length > 4 ? below.length - 3 : 0,
    emptyText: 'Nhà còn vắng bóng người. Kết duyên với một tri kỷ hoặc thu nhận truyền nhân, gia phả sẽ nảy nhánh từ đây.'
  };

  let candidatesShown = 0;
  const byAffinity = [...HERO_NPCS].sort((a, b) =>
    Number(b.id === lineage.spouseNpcId) - Number(a.id === lineage.spouseNpcId)
    || (state.social?.affinity?.[b.id] ?? 0) - (state.social?.affinity?.[a.id] ?? 0));
  const candidateRows = byAffinity.map((hero) => {
    const aff = state.social?.affinity?.[hero.id] ?? 0;
    const isSpouse = lineage.spouseNpcId === hero.id;
    const canMarry = !lineage.spouseNpcId && aff >= MARRY_MIN_AFFINITY;
    // Show the spouse, everyone who can marry, and the three closest friends; the rest stay behind "Xem thêm".
    const isShown = isSpouse || canMarry || (!lineage.spouseNpcId && aff > 0 && candidatesShown < 3);
    if (isShown) candidatesShown += 1;
    return {
      cells: [
        hero.nameVi,
        hero.realmNameVi || hero.titleVi,
        `Hảo cảm ${aff}/100`,
        isSpouse ? 'Đạo lữ' : aff >= MARRY_MIN_AFFINITY ? 'Có thể kết duyên' : `Cần ${MARRY_MIN_AFFINITY}`
      ],
      commands: canMarry
        ? [{ id: `marry:${hero.id}`, label: 'Kết duyên đạo lữ', kind: 'Primary', isMain: true, requiresQuantity: false, hasPreview: true, cost: fmtLinhThach(MARRY_FEE) }]
        : [],
      key: `match:${hero.id}`,
      portrait: hero.code,
      title: hero.nameVi,
      subtitle: hero.titleVi,
      flag: isSpouse ? { text: 'Đạo lữ', tone: 'good' } : null,
      text: isSpouse ? 'Song tu: +3 Tu Vi mỗi ngày.' : '',
      progress: isSpouse ? null : { value: Math.min(aff, MARRY_MIN_AFFINITY), max: MARRY_MIN_AFFINITY, label: canMarry ? 'Đủ giao tình' : 'Giao tình' },
      isMore: !isShown,
      details: [
        { label: 'Hảo cảm hiện tại', value: `${aff}/100` },
        { label: 'Lễ vật kết duyên', value: fmtLinhThach(MARRY_FEE) },
        { label: 'Lợi ích', value: 'Tăng truyền thừa Tu Vi thụ động mỗi ngày khi song tu.' }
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
    detailMode: 'none',
    statusLine: `${spouseText} · ${heirs.length}/${MAX_HEIRS} truyền nhân · ${life.ageYears}/${life.maxYears} tuổi${life.generation > 1 ? ` · Đời thứ ${life.generation}` : ''}${lineage.legacyBonus > 0 ? ` · Khí vận +${lineage.legacyBonus} Tu Vi/ngày` : ''}`,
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
        heading: lineage.spouseNpcId ? 'Đạo lữ' : 'Kết duyên đạo lữ',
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
    if (commandId === 'open_stall') return `Chi ${fmtLinhThach(STALL_OPEN_FEE)} khai trương sạp hàng tại thành hiện tại.`;
    if (commandId.startsWith('list:')) {
      const item = findItem(Number(commandId.slice(5)));
      if (!item) return 'Vật phẩm không tồn tại.';
      const pricing = getCityItemPrice(state, state.player.currentCityId, item);
      const unit = Math.round(pricing.sellPrice * 1.12);
      return `Bày ${qty} ${item.nameVi} với giá ${fmtLinhThach(unit)}/đv (dự kiến thu ${fmtLinhThach(qty * unit)}).`;
    }
  }
  if (screenId === 'market.player_bank') {
    if (commandId === 'found_bank') return `Chi ${fmtLinhThach(BANK_FOUND_FEE)} lập Linh Ngân Trang tư nhân.`;
    if (commandId === 'invest') return `Rót ${fmtLinhThach(qty * BANK_INVEST_UNIT)} vào vốn điều lệ ngân trang.`;
    if (commandId.startsWith('branch:')) return `Chi ${fmtLinhThach(BANK_BRANCH_FEE)} mở chi nhánh (+0.4% cổ tức/tháng, vận hành ${BANK_BRANCH_UPKEEP} linh thạch/tháng).`;
  }
  if (screenId === 'lineage.family') {
    if (commandId.startsWith('marry:')) return `Chi ${fmtLinhThach(MARRY_FEE)} kết duyên đạo lữ (+3 Tu Vi/ngày).`;
    if (commandId === 'adopt_heir') return `Chi ${fmtLinhThach(ADOPT_HEIR_FEE)} thu nhận truyền nhân (+1 Tu Vi/ngày).`;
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
      if (stall.open) throw new SimError('stall.open', 'Sạp hàng tại thành này đã mở.');
      chargeLiquid(state, STALL_OPEN_FEE, 'STALL.OPEN', `Khai trương sạp hàng tại ${city.nameVi}`, 'economy');
      stall.open = true;
      return { message: `Đã khai trương sạp hàng tư gia tại ${city.nameVi}!`, daysAdvanced: 0 };
    }
    if (commandId.startsWith('list:')) {
      if (!stall.open) throw new SimError('stall.closed', 'Hãy khai trương sạp hàng trước.');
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
      return { message: `Đã bày bán ${qty} ${item.nameVi} (${fmtLinhThach(listPrice)}/đv).`, daysAdvanced: 0 };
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
      if (bank.founded) throw new SimError('bank.exists', 'Linh Ngân Trang đã được sáng lập.');
      chargeLiquid(state, BANK_FOUND_FEE, 'BANK.FOUND', 'Sáng lập Linh Ngân Trang tư nhân', 'economy');
      bank.founded = true;
      bank.capital = 1000;
      bank.branches = [cityId];
      bank.lastDividendMonthKey = `${state.clock.year}-${state.clock.month}`;
      return { message: `Đã sáng lập Linh Ngân Trang với trụ sở tại ${city.nameVi} (vốn khởi đầu 1.000 linh thạch)!`, daysAdvanced: 0 };
    }
    if (commandId === 'invest') {
      if (!bank.founded) throw new SimError('bank.none', 'Hãy sáng lập ngân hiệu trước.');
      const amount = qty * BANK_INVEST_UNIT;
      chargeLiquid(state, amount, 'BANK.INVEST', 'Rót thêm vốn điều lệ Linh Ngân Trang', 'economy');
      bank.capital += amount;
      return { message: `Đã rót ${fmtLinhThach(amount)} vào ngân hiệu (vốn mới ${fmtLinhThach(bank.capital)}).`, daysAdvanced: 0 };
    }
    if (commandId.startsWith('branch:')) {
      if (!bank.founded) throw new SimError('bank.none', 'Hãy sáng lập ngân hiệu trước.');
      const targetId = Number(commandId.slice(7));
      const target = findCity(targetId);
      if (!target) throw new SimError('city.not_found', 'Không tìm thấy thành trì.');
      if (bank.branches.includes(targetId)) throw new SimError('bank.branch_exists', 'Thành này đã có chi nhánh.');
      chargeLiquid(state, BANK_BRANCH_FEE, 'BANK.BRANCH', `Mở chi nhánh ngân trang tại ${target.nameVi}`, 'economy');
      bank.branches.push(targetId);
      return { message: `Đã mở chi nhánh Linh Ngân Trang tại ${target.nameVi}!`, daysAdvanced: 0 };
    }
  }

  if (screenId === 'lineage.family') {
    const lineage = sim.lineage;
    if (commandId.startsWith('marry:')) {
      if (lineage.spouseNpcId) throw new SimError('lineage.married', 'Đạo hữu đã kết duyên đạo lữ.');
      const npcId = Number(commandId.slice(6));
      const hero = findHero(npcId);
      if (!hero) throw new SimError('npc.not_found', 'Không tìm thấy danh sĩ.');
      const aff = state.social?.affinity?.[npcId] ?? 0;
      if (aff < MARRY_MIN_AFFINITY) {
        throw new SimError('lineage.affinity', `Cần hảo cảm ${MARRY_MIN_AFFINITY} với ${hero.nameVi} (hiện có ${aff}).`);
      }
      chargeLiquid(state, MARRY_FEE, 'LINEAGE.MARRY', `Lễ kết duyên đạo lữ cùng ${hero.nameVi}`, 'character');
      lineage.spouseNpcId = hero.id;
      lineage.spouseNameVi = hero.nameVi;
      lineage.marriedDay = state.clock.dayIndex;
      lineage.legacyBonus = 3 + lineage.heirs.length;
      state.player.fame += 60;
      return { message: `Chúc mừng! Bạn đã kết duyên đạo lữ cùng ${hero.nameVi} (+60 Danh vọng, +3 Tu Vi/ngày).`, daysAdvanced: 0 };
    }
    if (commandId === 'adopt_heir') {
      if (lineage.heirs.length >= MAX_HEIRS) throw new SimError('lineage.full', `Tối đa ${MAX_HEIRS} truyền nhân.`);
      chargeLiquid(state, ADOPT_HEIR_FEE, 'LINEAGE.ADOPT', 'Thu nhận truyền nhân gia tộc', 'character');
      const id = sim.nextHeirId++;
      const nameVi = HEIR_NAMES[(id - 1) % HEIR_NAMES.length];
      const talent = 58 + ((id * 13 + state.clock.dayIndex) % 35);
      lineage.heirs.push({ id, nameVi, talent, realmExp: 10, age: 12 });
      lineage.legacyBonus = (lineage.spouseNpcId ? 3 : 0) + lineage.heirs.length;
      return { message: `Đã thu nhận truyền nhân ${nameVi} (tư chất ${talent}/100).`, daysAdvanced: 0 };
    }
    if (commandId.startsWith('train_heir:')) {
      const heirId = Number(commandId.slice(11));
      const heir = lineage.heirs.find((h) => h.id === heirId);
      if (!heir) throw new SimError('lineage.no_heir', 'Không tìm thấy truyền nhân.');
      chargeLiquid(state, TRAIN_HEIR_FEE, 'LINEAGE.TRAIN', `Chỉ dạy truyền nhân ${heir.nameVi}`, 'character');
      heir.realmExp += 25;
      state.cultivation.cultivationExp += 12;
      return { message: `Chỉ dạy ${heir.nameVi} 1 ngày: đệ tử +25 Tu Vi, bạn +12 Tu Vi.`, daysAdvanced: 1 };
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
      chargeLiquid(state, rent, 'STALL.RENT', `Phí mặt bằng sạp ${cityName} (${d} ngày)`, 'economy');
    } else {
      rentPaid = false;
      state.chronicle.unshift({
        dayIndex: state.clock.dayIndex,
        dateShort: formatDateShort(state.clock),
        title: 'Nợ phí sạp hàng',
        narrative: `Sạp hàng tại ${cityName} thiếu ${fmtLinhThach(rent)} phí mặt bằng, lượng khách giảm nửa.`,
        cityId: Number(cityIdStr),
        nameVi: cityName
      });
    }
    let salesBudget = rentPaid ? d : Math.max(0, Math.floor(d / 2));
    for (const [itemIdStr, info] of Object.entries(stall.listings)) {
      if (salesBudget <= 0) break;
      if (!info || info.qty <= 0) continue;
      const sold = Math.min(info.qty, salesBudget);
      const revenue = sold * Math.round(info.price || 15);
      payLiquid(state, revenue, 'STALL.SALE', `Bán ${sold} ${findItem(Number(itemIdStr))?.nameVi || 'hàng'} tại sạp ${cityName}`, 'economy');
      info.qty -= sold;
      salesBudget -= sold;
      if (info.qty <= 0) delete stall.listings[itemIdStr];
    }
  }

  // Monthly private bank dividend with diminishing rate & branch upkeep
  const bank = sim.playerBank;
  if (bank?.founded && bank.capital > 0) {
    const monthKey = `${state.clock.year}-${state.clock.month}`;
    if (bank.lastDividendMonthKey !== monthKey) {
      bank.lastDividendMonthKey = monthKey;
      const branchCount = bank.branches?.length ?? 0;
      const ratePct = 3 + Math.min(4, branchCount * 0.4);
      const effectiveCap = Math.min(bank.capital, BANK_CAPITAL_SOFT_CAP);
      const excessCap = Math.max(0, bank.capital - BANK_CAPITAL_SOFT_CAP);
      const grossDividend = Math.round(effectiveCap * (ratePct / 100) + excessCap * (ratePct / 200));
      const upkeep = branchCount * BANK_BRANCH_UPKEEP;
      const dividend = Math.max(0, grossDividend - upkeep);
      if (dividend > 0) {
        payLiquid(state, dividend, 'BANK.DIVIDEND', `Cổ tức Linh Ngân Trang tháng ${state.clock.month}`, 'economy');
        bank.monthlyYield = dividend;
        state.chronicle.unshift({
          dayIndex: state.clock.dayIndex,
          dateShort: formatDateShort(state.clock),
          title: 'Cổ tức Linh Ngân Trang',
          narrative: `Ngân trang thu lợi tức ròng ${fmtLinhThach(dividend)} từ ${branchCount} chi nhánh (đã trừ ${fmtLinhThach(upkeep)} phí vận hành).`,
          cityId: state.player.currentCityId,
          nameVi: findCity(state.player.currentCityId)?.nameVi ?? CITIES[0].nameVi
        });
      }
    }
  }

  // Lineage passive cultivation growth
  const bonusPerDay = (sim.lineage.spouseNpcId ? 3 : 0) + (sim.lineage.heirs?.length ?? 0);
  sim.lineage.legacyBonus = bonusPerDay;
  if (bonusPerDay > 0) {
    state.cultivation.cultivationExp += bonusPerDay * d;
    for (const h of sim.lineage.heirs) h.realmExp += d;
  }
}
