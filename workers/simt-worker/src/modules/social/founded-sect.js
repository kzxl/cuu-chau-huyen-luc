/** Player-founded personal sect (Khai Sơn Lập Tông): seat, disciples, teaching, duties, store, and upgrades. */
import { SimError, ensureWorldSimState } from '../../core/state.js';
import { CITIES, CULTIVATION_TIERS, FACTIONS, GATE_RANKS, findCity } from '../../core/world-data.js';
import { findItem } from '../economy-data.js';
import { ensureInitialGates, gateGrade } from '../gates.js';
import { findDaoPath } from '../character-data.js';
import { findLocalNpc, localNpcsForCity } from '../local-npcs.js';
import {
  addFame,
  addFatigue,
  assertCanExert,
  chronicleNow,
  command,
  detail,
  ensureCharacter,
  foundedSectOf,
  linhThach,
  resolvePlayerSect,
  row,
  section,
  spendLinhThach,
  PLAYER_SECT_ID,
} from '../character/shared.js';
import { addBag } from './npc-directory.js';

const FOUND_FEE = 2000;
const FOUND_FAME = 450;
const FOUND_REALM = 3;
const ENLIST_FEE = 80;
const SECT_MAX_LEVEL = 5;
const HUNT_ITEM_ID = 5;
const PATH_SECT_NAMES = Object.freeze({
  sword: 'Kiếm Tâm Tông',
  alchemy: 'Đan Hà Các',
  merchant: 'Vạn Bảo Minh',
  formation: 'Kỳ Môn Trận Tông',
  forging: 'Thần Binh Các',
  talisman: 'Linh Phù Môn',
  beast: 'Vạn Thú Cốc',
  body: 'Kim Cang Môn',
});

function cleanSectName(value) {
  return String(value ?? '').replace(/[:\s]+/g, ' ').trim().slice(0, 16);
}

function sectNameTaken(nameVi) {
  const key = nameVi.toLocaleLowerCase('vi');
  return FACTIONS.some((faction) => faction.nameVi.toLocaleLowerCase('vi') === key);
}

function discoveredCityIds(state) {
  const sim = ensureWorldSimState(state);
  const ids = new Set((sim.discoveredCityIds || []).map(Number));
  if (state.player?.currentCityId) ids.add(Number(state.player.currentCityId));
  return ids;
}

export function sectLevel(founded) {
  return Math.max(1, Math.min(SECT_MAX_LEVEL, Math.trunc(founded?.level ?? 1)));
}

export function discipleCap(founded) {
  return 3 + sectLevel(founded);
}

export function sectUpkeepCost(founded) {
  const disciples = Array.isArray(founded?.disciples) ? founded.disciples.length : 0;
  return 30 * sectLevel(founded) + 20 * disciples;
}

function upgradeBill(founded) {
  const next = sectLevel(founded) + 1;
  return { level: next, stones: 250 * next, contribution: 15 * next };
}

export function ensureFoundedBooks(founded) {
  if (!founded) return founded;
  founded.level = sectLevel(founded);
  founded.contribution = Math.max(0, Math.trunc(founded.contribution ?? 0));
  founded.unpaidMonths = Math.max(0, Math.trunc(founded.unpaidMonths ?? 0));
  if (!founded.store || typeof founded.store !== 'object') founded.store = {};
  if (!Array.isArray(founded.disciples)) founded.disciples = [];
  for (const disciple of founded.disciples) {
    disciple.loyalty = Math.max(0, Math.min(100, Math.trunc(disciple.loyalty ?? 60)));
    if (disciple.duty != null && typeof disciple.duty !== 'object') disciple.duty = null;
  }
  return founded;
}

function storeQty(founded, itemId) {
  return Math.max(0, Math.trunc(founded.store?.[itemId] ?? founded.store?.[String(itemId)] ?? 0));
}

