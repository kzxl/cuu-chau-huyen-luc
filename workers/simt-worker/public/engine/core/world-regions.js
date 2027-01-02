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

export const HOME_CONTINENT = 'central_earth';
const HOME_CITY_COUNT = 60;

// x/y/zoom is where the map camera goes when the player jumps to the continent.
export const CONTINENTS = [
  { code: 'central_earth', nameVi: 'Trung Thổ Cửu Châu', nameHan: '中土', x: 3420, y: 1600, zoom: 0.42, art: 'heaven_capital' },
  { code: 'far_north', nameVi: 'Cực Bắc Tuyết Nguyên', nameHan: '極北', x: 3540, y: 360, zoom: 0.5, art: 'aurora_dance' },
  { code: 'sacred_chant', nameVi: 'Phạm Âm Phật Thổ', nameHan: '梵音', x: 2680, y: 3300, zoom: 0.68, art: 'white_jade_tomb' },
  { code: 'myriad_isles', nameVi: 'Nam Minh Vạn Đảo', nameHan: '南冥', x: 3980, y: 3240, zoom: 0.6, art: 'dragon_bay_isles' },
  { code: 'star_sands', nameVi: 'Tinh Sa Đại Mạc', nameHan: '星沙', x: 1480, y: 2030, zoom: 0.66, art: 'hanging_gardens' },
  { code: 'mist_hidden', nameVi: 'Vụ Ẩn Cổ Lục', nameHan: '霧隱', x: 1100, y: 800, zoom: 0.5, art: 'cloud_cliff_temple' },
  { code: 'crimson_sun', nameVi: 'Xích Dương Đại Lục', nameHan: '赤陽', x: 1040, y: 3240, zoom: 0.5, art: 'inverted_roots' },
  { code: 'thunder_plain', nameVi: 'Lôi Điểu Thần Châu', nameHan: '雷原', x: 6180, y: 900, zoom: 0.5, art: 'thunderbird_falls' },
  { code: 'feathered_serpent', nameVi: 'Vũ Xà Lâm Châu', nameHan: '羽蛇', x: 6300, y: 2520, zoom: 0.46, art: 'feathered_serpent_tower' },
  { code: 'primordial_wilds', nameVi: 'Hồng Hoang Thạch Châu', nameHan: '洪荒', x: 5600, y: 3420, zoom: 0.56, art: 'red_rock_sacred' },
  { code: 'endless_night', nameVi: 'Vĩnh Dạ Băng Uyên', nameHan: '永夜', x: 2060, y: 3860, zoom: 0.85, art: 'ice_dragon_cliff' }
];

export const WORLD_FACTIONS = [
  { id: 9, code: 'mist_gods', nameVi: 'Vụ Ẩn Chư Thần Điện', color: '#5a7ba8', element: 'azure', descVi: 'Liên minh thần điện bạch ngọc và kỵ sĩ cổ bảo, giữ lửa thánh trên đỉnh thần sơn sau màn sương.' },
  { id: 10, code: 'star_sand_league', nameVi: 'Tinh Sa Nguyệt Minh', color: '#b5762a', element: 'gold', descVi: 'Các thương vương ốc đảo xem sao dẫn lối, nắm trọn thương lộ từ Tinh Sa tới bến Xích Dương.' },
  { id: 11, code: 'sacred_chant_realm', nameVi: 'Phạm Âm Phật Quốc', color: '#c4673a', element: 'crimson', descVi: 'Chùa tháp và cổ quốc hương liệu chung một pháp luân, giáo hóa từ thánh hà Phạm Âm tới vạn đảo Nam Minh.' },
  { id: 12, code: 'thunder_serpent_alliance', nameVi: 'Vũ Xà Lôi Điểu Minh', color: '#2f8a83', element: 'jade', descVi: 'Bộ tộc của chim sấm và rắn lông vũ thề giữ rừng thiêng, thác lớn cùng các thành mây.' }
];

