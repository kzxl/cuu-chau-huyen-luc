import { WorkshopDiscipline } from './crafting-discipline.js';

/** Lò Rèn: forged gear, Thần Binh guild, Heavenly Flame (Dị Hỏa) heats success and masterwork. */
export class ForgeDiscipline extends WorkshopDiscipline {
  constructor() {
    super({
      code: 'forge', verb: 'Rèn', guildCode: 'forger_guild', labelVi: 'Lò Rèn',
      isTal: false, usesFlame: true, stationLabelVi: 'Lò Rèn',
      modeLabels: { steady: 'Bách Luyện', infuse: 'Dung Tinh' },
    });
  }
}

export const FORGE = new ForgeDiscipline();

/** Host binding used by crafting-workshop.js (context, prepare, assertResources, consume, settle, report). */
export function bindForgeDiscipline(host) { return FORGE.bindHost(host); }
