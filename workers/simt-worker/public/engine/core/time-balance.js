/**
 * Time, age, lifespan, and cultivation pacing — single source of truth (Option B: Balanced-Fun).
 * Pure ES2022, browser-safe: no imports, no Node APIs, no state mutation except the explicit
 * `accrueCultivationExp` helper which only touches the cultivation object it is given.
 */

/** Calendar year length (360-day calendar, 12 × 30-day months). */
export const DAYS_PER_YEAR = 360;
export const DAYS_PER_MONTH = 30;

/** Default starting age for a fresh or legacy save lacking `ageYears`. */
export const DEFAULT_START_AGE = 22;
/** Age of a reincarnated body (mirrors `REBIRTH_AGE` in reincarnation.js). */
export const REBIRTH_AGE = 18;

/** Hard ceiling of cultivation EXP (Hóa Thần threshold). */
export const EXP_CAP = 2500;

/** Days a mystic realm stays sealed after an exploration (shared by world + adventures). */
export const EXPLORE_COOLDOWN_DAYS = 3;

/** Base lifespan ceiling (years) per realm tier 0..5. */
export const REALM_LIFESPAN_MAX = Object.freeze([80, 150, 300, 650, 1400, 3000]);

/** Base seclusion EXP per 360-day year per realm tier 0..4 (tier 5 is the summit: 0). */
export const REALM_EXP_PER_YEAR = Object.freeze([15, 6, 3.2, 1.8, 1.3]);

/** Seclusion duration presets (days): 1 month, 1 season, 1 year, 5 years, 10 years. */
export const SECLUSION_PRESETS_DAYS = Object.freeze([30, 90, 360, 1800, 3600]);
export const SECLUSION_MAX_DAYS = 3600;

/** Days spent preparing a breakthrough attempt, per current realm tier 0..4. */
export const BREAKTHROUGH_PREP_DAYS = Object.freeze([7, 15, 30, 60, 90]);

/** Nominal day cost of recurring actions. */
export const ACTION_DAYS = Object.freeze({
  meditate: 30,
  cook: 1,
  gather: 2,
  alchemyBase: 5,
  forgeBase: 5,
  talismanBase: 3,
  exploreBase: 3,
  socialDay: 1,
  restDefault: 1
});

/** Pill refinement clamp (days) so pills are neither instant free skips nor gameplay freezes. */
export const PILL_REFINE_MIN_DAYS = 1;
export const PILL_REFINE_MAX_DAYS = 90;

/** Cap (days) of the realm-suppression bonus window in flame-tribulation. */
export const SUPPRESSION_CAP_DAYS = DAYS_PER_YEAR * 2;

function safeTier(tier) {
  const t = Math.trunc(Number(tier));
  return Number.isFinite(t) ? Math.max(0, t) : 0;
}

/** Base EXP per day for a realm tier (0 at tier ≥ 5). */
export function baseExpPerDayForTier(tier) {
  const t = safeTier(tier);
  if (t >= REALM_EXP_PER_YEAR.length) return 0;
  return REALM_EXP_PER_YEAR[t] / DAYS_PER_YEAR;
}

/**
 * Seclusion pool (Lịch luyện) drain per day. Higher realms drain slower so a multi-year
 * seclusion keeps the pool meaningful instead of zeroing it in the first month.
 */
export function poolDrainPerDayForTier(tier) {
  const t = safeTier(tier);
  return t <= 0 ? 0.5 : Math.max(0.05, 0.5 / (1 + t * 1.5));
}

function lifespanInputs(input) {
  if (!input || typeof input !== 'object') return { maxYears: REALM_LIFESPAN_MAX[0], ageYears: DEFAULT_START_AGE };
  // Accept a getEffectiveLifespan() result directly.
  if (Number.isFinite(Number(input.maxYears))) {
    return { maxYears: Number(input.maxYears), ageYears: Number(input.ageYears ?? DEFAULT_START_AGE) };
  }
  // Otherwise a game state (or cultivation object): approximate with the base realm ceiling.
  const c = input.cultivation && typeof input.cultivation === 'object' ? input.cultivation : input;
  const tier = Math.min(REALM_LIFESPAN_MAX.length - 1, safeTier(c.realmTier));
  const penalty = Math.max(0, Math.trunc(Number(c.lifespanPenalty) || 0));
  return {
    maxYears: Math.max(40, REALM_LIFESPAN_MAX[tier] - penalty),
    ageYears: Number(c.ageYears ?? DEFAULT_START_AGE)
  };
}

