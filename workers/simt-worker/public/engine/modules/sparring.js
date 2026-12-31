/** Asking someone in the city for a friendly bout. Three rounds of the same session a hero's written challenge opens. */
import { SimError, ensureCultivationState, ensureWorldSimState, syncSubStage } from '../core/state.js';
import { findHero, getNpcPersona } from './character-data.js';
import { computeCombatBreakdown } from './character-power.js';
import { addFame } from './character/shared.js';
import { findLocalNpc, localCityOf } from './local-npcs.js';
import { startSparSession } from './npc-interactions/sessions.js';
import { adjustAffinity, npcCityOf, recordNpcMemory } from './npc-interactions/shared.js';
import { getNpcDynamicState } from './world-sim.js';

/** What each side can roll in one round, and what the fierce move adds. */
export const SPAR_ROLLS = { player: [10, 26], npc: [10, 24], fierce: 3 };
const REST_DAYS = 10;
const STAMINA = 12;
/** Combat power of townsfolk who know how to fight. Anyone missing here does not. */
const LOCAL_POWER = { youth: 46, monk: 52, beast: 54, guard: 56, sword: 58, elder: 60 };
const HERO_POWER = { base: 45, perRealm: 14, perWar: 0.35 };
/** Every this many points of difference in power move each round by one. The gap is above 0 when the rival is stronger. */
const POWER_PER_GAP = 6;
const MAX_GAP = 8;
/** Given to every rival, so that equals are nearly even although the player picks the moves. */
const RIVAL_EDGE = 3;
/** Two realms above the player: only for someone they already like. */
const FAR_ABOVE_AFFINITY = 30;

const today = (state) => Math.trunc(Number(state.clock?.dayIndex) || 0);
const cityHere = (state) => Number(state.player?.currentCityId ?? 1);
const affinityOf = (state, npcId) => Math.trunc(Number(state.social?.affinity?.[npcId]) || 0);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** Chance in percent to win three rounds, by adding up every roll. The fierce move is the reference. */
function winChance(edge) {
  const { player, npc, fierce } = SPAR_ROLLS;
  const round = new Map();
  for (let p = player[0]; p <= player[1]; p += 1) {
    for (let n = npc[0]; n <= npc[1]; n += 1) {
      const diff = p + fierce - edge - n;
      round.set(diff, (round.get(diff) ?? 0) + 1);
    }
  }
  let sums = new Map([[0, 1]]);
  for (let i = 0; i < 3; i += 1) {
    const next = new Map();
    for (const [sum, ways] of sums) for (const [diff, count] of round) next.set(sum + diff, (next.get(sum + diff) ?? 0) + ways * count);
    sums = next;
  }
  let won = 0;
  let all = 0;
  for (const [sum, ways] of sums) {
    all += ways;
    if (sum >= 0) won += ways;
  }
  return Math.round((100 * won) / all);
}
const CHANCES = new Map(Array.from({ length: MAX_GAP * 2 + 1 }, (_, i) => [i - MAX_GAP, winChance(i - MAX_GAP + RIVAL_EDGE)]));

function opponent(state, npcId) {
  const hero = findHero(Number(npcId));
  if (hero) {
    const npc = getNpcDynamicState(state, hero.id);
    const above = npc.realmTier - (ensureCultivationState(state).realmTier ?? 0);
    return {
      id: hero.id,
      nameVi: hero.nameVi,
      rankVi: npc.realmNameVi,
      power: HERO_POWER.base + npc.realmTier * HERO_POWER.perRealm + (hero.stats?.war ?? 50) * HERO_POWER.perWar,
      isHere: npcCityOf(ensureWorldSimState(state), hero) === cityHere(state),
      refusalVi: npc.isNemesis ? 'Đang thù ghét ngươi, chỉ có quyết đấu'
        : above >= 2 && affinityOf(state, hero.id) < FAR_ABOVE_AFFINITY ? `Tu vi cao hơn ngươi nhiều, cần hảo cảm ${FAR_ABOVE_AFFINITY}` : '',
      isKeen: getNpcPersona(hero.id).code === 'martial',
    };
  }
  const local = findLocalNpc(npcId);
  if (!local) throw new SimError('spar.unknown', 'Không tìm thấy người này.');
  const power = LOCAL_POWER[local.role];
  return {
    id: local.id,
    nameVi: local.nameVi,
    rankVi: local.titleVi,
    power,
    isHere: localCityOf(state, local) === cityHere(state),
    refusalVi: local.placeKind ? 'Phải trông quán' : local.isGovernor ? 'Bận việc trong vùng' : power ? '' : 'Không biết võ',
    isKeen: false,
  };
}

