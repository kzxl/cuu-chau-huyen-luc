/**
 * Regional profiles (Stroll & Travel 2.0) — structured atmosphere data for the 11 continents.
 *
 * Pure ES2022, browser-safe, zero Node APIs, never reads or writes `state.rngState`.
 * `getAtmosphereModifiers(state, city)` folds continent × season/solar term × celestial phenomenon into
 * deterministic, capped modifiers that stroll and travel use for encounter selection and flavor text.
 */
import { getSeason, getSolarTerm } from '../../core/clock.js';
import { findCity, getCelestialPhenomenon } from '../../core/world-data.js';

/** Hard caps so stacked modifiers never unbalance the economy or the danger curve. */
export const ATMOSPHERE_CAPS = Object.freeze({
  expMult: Object.freeze({ min: 0.85, max: 1.25 }),
  rareLootChanceBonus: Object.freeze({ min: 0, max: 0.12 }),
  ambushRiskMult: Object.freeze({ min: 0.6, max: 1.6 })
});

const SEASON_KEYS = ['spring', 'summer', 'autumn', 'winter'];

/**
 * Season entry shape: `{ exp, loot, ambush, beast, epiphany, weatherVi }`.
 *   - exp / ambush: multiplicative deltas (e.g. 0.05 = +5%); loot: additive rare-loot chance.
 *   - beast / epiphany: integer stroll band weights in [-3, 3] (shift the 0-99 stroll roll bands).
 * Road event archetype shape: `{ code, kind, textVi }` with kind in rescue | npc | herb | clue | omen.
 */
function season(exp, loot, ambush, beast, epiphany, weatherVi) {
  return Object.freeze({ exp, loot, ambush, beast, epiphany, weatherVi });
}

function road(code, kind, textVi) {
  return Object.freeze({ code, kind, textVi });
}

