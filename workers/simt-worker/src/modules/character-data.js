/** 100% Xuanhuan hero, dao path, spirit root, destiny, sect, and demon-arena catalogs. */

export const SUB_STAGE_NAMES = ['Sơ Kỳ', 'Trung Kỳ', 'Hậu Kỳ', 'Viên Mãn'];

export const SPIRIT_ROOT_TIERS = [
  { grade: 1, nameVi: 'Ngũ Hành Tạp Linh Căn', expMult: 1.0, descVi: 'Tạp chất nhiều, hấp thu linh khí chậm nhưng dễ dung nạp vạn pháp.' },
  { grade: 2, nameVi: 'Tam Linh Căn', expMult: 1.15, descVi: 'Ba mạch linh khí cộng sinh, tốc độ tu hành vượt trội phàm tu.' },
  { grade: 3, nameVi: 'Song Linh Căn', expMult: 1.30, descVi: 'Hai hành tương sinh, đột phá tiểu cảnh giới nhẹ nhàng như gió.' },
  { grade: 4, nameVi: 'Thiên Linh Căn', expMult: 1.50, descVi: 'Căn cốt thuần khiết trăm năm khó gặp, thiên địa linh khí tự tìm về.' },
  { grade: 5, nameVi: 'Hỗn Độn Linh Căn', expMult: 1.70, descVi: 'Vạn hành quy nhất, khai thiên lập địa không sợ bình cảnh.' }
];

export const DAO_PATHS = [
  {
    code: 'sword',
    nameVi: 'Kiếm Tu',
    titleVi: 'Lấy Kiếm Nhập Đạo',
    descVi: '+18% chiến lực Yêu Đài · Thắng trận +15% Tu Vi, +5 Căn Cơ, +1 Ngộ Đạo, -6 Tâm Ma.',
    bonusSummary: '+18% Chiến lực · Trừ yêu dưỡng kiếm'
  },
  {
    code: 'alchemy',
    nameVi: 'Đan Tu',
    titleVi: 'Lấy Đan Chứng Đạo',
    descVi: '-50% Đan Độc · -20% phí & +40% Tu Vi luyện đan · +12% giá bán đan · +50% EXP Đan Đỉnh Hội · Tặng đan kết ân tình ×1.5.',
    bonusSummary: '-50% Đan độc · Luyện dược tông sư'
  },
  {
    code: 'merchant',
    nameVi: 'Thương Tu',
    titleVi: 'Tài Đạo Thông Thiên',
    descVi: '+4% giá bán toàn cõi · Bán có lãi hóa Tu Vi · -20% phí mời tán tu & hộ pháp · Tiếp tế kết ân tình ×1.5.',
    bonusSummary: '+4% Giá bán · -20% phí mời tán tu'
  },
  {
    code: 'formation',
    nameVi: 'Trận Tu',
    titleVi: 'Kỳ Môn Trận Pháp',
    descVi: '-35% linh khí độn pháp · +12 Đạo Tâm độ kiếp · -35% phản phệ · +50% EXP Thiên Cơ Trận Minh.',
    bonusSummary: '+12 Đạo tâm · Hộ trận độ kiếp'
  },
  {
    code: 'forging',
    nameVi: 'Khí Tu',
    titleVi: 'Lấy Khí Chứng Đạo',
    descVi: '-25% phí rèn khí · Pháp bảo mang theo +50% uy lực · +50% EXP Thần Binh Hội · Tặng khí cụ kết ân tình ×1.5.',
    bonusSummary: '+50% uy lực pháp bảo · Rèn khí tông sư'
  },
  {
    code: 'talisman',
    nameVi: 'Phù Tu',
    titleVi: 'Nhất Phù Trấn Thiên',
    descVi: 'Vẽ phù nhận +1 lá phụ · Hộ Mạch Phù cộng thêm +10 Đạo Tâm độ kiếp · +50% EXP Thần Binh Hội · Tặng phù kết ân tình ×1.5.',
    bonusSummary: '+1 lá khi vẽ phù · Hộ mạch độ kiếp'
  },
  {
    code: 'beast',
    nameVi: 'Linh Thực / Ngự Thú',
    titleVi: 'Vạn Thú Linh Điền',
    descVi: 'Linh điền nhanh hơn 2 ngày & +1 sản lượng · Thu hoạch/hái dược cộng Tu Vi & Căn Cơ · -40% cướp đường xa · +50% EXP Bách Thảo Hội.',
    bonusSummary: 'Linh điền +1 sản lượng · Thái dược dưỡng đạo'
  },
  {
    code: 'body',
    nameVi: 'Thể Tu',
    titleVi: 'Dĩ Lực Chứng Đạo',
    descVi: '+30 Thể lực tối đa · -35% mệt mỏi khi chiến đấu/thu thập/khám phá · +12% chiến lực · +10 Đạo Tâm chống thiên kiếp.',
    bonusSummary: '+30 Thể lực · -35% mệt mỏi'
  }
];

