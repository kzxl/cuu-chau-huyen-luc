/** Package A: 3-Wave Tribulation, 3-Floor Push-Your-Luck Mystic Delve, Lifespan & Generational Inheritance. */
import { createRng } from '../core/rng.js';
import { addDays, formatDateShort, toDayIndex } from '../core/clock.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { clampFinite as clamp, logChronicle } from '../core/state-utils.js';
import {
  SimError,
  ensureAbodeAndEventsState,
  ensureCultivationState,
  ensureGuildAndFavorState,
  ensureInteractiveState,
  ensureWorldSimState,
  getEffectiveLifespan,
  syncSubStage
} from '../core/state.js';
import { CULTIVATION_TIERS, findCity, findMysticRealm } from '../core/world-data.js';
import { DAYS_PER_YEAR, DEFAULT_START_AGE, EXPLORE_COOLDOWN_DAYS, LIFESPAN_WARNING_RANK } from '../core/time-balance.js';
import { getSpiritRootTier } from './character-data.js';
import { constitutionExpMult, scaleFatigueGain, scaleHeartDemonGain, scalePillToxicity } from './constitutions.js';
import { computeSocketBonuses } from './talisman-socketing.js';
import { computeWorkshopArtifactBonuses } from './crafting-workshop.js';
import { computeKarmicTribulationDelta } from './social-dynamics.js';
import { getActiveAbodeWard } from './artifact-abode-wards.js';
import { computeHeavenlyBoardBonuses } from './heavenly-board.js';
import { inflictDaoWound } from './soul-puppets-wounds.js';
import { findItem } from './economy-data.js';
import { computeCombatBreakdown } from './character-power.js';
import { sacrificeAvatarForTribulation } from './tactics-avatar-queue.js';
import { triggerLifeEnd } from './reincarnation.js';
import { archiveBondsOnInheritance } from './companion/core.js';
import {
  applyLoseFatigueCut,
  applySupportSkillEffect,
  buildCombatClash,
  buildEnemyDefenseProfile,
  buildMatchupOptions,
  buildPlayerDefenseProfile,
  computeElementalMatchup,
  computeElementalThresholdCut,
  computeTacticalThresholdCut,
  recordSkillUse,
  resolveCombatMitigation,
  selectCombatSkill,
} from './combat-skills.js';
import { biomeOfCity, buildWildPack } from './bestiary-data.js';
import { recordBestiaryKill } from './wilderness.js';
import { evaluateBreakthrough } from './world-mystic.js';
import { pushSessionBeat } from './event-beats.js';
import { recordGearDeed } from './gear-memory.js';
import {
  computeFlameCombatBonus,
  computeRealmSuppressionBonus,
  ensureFlameTribState,
  evaluateTribulationSacrifice,
  resetRealmSuppression,
} from './flame-tribulation.js';

// Unified with world/shared.js (was 5 here vs 3 there): one constant in core/time-balance.js.
const EXPLORE_COOLDOWN = EXPLORE_COOLDOWN_DAYS;
const WARD_TALISMAN_ID = 28;
const EPIC_DELVE_DROPS = [24, 25, 26, 27, 9];
const RARE_DELVE_DROPS = [8, 14, 15, 16, 21, 22];
const BASE_DELVE_DROPS = [5, 10, 13, 17, 20];
const LONGEVITY_PILL_ID = 112;

/**
 * Delve flavor by `realm.kind`. Multipliers stay modest (0.9–1.25) so the
 * 3-floor risk curve keeps its shape; `hazardBias` is a flat add to floor
 * thresholds. Drop pools are item ids from economy-data.js.
 */
export const REALM_KIND_PROFILES = Object.freeze({
  immortal_peak: {
    titleVi: 'Tiên Sơn Linh Đỉnh', flavorVi: 'Mây ngũ sắc quấn quanh đỉnh núi, ngọc lộ nhỏ giọt từ vách đá.',
    hazardBias: -4, expMult: 1.1, qiMult: 1.2, cashMult: 0.9,
    outerVi: 'Leo qua bậc đá phủ tuyết nơi sườn núi tiên, vốc được ngọc lộ đọng trên lá linh thảo.',
    innerStanceVi: 'Vân Đài Thủ Vệ', innerWinVi: 'Phá vòng mây mê trận trên Vân Đài, linh hạc dẫn lối tới vườn tiên.', innerFailVi: 'Cuồng phong đỉnh núi quật ngã, trượt chân xuống sườn băng.',
    sanctumStanceVi: 'Tiên Đỉnh Thủ Hộ', sanctumWinVi: 'Thủ hộ linh cầm cúi đầu, Dao Trì hé lộ kho báu tiên gia!', sanctumFailVi: 'Tiên cầm thủ hộ giương cánh, gió cuốn ngươi khỏi đỉnh núi.',
    firstDrops: [5, 29, 105, 20], rareDrops: [22, 33, 110, 25], epicDrops: [102, 24, 78]
  },
  immortal_isle: {
    titleVi: 'Hải Ngoại Tiên Đảo', flavorVi: 'Đảo tiên chập chờn giữa biển khói, lầu quỳnh thấp thoáng sau sóng bạc.',
    hazardBias: -2, expMult: 1.05, qiMult: 1.1, cashMult: 1.15,
    outerVi: 'Thuyền nhỏ cập bến đảo tiên, nhặt được bảo vật trôi dạt theo triều sương.',
    innerStanceVi: 'Quỳnh Lâu Mê Trận', innerWinVi: 'Giải mê trận quỳnh lâu, tìm thấy đan phòng phương sĩ thượng cổ.', innerFailVi: 'Sương biển hóa ảo cảnh, lạc bước giữa những hành lang vô tận.',
    sanctumStanceVi: 'Tiên Đảo Thủ Hộ', sanctumWinVi: 'Hải thú giữ đảo thoái lui, lò đan tiên gia còn ấm hương dược!', sanctumFailVi: 'Sóng dữ nổi lên, đảo tiên chìm vào sương, đành rút khỏi bờ.',
    firstDrops: [5, 30, 11, 105], rareDrops: [22, 110, 111, 12], epicDrops: [101, 26, 68]
  },
  abyss: {
    titleVi: 'Huyền Uyên Vực Thẳm', flavorVi: 'Vực sâu không đáy, hàn khí và âm hồn trôi nổi trong bóng tối.',
    hazardBias: 8, expMult: 1.2, qiMult: 1.15, cashMult: 1.0,
    outerVi: 'Men theo vách vực tối đen, lượm được kỳ vật kẹt giữa khe đá lạnh buốt.',
    innerStanceVi: 'U Uyên Tà Triều', innerWinVi: 'Chém tan tà triều nơi đáy vực, mở ra hang băng phong ấn cổ vật.', innerFailVi: 'Âm phong cuốn xuống đáy vực, hàn khí thấm xương rút cạn linh lực.',
    sanctumStanceVi: 'Uyên Để Thủ Hộ', sanctumWinVi: 'Trấn áp cự thú đáy uyên, tàn hồn thượng cổ dâng lên bảo vật!', sanctumFailVi: 'Cự thú đáy uyên thức tỉnh, buộc phải bám dây leo thoát lên.',
    firstDrops: [13, 47, 30, 20], rareDrops: [15, 53, 100, 25], epicDrops: [98, 87, 9]
  },
  beast_domain: {
    titleVi: 'Vạn Yêu Lãnh Địa', flavorVi: 'Rừng sâu đầy chướng khí, yêu thú giăng lãnh thổ khắp nơi.',
    hazardBias: 4, expMult: 1.0, qiMult: 1.0, cashMult: 1.1,
    outerVi: 'Lần theo dấu chân yêu thú ven rừng, thu được chiến lợi phẩm từ bầy thú lạc đàn.',
    innerStanceVi: 'Yêu Sào Phá Vây', innerWinVi: 'Đánh tan bầy yêu giữ tổ, tìm thấy kho dự trữ của yêu vương.', innerFailVi: 'Bị bầy yêu bủa vây trong sương độc, vừa đánh vừa lui.',
    sanctumStanceVi: 'Yêu Vương Lãnh Địa', sanctumWinVi: 'Yêu vương gục ngã, vạn yêu tản mác nhường lại lãnh địa!', sanctumFailVi: 'Yêu vương gầm rung cả rừng, buộc phải tháo chạy khỏi lãnh địa.',
    firstDrops: [45, 46, 34, 56], rareDrops: [35, 104, 51, 90], epicDrops: [55, 96, 107]
  },
  ancient_ruin: {
    titleVi: 'Thượng Cổ Di Tích', flavorVi: 'Phế tích thượng cổ vẫn còn cấm chế và sát khí lởn vởn.',
    hazardBias: 6, expMult: 1.1, qiMult: 1.0, cashMult: 1.2,
    outerVi: 'Bới lớp đá vụn ở rìa phế tích, khai quật được cổ vật chôn vùi.',
    innerStanceVi: 'Cổ Tích Cấm Chế', innerWinVi: 'Phá tầng cấm chế thượng cổ, mở được thạch thất niêm phong.', innerFailVi: 'Cấm chế cổ tích bộc phát, đá sập chắn lối, phải xả linh lực thoát thân.',
    sanctumStanceVi: 'Di Tích Thủ Hộ', sanctumWinVi: 'Thạch tướng thủ hộ vỡ vụn, bảo khố thượng cổ hiện ra!', sanctumFailVi: 'Thạch tướng thủ hộ bất tử, cấm chế ép ngươi lùi ra ngoài.',
    firstDrops: [31, 13, 48, 49], rareDrops: [14, 21, 16, 35], epicDrops: [108, 93, 73]
  },
  ley_nexus: {
    titleVi: 'Long Mạch Tế Đàn', flavorVi: 'Long mạch hội tụ nơi tế đàn, thiên địa linh khí thuần hậu.',
    hazardBias: -6, expMult: 1.0, qiMult: 1.25, cashMult: 0.95,
    outerVi: 'Đi dọc thần đạo lên tế đàn, nhặt được lễ vật xưa còn vương linh khí.',
    innerStanceVi: 'Long Mạch Trận Nhãn', innerWinVi: 'Điều hòa trận nhãn long mạch, linh khí cuồn cuộn rót vào kinh mạch.', innerFailVi: 'Long mạch phản phệ, khí huyết đảo lộn phải ngồi điều tức.',
    sanctumStanceVi: 'Tế Đàn Thủ Hộ', sanctumWinVi: 'Linh long hộ mạch công nhận, tế đàn ban xuống thiên thư!', sanctumFailVi: 'Linh long hộ mạch phẫn nộ, long uy đẩy ngươi khỏi tế đàn.',
    firstDrops: [13, 17, 20, 10], rareDrops: [43, 91, 109, 41], epicDrops: [84, 44, 97]
  },
  grotto: {
    titleVi: 'Động Thiên Phúc Địa', flavorVi: 'Động thiên thanh u, hương dược và đạo vận lan tỏa khắp vách đá.',
    hazardBias: -4, expMult: 1.15, qiMult: 1.05, cashMult: 0.9,
    outerVi: 'Bước vào cửa động rêu phủ, hái được linh dược mọc ven suối ngầm.',
    innerStanceVi: 'Động Phủ Cấm Chế', innerWinVi: 'Giải cấm chế động phủ, tìm thấy tĩnh thất và đan lô của tiền bối.', innerFailVi: 'Sương độc đan lô rò rỉ, choáng váng lùi khỏi tĩnh thất.',
    sanctumStanceVi: 'Động Chủ Tàn Niệm', sanctumWinVi: 'Tàn niệm động chủ hài lòng, truyền lại đạo kinh và pháp bảo!', sanctumFailVi: 'Tàn niệm động chủ khảo nghiệm thất bại, bị đẩy khỏi động phủ.',
    firstDrops: [5, 10, 2, 25], rareDrops: [12, 22, 100, 8], epicDrops: [18, 89, 26]
  },
  dragon_palace: {
    titleVi: 'Hải Để Long Cung', flavorVi: 'Cung điện san hô dưới đáy biển, thủy triều ép nặng từng hơi thở.',
    hazardBias: 10, expMult: 1.1, qiMult: 1.1, cashMult: 1.25,
    outerVi: 'Lặn xuống rặng san hô ngoài cung, nhặt được châu báu rơi vãi theo dòng nước.',
    innerStanceVi: 'Long Cung Hà Binh', innerWinVi: 'Đánh lui tôm binh cua tướng, lẻn vào bảo khố tiền điện Long Cung.', innerFailVi: 'Thủy triều ngầm cuốn phăng, sặc nước rơi mất túi châu báu.',
    sanctumStanceVi: 'Long Tộc Thủ Hộ', sanctumWinVi: 'Long tướng thủ hộ khuất phục, long châu dạ minh rọi sáng điện ngọc!', sanctumFailVi: 'Long tướng quẫy đuôi dậy sóng, buộc phải ngoi lên mặt biển.',
    firstDrops: [30, 50, 4, 13], rareDrops: [15, 53, 21, 72], epicDrops: [68, 107, 9]
  },
  sword_sect: {
    titleVi: 'Kiếm Tông Cổ Địa', flavorVi: 'Nghìn thanh cổ kiếm cắm trên vách, kiếm ý vẫn ngân vang.',
    hazardBias: 5, expMult: 1.15, qiMult: 0.95, cashMult: 1.0,
    outerVi: 'Đi qua rừng kiếm gãy dưới chân núi, thu được kiếm phôi và quặng còn lành.',
    innerStanceVi: 'Kiếm Trủng Kiếm Ý', innerWinVi: 'Lĩnh ngộ kiếm ý trong kiếm trủng, vạn kiếm thu quang nhường lối.', innerFailVi: 'Kiếm khí tàn lưu xé rách đạo bào, máu loang trên đá.',
    sanctumStanceVi: 'Kiếm Linh Thủ Hộ', sanctumWinVi: 'Kiếm linh thủ hộ quy phục, thần kiếm rời vách đá về tay ngươi!', sanctumFailVi: 'Kiếm linh thủ hộ xuất vạn kiếm, ép ngươi rút khỏi kiếm các.',
    firstDrops: [31, 77, 13, 20], rareDrops: [16, 72, 74, 21], epicDrops: [64, 108, 73]
  },
  star_ruin: {
    titleVi: 'Tinh Vẫn Cổ Trận', flavorVi: 'Thiên thạch rực sáng và tàn trận tinh tú vận chuyển theo sao trời.',
    hazardBias: 6, expMult: 1.2, qiMult: 1.05, cashMult: 1.05,
    outerVi: 'Dạo quanh hố thiên thạch phát sáng, nhặt được tinh thiết còn ấm hơi sao.',
    innerStanceVi: 'Tinh Trận Vận Chuyển', innerWinVi: 'Suy diễn quỹ đạo tinh tú, giải được tàn trận giữ đài quan tinh.', innerFailVi: 'Tinh trận đột nhiên xoay chuyển, sao băng trút xuống như mưa.',
    sanctumStanceVi: 'Tinh Thần Thủ Hộ', sanctumWinVi: 'Tinh linh thủ hộ tan thành ánh sao, lộ ra bảo vật hồng hoang!', sanctumFailVi: 'Tinh linh thủ hộ gọi sao rơi, buộc phải rút khỏi tinh đài.',
    firstDrops: [13, 31, 48, 20], rareDrops: [95, 21, 43, 109], epicDrops: [108, 84, 97]
  }
});

