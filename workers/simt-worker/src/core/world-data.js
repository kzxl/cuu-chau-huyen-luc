import { createGraph, shortestPath } from '@kzxl/zerojs/graph';
import {
  HOME_CONTINENT, HOME_SHIFT, REGION_CITIES, REGION_LEY_LINES, REGION_REALMS, EXPANDED_REGION_REALMS, REGION_ROUTE_SEEDS,
  WORLD_CANVAS, WORLD_FACTIONS, artOfCity, continentOfCityId, wonderOfCity
} from './world-regions.js';

export { CONTINENTS, WONDERS, WORLD_CANVAS, continentOfCityId, findContinent, wonderOfCity } from './world-regions.js';

export const FACTIONS = [
  { id: 1, code: 'heavenly_court', nameVi: 'Thiên Đạo Thánh Đình', color: '#9a8f80', element: 'gold', descVi: 'Long khí chính thống tụ về Thiên Kinh, trấn giữ Cửu Đỉnh và pháp độ nhân gian.' },
  { id: 2, code: 'mysterious_heaven_sect', nameVi: 'Thái Huyền Đạo Tông', color: '#c9a227', element: 'gold', descVi: 'Phù lục kim quang lay động thiên cơ, mượn hương hỏa vạn dân khai đàn cầu đạo.' },
  { id: 3, code: 'northern_mystery_hall', nameVi: 'Bắc Huyền Ma Điện', color: '#4a6fa5', element: 'azure', descVi: 'Thiết giáp huyền băng tinh thông sát trận, thống lĩnh binh phong phương Bắc.' },
  { id: 4, code: 'jade_sword', nameVi: 'Thục Sơn Kiếm Tông', color: '#2f7d57', element: 'jade', descVi: 'Kiếm ý thanh minh dựng nghiệp giữa non xanh Thục Vực, trừ ma vệ đạo.' },
  { id: 5, code: 'eastern_sea_palace', nameVi: 'Đông Hải Long Cung Minh', color: '#b84a39', element: 'crimson', descVi: 'Hải sư và hỏa thuyền trấn giữ Trường Giang lẫn muôn đảo Đông Hải.' },
  { id: 6, code: 'western_blood_gate', nameVi: 'Tây Hoang Huyết Sát Môn', color: '#6f5d78', element: 'violet', descVi: 'Ma kỵ biên tái hấp thu sát khí sa mạc Tu La, uy chấn toàn cõi Tây Hoang.' },
  { id: 7, code: 'jade_immortal_league', nameVi: 'Côn Lôn Tiên Minh', color: '#c99a2e', element: 'gold', descVi: 'Liên minh phương sĩ và đan tông ẩn thế canh giữ long mạch tây hoang.' },
  { id: 8, code: 'southern_beast_valley', nameVi: 'Nam Hoang Vạn Yêu Cốc', color: '#3d8c6f', element: 'jade', descVi: 'Cổ tộc và linh thú rừng sâu giao ước, nắm giữ dược thảo kỳ dị phương Nam.' },
  ...WORLD_FACTIONS
];

