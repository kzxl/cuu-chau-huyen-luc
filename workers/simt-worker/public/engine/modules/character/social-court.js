/** Hero social network, NPC directory, favor economy, and sect/court screens & commands. */
import { formatInt } from '@kzxl/zerojs/text';
import { createRng } from '../../core/rng.js';
import { formatDateShort, fromDayIndex, getSeason, getSolarTerm } from '../../core/clock.js';
import { buildFinancialReport, chargeLiquid, payLiquid, recentEntries } from '../../core/ledger.js';
import { SimError, ensureCultivationState, ensureGuildAndFavorState, ensureWorldSimState, syncSubStage } from '../../core/state.js';
import { CITIES, CULTIVATION_TIERS, FACTIONS, GATE_RANKS, findCity, findFaction } from '../../core/world-data.js';
import { CATEGORY_VI, findItem } from '../economy-data.js';
import { ensureInitialGates, gateGrade } from '../gates.js';
import { getGuildRank } from '../guilds.js';
import { getNpcDynamicState, recordKarmaAction } from '../world-sim.js';
import {
  ARENA_CHALLENGES,
  COURT_OFFICES,
  DAO_PATHS,
  DESTINY_PERKS,
  HERO_NPCS,
  REPUTATION_TIERS,
  SUB_STAGE_NAMES,
  findDaoPath,
  findHero,
  getReputationTitle,
  getSpiritRootTier,
} from '../character-data.js';
import { chatWithLocal, findLocalNpc, localNpcsForCity, playerPortrait, portraitForHero, previewLocalChat } from '../local-npcs.js';
import { buildNpcChatDialogue, saveNpcChatLog } from '../npc-dialogue.js';
import { applySupportSkillEffect, autoEquipIfSlotFree, buildCombatClash, recordSkillUse, selectCombatSkill } from '../combat-skills.js';
import { constitutionEffects, constitutionExpMult, ensurePlayerConstitution, scaleFatigueGain } from '../constitutions.js';
import { ensureEquipment, isEquipped } from '../equipment.js';
import { computeSocketBonuses } from '../talisman-socketing.js';
import { ensureSocialDynamicsState, propagateFavorRipple, redeemExtendedFavor, swornBondWithNpc } from '../social-dynamics.js';

import {
  GIFT_FEE,
  addAttributes,
  addFame,
  addFatigue,
  addProgress,
  addStress,
  affinityOf,
  assertCanExert,
  chronicleNow,
  command,
  detail,
  effectiveRecruitFee,
  elementLabel,
  ensureCharacter,
  heroCommands,
  heroDetails,
  heroRarity,
  isRetained,
  knowsSkill,
  linhThach,
  metric,
  normalizeQty,
  requireHero,
  row,
  screenDto,
  section,
  setAffinity,
  spendLinhThach,
  spendStamina,
  syncReputation,
  findOffice,
  officeOf,
  foundedSectOf,
  founderStipend,
  resolvePlayerSect,
  PLAYER_SECT_ID,
} from './shared.js';

export function renderNpcDirectoryScreen(state) {
  ensureCharacter(state);
  const rows = HERO_NPCS.map((hero) => {
    const city = findCity(hero.cityId);
    return row([
      hero.nameVi,
      hero.aliasVi,
      city?.nameVi ?? '',
      elementLabel(hero.element),
      `${affinityOf(state, hero.id)}`,
    ], heroCommands(state, hero), {
      title: hero.nameVi,
      iconHint: hero.element,
      rarityHint: heroRarity(hero),
      details: heroDetails(state, hero),
    });
  });
  return screenDto({
    screenId: 'npc.directory',
    title: 'Danh Sĩ',
    statusLine: `${HERO_NPCS.length} anh hùng còn lưu danh trong bát hoang`,
    recommendation: 'Đàm đạo tăng giao tình. Tặng lễ tốn 50 linh thạch. Giao tình từ 40 mới thỉnh giáo được tuyệt kỹ.',
    metrics: [
      metric('Đã chiêu mộ', state.social.retainers.length, 'Cộng vào chiến lực trừ yêu', 'Positive'),
      metric('Tuyệt kỹ', state.social.learnedSkills.length, 'Học từ danh sĩ', 'Neutral'),
    ],
    sections: [section('Anh hùng huyền huyễn', ['Danh', 'Biệt hiệu', 'Thành', 'Hành', 'Giao tình'], rows, 'PortraitGrid')],
  });
}

