/**
 * Dao Companion (Đạo lữ) dynamic letter engine.
 *
 * `composeCompanionLetter` is PURE: it never mutates `state` and never advances `state.rngState`.
 * Variety comes from an isolated RNG seeded by (campaignSeed, npcId, ctx, floor(dayIndex / 30)),
 * so the same letter is stable for a whole month and re-rendering is free.
 */
import { createRng } from '../../core/rng.js';
import { DAYS_PER_MONTH, DAYS_PER_YEAR } from '../../core/time-balance.js';
import { findCity, findShortestPath } from '../../core/world-data.js';
import { findHero } from '../character-data.js';
import {
  MET_RECENT_DAYS,
  UNSEEN_LONG_DAYS,
  activeBonds,
  campaignSeedOf,
  findBond,
  findFormerBond,
  fnv1a,
  lastSeenDayOf,
  npcLifespan,
  readPlayerLifespan,
} from './core.js';

/** Priority order: the first matching context wins. */
export const LETTER_CONTEXTS = Object.freeze([
  'posthumous',
  'farewell',
  'player_dying',
  'tribulation',
  'wounded',
  'after_deathmatch',
  'newly_bonded',
  'long_apart',
  'together',
  'daily',
]);

/** The 5 generated banner assets. */
export const LETTER_BANNERS = Object.freeze(['letter-farewell', 'letter-moon', 'letter-rain', 'letter-bamboo', 'letter-storm']);

const CONTEXT_BANNER = Object.freeze({
  posthumous: 'letter-farewell',
  farewell: 'letter-farewell',
  player_dying: 'letter-farewell',
  tribulation: 'letter-storm',
  after_deathmatch: 'letter-storm',
  wounded: 'letter-rain',
  long_apart: 'letter-rain',
  newly_bonded: 'letter-moon',
  together: 'letter-moon',
});

const CONTEXT_TONE = Object.freeze({
  posthumous: 'elegy',
  farewell: 'elegy',
  player_dying: 'grave',
  tribulation: 'resolute',
  wounded: 'worried',
  after_deathmatch: 'relieved',
  newly_bonded: 'tender',
  long_apart: 'longing',
  together: 'warm',
  daily: 'calm',
});

const FAREWELL_YEARS = 10;
const FAREWELL_RATIO = 0.10;
const PLAYER_DYING_RATIO = 0.10;
const NEWLY_BONDED_DAYS = 30;
const DEATHMATCH_WINDOW_DAYS = 7;
const PS_HEART_DEMON = 40;
const PS_PLAYER_RATIO = 0.25;

/** Seasons of the 12-month calendar (month 1..12). */
function seasonOf(month) {
  const m = Math.max(1, Math.min(12, Math.trunc(Number(month) || 1)));
  if (m <= 3) return 'spring';
  if (m <= 6) return 'summer';
  if (m <= 9) return 'autumn';
  return 'winter';
}

const SEASON_BANNER = Object.freeze({ spring: 'letter-bamboo', summer: 'letter-bamboo', autumn: 'letter-moon', winter: 'letter-rain' });
const SEASON_VI = Object.freeze({ spring: 'xuân', summer: 'hạ', autumn: 'thu', winter: 'đông' });

/**
 * Vietnamese fallback templates: `{ opening: [...], body: [...], closing: [...] }` per context.
 * The i18n key of a line is `companion.letter.<ctx>.<part>.<index>`; params fill `{name}` placeholders.
 */