/** Whether they would fight now, and how it would likely go. */
export function sparTerms(state, npcId) {
  const rival = opponent(state, npcId);
  const restDays = rival.isKeen ? REST_DAYS / 2 : REST_DAYS;
  const waitDays = (state.social?.lastSparDay?.[rival.id] ?? -Infinity) + restDays - today(state);
  const isHurt = (state.party?.wounded ?? []).some((w) => w.npcId === rival.id);
  const refusals = [
    [!rival.isHere, 'Không ở thành này'],
    [rival.refusalVi, rival.refusalVi],
    [isHurt, 'Đang dưỡng thương'],
    [waitDays > 0, `Mới giao đấu, hẹn ${waitDays} ngày nữa`],
  ];
  const refusalVi = refusals.find(([applies]) => applies)?.[1] ?? '';
  const gap = refusalVi ? 0 : clamp(Math.round((rival.power - computeCombatBreakdown(state).total) / POWER_PER_GAP), -MAX_GAP, MAX_GAP);
  return { rival, refusalVi, edge: gap + RIVAL_EDGE, chance: CHANCES.get(gap), reward: rewardFor(gap) };
}

/** A far weaker opponent teaches little and brings no name. */
function rewardFor(gap) {
  if (gap <= -4) return { exp: 4, fame: 0, affinity: 3 };
  return { exp: 12 + Math.max(0, gap) * 2, fame: 4 + Math.max(0, gap), affinity: 6 };
}

export function sparCommand(state, npcId, terms = sparTerms(state, npcId)) {
  if (terms.refusalVi) return null;
  return { id: `npc_spar:challenge:${terms.rival.id}`, label: 'Tỷ thí', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `thắng ~${terms.chance}%` };
}

export function sparFact(state, npcId) {
  const { refusalVi, chance } = sparTerms(state, npcId);
  return { label: 'Tỷ thí', value: refusalVi || `Nhận lời, ngươi thắng khoảng ${chance}%` };
}

export function previewSpar(state, npcId) {
  const { rival, refusalVi, chance, reward } = sparTerms(state, npcId);
  if (refusalVi) return `${rival.nameVi} không nhận lời. ${refusalVi}.`;
  return `Ba hiệp với ${rival.nameVi}, thắng khoảng ${chance}%. Thắng: ${reward.exp} tu vi, ${reward.fame} danh vọng, hảo cảm +${reward.affinity}. Tốn 1 ngày, ${STAMINA} thể lực, không ai bị thương.`;
}

export function startSpar(state, npcId) {
  const { rival, refusalVi, edge, reward } = sparTerms(state, npcId);
  if (refusalVi) throw new SimError('spar.refused', `${rival.nameVi} không nhận lời. ${refusalVi}.`);
  if (state.activeSession) throw new SimError('session.active', `Hãy hoàn tất "${state.activeSession.titleVi}" trước.`);
  if ((state.player.stamina ?? 0) < STAMINA) throw new SimError('character.exhausted', `Cần ${STAMINA} thể lực để tỷ thí. Hãy nghỉ trước.`);
  state.player.stamina -= STAMINA;
  state.social.lastSparDay ??= {};
  state.social.lastSparDay[rival.id] = today(state);
  return startSparSession(state, {
    npcId: rival.id,
    npcNameVi: rival.nameVi,
    cityId: cityHere(state),
    rankVi: rival.rankVi,
    challenge: { edge, reward },
  });
}

/** The end of a bout the player asked for: a smaller prize than answering a hero's written challenge. */
export function settleSpar(state, session, insight) {
  const { reward } = session.challenge;
  const { npcId, npcNameVi, playerScore, npcScore } = session;
  const isWon = playerScore >= npcScore;
  const gain = isWon ? { ...reward, insight } : { exp: Math.ceil(reward.exp / 2), fame: 0, affinity: Math.ceil(reward.affinity / 2), insight: 0 };
  const cultivation = ensureCultivationState(state);
  cultivation.cultivationExp = Math.min(2500, (cultivation.cultivationExp || 0) + gain.exp);
  cultivation.daoInsights = Math.min(99, (cultivation.daoInsights || 0) + gain.insight);
  syncSubStage(state);
  if (gain.fame > 0) addFame(state, gain.fame);
  adjustAffinity(state, npcId, gain.affinity);
  recordNpcMemory(state, npcId, 'spar', isWon ? 'Thua ngươi một trận tỷ thí, lòng phục.' : 'Thắng ngươi một trận tỷ thí.');
  const rewardVi = [`+${gain.exp} tu vi`, gain.insight && `+${gain.insight} ngộ đạo`, gain.fame && `+${gain.fame} danh vọng`, `hảo cảm +${gain.affinity}`].filter(Boolean).join(', ');
  return {
    message: isWon
      ? `Thắng ${npcNameVi} ${playerScore}-${npcScore}. Nhận ${rewardVi}.`
      : `Thua ${npcNameVi} ${playerScore}-${npcScore}, nhưng học được đôi điều. Nhận ${rewardVi}.`,
    rewardVi,
    verdictTone: isWon ? 'positive' : 'info',
    daysAdvanced: 1,
  };
}
