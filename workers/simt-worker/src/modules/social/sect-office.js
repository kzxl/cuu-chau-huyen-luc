/** Sect office: ranks (phẩm trật), court service and duties, alignment, and the court screen. */
import { SimError, ensureWorldSimState } from '../../core/state.js';
import { CULTIVATION_TIERS, FACTIONS, findFaction } from '../../core/world-data.js';
import { COURT_OFFICES, findHero } from '../character-data.js';
import { getSectVeinWarView } from '../sect-vein-war.js';
import {
  addFame,
  addFatigue,
  addProgress,
  assertCanExert,
  chronicleNow,
  command,
  detail,
  elementLabel,
  ensureCharacter,
  findOffice,
  foundedSectOf,
  founderStipend,
  linhThach,
  metric,
  officeOf,
  resolvePlayerSect,
  row,
  screenDto,
  section,
} from '../character/shared.js';
import {
  contributeSection,
  discipleCap,
  disciplesOf,
  ensureFoundedBooks,
  foundingGaps,
  foundingSection,
  foundingView,
  gateDutySection,
  mountainSection,
  recruitSection,
  sectLevel,
  sectUpkeepCost,
  storeSection,
} from './founded-sect.js';

function courtTitle(state) {
  return foundedSectOf(state) ? 'Tông Chủ Khai Sơn' : officeOf(state).titleVi;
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
    sectVeinWar: getSectVeinWarView(state),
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
