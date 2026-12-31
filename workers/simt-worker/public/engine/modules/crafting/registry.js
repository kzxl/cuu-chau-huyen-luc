import { CraftingDiscipline } from './crafting-discipline.js';
import { FORGE } from './forge-discipline.js';
import { TALISMAN } from './talisman-discipline.js';
import { ALCHEMY } from './alchemy-discipline.js';
import { COOKING } from './cooking-discipline.js';

export { CraftingDiscipline, FORGE, TALISMAN, ALCHEMY, COOKING };

/** The four crafting professions, keyed by discipline code. Hosts bind themselves on module load. */
export const DISCIPLINES = Object.freeze({ forge: FORGE, talisman: TALISMAN, alchemy: ALCHEMY, cooking: COOKING });

export function getDiscipline(code) {
  const key = String(code ?? '').trim().toLowerCase();
  return Object.hasOwn(DISCIPLINES, key) ? DISCIPLINES[key] : null;
}