// [id, code, name, continent, region, x, y, priceFactorPermille, danger, tier, biome, climate, topography,
//  specialty, second specialty, faction, governor, sublocations, resource item ids]
const REGION_CITY_SEEDS = [
  // Cực Bắc Tuyết Nguyên
  [61, 'aurora_camp', 'Cực Quang Băng Trại', 'far_north', 'Cực Bắc', 3700, 260, 1210, 4, 'citadel', 'Đài Nguyên Cực Quang', 'Nửa năm đêm dài', 'Trại lều da tuần lộc dưới dải cực quang lục bích', 'Huyền Băng Tinh', 'Huyền Thiết Nguyên Quặng', 3, 'Tuyết Lộc Tát Mãn', ['Đài Ngắm Cực Quang', 'Bãi Tuần Lộc', 'Lửa Trại Tát Mãn', 'Hang Băng Lam'], [15, 31]],
  [62, 'ice_mirror_lake', 'Băng Kính Linh Hồ Trấn', 'far_north', 'Cực Bắc', 3150, 330, 1130, 3, 'citadel', 'Linh Hồ Vạn Trượng', 'Lạnh trong khô ráo', 'Trấn gỗ bên hồ sâu nhất thiên hạ, mặt băng trong như gương', 'Hải Bối Linh Châu', 'Huyền Băng Tinh', 7, 'Lam Hồ Ngư Tôn', ['Bến Băng Trong', 'Đảo Tát Mãn', 'Làng Cá Khô', 'Suối Nóng Bờ Đông'], [15, 5]],
  [63, 'ice_fire_cliff', 'Băng Hỏa Nhai Thành', 'far_north', 'Cực Bắc', 4560, 430, 1240, 5, 'citadel', 'Hỏa Sơn Giữa Tuyết', 'Tuyết rơi trên dung nham', 'Bán đảo trăm ngọn hỏa sơn khói trắng nhìn ra biển băng', 'Hỏa Linh Ngọc', 'Huyền Băng Tinh', 3, 'Băng Hỏa Lão Tổ', ['Thung Lũng Mạch Phun', 'Vách Gấu Bắt Cá', 'Cảng Khói Trắng'], [14, 15]],
  [64, 'iron_mountain_camp', 'Vạn Lý Thiết Sơn Trại', 'far_north', 'Cực Bắc', 2560, 420, 1080, 3, 'citadel', 'Hắc Thiết Sơn Mạch', 'Rừng tùng gió lớn', 'Dãy núi quặng đen dài vạn dặm như lưng rồng nằm', 'Huyền Thiết Nguyên Quặng', 'Hổ Phách Tinh', 6, 'Thiết Sơn Đại Chùy', ['Mỏ Lục Bảo Cũ', 'Hẻm Gió Sắt', 'Lò Rèn Vạn Búa'], [31, 21]],

  // Phạm Âm Phật Thổ
  [65, 'myriad_lamp_city', 'Vạn Đăng Thánh Thành', 'sacred_chant', 'Phạm Âm', 2640, 3010, 1120, 2, 'capital', 'Thánh Hà Bách Độ', 'Nóng ẩm khói hương', 'Bậc đá trăm bến bên sông thiêng, đèn hoa đăng trôi suốt đêm', 'Trầm Hương', 'Vân Cẩm Linh Ti', 11, 'Vạn Đăng Thượng Sư', ['Bến Hoa Đăng', 'Ngõ Lụa Vàng', 'Đàn Tế Bình Minh', 'Tháp Chuông Đồng'], [8, 3]],
  [66, 'white_jade_tomb_city', 'Bạch Ngọc Lăng Thành', 'sacred_chant', 'Phạm Âm', 2440, 3200, 1160, 2, 'citadel', 'Lăng Ngọc Bên Sông', 'Nắng vàng sương sớm', 'Lăng mộ cẩm thạch trắng một vị vua xây cho người thương', 'Linh Trà Vân Vụ', 'Trúc Lộ Linh Trà', 11, 'Nguyệt Quang Công Chúa', ['Hồ Soi Bóng', 'Vườn Bốn Dòng', 'Xưởng Khảm Đá'], [22, 9]],
  [67, 'vulture_temple_town', 'Linh Thứu Phật Trấn', 'sacred_chant', 'Phạm Âm', 2720, 3270, 1060, 2, 'citadel', 'Thạch Quật Phật Sơn', 'Khô mát trên cao', 'Quần thể hang chạm nguyên khối nơi cao tăng nhập định', 'Trầm Hương', 'Đạo Kinh Tàn Quyển', 11, 'Vô Ưu Thiền Sư', ['Hang Vạn Phật', 'Rừng Sa La', 'Điện Tạc Nguyên Khối'], [18, 8]],
  [68, 'spice_harbor', 'Hương Liệu Đại Cảng', 'sacred_chant', 'Phạm Âm', 2865, 3480, 1090, 2, 'citadel', 'Duyên Hải Hồ Tiêu', 'Gió mùa mang mưa', 'Bến buồm tam giác chất đầy hồ tiêu, quế và nghệ', 'Trầm Hương', 'Linh Trà Vân Vụ', 11, 'Hồ Tiêu Thương Chủ', ['Chợ Quế Hồi', 'Đầm Phá Lưới Vó', 'Xưởng Thuyền Buồm Tam Giác'], [8, 22]],
  [69, 'lion_roar_isle', 'Sư Hống Đảo Quốc', 'sacred_chant', 'Phạm Âm', 2620, 3740, 1170, 3, 'citadel', 'Hòn Đảo Hồng Ngọc', 'Nhiệt đới mát núi', 'Vương cung dựng trên lưng thạch sư khổng lồ giữa rừng quế', 'Hổ Phách Tinh', 'Linh Trà Vân Vụ', 11, 'Sư Tử Vương Tôn', ['Sư Tử Nham Cung', 'Đồi Trà Mây', 'Chợ Đá Quý'], [21, 2]],

  // Nam Minh Vạn Đảo
  [70, 'lotus_tower_city', 'Liên Tháp Thần Thành', 'myriad_isles', 'Nam Minh', 3640, 3040, 1100, 3, 'capital', 'Rừng Già Thần Điện', 'Nóng ẩm mưa rào', 'Kinh thành đá với tháp búp sen, rễ cây ôm lấy tường cổ', 'Trầm Hương', 'Ngân Ti Tằm', 11, 'Tứ Diện Thần Vương', ['Đền Búp Sen', 'Hào Nước Vuông', 'Đền Rễ Cây', 'Hồ Bình Minh'], [8, 33]],
  [71, 'myriad_pagoda_plain', 'Vạn Tháp Hồng Nguyên', 'myriad_isles', 'Nam Minh', 3440, 3240, 1070, 2, 'citadel', 'Bình Nguyên Vạn Tháp', 'Khô nóng sương sớm', 'Hai nghìn ngôi tháp gạch đỏ mọc giữa đồng bằng sương', 'Linh Trà Vân Vụ', 'Ngân Ti Tằm', 11, 'Kim Tháp Trưởng Lão', ['Tháp Chuông Vàng', 'Bến Sông Bè Gỗ', 'Đồi Thả Thiên Đăng'], [22, 21]],
  [72, 'dragon_bay_town', 'Long Vịnh Ngọc Trấn', 'myriad_isles', 'Nam Minh', 3960, 2870, 1080, 2, 'citadel', 'Vịnh Rồng Đáp', 'Gió biển sương bạc', 'Làng chài nổi giữa hàng nghìn đảo đá xanh rồng nhả ngọc', 'Hải Bối Linh Châu', 'Hải Tinh Diêm', 8, 'Long Vịnh Ngư Cô', ['Hang Nhũ Long', 'Làng Chài Nổi', 'Đảo Song Kê', 'Chợ Thuyền Sớm'], [30, 4]],
  [73, 'myriad_trade_port', 'Vạn Thương Hải Thị', 'myriad_isles', 'Nam Minh', 3720, 3480, 1050, 2, 'citadel', 'Eo Biển Vạn Thương', 'Nóng ẩm quanh năm', 'Thương cảng yết hầu, tám mươi thứ tiếng mặc cả mỗi sáng', 'Trầm Hương', 'Huyền Thiết Giáp', 11, 'Hải Hiệp Tổng Quản', ['Phố Trăm Ngôn Ngữ', 'Cầu Cảng Eo Biển', 'Quán Mì Thương Khách'], [4, 8]],
  [74, 'dragon_flame_isle', 'Long Viêm Hỏa Đảo', 'myriad_isles', 'Nam Minh', 4140, 3640, 1150, 4, 'citadel', 'Đảo Hỏa Sơn Mạn Đà', 'Nóng ẩm tro bụi', 'Tháp mạn đà la chín tầng giữa vòng hỏa sơn', 'Hỏa Linh Ngọc', 'Linh Trà Vân Vụ', 11, 'Mạn Đà Hỏa Sư', ['Tháp Mạn Đà Chín Tầng', 'Miệng Núi Khói Xanh', 'Rạp Rối Bóng'], [14, 22]],
  [75, 'clove_isle', 'Hương Đảo Đinh Tử', 'myriad_isles', 'Nam Minh', 4560, 3260, 1230, 3, 'citadel', 'Quần Đảo Đinh Hương', 'Gió thơm mùa hạ', 'Chuỗi đảo nhỏ nơi đinh hương và nhục đậu khấu quý hơn vàng', 'Trầm Hương', 'Dạ Minh Châu', 5, 'Đinh Hương Đảo Chủ', ['Rừng Đinh Hương', 'Rạn San Hô Bảy Màu', 'Pháo Đài Thương Quán'], [8, 30]],

  // Tinh Sa Đại Mạc
  [76, 'hanging_garden_city', 'Không Trung Hoa Thành', 'star_sands', 'Tinh Sa', 1160, 2020, 1140, 3, 'citadel', 'Vườn Treo Song Hà', 'Khô nóng gió sông', 'Thành gạch men lam với vườn treo và tháp bậc chạm trời', 'Sa Mạc Cam Thảo', 'Gạo Linh Điền', 10, 'Song Hà Tinh Quan', ['Vườn Treo Bảy Tầng', 'Cổng Men Lam', 'Tháp Thông Thiên Dở Dang'], [1, 32]],
  [77, 'rose_rock_city', 'Hồng Nham Cổ Thành', 'star_sands', 'Tinh Sa', 1340, 2200, 1190, 3, 'citadel', 'Hẻm Đá Hoa Hồng', 'Ngày nóng đêm lạnh', 'Kinh đô khắc vào vách đá hồng cuối một hẻm núi nghìn bước', 'Sa Mạc Cam Thảo', 'Trầm Hương', 10, 'Hồng Nham Ẩn Vương', ['Hẻm Nghìn Bước', 'Bảo Khố Hồng Nham', 'Đêm Vạn Nến'], [32, 8]],
  [78, 'comet_round_city', 'Tuệ Tinh Viên Thành', 'star_sands', 'Tinh Sa', 1380, 1860, 1080, 2, 'capital', 'Viên Thành Trí Tuệ', 'Khô ráo gió nhẹ', 'Thành tròn có thư viện lớn nhất sa mạc và chợ đèn thần', 'Đạo Kinh Tàn Quyển', 'Sa Mạc Cam Thảo', 10, 'Tinh Nguyệt Triết Vương', ['Trí Tuệ Cung', 'Chợ Đèn Thần', 'Phố Kể Chuyện Nghìn Đêm', 'Bến Sông Tròn'], [18, 32]],
  [79, 'hundred_pillar_capital', 'Bách Trụ Vương Đô', 'star_sands', 'Tinh Sa', 1620, 1980, 1110, 3, 'citadel', 'Cao Nguyên Bách Trụ', 'Khô mát trên cao', 'Điện trăm cột trên bệ đá, lửa thánh cháy nghìn năm', 'Vân Cẩm Linh Ti', 'Xích Diệm Linh Mã', 10, 'Bái Hỏa Thánh Chủ', ['Điện Trăm Cột', 'Đền Lửa Thánh', 'Vườn Hồng Thi Nhân'], [3, 7]],
  [80, 'blue_dome_market', 'Lam Đỉnh Thương Thành', 'star_sands', 'Tinh Sa', 1960, 1800, 1040, 3, 'citadel', 'Ngã Tư Thương Lộ', 'Khô nóng gió đồng', 'Quảng trường mái vòm men lam giữa ngã tư mọi đoàn lạc đà', 'Vân Cẩm Linh Ti', 'Xích Diệm Linh Mã', 10, 'Lam Đỉnh Thương Vương', ['Quảng Trường Cát', 'Đài Thiên Văn Cổ', 'Khách Điếm Lạc Đà'], [3, 7]],

  // Vụ Ẩn Cổ Lục
  [81, 'sacred_mountain_city', 'Thần Sơn Thánh Thành', 'mist_hidden', 'Vụ Ẩn', 1500, 1190, 1130, 2, 'capital', 'Vách Mây Bạch Ngọc', 'Nắng ấm gió biển', 'Điện bạch ngọc trên vách mây, dưới chân là nội hải và rừng tùng bạc', 'Linh Trà Vân Vụ', 'Đạo Kinh Tàn Quyển', 9, 'Trí Tuệ Nữ Tế Tư', ['Điện Vách Mây', 'Quảng Trường Luận Đạo', 'Đài Bán Nguyệt', 'Vườn Tùng Bạc'], [18, 5]],
  [82, 'eternal_arena_city', 'Vĩnh Hằng Đấu Thành', 'mist_hidden', 'Vụ Ẩn', 1220, 1260, 1120, 3, 'citadel', 'Miệng Núi Lửa Tắt', 'Hè khô đông ẩm', 'Đấu trường khoét trong lòng núi lửa tắt, năm vạn chỗ chưa bao giờ trống', 'Huyền Thiết Giáp', 'Đạo Kinh Tàn Quyển', 9, 'Bất Bại Đấu Tướng', ['Đại Đấu Trường', 'Cầu Dẫn Nước', 'Suối Ước Nguyện', 'Con Đường Lát Đá'], [6, 1]],
  [83, 'twin_sea_gate', 'Lưỡng Hải Kim Môn', 'mist_hidden', 'Vụ Ẩn', 1850, 1390, 1060, 2, 'citadel', 'Eo Biển Giao Lục', 'Gió hai biển', 'Thành mái vàng đứng trên mũi đất chẻ đôi hai biển', 'Vân Cẩm Linh Ti', 'Trầm Hương', 9, 'Kim Môn Hoàng Tôn', ['Kim Đỉnh Thánh Điện', 'Chợ Mái Vòm', 'Bể Nước Ngầm Nghìn Cột'], [3, 8]],
  [84, 'megalith_fog_isle', 'Cự Thạch Vụ Đảo', 'mist_hidden', 'Vụ Ẩn', 300, 1120, 1100, 3, 'citadel', 'Đảo Sương Cổ Trận', 'Mưa bụi quanh năm', 'Vòng cự thạch thượng cổ giữa đồng cỏ sương, long mạch hội tụ', 'Huyền Thiết Nguyên Quặng', 'Linh Trà Vân Vụ', 9, 'Lục Bào Đại Sư', ['Vòng Cự Thạch', 'Hồ Kiếm Tiên Nữ', 'Lâu Đài Sương'], [31, 28]],
  [85, 'ice_fire_isle', 'Băng Hỏa Lộ Đảo', 'mist_hidden', 'Vụ Ẩn', 330, 420, 1220, 4, 'citadel', 'Đảo Băng Phun Lửa', 'Gió lạnh hơi nóng', 'Đảo sông băng nằm trên lò lửa, suối phun cao trăm thước', 'Hỏa Linh Ngọc', 'Huyền Băng Tinh', 9, 'Dung Nham Nữ Thi Sĩ', ['Suối Phun Lớn', 'Bãi Cát Đen', 'Khe Nứt Địa Mạch'], [14, 15]],
  [86, 'narrow_fjord', 'Hiệp Loan Chiến Trại', 'mist_hidden', 'Vụ Ẩn', 900, 330, 1150, 4, 'citadel', 'Vịnh Hẹp Long Thuyền', 'Lạnh ẩm gió biển', 'Long thuyền neo dưới vách đá nghìn thước của xứ thần sấm', 'Hải Tinh Diêm', 'Huyền Thiết Giáp', 9, 'Lôi Chùy Hải Vương', ['Bến Long Thuyền', 'Đại Sảnh Rượu Mật', 'Bia Đá Cổ Tự'], [4, 6]],
  [87, 'black_forest_castle', 'Hắc Sâm Cổ Bảo', 'mist_hidden', 'Vụ Ẩn', 860, 960, 1090, 3, 'citadel', 'Rừng Đen Cổ Tích', 'Mát lạnh sương mù', 'Lâu đài tháp nhọn trên đỉnh rừng thông đen đầy chuyện kể', 'Kiếm Phôi Thục Sơn', 'Hổ Phách Tinh', 9, 'Bạch Dạ Bá Tước', ['Tháp Thiên Nga', 'Xưởng Cơ Quan', 'Tiệm Thuốc Trong Rừng'], [16, 21]],
  [88, 'canal_city', 'Thủy Thượng Hoa Thành', 'mist_hidden', 'Vụ Ẩn', 1010, 1110, 1180, 1, 'citadel', 'Thành Trăm Kênh', 'Ẩm mát sương biển', 'Thành phố trên cọc gỗ, phố là kênh và xe là thuyền', 'Hải Bối Linh Châu', 'Vân Cẩm Linh Ti', 9, 'Hoa Diện Tổng Đốc', ['Cầu Vọng Nguyệt', 'Lò Thổi Lưu Ly', 'Lễ Hội Mặt Nạ'], [30, 3]],
  [89, 'golden_roof_snow_city', 'Kim Đỉnh Tuyết Thành', 'mist_hidden', 'Vụ Ẩn', 1600, 620, 1080, 3, 'citadel', 'Tuyết Nguyên Kim Đỉnh', 'Đông dài hè ngắn', 'Thành đỏ với chùm mái vàng giữa rừng bạch dương tuyết', 'Hổ Phách Tinh', 'Huyền Thiết Nguyên Quặng', 9, 'Bạch Hùng Đại Công', ['Quảng Trường Hồng Tuyết', 'Nhà Tắm Hơi Bạch Dương', 'Chợ Búp Bê Gỗ'], [21, 31]],

  // Xích Dương Đại Lục
  [90, 'sun_disk', 'Nhật Luân Thần Thành', 'crimson_sun', 'Xích Dương', 1400, 2750, 1130, 3, 'capital', 'Thần Hà Nhật Đàn', 'Nắng gắt trời trong', 'Vành nhật luân bằng đá vàng treo trên dòng thần hà, ngày đêm không tắt', 'Đạo Kinh Tàn Quyển', 'Gạo Linh Điền', 10, 'Thái Dương Pháp Vương', ['Nhật Luân Đại Đàn', 'Cửa Thần Thú Im Lặng', 'Bến Thuyền Cánh Buồm', 'Thung Lũng Các Vua'], [18, 1]],
  [91, 'gold_sand_scripture', 'Kim Sa Thư Thành', 'crimson_sun', 'Xích Dương', 660, 2840, 1200, 4, 'citadel', 'Rìa Đại Mạc Vàng', 'Nóng khô bụi đỏ', 'Thành đất nện nơi vàng, muối và sách đổi ngang nhau', 'Hải Tinh Diêm', 'Đạo Kinh Tàn Quyển', 10, 'Hoàng Kim Đại Vương', ['Thánh Đường Đất Nện', 'Thư Khố Sa Mạc', 'Chợ Muối Vàng'], [4, 18]],
  [92, 'fire_plain_camp', 'Hỏa Nguyên Tuyết Sơn Trại', 'crimson_sun', 'Xích Dương', 1180, 3130, 1110, 4, 'citadel', 'Thảo Nguyên Vạn Thú', 'Nắng ấm gió đồng', 'Trại chăn thả dưới ngọn tuyết sơn duy nhất giữa hỏa nguyên', 'Yêu Hạch Hạ Phẩm', 'Trúc Lộ Linh Trà', 12, 'Trường Mâu Tộc Trưởng', ['Đồng Cỏ Đại Di Cư', 'Miệng Núi Vạn Thú', 'Vũ Điệu Nhảy Cao'], [34, 2]],
  [93, 'thunder_mist_falls', 'Lôi Vụ Thác Thành', 'crimson_sun', 'Xích Dương', 840, 3370, 1160, 4, 'citadel', 'Khói Sấm Đại Thác', 'Hơi nước mù trời', 'Bức màn nước rộng nghìn trượng gầm như sấm, cầu vồng không tắt', 'Dạ Minh Châu', 'Ngọc Lộ Linh Hoa', 12, 'Lôi Vụ Nữ Vu', ['Màn Nước Nghìn Trượng', 'Cầu Vồng Đêm', 'Thành Đá Không Vữa'], [9, 33]],
  [94, 'inverted_roots', 'Hầu Diện Linh Đảo', 'crimson_sun', 'Xích Dương', 1840, 3180, 1190, 3, 'citadel', 'Đảo Cây Lộn Ngược', 'Nắng khô gió biển', 'Đại lộ cổ thụ như rễ mọc lên trời, linh hầu mắt vàng', 'Thanh Trúc Linh Mộc', 'Trầm Hương', 12, 'Linh Hầu Trưởng Lão', ['Đại Lộ Rễ Trời', 'Rừng Đá Lưỡi Dao', 'Bãi Linh Hầu'], [29, 33]],
  [95, 'storm_cape', 'Phong Bạo Hải Giác', 'crimson_sun', 'Xích Dương', 520, 3740, 1140, 3, 'citadel', 'Mũi Bão Hai Đại Dương', 'Gió lớn mát mẻ', 'Mũi đất cuối trời nơi hai đại dương gặp nhau dưới núi Bàn Cờ', 'Dạ Minh Châu', 'Hải Bối Linh Châu', 10, 'Phong Bạo Hải Thủ', ['Núi Bàn Cờ', 'Hải Đăng Cuối Trời', 'Bãi Linh Cầm'], [9, 30]],

  // Lôi Điểu Thần Châu
  [96, 'thunderbird_falls_city', 'Lôi Điểu Đại Thác', 'thunder_plain', 'Lôi Nguyên', 6560, 1120, 1130, 3, 'capital', 'Ngũ Hồ Đại Thác', 'Bốn mùa rõ rệt', 'Thác móng ngựa giữa năm hồ lớn, chim sấm làm tổ trong mây', 'Tụ Linh Ngọc', 'Ngọc Lộ Linh Hoa', 12, 'Lôi Điểu Đại Tù Trưởng', ['Vành Móng Ngựa', 'Rừng Phong Đỏ', 'Nhà Dài Ngũ Tộc', 'Động Sau Màn Nước'], [13, 33]],
  [97, 'grand_canyon_camp', 'Đại Hiệp Cốc Trại', 'thunder_plain', 'Lôi Nguyên', 5900, 1300, 1150, 4, 'citadel', 'Vực Đỏ Vạn Tầng', 'Khô nóng trong veo', 'Khe vực đỏ sâu nghìn trượng, mỗi tầng đá là một kỷ nguyên', 'Hỏa Linh Ngọc', 'Sa Mạc Cam Thảo', 12, 'Hồng Nham Ưng Nhãn', ['Mép Vực Phía Nam', 'Nhà Trên Vách Đá', 'Khe Sóng Đá'], [14, 32]],
  [98, 'bison_plain', 'Dã Ngưu Đại Nguyên', 'thunder_plain', 'Lôi Nguyên', 6180, 960, 1070, 3, 'citadel', 'Thảo Nguyên Vô Tận', 'Gió đồng bão lớn', 'Lều da nhọn giữa đại nguyên, đàn dã ngưu chạy như sấm', 'Xích Diệm Linh Mã', 'Huyền Thiết Giáp', 12, 'Bạch Ngưu Nữ Thần Tế', ['Vòng Lều Lớn', 'Tháp Đá Quỷ', 'Mạch Phun Đúng Giờ'], [7, 34]],
  [99, 'giant_cedar_town', 'Cự Sam Lâm Trấn', 'thunder_plain', 'Lôi Nguyên', 5640, 1030, 1120, 2, 'citadel', 'Rừng Cây Chọc Trời', 'Sương biển mát lạnh', 'Trấn gỗ dưới rừng cự sam ba nghìn tuổi, thân cây rộng như nhà', 'Kiếm Phôi Thục Sơn', 'Thanh Trúc Linh Mộc', 12, 'Thiên Niên Mộc Ông', ['Cây Đường Hầm', 'Cột Vật Tổ', 'Vách Sương Bờ Tây'], [29, 16]],
  [100, 'gold_snow_camp', 'Kim Tuyết Biên Trại', 'thunder_plain', 'Lôi Nguyên', 5560, 460, 1250, 5, 'citadel', 'Tuyết Sơn Kim Sa', 'Giá lạnh gió buốt', 'Trại đãi vàng dưới ngọn tuyết sơn cao nhất trời đông', 'Huyền Băng Tinh', 'Hổ Phách Tinh', 3, 'Bạch Hùng Thợ Săn', ['Suối Đãi Vàng', 'Đường Xe Chó Kéo', 'Vịnh Sông Băng'], [15, 21]],

  // Vũ Xà Lâm Châu
  [101, 'pirate_cove', 'Hải Tặc Loan', 'feathered_serpent', 'Vũ Xà', 5470, 1795, 1210, 5, 'citadel', 'Biển Ngọc Lam', 'Nắng gió bão mùa', 'Vịnh nước ngọc giấu cờ đen, rượu mía và bản đồ kho báu', 'Dạ Minh Châu', 'Hải Tinh Diêm', 5, 'Hắc Kỳ Nữ Thuyền Trưởng', ['Quán Rượu Mắt Chột', 'Bãi Kho Báu', 'Pháo Đài San Hô'], [9, 4]],
  [102, 'feathered_serpent_city', 'Vũ Xà Thần Thành', 'feathered_serpent', 'Vũ Xà', 6180, 2070, 1140, 3, 'capital', 'Rừng Thấp Giếng Thiêng', 'Nóng ẩm chim hót', 'Tháp xoắn như thân rắn quấn quanh cổ thụ, vảy ngọc sáng lên lúc mưa', 'Linh Trà Vân Vụ', 'Ngọc Lộ Linh Hoa', 12, 'Vũ Xà Đại Tế Tư', ['Tháp Vũ Xà', 'Sân Tế Thiêng', 'Đài Quan Tinh Vỏ Ốc', 'Giếng Thiêng'], [22, 33]],
  [103, 'lake_heart_capital', 'Hồ Tâm Đế Đô', 'feathered_serpent', 'Vũ Xà', 5820, 2010, 1110, 3, 'citadel', 'Đế Đô Trên Hồ', 'Cao nguyên ôn hòa', 'Đế đô dựng trên đảo giữa hồ, ruộng nổi trổ hoa bốn mùa', 'Hỏa Linh Ngọc', 'Gạo Linh Điền', 12, 'Thái Dương Ưng Hoàng', ['Ruộng Nổi Hoa', 'Đại Lộ Tổ Linh', 'Chợ Linh Đậu'], [1, 14]],
  [104, 'cloud_summit_town', 'Vân Đỉnh Cổ Thành', 'feathered_serpent', 'Vũ Xà', 6500, 2590, 1180, 4, 'citadel', 'Thành Trên Mây', 'Nắng gắt đêm giá', 'Thành đá khít không vữa trên yên núi, mây trôi dưới chân', 'Vân Cẩm Linh Ti', 'Tụ Linh Ngọc', 12, 'Thái Dương Trinh Nữ', ['Đá Buộc Mặt Trời', 'Ruộng Bậc Thang Mây', 'Cầu Dây Cỏ'], [3, 13]],
  [105, 'black_river_forest', 'Hắc Hà Lâm Thành', 'feathered_serpent', 'Vũ Xà', 6700, 2260, 1160, 5, 'citadel', 'Biển Rừng Đại Hà', 'Mưa mỗi ngày', 'Nhà sàn trên đại hà lớn nhất thiên hạ, cá heo hồng dẫn đường', 'Ngọc Lộ Linh Hoa', 'Dược Thảo Bạch Thủy', 12, 'Đại Hà Vu Y', ['Chỗ Hai Dòng Nước', 'Chợ Thuốc Rừng', 'Đài Ngọn Cây'], [33, 5]],
  [106, 'sky_mirror_salt', 'Thiên Kính Diêm Hồ', 'feathered_serpent', 'Vũ Xà', 6270, 2860, 1200, 3, 'citadel', 'Gương Trời Muối Trắng', 'Khô lạnh loãng khí', 'Cánh đồng muối vô tận, sau mưa hóa gương soi trọn bầu trời', 'Hải Tinh Diêm', 'Tụ Linh Ngọc', 12, 'Diêm Tinh Ẩn Sĩ', ['Mặt Gương Trời', 'Đảo Xương Rồng', 'Quán Trọ Muối'], [4, 13]],
  [107, 'world_end_fire', 'Thiên Nhai Hỏa Địa', 'feathered_serpent', 'Vũ Xà', 6860, 3150, 1270, 5, 'citadel', 'Mũi Đất Cuối Trời', 'Gió giật mưa tuyết', 'Trấn cuối cùng của phương Nam, lửa trại cháy dọc eo biển', 'Hải Bối Linh Châu', 'Huyền Băng Tinh', 12, 'Phong Nhai Lão Thủ', ['Hải Đăng Cuối Cùng', 'Tháp Đá Lam', 'Sông Băng Gãy'], [15, 30]],

  // Hồng Hoang Thạch Châu
  [108, 'red_rock_sanctuary', 'Xích Nham Thánh Địa', 'primordial_wilds', 'Hồng Hoang', 5420, 3500, 1150, 3, 'capital', 'Đại Mạc Hồng Thổ', 'Khô nóng sao dày', 'Tảng đá đỏ khổng lồ đổi màu theo mặt trời giữa đại mạc', 'Hỏa Linh Ngọc', 'Sa Mạc Cam Thảo', 12, 'Mộng Thời Trưởng Lão', ['Chân Đá Thiêng', 'Hang Tranh Chấm', 'Đêm Sao Sa Mạc'], [14, 32]],
  [109, 'coral_wall_city', 'San Hô Trường Thành', 'primordial_wilds', 'Hồng Hoang', 5130, 3260, 1170, 2, 'citadel', 'Rạn Dài Nghìn Dặm', 'Nắng ấm nước trong', 'Cảng nhà kính bên bức trường thành san hô dài nghìn dặm', 'Hải Bối Linh Châu', 'Dạ Minh Châu', 5, 'San Hô Tiên Tử', ['Lặn Ngắm Rạn', 'Đảo Rùa Đẻ', 'Bến Cá Voi'], [30, 9]],
  [110, 'long_white_cloud_isle', 'Trường Bạch Vân Đảo', 'primordial_wilds', 'Hồng Hoang', 5920, 3830, 1130, 2, 'citadel', 'Đảo Mây Trắng Dài', 'Mát lành gió tây', 'Đôi đảo cỏ xanh, núi tuyết và chiến vũ vang bên bờ biển', 'Ngân Ti Tằm', 'Thanh Trúc Linh Mộc', 12, 'Đại Độc Mộc Thuyền Trưởng', ['Động Đom Đóm', 'Nhà Hội Chạm Gỗ', 'Vịnh Tuyết Soi'], [23, 29]],
  [111, 'stone_figure_isle', 'Thạch Nhân Cô Đảo', 'primordial_wilds', 'Hồng Hoang', 6400, 3560, 1260, 4, 'citadel', 'Đảo Tượng Giữa Biển', 'Gió biển không dứt', 'Hòn đảo cô độc nhất thiên hạ với nghìn tượng đá nhìn vào đất', 'Tụ Linh Ngọc', 'Hải Tinh Diêm', 12, 'Thạch Nhân Thủ Hộ', ['Hàng Tượng Mười Lăm', 'Mỏ Tạc Tượng', 'Vách Chim Thần'], [13, 4]],
  [112, 'fire_god_isles', 'Hỏa Thần Quần Đảo', 'primordial_wilds', 'Hồng Hoang', 5520, 2700, 1190, 3, 'citadel', 'Đảo Hoa Trên Lửa', 'Ấm áp hương hoa', 'Chuỗi đảo hoa giữa đại dương, nữ hỏa thần nặn đất mới mỗi ngày', 'Hỏa Linh Ngọc', 'Ngọc Lộ Linh Hoa', 5, 'Hỏa Sơn Nữ Thần Tế', ['Sông Lửa Ra Biển', 'Bãi Cưỡi Sóng', 'Lễ Vòng Hoa'], [14, 33]],

  // Vĩnh Dạ Băng Uyên
  [113, 'endless_night_platform', 'Vĩnh Dạ Băng Đài', 'endless_night', 'Vĩnh Dạ', 2060, 3850, 1290, 5, 'citadel', 'Băng Nguyên Vô Tận', 'Lạnh nhất thiên hạ', 'Đài quan sát của các ẩn sĩ giữa lục địa băng chưa ai đi hết', 'Huyền Băng Tinh', 'Tụ Linh Ngọc', 7, 'Cực Dạ Tôn Giả', ['Vách Băng Lam', 'Đàn Băng Cầm', 'Đài Cực Dạ'], [15, 13]],

  // Later additions. Ids only ever grow, so these rows are not grouped with their continent above.
  [114, 'mammoth_bone_camp', 'Ma Tượng Cốt Trại', 'far_north', 'Cực Bắc', 2840, 520, 1160, 4, 'citadel', 'Đài Nguyên Cốt Tượng', 'Đông dài gió tuyết', 'Trại dựng bằng ngà và xương cự tượng, khói bếp bay giữa đồng tuyết', 'Hổ Phách Tinh', 'Yêu Hạch Hạ Phẩm', 3, 'Ngà Trắng Lão Liệp', ['Vòm Xương Cự Tượng', 'Bãi Đọc Dấu Tuyết', 'Xưởng Khắc Ngà'], [21, 34]],
  [115, 'golden_pool_blade', 'Kim Trì Đao Thành', 'sacred_chant', 'Phạm Âm', 2450, 3020, 1090, 2, 'citadel', 'Hồ Vàng Đao Tự', 'Nắng ấm sương hồ', 'Điện vàng giữa hồ trong, võ tăng đeo đao giữ bếp ăn không bao giờ đóng cửa', 'Huyền Thiết Giáp', 'Gạo Linh Điền', 11, 'Kim Trì Đao Tăng', ['Điện Vàng Giữa Hồ', 'Bếp Ăn Vạn Người', 'Lò Đúc Loan Đao'], [6, 1]],
  [116, 'tiger_tide_town', 'Hổ Triều Lâm Trấn', 'sacred_chant', 'Phạm Âm', 2850, 3190, 1130, 4, 'citadel', 'Rừng Ngập Triều Hổ', 'Nóng ẩm bão mùa', 'Trấn nhà sàn giữa rừng ngập mặn, hổ bơi theo con nước lớn', 'Dược Thảo Bạch Thủy', 'Hải Tinh Diêm', 11, 'Mật Ong Lão Lâm', ['Lối Người Lấy Mật', 'Miếu Thần Hổ', 'Bến Triều Lên'], [5, 4]],
  [117, 'longhouse_camp', 'Trường Ốc Vũ Lâm Trại', 'myriad_isles', 'Nam Minh', 3990, 3260, 1120, 4, 'citadel', 'Mưa Rừng Nhà Dài', 'Mưa rào mỗi chiều', 'Nhà dài trăm gian trên cọc gỗ sắt, chim mỏ sừng bay qua báo điềm', 'Thanh Trúc Linh Mộc', 'Trầm Hương', 8, 'Mỏ Sừng Trưởng Lão', ['Nhà Dài Trăm Gian', 'Hang Yến Vàng', 'Bến Thuyền Độc Mộc'], [29, 8]],
  [118, 'frankincense_port', 'Nhũ Hương Cổ Cảng', 'star_sands', 'Tinh Sa', 1600, 2260, 1100, 3, 'citadel', 'Bờ Nam Hương Lộ', 'Nóng khô gió biển', 'Lầu đất nện mười tầng chen nhau bên bến, thuyền buồm chở hương ra khơi', 'Trầm Hương', 'Sa Mạc Cam Thảo', 10, 'Hương Lộ Thuyền Vương', ['Phố Lầu Đất Nện', 'Vườn Cây Nhỏ Lệ', 'Bến Buồm Gió Mùa'], [8, 32]],
  [119, 'sunset_harbor', 'Tịch Dương Hải Đô', 'mist_hidden', 'Vụ Ẩn', 820, 1150, 1090, 2, 'citadel', 'Bờ Tây Tịch Dương', 'Nắng vàng gió lộng', 'Cảng của những người vẽ hải đồ, nơi mặt trời lặn thẳng xuống biển', 'Hải Tinh Diêm', 'Linh Trà Vân Vụ', 9, 'Hải Đồ Nữ Bá Tước', ['Đài Vẽ Hải Đồ', 'Quán Vũ Khúc Gót Sắt', 'Tháp Gạch Men Xanh'], [4, 30]],
  [120, 'stone_heart_town', 'Thạch Tâm Thánh Trấn', 'crimson_sun', 'Xích Dương', 1450, 2920, 1120, 3, 'citadel', 'Cao Nguyên Thánh Thạch', 'Mát khô trên cao', 'Mười một thánh điện đục thẳng xuống lòng đá đỏ, nối nhau bằng địa đạo', 'Đạo Kinh Tàn Quyển', 'Trúc Lộ Linh Trà', 10, 'Bạch Y Ẩn Tu', ['Điện Đục Lòng Đá', 'Địa Đạo Nến Sáp', 'Sân Rang Hạt Thơm'], [18, 2]],
  [121, 'blackwood_bronze_city', 'Hắc Mộc Đồng Vương Thành', 'crimson_sun', 'Xích Dương', 580, 3100, 1130, 3, 'citadel', 'Rừng Ven Vịnh Đồng', 'Nóng ẩm mưa mùa', 'Vương thành lũy đất nghìn dặm, tường cung khắc sử bằng đồng', 'Huyền Thiết Nguyên Quặng', 'Hổ Phách Tinh', 12, 'Đồng Vương Mẫu Hậu', ['Hành Lang Phù Điêu Đồng', 'Phường Đúc Sáp Chảy', 'Sân Trống Biết Nói'], [31, 21]],
  [122, 'sacred_mound_city', 'Cổ Khâu Hà Thành', 'thunder_plain', 'Lôi Nguyên', 6330, 1290, 1060, 2, 'citadel', 'Gò Thiêng Ven Sông', 'Hè nóng đông lạnh', 'Đại thành trên trăm gò đất đắp tay, vòng cột gỗ đón mặt trời', 'Gạo Linh Điền', 'Dược Thảo Bạch Thủy', 12, 'Đại Khâu Nhật Vương', ['Gò Đất Trăm Bậc', 'Vòng Cột Mặt Trời', 'Sân Ném Đá Lăn'], [1, 5]],
  [123, 'maple_harbor', 'Phong Diệp Hải Cảng', 'thunder_plain', 'Lôi Nguyên', 6800, 860, 1080, 2, 'citadel', 'Bờ Đông Phong Đỏ', 'Thu dài sương mặn', 'Cảng cá giữa rừng phong đỏ, hải đăng gọi thuyền trong sương', 'Hải Tinh Diêm', 'Huyền Thiết Giáp', 12, 'Hải Đăng Lão Nhân', ['Hải Đăng Sương Mặn', 'Chợ Cá Bờ Đông', 'Lò Nấu Mật Phong'], [4, 30]],
  [124, 'wind_rider_town', 'Kỵ Phong Thảo Nguyên Trấn', 'feathered_serpent', 'Vũ Xà', 6560, 2940, 1070, 3, 'citadel', 'Thảo Nguyên Gió Nam', 'Gió khô trời rộng', 'Trấn kỵ sĩ ném dây trên đồng cỏ gió, lửa nướng cháy suốt đêm', 'Xích Diệm Linh Mã', 'Trúc Lộ Linh Trà', 12, 'Phi Tác Kỵ Vương', ['Bãi Thuần Ngựa', 'Lửa Nướng Suốt Đêm', 'Quán Vũ Khúc Song Hành'], [7, 2]],
  [125, 'bird_of_paradise_camp', 'Cực Lạc Điểu Trại', 'primordial_wilds', 'Hồng Hoang', 5380, 3200, 1140, 4, 'citadel', 'Thung Lũng Vũ Y', 'Ẩm mát mây núi', 'Trăm bộ tộc trăm thứ tiếng, vũ y kết từ lông chim cực lạc rụng', 'Ngọc Lộ Linh Hoa', 'Thanh Trúc Linh Mộc', 12, 'Vũ Y Tộc Mẫu', ['Sân Hội Vũ Y', 'Vườn Khoai Cổ', 'Đài Ngắm Chim Múa'], [33, 29]],
  [126, 'golden_sail_port', 'Kim Phàm Ca Cảng', 'primordial_wilds', 'Hồng Hoang', 5720, 3540, 1150, 1, 'citadel', 'Vịnh Buồm Vàng', 'Nắng ấm gió nhẹ', 'Ca đài mái xếp như cánh buồm bên vịnh, sóng vỗ hòa giọng hát', 'Hải Bối Linh Châu', 'Vân Cẩm Linh Ti', 5, 'Kim Phàm Ca Cơ', ['Ca Đài Cánh Buồm', 'Cầu Vòm Vịnh Lớn', 'Bến Phà Hoàng Hôn'], [30, 3]],
  [127, 'whale_bone_port', 'Kình Cốt Hàn Cảng', 'endless_night', 'Vĩnh Dạ', 2290, 3860, 1260, 4, 'citadel', 'Bến Kình Bỏ Hoang', 'Gió buốt biển đen', 'Cổng cảng là xương hàm cá voi, lò mỡ nguội lạnh đã trăm năm', 'Hải Tinh Diêm', 'Huyền Băng Tinh', 5, 'Độc Nhãn Kình Khách', ['Cổng Xương Hàm', 'Lò Mỡ Nguội', 'Bãi Băng Cầm Đông'], [4, 15]],
  [128, 'fire_heart_ice_camp', 'Hỏa Tâm Băng Trại', 'endless_night', 'Vĩnh Dạ', 1890, 3840, 1280, 5, 'citadel', 'Hỏa Sơn Trong Băng', 'Giá lạnh hơi nóng', 'Trại trong động hơi nóng dưới hỏa sơn, ngoài cửa là băng nghìn thước', 'Hỏa Linh Ngọc', 'Tụ Linh Ngọc', 7, 'Hỏa Tâm Ẩn Giả', ['Động Hơi Nóng', 'Tháp Băng Nhả Khói', 'Hồ Dung Nham Ngủ'], [14, 13]],
  [129, 'whale_song_harbor', 'Bến Kình Ca', 'endless_night', 'Vĩnh Dạ', 2140, 3980, 1270, 4, 'citadel', 'Bến Dưới Vòm Băng', 'Gió biển hát dưới băng', 'Bến neo dưới vòm băng, tiếng kình ngư vọng lên từ mặt biển đóng', 'Hải Bối Linh Châu', 'Huyền Băng Tinh', 5, 'Kình Ca Ngư Trưởng', ['Cổng Băng Ca', 'Vòm Băng Hát', 'Bến Đèn Mỡ'], [30, 15]],
  [130, 'blue_ice_market', 'Chợ Băng Lam', 'endless_night', 'Vĩnh Dạ', 1980, 3920, 1180, 4, 'citadel', 'Chợ Trong Hang Băng', 'Lạnh khô gió nhẹ', 'Chợ khoét trong lòng băng lam, hàng bày trên bàn băng trong suốt', 'Huyền Băng Tinh', 'Dạ Minh Châu', 7, 'Băng Lam Thương Chủ', ['Hang Chợ Lam', 'Quầy Đèn Sao', 'Hẻm Đá Muối'], [15, 9]],
  [131, 'north_watch_camp', 'Trại Vọng Bắc', 'endless_night', 'Vĩnh Dạ', 2200, 3720, 1250, 5, 'citadel', 'Mỏm Canh Biển Đêm', 'Gió bắc không nghỉ', 'Trại canh trên mỏm băng nhìn ra biển đêm, lửa canh không bao giờ tắt', 'Huyền Băng Tinh', 'Yêu Hạch Hạ Phẩm', 3, 'Vọng Bắc Lão Tướng', ['Đài Canh Gió Bắc', 'Hàng Cột Băng', 'Kho Củi Hải Cẩu'], [15, 34]],
  [132, 'steam_fissure_camp', 'Trại Khe Hơi', 'endless_night', 'Vĩnh Dạ', 1760, 3960, 1240, 5, 'citadel', 'Khe Hơi Dưới Băng', 'Ấm trong lạnh ngoài', 'Trại bám mép khe nứt, hơi nóng từ lòng đất đẩy lên thành cột sương', 'Hỏa Linh Ngọc', 'Tụ Linh Ngọc', 7, 'Khe Hơi Ẩn Giả', ['Miệng Khe Hơi', 'Nhà Sương Ấm', 'Bờ Băng Nứt'], [14, 13]],
  [133, 'frost_elk_steppe', 'Tuyết Lộc Đài Trại', 'far_north', 'Cực Bắc', 4160, 210, 1200, 4, 'citadel', 'Đài Nguyên Cực Quang', 'Đêm dài phủ sương băng lục', 'Thảo nguyên dựng đứng giữa gió cực, nơi đàn lộc kéo bóng qua màn sáng phương bắc', 'Yêu Hạch Hạ Phẩm', 'Huyền Băng Tinh', 3, 'Lộc Sừng Lão Liệp', ['Bãi Sừng Ngân', 'Đài Gió Cực Quang', 'Hố Lửa Da Tuần Lộc'], [34, 15]],
  [134, 'ash_glacier_fort', 'Tro Băng Vọng Thành', 'far_north', 'Cực Bắc', 4140, 420, 1220, 4, 'citadel', 'Băng Hà Tro Tàn', 'Tuyết xám và hơi nóng khe nứt', 'Lũy đá canh nơi tro núi lửa phủ lên sông băng, từng lớp băng giữ ánh lửa ngủ quên', 'Hỏa Linh Ngọc', 'Huyền Băng Tinh', 3, 'Hôi Băng Trấn Chủ', ['Cổng Tro Lam', 'Vọng Lâu Băng Hà', 'Lò Đá Tàn Hỏa'], [14, 15]],
  [135, 'white_wolf_ridge', 'Bạch Lang Tuyết Trấn', 'far_north', 'Cực Bắc', 3420, 175, 1170, 4, 'citadel', 'Sống Núi Bạch Lang', 'Gió tuyết rít qua đỉnh cao', 'Thành trấn men sống núi trắng, dấu chân sói cổ dẫn đến những khe đá đầy linh quang', 'Huyền Băng Tinh', 'Huyền Thiết Giáp', 6, 'Bạch Lang Đầu Lĩnh', ['Mõm Sói Ngắm Sao', 'Bậc Đá Tuyết Gầm', 'Trại Da Trắng'], [15, 6]],
  [136, 'amber_pine_camp', 'Hổ Phách Tùng Trại', 'far_north', 'Cực Bắc', 2880, 260, 1120, 3, 'citadel', 'Tùng Lâm Hổ Phách', 'Lạnh dịu, sương nhựa thông', 'Trại gỗ nép dưới rừng tùng hóa thạch, nhựa vàng phát sáng khi bão tuyết tràn qua', 'Hổ Phách Tinh', 'Thanh Trúc Linh Mộc', 7, 'Tùng Phách Ẩn Lão', ['Giếng Nhựa Vàng', 'Lối Tùng Rì Rào', 'Nhà Sấy Vỏ Cây'], [21, 29]],
  [137, 'black_iron_ford', 'Hắc Thiết Độ Trấn', 'far_north', 'Cực Bắc', 2370, 520, 1100, 3, 'citadel', 'Bến Quặng Hắc Thiết', 'Gió lạnh mang vị muối', 'Độ trấn bám khúc sông đen, thuyền quặng đi qua giữa bãi sậy và cọc neo phủ sương', 'Huyền Thiết Nguyên Quặng', 'Hải Tinh Diêm', 6, 'Thiết Độ Hộ Vệ', ['Bến Xích Quặng', 'Lò Đúc Bờ Bắc', 'Đầm Sậy Muối'], [31, 4]],
  [138, 'east_wing_citadel', 'Đông Dực Hàn Thành', 'thunder_plain', 'Lôi Nguyên', 6890, 350, 1230, 4, 'citadel', 'Thành Ưng Băng', 'Bão tuyết lẫn sấm xa', 'Thành lũy trên mỏm cao, cánh chim sương lướt qua tháp canh mỗi khi lôi vân tụ lại', 'Huyền Băng Tinh', 'Tụ Linh Ngọc', 12, 'Đông Dực Sương Ưng', ['Tháp Cánh Đông', 'Sân Ưng Trắng', 'Hầm Sấm Lạnh'], [15, 13]],
  [139, 'thunder_mesa_camp', 'Lôi Trụ Thạch Trại', 'thunder_plain', 'Lôi Nguyên', 6260, 560, 1150, 4, 'citadel', 'Đài Đá Lôi Trụ', 'Mưa điện quang ngắn và dữ', 'Trại dựng quanh cột đá hóa thủy tinh, tiếng sét vọng trong lòng núi như trống tế cổ', 'Tụ Linh Ngọc', 'Yêu Hạch Hạ Phẩm', 12, 'Lôi Trụ Vu Sư', ['Vòng Cột Thạch Anh', 'Bệ Gọi Mây', 'Hốc Trống Sấm'], [13, 34]],
  [140, 'copper_pine_harbor', 'Đồng Tùng Hải Trấn', 'thunder_plain', 'Lôi Nguyên', 6800, 580, 1110, 3, 'citadel', 'Hải Cảng Đồng Tùng', 'Gió biển ẩm dưới mây giông', 'Cảng gỗ đồng màu ôm vịnh nông, cột buồm phủ phấn thông và dây neo ánh kim', 'Huyền Thiết Nguyên Quặng', 'Hải Tinh Diêm', 12, 'Đồng Tùng Thuyền Trưởng', ['Bến Mỏ Neo Đồng', 'Rừng Tùng Mặn', 'Chợ Buồm Sấm'], [31, 4]],
  [141, 'bear_claw_valley', 'Hùng Trảo Sơn Trại', 'thunder_plain', 'Lôi Nguyên', 5560, 740, 1160, 4, 'citadel', 'Thung Lũng Hùng Trảo', 'Ẩm mát, mưa rào đầu mùa', 'Sơn trại khép trong lòng núi hình vuốt gấu, suối sâu mang tiếng gầm qua rừng trúc', 'Yêu Hạch Hạ Phẩm', 'Thanh Trúc Linh Mộc', 12, 'Hùng Trảo Tộc Trưởng', ['Cửa Vuốt Đá', 'Bến Suối Gầm', 'Nhà Trúc Tổ Đường'], [34, 29]],
  [142, 'red_maple_ford', 'Hồng Phong Hà Thành', 'thunder_plain', 'Lôi Nguyên', 6560, 1360, 1090, 2, 'citadel', 'Bến Hà Hồng Phong', 'Thu mát, sương sông mỏng', 'Thành ven sông đỏ lá phong, những cầu gỗ thấp nối ruộng linh đạo hai bờ', 'Linh Trà Vân Vụ', 'Gạo Linh Điền', 12, 'Hồng Phong Trấn Chủ', ['Cầu Lá Đỏ', 'Bến Gạo Sương', 'Vườn Trà Bờ Dốc'], [22, 1]],
  [143, 'rune_ash_hold', 'Cổ Tự Tần Thành', 'mist_hidden', 'Vụ Ẩn', 1290, 320, 1160, 4, 'citadel', 'Cổ Thành Tần Bì', 'Sương lạnh lùa qua phế tích', 'Tường thành cổ bằng gỗ tần bì khắc phù văn, rêu phát sáng theo nhịp triều sương', 'Đạo Kinh Tàn Quyển', 'Huyền Băng Tinh', 9, 'Cổ Tự Thủ Tự', ['Cổng Phù Tần Bì', 'Giếng Sương Rêu', 'Kho Kinh Rễ Cổ'], [18, 15]],
  [144, 'inner_sea_watch', 'Trầm Nguyệt Hải Trấn', 'mist_hidden', 'Vụ Ẩn', 1220, 580, 1110, 3, 'citadel', 'Nội Hải Trầm Nguyệt', 'Ẩm lạnh, thủy triều lặng', 'Trấn gác soi bóng trăng chìm, thuyền câu neo quanh vách đá nghe nước rút trong hang', 'Hải Bối Linh Châu', 'Hải Tinh Diêm', 9, 'Trầm Nguyệt Độ Chủ', ['Bến Trăng Chìm', 'Hang Triều Thở', 'Đài Đèn San Hô'], [30, 4]],
  [145, 'storm_cliff_port', 'Lôi Nhai Cổ Cảng', 'mist_hidden', 'Vụ Ẩn', 640, 540, 1140, 4, 'citadel', 'Vách Cảng Lôi Nhai', 'Gió biển giật, mây thấp', 'Cảng khoét vào vách đá nơi bão dội thành tiếng sấm, cột buồm buộc sâu trong hốc bazan', 'Huyền Thiết Giáp', 'Hải Tinh Diêm', 9, 'Lôi Nhai Hải Tướng', ['Khe Neo Bão Tố', 'Bậc Đá Tia Chớp', 'Trạm Đèn Mỏm Gãy'], [6, 4]],
  [146, 'silver_birch_keep', 'Bạch Dương Cổ Thành', 'mist_hidden', 'Vụ Ẩn', 1730, 960, 1100, 3, 'citadel', 'Lâm Thành Bạch Dương', 'Mát ẩm, sương bạc buổi sớm', 'Cổ thành nép giữa rừng bạch dương trắng, mái ngói phản quang như phủ bụi trăng', 'Hổ Phách Tinh', 'Vân Cẩm Linh Ti', 9, 'Bạch Dương Bá Tước', ['Đại Lộ Vỏ Bạc', 'Sân Cờ Lá Mỏng', 'Hầm Rượu Nhựa Cây'], [21, 3]],
  [147, 'mist_moon_abbey', 'Vụ Nguyệt Đạo Trấn', 'mist_hidden', 'Vụ Ẩn', 1480, 900, 1120, 2, 'citadel', 'Đạo Viện Vụ Nguyệt', 'Mưa bụi và trăng nhạt', 'Đạo trấn ẩn sau những tầng sương, chuông đá điểm canh theo bóng trăng trên hồ', 'Linh Trà Vân Vụ', 'Đạo Kinh Tàn Quyển', 9, 'Vụ Nguyệt Viện Chủ', ['Lầu Chuông Sương Mỏng', 'Bậc Hồ Khuyết Nguyệt', 'Hiên Trà Mộc Lan'], [22, 18]],
  [148, 'obsidian_ridge_fort', 'Hắc Diệu Nhai Thành', 'crimson_sun', 'Xích Dương', 1520, 3440, 1190, 4, 'citadel', 'Nhai Thành Hắc Diệu', 'Nắng gắt, tro nóng bay', 'Pháo lũy dựng trên sống đá thủy tinh đen, hoàng hôn khiến cả vách núi như than hồng', 'Hỏa Linh Ngọc', 'Huyền Thiết Nguyên Quặng', 12, 'Hắc Diệu Chiến Tướng', ['Cổng Đá Kính Đen', 'Tháp Tro Ráng Đỏ', 'Hầm Mạch Lửa'], [14, 31]],
  [149, 'sun_reed_ferry', 'Nhật Lô Cổ Độ', 'crimson_sun', 'Xích Dương', 1020, 2700, 1100, 3, 'citadel', 'Độ Lau Nhật Lô', 'Nóng khô, gió sông sớm', 'Bến đò cũ nằm giữa đồng lau vàng, mặt nước mỗi sớm hắt lên vầng sáng như lò luyện', 'Gạo Linh Điền', 'Trầm Hương', 10, 'Nhật Lô Độ Sứ', ['Mái Đò Lau Vàng', 'Bãi Cọc Nắng', 'Kho Thóc Bờ Cong'], [1, 8]],
  [150, 'red_dune_citadel', 'Xích Sa Vọng Trại', 'crimson_sun', 'Xích Dương', 380, 2960, 1180, 4, 'citadel', 'Cồn Đỏ Xích Sa', 'Ngày thiêu đốt, đêm gió lạnh', 'Vọng trại khóa lối qua biển cát đỏ, cờ hiệu phấp phới trên những ụ đá sắt', 'Sa Mạc Cam Thảo', 'Xích Diệm Linh Mã', 10, 'Xích Sa Đạo Chủ', ['Đài Cồn Chảy', 'Giếng Ngựa Đỏ', 'Cửa Ải Đá Sắt'], [32, 7]],
  [151, 'salt_well_oasis', 'Diêm Tỉnh Lục Châu', 'crimson_sun', 'Xích Dương', 980, 2920, 1120, 3, 'citadel', 'Ốc Đảo Diêm Tỉnh', 'Khô nóng, hơi nước mặn', 'Ốc đảo quây quanh giếng muối cổ, hàng cọ thấp che những vệt nước xanh giữa đại mạc', 'Hải Tinh Diêm', 'Sa Mạc Cam Thảo', 10, 'Diêm Tỉnh Thương Chủ', ['Miệng Giếng Trắng', 'Vườn Cọ Muối', 'Sân Cân Tinh Thạch'], [4, 32]],
  [152, 'emerald_sinkhole_town', 'Bích Tỉnh Lâm Trấn', 'feathered_serpent', 'Vũ Xà', 6520, 1980, 1150, 4, 'citadel', 'Rừng Hố Bích Ngọc', 'Ẩm nóng, mưa tán lá', 'Trấn rừng bao quanh hố nước xanh thẳm, dây leo buông sâu đến nơi ánh sáng hóa ngọc', 'Ngọc Lộ Linh Hoa', 'Tụ Linh Ngọc', 12, 'Bích Tỉnh Tế Tư', ['Vành Đá Ngọc Lục', 'Cầu Rễ Xuống Hố', 'Sân Tế Mưa Lá'], [33, 13]],
  [153, 'waterfall_cliff_city', 'Phi Bạo Nhai Thành', 'feathered_serpent', 'Vũ Xà', 6820, 2500, 1170, 4, 'citadel', 'Nhai Thác Phi Bạo', 'Hơi nước dày, giông nhiệt', 'Thành đá treo trên mép thác, nước trắng lao qua mái vòm và tiếng vang cuộn như cánh chim', 'Dược Thảo Bạch Thủy', 'Ngọc Lộ Linh Hoa', 12, 'Phi Bạo Vũ Sư', ['Cầu Vồng Bạc', 'Đài Hứng Thác', 'Hốc Gió Dội'], [5, 33]],
  [154, 'jade_vine_market', 'Đằng Ngọc Cổ Thị', 'feathered_serpent', 'Vũ Xà', 5960, 2200, 1100, 3, 'citadel', 'Chợ Đằng Ngọc', 'Ẩm dịu dưới tán rừng', 'Cổ thị len giữa dây leo xanh, mái quầy kết bằng lá lớn và ngọc sương nhỏ giọt quanh năm', 'Vân Cẩm Linh Ti', 'Linh Trà Vân Vụ', 12, 'Đằng Ngọc Thương Vương', ['Dãy Sạp Rễ Cong', 'Giếng Sương Ngọc', 'Lầu Trà Vảy Rắn'], [3, 22]],
  [155, 'blue_glacier_outpost', 'Lam Băng Sơn Trại', 'feathered_serpent', 'Vũ Xà', 6360, 3060, 1210, 4, 'citadel', 'Sơn Trại Lam Băng', 'Lạnh cao nguyên, mây mưa thấp', 'Tiền đồn đá xanh đứng trên triền băng lạc giữa rừng mưa, suối nóng len dưới chân lũy', 'Huyền Băng Tinh', 'Hải Tinh Diêm', 12, 'Lam Băng Sơn Thủ', ['Cổng Tuyết Dương Xỉ', 'Hố Nước Ấm Lam', 'Đài Canh Mù Trắng'], [15, 4]],
  [156, 'wind_carved_fort', 'Phong Thực Cổ Trại', 'star_sands', 'Tinh Sa', 980, 1780, 1160, 3, 'citadel', 'Đài Đá Phong Thực', 'Khô, gió mài cát suốt ngày', 'Cổ trại nép sau tượng đá bị gió gọt thành cánh buồm, tiếng cát lăn vang như sáo', 'Sa Mạc Cam Thảo', 'Hổ Phách Tinh', 10, 'Phong Thực Lão Thủ', ['Mỏm Sáo Cát', 'Hào Đá Uốn Gió', 'Lều Da Hoàng Thổ'], [32, 21]],
  [157, 'moon_well_oasis', 'Nguyệt Tỉnh Sa Trấn', 'star_sands', 'Tinh Sa', 900, 2020, 1130, 3, 'citadel', 'Ốc Đảo Nguyệt Tỉnh', 'Ngày khô rát, đêm mát sương', 'Trấn nhỏ quanh giếng trăng, hoa trắng nở trên cát mỗi lần mạch nước đổi chiều', 'Ngọc Lộ Linh Hoa', 'Sa Mạc Cam Thảo', 10, 'Nguyệt Tỉnh Nữ Chủ', ['Giếng Trăng Vành Bạc', 'Vườn Hoa Cát Mịn', 'Bến Da Lạc Đà'], [33, 32]],
  [158, 'star_watch_caravanserai', 'Quan Tinh Dịch Thành', 'star_sands', 'Tinh Sa', 1240, 1690, 1090, 2, 'citadel', 'Dịch Trạm Quan Tinh', 'Đêm quang, ngày gió nhẹ', 'Dịch trạm mái thấp đặt dưới lịch sao bằng đá, đoàn lữ khách nghỉ chân theo vị trí các chòm trời', 'Xích Diệm Linh Mã', 'Đạo Kinh Tàn Quyển', 10, 'Quan Tinh Dịch Trưởng', ['Sân Đổi Ngựa Sao', 'Bàn Thiên Đồ Đá', 'Giếng Nước Lữ Hành'], [7, 18]],
  [159, 'ashoka_grove_town', 'Vô Ưu Lâm Trấn', 'sacred_chant', 'Phạm Âm', 2460, 3540, 1080, 2, 'citadel', 'Lâm Trấn Vô Ưu', 'Ấm ẩm, mưa thơm lá', 'Trấn tịnh giữa rừng cây cổ, cánh hoa rơi lên bậc đá như những lời cầu nguyện không tiếng', 'Dược Thảo Bạch Thủy', 'Trầm Hương', 11, 'Vô Ưu Trưởng Lão', ['Bậc Rễ Cổ Thụ', 'Ao Hoa Tĩnh Tâm', 'Lối Hương Lá Ướt'], [5, 8]],
  [160, 'bronze_bell_cliff', 'Vạn Chung Nhai Trấn', 'sacred_chant', 'Phạm Âm', 3040, 3080, 1110, 3, 'citadel', 'Nhai Chuông Đồng', 'Gió núi mát, sương khói', 'Trấn bám vách đá nhiều tầng, hàng chuông đồng rung theo gió biển và vọng qua thung lũng', 'Đạo Kinh Tàn Quyển', 'Huyền Thiết Nguyên Quặng', 11, 'Vạn Chung Thiền Sư', ['Bậc Chuông Vách Núi', 'Lò Đồng Tĩnh Âm', 'Hang Tụ Tiếng Vang'], [18, 31]],
  [161, 'ochre_mesa_camp', 'Hoàng Thổ Đài Trại', 'primordial_wilds', 'Hồng Hoang', 5840, 3140, 1160, 3, 'citadel', 'Đài Hoàng Thổ', 'Khô nóng, gió bụi đỏ', 'Trại trên mặt bàn đá vàng, vách dựng nhiều tầng lộ mạch lửa và dấu tích chân thú khổng lồ', 'Hỏa Linh Ngọc', 'Yêu Hạch Hạ Phẩm', 12, 'Hoàng Thổ Tộc Trưởng', ['Bậc Đá Màu Mật', 'Hố Tro Tổ Thú', 'Mái Che Gió Đỏ'], [14, 34]],
  [162, 'twelve_pillar_port', 'Thạch Trụ Hải Cảng', 'primordial_wilds', 'Hồng Hoang', 5250, 3720, 1140, 3, 'citadel', 'Cảng Thạch Trụ', 'Gió mặn, mưa nhiệt đới', 'Cảng mở giữa mười hai cột đá tự nhiên, thủy thủ nhận biết luồng nước qua tiếng sóng dội', 'Hải Bối Linh Châu', 'Dạ Minh Châu', 5, 'Thạch Trụ Hải Sư', ['Vũng Neo Mười Hai Cột', 'Mỏm San Hô Hóa Thạch', 'Chòi Đèn Thủy Triều'], [30, 9]],
  [163, 'red_mangrove_port', 'Hồng Thụ Thủy Trấn', 'myriad_isles', 'Nam Minh', 3270, 3400, 1070, 2, 'citadel', 'Thủy Trấn Hồng Thụ', 'Nóng ẩm, mưa triều', 'Nhà sàn nối nhau giữa rễ đước đỏ, thuyền nan lướt qua dòng nước đổi màu theo hoàng hôn', 'Thanh Trúc Linh Mộc', 'Hải Tinh Diêm', 11, 'Hồng Thụ Ngư Trưởng', ['Cầu Rễ Đước Đỏ', 'Bến Ghe Nước Lợ', 'Sân Phơi Lưới Trăng'], [29, 4]],
  [164, 'bird_song_isle', 'Thiên Điểu Linh Đảo', 'myriad_isles', 'Nam Minh', 4296, 3100, 1180, 3, 'citadel', 'Đảo Linh Điểu', 'Gió biển ấm, mưa thoáng qua', 'Đảo xanh vang tiếng chim từ bình minh, vách đá lấp lánh cánh hoa trôi theo sóng', 'Ngọc Lộ Linh Hoa', 'Trầm Hương', 8, 'Thiên Điểu Vũ Sư', ['Vòm Tổ Chim Lam', 'Bãi Cát Cánh Hoa', 'Hốc Đá Bình Minh'], [33, 8]]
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
  [64, 114, 4, 3, 'land'], [114, 62, 4, 4, 'land'],
  // Vụ Ẩn
  [82, 88, 3, 1, 'land'], [88, 87, 3, 2, 'land'], [81, 82, 3, 2, 'land'], [83, 81, 4, 2, 'land'], [89, 81, 6, 3, 'land'],
  [89, 86, 7, 4, 'land'], [87, 86, 7, 4, 'sea'], [87, 84, 6, 3, 'sea'], [84, 85, 7, 4, 'sea'], [85, 86, 6, 4, 'sea'],
  [89, 64, 9, 3, 'sea'], [83, 39, 6, 3, 'sea'], [83, 80, 5, 3, 'sea'],
  [87, 119, 3, 2, 'land'], [88, 119, 3, 2, 'land'], [119, 84, 6, 3, 'sea'],
  // Tinh Sa
  [80, 79, 4, 3, 'land'], [79, 78, 3, 2, 'land'], [78, 76, 3, 2, 'land'], [76, 77, 3, 3, 'land'], [78, 77, 4, 3, 'land'],
  [79, 77, 4, 3, 'land'], [80, 24, 7, 3, 'sea'], [80, 39, 6, 5, 'sea'],
  [77, 118, 3, 3, 'land'], [79, 118, 3, 3, 'land'], [118, 90, 6, 3, 'sea'],
  // Xích Dương
  [90, 91, 8, 4, 'land'], [90, 92, 5, 4, 'land'], [92, 93, 5, 4, 'land'], [91, 93, 6, 5, 'land'], [93, 95, 5, 3, 'land'],
  [90, 77, 6, 3, 'sea'], [92, 94, 7, 3, 'sea'], [94, 66, 6, 4, 'sea'], [90, 40, 14, 4, 'sea'],
  [90, 120, 3, 3, 'land'], [120, 92, 4, 3, 'land'], [91, 121, 3, 4, 'land'], [121, 93, 6, 4, 'sea'],
  // Phạm Âm
  [65, 66, 3, 1, 'land'], [65, 67, 3, 2, 'land'], [66, 67, 3, 2, 'land'], [67, 68, 3, 2, 'land'], [68, 69, 4, 2, 'sea'],
  [65, 56, 8, 4, 'sea'], [65, 44, 9, 3, 'sea'], [68, 71, 6, 3, 'sea'],
  [65, 115, 3, 2, 'land'], [66, 115, 3, 1, 'land'], [67, 116, 3, 3, 'land'], [116, 68, 3, 4, 'land'],
  // Nam Minh
  [71, 70, 3, 3, 'land'], [70, 72, 4, 2, 'land'], [70, 73, 5, 3, 'sea'], [73, 74, 5, 3, 'sea'], [74, 75, 6, 3, 'sea'],
  [72, 75, 7, 3, 'sea'], [70, 42, 6, 3, 'sea'], [72, 57, 5, 3, 'sea'], [72, 35, 6, 3, 'sea'],
  [73, 117, 5, 3, 'sea'], [70, 117, 5, 3, 'sea'], [117, 74, 6, 4, 'sea'],
  // Lôi Điểu
  [100, 99, 6, 4, 'land'], [99, 97, 4, 3, 'land'], [99, 98, 6, 3, 'land'], [97, 98, 5, 3, 'land'], [98, 96, 4, 2, 'land'],
  [100, 63, 10, 5, 'sea'], [99, 59, 9, 4, 'sea'],
  [98, 122, 4, 2, 'land'], [122, 96, 3, 2, 'land'], [96, 123, 4, 2, 'land'],
  // Vũ Xà
  [103, 102, 4, 3, 'land'], [102, 105, 6, 5, 'land'], [105, 104, 4, 5, 'land'], [104, 106, 4, 3, 'land'], [106, 107, 7, 4, 'land'],
  [103, 101, 4, 4, 'sea'], [101, 41, 6, 4, 'sea'], [103, 97, 7, 4, 'sea'],
  [106, 124, 4, 3, 'land'], [124, 107, 4, 4, 'land'],
  // Hồng Hoang
  [108, 109, 4, 2, 'land'], [109, 75, 6, 3, 'sea'], [108, 110, 6, 3, 'sea'], [110, 111, 6, 4, 'sea'], [111, 107, 7, 4, 'sea'],
  [112, 109, 7, 4, 'sea'], [112, 101, 9, 4, 'sea'], [112, 106, 8, 3, 'sea'],
  [109, 125, 3, 3, 'land'], [125, 108, 4, 3, 'land'], [108, 126, 4, 2, 'land'], [126, 110, 5, 2, 'sea'],
  // Vĩnh Dạ
  [113, 69, 6, 5, 'sea'], [113, 94, 7, 5, 'sea'], [113, 95, 14, 5, 'sea'],
  [113, 127, 3, 5, 'land'], [113, 128, 3, 5, 'land'], [127, 69, 6, 4, 'sea'], [128, 94, 8, 5, 'sea'],
  [113, 129, 2, 4, 'land'], [113, 130, 2, 4, 'land'], [113, 131, 3, 5, 'land'],
  [127, 129, 3, 4, 'land'], [127, 131, 2, 5, 'land'],
  [128, 130, 2, 4, 'land'], [128, 132, 3, 5, 'land'],
  [129, 130, 2, 4, 'land'], [129, 131, 3, 5, 'land'], [130, 132, 3, 5, 'land'],
  [61, 133, 4, 4, 'land'], [133, 134, 3, 4, 'land'], [133, 63, 5, 4, 'land'], [61, 134, 4, 4, 'land'], [134, 63, 4, 5, 'land'],
  [62, 135, 4, 3, 'land'], [135, 61, 4, 4, 'land'], [135, 136, 5, 4, 'land'], [64, 136, 4, 3, 'land'], [136, 62, 4, 3, 'land'], [136, 114, 4, 3, 'land'], [64, 137, 3, 3, 'land'], [137, 114, 4, 4, 'land'], [137, 89, 7, 4, 'sea'],
  [138, 140, 3, 4, 'land'], [138, 139, 6, 4, 'sea'], [139, 98, 4, 3, 'land'], [139, 140, 5, 4, 'sea'], [140, 123, 3, 3, 'land'], [140, 96, 5, 3, 'land'], [100, 141, 4, 4, 'land'], [141, 99, 4, 3, 'land'], [96, 142, 3, 2, 'land'], [142, 122, 3, 2, 'land'],
  [86, 143, 4, 4, 'land'], [143, 89, 4, 3, 'land'], [143, 144, 4, 3, 'land'], [144, 89, 4, 3, 'land'], [144, 147, 4, 3, 'sea'], [86, 145, 4, 4, 'land'], [145, 85, 5, 4, 'sea'], [145, 87, 5, 3, 'sea'], [89, 146, 4, 3, 'land'], [146, 81, 3, 2, 'land'], [146, 83, 4, 2, 'land'], [146, 147, 3, 2, 'land'], [147, 81, 3, 2, 'land'], [147, 88, 5, 2, 'land'],
  [92, 148, 4, 4, 'land'], [148, 94, 5, 3, 'sea'], [148, 93, 6, 4, 'land'], [90, 149, 4, 3, 'land'], [149, 91, 4, 3, 'land'], [149, 151, 3, 3, 'land'], [91, 150, 3, 4, 'land'], [150, 121, 3, 4, 'land'], [91, 151, 3, 3, 'land'], [151, 92, 3, 3, 'land'], [151, 120, 4, 3, 'land'],
  [102, 152, 4, 3, 'land'], [152, 105, 4, 4, 'land'], [105, 153, 3, 4, 'land'], [153, 104, 4, 4, 'land'], [103, 154, 3, 3, 'land'], [154, 102, 3, 3, 'land'], [106, 155, 3, 3, 'land'], [155, 124, 3, 3, 'land'], [155, 107, 5, 4, 'land'],
  [156, 158, 3, 3, 'land'], [156, 157, 3, 3, 'land'], [156, 76, 3, 3, 'land'], [157, 76, 3, 2, 'land'], [157, 77, 4, 3, 'land'], [158, 78, 3, 2, 'land'], [158, 83, 5, 3, 'sea'],
  [66, 159, 3, 2, 'land'], [159, 68, 4, 2, 'land'], [159, 69, 3, 3, 'sea'], [65, 160, 4, 2, 'land'], [160, 116, 3, 3, 'land'], [160, 71, 5, 3, 'sea'],
  [125, 161, 4, 3, 'land'], [161, 126, 4, 3, 'land'], [161, 112, 6, 3, 'sea'], [108, 162, 3, 2, 'land'], [162, 126, 4, 2, 'land'], [162, 110, 6, 3, 'sea'],
  [71, 163, 3, 2, 'land'], [163, 73, 4, 3, 'sea'], [163, 68, 5, 3, 'sea'], [164, 117, 4, 3, 'sea'], [164, 75, 4, 3, 'sea'], [164, 72, 5, 3, 'sea']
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
  { id: 40, code: 'eye_of_sand', nameVi: 'Lưu Sa Chi Nhãn', nameHan: '沙眼', kind: 'star_ruin', element: 'crimson', regionVi: 'Xích Dương', loreVi: 'Vòng tròn đồng tâm khổng lồ giữa đại mạc, chỉ chim ưng trên cao mới thấy con mắt ấy đang nhìn trời.', specialtyVi: 'Lưu Sa Tinh Thạch & Đại Mạc Nhãn Ấn', minRealmTier: 2, dangerLevel: 3, anchorCitadelId: 91, x: 430, y: 2980 },
  { id: 41, code: 'mammoth_graveyard', nameVi: 'Cự Tượng Vạn Niên Táng', nameHan: '象塚', kind: 'beast_domain', element: 'azure', regionVi: 'Cực Bắc', loreVi: 'Cả đàn cự tượng đông cứng giữa bước chân, thợ săn già thề rằng có con chạm vào vẫn còn ấm.', specialtyVi: 'Vạn Niên Tượng Nha & Hàn Tủy Cốt', minRealmTier: 2, dangerLevel: 3, anchorCitadelId: 114, x: 3000, y: 480 },
  { id: 42, code: 'sumeru_peak', nameVi: 'Tu Di Linh Sơn', nameHan: '須彌', kind: 'ley_nexus', element: 'gold', regionVi: 'Phạm Âm', loreVi: 'Ngọn núi trục trời không ai leo lên đỉnh, người hành hương đi nhiễu một vòng là qua một kiếp.', specialtyVi: 'Tu Di Giới Tử & Tuyết Liên Tịnh Thủy', minRealmTier: 3, dangerLevel: 3, anchorCitadelId: 65, x: 2560, y: 3110 },
  { id: 43, code: 'great_lizard_isle', nameVi: 'Cự Tích Long Đảo', nameHan: '蜥島', kind: 'beast_domain', element: 'jade', regionVi: 'Nam Minh', loreVi: 'Đảo của loài thằn lằn khổng lồ tự nhận là hậu duệ của rồng, lưỡi chẻ đôi ngửi được cả lời nói dối.', specialtyVi: 'Cự Tích Long Lân & Độc Tiên Giải Dược', minRealmTier: 2, dangerLevel: 4, anchorCitadelId: 74, x: 4340, y: 3560 },
  { id: 44, code: 'thousand_pillar_sands', nameVi: 'Thiên Trụ Sa Thành', nameHan: '千柱', kind: 'ancient_ruin', element: 'gold', regionVi: 'Tinh Sa', loreVi: 'Thành nghìn cột bị cát nuốt trong một đêm vì kiêu ngạo, chỉ hiện ra đúng một buổi sớm sau bão.', specialtyVi: 'Sa Thành Kim Trụ & Cổ Hương Bình', minRealmTier: 3, dangerLevel: 4, anchorCitadelId: 77, x: 1200, y: 2330 },
  { id: 45, code: 'bull_king_maze', nameVi: 'Ngưu Vương Mê Cung', nameHan: '迷宮', kind: 'ancient_ruin', element: 'crimson', regionVi: 'Vụ Ẩn', loreVi: 'Mê cung tự đổi lối sau mỗi tiếng thở, người khôn ngoan buộc một đầu cuộn chỉ vào cửa trước khi bước vào.', specialtyVi: 'Ngưu Vương Kim Giác & Dẫn Lộ Tơ', minRealmTier: 2, dangerLevel: 4, anchorCitadelId: 81, x: 1560, y: 1330 },
  { id: 46, code: 'silver_ape_forest', nameVi: 'Cổ Viên Vũ Lâm', nameHan: '古猿', kind: 'beast_domain', element: 'jade', regionVi: 'Xích Dương', loreVi: 'Rừng tối giữa lục địa nơi mưa rơi nửa ngày mới chạm đất, bầy vượn lưng bạc ngồi giữ một dòng linh tuyền.', specialtyVi: 'Ngân Bối Linh Tuyền & Vũ Lâm Hắc Đàn', minRealmTier: 3, dangerLevel: 4, anchorCitadelId: 93, x: 1000, y: 3300 },
  { id: 47, code: 'aeon_stone_chasm', nameVi: 'Kỷ Nguyên Thạch Uyên', nameHan: '紀淵', kind: 'abyss', element: 'crimson', regionVi: 'Lôi Nguyên', loreVi: 'Mỗi tầng đá đi xuống lại lùi về một kỷ nguyên, tới đáy sẽ nghe tiếng sóng của vùng biển đầu tiên.', specialtyVi: 'Kỷ Nguyên Hóa Thạch & Sơ Hải Thủy Tinh', minRealmTier: 3, dangerLevel: 4, anchorCitadelId: 97, x: 5760, y: 1420 },
  { id: 48, code: 'lost_plateau', nameVi: 'Thất Lạc Đài Địa', nameHan: '失台', kind: 'beast_domain', element: 'violet', regionVi: 'Vũ Xà', loreVi: 'Ngọn núi phẳng như mặt bàn nhô khỏi biển mây, thú thượng cổ ở trên ấy chưa hay thời của mình đã hết.', specialtyVi: 'Thượng Cổ Thú Noãn & Vân Đài Lan', minRealmTier: 3, dangerLevel: 5, anchorCitadelId: 105, x: 6860, y: 2300 },
  { id: 49, code: 'basalt_water_city', nameVi: 'Huyền Vũ Thủy Thành', nameHan: '玄城', kind: 'ancient_ruin', element: 'azure', regionVi: 'Hồng Hoang', loreVi: 'Thành đá đen xếp chồng trên rạn san hô, dân đảo kể đá tự bay tới, còn người xây thì không ai nhớ tên.', specialtyVi: 'Huyền Vũ Thạch Trụ & San Hô Cổ Ấn', minRealmTier: 3, dangerLevel: 4, anchorCitadelId: 109, x: 5160, y: 2900 },
  { id: 50, code: 'under_ice_lake', nameVi: 'Băng Hạ Minh Hồ', nameHan: '冰湖', kind: 'abyss', element: 'violet', regionVi: 'Vĩnh Dạ', loreVi: 'Hồ kín dưới lớp băng triệu năm chưa từng thấy mặt trời, sinh linh trong ấy tự thắp sáng cho nhau.', specialtyVi: 'Minh Hồ Quang Tảo & Triệu Niên Băng Tâm', minRealmTier: 3, dangerLevel: 5, anchorCitadelId: 113, x: 2180, y: 3980 },
  { id: 51, code: 'singing_ice_gate', nameVi: 'Cổng Băng Ca', nameHan: '冰歌', kind: 'abyss', element: 'azure', regionVi: 'Vĩnh Dạ', loreVi: 'Cổng băng trong suốt đứng trên mép biển đêm, dưới chân cổng tiếng kình ngư hát vọng từ lòng nước, ai đứng lâu sẽ nghe ra một bài ca chưa từng có lời.', specialtyVi: 'Băng Ca Tinh Phách & Kình Ngư Linh Cốt', minRealmTier: 3, dangerLevel: 5, anchorCitadelId: 129, x: 2140, y: 4040 }
];

