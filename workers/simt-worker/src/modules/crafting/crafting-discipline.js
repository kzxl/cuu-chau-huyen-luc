import { withRng } from '../../core/rng-roll.js';
import { SimError } from '../../core/state.js';

/**
 * Wave C strict balance curve shared by the Lò Rèn (forge) and Phù Đài (talisman) disciplines.
 * Success is rolled first; masterwork is rolled only on a success and is hard-capped.
 */
export const CRAFT_BALANCE = Object.freeze({
  successBaseByTier: Object.freeze([94, 86, 74, 60]),
  stationSuccessBonus: Object.freeze([0, 5, 9, 12]),
  rankSuccessBonus: Object.freeze([0, 3, 6, 9, 12]),
  guildSuccessCap: 6,
  flameSuccessCap: 8,
  modes: Object.freeze({
    steady: Object.freeze({ success: 8, masterwork: 0 }),
    infuse: Object.freeze({ success: -8, masterwork: 12 }),
  }),
  successFloor: 15,
  successCeil: 98,
  highTierSuccessCap: 92,
  masterworkFloor: 5,
  masterworkCap: 60,
  undertierPenalty: 12,
  failureXpRatio: 0.3,
  failureEssenceChancePct: 30,
  failureEssence: 1,
});

const clampInt = (value, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(value) || 0)));
const tierOf = (recipe) => Math.max(0, Math.trunc(Number(recipe?.minRealmTier) || 0));

/**
 * Station gate: a station two or more tiers below the recipe cannot fire it; exactly one tier below
 * fires with a success penalty. Tier 0-1 recipes are always craftable at station tier 0.
 */
export function stationGate(stationTier, minRealmTier) {
  const station = Math.max(0, Math.trunc(Number(stationTier) || 0));
  const need = Math.max(0, Math.trunc(Number(minRealmTier) || 0)) - 1;
  if (station < need) return { blocked: true, penalty: 0, requiredTier: need };
  if (station === need) return { blocked: false, penalty: CRAFT_BALANCE.undertierPenalty, requiredTier: need };
  return { blocked: false, penalty: 0, requiredTier: Math.max(0, need) };
}

/** Pure success / masterwork percentages for one workshop craft (see CRAFT_BALANCE). */
export function computeBalancedOdds({
  minRealmTier = 0, stationTier = 0, rank = 1, guildRank = 0, flameSuccessBonus = 0, mode = 'steady', masterworkBase = 0,
} = {}) {
  const B = CRAFT_BALANCE;
  const tier = Math.max(0, Math.trunc(Number(minRealmTier) || 0));
  const tune = B.modes[mode] ?? B.modes.steady;
  const gate = stationGate(stationTier, tier);
  const station = clampInt(stationTier, 0, B.stationSuccessBonus.length - 1);
  const rankIdx = clampInt(rank, 1, B.rankSuccessBonus.length) - 1;
  const successParts = {
    base: B.successBaseByTier[Math.min(tier, B.successBaseByTier.length - 1)],
    station: B.stationSuccessBonus[station],
    rank: B.rankSuccessBonus[rankIdx],
    guild: clampInt(guildRank, 0, B.guildSuccessCap),
    flame: clampInt(flameSuccessBonus, 0, B.flameSuccessCap),
    mode: tune.success,
    penalty: -gate.penalty,
  };
  const ceil = tier >= 3 ? B.highTierSuccessCap : B.successCeil;
  const rawSuccess = Object.values(successParts).reduce((sum, v) => sum + v, 0);
  const successPct = clampInt(rawSuccess, B.successFloor, ceil);
  const masterworkPct = clampInt(Number(masterworkBase) + tune.masterwork, B.masterworkFloor, B.masterworkCap);
  return {
    successPct, masterworkPct, successParts,
    stationBlocked: gate.blocked, stationPenalty: gate.penalty, requiredStationTier: gate.requiredTier,
  };
}

/** Two-stage roll: success first, masterwork only on success. Rolls are integers in [1, 100]. */
export function resolveTwoStage({ successPct, masterworkPct }, { successRoll, masterworkRoll }) {
  const success = successRoll <= successPct;
  const isMasterwork = success && masterworkRoll <= Math.min(masterworkPct, CRAFT_BALANCE.masterworkCap);
  return { success, isMasterwork };
}

