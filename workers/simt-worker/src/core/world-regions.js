// The wide world beyond the original Cửu Châu continent.
//
// Every x/y in this file is an absolute world coordinate on WORLD_CANVAS. The original continent
// (cities 1..60, realms 1..24) was authored on a 2800x1880 canvas; it now sits inside the wide world
// at HOME_SHIFT, unchanged in shape. Ids are save data: append new ones, never renumber.

export const HOME_SHIFT = { x: 2300, y: 760 };

export const WORLD_CANVAS = {
  width: 7200,
  height: 4200,
  offsetX: 960 + HOME_SHIFT.x,
  offsetY: 580 + HOME_SHIFT.y
};

export const HOME_CONTINENT = 'trung_tho';
const HOME_CITY_COUNT = 60;

// x/y/zoom is where the map camera goes when the player jumps to the continent.
export const CONTINENTS = [
  { code: 'trung_tho', nameVi: 'Trung Thổ Cửu Châu', nameHan: '中土', x: 3420, y: 1600, zoom: 0.42, art: 'thien_kinh' },
  { code: 'bac_cuc', nameVi: 'Cực Bắc Tuyết Nguyên', nameHan: '極北', x: 3540, y: 360, zoom: 0.5, art: 'cuc_quang' },
  { code: 'pham_am', nameVi: 'Phạm Âm Phật Thổ', nameHan: '梵音', x: 2680, y: 3300, zoom: 0.68, art: 'bach_ngoc' },
  { code: 'van_dao', nameVi: 'Nam Minh Vạn Đảo', nameHan: '南冥', x: 3980, y: 3240, zoom: 0.6, art: 'long_loan' },
  { code: 'tinh_sa', nameVi: 'Tinh Sa Đại Mạc', nameHan: '星沙', x: 1480, y: 2030, zoom: 0.66, art: 'khong_trung' },
  { code: 'vu_an', nameVi: 'Vụ Ẩn Cổ Lục', nameHan: '霧隱', x: 1100, y: 800, zoom: 0.5, art: 'van_dien' },
  { code: 'xich_duong', nameVi: 'Xích Dương Đại Lục', nameHan: '赤陽', x: 1040, y: 3240, zoom: 0.5, art: 'hau_dien' },
  { code: 'loi_nguyen', nameVi: 'Lôi Điểu Thần Châu', nameHan: '雷原', x: 6180, y: 900, zoom: 0.5, art: 'loi_dieu' },
  { code: 'vu_xa', nameVi: 'Vũ Xà Lâm Châu', nameHan: '羽蛇', x: 6300, y: 2520, zoom: 0.46, art: 'xa_thap' },
  { code: 'hong_hoang', nameVi: 'Hồng Hoang Thạch Châu', nameHan: '洪荒', x: 5600, y: 3420, zoom: 0.56, art: 'xich_nham' },
  { code: 'vinh_da', nameVi: 'Vĩnh Dạ Băng Uyên', nameHan: '永夜', x: 2060, y: 3860, zoom: 0.85, art: 'nam_cuc' }
];

export const WORLD_FACTIONS = [
  { id: 9, code: 'vuan', nameVi: 'Vụ Ẩn Chư Thần Điện', color: '#5a7ba8', element: 'azure', descVi: 'Liên minh thần điện bạch ngọc và kỵ sĩ cổ bảo, giữ lửa thánh trên đỉnh thần sơn sau màn sương.' },
  { id: 10, code: 'tinhsa', nameVi: 'Tinh Sa Nguyệt Minh', color: '#b5762a', element: 'gold', descVi: 'Các thương vương ốc đảo xem sao dẫn lối, nắm trọn thương lộ từ Tinh Sa tới bến Xích Dương.' },
  { id: 11, code: 'phamam', nameVi: 'Phạm Âm Phật Quốc', color: '#c4673a', element: 'crimson', descVi: 'Chùa tháp và cổ quốc hương liệu chung một pháp luân, giáo hóa từ thánh hà Phạm Âm tới vạn đảo Nam Minh.' },
  { id: 12, code: 'yushe', nameVi: 'Vũ Xà Lôi Điểu Minh', color: '#2f8a83', element: 'jade', descVi: 'Bộ tộc của chim sấm và rắn lông vũ thề giữ rừng thiêng, thác lớn cùng các thành mây.' }
];

