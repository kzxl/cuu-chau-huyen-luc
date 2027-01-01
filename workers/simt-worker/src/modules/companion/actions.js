/** Companion gameplay actions. Pure ES2022 state handlers. */
import { REALM_EXP_PER_YEAR, REALM_LIFESPAN_MAX } from '../../core/time-balance.js';
import { addCultivationExp } from '../../core/player-stats.js';
import { findShortestPath } from '../../core/world-data.js';
import { checkDailyActionLimit, applyDailyGainCap } from '../../core/anti-spam.js';
import { findHero } from '../character-data.js';
import { findItem } from '../economy-data.js';
import { claimBagProvenance, getSlotProvenance, transferProvenanceToNpc } from '../gear-provenance.js';
import { recordNpcMemory } from '../npc-interactions/shared.js';
import { clearMeridianScar } from '../qi-circuit.js';
import { assertNoActiveSession } from '../../core/presence-guards.js';
import { activeBonds, normalizeBondList } from './core.js';

const day = (s) => Math.trunc(Number(s.clock?.dayIndex) || 0);
const bondsOf = (s) => normalizeBondList(s.worldSim?.lineage?.bonds, s);
const requireBond = (s, id) => { const bonds = bondsOf(s); const b = bonds.find((x) => Number(x.npcId) === Number(id) && x.passedDay == null && !x.passed && !x.isPassed); if (!b) throw new Error('NPC bond not found'); saveBonds(s, bonds); return b; };
const saveBonds = (s, bonds) => { s.worldSim ??= {}; s.worldSim.lineage ??= {}; s.worldSim.lineage.bonds = bonds; };
const hero = (id) => { const h = findHero(id); if (!h) throw new Error('NPC not found'); return h; };
const cityOf = (s, id) => Number(s.worldSim?.npcLocations?.[id] ?? hero(id).cityId ?? 1);
const affinity = (s, id) => s.social?.affinity?.[id] ?? 0;
const inventory = (s) => s.bag ??= {};

