/** Xuanhuan trade goods, breakthrough pills, alchemy recipes, and spirit-crop seeds. Pure data. */
import { REGION_CITIES } from '../core/world-regions.js';

export const ITEMS = [
  { id: 1, code: 'spirit_rice', nameVi: 'Gạo Linh Điền', category: 'grain', rarity: 'common', basePrice: 12, originCityIds: [1, 7, 16, 45, 48], descVi: 'Lúa hấp linh khí đồng bằng, lương khô của tu sĩ trên đường xa.', effect: { stamina: 10 } },
  { id: 2, code: 'bamboo_dew_tea', nameVi: 'Trúc Lộ Linh Trà', category: 'tea', rarity: 'uncommon', basePrice: 28, originCityIds: [13, 17, 46], descVi: 'Trà hứng sương trên lá trúc, uống vào thần trí sáng như gương hồ.', effect: { fatigueRelief: 6 } },
  { id: 3, code: 'cloud_brocade_silk', nameVi: 'Vân Cẩm Linh Ti', category: 'silk', rarity: 'uncommon', basePrice: 46, originCityIds: [15, 14, 40], descVi: 'Gấm dệt bằng tơ linh tằm, ánh vải thấp thoáng kiếm văn cổ, may pháp bào.' },
  { id: 4, code: 'sea_salt', nameVi: 'Hải Tinh Diêm', category: 'salt', rarity: 'common', basePrice: 9, originCityIds: [9, 6, 47], descVi: 'Tinh thể muối kết từ triều đông, rắc quanh trận nhãn để xua uế khí.' },
  { id: 5, code: 'purple_herbs', nameVi: 'Dược Thảo Bạch Thủy', category: 'herb', rarity: 'uncommon', basePrice: 22, originCityIds: [16, 10, 32, 44, 45, 50], descVi: 'Thảo dược lá tím Bạch Thủy, gốc rễ của mọi lò luyện đan.' },
  { id: 6, code: 'dark_iron_armor', nameVi: 'Huyền Thiết Giáp', category: 'armor', rarity: 'rare', basePrice: 120, originCityIds: [3, 18, 39], descVi: 'Giáp lá đen khắc phù, hộ thân (+10 chiến lực, giảm mệt khi thua trận).' },
  { id: 7, code: 'crimson_spirit_horse', nameVi: 'Xích Diệm Linh Mã', category: 'mount', rarity: 'rare', basePrice: 180, originCityIds: [19, 22], descVi: 'Tuấn mã linh hỏa biên ải, giúp đường bộ nhanh hơn 20% và tăng +15 sức mang.' },
  { id: 8, code: 'agarwood', nameVi: 'Trầm Hương', category: 'incense', rarity: 'uncommon', basePrice: 54, originCityIds: [20, 15, 24, 33, 40], descVi: 'Trầm rừng già, giữ trong túi giúp tĩnh tọa/nghỉ thu thêm +4 linh khí.' },
  { id: 9, code: 'night_pearl', nameVi: 'Dạ Minh Châu', category: 'gem', rarity: 'epic', basePrice: 260, originCityIds: [20, 13, 31, 41, 42], descVi: 'Hạt châu sáng trong đêm, soi đường bí cảnh (+20% thưởng linh thạch).' },
  { id: 10, code: 'qi_refining_pill', nameVi: 'Luyện Khí Đan', category: 'pill', rarity: 'uncommon', basePrice: 80, originCityIds: [2, 7, 44], breakthroughTier: 1, descVi: 'Đan nhập môn của phàm tu, tăng 45 Tu Vi (hỗ trợ đột phá Luyện Khí).', effect: { exp: 45 } },
  { id: 11, code: 'origin_pill', nameVi: 'Hồi Nguyên Đan', category: 'pill', rarity: 'uncommon', basePrice: 64, originCityIds: [16, 44], descVi: 'Đan hồi mạch, một viên kéo về 60 thể lực đã hao trên đường.', effect: { stamina: 60 } },
  { id: 12, code: 'foundation_pill', nameVi: 'Trúc Cơ Đan', category: 'pill', rarity: 'rare', basePrice: 210, originCityIds: [19, 2, 30, 44], breakthroughTier: 2, descVi: 'Đan phá cảnh Trúc Cơ, khí hải dâng thêm 120 Tu Vi.', effect: { exp: 120 } },
  { id: 13, code: 'spirit_jade', nameVi: 'Tụ Linh Ngọc', category: 'ore', rarity: 'uncommon', basePrice: 36, originCityIds: [8, 4, 36, 38], descVi: 'Ngọc kết từ linh khí thuần, nắm trong tay rót được 30 linh khí.', effect: { qi: 30 } },
  { id: 14, code: 'fire_spirit_jade', nameVi: 'Hỏa Linh Ngọc', category: 'ore', rarity: 'rare', basePrice: 96, originCityIds: [11, 5, 35, 38, 39], descVi: 'Hỏa tinh ngủ trong nham thạch Xích Viêm, nguyên liệu luyện khí nóng.' },
  { id: 15, code: 'mystic_ice_crystal', nameVi: 'Huyền Băng Tinh', category: 'ore', rarity: 'rare', basePrice: 110, originCityIds: [8, 4, 23, 26, 37], descVi: 'Băng hồn ngàn năm, lạnh cắt kiếm ý, dùng để ngưng đan và rèn binh.' },
  { id: 16, code: 'sword_blank', nameVi: 'Kiếm Phôi Thục Sơn', category: 'weapon', rarity: 'rare', basePrice: 150, originCityIds: [15, 14, 36, 40], descVi: 'Phôi kiếm chờ chủ, mang theo người cộng +12 chiến lực trừ yêu.' },
  { id: 17, code: 'ward_talisman', nameVi: 'Thái Huyền Hộ Thân Phù', category: 'talisman', rarity: 'uncommon', basePrice: 40, originCityIds: [1, 2, 5, 43], descVi: 'Phù vàng hộ mệnh, đốt đi thì mệt đường xa tiêu bớt.', effect: { fatigueRelief: 25 } },
  { id: 18, code: 'scripture_scroll', nameVi: 'Đạo Kinh Tàn Quyển', category: 'scripture', rarity: 'epic', basePrice: 240, originCityIds: [2, 7, 42, 43], descVi: 'Trang kinh cổ, đọc được một mạch chân ngôn tăng 30 Tu Vi không sinh đan độc.', effect: { exp: 30 } },
  { id: 19, code: 'dragon_pearl_shard', nameVi: 'Long Châu Mảnh', category: 'relic', rarity: 'legendary', basePrice: 480, originCityIds: [13, 11, 31, 41], descVi: 'Mảnh châu long cung, linh áp nặng, hấp thụ được 40 linh khí.', effect: { qi: 40 } },
  { id: 20, code: 'qi_gathering_powder', nameVi: 'Tụ Khí Tán', category: 'pill', rarity: 'common', basePrice: 18, originCityIds: [10, 12], descVi: 'Tán dược năm khoáng, tiếp 25 thể lực giữa lúc hành quân.', effect: { stamina: 25 } },
  { id: 21, code: 'amber_crystal', nameVi: 'Hổ Phách Tinh', category: 'gem', rarity: 'rare', basePrice: 140, originCityIds: [20], descVi: 'Nhựa hóa đá phong ấn linh trùng cổ, ngự thú sư tranh nhau tìm.' },
  { id: 22, code: 'mist_spirit_tea', nameVi: 'Linh Trà Vân Vụ', category: 'tea', rarity: 'rare', basePrice: 72, originCityIds: [13, 34], descVi: 'Trà sương núi, giải mệt, gột tâm ma nhẹ và hé thêm một tia tu ý.', effect: { fatigueRelief: 12, exp: 8, heartDemonRelief: 8 } },
  { id: 23, code: 'silver_silk', nameVi: 'Ngân Ti Tằm', category: 'silk', rarity: 'rare', basePrice: 88, originCityIds: [15], descVi: 'Sợi tơ bạc hiếm, nguyên liệu may pháp bào và cờ lệnh.' },
  { id: 24, code: 'breakthrough_pill', nameVi: 'Phá Cảnh Đan', category: 'pill', rarity: 'epic', basePrice: 360, originCityIds: [19, 7, 30, 44], breakthroughTier: 0, descVi: 'Đan quý vạn năng giúp xung kích mọi bình cảnh, tăng 80 Tu Vi và 20 linh khí.', effect: { exp: 80, qi: 20 } },
  { id: 25, code: 'clear_mind_pill', nameVi: 'Thanh Tâm Đan', category: 'pill', rarity: 'uncommon', basePrice: 90, originCityIds: [16, 24, 44], descVi: 'Gột sạch 28 Tâm Ma, 22 Đan Độc, hồi 15 mệt và củng cố +6 Căn Cơ.', effect: { heartDemonRelief: 28, toxicityRelief: 22, fatigueRelief: 15 } },
  { id: 26, code: 'core_forming_pill', nameVi: 'Kết Kim Đan', category: 'pill', rarity: 'epic', basePrice: 340, originCityIds: [30, 44], breakthroughTier: 3, descVi: 'Linh đan thượng phẩm phụ trợ ngưng tụ Kim Đan, tăng 160 Tu Vi.', effect: { exp: 160 } },
  { id: 27, code: 'nascent_soul_pill', nameVi: 'Hóa Anh Đan', category: 'pill', rarity: 'legendary', basePrice: 540, originCityIds: [30, 44], breakthroughTier: 4, descVi: 'Tiên đan trứ danh giúp phá đan thành Anh, tăng 240 Tu Vi.', effect: { exp: 240 } },
  { id: 28, code: 'tribulation_ward', nameVi: 'Hộ Mạch Độ Kiếp Phù', category: 'talisman', rarity: 'rare', basePrice: 160, originCityIds: [5, 43], descVi: 'Tự động hộ thể khi độ kiếp ổn đạo: +10 Đạo Tâm và giảm 50% phản phệ thất bại.' },
  { id: 29, code: 'spirit_bamboo', nameVi: 'Thanh Trúc Linh Mộc', category: 'herb', rarity: 'uncommon', basePrice: 32, originCityIds: [46, 15, 40], descVi: 'Ống trúc xanh thấm sương Thục Sơn, dùng chế phù lục và cán pháp khí.' },
  { id: 30, code: 'sea_pearl', nameVi: 'Hải Bối Linh Châu', category: 'gem', rarity: 'uncommon', basePrice: 58, originCityIds: [47, 6, 29, 41], descVi: 'Ngọc trai vỏ sò vùng Đông Hải, lấp lánh thủy linh khí nhẹ.' },
  { id: 31, code: 'dark_iron_ore', nameVi: 'Huyền Thiết Nguyên Quặng', category: 'ore', rarity: 'uncommon', basePrice: 44, originCityIds: [48, 18, 3], descVi: 'Quặng sắt đen tinh khiết khai thác tại biên ải Bắc Cương.' },
  { id: 32, code: 'desert_licorice', nameVi: 'Sa Mạc Cam Thảo', category: 'herb', rarity: 'uncommon', basePrice: 38, originCityIds: [49, 21, 22], descVi: 'Cỏ ngọt mọc quanh ốc đảo Tây Vực, giải độc nhẹ và xua mệt mỏi.', effect: { toxicityRelief: 10, fatigueRelief: 8 } },
  { id: 33, code: 'jade_dew_flower', nameVi: 'Ngọc Lộ Linh Hoa', category: 'herb', rarity: 'rare', basePrice: 66, originCityIds: [50, 32, 44], descVi: 'Đóa hoa đọng sương ngọc vùng Nam Hoang, bồi bổ thể lực và linh khí.', effect: { stamina: 35, qi: 12 } },
  { id: 34, code: 'lesser_beast_core', nameVi: 'Yêu Hạch Hạ Phẩm', category: 'relic', rarity: 'uncommon', basePrice: 75, originCityIds: [45, 46, 47, 48, 49, 50], descVi: 'Lõi yêu lực thu được từ Liệt Phùng Phàm giai và Hoàng giai, hấp thụ +22 linh khí.', effect: { qi: 22 } },
  { id: 35, code: 'middle_beast_core', nameVi: 'Yêu Hạch Trung Phẩm', category: 'relic', rarity: 'rare', basePrice: 190, originCityIds: [15, 19, 20, 36], descVi: 'Nội đan yêu thú từ Liệt Phùng Huyền giai và Địa giai, tăng +55 Tu Vi và +35 linh khí.', effect: { exp: 55, qi: 35 } },
  { id: 36, code: 'thunder_core', nameVi: 'Thiên Lôi Tinh Hạch', category: 'relic', rarity: 'legendary', basePrice: 460, originCityIds: [38, 39, 41, 42], descVi: 'Chí bảo từ Liệt Phùng Thiên giai và Tiên giai, tăng mạnh +140 Tu Vi và +60 linh khí.', effect: { exp: 140, qi: 60 } },
  { id: 37, code: 'storage_ring', nameVi: 'Nhẫn Trữ Vật', category: 'ring', rarity: 'rare', basePrice: 160, originCityIds: [2, 13, 16, 44], descVi: 'Nhẫn khắc trận không gian, đeo lên tăng 20 sức mang hành trang bên người.' },
  { id: 38, code: 'storage_belt', nameVi: 'Đai Trữ Vật', category: 'belt', rarity: 'rare', basePrice: 190, originCityIds: [2, 13, 19, 44], descVi: 'Đai da linh thú khâu túi không gian, đeo lên tăng 30 sức mang hành trang bên người.' }
];