export function findDaoPath(code) {
  return DAO_PATHS.find((p) => p.code === String(code ?? '').trim()) ?? null;
}

export function getSpiritRootTier(grade) {
  const g = Math.max(1, Math.min(SPIRIT_ROOT_TIERS.length, Math.trunc(Number(grade) || 1)));
  return SPIRIT_ROOT_TIERS[g - 1];
}

export const HERO_NPCS = [
  {
    id: 1,
    code: 'cloud_array_master',
    nameVi: 'Tạ Vân Cơ',
    aliasVi: 'Vân Tiêu Chân Nhân',
    gender: 'female',
    titleVi: 'Bát Quái Tiên Sư',
    realmNameVi: 'Nguyên Anh · Ngọa Vân',
    factionId: 4,
    cityId: 15,
    element: 'mộc',
    skillCode: 'bagua_astral_array',
    skillNameVi: 'Bát Quái Tinh Diễn',
    skillDescVi: 'Dựng trận đồ sao, khóa đường lui của yêu khí và mở đường cho kiếm đồng môn.',
    recruitFee: 1600,
    bioVi: 'Ẩn cư nơi non xanh Thục Vực, đọc mạch linh khí như xem bàn cờ, biến gió mây thành trận pháp.',
    stats: { war: 62, ldr: 88, int: 100, pol: 92, com: 70 },
  },
  {
    id: 2,
    code: 'azure_dragon_lord',
    nameVi: 'Lục Thanh Dương',
    aliasVi: 'Thanh Long Kiếm Tôn',
    gender: 'male',
    titleVi: 'Thanh Long Đao Thánh',
    realmNameVi: 'Hóa Thần · Thanh Long',
    factionId: 4,
    cityId: 10,
    element: 'mộc',
    skillCode: 'azure_dragon_crescent',
    skillNameVi: 'Thanh Long Trảm Nguyệt',
    skillDescVi: 'Một nhát đao kéo theo long ảnh, chém đứt tà khí dày đặc trước mặt.',
    recruitFee: 1400,
    bioVi: 'Thanh đao đã uống sương Tương Giang suốt trăm năm, mỗi đường chém đều vang tiếng rồng xanh đáp lại.',
    stats: { war: 99, ldr: 90, int: 74, pol: 62, com: 96 },
  },
  {
    id: 3,
    code: 'void_dao_lord',
    nameVi: 'Hứa Vô Trần',
    aliasVi: 'Hư Không Đạo Tôn',
    gender: 'male',
    titleVi: 'Huyền Đạo Chân Nhân',
    realmNameVi: 'Hóa Thần · Huyền Đạo',
    factionId: 7,
    cityId: 2,
    element: 'thổ',
    skillCode: 'void_cup_illusion',
    skillNameVi: 'Hư Bôi Huyễn Ảnh',
    skillDescVi: 'Rượu, sương và ảo ảnh đổi chỗ, khiến sát khí của đối thủ chém vào khoảng không.',
    recruitFee: 800,
    bioVi: 'Lão đạo đi giữa chợ như người say, nhưng mỗi lời buông ra đều lay động thiên tượng Quan Trung.',
    stats: { war: 40, ldr: 55, int: 98, pol: 70, com: 88 },
  },
  {
    id: 4,
    code: 'blood_fiend_lord',
    nameVi: 'Mặc Huyết',
    aliasVi: 'Huyết Sát Ma Tôn',
    gender: 'male',
    titleVi: 'Tu La Chiến Tướng',
    realmNameVi: 'Hóa Thần · Tu La',
    factionId: 6,
    cityId: 39,
    element: 'kim',
    skillCode: 'sky_piercer_halberd',
    skillNameVi: 'Tu La Phá Không Kích',
    skillDescVi: 'Kích ảnh xé mây, áp sát mọi hộ thể và khiến yêu kỵ đối phương lảo đảo.',
    recruitFee: 1800,
    bioVi: 'Chiến tôn cô độc trấn giữ Huyết Sa Cổ Thành, nơi ông dừng bước cát vàng nhuộm thành sắc lửa.',
    stats: { war: 100, ldr: 72, int: 38, pol: 28, com: 64 },
  },
  {
    id: 5,
    code: 'vermilion_zither_lord',
    nameVi: 'Tiêu Lăng',
    aliasVi: 'Chu Tước Cầm Tôn',
    gender: 'male',
    titleVi: 'Xích Viêm Nhạc Sư',
    realmNameVi: 'Nguyên Anh · Chu Tước',
    factionId: 5,
    cityId: 11,
    element: 'hỏa',
    skillCode: 'vermilion_zither',
    skillNameVi: 'Chu Tước Hỏa Cầm',
    skillDescVi: 'Tiếng cầm thổi lửa theo gió sông, đốt trận địa mà không cần một mũi tên.',
    recruitFee: 1200,
    bioVi: 'Mỗi khi ông gảy đàn trên vách Xích Viêm, ngọn lửa linh mạch dưới sông liền bùng theo nhịp phách.',
    stats: { war: 80, ldr: 92, int: 94, pol: 78, com: 90 },
  },
  {
    id: 6,
    code: 'moonflower_fairy',
    nameVi: 'Liễu Tố Khanh',
    aliasVi: 'Nguyệt Hoa Tiên Tử',
    gender: 'female',
    titleVi: 'Thiên Kinh Thần Nữ',
    realmNameVi: 'Nguyên Anh · Nguyệt Hoa',
    factionId: 1,
    cityId: 1,
    element: 'nguyệt',
    skillCode: 'moonflower_vow',
    skillNameVi: 'Nguyệt Hoa Thệ',
    skillDescVi: 'Ánh trăng khóa tâm ma, khiến kẻ cuồng chiến tự buông binh khí.',
    recruitFee: 750,
    bioVi: 'Nàng bước qua đèn đêm Thiên Kinh là hoa nở trái mùa, xoa dịu mọi tâm ma cuồng loạn.',
    stats: { war: 36, ldr: 48, int: 78, pol: 84, com: 100 },
  },
  {
    id: 7,
    code: 'mysterious_heaven_master',
    nameVi: 'Đỗ Nguyên Phù',
    aliasVi: 'Thái Huyền Thiên Sư',
    gender: 'male',
    titleVi: 'Phù Lục Chưởng Giáo',
    realmNameVi: 'Nguyên Anh · Thái Huyền',
    factionId: 2,
    cityId: 5,
    element: 'thổ',
    skillCode: 'peace_talisman_tide',
    skillNameVi: 'Thái Huyền Phù Triều',
    skillDescVi: 'Phù vàng gọi đất dậy, trị thương cho đồng môn và làm chậm bước yêu thú.',
    recruitFee: 800,
    bioVi: 'Thiên sư giơ phù là ruộng khô cũng hồi sinh, chướng khí và tà độc cùng lùi một nhịp.',
    stats: { war: 70, ldr: 86, int: 88, pol: 60, com: 82 },
  },
  {
    id: 8,
    code: 'white_dragon_swordsman',
    nameVi: 'Tô Bạch Y',
    aliasVi: 'Bạch Long Kiếm Khách',
    gender: 'male',
    titleVi: 'Ngân Thương Vô Cấu',
    realmNameVi: 'Nguyên Anh · Bạch Long',
    factionId: 4,
    cityId: 40,
    element: 'kim',
    skillCode: 'silver_dragon_seven',
    skillNameVi: 'Bạch Long Thất Thức',
    skillDescVi: 'Bảy thức kiếm trắng mở đường máu mà không làm tổn thương sinh linh vô tội.',
    recruitFee: 1100,
    bioVi: 'Kiếm khách áo trắng đi giữa yêu triều như đi trong mưa xuân, mũi kiếm không một lần run rẩy.',
    stats: { war: 96, ldr: 84, int: 76, pol: 68, com: 94 },
  },
  {
    id: 9,
    code: 'northern_hall_master',
    nameVi: 'Tư Mã Liệt',
    aliasVi: 'Bắc Huyền Điện Chủ',
    gender: 'male',
    titleVi: 'Huyền Giáp Bá Chủ',
    realmNameVi: 'Nguyên Anh · Huyền Giáp',
    factionId: 3,
    cityId: 7,
    element: 'thủy',
    skillCode: 'dark_armor_edict',
    skillNameVi: 'Huyền Giáp Lệnh',
    skillDescVi: 'Hiệu lệnh kéo thiết kỵ thành một khối, biến đội hình thành hộ trận sống.',
    recruitFee: 1500,
    bioVi: 'Chưởng điện Bắc Huyền nhìn thiên hạ như nhìn bàn cờ, mỗi bước đi đều tính trước ba kiếp.',
    stats: { war: 86, ldr: 98, int: 96, pol: 90, com: 74 },
  },
  {
    id: 10,
    code: 'pure_sword_lord',
    nameVi: 'Cố Trường An',
    aliasVi: 'Thanh Hư Kiếm Chủ',
    gender: 'male',
    titleVi: 'Nhân Đức Long Hồn',
    realmNameVi: 'Nguyên Anh · Thanh Hư',
    factionId: 4,
    cityId: 36,
    element: 'mộc',
    skillCode: 'virtue_dragon_oath',
    skillNameVi: 'Thanh Hư Kiếm Thệ',
    skillDescVi: 'Lời thề kết long khí, kéo danh sĩ cùng phe và làm dịu lòng người đang mệt.',
    recruitFee: 1200,
    bioVi: 'Ông chẳng cần phô trương uy áp; bao tán tu nghe danh đều nguyện mang kiếm theo hầu.',
    stats: { war: 74, ldr: 92, int: 72, pol: 80, com: 98 },
  },
  {
    id: 11,
    code: 'jade_sea_dragon_king',
    nameVi: 'Ngao Trầm',
    aliasVi: 'Bích Hải Long Vương',
    gender: 'male',
    titleVi: 'Đông Hải Thiếu Chủ',
    realmNameVi: 'Nguyên Anh · Bích Hải',
    factionId: 5,
    cityId: 41,
    element: 'hỏa',
    skillCode: 'jade_eye_tide',
    skillNameVi: 'Bích Nhãn Quan Triều',
    skillDescVi: 'Mắt biếc đọc sóng, tìm đúng một đường thủy quân có thể chẻ đôi hạm đội yêu thú.',
    recruitFee: 1000,
    bioVi: 'Thiếu chủ San Hô Long Thành vừa đứng trên đài là sóng Đông Hải tự khắc rẽ lối.',
    stats: { war: 70, ldr: 90, int: 78, pol: 88, com: 76 },
  },
  {
    id: 12,
    code: 'nether_strategist',
    nameVi: 'Mộ Dung Sách',
    aliasVi: 'U Minh Quỷ Sư',
    gender: 'male',
    titleVi: 'Cửu U Mưu Thần',
    realmNameVi: 'Nguyên Anh · U Minh',
    factionId: 3,
    cityId: 42,
    element: 'thủy',
    skillCode: 'nether_stratagem',
    skillNameVi: 'U Minh Quỷ Mưu',
    skillDescVi: 'Một kế chôn trong sương đêm, khiến đối thủ thắng trận trước rồi thua cả mùa.',
    recruitFee: 1300,
    bioVi: 'Quỷ sư cười rất khẽ bên bờ Minh Hà; khi tiếng cười tắt, cục diện thiên hạ đã xoay chuyển.',
    stats: { war: 68, ldr: 90, int: 99, pol: 86, com: 60 },
  },
  {
    id: 13,
    code: 'medicine_king',
    nameVi: 'Tôn Thanh Nang',
    aliasVi: 'Dược Vương Lão Tổ',
    gender: 'male',
    titleVi: 'Bách Thảo Đan Tôn',
    realmNameVi: 'Kim Đan · Dược Vương',
    factionId: 7,
    cityId: 44,
    element: 'mộc',
    skillCode: 'green_sac_revival',
    skillNameVi: 'Thanh Nang Hồi Xuân',
    skillDescVi: 'Kim châm và linh thảo kéo khí huyết đã tắt trở lại kinh mạch.',
    recruitFee: 700,
    bioVi: 'Tổ sư Vạn Đan Cốc ngửi gió là biết nơi nào sinh dị thảo, túi thuốc có thể cứu sống cả tòa thành.',
    stats: { war: 34, ldr: 50, int: 96, pol: 64, com: 80 },
  },
  {
    id: 14,
    code: 'mechanism_maiden',
    nameVi: 'Công Tôn Xảo',
    aliasVi: 'Thiên Cơ Linh Nữ',
    gender: 'female',
    titleVi: 'Kỳ Môn Xảo Tượng',
    realmNameVi: 'Nguyên Anh · Cơ Quan',
    factionId: 1,
    cityId: 43,
    element: 'kim',
    skillCode: 'wooden_ox_array',
    skillNameVi: 'Linh Mộc Lưu Mã Trận',
    skillDescVi: 'Cơ quan mộc linh nuốt đá linh và mở đường vận chuyển không biết mệt.',
    recruitFee: 850,
    bioVi: 'Nàng ít nói, cả ngày trong Thiên Cơ Tháp rèn bánh răng khắc phù cho thương đoàn bát hoang.',
    stats: { war: 48, ldr: 70, int: 98, pol: 74, com: 82 },
  },
  {
    id: 15,
    code: 'snow_sea_war_god',
    nameVi: 'Úy Trì Hàn',
    aliasVi: 'Tuyết Hải Chiến Thần',
    gender: 'male',
    titleVi: 'Hàn Băng Thương Tôn',
    realmNameVi: 'Kim Đan · Tuyết Hải',
    factionId: 6,
    cityId: 37,
    element: 'hỏa',
    skillCode: 'western_spear_charge',
    skillNameVi: 'Hàn Băng Thương Triều',
    skillDescVi: 'Thương ảnh xé tan bão tuyết, một kích xuyên phá ba lớp hộ thể.',
    recruitFee: 1100,
    bioVi: 'Ngọn thương của ông mang cả băng nguyên phương Bắc, nhanh hơn tin đồn chạy qua biên ải.',
    stats: { war: 98, ldr: 80, int: 52, pol: 40, com: 78 },
  },
  {
    id: 16,
    code: 'phoenix_fire_master',
    nameVi: 'Nam Cung Viêm',
    aliasVi: 'Phượng Hoàng Hỏa Sư',
    gender: 'male',
    titleVi: 'Nam Minh Châm Hỏa',
    realmNameVi: 'Nguyên Anh · Hỏa Linh',
    factionId: 4,
    cityId: 12,
    element: 'hỏa',
    skillCode: 'phoenix_chick_flame',
    skillNameVi: 'Liên Hoàn Linh Hỏa',
    skillDescVi: 'Liên hoàn hỏa trận châm từ trong lòng địch, không cần tiếp cận cổng thành.',
    recruitFee: 900,
    bioVi: 'Tính tình phóng khoáng nhưng mưu kế sắc lẹm, mỗi đốm lửa ông thắp đều tính trước ba ngày.',
    stats: { war: 46, ldr: 78, int: 97, pol: 80, com: 66 },
  },
  {
    id: 17,
    code: 'thunder_marsh_berserker',
    nameVi: 'Lôi Chấn',
    aliasVi: 'Lôi Trạch Cuồng Nhân',
    gender: 'male',
    titleVi: 'Lôi Đình Dũng Tướng',
    realmNameVi: 'Kim Đan · Lôi Đình',
    factionId: 2,
    cityId: 38,
    element: 'lôi',
    skillCode: 'thunder_bridge_roar',
    skillNameVi: 'Lôi Đình Đoạn Nhai',
    skillDescVi: 'Một tiếng gầm kéo sấm chín tầng trời, khiến yêu kỵ sững sờ bất động.',
    recruitFee: 900,
    bioVi: 'Ông tắm sét trong Cửu Tiêu Lôi Trì mỗi mùa mưa, cười như sấm nổ vang khắp Lôi Vực.',
    stats: { war: 97, ldr: 74, int: 42, pol: 36, com: 70 },
  },
  {
    id: 18,
    code: 'water_spirit_maiden',
    nameVi: 'Hoài Thanh Dao',
    aliasVi: 'Thủy Linh Thánh Nữ',
    gender: 'female',
    titleVi: 'Hoài Dương Tiên Cơ',
    realmNameVi: 'Kim Đan · Thủy Linh',
    factionId: 5,
    cityId: 17,
    element: 'thủy',
    skillCode: 'river_spirit_veil',
    skillNameVi: 'Giang Linh Sa Mạn',
    skillDescVi: 'Màn nước che thuyền, làm dịu hỏa khí và giữ nhịp cho tâm trí khi độ kiếp.',
    recruitFee: 650,
    bioVi: 'Nàng bước qua mặt sông là sóng tự lắng yên, giữ trọn bình an cho bến thương Hoài Dương.',
    stats: { war: 30, ldr: 52, int: 74, pol: 80, com: 96 },
  },
  {
    id: 19,
    code: 'pill_isle_lord',
    nameVi: 'Âu Dương Đan',
    aliasVi: 'Doanh Châu Đan Tôn',
    gender: 'male',
    titleVi: 'Đông Hải Đạo Tôn',
    realmNameVi: 'Nguyên Anh · Đan Đạo',
    factionId: 7,
    cityId: 30,
    element: 'thủy',
    skillCode: 'eastern_tide_scripture',
    skillNameVi: 'Đông Hải Triều Kinh',
    skillDescVi: 'Kinh văn gọi thủy triều nhỏ trong kinh mạch, tăng linh khí và xua tan đan độc.',
    recruitFee: 700,
    bioVi: 'Đạo tôn ẩn cư Doanh Châu Đan Thành, nổi tiếng khắp tam đảo nhờ những viên Kết Kim Đan thượng phẩm.',
    stats: { war: 44, ldr: 66, int: 94, pol: 58, com: 86 },
  },
  {
    id: 20,
    code: 'myriad_beast_lord',
    nameVi: 'Mông Liệt',
    aliasVi: 'Vạn Yêu Tôn Chủ',
    gender: 'male',
    titleVi: 'Nam Hoang Linh Vương',
    realmNameVi: 'Kim Đan · Vạn Yêu',
    factionId: 8,
    cityId: 20,
    element: 'mộc',
    skillCode: 'myriad_beast_banner',
    skillNameVi: 'Vạn Yêu Lệnh Kỳ',
    skillDescVi: 'Cờ thú triệu linh chúng rừng sâu, làm dày đội hình và áp đảo yêu thú hoang dã.',
    recruitFee: 600,
    bioVi: 'Ngự tại cửa rừng Nam Hoang, giao ước cùng linh thú nghìn năm giữ yên mảnh đất phương Nam.',
    stats: { war: 90, ldr: 82, int: 48, pol: 44, com: 72 },
  },
];

