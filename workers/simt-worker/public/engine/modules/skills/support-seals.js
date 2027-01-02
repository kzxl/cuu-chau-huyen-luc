import { SimError } from '../../core/state.js';
import { hash32 } from './catalog.js';

const seal = (id, nameVi, category, shortVi, descVi, effect) => Object.freeze({ id, nameVi, category, shortVi, descVi, effect: Object.freeze(effect) });
export const SUPPORT_SEALS = Object.freeze([
  seal('multistrike', 'Liên Hoàn Ấn', 'attack', 'Liên Hoàn', 'Hai đòn, mỗi đòn 62% lực; tăng gấp đôi hiệu ứng trạng thái và hút sinh lực.', { hits: 2, multiplier: 0.62, statusMult: 2 }),
  seal('chain_aoe', 'Khuếch Trận Ấn', 'shape', 'Khuếch Trận', 'Đánh tối đa ba mục tiêu, mỗi mục tiêu nhận 75% lực.', { targets: 3, multiplier: 0.75 }),
  seal('concentrated', 'Tụ Lực Ấn', 'shape', 'Tụ Lực', 'Thu đòn diện rộng thành đòn đơn thể, tăng 45% lực.', { multiplier: 1.45 }),
  seal('convert_fire', 'Phần Viêm Ấn', 'element', 'Phần Viêm', 'Chuyển một nửa sát thương thành Hỏa, có 35% gây thiêu đốt.', { element: 'hỏa', convert: 0.5, chance: 0.35, ailment: 'burn' }),
  seal('convert_thunder', 'Dẫn Lôi Ấn', 'element', 'Dẫn Lôi', 'Chuyển một nửa sát thương thành Lôi, có 35% gây chấn động.', { element: 'lôi', convert: 0.5, chance: 0.35, ailment: 'shock' }),
  seal('convert_void', 'Hư Không Ấn', 'element', 'Hư Không', 'Chuyển một nửa sát thương thành Hư xuyên kháng, có 30% đánh dấu hư không.', { element: 'hư', convert: 0.5, chance: 0.3, ailment: 'void_mark', bypassResist: true }),
  seal('detonate_ailment', 'Dẫn Bạo Ấn', 'burst', 'Dẫn Bạo', 'Tiêu hao thiêu đốt hoặc độc tố để gây bùng nổ 180% lực.', { multiplier: 1.8, consumes: ['burn', 'poison'] }),
  seal('life_leech', 'Hấp Huyết Ấn', 'sustain', 'Hấp Huyết', 'Hồi 10% sát thương gây ra thành HP.', { ratio: 0.1 }),
  seal('fortify_shield', 'Hộ Thuẫn Ấn', 'defense', 'Hộ Thuẫn', 'Nhận khiên bằng 25% sát thương gây ra.', { ratio: 0.25 }),
  seal('counter_strike', 'Phản Chấn Ấn', 'counter', 'Phản Chấn', 'Tự động phản kích khi bị đánh.', { automatic: true }),
  seal('qi_surge', 'Đốt Khí Ấn', 'resource', 'Đốt Khí', 'Tăng 38% lực đơn thể, tiêu hao 8 chiến khí nếu có.', { multiplier: 1.38, qiCost: 8 }),
  seal('quick_cycle', 'Tức Thời Ấn', 'cycle', 'Tức Thời', 'Giảm một lượt hồi chiêu, tối thiểu một lượt.', { cooldownDelta: -1, minCooldown: 1 }),
]);

const BY_ID = new Map(SUPPORT_SEALS.map((x) => [x.id, x]));
export const findSupportSeal = (id) => BY_ID.get(id) ?? null;
export const maxSealSlotsForRank = (rank) => (Number(rank) >= 5 ? 3 : Number(rank) >= 3 ? 2 : 1);
export const getSkillSupportSeals = (state, code) => [...(state?.player?.skillSeals?.[code] || [])];
export const getAllSkillSupportSeals = (state) => Object.fromEntries(Object.entries(state?.player?.skillSeals || {}).map(([k, v]) => [k, [...v]]));

function hasLearnedSkill(state, skillCode) {
  const socialLearned = state?.social?.learnedSkills;
  if (Array.isArray(socialLearned) && socialLearned.length > 0) {
    return socialLearned.some((entry) => String(typeof entry === 'string' ? entry : (entry?.code ?? '')) === skillCode);
  }
  const player = state?.player;
  const owned = player?.skills ?? player?.learnedSkills ?? player?.ownedSkills;
  if (owned == null) return true;
  if (Array.isArray(owned)) {
    return owned.some((entry) => String(typeof entry === 'string' ? entry : (entry?.code ?? '')) === skillCode);
  }
  return Boolean(owned[skillCode]);
}

function getSkillRankForSeals(state, skillCode) {
  const masteryRank = state?.social?.skillMastery?.[skillCode]?.rank;
  if (masteryRank != null && Number.isFinite(Number(masteryRank))) {
    return Math.max(1, Math.trunc(Number(masteryRank)));
  }
  const player = state?.player;
  return Math.max(1, Math.trunc(Number(player?.realm?.rank ?? player?.realmRank ?? player?.rank ?? 1) || 1));
}

