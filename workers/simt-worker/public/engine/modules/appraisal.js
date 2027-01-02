/** Appraisal skill: reading the bodies of other cultivators. It must be learned first, from a close friend or alone;
 * after that, levels are derived from people studied and relics examined.
 * Pure ES2022 web module: no RNG, and rendering never writes to state.
 */
import { chargeLiquid } from '../core/ledger.js';
import { SimError, ensureCultivationState, ensureWorldSimState } from '../core/state.js';
import { findHero } from './character-data.js';
import { constitutionForHero, constitutionTraitLines, findConstitution, npcConstitutionLabel } from './constitutions.js';
import { findLocalNpc, localCityOf } from './local-npcs.js';
import { countRevealedCurios, countSelfAppraisedItems } from './item-appraisal.js';

/** Points needed to reach level 1, 2, 3, 4 and 5. A city holds about three people, so mastery takes a lifetime of travel. */
export const APPRAISAL_LEVEL_POINTS = Object.freeze([0, 15, 45, 100, 180]);
export const APPRAISAL_QI_COST = 8;
/** Two ways to open the skill: a friend who trusts you, or insight earned the hard way. */
export const LEARN_FROM_FRIEND = Object.freeze({ affinity: 40, cash: 300, days: 5 });
export const LEARN_ALONE = Object.freeze({ insights: 3, qi: 20, days: 7 });
/** Skill level that sees through each tier; tiers not listed are never hidden. */
export const SEE_THROUGH_LEVEL = Object.freeze({ rare: 3, sacred: 5 });

const RELIC_STAGE_POINTS = { examined: 1, understood: 2 };

function studiedPeople(state) {
  const people = state?.player?.appraisal?.people;
  return Array.isArray(people) ? people : [];
}

export function hasLearnedAppraisal(state) {
  return Boolean(state?.player?.appraisal?.learned);
}

/**
 * Level 0 means the skill is not learned yet; points already earned wait for it. Read-only.
 * Points: people studied, relic stages, revealed curios (x2) and items the player appraised alone (x2).
 */
export function appraisalProgress(state) {
  const relicPoints = Object.values(state?.player?.craftEvo?.appraisals ?? {})
    .reduce((sum, record) => sum + (RELIC_STAGE_POINTS[record?.stage] ?? 0), 0);
  const points = studiedPeople(state).length + relicPoints
    + countRevealedCurios(state) * 2 + countSelfAppraisedItems(state) * 2;
  if (!hasLearnedAppraisal(state)) return { points, level: 0, nextPoints: null };
  const level = APPRAISAL_LEVEL_POINTS.filter((needed) => points >= needed).length;
  return { points, level, nextPoints: APPRAISAL_LEVEL_POINTS[level] ?? null };
}

export function appraisalLabel(state) {
  const { points, level, nextPoints } = appraisalProgress(state);
  if (level === 0) return 'Chưa học';
  return nextPoints === null ? `Cấp ${level} (tối đa)` : `Cấp ${level} · ${points}/${nextPoints} điểm tới cấp ${level + 1}`;
}

/** Whether the skill alone reveals this constitution. */
export function canSeeThrough(state, code) {
  const item = findConstitution(code);
  return Boolean(item) && appraisalProgress(state).level >= (SEE_THROUGH_LEVEL[item.tier] ?? 0);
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
      level < SEE_THROUGH_LEVEL.rare
        ? `Kết giao hoặc luyện thẩm định để nhìn ra: cấp ${SEE_THROUGH_LEVEL.rare} thấy phẩm Hiếm, cấp ${SEE_THROUGH_LEVEL.sacred} thấy Thánh phẩm.`
        : `Kết giao hoặc luyện thẩm định tới cấp ${SEE_THROUGH_LEVEL.sacred} để nhìn ra.`,
    ];
  lines.push(`Thẩm định: ${appraisalLabel(state)}`);
  if (level === 0) {
    const isWilling = isHere && affinityWith(state, npcId) >= LEARN_FROM_FRIEND.affinity;
    lines.push(`Xin học người có giao tình từ ${LEARN_FROM_FRIEND.affinity} đang ở cùng thành, hoặc tự lĩnh ngộ ở Tu Luyện, mục Đạo tu.`);
    const learn = { id: `appraise:learn:${npcId}`, label: 'Xin học', kind: 'Secondary', requiresQuantity: false, hasPreview: false, cost: `${LEARN_FROM_FRIEND.cash} linh thạch, ${LEARN_FROM_FRIEND.days} ngày` };
    return { lines, command: isWilling ? learn : null };
  }
  const canStudy = isHere && nextPoints !== null && !studiedPeople(state).includes(Number(npcId));
  const command = canStudy
    ? { id: `appraise:${npcId}`, label: 'Quan sát', kind: 'Secondary', requiresQuantity: false, hasPreview: false, cost: isFree ? 'miễn phí' : `${APPRAISAL_QI_COST} linh khí` }
    : null;
  return { lines, command };
}