export function renderSocialNetworkScreen(state) {
  ensureCharacter(state);
  const retainerRows = state.social.retainers.map((retainer) => row([
    findHero(retainer.npcId)?.nameVi ?? retainer.nameVi ?? 'Môn đồ',
    retainer.titleVi ?? '',
    `Ngày ${retainer.recruitedDay ?? '—'}`,
    String(retainer.loyalty ?? 70),
  ], [], {
    title: findHero(retainer.npcId)?.nameVi ?? retainer.nameVi ?? 'Môn đồ',
    rarityHint: 'epic',
    details: [detail('Trung thành', retainer.loyalty ?? 70), detail('Tuyệt kỹ', retainer.skillCode ?? '')],
  }));
  const bondRows = HERO_NPCS.filter((hero) => affinityOf(state, hero.id) > 0 || isRetained(state, hero.id)).map((hero) => row([
    hero.nameVi,
    `${affinityOf(state, hero.id)}/100`,
    isRetained(state, hero.id) ? 'Môn đồ' : 'Cố nhân',
    knowsSkill(state, hero.skillCode) ? 'Đã học' : hero.skillNameVi,
  ], heroCommands(state, hero), {
    title: hero.nameVi,
    iconHint: hero.element,
    details: heroDetails(state, hero),
  }));
  const skillRows = state.social.learnedSkills.map((skill) => row([
    skill.nameVi ?? skill.code,
    skill.teacherNameVi ?? '',
    skill.descVi ?? '',
  ], [], { title: skill.nameVi ?? skill.code, rarityHint: 'rare', details: [detail('Khẩu quyết', skill.descVi ?? '')] }));
  const letterRows = (ensureWorldSimState(state).letters || []).map((letter) => row([
    letter.senderNameVi,
    letter.subjectVi,
    letter.claimed ? 'Đã nhận' : letter.giftCash > 0 ? `+${letter.giftCash} linh thạch` : 'Thư tín',
    String(letter.dayIndex),
  ], letter.claimed ? [] : [{ id: `claim_letter:${letter.id}`, label: 'Nhận thư & quà', kind: 'Primary', requiresQuantity: false, hasPreview: false, cost: null }], {
    title: letter.subjectVi,
    rarityHint: letter.claimed ? 'common' : 'rare',
    details: [detail('Người gửi', letter.senderNameVi), detail('Nội dung', letter.bodyVi)],
  }));
  return screenDto({
    screenId: 'social.network',
    title: 'Nhân Duyên',
    statusLine: bondRows.length ? `${bondRows.length} mối duyên đang ấm` : 'Sổ duyên còn trắng.',
    recommendation: 'Chiêu mộ đưa họ vào chiến lực. Thỉnh giáo chỉ mở khi giao tình đạt 40.',
    metrics: [
      metric('Môn đồ', state.social.retainers.length, 'Mỗi người +8 chiến lực nền', 'Positive'),
      metric('Tuyệt kỹ', state.social.learnedSkills.length, 'Khẩu quyết đã thuộc', 'Neutral'),
      metric('Thư tín', (ensureWorldSimState(state).letters || []).filter((l) => !l.claimed).length, 'Chưa nhận quà', 'Neutral'),
    ],
    sections: [
      section('Môn đồ', ['Danh', 'Danh hiệu', 'Ngày theo', 'Trung thành'], retainerRows.length ? retainerRows : [row(['Chưa có môn đồ', '', '', ''])]),
      section('Thư tín & Quà cố nhân', ['Người gửi', 'Chủ đề', 'Quà', 'Ngày'], letterRows.length ? letterRows : [row(['Chưa có thư từ', '', '', ''])]),
      section('Duyên đã chạm', ['Danh', 'Giao tình', 'Phận', 'Tuyệt kỹ'], bondRows.length ? bondRows : [row(['Hãy gặp danh sĩ', '', '', ''])], 'PortraitGrid'),
      section('Khẩu quyết', ['Tên', 'Thầy', 'Ý'], skillRows.length ? skillRows : [row(['Chưa học tuyệt kỹ', '', ''])]),
    ],
  });
}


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

function sectLevel(founded) {
  return Math.max(1, Math.min(SECT_MAX_LEVEL, Math.trunc(founded?.level ?? 1)));
}