function addStore(founded, itemId, delta) {
  const next = storeQty(founded, itemId) + Math.trunc(delta);
  if (next <= 0) {
    delete founded.store[itemId];
    delete founded.store[String(itemId)];
  } else {
    founded.store[itemId] = next;
  }
}

export function disciplesOf(state) {
  const founded = ensureFoundedBooks(foundedSectOf(state));
  if (!founded) return [];
  return founded.disciples;
}

function idleDisciples(state) {
  return disciplesOf(state).filter((disciple) => !disciple.duty);
}

function openGates(state) {
  ensureInitialGates(state);
  const dayNow = state.clock?.dayIndex ?? 0;
  return (state.worldSim?.gates ?? []).filter((gate) => !gate.cleared && dayNow < (gate.expiresDay ?? dayNow + 1));
}

function discipleReady(disciple, gate) {
  const realm = disciple.realmTier ?? 0;
  const need = gate.minRealmTier ?? gateGrade(gate.rank).realmTier;
  return realm >= need || ((disciple.taught?.length ?? 0) > 0 && realm + 1 >= need);
}

function settleDuty(state, founded, disciple, duty) {
  disciple.duty = null;
  if (duty.kind === 'hunt') {
    founded.contribution += 6;
    addStore(founded, HUNT_ITEM_ID, 1);
    disciple.progress = Math.trunc(disciple.progress ?? 0) + 4;
    disciple.loyalty = Math.min(100, (disciple.loyalty ?? 60) + 1);
    chronicleNow(state, `hunt:${disciple.id}:${duty.returnDay}`, 'Đệ tử săn đồ', `${disciple.nameVi} mang về ${findItem(HUNT_ITEM_ID)?.nameVi ?? 'vật phẩm'} cho ${founded.nameVi}. Cống hiến +6.`);
    return;
  }
  const gate = (state.worldSim?.gates ?? []).find((item) => String(item.id) === String(duty.gateId) && !item.cleared);
  if (!gate) {
    disciple.loyalty = Math.max(0, (disciple.loyalty ?? 60) - 5);
    chronicleNow(state, `farm:${disciple.id}:${duty.returnDay}`, 'Liệt phùng đã tắt', `${disciple.nameVi} về tay không vì ${duty.titleVi ?? 'liệt phùng'} không còn.`);
    return;
  }
  const meta = GATE_RANKS[gate.rank] ?? GATE_RANKS.E;
  const ready = discipleReady(disciple, gate);
  const gain = ready ? 8 + (meta.danger ?? 1) * 3 : 3;
  founded.contribution += gain;
  disciple.progress = Math.trunc(disciple.progress ?? 0) + (ready ? 8 : 3);
  if (ready) {
    addStore(founded, meta.coreItemId, 1);
    disciple.loyalty = Math.min(100, (disciple.loyalty ?? 60) + 2);
    chronicleNow(state, `farm:${disciple.id}:${duty.returnDay}`, 'Đệ tử farm liệt phùng', `${disciple.nameVi} farm ${gate.titleVi}, mang về ${findItem(meta.coreItemId)?.nameVi ?? 'yêu hạch'}. Cống hiến +${gain}.`);
  } else {
    disciple.loyalty = Math.max(0, (disciple.loyalty ?? 60) - 6);
    chronicleNow(state, `farm:${disciple.id}:${duty.returnDay}`, 'Đệ tử về tay không đủ', `${disciple.nameVi} chưa kham ${gate.titleVi}. Cống hiến +${gain}, trung thành giảm.`);
  }
}

export function tickSectDuties(state, dayIndex) {
  const founded = ensureFoundedBooks(foundedSectOf(state));
  if (!founded) return;
  const day = Math.trunc(dayIndex ?? state.clock?.dayIndex ?? 0);
  for (const disciple of [...founded.disciples]) {
    if (disciple.duty && day >= Math.trunc(disciple.duty.returnDay ?? 0)) settleDuty(state, founded, disciple, disciple.duty);
  }
}