/** Elemental aura by `realm.element`: small tactical modifier + bonus drop pool (economy-data.js ids). */
export const REALM_ELEMENT_PROFILES = Object.freeze({
  gold: { auraVi: 'Canh Kim Sát Khí', hazardVi: 'Kim khí sắc bén cứa rách hộ thể cương khí.', hazardBias: 4, expPct: 10, qiFlat: 0, cashPct: 0, insightBonus: 0, bonusChance: 30, bonusDrops: [49, 40, 54] },
  jade: { auraVi: 'Thanh Mộc Sinh Cơ', hazardVi: 'Dây leo linh mộc quấn chân, chướng khí làm chậm bước.', hazardBias: -3, expPct: 0, qiFlat: 6, cashPct: 0, insightBonus: 0, bonusChance: 35, bonusDrops: [29, 51, 33] },
  azure: { auraVi: 'Huyền Thủy Hàn Triều', hazardVi: 'Hàn triều đóng băng kinh mạch, linh lực vận chuyển trì trệ.', hazardBias: 2, expPct: 0, qiFlat: 10, cashPct: 0, insightBonus: 0, bonusChance: 30, bonusDrops: [15, 53, 30] },
  crimson: { auraVi: 'Xích Viêm Hỏa Mạch', hazardVi: 'Dung nham và hỏa độc thiêu đốt, mỗi bước đều bỏng rát.', hazardBias: 6, expPct: 0, qiFlat: 0, cashPct: 15, insightBonus: 0, bonusChance: 30, bonusDrops: [14, 52, 39] },
  violet: { auraVi: 'Tử U Huyền Khí', hazardVi: 'Sương tím u minh dẫn động tâm ma, thần thức chao đảo.', hazardBias: 3, expPct: 5, qiFlat: 0, cashPct: 0, insightBonus: 1, bonusChance: 25, bonusDrops: [25, 104, 110] }
});

const DEFAULT_KIND_PROFILE = Object.freeze({
  titleVi: 'Bí Cảnh Vô Danh', flavorVi: 'Linh khí hỗn loạn, không rõ lai lịch.',
  hazardBias: 0, expMult: 1, qiMult: 1, cashMult: 1,
  outerVi: 'Khói linh khí tan ra nơi Ngoại Vi, phát hiện bảo túi tán tu để lại.',
  innerStanceVi: 'Nội Điện Phá Trận', innerWinVi: 'Phá giải trận cổ Nội Điện, linh quang rực rỡ hiện ra.', innerFailVi: 'Vấp phải sát trận ẩn dưới gạch đá, buộc phải xả linh lực thoát thân.',
  sanctumStanceVi: 'Cấm Địa Thủ Hộ', sanctumWinVi: 'Phá giải Cấm Địa Cổ Tích, trảm thủ hộ thú!', sanctumFailVi: 'Bị thủ hộ thú Cấm Địa đẩy lùi.',
  firstDrops: BASE_DELVE_DROPS, rareDrops: RARE_DELVE_DROPS, epicDrops: EPIC_DELVE_DROPS
});
const DEFAULT_ELEMENT_PROFILE = Object.freeze({ auraVi: 'Hỗn Nguyên Linh Khí', hazardVi: 'Linh khí hỗn tạp, khó đoán trước.', hazardBias: 0, expPct: 0, qiFlat: 0, cashPct: 0, insightBonus: 0, bonusChance: 0, bonusDrops: [] });

/** Tier-5 realms ("Thái Cổ Cấm Cảnh"): harder floors, richer rewards, legendary-grade sanctum pool. */
export const APEX_REALM_TIER = 5;
const APEX_PROFILE = Object.freeze({ labelVi: 'Thái Cổ Cấm Cảnh', hazardMult: 1.25, hazardBias: 12, rewardMult: 1.5, bonusChance: 25, fame: 20, epicDrops: [27, 99, 114, 106] });

/**
 * Combine kind + element (+ apex for minRealmTier >= 5) into one delve profile.
 * Unknown kind/element fall back to the legacy flat pools with neutral modifiers.
 */
export function getRealmDelveProfile(realm) {
  const kindKey = String(realm?.kind ?? '');
  const elementKey = String(realm?.element ?? '');
  const kindKnown = Object.hasOwn(REALM_KIND_PROFILES, kindKey);
  const elementKnown = Object.hasOwn(REALM_ELEMENT_PROFILES, elementKey);
  const k = kindKnown ? REALM_KIND_PROFILES[kindKey] : DEFAULT_KIND_PROFILE;
  const el = elementKnown ? REALM_ELEMENT_PROFILES[elementKey] : DEFAULT_ELEMENT_PROFILE;
  const apex = Number(realm?.minRealmTier ?? 0) >= APEX_REALM_TIER;
  const reward = apex ? APEX_PROFILE.rewardMult : 1;
  const round2 = (v) => Math.round(v * 100) / 100;
  return {
    kind: kindKnown ? kindKey : 'unknown',
    element: elementKnown ? elementKey : 'unknown',
    kindKnown,
    elementKnown,
    apex,
    titleVi: apex ? `${APEX_PROFILE.labelVi} · ${k.titleVi}` : k.titleVi,
    flavorVi: k.flavorVi,
    auraVi: el.auraVi,
    hazardVi: el.hazardVi,
    expMult: round2(k.expMult * (1 + el.expPct / 100) * reward),
    qiMult: round2(k.qiMult * reward),
    cashMult: round2(k.cashMult * (1 + el.cashPct / 100) * reward),
    qiFlat: el.qiFlat,
    insightBonus: el.insightBonus,
    hazardMult: apex ? APEX_PROFILE.hazardMult : 1,
    hazardBias: k.hazardBias + el.hazardBias + (apex ? APEX_PROFILE.hazardBias : 0),
    bonusChance: Math.min(100, el.bonusChance + (apex ? APEX_PROFILE.bonusChance : 0)),
    fameBonus: apex ? APEX_PROFILE.fame : 0,
    steps: {
      outerVi: k.outerVi,
      innerStanceVi: k.innerStanceVi,
      innerWinVi: k.innerWinVi,
      innerFailVi: k.innerFailVi,
      sanctumStanceVi: k.sanctumStanceVi,
      sanctumWinVi: k.sanctumWinVi,
      sanctumFailVi: k.sanctumFailVi
    },
    firstDrops: [...k.firstDrops],
    rareDrops: [...k.rareDrops],
    epicDrops: apex ? [...k.epicDrops, ...APEX_PROFILE.epicDrops] : [...k.epicDrops],
    bonusDrops: [...el.bonusDrops]
  };
}

/** Threshold for a delve floor under a profile (floor 2 base: 24/40, floor 3: 30/62). */
export function delveFloorThreshold(dangerLevel, floor, profile) {
  const base = floor >= 3 ? dangerLevel * 30 + 62 : dangerLevel * 24 + 40;
  return Math.max(1, Math.round(base * (profile?.hazardMult ?? 1)) + (profile?.hazardBias ?? 0));
}

function sessionDelveProfile(session) {
  const realm = findMysticRealm(session.realmCode);
  return getRealmDelveProfile(realm ?? { kind: session.realmKind, element: session.realmElement, minRealmTier: session.realmMinTier ?? 0 });
}

function pickFrom(state, pool) {
  return pool[roll(state, 0, pool.length - 1)];
}

/** Elemental bonus drop roll; returns an item id or null. */
function rollElementBonus(state, profile) {
  if (!profile.bonusDrops.length || profile.bonusChance <= 0) return null;
  return roll(state, 1, 100) <= profile.bonusChance ? pickFrom(state, profile.bonusDrops) : null;
}