// [id, code, name, continent, region, x, y, priceFactorPermille, danger, tier, biome, climate, topography,
//  specialty, second specialty, faction, governor, sublocations, resource item ids]
const REGION_CITY_SEEDS = [
  // Cực Bắc Tuyết Nguyên
  [61, 'cuc_quang_trai', 'Cực Quang Băng Trại', 'bac_cuc', 'Cực Bắc', 3700, 260, 1210, 4, 'citadel', 'Đài Nguyên Cực Quang', 'Nửa năm đêm dài', 'Trại lều da tuần lộc dưới dải cực quang lục bích', 'Huyền Băng Tinh', 'Huyền Thiết Nguyên Quặng', 3, 'Tuyết Lộc Tát Mãn', ['Đài Ngắm Cực Quang', 'Bãi Tuần Lộc', 'Lửa Trại Tát Mãn', 'Hang Băng Lam'], [15, 31]],
  [62, 'bang_kinh_ho', 'Băng Kính Linh Hồ Trấn', 'bac_cuc', 'Cực Bắc', 3150, 330, 1130, 3, 'citadel', 'Linh Hồ Vạn Trượng', 'Lạnh trong khô ráo', 'Trấn gỗ bên hồ sâu nhất thiên hạ, mặt băng trong như gương', 'Hải Bối Linh Châu', 'Huyền Băng Tinh', 7, 'Lam Hồ Ngư Tôn', ['Bến Băng Trong', 'Đảo Tát Mãn', 'Làng Cá Khô', 'Suối Nóng Bờ Đông'], [15, 5]],
  [63, 'bang_hoa_nhai', 'Băng Hỏa Nhai Thành', 'bac_cuc', 'Cực Bắc', 4560, 430, 1240, 5, 'citadel', 'Hỏa Sơn Giữa Tuyết', 'Tuyết rơi trên dung nham', 'Bán đảo trăm ngọn hỏa sơn khói trắng nhìn ra biển băng', 'Hỏa Linh Ngọc', 'Huyền Băng Tinh', 3, 'Băng Hỏa Lão Tổ', ['Thung Lũng Mạch Phun', 'Vách Gấu Bắt Cá', 'Cảng Khói Trắng'], [14, 15]],
  [64, 'thiet_son_trai', 'Vạn Lý Thiết Sơn Trại', 'bac_cuc', 'Cực Bắc', 2560, 420, 1080, 3, 'citadel', 'Hắc Thiết Sơn Mạch', 'Rừng tùng gió lớn', 'Dãy núi quặng đen dài vạn dặm như lưng rồng nằm', 'Huyền Thiết Nguyên Quặng', 'Hổ Phách Tinh', 6, 'Thiết Sơn Đại Chùy', ['Mỏ Lục Bảo Cũ', 'Hẻm Gió Sắt', 'Lò Rèn Vạn Búa'], [31, 21]],

  // Phạm Âm Phật Thổ
  [65, 'van_dang', 'Vạn Đăng Thánh Thành', 'pham_am', 'Phạm Âm', 2640, 3010, 1120, 2, 'capital', 'Thánh Hà Bách Độ', 'Nóng ẩm khói hương', 'Bậc đá trăm bến bên sông thiêng, đèn hoa đăng trôi suốt đêm', 'Trầm Hương', 'Vân Cẩm Linh Ti', 11, 'Vạn Đăng Thượng Sư', ['Bến Hoa Đăng', 'Ngõ Lụa Vàng', 'Đàn Tế Bình Minh', 'Tháp Chuông Đồng'], [8, 3]],
  [66, 'bach_ngoc_lang', 'Bạch Ngọc Lăng Thành', 'pham_am', 'Phạm Âm', 2440, 3200, 1160, 2, 'citadel', 'Lăng Ngọc Bên Sông', 'Nắng vàng sương sớm', 'Lăng mộ cẩm thạch trắng một vị vua xây cho người thương', 'Linh Trà Vân Vụ', 'Trà Long Tỉnh', 11, 'Nguyệt Quang Công Chúa', ['Hồ Soi Bóng', 'Vườn Bốn Dòng', 'Xưởng Khảm Đá'], [22, 9]],
  [67, 'linh_thuu', 'Linh Thứu Phật Trấn', 'pham_am', 'Phạm Âm', 2720, 3270, 1060, 2, 'citadel', 'Thạch Quật Phật Sơn', 'Khô mát trên cao', 'Quần thể hang chạm nguyên khối nơi cao tăng nhập định', 'Trầm Hương', 'Đạo Kinh Tàn Quyển', 11, 'Vô Ưu Thiền Sư', ['Hang Vạn Phật', 'Rừng Sa La', 'Điện Tạc Nguyên Khối'], [18, 8]],
  [68, 'huong_lieu_cang', 'Hương Liệu Đại Cảng', 'pham_am', 'Phạm Âm', 2865, 3480, 1090, 2, 'citadel', 'Duyên Hải Hồ Tiêu', 'Gió mùa mang mưa', 'Bến buồm tam giác chất đầy hồ tiêu, quế và nghệ', 'Trầm Hương', 'Linh Trà Vân Vụ', 11, 'Hồ Tiêu Thương Chủ', ['Chợ Quế Hồi', 'Đầm Phá Lưới Vó', 'Xưởng Thuyền Buồm Tam Giác'], [8, 22]],
  [69, 'su_hong_dao', 'Sư Hống Đảo Quốc', 'pham_am', 'Phạm Âm', 2620, 3740, 1170, 3, 'citadel', 'Hòn Đảo Hồng Ngọc', 'Nhiệt đới mát núi', 'Vương cung dựng trên lưng thạch sư khổng lồ giữa rừng quế', 'Hổ Phách Tinh', 'Linh Trà Vân Vụ', 11, 'Sư Tử Vương Tôn', ['Sư Tử Nham Cung', 'Đồi Trà Mây', 'Chợ Đá Quý'], [21, 2]],

  // Nam Minh Vạn Đảo
  [70, 'lien_thap', 'Liên Tháp Thần Thành', 'van_dao', 'Nam Minh', 3640, 3040, 1100, 3, 'capital', 'Rừng Già Thần Điện', 'Nóng ẩm mưa rào', 'Kinh thành đá với tháp búp sen, rễ cây ôm lấy tường cổ', 'Trầm Hương', 'Ngân Ti Tằm', 11, 'Tứ Diện Thần Vương', ['Đền Búp Sen', 'Hào Nước Vuông', 'Đền Rễ Cây', 'Hồ Bình Minh'], [8, 33]],
  [71, 'van_thap', 'Vạn Tháp Hồng Nguyên', 'van_dao', 'Nam Minh', 3440, 3240, 1070, 2, 'citadel', 'Bình Nguyên Vạn Tháp', 'Khô nóng sương sớm', 'Hai nghìn ngôi tháp gạch đỏ mọc giữa đồng bằng sương', 'Linh Trà Vân Vụ', 'Ngân Ti Tằm', 11, 'Kim Tháp Trưởng Lão', ['Tháp Chuông Vàng', 'Bến Sông Bè Gỗ', 'Đồi Thả Thiên Đăng'], [22, 21]],
  [72, 'long_vinh', 'Long Vịnh Ngọc Trấn', 'van_dao', 'Nam Minh', 3960, 2870, 1080, 2, 'citadel', 'Vịnh Rồng Đáp', 'Gió biển sương bạc', 'Làng chài nổi giữa hàng nghìn đảo đá xanh rồng nhả ngọc', 'Hải Bối Linh Châu', 'Muối Biển', 8, 'Long Vịnh Ngư Cô', ['Hang Nhũ Long', 'Làng Chài Nổi', 'Đảo Song Kê', 'Chợ Thuyền Sớm'], [30, 4]],
  [73, 'van_thuong_hai', 'Vạn Thương Hải Thị', 'van_dao', 'Nam Minh', 3720, 3480, 1050, 2, 'citadel', 'Eo Biển Vạn Thương', 'Nóng ẩm quanh năm', 'Thương cảng yết hầu, tám mươi thứ tiếng mặc cả mỗi sáng', 'Trầm Hương', 'Thiết Giáp', 11, 'Hải Hiệp Tổng Quản', ['Phố Trăm Ngôn Ngữ', 'Cầu Cảng Eo Biển', 'Quán Mì Thương Khách'], [4, 8]],
  [74, 'long_viem', 'Long Viêm Hỏa Đảo', 'van_dao', 'Nam Minh', 4140, 3640, 1150, 4, 'citadel', 'Đảo Hỏa Sơn Mạn Đà', 'Nóng ẩm tro bụi', 'Tháp mạn đà la chín tầng giữa vòng hỏa sơn', 'Hỏa Linh Ngọc', 'Linh Trà Vân Vụ', 11, 'Mạn Đà Hỏa Sư', ['Tháp Mạn Đà Chín Tầng', 'Miệng Núi Khói Xanh', 'Rạp Rối Bóng'], [14, 22]],
  [75, 'huong_dao', 'Hương Đảo Đinh Tử', 'van_dao', 'Nam Minh', 4560, 3260, 1230, 3, 'citadel', 'Quần Đảo Đinh Hương', 'Gió thơm mùa hạ', 'Chuỗi đảo nhỏ nơi đinh hương và nhục đậu khấu quý hơn vàng', 'Trầm Hương', 'Dạ Minh Châu', 5, 'Đinh Hương Đảo Chủ', ['Rừng Đinh Hương', 'Rạn San Hô Bảy Màu', 'Pháo Đài Thương Quán'], [8, 30]],

  // Tinh Sa Đại Mạc
  [76, 'khong_trung_thanh', 'Không Trung Hoa Thành', 'tinh_sa', 'Tinh Sa', 1160, 2020, 1140, 3, 'citadel', 'Vườn Treo Song Hà', 'Khô nóng gió sông', 'Thành gạch men lam với vườn treo và tháp bậc chạm trời', 'Sa Mạc Cam Thảo', 'Gạo Linh Điền', 10, 'Song Hà Tinh Quan', ['Vườn Treo Bảy Tầng', 'Cổng Men Lam', 'Tháp Thông Thiên Dở Dang'], [1, 32]],
  [77, 'hong_nham', 'Hồng Nham Cổ Thành', 'tinh_sa', 'Tinh Sa', 1340, 2200, 1190, 3, 'citadel', 'Hẻm Đá Hoa Hồng', 'Ngày nóng đêm lạnh', 'Kinh đô khắc vào vách đá hồng cuối một hẻm núi nghìn bước', 'Sa Mạc Cam Thảo', 'Trầm Hương', 10, 'Hồng Nham Ẩn Vương', ['Hẻm Nghìn Bước', 'Bảo Khố Hồng Nham', 'Đêm Vạn Nến'], [32, 8]],
  [78, 'tue_tinh', 'Tuệ Tinh Viên Thành', 'tinh_sa', 'Tinh Sa', 1380, 1860, 1080, 2, 'capital', 'Viên Thành Trí Tuệ', 'Khô ráo gió nhẹ', 'Thành tròn có thư viện lớn nhất sa mạc và chợ đèn thần', 'Đạo Kinh Tàn Quyển', 'Sa Mạc Cam Thảo', 10, 'Tinh Nguyệt Triết Vương', ['Trí Tuệ Cung', 'Chợ Đèn Thần', 'Phố Kể Chuyện Nghìn Đêm', 'Bến Sông Tròn'], [18, 32]],
  [79, 'bach_tru', 'Bách Trụ Vương Đô', 'tinh_sa', 'Tinh Sa', 1620, 1980, 1110, 3, 'citadel', 'Cao Nguyên Bách Trụ', 'Khô mát trên cao', 'Điện trăm cột trên bệ đá, lửa thánh cháy nghìn năm', 'Vân Cẩm Linh Ti', 'Xích Diệm Linh Mã', 10, 'Bái Hỏa Thánh Chủ', ['Điện Trăm Cột', 'Đền Lửa Thánh', 'Vườn Hồng Thi Nhân'], [3, 7]],
  [80, 'lam_dinh', 'Lam Đỉnh Thương Thành', 'tinh_sa', 'Tinh Sa', 1960, 1800, 1040, 3, 'citadel', 'Ngã Tư Thương Lộ', 'Khô nóng gió đồng', 'Quảng trường mái vòm men lam giữa ngã tư mọi đoàn lạc đà', 'Vân Cẩm Linh Ti', 'Xích Diệm Linh Mã', 10, 'Lam Đỉnh Thương Vương', ['Quảng Trường Cát', 'Đài Thiên Văn Cổ', 'Khách Điếm Lạc Đà'], [3, 7]],

  // Vụ Ẩn Cổ Lục
  [81, 'than_son_thanh', 'Thần Sơn Thánh Thành', 'vu_an', 'Vụ Ẩn', 1500, 1190, 1130, 2, 'capital', 'Vách Mây Bạch Ngọc', 'Nắng ấm gió biển', 'Điện bạch ngọc trên vách mây, dưới chân là nội hải và rừng tùng bạc', 'Linh Trà Vân Vụ', 'Đạo Kinh Tàn Quyển', 9, 'Trí Tuệ Nữ Tế Tư', ['Điện Vách Mây', 'Quảng Trường Luận Đạo', 'Đài Bán Nguyệt', 'Vườn Tùng Bạc'], [18, 5]],
  [82, 'vinh_hang_thanh', 'Vĩnh Hằng Đấu Thành', 'vu_an', 'Vụ Ẩn', 1220, 1260, 1120, 3, 'citadel', 'Miệng Núi Lửa Tắt', 'Hè khô đông ẩm', 'Đấu trường khoét trong lòng núi lửa tắt, năm vạn chỗ chưa bao giờ trống', 'Thiết Giáp', 'Đạo Kinh Tàn Quyển', 9, 'Bất Bại Đấu Tướng', ['Đại Đấu Trường', 'Cầu Dẫn Nước', 'Suối Ước Nguyện', 'Con Đường Lát Đá'], [6, 1]],
  [83, 'luong_hai_mon', 'Lưỡng Hải Kim Môn', 'vu_an', 'Vụ Ẩn', 1850, 1390, 1060, 2, 'citadel', 'Eo Biển Giao Lục', 'Gió hai biển', 'Thành mái vàng đứng trên mũi đất chẻ đôi hai biển', 'Vân Cẩm Linh Ti', 'Trầm Hương', 9, 'Kim Môn Hoàng Tôn', ['Kim Đỉnh Thánh Điện', 'Chợ Mái Vòm', 'Bể Nước Ngầm Nghìn Cột'], [3, 8]],
  [84, 'cu_thach_dao', 'Cự Thạch Vụ Đảo', 'vu_an', 'Vụ Ẩn', 300, 1120, 1100, 3, 'citadel', 'Đảo Sương Cổ Trận', 'Mưa bụi quanh năm', 'Vòng cự thạch thượng cổ giữa đồng cỏ sương, long mạch hội tụ', 'Huyền Thiết Nguyên Quặng', 'Linh Trà Vân Vụ', 9, 'Lục Bào Đại Sư', ['Vòng Cự Thạch', 'Hồ Kiếm Tiên Nữ', 'Lâu Đài Sương'], [31, 28]],
  [85, 'bang_hoa_dao', 'Băng Hỏa Lộ Đảo', 'vu_an', 'Vụ Ẩn', 330, 420, 1220, 4, 'citadel', 'Đảo Băng Phun Lửa', 'Gió lạnh hơi nóng', 'Đảo sông băng nằm trên lò lửa, suối phun cao trăm thước', 'Hỏa Linh Ngọc', 'Huyền Băng Tinh', 9, 'Dung Nham Nữ Thi Sĩ', ['Suối Phun Lớn', 'Bãi Cát Đen', 'Khe Nứt Địa Mạch'], [14, 15]],
  [86, 'hiep_loan', 'Hiệp Loan Chiến Trại', 'vu_an', 'Vụ Ẩn', 900, 330, 1150, 4, 'citadel', 'Vịnh Hẹp Long Thuyền', 'Lạnh ẩm gió biển', 'Long thuyền neo dưới vách đá nghìn thước của xứ thần sấm', 'Muối Biển', 'Thiết Giáp', 9, 'Lôi Chùy Hải Vương', ['Bến Long Thuyền', 'Đại Sảnh Rượu Mật', 'Bia Đá Cổ Tự'], [4, 6]],
  [87, 'hac_sam_bao', 'Hắc Sâm Cổ Bảo', 'vu_an', 'Vụ Ẩn', 860, 960, 1090, 3, 'citadel', 'Rừng Đen Cổ Tích', 'Mát lạnh sương mù', 'Lâu đài tháp nhọn trên đỉnh rừng thông đen đầy chuyện kể', 'Kiếm Phôi Thục Sơn', 'Hổ Phách Tinh', 9, 'Bạch Dạ Bá Tước', ['Tháp Thiên Nga', 'Xưởng Cơ Quan', 'Tiệm Thuốc Trong Rừng'], [16, 21]],
  [88, 'thuy_thanh', 'Thủy Thượng Hoa Thành', 'vu_an', 'Vụ Ẩn', 1010, 1110, 1180, 1, 'citadel', 'Thành Trăm Kênh', 'Ẩm mát sương biển', 'Thành phố trên cọc gỗ, phố là kênh và xe là thuyền', 'Hải Bối Linh Châu', 'Vân Cẩm Linh Ti', 9, 'Hoa Diện Tổng Đốc', ['Cầu Vọng Nguyệt', 'Lò Thổi Lưu Ly', 'Lễ Hội Mặt Nạ'], [30, 3]],
  [89, 'kim_dinh_thanh', 'Kim Đỉnh Tuyết Thành', 'vu_an', 'Vụ Ẩn', 1600, 620, 1080, 3, 'citadel', 'Tuyết Nguyên Kim Đỉnh', 'Đông dài hè ngắn', 'Thành đỏ với chùm mái vàng giữa rừng bạch dương tuyết', 'Hổ Phách Tinh', 'Huyền Thiết Nguyên Quặng', 9, 'Bạch Hùng Đại Công', ['Quảng Trường Hồng Tuyết', 'Nhà Tắm Hơi Bạch Dương', 'Chợ Búp Bê Gỗ'], [21, 31]],

  // Xích Dương Đại Lục
  [90, 'nhat_luan', 'Nhật Luân Thần Thành', 'xich_duong', 'Xích Dương', 1400, 2750, 1130, 3, 'capital', 'Thần Hà Nhật Đàn', 'Nắng gắt trời trong', 'Vành nhật luân bằng đá vàng treo trên dòng thần hà, ngày đêm không tắt', 'Đạo Kinh Tàn Quyển', 'Gạo Linh Điền', 10, 'Thái Dương Pháp Vương', ['Nhật Luân Đại Đàn', 'Cửa Thần Thú Im Lặng', 'Bến Thuyền Cánh Buồm', 'Thung Lũng Các Vua'], [18, 1]],
  [91, 'kim_sa_thu', 'Kim Sa Thư Thành', 'xich_duong', 'Xích Dương', 660, 2840, 1200, 4, 'citadel', 'Rìa Đại Mạc Vàng', 'Nóng khô bụi đỏ', 'Thành đất nện nơi vàng, muối và sách đổi ngang nhau', 'Muối Biển', 'Đạo Kinh Tàn Quyển', 10, 'Hoàng Kim Đại Vương', ['Thánh Đường Đất Nện', 'Thư Khố Sa Mạc', 'Chợ Muối Vàng'], [4, 18]],
  [92, 'hoa_nguyen_trai', 'Hỏa Nguyên Tuyết Sơn Trại', 'xich_duong', 'Xích Dương', 1180, 3130, 1110, 4, 'citadel', 'Thảo Nguyên Vạn Thú', 'Nắng ấm gió đồng', 'Trại chăn thả dưới ngọn tuyết sơn duy nhất giữa hỏa nguyên', 'Yêu Hạch Hạ Phẩm', 'Trà Long Tỉnh', 12, 'Trường Mâu Tộc Trưởng', ['Đồng Cỏ Đại Di Cư', 'Miệng Núi Vạn Thú', 'Vũ Điệu Nhảy Cao'], [34, 2]],
  [93, 'loi_vu_thac', 'Lôi Vụ Thác Thành', 'xich_duong', 'Xích Dương', 840, 3370, 1160, 4, 'citadel', 'Khói Sấm Đại Thác', 'Hơi nước mù trời', 'Bức màn nước rộng nghìn trượng gầm như sấm, cầu vồng không tắt', 'Dạ Minh Châu', 'Ngọc Lộ Linh Hoa', 12, 'Lôi Vụ Nữ Vu', ['Màn Nước Nghìn Trượng', 'Cầu Vồng Đêm', 'Thành Đá Không Vữa'], [9, 33]],
  [94, 'hau_dien', 'Hầu Diện Linh Đảo', 'xich_duong', 'Xích Dương', 1840, 3180, 1190, 3, 'citadel', 'Đảo Cây Lộn Ngược', 'Nắng khô gió biển', 'Đại lộ cổ thụ như rễ mọc lên trời, linh hầu mắt vàng', 'Thanh Trúc Linh Mộc', 'Trầm Hương', 12, 'Linh Hầu Trưởng Lão', ['Đại Lộ Rễ Trời', 'Rừng Đá Lưỡi Dao', 'Bãi Linh Hầu'], [29, 33]],
  [95, 'phong_bao_giac', 'Phong Bạo Hải Giác', 'xich_duong', 'Xích Dương', 520, 3740, 1140, 3, 'citadel', 'Mũi Bão Hai Đại Dương', 'Gió lớn mát mẻ', 'Mũi đất cuối trời nơi hai đại dương gặp nhau dưới núi Bàn Cờ', 'Dạ Minh Châu', 'Hải Bối Linh Châu', 10, 'Phong Bạo Hải Thủ', ['Núi Bàn Cờ', 'Hải Đăng Cuối Trời', 'Bãi Linh Cầm'], [9, 30]],

  // Lôi Điểu Thần Châu
  [96, 'loi_dieu_thac', 'Lôi Điểu Đại Thác', 'loi_nguyen', 'Lôi Nguyên', 6560, 1120, 1130, 3, 'capital', 'Ngũ Hồ Đại Thác', 'Bốn mùa rõ rệt', 'Thác móng ngựa giữa năm hồ lớn, chim sấm làm tổ trong mây', 'Tụ Linh Ngọc', 'Ngọc Lộ Linh Hoa', 12, 'Lôi Điểu Đại Tù Trưởng', ['Vành Móng Ngựa', 'Rừng Phong Đỏ', 'Nhà Dài Ngũ Tộc', 'Động Sau Màn Nước'], [13, 33]],
  [97, 'dai_hiep_coc', 'Đại Hiệp Cốc Trại', 'loi_nguyen', 'Lôi Nguyên', 5900, 1300, 1150, 4, 'citadel', 'Vực Đỏ Vạn Tầng', 'Khô nóng trong veo', 'Khe vực đỏ sâu nghìn trượng, mỗi tầng đá là một kỷ nguyên', 'Hỏa Linh Ngọc', 'Sa Mạc Cam Thảo', 12, 'Hồng Nham Ưng Nhãn', ['Mép Vực Phía Nam', 'Nhà Trên Vách Đá', 'Khe Sóng Đá'], [14, 32]],
  [98, 'da_nguu_nguyen', 'Dã Ngưu Đại Nguyên', 'loi_nguyen', 'Lôi Nguyên', 6180, 960, 1070, 3, 'citadel', 'Thảo Nguyên Vô Tận', 'Gió đồng bão lớn', 'Lều da nhọn giữa đại nguyên, đàn dã ngưu chạy như sấm', 'Xích Diệm Linh Mã', 'Thiết Giáp', 12, 'Bạch Ngưu Nữ Thần Tế', ['Vòng Lều Lớn', 'Tháp Đá Quỷ', 'Mạch Phun Đúng Giờ'], [7, 34]],
  [99, 'cu_sam_tran', 'Cự Sam Lâm Trấn', 'loi_nguyen', 'Lôi Nguyên', 5640, 1030, 1120, 2, 'citadel', 'Rừng Cây Chọc Trời', 'Sương biển mát lạnh', 'Trấn gỗ dưới rừng cự sam ba nghìn tuổi, thân cây rộng như nhà', 'Kiếm Phôi Thục Sơn', 'Thanh Trúc Linh Mộc', 12, 'Thiên Niên Mộc Ông', ['Cây Đường Hầm', 'Cột Vật Tổ', 'Vách Sương Bờ Tây'], [29, 16]],
  [100, 'kim_tuyet_trai', 'Kim Tuyết Biên Trại', 'loi_nguyen', 'Lôi Nguyên', 5560, 460, 1250, 5, 'citadel', 'Tuyết Sơn Kim Sa', 'Giá lạnh gió buốt', 'Trại đãi vàng dưới ngọn tuyết sơn cao nhất trời đông', 'Huyền Băng Tinh', 'Hổ Phách Tinh', 3, 'Bạch Hùng Thợ Săn', ['Suối Đãi Vàng', 'Đường Xe Chó Kéo', 'Vịnh Sông Băng'], [15, 21]],

  // Vũ Xà Lâm Châu
  [101, 'hai_tac_loan', 'Hải Tặc Loan', 'vu_xa', 'Vũ Xà', 5470, 1795, 1210, 5, 'citadel', 'Biển Ngọc Lam', 'Nắng gió bão mùa', 'Vịnh nước ngọc giấu cờ đen, rượu mía và bản đồ kho báu', 'Dạ Minh Châu', 'Muối Biển', 5, 'Hắc Kỳ Nữ Thuyền Trưởng', ['Quán Rượu Mắt Chột', 'Bãi Kho Báu', 'Pháo Đài San Hô'], [9, 4]],
  [102, 'vu_xa_thanh', 'Vũ Xà Thần Thành', 'vu_xa', 'Vũ Xà', 6180, 2070, 1140, 3, 'capital', 'Rừng Thấp Giếng Thiêng', 'Nóng ẩm chim hót', 'Tháp xoắn như thân rắn quấn quanh cổ thụ, vảy ngọc sáng lên lúc mưa', 'Linh Trà Vân Vụ', 'Ngọc Lộ Linh Hoa', 12, 'Vũ Xà Đại Tế Tư', ['Tháp Vũ Xà', 'Sân Tế Thiêng', 'Đài Quan Tinh Vỏ Ốc', 'Giếng Thiêng'], [22, 33]],
  [103, 'ho_tam_do', 'Hồ Tâm Đế Đô', 'vu_xa', 'Vũ Xà', 5820, 2010, 1110, 3, 'citadel', 'Đế Đô Trên Hồ', 'Cao nguyên ôn hòa', 'Đế đô dựng trên đảo giữa hồ, ruộng nổi trổ hoa bốn mùa', 'Hỏa Linh Ngọc', 'Gạo Linh Điền', 12, 'Thái Dương Ưng Hoàng', ['Ruộng Nổi Hoa', 'Đại Lộ Tổ Linh', 'Chợ Linh Đậu'], [1, 14]],
  [104, 'van_dinh_thanh', 'Vân Đỉnh Cổ Thành', 'vu_xa', 'Vũ Xà', 6500, 2590, 1180, 4, 'citadel', 'Thành Trên Mây', 'Nắng gắt đêm giá', 'Thành đá khít không vữa trên yên núi, mây trôi dưới chân', 'Vân Cẩm Linh Ti', 'Tụ Linh Ngọc', 12, 'Thái Dương Trinh Nữ', ['Đá Buộc Mặt Trời', 'Ruộng Bậc Thang Mây', 'Cầu Dây Cỏ'], [3, 13]],
  [105, 'hac_ha_lam', 'Hắc Hà Lâm Thành', 'vu_xa', 'Vũ Xà', 6700, 2260, 1160, 5, 'citadel', 'Biển Rừng Đại Hà', 'Mưa mỗi ngày', 'Nhà sàn trên đại hà lớn nhất thiên hạ, cá heo hồng dẫn đường', 'Ngọc Lộ Linh Hoa', 'Dược Thảo Bạch Thủy', 12, 'Đại Hà Vu Y', ['Chỗ Hai Dòng Nước', 'Chợ Thuốc Rừng', 'Đài Ngọn Cây'], [33, 5]],
  [106, 'thien_kinh_ho', 'Thiên Kính Diêm Hồ', 'vu_xa', 'Vũ Xà', 6270, 2860, 1200, 3, 'citadel', 'Gương Trời Muối Trắng', 'Khô lạnh loãng khí', 'Cánh đồng muối vô tận, sau mưa hóa gương soi trọn bầu trời', 'Muối Biển', 'Tụ Linh Ngọc', 12, 'Diêm Tinh Ẩn Sĩ', ['Mặt Gương Trời', 'Đảo Xương Rồng', 'Quán Trọ Muối'], [4, 13]],
  [107, 'hoa_dia', 'Thiên Nhai Hỏa Địa', 'vu_xa', 'Vũ Xà', 6860, 3150, 1270, 5, 'citadel', 'Mũi Đất Cuối Trời', 'Gió giật mưa tuyết', 'Trấn cuối cùng của phương Nam, lửa trại cháy dọc eo biển', 'Hải Bối Linh Châu', 'Huyền Băng Tinh', 12, 'Phong Nhai Lão Thủ', ['Hải Đăng Cuối Cùng', 'Tháp Đá Lam', 'Sông Băng Gãy'], [15, 30]],

  // Hồng Hoang Thạch Châu
  [108, 'xich_nham_dia', 'Xích Nham Thánh Địa', 'hong_hoang', 'Hồng Hoang', 5420, 3500, 1150, 3, 'capital', 'Đại Mạc Hồng Thổ', 'Khô nóng sao dày', 'Tảng đá đỏ khổng lồ đổi màu theo mặt trời giữa đại mạc', 'Hỏa Linh Ngọc', 'Sa Mạc Cam Thảo', 12, 'Mộng Thời Trưởng Lão', ['Chân Đá Thiêng', 'Hang Tranh Chấm', 'Đêm Sao Sa Mạc'], [14, 32]],
  [109, 'san_ho_truong_thanh', 'San Hô Trường Thành', 'hong_hoang', 'Hồng Hoang', 5130, 3260, 1170, 2, 'citadel', 'Rạn Dài Nghìn Dặm', 'Nắng ấm nước trong', 'Cảng nhà kính bên bức trường thành san hô dài nghìn dặm', 'Hải Bối Linh Châu', 'Dạ Minh Châu', 5, 'San Hô Tiên Tử', ['Lặn Ngắm Rạn', 'Đảo Rùa Đẻ', 'Bến Cá Voi'], [30, 9]],
  [110, 'truong_bach_van', 'Trường Bạch Vân Đảo', 'hong_hoang', 'Hồng Hoang', 5920, 3830, 1130, 2, 'citadel', 'Đảo Mây Trắng Dài', 'Mát lành gió tây', 'Đôi đảo cỏ xanh, núi tuyết và chiến vũ vang bên bờ biển', 'Ngân Ti Tằm', 'Thanh Trúc Linh Mộc', 12, 'Đại Độc Mộc Thuyền Trưởng', ['Động Đom Đóm', 'Nhà Hội Chạm Gỗ', 'Vịnh Tuyết Soi'], [23, 29]],
  [111, 'thach_nhan_dao', 'Thạch Nhân Cô Đảo', 'hong_hoang', 'Hồng Hoang', 6400, 3560, 1260, 4, 'citadel', 'Đảo Tượng Giữa Biển', 'Gió biển không dứt', 'Hòn đảo cô độc nhất thiên hạ với nghìn tượng đá nhìn vào đất', 'Tụ Linh Ngọc', 'Muối Biển', 12, 'Thạch Nhân Thủ Hộ', ['Hàng Tượng Mười Lăm', 'Mỏ Tạc Tượng', 'Vách Chim Thần'], [13, 4]],
  [112, 'hoa_than_dao', 'Hỏa Thần Quần Đảo', 'hong_hoang', 'Hồng Hoang', 5520, 2700, 1190, 3, 'citadel', 'Đảo Hoa Trên Lửa', 'Ấm áp hương hoa', 'Chuỗi đảo hoa giữa đại dương, nữ hỏa thần nặn đất mới mỗi ngày', 'Hỏa Linh Ngọc', 'Ngọc Lộ Linh Hoa', 5, 'Hỏa Sơn Nữ Thần Tế', ['Sông Lửa Ra Biển', 'Bãi Cưỡi Sóng', 'Lễ Vòng Hoa'], [14, 33]],

  // Vĩnh Dạ Băng Uyên
  [113, 'vinh_da_dai', 'Vĩnh Dạ Băng Đài', 'vinh_da', 'Vĩnh Dạ', 2060, 3850, 1290, 5, 'citadel', 'Băng Nguyên Vô Tận', 'Lạnh nhất thiên hạ', 'Đài quan sát của các ẩn sĩ giữa lục địa băng chưa ai đi hết', 'Huyền Băng Tinh', 'Tụ Linh Ngọc', 7, 'Cực Dạ Tôn Giả', ['Vách Băng Lam', 'Đàn Băng Cầm', 'Đài Cực Dạ'], [15, 13]]
];