const VI = Object.freeze({
  posthumous: {
    opening: ['Nếu thư này đến tay {playerName}, ta đã về cõi khác rồi.', 'Thư này ta viết từ trước, dặn người giữ đến ngày ta đi.'],
    body: ['{bondYears} năm kết duyên, ta chưa từng hối tiếc một ngày.', 'Đừng để tâm ma vì ta mà nổi, hãy đi tiếp con đường của {playerName}.'],
    closing: ['Kiếp sau, nếu gặp lại, ta vẫn nhận ra {playerName}.', 'Giữ gìn lấy thân, ấy là điều cuối ta xin.'],
  },
  farewell: {
    opening: ['Thọ nguyên của ta chẳng còn bao lâu, chỉ chừng {remainingYears} năm.', 'Gần đây ta thấy tóc mai bạc nhanh hơn tu vi tăng.'],
    body: ['Từ {npcCity} đến chỗ {playerName}, đường đi {travelText}. Nếu được, hãy về gặp ta một lần.', 'Những năm còn lại, ta chỉ mong được ngồi cạnh {playerName} nghe mưa.'],
    closing: ['Đừng buồn, tu hành vốn là vậy.', 'Ta đợi.'],
  },
  player_dying: {
    opening: ['Ta nghe tin thọ nguyên của {playerName} sắp cạn, lòng rối như tơ vò.', 'Tin về thọ nguyên của {playerName} khiến ta mất ngủ nhiều đêm.'],
    body: ['Ta đang tìm khắp {npcCity} một phương thuốc kéo dài tuổi thọ.', 'Hãy sớm chọn người truyền thừa, đừng để đạo thống đứt đoạn.'],
    closing: ['Dù thế nào, ta cũng ở bên {playerName}.', 'Đừng đi trước ta.'],
  },
  tribulation: {
    opening: ['Nghe nói {playerName} sắp độ kiếp, ta đã thắp hương cầu trời.', 'Lôi vân tụ về phía {playerName}, ta thấy được từ {npcCity}.'],
    body: ['Nhớ giữ đạo tâm vững, đừng để tâm ma thừa cơ.', 'Nếu cần người hộ pháp, chỉ cần một lời.'],
    closing: ['Ta đợi tin vui.', 'Qua được kiếp này, ta mời rượu.'],
  },
  wounded: {
    opening: ['Nghe tin {playerName} bị thương, ta không yên lòng.', 'Thương thế của {playerName} đã đỡ chưa?'],
    body: ['Ta gửi kèm vài lời dặn: nghỉ ngơi cho đủ, đừng cậy mạnh.', 'Đường từ {npcCity} xa {travelText}, nếu không ta đã tới ngay.'],
    closing: ['Mau khỏe lại.', 'Đừng để ta lo thêm nữa.'],
  },
  after_deathmatch: {
    opening: ['Trận sinh tử vừa rồi, ta nghe kể mà tim thắt lại.', 'May mà {playerName} vẫn còn đứng đó.'],
    body: ['Ân oán giang hồ, nên dừng đúng lúc.', 'Lần sau có trận như vậy, hãy báo ta cùng đi.'],
    closing: ['Bình an là đủ.', 'Ta chỉ cần {playerName} trở về.'],
  },
  newly_bonded: {
    opening: ['Mới kết duyên chưa bao lâu mà ta đã nhớ {playerName}.', 'Từ hôm kết duyên, ta thấy trời {season} cũng dịu hơn.'],
    body: ['Song tu cùng nhau, đạo lộ hẳn bớt cô quạnh.', 'Ta đã khắc tên {playerName} vào ngọc bội mang theo bên mình.'],
    closing: ['Mong sớm gặp lại.', 'Giữ gìn nhé.'],
  },
  long_apart: {
    opening: ['Đã {daysApart} ngày ta chưa gặp {playerName}.', 'Đã lâu lắm rồi, {playerName} còn nhớ ta chăng?'],
    body: ['Từ {npcCity} đến {playerCity}, đường đi {travelText}, ta vẫn đếm từng dặm.', 'Trăng ở {npcCity} tròn rồi khuyết, ta vẫn đợi.'],
    closing: ['Khi nào rảnh, về thăm ta.', 'Đừng để ta chờ thêm một mùa nữa.'],
  },
  together: {
    opening: ['Cùng ở {npcCity} mà viết thư, nghe có hơi thừa.', 'Ngay cạnh nhau vẫn muốn viết vài dòng.'],
    body: ['Tối nay cùng ngắm trăng, được không?', 'Ta đã pha sẵn trà, chờ {playerName} về.'],
    closing: ['Đến sớm.', 'Đừng để trà nguội.'],
  },
  daily: {
    opening: ['Trời {season} ở {npcCity}, gió thổi nhẹ.', 'Một ngày {season} yên ả ở {npcCity}.'],
    body: ['Tu vi của ta vẫn tiến đều, chỉ thiếu người luận đạo.', 'Ở đây mọi sự bình thường, chỉ là thiếu {playerName}.'],
    closing: ['Bảo trọng.', 'Chờ thư hồi âm.'],
  },
});

