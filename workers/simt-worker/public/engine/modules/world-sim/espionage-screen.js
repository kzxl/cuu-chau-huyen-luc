/** Espionage/Warfare screen renderer and command preview/execution. */
import { CITIES, FACTIONS, ROUTES, citiesNear, findCity, findFaction, realmsNear } from '../../core/world-data.js';
import { createRng } from '../../core/rng.js';
import { formatDateShort } from '../../core/clock.js';
import { chargeLiquid, payLiquid } from '../../core/ledger.js';
import { SimError, ensureGuildAndFavorState, ensureWorldSimState } from '../../core/state.js';
import { DAO_PATHS, HERO_NPCS, SUB_STAGE_NAMES, findHero } from '../character-data.js';
import { awardGuildXp } from '../guilds.js';
import { scaleFatigueGain } from '../constitutions.js';
import { propagateGrudgeRipple } from '../social-dynamics.js';
import { enrichRumorIntel, previewVerifyIntel, verifyIntelRumor } from '../black-market-intel.js';
import { biomeOfCity, buildWildPack } from '../bestiary-data.js';
import { findItem } from '../economy-data.js';
import {
  applySupportSkillEffect,
  buildCombatClash,
  computeElementalMatchup,
  computeElementalThresholdCut,
  computeTacticalThresholdCut,
  recordSkillUse,
  selectCombatSkill,
} from '../combat-skills.js';

import {
  AID_COST,
  BLOCK_STRENGTH,
  CITY_MAX,
  CITY_MIN,
  MAX_LETTERS,
  MAX_RUMORS,
  MAX_WARS,
  MORALE_MAX,
  MORALE_MIN,
  RIVAL_CASH_MAX,
  RIVAL_FAME_MAX,
  RUMOR_COST,
  RUMOR_KIND_LABEL,
  SABOTAGE_COST,
  SHOCK_MAX,
  SPY_COST,
  SPY_MAX_LEVEL,
  TROOP_MAX,
  TROOP_MIN,
  allocId,
  cityName,
  clampInt,
  currentDay,
  dateShort,
  ensureCollections,
  factionName,
  int,
  isCityId,
  openRng,
  ownerId,
  playerCityId,
  pushChronicle,
  pushRumor,
  recordKarmaAction,
  setMarketShock,
  statsOf,
} from './shared.js';
import { helpNpcBreakthrough } from './npcs.js';
import { supportGrandCalamity } from './politics.js';

function metric(label, value, hint, tone = 'Neutral') {
  return { label, value: String(value), hint: String(hint ?? ''), tone };
}

function command(id, label, kind, cost) {
  return { id, label, kind, requiresQuantity: false, hasPreview: true, cost };
}

function detail(label, value) {
  return { label, value: String(value) };
}

function row(cells, commands = [], extra = {}) {
  return {
    cells: cells.map((cell) => String(cell ?? '')),
    commands,
    title: extra.title ?? String(cells[0] ?? ''),
    details: extra.details ?? [],
    iconHint: extra.iconHint ?? null,
    rarityHint: extra.rarityHint ?? null,
    isMuted: extra.isMuted ?? false,
    focusCityId: extra.focusCityId ?? null,
    focusRealmCode: extra.focusRealmCode ?? null,
    tags: extra.tags ?? [],
    progress: extra.progress ?? null
  };
}

function section(heading, columns, rows, viewMode = 'DefaultTable') {
  return { heading, columns, rows, viewMode };
}

function frontierCityIds(state) {
  return citiesNear(playerCityId(state))
    .filter((city) => city.id >= 21)
    .slice()
    .sort((a, b) => b.dangerLevel - a.dangerLevel || b.priceFactorPermille - a.priceFactorPermille || a.id - b.id)
    .slice(0, 5)
    .map((city) => city.id);
}

function spyOf(world, cityId) {
  const spy = world.spies?.[cityId] ?? world.spies?.[String(cityId)];
  if (!spy || typeof spy !== 'object') return { level: 0, placedDay: 0 };
  return { level: clampInt(spy.level, 0, SPY_MAX_LEVEL), placedDay: int(spy.placedDay, 0) };
}

function spyCityCount(world) {
  let count = 0;
  for (let id = CITY_MIN; id <= CITY_MAX; id += 1) {
    if (spyOf(world, id).level > 0) count += 1;
  }
  return count;
}