function qtyAt(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  const qty = bag[itemId] ?? bag[String(itemId)] ?? 0;
  return qty > 0 ? qty : 0;
}

function addBagItem(state, cityId, itemId, delta) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const next = qtyAt(state, cityId, itemId) + delta;
  if (next < 0) throw new SimError('bag.insufficient', 'Hành trang không đủ vật phẩm.');
  if (next === 0) {
    delete state.bag[cityId][itemId];
    delete state.bag[cityId][String(itemId)];
  } else {
    state.bag[cityId][itemId] = next;
  }
}

function roll(state, min, max) {
  const rng = createRng((state.rngState ?? 1) >>> 0 || 1);
  const val = rng.nextInt(min, max);
  state.rngState = rng.getSeed();
  return val;
}



function tierDef(tierIdx) {
  return CULTIVATION_TIERS.find((t) => t.tier === tierIdx) ?? CULTIVATION_TIERS[0];
}

function advanceClockLocal(state, days) {
  const span = Math.max(0, Math.trunc(days));
  if (span <= 0) return 0;
  const next = addDays(state.clock, span);
  state.clock.year = next.year;
  state.clock.month = next.month;
  state.clock.day = next.day;
  state.clock.dayIndex = toDayIndex(next);
  state.clock.turn = (state.clock.turn || 1) + span;
  return span;
}

function assertNoBlockingSession(state, allowedKind = null) {
  ensureInteractiveState(state);
  if (state.activeSession && (!allowedKind || state.activeSession.kind !== allowedKind)) {
    throw new SimError('session.active', `Đang có sự kiện '${state.activeSession.titleVi}' chưa hoàn tất. Hãy xử lý xong trước.`);
  }
}

const SACRIFICE_PILL_TIER = { common: 1, uncommon: 2, rare: 3, epic: 4, legendary: 5 };

/** S4 sacrifice target: first pill held in the current bag, else first equipped refined artifact. Read-only. */
function findSacrificeCandidate(state) {
  const cityId = state.player?.currentCityId ?? 1;
  for (const key of Object.keys(state.bag?.[cityId] ?? {})) {
    const item = findItem(Number(key));
    if (item?.category === 'pill' && qtyAt(state, cityId, item.id) > 0) {
      return { kind: 'pill', itemId: item.id, nameVi: item.nameVi, pillTier: SACRIFICE_PILL_TIER[item.rarity] ?? 1 };
    }
  }
  const equipment = state.player?.equipment ?? {};
  for (const [slotKey, rawGrade] of Object.entries(state.player?.artifacts?.grades ?? {})) {
    const artifactGrade = Math.trunc(Number(rawGrade) || 0);
    if (artifactGrade > 0 && equipment[slotKey] != null) {
      return { kind: 'artifact', slotKey, artifactGrade, nameVi: findItem(equipment[slotKey])?.nameVi ?? slotKey };
    }
  }
  return null;
}

function sacrificeChoice(state, session) {
  if (session.sacrificeUsed) return null;
  const cand = findSacrificeCandidate(state);
  if (!cand) return null;
  const desc = cand.kind === 'pill'
    ? `Hiến 1 ${cand.nameVi}: +${cand.pillTier * 5} Đạo tâm.`
    : `Hiến ${cand.nameVi} (phẩm ${cand.artifactGrade}): +${cand.artifactGrade * 8} Đạo tâm, có thể mất phẩm giai tế luyện.`;
  return { commandId: 'tribulation:act:sacrifice', label: 'Tế Kiếp', desc, tone: 'Danger', screenId: 'self.cultivation' };
}

/** flame-tribulation reads `state.player.bag`; live saves keep bags at `state.bag`. Alias only for the call. */
function withPlayerBagAlias(state, fn) {
  const player = state.player;
  const had = Object.hasOwn(player, 'bag');
  const prev = player.bag;
  if (!state.bag) state.bag = {};
  player.bag = state.bag;
  try {
    return fn();
  } finally {
    if (had) player.bag = prev;
    else delete player.bag;
  }
}

function applyTribulationSacrifice(state, session) {
  if (session.step < 2) throw new SimError('tribulation.choice', 'Chỉ có thể tế kiếp ở Đợt 2 hoặc Đợt 3.');
  if (session.sacrificeUsed) throw new SimError('tribulation.sacrifice_used', 'Mỗi lần độ kiếp chỉ được tế kiếp một lần.');
  const cand = findSacrificeCandidate(state);
  if (!cand) throw new SimError('tribulation.no_sacrifice', 'Không có đan dược hay pháp bảo đã tế luyện để tế kiếp.');
  const res = cand.kind === 'pill'
    ? withPlayerBagAlias(state, () => evaluateTribulationSacrifice(state, { itemId: cand.itemId, pillTier: cand.pillTier }))
    : evaluateTribulationSacrifice(state, { artifactGrade: cand.artifactGrade });
  if (!res?.ok) throw new SimError('tribulation.no_sacrifice', res?.message || 'Tế kiếp không thành.');
  let fateVi = '';
  if (cand.kind === 'artifact' && res.consumed) {
    state.player.artifacts.grades[cand.slotKey] = 0;
    fateVi = ` ${cand.nameVi} mất hết phẩm giai tế luyện.`;
    recordGearDeed(state, cand.slotKey, { kind: 'tribulation', summary: 'Pháp bảo nứt vỡ khi tế kiếp' });
  } else if (cand.kind === 'artifact' && res.temperedMark) {
    ensureFlameTribState(state).thunderTemperedSlots[cand.slotKey] = true;
    fateVi = ` ${cand.nameVi} được thiên lôi tôi luyện.`;
    recordGearDeed(state, cand.slotKey, { kind: 'tribulation', summary: 'Pháp bảo chịu kiếp, được thiên lôi tôi luyện', fameDelta: 8 });
  }
  session.sacrificeUsed = true;
  session.accumulatedScore += res.scoreGain;
  pushSessionBeat(session, { step: session.step, phaseVi: `Đợt ${session.step} · Tế Kiếp`, actorVi: 'Ngươi', tone: 'epic', textVi: `Hiến ${cand.nameVi} cho thiên kiếp. ${res.message}${fateVi}`, deltaVi: `+${res.scoreGain} Đạo tâm` });
  return `Tế ${cand.nameVi}: +${res.scoreGain} Đạo tâm.${fateVi}`;
}

function tribulationChoices(state, session) {
  const cityId = state.player?.currentCityId ?? 1;
  const c = ensureCultivationState(state);
  const hasWard = qtyAt(state, cityId, WARD_TALISMAN_ID) > 0;
  const hasProtector = (c.hiredProtectorBonus || 0) > 0 || (state.social?.retainers?.length ?? 0) > 0;
  if (session.step === 1) {
    const list = [
      { commandId: 'tribulation:act:steady_mind', label: 'Thủ Tâm Trừ Ma', desc: 'An định thần thức: +0 lực, -8 Tâm Ma, không tổn hao.', tone: 'Secondary', screenId: 'self.cultivation' },
      { commandId: 'tribulation:act:burn_root', label: 'Đốt Căn Cơ Kháng Ma', desc: '+14 Đạo tâm · -6 Căn cơ · -5 năm thọ nguyên.', tone: 'Danger', screenId: 'self.cultivation' },
    ];
    if (hasWard) {
      const bonus = c.daoPath === 'talisman' ? 26 : 18;
      list.unshift({ commandId: 'tribulation:act:ward_talisman', label: 'Kích Hộ Mạch Phù', desc: `Dùng 1 Hộ Mạch Phù: +${bonus} Đạo tâm, giảm 50% phản phệ.`, tone: 'Primary', screenId: 'self.cultivation' });
    }
    if (hasProtector) {
      list.unshift({ commandId: 'tribulation:act:call_protector', label: 'Hộ Pháp Che Chở', desc: `${c.hiredProtectorBonus > 0 ? c.hiredProtectorLabel || 'Hộ pháp' : 'Môn đồ hợp lực'}: +20 Đạo tâm.`, tone: 'Primary', screenId: 'self.cultivation' });
    }
    if (state.player?.avatar) list.push({ commandId: 'tribulation:act:sacrifice_avatar', label: 'Thế Kiếp', desc: 'Hiến Thân Ngoại Hóa Thân: cộng điểm độ kiếp và miễn phản phệ.', tone: 'Danger', screenId: 'self.cultivation' });
    return list;
  }
  if (session.step === 2) {
    const list = [
      { commandId: 'tribulation:act:channel_qi', label: 'Dẫn Khí Hóa Hỏa', desc: `Dùng 20 linh khí: +${c.daoPath === 'formation' ? 20 : 14} Đạo tâm.`, tone: 'Primary', screenId: 'self.cultivation' },
      { commandId: 'tribulation:act:martial_break', label: 'Phá Hỏa Nghênh Kiếp', desc: `+${(c.daoPath === 'sword' || c.daoPath === 'body') ? 18 : 12} Đạo tâm · +8 mệt.`, tone: 'Secondary', screenId: 'self.cultivation' },
      { commandId: 'tribulation:act:alchemy_shield', label: 'Đan Khí Hộ Thể', desc: `+${c.daoPath === 'alchemy' ? 18 : 10} Đạo tâm · -5 Đan độc.`, tone: 'Secondary', screenId: 'self.cultivation' },
      { commandId: 'tribulation:act:endure', label: 'Ngưng Thần Cố Thủ', desc: '+6 Đạo tâm · +12 mệt · giảm 25% phản phệ.', tone: 'Secondary', screenId: 'self.cultivation' },
    ];
    const sacrifice = sacrificeChoice(state, session);
    if (sacrifice) list.push(sacrifice);
    if (state.player?.avatar) list.push({ commandId: 'tribulation:act:sacrifice_avatar', label: 'Thế Kiếp', desc: 'Hiến Thân Ngoại Hóa Thân: cộng điểm độ kiếp và miễn phản phệ.', tone: 'Danger', screenId: 'self.cultivation' });
    return list;
  }
  const list = [
    { commandId: 'tribulation:act:deflect_array', label: 'Dựng Trận Dẫn Lôi', desc: `+${(c.daoPath === 'formation' || c.daoPath === 'talisman') ? 18 : 12} Đạo tâm.`, tone: 'Primary', screenId: 'self.cultivation' },
    { commandId: 'tribulation:act:all_out', label: 'Toàn Lực Ngạnh Kháng', desc: '+18 Đạo tâm · -8 năm thọ nguyên · +10 mệt.', tone: 'Danger', screenId: 'self.cultivation' },
    { commandId: 'tribulation:act:brace', label: 'Thu Liễm Hộ Mệnh', desc: '+8 Đạo tâm · giảm 50% phản phệ nếu bại.', tone: 'Secondary', screenId: 'self.cultivation' },
  ];
  const sacrifice = sacrificeChoice(state, session);
  if (sacrifice) list.push(sacrifice);
  if (state.player?.avatar) list.push({ commandId: 'tribulation:act:sacrifice_avatar', label: 'Thế Kiếp', desc: 'Hiến Thân Ngoại Hóa Thân: cộng điểm độ kiếp và miễn phản phệ.', tone: 'Danger', screenId: 'self.cultivation' });
  return list;
}