// Cities 1..20 form the Cửu Châu heartland; 21..44 expand outward into Bát Hoang & Ngoại Vực
// relative to the home continent origin (WORLD_CANVAS.offsetX/offsetY). Lands overseas are in world-regions.js.
const CITY_SEEDS = [
  [1, 'heaven_capital', 'Thiên Kinh Tiên Thành', 'Trung Nguyên', 446.4, 236.0, 1000, 1, 'Trung Nguyên Đế Đô', 'Ôn hòa bốn mùa', 'Châu thổ Lạc Thủy hội tụ long mạch', 'Cổ Vật Thiên Đình', 'Huyền Thiết Giáp', 1, 'Chấn Thiên Chân Quân', ['Thiên Đạo Điện', 'Long Mạch Đàn', 'Đông Thị Linh Phường']],
  [2, 'western_capital', 'Tây Đô Huyền Quan', 'Quan Trung', 332.8, 247.2, 1080, 2, 'Quan Trung Cổ Đô', 'Khô lạnh gió cát', 'Cửa ngõ Tây Vực tựa dãy Chung Nam', 'Xích Diệm Linh Mã', 'Bùa Trấn Sơn', 7, 'Chung Nam Đạo Nhân', ['Vị Thủy Độ', 'Tử Khí Thư Các', 'Tây Vực Thương Quán']],
  [3, 'northern_work_city', 'Bắc Nghiệp Linh Thành', 'Ký Châu', 507.2, 181.6, 980, 2, 'Hà Bắc Linh Điền', 'Gió bấc khô ráo', 'Bình nguyên Chương Thủy đại kho lương', 'Gạo Linh Điền', 'Huyền Băng Thiết Kỵ', 3, 'Huyền Minh Trưởng Lão', ['Đồng Tước Tiên Đài', 'Chương Thủy Đồn Điền', 'Huyền Giáp Phường']],
  [4, 'peach_stream', 'Đào Khê Tiên Trấn', 'U Châu', 559.2, 80.0, 960, 2, 'Biên Cương Đào Viên', 'Lạnh sương muối', 'Gò đồi bắc bộ & vườn đào cổ thụ', 'Rượu Đào Khê', 'Tơ Lụa Dân Gian', 4, 'Thanh Hư Kiếm Chủ', ['Đào Hoa Linh Viên', 'Bắc Cương Thiết Điếm', 'Cổ Miếu Kiếm Đạo']],
  [5, 'yellow_sand_talisman', 'Hoàng Sa Phù Thành', 'Ký Châu', 568, 198, 1020, 3, 'Hoàng Thổ Phù Trường', 'Sương mù vàng nhạt', 'Đầm lầy cổ vương đầy phù lục Thái Huyền', 'Thái Huyền Hộ Thân Phù', 'Dược Thảo Trị Thương', 2, 'Thái Huyền Thiên Sư', ['Thái Huyền Đàn', 'Hoàng Thổ Cổ Trận', 'Phù Lục Y Xá']],
  [6, 'clear_sea_port', 'Thanh Hải Đạo Cảng', 'Thanh Châu', 573.6, 155.2, 950, 2, 'Duyên Hải Thanh Phong', 'Gió biển mát mẻ', 'Châu thổ hạ lưu Hoàng Hà hướng Bồng Lai', 'Hải Tinh Diêm Tinh Khiết', 'Hải Dược Đông Hải', 3, 'Tử Hư Chân Nhân', ['Đông Hải Độ Khẩu', 'Thanh Phong Chợ Biển', 'Diêm Điền']],
  [7, 'mysterious_forge', 'Huyền Xương Thành', 'Dự Châu', 491.2, 255.2, 970, 1, 'Dự Châu Đồn Điền', 'Thuận hòa mưa nắng', 'Tâm điểm đồn điền và lò rèn trung tâm', 'Kỳ Môn Trận Phổ', 'Linh Nhu Đồn Điền', 3, 'Bắc Huyền Điện Chủ', ['Huyền Ma Điện', 'Đan Lò Quân Xưởng', 'Thư Viện Dĩnh Xuyên']],
  [8, 'cold_north_pass', 'Hàn Sóc Băng Ải', 'U Châu', 624.0, 67.2, 1100, 3, 'Tuyết Sơn Hàn Ải', 'Băng giá quanh năm', 'Cửa ngõ tiến vào Bắc Minh Huyền Uyên', 'Huyền Băng Tinh', 'Tuyết Sâm Hàn Ngọc', 6, 'Bạch Hạc Tôn Giả', ['Bắc Ải Tuyết Đài', 'Hàn Uyên Trạm', 'Mã Trường Biên Cương']],
  [9, 'eastern_peak_city', 'Đông Nhạc Thành', 'Từ Châu', 623.2, 246.4, 990, 2, 'Đông Nhạc Thủy Trấn', 'Mưa nhiều ấm áp', 'Nằm giữa Tứ Thủy & Hoài Hà giáp Thái Sơn', 'Linh Thảo Thái Sơn', 'Cá Hoài Hà & Cung Tiễn', 3, 'Đông Nhạc Đạo Chủ', ['Bến Tứ Thủy', 'Thái Sơn Cổ Đạo', 'Đông Nhạc Thương Thị']],
  [10, 'southern_river_seat', 'Tương Giang Đạo Phủ', 'Kinh Châu', 436.8, 318.4, 1010, 2, 'Kinh Tương Yết Hầu', 'Ôn nhuận gió sông', 'Giao lộ Hán Thủy & đồi Lộc Môn linh địa', 'Trúc Lộ Linh Trà', 'Chiến Thuyền Hán Thủy', 4, 'Vân Lộc Tiên Sư', ['Lộc Môn Đạo Viện', 'Thủy Trại Hán Thủy', 'Tụ Hiền Trà Lâu']],
  [11, 'crimson_flame_ford', 'Xích Viêm Độ', 'Giang Hạ', 492.8, 388.8, 1050, 3, 'Trường Giang Hỏa Nhai', 'Gió đông nam ẩm', 'Vách đá đỏ lưu lại dư nhiệt long hỏa', 'Hỏa Linh Ngọc', 'Dầu Hỏa Chiến Hạm', 5, 'Chu Tước Hỏa Tôn', ['Xích Nhai Cổ Đàn', 'Thất Tinh Phỏng Gió', 'Thủy Lộ Cảng']],
  [12, 'cloud_dream_marsh', 'Vân Mộng Linh Trạch', 'Kinh Châu', 438.4, 372.8, 1030, 2, 'Đầm Lầy Vân Mộng', 'Mưa phùn khói mờ', 'Thành lũy thủy bộ hiểm yếu nam Kinh Châu', 'Gỗ Đóng Thuyền Chiến', 'Lương Thảo Thủy Lộ', 5, 'Vân Mộng Chân Nhân', ['Vân Mộng Cổ Lâu', 'Linh Trạch Độ', 'Bến Gỗ Trường Giang']],
  [13, 'golden_hill_port', 'Kim Lăng Hải Cảng', 'Giang Đông', 648.8, 318.4, 1070, 1, 'Giang Đông Thủy Quốc', 'Gió mùa mát rượi', 'Kinh đô Hải Tộc hướng ra Long Cung', 'Dạ Minh Châu', 'Tơ Lụa & Gốm Sứ', 5, 'Bích Hải Long Tướng', ['Thái Hồ Hải Điện', 'Thương Cảng Long Cung', 'Mực Thư Các']],
  [14, 'cloud_middle_pass', 'Vân Trung Kiếm Quan', 'Ích Châu', 272.8, 285.6, 1040, 3, 'Tần Lĩnh Hiểm Đạo', 'Sương giá núi cao', 'Hiểm đạo Kiếm Các thông lên Thục Sơn', 'Linh Chi & Trầm Hương', 'Quặng Sắt Vân Trung', 4, 'Vân Trung Đạo Tôn', ['Vân Mễ Tiên Đàn', 'Kiếm Các Sơn Đạo', 'Linh Dược Phố']],
  [15, 'brocade_sword_city', 'Cẩm Quan Kiếm Thành', 'Ích Châu', 178.4, 362.4, 940, 1, 'Thiên Phủ Kiếm Thành', 'Ấm áp không tuyết', 'Bình nguyên Ba Thục tựa Thục Sơn Kiếm Các', 'Vân Cẩm Linh Ti', 'Kiếm Phôi Thục Sơn', 4, 'Bạch Long Kiếm Tôn', ['Cẩm Quan Phường', 'Kiếm Tông Hạ Viện', 'Bích Ba Trà Quán']],
  [16, 'white_water_herb', 'Bạch Thủy Dược Thành', 'Nam Dương', 448.8, 288.0, 1020, 2, 'Nam Dương Dược Hương', 'Ôn hòa ven sông', 'Bình nguyên Dục Thủy nối liền bắc nam', 'Dược Thảo Bạch Thủy', 'Binh Giáp Huyền Thiết', 3, 'Dược Vương Chân Nhân', ['Dược Vương Đường', 'Dục Thủy Cổ Bến', 'Thanh Tâm Tửu Quán']],
  [17, 'reed_trade_seat', 'Hoài Dương Thương Phủ', 'Hoài Nam', 585.6, 301.6, 1060, 2, 'Hoài Nam Trọng Trấn', 'Ẩm ướt mưa nhiều', 'Bến chuyển giao đường thủy nối Long Cung', 'Lúa Nước Hoài Nam', 'Binh Khí Hoài Thủy', 5, 'Kim Lân Thương Chủ', ['Hoài Nam Thương Thị', 'Binh Xưởng Cổ', 'Thủy Lộ Quan Ải']],
  [18, 'iron_ridge_fort', 'Thái Hành Thiết Trại', 'Tịnh Châu', 467.2, 185.6, 990, 2, 'Thái Hành Hiểm Trấn', 'Khô lạnh gió núi', 'Cao nguyên quặng sắt nhìn xuống Trung Nguyên', 'Huyền Thiết Giáp', 'Xích Diệm Linh Mã', 3, 'Huyền Thiết Tướng Quân', ['Mỏ Huyền Thiết', 'Thái Hành Quan', 'Kỵ Trại Cao Nguyên']],
  [19, 'jade_sand_border', 'Ngọc Sa Biên Thành', 'Lương Châu', 132.8, 130.4, 1140, 3, 'Lương Châu Tinh Mạc', 'Gió cát sa mạc', 'Cửa ngõ Con Đường Linh Lụa thông Côn Lôn', 'Xích Diệm Linh Mã', 'Tinh Vẫn Thiết', 6, 'Huyết Sát Ma Chủ', ['Vũ Uy Mã Trại', 'Sa Mạc Dịch Trạm', 'Côn Lôn Đạo Khẩu']],
  [20, 'southern_spirit_port', 'Nam Việt Linh Cảng', 'Nam Hoang', 240.0, 592.0, 1180, 3, 'Lĩnh Nam Cổ Lâm', 'Nhiệt đới gió biển', 'Duyên hải rừng rậm kề Vạn Yêu Linh Cốc', 'Trầm Hương', 'Long Châu Mảnh', 8, 'Lĩnh Nam Linh Chủ', ['Nam Việt Hải Cảng', 'Rừng Trầm Lĩnh Nam', 'Nam Phương Cổ Miếu']],

  // 16 Outer Frontier Citadels across Bát Hoang
  [21, 'crescent_grotto', 'Đôn Hoàng Linh Thành', 'Tây Vực', -540, -60, 1160, 3, 'Sa Mạc Linh Ốc', 'Khô ráo ngày nóng đêm lạnh', 'Ốc đảo cổ bên đường linh lụa huyền môn', 'Ngọc Lưu Ly Tây Vực', 'Linh Hỏa Đan', 7, 'Ban Hư Tử', ['Mạc Cao Cổ Quật', 'Nguyệt Nha Linh Tuyền', 'Tây Vực Dị Bảo Thị']],
  [22, 'jade_gate_pass', 'Ngọc Môn Tiên Quan', 'Tây Vực', -310, -90, 1120, 3, 'Bạch Ngọc Quan Ải', 'Gió cát rít qua thung lũng', 'Cửa ải ngọc thạch ngăn gió ma tây hoang', 'Hàn Ngọc Phù', 'Xích Diệm Linh Mã', 6, 'Bàng Huyền Giáp', ['Ngọc Môn Đài', 'Thiết Giáp Doanh', 'Vãng Lai Thương Dịch']],
  [23, 'heavenly_mountain_ice', 'Thiên Sơn Băng Thành', 'Tây Vực', -630, -270, 1210, 4, 'Băng Tuyết Thánh Sơn', 'Tuyết phủ bốn mùa', 'Pháo đài khắc trong vách băng nhìn sang Bất Chu', 'Thiên Sơn Tuyết Liên', 'Huyền Băng Tinh', 7, 'Tuyết Hạc Chân Nhân', ['Băng Liên Điện', 'Đoạn Trụ Quan Vọng', 'Hàn Ngọc Động']],
  [24, 'bodhi_town', 'Tây Vực Bồ Đề Trấn', 'Tây Vực', -610, 260, 1150, 3, 'Phật Quốc Sa Châu', 'Ấm khô tĩnh mịch', 'Cổ trấn nương bóng bồ đề nghìn năm gần Bạch Hổ Mạc', 'Trầm Hương Bồ Đề', 'Thanh Tâm Đan', 7, 'Khô Đằng Đại Sư', ['Bồ Đề Cổ Tự', 'Tĩnh Tâm Phường', 'Sát Mạc Biên Trạm']],
  [25, 'northern_steppe_fort', 'Yên Nhiên Cổ Trại', 'Bắc Cương', 180, -270, 1110, 4, 'Thảo Nguyên Hàn Phong', 'Lạnh buốt gió bấc', 'Thành lũy khắc đá ghi công trấn giữ bắc mạc', 'Da Sói Bắc Hoang', 'Hắc Thiết Trường Thương', 6, 'Huyền Ưng Tướng Quân', ['Yên Nhiên Bi Ký', 'Thảo Nguyên Hỏa Trại', 'Bắc Mạc Mã Thị']],
  [26, 'mystic_ice_port', 'Huyền Băng Cảng', 'Bắc Cương', 580, -300, 1190, 4, 'Cực Bắc Băng Hải', 'Băng trôi quanh năm', 'Hải cảng băng giá soi bóng Tử Vi Tinh Đài', 'Huyền Băng Tinh', 'Cá Băng Bắc Minh', 6, 'Hàn Lập Quân', ['Băng Cảng Vọng Đài', 'Côn Bằng Hải Bến', 'Tinh Tượng Lầu']],
  [27, 'eastern_spirit_wood', 'Liêu Đông Thần Mộc', 'Bắc Cương', 960, -190, 1130, 3, 'Rừng Cổ Tuyết Tùng', 'Mát lạnh ẩm sương', 'Rừng thần mộc giáp giới Thanh Khâu Hồ Quốc', 'Nhân Sâm Nghìn Năm', 'Thần Mộc Kiếm Phôi', 3, 'Thanh Tùng Chân Nhân', ['Thần Mộc Đàn', 'Hồ Quốc Biên Thị', 'Tuyết Sâm Phường']],
  [28, 'sunrise_spirit_port', 'Phù Tang Linh Cảng', 'Đông Hải', 1340, -60, 1240, 3, 'Hải Đảo Thần Mộc', 'Gió biển ôn ấm', 'Hải cảng xa nhất phương Đông hướng Phương Trượng', 'Linh San Hô', 'Nhật Quang Châu', 5, 'Xích Nhật Tôn Giả', ['Phù Tang Cổ Cảng', 'Xích Nhật Miếu', 'Đông Hải Dược Thị']],
  [29, 'island_trade_market', 'Chu Sơn Hải Thị', 'Đông Hải', 1060, 260, 1140, 2, 'Quần Đảo Thương Cảng', 'Gió mùa mặn mà', 'Giao lộ hàng hải nối Kim Lăng và Bồng Lai', 'Hải Dược Tinh Thuần', 'Muối Ngọc Đông Hải', 5, 'Thương Hải Đạo Tướng', ['Chu Sơn Thủy Trại', 'Ngư Long Phường', 'Thiên Nhai Lầu']],
  [30, 'pill_isle_city', 'Doanh Châu Đan Thành', 'Đông Hải', 1360, 380, 1230, 4, 'Tiên Đảo Đan Lò', 'Sương mây linh khí dày', 'Thành đan đạo dựng trên đảo nổi giữa Đông Hải', 'Trúc Cơ Đan', 'Kết Kim Đan', 7, 'Đan Tôn Tả Đạo', ['Bát Quái Đan Đài', 'Tiên Cảng Quỳnh Dao', 'Tàng Kinh Hải Các']],
  [31, 'pearl_isle', 'Lưu Cầu Trân Châu', 'Đông Hải', 1180, 740, 1220, 4, 'Hải Nam San Hô', 'Nhiệt đới bão biển', 'Đảo ngọc rìa nam biển Đông nhìn xuống Quy Khư', 'Long Châu Mảnh', 'Dạ Minh Châu', 5, 'Lục Minh Hải Sư', ['Trân Châu Cảng', 'Vọng Hải Đàn', 'Quy Khư Trạm Canh']],
  [32, 'mist_kingdom_capital', 'Nam Chiếu Cổ Đô', 'Nam Hoang', -160, 740, 1130, 3, 'Cổ Quốc Mây Mù', 'Ẩm mát quanh năm', 'Kinh đô núi cao nối liền Thần Nông Bách Thảo Viên', 'Dược Thảo Bạch Thủy', 'Vân Cẩm Linh Ti', 8, 'Mạnh Ưu Tôn Chủ', ['Thương Nhĩ Đàn', 'Linh Dược Tập', 'Bách Thảo Cốc Khẩu']],
  [33, 'myriad_mountain_camp', 'Thập Vạn Sơn Trại', 'Nam Hoang', 160, 860, 1170, 4, 'Cổ Sơn Chướng Khí', 'Mưa rừng ẩm thấp', 'Đại trại ẩn giữa mười vạn đỉnh núi cận U Minh Cốc', 'Trầm Hương', 'Yêu Đan Sơ Cấp', 8, 'Nam Chúc Linh Chủ', ['Vạn Đằng Điện', 'Thú Hồn Trường', 'U Minh Biên Quan']],
  [34, 'southern_jade_city', 'Bách Việt Ngọc Thành', 'Nam Hoang', 560, 810, 1120, 3, 'Châu Thổ Phương Nam', 'Nắng ẩm gió biển', 'Thành ngọc phồn hoa trung chuyển hàng hóa Lĩnh Nam', 'Linh Trà Vân Vụ', 'Bích Ngọc Nam Phương', 8, 'Bách Việt Tôn Giả', ['Bách Việt Ngọc Thị', 'Thương Cảng Giao Nam', 'Linh Ngọc Xưởng']],
  [35, 'flame_isle', 'Quỳnh Châu Viêm Đảo', 'Nam Hoang', 660, 990, 1200, 4, 'Hỏa Đảo Nam Hải', 'Nóng ẩm gió nam', 'Đảo núi lửa cực Nam cộng hưởng Chu Tước Viêm Sơn', 'Hỏa Linh Ngọc', 'Xích Viêm Thiết', 5, 'Xích Diễm Hỏa Sư', ['Viêm Đảo Cảng', 'Phượng Hoàng Tế Đài', 'Xích Thiết Lò']],
  [36, 'jade_sword_city', 'Thục Sơn Kiếm Thành', 'Thục Vực', -320, 540, 1090, 3, 'Kiếm Vực Vân Hải', 'Mát lạnh sương mây', 'Tiên thành dưới chân Thục Sơn nơi kiếm tu tụ hội', 'Kiếm Phôi Thục Sơn', 'Tụ Linh Ngọc', 4, 'Bạch Vân Kiếm Sư', ['Kiếm Môn Quảng Trường', 'Luyện Kiếm Phường', 'Vân Hải Trà Điện']],

  // 8 New Outer Frontier & Mythic Citadels (37..44) 
  [37, 'snow_sea_city', 'Tuyết Hải Hàn Thành', 'Bắc Cương', 420, -440, 1220, 4, 'Bắc Hải Băng Nguyên', 'Tuyết bão hàn thấu', 'Pháo đài đóng băng cực Bắc canh giữ tinh không', 'Huyền Băng Tinh', 'Băng Phách Phù', 6, 'Hàn Phong Ma Sứ', ['Hàn Hải Băng Điện', 'Bắc Cực Quan Đài', 'Tuyết Lang Phường']],
  [38, 'thunder_marsh_town', 'Lôi Trạch Tiên Trấn', 'Lôi Vực', 1180, -380, 1180, 4, 'Lôi Đình Thủy Trạch', 'Sấm rền quanh năm', 'Cổ trấn bên đầm sét nơi tu sĩ rèn luyện thiên kiếp', 'Tụ Linh Ngọc', 'Hỏa Linh Ngọc', 2, 'Lôi Vân Đạo Trưởng', ['Lôi Trì Dẫn Đài', 'Tị Lôi Phường', 'Sấm Động Trà Lâu']],
  [39, 'blood_sand_city', 'Huyết Sa Cổ Thành', 'Tu La Mạc', -820, 120, 1230, 5, 'Sa Mạc Huyết Sát', 'Gió cát đỏ rực', 'Thành đá cổ kề Tu La Chiến Trường đầy sát khí', 'Hỏa Linh Ngọc', 'Huyền Thiết Giáp', 6, 'Tu La Huyết Tướng', ['Huyết Sa Đấu Trường', 'Cô Hồn Cổ Thị', 'Sát Mạch Pháo Đài']],
  [40, 'azure_luan_seat', 'Thanh Loan Đạo Phủ', 'Thục Vực', -660, 760, 1140, 3, 'Linh Sơn Phượng Vũ', 'Mát lành hương lan', 'Sơn phủ nương dưới cánh rừng cổ thanh loan cực Tây Nam', 'Trầm Hương', 'Kiếm Phôi Thục Sơn', 4, 'Thanh Loan Chân Nhân', ['Phượng Lĩnh Kiếm Đàn', 'Thanh Loan Dược Quán', 'Vân Vụ Dịch']],
  [41, 'coral_dragon_city', 'San Hô Long Thành', 'Viễn Đông', 1620, 580, 1260, 4, 'Đông Hải Long Vực', 'Sóng ấm triều dâng', 'Thủy thành dựng trên rặng san hô khổng lồ sát Bích Lạc', 'Long Châu Mảnh', 'Dạ Minh Châu', 5, 'San Hô Long Sứ', ['Long Cung Hải Thị', 'Bích Lạc Độ Khẩu', 'Dạ Minh Bảo Các']],
  [42, 'black_water_nether', 'Hắc Thủy Minh Thành', 'Cửu U', 240, 1160, 1210, 5, 'Cửu U Âm Hà', 'Lạnh lẽo sương tím', 'Thành trì biên giới minh hà giao thoa dương gian', 'Dạ Minh Châu', 'Đạo Kinh Tàn Quyển', 8, 'Minh Hà Quỷ Tướng', ['Cửu U Độ Khẩu', 'Âm Dương Cổ Thị', 'U Hồn Tháp']],
  [43, 'heavenly_mechanism_city', 'Thiên Cơ Các Thành', 'Trung Nguyên', 340, 150, 1020, 2, 'Linh Mạch Trung Tâm', 'Ôn hòa thanh khiết', 'Đô thành trận pháp và bùa hộ mệnh của Thiên Đạo', 'Hộ Mạch Độ Kiếp Phù', 'Đạo Kinh Tàn Quyển', 1, 'Thiên Cơ Lão Nhân', ['Thiên Cơ Tháp', 'Kỳ Môn Trận Phường', 'Bát Quái Tàng Thư']],
  [44, 'myriad_pill_valley', 'Vạn Đan Cốc Thành', 'Nam Hoang', -40, 960, 1130, 3, 'Linh Hỏa Đan Cốc', 'Ấm áp mùi dược', 'Đan thành tụ họp hàng trăm luyện đan sư thiên hạ', 'Thanh Tâm Đan', 'Hóa Anh Đan', 7, 'Vạn Đan Tông Sư', ['Thiên Đan Đỉnh Đài', 'Bách Dược Đại Thị', 'Đan Hỏa Cổ Lò']],

  // 6 Starter Villages (45..50) scattered across 6 regions — low danger, soft prices
  [45, 'green_ox_village', 'Thanh Ngưu Thôn', 'Trung Nguyên', 372, 292, 900, 1, 'Thảo Nguyên Thanh Ngưu', 'Ôn hòa bốn mùa', 'Thôn xóm yên bình cạnh đại lộ Thiên Kinh — Bạch Thủy', 'Gạo Linh Điền', 'Dược Thảo Bạch Thủy', 1, 'Lão Thôn Trưởng Thanh Ngưu', ['Đầu Thôn Cổ Thụ', 'Tiểu Dược Đường', 'Bến Đò Thanh Ngưu']],
  [46, 'bamboo_stream_village', 'Trúc Khê Thôn', 'Thục Vực', 80, 445, 890, 1, 'Rừng Trúc Thanh Khê', 'Mát dịu sương mai', 'Làng nhỏ dưới chân Thục Sơn bên suối trúc xanh rì', 'Thanh Trúc Linh Mộc', 'Trúc Lộ Linh Trà', 4, 'Trúc Ông Ẩn Sĩ', ['Rừng Trúc Thanh U', 'Quán Trà Ven Suối', 'Xưởng Rèn Thôn']],
  [47, 'fish_dragon_village', 'Ngư Long Thôn', 'Đông Hải', 685, 225, 910, 1, 'Làng Chài Đông Hải', 'Gió biển dịu nhẹ', 'Bến cá cổ nối Thanh Hải và thương cảng Kim Lăng', 'Hải Bối Linh Châu', 'Hải Tinh Diêm', 5, 'Ngư Lão Long Vương', ['Bến Thuyền Ngư Long', 'Chợ Cá Sáng', 'Miếu Long Vương']],
  [48, 'white_poplar_village', 'Bạch Dương Thôn', 'Bắc Cương', 510, 96, 900, 1, 'Bình Nguyên Bạch Dương', 'Se lạnh khô ráo', 'Làng biên thùy nhỏ chuyên đúc rèn nông khí và khai quặng', 'Huyền Thiết Nguyên Quặng', 'Gạo Linh Điền', 3, 'Thiết Tượng Bạch Dương', ['Lò Rèn Đầu Thôn', 'Bãi Chăn Bạch Dương', 'Dịch Trạm Bắc Lộ']],
  [49, 'green_oasis_village', 'Lục Ốc Thôn', 'Tây Vực', 210, 178, 920, 1, 'Ốc Đảo Lục Ốc', 'Khô mát về đêm', 'Ốc đảo nhỏ bên lối mòn từ Tây Đô ra Ngọc Sa', 'Sa Mạc Cam Thảo', 'Tụ Linh Ngọc', 7, 'Sa Châu Y Lão', ['Giếng Ngọc Lục Ốc', 'Lều Thương Lạc Đà', 'Dược Quán Sa Châu']],
  [50, 'hundred_herb_village', 'Bách Thảo Thôn', 'Nam Hoang', 110, 660, 880, 1, 'Rừng Dược Nam Hoang', 'Ẩm mát hương cỏ', 'Thôn thuốc thanh bình giáp Nam Việt và Nam Chiếu', 'Ngọc Lộ Linh Hoa', 'Dược Thảo Bạch Thủy', 8, 'Bách Thảo Bà Bà', ['Vườn Thuốc Ven Rừng', 'Sân Phơi Dược Thảo', 'Cổ Mộc Miếu']],

  // 10 Expanded Outer-Realm & Valley Settlements (51..60)
  [51, 'snow_mountain_valley', 'Tuyết Sơn Linh Cốc', 'Côn Lôn', -240, -330, 1170, 3, 'Cốc Tuyết Băng Liên', 'Tuyết rơi bốn mùa', 'Thung lũng băng tinh nằm giữa Thiên Sơn và Yên Nhiên', 'Thiên Sơn Tuyết Liên', 'Huyền Băng Tinh', 7, 'Tuyết Cốc Tôn Giả', ['Băng Liên Trì', 'Tuyết Sơn Dược Đường', 'Hàn Vân Dịch']],
  [52, 'ruined_sand_town', 'Lâu Lan Cổ Trấn', 'Tây Vực', -360, 120, 1150, 4, 'Cổ Trấn Sa Châu', 'Cát đỏ nắng gắt', 'Phế tích hoàng thành giữa biển cát nối Đôn Hoàng và Bồ Đề', 'Sa Mạc Cam Thảo', 'Hổ Phách Tinh', 6, 'Lâu Lan Trấn Chủ', ['Cổ Thành Sa Hải', 'Nguyệt Quang Thị', 'Hầm Ngọc Lâu Lan']],
  [53, 'black_dragon_camp', 'Hắc Long Sơn Trại', 'Bắc Cương', 800, -340, 1160, 4, 'Sơn Trại Hắc Băng', 'Gió bấc rít mạnh', 'Đại trại khắc vào vách đá đen hướng Lôi Trạch', 'Huyền Thiết Nguyên Quặng', 'Huyền Băng Tinh', 3, 'Hắc Long Ma Tướng', ['Hắc Long Điện', 'Thiết Khoáng Sơn', 'Băng Nhai Đạo']],
  [54, 'fox_hill_town', 'Thanh Khâu Linh Trấn', 'Bắc Cương', 860, -20, 1040, 2, 'Rừng Hồ Linh Vụ', 'Mát dịu sương trắng', 'Cổ trấn giao thương ven rừng thần mộc Thanh Khâu', 'Nhân Sâm Nghìn Năm', 'Trúc Lộ Linh Trà', 2, 'Thanh Khâu Linh Chủ', ['Hồ Vụ Trà Lâu', 'Dược Phường Thanh Khâu', 'Đông Bắc Cổ Độ']],
  [55, 'white_sword_valley', 'Thái Bạch Kiếm Cốc', 'Thục Vực', -540, 500, 1110, 3, 'Hiệp Cốc Kiếm Phong', 'Mây mù thanh lãnh', 'Thung lũng kiếm đạo phía tây Thục Sơn nối Bồ Đề', 'Kiếm Phôi Thục Sơn', 'Thanh Trúc Linh Mộc', 4, 'Thái Bạch Kiếm Lão', ['Tẩy Kiếm Trì', 'Kiếm Trủng Cốc', 'Vân Thạch Quán']],
  [56, 'myriad_beast_forest', 'Vạn Thú Linh Lâm', 'Nam Hoang', -360, 920, 1140, 4, 'Rừng Cổ Vạn Thú', 'Ẩm ướt chướng sương', 'Đại lâm nguyên sơ nơi ngự thú sư và yêu tộc giao dịch', 'Ngọc Lộ Linh Hoa', 'Trầm Hương', 8, 'Vạn Thú Tôn Chủ', ['Thú Minh Đài', 'Linh Mộc Tập', 'Thanh Loan Cổ Đạo']],
  [57, 'nether_ferry', 'U Minh Huyền Độ', 'Cửu U', 520, 1120, 1190, 5, 'Bến Sông Minh Hà', 'Sương tím lạnh lẽo', 'Bến đò cổ ranh giới âm dương phía đông Hắc Thủy', 'Đạo Kinh Tàn Quyển', 'Dạ Minh Châu', 8, 'U Minh Độ Sứ', ['Minh Hà Độ Khẩu', 'Quỷ Đăng Phường', 'Cổ Bia U Minh']],
  [58, 'phoenix_fire_ridge', 'Phượng Hoàng Hỏa Lĩnh', 'Nam Hoang', 920, 960, 1170, 4, 'Sơn Lĩnh Xích Viêm', 'Nóng ấm quanh năm', 'Dãy núi đá đỏ tỏa nhiệt linh mạch hướng biển Nam', 'Hỏa Linh Ngọc', 'Ngọc Lộ Linh Hoa', 5, 'Hỏa Lĩnh Chân Nhân', ['Xích Vũ Đàn', 'Luyện Hỏa Phường', 'Nam Hải Quan Vọng']],
  [59, 'square_peak_city', 'Phương Trượng Tiên Đảo', 'Bồng Lai', 1440, -240, 1210, 4, 'Tiên Đảo Tam Sơn', 'Sương mây ngũ sắc', 'Một trong tam đại tiên đảo Đông Hải, hội tụ đan trận cổ truyền', 'Trúc Cơ Đan', 'Hải Bối Linh Châu', 7, 'Phương Trượng Tiên Ông', ['Tam Sơn Đan Đài', 'Tiên Cảng Bạch Vân', 'Bích Ba Tàng Kinh']],
  [60, 'azure_sea_city', 'Bích Lạc Hải Thành', 'Viễn Đông', 1680, 360, 1240, 4, 'Hải Thành Bích Lạc', 'Gió biển dào dạt', 'Tòa thành ngọc nổi trên rặng hải vực Viễn Đông', 'Long Châu Mảnh', 'Hải Bối Linh Châu', 5, 'Bích Lạc Long Nữ', ['Bích Lạc Hải Điện', 'Trân Châu Phường', 'Đông Cực Vọng Đài']]
];

