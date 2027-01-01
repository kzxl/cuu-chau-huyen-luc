/** Pure companion sanctuary calculations and guarded abode actions. */
import { activeBonds, normalizeBondList, readCompanionView } from './core.js';
import { findHero } from '../character-data.js';
import { findCity } from '../../core/world-data.js';
import { portraitForHero } from '../local-npcs.js';
import { assertCanActAtCity } from '../../core/presence-guards.js';

export const BOND_STAGES = Object.freeze([
  Object.freeze({ id: 'first_vow', nameVi: 'Sơ Kết', bondXp: 0, combatAssistPct: 2, cultivationExpPct: 2, breakthroughShieldPct: 0 }),
  Object.freeze({ id: 'kindred_spirit', nameVi: 'Tri Kỷ', bondXp: 100, combatAssistPct: 5, cultivationExpPct: 4, breakthroughShieldPct: 2 }),
  Object.freeze({ id: 'life_and_death', nameVi: 'Sinh Tử', bondXp: 250, combatAssistPct: 8, cultivationExpPct: 6, breakthroughShieldPct: 5 }),
  Object.freeze({ id: 'one_heart', nameVi: 'Đồng Tâm', bondXp: 500, combatAssistPct: 12, cultivationExpPct: 8, breakthroughShieldPct: 8 }),
]);
const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
export function hash32(value) { let h = 2166136261; for (const c of String(value)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); return (h ^ (h >>> 16)) >>> 0; }
const bondXpOf = (bond = {}) => Math.max(0, num(bond.bondXp, num(bond.affinity, 0) + num(bond.dualCount, 0) * 10));
export function bondStageOf(bond = {}) { const xp = bondXpOf(bond); return [...BOND_STAGES].reverse().find((s) => xp >= s.bondXp) ?? BOND_STAGES[0]; }
function bondStageProgressOf(bond = {}, stage = bondStageOf(bond)) {
  const idx = BOND_STAGES.findIndex((s) => s.id === stage.id);
  const next = idx >= 0 && idx < BOND_STAGES.length - 1 ? BOND_STAGES[idx + 1] : null;
  if (!next) return { percent: 100, nextLabel: 'Viên mãn' };
  const xp = bondXpOf(bond);
  const span = Math.max(1, next.bondXp - stage.bondXp);
  return { percent: Math.max(0, Math.min(100, Math.round(((xp - stage.bondXp) / span) * 100))), nextLabel: `Tới ${next.nameVi}` };
}
const cityOf = (state, id, h) => num(state?.worldSim?.npcLocations?.[id], num(h?.cityId, 1));
const living = (state, id) => { const s = state?.worldSim?.npcStates?.[id] ?? state?.worldSim?.npcStates?.[String(id)]; return s?.alive !== false && s?.dead !== true; };
export function toggleCompanionAbode(state, npcId) { const abode = state?.abode; if (!abode?.founded) throw new Error('Abode has not been founded'); const lineage = state?.worldSim?.lineage; if (!lineage) throw new Error('NPC is not bonded'); lineage.bonds = normalizeBondList(lineage.bonds, state); const bond = lineage.bonds.find((b) => Number(b.npcId) === Number(npcId) && b.passedDay == null); if (!bond) throw new Error('NPC is not bonded'); if (!living(state, npcId)) throw new Error('Companion has passed away'); if (!(bond.inAbode || bond.residingInAbode)) assertCanActAtCity(state, abode.cityId, bond.nameVi || 'Đạo lữ', 'Đón đạo lữ vào động phủ'); bond.inAbode = !(bond.inAbode || bond.residingInAbode); bond.residingInAbode = bond.inAbode; return bond.inAbode; }
export function computeCompanionAbodeAura(state) { const residents = activeBonds(state).filter((b) => b.inAbode || b.residingInAbode); const founded = Boolean(state?.abode?.founded); return { expBonusPct: founded ? Math.min(6, residents.length * 2) : 0, abodeDefensePct: founded ? Math.min(9, residents.length * 3) : 0, dailyAffectionGain: founded ? residents.length : 0 }; }
export function computeCompanionAssistBonuses(state) { let combatPct = 0, breakthroughPct = 0, expPct = 0, heartDemonRelief = 0; const here = num(state?.player?.currentCityId, 1), abode = state?.abode; for (const b of activeBonds(state)) { if (!living(state, b.npcId)) continue; const h = findHero(b.npcId); const same = cityOf(state, b.npcId, h) === here; const resident = Boolean(abode?.founded && (b.inAbode || b.residingInAbode) && Number(abode.cityId) === here); const scale = resident ? 1.25 : same ? 1 : 0.5; const stage = bondStageOf(b); combatPct += stage.combatAssistPct * scale; breakthroughPct += stage.breakthroughShieldPct * scale; expPct += stage.cultivationExpPct * scale; heartDemonRelief += scale; } return { combatPct: Math.min(15, combatPct), breakthroughPct: Math.min(12, breakthroughPct), expPct: Math.min(10, expPct), heartDemonRelief: Math.min(6, heartDemonRelief) }; }
export function buildCompanionKeepsakeGallery(state) {
  const view = readCompanionView(state);
  return [
    ...view.keepsakes.map((k) => {
      const h = findHero(k.npcId);
      const originCityId = num(k.originCityId, cityOf(state, k.npcId, h));
      const note = k.memorialNote ?? (k.kind === 'letter' ? 'Di thư còn lưu giữ.' : 'Tín vật định tình.');
      return { ...k, name: k.name ?? (k.kind === 'letter' ? `Thư từ ${h?.nameVi ?? 'Cố nhân'}` : `Tín vật của ${h?.nameVi ?? 'Đạo lữ'}`), originCityId, memorialNote: note, description: note };
    }),
    ...view.formerBonds.map((b) => {
      const h = findHero(b.npcId);
      const originCityId = num(b.originCityId, cityOf(state, b.npcId, h));
      const note = b.memorialNote ?? `Cựu duyên: ${b.reason ?? 'đã từng đồng hành'}`;
      return { npcId: b.npcId, nameVi: b.nameVi ?? h?.nameVi ?? '', name: b.nameVi ?? h?.nameVi ?? 'Cố nhân', kind: 'memorial', ref: b.reason ?? 'former_bond', day: num(b.passedDay, num(b.endDay)), originCityId, memorialNote: note, description: note };
    }),
  ];
}
export function buildCompanionSanctuaryDto(state) {
  const here = num(state?.player?.currentCityId, 1);
  return {
    abodeFounded: Boolean(state?.abode?.founded),
    companions: activeBonds(state).map((b) => {
      const h = findHero(b.npcId);
      const cityId = cityOf(state, b.npcId, h);
      const stage = bondStageOf(b);
      const prog = bondStageProgressOf(b, stage);
      const resident = Boolean(b.inAbode || b.residingInAbode);
      return {
        ...b,
        name: b.nameVi ?? h?.nameVi ?? 'Bạn đạo vô danh',
        portrait: h ? portraitForHero(h) : null,
        stage,
        bondStageLabel: stage.nameVi,
        stageProgress: prog.percent,
        nextStageLabel: prog.nextLabel,
        alive: living(state, b.npcId),
        cityId,
        cityName: findCity(cityId)?.nameVi ?? '—',
        sameCity: cityId === here,
        isAbodeResident: resident,
      };
    }),
    abodeAura: computeCompanionAbodeAura(state),
    assistBonuses: computeCompanionAssistBonuses(state),
    keepsakes: buildCompanionKeepsakeGallery(state),
  };
}