export const REGION_CITIES = REGION_CITY_SEEDS.map(([
  id, code, nameVi, continent, regionVi, x, y, priceFactorPermille, dangerLevel, tier,
  biomeVi, climateVi, topographyVi, primarySpecialtyVi, secondarySpecialtyVi,
  factionId, governorNameVi, sublocations, resourceNodes
]) => ({
  id, code, nameVi, regionVi,
  x: x - WORLD_CANVAS.offsetX,
  y: y - WORLD_CANVAS.offsetY,
  priceFactorPermille, dangerLevel, biomeVi, climateVi, topographyVi, primarySpecialtyVi, secondarySpecialtyVi,
  factionId, governorNameVi, sublocations, tier, isStarterVillage: false, resourceNodes, continent
}));

// [fromId, toId, days, danger, kind]
export const REGION_ROUTE_SEEDS = [
  // Cực Bắc
  [64, 62, 6, 3, 'land'], [62, 61, 5, 4, 'land'], [61, 63, 7, 4, 'land'], [64, 23, 7, 4, 'sea'], [62, 51, 7, 4, 'sea'],
  [62, 25, 7, 3, 'sea'], [61, 37, 7, 5, 'sea'], [63, 26, 8, 5, 'sea'], [63, 38, 6, 5, 'sea'],
  // Vụ Ẩn
  [82, 88, 3, 1, 'land'], [88, 87, 3, 2, 'land'], [81, 82, 3, 2, 'land'], [83, 81, 4, 2, 'land'], [89, 81, 6, 3, 'land'],
  [89, 86, 7, 4, 'land'], [87, 86, 7, 4, 'sea'], [87, 84, 6, 3, 'sea'], [84, 85, 7, 4, 'sea'], [85, 86, 6, 4, 'sea'],
  [89, 64, 9, 3, 'sea'], [83, 39, 6, 3, 'sea'], [83, 80, 5, 3, 'sea'],
  // Tinh Sa
  [80, 79, 4, 3, 'land'], [79, 78, 3, 2, 'land'], [78, 76, 3, 2, 'land'], [76, 77, 3, 3, 'land'], [78, 77, 4, 3, 'land'],
  [79, 77, 4, 3, 'land'], [80, 24, 7, 3, 'sea'], [80, 39, 6, 5, 'sea'],
  // Xích Dương
  [90, 91, 8, 4, 'land'], [90, 92, 5, 4, 'land'], [92, 93, 5, 4, 'land'], [91, 93, 6, 5, 'land'], [93, 95, 5, 3, 'land'],
  [90, 77, 6, 3, 'sea'], [92, 94, 7, 3, 'sea'], [94, 66, 6, 4, 'sea'], [90, 40, 14, 4, 'sea'],
  // Phạm Âm
  [65, 66, 3, 1, 'land'], [65, 67, 3, 2, 'land'], [66, 67, 3, 2, 'land'], [67, 68, 3, 2, 'land'], [68, 69, 4, 2, 'sea'],
  [65, 56, 8, 4, 'sea'], [65, 44, 9, 3, 'sea'], [68, 71, 6, 3, 'sea'],
  // Nam Minh
  [71, 70, 3, 3, 'land'], [70, 72, 4, 2, 'land'], [70, 73, 5, 3, 'sea'], [73, 74, 5, 3, 'sea'], [74, 75, 6, 3, 'sea'],
  [72, 75, 7, 3, 'sea'], [70, 42, 6, 3, 'sea'], [72, 57, 5, 3, 'sea'], [72, 35, 6, 3, 'sea'],
  // Lôi Điểu
  [100, 99, 6, 4, 'land'], [99, 97, 4, 3, 'land'], [99, 98, 6, 3, 'land'], [97, 98, 5, 3, 'land'], [98, 96, 4, 2, 'land'],
  [100, 63, 10, 5, 'sea'], [99, 59, 9, 4, 'sea'],
  // Vũ Xà
  [103, 102, 4, 3, 'land'], [102, 105, 6, 5, 'land'], [105, 104, 4, 5, 'land'], [104, 106, 4, 3, 'land'], [106, 107, 7, 4, 'land'],
  [103, 101, 4, 4, 'sea'], [101, 41, 6, 4, 'sea'], [103, 97, 7, 4, 'sea'],
  // Hồng Hoang
  [108, 109, 4, 2, 'land'], [109, 75, 6, 3, 'sea'], [108, 110, 6, 3, 'sea'], [110, 111, 6, 4, 'sea'], [111, 107, 7, 4, 'sea'],
  [112, 109, 7, 4, 'sea'], [112, 101, 9, 4, 'sea'], [112, 106, 8, 3, 'sea'],
  // Vĩnh Dạ
  [113, 69, 6, 5, 'sea'], [113, 94, 7, 5, 'sea'], [113, 95, 14, 5, 'sea']
];

