/** Character hub screens (city, destiny, reputation, ledger, rankings, chronicle), command dispatch, and world beats. */
import { formatInt } from '@kzxl/zerojs/text';
import { createRng } from '../../core/rng.js';
import { formatDateShort, fromDayIndex, getSeason, getSolarTerm } from '../../core/clock.js';
import { buildFinancialReport, chargeLiquid, payLiquid, recentEntries } from '../../core/ledger.js';
import { SimError, ensureCultivationState, ensureGuildAndFavorState, ensureWorldSimState, syncSubStage } from '../../core/state.js';
import { CITIES, CULTIVATION_TIERS, FACTIONS, findCity, findFaction, getCelestialPhenomenon } from '../../core/world-data.js';
import { CATEGORY_VI, findItem } from '../economy-data.js';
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
import { chatWithLocal, playerPortrait, portraitForHero, previewLocalChat, rivalPortrait } from '../local-npcs.js';
import { buildNpcChatDialogue, saveNpcChatLog } from '../npc-dialogue.js';
import { applySupportSkillEffect, autoEquipIfSlotFree, buildCombatClash, recordSkillUse, selectCombatSkill } from '../combat-skills.js';
import { constitutionEffects, constitutionExpMult, ensurePlayerConstitution, scaleFatigueGain } from '../constitutions.js';
import { ensureEquipment, isEquipped } from '../equipment.js';
import { computeSocketBonuses } from '../talisman-socketing.js';
import { ensureSocialDynamicsState, propagateFavorRipple, redeemExtendedFavor, swornBondWithNpc } from '../social-dynamics.js';

import {
  ATTRIBUTE_KEYS,
  GIFT_FEE,
  TRAIN_FEE,
  WORLD_BEATS,
  addAttributes,
  addFame,
  addFatigue,
  addProgress,
  affinityOf,
  assertCanExert,
  bagRows,
  chronicleNow,
  chronicleText,
  command,
  currentTier,
  detail,
  effectiveRecruitFee,
  ensureCharacter,
  findOffice,
  findPerk,
  foundedSectOf,
  founderStipend,
  officeOf,
  resolvePlayerSect,
  isRetained,
  knowsSkill,
  linhThach,
  metric,
  normalizeQty,
  pushChronicle,
  requireHero,
  row,
  screenDto,
  section,
  spendLinhThach,
  earnLinhThach,
  spendStamina,
  splitCommand,
  syncReputation,
} from './shared.js';
import { basePower, computeActiveGear, computeCombatBreakdown, daoCombatTechnique, fightChallenge, findChallenge, rollInt, threatOf } from './combat.js';
import { alignSect, callNpcFavor, chatWith, contributeToSect, enlistDisciple, favorOf, foundSect, giftHero, grantNpcFavor, learnSkill, promoteOffice, recruitHero, sendDiscipleHunting, sendDiscipleToGate, serveSect, teachDisciple, tickSectDisciples, tickSectDuties, tickSectUpkeep, upgradeSect, withdrawFromSect } from './social-court.js';

/** The board opens on the leaders and on whoever stands near the player. */
const SHOWN_RANKS = 10;
const ATTRIBUTE_NAMES = { war: 'Chiến', ldr: 'Thống lĩnh', int: 'Trí tuệ', pol: 'Chính sự', com: 'Mị lực', wil: 'Ý chí', con: 'Căn cốt', lck: 'Khí vận' };

/** A 0-100 gauge shown as an icon with its number; it turns to a warning from `warnFrom`. */
function meterRow(label, iconHint, value, warnFrom, effect) {
  return { ...row([label, `${value}/100`], [], { iconHint, details: [effect] }), badge: String(value), isWarning: value >= warnFrom };
}

