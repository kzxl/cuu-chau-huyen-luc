export const GAME_VERSION = '2.4.0';
export const GAME_RELEASE_DATE = '2027-01-02';
export const GAME_VERSION_LABEL = 'v2.4.0';

export const CHANGELOG_ENTRIES = Object.freeze([
  Object.freeze({
    version: '2.4.0', date: '2027-01-02', titleVi: 'Kỳ Ngộ Trường Thiên & Tông Môn Tranh Bá Linh Mạch',
    summaryVi: 'Mở rộng thế giới với 5 mạch truyện dài rẽ nhánh Chính/Ma/Tiêu Dao và đại chiến chiếm giữ 13 Linh Mạch toàn cầu.',
    categories: Object.freeze({ added: Object.freeze([
      '5 tuyến Kỳ Ngộ Trường Thiên (5 chương/tuyến) gắn liền thế lực & Du Hiệp: Kiếm Trủng Bách Niên, Huyết Nguyệt Cổ Điện, Đan Tông Nội Loạn, Lôi Hải Bí Cảnh, Thiên Đạo Luân Hồi Ấn.',
      'Rẽ nhánh Chính Đạo / Ma Đạo / Tiêu Dao tác động trực tiếp linh thạch, tu vi, tâm ma, nhân quả và rơi Phụ Ấn cổ khi hoàn tất chương 5.',
      'Tông Môn Tranh Bá Linh Mạch trên 13 Linh Mạch thế giới: điều đồng đội tranh đoạt qua battleSim, gia cố phòng thủ và thu hoạch linh thạch + linh khí hằng ngày.',
      'Bổ sung bản dịch en/zh cho toàn bộ tính năng v2.3–v2.4 và đồng bộ cache ?v=96.'
    ]) })
  }),
  Object.freeze({
    version: '2.3.0', date: '2027-01-02', titleVi: 'Cấu Hình Chiến Đấu, Thông Thiên Tháp, Tâm Ma & Âm Thanh',
    summaryVi: 'Thêm 3 bộ lưu cấu hình, leo tháp vô hạn kèm Cược Tầng, boss phản chiếu Tâm Ma Hóa Thân và âm thanh thực chiến Web Audio.',
    categories: Object.freeze({ added: Object.freeze([
      '3 bộ cấu hình chiến đấu (Săn Quái / Diệt Boss / Lôi Đài): lưu và nạp nhanh tuyệt kỹ, Phụ Ấn, trang bị, tâm pháp và chiến thuật.',
      'Vô Tận Thông Thiên Tháp: leo tầng vô hạn với dị biến cộng dồn, Hộ Tháp Cổ Yêu/Chúa Tể Tháp, Cược Tầng +60% thưởng và kỷ lục truyền qua luân hồi.',
      'Tâm Ma Hóa Thân: đối đầu bản sao mang đúng kỹ năng & Phụ Ấn hiện tại để củng cố Đạo Tâm Kiên Cố (+kháng & +XP).',
      'Âm thanh chiến đấu Web Audio (`combat-sfx.js`) nhẹ, không tải asset nặng, bật/tắt trong Cài đặt.'
    ]) })
  }),
  Object.freeze({
    version: '2.2.0', date: '2027-01-02', titleVi: 'Bảng Chọn Phụ Ấn, Tinh Luyện, Đồng Đội & Mộc Nhân',
    summaryVi: 'Thay dropdown Phụ Ấn bằng bảng chọn có mô tả chi tiết, thêm tinh luyện/Dị Hóa, đồng đội trợ chiến, Mộc Nhân Thí Kiếm và bổ sung i18n Anh/Trung.',
    categories: Object.freeze({ added: Object.freeze([
      'Bảng chọn Phụ Ấn thuần DOM với bộ lọc nhóm, phẩm cấp Nhất Phẩm → Ngũ Phẩm, mô tả tác dụng chi tiết, Khảm/Tháo/Nâng/Dị Hóa trực tiếp.',
      'Rơi bản sao Phụ Ấn từ Quái Hiếm/Cổ Yêu/Boss (Liệt Phùng, Hoang Dã, Truy Nã Khó) và tinh luyện Dị Hóa (+30% uy lực kèm đánh đổi).',
      'Đồng Hành, Linh Thú, Khôi Lỗi trợ chiến theo hiệp + Song Tu Hợp Kích, nội tại Thể Chất, Chiến Thuật Thực Chiến, nút Tạm dừng giữa trận và Mộc Nhân Thí Kiếm.',
      'Nối Tỷ Thí (Spar) vào battleSim, giảm mất thể lực theo hồi/thuẫn thực chiến, sửa lỗi regenerating_blood ở Truy Nã, bổ sung từ điển en/zh cho v2.0–v2.2.'
    ]) })
  }),
  Object.freeze({
    version: '2.1.0', date: '2027-01-02', titleVi: 'Đại Tu Thực Chiến Đa Hiệp & Phụ Ấn',
    summaryVi: 'Mở rộng chiến đấu nhiều hiệp, socket Phụ Ấn và hoàn thiện hiệu ứng trạng thái.',
    categories: Object.freeze({ added: Object.freeze([
      'Bỏ khóa 3 lượt: chiến đấu tới hết Khí Huyết, tối đa 20 hiệp; Sát Khí Bạo Phát từ hiệp 13 trở đi.',
      'Mở rộng 3 → 5 ô kỹ năng theo cảnh giới và bổ sung 3 combo 4–5 chiêu.',
      'Bổ sung 12 Phụ Ấn Hỗ Trợ (PoE Support Seals), đầy đủ Buff/Debuff và Đạo Vực / Yêu Vực.',
      'Cân bằng đối xứng toàn diện cho Quái và NPC Anh Hùng.'
    ]) })
  }),
  Object.freeze({
    version: '2.0.0', date: '2027-01-02', titleVi: 'Đại Tu Du Hiệp & Thực Chiến',
    summaryVi: 'Mở rộng kỳ nhân, sự kiện và chiều sâu săn quái; bổ sung bảng Thực chiến & Tuyệt kỹ cùng tối ưu toàn diện UI Mobile.',
    categories: Object.freeze({
      added: Object.freeze([
        'Bổ sung 8 Kỳ Nhân Du Hiệp, 7 Sự Kiện Đa Hồi và 10 Easter Eggs; thêm PoE Hidden Synergy.',
        'Đại tu Farm Quái với Đồ Giám Tinh Thông, Tế Đàn Ép Mod, Thiên Tượng Biến Dị, Khóa Mục Tiêu, Đuổi Sâu, Tuần Tra và Truy Nã có mod.',
        'Thêm 140 vật phẩm, 57 công thức và 28 tranh WebP mới.',
        'Bổ sung bảng Thực chiến & Tuyệt kỹ ở Đạo Thân và tối ưu toàn diện UI Mobile.'
      ])
    })
  }),
  Object.freeze({
    version: '1.9.1', date: '2027-01-02', titleVi: 'Hoàn Thiện UI Từng Màn Hình & Nối Loot Rarity/Scroll',
    summaryVi: 'Hoàn thiện giao diện chiến đấu và xây dựng theo phụ tố, tương tác ma văn trên thiết bị nhỏ, cùng các trạng thái bận và trợ năng.',
    categories: Object.freeze({
      added: Object.freeze([
        'Bổ sung dải phụ tố chiến đấu và xây dựng PoE, hiển thị ghi chú chuyển đổi, sát thương thêm, xuyên giáp/kháng và phẩm chất ma văn.',
        'Thêm nút bật/tắt chi tiết ma văn trên di động, bẫy và khôi phục focus cho modal/ngăn kéo, khóa lựa chọn khi thao tác đang chạy.',
        'Hiển thị số mục trong section-fold và thêm nút xóa bộ lọc khi không có kết quả; hoàn tất dọn CSS theo Z-Craft 100/100.',
        'Nối rarityMult và scrollChanceMult vào phân bổ loot.'
      ])
    })
  }),
  Object.freeze({
    version: '1.9.0', date: '2027-01-02', titleVi: 'Phụ Tố Trang Bị & Ma Văn Yêu Thú',
    summaryVi: 'Mở rộng phụ tố trang bị theo phong cách PoE, thêm hệ phẩm chất và ma văn quái vật, cùng cơ chế tăng chiến lợi phẩm theo số lượng ma văn.',
    categories: Object.freeze({
      added: Object.freeze([
        'Phụ tố trang bị (crafting-affixes.js): bổ sung 15 phụ tố Xianxia gồm chuyển sát thương vật lý thành Kim/Mộc/Thủy/Hỏa/Thổ/Lôi; nhận thêm sát thương Hỏa/Lôi/Thủy/Hư Không; xuyên giáp và phá kháng; tăng chiến lợi phẩm Tụ Bảo IIQ, Cơ Duyên IIR; cùng Hấp Huyết và hồi linh khí khi hạ địch. Tỷ lệ chuyển đổi được chuẩn hóa tương ứng và mọi hiệu ứng đều có giới hạn nghiêm ngặt.',
        'Ma Văn & Phẩm Chất Yêu Thú (monster-mods.js): thêm 4 phẩm chất Thường, Ma Hóa, Hiếm, Cổ Yêu và 14 ma văn công kích, phòng thủ, chiến lợi phẩm được gieo tất định bằng hash32 mà không làm đổi rngState. Hệ thống kết nối mitigation.js, gates.js và wilderness.js; số ma văn cao hơn giúp tăng rõ rệt linh thạch, nguyên liệu bổ sung, quyển trục và Khí Tinh Hoa rơi ra.',
        'Thêm 7 phù hiệu ma văn WebP thủy mặc kích thước 128×128 tại public/assets/icons/mods/; hiển thị gọn trong huy hiệu foeSight và đăng ký qua scripts/sync-assets.mjs.',
        'Đồng bộ cache-bust tài nguyên tĩnh trong public/index.html lên ?v=90.'
      ])
    })
  }),
  Object.freeze({
    version: '1.8.1', date: '2027-01-02', titleVi: 'Củng Cố Cân Bằng & Phân Bổ Điểm',
    summaryVi: 'Khóa các lỗ hổng trùng huyệt và siết chặt chuyển trạng thái của bảo trợ chế tác.',
    categories: Object.freeze({
      fixed: Object.freeze([
        'Chu Thiên Khí Đồ (qi-circuit.js): mỗi nút huyệt chỉ được đặt vào một ô duy nhất trên tất cả các lane, áp dụng cho cả place và imprintQiLane.',
        'Bảo trợ chế tác (craft-renown.js): accept/decline chỉ nhận yêu cầu pending; deliver/deliver_flawed chỉ xử lý trạng thái active; abandon/compensate/haggle chỉ áp dụng khi pending hoặc active. Mỗi yêu cầu chỉ được haggle một lần và deliver xác minh số lượng vật phẩm trong túi trước khi trao thưởng.',
        'Đồng bộ cache-bust tài nguyên tĩnh trong public/index.html lên ?v=89.'
      ])
    })
  }),
  Object.freeze({
    version: '1.8.0', date: '2027-01-02', titleVi: 'Giao Diện RPG Đồng Bộ & Dễ Theo Dõi',
    summaryVi: 'Tinh chỉnh nhịp thị giác và điều hướng cho các màn hình RPG, giúp tiếp cận cổng Liệt Phùng, huyền cảnh và công pháp nhanh hơn.',
    categories: Object.freeze({
      changed: Object.freeze([
        'world.realms ưu tiên mở thẳng các cổng Liệt Phùng đang hoạt động (gate) hoặc huyền cảnh có thể vào (open), thay vì liệt kê các khu vực còn khóa trước.',
        'self.arts được chia thành 3 thẻ: Tuyệt Kỹ & Công Pháp, Chu Thiên Khí Đồ, Nội Tại & Giám Định; mọi bảng nội dung đều truy cập được với nhịp trình bày tập trung.',
        'Các mục phụ .section-fold có thể thu gọn và kèm huy hiệu số hàng trên màn hình có từ 4 mục hiển thị trở lên, giảm mỏi khi cuộn dọc.',
        'Thanh thẻ RPG hỗ trợ truy cập bằng role="tablist", role="tab" và aria-selected; huy hiệu .filter-chip-count không còn trùng lặp. public/styles/ui-cohesion.css dùng token thống nhất tại ?v=88.'
      ])
    })
  }),
  Object.freeze({
    version: '1.7.0', date: '2027-01-02', titleVi: 'Đại Mở Mang Hải Ngoại & Tam Đợt Gameplay',
    summaryVi: 'Mở rộng Cửu Châu thành thế giới hải ngoại 164 thành trấn, 64 huyền cảnh, 11 đại lục; hoàn thiện gameplay Wave 1–3, giao diện mới, i18n ba ngôn ngữ và lớp ổn định v1.7.0.',
    categories: Object.freeze({
      added: Object.freeze([
        'Mở Rộng Thế Giới Hải Ngoại: nâng quy mô lên 164 thành trấn, 64 huyền cảnh và 11 đại lục; bổ sung 44 địa danh bản đồ, dân số NPC động tăng theo quy mô và lữ khách vượt biển.',
        'Gameplay Wave 1–3: NPC động có tương tác, chuỗi nhiệm vụ hải ngoại, 8 hang ổ hoang dã và truyền thuyết kỳ ngộ dạo chơi; nâng cấp Linh Chu, sự kiện hải hành và khế ước thương mại liên lục địa; chi nhánh tông môn hải ngoại, đại hội tranh tài liên châu, sự kiện vùng miền và hồi kết phi thăng.',
        'Giao Diện & Đa Ngôn Ngữ: i18n hoàn chỉnh vi/en/zh cùng bộ chọn ngôn ngữ ở màn hình bắt đầu; Hero HUD và Bazaar Shelf phong cách Torn dùng chung ui-kit; cây Khí Mạch phong cách PoE có ngăn hoàn tác; tích hợp @kzxl/zerojs v0.8.0; 16 tranh thủy mặc riêng cho huyền cảnh và cổng Liệt Phùng; hợp nhất kỹ năng thụ động và sinh hoạt vào self.arts, mở đường học giám định trực tiếp.'
      ]),
      fixed: Object.freeze([
        'Khôi phục tính tất định khi mô phỏng ngày (30×1 === 1×30) trên ủy thác, cổng Liệt Phùng, tương tác NPC và rngState.',
        'Chuyển previewCommand của maritime-trade và sect-expansion thành mô tả không ném lỗi, vẫn giữ nguyên chốt kiểm tra khi thực thi; bổ sung bảo vệ state null cho passive-skills-overview.',
        'Đồng bộ số liệu cũ 132/51 thành 164/64 trên HTML và cả 3 bộ ngôn ngữ.',
        'Bổ sung 7 module JavaScript và modal còn thiếu vào importmap của index.html, đồng bộ phiên bản ?v=87; thêm kiểm tra DOM null trong app.js.'
      ])
    })
  }),
  Object.freeze({
    version: '1.6.0', date: '2027-01-02', titleVi: 'Đại Tu Giao Diện Game Wave C & DOM An Toàn',
    summaryVi: 'Hoàn tất đợt nâng cấp giao diện game thủy mặc Wave C cho Trừ Yêu, Danh Lam / Dị Vật và Nhật Trình, đồng thời loại bỏ hoàn toàn gán chuỗi HTML trực tiếp khỏi toàn bộ mã trình duyệt public/js/.',
    categories: Object.freeze({
      added: Object.freeze([
        'Wave C Game-UI Decks (game-ui-decks.js, game-ui-decks.css): Bảng Truy Nã Yêu Vương (BountyBoard), Tập Ảnh Sưu Tầm Danh Lam & Dị Vật (CollectionAlbum) và Cuộn Sớ Đạo Lộ Tân Thủ / Nhân Quả / Đạo Đồ (QuestScroll) gắn vào màn Trừ Yêu, Phong Vân & Niên Giám và Nhật Trình.',
        'Kiểm tra tự động cấm gán chuỗi HTML trực tiếp (no-inner-html.test.mjs): quét đệ quy toàn bộ public/js/ để giữ mã trình duyệt thuần DOM.'
      ]),
      changed: Object.freeze([
        'Loại bỏ toàn bộ thao tác gán chuỗi HTML trong app.js (chuyển DOCK_ICONS sang createElementNS SVG), screen-renderer.js, city-inspector.js, map-inspectors.js và 3 modal (breakthrough-modal.js, place-npc-modals.js, utility-modals.js).',
        'Đồng bộ cache-bust asset trong index.html lên ?v=77 và liên kết game-ui-decks.js / game-ui-decks.css.'
      ])
    })
  }),
  Object.freeze({
    version: '1.5.2', date: '2027-01-02', titleVi: 'Cộng Hưởng Đạo Lữ & Sớ Thiên Cơ',
    summaryVi: 'Nối trực tiếp hiệu ứng thụ động của Đạo Lữ 3.0 vào Chiến Lực, Bế Quan, Đột Phá và phòng thủ Động Phủ; nâng cấp màn Thiên Cơ & Thư Tín sang giao diện sớ giấy thủy mặc, lưới truyền âm phù và phong thư niêm sáp.',
    categories: Object.freeze({
      added: Object.freeze([
        'Nối passive Đạo Lữ 3.0 vào engine: cộng Chiến Lực (companionBonus trong bảng phân tích chiến lực), cộng Tu Vi & giảm Tâm Ma khi bế quan, cộng Hộ Kiếp (companionShieldMod) khi đánh giá đột phá, cộng phòng thủ Động Phủ khi chịu yêu triều và tăng tuyến tính bondXp / hảo cảm mỗi ngày cho đạo lữ cư trú.',
        'Tăng bondXp tất định khi tương tác trực tiếp với Đạo Lữ (song tu +30 và tăng dualCount, tặng thọ nguyên đan +15, trao tín vật +25, gửi thư +5 sau khi kiểm tra giới hạn ngày).',
        'Wave B3 UI (parchment-dossier.js, parchment-dossier.css): thẻ Sớ Thiên Cơ (OmenScroll), lưới Truyền Âm Phù (SpySealGrid) và Phong Thư Niêm Sáp (SealedLetters) gắn vào màn Thiên Cơ & Thư Tín.'
      ]),
      changed: Object.freeze([
        'Đồng bộ cache-bust asset trong index.html lên ?v=76 và liên kết parchment-dossier.js / parchment-dossier.css.'
      ])
    })
  }),
  Object.freeze({
    version: '1.5.1', date: '2027-01-01', titleVi: 'Khóa Vị Trí Nhân Duyên & Đạo Lữ 3.0',
    summaryVi: 'Khóa chặt hành động theo vị trí giữa thư tín, hộ pháp, đại kiếp và quyết đấu để chặn thao tác từ xa phi lý; mở rộng Đạo Lữ 3.0 với Bậc Duyên Phận, Động Phủ Song Tu, Hộ Kiếp/Chiến Lực và giao diện Động Phủ Bạn Đạo thủy mặc.',
    categories: Object.freeze({
      added: Object.freeze([
        'Bộ kiểm tra vị trí/phiên dùng chung (presence-guards.js): khóa hộ pháp độ kiếp, nghênh chiến đại kiếp, nhận hẹn gặp/giải cứu/tỉ thí ngoài thành khi khác thành hoặc đang có phiên hoạt động.',
        'Đạo Lữ 3.0 (companion/sanctuary.js): 4 Bậc Duyên Phận (Sơ Kết → Tri Kỷ → Sinh Tử → Đồng Tâm), Động Phủ Song Tu (cư trú cộng hưởng Tu Vi, phòng thủ Động Phủ), bonus Chiến Lực / Hộ Kiếp / Tu Vi có trần an toàn và Bộ Sưu Tập Tín Vật.',
        'Thẻ Động Phủ Bạn Đạo thủy mặc (companion-sanctuary-card.js, companion-sanctuary.css) gắn vào màn Gia Tộc & Đạo Lữ kèm lệnh companion:toggle_abode.'
      ]),
      fixed: Object.freeze([
        'Tách rõ hành động từ xa (đàm đạo, tặng lễ, tiếp tế, gọi ân tình, hòa giải, nhận quà thư, giao dịch thư) và hành động trực tiếp cùng thành (gặp gỡ, tặng đan, học tuyệt kỹ, kết bái, chiêu mộ, hộ pháp, quyết đấu tử địch) kèm gợi ý "Cần tới <thành>" và focusCityId.',
        'Chuẩn hóa đọc/ghi lineage.bonds dạng mảng và object cũ trong companion/actions.js và companion/core.js; sửa thông báo lỗi trùng tên thành khi nghênh chiến đại kiếp.',
        'Đồng bộ cache-bust asset lên ?v=75.'
      ])
    })
  }),
  Object.freeze({
    version: '1.5.0', date: '2027-01-01', titleVi: 'Khí Đồ Huyền Mạch, Đồ Phổ Săn Lùng & Sinh Tồn',
    summaryVi: 'Nâng cấp toàn diện giao diện game thủy mặc (Khí Đồ SVG, Bách Nghệ emblem, Huyền Cảnh Gate Deck, Động Phủ Diorama), đưa Đồ Phổ / Đan Phương thành vật phẩm thật trong túi, bỏ nút Tĩnh tọa miễn phí, thêm Hạ trại ngoài thành và đại tu Tiền Tố / Hậu Tố trang bị T1–T5.',
    categories: Object.freeze({
      added: Object.freeze([
        'Chu Thiên Khí Đồ SVG tương tác (qi-meridian-graph.js): sơ đồ Nhâm/Đốc/Xung, Đan Điền radiogroup, tab chọn huyệt kèm xem trước delta trực tiếp, chọn mạch Hội Tụ và tôi mạch Dị Hỏa.',
        'Đồ Phổ / Đan Phương vật lý thật trong Hành Trang (ID 1001–1051, trọng lượng 0, luôn mang theo khi di chuyển/thần hành, không lộ ra chợ thường). Công thức T0 mua tại Bách Nghệ; T1–T4 bắt buộc săn yêu, bí cảnh, Liệt Phùng hoặc kỳ ngộ.',
        'Hệ thống Hạ trại ngoài thành (camp:rest): hồi giới hạn HP/mệt/linh khí trong 1 ngày kèm xác suất tập kích tất định (giảm nhờ hộ vệ, linh thú và hậu tố ambush_guard).',
        'Tiền Tố (Thiên Văn) / Hậu Tố (Địa Văn) T1–T5 (crafting-affixes.js): ngân sách độc lập theo phẩm cấp, nhóm loại trừ trùng, giới hạn ô trang bị, khóa/tẩy theo mặt/thăng bậc/trừ văn và mod giảm mệt & chống tập kích.',
        'Giao diện game mới: Realm Gate Deck cho Huyền Cảnh, Abode Diorama cho Động Phủ (linh điền, linh mạch, trận bàn) và SVG station emblem + chip nguyên liệu/nơi tìm trên thẻ Bách Nghệ.'
      ]),
      changed: Object.freeze([
        'Loại bỏ hoàn toàn nút Tĩnh tọa miễn phí (#btn-rest) và phím tắt R khỏi thanh nhanh để cân bằng với Khách Điếm, Y Quán và đan dược.',
        'Tăng hiệu quả giảm mệt của trà linh, cơm lam và Thanh Tâm Đan (bamboo_dew_tea, mist_spirit_tea, brewed_dew_tea, brewed_mist_tea, clear_mind_pill).',
        'Hành Trang thêm chip Đồ phổ và mục xem chi tiết công thức; Bách Nghệ hiển thị số quyển đang mang và bỏ ký tự cảnh báo trang trí.',
        'Đồng bộ cache-bust asset lên ?v=74 và sửa hoàn toàn hiển thị công thức bị thiếu source drop.'
      ])
    })
  }),
  Object.freeze({
    version: '1.4.0', date: '2027-01-01', titleVi: 'Tích Hợp Thực Chiến Trận Bàn & Kinh Tế',
    summaryVi: 'Nối hoàn chỉnh Trận Bàn, Thu Yêu Tài Linh Thú và Tín hiệu Cầu–Cung vào Động Phủ, Phường Thị và nhịp ngày.',
    categories: Object.freeze({
      added: Object.freeze([
        'Động Phủ hiển thị mục Trận Bàn Tiêu Hao (chế/triển khai 4 trận đồ, theo dõi thời hạn) và mục Thu Yêu Tài Linh Thú (tự ẩn khi chưa có linh thú).',
        'Phường Thị hiển thị bảng Tín Hiệu Cầu–Cung Thành Trấn chỉ đọc (mức cầu từng nghề, độ khan hiếm, chỉ báo giá thị trường).',
        'Route lệnh breed:harvest:<beastId> và breed:demand qua SimEngine.'
      ]),
      changed: Object.freeze([
        'Tích hợp tickCityEconomyDay trực tiếp vào vòng lặp ngày của engine.js (giữ nguyên chuẩn 30×1 = 1×30, không chạm rngState).',
        'Áp dụng bonus phòng thủ từ Hộ Sơn Trận / Phong Ma Trận trực tiếp vào applyAbodeThreat.'
      ])
    })
  }),
  Object.freeze({
    version: '1.3.0', date: '2027-01-01', titleVi: 'Trận Bàn, Linh Thú & Thế Giới Độc Lập',
    summaryVi: 'Hoàn thiện chuỗi liên kết Trận Pháp, vòng thu yêu tài từ Linh Thú và nền tảng World-First Pha 3–4.',
    categories: Object.freeze({
      added: Object.freeze([
        'Trận Bàn tiêu hao (formations.js): 4 trận đồ Tụ Linh, Hộ Sơn, Trừ Tà, Phong Ma tiêu thụ phù lục + tinh hạch/khoáng + yêu tài + linh khí, thưởng XP Thiên Cơ Trận Minh và triển khai có thời hạn.',
        'Vòng Nuôi Thú thu Yêu Tài (profession-economy.js): 8 loài linh thú gắn nguyên liệu hiếm có hồi chiêu 7 ngày, thưởng XP Bách Thảo Linh Nông Hội và tín hiệu cầu–cung nguyên liệu theo thành trấn.',
        'Nền tảng World-First Pha 3–4: facade chỉ đọc hợp nhất nhân vật actors.js (danh nhân + NPC động) và kho cung–cầu thành trấn city-economy.js theo cơ chế LOD tất định.'
      ]),
      balanced: Object.freeze([
        'Giới hạn an toàn cho hiệu ứng trận bàn (exp <= +25%, thủ động phủ <= +30%, hộ tâm <= 20, chiến lực <= +12).',
        'Giới hạn thu yêu tài tối đa 3 lần/ngày và cần thiện cảm thú >= 15; đạo lộ Ngự Thú / bậc 3 nhận gấp đôi.'
      ])
    })
  }),
  Object.freeze({
    version: '1.2.0', date: '2027-01-01', titleVi: 'Liên Minh Nghề & Khởi Sinh Tân Thủ',
    summaryVi: 'Mở thao tác giám định trực tiếp trong Hành Trang, khóa chặt liên kết nghề và chống lặp thôn tân thủ.',
    categories: Object.freeze({
      added: Object.freeze([
        'Hành Trang hiển thị nút Khai mở / Đấu giá kín cho 8 Vật Lạ Phủ Bụi và nút Tự giám định / Thuê giám định cho vật phẩm Hiếm trở lên (không lộ đặc tính ẩn trước khi soi).',
        'Hàm tổng hợp chỉ đọc getProfessionSynergySummary kết nối thu hái, luyện đan, rèn khí, trận pháp và giám bảo.',
        'Nhãn tiếng Việt cho 5 nghề trong bảng ủy thác khách cầu nghệ và thư mời tìm giám bảo sư.'
      ]),
      balanced: Object.freeze([
        'Giá bán trực tiếp cho NPC nhân đúng hệ số giá sau giám định (giữ nguyên ×1 khi chưa giám định).',
        'Bách Thảo Linh Nông Hội (gatherer_guild) khớp thêm đạo lộ alchemy và forging để thưởng XP ×1.5 với nghề tiêu thụ nguyên liệu.'
      ]),
      fixed: Object.freeze([
        'Chống lặp thôn tân thủ liên tiếp khi tạo bản lưu mới (loại trừ thôn vừa khởi đầu trước đó).',
        'Luân hồi tái sinh chuyển người chơi sang một thôn tân thủ ngẫu nhiên khác thay vì giữ nguyên thành cũ.',
        'Xóa chữ mặc định tĩnh Thanh Ngưu Thôn trên HTML trước khi nạp dữ liệu bản lưu.',
        'Dọn mục tiêu seek_craft của NPC đã tử vong hoặc đích đến không hợp lệ.'
      ])
    })
  }),
  Object.freeze({
    version: '1.1.0', date: '2027-01-01', titleVi: 'Thiên Kiếp & Thế Giới Tự Chủ',
    summaryVi: 'Mở rộng đột phá, NPC tự chủ và chiều sâu thế giới.',
    categories: Object.freeze({
      added: Object.freeze([
        'Nghi thức Xung Kích Đột Phá: bảng tỉ lệ minh bạch, tối đa 2 đan phụ trợ, khóa đan dược lực yếu và cảnh báo lãng phí; thiêu đốt thọ nguyên vĩnh viễn, chọn cầu phẩm và tranh nền thủy mặc thiên kiếp.',
        'NPC chủ động theo đuổi theo sở thích giới tính (opposite mặc định, any, same), kiểm tra sinh tử, thành trì, hảo cảm, cảnh giới, thù oán và hồi chiêu; tặng lễ từ 35 điểm, tỏ tình từ 60 điểm.',
        '8 Vật Lạ Phủ Bụi mã 115–122 thuộc phân loại Vật lạ (kèm bộ 8 biểu tượng thủy mặc và tên Hán tự): bày bán ẩn danh, giám định hoặc gột bụi bằng linh khí để lộ bí mật, có thể đấu giá nguyên trạng.',
        'Nghề Giám Bảo Sư liên kết: giám định có chọn lọc cho vật phẩm Hiếm/Cực Phẩm/Thần Phẩm, vật lạ và dị bảo (tự giám định hoặc thuê NPC giám định), thống nhất điểm thẩm định, mở nhánh danh vọng thứ 5 (appraisal) để NPC tìm đến nhờ giám định.',
        'Chiều sâu thế giới: 12 chuỗi nhiệm vụ liên kết manh mối bản đồ, hai bí cảnh bậc 5 Vĩnh Dạ Đế Uyên và Vũ Xà Thiên Khư, Động Phủ cấp 4–5 xúc tác Lôi Tinh Hạch, vòng xoay đại hội ra ngoại lục và 5 bậc danh vọng rèn/đan/giám định (VIP đấu giá từ 70).'
      ]),
      balanced: Object.freeze([
        'Giới hạn cộng dồn tốc độ bế quan ở +250% (tối đa 3.5x) và hiển thị cảnh báo nhịp tu luyện.',
        'Neo độ khó Khe Nứt và Săn Bắt theo dangerLevel thành trấn, giữ an toàn tân thủ bậc E/D.',
        'Gia giảm thiệt hại phòng thủ Động Phủ tối đa +30% từ môn khách còn sống đang trấn thủ.'
      ]),
      fixed: Object.freeze([
        'Đồng bộ nhịp đồng hồ thế giới theo ngày (30×1 = 1×30) cho đấu giá, đại hội tỷ thí và khe nứt không gian.',
        'Chuẩn hóa bất biến tự chủ STD-1..5: NPC tử vong không dọn khe nứt hay tính phòng thủ; manh mối quá hạn làm mới 2 lần rồi lưu trữ (stalled_archived); sửa hồi chiêu đầu của đơn chế tạo NPC và đi qua sổ cái linh thạch thực.',
        'Chuẩn hóa getActiveMapClues thành thao tác chỉ đọc, không ghi trạng thái.'
      ])
    })
  }),
  Object.freeze({
    version: '1.0.0', date: '2026-12-31', titleVi: 'Nền Tảng Nhân Sinh & Huyền Lục',
    summaryVi: 'Hoàn thiện nền tảng nhân sinh, thám hiểm và di vật.',
    categories: Object.freeze({ added: Object.freeze([
      'Đạo Lữ 2.0 với 3 thẻ, thư tâm tình có tranh nền và đan dược thọ nguyên.',
      'Du ngoạn và Thám hiểm 2.0, dân số NPC động 4 tầng tông môn cùng cung bậc sinh lão bệnh tử.',
      'Thần Binh NPC và Cổ Mộ Di Vật: NPC tự rèn/luyện đan vào Thần Binh Phổ chung, đấu giá ký gửi, tử vong thiên kiếp và Điện Vẫn Lạc.'
    ]) })
  }),
  Object.freeze({
    version: '0.5.0', date: '2026-11-10', titleVi: 'Đồng Bộ Đa Trụ Cột & Phát Hành Gốc',
    summaryVi: 'Phát hành nền tảng đa trụ cột với trải nghiệm Local-First.',
    categories: Object.freeze({ added: Object.freeze([
      'Tông môn riêng, triều đình, cân bằng thời gian theo ngày và kinh tế địa phương.',
      'Chuẩn hóa đa ngôn ngữ vi/en/zh và chế độ Local-First trên trình duyệt.'
    ]) })
  })
]);