function affinityWith(state, npcId) {
  const map = state?.social?.affinity ?? {};
  return Number(map[npcId] ?? map[String(npcId)] ?? 0);
}

function findPerson(state, npcId) {
  const id = Number(npcId);
  const hero = findHero(id);
  if (hero) {
    const locations = ensureWorldSimState(state).npcLocations ?? {};
    return { id: hero.id, name: hero.nameVi, code: constitutionForHero(hero).code, cityId: Number(locations[hero.id] ?? hero.cityId ?? 1) };
  }
  const local = findLocalNpc(id);
  return local ? { id: local.id, name: local.nameVi, code: local.constitutionCode, cityId: localCityOf(state, local) } : null;
}

/** Rewrites the skill record while keeping sibling data such as appraised `items`. */
function writeAppraisal(state, people) {
  state.player.appraisal = { ...(state.player.appraisal ?? {}), people, learned: true };
}

function markLearned(state) {
  writeAppraisal(state, studiedPeople(state));
}

function learnAppraisal(state, teacherId) {
  if (hasLearnedAppraisal(state)) throw new SimError('appraisal.learned', 'Ngươi đã biết Thẩm định rồi.');
  if (teacherId === 'alone') {
    const c = ensureCultivationState(state);
    if ((c.daoInsights ?? 0) < LEARN_ALONE.insights || (c.spiritQi ?? 0) < LEARN_ALONE.qi) {
      throw new SimError('appraisal.insight_low', `Tự lĩnh ngộ cần ${LEARN_ALONE.insights} ngộ đạo và ${LEARN_ALONE.qi} linh khí.`);
    }
    c.daoInsights -= LEARN_ALONE.insights;
    c.spiritQi -= LEARN_ALONE.qi;
    markLearned(state);
    return { message: `Sau ${LEARN_ALONE.days} ngày tĩnh quan, ngươi tự ngộ ra phép Thẩm định.`, level: appraisalProgress(state).level, daysAdvanced: LEARN_ALONE.days };
  }
  const teacher = findPerson(state, teacherId);
  if (!teacher) throw new SimError('appraisal.not_found', 'Không tìm thấy người này.');
  if (teacher.cityId !== Number(state.player?.currentCityId ?? 1)) throw new SimError('appraisal.not_here', `${teacher.name} không ở thành này.`);
  if (affinityWith(state, teacher.id) < LEARN_FROM_FRIEND.affinity) {
    throw new SimError('appraisal.affinity_low', `${teacher.name} chưa đủ thân. Cần giao tình ${LEARN_FROM_FRIEND.affinity} mới chịu truyền phép Thẩm định.`);
  }
  if ((state.ledger?.liquid ?? 0) < LEARN_FROM_FRIEND.cash) throw new SimError('appraisal.cash_low', `Cần ${LEARN_FROM_FRIEND.cash} linh thạch làm lễ bái học.`);
  chargeLiquid(state, LEARN_FROM_FRIEND.cash, 'SKILL.LEARN', `Lễ học Thẩm định với ${teacher.name}`, 'character');
  markLearned(state);
  return { message: `${teacher.name} chỉ dạy ${LEARN_FROM_FRIEND.days} ngày, ngươi học được phép Thẩm định.`, level: appraisalProgress(state).level, daysAdvanced: LEARN_FROM_FRIEND.days };
}