export const EXPANDED_REGION_REALMS = [
  { id: 54, code: 'white_wolf_peak', nameVi: 'Bạch Lang Tuyết Đỉnh', nameHan: '雪狼', kind: 'immortal_peak', element: 'azure', regionVi: 'Cực Bắc', loreVi: 'Đỉnh tuyết dựng như nanh sói giữa tầng mây xanh, tiếng hú cổ xưa chạy dọc sườn núi mỗi khi cực quang rọi xuống.', specialtyVi: 'Huyền Băng Tinh & Linh Tủy Bạch Lang', minRealmTier: 2, dangerLevel: 4, anchorCitadelId: 135, x: 3560, y: 120 },
  { id: 55, code: 'volcanic_frost_rift', nameVi: 'Băng Hỏa Địa Liệt', nameHan: '冰裂', kind: 'abyss', element: 'crimson', regionVi: 'Cực Bắc', loreVi: 'Khe vực chia đôi sông băng, một vách phả hơi nóng đỏ thẫm còn vách kia kết tinh xanh thẳm; tiếng nứt vang như địa mạch trở mình.', specialtyVi: 'Hỏa Linh Ngọc & Hàn Tủy Địa Liệt', minRealmTier: 3, dangerLevel: 5, anchorCitadelId: 134, x: 4340, y: 480 },
  { id: 56, code: 'east_wing_storm_eyrie', nameVi: 'Đông Dực Lôi Sào', nameHan: '雷巢', kind: 'immortal_peak', element: 'gold', regionVi: 'Lôi Nguyên', loreVi: 'Tổ chim khổng lồ đan bằng cành hóa thạch trên đỉnh núi, lôi vân cuộn quanh như đàn ưng hộ pháp.', specialtyVi: 'Tụ Linh Ngọc & Lôi Vũ Đông Dực', minRealmTier: 3, dangerLevel: 4, anchorCitadelId: 138, x: 6920, y: 470 },
  { id: 57, code: 'giant_bear_totem_glade', nameVi: 'Cự Hùng Đồ Đằng Cốc', nameHan: '熊谷', kind: 'beast_domain', element: 'jade', regionVi: 'Lôi Nguyên', loreVi: 'Thung lũng rợp trúc ôm vòng đá khắc hình cự hùng, mỗi cơn giông làm những nét khắc phát sáng như nhịp tim.', specialtyVi: 'Yêu Hạch Hạ Phẩm & Trúc Tâm Cổ Cốc', minRealmTier: 2, dangerLevel: 4, anchorCitadelId: 141, x: 5510, y: 560 },
  { id: 58, code: 'sunken_moon_mirror', nameVi: 'Trầm Nguyệt Cổ Kính', nameHan: '沉月', kind: 'star_ruin', element: 'azure', regionVi: 'Vụ Ẩn', loreVi: 'Mặt gương đá chìm dưới hồ chỉ phản chiếu vầng trăng đã lặn; người nhìn lâu thấy một bờ biển không thuộc thời đại này.', specialtyVi: 'Hải Bối Linh Châu & Nguyệt Ảnh Thạch', minRealmTier: 2, dangerLevel: 3, anchorCitadelId: 145, x: 760, y: 470 },
  { id: 59, code: 'mirage_bell_ruin', nameVi: 'Ảo Cảnh Chung Phế', nameHan: '幻鐘', kind: 'ancient_ruin', element: 'gold', regionVi: 'Tinh Sa', loreVi: 'Tháp chuông sụp nửa thân giữa biển cát, tiếng ngân chỉ vang trong ảo ảnh và dẫn lữ khách đến những vì sao dưới đất.', specialtyVi: 'Đạo Kinh Tàn Quyển & Kim Sa Huyễn Âm', minRealmTier: 2, dangerLevel: 3, anchorCitadelId: 156, x: 1080, y: 1760 },
  { id: 60, code: 'obsidian_sun_crater', nameVi: 'Hắc Diệu Nhật Khanh', nameHan: '曜坑', kind: 'ancient_ruin', element: 'crimson', regionVi: 'Xích Dương', loreVi: 'Miệng hố đen bóng giữ nguyên dấu tích một mặt trời rơi xuống, ban trưa đáy vực bừng sáng như lò luyện thiên địa.', specialtyVi: 'Hỏa Linh Ngọc & Nhật Tủy Hắc Diệu', minRealmTier: 3, dangerLevel: 4, anchorCitadelId: 148, x: 1610, y: 3500 },
  { id: 61, code: 'thousand_bell_grotto', nameVi: 'Thiên Chung Thạch Quật', nameHan: '千鐘', kind: 'grotto', element: 'gold', regionVi: 'Phạm Âm', loreVi: 'Hang đá chia thành nghìn khoang ngân âm, tiếng chuông đầu tiên vẫn vang đâu đó sau mỗi lần gió đổi chiều.', specialtyVi: 'Đạo Kinh Tàn Quyển & Đồng Âm Linh Sa', minRealmTier: 2, dangerLevel: 3, anchorCitadelId: 160, x: 3080, y: 3160 },
  { id: 62, code: 'jade_reef_labyrinth', nameVi: 'Bích San Mê Cung', nameHan: '碧礁', kind: 'dragon_palace', element: 'jade', regionVi: 'Nam Minh', loreVi: 'Rạn san hô xanh khép mở theo con nước, trong lòng mê cung có mái điện cổ phủ đầy vảy ngọc và rong phát quang.', specialtyVi: 'Hải Bối Linh Châu & Bích San Long Châu', minRealmTier: 2, dangerLevel: 4, anchorCitadelId: 164, x: 4224, y: 3336 },
  { id: 63, code: 'emerald_serpent_cenote', nameVi: 'Bích Xà Thiên Khanh', nameHan: '碧坑', kind: 'grotto', element: 'jade', regionVi: 'Vũ Xà', loreVi: 'Hố nước dựng đứng xuyên qua tầng rễ cổ thụ, bóng rắn lông vũ in trên vách mỗi khi tia nắng chạm đáy.', specialtyVi: 'Ngọc Lộ Linh Hoa & Xà Văn Thủy Tinh', minRealmTier: 2, dangerLevel: 4, anchorCitadelId: 152, x: 6660, y: 2060 },
  { id: 64, code: 'dream_monolith_mesa', nameVi: 'Mộng Thạch Cổ Đài', nameHan: '夢台', kind: 'ley_nexus', element: 'crimson', regionVi: 'Hồng Hoang', loreVi: 'Đài đá nguyên khối ghi lại những giấc mộng của thú cổ; khi trăng lên, các vết rạn hiện thành bản đồ long mạch.', specialtyVi: 'Hỏa Linh Ngọc & Mộng Thạch Tinh Phách', minRealmTier: 2, dangerLevel: 3, anchorCitadelId: 161, x: 5860, y: 3260 }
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
  { code: 'heaven_capital', cityId: 1, nameVi: 'Thiên Kinh Vân Thành', loreVi: 'Tường thành ngọc trắng treo bên vách mây, sáng sớm nghe chuông từ các tiên phong trôi lơ lửng vọng về.' },
  { code: 'jade_pool_lake', cityId: 23, nameVi: 'Dao Trì Tuyết Ảnh', loreVi: 'Hồ lam nằm giữa vòng tuyết sơn, mặt nước soi một cung điện mà ngẩng lên không thấy.' },
  { code: 'crescent_grotto', cityId: 21, nameVi: 'Nguyệt Nha Thiên Quật', loreVi: 'Nghìn hang tượng nhìn xuống dòng suối cong như trăng non, cát bay mãi mà chưa bao giờ lấp được nước.' },
  { code: 'three_immortal_isles', cityId: 59, nameVi: 'Tam Sơn Hải Thị', loreVi: 'Ba ngọn đảo tiên hiện ra lúc sương tan, lầu gác đủ cả, thuyền đến gần thì chỉ còn sóng.' },
  { code: 'myriad_sword_cliff', cityId: 36, nameVi: 'Vạn Kiếm Vân Nhai', loreVi: 'Nghìn thanh cự kiếm cắm trên đỉnh núi, gió qua là ngân, người luyện kiếm nghe ra tên mình.' },
  { code: 'underworld_lanterns', cityId: 57, nameVi: 'Minh Hà Đăng Ảnh', loreVi: 'Đò không người chèo tự trôi giữa hai hàng đèn nhạt, bờ bên kia có ai đó đang gọi khẽ.' },
  { code: 'red_cliff_fire', cityId: 11, nameVi: 'Xích Nhai Hỏa Ảnh', loreVi: 'Vách đá đỏ còn in bóng những chiến thuyền cháy năm xưa, hoàng hôn xuống là lửa trên đá lại bập bùng.' },
  { code: 'cloud_dream_mirror', cityId: 12, nameVi: 'Vân Mộng Thủy Kính', loreVi: 'Đầm sương phẳng như gương, cúi xuống không thấy mặt mình mà thấy nơi mình từng mơ tới.' },
  { code: 'undersea_dragon_gate', cityId: 41, nameVi: 'Hải Để Long Môn', loreVi: 'Cổng rồng phủ san hô đứng dưới đáy biển, đàn cá chép bơi qua là hóa thành những dải sáng vàng.' },
  { code: 'aurora_dance', cityId: 61, nameVi: 'Cực Quang Vũ Khúc', loreVi: 'Trời đêm mở một tấm lụa lục bích, cả trại im tiếng, chỉ có tuyết kêu dưới chân tuần lộc.' },
  { code: 'white_jade_tomb', cityId: 66, nameVi: 'Bạch Ngọc Tình Lăng', loreVi: 'Tiên lăng bạch ngọc nở như đóa sen giữa hồ, dưới trăng cả tòa nhà nhẹ nhàng rời khỏi mặt nước.' },
  { code: 'lotus_temple', cityId: 70, nameVi: 'Liên Hoa Thần Điện', loreVi: 'Thần điện khoét trong đóa sen đá khổng lồ, rễ cổ thụ ôm lấy từng cánh, mưa xuống là cánh sen khép lại.' },
  { code: 'dragon_bay_isles', cityId: 72, nameVi: 'Thiên Đảo Long Vịnh', loreVi: 'Đảo đá nối nhau như lưng rồng, mỗi khúc quanh thuyền là một bức tranh chưa ai kịp vẽ.' },
  { code: 'hanging_gardens', cityId: 76, nameVi: 'Không Trung Hoa Viên', loreVi: 'Bảy tầng vườn treo giữa sa mạc, nước rơi thành rèm, chim lạ về làm tổ quên cả phương Nam.' },
  { code: 'rose_rock_treasury', cityId: 77, nameVi: 'Hồng Nham Bảo Khố', loreVi: 'Đi hết hẻm đá nghìn bước, vách núi bỗng mở ra một cánh cổng vòng nguyệt hồng rực như ráng chiều.' },
  { code: 'cloud_cliff_temple', cityId: 81, nameVi: 'Vân Nhai Thần Điện', loreVi: 'Hàng cột bạch ngọc vươn thẳng từ biển mây, gió mang mùi tùng và tiếng người xưa luận đạo.' },
  { code: 'eternal_arena', cityId: 82, nameVi: 'Vĩnh Hằng Đấu Trường', loreVi: 'Khán đài bậc thang chạy quanh miệng núi lửa tắt, hoàng hôn xuống vẫn nghe năm vạn người cùng nín thở.' },
  { code: 'floating_stones', cityId: 84, nameVi: 'Cự Thạch Thiên Trận', loreVi: 'Vòng cự thạch lơ lửng trên đồng cỏ sương, chậm rãi xoay theo sao, long mạch dưới chân rung như tim đập.' },
  { code: 'narrow_fjord', cityId: 86, nameVi: 'Hiệp Loan Thần Thụ', loreVi: 'Long thuyền trôi giữa hai vách đá, xa xa một thân cây vươn khuất trong mây nối chín tầng trời.' },
  { code: 'sun_disk', cityId: 90, nameVi: 'Nhật Luân Thần Môn', loreVi: 'Vành đá vàng khổng lồ treo trên thần hà, mỗi sớm mặt trời đi đúng qua giữa vành rồi mới lên cao.' },
  { code: 'inverted_roots', cityId: 94, nameVi: 'Rễ Trời Cổ Đạo', loreVi: 'Hai hàng cây như bị trời trồng ngược, chiều xuống bóng cây dài đến tận chân núi tuyết.' },
  { code: 'thunderbird_falls', cityId: 96, nameVi: 'Lôi Điểu Mã Đề Thác', loreVi: 'Cả một biển hồ trút qua vành móng ngựa, trong mây có bóng cánh chim vỗ ra sấm.' },
  { code: 'feathered_serpent_tower', cityId: 102, nameVi: 'Vũ Xà Thần Tháp', loreVi: 'Thân tháp xoắn như rắn lông vũ quấn quanh cổ thụ, mưa đêm xuống từng phiến vảy ngọc lại sáng lên.' },
  { code: 'cloud_summit_city', cityId: 104, nameVi: 'Vân Đỉnh Thất Thành', loreVi: 'Thành không người ở trên yên núi, tường đá khít đến nỗi lưỡi dao không lọt, mây đi qua từng ô cửa.' },
  { code: 'red_rock_sacred', cityId: 108, nameVi: 'Xích Nham Thánh Sơn', loreVi: 'Một tảng đá thôi mà lớn bằng ngọn núi, chiều tà đỏ rực rồi tím dần cho tới khi sao mọc.' },
  { code: 'stone_watchers_sea', cityId: 111, nameVi: 'Thạch Nhân Vọng Hải', loreVi: 'Những người đá khổng lồ mặc giáp rêu đứng ngang lưng trong biển, mắt nhìn về một chân trời đã đổi tên.' },
  { code: 'ice_dragon_cliff', cityId: 113, nameVi: 'Băng Long Tuyệt Bích', loreVi: 'Vách băng lam cao trăm trượng, sâu trong băng có bóng rồng cuộn mình ngủ từ thuở khai thiên.' },
  { code: 'whale_song_arch', cityId: 129, nameVi: 'Vòm Băng Kình Ca', loreVi: 'Một vòm băng dựng trên mặt biển đóng, đêm dài tiếng kình ngư hát dưới lớp băng rồi vọng lên qua vòm như có người gọi từ lòng nước.' }
];

const HOME_ART_BY_REGION = [
  ['underworld_lanterns', ['Cửu U']],
  ['crescent_grotto', ['Tây Vực', 'Tu La', 'Lương Châu']],
  ['three_immortal_isles', ['Đông Hải', 'Viễn Đông', 'Bồng Lai', 'Giang Đông', 'Lôi Vực']],
  ['jade_pool_lake', ['Côn Lôn', 'Bắc Cương', 'U Châu']],
  ['myriad_sword_cliff', ['Thục Vực', 'Ích Châu', 'Nam Hoang']]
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
  if (city.id > HOME_CITY_COUNT) return findContinent(city.continent)?.art ?? 'heaven_capital';
  const region = String(city.regionVi || '');
  const match = HOME_ART_BY_REGION.find(([, regions]) => regions.some((r) => region.includes(r)));
  return match ? match[0] : 'heaven_capital';
}
