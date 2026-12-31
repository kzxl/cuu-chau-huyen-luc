import { WorkshopDiscipline } from './crafting-discipline.js';

/** Phù Đài: talismans, Trận Pháp guild; no Heavenly Flame. */
export class TalismanDiscipline extends WorkshopDiscipline {
  constructor() {
    super({
      code: 'talisman', verb: 'Chế phù', guildCode: 'formation_guild', labelVi: 'Phù Đài',
      isTal: true, usesFlame: false, stationLabelVi: 'Phù Đài',
      modeLabels: { steady: 'Tĩnh Tâm', infuse: 'Huyết Mặc' },
    });
  }
}

export const TALISMAN = new TalismanDiscipline();

/** Host binding used by crafting-workshop.js (same host shape as the forge). */
export function bindTalismanDiscipline(host) { return TALISMAN.bindHost(host); }