/** One row on the cultivation screen: how to open the skill, then how far it has come. */
export function renderAppraisalSection(state) {
  const { level } = appraisalProgress(state);
  const c = state.cultivation ?? {};
  const canLearnAlone = level === 0 && (c.daoInsights ?? 0) >= LEARN_ALONE.insights && (c.spiritQi ?? 0) >= LEARN_ALONE.qi;
  const details = level === 0
    ? [
      { label: 'Học người khác', value: `Giao tình ${LEARN_FROM_FRIEND.affinity}, ${LEARN_FROM_FRIEND.cash} linh thạch, ${LEARN_FROM_FRIEND.days} ngày. Chọn "Xin học Giám Định" ngay trên thẻ NPC ở màn Anh Hùng (hoặc bấm "?" cạnh Thể chất).` },
      { label: 'Tự lĩnh ngộ', value: `${LEARN_ALONE.insights} ngộ đạo (đang có ${c.daoInsights ?? 0}), ${LEARN_ALONE.qi} linh khí (đang có ${c.spiritQi ?? 0}), ${LEARN_ALONE.days} ngày. Có thể mở tại Đạo Pháp → Giám Định.` },
    ]
    : [{ label: 'Rèn luyện', value: 'Quan sát mỗi NPC một lần (8 linh khí), khảo sát di vật, khai mở vật lạ hoặc tự giám định vật phẩm.' }];
  return {
    heading: 'Thẩm Định',
    columns: ['Kỹ năng', 'Tiến độ', 'Công dụng'],
    rows: [{
      key: 'skill:appraisal',
      title: 'Giám Định (Thẩm Định)',
      cells: ['Giám Định (Thẩm Định)', appraisalLabel(state), `Cấp ${SEE_THROUGH_LEVEL.rare} nhìn ra thể chất Hiếm, cấp ${SEE_THROUGH_LEVEL.sacred} nhìn ra Thánh phẩm. Tự giám định vật phẩm & vật lạ, soi giáp/điểm yếu yêu vật trước trận.`],
      commands: canLearnAlone
        ? [{ id: 'appraise:learn:alone', label: 'Tự lĩnh ngộ', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${LEARN_ALONE.insights} ngộ đạo, ${LEARN_ALONE.days} ngày` }]
        : [],
      details,
      isMuted: level === 0 && !canLearnAlone,
      tags: ['path'],
    }],
    viewMode: 'DefaultTable',
  };
}

export function previewAppraisalCommand(state, commandId, { isFree = false } = {}) {
  const [, action, teacherId] = String(commandId ?? '').split(':');
  if (action === 'learn') {
    return teacherId === 'alone'
      ? `Tĩnh quan ${LEARN_ALONE.days} ngày, dùng ${LEARN_ALONE.insights} ngộ đạo và ${LEARN_ALONE.qi} linh khí để tự ngộ phép Thẩm định.`
      : `Bái học phép Thẩm định: ${LEARN_FROM_FRIEND.cash} linh thạch, ${LEARN_FROM_FRIEND.days} ngày.`;
  }
  const person = findPerson(state, String(commandId ?? '').split(':')[1]);
  if (!person) throw new SimError('appraisal.not_found', 'Không tìm thấy người này.');
  return `Quan sát khí cơ của ${person.name} để luyện thẩm định, ${isFree ? 'không tốn linh khí' : `tốn ${APPRAISAL_QI_COST} linh khí`}.`;
}

/** Studying a person trains the skill once per person, so progress comes from meeting new people. */
export function executeAppraisalCommand(state, commandId, { isFree = false } = {}) {
  const [, action, teacherId] = String(commandId ?? '').split(':');
  if (action === 'learn') return learnAppraisal(state, teacherId);
  const person = findPerson(state, String(commandId ?? '').split(':')[1]);
  if (!person) throw new SimError('appraisal.not_found', 'Không tìm thấy người này.');
  if (person.cityId !== Number(state.player?.currentCityId ?? 1)) throw new SimError('appraisal.not_here', `${person.name} không ở thành này.`);
  const people = studiedPeople(state);
  if (!hasLearnedAppraisal(state)) throw new SimError('appraisal.not_learned', 'Ngươi chưa học phép Thẩm định.');
  if (people.includes(person.id)) throw new SimError('appraisal.already_studied', `Ngươi đã quan sát ${person.name} rồi.`);
  const before = appraisalProgress(state);
  if (before.nextPoints === null) throw new SimError('appraisal.mastered', 'Thẩm định đã đạt cấp tối đa.');
  const cultivation = ensureCultivationState(state);
  const cost = isFree ? 0 : APPRAISAL_QI_COST;
  if ((cultivation.spiritQi ?? 0) < cost) throw new SimError('appraisal.qi_insufficient', `Cần ${cost} linh khí để quan sát.`);

  cultivation.spiritQi -= cost;
  writeAppraisal(state, [...people, person.id]);

  const { level } = appraisalProgress(state);
  const seen = canSeeThrough(state, person.code)
    ? `Ngươi nhìn ra ${npcConstitutionLabel(person.code, true)} của ${person.name}.`
    : `Khí cơ của ${person.name} còn mờ, chưa nhìn ra.`;
  const progress = level > before.level ? `Thẩm định lên cấp ${level}!` : `Thẩm định: ${appraisalLabel(state)}.`;
  return { message: `${seen} ${progress}`, level, daysAdvanced: 0 };
}