export function renderCityHubScreen(state) {
  ensureCharacter(state);
  const city = findCity(state.player.currentCityId);
  const season = getSeason(state.clock.month);
  const sky = getCelestialPhenomenon(state.clock.dayIndex ?? 0);
  const title = syncReputation(state);
  const tier = currentTier(state);
  const fatigue = state.player.fatigue ?? 0;
  const heartDemon = state.cultivation.heartDemon ?? 0;
  const root = getSpiritRootTier(state.cultivation.rootGrade);
  const sect = resolvePlayerSect(state);
  const alerts = [];
  if (fatigue >= 70) alerts.push({ message: 'Mệt mỏi đã cao. Nghỉ ngơi trước khi trừ yêu hay lên đường.', level: 'Warning', screenId: 'city.hub' });
  if ((state.player.stamina ?? 0) <= 35) alerts.push({ message: 'Thể lực mỏng. Một ngày tĩnh tọa sẽ trả lại kinh mạch.', level: 'Warning', screenId: 'city.hub' });
  alerts.push({ message: sky.summaryVi ?? sky.nameVi, level: 'Info', screenId: 'world.map' });
  const rice = findItem(1);
  const riceName = rice?.nameVi ?? 'Gạo Linh Điền';
  const riceQty = state.bag?.[state.player.currentCityId]?.[1] ?? 0;
  return screenDto({
    screenId: 'city.hub',
    title: 'Nhật Trình',
    statusLine: `${formatDateShort(state.clock)} · ${getSolarTerm(state.clock)} · ${city?.nameVi ?? 'Vô danh thành'}`,
    recommendation: fatigue >= 60
      ? 'Khí huyết đang đục. Hãy nghỉ trước khi dạo phố hay bước vào đấu trường.'
      : `${sky.nameVi} còn ${sky.daysRemaining} ngày. Có thể giao du danh sĩ, xem sổ cái, hoặc ngắm thiên hạ.`,
    metrics: [
      metric('Mùa', season.label, season.label, 'Neutral'),
      metric('Thể lực', `${state.player.stamina}/${state.player.maxStamina}`, 'Hồi khi nghỉ', fatigue >= 60 ? 'Warning' : 'Positive'),
      metric('Tu vi', `${state.cultivation.cultivationExp}/${tier.expMax ?? '—'}`, tier.nameVi, 'Neutral'),
      metric('Danh', title.titleVi, `${state.player.fame} danh tiếng`, 'Positive'),
      metric('Túi', linhThach(state.ledger?.liquid ?? 0), `${riceName}: ${riceQty}`, 'Neutral'),
    ],
    alerts,
    sections: [
      section('Trong túi tại thành này', ['Vật', 'Số', 'Loại'], bagRows(state), 'ItemGrid'),
      section('Khí trời hôm nay', ['Mục', 'Giá trị'], [
        row(['Mùa', season.label], [], { iconHint: 'season', details: [detail('Tiết khí', getSolarTerm(state.clock))] }),
        row(['Thiên tượng', sky.nameVi], [], { iconHint: 'sky', details: [detail('Khí', sky.bonusSummaryVi ?? ''), detail('Còn', `${sky.daysRemaining} ngày`)] }),
        {
          ...row(['Khí huyết', `${state.player.stamina}/${state.player.maxStamina}`], [], { iconHint: 'blood', details: [detail('Hồi lại', 'Tĩnh tọa, nghỉ ngơi hoặc ăn uống')] }),
          badge: String(state.player.stamina),
          isWarning: (state.player.stamina ?? 0) <= 35,
        },
        row(['Linh căn', root.nameVi], [], { iconHint: 'root', details: [detail('Tốc tu', `${root.expMult.toFixed(2)}×`), detail('Đặc điểm', root.descVi)] }),
        row(['Tông môn', sect?.nameVi ?? 'Chưa quy tông'], [], { iconHint: 'sect', details: sect ? [detail('Lai lịch', sect.descVi)] : [] }),
        meterRow('Mệt mỏi', 'fatigue', fatigue, 70, detail('Ảnh hưởng', 'Từ 70 nên nghỉ. Từ 90 dần không làm việc nặng, vào bí cảnh hay lên đường được')),
        meterRow('Tâm ma', 'demon', heartDemon, 35, detail('Ảnh hưởng', `Giảm ${Math.floor(heartDemon * 0.4)}% tỉ lệ đột phá`)),
      ], 'StatusIcons'),
    ],
  });
}

export function renderDestinyScreen(state) {
  ensureCharacter(state);
  const tier = currentTier(state);
  const owned = new Set(state.player.destinyPerks);
  const points = state.player.destinyPoints ?? 0;
  const rows = DESTINY_PERKS.map((perk) => {
    const unlocked = owned.has(perk.code);
    const bonus = ATTRIBUTE_KEYS.filter((key) => perk.statBonus[key]).map((key) => `${ATTRIBUTE_NAMES[key]} +${perk.statBonus[key]}`).join(', ');
    const canPay = points >= perk.cost;
    return { ...row([
      perk.nameVi,
      `${perk.cost} điểm`,
      unlocked ? 'Đã khai' : 'Chưa khai',
      perk.effectVi,
    ], unlocked || !canPay ? [] : [command(`unlock:${perk.code}`, 'Khai căn', 'Primary', `${perk.cost} điểm mệnh`)], {
      title: perk.nameVi,
      rarityHint: perk.cost >= 2 ? 'legendary' : 'rare',
      details: [detail('Hiệu ứng', perk.effectVi), detail('Cộng', bonus || 'không')],
    }),
    flag: unlocked ? { text: 'Đã khai', tone: 'good' } : canPay ? null : { text: `Cần ${perk.cost} điểm, đang có ${points}`, tone: 'warn' },
    perkCode: perk.code,
    isLit: unlocked,
    cost: perk.cost,
    };
  });
  const ready = (state.cultivation.cultivationExp ?? 0) >= (tier.expMax ?? Infinity) && (tier.tier ?? 0) < (CULTIVATION_TIERS.length - 1);
  return screenDto({
    screenId: 'player.destiny',
    title: 'Mệnh Cách',
    statusLine: `${state.player.spiritRoot} · ${tier.nameVi}`,
    recommendation: ready
      ? 'Tu vi đã chạm ngưỡng. Hãy tìm bí cảnh trên bản đồ để phá cảnh.'
      : 'Khai linh căn bằng điểm mệnh, hoặc khổ tu: đủ linh thạch thì trả phí, không đủ thì bù bằng ngày công.',
    metrics: [
      metric('Điểm mệnh', state.player.destinyPoints ?? 0, 'Dùng để khai căn', 'Positive'),
      metric('Tu vi', `${state.cultivation.cultivationExp}/${tier.expMax}`, tier.nameVi, 'Neutral'),
      metric('Linh khí', `${state.cultivation.spiritQi}/${tier.maxQi}`, 'Trần theo cảnh giới', 'Neutral'),
      metric('Ý chí', state.player.attributes.wil ?? 0, 'Tăng khi khổ tu', 'Neutral'),
    ],
    commands: [command('train_root', 'Khổ tu linh căn', 'Primary', `${linhThach(TRAIN_FEE)} hoặc 2 ngày`)],
    sections: [{ ...section('Linh căn và thể chất', ['Căn', 'Giá', 'Trạng thái', 'Hiệu ứng'], rows, 'DestinyWheel'), points }],
  });
}

