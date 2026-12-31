/** Hero social network, NPC directory, favor economy, and sect/court screens & commands. */
import { formatInt } from '@kzxl/zerojs/text';
import { createRng } from '../../core/rng.js';
import { formatDateShort, fromDayIndex, getSeason, getSolarTerm } from '../../core/clock.js';
import { buildFinancialReport, chargeLiquid, payLiquid, recentEntries } from '../../core/ledger.js';
import { SimError, ensureCultivationState, ensureGuildAndFavorState, ensureWorldSimState, syncSubStage } from '../../core/state.js';
import { CULTIVATION_TIERS, FACTIONS, findCity, findFaction, getCelestialPhenomenon } from '../../core/world-data.js';
import { CATEGORY_VI, findItem } from '../economy-data.js';
import { getGuildRank } from '../guilds.js';
import { getNpcDynamicState, recordKarmaAction } from '../world-sim.js';
import {
  ARENA_CHALLENGES,
  COURT_OFFICES,
  DAO_PATHS,
  DESTINY_PERKS,
  HERO_NPCS,
  REPUTATION_TIERS,
  SUB_STAGE_NAMES,
  findDaoPath,
  findHero,
  getReputationTitle,
  getSpiritRootTier,
} from '../character-data.js';
import { chatWithLocal, playerPortrait, portraitForHero, previewLocalChat } from '../local-npcs.js';
import { buildNpcChatDialogue, saveNpcChatLog } from '../npc-dialogue.js';
import { applySupportSkillEffect, autoEquipIfSlotFree, buildCombatClash, recordSkillUse, selectCombatSkill } from '../combat-skills.js';
import { constitutionEffects, constitutionExpMult, ensurePlayerConstitution, scaleFatigueGain } from '../constitutions.js';
import { ensureEquipment, isEquipped } from '../equipment.js';
import { computeSocketBonuses } from '../talisman-socketing.js';
import { ensureSocialDynamicsState, propagateFavorRipple, redeemExtendedFavor, swornBondWithNpc } from '../social-dynamics.js';

import {
  GIFT_FEE,
  addAttributes,
  addFame,
  addFatigue,
  addProgress,
  addStress,
  affinityOf,
  assertCanExert,
  chronicleNow,
  command,
  detail,
  effectiveRecruitFee,
  elementLabel,
  ensureCharacter,
  heroCommands,
  heroDetails,
  heroRarity,
  isRetained,
  knowsSkill,
  linhThach,
  metric,
  normalizeQty,
  requireHero,
  row,
  screenDto,
  section,
  setAffinity,
  spendLinhThach,
  spendStamina,
  syncReputation,
  findOffice,
  officeOf,
} from './shared.js';

export function renderNpcDirectoryScreen(state) {
  ensureCharacter(state);
  const rows = HERO_NPCS.map((hero) => {
    const city = findCity(hero.cityId);
    return row([
      hero.nameVi,
      hero.titleVi,
      city?.nameVi ?? '',
      elementLabel(hero.element),
      `${affinityOf(state, hero.id)}`,
    ], heroCommands(state, hero), {
      title: `${hero.nameVi} · ${hero.titleVi}`,
      iconHint: hero.element,
      rarityHint: heroRarity(hero),
      details: heroDetails(state, hero),
    });
  });
  return screenDto({
    screenId: 'npc.directory',
    title: 'Danh Sĩ',
    statusLine: `${HERO_NPCS.length} anh hùng còn lưu danh trong bát hoang`,
    recommendation: 'Đàm đạo tăng giao tình. Tặng lễ tốn 50 linh thạch. Giao tình từ 40 mới thỉnh giáo được tuyệt kỹ.',
    metrics: [
      metric('Đã chiêu mộ', state.social.retainers.length, 'Cộng vào chiến lực trừ yêu', 'Positive'),
      metric('Tuyệt kỹ', state.social.learnedSkills.length, 'Học từ danh sĩ', 'Neutral'),
    ],
    sections: [section('Anh hùng huyền huyễn', ['Danh', 'Danh hiệu', 'Thành', 'Hành', 'Giao tình'], rows, 'PortraitGrid')],
  });
}

