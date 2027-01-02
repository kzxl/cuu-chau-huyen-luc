/** Pure bestiary data: 7 biomes, volcanic variant, 21 monster families, and 16 signature wild lairs across 11 continents. */
import { CITIES, WORLD_CANVAS, findCity } from '../core/world-data.js';

export const BIOMES = {
  forest: {
    code: 'forest',
    nameVi: 'Rừng Sâu Cổ Lâm',
    quickLabelVi: 'Rừng lân cận',
    element: 'mộc',
    mapElement: 'jade',
    descVi: 'Tán cây rậm che trời, đầy linh thảo và bầy dã thú ẩn mình trong sương lá.',
    primaryDropIds: [45, 46, 51, 47],
    nodeDropIds: [5, 29, 8, 33],
  },
  mountain: {
    code: 'mountain',
    nameVi: 'Linh Sơn Hiểm Nhai',
    quickLabelVi: 'Núi lân cận',
    element: 'thổ',
    mapElement: 'gold',
    descVi: 'Vách đá dựng đứng tụ linh khoáng, nơi nham thú và thạch yêu trấn giữ hang sâu.',
    primaryDropIds: [45, 46, 48],
    nodeDropIds: [13, 31, 16],
  },
  swamp: {
    code: 'swamp',
    nameVi: 'Đầm Độc Chướng Trạch',
    quickLabelVi: 'Đầm lân cận',
    element: 'thủy',
    mapElement: 'violet',
    descVi: 'Mặt nước đen đặc sương độc quanh năm, sinh sôi độc trùng và thủy mãng.',
    primaryDropIds: [45, 47, 46],
    nodeDropIds: [5, 25, 32],
  },
  snow: {
    code: 'snow',
    nameVi: 'Băng Nguyên Tuyết Sơn',
    quickLabelVi: 'Tuyết nguyên',
    element: 'thủy',
    mapElement: 'azure',
    descVi: 'Gió bấc cắt da phủ trắng núi đồi, ẩn chứa hàn thú và băng tinh nghìn năm.',
    primaryDropIds: [45, 46, 53],
    nodeDropIds: [15, 31, 13],
  },
  desert: {
    code: 'desert',
    nameVi: 'Đại Mạc Huyết Sa',
    quickLabelVi: 'Sa mạc lân cận',
    element: 'kim',
    mapElement: 'gold',
    descVi: 'Cát vàng cuộn sát khí ngày nóng đêm buốt, trùng thú thiết giáp vùi mình dưới cồn.',
    primaryDropIds: [45, 49, 46],
    nodeDropIds: [32, 14, 13],
  },
  thunder: {
    code: 'thunder',
    nameVi: 'Lôi Nguyên Cấm Trạch',
    quickLabelVi: 'Lôi nguyên',
    element: 'lôi',
    mapElement: 'violet',
    descVi: 'Sấm sét giáng xuống quanh năm, yêu thú mang điện quang cực kỳ hung hãn.',
    primaryDropIds: [45, 46, 54],
    nodeDropIds: [13, 14, 33],
  },
  coast: {
    code: 'coast',
    nameVi: 'Hải Đảo San Hô',
    quickLabelVi: 'Bờ biển lân cận',
    element: 'thủy',
    mapElement: 'azure',
    descVi: 'Sóng vỗ rạn đá sắc, hải thú và giao xà tranh nhau vùng nước linh khí.',
    primaryDropIds: [45, 50, 46],
    nodeDropIds: [4, 30, 9],
  },
};

export const VOLCANIC_CITY_IDS = new Set([11, 35, 58, 63, 74, 85, 112, 134, 148]);

const CITY_BIOME_OVERRIDE = {
  // Home continent explicit overrides
  6: 'coast', 11: 'mountain', 12: 'swamp', 13: 'coast', 14: 'mountain', 15: 'mountain',
  17: 'coast', 18: 'mountain', 19: 'desert', 20: 'forest', 21: 'desert', 22: 'desert',
  23: 'snow', 24: 'desert', 25: 'snow', 26: 'snow', 27: 'forest', 28: 'coast',
  29: 'coast', 30: 'coast', 31: 'coast', 32: 'forest', 33: 'swamp', 34: 'forest',
  35: 'mountain', 36: 'mountain', 37: 'snow', 38: 'thunder', 39: 'desert', 40: 'mountain',
  41: 'coast', 42: 'swamp', 46: 'forest', 47: 'coast', 48: 'snow', 49: 'desert', 50: 'forest',
  // Outer continents explicit overrides
  51: 'snow', 52: 'desert', 53: 'snow', 54: 'forest', 55: 'mountain', 56: 'forest',
  57: 'swamp', 58: 'mountain', 59: 'coast', 60: 'coast',
  61: 'snow', 62: 'snow', 63: 'mountain', 64: 'mountain', 67: 'mountain', 69: 'mountain',
  72: 'coast', 73: 'coast', 74: 'mountain', 75: 'coast', 76: 'desert', 77: 'desert',
  78: 'desert', 79: 'desert', 80: 'desert', 81: 'mountain', 85: 'mountain', 86: 'coast',
  87: 'forest', 88: 'coast', 89: 'snow', 91: 'desert', 93: 'thunder', 95: 'coast',
  96: 'thunder', 97: 'mountain', 98: 'thunder', 99: 'forest', 100: 'snow', 101: 'coast',
  102: 'forest', 104: 'mountain', 105: 'swamp', 106: 'desert', 108: 'desert', 109: 'coast',
  111: 'coast', 112: 'mountain', 113: 'snow', 114: 'snow', 116: 'swamp', 117: 'forest',
  118: 'desert', 119: 'coast', 120: 'desert', 121: 'forest', 122: 'thunder', 123: 'coast',
  125: 'forest', 126: 'coast', 127: 'coast', 128: 'mountain', 129: 'coast', 132: 'mountain',
  133: 'snow', 134: 'mountain', 135: 'snow', 136: 'forest', 137: 'coast', 138: 'snow',
  139: 'thunder', 140: 'coast', 141: 'forest', 142: 'forest', 143: 'snow', 144: 'coast',
  145: 'coast', 146: 'forest', 147: 'mountain', 148: 'mountain', 149: 'forest', 150: 'desert',
  151: 'desert', 152: 'forest', 153: 'mountain', 154: 'forest', 155: 'snow', 156: 'desert',
  157: 'desert', 158: 'desert', 159: 'forest', 160: 'mountain', 161: 'desert', 162: 'coast',
  163: 'swamp', 164: 'coast',
};