export function tickSectUpkeep(state, monthKey) {
  const founded = ensureFoundedBooks(foundedSectOf(state));
  if (!founded || founded.lastUpkeepMonthKey === monthKey) return;
  founded.lastUpkeepMonthKey = monthKey;
  const cost = sectUpkeepCost(founded);
  if ((state.ledger?.liquid ?? 0) >= cost) {
    spendLinhThach(state, cost, 'court.upkeep', `Duy trì ${founded.nameVi}`);
    founded.unpaidMonths = 0;
    chronicleNow(state, `upkeep:${monthKey}`, 'Duy trì sơn môn', `${founded.nameVi} chi ${cost} linh thạch nuôi sơn môn tháng này.`);
    return;
  }
  founded.unpaidMonths += 1;
  for (const disciple of founded.disciples) disciple.loyalty = Math.max(0, (disciple.loyalty ?? 60) - 12);
  const left = founded.disciples.filter((disciple) => disciple.loyalty <= 0).map((disciple) => disciple.nameVi);
  founded.disciples = founded.disciples.filter((disciple) => disciple.loyalty > 0);
  chronicleNow(
    state,
    `upkeep-miss:${monthKey}`,
    'Sơn môn thiếu duy trì',
    `${founded.nameVi} không đủ ${cost} linh thạch. Đệ tử giảm trung thành${left.length ? `, ${left.join(', ')} rời sơn môn` : ''}.`,
  );
}

export function tickSectDisciples(state) {
  const founded = foundedSectOf(state);
  if (!founded) return;
  const cap = Math.max(0, (state.cultivation?.realmTier ?? 0) - 1);
  for (const disciple of disciplesOf(state)) {
    disciple.progress = Math.trunc(disciple.progress ?? 0) + 6 + (disciple.taught?.length ?? 0) * 2;
    if (disciple.progress >= 24 && (disciple.realmTier ?? 0) < cap) {
      disciple.progress -= 24;
      disciple.realmTier = (disciple.realmTier ?? 0) + 1;
    }
  }
}

export function foundedSectChoices(state) {
  const player = cleanSectName(state.player?.name) || 'Vô Danh';
  const path = findDaoPath(state.cultivation?.daoPath);
  const city = findCity(state.player?.currentCityId);
  return [
    { code: 'name', nameVi: cleanSectName(`${player} Tông`) },
    { code: 'path', nameVi: cleanSectName(PATH_SECT_NAMES[path?.code] || `${player} Đạo Tông`) },
    { code: 'seat', nameVi: cleanSectName(city ? `${city.nameVi} Sơn Môn` : 'Sơn Môn Vô Danh') },
  ];
}

export function foundingGaps(state) {
  const fame = state.player?.fame ?? 0;
  const realm = state.cultivation?.realmTier ?? 0;
  const liquid = state.ledger?.liquid ?? 0;
  const realmName = CULTIVATION_TIERS.find((tier) => tier.tier === FOUND_REALM)?.nameVi ?? 'Kim Đan';
  return [
    realm < FOUND_REALM && `cảnh giới ${realmName}`,
    fame < FOUND_FAME && `${FOUND_FAME - fame} danh`,
    liquid < FOUND_FEE && `${FOUND_FEE - Math.max(0, Math.trunc(liquid))} linh thạch`,
  ].filter(Boolean);
}

export function foundingView(state) {
  const here = Number(state.player?.currentCityId ?? 1);
  const known = discoveredCityIds(state);
  const cities = CITIES.filter((city) => known.has(city.id)).map((city) => ({
    id: city.id,
    nameVi: city.nameVi,
    here: city.id === here,
  }));
  cities.sort((a, b) => Number(b.here) - Number(a.here) || a.nameVi.localeCompare(b.nameVi, 'vi'));
  return {
    fee: FOUND_FEE,
    seatCityId: here,
    suggestions: foundedSectChoices(state).map((choice) => choice.nameVi),
    cities,
  };
}