export function renderSocialNetworkScreen(state) {
  ensureCharacter(state);
  const retainerRows = state.social.retainers.map((retainer) => row([
    retainer.nameVi ?? findHero(retainer.npcId)?.nameVi ?? 'Môn đồ',
    retainer.titleVi ?? '',
    `Ngày ${retainer.recruitedDay ?? '—'}`,
    String(retainer.loyalty ?? 70),
  ], [], {
    title: retainer.nameVi ?? 'Môn đồ',
    rarityHint: 'epic',
    details: [detail('Trung thành', retainer.loyalty ?? 70), detail('Tuyệt kỹ', retainer.skillCode ?? '')],
  }));
  const bondRows = HERO_NPCS.filter((hero) => affinityOf(state, hero.id) > 0 || isRetained(state, hero.id)).map((hero) => row([
    hero.nameVi,
    `${affinityOf(state, hero.id)}/100`,
    isRetained(state, hero.id) ? 'Môn đồ' : 'Cố nhân',
    knowsSkill(state, hero.skillCode) ? 'Đã học' : hero.skillNameVi,
  ], heroCommands(state, hero), {
    title: hero.nameVi,
    iconHint: hero.element,
    details: heroDetails(state, hero),
  }));
  const skillRows = state.social.learnedSkills.map((skill) => row([
    skill.nameVi ?? skill.code,
    skill.teacherNameVi ?? '',
    skill.descVi ?? '',
  ], [], { title: skill.nameVi ?? skill.code, rarityHint: 'rare', details: [detail('Khẩu quyết', skill.descVi ?? '')] }));
  const letterRows = (ensureWorldSimState(state).letters || []).map((letter) => row([
    letter.senderNameVi,
    letter.subjectVi,
    letter.claimed ? 'Đã nhận' : letter.giftCash > 0 ? `+${letter.giftCash} linh thạch` : 'Thư tín',
    String(letter.dayIndex),
  ], letter.claimed ? [] : [{ id: `claim_letter:${letter.id}`, label: 'Nhận thư & quà', kind: 'Primary', requiresQuantity: false, hasPreview: false, cost: null }], {
    title: letter.subjectVi,
    rarityHint: letter.claimed ? 'common' : 'rare',
    details: [detail('Người gửi', letter.senderNameVi), detail('Nội dung', letter.bodyVi)],
  }));
  return screenDto({
    screenId: 'social.network',
    title: 'Nhân Duyên',
    statusLine: bondRows.length ? `${bondRows.length} mối duyên đang ấm` : 'Sổ duyên còn trắng.',
    recommendation: 'Chiêu mộ đưa họ vào chiến lực. Thỉnh giáo chỉ mở khi giao tình đạt 40.',
    metrics: [
      metric('Môn đồ', state.social.retainers.length, 'Mỗi người +8 chiến lực nền', 'Positive'),
      metric('Tuyệt kỹ', state.social.learnedSkills.length, 'Khẩu quyết đã thuộc', 'Neutral'),
      metric('Thư tín', (ensureWorldSimState(state).letters || []).filter((l) => !l.claimed).length, 'Chưa nhận quà', 'Neutral'),
    ],
    sections: [
      section('Môn đồ', ['Danh', 'Danh hiệu', 'Ngày theo', 'Trung thành'], retainerRows.length ? retainerRows : [row(['Chưa có môn đồ', '', '', ''])]),
      section('Thư tín & Quà cố nhân', ['Người gửi', 'Chủ đề', 'Quà', 'Ngày'], letterRows.length ? letterRows : [row(['Chưa có thư từ', '', '', ''])]),
      section('Duyên đã chạm', ['Danh', 'Giao tình', 'Phận', 'Tuyệt kỹ'], bondRows.length ? bondRows : [row(['Hãy gặp danh sĩ', '', '', ''])], 'PortraitGrid'),
      section('Khẩu quyết', ['Tên', 'Thầy', 'Ý'], skillRows.length ? skillRows : [row(['Chưa học tuyệt kỹ', '', ''])]),
    ],
  });
}


