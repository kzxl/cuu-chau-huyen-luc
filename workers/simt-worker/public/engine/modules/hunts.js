/** Bounties: governors post beasts prowling near their city. A hunt is fought in that city, before the notice runs out. */
import { createRng } from '../core/rng.js';
import { SimError } from '../core/state.js';
import { CITIES, findCity, findShortestPath } from '../core/world-data.js';
import { biomeOfCity, familiesForBiome, MONSTER_FAMILIES } from './bestiary-data.js';
import { fightFoe, foeOdds, stanceCommands, warForTier } from './character/combat.js';
import { addFame, addProgress, earnLinhThach } from './character/shared.js';
import { findItem } from './economy-data.js';
import { addQty } from './economy/shared.js';
import { governorOf } from './local-npcs.js';
import { adjustAffinity, pushWorldFeed } from './npc-interactions/shared.js';
import { huntNoticeParts } from './notices.js';
import { sharePartyLoot } from './party.js';
import { rollRecipeScrollDrop } from './recipe-scrolls.js';
import { rollMonsterMods, computeMonsterLootScaling } from './monster-mods.js';
import { computeCombatAffixModifiers } from './crafting-affixes.js';
import { hash32 } from './skills/catalog.js';
import { grantSealDrop } from './skills/support-seals.js';

const GRADES = {
  easy: { war: 0.85, pay: 0.7, affinity: 4 },
  fair: { war: 1, pay: 1, affinity: 4 },
  hard: { war: 1.35, pay: 1.6, affinity: 6 },
};
const BOARD_GRADES = ['fair', 'easy', 'easy', 'fair', 'hard'];
const MAX_TRAVEL_DAYS = 6;
/** After a win the city has no new notice for this long, so a bounty cannot be farmed without moving on. */
const QUIET_DAYS = 15;
const EPITHETS = ['Một Mắt', 'Mắt Đỏ', 'Mắt Trắng', 'Sẹo Dài', 'Da Đá', 'Da Đồng', 'Lưng Sắt', 'Vai Gù', 'Bóng Đêm', 'Khát Máu', 'Thành Tinh', 'Trăm Tuổi', 'Què Chân', 'Đốm Lam', 'Toàn Thân Đen'];

const today = (state) => Math.trunc(Number(state.clock?.dayIndex) || 0);
const cityHere = (state) => Number(state.player?.currentCityId ?? 1);
const realmTierOf = (state) => Math.max(0, Math.min(5, Math.trunc(Number(state.cultivation?.realmTier) || 0)));
const daysBetween = (from, to) => (from === to ? 0 : findShortestPath(from, to).baseDays);
const liveHunts = (state) => (state.hunts?.list ?? []).filter((hunt) => hunt.expiresDay >= today(state));
const isResting = (state, hunt) => hunt.triedDay != null && today(state) <= hunt.triedDay + 1;

/** A hunt still on the board on `day`, or undefined. */
export function liveHunt(state, id, day = today(state)) {
  return (state.hunts?.list ?? []).find((hunt) => hunt.id === Number(id) && hunt.expiresDay >= day);
}

/** Takes a finished hunt off the board; its city then stays quiet for a while. */
export function closeHunt(state, hunt) {
  state.hunts.list = state.hunts.list.filter((entry) => entry.id !== hunt.id);
  state.hunts.quietUntil = { ...state.hunts.quietUntil, [hunt.cityId]: today(state) + QUIET_DAYS };
}

function boardOf(state) {
  if (!Array.isArray(state.hunts?.list)) state.hunts = { nextId: 1, list: [], quietUntil: {} };
  state.hunts.quietUntil ??= {};
  return state.hunts;
}

/** The first grade the board still lacks. */
function missingGrade(list) {
  const left = [...BOARD_GRADES];
  for (const hunt of list) {
    const index = left.indexOf(hunt.grade);
    if (index >= 0) left.splice(index, 1);
  }
  return left[0] ?? 'fair';
}