const REGION_BIOME_DEFAULT = [
  [/Cực Bắc|Vĩnh Dạ|Bắc Cương|U Châu|Côn Lôn/, 'snow'],
  [/Lôi Vực|Lôi Nguyên/, 'thunder'],
  [/Tinh Sa|Tây Vực|Lương Châu|Tu La|Hồng Hoang/, 'desert'],
  [/Đông Hải|Viễn Đông|Nam Minh|Bồng Lai|Giang Đông|Thanh Châu/, 'coast'],
  [/Thục Vực|Ích Châu|Tịnh Châu/, 'mountain'],
  [/Cửu U/, 'swamp'],
  [/Nam Hoang|Vũ Xà|Phạm Âm|Xích Dương|Vụ Ẩn/, 'forest'],
];

export function biomeCodeOfCity(cityOrId) {
  const city = typeof cityOrId === 'object' && cityOrId ? cityOrId : findCity(cityOrId);
  if (!city) return 'forest';
  const override = CITY_BIOME_OVERRIDE[Number(city.id)];
  if (override) return override;
  const hay = `${city.regionVi ?? ''} ${city.continent ?? ''}`;
  for (const [re, code] of REGION_BIOME_DEFAULT) {
    if (re.test(hay)) return code;
  }
  return 'forest';
}

export function biomeOfCity(cityOrId) {
  const city = typeof cityOrId === 'object' && cityOrId ? cityOrId : findCity(cityOrId);
  const code = biomeCodeOfCity(city);
  const base = BIOMES[code] || BIOMES.forest;
  const isVolcanic = Boolean(city && VOLCANIC_CITY_IDS.has(Number(city.id)));
  if (!isVolcanic) {
    return { ...base, isVolcanic: false };
  }
  return {
    ...base,
    nameVi: 'Hỏa Sơn Dung Nham',
    quickLabelVi: 'Hỏa sơn lân cận',
    element: 'hỏa',
    mapElement: 'crimson',
    isVolcanic: true,
    primaryDropIds: [45, 46, 52, 48],
    nodeDropIds: [14, 13, 31],
  };
}

/** Trees, ghosts, and shelled insects leave no meat behind. */
export const MEATLESS_FAMILIES = new Set(['ancient_treant', 'miasma_wraith', 'white_tiger_shade', 'venom_spider', 'sand_scorpion', 'gold_beetle']);