// Overseas cities sell their own local goods at the origin discount.
for (const city of REGION_CITIES) {
  for (const itemId of city.resourceNodes) {
    ITEMS.find((item) => item.id === itemId)?.originCityIds.push(city.id);
  }
}

export const RECIPES = [
  { id: 1, code: 'recipe_qi_refining', nameVi: 'Luyện Khí Đan Phương', category: 'alchemy', outputItemId: 10, outputQty: 1, fee: 14, ingredients: [{ itemId: 5, qty: 1 }, { itemId: 13, qty: 1 }], descVi: 'Sắc dược thảo với tụ linh ngọc, kết một viên Luyện Khí Đan.', minRealmTier: 0 },
  { id: 2, code: 'recipe_origin', nameVi: 'Hồi Nguyên Đan Phương', category: 'alchemy', outputItemId: 11, outputQty: 1, fee: 16, ingredients: [{ itemId: 5, qty: 2 }, { itemId: 1, qty: 1 }], descVi: 'Ngâm thảo dược trong gạo linh, luyện viên hồi thể lực.', minRealmTier: 0 },
  { id: 3, code: 'recipe_foundation', nameVi: 'Trúc Cơ Đan Phương', category: 'alchemy', outputItemId: 12, outputQty: 1, fee: 24, ingredients: [{ itemId: 10, qty: 1 }, { itemId: 14, qty: 1 }], descVi: 'Dung viên luyện khí trong hỏa linh ngọc thành Trúc Cơ Đan.', minRealmTier: 1 },
  { id: 4, code: 'recipe_fire_jade', nameVi: 'Tụ Hỏa Linh Ngọc', category: 'forging', outputItemId: 14, outputQty: 1, fee: 24, ingredients: [{ itemId: 13, qty: 3 }], descVi: 'Nén ba viên tụ linh ngọc thành một khối hỏa linh.', minRealmTier: 1 },
  { id: 5, code: 'recipe_ice_crystal', nameVi: 'Ngưng Huyền Băng Tinh', category: 'forging', outputItemId: 15, outputQty: 1, fee: 30, ingredients: [{ itemId: 13, qty: 2 }, { itemId: 8, qty: 1 }], descVi: 'Lấy trầm dẫn khí lạnh, ngưng tụ linh ngọc thành huyền băng tinh.', minRealmTier: 1 },
  { id: 6, code: 'recipe_ward', nameVi: 'Vẽ Bùa Hộ Thân', category: 'alchemy', outputItemId: 17, outputQty: 2, fee: 15, ingredients: [{ itemId: 5, qty: 1 }, { itemId: 1, qty: 1 }], descVi: 'Mài thảo dược với nước gạo linh, vẽ hai lá bùa hộ thân.', minRealmTier: 0 },
  { id: 7, code: 'recipe_sword_blank', nameVi: 'Rèn Kiếm Phôi Thục Sơn', category: 'forging', outputItemId: 16, outputQty: 1, fee: 20, ingredients: [{ itemId: 14, qty: 1 }, { itemId: 13, qty: 1 }], descVi: 'Rèn hỏa linh với tụ linh ngọc thành phôi kiếm Thục Sơn (+12 chiến lực).', minRealmTier: 1 },
  { id: 8, code: 'recipe_dragon_pearl', nameVi: 'Tụ Mảnh Long Châu', category: 'alchemy', outputItemId: 19, outputQty: 1, fee: 50, ingredients: [{ itemId: 9, qty: 1 }, { itemId: 15, qty: 1 }], descVi: 'Ép dạ minh châu và huyền băng thành mảnh long châu.', minRealmTier: 2 },
  { id: 9, code: 'recipe_clear_mind', nameVi: 'Thanh Tâm Đan Phương', category: 'alchemy', outputItemId: 25, outputQty: 1, fee: 22, ingredients: [{ itemId: 5, qty: 2 }, { itemId: 22, qty: 1 }], descVi: 'Dung linh trà với dược thảo luyện Thanh Tâm Đan gột đan độc & tâm ma.', minRealmTier: 0 },
  { id: 10, code: 'recipe_tribulation_ward', nameVi: 'Vẽ Hộ Mạch Độ Kiếp Phù', category: 'forging', outputItemId: 28, outputQty: 1, fee: 30, ingredients: [{ itemId: 17, qty: 2 }, { itemId: 13, qty: 1 }], descVi: 'Ghép hai lá bùa hộ thân bằng tụ linh ngọc thành phù độ kiếp.', minRealmTier: 1 },
  { id: 11, code: 'recipe_core_forming', nameVi: 'Kết Kim Đan Phương', category: 'alchemy', outputItemId: 26, outputQty: 1, fee: 45, ingredients: [{ itemId: 12, qty: 1 }, { itemId: 15, qty: 1 }], descVi: 'Luyện Trúc Cơ Đan với Huyền Băng Tinh kết thành Kết Kim Đan.', minRealmTier: 2 },
  { id: 12, code: 'recipe_nascent_soul', nameVi: 'Hóa Anh Đan Phương', category: 'alchemy', outputItemId: 27, outputQty: 1, fee: 75, ingredients: [{ itemId: 26, qty: 1 }, { itemId: 19, qty: 1 }], descVi: 'Hòa mảnh Long Châu vào Kết Kim Đan ngưng thành Hóa Anh Đan.', minRealmTier: 3 },
  { id: 13, code: 'recipe_jade_dew', nameVi: 'Ngọc Lộ Hồi Nguyên Phương', category: 'alchemy', outputItemId: 11, outputQty: 2, fee: 20, ingredients: [{ itemId: 33, qty: 1 }, { itemId: 5, qty: 1 }], descVi: 'Dùng Ngọc Lộ Linh Hoa chưng cất ra 2 viên Hồi Nguyên Đan.', minRealmTier: 0 },
  { id: 14, code: 'recipe_bamboo_ward', nameVi: 'Thanh Trúc Hộ Thân Phù', category: 'alchemy', outputItemId: 17, outputQty: 2, fee: 16, ingredients: [{ itemId: 29, qty: 1 }, { itemId: 32, qty: 1 }], descVi: 'Khắc phù lên Thanh Trúc Linh Mộc tẩm Cam Thảo, ra 2 lá bùa hộ thân.', minRealmTier: 0 },
  { id: 15, code: 'recipe_dark_iron_armor', nameVi: 'Rèn Huyền Thiết Giáp', category: 'forging', outputItemId: 6, outputQty: 1, fee: 28, ingredients: [{ itemId: 31, qty: 2 }, { itemId: 13, qty: 1 }], descVi: 'Đúc Huyền Thiết Giáp từ Huyền Thiết Nguyên Quặng và Tụ Linh Ngọc.', minRealmTier: 1 },
  { id: 16, code: 'recipe_beast_core_pill', nameVi: 'Yêu Hạch Ngưng Đan Phương', category: 'alchemy', outputItemId: 12, outputQty: 1, fee: 32, ingredients: [{ itemId: 34, qty: 2 }, { itemId: 5, qty: 1 }], descVi: 'Tinh luyện 2 Yêu Hạch Hạ Phẩm cùng Dược Thảo thành 1 Trúc Cơ Đan.', minRealmTier: 1 }
];