const PS_VI = Object.freeze({
  heart_demon: 'T.B. Tâm ma của {playerName} đã lên {heartDemon}, hãy tĩnh tâm trước khi đột phá.',
  player_lifespan: 'T.B. Thọ nguyên của {playerName} chỉ còn {playerRemainingYears} năm, đừng quên chọn truyền nhân.',
  token: 'T.B. Tín vật ta trao, xin {playerName} luôn mang theo.',
});

function fill(template, params) {
  return String(template).replace(/\{(\w+)\}/g, (_, k) => (params[k] == null ? '' : String(params[k])));
}

function int(v, fallback = 0) {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? n : fallback;
}

function npcCityIdOf(state, hero) {
  const stored = int(state?.worldSim?.npcLocations?.[hero?.id], 0);
  if (stored > 0 && findCity(stored)) return stored;
  return int(hero?.cityId, 1) || 1;
}

/** Travel distance via the real route graph. */
export function travelBetween(fromCityId, toCityId) {
  const from = int(fromCityId, 0);
  const to = int(toCityId, 0);
  if (!from || !to || from === to) return { days: 0, months: 0, remDays: 0, reachable: true, textVi: 'ngay trước mắt' };
  const path = findShortestPath(from, to);
  const reachable = path.pathNodeIds.length > 0;
  const days = Math.max(0, Math.round(Number(path.baseDays) || 0));
  const months = Math.floor(days / DAYS_PER_MONTH);
  const remDays = days % DAYS_PER_MONTH;
  let textVi;
  if (!reachable) textVi = 'không có đường';
  else if (months > 0 && remDays > 0) textVi = `${months} tháng ${remDays} ngày`;
  else if (months > 0) textVi = `${months} tháng`;
  else textVi = `${days} ngày`;
  return { days, months, remDays, reachable, textVi };
}

function recentDeathmatch(state, dayIndex) {
  const explicit = Math.max(int(state?.worldSim?.lastDeathmatchDay, -1), int(state?.arena?.lastDeathmatchDay, -1));
  if (explicit >= 0 && dayIndex - explicit <= DEATHMATCH_WINDOW_DAYS) return true;
  const chronicle = Array.isArray(state?.chronicle) ? state.chronicle : [];
  // Chronicle may be newest-first (unshift) or newest-last (push): scan both ends briefly.
  const sample = [...chronicle.slice(0, 8), ...chronicle.slice(-8)];
  return sample.some((e) => e && dayIndex - int(e.dayIndex, -99999) <= DEATHMATCH_WINDOW_DAYS
    && /Tử Địch|sinh tử/i.test(`${e.title ?? ''} ${e.narrative ?? ''}`));
}

/** Pick the highest-priority context for this companion. Pure. */
export function resolveLetterContext(state, npcId) {
  const hero = findHero(npcId);
  if (!hero) return null;
  const bond = findBond(state, hero.id);
  const former = bond ? null : findFormerBond(state, hero.id);
  if (!bond && former?.passedDay != null) return 'posthumous';
  if (!bond) return null;
  const dayIndex = int(state?.clock?.dayIndex, 0);
  const life = npcLifespan(state, hero.id);
  if (life.remainingYears <= FAREWELL_YEARS || life.ratio <= FAREWELL_RATIO) return 'farewell';
  const player = readPlayerLifespan(state);
  if (player.ratio <= PLAYER_DYING_RATIO) return 'player_dying';
  if (state?.activeSession?.kind === 'tribulation') return 'tribulation';
  if (Array.isArray(state?.player?.wounds) && state.player.wounds.length > 0) return 'wounded';
  if (recentDeathmatch(state, dayIndex)) return 'after_deathmatch';
  if (dayIndex - int(bond.bondedDay) <= NEWLY_BONDED_DAYS) return 'newly_bonded';
  const together = npcCityIdOf(state, hero) === int(state?.player?.currentCityId, 0);
  const daysApart = Math.max(0, dayIndex - lastSeenDayOf(state, bond));
  if (!together && daysApart >= UNSEEN_LONG_DAYS) return 'long_apart';
  if (together) return 'together';
  return 'daily';
}

