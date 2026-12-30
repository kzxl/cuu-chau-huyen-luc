export default {
  continent: 'vinh_da',
  relics: [
    {
      code: 'vinh_da_manh_kinh_sao',
      nameVi: 'Mảnh Gương Đồng Chép Sao',
      loreVi: 'Mảnh gương đồng mài nhẵn, lưng khắc chi chít điểm nhỏ. Một ẩn sĩ đã dùng nó hứng ánh một ngôi sao chổi suốt ba đêm; từ đó mặt gương vẫn giữ một vệt sáng mờ, mỗi năm xê dịch một đốt ngón tay.'
    },
    {
      code: 'vinh_da_rang_kinh_lich',
      nameVi: 'Răng Kình Ngư Khắc Lịch',
      loreVi: 'Chiếc răng cá voi dài bằng gang tay, khắc vòng quanh hai trăm vạch nhỏ, mỗi vạch là một lần đàn kình ngư đi qua cổng cảng. Vạch cuối khắc vội, sâu hơn hẳn, và sau nó là một khoảng trống chờ người khắc tiếp.'
    },
    {
      code: 'vinh_da_vay_bang_lam',
      nameVi: 'Vảy Băng Lam Biết Ngân',
      loreVi: 'Một lát băng lam mỏng như cánh chuồn, tách ra từ vách băng nghìn năm. Nó không tan trong tay người, và mỗi khi có gió nam, nó ngân lên một nốt cao rất khẽ, như tiếng ai gõ móng tay vào chén sứ.'
    },
    {
      code: 'vinh_da_hat_lua_ngu',
      nameVi: 'Hạt Lửa Ngủ Trong Đá Đen',
      loreVi: 'Một hòn đá đen cỡ hạt dẻ, nứt một đường mảnh, bên trong có một đốm đỏ thở chậm như than vùi. Ôm vào lòng ngủ thì không thấy rét, nhưng sáng ra hay mơ thấy mình là một hồ nham thạch đang nằm nghe tuyết rơi.'
    },
    {
      code: 'vinh_da_trung_da_bang_cam',
      nameVi: 'Quả Trứng Đá Của Băng Cầm',
      loreVi: 'Một hòn cuội tròn trịa như trứng chim, nhẵn bóng vì được ấp dưới bụng một con băng cầm đực suốt cả mùa đêm dài. Cầm lên vẫn còn hơi ấm, và nghiêng tai sát vỏ thì như nghe thấy tiếng mổ khẽ bên trong.'
    },
    {
      code: 'vinh_da_so_viet_nguoc',
      nameVi: 'Cuốn Sổ Viết Ngược Ngày',
      loreVi: 'Cuốn sổ da hải cẩu của một ẩn sĩ trẻ, chữ viết từ trang cuối lên trang đầu. Mỗi trang ghi điều xảy ra ngày hôm qua, nhưng nét mực lại khô từ trước ngày đó. Trang đầu tiên vẫn còn để trắng.'
    }
  ],
  tales: [
    {
      code: 'vinh_da_canh_sao_thay_an_si',
      titleVi: 'Thay Ẩn Sĩ Canh Một Đêm Sao',
      cityId: 113,
      textVi: 'Trên Đài Cực Dạ, một ẩn sĩ râu đóng băng thành từng sợi trắng đã thức canh trời bốn mươi đêm liền. Ông viết lên phiến đá đen: “Ta phải ngủ. Ngươi canh hộ. Thấy sao lạ thì ghi.” Rồi ông đưa ngươi một mảnh gương đồng và cuốn sổ, nằm xuống đống da hải cẩu, ngáy ngay lập tức. Bầu trời đêm dài trên đầu ngươi đặc sao như cát.',
      choices: [
        {
          label: 'Canh trọn đêm không chợp mắt',
          hintVi: 'Rét và buồn ngủ, nhưng có thể thấy điều trăm năm mới có.',
          okVi: 'Cuối đêm, một vệt sao chổi mảnh như sợi tóc vạch ngang chòm sao hình con thuyền. Ngươi nghiêng gương hứng lấy, ghi vị trí bằng bàn tay run vì rét. Ẩn sĩ tỉnh dậy, đọc, rồi viết: “Sao này lần trước được ghi ở một thành bên kia biển. Đem gương sang đó hỏi.”',
          gains: ['insight'],
          cost: 'effort',
          check: { attr: 'wil', level: 'normal' },
          failVi: 'Ngươi ngủ gật lúc nào không biết. Tỉnh dậy thấy ẩn sĩ đã ngồi dậy, chỉ tay vào một dòng mới trong sổ bằng nét chữ của ông, rồi lắc đầu. Ông không trách, chỉ rót cho ngươi một chén trà mỡ.',
          trace: 'vinh_da_kinh_sao_tue_tinh'
        },
        {
          label: 'Đánh thức ông dậy hỏi cho rõ',
          hintVi: 'Thất lễ, nhưng ngươi sẽ biết mình đang canh cái gì.',
          okVi: 'Ông mở một mắt, rất lâu, rồi viết lên đá: “Canh cái không biết.” Đoạn ông quay mặt vào vách ngủ tiếp. Ngươi ngồi nghĩ về câu ấy suốt đêm, và tới cuối đêm thì thấy lòng mình lặng như mặt băng.',
          gains: ['rest', 'insight']
        },
        {
          label: 'Lén đọc cuốn sổ của ông',
          hintVi: 'Có thể biết được bí mật, có thể bị bắt quả tang.',
          okVi: 'Sổ ghi bốn mươi năm sao trời, nét chữ mỗi năm run hơn. Trang gần nhất viết: “Không còn ai để trao.” Ngươi gấp sổ lại, đặt đúng chỗ cũ, rồi canh trời tới hết đêm. Lúc dậy, ông nhìn ngươi rất lâu, như đã đoán biết, nhưng không hề giận.',
          gains: ['mercy'],
          check: { attr: 'lck', level: 'normal' },
          failVi: 'Ngươi vừa giở trang đầu thì tiếng ngáy ngừng bặt. Ẩn sĩ ngồi dậy, rút cuốn sổ khỏi tay ngươi, viết lên đá đúng một chữ: “Đi.” Ngươi xuống đài trong im lặng.'
        }
      ]
    },
    {
      code: 'vinh_da_nguoi_giu_lo_mo',
      titleVi: 'Người Giữ Lò Mỡ Nguội',
      cityId: 127,
      textVi: 'Những chiếc vạc đồng ở Lò Mỡ Nguội lớn như nhà, đã trăm năm không đỏ lửa, bám đầy muối biển trắng xóa. Một ông lão vẫn ngày ngày lau vạc, vì ông tổ nhà ông từng thề giữ lò cho tới khi kình ngư trở về cảng. Hôm nay có một đoàn thương nhân tới, trả giá cao để mua đồng vạc về nấu lại.',
      choices: [
        {
          label: 'Giúp ông lão mặc cả',
          hintVi: 'Có thể bán được giá, có thể làm hỏng cả mối.',
          okVi: 'Ngươi chỉ ra đồng vạc này đã ngấm mỡ kình trăm năm, rèn lại sẽ dẻo như bạc. Đoàn thương nhân tăng giá gấp đôi. Ông lão bán một chiếc vạc vỡ, giữ lại những chiếc còn nguyên, và chia cho ngươi phần công.',
          gains: ['coin'],
          check: { attr: 'pol', level: 'normal' },
          failVi: 'Ngươi nói hăng quá, đoàn thương nhân nghi ngươi là cò mồi, bỏ đi thẳng. Ông lão nhìn theo họ, không biết nên mừng hay nên tiếc.'
        },
        {
          label: 'Lau vạc cùng ông lão',
          hintVi: 'Ông sẽ nghèo thêm, nhưng lòng yên.',
          okVi: 'Ngươi giúp ông lau nốt chiếc vạc cuối, tay lạnh cóng vì muối. Ông kể ba đời nhà ông chưa thấy một con kình ngư nào ghé cảng, nhưng sáng nào ông cũng nhìn ra Cổng Xương Hàm. Đêm ấy, xa ngoài biển, ngươi nghe thấy một tiếng thở dài rất lớn.',
          gains: ['mercy'],
          cost: 'effort'
        },
        {
          label: 'Đốt lại một chiếc vạc',
          hintVi: 'Thử xem lò còn sống không; có thể làm ông lão hoảng.',
          okVi: 'Ngươi khiêng mỡ hải cẩu đổ vào vạc, vận hỏa khí nhóm lửa. Lò ho sù sụ, khói đen phụt ra rồi bùng lên ngọn lửa vàng ấm. Cả cảng kéo tới hơ tay. Ông lão đứng trước lửa khóc như trẻ nhỏ, bảo lửa sáng thế này thì kình ngư nhìn thấy đường về.',
          gains: ['renown', 'qi'],
          cost: 'effort',
          check: { attr: 'con', level: 'hard' },
          failVi: 'Mỡ đông cứng không chịu bén lửa, chỉ bốc khói hôi khét. Ngươi ho sặc tới chảy nước mắt. Ông lão vội lấy muối dập, bảo lò này ngủ lâu quá, đánh thức nó không phải bằng sức.'
        }
      ]
    },
    {
      code: 'vinh_da_rau_dong_dong_hoi',
      titleVi: 'Bộ Râu Đóng Băng Ở Động Hơi Nóng',
      cityId: 128,
      textVi: 'Trong Động Hơi Nóng, người ta ngâm mình trong những hố nước khoáng sôi lục bục, sương mù dày tới mức không thấy mặt người ngồi cạnh. Một gã khổng lồ vừa từ ngoài băng vào, bộ râu đóng thành một khối băng to như cái thùng. Gã ngồi xuống, râu tan ào ào, nước tràn sang ngập cả hố của ngươi. Mọi người nhìn nhau, chờ xem ai lên tiếng trước.',
      choices: [
        {
          label: 'Cười to rồi bắt chuyện',
          hintVi: 'Có thể kết bạn, có thể bị coi là chế nhạo.',
          okVi: 'Ngươi cười, gã khựng lại, rồi cười theo, tiếng cười vang làm nhũ băng trên vòm động rơi lách cách. Gã là thợ săn hải cẩu, ba tháng ngoài băng không thấy bóng người. Gã chia cho ngươi một túi muối biển kết tinh vớt ở mép băng.',
          gains: ['goods', 'rest'],
          itemId: 4
        },
        {
          label: 'Lặng lẽ chuyển sang hố khác',
          hintVi: 'Yên thân, nhưng hố trống duy nhất nằm sát mạch nóng.',
          okVi: 'Hố trống nóng tới mức da ngươi đỏ như tôm luộc. Ngươi cắn răng ngồi, và lạ thay, hơi nóng thấm vào kinh mạch như có ai dùng chân hỏa xoa bóp từng khớp xương. Ngươi bước ra, người nhẹ bẫng.',
          gains: ['qi', 'rest']
        },
        {
          label: 'Đòi gã đền hố nước',
          hintVi: 'Gã to gấp đôi ngươi.',
          okVi: 'Gã nhìn ngươi từ đầu tới chân, rồi gật gù, móc ra một viên ngọc lửa nhỏ còn ấm, bảo nhặt bên mép Hồ Dung Nham Ngủ. Gã nói kẻ dám đòi gã cái gì thì đáng được đền.',
          gains: ['goods', 'renown'],
          itemId: 14,
          check: { attr: 'war', level: 'hard' },
          failVi: 'Gã đứng dậy. Ngươi cũng đứng dậy, nhưng chỉ tới ngực gã. Gã nhấc ngươi lên như nhấc con hải cẩu non, thả vào hố nước lạnh ở cửa động. Cả động cười rần rần, và chính ngươi cũng chẳng nhịn được cười.'
        }
      ]
    },
    {
      code: 'vinh_da_bang_cam_non_lac',
      titleVi: 'Con Băng Cầm Non Đi Theo Ngươi',
      textVi: 'Một con băng cầm non lông xám xù như cục bông bẩn cứ lạch bạch đi theo ngươi khắp {place}, chốc chốc lại kêu chíp chíp đòi ăn. Đàn của nó đã ra biển từ hai ngày trước, bỏ nó lại vì nó thay lông chậm hơn cả đàn. Nó đứng lên mu bàn chân ngươi cho khỏi lạnh bụng, và nhất quyết không chịu xuống.',
      choices: [
        {
          label: 'Mang nó ra biển tìm đàn',
          hintVi: 'Nửa ngày đường tới mép băng, gió biển cắt da.',
          okVi: 'Ngươi bế nó đi suốt nửa ngày tới mép băng, gió biển thổi lông nó dựng ngược. Xa xa có một đàn băng cầm đang lặn. Nó nhảy khỏi tay ngươi, lạch bạch ba bước, ngoái lại một lần, rồi lao xuống nước, bơi nhanh như mũi tên.',
          gains: ['mercy', 'rest'],
          cost: 'effort'
        },
        {
          label: 'Nuôi nó tới khi thay lông',
          hintVi: 'Tốn linh thạch mua cá, và ngươi sẽ có một cái đuôi nhỏ.',
          okVi: 'Ngươi mua cá khô ở chợ, xé nhỏ cho nó ăn. Mấy hôm sau lông xám bong ra từng mảng, lộ bộ áo đen trắng bóng loáng. Nó bơi quanh lỗ băng một vòng như khoe, rồi về đứng lên chân ngươi. Cả khu gọi ngươi là mẹ băng cầm.',
          gains: ['renown', 'mercy'],
          cost: 'coin'
        },
        {
          label: 'Gửi nó cho người trong khu',
          hintVi: 'Người ở đây nuôi băng cầm làm bạn hay để bán, ngươi chưa rõ.',
          okVi: 'Ngươi hỏi han kỹ, tìm được một bà lão nuôi băng cầm làm bạn, quanh bếp nhà bà có cả chục con già lim dim. Bà ôm con non vào lòng, bảo ngươi lúc nào cũng có thể ghé thăm nó.',
          gains: ['rest'],
          check: { attr: 'int', level: 'normal' },
          failVi: 'Ngươi gửi nó cho một gã niềm nở nhận nuôi. Đi được mấy bước, ngoái lại thấy gã nhét nó vào chiếc lồng chật cạnh mấy giỏ trứng bày bán. Lúc ngươi quay lại, gã đã dọn hàng đi mất.'
        }
      ]
    },
    {
      code: 'vinh_da_gio_hoc_giong',
      titleVi: 'Gió Cao Nguyên Học Giọng Người',
      textVi: 'Đêm ở {place}, gió từ cao nguyên băng đổ xuống như thác, lạnh tới mức hơi thở rơi lộp độp thành hạt. Trong tiếng gió có tiếng ai gọi: “A Tầm ơi, A Tầm.” Người địa phương kéo mũ trùm che tai, dặn ngươi đừng đáp, vì gió này hay học giọng người đã khuất trên băng để gọi người sống ra ngoài.',
      choices: [
        {
          label: 'Đáp lại tiếng gọi',
          hintVi: 'Nguy hiểm theo lời đồn, nhưng biết đâu là người thật đang lạc.',
          okVi: 'Ngươi hét đáp, tiếng gọi khựng lại, rồi vang lên gần hơn, run rẩy. Ngươi lần ra, thấy một người đàn bà kiệt sức trong rãnh băng, đang gọi đứa con đi lạc. Đứa con đã về nhà từ chiều. Ngươi cõng bà về, cả khu nhìn ngươi khác hẳn.',
          gains: ['mercy', 'renown'],
          check: { attr: 'wil', level: 'hard' },
          failVi: 'Ngươi đáp, và gió im bặt. Rồi ngay bên tai ngươi, rất gần, một giọng thì thầm gọi tên ngươi, cái tên ít ai biết. Ngươi chạy vào nhà, đóng cửa, run suốt đêm. Sáng ra, ngoài cửa có một hàng dấu chân chỉ đi tới mà không đi về.'
        },
        {
          label: 'Nghe theo người địa phương',
          hintVi: 'An toàn, và có thể nghe được chuyện về A Tầm.',
          okVi: 'Ngươi kéo mũ trùm, ngồi quanh bếp mỡ với họ, kể chuyện cho át tiếng gió. Một bà lão kể A Tầm là thợ săn mất tích đã ba mươi năm; mẹ ông vẫn còn sống, và gió đã học chính giọng bà gọi con mỗi đêm.',
          gains: ['rest', 'insight']
        },
        {
          label: 'Ghi lại các tiếng gió học',
          hintVi: 'Một việc kỳ quặc của kẻ học giả, tốn cả đêm.',
          okVi: 'Ngươi ngồi bên ô cửa băng, ghi từng tiếng gió bắt chước: tiếng chó sủa, tiếng búa gõ, tiếng một đứa bé gọi mẹ. Hết đêm, ngươi nhận ra gió chỉ lặp lại âm thanh của chính khu này, như một tấm gương bằng không khí. Nỗi sợ tan, chỉ còn tò mò.',
          gains: ['insight'],
          cost: 'effort'
        }
      ]
    },
    {
      code: 'vinh_da_rang_khac_lich',
      titleVi: 'Chiếc Răng Khắc Lịch Dưới Cổng',
      cityId: 127,
      textVi: 'Dưới Cổng Xương Hàm, hai cột xương hàm kình ngư cong vút như vòm trời, một bà thợ khắc ngồi chạm lên răng cá voi. Bà nói mỗi vạch là một lần đàn kình ngư bơi qua cổng, tổ tiên bà đã khắc suốt hai trăm năm. Chiếc răng cũ nhất có vạch cuối sâu hoắm, sau đó trống trơn. Bà muốn biết đàn kình ngư đã đi đâu.',
      choices: [
        {
          label: 'Đọc kỹ các vạch khắc',
          hintVi: 'Hai trăm năm vạch khắc, có thể giấu một quy luật.',
          okVi: 'Ngươi nhận ra các vạch thưa dần mỗi lần mùa băng tới sớm, và cạnh vạch cuối có khắc một hình nhỏ xíu: một cành san hô. Bà thợ khắc kinh ngạc, nhớ lời bà tổ kể rằng đàn kình ngư cuối cùng mang theo nhành san hô đỏ trên lưng. Chúng đã đi về biển ấm.',
          gains: ['insight'],
          check: { attr: 'int', level: 'normal' },
          failVi: 'Các vạch nhòe vào nhau dưới ánh đèn mỡ. Ngươi đếm đi đếm lại mà không ra quy luật nào. Bà thợ khắc thở dài, bảo tổ tiên bà cũng đếm cả đời rồi mới chịu thôi.',
          trace: 'vinh_da_rang_kinh_san_ho'
        },
        {
          label: 'Mua một chiếc răng khắc nhỏ',
          hintVi: 'Tốn ít linh thạch cho một món kỷ niệm.',
          okVi: 'Bà bán cho ngươi một chiếc răng nhỏ khắc hình con thuyền da và chín vạch, mỗi vạch một mùa bà từng ra khơi. Bà bảo nó chẳng đáng giá gì, ngoài việc nhắc người cầm rằng biển nhớ lâu hơn người.',
          gains: ['rest'],
          cost: 'coin'
        },
        {
          label: 'Xin khắc một vạch mới',
          hintVi: 'Khắc vạch khi không có kình ngư nào qua, bà có thể giận.',
          okVi: 'Ngươi xin khắc một vạch nông, nói đó là vạch cho người vẫn còn ngồi đợi. Bà thợ khắc lặng đi, rồi cầm tay ngươi khắc cùng. Từ nay chiếc răng có một vạch khác hẳn, nông và thẳng, như một lời hứa chứ không phải một kỷ niệm.',
          gains: ['mercy']
        }
      ]
    },
    {
      code: 'vinh_da_co_bang_tan_dan',
      titleVi: 'Ván Cờ Quân Băng Tan Dần',
      textVi: 'Hai ẩn sĩ ở {place} ngồi đối diện bên bàn cờ khắc trên mặt băng, quân cờ là những viên băng trong và băng đục. Luật của họ: quân nào tan thì mất, ai đến lượt mà quân tan thì thua. Ván cờ kéo dài từ đầu mùa đêm dài, giờ một người ngủ gật. Người kia đẩy bàn cờ sang ngươi, ý bảo ngươi đi thay.',
      choices: [
        {
          label: 'Ngồi vào đánh thay',
          hintVi: 'Luật lạ, đối thủ lão luyện.',
          okVi: 'Ngươi nhận ra hơi thở người chơi làm quân băng tan nhanh hơn, bèn nín thở, dồn quân về phía đối thủ đang thở phì phò. Ba nước sau, quân của lão tan thành vũng nước. Lão vỗ đùi cười sằng sặc, tiếng cười đầu tiên ngươi nghe được ở vùng đất này.',
          gains: ['insight', 'renown'],
          check: { attr: 'int', level: 'hard' },
          failVi: 'Ngươi suy tính quá lâu, hơi thở hà vào quân của chính mình. Nó tan khi ngươi còn đang giơ tay. Lão ẩn sĩ đối diện gật đầu nghiêm trang, ghi một dấu lên phiến đá: “Người lạ thua, ván thứ một trăm mười bảy.”'
        },
        {
          label: 'Đánh thức người ngủ gật',
          hintVi: 'Không ai muốn bị phá giấc, nhất là ẩn sĩ.',
          okVi: 'Người ngủ gật mở mắt, nhìn bàn cờ, thở dài: quân của ông đã tan từ lúc nào. Hai lão cãi nhau xem ngủ gật có tính là đến lượt không, cãi tới khi ngươi phải pha trà. Cuối cùng họ xử hòa, và cảm ơn ngươi đã cho họ một cái cớ.',
          gains: ['rest']
        },
        {
          label: 'Đặt cược vào kẻ ngủ gật',
          hintVi: 'Cược ngược đời, tốn ít linh thạch, có khi lại trúng.',
          okVi: 'Ngươi đặt linh thạch vào lão đang ngủ. Lão kia ung dung đi nước, thì người ngủ gật hắt hơi trong mơ, hơi thở ấm làm tan đúng quân của đối thủ. Lão thắng mà không mở mắt. Ngươi ôm về số linh thạch gấp mấy lần, còn người thua thề không bao giờ chơi với kẻ ngủ nữa.',
          gains: ['coin'],
          cost: 'coin'
        }
      ]
    },
    {
      code: 'vinh_da_hai_cau_chan_loi',
      titleVi: 'Con Hải Cẩu Nằm Chắn Lối',
      textVi: 'Lối đi duy nhất giữa hai vách băng ở {place} bị một con hải cẩu báo béo núc nằm chắn ngang, nó ngáp ra hàm răng như lưỡi cưa. Người ở đây có lệ: không ai được đánh thức thú đang nghỉ trong đêm dài. Một đoàn xe trượt chở thuốc chờ sau lưng ngươi, phu xe dậm chân sốt ruột vì trong làng có trẻ đang sốt.',
      choices: [
        {
          label: 'Cắt bậc vòng qua vách băng',
          hintVi: 'Rất tốn sức, nhưng không phạm lệ.',
          okVi: 'Ngươi dùng chưởng phong cắt bậc trên vách băng, từng bậc một, đủ cho phu xe khiêng thùng thuốc vòng qua. Tay ngươi rã rời. Con hải cẩu mở một mắt nhìn ngươi, rồi lăn mình ngủ tiếp. Phu xe cúi đầu cảm tạ trước khi đi.',
          gains: ['mercy', 'qi'],
          cost: 'effort'
        },
        {
          label: 'Dụ nó đi bằng cá',
          hintVi: 'Tốn ít linh thạch mua cá, không chắc nó thèm.',
          okVi: 'Ngươi mua mấy con cá của phu xe, ném xa ra mép băng. Con hải cẩu hít hít, ì ạch trườn đi, mỗi lần dừng lại nhìn ngươi như trách bị quấy rầy. Đường mở. Không ai bảo ngươi phạm lệ, vì nó tự đi kia mà.',
          gains: ['rest'],
          cost: 'coin'
        },
        {
          label: 'Đánh thức nó, mặc lệ làng',
          hintVi: 'Thuốc tới nhanh, nhưng dân làng sẽ nhớ mặt ngươi.',
          okVi: 'Ngươi quát một tiếng, dậm chân. Con hải cẩu bật dậy, gầm lên, rồi phóng xuống lỗ băng mất dạng. Đoàn xe đi qua kịp lúc. Nhưng mấy người dân nhìn ngươi lạnh nhạt, và đêm ấy không ai mời ngươi vào bếp.',
          gains: ['mercy'],
          check: { attr: 'war', level: 'normal' },
          failVi: 'Con hải cẩu không chạy mà lao tới, ngươi phải nhảy lên vách băng tránh hàm răng. Nó gầm gừ chiếm lối thêm nửa canh giờ rồi mới chịu xuống nước. Người dân lắc đầu, bảo đó là cái giá của kẻ không biết lệ.'
        }
      ]
    },
    {
      code: 'vinh_da_ru_ho_dung_nham',
      titleVi: 'Bài Hát Ru Cho Hồ Dung Nham',
      cityId: 128,
      textVi: 'Bên Hồ Dung Nham Ngủ, lớp vỏ đá đen nứt nẻ phập phồng như ngực người ngủ, kẽ nứt hắt lên ánh đỏ thẫm. Tối nào người trong trại cũng ra ngồi hát ru cho hồ khỏi thức. Năm nay rét dữ, mỡ đốt cạn, một nhóm thanh niên muốn đục vỏ đá dẫn hơi nóng về động, mặc các bà lão can ngăn.',
      choices: [
        {
          label: 'Ngồi hát ru cùng các bà',
          hintVi: 'Giữ lệ cũ, nhưng đám trẻ vẫn sẽ rét.',
          okVi: 'Ngươi học bài hát ru, lời chỉ ba câu lặp lại về tuyết, về con cá và về ngọn núi đang ngủ. Hát tới khuya, lớp vỏ đá thở chậm lại, ánh đỏ dịu như than vùi. Các bà dúi cho ngươi một chiếc bánh nướng trên đá nóng.',
          gains: ['rest', 'mercy']
        },
        {
          label: 'Giúp đám trẻ đục một kẽ nhỏ',
          hintVi: 'Khéo thì hơi nóng về trại, vụng thì hồ có thể thức.',
          okVi: 'Ngươi chọn một kẽ ở rìa hồ, nơi vỏ đá dày nhất, đục một lỗ chỉ bằng ngón tay rồi nối ống xương kình dẫn hơi về. Hơi nóng chảy về động đều đặn, hồ không trở mình. Đám thanh niên reo hò; các bà lão im lặng hồi lâu, rồi gật đầu.',
          gains: ['renown', 'qi'],
          check: { attr: 'int', level: 'hard' },
          failVi: 'Đục được ba nhát, lớp vỏ đá rung lên, một tia nham thạch phụt ra như lưỡi rắn rồi tắt. Cả trại chạy tán loạn. Hồ không thức, nhưng đêm ấy ai cũng ra hát ru, kể cả đám thanh niên, và không ai nhìn ngươi.'
        },
        {
          label: 'Đi nhặt hỏa linh ngọc thay mỡ',
          hintVi: 'Bò dọc mép hồ nóng hầm hập, rất mệt.',
          okVi: 'Ngươi bò dọc mép hồ, nhặt những viên ngọc đỏ kết tinh nơi hơi nóng gặp băng. Bỏng rát cả hai tay, nhưng đủ chia cho mười nhà sưởi qua đợt rét, còn dư một viên cho ngươi. Hai phe đều thôi cãi.',
          gains: ['goods', 'mercy'],
          itemId: 14,
          cost: 'effort',
          check: { attr: 'con', level: 'normal' },
          failVi: 'Hơi nóng hầm hập làm ngươi choáng váng. Ngươi chỉ nhặt được vài mẩu đá vụn, rồi phải bò ngược ra mép băng nằm thở. Đám thanh niên và các bà lão vẫn cãi nhau như chưa có gì.'
        }
      ]
    },
    {
      code: 'vinh_da_ke_troi_nguoi_mu',
      titleVi: 'Kể Bầu Trời Cho Người Mù Tuyết',
      textVi: 'Một thiếu nữ mù tuyết ở {place} ngồi bên cửa, mắt quấn vải đen, ngửa mặt lên trời. Nàng mù từ mùa nắng trắng năm ngoái, giờ đêm dài đã tới mà nàng chưa kịp nhìn lần cuối. Nàng nhờ ngươi kể bầu trời đêm nay trông thế nào, kể thật kỹ, để nàng nhớ cho tới khi mắt lành.',
      choices: [
        {
          label: 'Kể đúng những gì thấy',
          hintVi: 'Lời thật, nếu ngươi đủ khéo để nó đẹp.',
          okVi: 'Ngươi kể về dải sáng lục pha tím buông như rèm, về ngôi sao đỏ ở chân trời nhấp nháy như đèn thuyền, về vầng trăng mảnh như vảy cá. Nàng lắng nghe, môi mấp máy nhắc lại từng chữ. Cuối cùng nàng nói: ngươi kể giống hệt cha ta ngày xưa.',
          gains: ['mercy', 'insight'],
          check: { attr: 'com', level: 'normal' },
          failVi: 'Ngươi kể vụng về, chỉ biết nói xanh và sáng. Nàng mỉm cười, bảo không sao, rồi tự kể trời đêm theo trí nhớ, kỹ tới mức ngươi ngẩng lên mới thấy mình đã bỏ sót cả nửa bầu trời.'
        },
        {
          label: 'Kể một bầu trời đẹp hơn thật',
          hintVi: 'Nàng sẽ vui, nhưng một ngày mắt nàng sẽ lành.',
          okVi: 'Ngươi thêm vào một con rồng sáng bơi giữa các vì sao và một trận mưa sao băng không có thật. Nàng cười khúc khích suốt. Ngươi tự hỏi, ngày nàng bỏ vải ra, nàng sẽ thất vọng, hay sẽ hiểu mình được tặng một bầu trời riêng.',
          gains: ['rest']
        },
        {
          label: 'Đắp thuốc lên mắt nàng',
          hintVi: 'Thuốc tốn linh thạch và chưa chắc hợp.',
          okVi: 'Ngươi mua dược thảo ngoài chợ, giã với tuyết sạch, đắp lên đôi mắt nàng. Tới khuya, nàng hé vải, chảy nước mắt vì chói, nhưng nhìn thấy được một vệt sáng mờ xanh lục. Một vệt thôi, nhưng là của chính nàng.',
          gains: ['mercy', 'renown'],
          cost: 'coin'
        }
      ]
    }
  ],
  traces: [
    {
      code: 'vinh_da_kinh_sao_tue_tinh',
      titleVi: 'Vệt Sao Chổi Trong Gương Đồng',
      toCityId: 78,
      clueVi: 'Ẩn sĩ trên Đài Cực Dạ viết rằng ngôi sao chổi ngươi hứng vào gương từng được ghi lại ở Tuệ Tinh Viên Thành, nơi người ta dựng tháp chỉ để đợi sao chổi trở về.',
      arriveVi: 'Ở Tuệ Tinh Viên Thành, các thầy xem sao mở sổ ghi chép ba trăm năm, chỉ cho ngươi một dòng: lần trước sao chổi ấy đi qua, một học trò của tháp đã theo nó về tận cùng phương nam, mang theo một mảnh gương đồng. Ngươi lấy ra mảnh gương ẩn sĩ đã trao, nó khớp hoàn toàn với khuôn còn treo trên vách tháp. Thầy già nhất bảo người học trò kia chính là vị ẩn sĩ đang ngủ trên băng, và gương thuộc về người đã thay ông canh trời.',
      relic: 'vinh_da_manh_kinh_sao'
    },
    {
      code: 'vinh_da_rang_kinh_san_ho',
      titleVi: 'Đàn Kình Ngư Mang Nhành San Hô',
      toCityId: 109,
      clueVi: 'Hình cành san hô khắc cạnh vạch cuối chiếc răng chỉ về San Hô Trường Thành, dải thành san hô giữa biển ấm, nơi người ta nói kình ngư phương xa tìm về sinh con.',
      arriveVi: 'Ở San Hô Trường Thành, nước biển xanh trong tới mức thấy cá đủ màu bơi dưới chân tường san hô. Một cụ bà thợ lặn dẫn ngươi tới một hốc đá, nơi cất chiếc răng kình ngư khắc vạch y hệt răng của bà thợ khắc ở Kình Cốt Hàn Cảng, chỉ có điều ở đây các vạch bắt đầu đúng ở chỗ bên kia dừng. Đàn kình ngư chưa biến mất, chúng chỉ đổi đường. Bà tặng ngươi chiếc răng, nhờ mang tin về cổng xương hàm phương băng.',
      relic: 'vinh_da_rang_kinh_lich'
    }
  ],
  hidden: [
    {
      code: 'vinh_da_khe_bang_ngan',
      nameVi: 'Khe Băng Lam Biết Ngân',
      cityId: 113,
      textVi: 'Đi dọc Vách Băng Lam tới chỗ không còn dấu chân, ngươi thấy một khe hẹp chỉ vừa một người nghiêng mình. Bên trong, băng xanh thẳm như lòng biển sâu, ánh sao lọt từ trên cao xuống hóa thành muôn sợi sáng lam đan chéo. Gió nam thổi vào, cả khe băng ngân lên một hợp âm dài, mỗi lớp băng hát một nốt riêng, như nghìn năm tuyết rơi đang được đọc lại. Dưới chân ngươi, một lát băng mỏng vừa bong ra, vẫn còn rung theo tiếng hát.',
      relic: 'vinh_da_vay_bang_lam'
    },
    {
      code: 'vinh_da_giac_mo_ho_nham',
      nameVi: 'Giấc Mơ Của Hồ Nham Thạch',
      cityId: 128,
      textVi: 'Có một lối nứt dưới Tháp Băng Nhả Khói men xuống sát đáy Hồ Dung Nham Ngủ. Ở đó, vỏ đá mỏng như lớp băng đầu mùa, qua nó ngươi thấy ánh đỏ cuộn chậm bên dưới thành những hình thù: một con cá voi, một đàn chim, một ngọn núi cúi đầu. Người trong trại bảo đó là giấc mơ của hồ. Hơi ấm phả lên mặt ngươi dịu như hơi thở người mẹ. Trong một hốc nhỏ giữa tro mịn có một hòn đá đen nứt, bên trong một đốm đỏ thở cùng nhịp với cả hồ.',
      relic: 'vinh_da_hat_lua_ngu'
    }
  ],
  mysteries: [
    {
      code: 'vinh_da_bang_cam_dem_thua', cityId: 127,
      titleVi: 'Đàn Băng Cầm Đếm Thừa Một Con',
      relic: 'vinh_da_trung_da_bang_cam',
      stages: {
        start: {
          textVi: 'Người giữ Bãi Băng Cầm Đông ở Kình Cốt Hàn Cảng mỗi canh lại đếm đàn băng cầm đực đứng ấp trứng trên chân. Bảy lần liền, ông đếm ra thừa đúng một con. Đếm lại thì đủ, quay lưng đi rồi đếm nữa thì lại thừa. Ông mất ngủ, nhờ ngươi xem cho ra lẽ trước khi bão tuyết tới.',
          choices: [
            {
              label: 'Chen vào giữa đàn mà đếm',
              hintVi: 'Lạnh, chật, và đàn sẽ cuốn ngươi đi theo.',
              okVi: 'Ngươi chen vào giữa đàn băng cầm, chúng xích lại thành khối, lưng kề lưng chắn gió. Ngươi bị ép trôi theo cả khối, chậm rãi xoay vòng từ rìa vào giữa.',
              gains: [],
              cost: 'effort',
              next: 'giua_dan'
            },
            {
              label: 'Lật sổ đếm của người giữ bãi',
              hintVi: 'Sổ ghi bằng vạch ngắn dài, khó đọc.',
              okVi: 'Sổ ghi đàn đã mấy chục năm. Ngươi nhận ra con thừa luôn xuất hiện từ đúng mùa một con đực già tên Lưng Sẹo chết, mười hai năm trước. Mùa ấy, trứng của nó không ai ấp.',
              failVi: 'Chữ trong sổ là những vạch ngắn dài ngươi không đọc nổi. Người giữ bãi giải thích một hồi, rồi chính ông cũng rối. Hai người đành ra bãi, ngươi chen vào giữa đàn mà đếm.',
              gains: ['insight'],
              check: { attr: 'int', level: 'normal' },
              flag: 'biet_lung_seo',
              next: 'so_cu',
              failNext: 'giua_dan'
            },
            {
              label: 'Hỏi mấy đứa trẻ nhà bên',
              hintVi: 'Trẻ con hay để ý những điều người lớn bỏ qua.',
              okVi: 'Đám trẻ nói chắc nịch: con thừa là hồn của Lưng Sẹo, con băng cầm già hay cho trẻ con vuốt lưng. Chúng bảo nó về để ấp nốt quả trứng của mình. Người giữ bãi nghe được, mặt biến sắc.',
              gains: [],
              next: 'so_cu'
            }
          ]
        },
        giua_dan: {
          textVi: 'Giữa đàn băng cầm là một khoảng ấm lạ lùng, đầy mùi cá và tiếng kêu trầm khàn. Hàng trăm con đực đứng yên, mỗi con giữ một quả trứng trên mu bàn chân, phủ dưới nếp da bụng. Ở chính giữa, một con băng cầm già lông bạc đứng lặng, không thở ra hơi, cũng chẳng con nào chen vào chỗ của nó. Gió bão bắt đầu rít ở rìa đàn.',
          choices: [
            {
              label: 'Đứng cạnh nó qua cơn bão',
              hintVi: 'Cả cơn bão giữa đàn chim, nhưng có thể hiểu nó muốn gì.',
              okVi: 'Ngươi đứng sát con băng cầm bạc, để đàn ép ngươi vào nó. Nó lạnh như đá. Suốt cơn bão nó không nhúc nhích, và khi gió lặng, nó cúi nhìn chân mình như muốn chỉ cho ngươi, rồi tan vào màn tuyết.',
              gains: ['rest'],
              cost: 'effort',
              flag: 'qua_bao',
              next: 'qua_trung'
            },
            {
              label: 'Xua nó ra khỏi đàn',
              hintVi: 'Nhanh gọn, nhưng đàn chim có thể không chịu.',
              okVi: 'Ngươi vung tay, đàn dạt ra. Con băng cầm bạc không chạy, chỉ quay đầu nhìn ngươi bằng đôi mắt đục như băng cũ, rồi tan vào màn tuyết. Bão qua, chỗ nó đứng còn lại một thứ tròn và nhẵn.',
              failVi: 'Đàn băng cầm khép chặt, đẩy ngươi văng ra rìa, ngã sóng soài trên băng. Đợi bão tạnh, ngươi mới chen được vào chỗ con băng cầm bạc từng đứng, nhưng nó đã không còn ở đó.',
              gains: [],
              check: { attr: 'war', level: 'normal' },
              next: 'qua_trung',
              failNext: 'qua_trung'
            },
            {
              label: 'Rút khỏi đàn trước bão',
              hintVi: 'An toàn, nhưng có thể bỏ lỡ điều đang chờ ở giữa.',
              okVi: 'Ngươi chen ra, cùng người giữ bãi trú trong lều đá. Bão qua, ông đếm lại: lần này đàn đủ, không thừa con nào. Ông bảo thôi, có lẽ nó đã đi. Ngươi không rõ mình nhẹ nhõm hay tiếc.',
              gains: ['rest'],
              end: 'fair'
            }
          ]
        },
        so_cu: {
          textVi: 'Người giữ bãi ngồi lặng khi nghe nhắc tới Lưng Sẹo. Ông kể con băng cầm ấy chết khi đang ấp, giữa một cơn bão giống hệt cơn bão đang kéo tới; quả trứng của nó rơi vào một khe băng, không ai tìm thấy. Ngoài bãi, gió đã bắt đầu rít. Đàn băng cầm xích lại thành khối, và ông thề vừa thấy một bóng lông bạc ở giữa.',
          choices: [
            {
              label: 'Tìm khe băng năm xưa',
              hintVi: 'Phải đi ngay trước khi bão ập tới.',
              okVi: 'Ngươi dò theo lời ông, tới một khe băng hẹp gần mép bãi. Dưới đáy, lớp tuyết mười hai năm phủ dày, nhưng ở một chỗ lõm hình bầu dục vẫn tỏa hơi ấm. Ngươi đào lên một vật tròn, mang về đặt giữa bãi. Bão ập tới rồi qua.',
              failVi: 'Bão ập tới khi ngươi còn đang dò. Ngươi phải bò về theo dây chăng, mặt rát như bị cát quất. Khi trời lặng, khe băng đã bị lấp; ngươi quay lại bãi, tới chỗ bóng lông bạc từng đứng.',
              gains: [],
              check: { attr: 'lck', level: 'normal' },
              next: 'qua_trung',
              failNext: 'qua_trung'
            },
            {
              label: 'Ra giữa đàn tìm bóng lông bạc',
              hintVi: 'Đối mặt với thứ ông lão vừa thấy.',
              okVi: 'Ngươi chen vào đàn giữa gió bão. Ở chính giữa, bóng lông bạc vụt tan khi ngươi tới gần. Ngươi đứng đó tới khi bão tạnh, chân lún trong tuyết, cạnh một thứ tròn nhẵn nằm dưới đất.',
              gains: [],
              next: 'qua_trung'
            },
            {
              label: 'Khuyên ông thôi đếm',
              hintVi: 'Để người già được ngủ, để chuyện cũ được yên.',
              okVi: 'Ngươi bảo ông rằng có những con số không cần đúng. Ông cười buồn, gấp sổ lại. Từ đó ông đếm ít đi, ngủ nhiều hơn, và mỗi mùa ấp lại chừa một chỗ trống giữa bãi cho Lưng Sẹo.',
              gains: ['mercy', 'rest'],
              end: 'fair'
            }
          ]
        },
        qua_trung: {
          textVi: 'Bão đã qua. Trước mặt ngươi là một quả trứng xám tròn trịa, cứng và lạnh như đá, nằm giữa một vòng dấu chân băng cầm. Không con nào nhận nó, nhưng cũng không con nào bước qua nó. Người giữ bãi đứng sau lưng ngươi, vừa đếm lại đàn xong: lần này thiếu đúng một con.',
          choices: [
            {
              label: 'Gọi tên Lưng Sẹo',
              hintVi: 'Một cái tên có thể đủ để tiễn đưa.',
              okVi: 'Ngươi khẽ gọi “Lưng Sẹo”. Đàn băng cầm đồng loạt ngẩng đầu, kêu một tiếng trầm dài như tiễn đưa. Quả trứng ấm lên trong tay ngươi, rồi nguội dần thành một hòn đá nhẵn bóng. Từ đêm ấy, người giữ bãi đếm bao nhiêu lần cũng đủ, không thừa không thiếu.',
              gains: ['mercy'],
              needs: 'biet_lung_seo',
              end: 'good'
            },
            {
              label: 'Ấp quả trứng trên mu bàn chân',
              hintVi: 'Làm như con băng cầm đực vẫn làm, suốt một canh dài.',
              okVi: 'Ngươi đặt quả trứng lên mu bàn chân, phủ vạt áo lông như con băng cầm bạc đã làm, đứng như thế tới hết canh. Ngươi nghe tiếng mổ khẽ bên trong, rồi im. Trứng không nở, nhưng ấm mãi. Người giữ bãi bảo Lưng Sẹo đã ấp xong phần của nó, giờ là phần của ngươi.',
              gains: ['rest'],
              needs: 'qua_bao',
              end: 'good'
            },
            {
              label: 'Chôn trứng lại dưới tuyết',
              hintVi: 'Trả nó về chỗ của nó.',
              okVi: 'Ngươi đào một hố nông giữa bãi, đặt trứng xuống, phủ tuyết. Đàn băng cầm lặng lẽ xích lại, đứng che quanh chỗ ấy. Từ đó người giữ bãi đếm ra đàn đủ số, nhưng giữa bãi luôn có một chỗ trống không con nào đứng vào.',
              gains: ['mercy'],
              end: 'fair'
            },
            {
              label: 'Đem trứng bán cho thương nhân',
              hintVi: 'Trứng đá lạ được giá, nhưng không phải của ngươi.',
              okVi: 'Một thương nhân ở cảng trả giá cao cho quả trứng đá lạ. Ngươi bán. Đêm đó người giữ bãi đếm đàn, lại thừa một con, và ông nhìn ngươi bằng đôi mắt không còn tin cậy.',
              gains: ['greed'],
              end: 'fair'
            }
          ]
        }
      }
    },
    {
      code: 'vinh_da_so_chep_hom_qua', cityId: 113,
      titleVi: 'Cuốn Sổ Ghi Chuyện Hôm Qua',
      relic: 'vinh_da_so_viet_nguoc',
      stages: {
        start: {
          textVi: 'Một ẩn sĩ trẻ của Vĩnh Dạ Băng Đài mới lên canh trời được một mùa thì biến mất, chỉ để lại cuốn sổ da hải cẩu trên bàn đá. Các ẩn sĩ già đọc thì thấy chữ viết từ trang cuối lên, mỗi trang ghi đúng chuyện đã xảy ra trên đài hôm qua, kể cả chuyện ngươi tới. Mà mực thì đã khô từ trước hôm ấy.',
          choices: [
            {
              label: 'Đọc trang sổ mới nhất',
              hintVi: 'Chữ ẩn sĩ khó đọc, nhưng có thể giấu lối đi.',
              okVi: 'Trang mới nhất ghi: “Hôm qua, một người lạ sẽ đọc trang này rồi đi về phía Đàn Băng Cầm.” Ngươi hiểu người viết không viết ngược chữ mà viết ngược ngày, như kẻ đang sống lùi. Ngươi gấp sổ, đi về phía Đàn Băng Cầm.',
              failVi: 'Chữ trong sổ nhảy múa dưới ánh đèn mỡ, ngươi đọc mãi một câu mà không hiểu. Chỉ một chữ hiện rõ: Đàn Băng Cầm. Ngươi đi về phía đó.',
              gains: ['insight'],
              check: { attr: 'int', level: 'normal' },
              flag: 'hieu_song_lui',
              next: 'dan_bang_cam',
              failNext: 'dan_bang_cam'
            },
            {
              label: 'Lên chỗ người ấy hay ngồi',
              hintVi: 'Đài cao nhất, gió buốt nhất.',
              okVi: 'Ngươi leo lên Đài Cực Dạ. Trên mặt đá có dấu một người ngồi lâu ngày, bên cạnh khắc bằng mũi dao một hàng vạch đếm ngược từ một trăm. Vạch cuối cùng dừng ở số không.',
              gains: [],
              flag: 'thay_vach_dem',
              next: 'dai_cuc_da'
            },
            {
              label: 'Hỏi các ẩn sĩ già',
              hintVi: 'Họ ít nói và chỉ viết lên đá.',
              okVi: 'Một ẩn sĩ già viết lên phiến đá: “Nó hay ngồi trên Đài Cực Dạ, nhìn xuống mà không nhìn lên.” Ông gõ ngón tay hai lần, ý bảo ngươi tự lên mà xem.',
              gains: ['rest'],
              next: 'dai_cuc_da'
            }
          ]
        },
        dan_bang_cam: {
          textVi: 'Đàn Băng Cầm ở dưới chân đài: hàng trăm con chim đen trắng đứng thẳng lưng, xoay mặt cùng một hướng như đang nghe giảng. Chúng không nhìn biển mà nhìn vào vách băng. Ở đó có những dòng chữ mờ cào trên băng, giống nét chữ trong cuốn sổ, và một lối mòn dẫn vào Vách Băng Lam.',
          choices: [
            {
              label: 'Lần theo lối mòn vào vách',
              hintVi: 'Đi thẳng tới nơi chữ dẫn đường.',
              okVi: 'Ngươi lách qua đàn chim, theo lối mòn vào Vách Băng Lam. Mỗi bước, dấu chân phía trước như vừa in xuống, nhưng lại hướng ra ngoài, như có người đang đi ngược chiều với ngươi mà không bao giờ gặp.',
              gains: [],
              next: 'hang_bang'
            },
            {
              label: 'Chép lại chữ trên vách băng',
              hintVi: 'Tốn sức và cóng tay, nhưng có thể đọc ra lời nhắn.',
              okVi: 'Ngươi ngồi chép tới cóng tay. Ghép lại thành một câu: “Ta sẽ đợi ở chỗ ngươi tìm thấy ta.” Đọc ngược thì thành: “Ngươi đã tìm thấy ta ở chỗ ta đợi.” Ngươi đi vào vách.',
              gains: ['insight'],
              cost: 'effort',
              next: 'hang_bang'
            },
            {
              label: 'Trả sổ cho các ẩn sĩ già',
              hintVi: 'Dừng ở đây, để người trên đài tự lo.',
              okVi: 'Ngươi quay về đặt cuốn sổ lên bàn đá. Các ẩn sĩ già gật đầu, cất nó vào hộc băng. Hôm sau, trang mới nhất ghi: “Hôm qua người lạ đã không đi tiếp.” Ngươi đọc mà thấy trong lòng thiếu mất điều gì.',
              gains: ['rest'],
              end: 'fair'
            }
          ]
        },
        dai_cuc_da: {
          textVi: 'Trên Đài Cực Dạ, gió thổi thẳng từ trung tâm lục địa, lạnh tới mức ánh sao như kêu lách cách. Chỗ người ẩn sĩ trẻ hay ngồi vẫn còn hằn trên đá. Nhìn xuống, ngươi thấy một vệt đèn nhỏ lập lòe trong lòng Vách Băng Lam, nơi không ai sống, chớp tắt theo nhịp như có người đang viết.',
          choices: [
            {
              label: 'Xuống vách theo vệt đèn',
              hintVi: 'Đường xuống trơn, nhưng đèn chỉ lối.',
              okVi: 'Ngươi men theo sườn đài xuống Vách Băng Lam, mắt không rời vệt đèn. Tới gần, ngươi thấy một khe băng sáng mờ, đủ cho một người lách vào.',
              gains: [],
              next: 'hang_bang'
            },
            {
              label: 'Khắc tiếp hàng vạch đếm',
              hintVi: 'Viết thêm điều người kia chưa dám viết.',
              okVi: 'Ngươi khắc thêm một vạch sau số không, rồi một vạch nữa. Vệt đèn dưới vách bỗng đứng yên, như người cầm đèn vừa ngẩng lên nhìn. Ngươi biết người ấy đã thấy ngươi, và đi xuống tìm.',
              gains: ['insight'],
              needs: 'thay_vach_dem',
              flag: 'noi_vach',
              next: 'hang_bang'
            },
            {
              label: 'Báo các ẩn sĩ, không xuống',
              hintVi: 'Để những người hiểu đất này quyết định.',
              okVi: 'Ngươi kể cho các ẩn sĩ già về vệt đèn. Họ chỉ viết lên đá: “Mỗi người có lúc phải tự xuống.” Vệt đèn tắt từ đó, và cuốn sổ không ghi thêm trang nào nữa.',
              gains: ['insight'],
              end: 'fair'
            }
          ]
        },
        hang_bang: {
          textVi: 'Sâu trong Vách Băng Lam là một căn phòng băng nhỏ, vách xanh trong như nước. Một ngọn đèn mỡ cháy trên bệ đá, bên cạnh là ẩn sĩ trẻ đang cắm cúi viết, tóc phủ sương. Hắn ngẩng lên, nhìn ngươi như người quen lâu năm: “Ngươi tới rồi, ta đã viết chuyện này từ hôm qua.” Trên vách sau lưng hắn, những dòng chữ chạy ngược lên trần.',
          choices: [
            {
              label: 'Nói rằng hôm nay là hôm nay',
              hintVi: 'Gọi hắn trở lại với ngày đang sống.',
              okVi: 'Ngươi giải thích rằng hắn đang nhớ ngược, vì sợ quên những ngày canh trời một mình. Hắn ngồi lặng, ngọn bút rơi xuống. Lần đầu tiên sau một mùa, hắn hỏi: “Vậy hôm nay ta làm gì?” Ngươi dẫn hắn về đài. Hắn trao ngươi cuốn sổ, bảo trang đầu để dành cho ngươi viết.',
              gains: ['mercy', 'insight'],
              needs: 'hieu_song_lui',
              end: 'good'
            },
            {
              label: 'Kể về vạch khắc sau số không',
              hintVi: 'Cho hắn thấy con đếm chưa hết.',
              okVi: 'Ngươi kể về những vạch khắc sau số không. Hắn bật cười, tiếng cười đầu tiên vang trong căn phòng băng: hắn đếm ngược tới ngày được rời đài, rồi không biết sau số không là gì. Giờ thì hắn biết. Hắn theo ngươi ra ngoài, để cuốn sổ lại trong tay ngươi.',
              gains: ['rest', 'mercy'],
              needs: 'noi_vach',
              end: 'good'
            },
            {
              label: 'Ngồi xuống cùng hắn viết',
              hintVi: 'Hiểu hắn bằng cách làm như hắn, có thể bị cuốn theo.',
              okVi: 'Ngươi ngồi xuống, cầm bút. Viết được ba dòng thì ngươi thấy mình nhớ ngày mai rõ hơn hôm qua. Ngươi vội đứng dậy bỏ ra ngoài. Hắn không theo. Từ đó, cuốn sổ trên bàn đá ghi thêm một nhân vật: người lạ đã tới rồi đi.',
              gains: ['insight'],
              end: 'fair'
            },
            {
              label: 'Cưỡng ép đưa hắn ra',
              hintVi: 'Hắn yếu, nhưng căn phòng băng có thể không để ngươi đi.',
              okVi: 'Ngươi xốc hắn lên vai, vượt vách băng về đài. Hắn không chống cự, chỉ lẩm nhẩm những ngày đã qua. Các ẩn sĩ già nhận hắn về chăm, nhưng cuốn sổ bị bỏ lại trong vách, và không ai tìm lại được lối vào.',
              failVi: 'Hắn bám chặt bệ đá, ngọn đèn đổ, căn phòng tối sầm. Khi ngươi thắp lại, chỉ còn mình ngươi giữa bốn vách băng trơn. Ngươi lần về theo lối cũ, lòng nặng trĩu.',
              gains: ['renown'],
              check: { attr: 'war', level: 'normal' },
              end: 'fair'
            }
          ]
        }
      }
    }
  ],
  ambient: [
    'Đêm dài ở {place} không có bình minh, chỉ có lúc trời bớt đen, chuyển sang màu xanh thẫm như mực pha nước. Người ta gọi đó là giờ trưa và rủ nhau ra ngoài đứng một lát.',
    'Một con chim hải yến trắng đậu trên mái băng ở {place}, lông xù tròn như nắm tuyết. Nó nhìn ngươi bằng một mắt, rồi rúc đầu vào cánh ngủ tiếp, như ngươi chẳng đáng để thức.',
    'Gió lặng. Ở {place}, ngươi nghe mặt biển đóng băng ở xa kêu lên những tiếng dài như sáo trúc thổi trong hang, lúc trầm lúc bổng, không bao giờ lặp lại.',
    'Mấy ẩn sĩ ngồi quanh đèn mỡ ở {place}, không ai nói một câu. Họ trao nhau những phiến đá nhỏ có viết chữ, đọc xong thì cười khẽ, rồi úp đá xuống như sợ chữ bay mất.',
    'Hơi nước từ suối nóng bốc lên, gặp khí lạnh ở {place} thì đông lại thành muôn tinh thể li ti lấp lánh dưới ánh sao, rơi chậm như bụi bạc rắc từ trên trời.',
    'Có đứa trẻ ở {place} ngồi xếp những khúc xương cá voi nhỏ thành hình con kình ngư, còn thiếu một chiếc vây. Nó đã đi tìm chiếc vây ấy suốt ba mùa đêm dài.'
  ]
};