export function setPrimaryCompanion(state, npcId) {
  const bonds = bondsOf(state), selected = bonds.find((b) => Number(b.npcId) === Number(npcId) && b.passedDay == null);
  if (!selected) throw new Error('NPC is not bonded');
  for (const bond of bonds) { bond.role = bond === selected ? 'primary' : 'secondary'; bond.isPrimary = bond === selected; }
  saveBonds(state, bonds); state.worldSim.lineage.spouseNpcId = Number(npcId); return selected;
}
export function togglePinCompanion(state, npcId) { const b = requireBond(state, npcId); b.pinned = !b.pinned; b.isPinned = b.pinned; saveBonds(state, bondsOf(state)); return b.pinned; }
export function dualCultivateWithCompanion(state, npcId) {
  const b = requireBond(state, npcId), d = day(state);
  saveBonds(state, bondsOf(state));
  if (cityOf(state, npcId) !== Number(state.player?.currentCityId ?? 1)) throw new Error('Companion must be in the same city');
  if (d - Number(b.lastDualDay ?? -Infinity) < 90) throw new Error('Dual cultivation is on cooldown');
  const tier = Math.max(0, Math.min(4, Number(state.cultivation?.realmTier) || 0));
  const gain = REALM_EXP_PER_YEAR[tier] * 30 / 360 * 1.3;
  addCultivationExp(state, Math.round(gain));
  state.cultivation.heartDemon = Math.max(0, Number(state.cultivation.heartDemon || 0) - 5);
  b.lastDualDay = d;
  const clearedScar = clearMeridianScar(state);
  return { daysAdvanced: 30, exp: gain, ...(clearedScar ? { clearedScar } : {}) };
}
export function giveLifespanElixir(state, npcId, itemId) {
  const b = requireBond(state, npcId), item = findItem(itemId); saveBonds(state, bondsOf(state));
  if (!item?.lifespanYears) throw new Error('Item is not a lifespan elixir');
  const qty = Number(inventory(state)[itemId] || 0); if (qty < 1) throw new Error('Elixir not in bag');
  const taken = Number(b.pillsTaken || 0); if (taken >= 3) throw new Error('Companion pill limit reached');
  const base = REALM_LIFESPAN_MAX[Math.max(0, Math.min(5, Number(b.realmTier ?? state.cultivation?.realmTier) || 0))];
  const bonus = Math.min(item.lifespanYears * 0.5 ** taken, base * 0.5 - Number(b.lifespanBonus || 0));
  if (bonus <= 0) throw new Error('Lifespan bonus cap reached');
  inventory(state)[itemId] = qty - 1; b.lifespanBonus = Number(b.lifespanBonus || 0) + bonus; b.pillsTaken = taken + 1; return bonus;
}
export function memorializeCompanion(state, npcId) {
  const b = requireBond(state, npcId), d = day(state); saveBonds(state, bondsOf(state));
  if (!b.passed && !b.isPassed) throw new Error('Companion has not passed away');
  if (d - Number(b.lastMemorialDay ?? -Infinity) < 360) throw new Error('Memorial already held this year');
  b.lastMemorialDay = d; state.cultivation.heartDemon = Math.max(0, Number(state.cultivation.heartDemon || 0) - 10); return { daysAdvanced: 3 };
}
export function sendLoveToken(state, npcId, slotOrItem) {
  const b = requireBond(state, npcId), record = typeof slotOrItem === 'string' && !/^\d+$/.test(slotOrItem)
    ? getSlotProvenance(state, slotOrItem) : claimBagProvenance(state, slotOrItem);
  if (!record) throw new Error('No provenance item found in bag');
  saveBonds(state, bondsOf(state)); transferProvenanceToNpc(state, record, { npcId: Number(npcId), npcNameVi: hero(npcId).nameVi });
  b.tokenInstanceId = record.instanceId; state.cultivation.heartDemon = Math.min(100, Number(state.cultivation.heartDemon || 0) + 8); return record;
}
export function sendRemoteCompanionLetter(state, npcId, giftItemId) {
  assertNoActiveSession(state);
  const b = requireBond(state, npcId); saveBonds(state, bondsOf(state));
  if (b.passed || b.isPassed) throw new Error('Companion has passed away');
  const target = cityOf(state, npcId), here = Number(state.player?.currentCityId ?? 1);
  const path = findShortestPath(here, target), baseDays = Math.max(0, Number(path.baseDays) || 0), deliveryDays = Math.max(1, Math.ceil(baseDays / 3));
  const limit = checkDailyActionLimit(state, 'companionLetter', String(npcId), 1, day(state)); if (!limit.allowed) throw new Error('Daily letter limit reached'); limit.markUsed();
  if (giftItemId != null) { const qty = Number(inventory(state)[giftItemId] || 0); if (qty < 1) throw new Error('Gift not in bag'); inventory(state)[giftItemId] = qty - 1; }
  const gain = applyDailyGainCap(state, 'bondAffinity', String(npcId), 6, { fullCap: 6, halfCap: 12, hardCap: 18 }).applied;
  state.social ??= {}; state.social.affinity ??= {}; state.social.affinity[npcId] = Math.min(100, Number(affinity(state, npcId)) + gain);
  state.worldSim ??= {}; state.worldSim.letters ??= []; state.worldSim.letters.push({ senderNpcId: null, recipientNpcId: Number(npcId), giftItemId: giftItemId ?? null, arriveDay: day(state) + deliveryDays });
  recordNpcMemory(state, npcId, 'remote_letter', 'Nhận thư thăm hỏi từ đạo lữ.'); return deliveryDays;
}
export function computeCompanionBreakthroughBonus(state) {
  const b = activeBonds(state).find((bond) => cityOf(state, bond.npcId) === Number(state.player?.currentCityId ?? 1));
  return b ? Math.max(0, Number(b.realmTier) || 0) * 0.02 : 0;
}
export function computeCompanionPartyMultiplier(state) { const ids = new Set(activeBonds(state).map((b) => Number(b.npcId))); return (state.party?.members ?? []).some((m) => ids.has(Number(m.npcId))) ? 1.15 : 1; }