export function renderCourtScreen(state) {
  ensureCharacter(state);
  const sect = findFaction(state.court.sectId);
  const office = officeOf(state);
  const next = findOffice((state.court.officeRank ?? 0) + 1);
  const commands = [command('serve', 'Hầu việc tông môn', 'Primary', '2 ngày')];
  const fame = state.player.fame ?? 0;
  const merit = state.court.merit ?? 0;
  const nextRealm = CULTIVATION_TIERS.find((t) => t.tier === (next?.minRealmTier ?? 0))?.nameVi ?? 'Phàm Nhân';
  const missing = next ? [
    fame < next.fameRequired && `${next.fameRequired - fame} danh`,
    merit < next.meritRequired && `${next.meritRequired - merit} công`,
    (state.cultivation.realmTier ?? 0) < (next.minRealmTier ?? 0) && `cảnh giới ${nextRealm}`,
  ].filter(Boolean) : [];
  const rows = COURT_OFFICES.map((item) => ({ ...row([
    String(item.rank),
    item.titleVi,
    String(item.fameRequired),
    String(item.meritRequired),
    item.monthlyStipend ? linhThach(item.monthlyStipend) : 'không',
  ], item.rank === next?.rank && missing.length === 0 ? [command(`promote:${item.rank}`, 'Thăng chức', 'Primary')] : [], {
    title: item.titleVi,
    isMuted: item.rank > (state.court.officeRank ?? 0),
    rarityHint: item.rank >= 6 ? 'legendary' : item.rank >= 4 ? 'epic' : null,
    details: [
      detail('Bổng mỗi tháng', linhThach(item.monthlyStipend)),
      detail('Yêu cầu cảnh giới', CULTIVATION_TIERS.find((t) => t.tier === (item.minRealmTier ?? 0))?.nameVi ?? 'Phàm Nhân'),
    ],
  }),
  flag: item.rank !== next?.rank ? null : missing.length > 0 ? { text: `Thiếu ${missing.join(', ')}`, tone: 'warn' } : { text: 'Đủ điều kiện', tone: 'good' },
  isMore: item.rank !== next?.rank || missing.length > 0,
  }));
  const isMine = (faction) => faction.id === state.court.sectId;
  const factionRows = [...FACTIONS].sort((a, b) => Number(isMine(b)) - Number(isMine(a))).map((faction) => ({ ...row([
    faction.nameVi,
    elementLabel(faction.element),
    faction.descVi,
  ], isMine(faction) ? [] : [command(`align:${faction.id}`, 'Quy tông', 'Secondary')], {
    title: faction.nameVi,
    iconHint: faction.element,
    details: [detail('Khí', faction.descVi)],
  }),
  flag: isMine(faction) ? { text: 'Đang theo', tone: 'good' } : null,
  isMore: Boolean(sect) && !isMine(faction),
  }));
  return screenDto({
    screenId: 'politics.court',
    title: 'Tông Môn',
    statusLine: `${sect?.nameVi ?? 'Chưa quy tông'} · ${office.titleVi}`,
    recommendation: next
      ? ''
      : 'Ngươi đã đứng ở đại điện. Bổng lộc sẽ về túi vào ngày mùng một.',
    metrics: [
      metric('Chức', office.titleVi, sect?.nameVi ?? '', 'Positive'),
      metric('Công đức', state.court.merit ?? 0, 'Hầu việc +12', 'Neutral'),
      metric('Bổng tháng', linhThach(office.monthlyStipend), 'Phát ngày mùng một', office.monthlyStipend ? 'Positive' : 'Neutral'),
    ],
    commands,
    sections: [
      {
        ...section('Phẩm trật', ['Bậc', 'Chức', 'Danh', 'Công', 'Bổng'], rows),
        moreLabel: 'Các phẩm khác',
        ladder: {
          steps: COURT_OFFICES.map((item) => item.titleVi),
          current: state.court.officeRank ?? 0,
          needs: next ? [
            { label: 'Danh tiếng', value: Math.min(fame, next.fameRequired), max: next.fameRequired },
            { label: 'Công đức', value: Math.min(merit, next.meritRequired), max: next.meritRequired },
          ] : [],
          note: next ? `Bổng ${linhThach(next.monthlyStipend)} mỗi tháng${missing.length > 0 ? ` · Thiếu ${missing.join(', ')}` : ''}` : 'Đã lên phẩm cao nhất.',
        },
      },
      { ...section('Tông môn bát hoang', ['Tông', 'Hành', 'Khí'], factionRows), moreLabel: 'Tông môn khác' },
    ],
  });
}