export const REGION_REALMS = [
  { id: 25, code: 'aurora_river', nameVi: 'Cực Quang Thiên Hà', nameHan: '極光', kind: 'star_ruin', element: 'jade', regionVi: 'Cực Bắc', loreVi: 'Dải sáng lục bích chảy ngang trời đêm vùng cực, tát mãn nói đó là sông của những linh hồn đang vui múa.', specialtyVi: 'Cực Quang Tinh Sa & Tuần Lộc Linh Giác', minRealmTier: 2, dangerLevel: 4, anchorCitadelId: 61, x: 4060, y: 250 },
  { id: 26, code: 'sun_ring_gate', nameVi: 'Nhật Luân Tinh Môn', nameHan: '日輪', kind: 'ancient_ruin', element: 'gold', regionVi: 'Xích Dương', loreVi: 'Mật đạo dưới vành nhật luân thẳng hàng với sao Tham Lang, ai giải được câu đố của thần thú sẽ thấy cổng sao mở.', specialtyVi: 'Thái Dương Kim Bi & Bất Hủ Hương Cao', minRealmTier: 2, dangerLevel: 4, anchorCitadelId: 90, x: 1240, y: 2690 },
  { id: 27, code: 'gods_hall', nameVi: 'Thần Sơn Chúng Thần Điện', nameHan: '神山', kind: 'immortal_peak', element: 'gold', regionVi: 'Vụ Ẩn', loreVi: 'Mười hai ngai bạch ngọc trên đỉnh mây, rượu thần còn ấm mà chủ nhân đã vắng từ thuở nào.', specialtyVi: 'Thần Tửu & Lôi Đình Kim Tiễn', minRealmTier: 3, dangerLevel: 4, anchorCitadelId: 81, x: 1420, y: 1040 },
  { id: 28, code: 'world_tree', nameVi: 'Thế Giới Thụ', nameHan: '世樹', kind: 'ley_nexus', element: 'jade', regionVi: 'Vụ Ẩn Bắc Cảnh', loreVi: 'Cây tần bì khổng lồ nối chín cõi, sóc linh chạy lên chạy xuống mang lời giữa đại bàng và hắc long.', specialtyVi: 'Thế Giới Thụ Diệp & Cổ Tự Mộc Bài', minRealmTier: 3, dangerLevel: 4, anchorCitadelId: 86, x: 1190, y: 370 },
  { id: 29, code: 'hanging_garden', nameVi: 'Thiên Không Dược Viên', nameHan: '空園', kind: 'grotto', element: 'jade', regionVi: 'Tinh Sa', loreVi: 'Vườn cổ treo giữa trời sa mạc, nước chảy ngược lên cao nuôi bảy tầng kỳ hoa dị thảo.', specialtyVi: 'Song Hà Linh Thảo & Thủy Luân Cổ Phổ', minRealmTier: 1, dangerLevel: 2, anchorCitadelId: 76, x: 1010, y: 1890 },
  { id: 30, code: 'vulture_peak', nameVi: 'Linh Thứu Pháp Hội', nameHan: '靈鷲', kind: 'grotto', element: 'gold', regionVi: 'Phạm Âm', loreVi: 'Đỉnh núi hình chim thứu nơi tiếng thuyết pháp nghìn năm trước vẫn còn vọng trong đá.', specialtyVi: 'Bối Diệp Kinh & Bồ Đề Tử', minRealmTier: 1, dangerLevel: 1, anchorCitadelId: 67, x: 2560, y: 3400 },
  { id: 31, code: 'naga_lake', nameVi: 'Na Già Thủy Phủ', nameHan: '那伽', kind: 'dragon_palace', element: 'azure', regionVi: 'Nam Minh', loreVi: 'Xà thần bảy đầu cuộn mình dưới hồ lớn, xưa kia gả công chúa cho hoàng tử khai quốc.', specialtyVi: 'Na Già Ngọc Lân & Thủy Tinh Hồ Tâm', minRealmTier: 2, dangerLevel: 3, anchorCitadelId: 70, x: 3560, y: 3180 },
  { id: 32, code: 'dragon_descent_bay', nameVi: 'Long Đáp Ngọc Vịnh', nameHan: '下龍', kind: 'dragon_palace', element: 'jade', regionVi: 'Nam Minh', loreVi: 'Rồng mẹ đáp xuống nhả ngọc thành nghìn đảo chắn sóng dữ, đêm trăng còn nghe tiếng vẫy đuôi.', specialtyVi: 'Long Tức Châu & Thạch Nhũ Linh Dịch', minRealmTier: 1, dangerLevel: 2, anchorCitadelId: 72, x: 3800, y: 2900 },
  { id: 33, code: 'sunken_kingdom', nameVi: 'Trầm Hải Cổ Quốc', nameHan: '沉海', kind: 'abyss', element: 'azure', regionVi: 'Trầm Hải', loreVi: 'Vương quốc vòng tròn chìm trong một đêm, thủy triều rút sâu còn thấy cột đồng đỏ lấp lánh.', specialtyVi: 'Trầm Hải Thanh Đồng & Triều Tịch Thạch', minRealmTier: 4, dangerLevel: 5, anchorCitadelId: 84, x: 250, y: 1560 },
  { id: 34, code: 'thunderbird_tower', nameVi: 'Lôi Điểu Thạch Tháp', nameHan: '雷鳥', kind: 'beast_domain', element: 'violet', regionVi: 'Lôi Nguyên', loreVi: 'Cột đá khía dọc như vuốt gấu cào, chim sấm đậu trên đỉnh, vỗ cánh là mưa về đại nguyên.', specialtyVi: 'Lôi Điểu Linh Vũ & Phong Bạo Thạch', minRealmTier: 2, dangerLevel: 4, anchorCitadelId: 98, x: 6300, y: 720 },
  { id: 35, code: 'feathered_cenote', nameVi: 'Vũ Xà Thánh Tỉnh', nameHan: '聖井', kind: 'ancient_ruin', element: 'azure', regionVi: 'Vũ Xà', loreVi: 'Giếng trời xanh thẳm dẫn xuống cõi dưới, vàng ngọc tế lễ còn nằm nguyên nơi đáy nước.', specialtyVi: 'Vũ Xà Lông Lục & Thánh Tỉnh Kim Bàn', minRealmTier: 1, dangerLevel: 3, anchorCitadelId: 102, x: 6060, y: 2170 },
  { id: 36, code: 'golden_lake', nameVi: 'Hoàng Kim Ẩn Quốc', nameHan: '金國', kind: 'immortal_isle', element: 'gold', regionVi: 'Vũ Xà', loreVi: 'Vị vua phủ bụi vàng tắm giữa hồ thiêng, bao đoàn người đi tìm chỉ mang về truyền thuyết.', specialtyVi: 'Hoàng Kim Sa & Tế Hồ Kim Thuyền', minRealmTier: 3, dangerLevel: 5, anchorCitadelId: 105, x: 6700, y: 2440 },
  { id: 37, code: 'sky_mirror', nameVi: 'Thiên Kính Vô Cực', nameHan: '天鏡', kind: 'star_ruin', element: 'violet', regionVi: 'Vũ Xà', loreVi: 'Đứng giữa mặt gương muối, trên dưới đều là sao, đi vài bước liền không biết mình đang ở trời hay đất.', specialtyVi: 'Kính Diêm Tinh Phách & Ngân Hà Lộ', minRealmTier: 2, dangerLevel: 2, anchorCitadelId: 106, x: 6330, y: 3000 },
  { id: 38, code: 'dreamtime_rock', nameVi: 'Mộng Thời Cổ Cảnh', nameHan: '夢時', kind: 'ley_nexus', element: 'crimson', regionVi: 'Hồng Hoang', loreVi: 'Tổ tiên hát mà thành sông núi; ai nằm ngủ dưới chân xích nham sẽ nghe lại bài hát ấy.', specialtyVi: 'Mộng Thời Chấm Họa & Xích Nham Phấn', minRealmTier: 1, dangerLevel: 2, anchorCitadelId: 108, x: 5290, y: 3640 },
  { id: 39, code: 'polar_dragon_sleep', nameVi: 'Băng Long Miên Uyên', nameHan: '冰龍', kind: 'abyss', element: 'azure', regionVi: 'Vĩnh Dạ', loreVi: 'Dưới lớp băng nghìn trượng có một bóng rồng ngủ, nhịp thở trăm năm một lần làm vách băng nứt.', specialtyVi: 'Băng Long Tinh Huyết & Vạn Niên Huyền Băng', minRealmTier: 4, dangerLevel: 5, anchorCitadelId: 113, x: 1900, y: 3960 },
  { id: 40, code: 'eye_of_sand', nameVi: 'Lưu Sa Chi Nhãn', nameHan: '沙眼', kind: 'star_ruin', element: 'crimson', regionVi: 'Xích Dương', loreVi: 'Vòng tròn đồng tâm khổng lồ giữa đại mạc, chỉ chim ưng trên cao mới thấy con mắt ấy đang nhìn trời.', specialtyVi: 'Lưu Sa Tinh Thạch & Đại Mạc Nhãn Ấn', minRealmTier: 2, dangerLevel: 3, anchorCitadelId: 91, x: 430, y: 2980 }
];