function refreshTribulationView(state, session) {
  const waveNames = ['', 'Đợt 1: Tâm Ma Kiếp', 'Đợt 2: Địa Hỏa Kiếp', 'Đợt 3: Cửu Tiêu Thần Lôi'];
  session.subtitleVi = `${waveNames[session.step] || 'Kết toán'} · Độ kiếp ${session.nextNameVi}`;
  session.metrics = [
    { label: 'Đạo Tâm', value: `${session.accumulatedScore}/${session.target}`, tone: session.accumulatedScore >= session.target ? 'Positive' : 'Neutral' },
    { label: 'Phản Phệ', value: `${Math.round(session.backlashMult * 100)}%`, tone: session.backlashMult <= 0.5 ? 'Positive' : 'Warning' },
    { label: 'Chế Độ', value: session.modeLabelVi, tone: 'Neutral' },
  ];
  session.choices = tribulationChoices(state, session);
}

export function startTribulation(state, modeRaw = 'steady') {
  assertNoBlockingSession(state);
  const mode = ['steady', 'pill', 'dao', 'force'].includes(modeRaw) ? modeRaw : 'steady';
  const c = ensureCultivationState(state);
  const f = evaluateBreakthrough(state);
  if (f.currentTier >= 5) throw new SimError('mystic.breakthrough', 'Hóa Thần đã là đỉnh cảnh hiện tại.');
  if (!f.ready) {
    throw new SimError('mystic.breakthrough', `Tu Vi còn thiếu. Cần ${tierDef(f.currentTier).expMax}, đang có ${c.cultivationExp}.`);
  }
  const cityId = state.player?.currentCityId ?? 1;
  let initialScore = f.totalScore;
  const log = [];
  const modeLabels = { steady: 'Ổn Đạo', pill: 'Phục Đan', dao: 'Ngộ Đạo', force: 'Cưỡng Hành' };

  if (mode === 'pill') {
    const pillId = qtyAt(state, cityId, f.recommendedPillId) > 0
      ? f.recommendedPillId
      : (qtyAt(state, cityId, 24) > 0 ? 24 : 0);
    if (!pillId) {
      throw new SimError('mystic.pill_missing', `Cần ${f.recommendedPillNameVi} hoặc Phá Cảnh Đan để Phục Đan Độ Kiếp.`);
    }
    const pillItem = findItem(pillId);
    addBagItem(state, cityId, pillId, -1);
    initialScore += 20;
    c.foundation = clamp((c.foundation ?? 80) + 8, 0, 100);
    const toxGain = scalePillToxicity(state, c.daoPath === 'alchemy' ? 3 : 6);
    c.pillToxicity = clamp((c.pillToxicity ?? 0) + toxGain, 0, 100);
    log.push(`Phục ${pillItem?.nameVi ?? 'đan dược'}: +20 Đạo tâm nền, +8 Căn cơ, +${toxGain} Đan độc.`);
  } else if (mode === 'dao') {
    if ((c.foundation ?? 80) < 80 || (c.heartDemon ?? 0) > 25 || (c.daoInsights ?? 0) < 2) {
      throw new SimError('mystic.dao_requirements', `Ngộ Đạo Hợp Thiên cần Căn cơ ≥ 80 (${c.foundation}), Tâm ma ≤ 25 (${c.heartDemon}), Ngộ đạo ≥ 2 (${c.daoInsights}).`);
    }
    c.daoInsights -= 2;
    initialScore += 14;
    log.push('Ngộ Đạo Hợp Thiên: +14 Đạo tâm nền (đạt chuẩn chắc chắn ngưng Thiên Đạo Phẩm).');
  } else if (mode === 'force') {
    c.lifespanPenalty = (c.lifespanPenalty || 0) + 8;
    initialScore += 10;
    log.push('Cưỡng Hành Độ Kiếp: tổn hao 8 năm thọ nguyên đổi +10 Đạo tâm nền (Cảnh báo: thất bại khi trọng thương chồng chất hoặc tâm ma ≥90 sẽ thân tử đạo tiêu!).');
  } else {
    log.push('Khởi động Thiên Kiếp Ổn Đạo. Vượt qua 3 đợt kiếp để phá cảnh.');
  }

  // Reserve protector bonus cleanly so Wave 1 can deploy it or consume automatically
  const protectorBonus = Math.max(0, Math.trunc(c.hiredProtectorBonus || 0));
  const socketDaoHeart = computeSocketBonuses(state).daoHeartBonus;
  if (socketDaoHeart > 0) {
    initialScore += socketDaoHeart;
    log.push(`Phù văn hộ đạo gia trì +${socketDaoHeart} Đạo tâm nền.`);
  }
  const karmic = computeKarmicTribulationDelta(state);
  if (karmic.swornBonus > 0) {
    initialScore += karmic.swornBonus;
    log.push(`Đạo Minh cộng hưởng hộ đạo: +${karmic.swornBonus} Đạo tâm.`);
  }
  if (karmic.bloodFeudPenalty > 0) {
    initialScore -= karmic.bloodFeudPenalty;
    log.push(`Huyết thù chưa hóa giải sinh Tâm Ma nhiễu kiếp: -${karmic.bloodFeudPenalty} Đạo tâm.`);
  }
  const abodeWard = getActiveAbodeWard(state);
  if (abodeWard.daoHeartBonus > 0) {
    initialScore += abodeWard.daoHeartBonus;
    log.push(`${abodeWard.nameVi} trợ lực +${abodeWard.daoHeartBonus} Đạo tâm.`);
  }
  const boardDaoHeart = computeHeavenlyBoardBonuses(state).daoHeartBonus;
  if (boardDaoHeart > 0) {
    initialScore += boardDaoHeart;
    log.push(`Thiên Cơ Bàn gia trì +${boardDaoHeart} Đạo tâm.`);
  }
  // Realm suppression (Áp Cảnh): long stays at the realm cap deepen the foundation. Read-only when never tracked.
  const suppressionBonus = state.player?.flameTrib ? computeRealmSuppressionBonus(state).scoreBonus : 0;
  if (suppressionBonus > 0) {
    initialScore += suppressionBonus;
    log.push(`Áp cảnh lâu ngày, căn cơ dày dặn: +${suppressionBonus} Đạo tâm.`);
  }
  const session = {
    kind: 'tribulation',
    titleVi: `Thiên Kiếp · ${f.nextNameVi}`,
    subtitleVi: '',
    step: 1,
    totalSteps: 3,
    mode,
    modeLabelVi: modeLabels[mode],
    nextTier: f.nextTier,
    nextNameVi: f.nextNameVi,
    target: f.target + 16,
    accumulatedScore: initialScore,
    backlashMult: c.daoPath === 'formation' ? 0.65 : 1.0,
    protectorBonus,
    protectorDeployed: false,
    narrativeVi: 'Mây kiếp đen đặc tụ trên đỉnh đầu. Tâm Ma bắt đầu gặm nhấm thức hải — hãy chọn đối sách cho đợt thứ nhất!',
    log: [],
    beats: [],
    metrics: [],
    choices: []
  };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: 'Khởi Kiếp',
    actorVi: 'Thiên Đạo',
    tone: 'warn',
    textVi: log.join(' ') || 'Mây kiếp kéo về cuồn cuộn trên đỉnh đầu!',
    deltaVi: `Đạo tâm ${initialScore}/${session.target}`
  });
  refreshTribulationView(state, session);
  state.activeSession = session;
  return {
    message: `Thiên kiếp ${f.nextNameVi} giáng xuống! Chọn đối sách Đợt 1: Tâm Ma Kiếp.`,
    daysAdvanced: 0
  };
}