function postHunt(state, rng, cityId, travelDays) {
  const board = state.hunts;
  const biome = biomeOfCity(findCity(cityId));
  const family = rng.pick(familiesForBiome(biome.code));
  const isFresh = (epithet) => !board.list.some((hunt) => hunt.nameVi.endsWith(` ${epithet}`));
  const nameVi = `${family.minion.nameVi} ${rng.pick(EPITHETS.filter(isFresh))}`;
  const grade = missingGrade(board.list);
  const playerTier = realmTierOf(state);
  const cityDanger = Math.max(1, Math.min(5, Math.trunc(Number(findCity(cityId)?.dangerLevel) || 1)));
  const localTier = Math.max(0, Math.min(5, cityDanger - 1));
  const effectiveTier = Math.max(0, Math.min(5, playerTier + 1, Math.round(localTier * 0.7 + playerTier * 0.3)));
  const pay = (base, perTier) => Math.round((base + effectiveTier * perTier) * GRADES[grade].pay);
  const day = today(state);
  board.list.push({
    id: board.nextId++,
    cityId,
    familyCode: family.code,
    nameVi,
    element: family.element,
    grade,
    realmTier: effectiveTier,
    huntTier: effectiveTier,
    postedForPlayerTier: playerTier,
    dangerLevel: Math.min(6, effectiveTier + 1),
    recommendedWar: Math.round(warForTier(effectiveTier) * GRADES[grade].war),
    postedDay: day,
    expiresDay: day + Math.max(rng.nextInt(10, 20), travelDays + 4),
    reward: { cash: pay(110, 106), exp: pay(40, 32), fame: pay(9, 8), qi: pay(8, 6), itemId: rng.pick(family.dropIds) },
  });
}

/** Clears notices that ran out and fills the board again. Doing it twice on one day changes nothing. */
export function tickHunts(state) {
  const board = boardOf(state);
  const day = today(state);
  const here = cityHere(state);
  // Notices meant for a stronger past life.
  const playerTier = realmTierOf(state);
  board.list = board.list.filter((hunt) => (hunt.postedForPlayerTier == null || hunt.postedForPlayerTier <= playerTier) && hunt.realmTier <= Math.min(5, playerTier + 1));
  const gone = board.list.find((hunt) => hunt.expiresDay < day);
  if (gone) {
    board.list = liveHunts(state);
    pushWorldFeed(state, { kind: 'hunt', cityId: gone.cityId, titleVi: 'Lệnh truy nã hết hạn', bodyVi: `${gone.nameVi} đã bỏ đi khỏi vùng ${findCity(gone.cityId).nameVi}.` });
  }
  for (const [cityId, until] of Object.entries(board.quietUntil)) if (until <= day) delete board.quietUntil[cityId];

  const isFree = (cityId) => !(cityId in board.quietUntil) && !board.list.some((hunt) => hunt.cityId === cityId);
  const wantsHere = isFree(here);
  if (!wantsHere && board.list.length >= BOARD_GRADES.length) return;

  // A stream of its own: posting notices must not shift the luck of anything else.
  const rng = createRng((Math.trunc(Number(state.meta?.seed) || 1) + day * 7919 + board.nextId * 104729) >>> 0 || 1);
  if (wantsHere) {
    if (board.list.length >= BOARD_GRADES.length) {
      const farthest = board.list.reduce((a, b) => (daysBetween(here, b.cityId) > daysBetween(here, a.cityId) ? b : a));
      board.list = board.list.filter((hunt) => hunt !== farthest);
    }
    postHunt(state, rng, here, 0);
  }
  const nearby = CITIES.filter((city) => city.id !== here && isFree(city.id))
    .map((city) => ({ cityId: city.id, days: daysBetween(here, city.id) }))
    .sort((a, b) => a.days - b.days || a.cityId - b.cityId);
  while (board.list.length < BOARD_GRADES.length && nearby.length > 0) {
    // A remote city may have too few neighbours in range: then the nearest ones do.
    const inRange = nearby.filter((entry) => entry.days <= MAX_TRAVEL_DAYS).length;
    const [next] = nearby.splice(rng.nextInt(0, Math.min(5, Math.max(1, inRange)) - 1), 1);
    postHunt(state, rng, next.cityId, next.days);
  }
}