// Points are absolute coordinates, or {city} / {realm} references resolved in world-data.js.
export const REGION_LEY_LINES = [
  { code: 'silk_star_vein', nameVi: 'Ty Lộ Tinh Mạch', element: 'gold', points: [{ city: 21 }, { city: 24 }, { city: 80 }, { city: 79 }, { city: 78 }, { city: 83 }, { city: 81 }, { realm: 'gods_hall' }] },
  { code: 'monsoon_vein', nameVi: 'Quý Phong Hải Mạch', element: 'jade', points: [{ city: 72 }, { realm: 'dragon_descent_bay' }, { city: 70 }, { realm: 'naga_lake' }, { city: 71 }, { city: 68 }, { city: 67 }, { realm: 'vulture_peak' }] },
  { code: 'sun_river_vein', nameVi: 'Thần Hà Dương Mạch', element: 'crimson', points: [{ realm: 'eye_of_sand' }, { realm: 'sun_ring_gate' }, { city: 92 }, { city: 93 }, { city: 95 }] },
  { code: 'thunder_serpent_vein', nameVi: 'Lôi Xà Cự Mạch', element: 'violet', points: [{ city: 100 }, { realm: 'thunderbird_tower' }, { city: 97 }, { city: 103 }, { realm: 'feathered_cenote' }, { city: 102 }, { city: 105 }, { realm: 'golden_lake' }, { city: 104 }, { realm: 'sky_mirror' }, { city: 107 }] },
  { code: 'polar_crown_vein', nameVi: 'Song Cực Hàn Mạch', element: 'azure', points: [{ city: 63 }, { realm: 'aurora_river' }, { city: 61 }, { city: 62 }, { city: 64 }, { city: 89 }, { realm: 'world_tree' }, { city: 86 }, { city: 85 }] }
];