export function favorOf(state, npcId) {
  ensureGuildAndFavorState(state);
  return Math.max(0, Math.min(100, Math.trunc(state.social.favors[npcId] ?? state.social.favors[String(npcId)] ?? 0)));
}

function addFavor(state, npcId, delta) {
  ensureGuildAndFavorState(state);
  const next = Math.max(0, Math.min(100, favorOf(state, npcId) + Math.trunc(delta)));
  state.social.favors[npcId] = next;
  return next;
}

export function grantNpcFavor(state, npcId, kind) {
  const hero = requireHero(npcId);
  const cityId = state.player?.currentCityId ?? 1;
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const bag = state.bag[cityId];
  const daoPath = state.cultivation?.daoPath;

  if (kind === 'pill') {
    const pick = [27, 26, 24, 12, 25, 10, 11].find((id) => (bag[id] ?? bag[String(id)] ?? 0) > 0);
    if (!pick) throw new SimError('favor.no_pill', 'Trong túi tại thành này không có đan dược để tặng kết ân tình.');
    const item = findItem(pick);
    bag[pick] = (bag[pick] ?? bag[String(pick)] ?? 0) - 1;
    if (bag[pick] <= 0) delete bag[pick];
    let gain = (item?.basePrice ?? 0) >= 200 ? 40 : 25;
    if (daoPath === 'alchemy') gain = Math.round(gain * 1.5);
    const nextFavor = addFavor(state, hero.id, gain);
    setAffinity(state, hero.id, affinityOf(state, hero.id) + 15);
    propagateFavorRipple(state, hero.id, gain, `tặng ${item?.nameVi ?? 'đan dược'}`);
    addFame(state, 10);
    recordKarmaAction(state, { virtueDelta: 6, reasonVi: `Tặng ${item?.nameVi ?? 'đan dược'} giúp ${hero.nameVi}` });
    return { message: `Tặng 1 ${item?.nameVi ?? 'đan dược'} cho ${hero.nameVi}! Ân tình +${gain} (${nextFavor}/100), hảo cảm +15, danh vọng +10.`, daysAdvanced: 0 };
  }

  if (kind === 'gear') {
    const pick = [16, 6, 28, 17].find((id) => (bag[id] ?? bag[String(id)] ?? 0) > 0);
    if (!pick) throw new SimError('favor.no_gear', 'Trong túi không có pháp bảo/phù lục (Kiếm Phôi, Huyền Thiết Giáp, Phù Hộ Mạch/Thân) để tặng.');
    const item = findItem(pick);
    bag[pick] = (bag[pick] ?? bag[String(pick)] ?? 0) - 1;
    if (bag[pick] <= 0) delete bag[pick];
    let gain = 30;
    if (daoPath === 'forging' || daoPath === 'talisman') gain = Math.round(gain * 1.5);
    const nextFavor = addFavor(state, hero.id, gain);
    setAffinity(state, hero.id, affinityOf(state, hero.id) + 12);
    propagateFavorRipple(state, hero.id, gain, `tặng ${item?.nameVi ?? 'khí cụ'}`);
    addFame(state, 8);
    recordKarmaAction(state, { virtueDelta: 5, reasonVi: `Tặng ${item?.nameVi ?? 'khí cụ'} cho ${hero.nameVi}` });
    return { message: `Tặng 1 ${item?.nameVi ?? 'khí cụ'} cho ${hero.nameVi}! Ân tình +${gain} (${nextFavor}/100), hảo cảm +12, danh vọng +8.`, daysAdvanced: 0 };
  }

  if (kind === 'fund') {
    spendLinhThach(state, 220, 'social.favor_fund', `Tiếp tế linh thạch cho ${hero.nameVi}`);
    let gain = 18;
    if (daoPath === 'merchant') gain = Math.round(gain * 1.5);
    const nextFavor = addFavor(state, hero.id, gain);
    setAffinity(state, hero.id, affinityOf(state, hero.id) + 10);
    propagateFavorRipple(state, hero.id, gain, 'tiếp tế linh thạch');
    addFame(state, 5);
    recordKarmaAction(state, { virtueDelta: 4, reasonVi: `Tiếp tế 220 linh thạch giúp ${hero.nameVi}` });
    return { message: `Tiếp tế 220 linh thạch cho ${hero.nameVi}! Ân tình +${gain} (${nextFavor}/100), hảo cảm +10.`, daysAdvanced: 0 };
  }

  if (kind === 'trophy') {
    const pick = [55, 54, 53, 52, 51, 50, 49, 48, 47, 46, 45].find((id) => (bag[id] ?? bag[String(id)] ?? 0) > 0);
    if (!pick) throw new SimError('favor.no_trophy', 'Trong túi tại thành này không có Yêu tài dã ngoại để tặng.');
    const item = findItem(pick);
    bag[pick] = (bag[pick] ?? bag[String(pick)] ?? 0) - 1;
    if (bag[pick] <= 0) delete bag[pick];
    const trophyEl = { 51: 'mộc', 52: 'hỏa', 53: 'thủy', 54: 'lôi', 50: 'thủy', 49: 'kim', 48: 'thổ', 47: 'thủy' }[pick] || '';
    const elMatch = Boolean(trophyEl && trophyEl === String(hero.element || '').toLowerCase());
    let gain = pick === 55 ? 36 : (item?.basePrice >= 70 ? 24 : 16);
    if (elMatch) gain = Math.round(gain * 1.5);
    const nextFavor = addFavor(state, hero.id, gain);
    setAffinity(state, hero.id, affinityOf(state, hero.id) + (elMatch ? 14 : 9));
    propagateFavorRipple(state, hero.id, gain, `tặng ${item?.nameVi ?? 'yêu tài'}`);
    return { message: `Tặng 1 ${item?.nameVi ?? 'yêu tài'} cho ${hero.nameVi}${elMatch ? ' (hợp ngũ hành ×1.5!)' : ''}! Ân tình +${gain} (${nextFavor}/100).`, daysAdvanced: 0 };
  }

  throw new SimError('favor.invalid', `Không rõ cách kết ân tình '${kind}'.`);
}