export const DESTINY_PERKS = [
  {
    code: 'metal_root',
    nameVi: 'Kim Linh Căn',
    cost: 1,
    effectVi: 'Kiếm khí sắc thêm. Chiến, mị lực tăng và nâng linh căn lên tối thiểu Tam Linh Căn.',
    statBonus: { war: 4, com: 2 },
  },
  {
    code: 'wood_root',
    nameVi: 'Mộc Linh Căn',
    cost: 1,
    effectVi: 'Sinh khí như rừng sau mưa. Thể chất, trí tuệ tăng và nâng linh căn lên tối thiểu Tam Linh Căn.',
    statBonus: { con: 4, int: 2 },
  },
  {
    code: 'water_root',
    nameVi: 'Thủy Linh Căn',
    cost: 1,
    effectVi: 'Tâm lắng như hồ đêm. Mưu chính, ý chí vững và nâng linh căn lên tối thiểu Tam Linh Căn.',
    statBonus: { pol: 4, wil: 3 },
  },
  {
    code: 'fire_root',
    nameVi: 'Hỏa Linh Căn',
    cost: 1,
    effectVi: 'Hỏa chủng trú trong ngực. Chiến ý, ý chí bùng nổ và nâng linh căn lên tối thiểu Tam Linh Căn.',
    statBonus: { war: 3, wil: 3 },
  },
  {
    code: 'earth_root',
    nameVi: 'Thổ Linh Căn',
    cost: 1,
    effectVi: 'Thế đứng như thành cổ. Thống lĩnh, gân cốt bền và nâng linh căn lên tối thiểu Tam Linh Căn.',
    statBonus: { ldr: 4, con: 2 },
  },
  {
    code: 'heavenly_root',
    nameVi: 'Thiên Linh Căn',
    cost: 2,
    effectVi: 'Căn cốt thuần khiết, ngộ đạo rất nhanh. Nâng linh căn lên Thiên Linh Căn (+50% tốc tu).',
    statBonus: { int: 6, lck: 4, wil: 3 },
  },
  {
    code: 'chaos_body',
    nameVi: 'Hỗn Độn Thể',
    cost: 2,
    effectVi: 'Ngũ hành quy nhất trong một thân. Đạt Hỗn Độn Linh Căn (+70% tốc tu) và tăng toàn diện.',
    statBonus: { war: 2, ldr: 2, int: 2, pol: 2, com: 2, con: 2, lck: 1 },
  },
  {
    code: 'sword_heart',
    nameVi: 'Kiếm Tâm Thông Minh',
    cost: 1,
    effectVi: 'Kiếm ý trú trong tim. Nâng linh căn lên Song Linh Căn (+30% tốc tu) và rèn mạnh chiến ý.',
    statBonus: { war: 5, com: 3, wil: 2 },
  },
];

