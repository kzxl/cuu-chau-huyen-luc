/** What a character in the middle of an event may still do: act in it, or handle what they carry. */
import { SimError } from '../core/state.js';

/** Command verb that drives each kind of event. */
const OWN_VERB = {
  gate: 'gate',
  delve: 'delve',
  wild: 'wild',
  tribulation: 'tribulation',
  ambush: 'ambush',
  npc_coop: 'npc_coop',
  npc_rescue: 'npc_rescue',
};

/** Leaving the event, or letting days pass in it, is never one of its own moves. */
const LEAVES_THE_EVENT = /^wild:(site|home)\b/;

/** Handled on the spot, takes no time. Everything else needs a city, a workshop, or a day. */
const ON_THE_SPOT = /^(session:resume|reincarnate:.*|use:.*|(un)?equip:.*|(un)?equip_skill:.*|pin_skill:.*|(un)?socket:.*|tactics:(arm|disarm)\b.*|puppet:(toggle|dismiss):.*|beast:(deploy|feed|dismiss_pending)\b.*|wound:heal:pill|method:equip_(primary|aux):.*)$/;

const TRAVELS = /^(travel|teleport|mystic:teleport)\b/;

function refuse(session) {
  throw new SimError('session.active', `Đang dở '${session.titleVi}'. Hãy hoàn tất hoặc rút lui trước.`);
}

/** A meeting in the street is the one event that does not hold the player in place. */
export function isHeldByEvent(state) {
  return Boolean(state.activeSession) && state.activeSession.kind !== 'npc_encounter';
}

/** Resting, waiting, strolling, and travel. */
export function assertFreeToPassTime(state) {
  if (isHeldByEvent(state)) refuse(state.activeSession);
}

export function assertCommandFitsSession(state, commandId) {
  const session = state.activeSession;
  if (!session) return;
  const id = String(commandId ?? '');
  if (TRAVELS.test(id)) assertFreeToPassTime(state);
  const ownVerb = OWN_VERB[session.kind];
  if (!ownVerb) return;
  if (id.split(':')[0] === ownVerb && !LEAVES_THE_EVENT.test(id)) return;
  if (!ON_THE_SPOT.test(id)) refuse(session);
}
