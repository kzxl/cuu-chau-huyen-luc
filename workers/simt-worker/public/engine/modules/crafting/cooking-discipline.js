import { CraftingDiscipline } from './crafting-discipline.js';

/** Nấu Nướng: dishes cooked in batches, no guild. The host is cooking.js. */
export class CookingDiscipline extends CraftingDiscipline {
  constructor() { super({ code: 'cooking', verb: 'Nấu', guildCode: null, labelVi: 'Nấu Nướng' }); }
}

export const COOKING = new CookingDiscipline();

export function bindCookingDiscipline(host) { return COOKING.bindHost(host); }
