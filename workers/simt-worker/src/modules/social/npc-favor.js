/** NPC favors, bonds, hero interactions (chat, gifts, recruitment, skill teaching). */
import { SimError, ensureCultivationState, ensureGuildAndFavorState } from '../../core/state.js';
import { applyDailyGainCap } from '../../core/anti-spam.js';
import { findItem } from '../economy-data.js';
import { recordKarmaAction } from '../world-sim.js';
import { buildNpcChatDialogue, saveNpcChatLog } from '../npc-dialogue.js';
import { autoEquipIfSlotFree } from '../combat-skills.js';
import { propagateFavorRipple, redeemExtendedFavor } from '../social-dynamics.js';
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
  effectiveRecruitFee,
  isRetained,
  knowsSkill,
  linhThach,
  normalizeQty,
  requireHero,
  setAffinity,
  spendLinhThach,
  spendStamina,
} from '../character/shared.js';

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
  // Anti-spam: repeated gifts to the same hero on one day hit diminishing returns (full 15, half to 30, 20% to 45).
  const rawDelta = 15 * qty;
  const { applied, throttled } = applyDailyGainCap(state, 'npcAffinity', String(hero.id), rawDelta, { fullCap: 15, halfCap: 30, hardCap: 45 });
  const gain = Math.max(0, Math.floor(applied));
  const next = setAffinity(state, hero.id, Math.max(0, Math.min(100, affinityOf(state, hero.id) + gain)));
  const note = throttled ? ` (Hôm nay đã nhận nhiều lễ, giao tình chỉ +${gain}.)` : '';
  return { message: `Lễ vật trị giá ${linhThach(fee)} đặt trước ${hero.nameVi}. Giao tình lên ${next}/100.${note}`, daysAdvanced: 0 };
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