export const MONSTER_FAMILIES = [
  // Forest (3)
  {
    code: 'azure_wolf', biome: 'forest', element: 'mộc',
    minion: { nameVi: 'Thanh Lang', glyph: '狼' },
    elite: { nameVi: 'Huyết Nhãn Lang', glyph: '豺' },
    boss: { nameVi: 'Thanh Lang Vương', glyph: '王' },
    dropIds: [45, 46], loreVi: 'Đàn sói xanh săn theo bầy dưới bóng rừng sâu, rất khó đối phó nếu không có đòn diện rộng.',
  },
  {
    code: 'venom_spider', biome: 'forest', element: 'mộc',
    minion: { nameVi: 'Độc Chu', glyph: '蛛' },
    elite: { nameVi: 'Tử Văn Nhện', glyph: '蠱' },
    boss: { nameVi: 'Thiên Chu Yêu Mẫu', glyph: '母' },
    dropIds: [45, 47], loreVi: 'Nhện độc chăng tơ giữa kẽ cây cổ thụ, chứa túi độc quý cho đan sư.',
  },
  {
    code: 'ancient_treant', biome: 'forest', element: 'mộc',
    minion: { nameVi: 'Mộc Khôi', glyph: '木' },
    elite: { nameVi: 'Cổ Mộc Tinh', glyph: '樹' },
    boss: { nameVi: 'Thụ Yêu Trưởng Lão', glyph: '森' },
    dropIds: [51, 46], loreVi: 'Cây cổ thụ hấp linh khí hàng trăm năm mà hóa hình, sợ nhất Kim và Hỏa.',
  },
  // Mountain (3)
  {
    code: 'stone_ape', biome: 'mountain', element: 'thổ',
    minion: { nameVi: 'Thạch Hầu', glyph: '猴' },
    elite: { nameVi: 'Thiết Bối Viên', glyph: '猿' },
    boss: { nameVi: 'Bạch Hầu Sơn Vương', glyph: '霸' },
    dropIds: [45, 48], loreVi: 'Đàn vượn đá ném thạch phiến từ vách cao, thân hình rắn như sắt.',
  },
  {
    code: 'crag_rhino', biome: 'mountain', element: 'thổ',
    minion: { nameVi: 'Nham Thử', glyph: '鼠' },
    elite: { nameVi: 'Nham Giáp Tê', glyph: '犀' },
    boss: { nameVi: 'Địa Mạch Cự Tê', glyph: '嶽' },
    dropIds: [48, 46], loreVi: 'Tê giác khoác giáp đá, xông thẳng phá vỡ trận tuyến kẻ khinh địch.',
  },
  {
    code: 'golden_roc', biome: 'mountain', element: 'kim',
    minion: { nameVi: 'Sơn Ưng', glyph: '鷹' },
    elite: { nameVi: 'Kim Sí Điêu', glyph: '鵰' },
    boss: { nameVi: 'Thiên Bằng Điêu Vương', glyph: '鵬' },
    dropIds: [46, 52], loreVi: 'Chim săn cánh vàng lượn trên đỉnh núi, móng vuốt sắc như kiếm phôi.',
  },
  // Swamp (3)
  {
    code: 'poison_toad', biome: 'swamp', element: 'thủy',
    minion: { nameVi: 'Độc Thiềm', glyph: '蟾' },
    elite: { nameVi: 'Tam Túc Thiềm', glyph: '蛙' },
    boss: { nameVi: 'Cửu Độc Thiềm Vương', glyph: '毒' },
    dropIds: [47, 45], loreVi: 'Cóc độc ẩn dưới bèo lầy, phun sương tím gây choáng váng kinh mạch.',
  },
  {
    code: 'black_python', biome: 'swamp', element: 'thủy',
    minion: { nameVi: 'Hắc Xà', glyph: '蛇' },
    elite: { nameVi: 'Hắc Thủy Mãng', glyph: '蟒' },
    boss: { nameVi: 'Cửu U Độc Giao', glyph: '蛟' },
    dropIds: [47, 46], loreVi: 'Mãng xà đen tuyền lướt không tiếng động trên mặt đầm chướng khí.',
  },
  {
    code: 'miasma_wraith', biome: 'swamp', element: 'thủy',
    minion: { nameVi: 'Chướng Quỷ', glyph: '鬼' },
    elite: { nameVi: 'Âm Trạch Linh', glyph: '陰' },
    boss: { nameVi: 'U Minh Trạch Chủ', glyph: '冥' },
    dropIds: [47, 51], loreVi: 'Oán khí tụ từ đầm lầy lâu năm, dễ bị Thổ và Lôi khắc chế.',
  },
  // Snow (3)
  {
    code: 'snow_wolf', biome: 'snow', element: 'thủy',
    minion: { nameVi: 'Tuyết Lang', glyph: '狼' },
    elite: { nameVi: 'Hàn Sương Lang', glyph: '寒' },
    boss: { nameVi: 'Bắc Minh Lang Hoàng', glyph: '皇' },
    dropIds: [45, 53], loreVi: 'Sói tuyết hòa mình vào bão trắng, săn mồi theo đội hình bao vây.',
  },
  {
    code: 'ice_bear', biome: 'snow', element: 'thủy',
    minion: { nameVi: 'Băng Miêu', glyph: '豹' },
    elite: { nameVi: 'Băng Hùng', glyph: '熊' },
    boss: { nameVi: 'Hàn Uyên Cự Hùng', glyph: '嶽' },
    dropIds: [45, 46, 53], loreVi: 'Gấu băng to lớn trấn giữ hang sâu cực Bắc, da dày chịu lạnh ngàn năm.',
  },
  {
    code: 'frost_wyrm', biome: 'snow', element: 'thủy',
    minion: { nameVi: 'Băng Tích', glyph: '蜥' },
    elite: { nameVi: 'Hàn Giao', glyph: '蛟' },
    boss: { nameVi: 'Vĩnh Dạ Băng Long', glyph: '龍' },
    dropIds: [53, 46], loreVi: 'Vảy băng phản chiếu ánh cực quang, giá trị cực cao với đan sư Kim Đan.',
  },
  // Desert (3)
  {
    code: 'sand_scorpion', biome: 'desert', element: 'kim',
    minion: { nameVi: 'Sa Hạt', glyph: '蠍' },
    elite: { nameVi: 'Kim Sa Hạt', glyph: '蟲' },
    boss: { nameVi: 'Huyết Sa Hạt Vương', glyph: '王' },
    dropIds: [49, 47], loreVi: 'Bọ cạp cát vàng vùi mình dưới bão, giáp cứng ánh kim sa.',
  },
  {
    code: 'gold_beetle', biome: 'desert', element: 'kim',
    minion: { nameVi: 'Thiết Trùng', glyph: '甲' },
    elite: { nameVi: 'Kim Giáp Trùng', glyph: '蟲' },
    boss: { nameVi: 'Lưu Sa Trùng Mẫu', glyph: '母' },
    dropIds: [49, 45], loreVi: 'Bầy trùng giáp vàng trồi lên theo từng đợt sóng cát.',
  },
  {
    code: 'white_tiger_shade', biome: 'desert', element: 'kim',
    minion: { nameVi: 'Sát Hồn', glyph: '煞' },
    elite: { nameVi: 'Huyết Bào Hổ', glyph: '虎' },
    boss: { nameVi: 'Bạch Hổ Sát Hồn', glyph: '魔' },
    dropIds: [46, 49], loreVi: 'Tàn hồn sát khí vùng hoang mạc cổ, cực mạnh khi đơn đả độc đấu.',
  },
  // Thunder (3)
  {
    code: 'thunder_panther', biome: 'thunder', element: 'lôi',
    minion: { nameVi: 'Lôi Báo', glyph: '豹' },
    elite: { nameVi: 'Tử Điện Báo', glyph: '電' },
    boss: { nameVi: 'Lôi Ảnh Báo Vương', glyph: '雷' },
    dropIds: [45, 54], loreVi: 'Lao đi như tia chớp giữa đầm sét, lông găm tia điện mảnh.',
  },
  {
    code: 'storm_ox', biome: 'thunder', element: 'lôi',
    minion: { nameVi: 'Dã Ngưu', glyph: '牛' },
    elite: { nameVi: 'Lôi Giác Ngưu', glyph: '犇' },
    boss: { nameVi: 'Lôi Giác Dã Ngưu Vương', glyph: '尊' },
    dropIds: [46, 54], loreVi: 'Cặp sừng thu lôi đình chín tầng trời, mỗi cú húc rung chuyển đại địa.',
  },
  {
    code: 'thunder_bird', biome: 'thunder', element: 'lôi',
    minion: { nameVi: 'Điện Nha', glyph: '烏' },
    elite: { nameVi: 'Lôi Điểu', glyph: '鳥' },
    boss: { nameVi: 'Thiên Lôi Điểu Vương', glyph: '鳳' },
    dropIds: [54, 46], loreVi: 'Vũ cánh rơi ra Lôi Vũ — báu vật vẽ phù hộ mạch độ kiếp.',
  },
  // Coast (3)
  {
    code: 'iron_crab', biome: 'coast', element: 'thủy',
    minion: { nameVi: 'Thiết Giải', glyph: '蟹' },
    elite: { nameVi: 'Thiết Giáp Giải', glyph: '甲' },
    boss: { nameVi: 'Hải Uyên Cự Giải', glyph: '霸' },
    dropIds: [50, 48], loreVi: 'Cua giáp sắt bò lên bờ mỗi con nước lớn, càng kẹp gãy đao phàm.',
  },
  {
    code: 'demon_fish', biome: 'coast', element: 'thủy',
    minion: { nameVi: 'Quỷ Ngư', glyph: '魚' },
    elite: { nameVi: 'Nanh Hải Yêu', glyph: '鮫' },
    boss: { nameVi: 'Kình Ngư Hải Bá', glyph: '鯨' },
    dropIds: [50, 45], loreVi: 'Đàn cá quỷ răng nhọn rình rập quanh rạn san hô.',
  },
  {
    code: 'sea_serpent', biome: 'coast', element: 'thủy',
    minion: { nameVi: 'Thủy Xà', glyph: '蛇' },
    elite: { nameVi: 'Hải Giao', glyph: '蛟' },
    boss: { nameVi: 'Bích Hải Na Già', glyph: '龍' },
    dropIds: [50, 46], loreVi: 'Giao xà biển sâu canh giữ hang ngọc cổ, khắc chế Hỏa mạnh.',
  },
];