export function foundingSection(state) {
  const here = Number(state.player?.currentCityId ?? 1);
  const city = findCity(here);
  const rows = foundedSectChoices(state).map((choice) => ({
    ...row(
      [choice.nameVi, city?.nameVi ?? 'Thành này', linhThach(FOUND_FEE)],
      [command(`found:${here}:${choice.nameVi}`, 'Khai lập tông môn', 'Primary', linhThach(FOUND_FEE))],
      {
        title: choice.nameVi,
        rarityHint: 'epic',
        focusCityId: here,
        details: [
          detail('Sơn môn', city?.nameVi ?? ''),
          detail('Phí khai sơn', linhThach(FOUND_FEE)),
          detail('Sau khi lập', 'Rời đại tông. Đệ tử sẽ được thu tại sơn môn.'),
        ],
      },
    ),
  }));
  return section('Khai sơn lập tông', ['Tên', 'Sơn môn', 'Phí'], rows);
}

export function mountainSection(state) {
  const founded = ensureFoundedBooks(foundedSectOf(state));
  const city = findCity(founded.cityId);
  const atSeat = Number(state.player?.currentCityId) === Number(founded.cityId);
  const skills = state.social?.learnedSkills ?? [];
  const dayNow = state.clock?.dayIndex ?? 0;
  const bill = sectLevel(founded) < SECT_MAX_LEVEL ? upgradeBill(founded) : null;
  const upgrade = bill && atSeat
    ? [command('upgrade', `Nâng cấp ${bill.level}`, 'Primary', `${linhThach(bill.stones)} · ${bill.contribution} cống`)]
    : [];
  const discipleRows = disciplesOf(state).map((disciple) => {
    const away = disciple.duty;
    const left = away ? Math.max(0, Math.trunc(away.returnDay ?? dayNow) - dayNow) : 0;
    const teach = atSeat && !away
      ? skills.filter((skill) => !(disciple.taught || []).includes(skill.code)).slice(0, 2)
        .map((skill) => command(`teach:${disciple.id}:${skill.code}`, `Dạy ${skill.nameVi}`, 'Secondary', '1 ngày'))
      : [];
    const hunt = !away ? [command(`forage:${disciple.id}`, 'Săn đồ cống', 'Secondary', '2 ngày')] : [];
    const realm = CULTIVATION_TIERS.find((tier) => tier.tier === (disciple.realmTier ?? 0))?.nameVi ?? 'Phàm Nhân';
    const dutyVi = away
      ? (away.kind === 'hunt' ? `Đang săn, còn ${left} ngày` : `Đang farm ${away.titleVi ?? 'liệt phùng'}, còn ${left} ngày`)
      : 'Đang ở sơn môn';
    return row([
      disciple.nameVi,
      realm,
      String(disciple.loyalty ?? 60),
    ], [...hunt, ...teach], {
      title: disciple.nameVi,
      details: [
        detail('Việc', dutyVi),
        detail('Đã học', (disciple.taught || []).length ? `${disciple.taught.length} khẩu quyết` : 'Chưa được dạy'),
        detail('Trung thành', String(disciple.loyalty ?? 60)),
      ],
      flag: away ? { text: dutyVi, tone: 'warn' } : null,
    });
  });
  return section('Sơn môn', ['Người', 'Cảnh giới', 'Trung thành'], [
    row([founded.nameVi, `Cấp ${sectLevel(founded)}`, city?.nameVi ?? 'Chưa rõ'], upgrade, {
      title: founded.nameVi,
      rarityHint: 'legendary',
      focusCityId: founded.cityId,
      details: [
        detail('Lai lịch', resolvePlayerSect(state)?.descVi ?? ''),
        detail('Cống hiến', String(founded.contribution ?? 0)),
        detail('Duy trì tháng', linhThach(sectUpkeepCost(founded))),
        detail('Chỗ đệ tử', `${disciplesOf(state).length}/${discipleCap(founded)}`),
      ],
      flag: founded.unpaidMonths > 0
        ? { text: 'Thiếu duy trì', tone: 'danger' }
        : { text: atSeat ? 'Đang ở sơn môn' : 'Sơn môn', tone: 'good' },
    }),
    ...discipleRows,
  ]);
}