export function actTribulation(state, choiceKey) {
  ensureInteractiveState(state);
  const session = state.activeSession;
  if (!session || session.kind !== 'tribulation') {
    throw new SimError('tribulation.none', 'Hiện không có thiên kiếp nào đang diễn ra.');
  }
  const c = ensureCultivationState(state);
  const cityId = state.player?.currentCityId ?? 1;
  let key = String(choiceKey || '').trim();

  if (key === 'sacrifice_avatar') {
    if (!state.player?.avatar) throw new SimError('tribulation.no_avatar', 'Chưa có Thân Ngoại Hóa Thân để thế kiếp.');
    const sacrifice = sacrificeAvatarForTribulation(state);
    session.accumulatedScore += sacrifice.scoreBonus;
    if (sacrifice.negateBacklash) session.backlashMult = 0;
    pushSessionBeat(session, { step: session.step, phaseVi: `Đợt ${session.step} · Thế Kiếp`, actorVi: 'Thân Ngoại Hóa Thân', tone: 'danger', textVi: sacrifice.noteVi, deltaVi: `+${sacrifice.scoreBonus} Đạo tâm · miễn phản phệ` });
    if (session.step < 3) {
      session.step += 1;
      session.narrativeVi = session.step === 3 ? 'Đợt cuối cùng! Cửu Tiêu Thần Lôi giáng thẳng xuống đỉnh đầu — quyết định thành bại trong gang tấc!' : 'Tâm Ma vừa tan, Địa Hỏa từ lòng đất bùng lên thiêu đốt kinh mạch! Chọn đối sách Đợt 2!';
      refreshTribulationView(state, session);
      return { message: `${sacrifice.noteVi} Tiến sang Đợt ${session.step}.`, daysAdvanced: 0 };
    }
    key = 'sacrifice_avatar';
  }

  if (key === 'sacrifice') {
    const note = applyTribulationSacrifice(state, session);
    if (session.step === 2) {
      session.step = 3;
      session.narrativeVi = 'Đợt cuối cùng! Cửu Tiêu Thần Lôi giáng thẳng xuống đỉnh đầu — quyết định thành bại trong gang tấc!';
      refreshTribulationView(state, session);
      return { message: `${note} Tiến sang Đợt 3: Cửu Tiêu Thần Lôi!`, daysAdvanced: 0 };
    }
  }

  if (session.step === 1) {
    if (key === 'ward_talisman') {
      if (qtyAt(state, cityId, WARD_TALISMAN_ID) < 1) throw new SimError('bag.insufficient', 'Không có Hộ Mạch Phù.');
      addBagItem(state, cityId, WARD_TALISMAN_ID, -1);
      const gain = c.daoPath === 'talisman' ? 26 : 18;
      session.accumulatedScore += gain;
      session.backlashMult *= 0.5;
      pushSessionBeat(session, { step: 1, phaseVi: 'Đợt 1 · Tâm Ma', actorVi: 'Ngươi', tone: 'positive', textVi: 'Kích Hộ Mạch Phù kết thành màn vàng chắn sạch tâm ma xâm nhập.', deltaVi: `+${gain} Đạo tâm · -50% phản phệ` });
    } else if (key === 'call_protector') {
      let who = 'Môn đồ hợp trận';
      if ((c.hiredProtectorBonus || 0) > 0) {
        who = c.hiredProtectorLabel || 'Hộ pháp';
        c.hiredProtectorBonus = 0;
        c.hiredProtectorLabel = '';
      } else if ((state.social?.retainers?.length ?? 0) === 0) {
        throw new SimError('tribulation.no_protector', 'Chưa thuê hộ pháp và chưa có môn đồ.');
      }
      session.accumulatedScore += 20;
      session.protectorDeployed = true;
      pushSessionBeat(session, { step: 1, phaseVi: 'Đợt 1 · Tâm Ma', actorVi: who, tone: 'positive', textVi: `${who} đồng loạt kết ấn che chở, đẩy lùi huyễn ảnh tâm ma.`, deltaVi: '+20 Đạo tâm' });
    } else if (key === 'burn_root') {
      session.accumulatedScore += 14;
      c.foundation = clamp((c.foundation ?? 80) - 6, 20, 100);
      c.lifespanPenalty = (c.lifespanPenalty || 0) + 5;
      pushSessionBeat(session, { step: 1, phaseVi: 'Đợt 1 · Tâm Ma', actorVi: 'Ngươi', tone: 'danger', textVi: 'Nghiến răng đốt một phần căn cơ, lấy ý chí sắt đá thiêu rụi tâm ma.', deltaVi: '+14 Đạo tâm · -5 năm thọ' });
    } else if (key === 'steady_mind') {
      c.heartDemon = clamp((c.heartDemon ?? 0) - 8, 0, 100);
      pushSessionBeat(session, { step: 1, phaseVi: 'Đợt 1 · Tâm Ma', actorVi: 'Ngươi', tone: 'info', textVi: 'Thủ tâm như gương cổ, mặc huyễn ảnh tan biến vô thanh.', deltaVi: '-8 Tâm ma' });
    } else {
      throw new SimError('tribulation.choice', `Lựa chọn Đợt 1 không hợp lệ: ${key}`);
    }
    session.step = 2;
    session.narrativeVi = 'Tâm Ma vừa tan, Địa Hỏa từ lòng đất bùng lên thiêu đốt kinh mạch! Chọn đối sách Đợt 2!';
    refreshTribulationView(state, session);
    return { message: 'Đã vượt Đợt 1 (Tâm Ma Kiếp). Tiến sang Đợt 2: Địa Hỏa Kiếp!', daysAdvanced: 0 };
  }

  if (session.step === 2) {
    if (key === 'channel_qi') {
      const spend = Math.min(20, c.spiritQi || 0);
      const gain = spend >= 20 ? (c.daoPath === 'formation' ? 20 : 14) : 6;
      c.spiritQi = Math.max(0, (c.spiritQi || 0) - spend);
      session.accumulatedScore += gain;
      pushSessionBeat(session, { step: 2, phaseVi: 'Đợt 2 · Địa Hỏa', actorVi: 'Ngươi', tone: 'positive', textVi: `Dẫn ${spend} linh khí xoay chuyển, hóa giải ngọn địa hỏa cuộn trào.`, deltaVi: `+${gain} Đạo tâm` });
    } else if (key === 'martial_break') {
      const gain = (c.daoPath === 'sword' || c.daoPath === 'body') ? 18 : 12;
      session.accumulatedScore += gain;
      state.player.fatigue = clamp((state.player.fatigue || 0) + scaleFatigueGain(state, 8), 0, 100);
      pushSessionBeat(session, { step: 2, phaseVi: 'Đợt 2 · Địa Hỏa', actorVi: 'Ngươi', tone: 'info', textVi: 'Xung thẳng qua biển lửa bằng cương kình, mở toang đường thông mạch.', deltaVi: `+${gain} Đạo tâm · +8 mệt` });
    } else if (key === 'alchemy_shield') {
      const gain = c.daoPath === 'alchemy' ? 18 : 10;
      session.accumulatedScore += gain;
      c.pillToxicity = clamp((c.pillToxicity || 0) - 5, 0, 100);
      pushSessionBeat(session, { step: 2, phaseVi: 'Đợt 2 · Địa Hỏa', actorVi: 'Ngươi', tone: 'positive', textVi: 'Mượn dư nhiệt địa hỏa luyện tan cặn đan độc trong kinh mạch.', deltaVi: `+${gain} Đạo tâm · -5 Đan độc` });
    } else if (key === 'endure') {
      session.accumulatedScore += 6;
      session.backlashMult *= 0.75;
      state.player.fatigue = clamp((state.player.fatigue || 0) + scaleFatigueGain(state, 12), 0, 100);
      pushSessionBeat(session, { step: 2, phaseVi: 'Đợt 2 · Địa Hỏa', actorVi: 'Ngươi', tone: 'warn', textVi: 'Thu liễm chân nguyên cố thủ giữa biển lửa rực nóng.', deltaVi: '+6 Đạo tâm · -25% phản phệ' });
    } else {
      throw new SimError('tribulation.choice', `Lựa chọn Đợt 2 không hợp lệ: ${key}`);
    }
    session.step = 3;
    session.narrativeVi = 'Đợt cuối cùng! Cửu Tiêu Thần Lôi giáng thẳng xuống đỉnh đầu — quyết định thành bại trong gang tấc!';
    refreshTribulationView(state, session);
    return { message: 'Đã vượt Đợt 2 (Địa Hỏa Kiếp). Tiến sang Đợt 3: Cửu Tiêu Thần Lôi!', daysAdvanced: 0 };
  }

  // Wave 3 resolution ('sacrifice' was already applied above)
  if (key === 'sacrifice' || key === 'sacrifice_avatar') {
    // Score already credited by applyTribulationSacrifice.
  } else if (key === 'deflect_array') {
    const gain = (c.daoPath === 'formation' || c.daoPath === 'talisman') ? 18 : 12;
    session.accumulatedScore += gain;
    pushSessionBeat(session, { step: 3, phaseVi: 'Đợt 3 · Thần Lôi', actorVi: 'Ngươi', tone: 'epic', textVi: 'Dựng trận kỳ dẫn lôi nhập địa, bẻ cong cột sét Cửu Tiêu!', deltaVi: `+${gain} Đạo tâm` });
  } else if (key === 'all_out') {
    session.accumulatedScore += 18;
    c.lifespanPenalty = (c.lifespanPenalty || 0) + 8;
    state.player.fatigue = clamp((state.player.fatigue || 0) + scaleFatigueGain(state, 10), 0, 100);
    pushSessionBeat(session, { step: 3, phaseVi: 'Đợt 3 · Thần Lôi', actorVi: 'Ngươi', tone: 'danger', textVi: 'Dốc cạn sinh cơ nghênh đón cột lôi cuối cùng!', deltaVi: '+18 Đạo tâm · -8 năm thọ' });
  } else if (key === 'brace') {
    session.accumulatedScore += 8;
    session.backlashMult *= 0.5;
    pushSessionBeat(session, { step: 3, phaseVi: 'Đợt 3 · Thần Lôi', actorVi: 'Ngươi', tone: 'info', textVi: 'Cuộn tròn chân nguyên bảo toàn đạo đài giữa biển sét trắng xóa.', deltaVi: '+8 Đạo tâm · -50% phản phệ' });
  } else {
    throw new SimError('tribulation.choice', `Lựa chọn Đợt 3 không hợp lệ: ${key}`);
  }

  // Ensure any unused hired protector is cleared post-tribulation
  if (c.hiredProtectorBonus > 0 && !session.protectorDeployed) {
    c.hiredProtectorBonus = 0;
    c.hiredProtectorLabel = '';
  }

  const score = session.accumulatedScore;
  const target = session.target;
  const mult = session.backlashMult;
  state.activeSession = null;
  advanceClockLocal(state, 1);

  if (score < target) {
    c.breakthroughAttempts = (c.breakthroughAttempts || 0) + 1;
    const qiLoss = Math.round(14 * mult);
    const demonGain = scaleHeartDemonGain(state, Math.round(14 * mult));
    const fatGain = scaleFatigueGain(state, Math.round(16 * mult));
    c.spiritQi = Math.max(0, (c.spiritQi || 0) - qiLoss);
    c.heartDemon = clamp((c.heartDemon || 0) + demonGain, 0, 100);
    state.player.fatigue = clamp((state.player.fatigue || 0) + fatGain, 0, 100);
    if (session.mode === 'force') {
      const expLoss = Math.round((c.cultivationExp || 0) * 0.1);
      c.cultivationExp = Math.max(tierDef(c.realmTier).minExp, (c.cultivationExp || 0) - expLoss);
      const woundsCount = Array.isArray(state.player?.wounds) ? state.player.wounds.length : 0;
      if (woundsCount >= 2 || (c.heartDemon || 0) >= 90) {
        const sim = ensureWorldSimState(state);
        if ((sim.lineage?.heirs?.length ?? 0) > 0) {
          return executeInheritance(state, sim.lineage.heirs[0].id, true);
        }
        const life = triggerLifeEnd(state, { cause: 'tribulation', causeVi: 'Cưỡng ép độ kiếp thất bại, thân tử đạo tiêu' });
        return { message: `Thiên kiếp đánh nát đạo cơ (${score}/${target})! Thân tử đạo tiêu, chuẩn bị bước vào Luân Hồi.`, daysAdvanced: 1, lifeSummary: life };
      }
    }
    const woundRes = inflictDaoWound(state, 'major', `thất bại độ kiếp ${session.nextNameVi}`);
    logChronicle(state, 'Độ kiếp thất bại', `Không vượt qua 3 đợt kiếp ${session.nextNameVi} (${score}/${target}). Hao ${qiLoss} khí, tâm ma +${demonGain}.`);
    return {
      message: `Thiên kiếp chưa qua (${score}/${target})! Hao ${qiLoss} linh khí, mệt +${fatGain}, tâm ma +${demonGain}. ${woundRes.message} Lần sau +14 Đạo tâm.`,
      daysAdvanced: 1
    };
  }

  const margin = score - target;
  const quality = (session.mode === 'dao' || (margin >= 16 && c.foundation >= 85 && c.heartDemon <= 20))
    ? 'Thiên Đạo Phẩm'
    : (margin >= 6 && c.foundation >= 65)
      ? 'Địa Phẩm'
      : 'Phàm Phẩm';
  const statGain = quality === 'Thiên Đạo Phẩm' ? 4 : quality === 'Địa Phẩm' ? 2 : 1;
  const qiBonusGain = quality === 'Thiên Đạo Phẩm' ? 25 : quality === 'Địa Phẩm' ? 10 : 0;
  const dpGain = quality === 'Thiên Đạo Phẩm' ? 2 : 1;

  c.realmTier = session.nextTier;
  c.subStage = 0;
  c.breakthroughAttempts = 0;
  if (state.player?.flameTrib) resetRealmSuppression(state);
  c.maxQiBonus = (c.maxQiBonus || 0) + qiBonusGain;
  c.heartDemon = clamp((c.heartDemon || 0) - 18, 0, 100);
  const next = tierDef(c.realmTier);
  c.spiritQi = next.maxQi + c.maxQiBonus;
  c.realmQualities.push({ tier: next.tier, nameVi: next.nameVi, quality });

  if (state.player?.attributes) {
    for (const k of ['war', 'int', 'wil', 'con']) {
      state.player.attributes[k] = Math.min(150, (state.player.attributes[k] ?? 50) + statGain);
    }
  }
  state.player.stamina = state.player.maxStamina ?? 120;
  state.player.destinyPoints = Math.trunc((state.player?.destinyPoints ?? 0) + dpGain);
  state.player.fame = Math.min(99999, (state.player.fame ?? 0) + 50 * next.tier + (quality === 'Thiên Đạo Phẩm' ? 40 : 0));
  const life = getEffectiveLifespan(state);
  logChronicle(state, `Vượt 3 đợt kiếp · ${quality}`, `Ngưng thành ${next.nameVi} (${quality}) · Đạo tâm ${score}/${target}. Thọ nguyên đạt ${life.maxYears} năm!`);
  return {
    message: `Vượt trọn 3 đợt Thiên Kiếp! Phá cảnh lên ${next.nameVi} [${quality}] (${score}/${target}). +${statGain} tứ duy, +${dpGain} điểm mệnh, thọ nguyên nâng lên ${life.maxYears} năm!`,
    daysAdvanced: 1
  };
}

