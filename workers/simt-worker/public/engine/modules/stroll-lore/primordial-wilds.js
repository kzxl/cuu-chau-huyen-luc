export default {
  continent: 'primordial_wilds',

  relics: [
    {
      code: 'primordial_wilds_whale_bone_song_notes',
      nameVi: 'Đốt Xương Kình Khắc Nốt Hát',
      loreVi: 'Một đốt xương sống cá voi to bằng nắm tay, mặt ngoài khắc chi chít vạch ngắn vạch dài như ghi nhịp. Hai người thợ ở hai đầu đại dương đã khắc cùng một khúc ca mà chưa từng gặp nhau. Áp tai vào lỗ tủy, nghe như có sóng xa đang đếm.'
    },
    {
      code: 'primordial_wilds_porcelain_gourd_adrift',
      nameVi: 'Hồ Lô Sứ Trôi Biển',
      loreVi: 'Chiếc hồ lô sứ men xanh, nút sáp ong, trôi qua ba mùa gió mới dạt vào rạn san hô. Bên trong không còn đan dược, chỉ còn mùi thuốc đắng và một hạt cát đỏ chẳng biết từ đâu chui vào. Lắc lên nghe lạo xạo như ai đang cười khẽ.'
    },
    {
      code: 'primordial_wilds_bird_of_paradise_dawn_plume',
      nameVi: 'Lông Đuôi Cực Lạc Rụng Lúc Rạng Đông',
      loreVi: 'Một chiếc lông đuôi dài hơn cánh tay, sắc vàng cam ngả dần sang tím ở chóp. Người trong trại chỉ nhặt lông chim cực lạc khi nó tự rụng, chưa ai dám nhổ. Đặt nó lên bàn, chóp lông khẽ rung mỗi khi trời sắp sáng.'
    },
    {
      code: 'primordial_wilds_amber_holding_a_spark',
      nameVi: 'Giọt Hổ Phách Giữ Đốm Sáng',
      loreVi: 'Giọt nhựa cây hóa đá nhỏ như hạt đậu, giữa lòng có một đốm sáng xanh không bao giờ tắt. Không ai biết đó là con đom đóm bị nhựa bắt hay một ngôi sao rơi nhầm chỗ. Để trong túi tối, nó soi rõ từng đường chỉ tay.'
    },
    {
      code: 'primordial_wilds_coral_eye_of_statue',
      nameVi: 'Con Mắt San Hô Của Tượng Đá',
      loreVi: 'Một mảnh san hô trắng mài tròn, giữa gắn viên đá đen bóng làm con ngươi. Thợ đảo xưa chỉ lắp mắt cho tượng trong đêm cuối, để tượng bắt đầu trông nom làng. Cầm nó lâu, ngươi thấy như có ai nhìn ngược lại mình, hiền mà nghiêm.'
    },
    {
      code: 'primordial_wilds_warm_red_well_pebble',
      nameVi: 'Hòn Sỏi Đỏ Ấm Như Lòng Bàn Tay',
      loreVi: 'Viên sỏi đỏ nhẵn nhặt bên một giếng nước ẩn giữa đại mạc, lúc nào cũng ấm như vừa nằm trong tay người. Người giữ tranh chấm bảo đó là sỏi chỉ đường, ai mang nó sẽ không quên lối về nguồn nước. Đêm càng lạnh, nó càng ấm.'
    }
  ],

  tales: [
    {
      code: 'primordial_wilds_path_song_under_rock',
      titleVi: 'Bài Ca Chỉ Đường Dưới Chân Đá',
      cityId: 108,
      textVi: 'Nắng chiều đổ xuống, tảng Xích Nham chuyển từ cam sang đỏ thẫm như than hồng. Dưới bóng một cây keo gai, bà lão tóc bạc ngồi gõ hai que gỗ, ngân một khúc ca chậm rãi. Đứa cháu bên cạnh thì thầm với ngươi: mỗi câu hát là một khúc đường, ai thuộc trọn bài sẽ đi xuyên đại mạc mà không chết khát. Bà lão ngừng hát, nhìn ngươi, như chờ xem kẻ lạ muốn gì.',
      choices: [
        {
          label: 'Xin được học một đoạn',
          hintVi: 'Bài ca là của dòng tộc bà; muốn học phải đủ lặng mà nghe.',
          okVi: 'Bà lão chỉ dạy ngươi một đoạn ngắn, đoạn dẫn tới vũng nước mưa gần nhất. Ngươi hát sai ba lần, bà gõ que vào đầu gối ngươi ba lần. Đến lần thứ tư, trong đầu ngươi bỗng hiện ra đồi cát, gốc cây chết, khe đá ướt, đúng theo thứ tự lời ca.',
          gains: ['insight'],
          check: { attr: 'int', level: 'normal' },
          failVi: 'Ngươi cố nhớ nhưng giai điệu cứ trượt đi như cát qua kẽ tay. Bà lão cười hiền, bảo bài ca không chịu ở trong cái đầu đang vội. Ngươi chỉ mang về được nhịp que gõ, đêm ấy cứ văng vẳng bên tai.'
        },
        {
          label: 'Ngồi nghe, không xin gì',
          hintVi: 'Không học được đường, nhưng có lẽ lòng sẽ lặng.',
          okVi: 'Ngươi ngồi xuống cát, không hỏi han. Bà lão hát tiếp cho đến khi mặt trời chìm, tảng đá tím lại rồi đen hẳn. Lúc đứng dậy, bà dúi vào tay ngươi một nhúm cam thảo đại mạc, bảo kẻ biết ngồi im thì đáng được ngậm cho ngọt giọng.',
          gains: ['rest', 'goods'],
          itemId: 32
        },
        {
          label: 'Rót nước tặng người giữ ca',
          hintVi: 'Nước ở đây quý hơn linh thạch; tặng đi rồi ngươi sẽ khát.',
          okVi: 'Ngươi rót đầy bầu nước của đứa cháu từ túi linh thủy mình mang theo. Bà lão gật đầu, kể với lũ trẻ quanh đó rằng có kẻ lạ biết điều. Đêm ấy ngươi khát khô cổ, nhưng sáng ra người trong trại đã gọi ngươi bằng một cái tên riêng.',
          gains: ['mercy', 'renown'],
          cost: 'effort'
        }
      ]
    },
    {
      code: 'primordial_wilds_egg_hatching_on_stall',
      titleVi: 'Quả Trứng Nở Giữa Sạp Hàng',
      textVi: 'Giữa phiên chợ ở {place}, một mụ hàng xén bày thúng trứng rùa biển, quả nào cũng tròn trắng như ngọc, rao rằng ăn vào trơn da sáng mắt. Bỗng một quả nứt toác, chú rùa con thò đầu ra, chớp chớp mắt nhìn ngươi, rồi lạch bạch bò về phía mép bàn như biết bên kia là biển. Mụ hàng xén vội chụp lấy, định nhét trở lại thúng.',
      choices: [
        {
          label: 'Mua cả thúng, gửi về đảo',
          hintVi: 'Tốn linh thạch, phải nhờ thuyền buôn; chưa chắc trứng còn nở kịp.',
          okVi: 'Ngươi trả tiền cả thúng, lót cát ấm, nhờ một chiếc thuyền buôn đi ngang Đảo Rùa Đẻ mang hộ. Lão chủ thuyền vốn ghét chuyện phiền, nhưng thấy chú rùa con nằm trên lòng bàn tay ngươi thì không nói gì, chỉ cẩn thận buộc thúng vào chỗ mát nhất mạn thuyền.',
          gains: ['mercy', 'rest'],
          cost: 'coin'
        },
        {
          label: 'Khuyên mụ đổi nghề buôn',
          hintVi: 'Nói trúng chỗ lợi thì về sau bớt trứng bị bán; nói hỏng thì bị mắng cho.',
          okVi: 'Ngươi chỉ cho mụ thấy dân chài ven biển sẵn lòng trả công cho ai báo được chỗ rùa đẻ, để họ canh giữ. Mụ nhẩm tính một hồi, thấy làm người canh trứng lời hơn bán trứng mà lại chẳng bị ai mắng. Chú rùa con được thả vào chậu nước muối, cả chợ xúm lại xem nó bơi.',
          gains: ['mercy', 'renown'],
          check: { attr: 'pol', level: 'normal' },
          failVi: 'Mụ hàng xén nghe nửa câu đã chống nạnh, bảo đời mụ bán trứng từ thuở con gái, khách lạ thì biết gì cái nghèo. Mụ dọn thúng sang chỗ khác. Ngươi chỉ kịp xin được chú rùa con vừa nở, cầm trong tay mà lòng không yên.'
        },
        {
          label: 'Xin nuôi chú rùa một đêm',
          hintVi: 'Chỉ cứu được một mạng nhỏ; nhưng mạng nhỏ cũng có thể dạy ngươi điều gì đó.',
          okVi: 'Ngươi đặt chú rùa con trong bát nước muối cạnh giường trọ. Cả đêm nó bơi vòng tròn, mũi luôn chĩa về một hướng dù ngươi xoay bát thế nào. Sáng ra ngươi hiểu có những sinh linh mang sẵn bản đồ trong máu, và gửi nó theo người đi biển đầu tiên.',
          gains: ['rest', 'insight']
        }
      ]
    },
    {
      code: 'primordial_wilds_silver_fern_on_ground',
      titleVi: 'Nhánh Dương Xỉ Bạc Đặt Trên Đất',
      cityId: 110,
      textVi: 'Trước cửa nhà hội chạm gỗ, một chiến binh trẻ mặt vẽ hoa văn xoắn ốc bước ra, trợn mắt, lè lưỡi, dậm chân khiến mặt đất rung lên dưới đế giày ngươi. Tiếng hô của hắn vang tới tận vịnh tuyết. Rồi hắn đặt trước mặt ngươi một nhánh dương xỉ bạc và lùi lại, mắt không rời ngươi. Cả dòng người phía sau im phăng phắc.',
      choices: [
        {
          label: 'Cúi nhặt lá, mắt nhìn thẳng',
          hintVi: 'Đó là lễ đón khách; run tay hay quay lưng sẽ thành chuyện xấu hổ.',
          okVi: 'Ngươi cúi xuống nhặt nhánh dương xỉ, không chớp mắt. Chiến binh trẻ thu lưỡi lại, mặt giãn ra, tiến tới chạm trán và mũi với ngươi, hơi thở hai người hòa vào nhau. Một cụ già trong nhà hội cất tiếng hát, và cánh cửa chạm gỗ mở ra đón ngươi.',
          gains: ['renown', 'insight'],
          check: { attr: 'wil', level: 'normal' },
          failVi: 'Tiếng hô quá gần làm ngươi bất giác lùi nửa bước rồi mới nhặt lá. Chiến binh trẻ không giận, nhưng đám trẻ con cười rúc rích suốt buổi. Ngươi vẫn được mời vào, chỉ là ngồi ở hàng cuối, sát đống củi.'
        },
        {
          label: 'Đáp lễ bằng khúc ca sư môn',
          hintVi: 'Khách cũng phải tự xưng mình là ai; giọng dở cũng là thật lòng.',
          okVi: 'Ngươi nhặt lá rồi cất giọng hát bài nhập môn của sư môn, vừa lạc điệu vừa run. Cả nhà hội im một nhịp, rồi bật cười vang, không phải cười chê mà cười vì thích. Vị trưởng lão bảo khách biết hát bài quê mình thì không phải kẻ thù, và mời ngươi ăn khoai nướng trong hố đất.',
          gains: ['rest', 'renown']
        }
      ]
    },
    {
      code: 'primordial_wilds_statue_facing_sea',
      titleVi: 'Pho Tượng Quay Mặt Ra Biển',
      cityId: 111,
      textVi: 'Cả mỏ tạc tượng đang cãi nhau ầm ĩ. Gã thợ học việc vừa đẽo xong một pho tượng đá núi lửa cao gấp ba người, nhưng lại dựng nó quay mặt ra biển, trái với nghìn pho tượng kia đều nhìn vào đất. Gã khăng khăng rằng tổ tiên cũng phải ngó xem thuyền con cháu có về không. Các bô lão giận đỏ mặt, còn lũ hải âu thì đậu đầy trên đầu tượng như chẳng bận tâm.',
      choices: [
        {
          label: 'Bênh vực gã học việc',
          hintVi: 'Có thể đổi được lề lối cũ, cũng có thể khiến cả làng ghét ngươi.',
          okVi: 'Ngươi chỉ ra rằng những pho tượng nhìn vào đất là để che chở người ở nhà, còn kẻ đi biển thì chưa ai trông. Một bô lão có con trai mất ngoài khơi bỗng ngồi phịch xuống, gật đầu. Cuối buổi, làng quyết để pho tượng ấy ở mũi đá, chỉ một pho thôi, và gọi nó là Người Đợi Thuyền.',
          gains: ['renown', 'insight'],
          check: { attr: 'pol', level: 'hard' },
          failVi: 'Ngươi vừa mở lời đã bị một bà cụ chỉ thẳng mặt: khách lạ không có tổ tiên nằm dưới đất này thì đừng xen vào. Cả làng đồng thanh tán thành. Gã học việc nhìn ngươi đầy biết ơn, nhưng cũng chẳng đổi được gì.'
        },
        {
          label: 'Góp sức xoay tượng lại',
          hintVi: 'Dây thừng, đòn bẩy và cả buổi chiều mồ hôi; đổi lại là hòa khí trong làng.',
          okVi: 'Ngươi cùng ba mươi trai làng quấn dây, kê gỗ lăn, hò từng nhịp. Pho tượng nhích từng tấc, rên rỉ trên đá. Mặt trời lặn thì nó đã quay vào trong. Gã học việc buồn thiu, nhưng tối ấy ngươi thấy gã lén khắc một con thuyền nhỏ sau lưng tượng, chỗ chỉ biển mới nhìn thấy.',
          gains: ['mercy', 'qi'],
          cost: 'effort'
        },
        {
          label: 'Xin mua bản vẽ của gã',
          hintVi: 'Ý tưởng lạ có khi đáng giá ở nơi khác; nhưng gã có chịu bán không?',
          okVi: 'Gã học việc ngập ngừng rồi đưa ngươi tấm vỏ cây vẽ than: pho tượng quay ra biển, dưới chân là hàng thuyền nhỏ. Gã bảo nếu làng không cho dựng, ít ra ý nghĩ ấy cũng được đi xa. Ngươi cuộn tấm vỏ cây lại, thấy mình như đang mang hộ ai một lời hứa.',
          gains: ['insight'],
          cost: 'coin'
        }
      ]
    },
    {
      code: 'primordial_wilds_humming_black_stone',
      titleVi: 'Hòn Đá Đen Biết Ngân Nga',
      cityId: 112,
      textVi: 'Bên dòng sông lửa chảy ra biển, hơi nước bốc trắng xóa, một bé gái quàng vòng hoa ôm khư khư hòn đá đen to bằng quả dừa. Hòn đá ấm, thỉnh thoảng ngân rất khẽ như ai hát ru. Bé kể đêm qua nó lăn tới cửa nhà mình. Mẹ bé mặt tái mét, bảo đá do nữ hỏa thần nặn, giữ trong nhà thì bà sẽ đi tìm. Bé lắc đầu, ôm chặt hơn.',
      choices: [
        {
          label: 'Dỗ bé cùng trả đá về sông',
          hintVi: 'Phải thuyết phục một đứa trẻ bướng; đi sát dòng nham thạch cũng chẳng phải chuyện đùa.',
          okVi: 'Ngươi bảo bé rằng hòn đá đang hát vì nhớ mẹ nó. Bé nghĩ một lúc rồi gật. Hai người đặt hòn đá bên mép dòng nham thạch đang nguội dần. Tiếng ngân dứt, hơi nóng phả lên mặt như một cái vuốt má. Từ đó, mỗi sáng bé lại thả một bông hoa xuống chỗ ấy.',
          gains: ['mercy', 'qi'],
          check: { attr: 'com', level: 'easy' },
          failVi: 'Nghe ngươi nói, bé òa khóc, chạy vụt vào bụi cây, hòn đá vẫn trong lòng. Mẹ bé thở dài, cảm ơn ngươi đã thử. Đêm đó ngươi nghe tiếng ngân vọng qua vách lá, vừa buồn vừa dai dẳng như mưa.'
        },
        {
          label: 'Đổi cho bé một món khác',
          hintVi: 'Linh thạch không mua được lòng trẻ, nhưng một món đồ chơi mới thì có thể.',
          okVi: 'Ngươi mua ở chợ một chiếc trống nhỏ bọc da cá, gõ thử vài nhịp. Bé tròn mắt, ngó hòn đá rồi ngó chiếc trống, cuối cùng chìa hòn đá ra như hai thương nhân đổi chác. Mẹ bé tự mang đá ra sông, còn bé gõ trống suốt buổi chiều, ồn đến mức hải âu cũng phải bay đi chỗ khác.',
          gains: ['rest'],
          cost: 'coin'
        }
      ]
    },
    {
      code: 'primordial_wilds_fresh_plucked_feathers',
      titleVi: 'Mớ Lông Vũ Còn Tươi Gốc',
      textVi: 'Một thương nhân áo gấm trải giữa {place} cả tấm lông chim cực lạc vàng cam, đỏ thắm, xanh ngọc, gọi giá rẻ bất ngờ. Một bà cụ đeo vòng hạt đi ngang, dừng lại, mặt tối sầm. Ở Cực Lạc Điểu Trại, người ta chỉ nhặt lông tự rụng, mỗi chiếc phải chờ cả mùa. Ngươi cầm thử một chiếc: gốc lông còn trắng mọng, cứng cáp. Thương nhân cười cười, bảo khách cứ chọn, hàng hiếm không có lần sau.',
      choices: [
        {
          label: 'Vạch mặt hắn trước đám đông',
          hintVi: 'Cần chứng cứ rõ ràng; nói sai thì chính ngươi mang tiếng vu oan.',
          okVi: 'Ngươi giơ chiếc lông lên, chỉ cho mọi người thấy gốc lông còn tươi, rồi so với chiếc lông rụng bà cụ cài trên tóc, gốc đã khô và trong. Đám đông xôn xao. Người coi chợ kéo tới, tịch thu cả tấm lông và dẫn thương nhân đi. Bà cụ nắm tay ngươi rất lâu, không nói gì.',
          gains: ['renown', 'mercy'],
          check: { attr: 'int', level: 'normal' },
          failVi: 'Ngươi nói mãi mà không giải thích được vì sao chiếc lông này khác chiếc kia. Thương nhân lớn giọng bảo ngươi muốn ép giá. Vài người bỏ đi, vài người nhìn ngươi ngờ vực. Chiều đó sạp hàng dọn sớm, không rõ vì xấu hổ hay vì đã bán hết.'
        },
        {
          label: 'Lặng lẽ mua hết để chôn',
          hintVi: 'Không ai bị làm nhục, nhưng có khi lại khiến hắn tìm đường quay lại.',
          okVi: 'Ngươi trả tiền mua cả tấm, rồi theo bà cụ ra gốc cây lớn nhất phố, đào hố chôn theo cách người Cực Lạc Điểu Trại vẫn làm với chim chết. Bà cụ đứng lại hát một câu bằng thứ tiếng ngươi không hiểu. Còn thương nhân kia đã rời đi, túi nặng hơn, chẳng biết về phương nào.',
          gains: ['mercy'],
          cost: 'coin'
        },
        {
          label: 'Giả làm khách hỏi mối hàng',
          hintVi: 'Moi được tin về bọn bẫy chim; nhưng bà cụ sẽ nhìn ngươi như kẻ ham của.',
          okVi: 'Ngươi tấm tắc khen hàng đẹp rồi khéo léo hỏi chỗ lấy. Thương nhân hạ giọng: trên núi có một bọn giăng lưới nhựa cây trên ngọn cây hội. Ngươi chạy theo bà cụ kể lại, thấy ánh mắt bà đổi từ khinh sang ngạc nhiên. Mấy hôm sau nghe tin lưới đã bị gỡ sạch.',
          gains: ['insight']
        }
      ]
    },
    {
      code: 'primordial_wilds_singer_losing_voice',
      titleVi: 'Ca Nương Mất Giọng Trước Giờ Diễn',
      cityId: 126,
      textVi: 'Sau hậu trường ca đài mái xếp như cánh buồm, nàng ca nương chính của đêm nay ôm cổ họng, chỉ phát ra được tiếng khàn như bản lề gỉ. Gió vịnh đã thổi lạnh suốt ba hôm. Ông bầu gánh đi tới đi lui, vò nát cả tờ chương trình. Ngoài kia, khán giả đã ngồi kín, sóng vỗ vào chân đài như đang giục giã.',
      choices: [
        {
          label: 'Truyền chân khí ấm họng nàng',
          hintVi: 'Tốn khí lực của ngươi; nếu sai mạch, nàng còn khàn hơn.',
          okVi: 'Ngươi đặt hai ngón tay dưới cằm nàng, dẫn một luồng khí ấm chạy dọc yết hầu. Nàng ho một tiếng rồi thử ngân: giọng trong lại, còn ngọt hơn cũ. Đêm ấy nàng hát như sóng dâng, và trong lời cảm tạ cuối buổi, nàng nhắc tới một vị khách lạ đứng sau cánh gà.',
          gains: ['renown', 'mercy'],
          cost: 'effort',
          check: { attr: 'con', level: 'normal' },
          failVi: 'Luồng khí ngươi truyền đi quá nóng, nàng giật mình, giọng vỡ hẳn. Ông bầu đành ra xin lỗi khán giả, đổi sang tiết mục đánh trống. Nàng không trách ngươi, chỉ ngồi lặng ngắm vịnh, còn ngươi mệt rã người mà chẳng giúp được gì.'
        },
        {
          label: 'Mời cả bến vào hát chung',
          hintVi: 'Một trò liều: biến đêm diễn thành hội hát, ông bầu có thể nổi giận.',
          okVi: 'Ngươi bảo ông bầu mở cửa ra phía bến, mời phu thuyền và người bán cá vào hát cùng. Ca nương chỉ cần gõ nhịp và mỉm cười. Bài hò kéo lưới vang dậy cả vịnh, khán giả quý tộc lúng túng một lúc rồi cũng vỗ tay theo. Ông bầu lau mồ hôi, lẩm bẩm rằng đêm nay bán được nhiều rượu hơn mọi khi.',
          gains: ['rest', 'renown']
        }
      ]
    },
    {
      code: 'primordial_wilds_talkative_gold_crest_parrot',
      titleVi: 'Con Vẹt Mào Vàng Lắm Mồm',
      textVi: 'Trên mái một quán trà ở {place}, con vẹt trắng mào vàng nghiêng đầu, gào to bằng đúng giọng ông chủ tiệm cầm đồ bên cạnh: "Chìa khóa giấu dưới hũ mắm! Chìa khóa giấu dưới hũ mắm!" Ông chủ tiệm mặt đỏ như gấc, cầm sào khua loạn mà chẳng chạm nổi cái lông nào. Mấy gã lạ mặt ngồi góc quán đã thôi uống trà, chăm chú nghe.',
      choices: [
        {
          label: 'Dụ vẹt xuống bằng hạt dưa',
          hintVi: 'Vẹt khôn lắm; nếu hụt, nó sẽ bay đi rêu rao khắp phố.',
          okVi: 'Ngươi rải một vốc hạt dưa lên bàn, ngồi im như tượng. Con vẹt ngó nghiêng rất lâu rồi đáp xuống, mổ hạt và trèo lên vai ngươi như quen biết đã lâu. Ông chủ tiệm mừng rỡ, dời chìa khóa đi ngay trong ngày, biếu ngươi chút linh thạch. Đám người góc quán lặng lẽ trả tiền ra về.',
          gains: ['coin', 'renown'],
          check: { attr: 'lck', level: 'normal' },
          failVi: 'Con vẹt nhìn đống hạt dưa, nhìn ngươi, rồi cười khanh khách bằng giọng một bà cụ, vỗ cánh bay sang mái khác, vẫn gào câu cũ. Ông chủ tiệm ôm đầu. Ngươi đành phủi tay, còn lũ trẻ con thì nhại theo con vẹt suốt buổi chiều.'
        },
        {
          label: 'Dạy vẹt thêm câu cho rối',
          hintVi: 'Mất cả buổi lặp đi lặp lại; được thì kẻ gian chẳng biết đâu là thật.',
          okVi: 'Ngươi ngồi dưới mái quán lặp mãi: "Chìa khóa trong bụng cá!" rồi "Chìa khóa dưới gốc dừa!" Đến chiều, con vẹt đã gào lẫn lộn năm chỗ giấu khác nhau, chỗ nào nghe cũng thật. Đám người góc quán chửi thề bỏ đi. Ông chủ tiệm thì cười đến chảy nước mắt.',
          gains: ['mercy', 'insight'],
          cost: 'effort'
        }
      ]
    },
    {
      code: 'primordial_wilds_sailor_whale_song',
      titleVi: 'Lão Thủy Thủ Ngân Khúc Ca Cá Voi',
      cityId: 109,
      textVi: 'Trong quán trọ ở {place}, đêm nào lão thủy thủ già cũng ngồi một góc, ngân một khúc ca không lời, trầm như tiếng chuông chìm đáy biển. Lão bảo đã nghe đàn cá voi hát khúc này ở Bến Cá Voi mùa trước. Điều lạ là giữa khúc ca có ba âm lặp lại, giống hệt tên đứa con trai lão đã theo thuyền buôn lên vùng biển băng phương bắc mười năm, rồi bặt tin.',
      choices: [
        {
          label: 'Khắc nhịp ca lên mảnh gỗ',
          hintVi: 'Nếu ghi đúng, có thể lần ra nơi khúc ca bắt đầu.',
          okVi: 'Ngươi bảo lão hát chậm lại, rồi khắc từng vạch ngắn dài lên một mảnh gỗ trôi. Gần sáng, mảnh gỗ đã thành một bản nhạc câm. Lão thủy thủ sờ mãi lên những vết khắc, bảo người phương bắc vẫn khắc xương cá voi y như vậy, nhất là ở Kình Cốt Hàn Cảng.',
          gains: ['insight'],
          check: { attr: 'int', level: 'easy' },
          failVi: 'Lão hát lúc nhanh lúc chậm, có khi quên một đoạn rồi quay lại từ đầu. Ngươi khắc được nửa chừng thì loạn hết, mảnh gỗ chỉ còn như vết chim mổ. Lão vẫn xin giữ nó, bảo cũng là một kỷ niệm, rồi ngân tiếp đến khuya.',
          trace: 'primordial_wilds_song_across_ice_sea'
        },
        {
          label: 'Ngồi cạnh lão đến sáng',
          hintVi: 'Không giải được bí ẩn, nhưng một người cha không phải nhớ con một mình.',
          okVi: 'Ngươi ngồi cạnh lão, rót cho lão chén rượu dừa. Lão kể về đứa con: thích hát, ghét cá khô, xuống tàu lên Kình Cốt Hàn Cảng rồi bặt tin. Khi tiếng ngân tắt, lão nói khẽ rằng nếu ngươi có đi về phương bắc, nhờ ngươi hỏi giùm xem ở đó có ai biết hát khúc này.',
          gains: ['mercy', 'rest'],
          trace: 'primordial_wilds_song_across_ice_sea'
        }
      ]
    },
    {
      code: 'primordial_wilds_gourd_with_foreign_seal',
      titleVi: 'Chiếc Hồ Lô Khắc Chữ Phương Xa',
      textVi: 'Thằng bé da rám nắng vẫy rối rít khi ngươi đi qua {place}, chìa ra chiếc hồ lô sứ men xanh nó vớt được ở rạn san hô ngoài khơi. Nút sáp ong còn nguyên, trên thân có mấy dòng chữ triện đã mờ, nét chữ của đất liền phương tây bắc, xa lắm. Nó muốn đổi lấy linh thạch mua lưỡi câu mới. Lắc lên, bên trong lạo xạo như có cát, lại thoảng mùi thuốc đắng.',
      choices: [
        {
          label: 'Đọc dòng chữ trên thân',
          hintVi: 'Chữ triện cổ lại bị nước biển mài mòn; đọc ra có thể biết ai đã thả nó.',
          okVi: 'Ngươi xoay hồ lô dưới nắng, lần từng nét. Dòng chữ là tên một lò đan và lời nhắn: thuốc này luyện hỏng, xin biển mang đi cho xa. Phía dưới là dấu triện của Doanh Châu Đan Thành. Thằng bé nghe xong thì sợ, nhất định không giữ nữa, dúi luôn vào tay ngươi.',
          gains: ['insight'],
          check: { attr: 'int', level: 'hard' },
          failVi: 'Nét chữ mòn quá, ngươi chỉ nhận ra được chữ "đan" và một chữ trông như "biển". Thằng bé chán, cầm hồ lô chạy đi tìm người khác đổi. Ngươi đứng lại với mùi thuốc đắng còn vương trên đầu ngón tay.',
          trace: 'primordial_wilds_alchemy_furnace_to_sea'
        },
        {
          label: 'Đổi linh thạch cho thằng bé',
          hintVi: 'Được món đồ lạ và một nụ cười; còn ý nghĩa của nó thì để sau.',
          okVi: 'Ngươi trả cho thằng bé đủ tiền mua cả bó lưỡi câu. Nó reo lên rồi chạy biến. Tối ấy, dưới đèn trọ, ngươi soi kỹ đáy hồ lô và thấy một con dấu nhỏ in chìm trong men: tên một lò đan ở Doanh Châu Đan Thành, bên kia biển cả.',
          gains: ['mercy'],
          cost: 'coin',
          trace: 'primordial_wilds_alchemy_furnace_to_sea'
        },
        {
          label: 'Bảo bé thả nó lại biển',
          hintVi: 'Đồ biển mang tới có khi nên để biển mang đi; nhưng thằng bé sẽ tiếc.',
          okVi: 'Ngươi kể cho thằng bé rằng người đi biển tin đồ dạt vào bờ mang theo ước nguyện của kẻ thả nó. Nó nghĩ ngợi rồi chạy ra mỏm đá, ném hồ lô thật xa. Hai người đứng nhìn nó dập dềnh cho tới khi khuất hẳn. Ngươi tặng nó lưỡi câu của mình, thấy lòng nhẹ hẳn.',
          gains: ['rest', 'mercy']
        }
      ]
    }
  ],

  traces: [
    {
      code: 'primordial_wilds_song_across_ice_sea',
      titleVi: 'Khúc Ca Vượt Biển Băng',
      toCityId: 127,
      clueVi: 'Ba âm trầm trong khúc ca cá voi trùng với lối khắc vạch trên xương cá voi của dân biển lạnh. Lão thủy thủ nhờ ngươi lên Kình Cốt Hàn Cảng, tìm xem còn ai nhớ tên con trai lão.',
      arriveVi: 'Kình Cốt Hàn Cảng lạnh buốt, mái nhà gác trên xương sườn cá voi phủ tuyết. Ngươi ngân ba âm ấy trong một xưởng khắc, và lão thợ già đánh rơi cả dao. Lão kể từng có một chàng trai phương nam ở đây, chiều nào cũng ra cầu tàu hát cho cá voi nghe, mùa đông năm ngoái đã theo đàn cá về nam bằng thuyền nhỏ. Trước khi đi, chàng để lại một đốt xương khắc bài hát, nhờ ai xuôi phương nam thì mang hộ cho cha.',
      relic: 'primordial_wilds_whale_bone_song_notes'
    },
    {
      code: 'primordial_wilds_alchemy_furnace_to_sea',
      titleVi: 'Lò Đan Thả Thuốc Xuống Biển',
      toCityId: 30,
      clueVi: 'Dấu triện in dưới đáy hồ lô là của một lò đan ở Doanh Châu Đan Thành. Thuốc hỏng mà phải thả tận ra biển, hẳn người luyện có chuyện không muốn ai biết.',
      arriveVi: 'Ở Doanh Châu Đan Thành, khói lò đan bay như mây trên mặt biển. Lò ghi trên dấu triện thuộc về một nữ đan sư đã bạc tóc. Bà cầm hồ lô, im lặng rất lâu rồi bật cười: năm ấy bà luyện thử một viên đan có cát đỏ của đại mạc phương nam, viên đan nổ, bà xấu hổ thả xuống biển. Không ngờ biển lại đưa nó về gần quê của hạt cát. Bà trả hồ lô cho ngươi, dặn giữ lấy mà nhớ: thất bại cũng biết đường về nhà.',
      relic: 'primordial_wilds_porcelain_gourd_adrift'
    }
  ],

  hidden: [
    {
      code: 'primordial_wilds_quiet_galaxy_cave_roof',
      nameVi: 'Trần Động Ngân Hà Lặng',
      cityId: 110,
      textVi: 'Theo một khe nước chảy ngầm sau động đom đóm, ngươi phải cúi rạp người, lội nước lạnh tới gối. Rồi khe đá mở ra một hang rộng, tối đến mức không thấy tay mình. Ngươi đứng yên. Từng đốm xanh bắt đầu hiện trên trần, rồi trăm, rồi vạn, kết thành một dòng sông sáng uốn lượn y như ngân hà ngoài trời, chỉ khác là nó soi bóng xuống mặt hồ đen dưới chân. Không một tiếng động ngoài giọt nước rơi. Lúc quay ra, ngươi thấy trong kẽ đá một giọt hổ phách nhỏ, giữa lòng còn một đốm sáng xanh chưa tắt.',
      relic: 'primordial_wilds_amber_holding_a_spark'
    },
    {
      code: 'primordial_wilds_meeting_tree_above_clouds',
      nameVi: 'Ngọn Cây Hội Trên Mây',
      cityId: 125,
      textVi: 'Một cậu bé chăn lợn dẫn ngươi leo sườn núi trước canh năm, qua những vườn khoai cổ ướt sương, tới một cây cổ thụ mọc chênh vênh trên biển mây. Cậu ra hiệu im lặng. Khi tia nắng đầu tiên chạm cành, một con chim cực lạc đáp xuống, xòe đuôi như ngọn lửa, nhảy múa, kêu lanh lảnh, rồi treo ngược mình trên cành mà xòe lông như chiếc quạt vàng. Mây dưới chân tan dần, lộ ra trăm thung lũng khói bếp. Lúc chim bay đi, một chiếc lông đuôi lả lơi rơi xuống, đáp vào tay ngươi như được trao.',
      relic: 'primordial_wilds_bird_of_paradise_dawn_plume'
    }
  ],

  mysteries: [
    {
      code: 'primordial_wilds_thousand_and_first_statue',
      titleVi: 'Pho Tượng Thứ Nghìn Lẻ Một',
      relic: 'primordial_wilds_coral_eye_of_statue',
      stages: {
        start: {
          textVi: 'Ở Thạch Nhân Cô Đảo, người giữ tượng đếm hàng tượng mỗi sáng, và đã ba sáng liền số tượng nhiều hơn một. Pho tượng thừa không ai đẽo, đứng cuối hàng mười lăm, hốc mắt trống rỗng, rêu chưa kịp bám. Dân đảo không dám lại gần. Người giữ tượng nhờ ngươi tìm xem nó từ đâu tới trước đêm trăng tròn.',
          choices: [
            {
              label: 'Đêm lên mỏ tạc tượng rình',
              hintVi: 'Nếu có kẻ đẽo lén, mỏ đá là nơi phải tới; đêm trên mỏ rất lạnh.',
              okVi: 'Ngươi nằm phục giữa những pho tượng dở dang trên sườn mỏ, gió biển lùa buốt xương. Quá nửa đêm, ngươi nghe tiếng đục đá lách cách, đều như nhịp tim, nhưng soi đèn thì chẳng thấy ai. Chỉ có vụn đá mới tinh rơi lả tả dưới chân một pho tượng nằm.',
              gains: ['qi'],
              next: 'carving_yard'
            },
            {
              label: 'Đọc dấu vạch trên bệ tượng',
              hintVi: 'Bệ tượng cổ thường khắc dấu dòng họ; đọc được thì biết tượng là ai.',
              okVi: 'Ngươi quỳ bên bệ, cạo lớp bụi, thấy hình một người chim đang ôm quả trứng. Người giữ tượng tái mặt: đó là dấu của kẻ thắng cuộc đua trứng chim thần ở vách đá, từ thời ông cố của ông. Kẻ ấy chưa từng được tạc tượng vì đã mất tích ngoài biển.',
              failVi: 'Ký hiệu trên bệ chồng chéo như vết sóng, ngươi nhìn mãi không ra. Người giữ tượng thở dài, bảo có lẽ phải lên thẳng mỏ đá, nơi mọi pho tượng chào đời, mới mong hiểu được.',
              check: { attr: 'int', level: 'normal' },
              gains: ['insight'],
              next: 'bird_cliff',
              failNext: 'carving_yard'
            }
          ]
        },
        carving_yard: {
          textVi: 'Mỏ tạc tượng là một vết lõm khổng lồ trên sườn núi lửa, rải đầy những pho tượng nằm ngửa chưa tách khỏi đá, mặt nhìn trời. Ở góc khuất nhất có một bệ trống còn hằn hình một thân người vừa được tách ra, vết đục rất mới. Bên cạnh là chiếc đục đá đen mòn vẹt, cán quấn dây xơ dừa, như ai vừa đặt xuống.',
          choices: [
            {
              label: 'Cầm chiếc đục mang theo',
              hintVi: 'Có thể là manh mối, cũng có thể là đồ nghề của ai đó đang cần.',
              okVi: 'Ngươi cầm chiếc đục lên. Nó nặng hơn vẻ ngoài và ấm như vừa có người nắm. Trên đường xuống núi, ngươi ngoảnh lại thì thấy chiếc bệ trống đã phủ đầy sương, như thể chưa bao giờ có gì ở đó.',
              gains: ['insight'],
              flag: 'holding_chisel',
              next: 'final_night'
            },
            {
              label: 'Để nguyên, xuống làng hỏi',
              hintVi: 'Không động vào đồ người khác; tìm người còn nhớ chuyện xưa.',
              okVi: 'Ngươi để chiếc đục nằm yên, cúi chào bệ trống rồi xuống làng hỏi các bô lão. Một ông lão đang đan lưới nghe chuyện, nhắm mắt nhớ lại rồi đọc ra một cái tên dài, kèm tên cha, tên ông, của người đã mất tích ngoài biển từ thời ông cố ông.',
              gains: ['mercy'],
              flag: 'knows_name',
              next: 'final_night'
            },
            {
              label: 'Khuyên dân đảo hạ tượng xuống',
              hintVi: 'Xong việc nhanh, dân yên lòng, nhưng có thể phá đi điều không nên phá.',
              okVi: 'Ngươi khuyên dân đảo hạ pho tượng thừa xuống, kê nằm úp mặt vào đất như cách xưa vẫn làm với tượng hỏng. Sáng sau, số tượng trở lại như cũ, dân đảo cảm tạ ngươi. Nhưng đêm ấy ngươi mơ thấy một người đứng ngoài biển, gọi mãi mà không ai trả lời.',
              gains: ['renown'],
              end: 'fair'
            }
          ]
        },
        bird_cliff: {
          textVi: 'Vách chim thần dựng đứng trên biển, dưới chân là ba hòn đảo đá nhọn nơi chim nhạn biển về đẻ trứng mỗi mùa. Một bà cụ đan lưới kể rằng xưa kia, ai bơi ra đảo đem được quả trứng đầu mùa về sẽ làm người chim một năm. Có một kẻ đã bơi ra, cầm được trứng, nhưng không bao giờ bơi về. Dân đảo bảo hồn hắn vẫn đi tìm chỗ đứng trong hàng tổ tiên.',
          choices: [
            {
              label: 'Bơi ra đảo đá tìm dấu vết',
              hintVi: 'Sóng dưới vách rất dữ; nhưng có thể hắn còn để lại thứ gì.',
              okVi: 'Ngươi lao xuống làn nước xanh thẫm, sóng quật vào vách như búa. Lên được hòn đảo giữa, ngươi tìm thấy trong khe đá một vỏ trứng hóa đá, mặt trong khắc một cái tên dài bằng nét vạch, kèm tên cha, tên ông. Hắn đã tới được đây, khắc tên lên chiến lợi phẩm, rồi chẳng thể quay về.',
              failVi: 'Sóng hất ngươi vào ghềnh đá ba lần, lần thứ tư ngươi đành bơi vào bờ, toàn thân trầy xước. Bà cụ lau vết thương cho ngươi, bảo biển không cho thì đừng cố đòi, rồi kể chuyện kẻ mất tích đến tận lúc trăng lên.',
              check: { attr: 'con', level: 'hard' },
              gains: ['qi'],
              flag: 'knows_name',
              next: 'final_night',
              failNext: 'final_night'
            },
            {
              label: 'Hỏi bà cụ tên kẻ mất tích',
              hintVi: 'Một cái tên có khi mở được cửa mà sức người không mở nổi.',
              okVi: 'Bà cụ nhắm mắt nhớ lại, rồi đọc ra một cái tên dài, kèm tên cha, tên ông, như kéo một sợi dây thừng nối về quá khứ. Bà bảo tượng tổ tiên chỉ đứng vững khi có người gọi đúng tên. Ngươi lẩm nhẩm cái tên ấy suốt đường về.',
              gains: ['insight', 'mercy'],
              flag: 'knows_name',
              next: 'final_night'
            }
          ]
        },
        final_night: {
          textVi: 'Đêm trăng tròn, ngươi trở lại hàng tượng mười lăm. Pho tượng thừa vẫn đứng cuối hàng, hốc mắt trống hướng vào làng. Gió ngừng hẳn. Ngươi nghe rõ tiếng đục đá lách cách vọng ra từ chính lòng tượng, rồi một giọng trầm như đá nghiến hỏi: có ai biết ta là ai không? Dân đảo đứng xa sau lưng ngươi, nín thở.',
          choices: [
            {
              label: 'Gọi to cái tên đã biết',
              hintVi: 'Một cái tên đúng có thể đưa hồn về chỗ; gọi sai thì chẳng ai đáp.',
              okVi: 'Ngươi đọc to cái tên dài, đủ tên cha, tên ông, từng âm rơi xuống như sỏi vào giếng. Tiếng đục tắt. Pho tượng như thở ra một hơi dài rồi đứng thẳng ngang hàng tổ tiên. Sáng ra, người giữ tượng khắc tên lên bệ, rồi trao ngươi con mắt san hô tìm thấy dưới chân tượng: một mắt nhìn làng, một mắt đi theo người đã đưa nó về nhà.',
              gains: ['mercy', 'renown'],
              needs: 'knows_name',
              end: 'good'
            },
            {
              label: 'Đặt chiếc đục vào tay tượng',
              hintVi: 'Có lẽ kẻ đẽo chưa xong việc; nhưng trao đồ nghề cho đá là chuyện chưa ai làm.',
              okVi: 'Ngươi đặt chiếc đục ấm vào khuỷu tay tượng. Tiếng đục trong lòng đá dồn dập một hồi rồi im. Khi trăng xế, trên ngực tượng hiện ra hình người chim ôm trứng, và từ hốc mắt rơi ra một mảnh san hô trắng mài tròn. Người giữ tượng bảo hồn đá đã tự khắc tên mình, còn con mắt kia là quà cho kẻ trả lại đồ nghề.',
              gains: ['insight', 'mercy'],
              needs: 'holding_chisel',
              end: 'good'
            },
            {
              label: 'Thật lòng đáp là không biết',
              hintVi: 'Thành thật, nhưng có lẽ chẳng giúp hồn đá được yên.',
              okVi: 'Ngươi nói thật: ngươi là khách lạ, không biết tên ai trong đất này. Tiếng đục chậm lại, như buồn. Sáng ra, pho tượng thừa đã biến mất, chỉ còn vết bệ trên cỏ. Dân đảo mừng, nhưng người giữ tượng đứng nhìn chỗ trống rất lâu, và ngươi biết câu hỏi kia vẫn chưa có lời đáp.',
              gains: ['rest'],
              end: 'fair'
            },
            {
              label: 'Mời bô lão ra nhận mặt',
              hintVi: 'Người làng hẳn biết tổ tiên mình; nhưng họ đang sợ.',
              okVi: 'Ngươi dắt các bô lão lại gần. Họ run run sờ mặt đá, bàn cãi đến gà gáy, người bảo giống ông này, người bảo giống bà kia. Cuối cùng họ đặt một vòng lá dưới chân tượng và để nó ở lại, không tên. Tiếng đục thôi vang, nhưng đêm nào người giữ tượng cũng còn nghe tiếng thở dài.',
              gains: ['renown'],
              end: 'fair'
            }
          ]
        }
      }
    },
    {
      code: 'primordial_wilds_red_dots_on_cave_wall',
      titleVi: 'Vòng Chấm Đỏ Trên Vách Hang',
      relic: 'primordial_wilds_warm_red_well_pebble',
      stages: {
        start: {
          textVi: 'Trong hang tranh chấm dưới chân Xích Nham, người giữ tranh, một bà cụ mắt đục như sương, chỉ cho ngươi một điều lạ: vòng chấm trắng tượng trưng cho giếng Mắt Rắn đã ngả sang màu đỏ khô như đất nung. Bà bảo tranh đổi màu là giếng đang gọi. Mùa khô sắp tới, mà trong trại chẳng còn ai thuộc trọn đường đến giếng ấy.',
          choices: [
            {
              label: 'Mang thật nhiều nước lên đường',
              hintVi: 'Đường dài và nóng; mang nặng thì chậm, nhưng chắc ăn hơn.',
              okVi: 'Ngươi đổ đầy ba bầu nước, quấn khăn kín đầu, đi theo hướng bà cụ chỉ. Cát đỏ bỏng qua đế giày, nắng như kim châm sau gáy. Mỗi khi khát, ngươi chỉ dám nhấp một ngụm, để dành phần còn lại cho những gì chưa biết.',
              gains: ['qi'],
              flag: 'carrying_water',
              next: 'dry_well'
            },
            {
              label: 'Xin chép tranh làm bản đồ',
              hintVi: 'Có bản đồ trong tay thì dễ đi, nhưng tranh không phải của ngươi để chép.',
              okVi: 'Bà cụ nghe ngươi xin thì im lặng rất lâu, rồi chỉ cho chép phần đường đi, còn những vòng chấm thiêng thì phải để lại trên vách. Ngươi cúi đầu nhận lời, cầm tấm lụa vẽ vội lên đường, thấy mình mang theo một thứ được tin cậy.',
              gains: ['insight'],
              next: 'dry_well'
            },
            {
              label: 'Nằm dưới sao đêm tìm lối',
              hintVi: 'Người giữ tranh bảo trời đêm cũng là bản đồ; ai đủ lặng mới đọc được.',
              okVi: 'Ngươi nằm ngửa trên cát ngoài cửa hang, nhìn dải ngân hà rắc như bụi trắng. Dần dần, những chấm sao xếp thành hình giống hệt vòng chấm trên vách, và một vệt tối giữa trời như con rắn uốn mình chỉ về phía tây nam.',
              failVi: 'Ngươi nằm suốt đêm mà sao chỉ là sao, lòng cứ nghĩ tới chuyện khát. Sáng ra, ngươi đành theo lời chỉ dẫn mơ hồ của bà cụ mà đi, hai ngày sau mới lần tới được một trũng cát lạ.',
              check: { attr: 'wil', level: 'normal' },
              gains: ['rest'],
              next: 'star_night',
              failNext: 'dry_well'
            }
          ]
        },
        dry_well: {
          textVi: 'Giữa trũng cát là một vòng đá tròn, miệng giếng Mắt Rắn, cạnh đó một cây keo gai chết khô đứng canh như người gác. Lòng giếng khô nứt, chỉ còn bùn đỏ đóng vảy. Dưới đáy, ai đó đã lăn một tảng đá lớn chặn mạch nước, vết kéo còn mới. Gần đó có vệt bánh xe thồ và một đống lửa tàn. Gió đại mạc lùa qua miệng giếng, nghe hu hu như tiếng ai than.',
          choices: [
            {
              label: 'Xuống giếng lăn tảng đá ra',
              hintVi: 'Việc nặng dưới đáy giếng hẹp; nếu đá trượt, ngươi kẹt chân.',
              okVi: 'Ngươi tuột xuống giếng, vai tì vào đá, dồn khí xuống chân mà đẩy. Tảng đá rên một tiếng rồi lăn sang bên. Một dòng nước đục trào lên, rồi trong dần, mát lạnh như sương. Ngươi ngửa mặt uống, thấy cả bầu trời tròn trên miệng giếng.',
              failVi: 'Tảng đá nhúc nhích được một chút rồi lăn ngược lại, đè lên vạt áo ngươi. Ngươi phải xé áo mới thoát lên được, mồ hôi đầm đìa. Mạch nước vẫn bị chặn, giếng vẫn khô, và trời đã ngả về chiều.',
              check: { attr: 'war', level: 'normal' },
              gains: ['qi', 'mercy'],
              next: 'star_night',
              failNext: 'star_night'
            },
            {
              label: 'Lần theo vệt bánh xe thồ',
              hintVi: 'Kẻ chặn giếng hẳn có lý do; tìm ra họ có thể gặp rắc rối.',
              okVi: 'Ngươi theo vệt bánh xe tới một bãi trú, nơi đoàn buôn muối đang dựng lều. Trưởng đoàn thừa nhận đã chặn giếng để dân trại phải mua nước của y. Ngươi không động thủ, chỉ nói rằng đất này nhớ mặt mọi kẻ qua đường. Y cúi đầu, hứa đêm nay sẽ tự tay mở lại.',
              gains: ['insight'],
              next: 'star_night'
            },
            {
              label: 'Quay về báo người giữ tranh',
              hintVi: 'An toàn, nhưng đường về dài và mùa khô không chờ ai.',
              okVi: 'Ngươi quay về hang tranh, kể lại mọi chuyện. Bà cụ gọi trai tráng trong trại mang dây và đòn bẩy đi mở giếng. Nước về, nhưng vòng chấm trên vách chỉ trắng lại một nửa. Bà bảo giếng còn một nỗi buồn chưa ai nghe, rồi cảm ơn ngươi bằng một nắm cam thảo.',
              gains: ['rest'],
              end: 'fair'
            }
          ]
        },
        star_night: {
          textVi: 'Đêm buông xuống đại mạc, lạnh buốt sau cái nóng ban ngày. Dải ngân hà vắt ngang trời, vệt tối hình con rắn giữa nó chỉ thẳng xuống vòng đá tròn của giếng Mắt Rắn. Bên vòng đá, một ông lão gầy guộc ngồi cạnh đống lửa nhỏ, như đã chờ sẵn từ lâu. Ông bảo mình là người hát giữ giếng cuối cùng, và hỏi ngươi định lấy gì trả cho nước.',
          choices: [
            {
              label: 'Rót bầu nước cuối cho ông',
              hintVi: 'Trả nước bằng nước, theo lề luật đại mạc; ngươi sẽ đi về trong khát.',
              okVi: 'Ngươi rót phần nước cuối cùng vào bát gỗ của ông. Ông uống một ngụm, phần còn lại đổ xuống miệng giếng, khẽ hát. Ông bảo nước mượn đường thì phải trả đường, rồi dúi vào tay ngươi một hòn sỏi đỏ ấm, dặn mang về cho người giữ tranh xem.',
              gains: ['mercy'],
              needs: 'carrying_water',
              flag: 'received_pebble',
              next: 'council'
            },
            {
              label: 'Hát lại khúc ca dẫn đường',
              hintVi: 'Nếu từng nghe, đây là lúc; nếu không, chỉ còn giọng thật lòng.',
              okVi: 'Ngươi cất giọng, ngắc ngứ ghép những câu ca từng nghe ở chân Xích Nham. Ông lão nhắm mắt, sửa cho ngươi từng chữ, rồi cùng hát. Khi khúc ca dứt, ông lấy từ đống lửa ra một hòn sỏi đỏ ấm, bảo ai hát được đường thì đáng mang nó về.',
              failVi: 'Giọng ngươi vỡ giữa chừng, lời ca lẫn lộn. Ông lão chỉ cười, bảo đường hát sai thì đường giận, rồi quay mặt vào lửa. Ngươi ngồi đến sáng mà ông không nói thêm câu nào, đành lặng lẽ quay về.',
              check: { attr: 'com', level: 'normal' },
              gains: ['insight', 'renown'],
              flag: 'received_pebble',
              next: 'council',
              failNext: 'council'
            },
            {
              label: 'Hỏi vì sao tranh đổi màu',
              hintVi: 'Biết nguyên do có khi quý hơn mọi món quà.',
              okVi: 'Ông lão kể: mỗi giếng có một người hát giữ, khi người hát giữ già đi mà chưa ai nối lời, giếng sẽ buồn, tranh sẽ đỏ. Ông đã già lắm rồi. Ông nhìn ngươi rất lâu nhưng không đưa gì cả, chỉ bảo về hang hỏi xem trại có đứa trẻ nào chịu đi học hát.',
              gains: ['insight'],
              next: 'council'
            }
          ]
        },
        council: {
          textVi: 'Ngươi trở lại hang tranh dưới chân Xích Nham đúng lúc mặt trời lặn, tảng đá đỏ rực như đang thở. Cả trại tụ trước cửa hang. Bà cụ giữ tranh đứng bên vòng chấm trên vách, chờ nghe ngươi kể. Lũ trẻ ngồi xếp hàng, mắt tròn xoe. Ánh lửa hắt lên vách, những vòng chấm như đang nhấp nháy.',
          choices: [
            {
              label: 'Trao hòn sỏi cho bà cụ',
              hintVi: 'Vật của người hát giữ giếng; trao đúng người thì giếng có kẻ nối lời.',
              okVi: 'Bà cụ đỡ hòn sỏi bằng hai tay, áp lên má, rồi gọi một bé gái gầy nhom ra, đặt sỏi vào tay bé. Đêm ấy, vòng chấm trên vách trắng dần như sương tụ. Sáng ra, bà trả hòn sỏi lại cho ngươi, bảo bé đã nhớ đường, còn sỏi nên đi theo kẻ đã mang lời về; mai kia lỡ khát, nó sẽ ấm lên dẫn lối.',
              gains: ['mercy', 'insight'],
              needs: 'received_pebble',
              end: 'good'
            },
            {
              label: 'Kể lại mọi điều đã thấy',
              hintVi: 'Lời kể thật lòng; liệu có đủ để trại tìm người nối lời?',
              okVi: 'Ngươi kể từ đầu tới cuối, không thêm không bớt. Cả trại lặng nghe. Bà cụ cảm ơn, bảo mùa sau sẽ cử người đi học hát với ông lão giữ giếng, nếu ông còn đợi được. Vòng chấm trên vách vẫn đỏ, nhưng có vẻ dịu đi một chút.',
              gains: ['renown'],
              end: 'fair'
            },
            {
              label: 'Ở lại dạy trẻ cách tìm nước',
              hintVi: 'Mất nhiều ngày; điều ngươi biết chỉ là cách của người ngoài.',
              okVi: 'Ngươi ở lại thêm mấy hôm, chỉ cho lũ trẻ cách đọc gió, đào cát tìm hơi ẩm, nhận ra loài cây báo nước. Chúng học nhanh, lại dạy ngược cho ngươi những điều ngươi chưa từng biết. Vòng chấm trên vách chưa trắng lại, nhưng tiếng cười trong hang thì nhiều hơn.',
              gains: ['mercy', 'rest'],
              end: 'fair'
            }
          ]
        }
      }
    }
  ],

  ambient: [
    'Ở {place}, một con thằn lằn gai nằm phơi trên bậu cửa, da đổi màu theo bóng nắng, chẳng buồn nhúc nhích khi ngươi đi ngang.',
    'Gió chiều mang mùi muối và khói gỗ thơm tới {place}; đâu đó có người gõ nhịp que gỗ, chậm rãi như đếm bước chân của ai đi xa.',
    'Một đàn vẹt ngũ sắc ào xuống tán cây bên đường ở {place}, cãi nhau om sòm một hồi rồi lại ào đi, để lại cành lá còn đung đưa.',
    'Bà cụ bán vòng hoa ở {place} ngồi kết từng bông vàng vào sợi xơ dừa, tay không ngừng, miệng ngân một câu hát chẳng có hồi kết.',
    'Mưa rào đổ xuống {place} chỉ vừa cạn một chén trà rồi tạnh; đất đỏ bốc hơi, mùi đất ướt thơm như bánh mới ra lò.',
    'Đêm ở {place}, trời trong đến mức ngân hà đổ bóng; có người chỉ cho đứa trẻ một vệt tối giữa sao, bảo đó là con chim lớn đang ấp trứng.'
  ]
};
