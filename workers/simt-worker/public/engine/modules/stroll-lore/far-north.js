export default {
  continent: 'far_north',
  relics: [
    {
      code: 'far_north_reindeer_bone_star',
      nameVi: 'Ngôi Sao Xương Tuần Lộc',
      loreVi: 'Năm cánh sao gọt từ xương ức một con tuần lộc đầu đàn, mỗi cánh khắc một hướng gió. Người chăn treo nó trước lều để đàn biết đường về; đặt lên lòng bàn tay, cánh hướng bắc luôn hơi ấm hơn bốn cánh kia.'
    },
    {
      code: 'far_north_unmelting_ice_bell',
      nameVi: 'Chuông Băng Không Tan',
      loreVi: 'Quả chuông nhỏ bằng nắm tay, đúc từ băng lõi hồ sâu, đã qua ba mùa hè dưới nắng sa mạc mà không chảy một giọt. Gõ vào không ra tiếng, chỉ thấy hơi thở người gõ đông lại thành sương trắng.'
    },
    {
      code: 'far_north_ivory_wind_comb',
      nameVi: 'Lược Ngà Khắc Gió',
      loreVi: 'Chiếc lược ngà cự tượng, răng lược mảnh như sợi cỏ đông. Thợ khắc xưa chạm lên sống lược đường đi của một cơn gió; chải tóc bằng nó thì nghe tiếng tuyết rơi trên một đồng cỏ không ai biết ở đâu.'
    },
    {
      code: 'far_north_smoke_keeping_stone',
      nameVi: 'Hòn Đá Giữ Khói',
      loreVi: 'Viên đá núi lửa xám, rỗng như tổ ong, bên trong nhốt một sợi khói trắng cứ cuộn mãi không tan. Ngư dân Cảng Khói Trắng tin ai giữ nó sẽ không bao giờ lạc mất đường về bếp nhà mình.'
    },
    {
      code: 'far_north_silver_salmon_drum',
      nameVi: 'Trống Da Cá Hồi Bạc',
      loreVi: 'Mặt trống căng bằng da cá hồi khâu ghép, vành trống là rễ cây lùn uốn lại. Nó chỉ kêu khi đặt sát mặt băng, và tiếng kêu nghe như từ đáy hồ vọng ngược lên, chậm hơn nhịp tay một hơi thở.'
    },
    {
      code: 'far_north_reindeer_fur_map',
      nameVi: 'Tấm Bản Đồ Dệt Lông Tuần Lộc',
      loreVi: 'Tấm thảm nhỏ dệt lông tuần lộc nhuộm vỏ thông, chỉ vẽ một dãy núi đen và một đường chỉ đỏ chạy dọc. Chỗ chỉ từng đứt rồi được nối, lông thảm lạnh hơn hẳn, như vẫn còn gió hẻm thổi qua.'
    }
  ],
  tales: [
    {
      code: 'far_north_child_counting_aurora',
      titleVi: 'Đứa Trẻ Đếm Dải Cực Quang',
      cityId: 61,
      textVi: 'Trên Đài Ngắm Cực Quang, một bé gái quấn da tuần lộc ngồi đếm từng nếp gấp của dải sáng lục bích, miệng lẩm nhẩm không ngừng. Mẹ nó dặn: đếm đủ chín mươi chín nếp thì cha nó, người đi săn hải cẩu từ mùa trước, sẽ thấy đường về. Đêm nay mây kéo tới từ biển, nó mới đếm được sáu mươi mốt, môi đã tím, mà nhất định không chịu vào lều.',
      choices: [
        {
          label: 'Ngồi đếm tiếp cùng nó',
          hintVi: 'Đêm dài, gió buốt, nhưng đứa trẻ sẽ không phải đếm một mình.',
          okVi: 'Ngươi ngồi xuống sau lưng nó, che gió bằng tà áo. Hai giọng đếm xen nhau, có lúc cãi nhau một nếp là đúng hay sai. Gần sáng, nó ngủ gục trên đầu gối ngươi ở nếp thứ chín mươi tư. Ngươi đếm nốt năm nếp cuối thật khẽ, rồi bế nó về lều. Người mẹ không nói gì, chỉ rót cho ngươi một bát trà mỡ nóng.',
          gains: ['mercy', 'rest'],
          cost: 'effort'
        },
        {
          label: 'Kể cho nó nghe về sao bắc',
          hintVi: 'Có thể nó sẽ chịu vào lều, cũng có thể nó sẽ ghét ngươi.',
          okVi: 'Ngươi kể rằng người đi săn nhìn sao bắc mà về, chứ không nhìn cực quang; cực quang là để người ở nhà khỏi buồn. Nó nghĩ rất lâu rồi bảo: vậy con đếm cho đỡ buồn thôi, vào lều đếm tiếp cũng được. Mẹ nó thở phào, giúi vào tay ngươi một nắm thịt khô.',
          gains: ['insight', 'mercy'],
          check: { attr: 'com', level: 'normal' },
          failVi: 'Ngươi vừa nhắc tới sao bắc, nó đã bịt tai hét lên rằng ngươi không biết gì. Tiếng hét làm mấy con chó kéo xe sủa vang cả trại. Người mẹ ra bế nó vào, liếc ngươi một cái lạnh hơn gió bấc.'
        },
        {
          label: 'Dùng linh lực vén mây',
          hintVi: 'Tốn sức, và cả trại sẽ trông thấy.',
          okVi: 'Ngươi vận khí đẩy ngược làn mây đang lấn tới. Mây lùi chậm như đàn tuần lộc bị lùa. Dải sáng hiện ra đủ đầy, đứa bé reo lên, đếm một mạch tới chín mươi chín. Sáng hôm sau cả trại gọi ngươi là người đuổi mây.',
          gains: ['renown', 'qi'],
          cost: 'effort',
          check: { attr: 'wil', level: 'hard' },
          failVi: 'Mây không lùi, chỉ xoáy lại rồi rắc xuống một trận tuyết hạt nhỏ. Đứa bé tưởng trời giận, khóc òa. Ngươi ngồi cạnh nó tới lúc mẹ nó ra tìm, hai tay tê dại vì linh lực cạn.'
        }
      ]
    },
    {
      code: 'far_north_reindeer_that_likes_hats',
      titleVi: 'Con Tuần Lộc Thích Mũ Lông',
      textVi: 'Một con tuần lộc cái sừng lệch ở {place} nghển cổ ngửi ngửi rồi ngoạm phắt chiếc mũ lông trên đầu ngươi, nhai tóp tép như nhai rêu. Cậu bé chăn đàn chạy tới, mặt đỏ bừng, nói nó vẫn thế với ai đội mũ lông cáo, vì mũ thấm mùi muối mồ hôi. Đàn tuần lộc sắp lên đường xuống phía nam, cậu không thể ở lại mà đền.',
      choices: [
        {
          label: 'Đòi cậu bé đền tiền',
          hintVi: 'Lấy lại được chút linh thạch, nhưng cậu bé nghèo.',
          okVi: 'Cậu bé móc túi da, dốc ra mấy viên linh thạch mài nhẵn, đưa cả cho ngươi. Con tuần lộc vẫn nhai, mắt lim dim mãn nguyện. Ngươi đi khỏi bãi với túi nặng hơn và cái đầu lạnh buốt.',
          gains: ['greed']
        },
        {
          label: 'Đổi mũ lấy một chuyến cưỡi',
          hintVi: 'Nghe vui, nhưng tuần lộc sừng lệch có tiếng khó chiều.',
          okVi: 'Cậu bé đồng ý, quàng dây cương cho ngươi. Con tuần lộc chở ngươi một vòng quanh bãi, thỉnh thoảng ngoái lại ngửi tóc ngươi như tiếc cái mũ. Lúc xuống, đám trẻ chăn đàn vỗ tay, gọi ngươi là người được Sừng Lệch tha.',
          gains: ['rest', 'renown']
        },
        {
          label: 'Hỏi vì sao muối lại quý',
          hintVi: 'Một câu hỏi lạc đề, có khi lại học được điều hay.',
          okVi: 'Cậu bé kể: mùa đông dài, tuần lộc thèm muối tới mức đi cả ngày để liếm một tảng đá mặn; người chăn giỏi là người biết rắc muối ở đâu để đàn tự tìm về. Cậu chỉ cho ngươi cách đọc chỗ tuyết bị liếm lõm. Cái mũ coi như học phí.',
          gains: ['insight']
        }
      ]
    },
    {
      code: 'far_north_elder_reading_lake_cracks',
      titleVi: 'Bà Lão Đọc Vết Nứt Mặt Hồ',
      cityId: 62,
      textVi: 'Mặt hồ ở Bến Băng Trong trong tới mức nhìn thấy bóng cá đen lượn dưới sâu chục trượng. Một bà lão quỳ trên băng, áp tai nghe tiếng băng nứt kêu boong boong như dây đàn, rồi vẽ từng đường nứt lên tấm vỏ cây. Bà bảo hồ đang viết thư cho người trong trấn, và hôm nay có một câu bà đọc không ra.',
      choices: [
        {
          label: 'Cùng bà áp tai xuống băng',
          hintVi: 'Lạnh thấu xương, nhưng có thể nghe được điều hồ nói.',
          okVi: 'Ngươi nằm sấp, má dán lên mặt băng tới khi không còn cảm giác. Rồi ngươi nghe: một tiếng rền dài, ba tiếng gõ ngắn, như có ai dưới đáy đang đếm. Bà lão gật gù, nói đó là chữ “chờ”: năm nay băng tan muộn, thuyền chưa được xuống nước. Bà dạy ngươi cách ghi tiếng băng thành nét.',
          gains: ['insight', 'qi'],
          cost: 'effort',
          check: { attr: 'wil', level: 'normal' },
          failVi: 'Được một lúc, ngươi run tới mức răng va lập cập, át cả tiếng băng. Bà lão phẩy tay bảo ngươi đi hơ lửa, còn mình thì nằm lại, bình thản như đang nằm trên giường ấm.'
        },
        {
          label: 'Mua tấm vỏ cây ghi thư hồ',
          hintVi: 'Tốn ít linh thạch, đem về nghiền ngẫm bên bếp.',
          okVi: 'Bà lão bán cho ngươi một tấm vỏ cây chi chít nét khắc như vết chân chim. Bà dặn đừng đọc vào ban ngày, vì chữ của hồ chỉ hiện rõ khi ánh lửa hắt nghiêng. Đêm đó ngươi ngồi bên bếp xoay tấm vỏ, mơ hồ thấy một con đường băng dẫn ra giữa hồ.',
          gains: ['insight'],
          cost: 'coin'
        },
        {
          label: 'Bảo bà rằng băng chỉ là băng',
          hintVi: 'Có thể bà giận, có thể bà cười.',
          okVi: 'Bà lão cười khà, chỉ cho ngươi chỗ băng xanh thẫm cách bến mười bước: hôm qua bà đọc được chữ “mỏng” ở đó, và quả nhiên một con chó kéo xe suýt sụt xuống. Ngươi im lặng, giúp bà cắm cọc cảnh báo quanh chỗ ấy cho tới chiều.',
          gains: ['mercy']
        }
      ]
    },
    {
      code: 'far_north_egg_boil_by_geyser',
      titleVi: 'Cuộc Thi Luộc Trứng Bên Mạch Phun',
      cityId: 63,
      textVi: 'Mùa lạnh, dân Băng Hỏa Nhai kéo nhau ra Thung Lũng Mạch Phun treo giỏ trứng chim biển xuống miệng mạch nước nóng; ai vớt lên trứng chín vừa lòng đào thì được ăn cả giỏ của người thua. Năm nay có gã đánh cá râu đỏ thắng liền bảy lần. Ngươi để ý thấy gã liếc ngọn khói trắng chứ không đếm nhịp như người khác, và mạch phun bên trái hôm nay sôi dồn bất thường.',
      choices: [
        {
          label: 'Học gã cách nhìn khói',
          hintVi: 'Có thể thắng cả giỏ, có thể thành trò cười.',
          okVi: 'Ngươi nhận ra khi khói ngả màu sữa và cuộn thấp, mạch sắp phun mạnh. Ngươi kéo giỏ sớm hơn mọi người một nhịp, trứng chín vừa khéo. Gã râu đỏ trợn mắt, rồi cười lớn, chia cho ngươi nửa phần thắng và một bình rượu mật cá.',
          gains: ['coin', 'renown'],
          check: { attr: 'int', level: 'normal' },
          failVi: 'Ngươi kéo giỏ đúng lúc khói ngả màu, nhưng màu ấy hôm nay là vì gió. Trứng của ngươi còn sống nhăn, lòng trắng chảy cả ra tay. Đám đông cười ồ, gã râu đỏ vỗ vai an ủi ngươi bằng một quả trứng của gã.'
        },
        {
          label: 'Cảnh báo về mạch phun bên trái',
          hintVi: 'Làm hỏng cuộc vui, nhưng có thể tránh một tai nạn.',
          okVi: 'Ngươi kéo bà con lùi lại. Chưa dứt lời, mạch bên trái phụt một cột nước sôi cao gấp ba ngọn cây, hất tung hai giỏ trứng lên trời. Không ai bị bỏng. Cuộc thi tan, nhưng tối ấy nhà nào cũng gửi sang cho ngươi một quả trứng luộc.',
          gains: ['mercy', 'renown']
        },
        {
          label: 'Mua lại cả giỏ trứng của gã',
          hintVi: 'Tốn chút linh thạch, đổi lấy một bữa no và một câu chuyện.',
          okVi: 'Gã râu đỏ bán ngay, rồi ngồi ăn cùng ngươi bên hố khói. Gã kể bí quyết nhìn khói là học từ con gấu nâu ở Vách Gấu Bắt Cá: gấu không bao giờ đứng ở bờ có khói cuộn thấp. Ăn no, ngươi nằm trên đá ấm, ngủ một giấc dài hiếm có.',
          gains: ['rest', 'insight'],
          cost: 'coin'
        }
      ]
    },
    {
      code: 'far_north_nail_that_must_not_ring',
      titleVi: 'Cây Đinh Không Được Kêu',
      cityId: 64,
      textVi: 'Tiếng búa ở Lò Rèn Vạn Búa dội vào vách núi đen tới mức người ta phải nói chuyện bằng tay. Một cậu học việc mắt đỏ hoe ngồi trước đe: thầy cậu bắt rèn một cây đinh từ quặng huyền thiết mà suốt buổi không được để búa kêu thành tiếng. Rèn không xong trước khi lò nguội, cậu sẽ phải về quê chăn tuần lộc.',
      choices: [
        {
          label: 'Bày cậu nện lẫn nhịp trăm búa',
          hintVi: 'Mẹo láu cá, chưa chắc qua mắt ông thầy.',
          okVi: 'Ngươi chỉ cậu canh đúng nhịp trăm búa cùng giáng, búa của cậu lẫn vào như giọt nước vào thác. Ông thầy đứng sau nghe rất lâu, rồi bảo: không có tiếng thì không ai chê được, nhưng cũng không ai nhớ. Ông vẫn cho cậu ở lại, và gửi ngươi một mẩu quặng làm quà.',
          gains: ['goods', 'renown'],
          itemId: 31,
          check: { attr: 'pol', level: 'normal' },
          failVi: 'Cậu nện theo nhịp được ba lần thì lỡ một nhịp, tiếng búa vang lẻ loi giữa khoảng lặng. Ông thầy quay lại, không nói gì, chỉ gõ gõ đầu ngón tay lên đe. Cậu học việc cúi gằm, còn ngươi thấy mình có lỗi.'
        },
        {
          label: 'Hỏi thẳng ông thầy ý đồ',
          hintVi: 'Có thể bị đuổi khỏi lò, có thể nghe được một bài học.',
          okVi: 'Ông thầy râu cháy xém dẫn ngươi ra sau lò, chỉ một cây đinh treo trên vách: ông rèn nó năm mười bốn tuổi, không một tiếng búa, bằng cách nung thật lâu rồi ép dưới đá. Ông muốn học trò tự nghĩ ra rằng có việc phải làm bằng kiên nhẫn chứ không bằng sức. Ngươi giữ kín, không kể với cậu bé.',
          gains: ['insight']
        },
        {
          label: 'Lén rèn thay cậu một cây',
          hintVi: 'Mất cả buổi, mệt rã rời, và là gian lận.',
          okVi: 'Ngươi lén nung quặng bằng chân hỏa, ép thành đinh giữa hai lòng bàn tay, không một tiếng động. Cậu học việc ôm cây đinh chạy đi nộp, mặt rạng rỡ. Ông thầy cầm lên, ngửi, rồi nhìn thẳng về phía ngươi qua làn khói. Ông chỉ khẽ lắc đầu, nhưng vẫn giữ cậu lại.',
          gains: ['qi', 'mercy'],
          cost: 'effort'
        }
      ]
    },
    {
      code: 'far_north_carver_who_wants_your_face',
      titleVi: 'Thợ Khắc Ngà Muốn Khắc Mặt Ngươi',
      cityId: 114,
      textVi: 'Trong Xưởng Khắc Ngà, mùi mỡ cá lẫn bột ngà mịn như tuyết khô. Một thợ khắc già đeo kính mài từ đá thủy tinh núi lửa cứ nhìn ngươi chằm chằm, rồi xin được khắc mặt ngươi lên một khúc ngà cự tượng. Ông nói mặt ngươi giống hệt một người trong bài ca cổ của trại, người từng đi qua đây khi ngà còn mọc trên đầu cự tượng sống.',
      choices: [
        {
          label: 'Ngồi yên cho ông khắc',
          hintVi: 'Mất trọn một ngày ngồi im, không biết kết quả ra sao.',
          okVi: 'Ngươi ngồi bất động từ sáng tới khi bếp lên khói. Bức khắc xong, cái mũi hơi to, nhưng đôi mắt giống tới mức ngươi giật mình. Thợ khắc treo nó cạnh một bức khắc cũ sứt mẻ, và hai khuôn mặt ấy quả thật như anh em. Cả xưởng kéo tới xem, rồi mời ngươi ăn thịt hầm.',
          gains: ['renown', 'rest'],
          cost: 'effort'
        },
        {
          label: 'Xin nghe bài ca cổ trước',
          hintVi: 'Bài ca dài, giọng thợ già rè, nhưng có thể có manh mối.',
          okVi: 'Ông hát gần một canh giờ về người lạ từ phương nam tới, dạy trại cách hơ ngà trên hơi nước để uốn cong mà không nứt, rồi bỏ đi về phía biển băng. Ngươi nhận ra trong lời ca có cách vận khí theo nhịp thở lạnh, bèn ghi nhớ từng câu.',
          gains: ['insight', 'qi'],
          check: { attr: 'int', level: 'easy' },
          failVi: 'Bài ca dùng thứ tiếng cổ của trại, lặp đi lặp lại như tiếng gió. Ngươi gà gật, tỉnh dậy thì ông đã hát xong và đang nhìn ngươi đầy thất vọng. Ông bảo: người kia thì không bao giờ ngủ gật.'
        },
        {
          label: 'Từ chối, nói mình không phải họ',
          hintVi: 'Giữ mình khỏi ràng buộc lạ, nhưng làm ông buồn.',
          okVi: 'Ông thợ gật đầu chậm rãi, rồi vẫn cứ khắc theo trí nhớ sau lưng ngươi. Lúc ngươi rời xưởng, ông dúi vào tay ngươi một mẩu ngà vụn, bảo: người kia cũng nói y hệt câu đó. Ngươi không rõ mình vừa được tặng quà hay vừa được trả lời.',
          gains: []
        }
      ]
    },
    {
      code: 'far_north_footprints_walking_backward',
      titleVi: 'Dấu Chân Đi Giật Lùi',
      textVi: 'Lớp tuyết mới rơi đêm qua ở {place} in một hàng dấu chân tuần lộc đi giật lùi: móng in sâu ở gót, nông ở mũi, cứ mười bước lại xoay một vòng tròn. Mấy người đọc dấu đứng quanh, không ai dám bước theo. Một bà già nói đó là lối của con tuần lộc đầu đàn chết năm ngoái, đang đi tìm khúc xương ức bị người ta lấy mất.',
      choices: [
        {
          label: 'Lần theo hàng dấu chân',
          hintVi: 'Có thể lạc giữa đồng tuyết, có thể tìm ra kẻ lấy xương.',
          okVi: 'Ngươi đi theo dấu tới một gò tuyết, bới ra một cái lều bỏ hoang và mảnh da khắc chữ: người chăn tên Ô Lạp đã mang ngôi sao xương ức về phương nam đổi thuốc cho vợ, hẹn mùa sau trả lại. Mùa sau chưa từng tới. Hàng dấu dừng ở đó, như con vật đã yên lòng vì có người biết chuyện.',
          gains: ['insight'],
          check: { attr: 'lck', level: 'normal' },
          failVi: 'Đi được nửa đường thì gió nổi, dấu chân bị lấp sạch. Ngươi vòng vèo tới chiều mới thấy khói bếp. Quay về thì mấy người đọc dấu đã giải tán, chỉ còn bà già nhìn ngươi lắc đầu.',
          trace: 'far_north_bone_star_going_south'
        },
        {
          label: 'Rắc muối tiễn con vật',
          hintVi: 'Tốn ít linh thạch mua muối; theo tục lệ là để vong vật yên.',
          okVi: 'Ngươi mua một túi muối của nhà bên, rắc theo hàng dấu như bà già chỉ. Tới dấu thứ ba mươi, gió thổi ngược, tuyết phủ lên lớp muối và hàng dấu biến mất. Bà già bảo con vật đã chịu về. Mọi người cúi đầu chào ngươi trước khi tản đi.',
          gains: ['mercy', 'rest'],
          cost: 'coin'
        },
        {
          label: 'Nhờ người đọc dấu dạy nghề',
          hintVi: 'Không giải được chuyện ma, nhưng học được một cái nghề.',
          okVi: 'Một gã đọc dấu trẻ chỉ cho ngươi: con vật đi giật lùi thật thì vết móng sau đè khít lên vết móng trước, còn kẻ giả dấu thì không bao giờ khớp. Hàng dấu này khớp hoàn toàn. Gã vừa nói vừa rùng mình, rồi bảo ngươi có mắt tốt, nên theo nghề này.',
          gains: ['insight', 'renown']
        }
      ]
    },
    {
      code: 'far_north_song_missing_its_ending',
      titleVi: 'Bài Ca Mất Đoạn Kết',
      textVi: 'Bên đống lửa ở {place}, một người kể sử thi mù đang hát bài ca về Cô Gái Cưỡi Cá Voi Băng. Tới đoạn cuối, ông bỗng ngừng, ngón tay bấu chặt mặt trống. Ông đã hát bài này bốn mươi mùa đông, nhưng đêm nay đoạn kết biến khỏi đầu ông như dấu chân dưới tuyết mới. Đám trẻ ngồi quanh vẫn đợi, mắt mở to.',
      choices: [
        {
          label: 'Bịa một đoạn kết',
          hintVi: 'Đám trẻ sẽ vui, nhưng người kể sử thi chưa chắc đã vui.',
          okVi: 'Ngươi hát rằng cô gái không trở về mà hóa thành dải cực quang, mỗi đêm cúi xuống tìm con cá voi của mình. Đám trẻ im phăng phắc. Người kể sử thi nghe xong cười hiền, bảo đoạn kết thật không hay bằng, và từ nay ông sẽ hát theo lối của ngươi.',
          gains: ['renown', 'mercy'],
          check: { attr: 'com', level: 'normal' },
          failVi: 'Ngươi hát lạc giọng, lại lỡ để cá voi biết bay. Đám trẻ cười lăn ra tuyết. Người kể sử thi cũng bật cười, nỗi sợ quên trong mắt ông dịu đi, nhưng bài ca thì vẫn dang dở.'
        },
        {
          label: 'Đi hỏi các bà trong trại',
          hintVi: 'Mất cả đêm đi từ lều này sang lều khác.',
          okVi: 'Ngươi gõ cửa từng lều. Mỗi bà nhớ một mẩu: con cá voi, cái đèn mỡ, câu thề trên băng. Gần sáng, ngươi ghép được đoạn kết và đọc lại cho người kể sử thi. Ông hát nó một lần, rồi khóc, vì hóa ra đó là đoạn vợ ông thêm vào năm xưa.',
          gains: ['insight', 'mercy'],
          cost: 'effort'
        },
        {
          label: 'Gõ trống giữ nhịp cho ông',
          hintVi: 'Dỗ trí nhớ bằng nhịp trống, không chắc thành.',
          okVi: 'Ngươi gõ đều tay trên mặt trống, nhịp chậm như bước tuần lộc trong tuyết sâu. Người kể sử thi nhắm mắt, môi mấp máy. Ông không nhớ ra đoạn kết, nhưng nhớ ra tên con chó đầu đàn ông nuôi năm mười tuổi, và kể chuyện về nó tới khi lửa tàn. Đám trẻ chẳng ai phàn nàn.',
          gains: ['rest']
        }
      ]
    },
    {
      code: 'far_north_bear_and_salmon_weir',
      titleVi: 'Con Gấu Và Cái Đập Cá Hồi',
      textVi: 'Gần {place}, hai anh em ngư dân đan một cái đập cành liễu chắn dòng suối cá hồi, và sáng nào cũng thấy đập bị cào tung. Thủ phạm là một con gấu nâu cái dắt theo hai con nhỏ, gầy trơ xương sau mùa ngủ đông. Người anh muốn đặt bẫy, người em muốn dời đập. Họ nhờ ngươi phân xử.',
      choices: [
        {
          label: 'Chia dòng suối làm hai',
          hintVi: 'Hai bên đều phải nhường, chẳng ai vui trọn.',
          okVi: 'Ngươi bảo họ chừa khúc suối dưới thác cho gấu, dời đập lên khúc trên. Người anh càu nhàu, người em gật gù. Ba sáng sau, gấu mẹ chỉ bắt cá ở khúc dưới, liếc đập mới một cái rồi bỏ đi. Cả xóm khen ngươi xử khéo.',
          gains: ['renown', 'mercy'],
          check: { attr: 'ldr', level: 'normal' },
          failVi: 'Người anh nổi nóng, bảo ngươi ăn cơm nhà người ta mà nói như gấu. Hai anh em cãi nhau to tới mức gấu mẹ trên đồi cũng đứng dậy nhìn. Ngươi đành rút lui, câu chuyện vẫn chưa ngã ngũ.'
        },
        {
          label: 'Canh đập một đêm bằng đuốc',
          hintVi: 'Tốn sức, và nguy hiểm nếu gấu mẹ không sợ lửa.',
          okVi: 'Ngươi ngồi trong lều tuyết bên đập, cầm đuốc mỡ. Nửa đêm gấu mẹ tới, ngươi đứng dậy vung lửa, gầm to. Nó nhìn ngươi rất lâu, rồi quay đi, lùa con về phía khe núi. Hai anh em biếu ngươi một xâu cá hồi khô và mấy viên linh thạch.',
          gains: ['coin', 'qi'],
          cost: 'effort',
          check: { attr: 'war', level: 'normal' },
          failVi: 'Gấu mẹ không sợ lửa, nó đứng thẳng dậy cao hơn ngươi hai cái đầu. Ngươi lùi từng bước tới khi ngã xuống suối, ướt sũng. Nó cào thêm một khúc đập rồi bỏ đi. Sáng ra hai anh em phải hơ ngươi bên bếp như hơ cá.'
        },
        {
          label: 'Mua cá thả cho gấu ăn',
          hintVi: 'Tốn linh thạch; gấu no thì đập yên, nhưng gấu sẽ quen.',
          okVi: 'Ngươi trả tiền một sọt cá, đổ ở bãi đá xa đập. Gấu mẹ và hai con ăn tới căng bụng, nằm phơi nắng nhạt. Đập yên được mấy ngày. Người em bảo ngươi tốt bụng, người anh bảo ngươi vừa dạy gấu biết ngồi đợi người mang cá tới.',
          gains: ['mercy'],
          cost: 'coin'
        }
      ]
    },
    {
      code: 'far_north_seller_of_frozen_words',
      titleVi: 'Gã Bán Lời Nói Đông Băng',
      textVi: 'Giữa {place}, một gã thương nhân áo lông cáo bày trên tấm da những khối băng nhỏ, rao rằng mỗi khối nhốt một câu nói bị đông cứng giữa trời rét năm ngoái, muốn nghe thì hơ lửa. Gã vừa hơ một khối, quả thật có tiếng một người đàn bà gọi “về ăn cơm” vọng ra rồi tắt. Khối lớn nhất gã giữ riêng, bảo bên trong có một quả chuông không bao giờ tan.',
      choices: [
        {
          label: 'Mua một khối băng bất kỳ',
          hintVi: 'Tốn ít linh thạch, có thể chỉ mua về một trò lừa.',
          okVi: 'Ngươi chọn một khối có vết nứt hình cánh chim. Về bên bếp hơ lên, nghe tiếng một ông già hắt hơi ba lần rồi mắng gió. Ngươi bật cười tới chảy nước mắt. Lừa hay thật thì cũng đáng.',
          gains: ['rest'],
          cost: 'coin'
        },
        {
          label: 'Gặng hỏi về quả chuông',
          hintVi: 'Gã có vẻ dễ lỡ lời nếu được hỏi khéo.',
          okVi: 'Gã ngập ngừng rồi khai: chuông lõi băng vốn có một đôi, gã đã bán chiếc kia cho đoàn lạc đà từ phương nam xa lắm lên mua da cáo. Họ nói sẽ treo nó ở một thành giữa cát để đo xem nơi ấy nóng tới đâu. Từ đó, đêm nào khối băng này cũng rung khẽ như gọi bạn.',
          gains: ['insight'],
          check: { attr: 'pol', level: 'normal' },
          failVi: 'Gã cười hề hề, đáp toàn câu đùa, rồi vội gói hàng khi thấy ngươi nhìn khối lớn lâu quá. Ngươi chỉ kịp thấy bên trong có cái gì sáng như mắt cá.',
          trace: 'far_north_ice_bell_in_sand_city'
        },
        {
          label: 'Vạch trần mánh hơ băng',
          hintVi: 'Có thể đúng, có thể gã thật sự có tài.',
          okVi: 'Ngươi để ý gã giấu một ống sậy trong tay áo, giả giọng mỗi lần hơ băng. Ngươi chộp tay gã trước đám đông. Gã xin ngươi đừng làm to chuyện, khai mẹo ấy học từ một gánh hát rong. Đám đông đòi lại tiền, gã đền, và ngươi được tiếng tinh mắt.',
          gains: ['renown'],
          check: { attr: 'int', level: 'hard' },
          failVi: 'Tay áo gã trống trơn. Gã hơ khối tiếp theo ngay trước mặt ngươi, tiếng một đứa trẻ cười khanh khách vang lên rõ ràng. Đám đông nhìn ngươi như nhìn kẻ phá đám, còn gã thì nháy mắt.'
        }
      ]
    }
  ],
  traces: [
    {
      code: 'far_north_bone_star_going_south',
      titleVi: 'Ngôi Sao Xương Đi Về Phương Nam',
      toCityId: 89,
      clueVi: 'Mảnh da trong lều bỏ hoang ghi rằng Ô Lạp mang ngôi sao xương ức tuần lộc tới tận Kim Đỉnh Tuyết Thành, nơi các thầy thuốc trên núi cao đổi thuốc lấy vật lạ. Hắn chưa bao giờ trở về trả nợ cho con vật.',
      arriveVi: 'Ở Kim Đỉnh Tuyết Thành, giữa tiếng chuông gió và cờ vải ngũ sắc phần phật, một thầy thuốc già nhận ra mảnh da ngươi đưa. Ông lấy xuống ngôi sao xương treo trên xà nhà: năm xưa Ô Lạp đổi nó lấy thuốc, vợ hắn khỏi bệnh, nhưng hắn vùi thân trong lở tuyết trên đường về. Ông giữ ngôi sao chờ người phương bắc tới. Đặt vào tay ngươi, cánh hướng bắc ấm lên rõ rệt, như đã nhận ra đường về đồng tuyết.',
      relic: 'far_north_reindeer_bone_star'
    },
    {
      code: 'far_north_ice_bell_in_sand_city',
      titleVi: 'Quả Chuông Băng Giữa Thành Cát',
      toCityId: 21,
      clueVi: 'Gã bán băng lỡ lời: chiếc chuông lõi băng thứ hai đã theo đoàn lạc đà về Đôn Hoàng Linh Thành, treo dưới mái hiên một hang đá để đo cái nóng của sa mạc.',
      arriveVi: 'Ở Đôn Hoàng Linh Thành, ngươi lần theo lời đồn về quả chuông lạnh tới một hang đá vẽ đầy hình tiên nữ bay. Người giữ hang là một bà lão da sạm, kể rằng chuông treo ở đây đã ba mùa hè, nắng như đổ lửa mà không chảy một giọt, đêm nào cũng rung khẽ về phương bắc. Ngươi hà hơi lên chuông, hơi thở đông thành sương hình một con cáo trắng. Bà lão tháo chuông trao cho ngươi, bảo cát không giữ được thứ thuộc về tuyết.',
      relic: 'far_north_unmelting_ice_bell'
    }
  ],
  hidden: [
    {
      code: 'far_north_singing_mammoth_skull',
      nameVi: 'Khoang Sọ Cự Tượng Biết Hát',
      cityId: 114,
      textVi: 'Ở rìa Vòm Xương Cự Tượng có một chiếc sọ cự tượng khổng lồ bị tuyết vùi nửa, hốc mũi rộng như cửa lều. Ngươi khom người chui vào. Bên trong ấm lạ, vách xương nhẵn bóng vì bao đời trẻ con trượt chơi. Gió đồng tuyết lùa qua hai hốc ngà, ngân lên một tiếng hát trầm, hai giọng quấn nhau như mẹ ru con. Trong một khe xương, ai đó đã giấu chiếc lược ngà, răng lược còn vướng một sợi tóc bạc. Ngươi cầm lên, tiếng hát ngừng hẳn, rồi cất lên lại, nhẹ hơn, như đã yên lòng.',
      relic: 'far_north_ivory_wind_comb'
    },
    {
      code: 'far_north_cave_of_frozen_smoke',
      nameVi: 'Hang Khói Đông Thành Hình',
      cityId: 63,
      textVi: 'Sau Cảng Khói Trắng, một khe đá núi lửa dẫn xuống một cái hang, nơi hơi nóng dưới lòng đất phả lên gặp gió biển băng lùa vào từ trên. Khói ở đây không bay đi mà đông lại giữa không trung thành những hình mỏng như giấy: một con thuyền, một bàn tay, một con hải âu xòe cánh. Ngươi thở ra, hơi thở cũng đông thành một đóa hoa trắng rồi rơi xuống vỡ tan không tiếng động. Dưới đáy hang, giữa đống đá rỗng, có một viên còn giữ một sợi khói cuộn mãi không ra.',
      relic: 'far_north_smoke_keeping_stone'
    }
  ],
  mysteries: [
    {
      code: 'far_north_drum_under_the_lake', cityId: 62,
      titleVi: 'Tiếng Trống Dưới Mặt Hồ',
      relic: 'far_north_silver_salmon_drum',
      stages: {
        start: {
          textVi: 'Đêm thứ ba liên tiếp, dân Băng Kính Linh Hồ Trấn nghe tiếng trống vọng lên từ dưới mặt hồ đóng băng, chậm và đều như bước chân người. Cá khô treo ở Làng Cá Khô rung lên theo nhịp. Ông trưởng trấn ngại nói ra, nhưng ai cũng nhớ chuyện một vị tát mãn trên Đảo Tát Mãn đã đi xuống hồ năm mươi năm trước và không trở lại.',
          choices: [
            {
              label: 'Ra Bến Băng Trong nghe tận nơi',
              hintVi: 'Lạnh và tối, nhưng gần tiếng trống nhất.',
              okVi: 'Ngươi đốt đèn mỡ, đi ra giữa mặt băng trong vắt. Tiếng trống mỗi lúc một rõ, và dưới chân ngươi, sâu trong lòng nước đen, có một đốm sáng xanh lắc lư theo nhịp. Ngươi đánh dấu chỗ ấy bằng một vòng đá.',
              gains: [],
              next: 'ice_surface'
            },
            {
              label: 'Qua Đảo Tát Mãn hỏi chuyện cũ',
              hintVi: 'Người trên đảo ít khi nói với khách lạ.',
              okVi: 'Một bà tát mãn già cho ngươi ngồi bên bếp, kể rằng thầy bà xưa xuống hồ để trả chiếc trống da cá hồi cho hồ, vì trống ấy gọi cá về quá nhiều, cả trấn đánh bắt tới tham lam. Bà vẽ cho ngươi bài trống ông hay đánh.',
              gains: ['insight'],
              check: { attr: 'com', level: 'normal' },
              failVi: 'Người trên đảo nghe ngươi hỏi xong thì đóng cửa lều. Chỉ có một đứa trẻ chạy theo, nói nhỏ rằng ông tát mãn xưa xuống hồ vì một chiếc trống, rồi chạy biến.',
              flag: 'knows_drum_song',
              next: 'shaman_isle',
              failNext: 'shaman_isle'
            },
            {
              label: 'Hỏi dân Làng Cá Khô',
              hintVi: 'Người làng cá rõ chuyện nước, có khi rõ cả chuyện ma.',
              okVi: 'Một ngư dân kể từ khi có tiếng trống, cá hồi bạc kéo về đen đặc dưới băng, chưa mùa nào được vậy; cả làng mừng, chẳng ai muốn tiếng trống tắt. Ngươi thấy nỗi mừng ấy có gì đáng ngại, bèn đi ra mặt hồ.',
              gains: [],
              next: 'ice_surface'
            }
          ]
        },
        ice_surface: {
          textVi: 'Ngươi đứng giữa mặt hồ, dưới chân là lớp băng trong như kính, sâu hun hút. Một đốm sáng xanh dưới đáy đập theo nhịp trống, quanh nó cả một đàn cá hồi bạc xoay vòng như bị mê. Gió bấc rít qua, mặt băng kêu răng rắc. Phía Đảo Tát Mãn có một đốm lửa nhỏ, như ai đó cũng đang thức.',
          choices: [
            {
              label: 'Khoan băng ngay trên đốm sáng',
              hintVi: 'Mở đường xuống đáy hồ, nhưng gió có thể làm băng nứt.',
              okVi: 'Ngươi đục băng tới khi hai tay tê dại. Lỗ băng mở ra, nước đen bốc hơi mỏng, tiếng trống giờ nghe như ngay bên tai.',
              failVi: 'Băng nứt toác thành một đường dài, ngươi phải nhảy lùi. Đợi băng lặng, ngươi đục được một lỗ nhỏ hơn ở chỗ khác, chệch khỏi đốm sáng, nhưng vẫn mở được đường xuống.',
              gains: [],
              check: { attr: 'con', level: 'normal' },
              next: 'lake_bed',
              failNext: 'lake_bed'
            },
            {
              label: 'Thả dây câu dò nhịp',
              hintVi: 'Chậm mà chắc, biết dưới đó là gì trước khi xuống.',
              okVi: 'Ngươi thả một sợi dây gân tuần lộc buộc lưỡi câu xương. Dây rung theo nhịp, rồi mắc vào thứ gì mềm như da. Kéo lên được một mẩu da cá hồi khâu chỉ gân, ướt lạnh. Ngươi hiểu dưới đó là một chiếc trống, bèn đục băng mở lối.',
              gains: ['insight'],
              next: 'lake_bed'
            },
            {
              label: 'Quay về báo trưởng trấn',
              hintVi: 'Không đụng tới đáy hồ, để người trong trấn tự quyết.',
              okVi: 'Ngươi kể cho trưởng trấn những gì đã thấy. Ông nghe, rồi ra lệnh mỗi nhà chỉ được bắt đủ ăn, để dành phần cho hồ. Tiếng trống vẫn vang suốt mùa đông, nhưng không ai còn sợ nó nữa.',
              gains: ['rest'],
              end: 'fair'
            }
          ]
        },
        shaman_isle: {
          textVi: 'Đảo Tát Mãn chỉ là một gò đá phủ tuyết, cắm những cây cột gỗ treo khăn và xương cá. Từ đây nhìn ra, giữa mặt hồ có một đốm sáng xanh đập theo nhịp trống. Mọi điều ngươi nghe được dồn về một chuyện: chiếc trống của vị tát mãn năm xưa vẫn còn dưới đó, và ai đó phải quyết nên để nó yên hay đưa nó lên.',
          choices: [
            {
              label: 'Đi thẳng ra chỗ đốm sáng',
              hintVi: 'Nhanh, không cần ai cho phép.',
              okVi: 'Ngươi băng qua mặt hồ, đục băng ngay trên đốm sáng. Nước đen bốc hơi mỏng, tiếng trống dội lên rõ như ngay bên tai.',
              gains: [],
              next: 'lake_bed'
            },
            {
              label: 'Xin bà tát mãn một món hộ thân',
              hintVi: 'Bà chỉ trao cho người bà tin.',
              okVi: 'Bà tát mãn già nhìn ngươi rất lâu, rồi buộc vào cổ tay ngươi một sợi dây xâu hạt xương cá. Bà bảo nó giữ được hơi ấm ba hơi thở dưới nước lạnh. Ngươi ra hồ, đục băng mở lối.',
              failVi: 'Bà tát mãn lắc đầu, bảo ngươi còn mang mùi tham của người ngoài. Ngươi ra hồ tay không, tự đục băng mở lối.',
              gains: [],
              check: { attr: 'wil', level: 'normal' },
              flag: 'lake_spirit_path',
              next: 'lake_bed',
              failNext: 'lake_bed'
            },
            {
              label: 'Khuyên dân trấn để trống yên',
              hintVi: 'Giữ lời người xưa, cá vẫn về, đáy hồ vẫn kín.',
              okVi: 'Ngươi về trấn, kể lại chuyện vị tát mãn trả trống cho hồ. Dân trấn bàn suốt đêm, rồi đồng lòng mỗi mùa chừa lại một phần ba con cá. Tiếng trống vẫn vang, nhưng giờ nghe như tiếng ru.',
              gains: ['mercy'],
              end: 'fair'
            }
          ]
        },
        lake_bed: {
          textVi: 'Lỗ băng mở ra trước mặt ngươi, nước đen sâu không thấy đáy. Đốm sáng xanh ở dưới cứ đập, đập, và đàn cá hồi bạc xoay quanh nó như bị mê. Gió trên mặt hồ đã lặng. Tiếng trống chậm dần, như đang đợi xem ngươi làm gì.',
          choices: [
            {
              label: 'Lặn xuống, đeo dây hộ thân',
              hintVi: 'Hạt xương cá sẽ giữ ấm cho ngươi dưới đáy.',
              okVi: 'Hạt xương cá ở cổ tay ấm lên khi ngươi chìm xuống. Đốm sáng là chiếc trống da cá hồi mắc giữa rễ cây chìm, nước ngầm vỗ vào mặt trống thành nhịp. Ngươi gỡ nó ra, ôm lên. Tiếng trống tắt, đàn cá tản về muôn hướng như vừa tỉnh giấc. Bà tát mãn bảo ngươi giữ lấy, vì hồ đã chịu buông nó.',
              gains: ['mercy'],
              needs: 'lake_spirit_path',
              end: 'good'
            },
            {
              label: 'Gõ bài trống của vị tát mãn',
              hintVi: 'Đánh lại nhịp người xưa lên mặt băng.',
              okVi: 'Ngươi quỳ bên lỗ băng, lấy tay gõ bài trống bà tát mãn đã vẽ. Dưới đáy, chiếc trống như nghe ra người quen, nhịp của nó chậm dần rồi lặng. Dòng nước ngầm đẩy nó trôi lên tới miệng lỗ băng. Ngươi vớt được chiếc trống da cá hồi, mặt trống còn ấm.',
              gains: ['insight'],
              needs: 'knows_drum_song',
              end: 'good'
            },
            {
              label: 'Lặn xuống bằng chân khí',
              hintVi: 'Nước lạnh có thể dập tắt cả chân khí.',
              okVi: 'Ngươi vận khí giữ ấm, lao xuống làn nước đen. Đốm sáng là chiếc trống da cá hồi kẹt giữa rễ cây chìm, bên cạnh là chuỗi hạt của vị tát mãn năm xưa. Ngươi gỡ trống ra, tiếng trống tắt, đàn cá tản đi. Ngươi ngoi lên, tóc đông thành băng, tay ôm chặt vành trống.',
              failVi: 'Nước lạnh tới mức chân khí của ngươi tắt như đèn trước gió. Ngươi chỉ xuống được vài trượng đã phải ngoi lên, toàn thân tím tái, bò về bờ. Tiếng trống vẫn đều đều dưới đáy, như chẳng biết có ai vừa tới.',
              gains: ['qi'],
              check: { attr: 'wil', level: 'hard' },
              end: 'good'
            },
            {
              label: 'Lấp lỗ băng, để hồ giữ trống',
              hintVi: 'Cá vẫn về, đáy hồ vẫn giữ bí mật của nó.',
              okVi: 'Ngươi đẩy tuyết lấp kín lỗ băng. Tiếng trống vẫn vọng lên mỗi đêm, nhưng ngươi kể cho trấn nghe chuyện cũ, và từ đó người ta chừa cá cho hồ. Có lẽ vị tát mãn năm xưa cũng chỉ muốn vậy.',
              gains: ['rest'],
              end: 'fair'
            }
          ]
        }
      }
    },
    {
      code: 'far_north_map_missing_one_thread', cityId: 64,
      titleVi: 'Tấm Bản Đồ Thiếu Một Đường Chỉ',
      relic: 'far_north_reindeer_fur_map',
      stages: {
        start: {
          textVi: 'Chợ phiên Vạn Lý Thiết Sơn Trại có một bà thợ dệt bày bán tấm thảm lông tuần lộc dệt hình dãy núi đen, có một đường chỉ đỏ chạy dọc rồi đứt giữa chừng. Bà nói chồng bà, một người đi mỏ, dệt nó trước khi mất tích ở Mỏ Lục Bảo Cũ hai mươi năm trước; bà không đọc nổi phần còn lại. Đêm qua đường chỉ đỏ tự dài thêm một mũi.',
          choices: [
            {
              label: 'Mang tấm thảm vào Hẻm Gió Sắt',
              hintVi: 'Gió hẻm thổi như dao, nhưng hình núi trên thảm khớp với hẻm.',
              okVi: 'Ngươi trải tấm thảm ở cửa hẻm. Gió sắt lùa qua, lông thảm dựng lên đúng theo đường chỉ đỏ, như kim chỉ hướng. Ngươi lần theo vào sâu.',
              gains: [],
              flag: 'followed_wind',
              next: 'wind_gorge'
            },
            {
              label: 'Xuống Mỏ Lục Bảo Cũ dò hỏi',
              hintVi: 'Thợ mỏ già có thể nhớ người mất tích, nếu chịu nói.',
              okVi: 'Một thợ mỏ già cụt hai ngón tay nhận ra kiểu dệt. Ông kể người kia tìm thấy một mạch lục bảo, giấu lối vào để khỏi bị chủ mỏ chiếm, rồi một hôm đi vào không ra. Ông dẫn ngươi tới cửa mỏ cũ.',
              failVi: 'Thợ mỏ trong quán không ai chịu hé môi. Ngươi đành tự xuống mỏ, chỉ theo trí nhớ hình núi trên thảm.',
              gains: [],
              check: { attr: 'pol', level: 'easy' },
              flag: 'heard_miners',
              next: 'old_mine',
              failNext: 'old_mine'
            },
            {
              label: 'Đem thảm tới Lò Rèn Vạn Búa',
              hintVi: 'Thợ rèn hay biết các mạch quặng cũ.',
              okVi: 'Ở lò rèn, một thợ cả chỉ ra rằng chỉ đỏ nhuộm bằng bột chu sa lẫn mạt sắt, nên nó ngả theo hướng mạch quặng. Ông bảo ngươi hãy đi vào Hẻm Gió Sắt lúc gió bấc thổi.',
              gains: ['insight'],
              next: 'wind_gorge'
            }
          ]
        },
        wind_gorge: {
          textVi: 'Hẻm Gió Sắt hẹp tới mức hai vai ngươi chạm vách đá đen. Gió rít qua như ngàn lưỡi giũa, mang theo mạt quặng li ti châm vào má. Tấm thảm trong tay mỗi lúc một lạnh. Tới một ngã ba, đường chỉ đỏ rung rinh, chỉ về một khe đá bị lấp bằng đá vụn cũ, như có người cố ý chèn lại.',
          choices: [
            {
              label: 'Dỡ đá ở khe',
              hintVi: 'Nặng nhọc, tay sẽ rớm rát vì đá sắc.',
              okVi: 'Ngươi khuân từng tảng đá vụn tới khi trời tối hẳn. Sau lớp đá là một lối ngầm hẹp, vách lấp lánh xanh dưới ánh đèn.',
              gains: [],
              cost: 'effort',
              next: 'emerald_vein'
            },
            {
              label: 'Ngồi đợi gió đổi chiều',
              hintVi: 'Gió đổi chiều có thể để lộ lối vào, nếu ngươi chịu nổi rét.',
              okVi: 'Ngươi ngồi co ro tới khi gió bấc ngưng rồi thổi ngược. Một luồng hơi ấm từ khe đá phả ra, mang mùi khói bếp cũ: có ai đó từng sống bên trong. Ngươi tìm được một kẽ hở đủ lách vào.',
              failVi: 'Gió không đổi chiều, chỉ mạnh thêm. Tê cóng cả tay chân, ngươi đành dỡ đá mà vào, mất trọn một đêm.',
              gains: ['qi'],
              check: { attr: 'wil', level: 'normal' },
              next: 'emerald_vein',
              failNext: 'emerald_vein'
            },
            {
              label: 'Mang thảm về trả bà thợ dệt',
              hintVi: 'Không mạo hiểm thêm, nhưng đường chỉ vẫn đứt.',
              okVi: 'Ngươi kể cho bà thợ dệt về khe đá bị chèn. Bà nghe, gật đầu, rồi bảo thế là đủ, bà biết chồng mình không bỏ đi. Bà treo tấm thảm lên vách lều, hướng về phía hẻm.',
              gains: ['mercy'],
              end: 'fair'
            }
          ]
        },
        old_mine: {
          textVi: 'Mỏ Lục Bảo Cũ bỏ hoang đã lâu, cột chống mục như xương khô, giọt nước trên trần đông thành nhũ băng dài. Dưới ánh đèn, ngươi thấy trên vách những vết đục ngoằn ngoèo giống hệt đường chỉ đỏ trên thảm. Cuối đường hầm chính, một bức tường đá xếp tay chặn lối, khe hở thổi ra hơi gió lạnh đặc mùi sắt.',
          choices: [
            {
              label: 'Đục bức tường đá',
              hintVi: 'Nhanh, nhưng trần mỏ cũ có thể sụt.',
              okVi: 'Ngươi đẩy một chưởng vào giữa tường, đá xếp đổ ào vào trong. Trần mỏ rung lên rồi lặng. Bụi tan, một hang nhỏ hiện ra.',
              failVi: 'Chưởng của ngươi chỉ làm bung vài viên, trần mỏ rơi đá lả tả. Ngươi phải gỡ từng viên một bằng tay, tới khi lách được người vào.',
              gains: [],
              check: { attr: 'war', level: 'normal' },
              next: 'emerald_vein',
              failNext: 'emerald_vein'
            },
            {
              label: 'Lần theo vết đục trên vách',
              hintVi: 'Chậm, nhưng có thể có lối vòng không cần phá tường.',
              okVi: 'Vết đục dẫn ngươi qua một ngách nhỏ, men sau bức tường, tới một khe hở chỉ vừa một người nghiêng mình. Người thợ mỏ năm xưa đã để lại lối riêng cho mình.',
              gains: ['insight'],
              next: 'emerald_vein'
            },
            {
              label: 'Báo bà thợ dệt rằng lối đã lấp',
              hintVi: 'An toàn, bí mật ở lại sau bức tường.',
              okVi: 'Ngươi trở lên, kể với bà thợ dệt về bức tường đá xếp tay. Bà lặng đi, rồi bảo: ông ấy xếp đá khéo lắm, chắc là ông ấy xếp. Bà không muốn ai phá bức tường đó nữa.',
              gains: ['rest'],
              end: 'fair'
            }
          ]
        },
        emerald_vein: {
          textVi: 'Một hang nhỏ mở ra, vách lấm tấm những hạt lục bảo xanh như mắt mèo. Giữa hang có khung dệt gỗ thông, sợi chỉ đỏ còn mắc dở, bên cạnh là đôi ủng da cứng như gỗ và một túi quặng chưa ai đụng tới. Người thợ mỏ đã ở đây, dệt nốt đường về cho vợ, rồi không đi nổi nữa. Gió lùa vào, khung dệt khẽ kêu.',
          choices: [
            {
              label: 'Gọi thợ mỏ già vào giúp',
              hintVi: 'Ông là bạn cũ, biết nên mang gì ra, để gì lại.',
              okVi: 'Ông thợ mỏ già quỳ trước khung dệt rất lâu. Hai người cùng khiêng khung dệt ra, để lại mạch lục bảo nguyên vẹn như người kia muốn. Bà thợ dệt nhận lại khung dệt, nối nốt mũi chỉ, rồi trao tấm thảm cho ngươi: đường chỉ đỏ giờ đã liền.',
              gains: ['mercy'],
              needs: 'heard_miners',
              end: 'good'
            },
            {
              label: 'Dệt nốt mũi chỉ còn thiếu',
              hintVi: 'Theo hướng gió hẻm mà luồn chỉ, như người kia từng làm.',
              okVi: 'Ngươi ngồi vào khung dệt, theo hướng gió hẻm mà luồn nốt mấy mũi chỉ đỏ. Đường chỉ trên tấm thảm của bà thợ dệt liền lại, như hai tấm vốn là một. Khi ngươi mang về, bà vuốt mãi chỗ chỉ nối, rồi tặng tấm thảm cho ngươi.',
              gains: ['insight', 'rest'],
              needs: 'followed_wind',
              end: 'good'
            },
            {
              label: 'Đọc lối dệt trên khung',
              hintVi: 'Kiểu dệt cổ của dân mỏ rất khó đọc.',
              okVi: 'Ngươi lần từng sợi trên khung, đọc ra lối dệt: mỗi mũi là một bước chân, mũi cuối chỉ về chính chỗ ngươi đứng. Ngươi dệt thêm một mũi cho trọn, mang về. Bà thợ dệt khóc, rồi đặt tấm thảm đã liền chỉ vào tay ngươi.',
              failVi: 'Các sợi chỉ rối vào nhau dưới ánh đèn, ngươi gỡ mãi không ra lối dệt. Ngươi đành mang tin về cho bà thợ dệt, tấm thảm vẫn đứt chỉ.',
              gains: ['insight'],
              check: { attr: 'int', level: 'hard' },
              end: 'good'
            },
            {
              label: 'Gom túi quặng mang về bán',
              hintVi: 'Linh thạch trong tay, nhưng là của người đã khuất.',
              okVi: 'Ngươi xách túi quặng ra, bán cho lò rèn được giá hời. Ngươi kể với bà thợ dệt rằng đã tìm thấy chồng bà, nhưng không nhắc tới túi quặng. Bà cảm ơn ngươi, và ngươi thấy linh thạch trong túi nặng một cách khó chịu.',
              gains: ['greed'],
              end: 'fair'
            }
          ]
        }
      }
    }
  ],
  ambient: [
    'Khói bếp mỡ cá ở {place} bốc thẳng lên trời không gió. Một con chó kéo xe nằm cuộn tròn, đuôi phủ lên mũi, tuyết đọng thành mũ trắng trên lưng mà nó vẫn ngáy đều.',
    'Gió bấc lặng hẳn. Ở {place}, ngươi nghe được cả tiếng tuyết rơi chạm vai, rì rào như ai đang lật những trang sách mỏng trong một căn phòng rất xa.',
    'Một bà mẹ ở {place} hát ru bằng giọng cổ họng trầm và rền, hai âm vang lên cùng lúc như gió thổi qua hai hốc đá. Đứa bé trong túi da trên lưng bà đã ngủ say từ lâu.',
    'Mấy đứa trẻ ở {place} thi nhau hắt bát nước nóng lên trời, nhìn nó hóa thành một đám mây hạt băng kêu lách tách. Đứa nào làm mây to nhất được quyền ngồi gần lửa.',
    'Dải cực quang lục bích buông xuống thấp tới mức tưởng chạm được ngọn lều ở {place}. Mọi người cúi đầu đi nhẹ, vì người ta tin huýt sáo lúc này sẽ khiến dải sáng sà xuống.',
    'Bên tảng đá ấm ở {place}, một ông già ngồi chuốt mũi tên bằng xương cá, mỗi nhát dao gọt ra một dải phoi mỏng cong như trăng non. Ông không ngẩng lên, nhưng nhích sang chừa cho ngươi một chỗ ngồi.'
  ]
};
