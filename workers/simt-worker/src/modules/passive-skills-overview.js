import { findCity } from '../core/world-data.js';
import { APPRAISAL_LEVEL_POINTS, LEARN_ALONE, LEARN_FROM_FRIEND, SEE_THROUGH_LEVEL, appraisalLabel, appraisalProgress, hasLearnedAppraisal } from './appraisal.js';
import { DESTINY_PERKS, HERO_NPCS, findDaoPath } from './character-data.js';
import { allLocalNpcs, localCityOf } from './local-npcs.js';
import { playerConstitutionView } from './constitutions.js';
import { buildCultivationMethodsView, computeMethodBonuses } from './cultivation-methods.js';
import { computeCombatBreakdown } from './character/combat.js';
import { computeHeavenlyBoardBonuses } from './heavenly-board.js';
import { buildResistancesTitlesView, computeResistanceBonuses, computeTitleBonuses } from './resistances-titles.js';
import { computeCompanionAssistBonuses } from './companion/sanctuary.js';
import { computeAllCraftRenown, getCraftDisciplineLabelVi, getCraftStanding } from './craft-renown.js';
import { computeSocketBonuses } from './talisman-socketing.js';
import { computeQiCircuitBonuses } from './qi-circuit.js';
import { WILD_FLAMES } from './flame-tribulation.js';
import { findGuild } from './guilds.js';

const num = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const cityName = (id) => findCity(id)?.nameVi ?? `Thành ${id}`;
const safeState = (state) => {
  try { return JSON.parse(JSON.stringify(state ?? {})); } catch { return {}; }
};