export function callNpcFavor(state, rawArg) {
  const [npcId, use] = String(rawArg ?? '').split(':');
  const hero = requireHero(npcId);
  const curFavor = favorOf(state, hero.id);
  const c = ensureCultivationState(state);
  const cityId = state.player?.currentCityId ?? 1;

  if (use === 'escort') {
    if (curFavor < 25) throw new SimError('favor.insufficient', `Cần 25 điểm ân tình với ${hero.nameVi} (hiện có ${curFavor}).`);
    addFavor(state, hero.id, -25);
    c.hiredProtectorBonus = Math.max(c.hiredProtectorBonus || 0, 16);
    c.hiredProtectorLabel = `${hero.nameVi} (Ân Tình Hộ Pháp)`;
    chronicleNow(state, `favor_escort:${hero.id}:${state.clock.dayIndex}`, 'Trả Ân Hộ Pháp', `${hero.nameVi} nhận lời hộ pháp cho lần độ kiếp kế tiếp.`);
    return { message: `${hero.nameVi} trả ân tình: đích thân hộ pháp độ kiếp lần tới (+16 Đạo Tâm)!`, daysAdvanced: 0 };
  }

  if (use === 'gather') {
    if (curFavor < 20) throw new SimError('favor.insufficient', `Cần 20 điểm ân tình với ${hero.nameVi} (hiện có ${curFavor}).`);
    addFavor(state, hero.id, -20);
    const matMap = { kim: 16, hỏa: 14, thủy: 15, mộc: 8 };
    const itemId = matMap[hero.element] ?? 25;
    const item = findItem(itemId);
    if (!state.bag) state.bag = {};
    if (!state.bag[cityId]) state.bag[cityId] = {};
    state.bag[cityId][itemId] = (state.bag[cityId][itemId] ?? 0) + 2;
    return { message: `${hero.nameVi} sai môn đệ giao ngay +2 ${item?.nameVi ?? 'nguyên liệu'} về hành trang!`, daysAdvanced: 0 };
  }

  if (use === 'teach') {
    if (curFavor < 35) throw new SimError('favor.insufficient', `Cần 35 điểm ân tình với ${hero.nameVi} (hiện có ${curFavor}).`);
    if (knowsSkill(state, hero.skillCode)) throw new SimError('social.skill_known', `Bạn đã lĩnh hội ${hero.skillNameVi}.`);
    addFavor(state, hero.id, -35);
    state.social.learnedSkills.push({
      code: hero.skillCode,
      nameVi: hero.skillNameVi,
      descVi: hero.skillDescVi,
      teacherId: hero.id,
      teacherNameVi: hero.nameVi,
      learnedDay: state.clock.dayIndex ?? 0,
    });
    autoEquipIfSlotFree(state, hero.skillCode);
    c.daoInsights = Math.min(99, (c.daoInsights ?? 0) + 1);
    addProgress(state, 20, 4);
    return { message: `${hero.nameVi} trả ân tình: truyền ngay tuyệt kỹ ${hero.skillNameVi} (+1 Ngộ đạo, +20 Tu Vi)!`, daysAdvanced: 0 };
  }

  if (use === 'recruit') {
    if (curFavor < 30) throw new SimError('favor.insufficient', `Cần 30 điểm ân tình với ${hero.nameVi} (hiện có ${curFavor}).`);
    if (isRetained(state, hero.id)) {
      addFavor(state, hero.id, -30);
      const r = state.social.retainers.find((x) => Number(x.npcId) === hero.id);
      if (r) r.loyalty = Math.min(100, (r.loyalty ?? 70) + 20);
      state.player.stamina = Math.min(state.player.maxStamina ?? 120, (state.player.stamina ?? 0) + 25);
      return { message: `${hero.nameVi} cảm kích ân tình cũ: trung thành +20, hỗ trợ hồi +25 thể lực!`, daysAdvanced: 0 };
    }
    const discFee = Math.round(hero.recruitFee * 0.5);
    spendLinhThach(state, discFee, 'social.favor_recruit', `Chiêu mộ ${hero.nameVi} (giảm 50% nhờ ân tình)`);
    addFavor(state, hero.id, -30);
    state.social.retainers.push({
      npcId: hero.id,
      code: hero.code,
      nameVi: hero.nameVi,
      titleVi: hero.titleVi,
      skillCode: hero.skillCode,
      recruitedDay: state.clock.dayIndex ?? 0,
      loyalty: 85,
    });
    if (affinityOf(state, hero.id) < 50) setAffinity(state, hero.id, 50);
    return { message: `${hero.nameVi} vì ân tình cũ gia nhập môn tường chỉ với ${linhThach(discFee)} (trung thành 85)!`, daysAdvanced: 0 };
  }

  if (use === 'mediate' || use === 'vouch') {
    return redeemExtendedFavor(state, hero.id, use);
  }

  throw new SimError('favor.invalid_use', `Không rõ cách đòi ân tình '${use}'.`);
}