function refreshDelveView(state, session) {
  const floorNames = ['', 'Tầng 1: Ngoại Vi', 'Tầng 2: Nội Điện', 'Tầng 3: Cấm Địa Cổ Tích'];
  const cityId = state.player?.currentCityId ?? 1;
  const hasWard = qtyAt(state, cityId, WARD_TALISMAN_ID) > 0;
  session.subtitleVi = `${floorNames[session.step] || ''} · ${session.realmNameVi}`;
  session.metrics = [
    { label: 'Tu Vi gom', value: String(session.loot.exp), tone: 'Positive' },
    { label: 'Linh thạch', value: `${session.loot.cash} linh thạch`, tone: 'Positive' },
    { label: 'Bảo vật', value: `${session.loot.items.length} món`, tone: 'Neutral' },
  ];
  const choices = [];
  if (session.step < 3) {
    choices.push({ commandId: 'delve:act:deeper', label: `Tiến xuống Tầng ${session.step + 1}`, desc: session.step === 1 ? 'Cơ hội ×1.8 thưởng + kỳ vật hiếm.' : 'Thử thách thủ hộ thú: ×2.6 thưởng + bảo vật cực phẩm!', tone: 'Danger', screenId: 'world.realms' });
    choices.push(
      { commandId: 'delve:act:recon', label: 'Thám sát', desc: 'Dựa vào trí tuệ và may mắn để giảm rủi ro.', tone: 'Secondary', screenId: 'world.realms' },
      { commandId: 'delve:act:force', label: 'Cưỡng công', desc: 'Dựa vào sức mạnh, tăng thưởng nhưng chịu phản chấn.', tone: 'Danger', screenId: 'world.realms' },
      { commandId: 'delve:act:stealth', label: 'Ẩn nấp', desc: 'Dựa vào nhanh nhẹn để tránh tổn thất.', tone: 'Secondary', screenId: 'world.realms' },
      { commandId: 'delve:act:formation', label: 'Giải trận', desc: 'Dựa vào trí tuệ và căn cơ trận pháp.', tone: 'Primary', screenId: 'world.realms' }
    );
    if (hasWard) {
      choices.push({ commandId: 'delve:act:use_ward', label: 'Dùng Hộ Mạch Phù', desc: 'Mở đường an toàn 100%, chắc chắn thắng tầng kế tiếp + thưởng phụ.', tone: 'Primary', screenId: 'world.realms' });
    }
    choices.push({ commandId: 'delve:act:retreat', label: 'Thu Bảo Rút Lui', desc: 'Giữ trọn 100% chiến lợi phẩm hiện tại và rời bí cảnh.', tone: 'Secondary', screenId: 'world.realms' });
  } else {
    choices.push({ commandId: 'delve:act:retreat', label: 'Mang Bảo Trở Về', desc: 'Kết toán chiến lợi phẩm Cấm Địa.', tone: 'Primary', screenId: 'world.realms' });
  }
  session.choices = choices;
}

function finalizeDelve(state, session, noteVi) {
  const c = ensureCultivationState(state);
  const cityId = state.player?.currentCityId ?? 1;
  const loot = session.loot;
  const socketBonuses = computeSocketBonuses(state);
  const workshopBonuses = computeWorkshopArtifactBonuses(state);
  const delveMult = 1 + (socketBonuses.delveBonusPct + workshopBonuses.delveBonusPct) / 100;
  const finalExp = Math.round(loot.exp * delveMult);
  const finalCash = Math.round(loot.cash * delveMult);
  c.cultivationExp = clamp((c.cultivationExp || 0) + finalExp, 0, 2500);
  syncSubStage(state, CULTIVATION_TIERS);
  const tier = tierDef(c.realmTier);
  c.spiritQi = clamp((c.spiritQi || 0) + Math.round(loot.qi), 0, tier.maxQi + Math.max(0, c.maxQiBonus || 0) + Math.max(0, c.methodQiBonus || 0) + Math.max(0, c.workshopQiBonus || 0));
  if (finalCash > 0) {
    payLiquid(state, finalCash, 'MYSTIC.DELVE', `Thu hoạch bí cảnh ${session.realmNameVi}`, 'world');
  }
  if (loot.insights > 0) c.daoInsights = clamp((c.daoInsights || 0) + loot.insights, 0, 99);
  if (loot.foundation > 0) c.foundation = clamp((c.foundation || 80) + loot.foundation, 0, 100);
  if (loot.fame > 0) state.player.fame = Math.min(99999, (state.player.fame || 0) + loot.fame);
  for (const itemId of loot.items) addBagItem(state, cityId, itemId, 1);

  const days = Math.max(0, session.step - 1 - (session.daysCharged || 0));
  advanceClockLocal(state, days);
  if (!state.mysticVisits) state.mysticVisits = {};
  const prev = state.mysticVisits[session.realmId] || { discoveredDay: state.clock.dayIndex, lastExploredDay: null, exploreCount: 0 };
  prev.lastExploredDay = state.clock.dayIndex;
  prev.exploreCount = (prev.exploreCount || 0) + 1;
  state.mysticVisits[session.realmId] = prev;
  state.activeSession = null;

  const itemNames = loot.items.map((id) => findItem(id)?.nameVi || `#${id}`).join(', ');
  logChronicle(state, `Thám hiểm ${session.realmNameVi}`, `${noteVi} Thu +${loot.exp} Tu Vi, +${loot.cash} linh thạch${itemNames ? `, ${itemNames}` : ''}.`);
  return {
    message: `${noteVi} Rời ${session.realmNameVi}: +${Math.round(loot.exp)} Tu Vi, +${Math.round(loot.qi)} khí, +${Math.round(loot.cash)} linh thạch${itemNames ? `, ${itemNames}` : ''}. Phong ấn ${EXPLORE_COOLDOWN} ngày.`,
    daysAdvanced: days
  };
}

export function startDelve(state, realmCode) {
  assertNoBlockingSession(state);
  const realm = findMysticRealm(realmCode);
  if (!realm) throw new SimError('mystic.realm', 'Không tìm thấy bí cảnh này.');
  const tier = state.cultivation?.realmTier ?? 0;
  if (tier < realm.minRealmTier) throw new SimError('mystic.tier', `${realm.nameVi} yêu cầu cảnh giới ${tierDef(realm.minRealmTier).nameVi}.`);
  if ((state.player?.fatigue ?? 0) >= 92) throw new SimError('mystic.fatigue', 'Mệt ≥92%, chưa đủ sức vào bí cảnh.');
  if ((state.player?.stamina ?? 0) < 10) throw new SimError('mystic.stamina', 'Cần tối thiểu 10 thể lực.');
  const visit = state.mysticVisits?.[realm.id] ?? state.mysticVisits?.[String(realm.id)];
  const cd = visit?.lastExploredDay != null ? Math.max(0, visit.lastExploredDay + EXPLORE_COOLDOWN - (state.clock?.dayIndex ?? 0)) : 0;
  if (cd > 0) throw new SimError('mystic.cooldown', `${realm.nameVi} còn ${cd} ngày phong ấn.`);

  const rootMult = getSpiritRootTier(ensureCultivationState(state).rootGrade).expMult * constitutionExpMult(state);
  const profile = getRealmDelveProfile(realm);
  const baseExp = Math.round((14 + realm.dangerLevel * 7) * rootMult * profile.expMult);
  const baseQi = Math.round((8 + realm.dangerLevel * 3) * profile.qiMult) + profile.qiFlat;
  const baseCash = Math.round((30 + realm.dangerLevel * 18) * profile.cashMult);
  const firstItem = pickFrom(state, profile.firstDrops);

  const session = {
    kind: 'delve',
    titleVi: `Thám Hiểm · ${realm.nameVi}`,
    subtitleVi: '',
    step: 1,
    totalSteps: 3,
    realmId: realm.id,
    realmCode: realm.code,
    realmNameVi: realm.nameVi,
    realmKind: profile.kind,
    realmElement: profile.element,
    realmMinTier: realm.minRealmTier ?? 0,
    apex: profile.apex,
    profileVi: `${profile.titleVi} · ${profile.auraVi}`,
    dangerLevel: realm.dangerLevel,
    loot: { exp: baseExp, qi: baseQi, cash: baseCash, insights: 0, foundation: 2, fame: 4 + profile.fameBonus, items: [firstItem] },
    narrativeVi: `Đặt chân vào Ngoại Vi ${realm.nameVi} (${profile.titleVi} · ${profile.auraVi}). ${profile.flavorVi} Ngươi đã nhặt được +${baseExp} Tu Vi, +${baseCash} linh thạch và 1 ${findItem(firstItem)?.nameVi}. Tiến sâu hay thu bảo rút lui?`,
    log: [],
    beats: [],
    metrics: [],
    choices: []
  };
  pushSessionBeat(session, {
    step: 1,
    phaseVi: 'Tầng 1 · Ngoại Vi',
    actorVi: realm.nameVi,
    tone: 'positive',
    textVi: `${profile.steps.outerVi} Thu được 1 ${findItem(firstItem)?.nameVi}.`,
    deltaVi: `+${baseExp} TV · +${baseCash} linh thạch`
  });
  if (profile.apex) {
    pushSessionBeat(session, { step: 1, phaseVi: APEX_PROFILE.labelVi, actorVi: realm.nameVi, tone: 'danger', textVi: `Uy áp thái cổ đè nặng: ${profile.hazardVi}`, deltaVi: `Hiểm ×${profile.hazardMult} · Thưởng ×${APEX_PROFILE.rewardMult}` });
  }
  refreshDelveView(state, session);
  state.activeSession = session;
  return { message: `Bước vào Ngoại Vi ${realm.nameVi}. Có thể rút lui giữ bảo hoặc mạo hiểm xuống tầng 2.`, daysAdvanced: 0 };
}

