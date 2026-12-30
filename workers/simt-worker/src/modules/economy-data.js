/** Xuanhuan trade goods, breakthrough pills, alchemy recipes, and spirit-crop seeds. Pure data. */
import { REGION_CITIES } from '../core/world-regions.js';

export const ITEMS = [
  { id: 1, code: 'linh_gao', nameVi: 'Gạo Linh Điền', category: 'grain', rarity: 'common', basePrice: 12, originCityIds: [1, 7, 16, 45, 48], descVi: 'Lúa hấp linh khí đồng bằng, lương thực nuôi quân và tu sĩ trên đường xa.' },
  { id: 2, code: 'long_tinh_tra', nameVi: 'Trà Long Tỉnh', category: 'tea', rarity: 'uncommon', basePrice: 28, originCityIds: [13, 17, 46], descVi: 'Nước trà xanh ngát Giang Đông, uống vào thần trí sáng như gương hồ.' },
  { id: 3, code: 'van_cam_ti', nameVi: 'Vân Cẩm Linh Ti', category: 'silk', rarity: 'uncommon', basePrice: 46, originCityIds: [15, 14, 40], descVi: 'Gấm tiên dệt bằng tơ tằm linh, ánh vải thấp thoáng kiếm văn cổ.' },
  { id: 4, code: 'muoi_bien', nameVi: 'Muối Biển', category: 'salt', rarity: 'common', basePrice: 9, originCityIds: [9, 6, 47], descVi: 'Muối kết từ triều đông, giữ lương lâu và xua uế khí bến sông.' },
  { id: 5, code: 'duoc_thao', nameVi: 'Dược Thảo Bạch Thủy', category: 'herb', rarity: 'uncommon', basePrice: 22, originCityIds: [16, 10, 32, 44, 45, 50], descVi: 'Thảo dược lá tím Bạch Thủy, gốc rễ của mọi lò luyện đan.' },
  { id: 6, code: 'thiet_giap', nameVi: 'Thiết Giáp', category: 'armor', rarity: 'rare', basePrice: 120, originCityIds: [3, 18, 39], descVi: 'Giáp lá đen khắc phù, hộ thân (+10 chiến lực, giảm mệt khi thua trận).' },
  { id: 7, code: 'chien_ma', nameVi: 'Xích Diệm Linh Mã', category: 'mount', rarity: 'rare', basePrice: 180, originCityIds: [19, 22], descVi: 'Tuấn mã linh hỏa biên ải, giúp đường bộ nhanh hơn 20% và tăng +15 sức mang.' },
  { id: 8, code: 'tram_huong', nameVi: 'Trầm Hương', category: 'incense', rarity: 'uncommon', basePrice: 54, originCityIds: [20, 15, 24, 33, 40], descVi: 'Trầm rừng già, giữ trong túi giúp tĩnh tọa/nghỉ thu thêm +4 linh khí.' },
  { id: 9, code: 'da_minh_chau', nameVi: 'Dạ Minh Châu', category: 'gem', rarity: 'epic', basePrice: 260, originCityIds: [20, 13, 31, 41, 42], descVi: 'Hạt châu sáng trong đêm, soi đường bí cảnh (+20% thưởng linh thạch).' },
  { id: 10, code: 'luyen_khi_dan', nameVi: 'Luyện Khí Đan', category: 'pill', rarity: 'uncommon', basePrice: 80, originCityIds: [2, 7, 44], breakthroughTier: 1, descVi: 'Đan nhập môn của phàm tu, tăng 45 Tu Vi (hỗ trợ đột phá Luyện Khí).', effect: { exp: 45 } },
  { id: 11, code: 'hoi_nguyen_dan', nameVi: 'Hồi Nguyên Đan', category: 'pill', rarity: 'uncommon', basePrice: 64, originCityIds: [16, 44], descVi: 'Đan hồi mạch, một viên kéo về 60 thể lực đã hao trên đường.', effect: { stamina: 60 } },
  { id: 12, code: 'truc_co_dan', nameVi: 'Trúc Cơ Đan', category: 'pill', rarity: 'rare', basePrice: 210, originCityIds: [19, 2, 30, 44], breakthroughTier: 2, descVi: 'Đan phá cảnh Trúc Cơ, khí hải dâng thêm 120 Tu Vi.', effect: { exp: 120 } },
  { id: 13, code: 'linh_thach', nameVi: 'Tụ Linh Ngọc', category: 'ore', rarity: 'uncommon', basePrice: 36, originCityIds: [8, 4, 36, 38], descVi: 'Ngọc kết từ linh khí thuần, nắm trong tay rót được 30 linh khí.', effect: { qi: 30 } },
  { id: 14, code: 'hoa_linh_thach', nameVi: 'Hỏa Linh Ngọc', category: 'ore', rarity: 'rare', basePrice: 96, originCityIds: [11, 5, 35, 38, 39], descVi: 'Hỏa tinh ngủ trong nham thạch Xích Viêm, nguyên liệu luyện khí nóng.' },
  { id: 15, code: 'huyen_bang_tinh', nameVi: 'Huyền Băng Tinh', category: 'ore', rarity: 'rare', basePrice: 110, originCityIds: [8, 4, 23, 26, 37], descVi: 'Băng hồn ngàn năm, lạnh cắt kiếm ý, dùng để ngưng đan và rèn binh.' },
  { id: 16, code: 'kiem_phoi', nameVi: 'Kiếm Phôi Thục Sơn', category: 'weapon', rarity: 'rare', basePrice: 150, originCityIds: [15, 14, 36, 40], descVi: 'Phôi kiếm chờ chủ, mang theo người cộng +12 chiến lực trừ yêu.' },
  { id: 17, code: 'bua_ho_than', nameVi: 'Thái Huyền Hộ Thân Phù', category: 'talisman', rarity: 'uncommon', basePrice: 40, originCityIds: [1, 2, 5, 43], descVi: 'Phù vàng hộ mệnh, đốt đi thì mệt đường xa tiêu bớt.', effect: { fatigueRelief: 25 } },
  { id: 18, code: 'dao_kinh', nameVi: 'Đạo Kinh Tàn Quyển', category: 'scripture', rarity: 'epic', basePrice: 240, originCityIds: [2, 7, 42, 43], descVi: 'Trang kinh cổ, đọc được một mạch chân ngôn tăng 30 Tu Vi không sinh đan độc.', effect: { exp: 30 } },
  { id: 19, code: 'long_chau', nameVi: 'Long Châu Mảnh', category: 'relic', rarity: 'legendary', basePrice: 480, originCityIds: [13, 11, 31, 41], descVi: 'Mảnh châu long cung, linh áp nặng, hấp thụ được 40 linh khí.', effect: { qi: 40 } },
  { id: 20, code: 'tu_khi_tan', nameVi: 'Tụ Khí Tán', category: 'pill', rarity: 'common', basePrice: 18, originCityIds: [10, 12], descVi: 'Tán dược năm khoáng, tiếp 25 thể lực giữa lúc hành quân.', effect: { stamina: 25 } },
  { id: 21, code: 'ho_phach', nameVi: 'Hổ Phách Tinh', category: 'gem', rarity: 'rare', basePrice: 140, originCityIds: [20], descVi: 'Nhựa hóa đá, phong ấn linh trùng cổ, thương nhân tranh mua.' },
  { id: 22, code: 'linh_tra', nameVi: 'Linh Trà Vân Vụ', category: 'tea', rarity: 'rare', basePrice: 72, originCityIds: [13, 34], descVi: 'Trà sương núi, giải mệt, gột tâm ma nhẹ và hé thêm một tia tu ý.', effect: { fatigueRelief: 12, exp: 8, heartDemonRelief: 8 } },
  { id: 23, code: 'ngan_ti', nameVi: 'Ngân Ti Tằm', category: 'silk', rarity: 'rare', basePrice: 88, originCityIds: [15], descVi: 'Sợi tơ bạc hiếm, nguyên liệu may pháp bào và cờ lệnh.' },
  { id: 24, code: 'pha_canh_dan', nameVi: 'Phá Cảnh Đan', category: 'pill', rarity: 'epic', basePrice: 360, originCityIds: [19, 7, 30, 44], breakthroughTier: 0, descVi: 'Đan quý vạn năng giúp xung kích mọi bình cảnh, tăng 80 Tu Vi và 20 linh khí.', effect: { exp: 80, qi: 20 } },
  { id: 25, code: 'thanh_tam_dan', nameVi: 'Thanh Tâm Đan', category: 'pill', rarity: 'uncommon', basePrice: 90, originCityIds: [16, 24, 44], descVi: 'Gột sạch 28 Tâm Ma, 22 Đan Độc, hồi 15 mệt và củng cố +6 Căn Cơ.', effect: { heartDemonRelief: 28, toxicityRelief: 22, fatigueRelief: 15 } },
  { id: 26, code: 'ket_kim_dan', nameVi: 'Kết Kim Đan', category: 'pill', rarity: 'epic', basePrice: 340, originCityIds: [30, 44], breakthroughTier: 3, descVi: 'Linh đan thượng phẩm phụ trợ ngưng tụ Kim Đan, tăng 160 Tu Vi.', effect: { exp: 160 } },
  { id: 27, code: 'hoa_anh_dan', nameVi: 'Hóa Anh Đan', category: 'pill', rarity: 'legendary', basePrice: 540, originCityIds: [30, 44], breakthroughTier: 4, descVi: 'Tiên đan trứ danh giúp phá đan thành Anh, tăng 240 Tu Vi.', effect: { exp: 240 } },
  { id: 28, code: 'ho_mach_phu', nameVi: 'Hộ Mạch Độ Kiếp Phù', category: 'talisman', rarity: 'rare', basePrice: 160, originCityIds: [5, 43], descVi: 'Tự động hộ thể khi độ kiếp ổn đạo: +10 Đạo Tâm và giảm 50% phản phệ thất bại.' },
  { id: 29, code: 'linh_truc', nameVi: 'Thanh Trúc Linh Mộc', category: 'herb', rarity: 'uncommon', basePrice: 32, originCityIds: [46, 15, 40], descVi: 'Ống trúc xanh thấm sương Thục Sơn, dùng chế phù lục và cán pháp khí.' },
  { id: 30, code: 'hai_boi_chau', nameVi: 'Hải Bối Linh Châu', category: 'gem', rarity: 'uncommon', basePrice: 58, originCityIds: [47, 6, 29, 41], descVi: 'Ngọc trai vỏ sò vùng Đông Hải, lấp lánh thủy linh khí nhẹ.' },
  { id: 31, code: 'huyen_thiet_quang', nameVi: 'Huyền Thiết Nguyên Quặng', category: 'ore', rarity: 'uncommon', basePrice: 44, originCityIds: [48, 18, 3], descVi: 'Quặng sắt đen tinh khiết khai thác tại biên ải Bắc Cương.' },
  { id: 32, code: 'sa_mac_cam_thao', nameVi: 'Sa Mạc Cam Thảo', category: 'herb', rarity: 'uncommon', basePrice: 38, originCityIds: [49, 21, 22], descVi: 'Cỏ ngọt mọc quanh ốc đảo Tây Vực, giải độc nhẹ và xua mệt mỏi.', effect: { toxicityRelief: 10, fatigueRelief: 8 } },
  { id: 33, code: 'ngoc_lo_hoa', nameVi: 'Ngọc Lộ Linh Hoa', category: 'herb', rarity: 'rare', basePrice: 66, originCityIds: [50, 32, 44], descVi: 'Đóa hoa đọng sương ngọc vùng Nam Hoang, bồi bổ thể lực và linh khí.', effect: { stamina: 35, qi: 12 } },
  { id: 34, code: 'yeu_hach_ha', nameVi: 'Yêu Hạch Hạ Phẩm', category: 'relic', rarity: 'uncommon', basePrice: 75, originCityIds: [45, 46, 47, 48, 49, 50], descVi: 'Lõi yêu lực thu được từ Liệt Phùng cấp E–D, hấp thụ +22 linh khí.', effect: { qi: 22 } },
  { id: 35, code: 'yeu_hach_trung', nameVi: 'Yêu Hạch Trung Phẩm', category: 'relic', rarity: 'rare', basePrice: 190, originCityIds: [15, 19, 20, 36], descVi: 'Nội đan yêu thú từ Liệt Phùng cấp C–B, tăng +55 Tu Vi và +35 linh khí.', effect: { exp: 55, qi: 35 } },
  { id: 36, code: 'loi_tinh_hach', nameVi: 'Thiên Lôi Tinh Hạch', category: 'relic', rarity: 'legendary', basePrice: 460, originCityIds: [38, 39, 41, 42], descVi: 'Chí bảo từ Liệt Phùng cấp A–S, tăng mạnh +140 Tu Vi và +60 linh khí.', effect: { exp: 140, qi: 60 } }
];

