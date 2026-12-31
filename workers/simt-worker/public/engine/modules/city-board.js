/** The board a traveller reads on a city: what it looks like, who runs it, and how dangerous it is for them. */
import { computeCombatBreakdown } from './character-power.js';
import { CITY_INTROS } from './city-intros.js';
import { governorOf } from './local-npcs.js';
import { wildThreat } from './wilderness.js';

const TIER_VI = { capital: 'Đô thành', citadel: 'Thành trấn', village: 'Thôn' };
const MAX_DANGER = 5;
/** Threat grows by 10 with each of the two steps after the first, so this margin covers a whole trip. */
const SAFE_MARGIN = 20;
const REACHABLE_GAP = 25;

/** The part that never changes, for the static atlas. */
export function cityBoardStatics(city) {
  const governor = governorOf(city.id);
  return {
    tierVi: TIER_VI[city.tier] ?? TIER_VI.citadel,
    introVi: CITY_INTROS[city.id] ?? '',
    landmarksVi: [...(city.sublocations || [])],
    governor: { id: governor.id, nameVi: governor.nameVi, aliasVi: governor.aliasVi, titleVi: governor.titleVi, portrait: governor.portrait },
  };
}

function dangerNote(power, danger) {
  const threat = wildThreat(danger);
  if (power >= threat + SAFE_MARGIN) return { tone: 'safe', textVi: 'nơi này yên ổn.' };
  if (power >= threat) return { tone: 'fair', textVi: 'nơi này vừa sức, ra ngoài thành vẫn nên giữ ý.' };
  if (power >= threat - REACHABLE_GAP) return { tone: 'risky', textVi: 'ra ngoài thành là nguy hiểm.' };
  return { tone: 'deadly', textVi: 'ngoài thành là đất chết, chớ đi một mình.' };
}

/** One note for each danger level, judged by the same power and threat numbers the wilds use. */
export function dangerNotes(state) {
  const power = computeCombatBreakdown(state, { withParty: true }).total;
  return Object.fromEntries(Array.from({ length: MAX_DANGER }, (_, i) => [i + 1, dangerNote(power, i + 1)]));
}