export function actDelve(state, choiceKey) {
  ensureInteractiveState(state);
  const session = state.activeSession;
  if (!session || session.kind !== 'delve') throw new SimError('delve.none', 'Không có chuyến thám hiểm bí cảnh nào đang mở.');
  const key = String(choiceKey || '').trim();
  const cityId = state.player?.currentCityId ?? 1;

  if (key === 'retreat') {
    return finalizeDelve(state, session, `Thu bảo rút lui từ Tầng ${session.step}.`);
  }

  let guaranteed = false;
  const tacticalChoice = ['recon', 'force', 'stealth', 'formation'].includes(key) ? key : null;
  if (tacticalChoice) {
    const statKey = { recon: 'int', force: 'str', stealth: 'agi', formation: 'int' }[tacticalChoice];
    const attribute = Number(state.player?.attributes?.[statKey] ?? 50);
    session.tacticalBonus = Math.max(-8, Math.min(16, Math.floor((attribute - 50) / 3)));
    if (tacticalChoice === 'force') session.loot.exp += Math.max(1, Math.round(session.loot.exp * 0.1));
    session.tacticalChoice = tacticalChoice;
  }
  if (key === 'use_ward') {
    if (qtyAt(state, cityId, WARD_TALISMAN_ID) < 1) throw new SimError('bag.insufficient', 'Không có Hộ Mạch Phù.');
    addBagItem(state, cityId, WARD_TALISMAN_ID, -1);
    guaranteed = true;
    pushSessionBeat(session, { step: session.step, phaseVi: 'Phá Trận', actorVi: 'Ngươi', tone: 'positive', textVi: 'Đốt Hộ Mạch Phù soi rọi cổ trận, mở thông lối an toàn!', deltaVi: '-1 Hộ Mạch Phù' });
  } else if (key !== 'deeper' && !tacticalChoice) {
    throw new SimError('delve.choice', `Lựa chọn bí cảnh không hợp lệ: ${key}`);
  }

  const nextFloor = session.step + 1;
  advanceClockLocal(state, 1);
  session.daysCharged = (session.daysCharged || 0) + 1;
  const supplyName = Object.keys(state.bag?.[cityId] || {}).map((id) => findItem(Number(id))).find((item) => /spirit_(rice|tea)/i.test(String(item?.code || item?.key || item?.name || '')));
  if (supplyName) addBagItem(state, cityId, supplyName.id, -1);
  else {
    state.player.fatigue = clamp((state.player.fatigue || 0) + 3, 0, 100);
    state.player.hp = Math.max(1, (state.player.hp ?? state.player.maxHp ?? 100) - 3);
  }
  const combat = computeCombatBreakdown(state).total;
  const lck = state.player?.attributes?.lck ?? 50;
  const dao = state.cultivation?.daoPath;
  const pathBonus = (dao === 'formation' || dao === 'talisman' || dao === 'beast') ? 15 : 0;
  const profile = sessionDelveProfile(session);

  if (nextFloor === 2) {
    session.step = 2;
    const realm = findMysticRealm(session.realmCode);
    const biome = biomeOfCity(realm?.anchorCitadelId ?? cityId);
    const baseThreshold = delveFloorThreshold(session.dangerLevel, 2, profile);
    const enemies = guaranteed ? null : buildWildPack(state, { biomeInfo: biome, step: 2, baseThreshold, seedSalt: `delve:${session.realmCode}:2` });
    const autoSkill = guaranteed ? null : selectCombatSkill(state, { contextKey: `delve:${session.realmCode}`, floor: 2, enemies });
    const autoSkillBonus = autoSkill?.source === 'equipped_skill' ? (autoSkill.powerBonus ?? 0) : 0;
    const flameBonus = (!guaranteed && state.player?.flameTrib) ? (computeFlameCombatBonus(state, autoSkill?.element ?? null).combatBonus || 0) : 0;
    const tacticalCut = enemies ? computeTacticalThresholdCut(enemies, { targetingMode: autoSkill?.targeting || 'none', effectMult: autoSkill?.effectMult ?? 1.0, guardCutRatio: autoSkill?.supportEffect?.guardCutRatio ?? 0 }) : { mode: 'none', cut: 0, labelVi: '' };
    const elemental = autoSkill?.element ? computeElementalMatchup(autoSkill.element, biome.element, autoSkill.mastery?.rank ?? 1, buildMatchupOptions(autoSkill)) : null;
    const elCut = computeElementalThresholdCut(baseThreshold, elemental);
    const threshold = Math.max(1, baseThreshold - tacticalCut.cut - elCut.cut);
    const score = combat + Math.floor(lck * 0.4) + pathBonus + autoSkillBonus + flameBonus + (session.tacticalBonus || 0) + roll(state, 1, 20);
    const mitigation = guaranteed ? null : resolveCombatMitigation({
      rawPlayerPower: score,
      rawEnemyThreat: threshold,
      enemyDefense: buildEnemyDefenseProfile({ danger: session.dangerLevel, element: biome.element || 'thổ', isBoss: false }),
      playerDefense: buildPlayerDefenseProfile(state, { targetElement: biome.element || 'thổ', autoSkill, elemental, flameBonus, armorGrade: state?.player?.artifacts?.grades?.armor ?? 0, isBoss: false }),
      skillElement: autoSkill?.element ?? null,
      secondaryElement: autoSkill?.secondaryElement ?? null,
    });
    const wonFloor2 = guaranteed || mitigation.win;
    const supportResult = autoSkill?.source === 'equipped_skill' ? applySupportSkillEffect(state, autoSkill) : null;
    const masteryUpdate = autoSkill?.source === 'equipped_skill' ? recordSkillUse(state, autoSkill.code, wonFloor2 ? 10 : 6) : null;
    const clash = guaranteed ? null : buildCombatClash(state, {
      kind: 'delve',
      action: 'deeper',
      isSkillAction: Boolean(autoSkill),
      floor: 2,
      titleVi: session.realmNameVi,
      stanceLabelVi: profile.steps.innerStanceVi,
      enemyName: enemies?.[0]?.nameVi || 'Thú hộ trận',
      enemyGlyph: enemies?.[0]?.glyph || '妖',
      playerPower: score,
      enemyPower: mitigation?.effectiveEnemyThreat ?? threshold,
      baseEnemyPower: baseThreshold,
      win: wonFloor2,
      autoSkill,
      enemies,
      tacticalCut,
      elemental,
      supportResult,
      masteryUpdate,
      mitigation,
    });
    if (wonFloor2) {
      if (enemies) for (const u of enemies) recordBestiaryKill(state, { ...u, count: 1 });
      recordGearDeed(state, 'sword', { kind: 'battle', summary: `Thắng tầng 2 bí cảnh ${session.realmNameVi}`, killDelta: enemies?.length || 1, battleDelta: 1 });
      const addExp = Math.round(session.loot.exp * 0.8);
      const addCash = Math.round(session.loot.cash * 0.8);
      const drop = pickFrom(state, profile.rareDrops);
      const bonusDrop = rollElementBonus(state, profile);
      const insightGain = 1 + profile.insightBonus;
      session.loot.exp += addExp;
      session.loot.qi += Math.round(12 * profile.qiMult) + profile.qiFlat;
      session.loot.cash += addCash;
      session.loot.insights += insightGain;
      session.loot.fame += 8;
      session.loot.items.push(drop);
      if (bonusDrop != null) session.loot.items.push(bonusDrop);
      const bonusVi = bonusDrop != null ? ` và ${profile.auraVi} kết tinh 1 ${findItem(bonusDrop)?.nameVi}` : '';
      session.narrativeVi = `${profile.steps.innerWinVi} Thu thêm +${addExp} Tu Vi, +${addCash} linh thạch, +${insightGain} Ngộ đạo, 1 ${findItem(drop)?.nameVi}${bonusVi}. Tiến vào Cấm Địa cuối cùng?`;
      pushSessionBeat(session, { step: 2, phaseVi: 'Tầng 2 · Nội Điện', actorVi: 'Ngươi', tone: 'epic', textVi: `${profile.steps.innerWinVi} Nhặt được ${findItem(drop)?.nameVi}${bonusVi}!`, deltaVi: `+${addExp} TV · +${insightGain} Ngộ đạo` });
    } else {
      const lostCash = Math.round(session.loot.cash * 0.2);
      session.loot.cash = Math.max(0, session.loot.cash - lostCash);
      const delveFailFatigue = applyLoseFatigueCut(14, autoSkill);
      state.player.fatigue = clamp((state.player.fatigue || 0) + scaleFatigueGain(state, delveFailFatigue), 0, 100);
      state.player.stamina = Math.max(0, (state.player.stamina || 0) - 14);
      session.narrativeVi = `${profile.steps.innerFailVi} ${profile.hazardVi} Mệt +14, rơi ${lostCash} linh thạch. Nên rút lui hay mạo hiểm tiến vào Cấm Địa?`;
      pushSessionBeat(session, { step: 2, phaseVi: 'Tầng 2 · Cạm Bẫy', actorVi: profile.auraVi, tone: 'danger', textVi: profile.steps.innerFailVi, deltaVi: `-${lostCash} linh thạch · +14 mệt` });
    }
    refreshDelveView(state, session);
    return clash ? { message: `Đã vào Tầng 2 (Nội Điện) của ${session.realmNameVi}.`, daysAdvanced: 1, clash } : { message: `Đã vào Tầng 2 (Nội Điện) của ${session.realmNameVi}.`, daysAdvanced: 1 };
  }

  // Floor 3 guardian trial (1-vs-N with direct AoE/Ngũ hành threshold cuts)
  session.step = 3;
  const realm = findMysticRealm(session.realmCode);
  const biome = biomeOfCity(realm?.anchorCitadelId ?? cityId);
  const baseBossThreshold = delveFloorThreshold(session.dangerLevel, 3, profile);
  const bossEnemies = guaranteed ? null : buildWildPack(state, { biomeInfo: biome, step: 3, baseThreshold: baseBossThreshold, seedSalt: `delve:${session.realmCode}:3` });
  const bossSkill = guaranteed ? null : selectCombatSkill(state, { contextKey: `delve:${session.realmCode}`, floor: 3, enemies: bossEnemies });
  const bossSkillBonus = bossSkill?.source === 'equipped_skill' ? (bossSkill.powerBonus ?? 0) : 0;
  const bossFlameBonus = (!guaranteed && state.player?.flameTrib) ? (computeFlameCombatBonus(state, bossSkill?.element ?? null).combatBonus || 0) : 0;
  const bossTacticalCut = bossEnemies ? computeTacticalThresholdCut(bossEnemies, { targetingMode: bossSkill?.targeting || 'none', effectMult: bossSkill?.effectMult ?? 1.0, guardCutRatio: bossSkill?.supportEffect?.guardCutRatio ?? 0 }) : { mode: 'none', cut: 0, labelVi: '' };
  const bossEl = bossSkill?.element ? computeElementalMatchup(bossSkill.element, biome.element, bossSkill.mastery?.rank ?? 1, buildMatchupOptions(bossSkill)) : null;
  const bossElCut = computeElementalThresholdCut(baseBossThreshold, bossEl);
  const bossThreshold = Math.max(1, baseBossThreshold - bossTacticalCut.cut - bossElCut.cut);
  const bossScore = combat + Math.floor(lck * 0.5) + pathBonus + bossSkillBonus + bossFlameBonus + (session.tacticalBonus || 0) + roll(state, 1, 25);
  const bossMitigation = guaranteed ? null : resolveCombatMitigation({
    rawPlayerPower: bossScore,
    rawEnemyThreat: bossThreshold,
    enemyDefense: buildEnemyDefenseProfile({ danger: session.dangerLevel, element: biome.element || 'thổ', isBoss: true }),
    playerDefense: buildPlayerDefenseProfile(state, { targetElement: biome.element || 'thổ', autoSkill: bossSkill, elemental: bossEl, flameBonus: bossFlameBonus, armorGrade: state?.player?.artifacts?.grades?.armor ?? 0, isBoss: true }),
    skillElement: bossSkill?.element ?? null,
    secondaryElement: bossSkill?.secondaryElement ?? null,
  });
  const wonBoss = guaranteed || bossMitigation.win;
  const bossSup = bossSkill?.source === 'equipped_skill' ? applySupportSkillEffect(state, bossSkill) : null;
  const bossMast = bossSkill?.source === 'equipped_skill' ? recordSkillUse(state, bossSkill.code, wonBoss ? 12 : 6) : null;
  const bossLead = bossEnemies?.find((e) => e.isBoss) || bossEnemies?.[0];
  const bossClash = guaranteed ? null : buildCombatClash(state, {
    kind: 'delve',
    action: 'deeper',
    isSkillAction: Boolean(bossSkill),
    floor: 3,
    titleVi: session.realmNameVi,
    stanceLabelVi: profile.steps.sanctumStanceVi,
    enemyName: bossLead?.nameVi || 'Thủ hộ thú',
    enemyGlyph: bossLead?.glyph || '王',
    playerPower: bossScore,
    enemyPower: bossMitigation?.effectiveEnemyThreat ?? bossThreshold,
    baseEnemyPower: baseBossThreshold,
    win: wonBoss,
    autoSkill: bossSkill,
    enemies: bossEnemies,
    tacticalCut: bossTacticalCut,
    elemental: bossEl,
    supportResult: bossSup,
    masteryUpdate: bossMast,
    mitigation: bossMitigation,
  });
  if (wonBoss) {
    recordGearDeed(state, 'sword', { kind: 'battle', summary: `Hạ thủ hộ thú bí cảnh ${session.realmNameVi}`, killDelta: bossEnemies?.length || 1, battleDelta: 1 });
    if (bossEnemies) for (const u of bossEnemies) recordBestiaryKill(state, { ...u, count: 1 });
    const addExp = Math.round(session.loot.exp * 0.6) + 25;
    const addCash = Math.round(session.loot.cash * 0.6) + 60;
    const drop = pickFrom(state, profile.epicDrops);
    const partDrop = biome.primaryDropIds?.[0] ?? 45;
    const bonusDrop = profile.apex ? pickFrom(state, profile.bonusDrops.length ? profile.bonusDrops : profile.rareDrops) : rollElementBonus(state, profile);
    session.loot.exp += addExp;
    session.loot.qi += Math.round(20 * profile.qiMult) + profile.qiFlat;
    session.loot.cash += addCash;
    session.loot.insights += 2;
    session.loot.foundation += 6;
    session.loot.fame += 25 + profile.fameBonus;
    session.loot.items.push(drop, partDrop);
    if (bonusDrop != null) session.loot.items.push(bonusDrop);
    const longevityChance = profile.apex ? 30 : 12;
    if ((session.dangerLevel >= 4 || profile.apex) && roll(state, 1, 100) <= longevityChance) session.loot.items.push(LONGEVITY_PILL_ID);
    const bonusVi = bonusDrop != null ? `, +1 ${findItem(bonusDrop)?.nameVi}` : '';
    const fin = finalizeDelve(state, session, `${profile.steps.sanctumWinVi} (+1 ${findItem(drop)?.nameVi}, +1 ${findItem(partDrop)?.nameVi}${bonusVi}, +2 Ngộ đạo)`);
    fin.daysAdvanced = 1;
    return bossClash ? { ...fin, clash: bossClash } : fin;
  }

  // Defeat keeps 45% of accumulated loot
  session.loot.exp = Math.round(session.loot.exp * 0.45);
  session.loot.qi = Math.round(session.loot.qi * 0.45);
  session.loot.cash = Math.round(session.loot.cash * 0.45);
  session.loot.items = session.loot.items.slice(0, Math.max(1, Math.floor(session.loot.items.length / 2)));
  const bossFailFatigue = applyLoseFatigueCut(22, bossSkill);
  state.player.fatigue = clamp((state.player.fatigue || 0) + scaleFatigueGain(state, bossFailFatigue), 0, 100);
  state.player.stamina = Math.max(0, (state.player.stamina || 0) - 20);
  const fin = finalizeDelve(state, session, `${profile.steps.sanctumFailVi} Giữ lại 45% chiến lợi phẩm.`);
  fin.daysAdvanced = 1;
  return bossClash ? { ...fin, clash: bossClash } : fin;
}