export const REGIONAL_PROFILES = Object.freeze({
  central_earth: Object.freeze({
    code: 'central_earth',
    terrainVi: 'Bình nguyên, sông lớn và danh sơn',
    biome: 'heartland',
    specialtyVi: 'Long mạch chính thống, đạo quán và thương lộ Cửu Châu',
    dangerFactor: 1.0,
    celestialAffinity: ['purple_qi', 'nine_stars'],
    seasons: Object.freeze({
      spring: season(0.04, 0.01, 0.95, -1, 1, 'Mưa xuân lất phất trên mái đạo quán'),
      summer: season(0.02, 0.01, 1.05, 1, 0, 'Nắng hạ hun nóng quan đạo'),
      autumn: season(0.05, 0.02, 1.0, 0, 1, 'Gió thu thổi lá phong qua danh sơn'),
      winter: season(0.0, 0.01, 1.1, 1, 0, 'Tuyết mỏng phủ thành quách Trung Thổ')
    }),
    roadEvents: [
      road('ce_caravan_rescue', 'rescue', 'Một đoàn thương lữ lật xe bên quan đạo, ngươi ra tay đỡ hàng giúp họ.'),
      road('ce_pilgrim', 'npc', 'Gặp một vị tu sĩ đang trên đường về danh sơn.'),
      road('ce_herb', 'herb', 'Bên bờ ruộng linh điền mọc một khóm dược thảo.'),
      road('ce_stele', 'clue', 'Một tấm bia cổ nửa vùi dưới đất khắc tên một triều đại đã mất.'),
      road('ce_dragon_vein', 'omen', 'Long khí chạy dưới lòng đất khiến vó ngựa chợt nhẹ bẫng.')
    ]
  }),
  far_north: Object.freeze({
    code: 'far_north',
    terrainVi: 'Đài nguyên băng giá, hỏa sơn giữa tuyết',
    biome: 'tundra',
    specialtyVi: 'Huyền băng, quặng thiết và tát mãn cực quang',
    dangerFactor: 1.3,
    celestialAffinity: ['nine_stars'],
    seasons: Object.freeze({
      spring: season(0.02, 0.02, 1.05, 0, 0, 'Băng nứt ầm vang, tuyết lở trên sườn núi'),
      summer: season(0.05, 0.02, 0.95, -1, 1, 'Đêm trắng kéo dài, cực quang nhạt màu'),
      autumn: season(0.03, 0.03, 1.1, 1, 0, 'Bão tuyết đầu mùa quét qua đài nguyên'),
      winter: season(0.06, 0.04, 1.25, 2, 1, 'Đêm dài nửa năm, cực quang lục bích cuộn trên trời')
    }),
    roadEvents: [
      road('fn_frozen_hunter', 'rescue', 'Một thợ săn tuần lộc bị vùi trong tuyết, ngươi đào y ra kịp lúc.'),
      road('fn_shaman', 'npc', 'Một bóng người cưỡi tuần lộc đi ngang, tay cầm trống tát mãn.'),
      road('fn_ice_lotus', 'herb', 'Dưới lớp băng trong có một đóa tuyết liên còn hé nụ.'),
      road('fn_rune_cairn', 'clue', 'Một mô đá khắc phù văn cổ chỉ về phía hang băng lam.'),
      road('fn_aurora', 'omen', 'Cực quang rủ xuống thấp như tấm lụa, linh khí lạnh thấm vào kinh mạch.')
    ]
  }),
  sacred_chant: Object.freeze({
    code: 'sacred_chant',
    terrainVi: 'Thánh hà, hang đá Phật và duyên hải hương liệu',
    biome: 'river_temple',
    specialtyVi: 'Trầm hương, thiền định và tụng kinh',
    dangerFactor: 0.85,
    celestialAffinity: ['purple_qi'],
    seasons: Object.freeze({
      spring: season(0.05, 0.01, 0.9, -1, 2, 'Hoa sa la nở, tiếng chuông sớm vọng trên sông'),
      summer: season(0.02, 0.02, 1.0, 0, 1, 'Gió mùa mang mưa lớn về thánh hà'),
      autumn: season(0.06, 0.02, 0.9, -1, 2, 'Lễ hoa đăng, ngàn ngọn đèn trôi trên sông'),
      winter: season(0.04, 0.01, 0.85, -2, 1, 'Sương sớm mát lành quanh tháp chuông đồng')
    }),
    roadEvents: [
      road('sc_sick_monk', 'rescue', 'Một sa di ngã bệnh bên đường, ngươi đưa y tới am gần nhất.'),
      road('sc_pilgrim_hero', 'npc', 'Một hành giả tụng kinh đi ngang, bước chân không vương bụi.'),
      road('sc_incense_tree', 'herb', 'Một cây trầm hương già rỉ nhựa thơm bên lối mòn.'),
      road('sc_palm_leaf', 'clue', 'Trong hốc đá có một bó kinh lá bối ghi lối vào một hang Phật bị lãng quên.'),
      road('sc_chant', 'omen', 'Tiếng tụng kinh từ xa vọng lại làm tâm ma lắng xuống.')
    ]
  }),
  myriad_isles: Object.freeze({
    code: 'myriad_isles',
    terrainVi: 'Quần đảo, rạn san hô và rừng già thần điện',
    biome: 'archipelago',
    specialtyVi: 'Hải bối linh châu, hương liệu và thương cảng',
    dangerFactor: 1.05,
    celestialAffinity: ['azure_dragon'],
    seasons: Object.freeze({
      spring: season(0.03, 0.02, 0.95, 0, 1, 'Sương bạc phủ vịnh, thuyền chài ra khơi sớm'),
      summer: season(0.02, 0.03, 1.2, 1, 0, 'Bão biển mùa hạ cuộn sóng bạc đầu'),
      autumn: season(0.04, 0.03, 1.05, 0, 1, 'Gió thơm đinh hương thổi qua eo biển'),
      winter: season(0.03, 0.02, 0.95, -1, 0, 'Biển lặng như gương dưới trời quang')
    }),
    roadEvents: [
      road('mi_castaway', 'rescue', 'Một ngư dân trôi dạt trên mảnh ván, ngươi kéo y lên bờ.'),
      road('mi_sea_cultivator', 'npc', 'Một tu sĩ đứng trên mũi thuyền đang vượt eo biển.'),
      road('mi_coral_herb', 'herb', 'Rong linh quấn quanh rạn san hô lộ ra khi nước ròng.'),
      road('mi_sunken_map', 'clue', 'Một ống tre nút sáp dạt vào bờ, bên trong là hải đồ một đảo chìm.'),
      road('mi_pearl_glow', 'omen', 'Đêm xuống, cả vịnh sáng lên ánh ngọc trai mờ ảo.')
    ]
  }),
  star_sands: Object.freeze({
    code: 'star_sands',
    terrainVi: 'Đại mạc, ốc đảo và hẻm đá hồng',
    biome: 'desert',
    specialtyVi: 'Cam thảo sa mạc, thiên văn và thương lộ lạc đà',
    dangerFactor: 1.15,
    celestialAffinity: ['heavenly_thunder', 'nine_stars'],
    seasons: Object.freeze({
      spring: season(0.03, 0.02, 1.0, 0, 1, 'Gió cát nhẹ, ốc đảo nở hoa chà là'),
      summer: season(0.01, 0.03, 1.2, 1, 0, 'Nắng thiêu đốt, ảo ảnh lượn trên cồn cát'),
      autumn: season(0.04, 0.03, 1.05, 0, 1, 'Đêm trong vắt, sao trời dẫn lối đoàn lạc đà'),
      winter: season(0.05, 0.02, 0.95, -1, 2, 'Đêm lạnh buốt, tinh tú sáng rực trên sa mạc')
    }),
    roadEvents: [
      road('ss_thirsty_trader', 'rescue', 'Một thương nhân lạc đà khát lả bên cồn cát, ngươi chia nước cho y.'),
      road('ss_star_reader', 'npc', 'Một người xem sao dựng lều bên ốc đảo, đang đi về phía tây.'),
      road('ss_licorice', 'herb', 'Rễ cam thảo sa mạc lộ ra sau trận gió cát.'),
      road('ss_buried_gate', 'clue', 'Gió cát thổi lộ một cổng đá khắc bản đồ sao của một thành cổ.'),
      road('ss_mirage', 'omen', 'Ảo ảnh một tòa tháp thông thiên hiện lên rồi tan.')
    ]
  }),
  mist_hidden: Object.freeze({
    code: 'mist_hidden',
    terrainVi: 'Thần sơn mù sương, cổ bảo và rừng tùng',
    biome: 'misty_highland',
    specialtyVi: 'Thần điện bạch ngọc, kỵ sĩ cổ bảo và lửa thánh',
    dangerFactor: 1.1,
    celestialAffinity: ['qi_tide'],
    seasons: Object.freeze({
      spring: season(0.04, 0.02, 1.0, 0, 1, 'Sương mù dày đặc, tiếng chuông thần điện vọng xa'),
      summer: season(0.03, 0.02, 0.95, -1, 1, 'Nắng xuyên qua màn sương thành những cột sáng'),
      autumn: season(0.05, 0.03, 1.1, 1, 1, 'Rừng tùng ngả vàng, sương mù sà xuống thung lũng'),
      winter: season(0.02, 0.03, 1.15, 1, 0, 'Băng giá bám trên tường cổ bảo')
    }),
    roadEvents: [
      road('mh_lost_squire', 'rescue', 'Một thị đồng cổ bảo lạc trong sương, ngươi dẫn y về đường lớn.'),
      road('mh_knight', 'npc', 'Một kỵ sĩ giáp bạc lặng lẽ vượt qua ngươi trong màn sương.'),
      road('mh_moss', 'herb', 'Rêu linh phát sáng bám trên tảng đá bên suối.'),
      road('mh_chapel_key', 'clue', 'Dưới gốc tùng có một chiếc chìa khóa đồng khắc dấu thần điện.'),
      road('mh_holy_flame', 'omen', 'Xa xa trên đỉnh thần sơn, lửa thánh bừng cháy trong sương.')
    ]
  }),
  crimson_sun: Object.freeze({
    code: 'crimson_sun',
    terrainVi: 'Đại lục đất đỏ, rễ cây ngược và thảo nguyên nắng',
    biome: 'savanna',
    specialtyVi: 'Hỏa linh, thú hoang và bến cảng Xích Dương',
    dangerFactor: 1.2,
    celestialAffinity: ['blood_moon'],
    seasons: Object.freeze({
      spring: season(0.03, 0.02, 1.05, 1, 0, 'Mưa đầu mùa, thảo nguyên xanh lại sau một đêm'),
      summer: season(0.02, 0.03, 1.2, 2, 0, 'Mặt trời đỏ rực, đất nứt nẻ hừng hực hỏa khí'),
      autumn: season(0.04, 0.03, 1.1, 1, 1, 'Đàn thú di cư tung bụi đỏ khắp chân trời'),
      winter: season(0.03, 0.02, 1.0, 0, 1, 'Mùa khô dịu, hoàng hôn đỏ như máu')
    }),
    roadEvents: [
      road('cs_herder', 'rescue', 'Một mục đồng bị thú hoang vây, ngươi đuổi lũ thú đi.'),
      road('cs_wanderer', 'npc', 'Một kẻ lữ hành đội nón rơm theo đàn thú di cư.'),
      road('cs_fire_root', 'herb', 'Dưới gốc cây bao báp có một rễ hỏa linh đỏ thắm.'),
      road('cs_totem', 'clue', 'Một cột vật tổ khắc hình mặt trời chỉ về phía một hang tổ tiên.'),
      road('cs_red_dusk', 'omen', 'Hoàng hôn đỏ như lửa, hỏa khí trong đan điền khẽ bùng lên.')
    ]
  }),
  thunder_plain: Object.freeze({
    code: 'thunder_plain',
    terrainVi: 'Bình nguyên sấm sét, thác lớn và núi đá lôi điểu',
    biome: 'storm_plain',
    specialtyVi: 'Lôi tinh, chim sấm và kiếm ý tôi luyện',
    dangerFactor: 1.2,
    celestialAffinity: ['heavenly_thunder'],
    seasons: Object.freeze({
      spring: season(0.05, 0.02, 1.05, 0, 2, 'Sấm xuân rền vang, cỏ non mọc sau mỗi cơn mưa'),
      summer: season(0.06, 0.03, 1.2, 1, 2, 'Giông bão mỗi chiều, lôi quang xé ngang trời'),
      autumn: season(0.03, 0.02, 1.05, 0, 1, 'Thác lớn đổ ầm, hơi nước bay trắng trời'),
      winter: season(0.01, 0.02, 0.95, -1, 0, 'Trời quang lạnh, tuyết phủ đỉnh núi lôi điểu')
    }),
    roadEvents: [
      road('tp_struck_rider', 'rescue', 'Một kỵ mã bị sét đánh ngã, ngươi vận khí giúp y tỉnh lại.'),
      road('tp_storm_chaser', 'npc', 'Một tu sĩ đứng giữa đồng hứng lôi kiếp nhỏ để luyện thể.'),
      road('tp_thunder_grass', 'herb', 'Một bụi lôi tâm thảo cháy xém vẫn còn sống bên vết sét.'),
      road('tp_feather_map', 'clue', 'Một chiếc lông chim sấm khắc đường dẫn tới tổ lôi điểu cổ.'),
      road('tp_lightning', 'omen', 'Tia sét đánh xuống cách ngươi trăm bước, kiếm ý chợt sáng tỏ.')
    ]
  }),
  feathered_serpent: Object.freeze({
    code: 'feathered_serpent',
    terrainVi: 'Rừng mưa thiêng, kim tự tháp đá và thành mây',
    biome: 'rainforest',
    specialtyVi: 'Lông vũ thần điểu, dược thảo rừng mưa và đá lịch cổ',
    dangerFactor: 1.15,
    celestialAffinity: ['azure_dragon', 'purple_qi'],
    seasons: Object.freeze({
      spring: season(0.04, 0.03, 1.05, 1, 1, 'Sương mù rừng mưa bốc lên từ tán lá'),
      summer: season(0.03, 0.04, 1.15, 1, 0, 'Mưa rừng xối xả, dây leo mọc trong một đêm'),
      autumn: season(0.05, 0.03, 1.0, 0, 1, 'Đàn chim rực rỡ bay về tháp đá'),
      winter: season(0.04, 0.02, 0.95, -1, 1, 'Mùa khô, đường rừng lộ ra những bậc đá cổ')
    }),
    roadEvents: [
      road('fs_snakebite', 'rescue', 'Một người hái thuốc bị rắn cắn, ngươi hút độc và băng bó cho y.'),
      road('fs_jungle_sage', 'npc', 'Một hiền giả đeo mặt nạ lông vũ đi ngược về phía thành mây.'),
      road('fs_vine_herb', 'herb', 'Một dây linh đằng rủ xuống, quả chín đỏ mọng.'),
      road('fs_calendar_stone', 'clue', 'Một phiến đá lịch cổ chỉ ngày mở cửa một ngôi đền bị rừng nuốt.'),
      road('fs_serpent_cloud', 'omen', 'Một dải mây hình rắn lông vũ lượn qua trên tán rừng.')
    ]
  }),
  primordial_wilds: Object.freeze({
    code: 'primordial_wilds',
    terrainVi: 'Hoang nguyên đá đỏ, hẻm vực và thạch trụ hồng hoang',
    biome: 'badlands',
    specialtyVi: 'Thú cổ hồng hoang, tinh thạch và sức mạnh nguyên thủy',
    dangerFactor: 1.35,
    celestialAffinity: ['blood_moon', 'heavenly_thunder'],
    seasons: Object.freeze({
      spring: season(0.03, 0.03, 1.1, 1, 0, 'Lũ quét qua hẻm vực, đá đỏ lấp lánh nước'),
      summer: season(0.02, 0.04, 1.25, 2, 0, 'Nắng đốt đá đỏ, thú cổ rời hang tìm nước'),
      autumn: season(0.04, 0.04, 1.15, 1, 1, 'Gió lớn hú qua thạch trụ như tiếng gầm thái cổ'),
      winter: season(0.05, 0.03, 1.05, 0, 1, 'Sương giá trắng xóa trên hoang nguyên đá')
    }),
    roadEvents: [
      road('pw_trapped_miner', 'rescue', 'Một thợ đào tinh thạch bị kẹt dưới đá lở, ngươi nhấc đá cứu y.'),
      road('pw_beast_tamer', 'npc', 'Một người thuần thú dắt theo một con cự thú non đi ngang.'),
      road('pw_rock_herb', 'herb', 'Trong khe đá đỏ mọc một khóm thạch linh chi.'),
      road('pw_fossil_map', 'clue', 'Một hóa thạch khổng lồ lộ ra, trên xương có vết khắc chỉ đường tới hang thái cổ.'),
      road('pw_ancient_roar', 'omen', 'Tiếng gầm thái cổ vọng từ lòng đất, khí huyết sôi trào.')
    ]
  }),
  endless_night: Object.freeze({
    code: 'endless_night',
    terrainVi: 'Vực băng vĩnh dạ, vách băng long và biển tối',
    biome: 'polar_abyss',
    specialtyVi: 'Băng long, hàn tinh và bí cảnh vĩnh dạ',
    dangerFactor: 1.4,
    celestialAffinity: ['blood_moon', 'nine_stars'],
    seasons: Object.freeze({
      spring: season(0.04, 0.03, 1.15, 1, 1, 'Bình minh ngắn ngủi, băng trôi va nhau rền vang'),
      summer: season(0.03, 0.03, 1.05, 0, 1, 'Mặt trời không lặn, ánh sáng bạc trên vực băng'),
      autumn: season(0.05, 0.04, 1.2, 1, 1, 'Màn đêm trở lại, gió hàn xé da thịt'),
      winter: season(0.06, 0.05, 1.3, 2, 2, 'Vĩnh dạ bao trùm, chỉ còn sao trời và băng long ngủ say')
    }),
    roadEvents: [
      road('en_frostbitten', 'rescue', 'Một tu sĩ tê cóng giữa vực băng, ngươi truyền hỏa khí giữ mạng y.'),
      road('en_ice_walker', 'npc', 'Một bóng người đi trên mặt băng, không để lại dấu chân.'),
      road('en_frost_crystal', 'herb', 'Một nhánh hàn linh thảo mọc trên vách băng long.'),
      road('en_frozen_scroll', 'clue', 'Trong khối băng có một quyển trục cổ ghi lối vào bí cảnh vĩnh dạ.'),
      road('en_dragon_breath', 'omen', 'Hơi thở băng long phả lên từ vực sâu, thức hải lạnh mà sáng.')
    ]
  })
});