export function renderEspionageScreen(state) {
  const world = ensureCollections(state);
  const dayIndex = currentDay(state);
  const here = playerCityId(state);
  const virtue = int(world.karma.virtue, 0);
  const sin = int(world.karma.sin, 0);
  const balance = virtue - sin;
  const rumorRows = world.rumors.slice(-8).reverse().map((rumor) => {
    const hasConfidence = typeof rumor.confidence === 'number';
    const isVerified = rumor.verified === true || !hasConfidence;
    const trustText = !hasConfidence
      ? 'Đã rõ'
      : isVerified
        ? (rumor.isTrue === false ? 'Tin giả' : 'Đã xác thực')
        : `Tin cậy ${rumor.confidence}%`;
    const spyLv = spyOf(world, rumor.cityId).level;
    const cmds = !isVerified
      ? [command(`verify_intel:${rumor.id}`, 'Kiểm chứng', 'Secondary', spyLv >= 1 ? '12 linh thạch · 0 ngày' : '25 linh thạch · 1 ngày')]
      : [];
    return row(
      [
        RUMOR_KIND_LABEL[rumor.kind] || 'Tin',
        cityName(rumor.cityId),
        rumor.titleVi,
        `${trustText} · ${dateShort(rumor.expiresDay)}`
      ],
      cmds,
      {
        title: rumor.titleVi,
        details: [
          detail('Độ tin cậy', trustText),
          detail('Nội dung', rumor.bodyVi),
          detail('Gợi ý', rumor.impactHint)
        ],
        focusCityId: isCityId(rumor.cityId) ? int(rumor.cityId, 0) : null
      }
    );
  });
  const letterRows = world.letters.filter((letter) => !letter.claimed).slice(-4).map((letter) => row(
    ['Thư tín', letter.senderNameVi, letter.subjectVi, `${int(letter.giftCash, 0)} linh thạch`],
    [command(`claim_letter:${letter.id}`, 'Nhận quà thư', 'Primary', `${int(letter.giftCash, 0)} linh thạch`)],
    {
      title: letter.subjectVi,
      details: [detail('Lời', letter.bodyVi), detail('Người gửi', findHero(letter.senderNpcId)?.nameVi || letter.senderNameVi)]
    }
  ));
  rumorRows.push(row(
    ['Tửu lâu', cityName(here), 'Mua một phong cơ mật', `${RUMOR_COST} linh thạch`],
    [command('buy_rumor', 'Mua tin đồn', 'Primary', `${RUMOR_COST} linh thạch`)],
    { title: 'Mua cơ mật', details: [detail('Phí', `${RUMOR_COST} linh thạch mỗi phong`)] }
  ));

  const warRows = world.wars.length
    ? world.wars.map((war) => row(
      [
        `${cityName(war.fromCityId)} → ${cityName(war.targetCityId)}`,
        factionName(war.attackerId),
        factionName(war.defenderId),
        dateShort(war.resolveDay)
      ],
      [command(`aid_war:${war.id}`, 'Tiếp tế mặt trận', 'Primary', `${AID_COST} linh thạch`)],
      {
        title: `Chiến sự ${war.id}`,
        details: [detail('Thế trận', String(int(war.strength, 0))), detail('Ngày nổ', dateShort(war.startDay))],
        focusCityId: isCityId(war.targetCityId) ? int(war.targetCityId, 0) : null
      }
    ))
    : [row(['Bát hoang tạm yên', '—', '—', '—'], [], { title: 'Chưa có chiến sự', isMuted: true })];

  const rivalRows = world.rivals.map((rival) => row(
    [rival.nameVi, rival.guildVi, `${int(rival.cash, 0)} linh thạch`, String(int(rival.fame, 0))],
    [command(`sabotage_rival:${rival.id}`, 'Cắt linh lộ', 'Secondary', `${SABOTAGE_COST} linh thạch`)],
    {
      title: rival.nameVi,
      details: [detail('Đang ở', cityName(rival.cityId)), detail('Hướng', cityName(rival.targetCityId))],
      focusCityId: isCityId(rival.cityId) ? int(rival.cityId, 0) : null
    }
  ));

  const watchIds = [];
  const pushWatch = (id) => {
    const n = int(id, 0);
    if (isCityId(n) && !watchIds.includes(n) && watchIds.length < 16) watchIds.push(n);
  };
  pushWatch(here);
  for (const war of world.wars || []) pushWatch(war.targetCityId);
  for (const rival of world.rivals || []) pushWatch(rival.cityId);
  for (const id of frontierCityIds(state)) pushWatch(id);
  const spyRows = watchIds.map((cityId) => {
    const spy = spyOf(world, cityId);
    const frontier = cityId >= 21;
    const isWar = (world.wars || []).some((w) => int(w.targetCityId, 0) === cityId);
    const tagLabel = isWar ? 'Mặt trận' : frontier ? 'Biên viễn' : cityId === here ? 'Thành hiện tại' : 'Linh lộ';
    return row(
      [
        cityName(cityId),
        spy.level > 0 ? `Cấp ${spy.level}` : 'Chưa cài',
        spy.level > 0 ? dateShort(spy.placedDay) : '—',
        tagLabel
      ],
      spy.level >= SPY_MAX_LEVEL
        ? []
        : [command(`deploy_spy:${cityId}`, 'Cài mật thám', 'Primary', `${SPY_COST} linh thạch`)],
      {
        title: cityName(cityId),
        isMuted: spy.level >= SPY_MAX_LEVEL,
        details: [detail('Cấp tối đa', String(SPY_MAX_LEVEL))],
        focusCityId: cityId
      }
    );
  });

  const alerts = [];
  const hot = world.wars.find((war) => int(war.strength, 0) >= BLOCK_STRENGTH);
  if (hot) alerts.push({ message: `Lối quanh ${cityName(hot.targetCityId)} đang bị phong tỏa.`, level: 'Warning', screenId: 'society.espionage' });
  if (sin > virtue) alerts.push({ message: 'Ác nghiệp đang nặng hơn thiện căn. Quả báo sẽ gõ cửa.', level: 'Warning', screenId: 'society.espionage' });
  if (!alerts.length) alerts.push({ message: `Thiên cơ ngày ${dateShort(dayIndex)} còn đọc được trong tửu lâu.`, level: 'Info', screenId: 'society.espionage' });

  const calamityRows = (world.grandCalamity && !world.grandCalamity.resolved)
    ? [row(
      [
        world.grandCalamity.titleVi,
        cityName(world.grandCalamity.cityId),
        `${world.grandCalamity.playerContribution || 0}/100`,
        dateShort(world.grandCalamity.endDay)
      ],
      [
        command('calamity:support:fight', 'Xung Trận', 'Danger', '18 thể lực'),
        command('calamity:support:supply', 'Tiếp Tế', 'Primary', '180 linh thạch'),
        command('calamity:support:ward', 'Gia Cố Trận', 'Secondary', '20 linh khí')
      ],
      {
        title: world.grandCalamity.titleVi,
        rarityHint: 'legendary',
        details: [detail('Mục tiêu', 'Đạt 100/100 để đẩy lùi đại kiếp, nhận 500 linh thạch & +80 Danh vọng.')],
        focusCityId: world.grandCalamity.cityId,
        progress: { value: world.grandCalamity.playerContribution || 0, max: 100, label: 'Đẩy lùi đại kiếp' }
      }
    )]
    : [row(['Thiên hạ tạm an', '—', '—', dateShort(int(world.nextCalamityDay, dayIndex + 60))], [], { title: 'Chưa có Đại Kiếp', isMuted: true })];

  return {
    screenId: 'society.espionage',
    title: 'Tình Báo & Thiên Cơ',
    statusLine: `${dateShort(dayIndex)} · ${cityName(here)} · ${world.wars.length} mặt trận`,
    recommendation: world.grandCalamity && !world.grandCalamity.resolved
      ? `Đại Kiếp ${world.grandCalamity.titleVi} đang hoành hành! Hãy ra tay cứu viện ngay.`
      : world.wars.length
        ? 'Chiến sự đang đốt giá quân nhu. Mua tin, cài thám, hoặc tiếp tế một mặt trận trước khi đường bị khóa.'
        : 'Bát hoang chưa nổi lửa lớn. Gom tin đồn và cài mắt ở biên viễn trước khi thương hội chiếm linh lộ.',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    metrics: [
      metric('Chiến sự', world.wars.length, 'Mặt trận đang cháy', world.wars.length ? 'Warning' : 'Neutral'),
      metric('Tin đồn', world.rumors.length, `Tối đa ${MAX_RUMORS} phong`, 'Neutral'),
      metric('Mật thám', spyCityCount(world), 'Thành đã cài mắt', spyCityCount(world) ? 'Positive' : 'Neutral'),
      metric('Nhân quả', balance, `Thiện ${virtue} · Ác ${sin}`, balance >= 0 ? 'Positive' : 'Warning')
    ],
    alerts,
    commands: [command('buy_rumor', 'Mua tin đồn', 'Primary', `${RUMOR_COST} linh thạch`)],
    sections: [
      section('Đại Kiếp Toàn Cõi', ['Đại kiếp', 'Tại', 'Tiến độ', 'Hạn chót'], calamityRows),
      section('Tin Đồn & Cơ Mật', ['Nguồn', 'Nơi', 'Nội dung', 'Hạn'], [...letterRows, ...rumorRows]),
      section('Chiến Sự Bát Hoang', ['Mặt trận', 'Công', 'Thủ', 'Ngày giải'], warRows),
      section('Thương Hội Tranh Linh Lộ', ['Đối thủ', 'Hội', 'Linh thạch', 'Danh'], rivalRows),
      section('Mạng Lưới Mật Thám', ['Thành', 'Cấp', 'Ngày cài', 'Việc'], spyRows)
    ]
  };
}

