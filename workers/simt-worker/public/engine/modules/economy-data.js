/** Xuanhuan trade goods, breakthrough pills, alchemy recipes, and spirit-crop seeds. Pure data. */
import { REGION_CITIES } from '../core/world-regions.js';

export const ITEMS = [
  { id: 1, code: 'spirit_rice', nameVi: 'Gạo Linh Điền', category: 'grain', rarity: 'common', basePrice: 12, originCityIds: [1, 7, 16, 45, 48], descVi: 'Lúa hấp linh khí đồng bằng. Nhai sống thì đỡ đói, nấu chín mới thật sự bổ.', effect: { stamina: 10 }, sideEffect: { fatigue: 4 }, sideVi: 'Gạo sống khó tiêu, nặng bụng', refineBy: 'cook' },
  { id: 2, code: 'bamboo_dew_tea', nameVi: 'Trúc Lộ Linh Trà', category: 'tea', rarity: 'uncommon', basePrice: 28, originCityIds: [13, 17, 46], descVi: 'Lá trà ủ sương trúc. Nhai khô cũng tỉnh, pha đúng cách mới sáng thần trí.', effect: { fatigueRelief: 6 }, sideEffect: { stamina: 4 }, sideVi: 'Lá trà khô chát, nhai vào xót ruột', refineBy: 'cook' },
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
  { id: 19, code: 'dragon_pearl_shard', nameVi: 'Long Châu Mảnh', category: 'relic', rarity: 'legendary', basePrice: 480, originCityIds: [13, 11, 31, 41], descVi: 'Mảnh châu long cung, linh áp nặng, hấp thụ được 40 linh khí.', effect: { qi: 40 }, sideEffect: { fatigue: 10 }, sideVi: 'Linh áp quá nặng với thân thể', refineBy: 'alchemy' },
  { id: 20, code: 'qi_gathering_powder', nameVi: 'Tụ Khí Tán', category: 'pill', rarity: 'common', basePrice: 18, originCityIds: [10, 12], descVi: 'Tán dược năm khoáng, tiếp 25 thể lực giữa lúc hành quân.', effect: { stamina: 25 } },
  { id: 21, code: 'amber_crystal', nameVi: 'Hổ Phách Tinh', category: 'gem', rarity: 'rare', basePrice: 140, originCityIds: [20], descVi: 'Nhựa hóa đá phong ấn linh trùng cổ, ngự thú sư tranh nhau tìm.' },
  { id: 22, code: 'mist_spirit_tea', nameVi: 'Linh Trà Vân Vụ', category: 'tea', rarity: 'rare', basePrice: 72, originCityIds: [13, 34], descVi: 'Lá trà sương núi, giải mệt và gột tâm ma. Pha lên thì dược lực mới ra hết.', effect: { fatigueRelief: 12, exp: 8, heartDemonRelief: 8 }, sideEffect: { stamina: 8 }, sideVi: 'Lá trà khô chát, nhai vào xót ruột', refineBy: 'cook' },
  { id: 23, code: 'silver_silk', nameVi: 'Ngân Ti Tằm', category: 'silk', rarity: 'rare', basePrice: 88, originCityIds: [15], descVi: 'Sợi tơ bạc hiếm, nguyên liệu may pháp bào và cờ lệnh.' },
  { id: 24, code: 'breakthrough_pill', nameVi: 'Phá Cảnh Đan', category: 'pill', rarity: 'epic', basePrice: 360, originCityIds: [19, 7, 30, 44], breakthroughTier: 0, descVi: 'Đan quý vạn năng giúp xung kích mọi bình cảnh, tăng 80 Tu Vi và 20 linh khí.', effect: { exp: 80, qi: 20 } },
  { id: 25, code: 'clear_mind_pill', nameVi: 'Thanh Tâm Đan', category: 'pill', rarity: 'uncommon', basePrice: 90, originCityIds: [16, 24, 44], descVi: 'Gột sạch 28 Tâm Ma, 22 Đan Độc, hồi 15 mệt và củng cố +6 Căn Cơ.', effect: { heartDemonRelief: 28, toxicityRelief: 22, fatigueRelief: 15 } },
  { id: 26, code: 'core_forming_pill', nameVi: 'Kết Kim Đan', category: 'pill', rarity: 'epic', basePrice: 340, originCityIds: [30, 44], breakthroughTier: 3, descVi: 'Linh đan thượng phẩm phụ trợ ngưng tụ Kim Đan, tăng 160 Tu Vi.', effect: { exp: 160 } },
  { id: 27, code: 'nascent_soul_pill', nameVi: 'Hóa Anh Đan', category: 'pill', rarity: 'legendary', basePrice: 540, originCityIds: [30, 44], breakthroughTier: 4, descVi: 'Tiên đan trứ danh giúp phá đan thành Anh, tăng 240 Tu Vi.', effect: { exp: 240 } },
  { id: 28, code: 'tribulation_ward', nameVi: 'Hộ Mạch Độ Kiếp Phù', category: 'talisman', rarity: 'rare', basePrice: 160, originCityIds: [5, 43], descVi: 'Tự động hộ thể khi độ kiếp ổn đạo: +10 Đạo Tâm và giảm 50% phản phệ thất bại.' },
  { id: 29, code: 'spirit_bamboo', nameVi: 'Thanh Trúc Linh Mộc', category: 'herb', rarity: 'uncommon', basePrice: 32, originCityIds: [46, 15, 40], descVi: 'Ống trúc xanh thấm sương Thục Sơn, dùng chế phù lục và cán pháp khí.' },
  { id: 30, code: 'sea_pearl', nameVi: 'Hải Bối Linh Châu', category: 'gem', rarity: 'uncommon', basePrice: 58, originCityIds: [47, 6, 29, 41], descVi: 'Ngọc trai vỏ sò vùng Đông Hải, lấp lánh thủy linh khí nhẹ.' },
  { id: 31, code: 'dark_iron_ore', nameVi: 'Huyền Thiết Nguyên Quặng', category: 'ore', rarity: 'uncommon', basePrice: 44, originCityIds: [48, 18, 3], descVi: 'Quặng sắt đen tinh khiết khai thác tại biên ải Bắc Cương.' },
  { id: 32, code: 'desert_licorice', nameVi: 'Sa Mạc Cam Thảo', category: 'herb', rarity: 'uncommon', basePrice: 38, originCityIds: [49, 21, 22], descVi: 'Cỏ ngọt mọc quanh ốc đảo Tây Vực, giải độc nhẹ và xua mệt mỏi.', effect: { toxicityRelief: 10, fatigueRelief: 8 }, sideEffect: { stamina: 4 }, sideVi: 'Rễ sống quá gắt, gây cồn ruột', refineBy: 'alchemy' },
  { id: 33, code: 'jade_dew_flower', nameVi: 'Ngọc Lộ Linh Hoa', category: 'herb', rarity: 'rare', basePrice: 66, originCityIds: [50, 32, 44], descVi: 'Đóa hoa đọng sương ngọc vùng Nam Hoang, bồi bổ thể lực và linh khí.', effect: { stamina: 35, qi: 12 }, sideEffect: { toxicity: 5 }, sideVi: 'Dược tính chưa sắc còn lẫn tạp chất', refineBy: 'cook' },
  { id: 34, code: 'lesser_beast_core', nameVi: 'Yêu Hạch Hạ Phẩm', category: 'relic', rarity: 'uncommon', basePrice: 75, originCityIds: [45, 46, 47, 48, 49, 50], descVi: 'Lõi yêu lực thu được từ Liệt Phùng Phàm giai và Hoàng giai, hấp thụ +22 linh khí.', effect: { qi: 22 }, sideEffect: { heartDemon: 4 }, sideVi: 'Sát khí yêu thú còn trong hạch', refineBy: 'alchemy' },
  { id: 35, code: 'middle_beast_core', nameVi: 'Yêu Hạch Trung Phẩm', category: 'relic', rarity: 'rare', basePrice: 190, originCityIds: [15, 19, 20, 36], descVi: 'Nội đan yêu thú từ Liệt Phùng Huyền giai và Địa giai, tăng +55 Tu Vi và +35 linh khí.', effect: { exp: 55, qi: 35 }, sideEffect: { heartDemon: 8, toxicity: 6 }, sideVi: 'Sát khí và yêu độc còn trong hạch', refineBy: 'alchemy' },
  { id: 36, code: 'thunder_core', nameVi: 'Thiên Lôi Tinh Hạch', category: 'relic', rarity: 'legendary', basePrice: 460, originCityIds: [38, 39, 41, 42], descVi: 'Chí bảo từ Liệt Phùng Thiên giai và Tiên giai, tăng mạnh +140 Tu Vi và +60 linh khí.', effect: { exp: 140, qi: 60 }, sideEffect: { heartDemon: 14, toxicity: 8 }, sideVi: 'Lôi sát cuồng bạo chưa được luyện hóa', refineBy: 'alchemy' },
  { id: 37, code: 'storage_ring', nameVi: 'Nhẫn Trữ Vật', category: 'ring', rarity: 'rare', basePrice: 160, originCityIds: [2, 13, 16, 44], descVi: 'Nhẫn khắc trận không gian, đeo lên tăng 20 sức mang hành trang bên người.' },
  { id: 38, code: 'storage_belt', nameVi: 'Đai Trữ Vật', category: 'belt', rarity: 'rare', basePrice: 190, originCityIds: [2, 13, 19, 44], descVi: 'Đai da linh thú khâu túi không gian, đeo lên tăng 30 sức mang hành trang bên người.' },
  { id: 39, code: 'rune_flame', nameVi: 'Ly Hỏa Phù Ấn', category: 'talisman', rarity: 'uncommon', basePrice: 95, originCityIds: [5, 11, 35, 43], descVi: 'Phù ấn hỏa văn chuyên khảm lên Kiếm, Giáp hoặc Châu (+5 chiến lực, +5% thưởng bí cảnh).' },
  { id: 40, code: 'rune_thunder', nameVi: 'Cửu Tiêu Lôi Phù', category: 'talisman', rarity: 'rare', basePrice: 175, originCityIds: [5, 38, 39, 43], descVi: 'Lôi phù dẫn thiên uy khảm lên Kiếm, Giáp hoặc Châu (+7 chiến lực, +10% thưởng bí cảnh).' },
  { id: 41, code: 'rune_ward', nameVi: 'Huyền Vũ Hộ Linh Phù', category: 'talisman', rarity: 'uncommon', basePrice: 105, originCityIds: [4, 5, 8, 43], descVi: 'Phù hộ thân khảm lên Giáp, Đai, Thú cưỡi hoặc Nhẫn (+4 chiến lực, -12% mệt, +4 đạo tâm).' },
  { id: 42, code: 'rune_wind', nameVi: 'Ngự Phong Độn Phù', category: 'talisman', rarity: 'uncommon', basePrice: 110, originCityIds: [5, 15, 22, 46], descVi: 'Độn phù khảm lên Thú cưỡi, Đai, Nhẫn hoặc Giáp (+8 sức mang, -10% rủi ro hắc thị).' },
  { id: 43, code: 'rune_qi', nameVi: 'Tụ Linh Trận Phù', category: 'talisman', rarity: 'rare', basePrice: 165, originCityIds: [2, 5, 13, 43], descVi: 'Trận phù tụ nguyên khảm lên Hương, Châu, Giáp hoặc Nhẫn (+6 linh khí tĩnh tọa, +8% tốc tu).' },
  { id: 44, code: 'spirit_orb_core', nameVi: 'Ngũ Hành Linh Châu', category: 'gem', rarity: 'epic', basePrice: 320, originCityIds: [2, 13, 30, 41, 44], descVi: 'Linh châu ngũ hành khảm mọi ô trang bị (+9 chiến lực, +8% tốc tu, +8% bí cảnh, +5 sức mang), lõi ghép Đại Trận Đồ.' },
  { id: 45, code: 'beast_hide', nameVi: 'Yêu Bì', category: 'beastpart', rarity: 'common', basePrice: 14, source: 'wild', originCityIds: [1, 7, 45, 46, 47, 48, 49, 50], descVi: 'Da yêu thú dẻo dai thu từ dã ngoại mọi vùng, dùng may đai trữ vật và nộp ủy thác.' },
  { id: 46, code: 'spirit_bone', nameVi: 'Linh Cốt', category: 'beastpart', rarity: 'uncommon', basePrice: 30, source: 'wild', originCityIds: [14, 15, 18, 20, 36, 45, 48], descVi: 'Xương thú thấm linh khí, nguyên liệu luyện đan và rèn phôi kiếm.' },
  { id: 47, code: 'venom_sac', nameVi: 'Độc Nang', category: 'beastpart', rarity: 'uncommon', basePrice: 34, source: 'wild', originCityIds: [12, 20, 33, 42, 50, 116], descVi: 'Túi độc yêu trùng từ đầm sâu và rừng rậm, lấy độc trị độc luyện Thanh Tâm Đan.' },
  { id: 48, code: 'rock_plate', nameVi: 'Nham Giáp Phiến', category: 'beastpart', rarity: 'uncommon', basePrice: 40, source: 'wild', originCityIds: [14, 15, 18, 36, 40, 64, 67, 69], descVi: 'Phiến giáp đá của linh thú sơn mạch, đúc hộ giáp kiên cố.' },
  { id: 49, code: 'gold_sand_carapace', nameVi: 'Kim Sa Giáp', category: 'beastpart', rarity: 'uncommon', basePrice: 42, source: 'wild', originCityIds: [19, 21, 22, 24, 39, 49, 76, 78, 91, 108], descVi: 'Vỏ giáp vàng óng của trùng thú đại mạc, nhẹ mà chịu sát khí tốt.' },
  { id: 50, code: 'sea_beast_fang', nameVi: 'Hải Thú Nha', category: 'beastpart', rarity: 'uncommon', basePrice: 38, source: 'wild', originCityIds: [6, 13, 28, 29, 30, 31, 41, 47, 72, 73, 109], descVi: 'Răng nanh sắc bén của hải thú vùng Đông Hải và Nam Minh.' },
  { id: 51, code: 'ancient_wood_heart', nameVi: 'Cổ Mộc Tâm', category: 'beastpart', rarity: 'rare', basePrice: 70, source: 'wild', originCityIds: [20, 27, 46, 50, 87, 99, 102, 105], descVi: 'Lõi gỗ nghìn năm từ tinh yêu rừng sâu, mộc khí dồi dào.' },
  { id: 52, code: 'fire_essence_core', nameVi: 'Hỏa Tinh Hạch', category: 'beastpart', rarity: 'rare', basePrice: 92, source: 'wild', originCityIds: [11, 35, 63, 74, 85, 112], descVi: 'Tinh hạch nóng rực của thú hỏa sơn, dung luyện kiếm phôi thượng hạng.' },
  { id: 53, code: 'frost_scale', nameVi: 'Hàn Băng Lân', category: 'beastpart', rarity: 'rare', basePrice: 96, source: 'wild', originCityIds: [8, 23, 25, 26, 37, 61, 62, 89, 100, 113], descVi: 'Vảy băng trong suốt rơi từ giao thú tuyết nguyên, phụ trợ Kết Kim Đan.' },
  { id: 54, code: 'thunder_plume', nameVi: 'Lôi Vũ', category: 'beastpart', rarity: 'rare', basePrice: 104, source: 'wild', originCityIds: [38, 93, 96, 98], descVi: 'Lông vũ mang điện quang từ lôi điểu vùng Lôi Nguyên, dệt phù độ kiếp.' },
  { id: 55, code: 'king_beast_blood', nameVi: 'Vương Thú Tinh Huyết', category: 'beastpart', rarity: 'epic', basePrice: 280, source: 'wild', originCityIds: [20, 37, 38, 39, 41, 42, 63, 96, 102, 108, 113], descVi: 'Tinh huyết cô đặc của yêu vương hang ổ đặc trưng, dẫn thuốc Hóa Anh Đan.' },
  { id: 56, code: 'beast_meat', nameVi: 'Thịt Yêu Thú', category: 'beastpart', rarity: 'common', basePrice: 16, source: 'wild', originCityIds: [1, 7, 45, 46, 47, 48, 49, 50], descVi: 'Thịt tươi còn mùi yêu khí. Ăn sống dễ trúng độc, nướng chín thì chắc dạ.', effect: { stamina: 18 }, sideEffect: { toxicity: 6, fatigue: 4 }, sideVi: 'Thịt sống còn yêu độc, khó tiêu', refineBy: 'cook' },
  // Cooked dishes: never sold by markets, only made with the cooking skill (see cooking-data.js).
  { id: 57, code: 'rice_meal', nameVi: 'Cơm Linh Mễ', category: 'dish', rarity: 'common', basePrice: 20, source: 'cooked', originCityIds: [], descVi: 'Bát cơm nóng dẻo thơm, no lâu và không còn nặng bụng.', effect: { stamina: 22, fatigueRelief: 3 } },
  { id: 58, code: 'herb_congee', nameVi: 'Cháo Dược Thảo', category: 'dish', rarity: 'uncommon', basePrice: 44, source: 'cooked', originCityIds: [], descVi: 'Cháo nhừ nấu cùng dược thảo tím, ấm bụng và rút bớt đan độc.', effect: { stamina: 26, toxicityRelief: 8 } },
  { id: 59, code: 'roast_beast_meat', nameVi: 'Thịt Nướng Hải Diêm', category: 'dish', rarity: 'uncommon', basePrice: 40, source: 'cooked', originCityIds: [], descVi: 'Thịt yêu thú xát hải tinh diêm nướng than, lửa đã khử sạch yêu độc.', effect: { stamina: 45 } },
  { id: 60, code: 'bamboo_rice', nameVi: 'Cơm Lam Thanh Trúc', category: 'dish', rarity: 'uncommon', basePrice: 72, source: 'cooked', originCityIds: [], descVi: 'Cơm nướng trong ống linh trúc, món đi đường của người lữ hành.', effect: { stamina: 35, fatigueRelief: 8 } },
  { id: 61, code: 'brewed_dew_tea', nameVi: 'Trúc Lộ Trà Thang', category: 'dish', rarity: 'uncommon', basePrice: 38, source: 'cooked', originCityIds: [], descVi: 'Trà pha bằng nước vừa sôi, vị chát tan đi chỉ còn hương trúc.', effect: { fatigueRelief: 14, heartDemonRelief: 4 } },
  { id: 62, code: 'brewed_mist_tea', nameVi: 'Vân Vụ Trà Thang', category: 'dish', rarity: 'rare', basePrice: 92, source: 'cooked', originCityIds: [], descVi: 'Ấm trà mây núi pha đúng lửa, uống xong tâm cảnh lặng như hồ.', effect: { fatigueRelief: 22, exp: 10, heartDemonRelief: 14 } },
  { id: 63, code: 'jade_dew_soup', nameVi: 'Canh Ngọc Lộ Linh Nhục', category: 'dish', rarity: 'rare', basePrice: 110, source: 'cooked', originCityIds: [], descVi: 'Canh hầm Ngọc Lộ Linh Hoa với thịt yêu thú, tạp chất đã hớt sạch.', effect: { stamina: 70, qi: 25, fatigueRelief: 8 } },
  // Treasures that share an equipment slot with an ordinary piece; their stats live in equipment.js.
  { id: 64, code: 'frost_edge_sword', nameVi: 'Hàn Sương Kiếm', category: 'weapon', rarity: 'epic', basePrice: 290, originCityIds: [8, 23, 26, 37], descVi: 'Kiếm tôi trong huyền băng, lực kém kiếm phôi nhưng khí lạnh dò được cấm chế (+8 chiến lực, +10% thưởng bí cảnh).' },
  { id: 65, code: 'silver_scale_armor', nameVi: 'Ngân Lân Giáp', category: 'armor', rarity: 'epic', basePrice: 260, originCityIds: [13, 29, 31, 41], descVi: 'Giáp vảy bạc dẫn linh khí quanh thân (+6 chiến lực, +3 linh khí khi tĩnh tọa, giảm mệt khi thua).' },
  { id: 66, code: 'black_wind_packhorse', nameVi: 'Hắc Phong Đà Mã', category: 'mount', rarity: 'epic', basePrice: 270, originCityIds: [3, 19, 22, 39], descVi: 'Ngựa thồ bờm đen biên ải, không nhanh nhưng chở nặng (+40 sức mang).' },
  { id: 67, code: 'dragon_saliva_incense', nameVi: 'Long Diên Hương', category: 'incense', rarity: 'epic', basePrice: 230, originCityIds: [6, 13, 29, 41], descVi: 'Hương kết từ dãi rồng ngoài biển, khói dẫn lối vào bí cảnh (+2 linh khí khi tĩnh tọa, +8% thưởng bí cảnh).' },
  { id: 68, code: 'sea_calming_pearl', nameVi: 'Định Hải Châu', category: 'gem', rarity: 'epic', basePrice: 300, originCityIds: [6, 29, 31, 47], descVi: 'Châu trấn sóng Đông Hải, công thủ vẹn toàn (+4 chiến lực, +8% thưởng bí cảnh).' },
  { id: 69, code: 'dark_gold_ring', nameVi: 'Huyền Kim Giới', category: 'ring', rarity: 'epic', basePrice: 250, originCityIds: [5, 11, 35, 36], descVi: 'Nhẫn đúc huyền kim, chứa ít hơn nhẫn trữ vật nhưng có sát khí (+3 chiến lực, +10 sức mang).' },
  { id: 70, code: 'crimson_scale_belt', nameVi: 'Xích Lân Đai', category: 'belt', rarity: 'epic', basePrice: 260, originCityIds: [11, 20, 33, 42], descVi: 'Đai vảy xích xà, gọn nhẹ và hộ thân (+3 chiến lực, +15 sức mang).' }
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
  { id: 16, code: 'recipe_beast_core_pill', nameVi: 'Yêu Hạch Ngưng Đan Phương', category: 'alchemy', outputItemId: 12, outputQty: 1, fee: 32, ingredients: [{ itemId: 34, qty: 2 }, { itemId: 5, qty: 1 }], descVi: 'Tinh luyện 2 Yêu Hạch Hạ Phẩm cùng Dược Thảo thành 1 Trúc Cơ Đan.', minRealmTier: 1 },
  { id: 17, code: 'recipe_rune_flame', nameVi: 'Chế Ly Hỏa Phù Ấn', category: 'talisman', outputItemId: 39, outputQty: 1, fee: 18, ingredients: [{ itemId: 29, qty: 1 }, { itemId: 14, qty: 1 }], descVi: 'Khắc phù hỏa văn trên Thanh Trúc cùng Hỏa Linh Ngọc để khảm pháp bảo.', minRealmTier: 0 },
  { id: 18, code: 'recipe_rune_ward', nameVi: 'Chế Huyền Vũ Hộ Linh Phù', category: 'talisman', outputItemId: 41, outputQty: 1, fee: 20, ingredients: [{ itemId: 29, qty: 1 }, { itemId: 13, qty: 2 }], descVi: 'Dẫn linh ngọc vào trúc linh thành phù hộ thể chống mỏi và giữ đạo tâm.', minRealmTier: 0 },
  { id: 19, code: 'recipe_rune_wind', nameVi: 'Chế Ngự Phong Độn Phù', category: 'talisman', outputItemId: 42, outputQty: 1, fee: 20, ingredients: [{ itemId: 29, qty: 1 }, { itemId: 3, qty: 1 }], descVi: 'Vẽ độn phù trên Vân Cẩm và Thanh Trúc giúp mang nặng và né tuần tra hắc thị.', minRealmTier: 0 },
  { id: 20, code: 'recipe_rune_thunder', nameVi: 'Chế Cửu Tiêu Lôi Phù', category: 'talisman', outputItemId: 40, outputQty: 1, fee: 34, ingredients: [{ itemId: 34, qty: 1 }, { itemId: 14, qty: 1 }, { itemId: 29, qty: 1 }], descVi: 'Rút tinh khí Yêu Hạch vào Hỏa Linh Ngọc khắc Lôi Phù uy mãnh.', minRealmTier: 1 },
  { id: 21, code: 'recipe_rune_qi', nameVi: 'Chế Tụ Linh Trận Phù', category: 'talisman', outputItemId: 43, outputQty: 1, fee: 32, ingredients: [{ itemId: 13, qty: 2 }, { itemId: 30, qty: 1 }], descVi: 'Lấy Hải Bối Linh Châu làm trận nhãn ghép Tụ Linh Ngọc thành Trận Phù tụ nguyên.', minRealmTier: 1 },
  { id: 22, code: 'recipe_spirit_orb_core', nameVi: 'Ngưng Ngũ Hành Linh Châu', category: 'talisman', outputItemId: 44, outputQty: 1, fee: 60, ingredients: [{ itemId: 30, qty: 1 }, { itemId: 14, qty: 1 }, { itemId: 15, qty: 1 }], descVi: 'Dung hợp Hải Bối, Hỏa Linh và Huyền Băng thành Ngũ Hành Linh Châu — lõi ghép Đại Trận Đồ.', minRealmTier: 2 },
  { id: 23, code: 'recipe_wild_belt', nameVi: 'Chế Đai Da Yêu Thú', category: 'forging', outputItemId: 38, outputQty: 1, fee: 22, ingredients: [{ itemId: 45, qty: 4 }, { itemId: 23, qty: 1 }], descVi: 'Khâu 4 tấm Yêu Bì cùng Ngân Ti Tằm thành Đai Trữ Vật (+30 sức mang).', minRealmTier: 0 },
  { id: 24, code: 'recipe_rock_armor', nameVi: 'Rèn Nham Giáp Huyền Thiết', category: 'forging', outputItemId: 6, outputQty: 1, fee: 24, ingredients: [{ itemId: 48, qty: 2 }, { itemId: 31, qty: 1 }], descVi: 'Nung Nham Giáp Phiến với Huyền Thiết Nguyên Quặng đúc Huyền Thiết Giáp.', minRealmTier: 1 },
  { id: 25, code: 'recipe_venom_clear_mind', nameVi: 'Dĩ Độc Thanh Tâm Đan', category: 'alchemy', outputItemId: 25, outputQty: 1, fee: 18, ingredients: [{ itemId: 47, qty: 1 }, { itemId: 32, qty: 1 }], descVi: 'Dùng Độc Nang và Sa Mạc Cam Thảo lấy độc công độc, ra 1 Thanh Tâm Đan.', minRealmTier: 0 },
  { id: 26, code: 'recipe_bone_foundation', nameVi: 'Linh Cốt Trúc Cơ Đan', category: 'alchemy', outputItemId: 12, outputQty: 1, fee: 28, ingredients: [{ itemId: 46, qty: 2 }, { itemId: 34, qty: 1 }], descVi: 'Tinh luyện 2 Linh Cốt và 1 Yêu Hạch Hạ Phẩm thành Trúc Cơ Đan.', minRealmTier: 1 },
  { id: 27, code: 'recipe_fire_core_sword', nameVi: 'Dung Hỏa Tinh Kiếm Phôi', category: 'forging', outputItemId: 16, outputQty: 1, fee: 24, ingredients: [{ itemId: 52, qty: 1 }, { itemId: 46, qty: 1 }], descVi: 'Hòa Hỏa Tinh Hạch vào Linh Cốt rèn nên Kiếm Phôi Thục Sơn.', minRealmTier: 1 },
  { id: 28, code: 'recipe_thunder_ward', nameVi: 'Lôi Vũ Hộ Mạch Phù', category: 'forging', outputItemId: 28, outputQty: 1, fee: 26, ingredients: [{ itemId: 54, qty: 1 }, { itemId: 17, qty: 2 }], descVi: 'Dẫn điện quang Lôi Vũ vào 2 lá Bùa Hộ Thân tạo Hộ Mạch Độ Kiếp Phù.', minRealmTier: 1 },
  { id: 29, code: 'recipe_frost_core_pill', nameVi: 'Hàn Lân Kết Kim Đan', category: 'alchemy', outputItemId: 26, outputQty: 1, fee: 40, ingredients: [{ itemId: 53, qty: 1 }, { itemId: 12, qty: 1 }], descVi: 'Lấy hàn khí Hàn Băng Lân ổn định Trúc Cơ Đan, ngưng thành Kết Kim Đan.', minRealmTier: 2 },
  { id: 30, code: 'recipe_king_blood_nascent', nameVi: 'Vương Huyết Hóa Anh Đan', category: 'alchemy', outputItemId: 27, outputQty: 1, fee: 65, ingredients: [{ itemId: 55, qty: 1 }, { itemId: 26, qty: 1 }], descVi: 'Nhỏ Vương Thú Tinh Huyết vào Kết Kim Đan luyện ra Hóa Anh Đan.', minRealmTier: 3 },
  { id: 31, code: 'recipe_middle_core', nameVi: 'Hóa Sát Kết Kim Phương', category: 'alchemy', outputItemId: 26, outputQty: 1, fee: 45, ingredients: [{ itemId: 35, qty: 1 }, { itemId: 5, qty: 2 }], descVi: 'Lấy dược thảo hóa sát khí trong Yêu Hạch Trung Phẩm, luyện thành Kết Kim Đan.', minRealmTier: 2 },
  { id: 32, code: 'recipe_thunder_core', nameVi: 'Thuần Lôi Hóa Anh Phương', category: 'alchemy', outputItemId: 27, outputQty: 1, fee: 75, ingredients: [{ itemId: 36, qty: 1 }, { itemId: 32, qty: 1 }], descVi: 'Dùng Sa Mạc Cam Thảo thuần hóa lôi sát, ngưng Thiên Lôi Tinh Hạch thành Hóa Anh Đan.', minRealmTier: 3 }
];

