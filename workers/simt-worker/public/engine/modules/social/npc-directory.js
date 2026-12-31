/** Shared small social helpers plus the NPC directory and relationship network screens. */
import { SimError, ensureWorldSimState } from '../../core/state.js';
import { findCity } from '../../core/world-data.js';
import { HERO_NPCS, findHero } from '../character-data.js';
import {
  affinityOf,
  detail,
  elementLabel,
  ensureCharacter,
  heroCommands,
  heroDetails,
  heroRarity,
  isRetained,
  knowsSkill,
  metric,
  row,
  screenDto,
  section,
} from '../character/shared.js';

export function bagQty(state, cityId, itemId) {
  const bag = state.bag?.[cityId] ?? {};
  return Math.max(0, Math.trunc(bag[itemId] ?? bag[String(itemId)] ?? 0));
}

export function addBag(state, cityId, itemId, delta) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const next = bagQty(state, cityId, itemId) + Math.trunc(delta);
  if (next < 0) throw new SimError('bag.insufficient', 'Túi tại thành này không đủ vật phẩm.');
  if (next === 0) {
    delete state.bag[cityId][itemId];
    delete state.bag[cityId][String(itemId)];
  } else {
    state.bag[cityId][itemId] = next;
  }
}

export function renderNpcDirectoryScreen(state) {
  ensureCharacter(state);
  const rows = HERO_NPCS.map((hero) => {
    const city = findCity(hero.cityId);
    return row([
      hero.nameVi,
      hero.aliasVi,
      city?.nameVi ?? '',
      elementLabel(hero.element),
      `${affinityOf(state, hero.id)}`,
    ], heroCommands(state, hero), {
      title: hero.nameVi,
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
    sections: [section('Anh hùng huyền huyễn', ['Danh', 'Biệt hiệu', 'Thành', 'Hành', 'Giao tình'], rows, 'PortraitGrid')],
  });
}

export function renderSocialNetworkScreen(state) {
  ensureCharacter(state);
  const retainerRows = state.social.retainers.map((retainer) => row([
    findHero(retainer.npcId)?.nameVi ?? retainer.nameVi ?? 'Môn đồ',
    retainer.titleVi ?? '',
    `Ngày ${retainer.recruitedDay ?? '—'}`,
    String(retainer.loyalty ?? 70),
  ], [], {
    title: findHero(retainer.npcId)?.nameVi ?? retainer.nameVi ?? 'Môn đồ',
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