export function huntFoe(hunt) {
  return {
    code: `hunt_${hunt.familyCode}`,
    nameVi: hunt.nameVi,
    dangerLevel: hunt.dangerLevel,
    element: hunt.element,
    recommendedWar: hunt.recommendedWar,
    glyph: MONSTER_FAMILIES.find((family) => family.code === hunt.familyCode)?.minion.glyph ?? '獸',
    art: hunt.familyCode,
    contextKey: `hunt:${hunt.id}`,
    isMajor: hunt.grade === 'hard',
  };
}

function flagOf(best) {
  if (best >= 60) return { text: `Vừa sức · thắng ~${best}%`, tone: 'good' };
  if (best >= 20) return { text: `Hiểm · thắng ~${best}%`, tone: 'warn' };
  return { text: `Quá sức · thắng ~${best}%`, tone: 'danger' };
}

const rewardText = (reward, cash = reward.cash) => `${cash} linh thạch, ${reward.exp} tu vi, ${reward.qi} linh khí, ${reward.fame} danh vọng, 1 ${findItem(reward.itemId).nameVi}`;

export function renderHuntsSection(state) {
  const here = cityHere(state);
  const day = today(state);
  const rows = liveHunts(state)
    .sort((a, b) => Number(b.cityId === here) - Number(a.cityId === here) || a.expiresDay - b.expiresDay)
    .map((hunt) => {
      const isHere = hunt.cityId === here;
      const resting = isResting(state, hunt);
      const odds = foeOdds(state, huntFoe(hunt));
      const governor = governorOf(hunt.cityId);
      const best = Math.max(...Object.values(odds).filter(Number.isFinite));
      // Paying someone else comes first only when the player cannot do it.
      const notice = huntNoticeParts(state, hunt.id, { canPost: isHere, isQuick: resting || best < 20 });
      return {
        key: `hunt:${hunt.id}`,
        title: hunt.nameVi,
        art: hunt.familyCode,
        cells: [hunt.nameVi, findCity(hunt.cityId).nameVi, `Còn ${hunt.expiresDay - day} ngày`, `${hunt.reward.cash} linh thạch`],
        commands: [...(isHere && !resting ? stanceCommands(state, `hunt:${hunt.id}`, odds) : []), ...notice.commands],
        focusCityId: isHere ? undefined : hunt.cityId,
        flag: notice.flag ?? (resting ? { text: 'Đang lẩn trốn, ngày kia mới thấy lại', tone: 'warn' } : flagOf(best)),
        isMuted: resting,
        details: [
          ...notice.details,
          { label: 'Người treo thưởng', value: `${governor.titleVi} ${governor.nameVi}, hảo cảm +${GRADES[hunt.grade].affinity} khi xong việc` },
          { label: 'Hành', value: hunt.element },
          { label: 'Thưởng', value: rewardText(hunt.reward) },
        ],
        tags: ['hunt'],
      };
    });
  return { heading: 'Lệnh truy nã', columns: ['Yêu thú', 'Thành', 'Thời hạn', 'Thưởng'], rows, emptyText: 'Chưa thành nào gần đây treo thưởng.', viewMode: 'DefaultTable' };
}

function findHunt(state, id) {
  const hunt = liveHunt(state, id);
  if (!hunt) throw new SimError('hunt.gone', 'Lệnh truy nã này không còn nữa.');
  return hunt;
}

export function previewHuntCommand(state, commandId) {
  const hunt = findHunt(state, String(commandId).split(':')[1]);
  return `Săn ${hunt.nameVi} ở ${findCity(hunt.cityId).nameVi}. Thắng nhận ${rewardText(hunt.reward)}.`;
}