export function previewSupportSealCommand(state, commandId) {
  const m = /^skill:seal:(equip|unequip):([^:]+):([^:]+)$/.exec(String(commandId));
  if (!m) return 'Lệnh ấn bổ trợ không hợp lệ.';
  const [, action, skill, sealId] = m;
  const found = findSupportSeal(sealId);
  if (action === 'equip') return found ? `Khảm ${found.nameVi} vào tuyệt kỹ ${skill}.` : 'Không tìm thấy ấn bổ trợ.';
  return `Tháo ${found?.nameVi ?? sealId} khỏi tuyệt kỹ ${skill}.`;
}

export function executeSupportSealCommand(state, commandId) {
  const m = /^skill:seal:(equip|unequip):([^:]+):([^:]+)$/.exec(String(commandId));
  if (!m) throw new SimError('seal.command', 'Lệnh ấn bổ trợ không hợp lệ.');
  const [, action, skill, id] = m;
  const player = state?.player;
  if (!player) throw new SimError('seal.player', 'Không tìm thấy nhân vật.');
  const seals = player.skillSeals ?? (player.skillSeals = {});
  const list = Array.isArray(seals[skill]) ? seals[skill] : (seals[skill] = []);
  const found = findSupportSeal(id);

  if (action === 'unequip') {
    const i = list.indexOf(id);
    if (i < 0) return { message: `Không có ${found?.nameVi ?? id} để tháo.`, daysAdvanced: 0 };
    list.splice(i, 1);
    if (!list.length) delete seals[skill];
    return { message: `Đã tháo ${found?.nameVi ?? id}.`, daysAdvanced: 0 };
  }

  if (!found) throw new SimError('seal.invalid', 'Ấn bổ trợ không hợp lệ.');
  if (!hasLearnedSkill(state, skill)) throw new SimError('seal.skill', 'Chưa sở hữu kỹ năng này.');
  if (list.includes(id)) throw new SimError('seal.duplicate', 'Ấn này đã được gắn.');
  const rank = getSkillRankForSeals(state, skill);
  const maxSlots = maxSealSlotsForRank(rank);
  if (list.length >= maxSlots) throw new SimError('seal.full', `Ô ấn bổ trợ đã đầy (${list.length}/${maxSlots}).`);
  list.push(id);
  return { message: `Đã khảm ${found.nameVi} vào tuyệt kỹ (${list.length}/${maxSlots}).`, daysAdvanced: 0 };
}

function extractModIds(monsterMods) {
  if (!monsterMods) return { modIds: [], isAncient: false };
  if (Array.isArray(monsterMods)) {
    const modIds = monsterMods.map((m) => (typeof m === 'string' ? m : m?.id)).filter(Boolean);
    return { modIds, isAncient: modIds.includes('ancient') || modIds.length >= 4 };
  }
  if (Array.isArray(monsterMods.mods)) {
    const modIds = monsterMods.mods.map((m) => (typeof m === 'string' ? m : m?.id)).filter(Boolean);
    return { modIds, isAncient: monsterMods.rarity === 'ancient' || modIds.includes('ancient') || modIds.length >= 4 };
  }
  const modIds = Object.keys(monsterMods).filter((k) => monsterMods[k] === true);
  return { modIds, isAncient: monsterMods.rarity === 'ancient' || modIds.includes('ancient') || modIds.length >= 4 };
}

export function deriveOpponentSeals({ seed = '', monsterMods = null, isBoss = false, realmTier = 0, daoPath = '', isNpc = false } = {}) {
  const map = {
    frenzied_strikes: 'multistrike',
    volatile_flame: 'convert_fire',
    extra_fire: 'convert_fire',
    armored_carapace: 'fortify_shield',
    regenerating_blood: 'life_leech',
    extra_thunder: 'convert_thunder',
    extra_water: 'convert_thunder',
    armor_breaker: 'concentrated',
    phys_to_chaos: 'convert_void',
  };
  const { modIds, isAncient } = extractModIds(monsterMods);
  const out = [...new Set(modIds.map((x) => map[x]).filter(Boolean))];
  if ((modIds.includes('volatile_flame') || modIds.includes('extra_fire')) && (isBoss || isAncient || modIds.length >= 4) && !out.includes('detonate_ailment')) {
    out.push('detonate_ailment');
  }
  const tier = Number(realmTier) || 0;
  const cap = isAncient || tier >= 4 ? 3 : tier >= 2 ? 2 : 1;
  const targetMin = isBoss ? Math.max(2, cap) : cap;
  if ((isNpc || isBoss) && out.length < Math.min(3, targetMin)) {
    const themes = {
      sword: ['multistrike', 'concentrated'],
      alchemy: ['life_leech', 'detonate_ailment'],
      body: ['counter_strike', 'fortify_shield'],
      formation: ['chain_aoe', 'quick_cycle'],
      thunder: ['convert_thunder', 'multistrike'],
      demon: ['convert_void', 'detonate_ailment'],
      default: ['counter_strike', 'quick_cycle'],
    };
    const theme = themes[daoPath] || themes.default;
    const candidates = [...new Set([...theme, ...SUPPORT_SEALS.map((x) => x.id)])].filter((x) => !out.includes(x));
    const goal = Math.min(3, isBoss ? Math.max(2, cap) : cap);
    while (out.length < goal && candidates.length > 0) {
      const index = hash32(`${seed}:${daoPath}:${tier}:${out.length}`) % candidates.length;
      out.push(candidates.splice(index, 1)[0]);
    }
  }
  return [...new Set(out)].slice(0, 3);
}
