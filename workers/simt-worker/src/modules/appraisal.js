/** Appraisal skill: reading the bodies of other cultivators. Levels are derived from people studied and relics examined.
 * Pure ES2022 web module: no RNG, and rendering never writes to state.
 */
import { SimError, ensureCultivationState, ensureWorldSimState } from '../core/state.js';
import { findHero } from './character-data.js';
import { constitutionForHero, constitutionTraitLines, findConstitution, npcConstitutionLabel } from './constitutions.js';
import { findLocalNpc } from './local-npcs.js';

/** Points needed to reach level 1, 2, 3, 4 and 5. */
export const APPRAISAL_LEVEL_POINTS = Object.freeze([0, 5, 12, 24, 40]);
export const APPRAISAL_QI_COST = 5;
/** Skill level that sees through each tier; tiers not listed are never hidden. */
export const SEE_THROUGH_LEVEL = Object.freeze({ rare: 3, sacred: 5 });

const RELIC_STAGE_POINTS = { examined: 1, understood: 2 };

function studiedPeople(state) {
  const people = state?.player?.appraisal?.people;
  return Array.isArray(people) ? people : [];
}

export function appraisalProgress(state) {
  const relicPoints = Object.values(state?.player?.craftEvo?.appraisals ?? {})
    .reduce((sum, record) => sum + (RELIC_STAGE_POINTS[record?.stage] ?? 0), 0);
  const points = studiedPeople(state).length + relicPoints;
  const level = APPRAISAL_LEVEL_POINTS.filter((needed) => points >= needed).length;
  return { points, level, nextPoints: APPRAISAL_LEVEL_POINTS[level] ?? null };
}

export function appraisalLabel(state) {
  const { points, level, nextPoints } = appraisalProgress(state);
  return nextPoints === null ? `Cấp ${level} (tối đa)` : `Cấp ${level} · ${points}/${nextPoints} điểm tới cấp ${level + 1}`;
}

/** Whether the skill alone reveals this constitution. */
export function canSeeThrough(state, code) {
  const item = findConstitution(code);
  return Boolean(item) && appraisalProgress(state).level >= (SEE_THROUGH_LEVEL[item.tier] ?? 1);
}

/** Contents of the "?" panel beside a person's constitution. A hidden body never leaks its tier. */
export function npcConstitutionHelp(state, { npcId, code, isKnown, isHere, isFree = false }) {
  const item = findConstitution(code);
  if (!item) return null;
  const { level, nextPoints } = appraisalProgress(state);
  const isVisible = isKnown || canSeeThrough(state, code);
  const lines = isVisible
    ? [`${item.tierVi} · ${item.descVi}`, ...constitutionTraitLines(item)]
    : [
      'Khí cơ người này kín, chưa nhìn ra phẩm cấp.',
      level < SEE_THROUGH_LEVEL.rare
        ? `Kết giao với họ, hoặc luyện thẩm định: cấp ${SEE_THROUGH_LEVEL.rare} thấy thể chất Hiếm, cấp ${SEE_THROUGH_LEVEL.sacred} thấy Thánh phẩm.`
        : `Kết giao với họ, hoặc luyện thẩm định tới cấp ${SEE_THROUGH_LEVEL.sacred}.`,
    ];
  lines.push(`Thẩm định: ${appraisalLabel(state)}`);
  const canStudy = isHere && nextPoints !== null && !studiedPeople(state).includes(Number(npcId));
  const command = canStudy
    ? { id: `appraise:${npcId}`, label: 'Quan sát khí cơ', kind: 'Secondary', requiresQuantity: false, hasPreview: false, cost: isFree ? 'miễn phí' : `${APPRAISAL_QI_COST} linh khí` }
    : null;
  return { lines, command };
}

function findPerson(state, npcId) {
  const id = Number(npcId);
  const hero = findHero(id);
  if (hero) {
    const locations = ensureWorldSimState(state).npcLocations ?? {};
    return { id: hero.id, name: hero.nameVi, code: constitutionForHero(hero).code, cityId: Number(locations[hero.id] ?? hero.cityId ?? 1) };
  }
  const local = findLocalNpc(id);
  return local ? { id: local.id, name: local.nameVi, code: local.constitutionCode, cityId: local.cityId } : null;
}

export function previewAppraisalCommand(state, commandId, { isFree = false } = {}) {
  const person = findPerson(state, String(commandId ?? '').split(':')[1]);
  if (!person) throw new SimError('appraisal.not_found', 'Không tìm thấy người này.');
  return `Quan sát khí cơ của ${person.name} để luyện thẩm định, ${isFree ? 'không tốn linh khí' : `tốn ${APPRAISAL_QI_COST} linh khí`}.`;
}

/** Studying a person trains the skill once per person, so progress comes from meeting new people. */
export function executeAppraisalCommand(state, commandId, { isFree = false } = {}) {
  const person = findPerson(state, String(commandId ?? '').split(':')[1]);
  if (!person) throw new SimError('appraisal.not_found', 'Không tìm thấy người này.');
  if (person.cityId !== Number(state.player?.currentCityId ?? 1)) throw new SimError('appraisal.not_here', `${person.name} không ở thành này.`);
  const people = studiedPeople(state);
  if (people.includes(person.id)) throw new SimError('appraisal.already_studied', `Ngươi đã quan sát ${person.name} rồi.`);
  const before = appraisalProgress(state);
  if (before.nextPoints === null) throw new SimError('appraisal.mastered', 'Thẩm định đã đạt cấp tối đa.');
  const cultivation = ensureCultivationState(state);
  const cost = isFree ? 0 : APPRAISAL_QI_COST;
  if ((cultivation.spiritQi ?? 0) < cost) throw new SimError('appraisal.qi_insufficient', `Cần ${cost} linh khí để quan sát.`);

  cultivation.spiritQi -= cost;
  state.player.appraisal = { people: [...people, person.id] };

  const { level } = appraisalProgress(state);
  const seen = canSeeThrough(state, person.code)
    ? `Ngươi nhìn ra ${npcConstitutionLabel(person.code, true)} của ${person.name}.`
    : `Khí cơ của ${person.name} còn mờ, chưa nhìn ra.`;
  const progress = level > before.level ? `Thẩm định lên cấp ${level}!` : `Thẩm định: ${appraisalLabel(state)}.`;
  return { message: `${seen} ${progress}`, level, daysAdvanced: 0 };
}
