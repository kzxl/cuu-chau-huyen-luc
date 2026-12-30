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

function fmtQuan(n) {
  return `${formatInt(Math.round(Number(n) || 0))} quan`;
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
      fmtQuan(price),
      `${fmtQuan(qty * price)}`
    ],
    commands: [
      { id: `delist:${item.id}`, label: 'Thu hồi', kind: 'Danger', requiresQuantity: false, hasPreview: false, cost: null }
    ],
    title: `${item.nameVi} (Đang bày bán)`,
    details: [
      { label: 'Số lượng bày', value: `${qty}` },
      { label: 'Giá niêm yết', value: `${fmtQuan(price)} / đv` },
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
        cells: [item.nameVi, `${q} đv`, fmtQuan(listPrice), item.category],
        commands: stall.open
          ? [{ id: `list:${item.id}`, label: 'Bày bán', kind: 'Primary', requiresQuantity: true, hasPreview: true, cost: null }]
          : [],
        title: item.nameVi,
        details: [
          { label: 'Tồn túi', value: `${q}` },
          { label: 'Giá niêm yết đề xuất', value: `${fmtQuan(listPrice)} (+12% trên giá thu mua)` },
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
      : `Chưa khai trương sạp tại ${city.nameVi} · Cần ${fmtQuan(STALL_OPEN_FEE)} tiền thuê mặt bằng.`,
    recommendation: stall.open
      ? `Bày đặc sản mua rẻ từ vùng khác để tự động bán lãi +12% trên giá thu mua (thuê mặt bằng ${STALL_DAILY_RENT} quan/ngày).`
      : `Khai trương sạp hàng tại ${city.nameVi} để biến hành trang thành nguồn thu thụ động.`,
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: [
      { label: 'Trạng thái', value: stall.open ? 'Đang mở' : 'Chưa mở', hint: city.nameVi, tone: stall.open ? 'Positive' : 'Warning' },
      { label: 'Món bày bán', value: `${listedUnits}`, hint: `${listedEntries.length} mặt hàng`, tone: 'Neutral' },
      { label: 'Tổng sạp toàn cõi', value: `${openStallCount}`, hint: `${CITIES.length} thành khả dụng`, tone: 'Neutral' },
      { label: 'Ngân lượng túi', value: fmtQuan(state.ledger.liquid), hint: 'Sẵn sàng giao dịch', tone: 'Positive' }
    ],
    alerts: [],
    commands: stall.open
      ? []
      : [{ id: 'open_stall', label: `Khai trương (${STALL_OPEN_FEE} quan)`, kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: fmtQuan(STALL_OPEN_FEE) }],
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
        opened ? '+0.4%/tháng' : fmtQuan(BANK_BRANCH_FEE)
      ],
      commands: bank.founded && !opened
        ? [{ id: `branch:${city.id}`, label: 'Mở chi nhánh', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: fmtQuan(BANK_BRANCH_FEE) }]
        : [],
      title: `${city.nameVi} · ${city.regionVi}`,
      details: [
        { label: 'Châu quận', value: city.regionVi },
        { label: 'Chi phí khai trương', value: fmtQuan(BANK_BRANCH_FEE) },
        { label: 'Lợi tức cộng thêm', value: `+0.4% cổ tức vốn mỗi tháng (tối đa +4%, phí vận hành ${BANK_BRANCH_UPKEEP} quan/tháng).` }
      ],
      iconHint: null,
      rarityHint: opened ? 'rare' : 'common',
      isMuted: opened
    };
  });

  const topCommands = bank.founded
    ? [{ id: 'invest', label: 'Rót vốn (×100 quan)', kind: 'Primary', requiresQuantity: true, hasPreview: true, cost: fmtQuan(BANK_INVEST_UNIT) }]
    : [{ id: 'found_bank', label: `Lập Ngân Trang (${BANK_FOUND_FEE} quan)`, kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: fmtQuan(BANK_FOUND_FEE) }];

  return {
    screenId: 'market.player_bank',
    title: 'Linh Ngân Trang Tư Nhân',
    statusLine: bank.founded
      ? `Vốn điều lệ ${fmtQuan(bank.capital)} · ${branchIds.length} chi nhánh · Cổ tức ${ratePct.toFixed(1)}%/tháng.`
      : `Chưa sáng lập ngân hiệu tư nhân · Cần ${fmtQuan(BANK_FOUND_FEE)} vốn mở cửa.`,
    recommendation: bank.founded
      ? 'Mở rộng chi nhánh tại các trọng trấn và rót thêm vốn để nhận cổ tức đầu mỗi tháng.'
      : 'Khi tích lũy đủ ngân lượng, mở Linh Ngân Trang sẽ giúp tài sản tự sinh lời bền vững.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: [
      { label: 'Vốn điều lệ', value: fmtQuan(bank.capital), hint: bank.founded ? 'Đang vận hành' : 'Chưa lập', tone: bank.founded ? 'Positive' : 'Warning' },
      { label: 'Chi nhánh', value: `${branchIds.length}`, hint: 'Mỗi chi nhánh +0.5%', tone: 'Neutral' },
      { label: 'Tỷ suất cổ tức', value: `${ratePct.toFixed(1)}%`, hint: 'Trả vào ngày 1 hàng tháng', tone: 'Positive' },
      { label: 'Lãi dự kiến/tháng', value: fmtQuan(estDividend), hint: 'Từ vốn + chi nhánh', tone: 'Neutral' }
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
    : 'Chưa kết duyên đạo lữ (cần hảo cảm >= 60).';

  const life = getEffectiveLifespan(state);
  const heirRows = heirs.map((h) => {
    const canInherit = life.remainingYears <= 30 || ((h.realmExp || 0) >= 40 && life.ageYears >= 50);
    const cmds = [
      { id: `train_heir:${h.id}`, label: 'Chỉ dạy (+Tu Vi)', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: fmtQuan(TRAIN_HEIR_FEE) }
    ];
    if (canInherit) {
      cmds.push({ id: `succession:inherit:${h.id}`, label: 'Truyền Thừa', kind: 'Danger', requiresQuantity: false, hasPreview: true, cost: 'Thế hệ +1' });
    }
    return {
      cells: [h.nameVi, `${h.age} tuổi`, `Tư chất ${h.talent}`, `Tu Vi ${h.realmExp}`],
      commands: cmds,
      title: h.nameVi,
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

  const candidateRows = HERO_NPCS.map((hero) => {
    const aff = state.social?.affinity?.[hero.id] ?? 0;
    const isSpouse = lineage.spouseNpcId === hero.id;
    const canMarry = !lineage.spouseNpcId && aff >= MARRY_MIN_AFFINITY;
    return {
      cells: [
        hero.nameVi,
        hero.realmNameVi || hero.titleVi,
        `Hảo cảm ${aff}/100`,
        isSpouse ? 'Đạo lữ' : aff >= MARRY_MIN_AFFINITY ? 'Có thể kết duyên' : `Cần ${MARRY_MIN_AFFINITY}`
      ],
      commands: canMarry
        ? [{ id: `marry:${hero.id}`, label: 'Kết duyên đạo lữ', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: fmtQuan(MARRY_FEE) }]
        : [],
      title: `${hero.nameVi} · ${hero.titleVi}`,
      details: [
        { label: 'Hảo cảm hiện tại', value: `${aff}/100` },
        { label: 'Lễ vật kết duyên', value: fmtQuan(MARRY_FEE) },
        { label: 'Lợi ích', value: 'Tăng truyền thừa Tu Vi thụ động mỗi ngày khi song tu.' }
      ],
      iconHint: hero.code,
      rarityHint: isSpouse ? 'legendary' : canMarry ? 'rare' : 'common',
      isMuted: !isSpouse && !canMarry
    };
  });

  return {
    screenId: 'lineage.family',
    title: 'Gia Tộc & Đạo Lữ',
    statusLine: `${spouseText} · ${heirs.length}/${MAX_HEIRS} truyền nhân · Thế hệ ${life.generation} (${life.ageYears}/${life.maxYears} năm).`,
    recommendation: lineage.spouseNpcId
      ? 'Chỉ dạy truyền nhân và song tu để tích lũy Tu Vi thụ động mỗi ngày.'
      : 'Giao lưu, tặng lễ với danh sĩ đến hảo cảm 60 để kết duyên đạo lữ.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: [
      { label: 'Thọ nguyên', value: `${life.ageYears}/${life.maxYears}`, hint: `Còn ${life.remainingYears} năm · Thế hệ ${life.generation}`, tone: life.remainingYears <= 15 ? 'Warning' : 'Positive' },
      { label: 'Đạo lữ', value: lineage.spouseNameVi || 'Độc hành', hint: lineage.spouseNpcId ? 'Song tu +3 Tu Vi/ngày' : 'Cần hảo cảm 60', tone: lineage.spouseNpcId ? 'Positive' : 'Neutral' },
      { label: 'Truyền nhân', value: `${heirs.length}/${MAX_HEIRS}`, hint: 'Mỗi đệ tử +1 Tu Vi/ngày', tone: 'Neutral' },
      { label: 'Gia tộc khí vận', value: `+${lineage.legacyBonus || 0}`, hint: 'Tu Vi cộng mỗi ngày', tone: 'Positive' }
    ],
    alerts: [],
    commands: heirs.length < MAX_HEIRS
      ? [{ id: 'adopt_heir', label: `Thu nhận truyền nhân (${ADOPT_HEIR_FEE} quan)`, kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: fmtQuan(ADOPT_HEIR_FEE) }]
      : [],
    sections: [
      {
        heading: 'Truyền nhân & Đệ tử kế thừa',
        columns: ['Danh tính', 'Độ tuổi', 'Tư chất', 'Tu Vi'],
        rows: heirRows,
        viewMode: 'DefaultTable'
      },
      {
        heading: 'Danh sĩ có thể kết duyên đạo lữ',
        columns: ['Danh sĩ', 'Cảnh giới', 'Hảo cảm', 'Trạng thái'],
        rows: candidateRows,
        viewMode: 'DefaultTable'
      }
    ]
  };
}

export function previewExpansionCommand(state, screenId, commandId, quantity = 1) {
  const qty = parseQty(quantity);
  if (screenId === 'market.player_stall') {
    if (commandId === 'open_stall') return `Chi ${fmtQuan(STALL_OPEN_FEE)} khai trương sạp hàng tại thành hiện tại.`;
    if (commandId.startsWith('list:')) {
      const item = findItem(Number(commandId.slice(5)));
      if (!item) return 'Vật phẩm không tồn tại.';
      const pricing = getCityItemPrice(state, state.player.currentCityId, item);
      const unit = Math.round(pricing.sellPrice * 1.12);
      return `Bày ${qty} ${item.nameVi} với giá ${fmtQuan(unit)}/đv (dự kiến thu ${fmtQuan(qty * unit)}).`;
    }
  }
  if (screenId === 'market.player_bank') {
    if (commandId === 'found_bank') return `Chi ${fmtQuan(BANK_FOUND_FEE)} lập Linh Ngân Trang tư nhân.`;
    if (commandId === 'invest') return `Rót ${fmtQuan(qty * BANK_INVEST_UNIT)} vào vốn điều lệ ngân trang.`;
    if (commandId.startsWith('branch:')) return `Chi ${fmtQuan(BANK_BRANCH_FEE)} mở chi nhánh (+0.4% cổ tức/tháng, vận hành ${BANK_BRANCH_UPKEEP} quan/tháng).`;
  }
  if (screenId === 'lineage.family') {
    if (commandId.startsWith('marry:')) return `Chi ${fmtQuan(MARRY_FEE)} kết duyên đạo lữ (+3 Tu Vi/ngày).`;
    if (commandId === 'adopt_heir') return `Chi ${fmtQuan(ADOPT_HEIR_FEE)} thu nhận truyền nhân (+1 Tu Vi/ngày).`;
    if (commandId.startsWith('train_heir:')) return `Chi ${fmtQuan(TRAIN_HEIR_FEE)} & 1 ngày chỉ dạy (+12 Tu Vi cho cả hai).`;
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
      return { message: `Đã bày bán ${qty} ${item.nameVi} (${fmtQuan(listPrice)}/đv).`, daysAdvanced: 0 };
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
      return { message: `Đã sáng lập Linh Ngân Trang với trụ sở tại ${city.nameVi} (vốn khởi đầu 1.000 quan)!`, daysAdvanced: 0 };
    }
    if (commandId === 'invest') {
      if (!bank.founded) throw new SimError('bank.none', 'Hãy sáng lập ngân hiệu trước.');
      const amount = qty * BANK_INVEST_UNIT;
      chargeLiquid(state, amount, 'BANK.INVEST', 'Rót thêm vốn điều lệ Linh Ngân Trang', 'economy');
      bank.capital += amount;
      return { message: `Đã rót ${fmtQuan(amount)} vào ngân hiệu (vốn mới ${fmtQuan(bank.capital)}).`, daysAdvanced: 0 };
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
        narrative: `Sạp hàng tại ${cityName} thiếu ${fmtQuan(rent)} phí mặt bằng, lượng khách giảm nửa.`,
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
          narrative: `Ngân trang thu lợi tức ròng ${fmtQuan(dividend)} từ ${branchCount} chi nhánh (đã trừ ${fmtQuan(upkeep)} phí vận hành).`,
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