/** Default profile for unknown continents (old saves, new cities without a profile). */
const FALLBACK_CONTINENT = 'central_earth';

/** Celestial phenomenon modifiers; doubled (exp/loot) or amplified (ambush) on a continent's affinity list. */
const CELESTIAL_MODS = Object.freeze({
  nine_stars: { exp: 0.06, loot: 0.01, ambush: 1.0, flavorVi: 'Cửu tinh thẳng hàng, linh khí cộng hưởng' },
  qi_tide: { exp: 0.05, loot: 0.0, ambush: 0.9, flavorVi: 'Linh khí triều tịch dâng trào' },
  blood_moon: { exp: 0.0, loot: 0.04, ambush: 1.25, flavorVi: 'Huyết nguyệt treo cao, kỳ bảo và hiểm họa cùng thức' },
  azure_dragon: { exp: 0.02, loot: 0.02, ambush: 0.95, flavorVi: 'Thanh long lướt qua, sóng nước dạt dào long khí' },
  heavenly_thunder: { exp: 0.05, loot: 0.01, ambush: 1.1, flavorVi: 'Thiên lôi giáng thế, tôi luyện đạo tâm' },
  purple_qi: { exp: 0.04, loot: 0.02, ambush: 0.9, flavorVi: 'Tử khí đông lai, mây tím phủ đất lành' }
});