/**
 * Compose a companion letter. ZERO mutation of `state` (including `rngState`).
 * Returns `{ ctx, bannerCode, tone, seenKey, lines: [{ key, params }], viFallbackText }`, or null when
 * the NPC is neither bonded nor a departed companion.
 */
export function composeCompanionLetter(state, npcId, locale = 'vi') {
  const hero = findHero(npcId);
  if (!hero) return null;
  const ctx = resolveLetterContext(state, hero.id);
  if (!ctx) return null;

  const dayIndex = int(state?.clock?.dayIndex, 0);
  const monthBucket = Math.floor(dayIndex / DAYS_PER_MONTH);
  const rng = createRng(fnv1a(`${campaignSeedOf(state)}:${hero.id}:${ctx}:${monthBucket}`) || 1);

  const bond = findBond(state, hero.id);
  const former = bond ? null : findFormerBond(state, hero.id);
  const playerCityId = int(state?.player?.currentCityId, 0);
  const npcCityId = npcCityIdOf(state, hero);
  const travel = travelBetween(playerCityId, npcCityId);
  const life = npcLifespan(state, hero.id);
  const player = readPlayerLifespan(state);
  const season = seasonOf(state?.clock?.month);
  const daysApart = bond ? Math.max(0, dayIndex - lastSeenDayOf(state, bond)) : 0;
  const bondYears = bond
    ? Math.floor(Math.max(0, dayIndex - int(bond.bondedDay)) / DAYS_PER_YEAR)
    : int(former?.years, 0);

  const params = {
    npcName: hero.nameVi,
    playerName: String(state?.player?.name || 'Đạo hữu'),
    npcCity: findCity(npcCityId)?.nameVi ?? '',
    playerCity: findCity(playerCityId)?.nameVi ?? '',
    travelDays: travel.days,
    travelMonths: travel.months,
    travelRemDays: travel.remDays,
    travelText: travel.textVi,
    remainingYears: Math.max(0, Math.floor(life.remainingYears)),
    playerRemainingYears: Math.max(0, Math.floor(player.remainingYears)),
    daysApart,
    bondYears,
    season: SEASON_VI[season],
    seasonCode: season,
    heartDemon: int(state?.cultivation?.heartDemon, 0),
    metRecently: bond ? daysApart <= MET_RECENT_DAYS : false,
    bondsCount: activeBonds(state).length,
  };

  const tpl = VI[ctx];
  const lines = [];
  for (const part of ['opening', 'body', 'closing']) {
    const options = tpl[part];
    const idx = rng.nextInt(0, options.length - 1);
    lines.push({ key: `companion.letter.${ctx}.${part}.${idx}`, params, text: fill(options[idx], params) });
  }

  // Independent postscripts (may stack).
  if (ctx !== 'posthumous') {
    if (params.heartDemon >= PS_HEART_DEMON) {
      lines.push({ key: 'companion.letter.ps.heart_demon', params, text: fill(PS_VI.heart_demon, params) });
    }
    if (ctx !== 'player_dying' && player.ratio <= PS_PLAYER_RATIO) {
      lines.push({ key: 'companion.letter.ps.player_lifespan', params, text: fill(PS_VI.player_lifespan, params) });
    }
    if (bond?.tokenInstanceId) {
      lines.push({ key: 'companion.letter.ps.token', params: { ...params, tokenInstanceId: bond.tokenInstanceId }, text: fill(PS_VI.token, params) });
    }
  }

  const viFallbackText = [`${params.playerName} thân gửi,`, ...lines.map((l) => l.text), `— ${hero.nameVi}`].join('\n');
  return {
    ctx,
    locale: String(locale || 'vi'),
    bannerCode: CONTEXT_BANNER[ctx] ?? SEASON_BANNER[season],
    tone: CONTEXT_TONE[ctx],
    seenKey: `${hero.id}:${ctx}:${monthBucket}`,
    lines: lines.map(({ key, params: p }) => ({ key, params: p })),
    viFallbackText,
  };
}