// Overseas cities sell their own local goods at the origin discount.
for (const city of REGION_CITIES) {
  for (const itemId of city.resourceNodes) {
    ITEMS.find((item) => item.id === itemId)?.originCityIds.push(city.id);
  }
}

export const RECIPES = [
  { id: 1, code: 'recipe_luyen_khi', nameVi: 'Luyện Khí Đan Phương', category: 'alchemy', outputItemId: 10, outputQty: 1, fee: 14, ingredients: [{ itemId: 5, qty: 1 }, { itemId: 13, qty: 1 }], descVi: 'Sắc dược thảo với tụ linh ngọc, kết một viên Luyện Khí Đan.', minRealmTier: 0 },
  { id: 2, code: 'recipe_hoi_nguyen', nameVi: 'Hồi Nguyên Đan Phương', category: 'alchemy', outputItemId: 11, outputQty: 1, fee: 16, ingredients: [{ itemId: 5, qty: 2 }, { itemId: 1, qty: 1 }], descVi: 'Ngâm thảo dược trong gạo linh, luyện viên hồi thể lực.', minRealmTier: 0 },
  { id: 3, code: 'recipe_truc_co', nameVi: 'Trúc Cơ Đan Phương', category: 'alchemy', outputItemId: 12, outputQty: 1, fee: 24, ingredients: [{ itemId: 10, qty: 1 }, { itemId: 14, qty: 1 }], descVi: 'Dung viên luyện khí trong hỏa linh ngọc thành Trúc Cơ Đan.', minRealmTier: 1 },
  { id: 4, code: 'recipe_hoa_linh', nameVi: 'Tụ Hỏa Linh Ngọc', category: 'forging', outputItemId: 14, outputQty: 1, fee: 24, ingredients: [{ itemId: 13, qty: 3 }], descVi: 'Nén ba viên tụ linh ngọc thành một khối hỏa linh.', minRealmTier: 1 },
  { id: 5, code: 'recipe_huyen_bang', nameVi: 'Ngưng Huyền Băng Tinh', category: 'forging', outputItemId: 15, outputQty: 1, fee: 30, ingredients: [{ itemId: 13, qty: 2 }, { itemId: 8, qty: 1 }], descVi: 'Lấy trầm dẫn khí lạnh, ngưng tụ linh ngọc thành huyền băng tinh.', minRealmTier: 1 },
  { id: 6, code: 'recipe_bua', nameVi: 'Vẽ Bùa Hộ Thân', category: 'alchemy', outputItemId: 17, outputQty: 2, fee: 15, ingredients: [{ itemId: 5, qty: 1 }, { itemId: 1, qty: 1 }], descVi: 'Mài thảo dược với nước gạo linh, vẽ hai lá bùa hộ thân.', minRealmTier: 0 },
  { id: 7, code: 'recipe_kiem_phoi', nameVi: 'Rèn Kiếm Phôi Thục Sơn', category: 'forging', outputItemId: 16, outputQty: 1, fee: 20, ingredients: [{ itemId: 14, qty: 1 }, { itemId: 13, qty: 1 }], descVi: 'Rèn hỏa linh với tụ linh ngọc thành phôi kiếm Thục Sơn (+12 chiến lực).', minRealmTier: 1 },
  { id: 8, code: 'recipe_long_chau', nameVi: 'Tụ Mảnh Long Châu', category: 'alchemy', outputItemId: 19, outputQty: 1, fee: 50, ingredients: [{ itemId: 9, qty: 1 }, { itemId: 15, qty: 1 }], descVi: 'Ép dạ minh châu và huyền băng thành mảnh long châu.', minRealmTier: 2 },
  { id: 9, code: 'recipe_thanh_tam', nameVi: 'Thanh Tâm Đan Phương', category: 'alchemy', outputItemId: 25, outputQty: 1, fee: 22, ingredients: [{ itemId: 5, qty: 2 }, { itemId: 22, qty: 1 }], descVi: 'Dung linh trà với dược thảo luyện Thanh Tâm Đan gột đan độc & tâm ma.', minRealmTier: 0 },
  { id: 10, code: 'recipe_ho_mach_phu', nameVi: 'Vẽ Hộ Mạch Độ Kiếp Phù', category: 'forging', outputItemId: 28, outputQty: 1, fee: 30, ingredients: [{ itemId: 17, qty: 2 }, { itemId: 13, qty: 1 }], descVi: 'Ghép hai lá bùa hộ thân bằng tụ linh ngọc thành phù độ kiếp.', minRealmTier: 1 },
  { id: 11, code: 'recipe_ket_kim', nameVi: 'Kết Kim Đan Phương', category: 'alchemy', outputItemId: 26, outputQty: 1, fee: 45, ingredients: [{ itemId: 12, qty: 1 }, { itemId: 15, qty: 1 }], descVi: 'Luyện Trúc Cơ Đan với Huyền Băng Tinh kết thành Kết Kim Đan.', minRealmTier: 2 },
  { id: 12, code: 'recipe_hoa_anh', nameVi: 'Hóa Anh Đan Phương', category: 'alchemy', outputItemId: 27, outputQty: 1, fee: 75, ingredients: [{ itemId: 26, qty: 1 }, { itemId: 19, qty: 1 }], descVi: 'Hòa mảnh Long Châu vào Kết Kim Đan ngưng thành Hóa Anh Đan.', minRealmTier: 3 },
  { id: 13, code: 'recipe_ngoc_lo_dan', nameVi: 'Ngọc Lộ Hồi Nguyên Phương', category: 'alchemy', outputItemId: 11, outputQty: 2, fee: 20, ingredients: [{ itemId: 33, qty: 1 }, { itemId: 5, qty: 1 }], descVi: 'Dùng Ngọc Lộ Linh Hoa chưng cất ra 2 viên Hồi Nguyên Đan.', minRealmTier: 0 },
  { id: 14, code: 'recipe_truc_phu', nameVi: 'Thanh Trúc Hộ Thân Phù', category: 'alchemy', outputItemId: 17, outputQty: 2, fee: 16, ingredients: [{ itemId: 29, qty: 1 }, { itemId: 32, qty: 1 }], descVi: 'Khắc phù lên Thanh Trúc Linh Mộc tẩm Cam Thảo, ra 2 lá bùa hộ thân.', minRealmTier: 0 },
  { id: 15, code: 'recipe_huyen_thiet_giap', nameVi: 'Rèn Huyền Thiết Giáp', category: 'forging', outputItemId: 6, outputQty: 1, fee: 28, ingredients: [{ itemId: 31, qty: 2 }, { itemId: 13, qty: 1 }], descVi: 'Đúc Thiết Giáp từ Huyền Thiết Nguyên Quặng và Tụ Linh Ngọc.', minRealmTier: 1 },
  { id: 16, code: 'recipe_tinh_hach_dan', nameVi: 'Yêu Hạch Ngưng Đan Phương', category: 'alchemy', outputItemId: 12, outputQty: 1, fee: 32, ingredients: [{ itemId: 34, qty: 2 }, { itemId: 5, qty: 1 }], descVi: 'Tinh luyện 2 Yêu Hạch Hạ Phẩm cùng Dược Thảo thành 1 Trúc Cơ Đan.', minRealmTier: 1 }
];