export function renderReputationScreen(state) {
  ensureCharacter(state);
  const current = syncReputation(state);
  const next = REPUTATION_TIERS.find((tier) => tier.tier === current.tier + 1);
  const rows = REPUTATION_TIERS.map((tier) => row([
    String(tier.tier),
    tier.titleVi,
    `${tier.minFame}`,
    tier.tier === current.tier ? 'Đang đứng' : tier.minFame <= (state.player.fame ?? 0) ? 'Đã qua' : 'Phía trước',
  ], [], {
    title: tier.titleVi,
    isMuted: tier.tier > current.tier,
    rarityHint: tier.tier >= 6 ? 'legendary' : tier.tier >= 4 ? 'epic' : null,
    details: [detail('Danh tiếng cần', tier.minFame)],
  }));
  return screenDto({
    screenId: 'player.reputation',
    title: 'Danh Vọng',
    statusLine: `${current.titleVi} · ${state.player.fame} danh tiếng`,
    recommendation: 'Danh đến từ trừ yêu, hầu tông, và chiêu mộ anh hùng. Không mua được bằng một lần khoe của.',
    metrics: [
      metric('Danh hiệu', current.titleVi, `Bậc ${current.tier}`, 'Positive'),
      metric('Danh tiếng', state.player.fame ?? 0, 'Cộng dồn', 'Neutral'),
      metric('Công đức', ensureWorldSimState(state).karma?.virtue ?? 0, 'Nhân quả thiện', 'Positive'),
      metric('Sát khí', ensureWorldSimState(state).karma?.sin ?? 0, 'Nhân quả ác', (ensureWorldSimState(state).karma?.sin ?? 0) > 20 ? 'Warning' : 'Neutral'),
    ],
    sections: [{
      ...section('Thang danh cửu châu', ['Bậc', 'Danh hiệu', 'Mốc', 'Vị trí'], rows.map((r) => ({ ...r, isMore: true })), 'PortraitGrid'),
      moreLabel: 'Các bậc danh vọng',
      ladder: {
        steps: REPUTATION_TIERS.map((tier) => tier.titleVi),
        current: REPUTATION_TIERS.findIndex((tier) => tier.tier === current.tier),
        needs: next ? [{ label: 'Danh tiếng', value: state.player.fame ?? 0, max: next.minFame }] : [],
      },
    }],
  });
}

export function renderLedgerScreen(state) {
  ensureCharacter(state);
  const end = state.clock.dayIndex ?? 0;
  const report = buildFinancialReport(state, Math.max(0, end - 29), end);
  const rows = recentEntries(state, 40).map((entry) => row([
    entry.dateShort ?? '',
    entry.direction === 'In' ? 'Thu' : 'Chi',
    linhThach(entry.amount),
    entry.description ?? '',
    linhThach(entry.balanceAfter ?? 0),
  ], [], {
    title: entry.description || entry.journalCode || 'Thu chi',
    details: [
      detail('Chiều', entry.direction === 'In' ? 'Thu' : 'Chi'),
      detail('Số linh thạch', entry.amount),
      detail('Số dư sau', entry.balanceAfter),
    ],
  }));
  return screenDto({
    screenId: 'core.ledger',
    title: 'Sổ Thu Chi',
    statusLine: report.income === 0 && report.spend === 0 ? 'Ba mươi ngày gần đây sổ còn mỏng.' : `30 ngày: thu ${linhThach(report.income)}, chi ${linhThach(report.spend)}.`,
    recommendation: 'Giữ túi và linh khố tách nhau. Tiền thưởng trừ yêu và bổng lộc tông môn đều rơi vào túi.',
    metrics: [
      metric('Túi', linhThach(state.ledger?.liquid ?? 0), 'Tiêu được ngay', 'Positive'),
      metric('Linh khố', linhThach(state.ledger?.safe ?? 0), 'Cất trong khố', 'Neutral'),
      metric('Ròng 30 ngày', linhThach(report.net), `${report.days} ngày sổ`, report.net >= 0 ? 'Positive' : 'Negative'),
    ],
    sections: [section('Thu chi gần đây', ['Ngày', 'Chiều', 'Số', 'Diễn giải', 'Số dư'], rows)],
  });
}