function parseCommand(commandId) {
  const raw = String(commandId ?? '').trim();
  const index = raw.indexOf(':');
  if (index < 0) return { name: raw, arg: '' };
  return { name: raw.slice(0, index), arg: raw.slice(index + 1).trim() };
}

function assertQuantity(quantity) {
  if (quantity == null || quantity === '') return 1;
  const qty = Math.trunc(Number(quantity));
  if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
    throw new SimError('command.invalid', 'Số lượng phải từ 1 đến 20.');
  }
  return qty;
}

function findWar(world, warId) {
  const id = int(warId, 0);
  return world.wars.find((war) => int(war.id, 0) === id || String(war.id) === String(warId)) ?? null;
}

function findRival(world, rivalId) {
  const id = int(rivalId, 0);
  return world.rivals.find((rival) => int(rival.id, 0) === id || String(rival.id) === String(rivalId)) ?? null;
}

function findLetter(world, letterId) {
  const id = int(letterId, 0);
  return world.letters.find((letter) => int(letter.id, 0) === id || String(letter.id) === String(letterId)) ?? null;
}

function buyRumor(state, world, qty) {
  const room = MAX_RUMORS - world.rumors.length;
  if (room <= 0) throw new SimError('espionage.rumor_cap', 'Sổ tin đồn đã đủ mười hai phong. Hãy đợi tin cũ hết hạn.');
  const count = Math.min(qty, room);
  chargeLiquid(state, RUMOR_COST * count, 'ESPIONAGE.RUMOR', `Mua ${count} phong cơ mật ở tửu lâu`, 'society');
  const dayIndex = currentDay(state);
  const here = playerCityId(state);
  for (let index = 0; index < count; index += 1) {
    const kindCycle = (dayIndex + world.rumors.length + index) % 3;
    const kind = kindCycle === 0 && world.wars.length ? 'war' : kindCycle === 1 ? 'mystic' : 'price';
    if (kind === 'war') {
      const war = world.wars[(dayIndex + index) % world.wars.length];
      const entry = pushRumor(world, {
        dayIndex,
        cityId: war.targetCityId,
        kind,
        titleVi: `Cơ mật: ${cityName(war.targetCityId)} sắp thành lò lửa`,
        bodyVi: `Tai mắt tửu lâu xác nhận ${factionName(war.attackerId)} chưa rút quân. Đường vào ${cityName(war.targetCityId)} đầy trạm xét.`,
        impactHint: 'Tránh lộ này hoặc tiếp tế phe đang giữ thành.',
        expiresDay: dayIndex + 10
      });
      if (entry) enrichRumorIntel(state, entry);
    } else if (kind === 'mystic') {
      const realms = realmsNear(here);
      const realm = realms[(dayIndex + index) % realms.length];
      const cityId = isCityId(realm.anchorCitadelId) ? realm.anchorCitadelId : here;
      const entry = pushRumor(world, {
        dayIndex,
        cityId,
        kind,
        titleVi: `Cơ mật: ${realm.nameVi} hé cửa`,
        bodyVi: `${realm.nameVi} rung động gần ${cityName(cityId)}. ${realm.specialtyVi} có thể lộ trên tay khách hành hương.`,
        impactHint: 'Dị tượng đáng xem, chưa chắc đáng mua.',
        expiresDay: dayIndex + 10
      });
      if (entry) enrichRumorIntel(state, entry);
    } else {
      const nearby = citiesNear(here);
      const city = nearby[(here + index) % nearby.length];
      const isBoom = (dayIndex + city.id + index) % 2 === 0;
      const delta = isBoom ? 180 : -150;
      if (!state.cityMarketShocks) state.cityMarketShocks = {};
      state.cityMarketShocks[city.id] = {
        factorPermilleDelta: delta,
        reasonVi: isBoom ? `Khan hiếm ${city.primarySpecialtyVi}` : `Dư cung ${city.primarySpecialtyVi}`,
        expiresDay: dayIndex + 8
      };
      const entry = pushRumor(world, {
        dayIndex,
        cityId: city.id,
        kind: 'price',
        titleVi: `Cơ mật giá ${city.primarySpecialtyVi}`,
        bodyVi: isBoom
          ? `Tại ${city.nameVi}, ${city.primarySpecialtyVi} đang khan hiếm mạnh (+18% giá trong 8 ngày).`
          : `Tại ${city.nameVi}, ${city.primarySpecialtyVi} đang tồn kho xả rẻ (-15% giá trong 8 ngày).`,
        impactHint: isBoom ? 'Mang hàng tới bán lời.' : 'Tới thu gom giá mềm.',
        expiresDay: dayIndex + 8,
        claimDeltaPermille: delta
      });
      if (entry) enrichRumorIntel(state, entry);
    }
  }
  return { message: `Tửu lâu trao ${count} phong cơ mật. Túi nhẹ ${RUMOR_COST * count} linh thạch.`, daysAdvanced: 0 };
}