export const STARTER_VILLAGE_IDS = [45, 46, 47, 48, 49, 50];
const STARTER_VILLAGE_SET = new Set(STARTER_VILLAGE_IDS);
const CAPITAL_IDS = new Set([1, 13, 15, 21, 30, 32, 36, 44, 59]);

const VILLAGE_RESOURCE_NODES = {
  45: [1, 5],
  46: [29, 2],
  47: [30, 4],
  48: [31, 13],
  49: [32, 13],
  50: [33, 5]
};

function inferCityResourceNodes(id, regionVi) {
  if (VILLAGE_RESOURCE_NODES[id]) return VILLAGE_RESOURCE_NODES[id];
  const r = String(regionVi || '');
  if (r.includes('Đông Hải') || r.includes('Viễn Đông') || r.includes('Giang Đông')) return [30, 4];
  if (r.includes('Nam Hoang') || r.includes('Nam Dương')) return [33, 5];
  if (r.includes('Thục Vực') || r.includes('Ích Châu')) return [29, 16];
  if (r.includes('Bắc Cương') || r.includes('Tịnh Châu') || r.includes('U Châu')) return [31, 15];
  if (r.includes('Tây Vực') || r.includes('Lương Châu') || r.includes('Tu La')) return [32, 14];
  if (r.includes('Lôi Vực')) return [13, 14];
  if (r.includes('Cửu U')) return [18, 9];
  return [1, 5];
}