export function gateDutySection(state) {
  const idle = idleDisciples(state);
  const rows = openGates(state).map((gate) => {
    const grade = gateGrade(gate.rank);
    const days = 2 + (gate.danger ?? GATE_RANKS[gate.rank]?.danger ?? 1);
    const commands = idle.map((disciple) => command(
      `farm:${disciple.id}:${gate.id}`,
      `Cho ${disciple.nameVi} đi`,
      discipleReady(disciple, gate) ? 'Primary' : 'Secondary',
      `${days} ngày`,
    ));
    return row([
      gate.titleVi,
      grade.titleVi,
      gate.anchorCityNameVi,
      `${Math.max(0, (gate.expiresDay ?? 0) - (state.clock?.dayIndex ?? 0))} ngày`,
    ], commands, {
      title: gate.titleVi,
      details: [
        detail('Hợp cảnh', grade.realmVi),
        detail('Đệ tử rảnh', idle.length ? idle.map((disciple) => disciple.nameVi).join(', ') : 'Không còn ai rảnh'),
      ],
    });
  });
  return { ...section('Liệt phùng cho đệ tử', ['Liệt phùng', 'Giai', 'Gần thành', 'Còn'], rows), isHiddenWhenEmpty: true };
}

export function storeSection(state) {
  const founded = ensureFoundedBooks(foundedSectOf(state));
  const atSeat = Number(state.player?.currentCityId) === Number(founded.cityId);
  const rows = Object.entries(founded.store ?? {}).flatMap(([itemId, quantity]) => {
    const count = Math.trunc(Number(quantity) || 0);
    if (count <= 0) return [];
    const item = findItem(Number(itemId));
    return [row(
      [item?.nameVi ?? `Vật phẩm ${itemId}`, String(count)],
      atSeat ? [command(`withdraw:${itemId}`, 'Lấy về túi', 'Secondary')] : [],
      { title: item?.nameVi ?? `Vật phẩm ${itemId}`, details: [detail('Trong kho', String(count))] },
    )];
  });
  return { ...section('Kho tông', ['Vật phẩm', 'Số'], rows), isHiddenWhenEmpty: true };
}

export function contributeSection(state) {
  const founded = foundedSectOf(state);
  if (!founded) return { ...section('Cống hiến', ['Vật phẩm', 'Số', 'Cống'], []), isHiddenWhenEmpty: true };
  const cityId = state.player?.currentCityId ?? 1;
  const rows = Object.entries(state.bag?.[cityId] ?? {}).flatMap(([itemId, quantity]) => {
    const count = Math.trunc(Number(quantity) || 0);
    if (count <= 0) return [];
    const item = findItem(Number(itemId));
    if (!item) return [];
    const gain = Math.max(2, Math.round((item?.basePrice ?? 10) / 10));
    return [row(
      [item?.nameVi ?? `Vật phẩm ${itemId}`, String(count), String(gain)],
      [command(`contribute:${itemId}`, 'Cống 1', 'Secondary', `+${gain} cống`)],
      { title: item?.nameVi ?? `Vật phẩm ${itemId}`, details: [detail('Cống một món', `+${gain}`)] },
    )];
  });
  return { ...section('Cống hiến', ['Vật phẩm', 'Trong túi', 'Cống'], rows), isHiddenWhenEmpty: true };
}