function deploySpy(state, world, cityId, qty) {
  if (!isCityId(cityId)) throw new SimError('espionage.city', 'Không có thành này để cài mắt.');
  const current = spyOf(world, cityId);
  const room = SPY_MAX_LEVEL - current.level;
  if (room <= 0) {
    throw new SimError('espionage.spy_max', `Lưới mật thám tại ${cityName(cityId)} đã tới cấp ${SPY_MAX_LEVEL}.`);
  }
  const steps = Math.min(qty, room);
  chargeLiquid(state, SPY_COST * steps, 'ESPIONAGE.SPY', `Cài mật thám tại ${cityName(cityId)}`, 'society');
  const level = current.level + steps;
  world.spies[int(cityId, 0)] = { level, placedDay: currentDay(state) };
  return {
    message: `Mật thám cấp ${level} đã nằm trong ${cityName(cityId)}. Phí ${SPY_COST * steps} linh thạch.`,
    daysAdvanced: 1
  };
}

function sabotageRival(state, world, rivalId, qty) {
  const rival = findRival(world, rivalId);
  if (!rival) throw new SimError('espionage.rival', 'Không thấy thương hội này trên linh lộ.');
  const spyLevel = spyOf(world, rival.cityId).level;
  const hasStrongSpy = spyLevel >= 2;
  const unitCost = hasStrongSpy ? Math.round(SABOTAGE_COST * 0.5) : SABOTAGE_COST;
  chargeLiquid(state, unitCost * qty, 'ESPIONAGE.SABOTAGE', `Cắt linh lộ của ${rival.nameVi}`, 'society');
  const dayIndex = currentDay(state);
  const mult = hasStrongSpy ? 1.5 : 1;
  const cashCut = Math.round((80 + ((dayIndex + int(rival.id, 1) * 19) % 201)) * qty * mult);
  const fameCut = Math.round((5 + ((dayIndex * 3 + int(rival.id, 1)) % 11)) * qty * mult);
  rival.cash = clampInt(int(rival.cash, 0) - cashCut, 0, RIVAL_CASH_MAX);
  rival.fame = clampInt(int(rival.fame, 0) - fameCut, 0, RIVAL_FAME_MAX);
  recordKarmaAction(state, {
    sinDelta: 2 * qty,
    reasonVi: `Phá hàng của ${rival.nameVi} giữa đường`,
    delayDays: 8
  });
  return {
    message: `${rival.nameVi} mất ${cashCut} linh thạch và ${fameCut} danh. Ác nghiệp đã gieo. Phí ${SABOTAGE_COST * qty} linh thạch.`,
    daysAdvanced: 1
  };
}