export const SEEDS = [
  { id: 1, code: 'seed_lua', nameVi: 'Lúa Linh', cost: 8, growDays: 6, outputItemId: 1, outputQty: 4, descVi: 'Gieo xuống linh điền, sáu ngày sau gặt bốn phần gạo linh.' },
  { id: 2, code: 'seed_tra', nameVi: 'Mầm Trà Long Tỉnh', cost: 18, growDays: 8, outputItemId: 2, outputQty: 2, descVi: 'Búp trà sương, tám ngày cho hai phần trà Long Tỉnh.' },
  { id: 3, code: 'seed_duoc', nameVi: 'Hạt Dược Thảo', cost: 14, growDays: 7, outputItemId: 5, outputQty: 3, descVi: 'Hạt thảo tím, bảy ngày thu ba bó dược thảo.' },
  { id: 4, code: 'seed_tram', nameVi: 'Mầm Trầm Hương', cost: 30, growDays: 12, outputItemId: 8, outputQty: 1, descVi: 'Mầm trầm chậm lớn, mười hai ngày kết một khối trầm hương.' }
];

export function findItem(itemId) {
  const id = typeof itemId === 'string' ? Number(itemId) : itemId;
  if (!Number.isInteger(id)) return null;
  return ITEMS.find((item) => item.id === id) ?? null;
}