export const LIFESPAN_WARNING_RANK = Object.freeze({ none: 0, notice: 1, warn: 2, danger: 3, critical: 4 });

/**
 * Lifespan pressure. `player` may be a `getEffectiveLifespan(state)` result (preferred,
 * includes body/method/rebirth bonuses), a game state, or a cultivation object.
 */
export function getLifespanPressure(player) {
  const { maxYears: rawMax, ageYears: rawAge } = lifespanInputs(player);
  const maxYears = Math.max(1, Number.isFinite(rawMax) ? rawMax : REALM_LIFESPAN_MAX[0]);
  const ageYears = Math.max(0, Number.isFinite(rawAge) ? rawAge : DEFAULT_START_AGE);
  const remainingYears = Math.max(0, maxYears - ageYears);
  const ratio = Math.max(0, Math.min(1, remainingYears / maxYears));
  let warningLevel = 'none';
  if (ratio <= 0.10) warningLevel = 'critical';
  else if (ratio <= 0.20) warningLevel = 'danger';
  else if (ratio <= 0.25) warningLevel = 'warn';
  else if (ratio <= 0.50) warningLevel = 'notice';
  let expMult = 1;
  let mindPenalty = 0;
  let maxStaminaMult = 1;
  if (ratio < 0.10) {
    expMult = 0.5;
    mindPenalty = -5;
    maxStaminaMult = 0.8;
  } else if (ratio < 0.20) {
    expMult = 0.75;
    mindPenalty = -5;
  }
  return { maxYears, ageYears, remainingYears, ratio, warningLevel, expMult, mindPenalty, maxStaminaMult };
}

/** Realm EXP thresholds (mirrors CULTIVATION_TIERS.expMax) to stay import-free. */
const REALM_EXP_MAX = Object.freeze([100, 300, 700, 1400, 2500, 2500]);

/** Years of seclusion needed to reach the next realm vs. remaining lifespan. */
export function estimateYearsToBreakthrough(player, expPerDay) {
  const src = player && typeof player === 'object' ? player : {};
  const c = src.cultivation && typeof src.cultivation === 'object' ? src.cultivation : src;
  const tier = Math.min(REALM_EXP_MAX.length - 1, safeTier(c.realmTier));
  const exp = Math.max(0, Number(c.cultivationExp) || 0);
  const neededExp = tier >= 5 ? 0 : Math.max(0, REALM_EXP_MAX[tier] - exp);
  const perDay = Number(expPerDay);
  const rate = Number.isFinite(perDay) && perDay > 0 ? perDay : baseExpPerDayForTier(tier);
  const yearsNeeded = neededExp <= 0 ? 0 : (rate > 0 ? neededExp / (rate * DAYS_PER_YEAR) : Number.POSITIVE_INFINITY);
  const life = src.lifespan && typeof src.lifespan === 'object' ? src.lifespan : (Number.isFinite(Number(src.maxYears)) ? src : c);
  const { remainingYears } = getLifespanPressure(life);
  return { neededExp, yearsNeeded, atRisk: yearsNeeded > remainingYears };
}

/** Days a cultivation pill needs to be refined into the meridians (clamped 1..90). */
export function pillRefinementDays(expGain, tier) {
  const gain = Math.max(0, Number(expGain) || 0);
  const raw = Math.round((gain / Math.max(0.001, baseExpPerDayForTier(tier))) * 0.15);
  return Math.max(PILL_REFINE_MIN_DAYS, Math.min(PILL_REFINE_MAX_DAYS, raw));
}

/**
 * Add fractional EXP to a cultivation object. Integer EXP lands on `cultivationExp`
 * (clamped to `cap`); the sub-integer remainder carries in `expCarry` ∈ [0, 1).
 * Returns the integer EXP actually gained.
 */
export function accrueCultivationExp(c, rawExp, cap = EXP_CAP) {
  if (!c || typeof c !== 'object') return 0;
  const add = Number(rawExp);
  const carry = Number(c.expCarry);
  const total = (Number.isFinite(add) && add > 0 ? add : 0) + (Number.isFinite(carry) && carry > 0 ? carry : 0);
  const whole = Math.floor(total);
  const before = Math.max(0, Math.trunc(Number(c.cultivationExp) || 0));
  const after = Math.min(cap, before + whole);
  c.cultivationExp = after;
  c.expCarry = after >= cap ? 0 : Math.max(0, Math.min(0.999999, total - whole));
  return after - before;
}