export const SEEDS = [
  { id: 1, code: 'seed_spirit_rice', nameVi: 'Lúa Linh', cost: 8, growDays: 6, outputItemId: 1, outputQty: 4, descVi: 'Gieo xuống linh điền, sáu ngày sau gặt bốn phần gạo linh.' },
  { id: 2, code: 'seed_bamboo_tea', nameVi: 'Mầm Trúc Lộ Trà', cost: 18, growDays: 8, outputItemId: 2, outputQty: 2, descVi: 'Búp trà sương, tám ngày cho hai phần Trúc Lộ Linh Trà.' },
  { id: 3, code: 'seed_purple_herb', nameVi: 'Hạt Dược Thảo', cost: 14, growDays: 7, outputItemId: 5, outputQty: 3, descVi: 'Hạt thảo tím, bảy ngày thu ba bó dược thảo.' },
  { id: 4, code: 'seed_agarwood', nameVi: 'Mầm Trầm Hương', cost: 30, growDays: 12, outputItemId: 8, outputQty: 1, descVi: 'Mầm trầm chậm lớn, mười hai ngày kết một khối trầm hương.' },
  { id: 5, code: 'seed_spirit_bamboo', nameVi: 'Mầm Thanh Trúc', cost: 16, growDays: 8, outputItemId: 29, outputQty: 2, descVi: 'Măng trúc thấm sương, tám ngày cho hai đốt Thanh Trúc Linh Mộc để vẽ phù.' },
  { id: 6, code: 'seed_jade_dew', nameVi: 'Hạt Ngọc Lộ Hoa', cost: 36, growDays: 11, outputItemId: 33, outputQty: 1, descVi: 'Hoa chỉ nở khi đủ sương ngọc, mười một ngày được một đóa Ngọc Lộ Linh Hoa.' }
];