export function chatWith(state, npcId) {
  const hero = requireHero(npcId);
  if (!state.social.lastChatDay) state.social.lastChatDay = {};
  const today = state.clock.dayIndex ?? 0;
  if (state.social.lastChatDay[hero.id] === today) {
    throw new SimError('social.chat_cooldown', `Hôm nay ngươi đã đàm đạo cùng ${hero.nameVi}. Hãy quay lại ngày mai.`);
  }
  if ((state.player.stamina ?? 0) < 4) {
    throw new SimError('character.exhausted', 'Thể lực quá yếu để đàm đạo. Hãy nghỉ ngơi trước.');
  }
  spendStamina(state, 4);
  state.social.lastChatDay[hero.id] = today;
  const before = affinityOf(state, hero.id);
  const bonus = hero.cityId === state.player.currentCityId ? 4 : 0;
  const next = setAffinity(state, hero.id, before + 6 + bonus);
  addStress(state, -3);
  const where = bonus ? ' ngay tại thành này' : '';
  const dialogue = buildNpcChatDialogue(state, hero.id, {
    kind: 'hero',
    affinityBefore: before,
    affinityAfter: next,
    staminaCost: 4,
    isReplay: false,
  });
  saveNpcChatLog(state, dialogue);
  return { message: `Ngươi đàm đạo với ${hero.nameVi}${where}. Giao tình lên ${next}/100.`, daysAdvanced: 0, dialogue };
}