export function familiesForBiome(biomeCode) {
  const list = MONSTER_FAMILIES.filter((f) => f.biome === biomeCode);
  return list.length > 0 ? list : MONSTER_FAMILIES.slice(0, 3);
}

/** Signature wild lairs across all 11 continents, anchored near existing cities with independent Fog. */
export const WILD_LAIRS = [
  // 5 on central_earth
  { id: 1, code: 'lair_van_yeu_lam', nameVi: 'Vạn Yêu Cổ Lâm', anchorCityId: 20, continent: 'central_earth', biome: 'forest', element: 'mộc', minRealmTier: 1, danger: 2, rank: 'D', dx: -16, dy: -18, bossNameVi: 'Vạn Yêu Cổ Viên', bossGlyph: '猿', familyCode: 'ancient_treant', dropIds: [45, 51, 55], loreVi: 'Tán rừng cổ thụ sâu nhất Nam Hoang, nơi linh viên nghìn năm thống lĩnh bầy yêu.' },
  { id: 2, code: 'lair_bach_ho_quat', nameVi: 'Bạch Hổ Sát Quật', anchorCityId: 39, continent: 'central_earth', biome: 'desert', element: 'kim', minRealmTier: 2, danger: 4, rank: 'B', dx: 18, dy: -14, bossNameVi: 'Bạch Hổ Sát Hồn', bossGlyph: '虎', familyCode: 'white_tiger_shade', dropIds: [49, 46, 55], loreVi: 'Hang sát khí dưới cát đỏ Tu La, tàn hồn bạch hổ trấn thủ tinh huyết.' },
  { id: 3, code: 'lair_u_minh_trach', nameVi: 'U Minh Độc Trạch', anchorCityId: 33, continent: 'central_earth', biome: 'swamp', element: 'thủy', minRealmTier: 2, danger: 3, rank: 'C', dx: -18, dy: 14, bossNameVi: 'Hắc Thủy Độc Mãng', bossGlyph: '蟒', familyCode: 'black_python', dropIds: [47, 46, 55], loreVi: 'Vùng đầm đen đặc chướng khí giáp Cửu U, độc mãng cuộn quanh gốc cổ mộc.' },
  { id: 4, code: 'lair_tuyet_hai_sao', nameVi: 'Tuyết Hải Hàn Sào', anchorCityId: 37, continent: 'central_earth', biome: 'snow', element: 'thủy', minRealmTier: 2, danger: 3, rank: 'C', dx: 16, dy: 14, bossNameVi: 'Hàn Uyên Băng Hùng', bossGlyph: '熊', familyCode: 'ice_bear', dropIds: [53, 45, 55], loreVi: 'Động băng giữa bão tuyết cực Bắc, nơi đàn sói tuyết và gấu băng tụ hội.' },
  { id: 5, code: 'lair_cuu_tieu_loi', nameVi: 'Cửu Tiêu Lôi Cốc', anchorCityId: 38, continent: 'central_earth', biome: 'thunder', element: 'lôi', minRealmTier: 2, danger: 4, rank: 'B', dx: -16, dy: 16, bossNameVi: 'Lôi Giác Dã Ngưu Vương', bossGlyph: '犇', familyCode: 'storm_ox', dropIds: [54, 46, 55], loreVi: 'Hẻm sét không ngừng đánh xuống, đàn dã ngưu hấp thu lôi quang.' },
  // 11 across all 10 overseas continents
  { id: 6, code: 'lair_far_north_mammoth', nameVi: 'Ma Tượng Tuyết Sào', anchorCityId: 61, continent: 'far_north', biome: 'snow', element: 'thủy', minRealmTier: 2, danger: 4, rank: 'B', dx: -18, dy: 14, bossNameVi: 'Băng Nguyên Cự Tượng', bossGlyph: '象', familyCode: 'ice_bear', dropIds: [53, 46, 55], loreVi: 'Nghĩa địa băng dưới dải cực quang, cự tượng cổ đại thức giấc mỗi mùa đông.' },
  { id: 7, code: 'lair_far_north_volcano', nameVi: 'Băng Hỏa Dung Nham Quật', anchorCityId: 63, continent: 'far_north', biome: 'mountain', element: 'hỏa', minRealmTier: 3, danger: 5, rank: 'A', dx: -14, dy: -16, bossNameVi: 'Xích Viêm Nham Tê', bossGlyph: '犀', familyCode: 'crag_rhino', dropIds: [52, 48, 55], loreVi: 'Miệng hỏa sơn phun khói trắng giữa tuyết phủ, sinh ra Hỏa Tinh Hạch cực hiếm.' },
  { id: 8, code: 'lair_sacred_lion', nameVi: 'Thạch Sư Cổ Sơn', anchorCityId: 69, continent: 'sacred_chant', biome: 'mountain', element: 'thổ', minRealmTier: 1, danger: 2, rank: 'D', dx: 14, dy: -14, bossNameVi: 'Hồng Ngọc Thạch Sư', bossGlyph: '獅', familyCode: 'stone_ape', dropIds: [48, 46, 55], loreVi: 'Đỉnh núi hồng ngọc hình sư tử ngồi thiền, bầy thạch hầu canh gác cửa động.' },
  { id: 9, code: 'lair_myriad_naga', nameVi: 'Long Vịnh Hải Sào', anchorCityId: 72, continent: 'myriad_isles', biome: 'coast', element: 'thủy', minRealmTier: 1, danger: 3, rank: 'C', dx: 16, dy: 14, bossNameVi: 'Bích Hải Na Già', bossGlyph: '龍', familyCode: 'sea_serpent', dropIds: [50, 46, 55], loreVi: 'Rặng đá ngầm Long Vịnh thông xuống thủy cung cổ của tộc giao xà.' },
  { id: 10, code: 'lair_star_sands', nameVi: 'Lưu Sa Quỷ Thành', anchorCityId: 77, continent: 'star_sands', biome: 'desert', element: 'hỏa', minRealmTier: 2, danger: 3, rank: 'C', dx: 16, dy: -14, bossNameVi: 'Kim Sa Hạt Vương', bossGlyph: '蠍', familyCode: 'sand_scorpion', dropIds: [49, 47, 55], loreVi: 'Phế thành bị cát nuốt nửa thân, đàn bọ cạp kim sa vây kín giếng cổ.' },
  { id: 11, code: 'lair_mist_forest', nameVi: 'Hắc Sâm Ma Lâm', anchorCityId: 87, continent: 'mist_hidden', biome: 'forest', element: 'mộc', minRealmTier: 1, danger: 3, rank: 'C', dx: -16, dy: -14, bossNameVi: 'Hắc Sâm Cổ Mộc Yêu', bossGlyph: '森', familyCode: 'ancient_treant', dropIds: [51, 47, 55], loreVi: 'Rừng thông đen chìm trong sương mù cổ lục, rễ cây quấn lấy di tích chiến sĩ.' },
  { id: 12, code: 'lair_crimson_ape', nameVi: 'Hỏa Nguyên Cổ Viên Quật', anchorCityId: 92, continent: 'crimson_sun', biome: 'forest', element: 'mộc', minRealmTier: 2, danger: 4, rank: 'B', dx: 18, dy: 12, bossNameVi: 'Ngân Bối Cổ Viên', bossGlyph: '猿', familyCode: 'azure_wolf', dropIds: [51, 45, 55], loreVi: 'Vách rừng dưới chân tuyết sơn giữa hỏa nguyên, thủ lĩnh vượn lưng bạc thống trị.' },
  { id: 13, code: 'lair_thunder_bird', nameVi: 'Lôi Điểu Thần Sào', anchorCityId: 96, continent: 'thunder_plain', biome: 'thunder', element: 'lôi', minRealmTier: 2, danger: 4, rank: 'B', dx: -16, dy: -16, bossNameVi: 'Thiên Lôi Điểu Vương', bossGlyph: '鳳', familyCode: 'thunder_bird', dropIds: [54, 46, 55], loreVi: 'Tổ chim khổng lồ treo giữa màn thác sấm, mỗi tiếng kêu rạch nát tầng mây.' },
  { id: 14, code: 'lair_feathered_marsh', nameVi: 'Hắc Hà Độc Đầm', anchorCityId: 105, continent: 'feathered_serpent', biome: 'swamp', element: 'thủy', minRealmTier: 3, danger: 5, rank: 'A', dx: -16, dy: 14, bossNameVi: 'Vũ Xà Độc Giao', bossGlyph: '蛟', familyCode: 'black_python', dropIds: [47, 51, 55], loreVi: 'Khúc sông đen sâu nhất Vũ Xà Lâm Châu, nơi độc giao luyện nội đan ngàn năm.' },
  { id: 15, code: 'lair_primordial_rock', nameVi: 'Xích Nham Cự Thú Sào', anchorCityId: 108, continent: 'primordial_wilds', biome: 'desert', element: 'hỏa', minRealmTier: 2, danger: 3, rank: 'C', dx: 16, dy: 12, bossNameVi: 'Xích Nham Giáp Vương', bossGlyph: '甲', familyCode: 'gold_beetle', dropIds: [49, 48, 55], loreVi: 'Chân tảng đá đỏ đổi màu theo mặt trời, đàn trùng giáp lớn đào hang sâu.' },
  { id: 16, code: 'lair_endless_ice', nameVi: 'Vĩnh Dạ Băng Long Sào', anchorCityId: 113, continent: 'endless_night', biome: 'snow', element: 'thủy', minRealmTier: 3, danger: 5, rank: 'A', dx: 12, dy: -10, bossNameVi: 'Vĩnh Dạ Băng Long', bossGlyph: '龍', familyCode: 'frost_wyrm', dropIds: [53, 46, 55], loreVi: 'Vực băng tối vĩnh hằng cực Nam, huyền thoại nói Băng Long ngủ dưới tầng băng lam.' },
  { id: 17, code: 'lair_ash_glacier', nameVi: 'Tro Băng Hỏa Quật', anchorCityId: 134, continent: 'far_north', biome: 'mountain', element: 'hỏa', minRealmTier: 3, danger: 5, rank: 'A', dx: 16, dy: -14, bossNameVi: 'Tro Băng Viêm Thú', bossGlyph: '焰', familyCode: 'crag_rhino', dropIds: [52, 48, 55], loreVi: 'Dưới sông băng xám, mạch dung nham thở thành từng luồng khói đỏ; Viêm Thú húc vỡ băng mỗi khi cực quang tắt.' },
  { id: 18, code: 'lair_east_wing_storm', nameVi: 'Đông Dực Lôi Động', anchorCityId: 138, continent: 'thunder_plain', biome: 'snow', element: 'lôi', minRealmTier: 3, danger: 4, rank: 'B', dx: -16, dy: -14, bossNameVi: 'Sương Ưng Lôi Dực', bossGlyph: '霆', familyCode: 'ice_bear', dropIds: [53, 54, 55], loreVi: 'Bão tuyết quẩn quanh vách đá như đôi cánh khổng lồ; tiếng sấm trong hang đánh thức Sương Ưng canh giữ lối qua.' },
  { id: 19, code: 'lair_rune_ash_keep', nameVi: 'Cổ Tự Tuyết Quật', anchorCityId: 143, continent: 'mist_hidden', biome: 'snow', element: 'thủy', minRealmTier: 2, danger: 4, rank: 'B', dx: 16, dy: -12, bossNameVi: 'Tuyết Lang Cổ Tự', bossGlyph: '霜', familyCode: 'frost_wyrm', dropIds: [53, 46, 55], loreVi: 'Tàn tự khắc trên vách băng chỉ hiện khi sương rút; Băng Long lượn quanh những nét chữ cổ như đang giữ lời thề.' },
  { id: 20, code: 'lair_obsidian_ridge', nameVi: 'Hắc Diệu Dung Uyên', anchorCityId: 148, continent: 'crimson_sun', biome: 'mountain', element: 'hỏa', minRealmTier: 3, danger: 5, rank: 'A', dx: -14, dy: -16, bossNameVi: 'Hắc Diệu Nham Long', bossGlyph: '燭', familyCode: 'crag_rhino', dropIds: [52, 48, 55], loreVi: 'Sống núi thủy tinh đen rạn nứt vì nhiệt; Nham Long phun tro lửa, biến từng khe sâu thành dòng dung nham.' },
  { id: 21, code: 'lair_emerald_sinkhole', nameVi: 'Bích Tỉnh Xà Huyệt', anchorCityId: 152, continent: 'feathered_serpent', biome: 'forest', element: 'mộc', minRealmTier: 2, danger: 4, rank: 'B', dx: -16, dy: -12, bossNameVi: 'Bích Tỉnh Độc Chu', bossGlyph: '碧', familyCode: 'venom_spider', dropIds: [47, 51, 55], loreVi: 'Rễ cổ thụ đan kín miệng giếng xanh, tơ độc giấu dưới lá mục; Độc Chu chờ con mồi chạm vào mặt nước phát sáng.' },
  { id: 22, code: 'lair_wind_carved_fort', nameVi: 'Phong Thực Sa Huyệt', anchorCityId: 156, continent: 'star_sands', biome: 'desert', element: 'kim', minRealmTier: 2, danger: 3, rank: 'C', dx: 14, dy: -14, bossNameVi: 'Phong Thực Bọ Cạp', bossGlyph: '颶', familyCode: 'sand_scorpion', dropIds: [49, 47, 55], loreVi: 'Gió khoét thành lũy rỗng giữa biển cát, để lộ dấu chân bọ cạp ánh vàng chỉ xuất hiện lúc hoàng hôn.' },
  { id: 23, code: 'lair_ochre_mesa', nameVi: 'Hoàng Thổ Giáp Quật', anchorCityId: 161, continent: 'primordial_wilds', biome: 'desert', element: 'thổ', minRealmTier: 2, danger: 3, rank: 'C', dx: -16, dy: -14, bossNameVi: 'Hoàng Thổ Cổ Trùng', bossGlyph: '坤', familyCode: 'gold_beetle', dropIds: [49, 48, 55], loreVi: 'Mặt bàn đất son rung lên theo nhịp đào bới; Cổ Trùng đội lớp giáp hóa thạch trồi khỏi lòng mesa khi trời chuyển giông.' },
  { id: 24, code: 'lair_bird_song_isle', nameVi: 'Thiên Điểu Hải Động', anchorCityId: 164, continent: 'myriad_isles', biome: 'coast', element: 'thủy', minRealmTier: 2, danger: 3, rank: 'C', dx: 14, dy: -14, bossNameVi: 'Bích Hải Giao Vương', bossGlyph: '潮', familyCode: 'sea_serpent', dropIds: [50, 46, 55], loreVi: 'Tiếng chim đảo vọng vào hang triều xanh; mỗi đợt nước rút để lại vảy giao lấp lánh quanh cửa động.' },
];