export function renderRankingsScreen(state) {
  ensureCharacter(state);
  const selfScore = ATTRIBUTE_KEYS.slice(0, 5).reduce((sum, key) => sum + (state.player.attributes[key] ?? 0), 0);
  const selfTier = (CULTIVATION_TIERS.find((t) => t.tier === state.cultivation.realmTier) ?? CULTIVATION_TIERS[0]).nameVi;
  const board = HERO_NPCS.map((hero) => {
    const dyn = getNpcDynamicState(state, hero.id);
    const tierBonus = (dyn?.realmTier || 1) * 14 + (dyn?.powerBonus || 0);
    return {
      name: hero.nameVi,
      portrait: portraitForHero(hero),
      note: [hero.aliasVi, dyn?.realmNameVi ?? hero.titleVi].filter(Boolean).join(' · '),
      title: dyn ? `${dyn.realmNameVi} · ${hero.aliasVi}` : hero.aliasVi,
      faction: findFaction(hero.factionId)?.nameVi ?? '',
      score: hero.stats.war + hero.stats.ldr + hero.stats.int + hero.stats.pol + hero.stats.com + tierBonus,
      self: false,
      element: hero.element,
    };
  });
  board.push({
    name: state.player.name || 'Ngươi',
    portrait: playerPortrait(state.player.gender),
    note: `${selfTier} · ${SUB_STAGE_NAMES[state.cultivation.subStage] ?? SUB_STAGE_NAMES[0]}`,
    title: syncReputation(state).titleVi,
    faction: resolvePlayerSect(state)?.nameVi ?? '',
    score: selfScore,
    self: true,
    element: 'hư',
  });
  for (const rival of (ensureWorldSimState(state).rivals || [])) {
    board.push({
      name: rival.nameVi,
      portrait: rivalPortrait(rival),
      note: rival.aliasVi || 'Thương thủ',
      title: `Thương thủ · ${formatInt(Math.round(Number(rival.cash) || 0))} linh thạch`,
      faction: rival.guildVi,
      score: Math.round(rival.fame + rival.cash / 30),
      self: false,
      element: 'gold',
    });
  }
  board.sort((left, right) => right.score - left.score || left.name.localeCompare(right.name, 'vi'));
  const selfIndex = board.findIndex((entry) => entry.self);
  const ahead = board[selfIndex - 1];
  const rankLead = ahead
    ? `Ngươi đứng hạng ${selfIndex + 1}/${board.length}, còn kém ${ahead.name} ${ahead.score - selfScore} điểm.`
    : `Ngươi đang đứng đầu ${board.length} người.`;
  const rows = board.map((entry, index) => ({
    ...row([
      String(index + 1),
      entry.name,
      entry.title,
      entry.faction,
      String(entry.score),
    ], [], {
      title: entry.name,
      iconHint: entry.element,
      rarityHint: entry.self ? 'legendary' : index < 3 ? 'epic' : null,
      details: [detail('Chiến lực danh sách', entry.score), detail('Phe', entry.faction)],
    }),
    key: `rank:${index}:${entry.name}`,
    rank: index + 1,
    score: entry.score,
    portrait: entry.portrait,
    note: entry.note,
    isSelf: entry.self,
    isMore: index >= SHOWN_RANKS && Math.abs(index - selfIndex) > 2,
  }));
  const sectBoard = sectRanking(state);
  const mine = sectBoard.find((entry) => entry.self);
  return screenDto({
    screenId: 'society.rankings',
    title: 'Phong Vân',
    statusLine: mine
      ? `Bảng cộng chiến, thống, trí, chính và mị. ${mine.name} hạng ${mine.rank}/${sectBoard.length}, quy mô ${mine.scale}.`
      : 'Bảng cộng chiến, thống, trí, chính và mị.',
    recommendation: 'Bảng này là danh, không phải trận. Trừ yêu vẫn tính chiến, cảnh giới và môn đồ.',
    metrics: [
      metric('Điểm của ngươi', selfScore, state.player.name || 'Lữ khách', 'Positive'),
      ...(mine ? [metric('Hạng tông', `${mine.rank}/${sectBoard.length}`, `${mine.name} · quy mô ${mine.scale}`, 'Positive')] : []),
    ],
    sections: [
      { ...section('Phong vân bảng', ['Hạng', 'Danh', 'Danh hiệu', 'Phe', 'Điểm'], rows, 'RankingBoard'), moreLabel: 'Các hạng khác', keepsFold: true, lead: rankLead },
      {
        ...section('Bảng tông môn', ['Hạng', 'Tông', 'Quy mô', 'Thành', 'Binh'], sectBoard.map((entry) => ({
          ...row([
            String(entry.rank),
            entry.name,
            String(entry.scale),
            entry.citiesLabel,
            entry.troopsLabel,
          ], [], {
            title: entry.name,
            rarityHint: entry.self ? 'legendary' : entry.rank <= 3 ? 'epic' : null,
            details: [
              detail('Thứ hạng', `${entry.rank}/${sectBoard.length}`),
              detail('Quy mô', String(entry.scale)),
              detail('Thành trì', entry.citiesLabel),
              detail('Binh lực', entry.troopsLabel),
              detail('Linh khố', entry.treasuryLabel),
              detail('Sĩ khí', entry.moraleLabel),
              detail('Quy mô gồm', entry.scaleNote),
            ],
          }),
          key: `sect-rank:${entry.id}`,
          isSelf: entry.self,
          flag: entry.self ? { text: 'Tông của ngươi', tone: 'good' } : null,
        }))),
        lead: mine
          ? `${mine.name} đứng hạng ${mine.rank}/${sectBoard.length}, quy mô ${mine.scale}.`
          : 'Quy mô đại tông tính thành trì, binh lực, linh khố và sĩ khí.',
      },
    ],
  });
}

