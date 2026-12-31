/** Keep saved copies of NPC names aligned with the current personal names. */
import { findHero } from './character-data.js';
import { findLocalNpc } from './local-npcs.js';

export const RIVAL_NAMES = {
  1: { nameVi: 'Thẩm Vạn Tam', aliasVi: '' },
  2: { nameVi: 'Mỹ Trúc', aliasVi: 'Mỹ Trúc Phu Nhân' },
  3: { nameVi: 'Lý Trường An', aliasVi: '' },
  4: { nameVi: 'Trần Vô Danh', aliasVi: '' },
  5: { nameVi: 'Ưng Vô Kỵ', aliasVi: 'Hắc Ưng Đạo Chủ' },
  6: { nameVi: 'Mã Thanh Hà', aliasVi: 'A Manh Linh Nữ' },
};

export function shownNpcName(npcId, fallback = '') {
  const hero = findHero(npcId);
  if (hero) return hero.nameVi;
  const local = findLocalNpc(npcId);
  if (local) return local.nameVi;
  return fallback;
}

export function rivalNameOf(rivalId) {
  return RIVAL_NAMES[Number(rivalId)] ?? null;
}

/** Old saves copied the public epithet. The letter body itself stays as written. */
export function refreshStoredNpcNames(state) {
  if (!state || typeof state !== 'object') return state;
  for (const retainer of state.social?.retainers ?? []) {
    const hero = findHero(retainer.npcId);
    if (hero) retainer.nameVi = hero.nameVi;
  }
  for (const skill of state.social?.learnedSkills ?? []) {
    const hero = skill.teacherId != null ? findHero(skill.teacherId) : null;
    if (hero) skill.teacherNameVi = hero.nameVi;
  }
  const world = state.worldSim;
  if (!world || typeof world !== 'object') return state;
  const lineage = world.lineage;
  if (lineage?.spouseNpcId) {
    const hero = findHero(lineage.spouseNpcId);
    if (hero) lineage.spouseNameVi = hero.nameVi;
  }
  for (const letter of world.letters ?? []) {
    if (letter?.senderNpcId) letter.senderNameVi = shownNpcName(letter.senderNpcId, letter.senderNameVi);
  }
  for (const proposal of world.npcProposals ?? []) {
    if (proposal?.npcId) proposal.npcNameVi = shownNpcName(proposal.npcId, proposal.npcNameVi);
  }
  const session = state.activeSession;
  if (session?.npcId) session.npcNameVi = shownNpcName(session.npcId, session.npcNameVi);
  for (const rival of world.rivals ?? []) {
    const named = rivalNameOf(rival.id);
    if (!named) continue;
    rival.nameVi = named.nameVi;
    if (named.aliasVi) rival.aliasVi = named.aliasVi;
    else delete rival.aliasVi;
  }
  return state;
}