/** A few solar terms nudge the roads: insects wake, solstices swell yin/yang, frost thins the beasts. */
const SOLAR_TERM_MODS = Object.freeze({
  'Kinh Trập': { exp: 0.0, loot: 0.0, ambush: 1.1 },
  'Hạ Chí': { exp: 0.03, loot: 0.0, ambush: 1.0 },
  'Đông Chí': { exp: 0.03, loot: 0.01, ambush: 1.0 },
  'Thanh Minh': { exp: 0.02, loot: 0.01, ambush: 0.95 },
  'Sương Giáng': { exp: 0.0, loot: 0.0, ambush: 0.9 }
});

const round3 = (value) => Math.round(value * 1000) / 1000;
const capTo = (value, { min, max }) => round3(Math.min(max, Math.max(min, value)));

/** Regional profile of a continent code, falling back to Central Earth for unknown codes. */
export function getRegionalProfile(continentCode) {
  return REGIONAL_PROFILES[continentCode] ?? REGIONAL_PROFILES[FALLBACK_CONTINENT];
}

function resolveCity(city) {
  if (city && typeof city === 'object') return city;
  return findCity(Number(city)) ?? null;
}

function resolveClock(state) {
  const clock = state?.clock ?? {};
  const month = Number.isFinite(Number(clock.month)) && Number(clock.month) >= 1 ? Math.trunc(Number(clock.month)) : 1;
  const day = Number.isFinite(Number(clock.day)) && Number(clock.day) >= 1 ? Math.trunc(Number(clock.day)) : 1;
  const dayIndex = Number.isFinite(Number(clock.dayIndex)) ? Math.max(0, Math.trunc(Number(clock.dayIndex))) : 0;
  return { month, day, dayIndex };
}

