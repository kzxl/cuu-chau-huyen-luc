/** Small shared readers/mutators for player cultivation stats. Pure ES2022. */
import { CULTIVATION_TIERS } from './world-data.js';

export const MAX_CULTIVATION_EXP = 2500;

/** Effective qi capacity without normalizing or mutating a partial save. */
export function effectiveMaxQi(state) {
  const tier = Math.max(0, Math.trunc(Number(state?.cultivation?.realmTier) || 0));
  const baseMaxQi = CULTIVATION_TIERS.find((entry) => entry.tier === tier)?.maxQi
    ?? CULTIVATION_TIERS[0]?.maxQi
    ?? 30;
  const cultivation = state?.cultivation;
  const bonus = (key) => Math.max(0, Math.trunc(Number(cultivation?.[key]) || 0));
  return baseMaxQi + bonus('maxQiBonus') + bonus('methodQiBonus') + bonus('workshopQiBonus');
}

/** Current realm tier as a non-negative integer (missing or invalid values read as 0). */
export function realmTierOf(state) {
  return Math.max(0, Math.trunc(Number(state?.cultivation?.realmTier) || 0));
}

/**
 * Add (or remove) cultivation experience, clamped to [0, MAX_CULTIVATION_EXP].
 * Returns the new total; no-op (returns 0) when the save has no cultivation block.
 */
export function addCultivationExp(state, delta) {
  const c = state?.cultivation;
  if (!c || typeof c !== 'object') return 0;
  const current = Number(c.cultivationExp) || 0;
  const next = Math.trunc(current + (Number(delta) || 0));
  c.cultivationExp = Math.max(0, Math.min(MAX_CULTIVATION_EXP, next));
  return c.cultivationExp;
}