export const GATE_RANKS = {
  E: { rank: 'E', titleVi: 'Phàm Môn · Cấp E', minRealmTier: 0, danger: 1, durationDays: 14, baseCash: 100, baseExp: 28, coreItemId: 34, colorKey: 'jade' },
  D: { rank: 'D', titleVi: 'Hoàng Môn · Cấp D', minRealmTier: 1, danger: 2, durationDays: 14, baseCash: 170, baseExp: 48, coreItemId: 34, colorKey: 'jade' },
  C: { rank: 'C', titleVi: 'Huyền Môn · Cấp C', minRealmTier: 2, danger: 3, durationDays: 12, baseCash: 290, baseExp: 78, coreItemId: 35, colorKey: 'azure' },
  B: { rank: 'B', titleVi: 'Địa Môn · Cấp B', minRealmTier: 3, danger: 4, durationDays: 12, baseCash: 430, baseExp: 118, coreItemId: 35, colorKey: 'violet' },
  A: { rank: 'A', titleVi: 'Thiên Môn · Cấp A', minRealmTier: 4, danger: 5, durationDays: 10, baseCash: 680, baseExp: 175, coreItemId: 36, colorKey: 'gold' },
  S: { rank: 'S', titleVi: 'Thái Cổ Ma Môn · Cấp S', minRealmTier: 5, danger: 6, durationDays: 10, baseCash: 1100, baseExp: 260, coreItemId: 36, colorKey: 'crimson' }
};