const LAIR_BY_ID = new Map(WILD_LAIRS.map((l) => [String(l.id), l]));
const LAIR_BY_CODE = new Map(WILD_LAIRS.map((l) => [l.code, l]));

export function findWildLair(idOrCode) {
  if (idOrCode === null || idOrCode === undefined) return null;
  const key = String(idOrCode).trim();
  return LAIR_BY_ID.get(key) ?? LAIR_BY_CODE.get(key) ?? null;
}

export function wildLairsNearCity(cityId) {
  const id = Number(cityId);
  return WILD_LAIRS.filter((l) => Number(l.anchorCityId) === id);
}

export function wildLairWorldPosition(lair) {
  const anchor = findCity(lair?.anchorCityId) ?? CITIES[0];
  const clamp = (v, max) => Math.min(max - 80, Math.max(80, v));
  return {
    x: clamp(anchor.x + WORLD_CANVAS.offsetX + (Number(lair?.dx) || 0), WORLD_CANVAS.width),
    y: clamp(anchor.y + WORLD_CANVAS.offsetY + (Number(lair?.dy) || 0), WORLD_CANVAS.height),
  };
}

function localHash32(text) {
  const s = String(text ?? '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function apportionPowers(total, weights) {
  const n = weights.length;
  const safeTotal = Math.max(n, Math.trunc(Number(total) || n));
  const wSum = weights.reduce((s, w) => s + w, 0) || n;
  const raw = weights.map((w) => (safeTotal * w) / wSum);
  const floors = raw.map((v) => Math.max(1, Math.floor(v)));
  let diff = safeTotal - floors.reduce((s, v) => s + v, 0);

  if (diff > 0) {
    const order = raw.map((v, idx) => ({ idx, rem: v - Math.floor(v) })).sort((a, b) => b.rem - a.rem || a.idx - b.idx);
    for (let i = 0; i < diff; i += 1) floors[order[i % n].idx] += 1;
  } else if (diff < 0) {
    const order = floors.map((v, idx) => ({ idx, v })).sort((a, b) => b.v - a.v || a.idx - b.idx);
    let cursor = 0;
    while (diff < 0 && cursor < n * 4) {
      const slot = order[cursor % n];
      if (floors[slot.idx] > 1) {
        floors[slot.idx] -= 1;
        diff += 1;
      }
      cursor += 1;
    }
  }
  return floors;
}

/** Pure deterministic 1-vs-N biome pack builder (zero rngState mutation, zero module cycles). */
export function buildWildPack(state, {
  biomeInfo,
  lair = null,
  step = 1,
  baseThreshold = 40,
  seedSalt = '',
} = {}) {
  const biomeCode = lair?.biome || biomeInfo?.code || 'forest';
  const families = familiesForBiome(biomeCode);
  const h = localHash32(`wild_pack:${state?.meta?.seed ?? 1}:${state?.clock?.dayIndex ?? 0}:${biomeCode}:${lair?.code ?? ''}:${step}:${seedSalt}`);
  const family = (lair?.familyCode ? families.find((f) => f.code === lair.familyCode) : null) || families[h % families.length];
  const hasBoss = step >= 3 || Boolean(lair && step >= 2);
  const units = [];

  if (hasBoss) {
    units.push({
      id: 'boss',
      code: lair && step >= 3 ? lair.code : `${family.code}_boss`,
      nameVi: lair && step >= 3 ? lair.bossNameVi : family.boss.nameVi,
      glyph: lair && step >= 3 ? lair.bossGlyph : family.boss.glyph,
      role: 'boss',
      isBoss: true,
      biome: biomeCode,
      element: lair?.element || family.element || biomeInfo?.element || 'mộc',
      weight: 2.8,
    });
    const adds = 1 + (h % 2);
    for (let i = 0; i < adds; i += 1) {
      units.push({
        id: `m${i + 1}`,
        code: `${family.code}_minion`,
        nameVi: family.minion.nameVi,
        glyph: family.minion.glyph,
        role: 'minion',
        isBoss: false,
        biome: biomeCode,
        element: family.element || biomeInfo?.element || 'mộc',
        weight: 1.0,
      });
    }
  } else {
    const count = 2 + (h % 3); // 2..4
    const hasElite = step === 2 || (lair?.danger ?? 1) >= 3;
    for (let i = 0; i < count; i += 1) {
      if (hasElite && i === 0) {
        units.push({
          id: 'e1',
          code: `${family.code}_elite`,
          nameVi: family.elite.nameVi,
          glyph: family.elite.glyph,
          role: 'elite',
          isBoss: false,
          biome: biomeCode,
          element: family.element || biomeInfo?.element || 'mộc',
          weight: 1.6,
        });
      } else {
        units.push({
          id: `m${i + 1}`,
          code: `${family.code}_minion`,
          nameVi: family.minion.nameVi,
          glyph: family.minion.glyph,
          role: 'minion',
          isBoss: false,
          biome: biomeCode,
          element: family.element || biomeInfo?.element || 'mộc',
          weight: 1.0,
        });
      }
    }
  }

  const powers = apportionPowers(baseThreshold, units.map((u) => u.weight));
  return units.map((u, idx) => ({
    ...u,
    art: family.code,
    power: powers[idx],
    maxHp: powers[idx],
  }));
}

const WILD_SITE_RADIUS = 42;
const WILD_SITE_GLYPHS = { forest: '林', mountain: '山', swamp: '澤', snow: '雪', desert: '沙', thunder: '雷', coast: '海' };
/**
 * Direction (hex digit, sixteenths of a turn clockwise from east) of each city's wilderness site, by city id
 * from 1. Picked to stay on land, clear of other pins and clearly nearest to its own city; the tests check it.
 */
const WILD_SITE_TURNS = '8a3c4f0fc13903796acd4c4cf7f7f2a2325dda380cc853295e6e62191214f4447f762a27cab535d080803b6b36ebe292919c8c4ce7d5f0c33823bdd09e035616975b';

/** The wild country just outside a city: one map site per city, in that city's biome. */
export function wildSiteOfCity(cityOrId) {
  const city = typeof cityOrId === 'object' && cityOrId ? cityOrId : findCity(cityOrId);
  if (!city) return null;
  const biome = biomeOfCity(city);
  const turn = (Number.parseInt(WILD_SITE_TURNS[city.id - 1] ?? '4', 16) / 16) * Math.PI * 2;
  return {
    nameVi: biome.quickLabelVi,
    glyph: biome.isVolcanic ? '火' : WILD_SITE_GLYPHS[biome.code] ?? '林',
    mapElement: biome.mapElement,
    biomeNameVi: biome.nameVi,
    descVi: biome.descVi,
    x: Math.round(city.x + WORLD_CANVAS.offsetX + WILD_SITE_RADIUS * Math.cos(turn)),
    y: Math.round(city.y + WORLD_CANVAS.offsetY + WILD_SITE_RADIUS * Math.sin(turn)),
  };
}