export function giftHero(state, npcId, quantity) {
  const hero = requireHero(npcId);
  const qty = normalizeQty(quantity);
  const fee = GIFT_FEE * qty;
  spendLinhThach(state, fee, 'social.gift', `Tặng lễ ${hero.nameVi}`);
  const next = setAffinity(state, hero.id, affinityOf(state, hero.id) + 15 * qty);
  return { message: `Lễ vật trị giá ${linhThach(fee)} đặt trước ${hero.nameVi}. Giao tình lên ${next}/100.`, daysAdvanced: 0 };
}

export function recruitHero(state, npcId) {
  const hero = requireHero(npcId);
  if (isRetained(state, hero.id)) throw new SimError('social.already_retained', `${hero.nameVi} đã đứng trong môn tường của ngươi.`);
  assertCanExert(state);
  const fee = effectiveRecruitFee(state, hero);
  spendLinhThach(state, fee, 'social.recruit', `Chiêu mộ ${hero.nameVi}`);
  state.social.retainers.push({
    npcId: hero.id,
    code: hero.code,
    nameVi: hero.nameVi,
    titleVi: hero.titleVi,
    skillCode: hero.skillCode,
    recruitedDay: state.clock.dayIndex ?? 0,
    loyalty: 70,
  });
  if (affinityOf(state, hero.id) < 50) setAffinity(state, hero.id, 50);
  addFame(state, 4);
  addFatigue(state, 4);
  chronicleNow(state, `recruit:${hero.id}:${state.clock.dayIndex}`, 'Chiêu mộ', `${hero.nameVi} · ${hero.titleVi} nhận lễ và bước vào môn tường.`);
  return { message: `${hero.nameVi} nhận ${linhThach(fee)} và đồng ý đi cùng. Chiến lực nền tăng nhờ năng lực môn đồ.`, daysAdvanced: 1 };
}

export function learnSkill(state, npcId) {
  const hero = requireHero(npcId);
  const affinity = affinityOf(state, hero.id);
  if (affinity < 40) {
    throw new SimError('social.affinity_low', `${hero.nameVi} còn dè chừng (${affinity}/100). Cần giao tình 40 mới truyền ${hero.skillNameVi}.`);
  }
  if (knowsSkill(state, hero.skillCode)) {
    throw new SimError('social.skill_known', `${hero.skillNameVi} đã nằm trong ngực ngươi.`);
  }
  assertCanExert(state);
  state.social.learnedSkills.push({
    code: hero.skillCode,
    nameVi: hero.skillNameVi,
    descVi: hero.skillDescVi,
    teacherId: hero.id,
    teacherNameVi: hero.nameVi,
    learnedDay: state.clock.dayIndex ?? 0,
  });
  autoEquipIfSlotFree(state, hero.skillCode);
  addAttributes(state, { com: 1 });
  addProgress(state, 12, 2);
  addFatigue(state, 4);
  return { message: `${hero.nameVi} truyền ${hero.skillNameVi}. ${hero.skillDescVi}`, daysAdvanced: 1 };
}