function sectRanking(state) {
  const sim = ensureWorldSimState(state);
  const owners = sim.cityOwners ?? {};
  const cityCount = (factionId) => CITIES.filter((city) => Number(owners[city.id] ?? owners[String(city.id)] ?? city.factionId) === factionId).length;
  const heroCount = (factionId) => HERO_NPCS.filter((hero) => hero.factionId === factionId).length;
  const entries = FACTIONS.map((faction) => {
    const stats = sim.factionStats?.[faction.id] ?? sim.factionStats?.[String(faction.id)] ?? {};
    const cities = cityCount(faction.id);
    const troops = Math.max(0, Math.trunc(stats.troops ?? 0));
    const treasury = Math.max(0, Math.trunc(stats.treasury ?? 0));
    const morale = Math.max(0, Math.trunc(stats.morale ?? 0));
    const heroes = heroCount(faction.id);
    const scale = cities * 1200 + Math.round(troops / 8) + Math.round(treasury / 15) + morale * 6 + heroes * 40;
    return {
      id: faction.id,
      name: faction.nameVi,
      scale,
      citiesLabel: `${cities} thành`,
      troopsLabel: formatInt(troops),
      treasuryLabel: linhThach(treasury),
      moraleLabel: String(morale),
      scaleNote: 'Thành trì, binh lực, linh khố, sĩ khí và danh sĩ',
      self: !foundedSectOf(state) && faction.id === state.court?.sectId,
    };
  });
  const founded = foundedSectOf(state);
  if (founded) {
    const disciples = Array.isArray(founded.disciples) ? founded.disciples.length : 0;
    const level = Math.max(1, Math.trunc(founded.level ?? 1));
    const contribution = Math.max(0, Math.trunc(founded.contribution ?? 0));
    const seat = findCity(founded.cityId)?.nameVi ?? 'Sơn môn';
    const scale = level * 180 + disciples * 90 + contribution * 2 + Math.round((state.player?.fame ?? 0) / 2) + 200;
    entries.push({
      id: 0,
      name: founded.nameVi,
      scale,
      citiesLabel: `1 sơn môn · ${seat}`,
      troopsLabel: `${disciples} đệ tử`,
      treasuryLabel: `${contribution} cống hiến`,
      moraleLabel: `Cấp ${level}`,
      scaleNote: 'Cấp tông, đệ tử, cống hiến và danh tiếng tông chủ',
      self: true,
    });
  }
  entries.sort((left, right) => right.scale - left.scale || left.name.localeCompare(right.name, 'vi'));
  return entries.map((entry, index) => ({ ...entry, rank: index + 1 }));
}

export function renderChronicleScreen(state) {
  ensureCharacter(state);
  const rows = [...state.chronicle].reverse().map((entry) => {
    const text = chronicleText(entry);
    return row([text.date, text.title, text.narrative], [], {
      title: text.title,
      details: [detail('Ngày', text.date), detail('Chép', text.narrative)],
    });
  });
  return screenDto({
    screenId: 'society.chronicle',
    title: 'Niên Giám',
    statusLine: rows.length ? `${rows.length} dòng còn lưu` : 'Niên giám chưa có chữ.',
    recommendation: 'Mỗi mười ngày thiên hạ tự chép một biến. Đêm mùng một, tông môn phát bổng.',
    metrics: [metric('Dòng chép', rows.length, 'Mới nhất ở trên', 'Neutral')],
    sections: [section('Biên niên', ['Ngày', 'Sự', 'Lời'], rows)],
  });
}


function unlockPerk(state, code) {
  const perk = findPerk(code);
  if (!perk) throw new SimError('destiny.unknown_perk', 'Linh căn này không có trong mệnh phổ.');
  if (state.player.destinyPerks.includes(perk.code)) {
    throw new SimError('destiny.already_unlocked', `${perk.nameVi} đã trú trong người ngươi.`);
  }
  if ((state.player.destinyPoints ?? 0) < perk.cost) {
    throw new SimError('destiny.insufficient_points', `Cần ${perk.cost} điểm mệnh, hiện có ${state.player.destinyPoints ?? 0}.`);
  }
  state.player.destinyPoints -= perk.cost;
  state.player.destinyPerks.push(perk.code);
  addAttributes(state, perk.statBonus);
  const c = ensureCultivationState(state);
  const targetGrade = perk.code === 'chaos_body' ? 5 : perk.code === 'heavenly_root' ? 4 : perk.code === 'sword_heart' ? 3 : 2;
  if (targetGrade > (c.rootGrade ?? 1)) c.rootGrade = targetGrade;
  state.player.spiritRoot = getSpiritRootTier(c.rootGrade).nameVi;
  return { message: `${perk.nameVi} khai mở! Linh căn tiến hóa: ${state.player.spiritRoot}. ${perk.effectVi}`, daysAdvanced: 0 };
}

function chooseDaoPath(state, pathCode) {
  const c = ensureCultivationState(state);
  if ((c.realmTier ?? 0) < 1) {
    throw new SimError('dao.locked', 'Cần đột phá lên cảnh giới Luyện Khí (bậc 1) mới có thể chọn Con Đường Đạo Tu.');
  }
  if (c.daoPath) {
    const existing = findDaoPath(c.daoPath);
    throw new SimError('dao.already_chosen', `Đạo hữu đã định đạo '${existing?.nameVi ?? c.daoPath}'. Không thể đổi hướng giữa chừng.`);
  }
  const path = findDaoPath(pathCode);
  if (!path) throw new SimError('dao.unknown', `Không có đạo lộ '${pathCode}'.`);
  c.daoPath = path.code;
  c.foundation = Math.min(100, (c.foundation ?? 80) + 6);
  if (path.code === 'sword') addAttributes(state, { war: 4 });
  if (path.code === 'alchemy') addAttributes(state, { int: 4 });
  if (path.code === 'merchant') addAttributes(state, { com: 4 });
  if (path.code === 'formation') addAttributes(state, { wil: 4 });
  if (path.code === 'forging') addAttributes(state, { int: 4 });
  if (path.code === 'talisman') addAttributes(state, { int: 2, wil: 2 });
  if (path.code === 'beast') addAttributes(state, { con: 2, lck: 2 });
  if (path.code === 'body') {
    addAttributes(state, { war: 2, con: 2 });
    state.player.maxStamina = (state.player.maxStamina ?? 120) + 30;
    state.player.stamina = (state.player.stamina ?? 0) + 30;
  }
  chronicleNow(state, `dao_path:${path.code}`, 'Định Đạo', `Chính thức bước vào con đường ${path.nameVi} (${path.titleVi}).`);
  return { message: `Định đạo thành công: ${path.nameVi} — ${path.titleVi}! (+6 Căn cơ). ${path.descVi}`, daysAdvanced: 0 };
}