export function recruitSection(state) {
  const founded = foundedSectOf(state);
  const atSeat = Number(state.player?.currentCityId) === Number(founded.cityId);
  const taken = new Set(disciplesOf(state).map((disciple) => Number(disciple.id)));
  const full = disciplesOf(state).length >= discipleCap(founded);
  const rows = !atSeat || full
    ? []
    : localNpcsForCity(founded.cityId)
      .filter((person) => !person.isGovernor && !taken.has(person.id))
      .map((person) => row(
        [person.nameVi, person.titleVi, linhThach(ENLIST_FEE)],
        [command(`enlist:${person.id}`, 'Thu làm đệ tử', 'Primary', linhThach(ENLIST_FEE))],
        { title: person.nameVi, details: [detail('Lai lịch', person.bioVi ?? person.titleVi)] },
      ));
  return { ...section('Thu đệ tử', ['Người', 'Thân phận', 'Lễ nhập môn'], rows), isHiddenWhenEmpty: true };
}

function resolveFoundingChoice(state, raw) {
  const text = String(raw ?? '').trim();
  const preset = foundedSectChoices(state).find((item) => item.code === text);
  if (preset) return { nameVi: preset.nameVi, cityId: Number(state.player?.currentCityId ?? 1) };
  const split = text.indexOf(':');
  if (split < 0) return null;
  return { cityId: Number(text.slice(0, split)), nameVi: cleanSectName(text.slice(split + 1)) };
}

export function foundSect(state, choiceCode) {
  ensureCharacter(state);
  if (foundedSectOf(state)) {
    throw new SimError('court.sect_exists', `Ngươi đã khai ${state.court.founded.nameVi}.`);
  }
  const gaps = foundingGaps(state);
  if (gaps.length > 0) {
    throw new SimError('court.found_denied', `Chưa đủ để khai sơn: thiếu ${gaps.join(', ')}.`);
  }
  const choice = resolveFoundingChoice(state, choiceCode);
  const nameVi = cleanSectName(choice?.nameVi);
  if (!choice || nameVi.length < 2) throw new SimError('court.unknown_name', 'Tên tông môn cần từ 2 đến 16 chữ.');
  if (sectNameTaken(nameVi)) throw new SimError('court.name_taken', `${nameVi} đã là tên một đại tông.`);
  const city = findCity(choice.cityId);
  if (!city || !discoveredCityIds(state).has(city.id)) {
    throw new SimError('court.unknown_seat', 'Chưa rõ thành để đặt sơn môn.');
  }
  if (Number(state.player?.currentCityId) !== city.id) {
    throw new SimError('court.seat_away', `Hãy tới ${city.nameVi} để khai sơn.`);
  }
  const previous = resolvePlayerSect(state);
  spendLinhThach(state, FOUND_FEE, 'court.found', `Khai sơn ${nameVi}`);
  state.court.founded = {
    nameVi,
    cityId: city.id,
    foundedDay: state.clock?.dayIndex ?? 0,
    element: 'hư',
    disciples: [],
    level: 1,
    contribution: 0,
    store: {},
    unpaidMonths: 0,
    lastUpkeepMonthKey: '',
    descVi: `Sơn môn do ngươi khai lập tại ${city.nameVi}.`,
  };
  state.court.sectId = PLAYER_SECT_ID;
  state.court.officeRank = 6;
  addFame(state, 20);
  chronicleNow(state, `found:${city.id}:${state.clock.dayIndex}`, 'Khai sơn', `Rời ${previous?.nameVi ?? 'chỗ cũ'}, lập ${nameVi} tại ${city.nameVi}.`);
  return { message: `Ngươi khai sơn, lập ${nameVi} tại ${city.nameVi}. Rời ${previous?.nameVi ?? 'đại tông'}.`, daysAdvanced: 0 };
}