export function buildAppraisalOverview(state) {
  const learned = hasLearnedAppraisal(state);
  const progress = appraisalProgress(state);
  const insightsHave = num(state?.cultivation?.daoInsights);
  const qiHave = num(state?.cultivation?.spiritQi);
  const aloneReady = !learned && insightsHave >= LEARN_ALONE.insights && qiHave >= LEARN_ALONE.qi;
  const missing = [];
  if (insightsHave < LEARN_ALONE.insights) missing.push(`thiếu ${LEARN_ALONE.insights - insightsHave} ngộ đạo`);
  if (qiHave < LEARN_ALONE.qi) missing.push(`thiếu ${LEARN_ALONE.qi - qiHave} linh khí`);
  const currentCityId = num(state?.player?.currentCityId, 1);
  const affinityOf = (id) => Math.max(0, Math.min(100, Math.trunc(num(state?.social?.affinity?.[id] ?? state?.social?.affinity?.[String(id)]))));
  const heroes = HERO_NPCS.map((hero) => {
    const cityId = num(state?.worldSim?.npcLocations?.[hero.id] ?? state?.worldSim?.npcLocations?.[String(hero.id)] ?? hero.cityId, 1);
    return { id: hero.id, nameVi: hero.nameVi, cityId, affinity: affinityOf(hero.id) };
  });
  const locals = allLocalNpcs().map((npc) => ({ id: npc.id, nameVi: npc.nameVi, cityId: localCityOf(state, npc) }));
  const teachers = [...heroes, ...locals].filter((npc) => npc.cityId === currentCityId)
    .map((npc) => {
      const affinity = affinityOf(npc.id);
      const canAsk = learned === false && affinity >= LEARN_FROM_FRIEND.affinity && num(state?.ledger?.liquid ?? state?.ledger?.cash) >= LEARN_FROM_FRIEND.cash;
      const ready = !learned && affinity >= LEARN_FROM_FRIEND.affinity && num(state?.ledger?.liquid ?? state?.ledger?.cash) >= LEARN_FROM_FRIEND.cash;
      const missingVi = [affinity < LEARN_FROM_FRIEND.affinity ? `cần thân tình ${LEARN_FROM_FRIEND.affinity}` : '', num(state?.ledger?.liquid ?? state?.ledger?.cash) < LEARN_FROM_FRIEND.cash ? `cần ${LEARN_FROM_FRIEND.cash} linh thạch` : ''].filter(Boolean).join(' · ');
      return { id: npc.id, nameVi: npc.nameVi, cityId: npc.cityId, cityNameVi: cityName(npc.cityId), affinity, canAsk, ready, missingVi,
        command: canAsk ? { id: `appraise:learn:${npc.id}`, label: `Xin học từ ${npc.nameVi}`, kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${LEARN_FROM_FRIEND.cash} linh thạch, ${LEARN_FROM_FRIEND.days} ngày` } : null };
    }).sort((a, b) => b.affinity - a.affinity).slice(0, 4);
  const closest = [...heroes, ...locals].map((npc) => ({ ...npc, affinity: affinityOf(npc.id) }))
    .sort((a, b) => b.affinity - a.affinity || Number(b.cityId === currentCityId) - Number(a.cityId === currentCityId))[0];
  return {
    learned, level: progress.level, maxLevel: 5, points: progress.points, nextPoints: progress.nextPoints, labelVi: appraisalLabel(state),
    benefitsVi: ['Giám định vật phẩm & khai mở vật lạ trong Hành Trang (tiết kiệm linh thạch thuê giám bảo sư).', `Soi thể chất nhân vật: Cấp ${SEE_THROUGH_LEVEL.rare} thấy phẩm Hiếm, Cấp ${SEE_THROUGH_LEVEL.sacred} thấy Thánh phẩm.`, 'Quan sát trước trận: nhìn thêm giáp, điểm yếu ngũ hành và huyết mạch yêu vật.'],
    trainHintVi: 'Quan sát khí cơ mỗi NPC một lần (8 linh khí), khảo sát di vật, khai mở vật lạ hoặc tự giám định vật phẩm.',
    learnAlone: { insightsNeeded: LEARN_ALONE.insights, insightsHave, qiNeeded: LEARN_ALONE.qi, qiHave, days: LEARN_ALONE.days, ready: aloneReady,
      missingReasonVi: learned || aloneReady ? '' : missing.join(' · '), command: { id: 'appraise:learn:alone', label: 'Tự lĩnh ngộ Giám Định', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: `${LEARN_ALONE.insights} ngộ đạo, ${LEARN_ALONE.qi} linh khí, ${LEARN_ALONE.days} ngày` } },
    learnFromFriend: { affinityNeeded: LEARN_FROM_FRIEND.affinity, cashNeeded: LEARN_FROM_FRIEND.cash, cashHave: num(state?.ledger?.liquid ?? state?.ledger?.cash), days: LEARN_FROM_FRIEND.days, teachersHere: teachers,
      closestTeacher: closest ? { id: closest.id, nameVi: closest.nameVi, cityId: closest.cityId, cityNameVi: cityName(closest.cityId), affinity: closest.affinity, isHere: closest.cityId === currentCityId, focusCityId: closest.cityId } : null }
  };
}

export function buildPassiveSkillsOverview(state) {
  const s = safeState(state);
  const appraisal = buildAppraisalOverview(state);
  const combat = computeCombatBreakdown(s);
  const method = computeMethodBonuses(s);
  const board = computeHeavenlyBoardBonuses(s);
  const resistance = computeResistanceBonuses(s);
  const titles = computeTitleBonuses(s);
  const companion = computeCompanionAssistBonuses(s);
  const sockets = computeSocketBonuses(s);
  const circuit = computeQiCircuitBonuses(s);
  const constitution = playerConstitutionView(s);
  const methods = buildCultivationMethodsView(s);
  const resistanceView = buildResistancesTitlesView(s);
  const destiny = DESTINY_PERKS.filter((perk) => (s?.player?.destinyPerks ?? []).includes(perk.code));
  const dao = findDaoPath(s?.cultivation?.daoPath);
  const craft = computeAllCraftRenown(s);
  const activeFlames = (Array.isArray(s?.player?.flameTrib?.wildFlames) ? s.player.flameTrib.wildFlames : []).map((flame) => WILD_FLAMES.find((entry) => entry.id === flame || entry.code === flame)).filter(Boolean);
  const passive = (code, category, categoryLabelVi, nameVi, active, statusVi, effectVi, sourceScreenId, sourceLabelVi) => ({ code, category, categoryLabelVi, nameVi, active, statusVi, effectVi, sourceScreenId, sourceLabelVi });
  const pathName = dao?.nameVi ?? 'Chưa chọn';
  const primary = methods?.primary ?? methods?.equippedPrimary ?? null;
  const aux = methods?.auxiliary ?? methods?.equippedAux ?? [];
  const passives = [
    passive('dao_path','cultivation','Tu luyện','Đạo lộ',Boolean(dao),dao ? 'Đang tu' : 'Chưa chọn',pathName,'self.cultivation','Tu luyện'),
    passive('constitution','body','Thể chất','Thể chất',Boolean(constitution?.awakened),constitution?.name ?? 'Chưa thức tỉnh',constitution?.effectSummaryVi ?? constitution?.summaryVi ?? 'Không có hiệu ứng đang kích hoạt.','self.cultivation','Tu luyện'),
    passive('method_primary','cultivation','Tu luyện','Công pháp chính',Boolean(primary),primary?.nameVi ? `Đang vận hành: ${primary.nameVi}` : 'Chưa trang bị','Tốc tu và hiệu ứng công pháp chính.','self.cultivation','Tu luyện'),
    passive('method_aux','cultivation','Tu luyện','Công pháp phụ',Array.isArray(aux) ? aux.length > 0 : Boolean(aux),Array.isArray(aux) ? `${aux.length} công pháp` : (aux?.nameVi ?? 'Chưa trang bị'),'Hiệu ứng cộng hưởng từ công pháp phụ.','self.cultivation','Tu luyện'),
    passive('destiny_perks','destiny','Thiên mệnh','Thiên phú thiên mệnh',destiny.length > 0,destiny.length ? `${destiny.length} thiên phú` : 'Chưa kích hoạt',destiny.map((x) => x.nameVi).join(' · ') || 'Không có thiên phú đang kích hoạt.','self.arts','Đạo thuật'),
    passive('heavenly_board','cultivation','Đạo quả','Thiên Cơ Bàn',board.activeCount > 0,`${board.activeCount} đạo quả`,board.activeLabels.join(' · ') || 'Chưa điểm hóa đạo quả.','self.cultivation','Tu luyện'),
    passive('titles_resistances','defense','Phòng hộ','Kháng tính & Đạo hiệu',Boolean(resistanceView),`${num(resistance?.totalLevels)} cấp kháng`,`${titles.activeCount ?? 0} đạo hiệu; kháng độc, lôi, thống, tâm.`,'self.arts','Đạo thuật'),
    passive('companion_sanctuary','companion','Đồng hành','Đạo lữ & Động phủ',Boolean(companion?.expPct || companion?.combatPct),`Tu +${num(companion?.expPct)}%`,`Chiến lực +${num(companion?.combatPct)}%; đạo lữ trợ tu.`,'lineage.family','Gia tộc'),
    passive('qi_circuit','cultivation','Đạo quả','Chu Thiên Khí Đồ',Boolean(circuit?.activeCount),`${num(circuit?.activeCount)} huyệt vị`,`Chiến lực +${num(circuit?.combatBonus)}; tu luyện +${num(circuit?.expBonusPct)}%.`,'self.cultivation','Tu luyện'),
    passive('gear_sockets','equipment','Trang bị','Linh thạch khảm',Boolean(sockets?.activeRunewords?.length || sockets?.combatBonus || sockets?.expBonusPct),`${sockets.activeRunewords?.length ?? 0} trận khảm`,`Chiến lực +${num(sockets.combatBonus)}; tu luyện +${num(sockets.expBonusPct)}%.`,'self.inventory','Hành trang'),
    passive('beasts_puppets','combat','Chiến đấu','Linh thú & Khôi lỗi',Boolean(s?.player?.beasts?.length || s?.player?.puppets?.length),`${s?.player?.beasts?.length ?? 0} linh thú · ${s?.player?.puppets?.length ?? 0} khôi lỗi`,'Trợ chiến và các hiệu ứng đội hình.','military.arena','Đấu trường'),
    passive('wild_flames','craft','Nghề nghiệp','Dị hỏa',activeFlames.length > 0,activeFlames.length ? `${activeFlames.length} dị hỏa` : 'Chưa thu phục',activeFlames.map((x) => x.nameVi).join(' · ') || 'Không có dị hỏa đang kích hoạt.','trade.crafts','Nghề nghiệp')
  ];
  const lifeSkills = [{ code: 'appraisal', nameVi: 'Giám Định', rankVi: `Cấp ${appraisal.level}/5`, progressVi: `${appraisal.points}${appraisal.nextPoints == null ? '' : `/${appraisal.nextPoints}`} điểm`, active: appraisal.learned, effectVi: appraisal.labelVi, sourceScreenId: 'self.inventory', sourceLabelVi: 'Hành trang' }];
  for (const code of ['alchemy','forging','talisman','formation','appraisal']) {
    const discipline = code === 'formation' ? 'talisman' : code;
    const score = craft[discipline]?.score ?? 0;
    lifeSkills.push({ code, nameVi: code === 'formation' ? 'Trận Pháp' : getCraftDisciplineLabelVi(discipline), rankVi: getCraftStanding(s, discipline).titleVi, progressVi: `${score}/100 danh vọng`, active: score > 0, effectVi: `${score} danh vọng nghề nghiệp`, sourceScreenId: 'trade.crafts', sourceLabelVi: 'Nghề nghiệp' });
  }
  const guilds = s?.guilds?.memberships ?? {};
  for (const [code, membership] of Object.entries(guilds)) if (membership) {
    const guild = findGuild(code);
    if (guild) lifeSkills.push({ code, nameVi: guild.nameVi, rankVi: guild.ranks?.[Math.max(1, num(membership.rank, 1))] ?? 'Hội viên', progressVi: `${num(membership.xp)} điểm`, active: true, effectVi: guild.perkVi ?? '', sourceScreenId: 'trade.crafts', sourceLabelVi: 'Công hội' });
  }
  const expValue = Math.round(num(method?.expBonusPct) + num(board?.expBonusPct) + num(companion?.expPct) + num(sockets?.expBonusPct) + num(circuit?.expBonusPct));
  const activeCount = passives.filter((item) => item.active).length;
  return { activeCount, totalCount: passives.length, summaryChips: [
    { key: 'combat', label: 'Chiến lực', value: String(num(combat?.total)) },
    { key: 'exp', label: 'Tốc tu', value: `+${expValue}%` },
    { key: 'defense', label: 'Kháng & Đạo Tâm', value: `${num(resistance?.breakthroughBonus) + num(titles?.breakthroughBonus) + num(board?.daoHeartBonus)} Đạo Tâm` },
    { key: 'appraisal', label: 'Giám Định', value: appraisal.learned ? `Cấp ${appraisal.level}/5` : 'Chưa học' }
  ], appraisal, passives, lifeSkills };
}