const HOME_CITIES = CITY_SEEDS.map(([
  id, code, nameVi, regionVi, x, y, priceFactorPermille, dangerLevel,
  biomeVi, climateVi, topographyVi, primarySpecialtyVi, secondarySpecialtyVi,
  factionId, governorNameVi, sublocations
]) => ({
  id, code, nameVi, regionVi, x, y, priceFactorPermille, dangerLevel,
  biomeVi, climateVi, topographyVi, primarySpecialtyVi, secondarySpecialtyVi,
  factionId, governorNameVi, sublocations,
  tier: STARTER_VILLAGE_SET.has(id) ? 'village' : CAPITAL_IDS.has(id) ? 'capital' : 'citadel',
  isStarterVillage: STARTER_VILLAGE_SET.has(id),
  resourceNodes: inferCityResourceNodes(id, regionVi),
  continent: HOME_CONTINENT
}));

export const CITIES = [...HOME_CITIES, ...REGION_CITIES].map((city) => ({
  ...city,
  art: artOfCity(city),
  wonderVi: wonderOfCity(city.id)?.nameVi ?? ''
}));

const CITIES_BY_CONTINENT = new Map();
for (const city of CITIES) {
  if (!CITIES_BY_CONTINENT.has(city.continent)) CITIES_BY_CONTINENT.set(city.continent, []);
  CITIES_BY_CONTINENT.get(city.continent).push(city);
}

/**
 * Cities on the same continent as `cityId`. Random events pick from here so that gates, rumors and
 * calamities stay within reach of the player instead of scattering over the whole world.
 */
export function citiesNear(cityId) {
  return CITIES_BY_CONTINENT.get(continentOfCityId(cityId)) ?? HOME_CITIES;
}

export const SCENARIOS = [
  {
    code: '184',
    name: 'Linh Triều Sơ Khởi',
    description: 'Phù quang vàng rực xé màn trời, Thái Huyền Đạo Tông mở trận giữa Ký Châu; long mạch Cửu Châu & Bát Hoang bắt đầu hồi sinh.',
    startDate: { year: 184, month: 5, day: 2 },
    year: 184,
    suggestedCityId: 5,
    suggestedCityCode: CITIES[4].code,
    suggestedCityName: CITIES[4].nameVi,
    factions: FACTIONS.slice(0, 4).map((f) => ({ id: f.id, name: f.nameVi, color: f.color }))
  },
  {
    code: '190',
    name: 'Thiên Kinh Kiếp Hỏa',
    description: 'Tây Hoang Huyết Sát Môn áp sát Thiên Kinh, bát đại tông môn khắp muôn thành tranh đoạt cổ bảo và long mạch đế đô.',
    startDate: { year: 190, month: 2, day: 10 },
    year: 190,
    suggestedCityId: 1,
    suggestedCityCode: CITIES[0].code,
    suggestedCityName: CITIES[0].nameVi,
    factions: [FACTIONS[0], FACTIONS[2], FACTIONS[5], FACTIONS[6]].map((f) => ({ id: f.id, name: f.nameVi, color: f.color }))
  },
  {
    code: '208',
    name: 'Xích Viêm Long Đấu',
    description: 'Long hỏa đỏ rực mặt sông Trường Giang; Kiếm Tông, Long Cung và Bắc Huyền quyết chiến định đoạt tam phân tiên hạ.',
    startDate: { year: 208, month: 10, day: 15 },
    year: 208,
    suggestedCityId: 11,
    suggestedCityCode: CITIES[10].code,
    suggestedCityName: CITIES[10].nameVi,
    factions: [FACTIONS[2], FACTIONS[3], FACTIONS[4], FACTIONS[7]].map((f) => ({ id: f.id, name: f.nameVi, color: f.color }))
  },
  {
    code: '220',
    name: 'Bát Hoang Tiên Môn Khai',
    description: 'Hai mươi bốn đại huyền cảnh đồng loạt giải phong, linh khí triều tịch dâng cao — thời đại thương nhân tu tiên đã điểm.',
    startDate: { year: 220, month: 1, day: 1 },
    year: 220,
    suggestedCityId: 1,
    suggestedCityCode: CITIES[0].code,
    suggestedCityName: CITIES[0].nameVi,
    factions: [FACTIONS[2], FACTIONS[3], FACTIONS[4], FACTIONS[6]].map((f) => ({ id: f.id, name: f.nameVi, color: f.color }))
  }
];

const SEA_PORTS = new Set([28, 29, 30, 31, 35, 41, 59, 60]);

const ROUTE_SEEDS = [
  // Central 20 heartland routes
  [1, 2, 3, 1], [1, 3, 3, 2], [1, 7, 2, 1], [1, 16, 2, 2], [1, 18, 2, 2],
  [2, 14, 3, 3], [2, 18, 3, 2], [2, 19, 4, 3],
  [3, 4, 3, 2], [3, 5, 2, 3], [3, 6, 2, 2], [3, 18, 2, 2],
  [4, 8, 2, 3], [5, 6, 2, 2], [6, 9, 3, 2],
  [7, 9, 3, 2], [7, 16, 2, 2], [7, 17, 2, 2],
  [9, 17, 2, 2], [10, 11, 2, 2], [10, 12, 2, 2], [10, 16, 2, 2], [10, 20, 7, 3],
  [11, 12, 2, 2], [11, 13, 3, 2],
  [12, 15, 4, 2], [12, 20, 6, 3],
  [13, 17, 2, 1], [14, 15, 3, 3], [14, 19, 4, 3], [16, 17, 3, 2],

  // Outer frontier land & sea routes (21..36)
  [19, 22, 4, 3], [22, 21, 3, 3], [21, 23, 4, 4], [21, 24, 5, 3], [24, 36, 6, 4],
  [23, 25, 8, 4], [4, 25, 5, 3], [8, 25, 4, 3], [8, 26, 4, 4], [25, 26, 4, 4],
  [8, 27, 4, 3], [26, 27, 4, 3], [27, 28, 6, 4],
  [6, 29, 5, 3], [9, 29, 4, 2], [13, 29, 3, 2],
  [28, 29, 5, 3], [28, 30, 5, 3], [29, 30, 4, 3], [29, 31, 6, 3], [30, 31, 5, 4],
  [15, 36, 4, 2], [36, 32, 5, 3], [15, 32, 6, 3],
  [20, 32, 4, 3], [20, 33, 4, 3], [32, 33, 4, 4],
  [20, 34, 4, 3], [33, 34, 4, 3], [11, 34, 6, 3], [13, 34, 7, 3],
  [34, 35, 3, 3], [31, 35, 6, 4],

  // New frontier routes (37..44)
  [25, 37, 4, 4], [26, 37, 4, 4], [23, 37, 7, 5],
  [27, 38, 4, 4], [26, 38, 5, 4], [28, 38, 5, 4],
  [21, 39, 4, 5], [23, 39, 5, 5], [24, 39, 4, 4],
  [36, 40, 4, 3], [24, 40, 5, 4], [32, 40, 5, 3],
  [30, 41, 4, 4], [31, 41, 4, 4], [28, 41, 6, 4],
  [33, 42, 4, 5], [34, 42, 5, 4], [44, 42, 4, 4],
  [1, 43, 2, 1], [2, 43, 2, 2], [18, 43, 2, 2],
  [20, 44, 3, 3], [32, 44, 3, 3], [33, 44, 3, 3],

  // Safe short routes connecting the 6 Starter Villages (45..50)
  [45, 1, 1, 1], [45, 16, 1, 1],
  [46, 15, 1, 1], [46, 36, 2, 1],
  [47, 6, 1, 1], [47, 13, 2, 1],
  [48, 4, 1, 1], [48, 3, 1, 1],
  [49, 2, 2, 1], [49, 19, 2, 1],
  [50, 20, 2, 1], [50, 32, 2, 1],

  // Routes connecting 10 expanded outer-realm & valley settlements (51..60)
  [51, 23, 4, 3], [51, 25, 4, 3], [51, 22, 4, 3],
  [52, 21, 3, 3], [52, 22, 3, 3], [52, 24, 3, 3],
  [53, 26, 3, 4], [53, 27, 4, 3], [53, 38, 4, 4],
  [54, 27, 3, 2], [54, 8, 3, 2], [54, 6, 4, 2],
  [55, 24, 4, 3], [55, 36, 3, 3], [55, 40, 4, 3],
  [56, 32, 3, 3], [56, 40, 3, 3], [56, 44, 4, 3],
  [57, 42, 3, 4], [57, 34, 4, 4], [57, 35, 4, 4],
  [58, 34, 4, 3], [58, 35, 3, 3], [58, 31, 4, 4],
  [59, 28, 3, 3], [59, 38, 4, 4], [59, 30, 5, 4],
  [60, 28, 4, 4], [60, 30, 3, 3], [60, 41, 3, 4]
];

