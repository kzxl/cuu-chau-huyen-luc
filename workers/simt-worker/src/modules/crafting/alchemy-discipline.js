import { CraftingDiscipline } from './crafting-discipline.js';

/** Lò Luyện Đan: pills with fire stances and quality tiers. The host is alchemy-furnace.js. */
export class AlchemyDiscipline extends CraftingDiscipline {
  constructor() { super({ code: 'alchemy', verb: 'Luyện đan', guildCode: 'alchemist_guild', labelVi: 'Lò Luyện Đan' }); }
}

export const ALCHEMY = new AlchemyDiscipline();

export function bindAlchemyDiscipline(host) { return ALCHEMY.bindHost(host); }