export function executeInheritance(state, heirIdRaw, isForced = false) {
  ensureCultivationState(state);
  ensureAbodeAndEventsState(state);
  ensureGuildAndFavorState(state);
  const sim = ensureWorldSimState(state);
  const life = getEffectiveLifespan(state);
  const heirs = Array.isArray(sim.lineage?.heirs) ? sim.lineage.heirs : [];
  let heir = heirs.find((h) => String(h.id) === String(heirIdRaw));

  if (!isForced && life.remainingYears > 30 && !(heir && (heir.realmExp || 0) >= 40 && life.ageYears >= 50)) {
    throw new SimError('succession.too_early', `Thọ nguyên còn ${life.remainingYears} năm (truyền thừa tự nguyện mở khi còn ≤30 năm, hoặc truyền nhân ≥40 Tu Vi & bạn ≥50 tuổi).`);
  }

  if (!heir) {
    if (heirs.length > 0) {
      heir = [...heirs].sort((a, b) => (b.talent + b.realmExp) - (a.talent + a.realmExp))[0];
    } else if (isForced) {
      heir = { id: 0, nameVi: 'Tân Truyền Nhân', talent: 70, realmExp: 20, age: 18 };
    } else {
      throw new SimError('succession.no_heir', 'Hãy thu nhận ít nhất 1 truyền nhân ở Gia Tộc trước khi truyền thừa.');
    }
  }

  const prevName = state.player?.name || 'Tiền Bối';
  const prevGen = life.generation;
  const keepLiquid = Math.round((state.ledger?.liquid ?? 0) * 0.75);
  const keepSafe = Math.round((state.ledger?.safe ?? 0) * 0.75);
  state.ledger.liquid = keepLiquid;
  state.ledger.safe = keepSafe;

  // Transfer 50% of guild ranks (rounded up, min 1 if joined)
  for (const m of Object.values(state.guilds.memberships)) {
    if (m && m.rank > 1) m.rank = Math.max(1, Math.ceil(m.rank * 0.5));
  }

  const c = state.cultivation;
  c.generation = prevGen + 1;
  c.ageYears = 18;
  c.ageDayCarry = 0;
  c.lifespanPenalty = 0;
  c.rootGrade = Math.min(5, Math.max(c.rootGrade || 1, 1) + 1);
  c.realmTier = Math.min(2, Math.floor((heir.realmExp || 0) / 60));
  c.subStage = 0;
  c.cultivationExp = Math.min(250, (heir.realmExp || 0) * 2);
  c.foundation = 88;
  c.heartDemon = 0;
  c.pillToxicity = 0;
  c.breakthroughAttempts = 0;
  const nextTier = tierDef(c.realmTier);
  c.spiritQi = nextTier.maxQi + Math.max(0, c.maxQiBonus || 0);

  if (state.player) {
    state.player.name = heir.nameVi;
    state.player.spiritRoot = getSpiritRootTier(c.rootGrade).nameVi;
    state.player.fatigue = 0;
    state.player.stress = 0;
    state.player.stamina = state.player.maxStamina ?? 120;
    state.player.fame = Math.max(100, Math.round((state.player.fame || 0) * 0.45));
  }

  if (heir.id !== 0) {
    sim.lineage.heirs = heirs.filter((h) => h.id !== heir.id);
  }
  archiveBondsOnInheritance(state);
  sim.lineage.spouseNpcId = null;
  sim.lineage.spouseNameVi = '';
  sim.lineage.marriedDay = null;
  state.activeSession = null;

  logChronicle(state, `Truyền thừa Thế hệ ${c.generation}`, `${prevName} tọa hóa, truyền lại Động phủ, 75% gia sản & ${state.player.spiritRoot} cho ${heir.nameVi}!`);
  return {
    message: `Truyền thừa hoàn tất! Thế hệ ${c.generation}: ${heir.nameVi} kế thừa Động phủ, hành trang, 75% gia sản và ${state.player.spiritRoot}!`,
    daysAdvanced: 0
  };
}

export function tickLifespanDays(state, days) {
  const span = Math.max(0, Math.trunc(Number(days) || 0));
  if (span <= 0) return;
  const c = ensureCultivationState(state);
  c.ageDayCarry = (c.ageDayCarry || 0) + span;
  while (c.ageDayCarry >= DAYS_PER_YEAR) {
    c.ageDayCarry -= DAYS_PER_YEAR;
    c.ageYears = (c.ageYears ?? DEFAULT_START_AGE) + 1;
    const life = getEffectiveLifespan(state);
    if (life.ageYears >= life.maxYears) {
      const sim = ensureWorldSimState(state);
      if ((sim.lineage?.heirs?.length ?? 0) > 0) executeInheritance(state, null, true);
      else if (!state.reincarnation?.pendingDeath) triggerLifeEnd(state, { causeVi: 'Thọ nguyên đã tận', deathPlaceVi: findCity(state.player?.currentCityId ?? 1)?.nameVi ?? 'vô danh' });
      return;
    }
  }
  updateLifespanWarning(state);
}

const LIFESPAN_WARNING_TEXT_VI = Object.freeze({
  notice: 'Thọ nguyên đã qua nửa đời',
  warn: 'Thọ nguyên chỉ còn một phần tư',
  danger: 'Thọ nguyên cạn dần: tu luyện chậm lại (Tu Vi ×0.75), đạo tâm dao động',
  critical: 'Thọ nguyên sắp tận: Tu Vi ×0.5, thể lực suy (×0.8) — hãy phá cảnh hoặc lo truyền thừa!'
});

/**
 * Emits one chronicle warning each time lifespan pressure crosses a stricter threshold
 * (50% / 25% / 20% / 10% remaining). `lifespanWarnLevel` de-duplicates across ticks and
 * relaxes after a breakthrough/elixir restores lifespan, so a later decline warns again.
 */
function updateLifespanWarning(state) {
  const c = ensureCultivationState(state);
  const life = getEffectiveLifespan(state);
  const pressure = life.pressure;
  if (!pressure) return;
  // Only persist when it deviates from the default (keeps fresh saves byte-identical).
  if (pressure.maxStaminaMult !== 1 || c.lifespanStaminaMult !== undefined) c.lifespanStaminaMult = pressure.maxStaminaMult;
  const rank = LIFESPAN_WARNING_RANK[pressure.warningLevel] ?? 0;
  const prevRank = LIFESPAN_WARNING_RANK[c.lifespanWarnLevel] ?? 0;
  if (rank > prevRank) {
    const text = LIFESPAN_WARNING_TEXT_VI[pressure.warningLevel];
    if (text) logChronicle(state, 'Cảnh báo thọ nguyên', `${text} (${life.ageYears}/${life.maxYears} tuổi, còn ${life.remainingYears} năm).`);
  }
  if (rank !== prevRank) c.lifespanWarnLevel = pressure.warningLevel;
}

export function executeAdventureCommand(state, commandId) {
  const parts = String(commandId || '').split(':');
  if (parts[0] === 'tribulation' && parts[1] === 'start') return startTribulation(state, parts[2] || 'steady');
  if (parts[0] === 'tribulation' && parts[1] === 'act') return actTribulation(state, parts[2]);
  if (parts[0] === 'delve' && parts[1] === 'start') return startDelve(state, parts[2]);
  if (parts[0] === 'delve' && parts[1] === 'act') return actDelve(state, parts[2]);
  if (parts[0] === 'succession' && parts[1] === 'inherit') return executeInheritance(state, parts[2], false);
  throw new SimError('adventure.unknown', `Lệnh lịch luyện không hợp lệ: ${commandId}`);
}

export function previewAdventureCommand(state, commandId) {
  const parts = String(commandId || '').split(':');
  if (parts[0] === 'tribulation') return 'Vượt 3 đợt Thiên Kiếp (Tâm Ma → Địa Hỏa → Cửu Tiêu Lôi) để phá cảnh giới và tăng thọ nguyên.';
  if (parts[0] === 'delve') return 'Thám hiểm 3 tầng (Ngoại Vi → Nội Điện → Cấm Địa): có thể rút lui giữ bảo hoặc mạo hiểm lấy thưởng cực phẩm.';
  if (parts[0] === 'succession') return 'Truyền thừa sang đời sau: giữ 100% Động phủ & hành trang, 75% gia sản, 50% phẩm hội, +1 bậc linh căn.';
  return `Thực hiện ${commandId}.`;
}