export const ROUTES = [...ROUTE_SEEDS, ...REGION_ROUTE_SEEDS].map(([fromId, toId, days, danger, kind]) => ({
  fromId,
  toId,
  days,
  danger,
  kind: kind ?? (SEA_PORTS.has(fromId) || SEA_PORTS.has(toId) ? 'sea' : 'land')
}));

const ROUTE_GRAPH = createGraph(
  ROUTES.map((r) => ({ from: r.fromId, to: r.toId, weight: r.days, data: r })),
  { directed: false }
);

const CITY_BY_ID = new Map(CITIES.map((c) => [c.id, c]));
const FACTION_BY_ID = new Map(FACTIONS.map((f) => [f.id, f]));
const ROUTE_BY_KEY = new Map();
const CITY_NEIGHBORS = new Map();
for (const r of ROUTES) {
  const key = r.fromId < r.toId ? `${r.fromId}-${r.toId}` : `${r.toId}-${r.fromId}`;
  if (!ROUTE_BY_KEY.has(key)) ROUTE_BY_KEY.set(key, r);
  let fromList = CITY_NEIGHBORS.get(r.fromId);
  if (!fromList) {
    fromList = [];
    CITY_NEIGHBORS.set(r.fromId, fromList);
  }
  if (!fromList.includes(r.toId)) fromList.push(r.toId);
  let toList = CITY_NEIGHBORS.get(r.toId);
  if (!toList) {
    toList = [];
    CITY_NEIGHBORS.set(r.toId, toList);
  }
  if (!toList.includes(r.fromId)) toList.push(r.fromId);
}
const SHORTEST_PATH_CACHE = new Map();

export function findRoute(fromId, toId) {
  const a = Number(fromId);
  const b = Number(toId);
  return ROUTE_BY_KEY.get(a < b ? `${a}-${b}` : `${b}-${a}`) ?? null;
}

export function getConnectedCityIds(cityId) {
  return CITY_NEIGHBORS.get(Number(cityId)) ?? [];
}

export function findShortestPath(fromId, toId) {
  const a = Number(fromId);
  const b = Number(toId);
  const key = `${a}:${b}`;
  let cached = SHORTEST_PATH_CACHE.get(key);
  if (!cached) {
    const result = shortestPath(ROUTE_GRAPH, a, b);
    if (!result.found) {
      cached = { pathNodeIds: [], baseDays: 0, danger: 0 };
    } else if (result.edges.length === 0) {
      cached = { pathNodeIds: result.path, baseDays: 0, danger: 0 };
    } else {
      let danger = 0;
      for (const edge of result.edges) {
        const edgeDanger = edge.data?.danger ?? 1;
        if (edgeDanger > danger) danger = edgeDanger;
      }
      cached = { pathNodeIds: result.path, baseDays: result.cost, danger };
    }
    SHORTEST_PATH_CACHE.set(key, cached);
  }
  return { pathNodeIds: [...cached.pathNodeIds], baseDays: cached.baseDays, danger: cached.danger };
}

export function findCity(cityId) {
  return CITY_BY_ID.get(Number(cityId)) ?? null;
}

export function findFaction(factionId) {
  return FACTION_BY_ID.get(Number(factionId)) ?? null;
}