/** Ấn Ký Tông Sư: only a masterwork, and only from a tier-3 forge, guild rank 3+, or a Heavenly Flame. */
export function grantsMasterSeal({ isMasterwork = false, forgeTier = 0, guildRank = 0, flameNameVi = null } = {}) {
  return isMasterwork === true && (Number(forgeTier) >= 3 || Number(guildRank) >= 3 || Boolean(flameNameVi));
}

/**
 * Stateless template for the four crafting professions. Per-action data lives in the returned plan;
 * the singleton only keeps a reference to the host module that owns the game-state side effects.
 *
 * executeCraft: plan -> assertResources -> consume -> rollDice -> resolveOutcome -> awardMastery -> report.
 */
export class CraftingDiscipline {
  #host = null;

  constructor({ code, verb, guildCode = null, labelVi }) {
    Object.assign(this, { code, verb, guildCode, labelVi });
  }

  /** Attach the module that owns this craft's state (bag, ledger, mastery). Returns the discipline. */
  bindHost(host) {
    this.#host = host ?? null;
    return this;
  }

  get isBound() { return this.#host !== null; }

  get host() {
    if (!this.#host) throw new Error(`${this.code} discipline has no host bound`);
    return this.#host;
  }

  hook(name) {
    const fn = this.#host?.[name];
    return typeof fn === 'function' ? fn : null;
  }

  /** Rule gates that never depend on stock (known recipe, realm, station). Throws SimError. */
  prepare(state, recipe, opts) { return this.hook('prepare')?.(state, recipe, opts) ?? {}; }
  computeOdds(state, recipe, opts = {}) { return this.host.computeOdds(state, recipe, opts); }
  verify(state, plan) { this.hook('verify')?.(state, plan); }

  plan(state, recipe, opts = {}) {
    if (!state || !recipe) throw new SimError('crafting.recipe', 'Không tìm thấy công thức chế tác.');
    const ctx = this.prepare(state, recipe, opts) ?? {};
    const odds = this.computeOdds(state, recipe, { ...opts, ...(ctx.oddsOpts ?? {}) });
    const plan = { recipe, opts, odds, ctx };
    this.verify(state, plan);
    return plan;
  }

  canCraft(state, recipe, opts = {}) {
    try { return { ok: true, error: null, plan: this.plan(state, recipe, opts) }; }
    catch (error) {
      if (!(error instanceof SimError)) throw error;
      return { ok: false, error, plan: null };
    }
  }

  /** Same plan() as execution, rendered as plain text. Never mutates state. */
  previewCraft(state, recipe, opts = {}) {
    return this.describe(state, this.plan(state, recipe, opts));
  }

  describe(state, plan) {
    const custom = this.hook('describe');
    if (custom) return custom(state, plan);
    const o = plan.odds;
    return `${this.verb} ${plan.recipe.nameVi}: thành công ${o.successPct}%, phí ${o.fee} linh thạch.`;
  }

  /** Stock checks (ingredients, qi, cash) that must pass right before anything is consumed. */
  assertResources(state, plan) { this.hook('assertResources')?.(state, plan); }
  consume(state, plan) { this.host.consume(state, plan); }

  rollDice(state, plan) {
    const custom = this.hook('rollDice');
    if (custom) return custom(state, plan);
    return withRng(state, (rng) => ({ successRoll: rng.nextInt(1, 100), masterworkRoll: rng.nextInt(1, 100) }));
  }

  resolveOutcome(state, plan, rolls) { return this.host.resolveOutcome(state, plan, rolls); }
  awardMastery(state, plan, outcome) { return this.hook('awardMastery')?.(state, plan, outcome) ?? null; }
  report(state, plan, outcome, mastery) { return this.host.report(state, plan, outcome, mastery); }

  executeCraft(state, recipe, opts = {}) {
    const plan = this.plan(state, recipe, opts);
    this.assertResources(state, plan);
    this.consume(state, plan);
    const rolls = this.rollDice(state, plan);
    const outcome = this.resolveOutcome(state, plan, rolls);
    const mastery = this.awardMastery(state, plan, outcome);
    return this.report(state, plan, outcome, mastery);
  }

  renderSection(state) { return this.hook('renderSection')?.(state) ?? null; }
}

/**
 * Shared Lò Rèn / Phù Đài template. The host supplies raw factors (station, rank, guild, flame, fee)
 * and side effects; this class owns the Wave C balance curve, station gate, rolls and the master seal rule.
 */
export class WorkshopDiscipline extends CraftingDiscipline {
  constructor({ isTal, usesFlame, stationLabelVi, modeLabels, ...rest }) {
    super(rest);
    Object.assign(this, { isTal, usesFlame, stationLabelVi, modeLabels });
  }

  computeOdds(state, recipe, opts = {}) {
    const mode = opts.mode === 'infuse' ? 'infuse' : 'steady';
    const f = this.host.context(state, recipe, { isTal: this.isTal, mode });
    const flame = this.usesFlame ? f.flame : null;
    const flameBonus = flame?.masterworkBonus ?? 0;
    const flameSuccessBonus = flame ? clampInt(flameBonus - 4, 0, CRAFT_BALANCE.flameSuccessCap) : 0;
    const balanced = computeBalancedOdds({
      minRealmTier: tierOf(recipe),
      stationTier: f.stationTier,
      rank: f.rank?.rank ?? 1,
      guildRank: f.guildRank,
      flameSuccessBonus,
      mode,
      masterworkBase: f.masterworkBase + flameBonus,
    });
    const warnings = [];
    if (balanced.stationPenalty > 0) {
      warnings.push(`${this.stationLabelVi} kém phương này một bậc: -${balanced.stationPenalty}% thành công.`);
    }
    const isInfuse = mode === 'infuse';
    const qiCost = isInfuse ? 6 + tierOf(recipe) * 4 : 0;
    return {
      discipline: this.code,
      isTal: this.isTal,
      isInfuse,
      mode,
      station: f.station,
      stationTier: f.stationTier,
      rank: f.rank,
      successPct: balanced.successPct,
      masterworkPct: balanced.masterworkPct,
      successParts: balanced.successParts,
      stationBlocked: balanced.stationBlocked,
      stationPenalty: balanced.stationPenalty,
      requiredStationTier: balanced.requiredStationTier,
      warnings,
      qiCost,
      infuseQi: qiCost,
      fatigueDelta: isInfuse ? 4 : 1,
      fee: f.fee,
      methodResBonus: f.methodResBonus ?? 0,
      guildCode: f.guildCode,
      guildRank: f.guildRank,
      forgeTier: f.forgeTier ?? 0,
      flameNameVi: flame?.nameVi ?? null,
      flameBonus,
      flameSuccessBonus,
      craftDays: f.craftDays,
    };
  }

  verify(state, plan) {
    const o = plan.odds;
    if (o.stationBlocked) {
      throw new SimError(
        'workshop.station_tier',
        `${this.stationLabelVi} hiện tại (bậc ${o.stationTier}) kém ${plan.recipe.nameVi} hai bậc trở lên; cần nâng tối thiểu bậc ${o.requiredStationTier}.`,
      );
    }
    super.verify(state, plan);
  }

  describe(state, plan) {
    const o = plan.odds;
    const label = o.isInfuse ? this.modeLabels.infuse : this.modeLabels.steady;
    const qi = o.qiCost ? ` · ${o.qiCost} linh khí` : '';
    const warn = o.warnings.length ? ` Cảnh báo: ${o.warnings.join(' ')}` : '';
    return `${label} ${plan.recipe.nameVi}: thành công ${o.successPct}%, tuyệt phẩm ${o.masterworkPct}% (chỉ khi thành), phí ${o.fee} linh thạch${qi}, ${o.craftDays} ngày. Hỏng thành Phế Khí, mất nguyên liệu.${warn}`;
  }

  rollDice(state, plan) {
    return withRng(state, (rng) => {
      const successRoll = rng.nextInt(1, 100);
      if (successRoll > plan.odds.successPct) {
        return { successRoll, salvageRoll: rng.nextInt(1, 100) };
      }
      return { successRoll, masterworkRoll: rng.nextInt(1, 100) };
    });
  }

  resolveOutcome(state, plan, rolls) {
    const o = plan.odds;
    const { success, isMasterwork } = resolveTwoStage(o, rolls);
    const masterSeal = grantsMasterSeal({ isMasterwork, forgeTier: o.forgeTier, guildRank: o.guildRank, flameNameVi: o.flameNameVi });
    const failureEssence = !success && rolls.salvageRoll <= CRAFT_BALANCE.failureEssenceChancePct ? CRAFT_BALANCE.failureEssence : 0;
    return {
      success,
      isMasterwork,
      masterSeal,
      failureEssence,
      xpRatio: success ? 1 : CRAFT_BALANCE.failureXpRatio,
      rolls,
    };
  }

  awardMastery(state, plan, outcome) { return this.host.settle(state, plan, outcome, this); }
}