function trainRoot(state, quantity) {
  const qty = normalizeQty(quantity);
  assertCanExert(state);
  const staminaNeed = 6 * qty;
  if ((state.player.stamina ?? 0) < staminaNeed) {
    throw new SimError('character.exhausted', `Không đủ thể lực để khổ tu (cần ${staminaNeed}, còn ${state.player.stamina ?? 0}). Hãy nghỉ ngơi trước.`);
  }
  const fee = TRAIN_FEE * qty;
  const rootMult = getSpiritRootTier(ensureCultivationState(state).rootGrade).expMult * constitutionExpMult(state);
  let daysAdvanced = 1;
  let exp = Math.round(14 * qty * rootMult);
  let qi = 3 * qty;
  let fatigue = 5 * qty;
  if ((state.ledger?.liquid ?? 0) >= fee) {
    spendLinhThach(state, fee, 'destiny.train', `Khổ tu linh căn ${qty} lượt`);
    exp = Math.round(22 * qty * rootMult);
    qi = 4 * qty;
    fatigue = 3 * qty;
    daysAdvanced = 1;
  } else {
    daysAdvanced = Math.min(6, 2 * qty);
  }
  spendStamina(state, staminaNeed);
  addProgress(state, exp, qi);
  addAttributes(state, { wil: qty });
  const extra = ['war', 'int', 'con', 'pol'][rollInt(state, 0, 3)];
  addAttributes(state, { [extra]: qty });
  addFatigue(state, fatigue);
  const paid = (state.ledger?.liquid ?? 0) >= 0 && daysAdvanced === 1 && exp === 22 * qty;
  return {
    message: paid
      ? `Ngươi bỏ ${linhThach(fee)} và 1 ngày tĩnh tọa. Tu vi +${exp}, linh khí +${qi}, ý chí và ${extra} cùng tăng.`
      : `Túi không đủ ${linhThach(fee)}. Ngươi lấy ${daysAdvanced} ngày khổ tu đổi tu vi +${exp}.`,
    daysAdvanced,
  };
}


export function executeCharacterPowerCommand(state, screenId, commandId, quantity) {
  ensureCharacter(state);
  const screen = String(screenId ?? '').trim();
  const { name, arg } = splitCommand(commandId);
  if (screen === 'player.destiny') {
    if (name === 'unlock') return unlockPerk(state, arg);
    if (name === 'train_root') return trainRoot(state, quantity);
    if (name === 'choose_path') return chooseDaoPath(state, arg);
  } else if (screen === 'social.network' || screen === 'npc.directory') {
    if (name === 'local_chat') return chatWithLocal(state, arg);
    if (name === 'chat') return chatWith(state, arg);
    if (name === 'gift') return giftHero(state, arg, quantity);
    if (name === 'recruit') return recruitHero(state, arg);
    if (name === 'learn') return learnSkill(state, arg);
    if (name === 'favor_pill') return grantNpcFavor(state, arg, 'pill');
    if (name === 'favor_gear') return grantNpcFavor(state, arg, 'gear');
    if (name === 'favor_fund') return grantNpcFavor(state, arg, 'fund');
    if (name === 'favor_trophy') return grantNpcFavor(state, arg, 'trophy');
    if (name === 'call_favor') return callNpcFavor(state, arg);
    if (name === 'sworn_bond') return swornBondWithNpc(state, arg);
  } else if (screen === 'politics.court') {
    if (name === 'align') return alignSect(state, arg);
    if (name === 'serve') return serveSect(state);
    if (name === 'promote') return promoteOffice(state, arg);
    if (name === 'found') return foundSect(state, arg);
    if (name === 'enlist') return enlistDisciple(state, arg);
    if (name === 'teach') return teachDisciple(state, arg);
    if (name === 'upgrade') return upgradeSect(state);
    if (name === 'farm') return sendDiscipleToGate(state, arg);
    if (name === 'forage') return sendDiscipleHunting(state, arg);
    if (name === 'contribute') return contributeToSect(state, arg);
    if (name === 'withdraw') return withdrawFromSect(state, arg);
  } else if (screen === 'military.arena') {
    if (name === 'fight') return fightChallenge(state, arg);
  } else if (!['city.hub', 'player.reputation', 'core.ledger', 'society.rankings', 'society.chronicle', 'player.destiny', 'social.network', 'npc.directory', 'politics.court', 'military.arena'].includes(screen)) {
    throw new SimError('screen.not_found', `Không có màn ${screen}.`);
  }
  throw new SimError('command.unknown', `Màn ${screen} không nhận lệnh ${commandId}.`);
}