/**
 * Deterministic, capped atmosphere modifiers for a city on the current day.
 * Pure: reads only `state.clock` and static data; never mutates state or consumes RNG.
 * @returns {{ continent: string, seasonKey: string, solarTermVi: string, celestialCode: string,
 *   expMult: number, rareLootChanceBonus: number, ambushRiskMult: number,
 *   strollWeights: { beast: number, epiphany: number }, dangerFactor: number,
 *   encounterFlavor: { code: string, textVi: string }, roadEvents: ReadonlyArray<object> }}
 */
export function getAtmosphereModifiers(state, city) {
  const resolved = resolveCity(city);
  const profile = getRegionalProfile(resolved?.continent);
  const { month, day, dayIndex } = resolveClock(state);
  const seasonKey = SEASON_KEYS.includes(getSeason(month).key) ? getSeason(month).key : 'spring';
  const seasonMod = profile.seasons[seasonKey];
  const solarTermVi = getSolarTerm({ month, day }) ?? '';
  const termMod = SOLAR_TERM_MODS[solarTermVi] ?? { exp: 0, loot: 0, ambush: 1 };
  const celestial = getCelestialPhenomenon(dayIndex);
  const celestialMod = CELESTIAL_MODS[celestial.code] ?? { exp: 0, loot: 0, ambush: 1, flavorVi: '' };
  const affinity = profile.celestialAffinity.includes(celestial.code) ? 2 : 1;

  const expMult = capTo(1 + seasonMod.exp + termMod.exp + celestialMod.exp * affinity, ATMOSPHERE_CAPS.expMult);
  const rareLootChanceBonus = capTo(seasonMod.loot + termMod.loot + celestialMod.loot * affinity, ATMOSPHERE_CAPS.rareLootChanceBonus);
  const celestialAmbush = affinity > 1 ? 1 + (celestialMod.ambush - 1) * 1.5 : celestialMod.ambush;
  const ambushRiskMult = capTo(profile.dangerFactor * seasonMod.ambush * termMod.ambush * celestialAmbush, ATMOSPHERE_CAPS.ambushRiskMult);

  const clampWeight = (value) => Math.max(-3, Math.min(3, Math.trunc(value)));
  const flavorParts = [seasonMod.weatherVi, celestialMod.flavorVi].filter(Boolean);
  if (SOLAR_TERM_MODS[solarTermVi]) flavorParts.push(`tiết ${solarTermVi}`);
  return {
    continent: profile.code,
    seasonKey,
    solarTermVi,
    celestialCode: celestial.code,
    expMult,
    rareLootChanceBonus,
    ambushRiskMult,
    strollWeights: { beast: clampWeight(seasonMod.beast), epiphany: clampWeight(seasonMod.epiphany) },
    dangerFactor: profile.dangerFactor,
    encounterFlavor: {
      code: `${profile.code}.${seasonKey}.${celestial.code}`,
      textVi: `${flavorParts.join('; ')}.`
    },
    roadEvents: profile.roadEvents
  };
}