export function alignSect(state, factionId) {
  const key = String(factionId ?? '').trim();
  const faction = findFaction(Number(key)) ?? FACTIONS.find((item) => item.code === key) ?? null;
  if (!faction) throw new SimError('court.unknown_faction', 'Không có tông môn nào mang tên ấy.');
  if (state.court.sectId === faction.id) {
    throw new SimError('court.same_sect', `Ngươi đã thuộc ${faction.nameVi}.`);
  }
  const previous = findFaction(state.court.sectId);
  state.court.sectId = faction.id;
  state.court.officeRank = 0;
  chronicleNow(state, `align:${faction.id}:${state.clock.dayIndex}`, 'Quy tông', `Rời ${previous?.nameVi ?? 'chỗ cũ'}, ghi danh ngoại môn ${faction.nameVi}.`);
  return { message: `Ngươi quy ${faction.nameVi}. Phẩm trật về Tán Tu Ngoại Môn, công đức vẫn giữ.`, daysAdvanced: 0 };
}

export function serveSect(state) {
  assertCanExert(state);
  const office = officeOf(state);
  const pol = state.player.attributes?.pol ?? 50;
  let bestRetainerPol = 0;
  for (const r of state.social?.retainers || []) {
    const hero = findHero(r.npcId);
    if (hero?.stats?.pol > bestRetainerPol) bestRetainerPol = hero.stats.pol;
  }
  const meritGain = 12 + Math.floor(Math.max(0, pol - 50) / 5) + Math.floor(bestRetainerPol / 25);
  state.court.merit = Math.trunc((state.court.merit ?? 0) + meritGain);
  const sim = ensureWorldSimState(state);
  const fStats = sim.factionStats?.[state.court.sectId];
  if (fStats) {
    fStats.troops = Math.min(52000, (fStats.troops ?? 12000) + 120);
    fStats.morale = Math.min(100, (fStats.morale ?? 75) + 2);
  }
  const title = addFame(state, 6);
  addProgress(state, 10, 0);
  addFatigue(state, 6);
  return {
    message: `Hai ngày hầu ${office.titleVi}. Công đức +${meritGain}, danh tiếng +6, binh lực tông môn +120, nay là ${title.titleVi}.`,
    daysAdvanced: 2,
  };
}

export function promoteOffice(state, rankId) {
  const rank = Math.trunc(Number(rankId));
  const office = findOffice(rank);
  if (!office) throw new SimError('court.unknown_office', 'Không có phẩm trật ấy.');
  const current = state.court.officeRank ?? 0;
  if (rank <= current) throw new SimError('court.promote_denied', `Ngươi đã ở ${officeOf(state).titleVi}, không thụ phong lùi.`);
  if (rank !== current + 1) {
    const next = findOffice(current + 1);
    throw new SimError('court.promote_denied', `Phải lần lượt. Phẩm kế tiếp là ${next?.titleVi ?? 'không còn'}.`);
  }
  const minTier = office.minRealmTier ?? 0;
  const playerTier = state.cultivation?.realmTier ?? 0;
  if (playerTier < minTier) {
    const reqName = CULTIVATION_TIERS.find((t) => t.tier === minTier)?.nameVi ?? `bậc ${minTier}`;
    throw new SimError('court.promote_realm', `Thăng ${office.titleVi} cần cảnh giới ${reqName} (bậc ${minTier}).`);
  }
  if ((state.player.fame ?? 0) < office.fameRequired || (state.court.merit ?? 0) < office.meritRequired) {
    throw new SimError('court.promote_denied', `Cần ${office.fameRequired} danh và ${office.meritRequired} công. Hiện có ${state.player.fame} danh, ${state.court.merit} công.`);
  }
  state.court.officeRank = office.rank;
  addFame(state, 5);
  chronicleNow(state, `promote:${office.rank}:${state.clock.dayIndex}`, 'Thụ phong', `Tông môn phong ${office.titleVi}. Bổng tháng ${linhThach(office.monthlyStipend)}.`);
  return { message: `Tông môn phong ngươi làm ${office.titleVi}. Bổng ${linhThach(office.monthlyStipend)} sẽ về vào ngày mùng một.`, daysAdvanced: 0 };
}