// 24 Mystic Realms of the home continent, authored on its own 2800x1880 canvas (moved by HOME_SHIFT below).
const HOME_REALMS = [
  { id: 1, code: 'jade_pool_peak', nameVi: 'Côn Lôn Dao Trì', nameHan: '崑崙', kind: 'immortal_peak', element: 'gold', regionVi: 'Tây Hoang Tiên Vực', loreVi: 'Thánh sơn muôn đời tuyết phủ nơi cực Tây, tương truyền Dao Trì ẩn sau tầng mây ngũ sắc, linh khí ngưng tụ thành ngọc dịch.', specialtyVi: 'Dao Trì Ngọc Lộ & Bàn Đào Linh Hạt', minRealmTier: 0, dangerLevel: 2, anchorCitadelId: 19, x: 480, y: 680 },
  { id: 2, code: 'immortal_mist_isle', nameVi: 'Bồng Lai Tiên Đảo', nameHan: '蓬萊', kind: 'immortal_isle', element: 'jade', regionVi: 'Đông Hải Tam Đảo', loreVi: 'Đảo tiên thoắt ẩn thoắt hiện giữa biển khói Đông Hải, mây lành bao phủ lầu các quỳnh dao của bậc phương sĩ thượng cổ.', specialtyVi: 'Bích Hải Đan Thảo & Đan Dược Trường Xuân', minRealmTier: 1, dangerLevel: 2, anchorCitadelId: 6, x: 2220, y: 660 },
  { id: 3, code: 'northern_sea_abyss', nameVi: 'Bắc Minh Huyền Uyên', nameHan: '北冥', kind: 'abyss', element: 'azure', regionVi: 'Cực Bắc Hàn Uyên', loreVi: 'Biển sâu băng giá cực Bắc nơi Bắc Đẩu soi bóng, ẩn chứa hàn khí thượng cổ và tàn hồn linh thú Côn Bằng.', specialtyVi: 'Huyền Băng Tinh Phách & Bắc Đẩu Phù', minRealmTier: 2, dangerLevel: 4, anchorCitadelId: 8, x: 1380, y: 240 },
  { id: 4, code: 'myriad_beast_spirit_valley', nameVi: 'Vạn Yêu Linh Cốc', nameHan: '萬妖', kind: 'beast_domain', element: 'jade', regionVi: 'Nam Hoang Cổ Lâm', loreVi: 'Rừng sâu chướng khí vùng Nam Hoang, nơi linh mộc nghìn năm sinh trưởng và vạn yêu thủ hộ dị thảo hồi sinh.', specialtyVi: 'Trầm Hương Linh Mộc & Yêu Đan Sơ Cấp', minRealmTier: 1, dangerLevel: 3, anchorCitadelId: 20, x: 980, y: 1480 },
  { id: 5, code: 'vermilion_volcano', nameVi: 'Chu Tước Viêm Sơn', nameHan: '朱雀', kind: 'ancient_ruin', element: 'crimson', regionVi: 'Nam Hải Hỏa Mạch', loreVi: 'Ngọn hỏa sơn cổ trấn giữ nam phương hỏa mạch, dung nham đỏ rực mang hơi thở phượng hoàng tái sinh.', specialtyVi: 'Hỏa Linh Ngọc & Xích Viêm Tinh Thiết', minRealmTier: 2, dangerLevel: 4, anchorCitadelId: 11, x: 1880, y: 1510 },
  { id: 6, code: 'eastern_peak_altar', nameVi: 'Thái Sơn Phong Thiền Đàn', nameHan: '泰山', kind: 'ley_nexus', element: 'gold', regionVi: 'Đông Nhạc Long Mạch', loreVi: 'Tế đàn cổ trên đỉnh Đông Nhạc, nơi đế vương tế thiên địa và tụ hội long mạch Trung Nguyên.', specialtyVi: 'Long Mạch Kim Phù & Thiên Thư Tàn Phiến', minRealmTier: 0, dangerLevel: 1, anchorCitadelId: 9, x: 1680, y: 780 },
  { id: 7, code: 'southern_ridge_grotto', nameVi: 'Chung Nam Động Thiên', nameHan: '終南', kind: 'grotto', element: 'violet', regionVi: 'Quan Trung Phúc Địa', loreVi: 'Động thiên thanh u ẩn giữa rặng Chung Nam gần Tây Đô, nơi đạo sĩ tu luyện và truyền bí pháp tĩnh tọa.', specialtyVi: 'Tử Khí Đạo Kinh & Thanh Tâm Trà', minRealmTier: 0, dangerLevel: 1, anchorCitadelId: 2, x: 1220, y: 880 },
  { id: 8, code: 'eastern_sea_dragon_palace', nameVi: 'Đông Hải Long Cung', nameHan: '龍宮', kind: 'dragon_palace', element: 'azure', regionVi: 'Đông Hải Hải Nhãn', loreVi: 'Cung điện san hô dưới đáy hải nhãn Đông Hải, chỉ hiện lộ lối vào khi tu vi đủ thâm hậu chống chọi thủy triều.', specialtyVi: 'Long Châu Dạ Minh & Thủy Linh Giáp', minRealmTier: 3, dangerLevel: 5, anchorCitadelId: 13, x: 2300, y: 1080 },
  { id: 9, code: 'jade_sword_pavilion', nameVi: 'Thục Sơn Kiếm Các', nameHan: '蜀山', kind: 'sword_sect', element: 'gold', regionVi: 'Tây Nam Kiếm Vực', loreVi: 'Quần sơn hiểm trở vươn thẳng lên mây phía tây Thục Vực, nghìn thanh cổ kiếm cắm trên vách đá ngân vang.', specialtyVi: 'Kiếm Ý Tàn Phổ & Huyền Thiết Kiếm Phôi', minRealmTier: 1, dangerLevel: 3, anchorCitadelId: 15, x: 580, y: 1180 },
  { id: 10, code: 'starfall_desert', nameVi: 'Tinh Vẫn Cổ Sa Mạc', nameHan: '星隕', kind: 'star_ruin', element: 'violet', regionVi: 'Tây Bắc Tinh Mạc', loreVi: 'Sa mạc hoang vu đầy hố thiên thạch phát sáng về đêm, lưu giữ tàn tích trận pháp tinh tú từ thuở hồng hoang.', specialtyVi: 'Tinh Vẫn Thiết & Cổ Trận Ngọc Giản', minRealmTier: 2, dangerLevel: 4, anchorCitadelId: 19, x: 640, y: 340 },
  { id: 11, code: 'broken_sky_pillar', nameVi: 'Bất Chu Sơn Đoạn Trụ', nameHan: '不周', kind: 'ancient_ruin', element: 'gold', regionVi: 'Cực Tây Bắc Thần Sơn', loreVi: 'Trụ trời gãy từ thuở thượng cổ, uy áp nặng như núi khiến phàm nhân khó lòng đứng vững quá mười hơi thở.', specialtyVi: 'Bàn Cổ Tinh Huyết & Đoạn Trụ Thạch', minRealmTier: 3, dangerLevel: 4, anchorCitadelId: 23, x: 500, y: 240 },
  { id: 12, code: 'square_peak_isle', nameVi: 'Phương Trượng Tiên Sơn', nameHan: '方丈', kind: 'immortal_isle', element: 'jade', regionVi: 'Đông Hải Tam Đảo', loreVi: 'Đỉnh núi xanh ngọc nổi giữa làn sương phương Đông, chuyên tụ họp luyện đan tông sư và thương nhân tiên giới.', specialtyVi: 'Phương Trượng Tiên Quả & Hồi Nguyên Lộ', minRealmTier: 2, dangerLevel: 3, anchorCitadelId: 28, x: 2400, y: 340 },
  { id: 13, code: 'returning_ruin_maelstrom', nameVi: 'Quy Khư Hải Nhãn', nameHan: '歸墟', kind: 'abyss', element: 'azure', regionVi: 'Đông Nam Hải Uyên', loreVi: 'Xoáy nước không đáy hút vạn dòng sông thiên hạ, tương truyền đáy Quy Khư thông thẳng sang thế ngoại bí cảnh.', specialtyVi: 'Quy Khư Thủy Tinh & Hải Nhãn Ấn', minRealmTier: 4, dangerLevel: 5, anchorCitadelId: 31, x: 2380, y: 1360 },
  { id: 14, code: 'nether_spring_valley', nameVi: 'U Minh Hoàng Tuyền Cốc', nameHan: '幽冥', kind: 'abyss', element: 'violet', regionVi: 'Cực Nam U Vực', loreVi: 'Thung lũng sương tím lạnh lẽo giáp Thập Vạn Đại Sơn, nơi lưu giữ âm hồn linh hỏa và tàn thư minh giới.', specialtyVi: 'U Minh Hồn Đăng & Hoàng Tuyền Thảo', minRealmTier: 3, dangerLevel: 4, anchorCitadelId: 33, x: 1340, y: 1590 },
  { id: 15, code: 'white_tiger_desert', nameVi: 'Bạch Hổ Sát Mạc', nameHan: '白虎', kind: 'ancient_ruin', element: 'gold', regionVi: 'Tây Hoang Kim Mạc', loreVi: 'Sa mạc cát trắng vương đầy sát khí kim hành của thần thú Bạch Hổ, hợp để tôi luyện kiếm khí và thể phách.', specialtyVi: 'Bạch Hổ Canh Kim & Sát Khí Chiến Ấn', minRealmTier: 2, dangerLevel: 3, anchorCitadelId: 24, x: 310, y: 960 },
  { id: 16, code: 'fox_hill_realm', nameVi: 'Thanh Khâu Hồ Quốc', nameHan: '青丘', kind: 'beast_domain', element: 'violet', regionVi: 'Đông Bắc Linh Lâm', loreVi: 'Cảnh giới hoa đào mộng ảo ẩn sau rừng tuyết tùng Liêu Đông, nơi cửu vĩ hồ tộc giao hảo cùng kẻ hữu duyên.', specialtyVi: 'Cửu Vĩ Huyễn Hương & Bùa Quyến Luyến', minRealmTier: 1, dangerLevel: 2, anchorCitadelId: 27, x: 2000, y: 540 },
  { id: 17, code: 'purple_star_terrace', nameVi: 'Tử Vi Tinh Đài', nameHan: '紫微', kind: 'star_ruin', element: 'gold', regionVi: 'Cực Bắc Tinh Đỉnh', loreVi: 'Đài quan tinh cao vút giữa bầu trời cực Bắc, mỗi khi sao Tử Vi sáng rực lại ban xuống cơ duyên đế vương.', specialtyVi: 'Tử Vi Tinh Phách & Đế Vương Mệnh Phù', minRealmTier: 4, dangerLevel: 5, anchorCitadelId: 26, x: 1680, y: 210 },
  { id: 18, code: 'divine_farmer_garden', nameVi: 'Thần Nông Bách Thảo Viên', nameHan: '神農', kind: 'grotto', element: 'jade', regionVi: 'Tây Nam Dược Cốc', loreVi: 'Vườn thuốc cổ lưu truyền từ thời Thần Nông nếm trăm cỏ, sinh trưởng nhiều linh dược chữa bách bệnh.', specialtyVi: 'Thần Nông Linh Thảo & Bách Thảo Đan Phương', minRealmTier: 1, dangerLevel: 2, anchorCitadelId: 32, x: 780, y: 1460 },

  // 6 New Mystic Realms (19..24)
  { id: 19, code: 'thunder_pool', nameVi: 'Cửu Tiêu Lôi Trì', nameHan: '雷池', kind: 'ancient_ruin', element: 'gold', regionVi: 'Lôi Vực', loreVi: 'Hồ sét chín tầng trời không bao giờ dứt, nơi tu sĩ mượn lôi đình tôi luyện thân thể và chuẩn bị độ kiếp.', specialtyVi: 'Lôi Kiếp Tinh Phách & Tị Lôi Phù', minRealmTier: 2, dangerLevel: 4, anchorCitadelId: 38, x: 2340, y: 150 },
  { id: 20, code: 'asura_battlefield', nameVi: 'Tu La Cổ Chiến Trường', nameHan: '修羅', kind: 'ancient_ruin', element: 'crimson', regionVi: 'Tu La Mạc', loreVi: 'Bãi chiến trường cổ của ma thần thượng cổ, sát khí hóa thành kiếm ảnh rèn luyện tâm cảnh sắt đá.', specialtyVi: 'Tu La Huyết Tinh & Chiến Thần Ấn', minRealmTier: 3, dangerLevel: 5, anchorCitadelId: 39, x: 130, y: 480 },
  { id: 21, code: 'azure_luan_peak', nameVi: 'Thanh Loan Phượng Lĩnh', nameHan: '青鸞', kind: 'immortal_peak', element: 'jade', regionVi: 'Thục Vực', loreVi: 'Đỉnh non xanh nơi chim thần thanh loan nghỉ cánh, linh vũ rơi xuống giúp thanh lọc đan độc.', specialtyVi: 'Thanh Loan Linh Vũ & Thanh Tâm Lộ', minRealmTier: 2, dangerLevel: 3, anchorCitadelId: 40, x: 190, y: 1490 },
  { id: 22, code: 'azure_sea_gate', nameVi: 'Bích Lạc Hải Môn', nameHan: '碧落', kind: 'dragon_palace', element: 'azure', regionVi: 'Viễn Đông', loreVi: 'Cổng đá xanh sừng sững giữa đại dương xa nhất phía Đông, tương truyền nối thẳng lên thượng giới.', specialtyVi: 'Bích Lạc Châu & Thủy Tinh Hải Môn', minRealmTier: 3, dangerLevel: 4, anchorCitadelId: 41, x: 2640, y: 940 },
  { id: 23, code: 'nine_nether_river', nameVi: 'Cửu U Minh Hà', nameHan: '九幽', kind: 'abyss', element: 'violet', regionVi: 'Cửu U', loreVi: 'Dòng sông tím u tịch chảy quanh đáy vực sâu cực Nam, ẩn giấu kinh văn cổ về tâm ma và luân hồi.', specialtyVi: 'Minh Hà Thạch & Phá Ma Đạo Kinh', minRealmTier: 4, dangerLevel: 5, anchorCitadelId: 42, x: 1380, y: 1760 },
  { id: 24, code: 'heavenly_alchemy_peak', nameVi: 'Thiên Đan Cổ Đỉnh', nameHan: '天丹', kind: 'grotto', element: 'crimson', regionVi: 'Nam Hoang', loreVi: 'Lò đan khổng lồ hóa thành ngọn núi đỏ au, hương dược lan xa trăm dặm nuôi dưỡng linh căn.', specialtyVi: 'Địa Hỏa Tinh Chủng & Kết Kim Đan Phương', minRealmTier: 1, dangerLevel: 2, anchorCitadelId: 44, x: 780, y: 1620 }
];

const TIER_FIVE_REALMS = [
  { id: 52, code: 'eternal_night_throne', nameVi: 'Vĩnh Dạ Đế Uyên', nameHan: '永夜帝淵', kind: 'abyss', element: 'azure', regionVi: 'Vĩnh Dạ', loreVi: 'Đế uyên phủ băng dưới màn đêm bất tận, nơi di tích Hóa Thần ngưng kết trong hàn khí cổ xưa.', specialtyVi: 'Vĩnh Dạ Hàn Tủy & Đế Uyên Đạo Ấn', minRealmTier: 5, dangerLevel: 6, anchorCitadelId: 113, x: 2060, y: 3850 },
  { id: 53, code: 'feathered_sun_sanctum', nameVi: 'Vũ Xà Thiên Khư', nameHan: '羽蛇天墟', kind: 'ancient_ruin', element: 'crimson', regionVi: 'Hắc Hà', loreVi: 'Thiên khư của Vũ Xà nằm trên cổ lộ hỏa địa, ánh nắng hóa thành linh diễm nuôi dưỡng đạo quả Hóa Thần.', specialtyVi: 'Vũ Xà Thần Vũ & Thiên Khư Hỏa Tinh', minRealmTier: 5, dangerLevel: 6, anchorCitadelId: 107, x: 6860, y: 3150 }
];