// Sights worth a journey: the first stroll in the city shows the picture, tells the tale and pays a one-off reward.
export const WONDERS = [
  { code: 'thien_kinh', cityId: 1, nameVi: 'Thiên Kinh Vân Thành', loreVi: 'Tường thành ngọc trắng treo bên vách mây, sáng sớm nghe chuông từ các tiên phong trôi lơ lửng vọng về.' },
  { code: 'con_lon', cityId: 23, nameVi: 'Dao Trì Tuyết Ảnh', loreVi: 'Hồ lam nằm giữa vòng tuyết sơn, mặt nước soi một cung điện mà ngẩng lên không thấy.' },
  { code: 'don_hoang', cityId: 21, nameVi: 'Nguyệt Nha Thiên Quật', loreVi: 'Nghìn hang tượng nhìn xuống dòng suối cong như trăng non, cát bay mãi mà chưa bao giờ lấp được nước.' },
  { code: 'dong_hai', cityId: 59, nameVi: 'Tam Sơn Hải Thị', loreVi: 'Ba ngọn đảo tiên hiện ra lúc sương tan, lầu gác đủ cả, thuyền đến gần thì chỉ còn sóng.' },
  { code: 'thuc_son', cityId: 36, nameVi: 'Vạn Kiếm Vân Nhai', loreVi: 'Nghìn thanh cự kiếm cắm trên đỉnh núi, gió qua là ngân, người luyện kiếm nghe ra tên mình.' },
  { code: 'cuu_u', cityId: 57, nameVi: 'Minh Hà Đăng Ảnh', loreVi: 'Đò không người chèo tự trôi giữa hai hàng đèn nhạt, bờ bên kia có ai đó đang gọi khẽ.' },
  { code: 'cuc_quang', cityId: 61, nameVi: 'Cực Quang Vũ Khúc', loreVi: 'Trời đêm mở một tấm lụa lục bích, cả trại im tiếng, chỉ có tuyết kêu dưới chân tuần lộc.' },
  { code: 'bach_ngoc', cityId: 66, nameVi: 'Bạch Ngọc Tình Lăng', loreVi: 'Tiên lăng bạch ngọc nở như đóa sen giữa hồ, dưới trăng cả tòa nhà nhẹ nhàng rời khỏi mặt nước.' },
  { code: 'lien_hoa', cityId: 70, nameVi: 'Liên Hoa Thần Điện', loreVi: 'Thần điện khoét trong đóa sen đá khổng lồ, rễ cổ thụ ôm lấy từng cánh, mưa xuống là cánh sen khép lại.' },
  { code: 'long_loan', cityId: 72, nameVi: 'Thiên Đảo Long Vịnh', loreVi: 'Đảo đá nối nhau như lưng rồng, mỗi khúc quanh thuyền là một bức tranh chưa ai kịp vẽ.' },
  { code: 'khong_trung', cityId: 76, nameVi: 'Không Trung Hoa Viên', loreVi: 'Bảy tầng vườn treo giữa sa mạc, nước rơi thành rèm, chim lạ về làm tổ quên cả phương Nam.' },
  { code: 'hong_ha', cityId: 77, nameVi: 'Hồng Nham Bảo Khố', loreVi: 'Đi hết hẻm đá nghìn bước, vách núi bỗng mở ra một cánh cổng vòng nguyệt hồng rực như ráng chiều.' },
  { code: 'van_dien', cityId: 81, nameVi: 'Vân Nhai Thần Điện', loreVi: 'Hàng cột bạch ngọc vươn thẳng từ biển mây, gió mang mùi tùng và tiếng người xưa luận đạo.' },
  { code: 'dau_truong', cityId: 82, nameVi: 'Vĩnh Hằng Đấu Trường', loreVi: 'Khán đài bậc thang chạy quanh miệng núi lửa tắt, hoàng hôn xuống vẫn nghe năm vạn người cùng nín thở.' },
  { code: 'phu_thach', cityId: 84, nameVi: 'Cự Thạch Thiên Trận', loreVi: 'Vòng cự thạch lơ lửng trên đồng cỏ sương, chậm rãi xoay theo sao, long mạch dưới chân rung như tim đập.' },
  { code: 'hiep_loan', cityId: 86, nameVi: 'Hiệp Loan Thần Thụ', loreVi: 'Long thuyền trôi giữa hai vách đá, xa xa một thân cây vươn khuất trong mây nối chín tầng trời.' },
  { code: 'nhat_luan', cityId: 90, nameVi: 'Nhật Luân Thần Môn', loreVi: 'Vành đá vàng khổng lồ treo trên thần hà, mỗi sớm mặt trời đi đúng qua giữa vành rồi mới lên cao.' },
  { code: 'hau_dien', cityId: 94, nameVi: 'Rễ Trời Cổ Đạo', loreVi: 'Hai hàng cây như bị trời trồng ngược, chiều xuống bóng cây dài đến tận chân núi tuyết.' },
  { code: 'loi_dieu', cityId: 96, nameVi: 'Lôi Điểu Mã Đề Thác', loreVi: 'Cả một biển hồ trút qua vành móng ngựa, trong mây có bóng cánh chim vỗ ra sấm.' },
  { code: 'xa_thap', cityId: 102, nameVi: 'Vũ Xà Thần Tháp', loreVi: 'Thân tháp xoắn như rắn lông vũ quấn quanh cổ thụ, mưa đêm xuống từng phiến vảy ngọc lại sáng lên.' },
  { code: 'van_thanh', cityId: 104, nameVi: 'Vân Đỉnh Thất Thành', loreVi: 'Thành không người ở trên yên núi, tường đá khít đến nỗi lưỡi dao không lọt, mây đi qua từng ô cửa.' },
  { code: 'xich_nham', cityId: 108, nameVi: 'Xích Nham Thánh Sơn', loreVi: 'Một tảng đá thôi mà lớn bằng ngọn núi, chiều tà đỏ rực rồi tím dần cho tới khi sao mọc.' },
  { code: 'vong_hai', cityId: 111, nameVi: 'Thạch Nhân Vọng Hải', loreVi: 'Những người đá khổng lồ mặc giáp rêu đứng ngang lưng trong biển, mắt nhìn về một chân trời đã đổi tên.' },
  { code: 'nam_cuc', cityId: 113, nameVi: 'Băng Long Tuyệt Bích', loreVi: 'Vách băng lam cao trăm trượng, sâu trong băng có bóng rồng cuộn mình ngủ từ thuở khai thiên.' }
];