/** What turns a raw item into something without its side effect. */
export const REFINE_HINT_VI = { cook: 'Nấu hoặc pha chế để khử tác dụng phụ', alchemy: 'Luyện thành đan để khử tác dụng phụ' };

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
  ring: 'Nhẫn trữ', belt: 'Đai trữ', beastpart: 'Yêu tài', dish: 'Linh thiện'
};

export const RARITY_VI = {
  common: 'Phàm phẩm', uncommon: 'Hoàng phẩm', rare: 'Huyền phẩm', epic: 'Địa phẩm', legendary: 'Thiên phẩm'
};

const ITEM_GROUP_BY_CATEGORY = {
  pill: 'pill', herb: 'material', ore: 'material', incense: 'material', beastpart: 'material',
  weapon: 'gear', armor: 'gear', mount: 'gear', talisman: 'gear', ring: 'gear', belt: 'gear'
};

/** Filter tag of an item: pill, material, gear, or trade for the rest. */
export function itemGroup(category) {
  return ITEM_GROUP_BY_CATEGORY[category] ?? 'trade';
}

/** Markets carry ordinary goods everywhere; wild monster parts and earth/heaven treasures only sell at origin cities. */
export function isSoldAt(item, cityId) {
  if (item.source === 'cooked') return false;
  if (item.source === 'wild') return item.originCityIds.includes(Number(cityId));
  return !(item.rarity === 'epic' || item.rarity === 'legendary') || item.originCityIds.includes(Number(cityId));
}

export function findItem(itemId) {
  const id = typeof itemId === 'string' ? Number(itemId) : itemId;
  if (!Number.isInteger(id)) return null;
  return ITEMS.find((item) => item.id === id) ?? null;
}