export function enlistDisciple(state, npcId) {
  ensureCharacter(state);
  const founded = foundedSectOf(state);
  if (!founded) throw new SimError('court.no_sect', 'Hãy khai sơn trước khi thu đệ tử.');
  if (Number(state.player?.currentCityId) !== Number(founded.cityId)) {
    throw new SimError('court.seat_away', 'Hãy về sơn môn để thu đệ tử.');
  }
  const person = findLocalNpc(npcId);
  if (!person || person.cityId !== founded.cityId || person.isGovernor) {
    throw new SimError('court.unknown_disciple', 'Người này không thể nhập sơn môn.');
  }
  const disciples = disciplesOf(state);
  if (disciples.some((disciple) => Number(disciple.id) === person.id)) {
    throw new SimError('court.already_disciple', `${person.nameVi} đã là đệ tử.`);
  }
  if (disciples.length >= discipleCap(founded)) {
    throw new SimError('court.disciple_full', `Sơn môn chỉ nhận ${discipleCap(founded)} đệ tử.`);
  }
  spendLinhThach(state, ENLIST_FEE, 'court.enlist', `Thu ${person.nameVi} làm đệ tử`);
  disciples.push({
    id: person.id,
    nameVi: person.nameVi,
    titleVi: person.titleVi,
    loyalty: 60,
    realmTier: 0,
    progress: 0,
    taught: [],
    joinedDay: state.clock?.dayIndex ?? 0,
  });
  chronicleNow(state, `enlist:${person.id}:${state.clock.dayIndex}`, 'Thu đệ tử', `${person.nameVi} nhập ${founded.nameVi}.`);
  return { message: `${person.nameVi} nhập ${founded.nameVi}.`, daysAdvanced: 0 };
}

export function teachDisciple(state, raw) {
  ensureCharacter(state);
  const founded = foundedSectOf(state);
  if (!founded) throw new SimError('court.no_sect', 'Hãy khai sơn trước khi dạy đệ tử.');
  if (Number(state.player?.currentCityId) !== Number(founded.cityId)) {
    throw new SimError('court.seat_away', 'Hãy về sơn môn để dạy đệ tử.');
  }
  const [idText, skillCode] = String(raw ?? '').split(':');
  const disciple = disciplesOf(state).find((item) => String(item.id) === String(idText));
  if (!disciple) throw new SimError('court.unknown_disciple', 'Không có đệ tử ấy trong sơn môn.');
  if (disciple.duty) throw new SimError('court.disciple_away', `${disciple.nameVi} đang đi việc, chưa về sơn môn.`);
  const skill = (state.social?.learnedSkills ?? []).find((item) => String(item.code) === String(skillCode));
  if (!skill) throw new SimError('court.unknown_skill', 'Ngươi chưa học khẩu quyết ấy.');
  disciple.taught ??= [];
  if (disciple.taught.includes(skill.code)) {
    throw new SimError('court.skill_taught', `${disciple.nameVi} đã học ${skill.nameVi}.`);
  }
  assertCanExert(state);
  disciple.taught.push(skill.code);
  disciple.loyalty = Math.min(100, (disciple.loyalty ?? 60) + 4);
  disciple.progress = Math.trunc(disciple.progress ?? 0) + 8;
  addFatigue(state, 3);
  return { message: `Ngươi truyền ${skill.nameVi} cho ${disciple.nameVi}.`, daysAdvanced: 1 };
}

function requireFounded(state) {
  ensureCharacter(state);
  const founded = ensureFoundedBooks(foundedSectOf(state));
  if (!founded) throw new SimError('court.no_sect', 'Hãy khai sơn trước.');
  return founded;
}

function requireIdleDisciple(state, npcId) {
  const disciple = disciplesOf(state).find((item) => String(item.id) === String(npcId));
  if (!disciple) throw new SimError('court.unknown_disciple', 'Không có đệ tử ấy trong sơn môn.');
  if (disciple.duty) throw new SimError('court.disciple_away', `${disciple.nameVi} đang đi việc, chưa về sơn môn.`);
  return disciple;
}