export const COURT_OFFICES = [
  { rank: 0, titleVi: 'Tán Tu Ngoại Môn', fameRequired: 0, meritRequired: 0, minRealmTier: 0, monthlyStipend: 0 },
  { rank: 1, titleVi: 'Ký Danh Đệ Tử', fameRequired: 80, meritRequired: 20, minRealmTier: 0, monthlyStipend: 40 },
  { rank: 2, titleVi: 'Chấp Sự Linh Đài', fameRequired: 200, meritRequired: 80, minRealmTier: 0, monthlyStipend: 80 },
  { rank: 3, titleVi: 'Trưởng Lão Ngoại Viện', fameRequired: 450, meritRequired: 180, minRealmTier: 1, monthlyStipend: 140 },
  { rank: 4, titleVi: 'Hộ Pháp', fameRequired: 900, meritRequired: 360, minRealmTier: 2, monthlyStipend: 240 },
  { rank: 5, titleVi: 'Trưởng Lão Nội Môn', fameRequired: 1600, meritRequired: 700, minRealmTier: 3, monthlyStipend: 380 },
  { rank: 6, titleVi: 'Tông Chủ Đại Điện', fameRequired: 3000, meritRequired: 1200, minRealmTier: 4, monthlyStipend: 560 },
];

/** `recommendedWar` falls as `dangerLevel` rises on purpose: armour grows much faster (skills/mitigation.js). Judge a foe by foeOdds, not by this number. */
export const ARENA_CHALLENGES = [
  {
    id: 1,
    code: 'yellow_sand_puppet',
    nameVi: 'Hoàng Sa Phù Khôi',
    realmVi: 'Luyện Khí',
    dangerLevel: 1,
    cityId: 5,
    element: 'thổ',
    recommendedWar: 98,
    rewardCash: 90,
    rewardExp: 36,
    rewardFame: 8,
    rewardQi: 6,
    loreVi: 'Khôi lỗi giấy vàng sót lại sau trận phù lục cổ, di chuyển nhờ sát khí dưới đất cát.',
  },
  {
    id: 2,
    code: 'bone_rider',
    nameVi: 'Bạch Cốt Thiết Kỵ',
    realmVi: 'Luyện Khí hậu kỳ',
    dangerLevel: 2,
    cityId: 25,
    element: 'hỏa',
    recommendedWar: 74,
    rewardCash: 150,
    rewardExp: 58,
    rewardFame: 14,
    rewardQi: 10,
    loreVi: 'Kỵ binh xương trắng vẫn thúc ngựa giữa sương lạnh dù cổ trận đã tắt từ trăm năm.',
  },
  {
    id: 3,
    code: 'river_jiao',
    nameVi: 'Giang Hồ Giao Yêu',
    realmVi: 'Trúc Cơ',
    dangerLevel: 3,
    cityId: 12,
    element: 'thủy',
    recommendedWar: 56,
    rewardCash: 240,
    rewardExp: 84,
    rewardFame: 22,
    rewardQi: 16,
    loreVi: 'Giao yêu đội lốt thuyền khách, nuốt lương và nhả sương độc lên bến thủy lộ.',
  },
  {
    id: 4,
    code: 'blood_moon_general',
    nameVi: 'Huyết Nguyệt Ma Tướng',
    realmVi: 'Kim Đan',
    dangerLevel: 4,
    cityId: 39,
    element: 'kim',
    recommendedWar: 37,
    rewardCash: 380,
    rewardExp: 130,
    rewardFame: 32,
    rewardQi: 24,
    loreVi: 'Ma tướng mượn huyết nguyệt đúc giáp, mỗi bước để lại sát khí đốt cháy kinh mạch.',
  },
  {
    id: 5,
    code: 'jade_peak_gate_beast',
    nameVi: 'Côn Lôn Thủ Sơn Thú',
    realmVi: 'Nguyên Anh',
    dangerLevel: 5,
    cityId: 19,
    element: 'lôi',
    recommendedWar: 41,
    rewardCash: 560,
    rewardExp: 180,
    rewardFame: 46,
    rewardQi: 36,
    loreVi: 'Thú giữ cửa tiên chẳng phải ác; nó chỉ ngăn kẻ căn cơ bất ổn bước nhầm long mạch.',
  },
  {
    id: 6,
    code: 'rakshasa_overlord',
    nameVi: 'La Sát Vạn Yêu Chủ',
    realmVi: 'Hóa Thần',
    dangerLevel: 6,
    cityId: 42,
    element: 'hỏa',
    recommendedWar: 43,
    rewardCash: 860,
    rewardExp: 250,
    rewardFame: 64,
    rewardQi: 48,
    loreVi: 'Yêu chủ ngồi trên ngai xương thú nơi Cửu U, khuấy động cả thiên kiếp lẫn tâm ma.',
  },
];

