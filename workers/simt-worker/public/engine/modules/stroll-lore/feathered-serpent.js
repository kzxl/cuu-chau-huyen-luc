export default {
  continent: 'feathered_serpent',

  relics: [
    {
      code: 'feathered_serpent_rain_jade_scale',
      nameVi: 'Vảy Ngọc Biết Mưa',
      loreVi: 'Một mảnh vảy xanh lục rụng từ tháp Vũ Xà, mỏng như móng tay. Trời hanh nó xám đục như đá cuội, nhưng nửa canh giờ trước cơn mưa, nó tự ánh lên và ấm dần trong lòng bàn tay, như nhắc người giữ mau tìm chỗ trú.'
    },
    {
      code: 'feathered_serpent_three_stone_bola',
      nameVi: 'Dây Ném Ba Hòn Đá',
      loreVi: 'Ba hòn cuội bọc da thuộc, nối bằng ba sợi dây bện lông ngựa. Kỵ sĩ đồng cỏ gió dùng nó quấn chân ngựa hoang mà không làm ngựa đau. Sợi dây còn ám mùi khói củi và mỡ nướng, giặt bao lần cũng không phai.'
    },
    {
      code: 'feathered_serpent_open_knot_bundle',
      nameVi: 'Chùm Dây Thắt Nút Để Ngỏ',
      loreVi: 'Một chùm dây lông linh đà nhuộm đỏ, vàng, nâu, mỗi sợi thắt nút cao thấp khác nhau như một trang sổ không chữ. Nút cuối cùng cố ý để ngỏ; người tặng dặn chỉ thắt nó khi ngươi tìm được nơi mình muốn quay về.'
    },
    {
      code: 'feathered_serpent_pink_moon_paddle',
      nameVi: 'Mái Chèo Khắc Trăng Hồng',
      loreVi: 'Mái chèo gỗ nhẹ, cán mòn bóng vì tay người, lưỡi chèo khắc một vầng trăng tô phấn hồng đã phai. Thả xuống nước, nó luôn xoay đầu về phía có cá heo hồng, dù đêm tối hay nước đục ngầu.'
    },
    {
      code: 'feathered_serpent_gull_feather_two_skies',
      nameVi: 'Lông Hải Âu Hai Đầu Trời',
      loreVi: 'Chiếc lông xám trắng dài hơn gang tay, gốc buộc một sợi chỉ đỏ của phương Nam và một sợi chỉ lam của phương Bắc. Loài hải âu này mỗi năm bay từ đầu trời này sang đầu trời kia, mang tin của những người chưa từng gặp mặt.'
    },
    {
      code: 'feathered_serpent_salt_carved_with_stars',
      nameVi: 'Khối Muối Khắc Chòm Sao',
      loreVi: 'Khối muối trắng đục to bằng nắm tay, mặt trên khắc chi chít chấm nhỏ thành các chòm sao phương Nam. Chạm lưỡi thì mặn chát, nhưng đặt dưới trăng, các chấm khắc lấp lánh như sao thật vừa rơi xuống.'
    }
  ],

  tales: [
    {
      code: 'feathered_serpent_parrot_half_map',
      titleVi: 'Con Vẹt Thuộc Nửa Tấm Bản Đồ',
      cityId: 101,
      textVi: 'Quán Rượu Mắt Chột nồng mùi rượu mía và dây thừng ẩm. Trên xà nhà, một con vẹt đỏ đuôi xanh cứ cách một chén lại rao khàn khàn: «Ba bước về phía cây dừa cụt, đào dưới cái mỏ neo gãy… à không, dưới cái nồi!». Bọn hải tặc cười ồ, nhưng ngươi để ý gã chủ quán mỗi lần nghe nó cất giọng lại tái mặt đi một chút. Có kẻ đã dạy nó thuộc lòng một bí mật, rồi bỏ nó lại đây.',
      choices: [
        {
          label: 'Mua con vẹt về nuôi',
          hintVi: 'Tốn ít linh thạch, có khi chỉ rước về một con chim lắm mồm.',
          okVi: 'Gã chủ quán nhận linh thạch nhanh như sợ ngươi đổi ý. Suốt đêm con vẹt lải nhải bên gối, gần sáng nó buột ra một câu mới: tên một doi cát ở Bãi Kho Báu. Ngươi ra đó lúc nước ròng, đào dưới chiếc nồi đồng thủng, thấy một túi linh thạch mốc meo và mảnh giấy ghi: «Trả công ai chịu nuôi con Đỏ.»',
          gains: ['coin', 'mercy'],
          cost: 'coin'
        },
        {
          label: 'Dỗ vẹt nói hết câu',
          hintVi: 'Cần kiên nhẫn và một nắm hạt khô; vẹt mà ghét ai thì mổ rất đau.',
          okVi: 'Ngươi bóc từng hạt lạc, huýt sáo theo nhịp con vẹt ưa. Đến hạt thứ mấy chục, nó nghiêng đầu, nói một mạch đoạn còn thiếu bằng giọng y hệt một lão thuyền trưởng đã khuất. Mấy tay hải tặc nghe xong im bặt, rồi nâng chén mời ngươi như mời người cùng thuyền.',
          gains: ['renown', 'insight'],
          check: { attr: 'com', level: 'normal' },
          failVi: 'Con vẹt ăn sạch nắm hạt, xù lông, rồi gọi ngươi bằng một cái tên khó nghe nó học được ở bến cảng. Cả quán cười rung bàn. Sáng hôm sau, nửa vịnh đã biết đến ngươi qua cái biệt danh ấy.'
        },
        {
          label: 'Hỏi riêng gã chủ quán',
          hintVi: 'Gã biết chuyện, nhưng gặng hỏi người đang sợ thì dễ chuốc oán.',
          okVi: 'Ngươi đợi quán vãn, rót cho gã một chén. Gã thú nhận con vẹt là của người anh em đã chìm thuyền ngoài Pháo Đài San Hô; gã không dám đào kho báu, vì đào lên là phải tin anh mình không về nữa. Hai người ngồi đến khi đèn dầu cạn, và gã nhờ ngươi hứa rằng con Đỏ sẽ không bị bán cho ai.',
          gains: ['rest']
        }
      ]
    },
    {
      code: 'feathered_serpent_floating_field_at_midnight',
      titleVi: 'Thửa Ruộng Nổi Trôi Lúc Nửa Đêm',
      cityId: 103,
      textVi: 'Gần canh ba, ngươi đứng trên cầu gỗ Ruộng Nổi Hoa thì thấy một thửa ruộng kết bằng bùn và rễ cây lững lờ trôi ra giữa hồ. Trên đó, cúc vạn thọ vàng rực, và một bà lão đang ngủ say bên chiếc giỏ mây. Cọc liễu buộc thửa ruộng đã mục gãy. Hồ đêm rộng mênh mông, phía xa là luồng nước xiết chảy về cửa cống đế đô.',
      choices: [
        {
          label: 'Lội ra kéo thửa ruộng về',
          hintVi: 'Nước lạnh, bùn sâu; kéo được thì bà lão bình an.',
          okVi: 'Bùn hồ ngập đến ngực, rễ cây quấn lấy chân ngươi như những bàn tay. Ngươi nghiến răng kéo dây cỏ từng chút một, cho đến khi thửa ruộng chạm cầu. Bà lão tỉnh dậy, chẳng chút hốt hoảng, chỉ nhét vào tay ngươi một nắm gạo linh điền thơm mùi bùn non: «Ruộng nhà ta hay đi chơi đêm lắm.»',
          gains: ['goods', 'mercy'],
          itemId: 1,
          cost: 'effort',
          check: { attr: 'con', level: 'normal' },
          failVi: 'Ngươi lội được nửa đường thì chuột rút, phải bám cọc mà thở. Thửa ruộng trôi xa dần. May sao một chiếc xuồng tuần đêm đi ngang, móc được dây kéo về. Bà lão bình an, còn ngươi run cầm cập trên cầu đến sáng, chẳng ai nhớ ra mà cảm ơn.'
        },
        {
          label: 'Gõ mõ gọi cả xóm thuyền',
          hintVi: 'Đông người thì chắc, nhưng tiếng ồn có thể khiến bà lão hoảng mà ngã xuống nước.',
          okVi: 'Ngươi gõ mõ trên cầu. Đèn lồng lần lượt thắp sáng, xuồng con lao ra như đàn vịt. Người ta quăng sào, kéo thửa ruộng về trong tiếng cười rộn rã, còn bà lão vẫn ngáy đều. Sáng hôm sau cả xóm truyền nhau chuyện vị khách lạ gác đêm giùm Ruộng Nổi Hoa.',
          gains: ['renown']
        },
        {
          label: 'Chèo xuồng lặng lẽ theo sau',
          hintVi: 'Hồ đêm có lẽ biết đường; mà cũng có lẽ không.',
          okVi: 'Ngươi thuê một chiếc xuồng nhỏ, lặng lẽ bám theo. Thửa ruộng không trôi về cống mà vòng qua những đảo hoa, dừng trước một miếu tổ linh phủ rêu. Bà lão tỉnh dậy, thắp một nén nhang, kể rằng đêm nay là giỗ chồng bà, và năm nào ruộng cũng tự tìm đến đây. Ngươi chèo về khi trời hửng, lòng nhẹ lạ thường.',
          gains: ['rest', 'insight']
        }
      ]
    },
    {
      code: 'feathered_serpent_shadow_on_salt_mirror',
      titleVi: 'Cái Bóng Đi Ngược Trên Mặt Gương',
      cityId: 106,
      textVi: 'Sau cơn mưa, Mặt Gương Trời phẳng lặng đến mức ngươi không biết mình đang đứng trên muối hay trên mây. Ngươi bước sang trái, cái bóng dưới chân lại bước sang phải. Rồi nó dừng, giơ tay chỉ về phía tây bắc, nơi xưa kia những đoàn lạc đà muối đi mà không trở lại. Mấy người cào muối gần đó vội thu cào, lặng lẽ quay lưng như thể chưa từng thấy gì.',
      choices: [
        {
          label: 'Đi theo hướng bóng chỉ',
          hintVi: 'Bóng dẫn đi đâu không ai biết; lòng không vững dễ lạc giữa trời và đất.',
          okVi: 'Ngươi bước mãi trên gương trời, mây trôi dưới gót. Đến chỗ bóng dừng, ngươi cúi xuống, thấy một khối muối bị vùi, mặt trên khắc chấm như sao. Quanh đó là dấu móng lạc đà đã hóa đá muối, tất cả cùng quay về một hướng: rất xa, qua biển lớn, về những ốc đảo cát vàng.',
          gains: ['insight'],
          check: { attr: 'wil', level: 'hard' },
          failVi: 'Đi được một quãng, ngươi không còn phân biệt đâu là trời đâu là đất. Đầu choáng váng, ngươi ngồi bệt xuống muối, nhắm mắt đến khi gió hong khô mặt gương. Mở mắt ra, cái bóng đã ngoan ngoãn nằm dưới chân, và ngươi chỉ cách Quán Trọ Muối trăm bước.',
          trace: 'feathered_serpent_camel_prints_turned_salt'
        },
        {
          label: 'Hỏi chuyện người cào muối',
          hintVi: 'Họ biết mà sợ nói; gặng quá thì họ sẽ đề phòng người lạ.',
          okVi: 'Một chàng trai trẻ ngập ngừng kể: cứ mười năm, bóng người trên gương lại chỉ về một phía, ai đi theo thì trở về với đôi mắt như đã nhìn thấu bầu trời. Ông nội anh từng đi, và từng nói về một thành cát xa xôi. Anh tặng ngươi một túi muối kết tinh như sao, dặn rắc quanh chỗ ngủ cho bóng khỏi bỏ đi.',
          gains: ['goods'],
          itemId: 4,
          trace: 'feathered_serpent_camel_prints_turned_salt'
        },
        {
          label: 'Giẫm mạnh lên cái bóng',
          hintVi: 'Phá ảo ảnh bằng sức; gương vỡ rồi thì chẳng còn gì để hiểu.',
          okVi: 'Ngươi dậm chân. Nước muối bắn tung, mặt gương vỡ thành nghìn mảnh trời lấp lánh. Cái bóng tan đi, rồi hiện lại đúng chỗ, bước theo ngươi như mọi cái bóng khác. Khí huyết trong người sôi lên lạ thường, như vừa thắng một ván cờ mà không rõ đối thủ là ai.',
          gains: ['qi']
        }
      ]
    },
    {
      code: 'feathered_serpent_fire_answering_north',
      titleVi: 'Ngọn Lửa Đáp Lời Từ Phương Bắc',
      cityId: 107,
      textVi: 'Người gác Hải Đăng Cuối Cùng là một bà già tóc bạc buộc bằng dây rong biển. Đêm nào bà cũng nhóm lửa, rắc bột đá lam cho ngọn lửa đổi màu. Bà bảo suốt bốn mươi năm, bà trò chuyện với một người ở tận đầu bắc thế gian, nhờ những con hải âu bay đi bay về. Đêm qua, con chim cuối cùng trở về mà không mang thư, chân chỉ buộc một sợi chỉ lam.',
      choices: [
        {
          label: 'Viết thư thay bà',
          hintVi: 'Lời phải đủ sức vượt cả trời biển; viết vụng thì chim chẳng chịu bay.',
          okVi: 'Ngươi ngồi bên lửa, nghe bà kể về người bạn chưa từng gặp: một người canh lửa giữa băng tuyết, trời đêm rủ những dải sáng xanh. Ngươi viết, đọc lại, bà gật đầu. Con hải âu ngậm thư vỗ cánh về phương bắc. Bà nhét vào tay ngươi một chiếc lông xám: «Nếu chim không về nữa, cậu đi thay ta.»',
          gains: ['insight'],
          check: { attr: 'int', level: 'normal' },
          failVi: 'Ngươi viết rồi xóa, chữ cứ khô cứng như đá. Con hải âu mổ vào tờ giấy rồi rúc đầu vào cánh ngủ. Bà già cười khục khặc, bảo thư hay phải viết bằng gió chứ không bằng mực, rồi đuổi ngươi xuống ngủ dưới chân tháp.',
          trace: 'feathered_serpent_blue_thread_on_gull'
        },
        {
          label: 'Giữ lửa giúp bà một đêm',
          hintVi: 'Gió eo biển dữ, củi ướt; đổi lại bà có được một giấc ngủ yên.',
          okVi: 'Gió từ Sông Băng Gãy thổi xuống, ngọn lửa ba lần suýt tắt. Ngươi che bằng vạt áo, thổi bằng hơi thở, rắc bột đá lam cho lửa xanh như mắt mèo. Gần sáng, nơi chân trời phía bắc có một chấm sáng chớp lên đáp lại, nhỏ như sao. Bà già thức dậy, nhìn ngươi rất lâu, rồi nói cho ngươi tên chốn ấy.',
          gains: ['mercy'],
          cost: 'effort',
          trace: 'feathered_serpent_blue_thread_on_gull'
        },
        {
          label: 'Mua lại số bột đá lam',
          hintVi: 'Bột hiếm, ra chợ bán được giá; nhưng thiếu nó, lửa trên tháp chẳng còn đổi màu.',
          okVi: 'Bà già nhìn túi linh thạch, rồi nhìn ngọn lửa. «Lấy đi. Ta già rồi, chẳng đợi được nữa.» Ngươi ôm túi bột xanh xuống dốc, sau lưng ngọn lửa trên tháp vàng lại như lửa trại thường. Ở chợ trấn người ta trả ngươi hậu hĩnh, nhưng đêm ấy ngươi trằn trọc mãi không ngủ được.',
          gains: ['greed'],
          cost: 'coin'
        }
      ]
    },
    {
      code: 'feathered_serpent_two_star_calendars',
      titleVi: 'Hai Cuốn Lịch Sao Cãi Nhau',
      textVi: 'Giữa {place}, hai lão học giả trải hai tấm da hươu vẽ đầy vòng tròn lồng nhau, cãi đến đỏ mặt. Một lão quả quyết vòng lịch hai trăm sáu mươi ngày sẽ khớp với vòng lịch năm đúng vào đêm sao Hôm mọc sớm; lão kia gân cổ bảo đêm ấy đã qua từ ba hôm trước. Đám đông hóng chuyện bắt đầu đặt cược bằng hạt đậu linh.',
      choices: [
        {
          label: 'Tự tính lại hai vòng lịch',
          hintVi: 'Tính đúng thì cả hai lão phục; tính sai thì thành trò cười giữa phố.',
          okVi: 'Ngươi mượn một nắm đậu, xếp thành hai vòng trên đất, đếm đi đếm lại dưới nắng. Hóa ra cả hai cùng đúng: một lão đổi ngày lúc mặt trời mọc, lão kia lúc mặt trời lặn. Hai lão ngớ người, rồi ôm nhau cười, mời ngươi chép cách tính ấy vào lề cuốn lịch của họ.',
          gains: ['insight', 'renown'],
          check: { attr: 'int', level: 'hard' },
          failVi: 'Đậu lăn lung tung, đếm đến vòng thứ ba thì ngươi rối. Một đứa trẻ bán nước mía đứng xem chỉ ra chỗ ngươi nhầm, rõ như ban ngày. Đám đông vỗ tay cho đứa trẻ. Hai lão học giả, lần đầu tiên trong ngày, đồng ý với nhau một điều: ngươi tính dở.'
        },
        {
          label: 'Đặt cược theo lão râu bạc',
          hintVi: 'Một canh bạc nhỏ; được thua tùy trời, và tùy cái đầu của lão.',
          okVi: 'Ngươi đặt một nắm linh thạch theo lão râu bạc. Chiều tối, cả phố lên đài ngắm sao, và sao Hôm quả nhiên mọc sớm như lão nói. Ngươi ôm về một túi đậu linh lẫn linh thạch, còn lão kia thề sẽ viết hẳn một bộ sách chỉ để mắng ngươi.',
          gains: ['coin'],
          cost: 'coin'
        },
        {
          label: 'Giảng hòa bằng nước đậu cay',
          hintVi: 'Không phân thắng bại; chỉ mong hai cái đầu già nguội lại.',
          okVi: 'Ngươi mua một bình nước đậu linh đánh bọt, cay nồng vị ớt, rót ra ba chén. Hai lão vừa uống vừa lườm nhau, rồi chẳng biết từ lúc nào đã quay sang cùng chê lịch của một học phái bên kia hồ. Ngươi ngồi nghe, thuộc được tên hai mươi ngày và những vị thần canh giữ chúng.',
          gains: ['rest', 'insight']
        }
      ]
    },
    {
      code: 'feathered_serpent_llama_refusing_to_walk',
      titleVi: 'Con Linh Đà Nhất Quyết Không Bước',
      textVi: 'Một con linh đà lông xoăn màu kem đứng chắn ngang {place}, cổ dài vươn cao, mắt lim dim đầy khinh khỉnh. Trên lưng nó chất lủng lẳng mấy bó len và hai vò sữa. Cô chủ, má đỏ hồng vì gió núi, đã năn nỉ suốt nửa canh giờ. Con vật chỉ đáp lại bằng cách nhổ nước bọt thẳng vào mặt bất kỳ ai dám bén mảng đến gần.',
      choices: [
        {
          label: 'Gỡ bớt hàng trên lưng nó',
          hintVi: 'Có lẽ nó chỉ đang than nặng; vác hộ thì mỏi vai cả buổi.',
          okVi: 'Ngươi gỡ ba bó len, vác lên vai mình. Con linh đà lắc mình một cái, ngửi tóc ngươi, rồi thong thả bước đi như chưa từng làm khó ai. Cô chủ cười ngặt nghẽo, suốt đường kể rằng bầy linh đà nhà cô đếm hàng trên lưng chẳng sai một bó, chở quá một bó là đứng lì.',
          gains: ['mercy'],
          cost: 'effort'
        },
        {
          label: 'Nhìn thẳng mắt nó, không chớp',
          hintVi: 'Thú núi nể kẻ không chớp mắt; chớp một cái là lãnh đủ.',
          okVi: 'Ngươi đứng yên, không chớp mắt. Con linh đà cũng đứng yên. Hai bên nhìn nhau như hai cao thủ trước trận. Cuối cùng nó khịt mũi, quay đầu bước đi. Người trong phố vỗ tay rào rào, có kẻ còn hỏi ngươi luyện tâm pháp gì mà đến linh đà cũng phải nể.',
          gains: ['renown'],
          check: { attr: 'wil', level: 'easy' },
          failVi: 'Ngươi chớp mắt đúng một lần. Thế là đủ. Một bãi nước bọt xanh lè, ấm và thơm mùi cỏ nhai dở, bay thẳng vào trán ngươi. Con linh đà bước đi ngay sau đó, vẻ mãn nguyện. Ngươi rửa mặt ba lần ở máng nước mà vẫn còn ngửi thấy mùi cỏ.'
        },
        {
          label: 'Mua lại vò sữa cho nhẹ gánh',
          hintVi: 'Ít linh thạch, đổi lấy sữa tươi và một con thú vui vẻ hơn.',
          okVi: 'Cô chủ bán vò sữa, rót luôn một bát mời ngươi uống tại chỗ. Sữa linh đà béo, hơi ngai ngái, nhưng uống xong hơi ấm lan khắp kinh mạch. Con linh đà thấy lưng nhẹ, khoan khoái gặm trụi chậu hoa trước cửa hàng bên cạnh, và ngươi chuồn đi trước khi chủ nhà kịp ra.',
          gains: ['qi'],
          cost: 'coin'
        }
      ]
    },
    {
      code: 'feathered_serpent_plume_head_in_ditch',
      titleVi: 'Đầu Rắn Lông Vũ Rơi Xuống Mương',
      textVi: 'Trẻ con ở {place} đang rước một con rắn lông vũ dài bằng ba căn nhà, kết bằng giấy vỏ cây và lông chim nhuộm xanh, để cầu mưa đầu mùa. Đến khúc quanh, đứa cầm đầu rắn trượt chân. Cái đầu rơi tõm xuống mương nước đục, con mắt ngọc giả trôi mất. Cả đoàn đứng sững, vài đứa đã mếu máo, vì người lớn dặn đầu rắn ướt trước khi trời mưa là điềm hạn.',
      choices: [
        {
          label: 'Lặn xuống mương tìm mắt ngọc',
          hintVi: 'Mương bẩn và sâu; tìm được thì buổi rước vẫn trọn vẹn.',
          okVi: 'Ngươi lặn ba lần, mò trong bùn giữa rễ cây và vỏ ốc, cuối cùng nắm được viên ngọc xanh. Bọn trẻ reo hò, lấy vạt áo lau đầu rắn, gắn lại mắt. Đoàn rước đi tiếp, ngươi lấm lem đi cuối, và vừa tới sân miếu thì mưa rơi lộp bộp, như ai đó trên trời cũng vừa nín khóc.',
          gains: ['renown'],
          cost: 'effort'
        },
        {
          label: 'Bảo rắn thần phải uống nước trước',
          hintVi: 'Một lời nói dối dễ thương; nói không khéo người lớn sẽ phật lòng.',
          okVi: 'Ngươi ngồi xổm, kể rằng rắn thần phải uống no nước thì mới đủ sức gọi mưa. Bọn trẻ mắt sáng rỡ, vớt đầu rắn lên giơ cao như chiến lợi phẩm. Một bà cụ đứng tựa cửa nghe được, bật cười, rồi gật gù bảo câu ấy còn hay hơn câu của người lớn nhiều.',
          gains: ['rest'],
          check: { attr: 'com', level: 'normal' },
          failVi: 'Ngươi vừa dứt lời thì ông thầy cúng của xóm bước ra, cau mày bảo ngươi đừng bịa điềm cho trẻ con. Bọn trẻ nhìn hai người lớn cãi nhau, khóc càng to. Buổi rước tan sớm, còn ngươi bị cả xóm nhìn bằng ánh mắt dè chừng.'
        },
        {
          label: 'Mua giấy gấp một đầu rắn mới',
          hintVi: 'Tốn ít linh thạch và cả buổi chiều; đầu mới chắc khó đẹp bằng.',
          okVi: 'Ngươi mua giấy vỏ cây ở hàng bên, xin lông chim của ông thợ làm quạt. Bọn trẻ xúm vào, mỗi đứa dán một chiếc lông theo ý mình. Cái đầu mới méo mó, mắt to mắt nhỏ, trông như con rắn đang cười. Bọn trẻ quý nó hơn cái cũ, và gọi nó bằng tên ngươi suốt mùa mưa năm ấy.',
          gains: ['mercy'],
          cost: 'coin'
        }
      ]
    },
    {
      code: 'feathered_serpent_jaguar_shadow_on_roof',
      titleVi: 'Bóng Báo Đốm Trên Mái Lá',
      textVi: 'Đêm ở {place} oi nồng, ếch nhái kêu như mưa rào. Ngươi ngẩng lên, thấy một con báo đốm nằm vắt trên mái lá, đuôi buông lủng lẳng, mắt vàng như hai viên hổ phách. Ngay dưới mái, một đứa bé đang ngủ trên võng ngoài hiên. Con báo không gầm, không động, chỉ nhìn ngươi, như đang chờ xem ngươi định làm gì.',
      choices: [
        {
          label: 'Bước chắn trước chiếc võng',
          hintVi: 'Đối mặt linh thú; đứng vững thì có danh, run chân thì mất mặt.',
          okVi: 'Ngươi bước tới, chân khí dồn về hai tay. Con báo đứng dậy, vươn vai, rồi nhảy sang mái nhà bên, nhẹ như lá rụng. Người cha đứa bé từ sau tấm rèm vội chạy ra, cúi đầu tạ ơn rối rít, rồi kể khắp xóm rằng vị khách lạ đã đứng chắn trước linh thú mà không lùi nửa bước.',
          gains: ['renown'],
          check: { attr: 'war', level: 'normal' },
          failVi: 'Ngươi vừa nhích chân thì con báo gầm một tiếng trầm như sấm dưới đất. Chân ngươi tự lùi hai bước trước khi đầu kịp nghĩ. Con báo nhìn ngươi đầy vẻ thất vọng, rồi uể oải bỏ đi. Đứa bé vẫn ngủ ngon lành, chỉ có ngươi mồ hôi đẫm lưng.'
        },
        {
          label: 'Ngồi xuống, lặng im nhìn lại',
          hintVi: 'Có khi nó chỉ đang canh giấc cho đứa bé; mà cũng có khi không.',
          okVi: 'Ngươi ngồi xuống bậc thềm, thở thật chậm. Con báo nhìn ngươi đến khi sao dời một quãng, rồi đứng dậy, khẽ liếm ngón tay đứa bé buông khỏi võng, và lặn vào rừng. Sáng ra, bà nội đứa bé nghe chuyện chỉ cười: con báo ấy canh nhà này từ đời ông cố, ai ngồi yên được với nó là người lòng tĩnh.',
          gains: ['rest', 'insight']
        },
        {
          label: 'Đập cửa đánh thức cả nhà',
          hintVi: 'Đứa bé chắc chắn an toàn, nhưng linh thú có thể phật ý.',
          okVi: 'Ngươi đập cửa ầm ầm. Cả nhà ùa ra với đuốc và nồi niêu. Con báo nhảy khỏi mái, nhưng trước khi biến vào bóng tối, nó quay lại nhìn ngươi một cái. Gia chủ cảm ơn ngươi, rồi lo lắng bày trái cây ra hiên tạ lỗi với «ông báo». Đêm đó, ngươi mơ thấy một đôi mắt vàng nhìn mình rất lâu.',
          gains: ['mercy']
        }
      ]
    },
    {
      code: 'feathered_serpent_cloak_missing_one_color',
      titleVi: 'Tấm Áo Lông Vũ Còn Thiếu Một Màu',
      textVi: 'Ở góc {place}, một cô thợ trẻ ngồi khâu dở tấm áo choàng lông vũ sư phụ để lại trước lúc mất: xanh lục của chim đuôi dài, đỏ của vẹt rừng, vàng của chim mỏ to. Chỉ còn khoảng ngực trống trơn. Theo lời dặn, chỗ ấy phải là lông chim ruồi ánh tía, thứ lông chỉ rụng khi chim đậu lên tay người nó tin. Cô đã ngồi chờ sang mùa hoa thứ ba.',
      choices: [
        {
          label: 'Ngồi im chờ chim ruồi cùng cô',
          hintVi: 'Phải bất động cả ngày dưới nắng; có khi chẳng con nào chịu đến.',
          okVi: 'Ngươi xòe tay, bôi chút mật hoa, ngồi im từ sáng đến chiều. Chân tê, lưng mỏi, mồ hôi chảy cay mắt. Khi nắng xiên, một chấm tía lao đến, đập cánh vo vo trên ngón tay ngươi, rồi bay đi để lại một chiếc lông bé xíu như vảy cá. Cô thợ nâng nó bằng hai tay, nghẹn ngào không nói nên lời.',
          gains: ['mercy', 'qi'],
          cost: 'effort'
        },
        {
          label: 'Khuyên cô thôi chờ chim',
          hintVi: 'Lời phải thật khéo; chạm vào nỗi nhớ sư phụ thì cô sẽ giận.',
          okVi: 'Ngươi nói có lẽ sư phụ dặn vậy chỉ để cô ở lại với nghề đủ lâu cho tay vững. Cô im lặng rất lâu, rồi gỡ một chiếc lông tía từ chiếc mũ cũ của sư phụ. Tấm áo xong trong đêm ấy. Sáng ra, cô tặng ngươi cuộn tơ linh óng như mây còn thừa sau mấy năm dệt.',
          gains: ['goods'],
          itemId: 3,
          check: { attr: 'pol', level: 'normal' },
          failVi: 'Ngươi mới nói được nửa câu, cô đã cúi đầu khâu tiếp, mũi kim nhanh và mạnh hẳn. «Người không quen sư phụ thì đừng nói thay người.» Ngươi đứng thêm một lúc rồi lặng lẽ đi, câu nói ấy theo ngươi qua mấy con phố.'
        },
        {
          label: 'Mua tấm áo dở dang',
          hintVi: 'Áo lông vũ dở vẫn quý; nhưng cô sẽ mất món cuối cùng sư phụ để lại.',
          okVi: 'Cô nhìn túi linh thạch, nhìn tấm áo, rồi gật đầu, mắt ráo hoảnh. Ngươi gấp áo cẩn thận, mang ra chợ lớn. Người ta tranh nhau trả giá vì màu lông chưa ai từng thấy. Ngươi lời không ít, nhưng mỗi lần nhớ đến khoảng ngực trống trơn ấy, lòng lại gợn lên một chút.',
          gains: ['greed'],
          cost: 'coin'
        }
      ]
    },
    {
      code: 'feathered_serpent_gourd_sealed_in_red_wax',
      titleVi: 'Quả Bầu Khô Niêm Sáp Đỏ',
      textVi: 'Một gã khoác áo len sọc dúi vào tay ngươi quả bầu khô niêm sáp đỏ, thì thầm: «Mang qua trạm gác đầu {place} giùm ta, bên kia có người trả công.» Quả bầu nhẹ, lắc nghe lạo xạo như hạt. Phía trước, lính gác đang lục soát từng gánh hàng, còn gã kia đã lẩn vào đám đông nhanh như một con kỳ đà.',
      choices: [
        {
          label: 'Cứ thế mang qua trạm',
          hintVi: 'Trót lọt thì được trả công; bị giữ lại thì khó mà ăn nói.',
          okVi: 'Lính gác chỉ liếc quả bầu, phẩy tay cho qua. Bên kia, một bà bán hạt giống nhận lấy, bóc sáp, đổ ra một nắm hạt ngô xanh, đỏ, tím lấp lánh: giống ngô cổ của thung lũng quê bà, bị nhà buôn lớn giữ độc quyền đã lâu. Bà trả công ngươi, mắt rưng rưng như gặp lại người thân.',
          gains: ['coin', 'mercy'],
          check: { attr: 'lck', level: 'normal' },
          failVi: 'Lính gác bóc niêm, đổ ra một nắm ngô sặc sỡ, nhíu mày đòi giấy thông hành. Ngươi chẳng có gì để trình. Quả bầu bị tịch thu, ngươi bị giữ lại nửa ngày, đến lúc được thả mới nghe phong thanh rằng có người đang tìm cách mang giống ngô ấy về quê.'
        },
        {
          label: 'Bóc niêm xem trước',
          hintVi: 'Biết rõ mình mang gì; nhưng vỡ niêm thì người nhận khó còn tin ngươi.',
          okVi: 'Ngươi bóc sáp ở chỗ khuất. Bên trong là hạt ngô cổ đủ màu, mỗi hạt khắc một dấu nhỏ như chữ. Ngươi gói lại bằng lá chuối, gắn sáp mới. Bên kia trạm, người nhận nhìn vết niêm, cau mày, vẫn nhận nhưng không trả một viên linh thạch. Đổi lại, ngươi đã kịp hiểu ý nghĩa những dấu khắc kia.',
          gains: ['insight']
        },
        {
          label: 'Nộp quả bầu cho lính gác',
          hintVi: 'Giữ mình trong sạch; nhưng có thể có người đang ngóng thứ trong đó.',
          okVi: 'Viên đội trưởng khen ngươi, thưởng ít linh thạch, rồi nhét quả bầu vào kho cùng hàng chục quả khác y hệt. Lúc rời đi, ngươi thấy gã áo len đứng bên kia đường, nhìn ngươi không giận, chỉ buồn, như người vừa lỡ chuyến đò cuối cùng.',
          gains: ['coin']
        }
      ]
    }
  ],

  traces: [
    {
      code: 'feathered_serpent_camel_prints_turned_salt',
      titleVi: 'Dấu Móng Lạc Đà Hóa Muối',
      toCityId: 21,
      clueVi: 'Khối muối khắc sao không phải đồ của người Thiên Kính Diêm Hồ. Ông chủ Quán Trọ Muối kể xưa kia có đoàn buôn vượt biển mang muối đi đổi lụa, chặng cuối là một thành giữa sa mạc tên Đôn Hoàng Linh Thành.',
      arriveVi: 'Đôn Hoàng Linh Thành nằm giữa cát vàng, vách núi khoét đầy động vẽ. Người giữ động dẫn ngươi vào một hang khuất, chỉ lên vách: một cánh đồng trắng phẳng như gương, trên đó đoàn lạc đà đi giữa hai bầu trời. Ông lấy từ hốc đá ra một khối muối khắc chòm sao phương Bắc. Ghép với khối của ngươi, hai nửa trời khớp nhau không sai một chấm, như hai đoàn người xưa đã hẹn gặp ở đây.',
      relic: 'feathered_serpent_salt_carved_with_stars'
    },
    {
      code: 'feathered_serpent_blue_thread_on_gull',
      titleVi: 'Sợi Chỉ Lam Buộc Chân Hải Âu',
      toCityId: 61,
      clueVi: 'Chiếc lông hải âu buộc chỉ lam, và chấm sáng chớp lên nơi chân trời phía bắc. Bà già gác hải đăng nói người bạn bốn mươi năm của bà canh lửa ở Cực Quang Băng Trại, nơi trời đêm rủ màn sáng xanh.',
      arriveVi: 'Cực Quang Băng Trại trắng xóa, chó kéo xe sủa vang giữa những lều da. Trên một gò băng, ngươi tìm thấy tháp lửa nhỏ và một ông lão nằm đắp lông thú, chân bó nẹp gỗ vì ngã từ mùa đông trước. Bên gối ông là cả chồng thư chưa gửi, buộc chỉ đỏ của phương Nam. Ông chọn một chiếc lông hải âu, buộc thêm sợi chỉ lam, trao cho ngươi: «Bảo bà ấy, lửa ở đây vẫn cháy.»',
      relic: 'feathered_serpent_gull_feather_two_skies'
    }
  ],

  hidden: [
    {
      code: 'feathered_serpent_tower_heart_in_rain',
      nameVi: 'Lòng Tháp Vũ Xà Khi Mưa',
      cityId: 102,
      textVi: 'Một cơn mưa rào đổ xuống, ngươi nép vào khe đá dưới chân Tháp Vũ Xà và phát hiện một lối hẹp xoắn ngược vào trong thân tháp. Bên trong tối đen, rồi từng mảnh vảy ngọc trên vách lần lượt sáng lên theo tiếng mưa, từ dưới lên trên, như một con rắn khổng lồ đang thở. Rễ cổ thụ chạy dọc vách, nước mưa róc rách theo rễ chảy xuống Giếng Thiêng bên dưới. Ngươi đứng lặng đến khi mưa tạnh và vảy tắt dần. Dưới chân, một mảnh vảy vừa rụng vẫn còn ấm.',
      relic: 'feathered_serpent_rain_jade_scale'
    },
    {
      code: 'feathered_serpent_horses_sleeping_standing',
      nameVi: 'Bãi Cỏ Nơi Ngựa Hoang Ngủ Đứng',
      cityId: 124,
      textVi: 'Đi quá Bãi Thuần Ngựa một quãng, tiếng đàn và mùi mỡ nướng nhạt dần, chỉ còn gió lướt trên cỏ cao ngang ngực. Dưới trăng, cả một đàn ngựa hoang đang ngủ đứng, đầu tựa vào nhau thành vòng tròn, những con non nằm gọn ở giữa. Gió đổi chiều, cả đàn cùng phập phồng cánh mũi mà không con nào mở mắt. Ở rìa vòng, ngươi vấp phải một sợi dây ném ba hòn đá bị ai đánh rơi, cuộn gọn như thể người chủ đã quyết định không ném nữa.',
      relic: 'feathered_serpent_three_stone_bola'
    }
  ],

  mysteries: [
    {
      code: 'feathered_serpent_knots_on_sun_stone',
      titleVi: 'Chùm Dây Thắt Nút Trên Đá Buộc Mặt Trời',
      relic: 'feathered_serpent_open_knot_bundle',
      stages: {
        start: {
          textVi: 'Rạng sáng ở Vân Đỉnh Cổ Thành, mây còn trôi dưới chân tường đá. Trên Đá Buộc Mặt Trời, ngươi thấy một chùm dây len đỏ, vàng, nâu buộc vào mỏm đá, đẫm sương, mỗi sợi thắt nút cao thấp khác nhau, sợi cuối còn thắt dở. Người lính gác lắc đầu: kiểu dây này giờ chỉ dân ruộng bậc thang hay người giữ Cầu Dây Cỏ mới đọc được. Vài sợi len đỏ còn vương trên bậc đá dẫn xuống núi.',
          choices: [
            {
              label: 'Hỏi người cày Ruộng Bậc Thang Mây',
              hintVi: 'Dân ruộng thức dậy sớm, biết chuyện cả thành; nhưng họ bận và ít lời.',
              okVi: 'Ngươi cuộn chùm dây vào vạt áo, theo bậc đá xuống những thửa ruộng xếp tầng như vảy cá, nơi mây còn đọng trong các rãnh nước.',
              gains: [],
              next: 'cloud_fields'
            },
            {
              label: 'Chép lại từng nút dây bằng than',
              hintVi: 'Hiểu được quy luật của nút thì tự lần ra manh mối; nhưng ngồi lâu trên núi dễ bị mây vây.',
              okVi: 'Ngươi đếm từng nút, chép bằng than lên miếng vỏ cây. Nút đơn, nút kép, nút xoắn lặp lại theo nhịp như năm tháng. Sợi màu đỏ dày nhất, và nó dẫn ý nghĩ của ngươi về phía Cầu Dây Cỏ.',
              failVi: 'Ngươi mải đếm đến nỗi không nhận ra mây đã dâng lên. Khi ngẩng đầu, tường thành, bậc đá, cả đỉnh núi đã chìm trong màu trắng đục.',
              check: { attr: 'int', level: 'normal' },
              gains: ['insight'],
              next: 'rope_bridge',
              failNext: 'mist'
            },
            {
              label: 'Lần theo vệt len đỏ vương lại',
              hintVi: 'Vệt len có thể dẫn tới người thắt dây; cũng có thể chỉ là gió thổi.',
              okVi: 'Vệt len dẫn ngươi tới một căn nhà đá sát mép vực. Qua khung cửa, một cô gái ngồi bên khung cửi nguội lạnh, tay cầm cuộn len đỏ y hệt, mắt sưng như vừa khóc. Thấy bóng người, cô vội đóng cửa. Ngươi lặng lẽ đi tiếp về phía tiếng gió vù vù trên vực, nơi có cây cầu cỏ.',
              gains: [],
              flag: 'knows_true_heir',
              next: 'rope_bridge'
            }
          ]
        },
        mist: {
          textVi: 'Mây đặc đến mức ngươi chỉ thấy được bàn tay mình. Bậc đá trơn, bên dưới là vực không đáy. Đâu đó vẳng lại tiếng sáo trúc của một người chăn linh đà, lúc gần lúc xa, và tiếng nước chảy róc rách theo những rãnh ruộng bậc thang.',
          choices: [
            {
              label: 'Ngồi yên đợi mây tan',
              hintVi: 'Chậm mà chắc; chỉ sợ mất cả buổi sáng.',
              okVi: 'Ngươi ngồi thu mình trên bậc đá, nghe tim đập chậm lại. Gần trưa, mây rút xuống như nước triều, để lộ con đường dẫn thẳng tới Cầu Dây Cỏ.',
              gains: ['rest'],
              next: 'rope_bridge'
            },
            {
              label: 'Lần theo tiếng sáo trúc',
              hintVi: 'Tiếng sáo dẫn tới người; nhưng trong mây, tiếng vọng hay đánh lừa.',
              okVi: 'Ngươi bám vách đá đi về phía tiếng sáo, và bước hụt xuống một bờ ruộng mềm. Người chăn linh đà kéo ngươi lên, cười, rồi chỉ về những thửa ruộng tầng tầng bên dưới.',
              gains: [],
              next: 'cloud_fields'
            }
          ]
        },
        cloud_fields: {
          textVi: 'Một bà nông dân đang đắp lại bờ ruộng bị nước xói. Bà liếc chùm dây, nhận ra ngay: đây là sổ của Cầu Dây Cỏ, mỗi nút là một năm cây cầu được bện lại. Nhưng bà chẳng buồn nói thêm, cứ cúi đầu đắp đất, vì nước đang tràn qua bờ, cuốn mất phù sa của cả mùa khoai.',
          choices: [
            {
              label: 'Xắn tay đắp bờ cùng bà',
              hintVi: 'Lấm bùn và mỏi lưng; đổi lại có thể nghe được điều bà giấu.',
              okVi: 'Ngươi đắp đất đến khi nước ngoan ngoãn chảy đúng rãnh. Bà lau tay, kể nhỏ: lão giữ cầu vừa mất tuần trước, đứa cháu gái lẽ ra phải thắt nút năm nay, nhưng con bé sợ mình không xứng nên mang dây treo lên đá, để mặt trời quyết thay.',
              gains: ['mercy'],
              cost: 'effort',
              flag: 'knows_true_heir',
              next: 'rope_bridge'
            },
            {
              label: 'Mang dây thẳng tới cầu',
              hintVi: 'Đỡ mất thời gian; nhưng ngươi sẽ đến đó mà chỉ biết một nửa câu chuyện.',
              okVi: 'Ngươi cảm ơn bà rồi đi tiếp. Gió trên vực mỗi lúc một mạnh, mang theo mùi cỏ khô vừa cắt và tiếng người hò nhau bện thừng.',
              gains: [],
              next: 'rope_bridge'
            },
            {
              label: 'Treo dây trở lại lên đá',
              hintVi: 'Trả chuyện về cho người trong cuộc; ngươi sẽ không biết kết cục.',
              okVi: 'Ngươi leo lại lên Đá Buộc Mặt Trời, buộc chùm dây đúng chỗ cũ. Nắng trưa chiếu thẳng xuống mỏm đá. Ngươi không biết ai sẽ đến gỡ nó, chỉ biết mình đã không xen vào việc của một dòng họ.',
              gains: ['rest'],
              end: 'fair'
            }
          ]
        },
        rope_bridge: {
          textVi: 'Ở Cầu Dây Cỏ, dân bản ngồi thành hàng dài bện cỏ thành thừng cho lễ dựng cầu mới. Ông thợ cả cầm chùm dây ngươi mang tới, lần ngón tay qua từng nút, đếm khẽ. «Đây là sổ của cây cầu. Nút cuối thắt dở là năm nay, và người lẽ ra thắt nó vừa nằm xuống.» Ông nhìn sợi cầu cũ đang võng xuống trên vực. Không ai trong bản dám thắt thay.',
          choices: [
            {
              label: 'Đưa cô cháu gái tới thắt nút',
              hintVi: 'Ngươi biết người thắt dây là ai; nhưng phải khiến cô tin mình xứng đáng.',
              okVi: 'Ngươi tìm đến căn nhà đá, kể cho cô gái nghe cả bản đã đợi cô thế nào. Cô đến cầu, tay run, rồi thắt nút cuối thật chặt. Dân bản hò reo, sợi thừng mới căng qua vực. Đêm ấy cô bện tặng ngươi một chùm dây nhỏ, để ngỏ nút cuối: «Thắt khi người tìm được chỗ để về.»',
              gains: ['mercy', 'insight'],
              needs: 'knows_true_heir',
              end: 'good'
            },
            {
              label: 'Ngồi bện cỏ cùng dân bản',
              hintVi: 'Góp sức cho cây cầu; chuyện nút dây đành để người trong bản tự lo.',
              okVi: 'Ngươi ngồi vào hàng, bện cỏ đến khi hai bàn tay rát đỏ. Cầu mới căng qua vực trước hoàng hôn. Chùm dây được treo lên cọc cầu, nút cuối vẫn để dở, đợi một người chưa đến.',
              gains: ['qi'],
              cost: 'effort',
              end: 'fair'
            },
            {
              label: 'Trao dây cho ông thợ cả',
              hintVi: 'Giao lại cho người có trách nhiệm; nhẹ gánh, nhưng không trọn vẹn.',
              okVi: 'Ông thợ cả nhận chùm dây bằng hai tay, cúi đầu cảm ơn. Ông bảo sẽ giữ nó đến khi có người đủ can đảm thắt nút cuối. Ngươi rời cầu, tiếng gió trên vực nghe như một câu hỏi chưa ai trả lời.',
              gains: ['insight'],
              end: 'fair'
            }
          ]
        }
      }
    },
    {
      code: 'feathered_serpent_pink_dolphin_drowned_forest',
      titleVi: 'Cá Heo Hồng Và Khu Rừng Chìm',
      relic: 'feathered_serpent_pink_moon_paddle',
      stages: {
        start: {
          textVi: 'Ở Chỗ Hai Dòng Nước của Hắc Hà Lâm Thành, dòng nước đen như trà đặc và dòng nước đục màu đất chảy song song mà không hòa vào nhau. Một con cá heo hồng cứ húc nhẹ vào mạn xuồng của ngươi, đẩy tới một mái chèo khắc vầng trăng phai màu. Người lái đò già tái mặt: cá heo hồng hay dụ người xuống thành dưới sông lúc đêm, đừng có theo.',
          choices: [
            {
              label: 'Chèo theo cá heo hồng',
              hintVi: 'Đi thẳng tới điều nó muốn chỉ; nhưng ngươi sẽ chẳng biết gì về mái chèo.',
              okVi: 'Ngươi cầm mái chèo khắc trăng, chèo theo vệt hồng nhấp nhô trên dòng nước đen. Bờ sông lùi xa, những thân cây chìm nửa trong nước hiện ra như hàng cột của một cung điện bỏ hoang.',
              gains: [],
              next: 'flooded_forest'
            },
            {
              label: 'Mang mái chèo tới Chợ Thuốc Rừng',
              hintVi: 'Dân chợ thuốc biết mặt mọi người trên sông; hỏi han sẽ mất chút thời gian.',
              okVi: 'Ngươi cột xuồng, ôm mái chèo băng qua những sạp lá thuốc, vỏ cây và rễ khô treo lủng lẳng, mùi hăng nồng đến cay mắt.',
              gains: [],
              next: 'herb_market'
            },
            {
              label: 'Leo lên Đài Ngọn Cây nhìn xuống',
              hintVi: 'Từ trên cao thấy được cả dòng sông; nhưng thang dây rất dài và lắc lư.',
              okVi: 'Ngươi leo mãi qua những tầng lá, đến khi cả đại hà trải ra dưới chân. Chiều buông, rồi đêm xuống, ngươi vẫn nằm trên đài gỗ nhìn mặt sông.',
              failVi: 'Leo được nửa chừng, tay ngươi mỏi rã, đành tụt xuống. Một bà bán thuốc dưới gốc cây thấy mái chèo trong tay ngươi, vẫy ngươi lại gần.',
              check: { attr: 'con', level: 'normal' },
              gains: ['qi'],
              next: 'treetop_deck',
              failNext: 'herb_market'
            }
          ]
        },
        herb_market: {
          textVi: 'Một bà thầy thuốc rừng mặt vẽ hoa văn đỏ cầm mái chèo lên, lật qua lật lại. Bà nhận ra ngay: của thằng bé chèo đò nhà bên kia sông, mất tích từ đầu mùa nước nổi. Ai cũng bảo nó đã theo cá heo xuống thành dưới sông. Chỉ có mẹ nó đêm nào cũng thắp đèn ở đầu sàn nhà, không chịu làm lễ tiễn.',
          choices: [
            {
              label: 'Ghé thăm mẹ cậu bé',
              hintVi: 'Nghe lời người mẹ; có thể đau lòng, nhưng biết đâu cần cho sau này.',
              okVi: 'Người mẹ ôm mái chèo vào ngực, rồi kể: thằng bé làm trôi mất chiếc thuyền độc mộc của cha nó, sợ bị mắng nên không dám về. Bà dặn ngươi, nếu gặp nó, hãy gọi cái tên chỉ trong nhà mới gọi, và nói rằng chiếc thuyền chẳng đáng gì.',
              gains: ['mercy'],
              flag: 'met_mother',
              next: 'flooded_forest'
            },
            {
              label: 'Mua thuốc xua muỗi độc rồi đi',
              hintVi: 'Tốn ít linh thạch; vào rừng ngập ban đêm thì không thể thiếu.',
              okVi: 'Bà thầy thuốc bôi lên tay ngươi một thứ nhựa đắng màu đỏ, dặn đừng rửa đi trước khi về. Ngươi xuống xuồng khi trăng vừa lên, cá heo hồng đã đợi sẵn ở bến.',
              gains: [],
              cost: 'coin',
              next: 'flooded_forest'
            }
          ]
        },
        treetop_deck: {
          textVi: 'Từ Đài Ngọn Cây, mặt sông đêm đen như mực. Rồi ngươi thấy những đốm hồng nhạt di chuyển dưới nước, từng đàn cá heo bơi ngược về phía khu rừng chìm phía tây, nơi các ngọn cây nhô lên như những hòn đảo lá. Giữa rừng chìm, có một đốm lửa nhỏ chập chờn, quá nhỏ để là một ngôi làng.',
          choices: [
            {
              label: 'Ghi nhớ đường đi của ánh hồng',
              hintVi: 'Thuộc đường thì không lạc; nhưng phải thức trắng mà nhìn.',
              okVi: 'Ngươi đánh dấu từng ngọn cây cao, từng khúc quanh mà đàn cá heo đi qua, cho đến khi khắc được cả con đường vào trí nhớ. Gần sáng, ngươi xuống đài, mắt cay nhưng lòng sáng rõ.',
              gains: ['insight'],
              flag: 'knows_route',
              next: 'flooded_forest'
            },
            {
              label: 'Xuống ngay, chèo về phía đốm lửa',
              hintVi: 'Nhanh hơn; nhưng trong rừng ngập, đốm lửa sẽ khuất sau thân cây.',
              okVi: 'Ngươi tụt xuống thang dây, nhảy vào xuồng, chèo hết sức về hướng tây. Chẳng bao lâu, cá heo hồng trồi lên bên mạn, như thể nó đã biết ngươi sẽ đến.',
              gains: [],
              next: 'flooded_forest'
            }
          ]
        },
        flooded_forest: {
          textVi: 'Giữa rừng ngập, nước đen lặng như gương, rễ cây khổng lồ uốn lượn như rắn ngủ. Cá heo hồng dẫn ngươi tới một gốc cây rỗng cao vút. Trên chạc cây, một cậu bé gầy nhom ngồi bên đống lửa con, cạnh xác chiếc thuyền độc mộc vỡ đôi. Con cá heo vẫn mang cá đến cho cậu mỗi ngày. Thấy người lạ, cậu co rúm, leo lên cao hơn.',
          choices: [
            {
              label: 'Gọi cái tên chỉ mẹ cậu mới gọi',
              hintVi: 'Lời nhắn của người mẹ; đúng tên thì cậu sẽ tin ngươi.',
              okVi: 'Ngươi gọi khẽ cái tên ấy, rồi nói lại lời người mẹ: chiếc thuyền chẳng đáng gì. Cậu bé òa khóc, trèo xuống. Gần sáng, ngươi đưa cậu về đến sàn nhà, nơi ngọn đèn vẫn còn cháy. Người mẹ trao lại cho ngươi mái chèo khắc trăng: «Cá heo đã chọn người, thì người giữ lấy.»',
              gains: ['mercy', 'renown'],
              needs: 'met_mother',
              end: 'good'
            },
            {
              label: 'Chỉ cậu đường về theo ánh hồng',
              hintVi: 'Ngươi thuộc đường cá heo đi; nhưng cậu bé có chịu theo hay không là chuyện khác.',
              okVi: 'Ngươi kể cho cậu từng ngọn cây, từng khúc quanh, như vẽ bản đồ bằng lời. Mắt cậu sáng dần: đó là đường cha cậu từng đi. Cậu trèo xuống xuồng, cùng ngươi chèo về dưới ánh trăng. Đến nhà, cậu nhất quyết tặng ngươi mái chèo khắc trăng làm quà tạ ơn.',
              gains: ['insight', 'mercy'],
              needs: 'knows_route',
              end: 'good'
            },
            {
              label: 'Để lại đồ ăn và mái chèo',
              hintVi: 'Không ép cậu bé; cậu sống tiếp, nhưng chưa chắc đã về.',
              okVi: 'Ngươi đặt gói lương khô và mái chèo khắc trăng lên chạc cây thấp nhất rồi lùi xuồng ra xa. Cậu bé không trèo xuống, nhưng giơ tay vẫy. Ngươi mang tin về cho bến sông: thằng bé còn sống. Chừng ấy đã đủ khiến một ngọn đèn đầu sàn nhà sáng thêm.',
              gains: ['mercy'],
              end: 'fair'
            },
            {
              label: 'Dựng bè, cố đưa cậu đi',
              hintVi: 'Tốn sức và có thể khiến cậu hoảng; nhưng cậu sẽ rời được rừng ngập.',
              okVi: 'Ngươi chặt dây leo kết bè, nửa dỗ nửa ép đưa cậu bé xuống. Cậu chịu đi, nhưng suốt đường không nói một lời, đến bến thì chạy vụt vào nhà. Người ta cảm ơn ngươi, còn mái chèo khắc trăng thì cậu ôm chặt, không chịu buông.',
              gains: ['renown'],
              cost: 'effort',
              end: 'fair'
            }
          ]
        }
      }
    }
  ],

  ambient: [
    'Mưa rào ập xuống {place}, mái lá rào rào như vạn con ve cùng vỗ cánh. Chưa đầy nửa nén nhang đã tạnh, hơi đất bốc lên ngai ngái, một con kỳ đà xanh bò ra phơi lưng trên bậc đá.',
    'Ở {place}, một bà cụ ngồi rang hạt đậu linh trên chảo đất, khói thơm đắng quyện mùi ớt khô. Bọn trẻ ngồi quanh chờ phần vụn, mắt dán vào chảo như chờ phép lạ.',
    'Gió đồng cỏ thổi qua {place}, mang theo tiếng vó ngựa xa xa và mùi khói gỗ. Một kỵ sĩ ngồi vá yên ngựa bên bếp lửa, vừa khâu vừa ngân nga một khúc hát không lời.',
    'Một đàn vẹt đỏ xanh ồn ào bay ngang {place}, đậu kín một cây sung già, cãi nhau chí chóe như phiên chợ sớm. Người qua đường ngẩng lên cười, chẳng ai buồn đuổi.',
    'Sương núi tràn vào {place}, phủ lên những bức tường đá ghép khít không vữa. Một người chăn dắt bầy linh đà đi qua, chuông cổ leng keng, rồi khuất dần như tan vào mây.',
    'Hoàng hôn ở {place} nhuộm tím cả mặt nước. Một người lái đò thả lưới, hát gọi cá heo hồng, và ở đâu đó dưới làn nước đen, có tiếng thở phì đáp lại.'
  ]
};