function aidWar(state, world, warId, qty) {
  const war = findWar(world, warId);
  if (!war) throw new SimError('espionage.war', 'Mặt trận này đã tan hoặc không có trong sổ.');
  chargeLiquid(state, AID_COST * qty, 'ESPIONAGE.AID', `Tiếp tế chiến sự ${cityName(war.targetCityId)}`, 'society');
  const sectId = int(state.court?.sectId, 0);
  const helpAttacker = sectId === int(war.attackerId, 0);
  const sideId = helpAttacker ? war.attackerId : war.defenderId;
  const side = statsOf(world, sideId);
  const dayIndex = currentDay(state);
  const troops = (450 + ((dayIndex + int(war.id, 1)) % 250)) * qty;
  side.troops = clampInt(side.troops + troops, TROOP_MIN, TROOP_MAX);
  side.morale = clampInt(side.morale + qty, MORALE_MIN, MORALE_MAX);
  war.strength = helpAttacker
    ? clampInt(int(war.strength, 30) + 6 * qty, 1, 100)
    : clampInt(int(war.strength, 30) - 8 * qty, 12, 100);
  if (state.player) state.player.fame = clampInt(int(state.player.fame, 0) + 6 * qty, 0, 20000);
  recordKarmaAction(state, {
    virtueDelta: 2 * qty,
    reasonVi: helpAttacker
      ? `Nghĩa viện ${factionName(war.attackerId)} trên đường đánh ${cityName(war.targetCityId)}`
      : `Tiếp tế ${factionName(war.defenderId)} giữ ${cityName(war.targetCityId)}`,
    delayDays: 8
  });
  const sideName = factionName(sideId);
  return {
    message: `${sideName} nhận tiếp tế, thêm ${troops} quân. Danh tiếng tăng. Phí ${AID_COST * qty} linh thạch.`,
    daysAdvanced: 1
  };
}

