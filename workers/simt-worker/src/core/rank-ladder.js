/** XP rank ladders and station tier upgrades shared by the forge, talisman desk, and alchemy cauldron. Pure ES2022. */
import { chargeLiquid } from './ledger.js';
import { SimError } from './state.js';
import { logChronicle } from './state-utils.js';
import { realmTierOf } from './player-stats.js';

export const REALM_NAMES_VI = Object.freeze(['Phàm Nhân', 'Luyện Khí', 'Trúc Cơ', 'Kim Đan', 'Nguyên Anh', 'Hóa Thần']);

/** Display name of a realm tier, e.g. `Trúc Cơ`, falling back to `Bậc N`. */
export function realmNameVi(tier) {
  return REALM_NAMES_VI[tier] ?? `Bậc ${tier}`;
}

/**
 * Locate `xp` on a ladder sorted by ascending `minXp`.
 * Returns `{ current, next, index, progressPct }`; `next` is null at the top (progress 100).
 */
export function rankFor(xp, ranks, key = 'minXp') {
  const list = Array.isArray(ranks) ? ranks : [];
  const value = Number(xp) || 0;
  let index = 0;
  for (let i = 0; i < list.length; i += 1) {
    if (value >= (Number(list[i]?.[key]) || 0)) index = i;
  }
  const current = list[index] ?? null;
  const next = list[index + 1] ?? null;
  let progressPct = 100;
  if (current && next) {
    const currentMin = Number(current[key]) || 0;
    const nextMin = Number(next[key]) || 0;
    const span = Math.max(1, nextMin - currentMin);
    progressPct = Math.max(0, Math.min(100, Math.floor(((value - currentMin) / span) * 100)));
  }
  return { current, next, index, progressPct };
}

/** Stateless station tier upgrader: validates the next tier, charges, advances, awards guild XP, and logs. */
export class StationLadder {
  /**
   * @param {object} state campaign state
   * @param {object} opts
   * @param {() => number} opts.getTier current tier index
   * @param {(tier: number) => void} opts.setTier write the new tier
   * @param {ReadonlyArray<{tier:number,nameVi:string,upgradeCost:number,minRealmTier:number}>} opts.tiers
   * @param {number} [opts.realmTier] defaults to the player's realm tier
   * @param {string} opts.maxErrorCode / opts.maxErrorVi thrown at the top tier
   * @param {string} opts.realmErrorCode thrown when the realm is too low
   * @param {string} [opts.realmVerbVi] verb in the realm error (`ngự`, `lập`, ...)
   * @param {string} opts.ledgerCode journal code for the charge
   * @param {(next) => string} [opts.labelVi] journal description (default `Nâng cấp <name>`)
   * @param {string} [opts.guildCode] / [opts.guildXp] / [opts.awardGuildXp] guild XP award (injected to keep core free of modules)
   * @param {(next) => string} [opts.chronicleTitle] / [opts.chronicleBody] chronicle entry; skipped when no title
   * @returns {object} the tier reached
   */
  static upgrade(state, opts) {
    const {
      getTier, setTier, tiers,
      realmTier = realmTierOf(state),
      maxErrorCode, maxErrorVi,
      realmErrorCode, realmVerbVi = 'ngự',
      ledgerCode, labelVi,
      guildCode, guildXp = 0, awardGuildXp,
      chronicleTitle, chronicleBody,
    } = opts;
    const next = tiers[Math.trunc(Number(getTier()) || 0) + 1];
    if (!next) throw new SimError(maxErrorCode, maxErrorVi);
    if (realmTier < next.minRealmTier) {
      throw new SimError(realmErrorCode, `Cần cảnh giới ${realmNameVi(next.minRealmTier)} để ${realmVerbVi} ${next.nameVi}.`);
    }
    const desc = typeof labelVi === 'function' ? labelVi(next) : (labelVi ?? `Nâng cấp ${next.nameVi}`);
    chargeLiquid(state, next.upgradeCost, ledgerCode, desc, 'economy');
    setTier(next.tier);
    if (guildCode && guildXp > 0 && typeof awardGuildXp === 'function') awardGuildXp(state, guildCode, guildXp);
    const title = typeof chronicleTitle === 'function' ? chronicleTitle(next) : chronicleTitle;
    if (title) logChronicle(state, title, typeof chronicleBody === 'function' ? chronicleBody(next) : (chronicleBody ?? ''));
    return next;
  }
}