export const MYSTIC_REALMS = [
  ...HOME_REALMS.map((realm) => ({ ...realm, x: realm.x + HOME_SHIFT.x, y: realm.y + HOME_SHIFT.y })),
  ...REGION_REALMS,
  ...TIER_FIVE_REALMS,
  ...EXPANDED_REGION_REALMS
];

const GATE_OFFSETS = [
  [-74, -52], [78, -46], [-66, 62], [72, 58], [0, -82], [90, 8], [-88, 12], [28, 84]
];

/** A gate's place follows from its anchor city and id, so gates in old saves move along with the map. */
export function gateWorldPosition(anchorCityId, gateId) {
  const anchor = findCity(anchorCityId) ?? CITIES[0];
  const [dx, dy] = GATE_OFFSETS[Math.max(0, Math.trunc(Number(gateId) || 0)) % GATE_OFFSETS.length];
  const within = (v, max) => Math.min(max - 100, Math.max(100, v));
  return {
    x: within(anchor.x + WORLD_CANVAS.offsetX + dx, WORLD_CANVAS.width),
    y: within(anchor.y + WORLD_CANVAS.offsetY + dy, WORLD_CANVAS.height)
  };
}

/** Realms anchored on the same continent as `cityId`. */
export function realmsNear(cityId) {
  const continent = continentOfCityId(cityId);
  return MYSTIC_REALMS.filter((realm) => continentOfCityId(realm.anchorCitadelId) === continent);
}

const REALM_BY_ID = new Map(MYSTIC_REALMS.map((r) => [String(r.id), r]));
const REALM_BY_CODE = new Map(MYSTIC_REALMS.map((r) => [r.code.toLowerCase(), r]));

export function findMysticRealm(codeOrId) {
  if (codeOrId === null || codeOrId === undefined) return null;
  const key = String(codeOrId).trim();
  return REALM_BY_ID.get(key) ?? REALM_BY_CODE.get(key.toLowerCase()) ?? null;
}

const cityPt = (id) => {
  const c = CITIES.find((x) => x.id === id);
  return { x: c.x + WORLD_CANVAS.offsetX, y: c.y + WORLD_CANVAS.offsetY };
};
const realmPt = (code) => {
  const r = MYSTIC_REALMS.find((x) => x.code === code);
  return { x: r.x, y: r.y };
};

export const LEY_LINES = [
  {
    code: 'lake_dragon_vein',
    nameVi: 'Đông Tây Long Mạch',
    element: 'gold',
    points: [realmPt('white_tiger_desert'), realmPt('jade_pool_peak'), cityPt(2), realmPt('southern_ridge_grotto'), cityPt(1), realmPt('eastern_peak_altar'), realmPt('immortal_mist_isle'), realmPt('square_peak_isle')]
  },
  {
    code: 'north_south_axis',
    nameVi: 'Bắc Minh Địa Trục',
    element: 'jade',
    points: [realmPt('northern_sea_abyss'), cityPt(3), cityPt(1), cityPt(10), realmPt('myriad_beast_spirit_valley'), realmPt('nether_spring_valley')]
  },
  {
    code: 'vermilion_sea_vein',
    nameVi: 'Chu Tước Hải Mạch',
    element: 'crimson',
    points: [cityPt(10), cityPt(11), realmPt('vermilion_volcano'), realmPt('returning_ruin_maelstrom'), realmPt('eastern_sea_dragon_palace'), realmPt('immortal_mist_isle')]
  },
  {
    code: 'western_star_sword',
    nameVi: 'Tinh Vẫn Kiếm Mạch',
    element: 'violet',
    points: [realmPt('broken_sky_pillar'), realmPt('starfall_desert'), realmPt('jade_pool_peak'), realmPt('jade_sword_pavilion'), cityPt(15), realmPt('divine_farmer_garden')]
  },
  {
    code: 'northern_crown_vein',
    nameVi: 'Tử Vi Bắc Đẩu Mạch',
    element: 'azure',
    points: [realmPt('broken_sky_pillar'), realmPt('northern_sea_abyss'), realmPt('purple_star_terrace'), realmPt('fox_hill_realm'), realmPt('square_peak_isle')]
  },
  {
    code: 'southern_jade_vein',
    nameVi: 'Nam Hoang Bách Thảo Mạch',
    element: 'jade',
    points: [realmPt('white_tiger_desert'), realmPt('jade_sword_pavilion'), realmPt('divine_farmer_garden'), realmPt('myriad_beast_spirit_valley'), realmPt('vermilion_volcano'), realmPt('returning_ruin_maelstrom')]
  },
  {
    code: 'thunder_phoenix_vein',
    nameVi: 'Lôi Phượng Trấn Cương Mạch',
    element: 'gold',
    points: [realmPt('asura_battlefield'), realmPt('broken_sky_pillar'), realmPt('purple_star_terrace'), realmPt('thunder_pool'), realmPt('square_peak_isle'), realmPt('azure_sea_gate')]
  },
  {
    code: 'abyssal_alchemy_vein',
    nameVi: 'Cửu U Hỏa Đan Mạch',
    element: 'crimson',
    points: [realmPt('azure_luan_peak'), realmPt('divine_farmer_garden'), realmPt('heavenly_alchemy_peak'), realmPt('nine_nether_river'), realmPt('nether_spring_valley'), realmPt('vermilion_volcano')]
  },
  ...REGION_LEY_LINES.map((line) => ({
    ...line,
    points: line.points.map((point) => (point.city ? cityPt(point.city) : realmPt(point.realm)))
  }))
];

export const CULTIVATION_TIERS = [
  { tier: 0, nameVi: 'Phàm Nhân', nameHan: '凡', minExp: 0, nextExp: 100, expMin: 0, expMax: 100, maxQi: 30, tribulationTarget: 0 },
  { tier: 1, nameVi: 'Luyện Khí', nameHan: '氣', minExp: 100, nextExp: 300, expMin: 100, expMax: 300, maxQi: 60, tribulationTarget: 48 },
  { tier: 2, nameVi: 'Trúc Cơ', nameHan: '基', minExp: 300, nextExp: 700, expMin: 300, expMax: 700, maxQi: 100, tribulationTarget: 64 },
  { tier: 3, nameVi: 'Kim Đan', nameHan: '丹', minExp: 700, nextExp: 1400, expMin: 700, expMax: 1400, maxQi: 150, tribulationTarget: 80 },
  { tier: 4, nameVi: 'Nguyên Anh', nameHan: '嬰', minExp: 1400, nextExp: 2500, expMin: 1400, expMax: 2500, maxQi: 220, tribulationTarget: 96 },
  { tier: 5, nameVi: 'Hóa Thần', nameHan: '神', minExp: 2500, nextExp: 2500, expMin: 2500, expMax: 2500, maxQi: 300, tribulationTarget: 114 }
];

export const CELESTIAL_PHENOMENA = [
  { code: 'nine_stars', nameVi: 'Cửu Tinh Liên Châu', element: 'violet', summaryVi: 'Chín ngôi sao thẳng hàng trên bầu trời đêm, linh khí trời đất cộng hưởng dịu dàng.', bonusSummaryVi: 'Tĩnh tọa +50% Tu Vi.' },
  { code: 'qi_tide', nameVi: 'Linh Khí Triều Tịch', element: 'jade', summaryVi: 'Linh khí dâng trào khắp các long mạch, di chuyển độn pháp nhẹ nhàng như gió.', bonusSummaryVi: 'Độn pháp giảm 50% chi phí · Thám hiểm +25% thưởng.' },
  { code: 'blood_moon', nameVi: 'Huyết Nguyệt Dị Tượng', element: 'crimson', summaryVi: 'Trăng đỏ treo cao, cổ mộ và bí cảnh mở lối với nhiều kỳ bảo ẩn họa.', bonusSummaryVi: 'Thám hiểm nhận x2 linh thạch kỳ ngộ.' },
  { code: 'azure_dragon', nameVi: 'Thanh Long Xuất Hải', element: 'azure', summaryVi: 'Ánh thanh long lướt qua Đông Hải, sóng biển dạt dào linh khí long tộc.', bonusSummaryVi: 'Đông Hải Long Cung / Bồng Lai: +40 Danh vọng.' },
  { code: 'heavenly_thunder', nameVi: 'Thiên Lôi Giáng Thế', element: 'gold', summaryVi: 'Sấm chớp thanh tẩy vùng Tây Hoang, tôi luyện ý chí kiếm khách và đạo tâm.', bonusSummaryVi: 'Tinh Vẫn / Thục Sơn: +25 EXP Võ Lực & Ý Chí.' },
  { code: 'purple_qi', nameVi: 'Tử Khí Đông Lai', element: 'violet', summaryVi: 'Mây tím kéo về từ phương Đông, bao phủ Động Thiên và Đông Nhạc Thái Sơn.', bonusSummaryVi: 'Chung Nam / Thái Sơn: Hồi trọn căng thẳng & +30 EXP Trí Lực.' }
];

export function getCelestialPhenomenon(dayIndex) {
  const safeDay = Math.max(0, Math.trunc(dayIndex));
  const index = Math.floor(safeDay / 10) % CELESTIAL_PHENOMENA.length;
  const daysRemaining = 10 - (safeDay % 10);
  return { ...CELESTIAL_PHENOMENA[index], daysRemaining };
}

export function getCityFactionForScenario(scenarioCode, cityId) {
  const city = findCity(cityId);
  if (!city) return FACTIONS[0];
  const sc = SCENARIOS.find((s) => s.code === String(scenarioCode));
  if (sc) {
    const match = sc.factions.find((f) => f.id === city.factionId);
    if (match) return findFaction(match.id) ?? FACTIONS[0];
  }
  return findFaction(city.factionId) ?? FACTIONS[0];
}