function claimLetter(state, world, letterId) {
  const letter = findLetter(world, letterId);
  if (!letter) throw new SimError('espionage.letter', 'Không còn bức thư này trong túi.');
  if (letter.claimed) throw new SimError('espionage.letter_claimed', 'Quà trong thư đã nhận từ trước.');
  const hero = findHero(letter.senderNpcId);
  const sender = hero?.nameVi || letter.senderNameVi || 'cố nhân';
  const gift = clampInt(letter.giftCash, 0, 500);
  if (gift > 0) payLiquid(state, gift, 'ESPIONAGE.LETTER', `Quà thư của ${sender}`, 'society');
  letter.claimed = true;
  letter.read = true;
  return { message: `Thư của ${sender} đã mở. ${gift > 0 ? `Túi thêm ${gift} linh thạch.` : 'Không có quà kèm theo.'}`, daysAdvanced: 0 };
}

function claimAllLetters(state, world) {
  const unclaimed = world.letters.filter((l) => !l.claimed);
  if (!unclaimed.length) throw new SimError('espionage.letter_none', 'Không có thư nào chưa nhận quà.');
  let totalGift = 0;
  for (const letter of unclaimed) {
    const gift = clampInt(letter.giftCash, 0, 500);
    if (gift > 0) {
      totalGift += gift;
    }
    letter.claimed = true;
    letter.read = true;
  }
  if (totalGift > 0) {
    payLiquid(state, totalGift, 'ESPIONAGE.LETTER_ALL', `Nhận quà từ ${unclaimed.length} bức thư`, 'society');
  }
  return { message: `Đã nhận quà từ ${unclaimed.length} bức thư (${totalGift} linh thạch).`, daysAdvanced: 0 };
}