export const CATEGORY_VI = {
  grain: 'Linh mễ', tea: 'Linh trà', silk: 'Linh ti', salt: 'Linh diêm', herb: 'Linh thảo',
  armor: 'Hộ giáp', mount: 'Linh thú', incense: 'Linh hương', gem: 'Châu ngọc', pill: 'Đan dược',
  ore: 'Linh khoáng', weapon: 'Pháp khí', talisman: 'Phù lục', scripture: 'Đạo kinh', relic: 'Dị bảo',
  ring: 'Nhẫn trữ', belt: 'Đai trữ'
};

export const RARITY_VI = {
  common: 'Phàm phẩm', uncommon: 'Hoàng phẩm', rare: 'Huyền phẩm', epic: 'Địa phẩm', legendary: 'Thiên phẩm'
};

const ITEM_GROUP_BY_CATEGORY = {
  pill: 'pill', herb: 'material', ore: 'material', incense: 'material',
  weapon: 'gear', armor: 'gear', mount: 'gear', talisman: 'gear', ring: 'gear', belt: 'gear'
};

/** Filter tag of an item: pill, material, gear, or trade for the rest. */
export function itemGroup(category) {
  return ITEM_GROUP_BY_CATEGORY[category] ?? 'trade';
}

/** Markets carry ordinary goods everywhere, but earth and heaven grade treasures only where they come from. */
export function isSoldAt(item, cityId) {
  return !(item.rarity === 'epic' || item.rarity === 'legendary') || item.originCityIds.includes(Number(cityId));
}

export function findItem(itemId) {
  const id = typeof itemId === 'string' ? Number(itemId) : itemId;
  if (!Number.isInteger(id)) return null;
  return ITEMS.find((item) => item.id === id) ?? null;
}