export function previewCharacterPowerCommand(state, screenId, commandId, quantity = 1) {
  ensureCharacter(state);
  const screen = String(screenId ?? '').trim();
  const { name, arg } = splitCommand(commandId);
  const qty = quantity == null ? 1 : Math.trunc(Number(quantity)) || 1;
  if (screen === 'player.destiny' && name === 'unlock') {
    const perk = findPerk(arg);
    if (!perk) return 'Linh căn không có trong mệnh phổ.';
    return `Khai ${perk.nameVi}: tốn ${perk.cost} điểm mệnh (đang có ${state.player.destinyPoints ?? 0}). ${perk.effectVi}`;
  }
  if (screen === 'player.destiny' && name === 'train_root') {
    return `Khổ tu ${qty} lượt: cần ${6 * qty} thể lực. Nếu túi đủ ${linhThach(TRAIN_FEE * qty)} thì tốn linh thạch và 1 ngày; không đủ thì lấy ${Math.min(6, 2 * qty)} ngày.`;
  }
  if (screen === 'player.destiny' && name === 'choose_path') {
    const path = findDaoPath(arg);
    return path ? `Định đạo ${path.nameVi} (${path.titleVi}). ${path.descVi}` : 'Không có đạo lộ này.';
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && name === 'local_chat') {
    return previewLocalChat(state, arg);
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && name === 'chat') {
    const hero = findHero(arg);
    return hero ? `Đàm đạo với ${hero.nameVi} (1 lần/ngày, -4 thể lực). Giao tình hiện ${affinityOf(state, hero.id)}/100.` : 'Không thấy danh sĩ.';
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && name === 'gift') {
    const hero = findHero(arg);
    return hero ? `Tặng ${hero.nameVi} ${qty} lễ, tốn ${linhThach(GIFT_FEE * qty)}, giao tình +${15 * qty}.` : 'Không thấy danh sĩ.';
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && name === 'recruit') {
    const hero = findHero(arg);
    return hero ? `Chiêu mộ ${hero.nameVi} tốn ${linhThach(effectiveRecruitFee(state, hero))} và một ngày. Môn đồ cộng chiến lực theo chỉ số thật.` : 'Không thấy danh sĩ.';
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && name === 'learn') {
    const hero = findHero(arg);
    if (!hero) return 'Không thấy danh sĩ.';
    return `Thỉnh giáo ${hero.skillNameVi} từ ${hero.nameVi}. Cần giao tình 40, hiện ${affinityOf(state, hero.id)}. Mất một ngày.`;
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && (name === 'favor_pill' || name === 'favor_gear' || name === 'favor_fund')) {
    const hero = findHero(arg);
    const label = name === 'favor_pill' ? 'tặng 1 đan dược' : name === 'favor_gear' ? 'tặng 1 khí cụ/phù lục' : 'tiếp tế 220 linh thạch';
    return hero ? `Kết ân tình với ${hero.nameVi} bằng cách ${label} (ân tình hiện ${favorOf(state, hero.id)}/100).` : 'Không thấy danh sĩ.';
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && name === 'call_favor') {
    const [npcId, use] = String(arg ?? '').split(':');
    const hero = findHero(npcId);
    const desc = use === 'escort'
      ? '25 ân tình → Hộ pháp độ kiếp (+16 Đạo tâm)'
      : use === 'gather'
        ? '20 ân tình → Giao 2 nguyên liệu hiếm'
        : use === 'teach'
          ? '35 ân tình → Truyền ngay tuyệt kỹ'
          : use === 'mediate'
            ? '25 ân tình → Đứng ra hòa giải giảm -35 thù hận tử địch'
            : use === 'vouch'
              ? '20 ân tình → Bảo lãnh thương lộ & hắc thị 10 ngày (-20% rủi ro)'
              : '30 ân tình → Giảm 50% phí chiêu mộ';
    return hero ? `Nhờ ${hero.nameVi} trả ân tình: ${desc}.` : 'Không thấy danh sĩ.';
  }
  if ((screen === 'social.network' || screen === 'npc.directory') && name === 'sworn_bond') {
    const hero = findHero(arg);
    return hero ? `Kết bái Đạo Minh cùng ${hero.nameVi} (cần giao tình ≥85, kính trọng ≥75, thù hận <20; +20 danh vọng, hộ đạo độ kiếp & ưu đãi giao dịch).` : 'Không thấy danh sĩ.';
  }
  if (screen === 'politics.court' && name === 'align') {
    const faction = findFaction(Number(arg)) ?? FACTIONS.find((item) => item.code === arg);
    if (!faction) return 'Không có tông này.';
    return state.court?.founded?.nameVi
      ? `Giải tán ${state.court.founded.nameVi} và quy ${faction.nameVi}. Phẩm về ngoại môn, công đức giữ nguyên.`
      : `Quy ${faction.nameVi}. Phẩm về ngoại môn, công đức giữ nguyên.`;
  }
  if (screen === 'politics.court' && name === 'found') {
    const split = String(arg ?? '').indexOf(':');
    const city = split > 0 ? findCity(Number(String(arg).slice(0, split))) : findCity(state.player?.currentCityId);
    const nameVi = split > 0 ? String(arg).slice(split + 1).trim() : '';
    const where = city?.nameVi ?? 'thành đang đứng';
    return nameVi
      ? `Khai lập ${nameVi} tại ${where}, tốn ${linhThach(2000)}. Cần Kim Đan, 450 danh, và phải đang đứng tại thành đó.`
      : `Khai lập tông môn tốn ${linhThach(2000)}. Cần Kim Đan và 450 danh. Sơn môn đặt tại ${where}.`;
  }
  if (screen === 'politics.court' && name === 'serve') {
    return state.court?.founded?.nameVi
      ? 'Lo việc sơn môn 2 ngày: +12 công đức, +6 danh tiếng, thêm chút tu vi.'
      : 'Hầu việc 2 ngày: +12 công đức, +6 danh tiếng, thêm chút tu vi.';
  }
  if (screen === 'politics.court' && name === 'upgrade') {
    const founded = state.court?.founded;
    if (!founded?.nameVi) return 'Hãy khai sơn trước khi nâng cấp.';
    const level = Math.max(1, Math.trunc(founded.level ?? 1));
    if (level >= 5) return `${founded.nameVi} đã đạt cấp tối đa.`;
    const next = level + 1;
    return `Nâng ${founded.nameVi} lên cấp ${next}: ${linhThach(250 * next)} và ${15 * next} cống hiến. Phải đang ở sơn môn.`;
  }
  if (screen === 'politics.court' && name === 'farm') {
    const [idText, gateId] = String(arg ?? '').split(':');
    const disciple = (state.court?.founded?.disciples ?? []).find((item) => String(item.id) === String(idText));
    const gate = (state.worldSim?.gates ?? []).find((item) => String(item.id) === String(gateId));
    if (!disciple || !gate) return 'Không thấy đệ tử hoặc liệt phùng ấy.';
    const days = 2 + (gate.danger ?? 1);
    return `${disciple.nameVi} đi farm ${gate.titleVi} trong ${days} ngày, mang yêu hạch và cống hiến về kho tông.`;
  }
  if (screen === 'politics.court' && name === 'forage') {
    const disciple = (state.court?.founded?.disciples ?? []).find((item) => String(item.id) === String(arg));
    return disciple ? `${disciple.nameVi} săn vật phẩm 2 ngày rồi cống về kho tông.` : 'Không có đệ tử ấy.';
  }
  if (screen === 'politics.court' && name === 'contribute') {
    const item = findItem(Number(arg));
    if (!item) return 'Không có vật phẩm ấy.';
    const gain = Math.max(2, Math.round((item.basePrice ?? 10) / 10));
    return `Cống 1 ${item.nameVi} từ túi thành này. Cống hiến +${gain}.`;
  }
  if (screen === 'politics.court' && name === 'withdraw') {
    const item = findItem(Number(arg));
    return item ? `Lấy 1 ${item.nameVi} từ kho tông về túi sơn môn.` : 'Không có vật phẩm ấy.';
  }
  if (screen === 'politics.court' && name === 'promote') {
    const office = findOffice(Math.trunc(Number(arg)));
    return office ? `Thăng ${office.titleVi} cần ${office.fameRequired} danh, ${office.meritRequired} công và cảnh giới bậc ${office.minRealmTier ?? 0}. Bổng tháng ${linhThach(office.monthlyStipend)}.` : 'Không có phẩm này.';
  }
  if (screen === 'military.arena' && name === 'fight') {
    const [challengeId, stance] = String(arg ?? '').split(':');
    const challenge = findChallenge(challengeId);
    if (!challenge) return 'Không có yêu đài này.';
    const technique = daoCombatTechnique(state);
    const extra = stance === 'fierce'
      ? ' +10 (Cường Công)'
      : stance === 'qi'
        ? ` +${18 + (state.cultivation?.realmTier ?? 0) * 4} (Ngự Khí, tốn 20 khí)`
        : stance === 'path'
          ? (technique ? ` (${technique.nameVi}: ${technique.costVi})` : ' (chưa định đạo)')
          : ' (Vững)';
    return `Một ngày quyết ${challenge.nameVi}. Nền ${basePower(state)}${extra} + quẻ 0–15, ngưỡng ${threatOf(challenge)}.`;
  }
  return 'Lệnh này không đổi sổ.';
}