const HOME_ART_BY_REGION = [
  ['cuu_u', ['Cửu U']],
  ['don_hoang', ['Tây Vực', 'Tu La', 'Lương Châu']],
  ['dong_hai', ['Đông Hải', 'Viễn Đông', 'Bồng Lai', 'Giang Đông', 'Lôi Vực']],
  ['con_lon', ['Côn Lôn', 'Bắc Cương', 'U Châu']],
  ['thuc_son', ['Thục Vực', 'Ích Châu', 'Nam Hoang']]
];

const WONDER_BY_CITY = new Map(WONDERS.map((w) => [w.cityId, w]));
const CONTINENT_BY_CODE = new Map(CONTINENTS.map((c) => [c.code, c]));

export function findContinent(code) {
  return CONTINENT_BY_CODE.get(String(code)) ?? null;
}

export function wonderOfCity(cityId) {
  return WONDER_BY_CITY.get(Number(cityId)) ?? null;
}

export function continentOfCityId(cityId) {
  const id = Number(cityId);
  if (id <= HOME_CITY_COUNT) return HOME_CONTINENT;
  return REGION_CITIES[id - HOME_CITY_COUNT - 1]?.continent ?? HOME_CONTINENT;
}

/** Picture code (public/assets/scenes/art/<code>.webp) that best shows a city's surroundings. */
export function artOfCity(city) {
  const wonder = wonderOfCity(city.id);
  if (wonder) return wonder.code;
  if (city.id > HOME_CITY_COUNT) return findContinent(city.continent)?.art ?? 'thien_kinh';
  const region = String(city.regionVi || '');
  const match = HOME_ART_BY_REGION.find(([, regions]) => regions.some((r) => region.includes(r)));
  return match ? match[0] : 'thien_kinh';
}
