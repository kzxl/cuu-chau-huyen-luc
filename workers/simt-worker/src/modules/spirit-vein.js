/**
 * The player's spirit vein: fed with spirit stones, it returns some of them each month and makes the
 * cave abode gather qi faster. Saved as `worldSim.playerBank` (its name in older saves): capital is what
 * was fed to the vein, branches are the cities with a formation flag.
 */
import { ensureWorldSimState } from '../core/state.js';

export const VEIN_FOUND_FEE = 1500;
export const VEIN_FLAG_FEE = 600;
export const VEIN_FLAG_UPKEEP = 15;
export const VEIN_FEED_UNIT = 100;
const FULL_YIELD_CAPITAL = 50_000;
const ABODE_BONUS_PCT_PER_GRADE = 10;

const GRADES = [
  { grade: 1, nameVi: 'Hạ phẩm', minCapital: 0 },
  { grade: 2, nameVi: 'Trung phẩm', minCapital: 5_000 },
  { grade: 3, nameVi: 'Thượng phẩm', minCapital: 20_000 },
  { grade: 4, nameVi: 'Cực phẩm', minCapital: FULL_YIELD_CAPITAL }
];

export function readSpiritVein(state) {
  return describeVein(ensureWorldSimState(state).playerBank);
}

/**
 * Read-only twin of `readSpiritVein`: never repairs world state, so it is safe inside pure evaluators.
 * Returns an inert vein (`abodeBonusPct: 0`) when the save has no vein record or no abode record.
 */
export function peekSpiritVein(state) {
  const ws = state?.worldSim;
  const bank = ws && typeof ws === 'object' ? (ws.playerBank ?? ws.spiritVein) : null;
  if (!bank || typeof bank !== 'object' || !state?.abode || typeof state.abode !== 'object') {
    return describeVein({ founded: false, capital: 0, branches: [] });
  }
  const capital = Math.max(0, Number(bank.capital) || 0);
  return describeVein({ founded: bank.founded, capital, branches: Array.isArray(bank.branches) ? [...bank.branches] : [] });
}

function describeVein({ founded, capital = 0, branches }) {
  const flagCityIds = Array.isArray(branches) ? branches : [];
  const ratePct = 3 + Math.min(4, flagCityIds.length * 0.4);
  // Stones above the cap yield half as much.
  const gross = Math.round(Math.min(capital, FULL_YIELD_CAPITAL) * (ratePct / 100) + Math.max(0, capital - FULL_YIELD_CAPITAL) * (ratePct / 200));
  const upkeep = flagCityIds.length * VEIN_FLAG_UPKEEP;
  const current = GRADES.findLast((g) => capital >= g.minCapital) ?? GRADES[0];
  return {
    founded: Boolean(founded),
    capital,
    flagCityIds,
    ratePct,
    upkeep,
    monthlyYield: founded ? Math.max(0, gross - upkeep) : 0,
    gradeNameVi: current.nameVi,
    nextGrade: GRADES.find((g) => g.minCapital > capital) ?? null,
    abodeBonusPct: founded ? current.grade * ABODE_BONUS_PCT_PER_GRADE : 0
  };
}