/**
 * Pays the sect stipend on each month boundary and writes a chronicle beat every 10 days.
 * The clock must already include these `days` before the call.
 */
export function tickWorldEvents(state, days) {
  ensureCharacter(state);
  const span = Math.max(0, Math.min(720, Math.trunc(Number(days) || 0)));
  if (span <= 0) return;
  const end = Math.trunc(state.clock.dayIndex ?? 0);
  const start = Math.max(0, end - span);
  for (let dayIndex = start + 1; dayIndex <= end; dayIndex += 1) {
    const date = fromDayIndex(dayIndex);
    tickSectDuties(state, dayIndex);
    if (date.day === 1) {
      const monthKey = `${date.year}-${String(date.month).padStart(2, '0')}`;
      if (state.court.lastStipendMonthKey !== monthKey) {
        state.court.lastStipendMonthKey = monthKey;
        const founded = foundedSectOf(state);
        const office = officeOf(state);
        const stipend = founded ? founderStipend(state) : office.monthlyStipend;
        const titleVi = founded ? 'Tông Chủ Khai Sơn' : office.titleVi;
        if (founded) {
          tickSectDisciples(state);
          tickSectUpkeep(state, monthKey);
        }
        if (stipend > 0) {
          earnLinhThach(state, stipend, 'court.stipend', `Bổng lộc ${titleVi}`);
          pushChronicle(state, {
            id: `stipend:${monthKey}`,
            dayIndex,
            dateShort: formatDateShort(date),
            title: 'Bổng lộc tông môn',
            narrative: `${titleVi} nhận ${linhThach(stipend)} bổng đầu tháng.`,
            cityId: state.player.currentCityId,
            nameVi: findCity(state.player.currentCityId)?.nameVi ?? '',
          });
        }
      }
    }
    if (dayIndex % 10 === 0) {
      const beat = WORLD_BEATS[Math.floor(dayIndex / 10) % WORLD_BEATS.length];
      const cityName = findCity(state.player.currentCityId)?.nameVi ?? 'thành này';
      const sky = getCelestialPhenomenon(dayIndex);
      pushChronicle(state, {
        id: `world:${beat.code}:${dayIndex}`,
        dayIndex,
        dateShort: formatDateShort(date),
        title: beat.title,
        narrative: beat.tell(cityName, sky.nameVi),
        cityId: state.player.currentCityId,
        nameVi: cityName,
      });
    }
  }
}