export const REPUTATION_TIERS = [
  { tier: 1, titleVi: 'Vô Danh Tán Tu', minFame: 0 },
  { tier: 2, titleVi: 'Giang Hồ Tân Tú', minFame: 180 },
  { tier: 3, titleVi: 'Linh Địa Danh Sĩ', minFame: 450 },
  { tier: 4, titleVi: 'Tông Môn Chân Truyền', minFame: 900 },
  { tier: 5, titleVi: 'Bát Hoang Kiếm Tôn', minFame: 1700 },
  { tier: 6, titleVi: 'Cửu Châu Tôn Giả', minFame: 3200 },
];

export function findHero(npcId) {
  if (npcId == null || npcId === '') return null;
  const key = String(npcId).trim();
  if (!key) return null;
  const asNumber = Number(key);
  return HERO_NPCS.find((hero) => hero.code === key || hero.id === asNumber || String(hero.id) === key) ?? null;
}

export function getReputationTitle(fame) {
  const value = Number.isFinite(Number(fame)) ? Number(fame) : 0;
  let chosen = REPUTATION_TIERS[0];
  for (const tier of REPUTATION_TIERS) {
    if (value >= tier.minFame) chosen = tier;
  }
  return { tier: chosen.tier, titleVi: chosen.titleVi };
}