/** `hunt:<id>:<steady|fierce|qi|path>` */
export function executeHuntCommand(state, commandId) {
  const [, id, stance] = String(commandId).split(':');
  const hunt = findHunt(state, id);
  if (hunt.cityId !== cityHere(state)) throw new SimError('hunt.away', `${hunt.nameVi} quanh quẩn ở ${findCity(hunt.cityId).nameVi}. Hãy tới đó trước.`);
  if (isResting(state, hunt)) throw new SimError('hunt.resting', `${hunt.nameVi} đang lẩn trốn, ngày kia mới lộ mặt.`);

  const fight = fightFoe(state, huntFoe(hunt), stance);
  if (!fight.won) {
    hunt.triedDay = today(state);
    return { message: `${fight.summaryVi}${fight.noteVi}`, daysAdvanced: 1, clash: fight.clash };
  }
  const { reward } = hunt;
  const governor = governorOf(hunt.cityId);
  const monsterMods = hunt.grade === 'hard' ? rollMonsterMods({ seed: `${state?.meta?.seed ?? 1}:hunt:${hunt.id}:${today(state)}`, danger: hunt.dangerLevel, countOverride: 2 + (hash32(`${state?.meta?.seed ?? 1}:hunt-mod-count:${hunt.id}:${today(state)}`) % 2) }) : null;
  const lootScaling = monsterMods ? computeMonsterLootScaling(monsterMods, computeCombatAffixModifiers(state)) : null;
  const sealDrop = hunt.grade === 'hard' ? grantSealDrop(state, `${state?.meta?.seed ?? 1}:hunt:${hunt.id}:${today(state)}`, { rarity: monsterMods?.rarity || 'rare', isBoss: true }) : null;
  const cash = Math.round(reward.cash * (fight.extraCashMult ?? 1) * (lootScaling?.quantityMult ?? 1));
  if (lootScaling?.bonusEssence > 0) {
    state.player.workshop = { ...(state.player.workshop || {}), artifactEssence: (Number(state.player.workshop?.artifactEssence) || 0) + lootScaling.bonusEssence };
  }
  if (monsterMods?.mods.some((mod) => mod.id === 'regenerating_blood')) {
    const maxStamina = Math.max(1, Number(state.player?.maxStamina ?? 120));
    state.player.stamina = Math.min(maxStamina, Math.max(0, Number(state.player?.stamina) || 0) + Math.max(1, Math.round(maxStamina * 0.08)));
  }
  const loot = sharePartyLoot(state, cash);
  earnLinhThach(state, loot.cash, 'hunt.reward', `Tiền thưởng hạ ${hunt.nameVi}`);
  addProgress(state, reward.exp, reward.qi);
  addFame(state, reward.fame);
  addQty(state, hunt.cityId, reward.itemId, 1);
  adjustAffinity(state, governor.id, GRADES[hunt.grade].affinity);
  const drop = rollRecipeScrollDrop(state, {
    source: 'hunt_notice',
    sourceKey: hunt.id,
    sourceTier: hunt.huntTier,
    bonusPermille: 30 * (hunt.grade || 0),
  });
  closeHunt(state, hunt);
  pushWorldFeed(state, { kind: 'hunt', cityId: hunt.cityId, npcId: governor.id, titleVi: 'Trừ được yêu thú', bodyVi: `${state.player.name} hạ ${hunt.nameVi}, ${governor.nameVi} trao thưởng tại ${findCity(hunt.cityId).nameVi}.` });
  return { message: `${fight.summaryVi} ${governor.nameVi} trao ${rewardText(reward, cash)}.${loot.noteVi}${drop.noteVi ?? ''}${sealDrop?.noteVi ?? ''}${fight.noteVi}`, daysAdvanced: 1, clash: fight.clash };
}

export function huntSignals(state) {
  return liveHunts(state).map((hunt) => ({ id: hunt.id, cityId: hunt.cityId, titleVi: hunt.nameVi, daysRemaining: hunt.expiresDay - today(state) }));
}