export function upgradeSect(state) {
  const founded = requireFounded(state);
  if (Number(state.player?.currentCityId) !== Number(founded.cityId)) {
    throw new SimError('court.seat_away', 'Hãy về sơn môn để nâng cấp.');
  }
  if (sectLevel(founded) >= SECT_MAX_LEVEL) throw new SimError('court.sect_max', `${founded.nameVi} đã đạt cấp ${SECT_MAX_LEVEL}.`);
  const bill = upgradeBill(founded);
  if ((founded.contribution ?? 0) < bill.contribution) {
    throw new SimError('court.contribution', `Cần ${bill.contribution} cống hiến, hiện có ${founded.contribution ?? 0}.`);
  }
  spendLinhThach(state, bill.stones, 'court.upgrade', `Nâng ${founded.nameVi} lên cấp ${bill.level}`);
  founded.contribution -= bill.contribution;
  founded.level = bill.level;
  chronicleNow(state, `upgrade:${bill.level}:${state.clock?.dayIndex ?? 0}`, 'Nâng cấp sơn môn', `${founded.nameVi} lên cấp ${bill.level}, nhận thêm chỗ đệ tử.`);
  return { message: `${founded.nameVi} lên cấp ${bill.level}. Chỗ đệ tử ${discipleCap(founded)}.`, daysAdvanced: 0 };
}

export function sendDiscipleToGate(state, raw) {
  requireFounded(state);
  const [idText, gateId] = String(raw ?? '').split(':');
  const disciple = requireIdleDisciple(state, idText);
  const gate = openGates(state).find((item) => String(item.id) === String(gateId));
  if (!gate) throw new SimError('court.gate_gone', 'Liệt phùng ấy không còn mở.');
  const days = 2 + (gate.danger ?? GATE_RANKS[gate.rank]?.danger ?? 1);
  disciple.duty = {
    kind: 'gate',
    gateId: gate.id,
    titleVi: gate.titleVi,
    returnDay: (state.clock?.dayIndex ?? 0) + days,
  };
  return { message: `${disciple.nameVi} đi farm ${gate.titleVi}, về sau ${days} ngày.`, daysAdvanced: 0 };
}

export function sendDiscipleHunting(state, npcId) {
  requireFounded(state);
  const disciple = requireIdleDisciple(state, npcId);
  disciple.duty = { kind: 'hunt', returnDay: (state.clock?.dayIndex ?? 0) + 2 };
  return { message: `${disciple.nameVi} đi săn vật phẩm cống hiến, về sau 2 ngày.`, daysAdvanced: 0 };
}

export function contributeToSect(state, itemId) {
  const founded = requireFounded(state);
  const id = Math.trunc(Number(itemId));
  const item = findItem(id);
  if (!item) throw new SimError('court.unknown_item', 'Không có vật phẩm ấy.');
  const cityId = state.player?.currentCityId ?? 1;
  addBag(state, cityId, id, -1);
  addStore(founded, id, 1);
  const gain = Math.max(2, Math.round((item.basePrice ?? 10) / 10));
  founded.contribution += gain;
  return { message: `Cống 1 ${item.nameVi} cho ${founded.nameVi}. Cống hiến +${gain}.`, daysAdvanced: 0 };
}

export function withdrawFromSect(state, itemId) {
  const founded = requireFounded(state);
  if (Number(state.player?.currentCityId) !== Number(founded.cityId)) {
    throw new SimError('court.seat_away', 'Hãy về sơn môn để lấy đồ trong kho.');
  }
  const id = Math.trunc(Number(itemId));
  const item = findItem(id);
  if (!item || storeQty(founded, id) < 1) throw new SimError('court.store_empty', 'Kho tông không còn món ấy.');
  addStore(founded, id, -1);
  addBag(state, founded.cityId, id, 1);
  return { message: `Lấy 1 ${item.nameVi} từ kho ${founded.nameVi}.`, daysAdvanced: 0 };
}