export const NPC_PERSONAS = {
  righteous: { code: 'righteous', labelVi: 'Chính Trực', voiceVi: 'Khảng khái trọng nghĩa', haggleBias: 0, favorBonus: 5 },
  proud: { code: 'proud', labelVi: 'Kiêu Ngạo', voiceVi: 'Tự tôn cao ngạo, trọng thực lực', haggleBias: -15, favorBonus: 0 },
  pragmatic: { code: 'pragmatic', labelVi: 'Thực Dụng', voiceVi: 'Cân đo lợi ích rõ ràng', haggleBias: 10, favorBonus: 0 },
  martial: { code: 'martial', labelVi: 'Cuồng Võ', voiceVi: 'Mê chiến ý, thích luận đạo tỷ thí', haggleBias: -5, favorBonus: 3 },
  scheming: { code: 'scheming', labelVi: 'Âm Hiểm', voiceVi: 'Thâm trầm khó đoán, thù dai nhớ lâu', haggleBias: 5, favorBonus: -2 }
};

export function getNpcPersona(npcId) {
  const hero = findHero(npcId);
  if (!hero) return NPC_PERSONAS.righteous;
  const s = hero.stats || {};
  if ((s.war ?? 0) >= 92 && (s.pol ?? 0) < 60) return NPC_PERSONAS.martial;
  if ((s.war ?? 0) >= 88 && (s.int ?? 0) < 76) return NPC_PERSONAS.proud;
  if ((s.com ?? 0) >= 88 && (s.pol ?? 0) >= 70) return NPC_PERSONAS.pragmatic;
  if ((s.int ?? 0) >= 88 && (s.pol ?? 0) < 78) return NPC_PERSONAS.scheming;
  if ((s.pol ?? 0) >= 82 || (s.ldr ?? 0) >= 86) return NPC_PERSONAS.righteous;
  const keys = Object.keys(NPC_PERSONAS);
  return NPC_PERSONAS[keys[Math.abs(Math.trunc(Number(hero.id) || 0)) % keys.length]];
}

export function getNpcRelations(npcId) {
  const hero = findHero(npcId);
  if (!hero) return { allyIds: [], rivalIds: [] };
  const others = HERO_NPCS.filter((h) => h.id !== hero.id);
  const sameFaction = others.filter((h) => h.factionId === hero.factionId);
  const sameElement = others.filter((h) => h.factionId !== hero.factionId && h.element === hero.element);
  const allyPool = [...sameFaction, ...sameElement];
  const allyIds = [];
  for (const h of allyPool) {
    if (allyIds.length >= 2) break;
    if (!allyIds.includes(h.id)) allyIds.push(h.id);
  }
  const opposing = others.filter((h) => h.factionId !== hero.factionId && !allyIds.includes(h.id));
  const rivalIds = [];
  if (opposing.length > 0) {
    const startIdx = (hero.id * 3) % opposing.length;
    for (let i = 0; i < opposing.length && rivalIds.length < 2; i += 1) {
      const candidate = opposing[(startIdx + i * 5) % opposing.length];
      if (!rivalIds.includes(candidate.id)) rivalIds.push(candidate.id);
    }
  }
  return { allyIds, rivalIds };
}