function discipleCap(founded) {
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

function ensureFoundedBooks(founded) {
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

function bagQty(state, cityId, itemId) {
  const bag = state.bag?.[cityId] ?? {};
  return Math.max(0, Math.trunc(bag[itemId] ?? bag[String(itemId)] ?? 0));
}

function addBag(state, cityId, itemId, delta) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const next = bagQty(state, cityId, itemId) + Math.trunc(delta);
  if (next < 0) throw new SimError('bag.insufficient', 'Túi tại thành này không đủ vật phẩm.');
  if (next === 0) {
    delete state.bag[cityId][itemId];
    delete state.bag[cityId][String(itemId)];
  } else {
    state.bag[cityId][itemId] = next;
  }
}

function disciplesOf(state) {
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

function foundingGaps(state) {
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

function foundingView(state) {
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

function courtTitle(state) {
  return foundedSectOf(state) ? 'Tông Chủ Khai Sơn' : officeOf(state).titleVi;
}

function foundingSection(state) {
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

function mountainSection(state) {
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

function gateDutySection(state) {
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

function storeSection(state) {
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

function contributeSection(state) {
  const founded = foundedSectOf(state);
  if (!founded) return { ...section('Cống hiến', ['Vật phẩm', 'Số', 'Cống'], []), isHiddenWhenEmpty: true };
  const cityId = state.player?.currentCityId ?? 1;
  const rows = Object.entries(state.bag?.[cityId] ?? {}).flatMap(([itemId, quantity]) => {
    const count = Math.trunc(Number(quantity) || 0);
    if (count <= 0) return [];
    const item = findItem(Number(itemId));
    const gain = Math.max(2, Math.round((item?.basePrice ?? 10) / 10));
    return [row(
      [item?.nameVi ?? `Vật phẩm ${itemId}`, String(count), String(gain)],
      [command(`contribute:${itemId}`, 'Cống 1', 'Secondary', `+${gain} cống`)],
      { title: item?.nameVi ?? `Vật phẩm ${itemId}`, details: [detail('Cống một món', `+${gain}`)] },
    )];
  });
  return { ...section('Cống hiến', ['Vật phẩm', 'Trong túi', 'Cống'], rows), isHiddenWhenEmpty: true };
}

function recruitSection(state) {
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

export function renderCourtScreen(state) {
  ensureCharacter(state);
  const founded = ensureFoundedBooks(foundedSectOf(state));
  const sect = resolvePlayerSect(state);
  const office = officeOf(state);
  const next = founded ? null : findOffice((state.court.officeRank ?? 0) + 1);
  const commands = [command('serve', founded ? 'Lo việc sơn môn' : 'Hầu việc tông môn', 'Primary', '2 ngày')];
  const fame = state.player.fame ?? 0;
  const merit = state.court.merit ?? 0;
  const stipend = founded ? founderStipend(state) : office.monthlyStipend;
  const canFound = !founded && foundingGaps(state).length === 0;
  const nextRealm = CULTIVATION_TIERS.find((t) => t.tier === (next?.minRealmTier ?? 0))?.nameVi ?? 'Phàm Nhân';
  const missing = next ? [
    fame < next.fameRequired && `${next.fameRequired - fame} danh`,
    merit < next.meritRequired && `${next.meritRequired - merit} công`,
    (state.cultivation.realmTier ?? 0) < (next.minRealmTier ?? 0) && `cảnh giới ${nextRealm}`,
  ].filter(Boolean) : [];
  const rows = COURT_OFFICES.map((item) => ({ ...row([
    String(item.rank),
    item.titleVi,
    String(item.fameRequired),
    String(item.meritRequired),
    item.monthlyStipend ? linhThach(item.monthlyStipend) : 'không',
  ], item.rank === next?.rank && missing.length === 0 ? [command(`promote:${item.rank}`, 'Thăng chức', 'Primary')] : [], {
    title: item.titleVi,
    isMuted: item.rank > (state.court.officeRank ?? 0),
    rarityHint: item.rank >= 6 ? 'legendary' : item.rank >= 4 ? 'epic' : null,
    details: [
      detail('Bổng mỗi tháng', linhThach(item.monthlyStipend)),
      detail('Yêu cầu cảnh giới', CULTIVATION_TIERS.find((t) => t.tier === (item.minRealmTier ?? 0))?.nameVi ?? 'Phàm Nhân'),
    ],
  }),
  flag: item.rank !== next?.rank ? null : missing.length > 0 ? { text: `Thiếu ${missing.join(', ')}`, tone: 'warn' } : { text: 'Đủ điều kiện', tone: 'good' },
  isMore: item.rank !== next?.rank || missing.length > 0,
  }));
  const isMine = (faction) => !founded && faction.id === state.court.sectId;
  const factionRows = [...FACTIONS].sort((a, b) => Number(isMine(b)) - Number(isMine(a))).map((faction) => ({ ...row([
    faction.nameVi,
    elementLabel(faction.element),
    faction.descVi,
  ], isMine(faction) ? [] : [command(`align:${faction.id}`, 'Quy tông', 'Secondary')], {
    title: faction.nameVi,
    iconHint: faction.element,
    details: [detail('Khí', faction.descVi)],
  }),
  flag: isMine(faction) ? { text: 'Đang theo', tone: 'good' } : null,
  isMore: Boolean(sect) && !isMine(faction),
  }));
  const rankSection = {
    ...section('Phẩm trật', ['Bậc', 'Chức', 'Danh', 'Công', 'Bổng'], rows),
    moreLabel: 'Các phẩm khác',
    ladder: {
      steps: COURT_OFFICES.map((item) => item.titleVi),
      current: state.court.officeRank ?? 0,
      needs: next ? [
        { label: 'Danh tiếng', value: Math.min(fame, next.fameRequired), max: next.fameRequired },
        { label: 'Công đức', value: Math.min(merit, next.meritRequired), max: next.meritRequired },
      ] : [],
      note: next ? `Bổng ${linhThach(next.monthlyStipend)} mỗi tháng${missing.length > 0 ? ` · Thiếu ${missing.join(', ')}` : ''}` : 'Đã lên phẩm cao nhất.',
    },
  };
  const screen = screenDto({
    screenId: 'politics.court',
    title: 'Tông Môn',
    statusLine: `${sect?.nameVi ?? 'Chưa quy tông'} · ${courtTitle(state)}`,
    recommendation: founded
      ? 'Nuôi sơn môn mỗi tháng. Cho đệ tử farm liệt phùng hoặc săn đồ, rồi lấy cống hiến để nâng cấp. Quy một đại tông sẽ giải tán sơn môn.'
      : next
        ? ''
        : 'Ngươi đã đứng ở đại điện. Bổng lộc sẽ về túi vào ngày mùng một.',
    metrics: [
      metric('Chức', courtTitle(state), sect?.nameVi ?? '', 'Positive'),
      metric('Công đức', state.court.merit ?? 0, founded ? 'Lo việc +12' : 'Hầu việc +12', 'Neutral'),
      metric('Bổng tháng', linhThach(stipend), 'Phát ngày mùng một', stipend ? 'Positive' : 'Neutral'),
      ...(founded ? [
        metric('Cấp tông', sectLevel(founded), `Duy trì ${linhThach(sectUpkeepCost(founded))}`, founded.unpaidMonths > 0 ? 'Negative' : 'Positive'),
        metric('Cống hiến', founded.contribution ?? 0, 'Dùng để nâng cấp', 'Neutral'),
        metric('Đệ tử', disciplesOf(state).length, `${discipleCap(founded)} chỗ trong sơn môn`, 'Positive'),
      ] : []),
    ],
    commands,
    sections: [
      ...(founded
        ? [mountainSection(state), recruitSection(state), gateDutySection(state), storeSection(state), contributeSection(state)]
        : [rankSection, ...(canFound ? [foundingSection(state)] : [])]),
      { ...section('Tông môn bát hoang', ['Tông', 'Hành', 'Khí'], factionRows), moreLabel: 'Tông môn khác' },
    ],
  });
  if (canFound) screen.founding = foundingView(state);
  return screen;
}


export function favorOf(state, npcId) {
  ensureGuildAndFavorState(state);
  return Math.max(0, Math.min(100, Math.trunc(state.social.favors[npcId] ?? state.social.favors[String(npcId)] ?? 0)));
}

function addFavor(state, npcId, delta) {
  ensureGuildAndFavorState(state);
  const next = Math.max(0, Math.min(100, favorOf(state, npcId) + Math.trunc(delta)));
  state.social.favors[npcId] = next;
  return next;
}

export function grantNpcFavor(state, npcId, kind) {
  const hero = requireHero(npcId);
  const cityId = state.player?.currentCityId ?? 1;
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const bag = state.bag[cityId];
  const daoPath = state.cultivation?.daoPath;

  if (kind === 'pill') {
    const pick = [27, 26, 24, 12, 25, 10, 11].find((id) => (bag[id] ?? bag[String(id)] ?? 0) > 0);
    if (!pick) throw new SimError('favor.no_pill', 'Trong túi tại thành này không có đan dược để tặng kết ân tình.');
    const item = findItem(pick);
    bag[pick] = (bag[pick] ?? bag[String(pick)] ?? 0) - 1;
    if (bag[pick] <= 0) delete bag[pick];
    let gain = (item?.basePrice ?? 0) >= 200 ? 40 : 25;
    if (daoPath === 'alchemy') gain = Math.round(gain * 1.5);
    const nextFavor = addFavor(state, hero.id, gain);
    setAffinity(state, hero.id, affinityOf(state, hero.id) + 15);
    propagateFavorRipple(state, hero.id, gain, `tặng ${item?.nameVi ?? 'đan dược'}`);
    addFame(state, 10);
    recordKarmaAction(state, { virtueDelta: 6, reasonVi: `Tặng ${item?.nameVi ?? 'đan dược'} giúp ${hero.nameVi}` });
    return { message: `Tặng 1 ${item?.nameVi ?? 'đan dược'} cho ${hero.nameVi}! Ân tình +${gain} (${nextFavor}/100), hảo cảm +15, danh vọng +10.`, daysAdvanced: 0 };
  }

  if (kind === 'gear') {
    const pick = [16, 6, 28, 17].find((id) => (bag[id] ?? bag[String(id)] ?? 0) > 0);
    if (!pick) throw new SimError('favor.no_gear', 'Trong túi không có pháp bảo/phù lục (Kiếm Phôi, Huyền Thiết Giáp, Phù Hộ Mạch/Thân) để tặng.');
    const item = findItem(pick);
    bag[pick] = (bag[pick] ?? bag[String(pick)] ?? 0) - 1;
    if (bag[pick] <= 0) delete bag[pick];
    let gain = 30;
    if (daoPath === 'forging' || daoPath === 'talisman') gain = Math.round(gain * 1.5);
    const nextFavor = addFavor(state, hero.id, gain);
    setAffinity(state, hero.id, affinityOf(state, hero.id) + 12);
    propagateFavorRipple(state, hero.id, gain, `tặng ${item?.nameVi ?? 'khí cụ'}`);
    addFame(state, 8);
    recordKarmaAction(state, { virtueDelta: 5, reasonVi: `Tặng ${item?.nameVi ?? 'khí cụ'} cho ${hero.nameVi}` });
    return { message: `Tặng 1 ${item?.nameVi ?? 'khí cụ'} cho ${hero.nameVi}! Ân tình +${gain} (${nextFavor}/100), hảo cảm +12, danh vọng +8.`, daysAdvanced: 0 };
  }

  if (kind === 'fund') {
    spendLinhThach(state, 220, 'social.favor_fund', `Tiếp tế linh thạch cho ${hero.nameVi}`);
    let gain = 18;
    if (daoPath === 'merchant') gain = Math.round(gain * 1.5);
    const nextFavor = addFavor(state, hero.id, gain);
    setAffinity(state, hero.id, affinityOf(state, hero.id) + 10);
    propagateFavorRipple(state, hero.id, gain, 'tiếp tế linh thạch');
    addFame(state, 5);
    recordKarmaAction(state, { virtueDelta: 4, reasonVi: `Tiếp tế 220 linh thạch giúp ${hero.nameVi}` });
    return { message: `Tiếp tế 220 linh thạch cho ${hero.nameVi}! Ân tình +${gain} (${nextFavor}/100), hảo cảm +10.`, daysAdvanced: 0 };
  }

  if (kind === 'trophy') {
    const pick = [55, 54, 53, 52, 51, 50, 49, 48, 47, 46, 45].find((id) => (bag[id] ?? bag[String(id)] ?? 0) > 0);
    if (!pick) throw new SimError('favor.no_trophy', 'Trong túi tại thành này không có Yêu tài dã ngoại để tặng.');
    const item = findItem(pick);
    bag[pick] = (bag[pick] ?? bag[String(pick)] ?? 0) - 1;
    if (bag[pick] <= 0) delete bag[pick];
    const trophyEl = { 51: 'mộc', 52: 'hỏa', 53: 'thủy', 54: 'lôi', 50: 'thủy', 49: 'kim', 48: 'thổ', 47: 'thủy' }[pick] || '';
    const elMatch = Boolean(trophyEl && trophyEl === String(hero.element || '').toLowerCase());
    let gain = pick === 55 ? 36 : (item?.basePrice >= 70 ? 24 : 16);
    if (elMatch) gain = Math.round(gain * 1.5);
    const nextFavor = addFavor(state, hero.id, gain);
    setAffinity(state, hero.id, affinityOf(state, hero.id) + (elMatch ? 14 : 9));
    propagateFavorRipple(state, hero.id, gain, `tặng ${item?.nameVi ?? 'yêu tài'}`);
    return { message: `Tặng 1 ${item?.nameVi ?? 'yêu tài'} cho ${hero.nameVi}${elMatch ? ' (hợp ngũ hành ×1.5!)' : ''}! Ân tình +${gain} (${nextFavor}/100).`, daysAdvanced: 0 };
  }

  throw new SimError('favor.invalid', `Không rõ cách kết ân tình '${kind}'.`);
}

export function callNpcFavor(state, rawArg) {
  const [npcId, use] = String(rawArg ?? '').split(':');
  const hero = requireHero(npcId);
  const curFavor = favorOf(state, hero.id);
  const c = ensureCultivationState(state);
  const cityId = state.player?.currentCityId ?? 1;

  if (use === 'escort') {
    if (curFavor < 25) throw new SimError('favor.insufficient', `Cần 25 điểm ân tình với ${hero.nameVi} (hiện có ${curFavor}).`);
    addFavor(state, hero.id, -25);
    c.hiredProtectorBonus = Math.max(c.hiredProtectorBonus || 0, 16);
    c.hiredProtectorLabel = `${hero.nameVi} (Ân Tình Hộ Pháp)`;
    chronicleNow(state, `favor_escort:${hero.id}:${state.clock.dayIndex}`, 'Trả Ân Hộ Pháp', `${hero.nameVi} nhận lời hộ pháp cho lần độ kiếp kế tiếp.`);
    return { message: `${hero.nameVi} trả ân tình: đích thân hộ pháp độ kiếp lần tới (+16 Đạo Tâm)!`, daysAdvanced: 0 };
  }

  if (use === 'gather') {
    if (curFavor < 20) throw new SimError('favor.insufficient', `Cần 20 điểm ân tình với ${hero.nameVi} (hiện có ${curFavor}).`);
    addFavor(state, hero.id, -20);
    const matMap = { kim: 16, hỏa: 14, thủy: 15, mộc: 8 };
    const itemId = matMap[hero.element] ?? 25;
    const item = findItem(itemId);
    if (!state.bag) state.bag = {};
    if (!state.bag[cityId]) state.bag[cityId] = {};
    state.bag[cityId][itemId] = (state.bag[cityId][itemId] ?? 0) + 2;
    return { message: `${hero.nameVi} sai môn đệ giao ngay +2 ${item?.nameVi ?? 'nguyên liệu'} về hành trang!`, daysAdvanced: 0 };
  }

  if (use === 'teach') {
    if (curFavor < 35) throw new SimError('favor.insufficient', `Cần 35 điểm ân tình với ${hero.nameVi} (hiện có ${curFavor}).`);
    if (knowsSkill(state, hero.skillCode)) throw new SimError('social.skill_known', `Bạn đã lĩnh hội ${hero.skillNameVi}.`);
    addFavor(state, hero.id, -35);
    state.social.learnedSkills.push({
      code: hero.skillCode,
      nameVi: hero.skillNameVi,
      descVi: hero.skillDescVi,
      teacherId: hero.id,
      teacherNameVi: hero.nameVi,
      learnedDay: state.clock.dayIndex ?? 0,
    });
    autoEquipIfSlotFree(state, hero.skillCode);
    c.daoInsights = Math.min(99, (c.daoInsights ?? 0) + 1);
    addProgress(state, 20, 4);
    return { message: `${hero.nameVi} trả ân tình: truyền ngay tuyệt kỹ ${hero.skillNameVi} (+1 Ngộ đạo, +20 Tu Vi)!`, daysAdvanced: 0 };
  }

  if (use === 'recruit') {
    if (curFavor < 30) throw new SimError('favor.insufficient', `Cần 30 điểm ân tình với ${hero.nameVi} (hiện có ${curFavor}).`);
    if (isRetained(state, hero.id)) {
      addFavor(state, hero.id, -30);
      const r = state.social.retainers.find((x) => Number(x.npcId) === hero.id);
      if (r) r.loyalty = Math.min(100, (r.loyalty ?? 70) + 20);
      state.player.stamina = Math.min(state.player.maxStamina ?? 120, (state.player.stamina ?? 0) + 25);
      return { message: `${hero.nameVi} cảm kích ân tình cũ: trung thành +20, hỗ trợ hồi +25 thể lực!`, daysAdvanced: 0 };
    }
    const discFee = Math.round(hero.recruitFee * 0.5);
    spendLinhThach(state, discFee, 'social.favor_recruit', `Chiêu mộ ${hero.nameVi} (giảm 50% nhờ ân tình)`);
    addFavor(state, hero.id, -30);
    state.social.retainers.push({
      npcId: hero.id,
      code: hero.code,
      nameVi: hero.nameVi,
      titleVi: hero.titleVi,
      skillCode: hero.skillCode,
      recruitedDay: state.clock.dayIndex ?? 0,
      loyalty: 85,
    });
    if (affinityOf(state, hero.id) < 50) setAffinity(state, hero.id, 50);
    return { message: `${hero.nameVi} vì ân tình cũ gia nhập môn tường chỉ với ${linhThach(discFee)} (trung thành 85)!`, daysAdvanced: 0 };
  }

  if (use === 'mediate' || use === 'vouch') {
    return redeemExtendedFavor(state, hero.id, use);
  }

  throw new SimError('favor.invalid_use', `Không rõ cách đòi ân tình '${use}'.`);
}


export function chatWith(state, npcId) {
  const hero = requireHero(npcId);
  if (!state.social.lastChatDay) state.social.lastChatDay = {};
  const today = state.clock.dayIndex ?? 0;
  if (state.social.lastChatDay[hero.id] === today) {
    throw new SimError('social.chat_cooldown', `Hôm nay ngươi đã đàm đạo cùng ${hero.nameVi}. Hãy quay lại ngày mai.`);
  }
  if ((state.player.stamina ?? 0) < 4) {
    throw new SimError('character.exhausted', 'Thể lực quá yếu để đàm đạo. Hãy nghỉ ngơi trước.');
  }
  spendStamina(state, 4);
  state.social.lastChatDay[hero.id] = today;
  const before = affinityOf(state, hero.id);
  const bonus = hero.cityId === state.player.currentCityId ? 4 : 0;
  const next = setAffinity(state, hero.id, before + 6 + bonus);
  addStress(state, -3);
  const where = bonus ? ' ngay tại thành này' : '';
  const dialogue = buildNpcChatDialogue(state, hero.id, {
    kind: 'hero',
    affinityBefore: before,
    affinityAfter: next,
    staminaCost: 4,
    isReplay: false,
  });
  saveNpcChatLog(state, dialogue);
  return { message: `Ngươi đàm đạo với ${hero.nameVi}${where}. Giao tình lên ${next}/100.`, daysAdvanced: 0, dialogue };
}

export function giftHero(state, npcId, quantity) {
  const hero = requireHero(npcId);
  const qty = normalizeQty(quantity);
  const fee = GIFT_FEE * qty;
  spendLinhThach(state, fee, 'social.gift', `Tặng lễ ${hero.nameVi}`);
  const next = setAffinity(state, hero.id, affinityOf(state, hero.id) + 15 * qty);
  return { message: `Lễ vật trị giá ${linhThach(fee)} đặt trước ${hero.nameVi}. Giao tình lên ${next}/100.`, daysAdvanced: 0 };
}

export function recruitHero(state, npcId) {
  const hero = requireHero(npcId);
  if (isRetained(state, hero.id)) throw new SimError('social.already_retained', `${hero.nameVi} đã đứng trong môn tường của ngươi.`);
  assertCanExert(state);
  const fee = effectiveRecruitFee(state, hero);
  spendLinhThach(state, fee, 'social.recruit', `Chiêu mộ ${hero.nameVi}`);
  state.social.retainers.push({
    npcId: hero.id,
    code: hero.code,
    nameVi: hero.nameVi,
    titleVi: hero.titleVi,
    skillCode: hero.skillCode,
    recruitedDay: state.clock.dayIndex ?? 0,
    loyalty: 70,
  });
  if (affinityOf(state, hero.id) < 50) setAffinity(state, hero.id, 50);
  addFame(state, 4);
  addFatigue(state, 4);
  chronicleNow(state, `recruit:${hero.id}:${state.clock.dayIndex}`, 'Chiêu mộ', `${hero.nameVi} · ${hero.titleVi} nhận lễ và bước vào môn tường.`);
  return { message: `${hero.nameVi} nhận ${linhThach(fee)} và đồng ý đi cùng. Chiến lực nền tăng nhờ năng lực môn đồ.`, daysAdvanced: 1 };
}

export function learnSkill(state, npcId) {
  const hero = requireHero(npcId);
  const affinity = affinityOf(state, hero.id);
  if (affinity < 40) {
    throw new SimError('social.affinity_low', `${hero.nameVi} còn dè chừng (${affinity}/100). Cần giao tình 40 mới truyền ${hero.skillNameVi}.`);
  }
  if (knowsSkill(state, hero.skillCode)) {
    throw new SimError('social.skill_known', `${hero.skillNameVi} đã nằm trong ngực ngươi.`);
  }
  assertCanExert(state);
  state.social.learnedSkills.push({
    code: hero.skillCode,
    nameVi: hero.skillNameVi,
    descVi: hero.skillDescVi,
    teacherId: hero.id,
    teacherNameVi: hero.nameVi,
    learnedDay: state.clock.dayIndex ?? 0,
  });
  autoEquipIfSlotFree(state, hero.skillCode);
  addAttributes(state, { com: 1 });
  addProgress(state, 12, 2);
  addFatigue(state, 4);
  return { message: `${hero.nameVi} truyền ${hero.skillNameVi}. ${hero.skillDescVi}`, daysAdvanced: 1 };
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
  const founded = requireFounded(state);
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

export function alignSect(state, factionId) {
  ensureCharacter(state);
  const key = String(factionId ?? '').trim();
  const faction = findFaction(Number(key)) ?? FACTIONS.find((item) => item.code === key) ?? null;
  if (!faction) throw new SimError('court.unknown_faction', 'Không có tông môn nào mang tên ấy.');
  const founded = foundedSectOf(state);
  if (!founded && state.court.sectId === faction.id) {
    throw new SimError('court.same_sect', `Ngươi đã thuộc ${faction.nameVi}.`);
  }
  const previous = resolvePlayerSect(state);
  state.court.founded = null;
  state.court.sectId = faction.id;
  state.court.officeRank = 0;
  chronicleNow(state, `align:${faction.id}:${state.clock.dayIndex}`, 'Quy tông', `Rời ${previous?.nameVi ?? 'chỗ cũ'}, ghi danh ngoại môn ${faction.nameVi}.`);
  return {
    message: founded
      ? `Ngươi giải tán ${founded.nameVi} và quy ${faction.nameVi}. Phẩm trật về Tán Tu Ngoại Môn, công đức vẫn giữ.`
      : `Ngươi quy ${faction.nameVi}. Phẩm trật về Tán Tu Ngoại Môn, công đức vẫn giữ.`,
    daysAdvanced: 0,
  };
}

export function serveSect(state) {
  assertCanExert(state);
  const founded = foundedSectOf(state);
  const office = officeOf(state);
  const pol = state.player.attributes?.pol ?? 50;
  let bestRetainerPol = 0;
  for (const r of state.social?.retainers || []) {
    const hero = findHero(r.npcId);
    if (hero?.stats?.pol > bestRetainerPol) bestRetainerPol = hero.stats.pol;
  }
  const meritGain = 12 + Math.floor(Math.max(0, pol - 50) / 5) + Math.floor(bestRetainerPol / 25);
  state.court.merit = Math.trunc((state.court.merit ?? 0) + meritGain);
  if (!founded) {
    const sim = ensureWorldSimState(state);
    const fStats = sim.factionStats?.[state.court.sectId];
    if (fStats) {
      fStats.troops = Math.min(52000, (fStats.troops ?? 12000) + 120);
      fStats.morale = Math.min(100, (fStats.morale ?? 75) + 2);
    }
  }
  const title = addFame(state, 6);
  addProgress(state, 10, 0);
  addFatigue(state, 6);
  return {
    message: founded
      ? `Lo việc sơn môn ${founded.nameVi} hai ngày. Công đức +${meritGain}, danh tiếng +6, nay là ${title.titleVi}.`
      : `Hai ngày hầu ${office.titleVi}. Công đức +${meritGain}, danh tiếng +6, binh lực tông môn +120, nay là ${title.titleVi}.`,
    daysAdvanced: 2,
  };
}

export function promoteOffice(state, rankId) {
  if (foundedSectOf(state)) {
    throw new SimError('court.promote_denied', 'Ngươi đã là tông chủ sơn môn, không thụ phong từ đại tông.');
  }
  const rank = Math.trunc(Number(rankId));
  const office = findOffice(rank);
  if (!office) throw new SimError('court.unknown_office', 'Không có phẩm trật ấy.');
  const current = state.court.officeRank ?? 0;
  if (rank <= current) throw new SimError('court.promote_denied', `Ngươi đã ở ${officeOf(state).titleVi}, không thụ phong lùi.`);
  if (rank !== current + 1) {
    const next = findOffice(current + 1);
    throw new SimError('court.promote_denied', `Phải lần lượt. Phẩm kế tiếp là ${next?.titleVi ?? 'không còn'}.`);
  }
  const minTier = office.minRealmTier ?? 0;
  const playerTier = state.cultivation?.realmTier ?? 0;
  if (playerTier < minTier) {
    const reqName = CULTIVATION_TIERS.find((t) => t.tier === minTier)?.nameVi ?? `bậc ${minTier}`;
    throw new SimError('court.promote_realm', `Thăng ${office.titleVi} cần cảnh giới ${reqName} (bậc ${minTier}).`);
  }
  if ((state.player.fame ?? 0) < office.fameRequired || (state.court.merit ?? 0) < office.meritRequired) {
    throw new SimError('court.promote_denied', `Cần ${office.fameRequired} danh và ${office.meritRequired} công. Hiện có ${state.player.fame} danh, ${state.court.merit} công.`);
  }
  state.court.officeRank = office.rank;
  addFame(state, 5);
  chronicleNow(state, `promote:${office.rank}:${state.clock.dayIndex}`, 'Thụ phong', `Tông môn phong ${office.titleVi}. Bổng tháng ${linhThach(office.monthlyStipend)}.`);
  return { message: `Tông môn phong ngươi làm ${office.titleVi}. Bổng ${linhThach(office.monthlyStipend)} sẽ về vào ngày mùng một.`, daysAdvanced: 0 };
}