export function executeEspionageCommand(state, commandId, quantity = 1, options = {}) {
  const world = ensureCollections(state);
  const qty = assertQuantity(quantity);
  const { name, arg } = parseCommand(commandId);
  if (name === 'buy_rumor') return buyRumor(state, world, qty);
  if (name === 'verify_intel') return verifyIntelRumor(state, arg, { awardGuildXpFn: awardGuildXp });
  if (name === 'deploy_spy') return deploySpy(state, world, int(arg, 0), qty);
  if (name === 'sabotage_rival') return sabotageRival(state, world, arg, qty);
  if (name === 'aid_war') return aidWar(state, world, arg, qty);
  if (name === 'claim_letter') return claimLetter(state, world, arg);
  if (name === 'claim_all_letters') return claimAllLetters(state, world);
  if (name === 'help_npc_bt') return helpNpcBreakthrough(state, arg);
  if (name === 'calamity') return supportGrandCalamity(state, arg.replace(/^support:/, ''), options);
  throw new SimError('espionage.unknown', 'Lệnh này không có trong sổ tình báo.');
}

export function previewEspionageCommand(state, commandId, quantity = 1) {
  const world = ensureCollections(state);
  let qty = 1;
  try {
    qty = assertQuantity(quantity);
  } catch (error) {
    return error instanceof Error ? error.message : 'Số lượng không hợp lệ.';
  }
  const { name, arg } = parseCommand(commandId);
  if (name === 'buy_rumor') {
    const room = MAX_RUMORS - world.rumors.length;
    const count = Math.max(0, Math.min(qty, room));
    if (count <= 0) return 'Sổ tin đã đầy mười hai phong, chưa mua thêm được.';
    return `Mua ${count} phong cơ mật ở tửu lâu, tốn ${RUMOR_COST * count} linh thạch.`;
  }
  if (name === 'verify_intel') return `Kiểm chứng cơ mật: ${previewVerifyIntel(state, arg)}.`;
  if (name === 'deploy_spy') {
    const cityId = int(arg, 0);
    if (!isCityId(cityId)) return 'Không có thành này trên bản đồ tình báo.';
    const spy = spyOf(world, cityId);
    if (spy.level >= SPY_MAX_LEVEL) return `Mật thám tại ${cityName(cityId)} đã tới cấp ${SPY_MAX_LEVEL}.`;
    const steps = Math.min(qty, SPY_MAX_LEVEL - spy.level);
    return `Cài mật thám cấp ${spy.level + steps} tại ${cityName(cityId)}, tốn ${SPY_COST * steps} linh thạch.`;
  }
  if (name === 'sabotage_rival') {
    const rival = findRival(world, arg);
    if (!rival) return 'Không thấy thương hội này.';
    return `Cắt linh lộ của ${rival.nameVi}, tốn ${SABOTAGE_COST * qty} linh thạch, gieo ác nghiệp.`;
  }
  if (name === 'aid_war') {
    const war = findWar(world, arg);
    if (!war) return 'Mặt trận này không còn.';
    return `Tiếp tế mặt trận ${cityName(war.targetCityId)}, tốn ${AID_COST * qty} linh thạch, tăng danh và thiện nghiệp.`;
  }
  if (name === 'claim_letter') {
    const letter = findLetter(world, arg);
    if (!letter) return 'Không còn bức thư này.';
    if (letter.claimed) return 'Quà thư đã nhận rồi.';
    const sender = findHero(letter.senderNpcId)?.nameVi || letter.senderNameVi;
    return `Mở thư của ${sender}, nhận ${int(letter.giftCash, 0)} linh thạch.`;
  }
  if (name === 'claim_all_letters') return 'Mở toàn bộ thư cố nhân chưa nhận quà trong một lần.';
  if (name === 'help_npc_bt') return 'Hộ pháp giúp danh sĩ độ kiếp (+35 Ân Tình, +20 Hảo Cảm, +30 Danh & 1 Thanh Tâm Đan).';
  if (name === 'calamity') return 'Góp sức đẩy lùi Đại Kiếp đang đe dọa Cửu Châu (+Danh, +Công đức, +EXP công hội).';
  return 'Lệnh không có trong sổ tình báo.';
}

